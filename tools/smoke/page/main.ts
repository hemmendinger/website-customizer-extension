/// <reference lib="dom" />
import { installFakeClaude } from '../../../src/sites/claude/fixtures/fake-claude.ts';

/** Runs in the test browser, as the page's own script. */

export interface PageState {
  /** How many of our toolbars are on the page. */
  readonly toolbars: number;
  /** Whether the toolbar is right behind the model button that is on the page now. */
  readonly isInPlace: boolean;
  readonly buttons: readonly ButtonState[];
  /** What the toolbar says at the moment. */
  readonly message: string;
  readonly boxSize: string;
  /** Before the toolbar came. */
  readonly boxSizeAtStart: string;
  readonly modelButtonSize: string;
  /** "message box", "toolbar: Opus 5.6", or the tag name of something else. */
  readonly focus: string;
  readonly text: string;
  /** The number of characters in front of the cursor. `null` when it is not in the message box. */
  readonly cursor: number | null;
  /** "Opus 5.6 Medium" */
  readonly selection: string;
  /** The page's menus, including those that are still fading out. */
  readonly menus: number;
  /** In how many frames so far something of a menu could be seen. */
  readonly framesWithMenu: number;
  /** Key presses that the page saw while one of its menus was open. */
  readonly keysInMenus: readonly string[];
  readonly seen: readonly string[];
  readonly done: readonly string[];
  readonly sentMessages: number;
}

export interface ButtonState {
  readonly name: string;
  readonly isPressed: boolean;
  /** Whether the mouse would hit it. */
  readonly isInReach: boolean;
  readonly height: number;
  /** The middle of the button. */
  readonly x: number;
  readonly y: number;
}

const fake = installFakeClaude();
const boxSizeAtStart = sizeOf(document.querySelector('fieldset'));
const keysInMenus: string[] = [];

window.addEventListener(
  'keydown',
  ({ key }) => {
    if (fake.openMenus > 0) keysInMenus.push(key);
  },
  { capture: true },
);

let framesWithMenu = 0;
const look = () => {
  const parts = [...document.querySelectorAll('[data-base-ui-portal] *')];
  if (parts.some((part) => part.checkVisibility({ opacityProperty: true }))) framesWithMenu++;
  requestAnimationFrame(look);
};
look();

function sizeOf(element: Element | null): string {
  const box = element?.getBoundingClientRect();
  return box === undefined ? 'not on the page' : `${box.width} × ${box.height}`;
}

function toolbars(): Element[] {
  return [...document.querySelectorAll('website-customizer-toolbar')];
}

function nameOf(element: Element | null | undefined): string {
  return element?.getAttribute('aria-label') ?? element?.textContent ?? '';
}

function buttonElements(): HTMLButtonElement[] {
  return toolbars().flatMap((toolbar) => [...(toolbar.shadowRoot?.querySelectorAll('button') ?? [])]);
}

function describeButton(button: HTMLButtonElement): ButtonState {
  const { x: left, y: top, width, height } = button.getBoundingClientRect();
  const [x, y] = [left + width / 2, top + height / 2];
  const toolbar = button.getRootNode() as ShadowRoot;
  return {
    name: nameOf(button),
    isPressed: button.getAttribute('aria-pressed') === 'true',
    // Asked for an element of the toolbar, Firefox does not mind if something of the page lies over it.
    isInReach: document.elementFromPoint(x, y) === toolbar.host && toolbar.elementFromPoint(x, y) === button,
    height,
    x,
    y,
  };
}

/** What a script of the page could try: it makes up a click on one of our buttons, and our shortcut. */
function makeUpInput(buttonName: string): void {
  const options = { bubbles: true, cancelable: true, composed: true };
  const button = buttonElements().find((each) => nameOf(each) === buttonName);
  button?.click();
  button?.dispatchEvent(new PointerEvent('click', options));
  fake.editor.dispatchEvent(
    new KeyboardEvent('keydown', {
      ...options,
      key: 'ArrowUp',
      code: 'ArrowUp',
      altKey: true,
      shiftKey: true,
    }),
  );
}

/**
 * How every part of the toolbar looks, its frame included, such as "part 5, opacity: 0.8". Where it is does not
 * count, because the page's own buttons may push it aside.
 */
function toolbarStyles(): string[] {
  const parts = toolbars().flatMap((toolbar) => [
    toolbar,
    ...(toolbar.shadowRoot?.querySelectorAll('*') ?? []),
  ]);
  return parts.flatMap((part, index) => {
    const style = getComputedStyle(part);
    const names = [...style].filter((name) => !/^(inset|left|right|top|bottom)/.test(name));
    return names.map((name) => `part ${index}, ${name}: ${style.getPropertyValue(name)}`);
  });
}

function focus(): string {
  const { activeElement } = document;
  if (activeElement === fake.editor) return 'message box';
  if (activeElement !== null && toolbars().includes(activeElement))
    return `toolbar: ${nameOf(activeElement.shadowRoot?.activeElement)}`;
  return activeElement?.tagName ?? 'nothing';
}

function cursor(): number | null {
  const selection = getSelection();
  if (!selection?.focusNode || !fake.editor.contains(selection.focusNode)) return null;
  const before = document.createRange();
  before.setStart(fake.editor, 0);
  before.setEnd(selection.focusNode, selection.focusOffset);
  return before.toString().length;
}

function state(): PageState {
  return {
    toolbars: toolbars().length,
    isInPlace: toolbars().some((toolbar) => toolbar === fake.modelButton().nextElementSibling),
    buttons: buttonElements().map(describeButton),
    message: toolbars()[0]?.shadowRoot?.querySelector(':popover-open')?.textContent ?? '',
    boxSize: sizeOf(document.querySelector('fieldset')),
    boxSizeAtStart,
    modelButtonSize: sizeOf(fake.modelButton()),
    focus: focus(),
    text: fake.editor.textContent,
    cursor: cursor(),
    selection: fake.label.replace('Model: ', ''),
    menus: document.querySelectorAll('[role="menu"]').length,
    framesWithMenu,
    keysInMenus,
    seen: fake.seen,
    done: fake.done,
    sentMessages: fake.sentMessages,
  };
}

Object.assign(window, { fake, state, makeUpInput, toolbarStyles });
