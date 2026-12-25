import { setTimeout as wait } from 'node:timers/promises';

/** What it takes to start a browser. */
export interface Start {
  readonly program: string;
  /** The folder with the extension. */
  readonly extension: string;
  /** An empty folder. */
  readonly profile: string;
  readonly proxyPort: number;
  /** Gets what stops the browser right after the start, so that it is stopped even if something goes wrong then. */
  readonly cleanup: AsyncDisposableStack;
}

/** What the scenario needs from a browser. `chrome.ts` and `firefox.ts` implement it. */
export interface Driver {
  /** Installs the extension, or reloads it if it is there already. Returns the address its pages start with. */
  loadExtension(): Promise<string>;
  newPage(options: NewPage): Promise<Page>;
  /** Errors and warnings from pages, content scripts and extension pages since the last call. */
  takeProblems(): Promise<string[]>;
}

export interface NewPage {
  readonly width: number;
  readonly height: number;
  /** Opens the tab behind the one that is showing now. */
  readonly isInBackground?: boolean;
}

/** One tab. Disposing of it closes it. */
export interface Page extends AsyncDisposable {
  /** Loads an address and waits until that is done. */
  load(url: string): Promise<void>;
  /** Runs a JavaScript expression in the page. Its result comes back by way of JSON. */
  evaluate(expression: string): Promise<unknown>;
  /** Real input, as from a mouse and a keyboard, one action right after the other. */
  input(actions: readonly Action[]): Promise<void>;
  /** Pretends that the user prefers light or dark pages. */
  setColors(scheme: ColorScheme): Promise<void>;
  /** A PNG file. */
  screenshot(): Promise<Buffer>;
  /** Not for extension pages: Firefox does not allow it. */
  bringToFront(): Promise<void>;
}

export type ColorScheme = 'light' | 'dark';

export type Action =
  /** A click is the other two, one right after the other. */
  | { readonly type: 'click' | 'mouse down' | 'mouse up'; readonly x: number; readonly y: number }
  | { readonly type: 'press' | 'release'; readonly key: Key };

/** A key as Chrome (`key`, `code`, `keyCode`, `text`) and Firefox (`webdriver`) want it described. */
export interface Key {
  readonly key: string;
  readonly code: string;
  readonly keyCode: number;
  readonly text?: string;
  readonly webdriver: string;
}

export const KEYS = {
  Alt: { key: 'Alt', code: 'AltLeft', keyCode: 18, webdriver: '\uE00A' },
  Shift: { key: 'Shift', code: 'ShiftLeft', keyCode: 16, webdriver: '\uE008' },
  Tab: { key: 'Tab', code: 'Tab', keyCode: 9, webdriver: '\uE004' },
  Enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r', webdriver: '\uE006' },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ', webdriver: ' ' },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37, webdriver: '\uE012' },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38, webdriver: '\uE013' },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39, webdriver: '\uE014' },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, webdriver: '\uE015' },
} as const satisfies Record<string, Key>;

export function tap(key: Key): Action[] {
  return [
    { type: 'press', key },
    { type: 'release', key },
  ];
}

/** Holds the modifiers one after the other, as a person would, and lets go of them in the opposite order. */
export function chord(modifiers: readonly Key[], ...keys: readonly Key[]): Action[] {
  return [
    ...modifiers.map((key): Action => ({ type: 'press', key })),
    ...keys.flatMap(tap),
    ...modifiers.toReversed().map((key): Action => ({ type: 'release', key })),
  ];
}

/** Small letters and spaces only. */
export function type(text: string): Action[] {
  return Array.from(text).flatMap((letter) => {
    if (letter === ' ') return tap(KEYS.Space);
    const capital = letter.toUpperCase();
    const keyCode = capital.charCodeAt(0);
    return tap({ key: letter, code: `Key${capital}`, keyCode, text: letter, webdriver: letter });
  });
}

/** Turns an expression into one whose result is JSON, which both browsers hand over in the same way. */
export function asJson(expression: string): string {
  return `(async () => JSON.stringify((await (${expression})) ?? null))()`;
}

const PATIENCE_MS = 5000;

/** Asks again and again until the answer is right. Fails with the last answer when time runs out. */
export async function until<T>(
  what: string,
  ask: () => Promise<T>,
  isRight: (answer: T) => boolean,
): Promise<T> {
  const deadline = performance.now() + PATIENCE_MS;
  for (;;) {
    const answer = await ask();
    if (isRight(answer)) return answer;
    if (performance.now() > deadline)
      throw new Error(`Waited in vain for this: ${what}\nLast seen: ${JSON.stringify(answer)}`);
    await wait(20);
  }
}
