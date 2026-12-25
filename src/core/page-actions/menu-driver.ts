import type { InputHub } from '../dom/input-hub.ts';
import { settle, waitFor } from '../dom/timing.ts';
import { blurElement, clickElement, focusElement } from './actuator.ts';
import type { Gesture, GestureDesk } from './gesture.ts';
import { PageProblem } from './page-problem.ts';

/**
 * Operates a menu of the page the way a user would: click the button, click a row, done.
 *
 * It knows nothing about any website, only the standard roles and states of menus (WAI-ARIA). What it will do is
 * deliberately little:
 *
 * - It acts only in return for a gesture, one session at a time, for a few seconds at most.
 * - It clicks three kinds of elements: the menu's button, a row that opens a submenu, and a radio row. The rows
 *   must be inside a menu that this session opened. Everything is checked again right before each click.
 * - It never sends key presses, types or submits anything.
 * - When a step does not work, it stops and closes the menu. It does not try again or try something else.
 */
export interface MenuDriver {
  /**
   * Opens the menu behind `button`, hands it to `task`, and afterwards closes it and puts the focus back.
   * Rejects with a `PageProblem` when a step does not work.
   */
  run<T>(gesture: Gesture, button: HTMLElement, task: (menu: MenuSession) => Promise<T>): Promise<T>;
}

export interface MenuSession {
  readonly root: HTMLElement;
  /** Opens the submenu behind a row and returns it. */
  openSubmenu(row: HTMLElement): Promise<HTMLElement>;
  /** Picks a radio row. The page normally closes the menu itself. */
  pick(row: HTMLElement): Promise<void>;
}

const BUTTON = 'button[type="button"][aria-haspopup="menu"]';
const SUBMENU_ROW = '[role="menuitem"][aria-haspopup="menu"]';
const RADIO_ROW = '[role="menuitemradio"]';
const MENU = '[role="menu"]';

/** For one step. claude.ai took less than 100 ms for each. */
const STEP_MS = 1000;
const CLOSE_MS = 500;
/** The limit for a whole session, because typing is held back while one runs. */
const SESSION_MS = 4000;

export function createMenuDriver(env: {
  readonly input: InputHub;
  readonly gestures: GestureDesk;
  readonly signal: AbortSignal;
}): MenuDriver {
  const { input, gestures } = env;
  let isBusy = false;

  return {
    async run(gesture, button, task) {
      if (isBusy) throw new PageProblem('The previous change is still being made.', { isFault: false });
      if (!gestures.redeem(gesture))
        throw new PageProblem('That took too long. Try again.', { isFault: false });
      if (!button.matches(BUTTON) || !button.isConnected || isDisabled(button) || isOpen(button)) {
        throw new PageProblem('The menu cannot be opened right now.', { isFault: false });
      }

      isBusy = true;
      const session = new AbortController();
      const signal = AbortSignal.any([session.signal, env.signal]);
      const timeLimit = setTimeout(() => session.abort(), SESSION_MS);
      const focusBefore = focusedElement();
      holdBackTyping(input, gestures, signal);
      document.addEventListener('visibilitychange', () => session.abort(), { signal });

      const opened = new Set<HTMLElement>();
      try {
        const root = await openMenu(button, signal);
        opened.add(root);
        const checkRow = (row: HTMLElement, kind: string) => {
          const menu = row.closest<HTMLElement>(MENU);
          const isOurs = isOpen(button) && menu !== null && opened.has(menu) && menu.isConnected;
          if (signal.aborted || !isOurs) throw interrupted();
          if (!row.matches(kind) || isDisabled(row)) {
            throw new PageProblem('This entry of the menu cannot be chosen.', { isFault: false });
          }
        };
        return await task({
          root,
          async openSubmenu(row) {
            checkRow(row, SUBMENU_ROW);
            const submenu = await openMenu(row, signal);
            opened.add(submenu);
            return submenu;
          },
          async pick(row) {
            checkRow(row, RADIO_ROW);
            clickElement(row);
            await waitFor(() => !isOpen(button), CLOSE_MS, signal);
          },
        });
      } finally {
        await closeMenu(button);
        await giveFocusBack(focusBefore, button, opened);
        clearTimeout(timeLimit);
        session.abort();
        isBusy = false;
      }
    },
  };
}

/** Clicks the element that controls a menu and waits until its menu is there and ready for clicks. */
async function openMenu(control: HTMLElement, signal: AbortSignal): Promise<HTMLElement> {
  // The mouse pointer may have opened a submenu already by resting on its row. A click would close it again.
  if (menuOf(control) === null) clickElement(control);
  const menu = await waitFor(() => menuOf(control), STEP_MS, signal);
  if (signal.aborted) throw interrupted();
  if (menu === null) throw new PageProblem('The menu did not open.', { isFault: true });
  // A row that is clicked in the frame in which its menu appears does nothing.
  await settle();
  return menu;
}

/** Closes the menu if it is still open. Clicking its button does that; Escape could also stop a running reply. */
async function closeMenu(button: HTMLElement): Promise<void> {
  if (!isOpen(button) || isDisabled(button)) return;
  clickElement(button);
  await waitFor(() => !isOpen(button), CLOSE_MS);
}

/** The menu that an element says it controls, or `null` while that menu is closed. */
function menuOf(control: HTMLElement): HTMLElement | null {
  const id = isOpen(control) ? control.getAttribute('aria-controls') : null;
  const menu = id === null ? null : document.getElementById(id);
  return menu?.matches(MENU) === true ? menu : null;
}

/** Goes by the state and not by the menu itself, which may stay a moment longer to fade out. */
function isOpen(control: HTMLElement): boolean {
  return control.isConnected && control.getAttribute('aria-expanded') === 'true';
}

function isDisabled(element: HTMLElement): boolean {
  return (
    element.matches(':disabled, [aria-disabled="true"], [data-disabled]') ||
    element.closest('[inert]') !== null
  );
}

/** Keeps what the user types during a session from ending up in the menu. Modifier keys do no harm. */
function holdBackTyping(input: InputHub, gestures: GestureDesk, signal: AbortSignal): void {
  const modifiers = ['Alt', 'AltGraph', 'Control', 'Meta', 'Shift'];
  const key = (event: KeyboardEvent): boolean => {
    if (modifiers.includes(event.key) || !gestures.isFromUser(event)) return false;
    event.preventDefault();
    return true;
  };
  input.handle('menu-session', { key }, signal);
}

/** The page moves the focus to the menu's button as the menu closes. Puts it back where the user had it. */
async function giveFocusBack(
  before: HTMLElement | null,
  button: HTMLElement,
  opened: ReadonlySet<HTMLElement>,
): Promise<void> {
  await settle();
  const now = focusedElement();
  const isWhereTheMenuLeftIt =
    now === null || now === button || [...opened].some((menu) => menu.contains(now));
  // Otherwise the user, or a dialog of the page, has taken it since.
  if (!isWhereTheMenuLeftIt) return;
  if (before?.isConnected === true) focusElement(before);
  else if (now === button) blurElement(button);
}

/** The focused element, looking into our own toolbar as well. `null` when nothing in particular has the focus. */
function focusedElement(): HTMLElement | null {
  let focused = document.activeElement;
  while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
  return focused instanceof HTMLElement && focused !== document.body ? focused : null;
}

function interrupted(): PageProblem {
  return new PageProblem('The menu was closed before the change was made.', { isFault: false });
}
