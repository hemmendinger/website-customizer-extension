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
  /** `null` unless the browser itself produced the event, which a page's script cannot fake. */
  accept(event: Event): Gesture | null;
  /** `true` once per gesture, and only shortly after it. */
  redeem(gesture: Gesture): boolean;
  isFromUser(event: Event): boolean;
}

/** Long enough to wait for an earlier command to finish, too short to surprise anyone. */
const LIFETIME_MS = 2000;

/** Tests replace `isFromUser`, because made-up events are all they can send. */
export function createGestureDesk(isFromUser: (event: Event) => boolean): GestureDesk {
  const acceptedAt = new WeakMap<Gesture, number>();
  return {
    isFromUser,
    accept(event) {
      if (!isFromUser(event)) return null;
      const gesture = {} as Gesture;
      acceptedAt.set(gesture, performance.now());
      return gesture;
    },
    redeem(gesture) {
      const at = acceptedAt.get(gesture);
      acceptedAt.delete(gesture);
      return at !== undefined && performance.now() - at <= LIFETIME_MS;
    },
  };
}
