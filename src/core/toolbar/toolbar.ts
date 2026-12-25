import type { InputHub } from '../dom/input-hub.ts';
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
 * - For the keyboard it is one tab stop with arrow keys inside, as the ARIA toolbar pattern asks for.
 */
export interface Toolbar {
  /** Reserves a place in the toolbar. Sections appear in the order of their numbers. */
  addSection(order: number, signal: AbortSignal): ToolbarSection;
  /** Puts the toolbar in front of an element of the page, or takes it off the page. */
  placeBefore(anchor: Element | null): void;
  /** Whether it is on the page right now. */
  readonly isPlaced: boolean;
  /** Shows a short message for a few seconds. Screen readers announce it. */
  say(message: string): void;
}

export interface ToolbarSection {
  show(buttons: readonly ToolbarButton[]): void;
}

export interface ToolbarButton {
  /** Tells buttons of a section apart from one `show` to the next, so that a focused button keeps the focus. */
  readonly key: string;
  readonly face: string | { readonly icon: ToolbarIcon; readonly name: string };
  readonly hint?: string;
  /** For buttons that are on or off. */
  readonly isPressed?: boolean;
  /** Stays reachable with the keyboard, so that the hint can say why. */
  readonly isDisabled?: boolean;
  readonly onPress: (gesture: Gesture) => void;
}

const ICONS = {
  'arrow-up': 'M8 13V3M4 7l4-4 4 4',
  'arrow-down': 'M8 3v10M4 9l4 4 4-4',
} as const;
export type ToolbarIcon = keyof typeof ICONS;

/** Also how leftovers of an earlier instance are recognised. */
export const TOOLBAR_TAG = 'website-customizer-toolbar';
const MESSAGE_MS = 5000;

export function createToolbar(env: {
  readonly label: string;
  readonly input: InputHub;
  readonly gestures: GestureDesk;
  readonly signal: AbortSignal;
}): Toolbar {
  const { label, input, gestures, signal } = env;
  const current = new WeakMap<Element, ToolbarButton>();
  let messageTimer: ReturnType<typeof setTimeout> | undefined;

  // After an extension reload, the toolbar of the previous instance may still be on the page.
  for (const leftover of document.querySelectorAll(TOOLBAR_TAG)) leftover.remove();

  const host = document.createElement(TOOLBAR_TAG);
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = css;
  const bar = element('div', 'buttons', { role: 'toolbar', 'aria-label': label });
  const bubble = element('div', 'bubble', { popover: 'manual', 'aria-hidden': 'true' });
  const announcement = element('div', 'announcement', { role: 'status' });
  root.append(style, bar, bubble, announcement);

  const allButtons = () => [...bar.querySelectorAll('button')];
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

  const onKey = (event: KeyboardEvent): boolean => {
    const button = buttonOf(event);
    if (button === null) return false;
    if (event.key === 'Enter' || event.key === ' ') {
      // The browser turns these into a click on the button, which arrives below. Holding the key is one press.
      if (event.repeat) event.preventDefault();
      return true;
    }
    if (event.type !== 'keydown' || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey)
      return false;
    const next = neighbour(allButtons(), button, event.key);
    if (next === undefined) return false;
    event.preventDefault();
    setTabStop(next);
    focusElement(next);
    return true;
  };

  const onMouse = (event: MouseEvent): boolean => {
    if (!event.composedPath().includes(host)) return false;
    if (event.type === 'mousedown') {
      // Leaves the focus alone. The page may see this one: it closes menus that are open elsewhere.
      event.preventDefault();
      return false;
    }
    const button = event.type === 'click' ? buttonOf(event) : null;
    const pressed = button === null ? undefined : current.get(button);
    if (button !== null && pressed !== undefined && pressed.isDisabled !== true) {
      const gesture = gestures.accept(event);
      if (gesture !== null) {
        setTabStop(button);
        pressed.onPress(gesture);
      }
    }
    return true;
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
    placeBefore(anchor) {
      if (signal.aborted) return;
      if (anchor === null) host.remove();
      // Anywhere in the same row will do: the page may put something of its own in between.
      else if (host.parentNode !== anchor.parentNode) anchor.before(host);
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
    addSection(order, until) {
      const section = element('div', 'section', { 'data-order': String(order) });
      const later = [...bar.children].find((other) => Number(other.getAttribute('data-order')) > order);
      if (!until.aborted) bar.insertBefore(section, later ?? null);
      until.addEventListener(
        'abort',
        () => {
          section.remove();
          setTabStop(null);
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
            current.set(node, button);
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
    if (node.childElementCount === 0) node.append(icon(face.icon));
    node.setAttribute('aria-label', face.name);
  }
  setOrRemove(node, 'title', hint);
  setOrRemove(node, 'aria-pressed', isPressed === undefined ? undefined : String(isPressed));
  setOrRemove(node, 'aria-disabled', isDisabled === true ? 'true' : undefined);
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

function icon(name: ToolbarIcon): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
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
