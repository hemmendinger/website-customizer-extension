/**
 * The one place that sees key presses and clicks before the page does.
 *
 * Page and extension get the same events, and listeners on `window` run in the order in which they were added.
 * The hub is created while the document is still empty, so it comes first. The order between our own parts is
 * written down here, so it does not depend on which part happened to start first.
 */

/** In the order in which they are offered an event. */
const LAYERS = ['shortcuts', 'menu-session', 'toolbar'] as const;
export type InputLayer = (typeof LAYERS)[number];

/** Each returns `true` to keep the event from everyone after it, the page included. */
export interface InputHandlers {
  /** For keydown, keypress and keyup. */
  readonly key?: (event: KeyboardEvent) => boolean;
  /** For mousedown, click, auxclick and dblclick. */
  readonly mouse?: (event: MouseEvent) => boolean;
}

export interface InputHub {
  handle(layer: InputLayer, handlers: InputHandlers, signal: AbortSignal): void;
}

export function createInputHub(signal: AbortSignal): InputHub {
  const layers = new Map(LAYERS.map((layer) => [layer, new Set<InputHandlers>()]));

  const offer = (event: Event, isKept: (handlers: InputHandlers) => boolean) => {
    for (const layer of layers.values()) {
      for (const handlers of [...layer]) {
        if (!isKept(handlers)) continue;
        event.stopImmediatePropagation();
        return;
      }
    }
  };

  for (const type of ['keydown', 'keypress', 'keyup'] as const) {
    const onKey = (event: KeyboardEvent) => offer(event, ({ key }) => key?.(event) ?? false);
    window.addEventListener(type, onKey, { capture: true, signal });
  }
  for (const type of ['mousedown', 'click', 'auxclick', 'dblclick'] as const) {
    const onMouse = (event: MouseEvent) => offer(event, ({ mouse }) => mouse?.(event) ?? false);
    window.addEventListener(type, onMouse, { capture: true, signal });
  }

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
