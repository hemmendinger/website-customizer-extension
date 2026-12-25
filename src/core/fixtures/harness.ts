import { afterEach, vi } from 'vitest';
import { createInputHub, type InputHub } from '../dom/input-hub.ts';
import { createGestureDesk, type Gesture, type GestureDesk } from '../page-actions/gesture.ts';

/** Small helpers that several tests share. */

const cleanUps: (() => void)[] = [];
afterEach(() => {
  while (cleanUps.length > 0) cleanUps.pop()?.();
});

/** Undoes something after the current test, last things first. */
export function onCleanUp(undo: () => void): void {
  cleanUps.push(undo);
}

/** Ends with the current test. */
export function testSignal(): AbortSignal {
  const controller = new AbortController();
  onCleanUp(() => controller.abort());
  return controller.signal;
}

/** From here on the clock jumps from one timer or frame to the next, so nobody has to wait for anything. */
export function letTimeFly(): void {
  vi.useFakeTimers();
  vi.setTimerTickMode('nextTimerAsync');
  onCleanUp(() => vi.useRealTimers());
}

export function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Waits until `check` stops throwing. */
export async function eventually(check: () => void): Promise<void> {
  const deadline = performance.now() + 10_000;
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (performance.now() > deadline) throw error;
    }
    await pause(10);
  }
}

/** Keeps expected warnings out of the test output. */
export function silenceWarnings(): void {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  onCleanUp(() => warn.mockRestore());
}

export interface TestInput {
  readonly input: InputHub;
  readonly gestures: GestureDesk;
  readonly signal: AbortSignal;
}

/** Made-up events are the only ones a test can send, so here they all count as the user's. */
export function startInput(isFromUser: (event: Event) => boolean = () => true): TestInput {
  const signal = testSignal();
  return { input: createInputHub(signal), gestures: createGestureDesk(isFromUser), signal };
}

export function newGesture(gestures: GestureDesk): Gesture {
  const gesture = gestures.accept(new Event('click'));
  if (gesture === null) throw new Error('This desk accepts no made-up events.');
  return gesture;
}

/** Sends one keyboard event to whatever has the focus. Returns `false` when its default action was cancelled. */
export function sendKey(type: 'keydown' | 'keyup', code: string, options: KeyboardEventInit = {}): boolean {
  let target: Element = document.activeElement ?? document.body;
  while (target.shadowRoot?.activeElement) target = target.shadowRoot.activeElement;
  const key = code.replace(/^Key/, '');
  return target.dispatchEvent(
    new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true, composed: true, ...options }),
  );
}
