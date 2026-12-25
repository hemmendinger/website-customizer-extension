/**
 * The one place that sees key presses and clicks before the page does.
 *
 * Page and extension get the same events, and listeners on `window` run in the order in which they were added.
 * The hub is created while the document is still empty, so it comes first. The order between our own parts is
 * written down here, so it does not depend on which part happened to start first.
 */

/** In the order in which they are offered an event. The toolbar comes before the menu that may lie over it. */
const LAYERS = ['shortcuts', 'toolbar', 'menu-session'] as const;
export type InputLayer = (typeof LAYERS)[number];

/** What one of our parts wants done with an event. */
export type Verdict =
  /** Not ours. The next part is asked, and in the end the page gets it. */
  | 'pass'
  /** Ours. Nobody else gets it, but the browser still does what it always does with it. */
  | 'keep'
  /** Ours, and the browser does nothing with it either. A key then stays ours until it is let go. */
  | 'swallow';

export interface InputHandlers {
  readonly key?: (event: KeyboardEvent) => Verdict;
  readonly mouse?: (event: MouseEvent) => Verdict;
}

export interface InputHub {
  handle(layer: InputLayer, handlers: InputHandlers, signal: AbortSignal): void;
}

const KEY_EVENTS = ['keydown', 'keypress', 'keyup'] as const;
const MOUSE_EVENTS = [
  'pointerdown',
  'mousedown',
  'pointerup',
  'mouseup',
  'click',
  'auxclick',
  'dblclick',
] as const;

export function createInputHub(signal: AbortSignal): InputHub {
  const layers = new Map(LAYERS.map((layer) => [layer, new Set<InputHandlers>()]));

  /**
   * Swallowed keys that are still down. Whoever swallowed one may be done long before the user lets go, and a
   * held Enter would then go on repeating into the message box and send the message.
   */
  const heldKeys = new Set<string>();

  const ask = (question: (handlers: InputHandlers) => Verdict | undefined): Verdict => {
    for (const layer of layers.values()) {
      for (const handlers of [...layer]) {
        const verdict = question(handlers) ?? 'pass';
        if (verdict !== 'pass') return verdict;
      }
    }
    return 'pass';
  };

  const carryOut = (verdict: Verdict, event: Event) => {
    if (verdict !== 'pass') event.stopImmediatePropagation();
    if (verdict === 'swallow') event.preventDefault();
  };

  const onKey = (event: KeyboardEvent) => {
    // On-screen keyboards may leave the code empty.
    const id = event.code || event.key;
    if (event.type === 'keyup' && heldKeys.delete(id)) {
      // Not cancelled, because the browser has to know that the key is up. See shortcuts.ts.
      carryOut('keep', event);
      return;
    }
    // `event.repeat` would not do: Chrome on Windows can send a repeat as if it were a new press.
    const verdict = heldKeys.has(id) ? 'swallow' : ask(({ key }) => key?.(event));
    if (verdict === 'swallow' && event.type === 'keydown') heldKeys.add(id);
    carryOut(verdict, event);
  };

  const onMouse = (event: MouseEvent) => {
    carryOut(
      ask(({ mouse }) => mouse?.(event)),
      event,
    );
  };

  for (const type of KEY_EVENTS) window.addEventListener(type, onKey, { capture: true, signal });
  for (const type of MOUSE_EVENTS) window.addEventListener(type, onMouse, { capture: true, signal });
  // In another window we would not notice when a key is let go.
  window.addEventListener('blur', () => heldKeys.clear(), { signal });

  return {
    handle(layer, handlers, until) {
      if (until.aborted) return;
      // Its own object, so that handling the same handlers twice works.
      const own = { ...handlers };
      layers.get(layer)?.add(own);
      until.addEventListener('abort', () => layers.get(layer)?.delete(own), { once: true });
    },
  };
}
