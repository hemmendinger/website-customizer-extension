import type { InputHub } from './dom/input-hub.ts';
import type { Feature } from './feature.ts';
import type { Health, HealthReporter } from './health.ts';
import type { GestureDesk } from './page-actions/gesture.ts';
import type { AddressPort } from './ports.ts';
import type { Settings, StoredFeature } from './settings.ts';
import type { SiteDefinition } from './site.ts';
import type { SiteStatus } from './status.ts';

/**
 * Starts and stops a site's features as the address and the settings change, and keeps track of how each is
 * doing. One feature that fails is stopped and does not take the others with it.
 */
export interface SiteRuntime {
  status(): SiteStatus;
}

export interface RuntimeEnv {
  readonly address: AddressPort;
  readonly settings: Settings;
  readonly input: InputHub;
  readonly gestures: GestureDesk;
  /** Aborts when the extension is reloaded, updated or removed. */
  readonly signal: AbortSignal;
}

interface Slot<P> {
  readonly feature: Feature<P>;
  /** `null` until the settings have been read. */
  stored: StoredFeature | null;
  /** The latest reading of the settings. One that began earlier but takes longer does not count any more. */
  reading: Promise<StoredFeature> | null;
  health: Health;
  run: AbortController | null;
  /** It stopped itself. Changing its settings or loading the page again gives it another chance. */
  hasFailed: boolean;
}

export function runSite<P>(site: SiteDefinition<P>, env: RuntimeEnv): SiteRuntime {
  const { address, settings, signal } = env;
  const slots = site.features.map((feature): Slot<P> => ({
    feature,
    stored: null,
    reading: null,
    health: { state: 'idle', reason: 'Starting.' },
    run: null,
    hasFailed: false,
  }));
  let isActive = site.isActiveOn(address.current);
  let page: { readonly model: P; readonly scope: AbortController } | null = null;

  /** Brings what is running in line with the address and the settings. Safe to call at any time. */
  const update = () => {
    for (const slot of slots) if (slot.run !== null && !isWanted(slot)) stop(slot);
    if (slots.some(isWaiting)) page ??= openPage();
    // Asked again for each one: a feature that crashes while starting leads to an update of its own.
    for (const slot of slots) if (page !== null && isWaiting(slot)) start(slot, page.model);
    if (page !== null && slots.every((slot) => slot.run === null)) {
      page.scope.abort();
      page = null;
    }
    for (const slot of slots) if (slot.run === null && !slot.hasFailed) slot.health = whyNotRunning(slot);
  };

  const isWanted = (slot: Slot<P>) =>
    !signal.aborted && isActive && !slot.hasFailed && isEnabled(slot) === true;

  const isWaiting = (slot: Slot<P>) => slot.run === null && isWanted(slot);

  const isEnabled = ({ stored, feature }: Slot<P>) =>
    stored === null ? null : (stored.enabled ?? feature.info.enabledByDefault);

  const whyNotRunning = (slot: Slot<P>): Health => {
    if (isEnabled(slot) === false) return { state: 'off', reason: 'Turned off.' };
    return { state: 'idle', reason: isActive ? 'Starting.' : 'Nothing to do on this page.' };
  };

  /** Without a page model no feature can run, so a failure here is a failure of all of them. */
  const openPage = () => {
    const scope = new AbortController();
    try {
      return {
        model: site.openPage({ input: env.input, gestures: env.gestures, signal: scope.signal }),
        scope,
      };
    } catch (error) {
      scope.abort();
      for (const slot of slots.filter(isWanted)) markFailed(slot, 'This page could not be read.', error);
      return null;
    }
  };

  const start = (slot: Slot<P>, model: P) => {
    const run = new AbortController();
    slot.run = run;
    slot.health = { state: 'ok', reason: '' };
    const report = (health: Health) => {
      // A run that has ended may still have something under way. What it reports no longer matters.
      if (slot.run === run) slot.health = health;
    };
    const health: HealthReporter = {
      ok: () => report({ state: 'ok', reason: '' }),
      idle: (reason) => report({ state: 'idle', reason }),
      off: (reason) => {
        if (slot.run === run) fail(slot, reason);
      },
    };
    const crash = (error: unknown) => {
      if (slot.run === run) fail(slot, 'Stopped after an unexpected error.', error);
    };
    try {
      const { id } = slot.feature.info;
      const started = slot.feature.start({
        signal: run.signal,
        page: model,
        health,
        storedOptions: slot.stored?.options,
        changeStoredOptions: (edit) => settings.changeOptions(id, edit),
      });
      void Promise.resolve(started).catch(crash);
    } catch (error) {
      crash(error);
    }
  };

  const stop = (slot: Slot<P>) => {
    const { run } = slot;
    slot.run = null;
    run?.abort();
  };

  const markFailed = (slot: Slot<P>, reason: string, error?: unknown) => {
    slot.hasFailed = true;
    slot.health = { state: 'off', reason };
    console.warn(
      `[Website Customizer] ${slot.feature.info.id}: ${reason}`,
      ...(error === undefined ? [] : [error]),
    );
  };

  const fail = (slot: Slot<P>, reason: string, error?: unknown) => {
    markFailed(slot, reason, error);
    stop(slot);
    update();
  };

  /** Reads the settings of a feature. If they have changed, the feature starts anew. */
  const refresh = async (slot: Slot<P>) => {
    const reading = settings.read(slot.feature.info.id);
    slot.reading = reading;
    const isLatest = () => slot.reading === reading && !signal.aborted;
    try {
      const stored = await reading;
      // Browsers may also report writes that changed nothing.
      if (!isLatest() || JSON.stringify(slot.stored) === JSON.stringify(stored)) return;
      slot.stored = stored;
    } catch (error) {
      if (isLatest()) fail(slot, 'The settings could not be read.', error);
      return;
    }
    slot.hasFailed = false;
    stop(slot);
    update();
  };

  const refreshAll = () => {
    for (const slot of slots) void refresh(slot);
  };

  address.watch((next) => {
    isActive = site.isActiveOn(next);
    update();
  }, signal);

  settings.watch((featureId) => {
    const slot = slots.find(({ feature }) => feature.info.id === featureId);
    if (slot !== undefined) void refresh(slot);
  }, signal);

  // A page that the browser kept while the user was elsewhere has heard of no change in the meantime.
  window.addEventListener('pageshow', ({ persisted }) => persisted && refreshAll(), { signal });
  signal.addEventListener('abort', update, { once: true });

  refreshAll();
  update();

  return {
    status: () => ({
      siteId: site.info.id,
      features: Object.fromEntries(slots.map(({ feature, health }) => [feature.info.id, health])),
    }),
  };
}
