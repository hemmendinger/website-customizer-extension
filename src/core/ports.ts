/**
 * The narrow slice of the browser's extension API that the rest of the code may use.
 * `src/platform` implements it with the real API; tests pass in simple stand-ins.
 */

/** Key-value storage shared by the content script, the popup and the settings page. */
export interface StoragePort {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  /** Reports every write, whichever page made it. It may also report writes that changed nothing. */
  watch(listener: (key: string) => void, signal: AbortSignal): void;
}

/** The page's address. Sites such as claude.ai change it without loading a new document. */
export interface AddressPort {
  readonly current: URL;
  /** Reports every change. It may also report the same address again. */
  watch(listener: (address: URL) => void, signal: AbortSignal): void;
}

/** From the popup to our content script in the tab the user is looking at. */
export interface ActiveTabPort {
  /** Resolves to `undefined` when nothing answers, because the tab has no content script of ours. */
  ask(message: unknown): Promise<unknown>;
}
