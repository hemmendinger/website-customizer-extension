/** A value that others can watch. */
export interface ReadonlyCell<T> {
  readonly value: T;
  /** Calls `listener` now and after every change, until `signal` aborts. */
  subscribe(listener: (value: T) => void, signal: AbortSignal): void;
}

export class Cell<T> implements ReadonlyCell<T> {
  readonly #listeners = new Set<(value: T) => void>();
  readonly #isSame: (a: T, b: T) => boolean;
  #value: T;

  constructor(initial: T, isSame: (a: T, b: T) => boolean = Object.is) {
    this.#value = initial;
    this.#isSame = isSame;
  }

  get value(): T {
    return this.#value;
  }

  set(next: T): void {
    if (this.#isSame(this.#value, next)) return;
    this.#value = next;
    for (const listener of [...this.#listeners]) {
      // A listener called earlier in this round may have removed this one.
      if (this.#listeners.has(listener)) listener(next);
    }
  }

  subscribe(listener: (value: T) => void, signal: AbortSignal): void {
    if (signal.aborted) return;
    // Its own function object, so that subscribing the same listener twice works.
    const own = (value: T) => listener(value);
    this.#listeners.add(own);
    signal.addEventListener('abort', () => this.#listeners.delete(own), { once: true });
    own(this.#value);
  }
}
