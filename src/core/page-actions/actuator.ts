/**
 * The only functions that act on a page. Lint forbids these calls in every other file, and the bundle guard
 * counts them in the finished build.
 *
 * Who may call them, and on what, is decided by the callers: `menu-driver.ts` for the page's own elements, and
 * `core/toolbar/toolbar.ts` for ours.
 */

let isClicking = false;

export function clickElement(element: HTMLElement): void {
  isClicking = true;
  element.click();
  isClicking = false;
}

/** Whether the event that is being handled right now comes from one of our own clicks. */
export function isOwnClick(): boolean {
  return isClicking;
}

export function focusElement(element: HTMLElement): void {
  element.focus({ preventScroll: true });
}

export function blurElement(element: HTMLElement): void {
  element.blur();
}
