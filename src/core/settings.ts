import type { StoragePort } from './ports.ts';

/** What is stored for one feature. `null` and `undefined` mean the user never changed it. */
export interface StoredFeature {
  readonly enabled: boolean | null;
  /** As it was found. The feature's `parseOptions` turns it into something valid. */
  readonly options: unknown;
}

export interface Settings {
  read(featureId: string): Promise<StoredFeature>;
  setEnabled(featureId: string, enabled: boolean): Promise<void>;
  /**
   * Stores what `edit` makes of the stored options. `edit` always gets what is stored at that moment, so a
   * change made on another page a second ago is not undone. When it returns the same options, nothing is written.
   */
  changeOptions(featureId: string, edit: (stored: unknown) => unknown): Promise<void>;
  /** Says for which feature something has been stored: here, in another tab or on the settings page. */
  watch(listener: (featureId: string) => void, signal: AbortSignal): void;
}

/**
 * Two storage entries per feature. If they were one, a page that stores new options could undo a switch that the
 * user flips in the popup at the same moment.
 */
const ENABLED = 'enabled:';
const OPTIONS = 'options:';

export function createSettings(storage: StoragePort): Settings {
  let lastEdit: Promise<unknown> = Promise.resolve();

  return {
    async read(featureId) {
      const [enabled, options] = await Promise.all([
        storage.get(ENABLED + featureId),
        storage.get(OPTIONS + featureId),
      ]);
      return { enabled: typeof enabled === 'boolean' ? enabled : null, options };
    },

    setEnabled: (featureId, enabled) => storage.set(ENABLED + featureId, enabled),

    changeOptions(featureId, edit) {
      // One edit waits for the one before it, so that two quick clicks both count.
      const done = lastEdit.then(async () => {
        const now = await storage.get(OPTIONS + featureId);
        const next = edit(now);
        if (next !== now) await storage.set(OPTIONS + featureId, next);
      });
      lastEdit = done.catch(() => undefined);
      return done;
    },

    watch(listener, signal) {
      storage.watch((key) => {
        for (const prefix of [ENABLED, OPTIONS]) {
          if (key.startsWith(prefix)) listener(key.slice(prefix.length));
        }
      }, signal);
    },
  };
}
