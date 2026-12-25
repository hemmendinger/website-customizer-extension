import { Cell, type ReadonlyCell } from '../../../core/cell.ts';
import { listenForShortcuts, type Shortcut } from '../../../core/dom/shortcuts.ts';
import { watchElement, whenLoaded } from '../../../core/dom/watch-element.ts';
import { createMenuDriver } from '../../../core/page-actions/menu-driver.ts';
import type { PageEnv } from '../../../core/site.ts';
import { createToolbar, type Toolbar } from '../../../core/toolbar/toolbar.ts';
import { isSameSelection, type Selection } from '../domain/selection.ts';
import { findModelButton, readSelection } from './locators.ts';
import { createModelMenu, type ModelMenu } from './model-menu.ts';

export type { ModelLists } from './model-menu.ts';

/** claude.ai as the features see it. They never touch the page itself. */
export interface ClaudePage {
  /** What the model button shows. `null` while the page has no message box with a model button. */
  readonly selection: ReadonlyCell<Selection | null>;
  /** Set when working on this page makes no sense any more. */
  readonly trouble: ReadonlyCell<string | null>;
  readonly models: ModelMenu;
  readonly toolbar: Toolbar;
  /** They work while the page has a model button. Elsewhere the page gets the keys as always. */
  listenForShortcuts(shortcuts: readonly Shortcut[], signal: AbortSignal): void;
}

/** The server sends a first version of the page, which the site then replaces. Wait until that has settled. */
const START_DELAY_MS = 300;
/** If the page takes the toolbar away this often within this time, leave it to the page. */
const MAX_PLACEMENTS = 20;
const PLACEMENT_WINDOW_MS = 10_000;

export function openClaudePage({ input, gestures, signal }: PageEnv): ClaudePage {
  const selection = new Cell<Selection | null>(null, isSameSelection);
  const trouble = new Cell<string | null>(null);
  const driver = createMenuDriver({ input, gestures });
  const models = createModelMenu(driver);
  const toolbar = createToolbar({
    label: 'Model and effort',
    input,
    gestures,
    isMenuOurs: () => driver.isBusy,
    signal,
  });

  let watched: HTMLElement | null = null;
  const readButton = () => selection.set(watched && readSelection(watched));
  const labelObserver = new MutationObserver(readButton);
  signal.addEventListener('abort', () => labelObserver.disconnect(), { once: true });

  let placements: number[] = [];
  const place = (button: HTMLElement | null) => {
    if (button !== null && !toolbar.isPlaced) {
      const now = performance.now();
      placements = [...placements.filter((at) => now - at < PLACEMENT_WINDOW_MS), now];
      if (placements.length > MAX_PLACEMENTS) trouble.set('claude.ai keeps removing the toolbar.');
    }
    // Behind the model button, because that one changes its width with every model and level. In front of it,
    // the arrows would move away from under the mouse pointer.
    toolbar.placeAfter(trouble.value === null ? button : null);
  };

  const onCheck = (button: HTMLElement | null) => {
    if (button !== watched) {
      watched = button;
      labelObserver.disconnect();
      if (button !== null) labelObserver.observe(button, { attributeFilter: ['aria-label'] });
    }
    readButton();
    place(button);
  };

  whenLoaded(() => {
    const timer = setTimeout(() => watchElement(findModelButton, onCheck, signal), START_DELAY_MS);
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  }, signal);

  return {
    selection,
    trouble,
    models,
    toolbar,
    listenForShortcuts(shortcuts, until) {
      const isActive = () => selection.value !== null;
      listenForShortcuts(shortcuts, { input, gestures, isActive }, until);
    },
  };
}
