import type { HealthReporter } from './health.ts';

/**
 * What everyone may know about a feature, including the popup and the settings page.
 * It lives in the feature's `settings.ts` and contains no page code.
 */
export interface FeatureInfo<O extends object = object> {
  /** `<site>/<feature>`. Settings are stored under this name, so it must never change. */
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly enabledByDefault: boolean;
  /** Turns whatever is in storage into valid options. Never throws; what does not fit becomes the default. */
  readonly parseOptions: (stored: unknown) => O;
}

/** Everything a running feature gets. */
export interface FeatureContext<P, O extends object> {
  /**
   * Aborts when the feature has to stop: page left, turned off, options changed, failure, extension reloaded.
   * There is no other clean-up hook, so everything a feature sets up must end with this signal.
   */
  readonly signal: AbortSignal;
  /** The site's page model. */
  readonly page: P;
  readonly options: Readonly<O>;
  readonly health: HealthReporter;
  /**
   * Stores what `edit` makes of the options stored right now. The feature is then restarted with them.
   * Return the same object to leave everything as it is.
   */
  readonly changeOptions: (edit: (now: O) => O) => Promise<void>;
}

/** A feature as the runtime sees it: the options type stays inside. */
export interface Feature<P> {
  readonly info: FeatureInfo;
  readonly start: (context: RunContext<P>) => void | Promise<void>;
}

export interface RunContext<P> extends Omit<FeatureContext<P, object>, 'options' | 'changeOptions'> {
  readonly storedOptions: unknown;
  readonly changeStoredOptions: (edit: (stored: unknown) => unknown) => Promise<void>;
}

export function defineFeature<P, O extends object>(
  info: FeatureInfo<O>,
  start: (context: FeatureContext<P, O>) => void | Promise<void>,
): Feature<P> {
  return {
    info,
    start: ({ storedOptions, changeStoredOptions, ...context }) =>
      start({
        ...context,
        options: info.parseOptions(storedOptions),
        changeOptions: (edit) => changeStoredOptions(editParsed(info, edit)),
      }),
  };
}

/** Lets `edit` work on valid options instead of on whatever is in storage. */
export function editParsed<O extends object>(
  info: FeatureInfo<O>,
  edit: (now: O) => O,
): (stored: unknown) => unknown {
  return (stored) => {
    const now = info.parseOptions(stored);
    const next = edit(now);
    return next === now ? stored : next;
  };
}
