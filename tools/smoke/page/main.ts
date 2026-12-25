/// <reference lib="dom" />
import { installFakeClaude } from '../../../src/sites/claude/fixtures/fake-claude.ts';

/** Runs in the test browser, as the page's own script. */

export interface PageState {
  /** How many of our toolbars are on the page. */
  readonly toolbars: number;
  /** Whether the toolbar is in the same row as the model button that is on the page now. */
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
  readonly openMenus: number;
  /** Key presses that the page saw while one of its menus was open. */
  readonly keysInMenus: readonly string[];
  readonly seen: readonly string[];
  readonly done: readonly string[];
  readonly sentMessages: number;
}

export interface ButtonState {
  readonly name: string;
  readonly isPressed: boolean;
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

function buttons(): ButtonState[] {
  return toolbars().flatMap((toolbar) =>
    [...(toolbar.shadowRoot?.querySelectorAll('button') ?? [])].map((button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      const isPressed = button.getAttribute('aria-pressed') === 'true';
      return { name: nameOf(button), isPressed, height, x: x + width / 2, y: y + height / 2 };
    }),
  );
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
    isInPlace: toolbars().some((toolbar) => toolbar.parentNode === fake.modelButton().parentNode),
    buttons: buttons(),
    message: toolbars()[0]?.shadowRoot?.querySelector(':popover-open')?.textContent ?? '',
    boxSize: sizeOf(document.querySelector('fieldset')),
    boxSizeAtStart,
    modelButtonSize: sizeOf(fake.modelButton()),
    focus: focus(),
    text: fake.editor.textContent,
    cursor: cursor(),
    selection: fake.label.replace('Model: ', ''),
    openMenus: fake.openMenus,
    keysInMenus,
    seen: fake.seen,
    done: fake.done,
    sentMessages: fake.sentMessages,
  };
}

Object.assign(window, { fake, state });
