/** Stands in for browser features that jsdom lacks. vitest.config.ts loads it before every test of page code. */

/** On popovers that are open, in place of `:popover-open`. */
export const OPEN_POPOVER = 'data-open-popover';

Object.assign(HTMLElement.prototype, {
  showPopover(this: HTMLElement) {
    // Browsers refuse this as well.
    if (!this.isConnected) throw new DOMException('Not on the page.', 'InvalidStateError');
    this.setAttribute(OPEN_POPOVER, '');
  },
  hidePopover(this: HTMLElement) {
    this.removeAttribute(OPEN_POPOVER);
  },
  /** jsdom lays nothing out, so there is nothing to scroll either. */
  scrollIntoView: () => undefined,
});
