import type { Gesture, GestureDesk } from '../page-actions/gesture.ts';
import type { InputHub } from './input-hub.ts';

export interface KeyCombo {
  /** The key itself, as in `KeyboardEvent.code`: "ArrowUp" is the arrow key, never the number pad. */
  readonly code: string;
  readonly alt?: boolean;
  readonly ctrl?: boolean;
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
 * Three things browsers do (docs/research/key-check-published-shortcuts.md) shape this code:
 * - Chrome on Windows can send a repeat of a held key as if it were a new press. So we remember which keys are
 *   down instead of trusting `event.repeat`.
 * - When Alt is let go first, the held arrow goes on repeating as a plain arrow. So a key that started a
 *   shortcut stays ours until it is let go, whatever happens to the modifiers.
 * - Pressing and releasing Alt by itself moves the focus to the browser's menu. Because the page has cancelled
 *   the arrow, the browser may think that this is what happened. So the release of Alt is cancelled as well.
 */
export function listenForShortcuts(
  shortcuts: readonly Shortcut[],
  { input, gestures, isActive }: ShortcutEnv,
  signal: AbortSignal,
): void {
  const held = new Set<string>();
  let wasAltUsed = false;

  const onKey = (event: KeyboardEvent): boolean => {
    if (event.type === 'keyup') {
      if (event.key === 'Alt' && wasAltUsed) {
        wasAltUsed = false;
        event.preventDefault();
      }
      return held.delete(event.code);
    }
    if (held.has(event.code)) {
      event.preventDefault();
      return true;
    }
    if (event.type !== 'keydown' || event.repeat || event.isComposing || !isActive()) return false;
    const shortcut = shortcuts.find(({ combo }) => matches(event, combo));
    if (shortcut === undefined) return false;
    const gesture = gestures.accept(event);
    if (gesture === null) return false;
    held.add(event.code);
    wasAltUsed = event.altKey;
    event.preventDefault();
    shortcut.run(gesture);
    return true;
  };

  input.handle('shortcuts', { key: onKey }, signal);
  // In another window we would miss the moment the keys are let go.
  const forget = () => {
    held.clear();
    wasAltUsed = false;
  };
  window.addEventListener('blur', forget, { signal });
}

const KEY_NAMES: Readonly<Record<string, string>> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  PageUp: 'Page Up',
  PageDown: 'Page Down',
};

/** "Alt+Shift+↑" */
export function describeCombo({ code, alt, ctrl, shift }: KeyCombo): string {
  const modifiers = [ctrl === true && 'Ctrl', alt === true && 'Alt', shift === true && 'Shift'];
  return [...modifiers.filter((name) => name !== false), KEY_NAMES[code] ?? code].join('+');
}

/** Exactly these modifiers and no others. */
function matches(
  event: KeyboardEvent,
  { code, alt = false, ctrl = false, shift = false }: KeyCombo,
): boolean {
  return (
    event.code === code &&
    event.altKey === alt &&
    event.ctrlKey === ctrl &&
    event.shiftKey === shift &&
    !event.metaKey &&
    !event.getModifierState('AltGraph')
  );
}
