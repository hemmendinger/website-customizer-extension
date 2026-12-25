import { parseSelection, type Selection } from '../domain/selection.ts';

/**
 * Everything the extension knows about claude.ai's markup. When the site changes, this is the file to fix.
 *
 * Elements are found by what they mean (test id, role, state, visible text), never by class names. The findings
 * behind this, with dates, are in docs/research/claude-menu-live-check.md.
 */

const MODEL_BUTTON = 'button[data-testid="model-selector-dropdown"][aria-haspopup="menu"]';
const EDITOR = '[data-testid="chat-input"]';
const MODEL_ROW = '[role="menuitemradio"][data-model-id]';
const EFFORT_ROW = '[role="menuitemradio"][data-effort-id]';
const SUBMENU_ROW = '[role="menuitem"][aria-haspopup="menu"]';

/**
 * What is drawn for an open menu: the menu, and the elements that claude.ai's menu library, Base UI, puts around
 * it. A dialog would have a "portal" as well, and the menu's could be inside that one.
 */
export const MENU_PARTS = '[data-base-ui-portal] :is([role="menu"], :has([role="menu"]))';

/** A radio row of the menu: a model or an effort level. */
export interface Row {
  readonly element: HTMLElement;
  readonly name: string;
  readonly isCurrent: boolean;
  readonly isAvailable: boolean;
}

/** The model button of the message box, or `null` when there is none, or more than one. */
export function findModelButton(): HTMLElement | null {
  const usable = [...document.querySelectorAll<HTMLElement>(MODEL_BUTTON)].filter(
    (button) => readSelection(button) !== null && button.closest('form, fieldset')?.querySelector(EDITOR),
  );
  return usable.length === 1 ? (usable[0] ?? null) : null;
}

/** What the model button's label says is selected. */
export function readSelection(modelButton: HTMLElement): Selection | null {
  return parseSelection(modelButton.getAttribute('aria-label') ?? '');
}

export function findModelRows(menu: HTMLElement): Row[] {
  return findRows(menu, MODEL_ROW);
}

export function findEffortRows(menu: HTMLElement): Row[] {
  return findRows(menu, EFFORT_ROW);
}

/** The row that opens a submenu. The site marks these only by their text, so this needs its English version. */
export function findSubmenuRow(menu: HTMLElement, name: 'Effort' | 'More models'): HTMLElement | null {
  const rows = [...menu.querySelectorAll<HTMLElement>(SUBMENU_ROW)].filter((row) =>
    firstText(row).startsWith(name),
  );
  return rows.length === 1 ? (rows[0] ?? null) : null;
}

function findRows(menu: HTMLElement, selector: string): Row[] {
  return [...menu.querySelectorAll<HTMLElement>(selector)].map((element) => ({
    element,
    name: firstText(element),
    isCurrent: element.getAttribute('aria-checked') === 'true',
    isAvailable: !element.matches('[aria-disabled="true"], [data-disabled]'),
  }));
}

/** A row starts with its name; a description or a badge may follow. */
function firstText(row: HTMLElement): string {
  const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  while (texts.nextNode() !== null) {
    const text = texts.currentNode.textContent?.trim() ?? '';
    if (text !== '') return text;
  }
  return '';
}
