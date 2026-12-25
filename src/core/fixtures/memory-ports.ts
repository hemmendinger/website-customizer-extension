import type { ActiveTabPort, AddressPort, StoragePort } from '../ports.ts';

/** Simple stand-ins for the browser, one for each port. */

/** Like the real storage it hands out copies and reports every write. */
export class MemoryStorage implements StoragePort {
  readonly entries: Map<string, unknown>;
  readonly #listeners = new Set<(key: string, value: unknown) => void>();
  /** While this is set, every write fails. */
  isFull = false;
  /** While this is set, nothing works at all. */
  isBroken = false;

  constructor(entries: Readonly<Record<string, unknown>> = {}) {
    this.entries = new Map(Object.entries(entries));
  }

  get(key: string): Promise<unknown> {
    if (this.isBroken) return Promise.reject(new Error('Storage is broken'));
    return Promise.resolve(structuredClone(this.entries.get(key)));
  }

  set(key: string, value: unknown): Promise<void> {
    if (this.isFull || this.isBroken) return Promise.reject(new Error('Storage is full or broken'));
    this.entries.set(key, structuredClone(value));
    for (const listener of this.#listeners) listener(key, structuredClone(value));
    return Promise.resolve();
  }

  watch(listener: (key: string, value: unknown) => void, signal: AbortSignal): void {
    this.#listeners.add(listener);
    signal.addEventListener('abort', () => this.#listeners.delete(listener), { once: true });
  }
}

/** The tab the user is looking at. */
export class MemoryTab implements ActiveTabPort {
  readonly asked: unknown[] = [];
  answer: unknown = undefined;

  ask(message: unknown): Promise<unknown> {
    this.asked.push(message);
    return Promise.resolve(this.answer);
  }
}

export class MemoryAddress implements AddressPort {
  readonly #listeners = new Set<(address: URL) => void>();
  current: URL;

  constructor(address: string) {
    this.current = new URL(address);
  }

  goTo(path: string): void {
    this.current = new URL(path, this.current);
    for (const listener of this.#listeners) listener(this.current);
  }

  watch(listener: (address: URL) => void, signal: AbortSignal): void {
    this.#listeners.add(listener);
    signal.addEventListener('abort', () => this.#listeners.delete(listener), { once: true });
  }
}
