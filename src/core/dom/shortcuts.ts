import type { Gesture, GestureDesk } from '../page-actions/gesture.ts';
import type { InputHub, Verdict } from './input-hub.ts';

export interface KeyCombo {
  /** The key itself, as in `KeyboardEvent.code`: "ArrowUp" is the arrow key, never the number pad. */
  readonly code: string;
  readonly alt?: boolean;
  readonly shift?: boolean;
}

export interface Shortcut {
  readonly combo: KeyCombo;
  readonly run: (gesture: Gesture) => void;
}

export interface ShortcutEnv {
  readonly input: InputHub;
  readonly gestures: GestureDesk;
  /** While this says `false`, the page gets all keys. */
  readonly isActive: () => boolean;
}

/**
 * Listens for shortcuts in the page. A shortcut's key presses never reach the page; nothing is stored or logged.
 *
 * The hub keeps the key of a shortcut until it is let go. That also covers a user who lets go of Alt first: the
 * arrow then goes on repeating as a plain arrow, which would move the cursor.
 *
 * Pressing and releasing Alt by itself moves the focus to the menu of Chrome on Windows. The press of the arrow
 * was cancelled, so Chrome may believe that nothing else was pressed. Two things prevent this: the hub does not
 * cancel the release of the arrow, and the release of Alt is cancelled here. The evidence is in
 * docs/research/key-check-published-shortcuts.md.
 */
export function listenForShortcuts(
  shortcuts: readonly Shortcut[],
  { input, gestures, isActive }: ShortcutEnv,
  signal: AbortSignal,
): void {
  let wasAltUsed = false;

  const onKey = (event: KeyboardEvent): Verdict => {
    if (event.type === 'keyup' && event.key === 'Alt' && wasAltUsed) {
      wasAltUsed = false;
      event.preventDefault();
    }
    if (event.type !== 'keydown' || event.repeat || event.isComposing || !isActive()) return 'pass';
    const shortcut = shortcuts.find(({ combo }) => matches(event, combo));
    if (shortcut === undefined) return 'pass';
    const gesture = gestures.accept(event, signal);
    if (gesture === null) return 'pass';
    wasAltUsed = event.altKey;
    shortcut.run(gesture);
    return 'swallow';
  };

  input.handle('shortcuts', { key: onKey }, signal);
  // Alt may be let go in another window.
  window.addEventListener('blur', () => (wasAltUsed = false), { signal });
}

const KEY_NAMES: Readonly<Record<string, string>> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  PageUp: 'Page Up',
  PageDown: 'Page Down',
};

/** "Alt+Shift+↑" */
export function describeCombo({ code, alt = false, shift = false }: KeyCombo): string {
  return [...(alt ? ['Alt'] : []), ...(shift ? ['Shift'] : []), KEY_NAMES[code] ?? code].join('+');
}

/** Exactly these modifiers and no others. */
function matches(event: KeyboardEvent, { code, alt = false, shift = false }: KeyCombo): boolean {
  return (
    event.code === code &&
    event.altKey === alt &&
    event.shiftKey === shift &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.getModifierState('AltGraph')
  );
}
