import { asRecord } from './parse.ts';
import type { StoragePort } from './ports.ts';

/** What is stored for one feature. `null` and `undefined` mean the user never changed it. */
export interface StoredFeature {
  readonly enabled: boolean | null;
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
  /** Reports changes made here, in another tab or on the settings page. */
  watch(listener: (featureId: string, next: StoredFeature) => void, signal: AbortSignal): void;
}

/** One storage entry per feature, so that two pages changing different features cannot undo each other. */
const KEY_PREFIX = 'feature:';
/** Raise this when the shape below changes, and convert the older version in `unpack`. */
const VERSION = 1;

export function createSettings(storage: StoragePort): Settings {
  const read = async (featureId: string) => unpack(await storage.get(KEY_PREFIX + featureId));

  let lastChange: Promise<unknown> = Promise.resolve();
  /** One change waits for the one before it, so that two quick clicks both count. */
  const change = (featureId: string, edit: (now: StoredFeature) => StoredFeature): Promise<void> => {
    const done = lastChange.then(async () => {
      const now = await read(featureId);
      const next = edit(now);
      if (next !== now) await storage.set(KEY_PREFIX + featureId, { version: VERSION, ...next });
    });
    lastChange = done.catch(() => undefined);
    return done;
  };

  return {
    read,
    setEnabled: (featureId, enabled) => change(featureId, (now) => ({ ...now, enabled })),
    changeOptions: (featureId, edit) =>
      change(featureId, (now) => {
        const options = edit(now.options);
        return options === now.options ? now : { ...now, options };
      }),
    watch(listener, signal) {
      storage.watch((key, value) => {
        if (key.startsWith(KEY_PREFIX)) listener(key.slice(KEY_PREFIX.length), unpack(value));
      }, signal);
    },
  };
}

function unpack(raw: unknown): StoredFeature {
  const { version, enabled, options } = asRecord(raw);
  if (version !== VERSION) return { enabled: null, options: undefined };
  return { enabled: typeof enabled === 'boolean' ? enabled : null, options };
}
