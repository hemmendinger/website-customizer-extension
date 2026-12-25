import type { InputHub } from '../dom/input-hub.ts';
import { settle, waitFor } from '../dom/timing.ts';
import { blurElement, clickElement, focusElement, isOwnClick } from './actuator.ts';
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
 * - The user does not see the menu, and what they type or click in the meantime does not reach it.
 * - When a step does not work, it stops and closes the menu. It does not try again or try something else.
 */
export interface MenuDriver {
  /** Whether a session is running. The page's menu may be open then, and it is ours. */
  readonly isBusy: boolean;
  /**
   * Opens the menu behind `button`, hands it to `task`, and afterwards closes it and puts the focus back.
   * Ends early when the owner of the gesture stops or the user leaves the tab.
   * Rejects with a `PageProblem` when a step does not work.
   */
  run<T>(gesture: Gesture, button: HTMLElement, task: (menu: MenuSession) => Promise<T>): Promise<T>;
}

export interface MenuSession {
  readonly root: HTMLElement;
  /** Opens the submenu behind a row and returns it. */
  openSubmenu(row: HTMLElement): Promise<HTMLElement>;
  /** Waits for something that the menus do not show yet. `null` when it does not come in time. */
  waitFor<T>(find: () => T | null, timeoutMs: number): Promise<T | null>;
  /** Picks a radio row. The page normally closes the menu itself. */
  pick(row: HTMLElement): Promise<void>;
}

const BUTTON = 'button[type="button"][aria-haspopup="menu"]';
const SUBMENU_ROW = '[role="menuitem"][aria-haspopup="menu"]';
const RADIO_ROW = '[role="menuitemradio"]';
const MENU = '[role="menu"]';
const MODIFIER_KEYS = ['Alt', 'AltGraph', 'Control', 'Meta', 'Shift'];

/** For one step. claude.ai took less than 100 ms for each. */
const STEP_MS = 1000;
/** Fading out included, for sites that do that. */
const CLOSE_MS = 500;
/** The limit for a whole session, because typing is held back while one runs. */
const SESSION_MS = 4000;
/** How long to look out for a menu that did not open in time. */
const LATE_MS = 10_000;

/** Marks our style element, so that one left behind by an earlier instance is recognised. */
const CURTAIN = 'data-website-customizer-curtain';

type Undisturbed = <T>(action: () => Promise<T>) => Promise<T>;

export function createMenuDriver({
  input,
  gestures,
  menuParts,
}: {
  readonly input: InputHub;
  readonly gestures: GestureDesk;
  /** A CSS selector for everything the page draws for an open menu. */
  readonly menuParts: string;
}): MenuDriver {
  let isBusy = false;
  const undisturbed = keepApart(input, menuParts);

  return {
    get isBusy() {
      return isBusy;
    },

    async run(gesture, button, task) {
      if (isBusy) throw new PageProblem('The previous change is still being made.', { isFault: false });
      const owner = gestures.redeem(gesture);
      if (owner === null) throw new PageProblem('That took too long. Try again.', { isFault: false });
      if (document.hidden) throw interrupted();
      if (!button.matches(BUTTON) || !button.isConnected || isDisabled(button) || isOpen(button)) {
        throw new PageProblem('The menu cannot be opened right now.', { isFault: false });
      }

      isBusy = true;
      try {
        return await undisturbed(() => runSession(undisturbed, button, owner, task));
      } finally {
        isBusy = false;
      }
    },
  };
}

async function runSession<T>(
  undisturbed: Undisturbed,
  button: HTMLElement,
  owner: AbortSignal,
  task: (menu: MenuSession) => Promise<T>,
): Promise<T> {
  const focusBefore = focusedElement();
  const opened = new Set<HTMLElement>();
  const session = new AbortController();
  const signal = AbortSignal.any([session.signal, owner]);
  const timeLimit = setTimeout(() => session.abort(), SESSION_MS);
  document.addEventListener('visibilitychange', () => session.abort(), { signal });

  const checkRow = (row: HTMLElement, kind: string) => {
    const menu = row.closest<HTMLElement>(MENU);
    const isOurs = isOpen(button) && menu !== null && opened.has(menu) && menu.isConnected;
    if (signal.aborted || !isOurs) throw interrupted();
    if (!row.matches(kind) || isDisabled(row)) {
      throw new PageProblem('This entry of the menu cannot be chosen.', { isFault: false });
    }
  };

  try {
    const root = await openMenu(button, signal);
    opened.add(root);
    return await task({
      root,
      async openSubmenu(row) {
        checkRow(row, SUBMENU_ROW);
        const submenu = await openMenu(row, signal);
        opened.add(submenu);
        return submenu;
      },
      async waitFor(find, timeoutMs) {
        const found = await waitFor(find, timeoutMs, signal);
        if (signal.aborted) throw interrupted();
        if (found === null) return null;
        // As in `openMenu`: a row that has just appeared may not take clicks yet. It may also be replaced by then.
        await settle();
        return find();
      },
      async pick(row) {
        checkRow(row, RADIO_ROW);
        clickElement(row);
        await waitFor(() => !isOpen(button), CLOSE_MS, signal);
      },
    });
  } finally {
    clearTimeout(timeLimit);
    session.abort();
    await leaveMenu(button, opened, focusBefore);
    if (opened.size === 0) void leaveLateMenu(undisturbed, button, focusBefore);
  }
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

/** Leaves the page as it was: the menu closed, and the focus where the user had it. */
async function leaveMenu(
  button: HTMLElement,
  opened: ReadonlySet<HTMLElement>,
  focusBefore: HTMLElement | null,
): Promise<void> {
  // Clicking the button closes the menu. Escape would do so too, but might also stop a reply being written.
  if (isOpen(button) && !isDisabled(button)) clickElement(button);
  // A menu may need a moment to fade out, and only when it is gone does the page move the focus to the button.
  await waitFor(() => !isOpen(button) && [...opened].every((menu) => !menu.isConnected), CLOSE_MS);
  await settle();

  const focus = focusedElement();
  const isWhereTheMenuLeftIt =
    focus === null || focus === button || [...opened].some((menu) => menu.contains(focus));
  // Otherwise the user, or a dialog of the page, has taken it since.
  if (!isWhereTheMenuLeftIt) return;
  if (focusBefore?.isConnected === true) focusElement(focusBefore);
  else if (focus === button) blurElement(button);
}

/**
 * The page may open the menu only after we have given up on it. Then it would just sit there and catch what the
 * user types. So look out for it for a while, but not once somebody else has used the button.
 */
async function leaveLateMenu(
  undisturbed: Undisturbed,
  button: HTMLElement,
  focusBefore: HTMLElement | null,
): Promise<void> {
  const lookout = new AbortController();
  const { signal } = lookout;
  for (const type of ['pointerdown', 'keydown', 'click']) {
    button.addEventListener(type, () => lookout.abort(), { capture: true, signal });
  }
  // By then the user may be typing in another place.
  let latestFocus = focusBefore;
  const menu = await waitFor(
    () => {
      const lateMenu = menuOf(button);
      if (lateMenu === null) latestFocus = focusedElement();
      return lateMenu;
    },
    LATE_MS,
    signal,
  );
  lookout.abort();
  if (menu !== null) await undisturbed(() => leaveMenu(button, new Set([menu]), latestFocus));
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

/**
 * Makes a function that runs an action and meanwhile keeps the user and the page's menus apart. A menu that we
 * open would flash up, take the focus, and might be right under the mouse pointer. So it stays out of sight, and
 * whatever would hit it is dropped: it was meant for something else.
 */
function keepApart(input: InputHub, menuParts: string): Undisturbed {
  // Firefox ends our script at once when the extension is reloaded, so it may not have cleaned up.
  for (const leftover of document.querySelectorAll(`style[${CURTAIN}]`)) leftover.remove();

  return async (action) => {
    const guard = new AbortController();
    input.handle(
      'menu-session',
      {
        // Modifier keys do no harm.
        key: ({ key }) => (MODIFIER_KEYS.includes(key) ? 'pass' : 'swallow'),
        mouse: ({ target }) => (isInMenu(target) && !isOwnClick() ? 'swallow' : 'pass'),
      },
      guard.signal,
    );
    const curtain = document.createElement('style');
    curtain.setAttribute(CURTAIN, '');
    // Only transparent. What is really hidden cannot take the focus, and a menu needs that to work.
    curtain.textContent = `${menuParts} { opacity: 0 !important; }`;
    document.head.append(curtain);
    try {
      return await action();
    } finally {
      // Whatever happens, the user must be able to type again, and to see a menu that is still open.
      guard.abort();
      curtain.remove();
    }
  };
}

function isInMenu(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(MENU) !== null;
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
