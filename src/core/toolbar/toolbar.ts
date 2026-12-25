import type { InputHub, Verdict } from '../dom/input-hub.ts';
import { focusElement } from '../page-actions/actuator.ts';
import type { Gesture, GestureDesk } from '../page-actions/gesture.ts';
import css from './toolbar.css?inline';

/**
 * Our own row of buttons inside somebody else's page.
 *
 * Features only say which buttons they want; everything else is handled here:
 *
 * - The page's styles stay out (shadow root), apart from text colour and font, which are inherited.
 * - Clicks, Enter and Space on our buttons are kept from the page, whose message box might take them for its own.
 * - A mouse click leaves the focus where it is, so the user can go on typing.
 * - A click counts even if the menu that an earlier one has opened lies over the button by now.
 * - For the keyboard it is one tab stop with arrow keys inside, as the ARIA toolbar pattern asks for.
 * - The focus stays in the toolbar when a feature starts anew with other buttons.
 */
export interface Toolbar {
  /** Reserves a place for a feature. Sections appear in the order of their numbers and go when `owner` aborts. */
  addSection(order: number, owner: AbortSignal): ToolbarSection;
  /** Puts the toolbar behind an element of the page, or takes it off the page. */
  placeAfter(anchor: Element | null): void;
  /** Whether it is on the page right now. */
  readonly isPlaced: boolean;
  /** Shows a short message for a few seconds. Screen readers announce it. */
  say(message: string): void;
}

export interface ToolbarSection {
  show(buttons: readonly ToolbarButton[]): void;
}

export interface ToolbarButton {
  /** By this a button is recognised when the section is shown again, so that a focused one keeps the focus. */
  readonly key: string;
  /** A text, or else an icon (an SVG path in a box of 16 by 16) and what it is called. */
  readonly face: string | { readonly icon: string; readonly name: string };
  readonly hint?: string;
  /** For buttons that are on or off. */
  readonly isPressed?: boolean;
  /** Looks disabled, but can still be reached and pressed. The feature then says why nothing happens. */
  readonly isDisabled?: boolean;
  readonly onPress: (gesture: Gesture) => void;
}

/** Also how leftovers of an earlier instance are recognised. */
export const TOOLBAR_TAG = 'website-customizer-toolbar';
const MESSAGE_MS = 5000;

export function createToolbar({
  label,
  input,
  gestures,
  isMenuOurs,
  signal,
}: {
  readonly label: string;
  readonly input: InputHub;
  readonly gestures: GestureDesk;
  /** Whether we have a menu of the page open. The page would close it at the first click beside it. */
  readonly isMenuOurs: () => boolean;
  readonly signal: AbortSignal;
}): Toolbar {
  /** What each button stands for, and the feature it belongs to. */
  const assigned = new WeakMap<Element, { readonly button: ToolbarButton; readonly owner: AbortSignal }>();
  let messageTimer: ReturnType<typeof setTimeout> | undefined;

  // After an extension reload, the toolbar of the previous instance may still be on the page.
  for (const leftover of document.querySelectorAll(TOOLBAR_TAG)) leftover.remove();

  const host = document.createElement(TOOLBAR_TAG);
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = css;
  const bar = element('div', 'buttons', { role: 'toolbar', 'aria-label': label });
  // Firefox would make it a tab stop of its own as soon as there is something to scroll.
  const scroller = element('div', 'scroller', { tabindex: '-1' });
  scroller.append(bar);
  const bubble = element('div', 'bubble', { popover: 'manual', 'aria-hidden': 'true' });
  const announcement = element('div', 'announcement', { role: 'status' });
  root.append(style, scroller, bubble, announcement);

  const allButtons = () => [...bar.querySelectorAll('button')];
  const keyOf = (button: Element) => assigned.get(button)?.button.key;
  /** Exactly one button can be reached with Tab: the one used last, or else the first. */
  const setTabStop = (preferred: Element | null) => {
    const buttons = allButtons();
    const stop = buttons.find((button) => button === preferred) ?? buttons[0];
    for (const button of buttons) button.tabIndex = button === stop ? 0 : -1;
  };
  const buttonOf = (event: Event) => {
    const path = event.composedPath();
    return path.includes(host) ? (allButtons().find((button) => path.includes(button)) ?? null) : null;
  };

  const moveFocus = (next: HTMLElement) => {
    setTabStop(next);
    focusElement(next);
    // In a narrow window some of the buttons are out of sight.
    next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  const onKey = (event: KeyboardEvent): Verdict => {
    const button = buttonOf(event);
    if (button === null) return 'pass';
    // The browser turns these into a click on the button, which arrives below. Holding the key is one press.
    if (event.key === 'Enter' || event.key === ' ') return event.repeat ? 'swallow' : 'keep';
    if (event.type !== 'keydown' || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey)
      return 'pass';
    const next = neighbour(allButtons(), button, event.key);
    if (next === undefined) return 'pass';
    moveFocus(next);
    // Cancelled here and not swallowed, so that a held key moves on and on.
    event.preventDefault();
    return 'keep';
  };

  const press = (event: MouseEvent, node: Element | null) => {
    const entry = node && assigned.get(node);
    const gesture = entry && gestures.accept(event, entry.owner);
    if (!gesture) return;
    setTabStop(node);
    entry.button.onPress(gesture);
  };

  /** Where the mouse button went down, if that was on the toolbar. */
  let down: { readonly button: Element | null; readonly isCovered: boolean } | null = null;

  const onMouse = (event: MouseEvent): Verdict => {
    if (event.type === 'pointerdown') down = null;
    const isHit = event.composedPath().includes(host);
    // The menu that we have open, or an invisible layer that comes with it, may lie over the toolbar.
    const isCovered = !isHit && isMenuOurs() && isAt(host, event);
    if (!isHit && !isCovered) return 'pass';
    const button = isHit ? buttonOf(event) : (allButtons().find((each) => isAt(each, event)) ?? null);

    if (event.type === 'click' && isHit) press(event, button);
    // The browser sends that click only if the mouse has hit the button both going down and coming up. The menu
    // may come or go at any moment, so otherwise it is up to us.
    if (event.type === 'pointerdown' && event.button === 0) down = { button, isCovered };
    if (event.type === 'pointerup' && down?.button === button && (down.isCovered || isCovered))
      press(event, button);
    // Leaves the focus where it is.
    if (event.type === 'mousedown') event.preventDefault();

    // Normally the page may see that the mouse goes down here: it closes menus that the user has left open.
    const isClick = event.type.endsWith('click');
    return isClick || isMenuOurs() ? 'keep' : 'pass';
  };

  input.handle('toolbar', { key: onKey, mouse: onMouse }, signal);
  signal.addEventListener(
    'abort',
    () => {
      clearTimeout(messageTimer);
      host.remove();
    },
    { once: true },
  );

  return {
    get isPlaced() {
      return host.isConnected;
    },
    placeAfter(anchor) {
      if (signal.aborted) return;
      if (anchor === null) host.remove();
      // Anywhere in the same row will do: the page may put something of its own in between.
      else if (host.parentNode !== anchor.parentNode) anchor.after(host);
    },
    say(text) {
      clearTimeout(messageTimer);
      bubble.textContent = text;
      announcement.textContent = text;
      if (host.isConnected) bubble.showPopover();
      messageTimer = setTimeout(() => {
        bubble.hidePopover();
        announcement.textContent = '';
      }, MESSAGE_MS);
    },
    addSection(order, owner) {
      const section = element('div', 'section', { 'data-order': String(order) });
      const later = [...bar.children].find((other) => Number(other.getAttribute('data-order')) > order);
      if (!owner.aborted) bar.insertBefore(section, later ?? null);
      owner.addEventListener(
        'abort',
        () => {
          const focused = section.contains(root.activeElement) ? root.activeElement : null;
          section.remove();
          setTabStop(null);
          if (focused === null) return;
          // A feature that starts anew puts its buttons back right away. The focus belongs on the same button, or
          // else on one of the same feature, or else at least in the toolbar.
          queueMicrotask(() => {
            const successors = [
              ...bar.querySelectorAll<HTMLElement>(`[data-order="${String(order)}"] button`),
            ];
            const isSame = (button: Element) => keyOf(button) === keyOf(focused);
            const next = successors.find(isSame) ?? successors[0] ?? allButtons()[0];
            if (next !== undefined) moveFocus(next);
          });
        },
        { once: true },
      );

      const elements = new Map<string, HTMLButtonElement>();
      return {
        show(buttons) {
          const tabStop = allButtons().find((button) => button.tabIndex === 0) ?? null;
          for (const [key, old] of elements) {
            if (buttons.some((button) => button.key === key)) continue;
            old.remove();
            elements.delete(key);
          }
          buttons.forEach((button, index) => {
            const node = elements.get(button.key) ?? document.createElement('button');
            elements.set(button.key, node);
            assigned.set(node, { button, owner });
            paint(node, button);
            // Moving a button would cost it the focus, so only move those that are out of place.
            if (section.children[index] !== node) section.insertBefore(node, section.children[index] ?? null);
          });
          setTabStop(tabStop);
        },
      };
    },
  };
}

function paint(node: HTMLButtonElement, { face, hint, isPressed, isDisabled }: ToolbarButton): void {
  node.type = 'button';
  if (typeof face === 'string') {
    if (node.textContent !== face) node.textContent = face;
  } else {
    if (node.querySelector('path')?.getAttribute('d') !== face.icon) node.replaceChildren(draw(face.icon));
    node.setAttribute('aria-label', face.name);
  }
  setOrRemove(node, 'title', hint);
  setOrRemove(node, 'aria-pressed', isPressed === undefined ? undefined : String(isPressed));
  setOrRemove(node, 'aria-disabled', isDisabled === true ? 'true' : undefined);
}

/** Whether the mouse is where the element is, no matter what lies over it. */
function isAt(element: Element, { clientX, clientY }: MouseEvent): boolean {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  return clientX >= left && clientX < right && clientY >= top && clientY < bottom;
}

function neighbour(buttons: readonly HTMLElement[], from: HTMLElement, key: string): HTMLElement | undefined {
  const index = buttons.findIndex((button) => button === from);
  switch (key) {
    case 'ArrowLeft':
      return buttons.at(index - 1);
    case 'ArrowRight':
      return buttons[(index + 1) % buttons.length];
    case 'Home':
      return buttons[0];
    case 'End':
      return buttons.at(-1);
    default:
      return undefined;
  }
}

function draw(icon: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', icon);
  svg.append(path);
  return svg;
}

function element(tag: string, className: string, attributes: Readonly<Record<string, string>>): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

function setOrRemove(node: Element, name: string, value: string | undefined): void {
  if (value === undefined) node.removeAttribute(name);
  else node.setAttribute(name, value);
}
