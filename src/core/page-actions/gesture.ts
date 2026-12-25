declare const proof: unique symbol;

/**
 * Proof that the user has just pressed one of our buttons or shortcuts.
 *
 * Every action on a page costs one gesture. Code that runs by itself (at start-up, on a timer, after a settings
 * change or a message) has none, so it cannot act on the page even by mistake.
 */
export interface Gesture {
  readonly [proof]: true;
}

export interface GestureDesk {
  /**
   * Trades a click or key press for a gesture. `null` when a script made the event up.
   * `owner` is the signal of the feature that was asked for something. Once it aborts, the gesture is void.
   */
  accept(event: Event, owner: AbortSignal): Gesture | null;
  /**
   * Takes a gesture back: once, and only shortly after it was made. Returns its owner, because what is done in
   * return has to end with the feature that wanted it. `null` when the gesture is not good any more.
   */
  redeem(gesture: Gesture): AbortSignal | null;
}

/** Long enough to wait for an earlier command to finish, too short to surprise anyone. */
const LIFETIME_MS = 2000;

/**
 * `isAlive` says whether the extension is still there: after a reload, its old script lives on in open pages.
 * Only tests replace `isFromBrowser`, because events that a script made up are all they can send.
 */
export function createGestureDesk(
  isAlive: () => boolean,
  isFromBrowser: (event: Event) => boolean = (event) => event.isTrusted,
): GestureDesk {
  const accepted = new WeakMap<Gesture, { readonly at: number; readonly owner: AbortSignal }>();
  return {
    accept(event, owner) {
      if (!isFromBrowser(event) || !isAlive()) return null;
      const gesture = {} as Gesture;
      accepted.set(gesture, { at: performance.now(), owner });
      return gesture;
    },
    redeem(gesture) {
      const entry = accepted.get(gesture);
      accepted.delete(gesture);
      const isGood =
        entry !== undefined && !entry.owner.aborted && performance.now() - entry.at <= LIFETIME_MS;
      return isGood ? entry.owner : null;
    },
  };
}
