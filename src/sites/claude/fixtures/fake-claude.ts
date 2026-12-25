/**
 * A stand-in for claude.ai's message box and model menu. It is written by hand and contains nothing copied from
 * a real page. Its markup and behaviour follow docs/research/claude-menu-live-check.md, traps included:
 *
 * - A row that opens a submenu ignores clicks until one frame after it has appeared. Clicking it again closes the
 *   submenu. Resting the mouse pointer on it opens the submenu as well.
 * - Picking a row closes the menu, moves the focus to the model button and changes the label a little later.
 * - At Max the label goes on after the level. Some models have no "Extra", some no levels at all.
 * - Each menu is wrapped in two more elements.
 *
 * Where we do not know what the real page does, it does what is hardest for us:
 *
 * - While a menu is open, an invisible layer lies over the whole page. That is the default of Base UI, the library
 *   that the real menu is made with.
 * - Anything that the mouse does outside the menu closes it.
 * - All other rows ignore clicks in their first frame as well.
 * - The visible box of a menu belongs to one of the elements around it.
 * - Any Enter or click that reaches the form is recorded, and Enter sends the message no matter where in the form
 *   it comes from.
 *
 * Used by the tests (jsdom) and, with its types stripped, by the smoke test in real browsers.
 */

export interface FakeModel {
  readonly name: string;
  readonly place: 'main' | 'more';
  readonly levels: readonly string[];
  /** Has the "Extended" switch below its levels. */
  readonly hasExtended?: boolean;
  readonly isDisabled?: boolean;
}

/** Ways in which the real page might behave some day, or on a slow computer. */
export interface FakeMoods {
  /** How long a menu takes to open. `Infinity` for never. */
  openingMs: number;
  /** How long a closed menu stays to fade out. The focus moves only when it is gone. */
  fadingMs: number;
  /** How long the main list has no model but the current one. */
  incompleteMs: number;
  labelNeverChanges: boolean;
  hasNoEffortRow: boolean;
  marksNoCurrentLevel: boolean;
}

export interface FakeClaude {
  readonly editor: HTMLElement;
  readonly sendButton: HTMLButtonElement;
  readonly moods: FakeMoods;
  /** Key presses and clicks that got through to the page's own handlers, as "keydown Enter" or "click BUTTON". */
  readonly seen: string[];
  /** Everything that was done through the menu, in order: "model Opus 5.6", "effort High", "extended". */
  readonly done: string[];
  readonly sentMessages: number;
  readonly label: string;
  readonly openMenus: number;
  modelButton(): HTMLElement;
  /** Swaps the message box for a new one, as the real page does when it goes to another chat. */
  rebuild(): void;
  /** Takes the message box away, as on a page without one. */
  removeMessageBox(): void;
  remove(): void;
}

const ALL_LEVELS = ['Low', 'Medium', 'High', 'Extra', 'Max'];
const LEVEL_IDS: Readonly<Record<string, string>> = {
  Low: 'low',
  Medium: 'medium',
  High: 'high',
  Extra: 'xhigh',
  Max: 'max',
};

export const FAKE_MODELS: readonly FakeModel[] = [
  { name: 'Fable 5.2', place: 'main', levels: ALL_LEVELS },
  { name: 'Opus 5.6', place: 'main', levels: ALL_LEVELS },
  { name: 'Sonnet 5.6', place: 'main', levels: ALL_LEVELS },
  { name: 'Haiku 5.5', place: 'main', levels: ALL_LEVELS },
  { name: 'Opus 5.5', place: 'more', levels: ALL_LEVELS },
  { name: 'Opus 4.6', place: 'more', levels: ['Low', 'Medium', 'High', 'Max'], hasExtended: true },
  { name: 'Opus 3', place: 'more', levels: [] },
];

export function installFakeClaude(models: readonly FakeModel[] = FAKE_MODELS): FakeClaude {
  const moods: FakeMoods = {
    openingMs: 5,
    fadingMs: 0,
    incompleteMs: 0,
    labelNeverChanges: false,
    hasNoEffortRow: false,
    marksNoCurrentLevel: false,
  };
  const seen: string[] = [];
  const done: string[] = [];
  const effortOf = new Map(
    models.map((model) => [model.name, model.levels.includes('Medium') ? 'Medium' : null]),
  );
  let current = models.find(({ name }) => name === 'Opus 5.6') ?? models[0]!;
  let shownLabel = '';
  let sentMessages = 0;
  let nextId = 1;

  const listening = new AbortController();
  const { signal } = listening;
  const portal = make('div', { id: 'portal-root' });
  const main = make('main', {});
  document.body.append(main, portal);

  // ── Message box ─────────────────────────────────────────────────────────────────────────────────────

  let editor = make('div', {});
  let sendButton = document.createElement('button');
  let button = document.createElement('button');

  const labelNow = () => {
    const effort = effortOf.get(current.name) ?? null;
    const note = effort === 'Max' ? ' 4× or more usage' : '';
    return `Model: ${current.name}${effort === null ? '' : ` ${effort}${note}`}`;
  };

  const showLabel = () => {
    shownLabel = labelNow();
    button.setAttribute('aria-label', shownLabel);
    // Changes the text in place. A new text node would be a change of structure, which is easier to notice.
    button.firstChild!.nodeValue = shownLabel.replace('Model: ', '');
  };

  const send = () => {
    sentMessages++;
    editor.textContent = '';
  };

  const build = () => {
    editor = make('div', {
      'data-testid': 'chat-input',
      role: 'textbox',
      contenteditable: 'true',
      tabindex: '0',
      'aria-label': 'Write your prompt to Claude',
    });
    sendButton = make('button', {
      type: 'submit',
      'data-testid': 'chat-input-send',
      'aria-label': 'Send message',
    });
    button = make(
      'button',
      {
        type: 'button',
        id: `model-button-${nextId++}`,
        'data-testid': 'model-selector-dropdown',
        'aria-haspopup': 'menu',
        'aria-expanded': 'false',
      },
      '-',
    );
    showLabel();
    button.addEventListener('click', () => (menus.length > 0 ? closeAll() : openRoot()));

    const trailing = make(
      'div',
      { class: 'chin-trailing' },
      button,
      make('button', { type: 'button' }, 'Mode'),
    );
    const chin = make(
      'div',
      { class: 'chin' },
      make('div', {}, '+'),
      make('span', { class: 'spacer' }),
      trailing,
    );
    const box = make('fieldset', { class: 'box' }, editor, sendButton, chin);
    const form = make('form', {}, box);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      send();
    });
    form.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) send();
    });
    main.replaceChildren(form);
  };

  // ── Menus ───────────────────────────────────────────────────────────────────────────────────────────

  interface Open {
    readonly menu: HTMLElement;
    readonly control: HTMLElement;
  }
  const menus: Open[] = [];
  const layer = make('div', { class: 'layer', role: 'presentation' });

  /** Rows that have been there for a frame. */
  const ready = new WeakSet<HTMLElement>();
  const fill = (menu: HTMLElement, rows: readonly HTMLElement[]) => {
    menu.replaceChildren(...rows);
    requestAnimationFrame(() => rows.forEach((row) => ready.add(row)));
  };

  const open = (control: HTMLElement, rows: (menu: HTMLElement) => readonly HTMLElement[]) => {
    if (moods.openingMs === Infinity) return;
    setTimeout(() => {
      if (!control.isConnected || control.getAttribute('aria-expanded') === 'true') return;
      const id = `menu-${nextId++}`;
      const menu = make('div', { role: 'menu', id, tabindex: '-1', 'aria-labelledby': control.id });
      fill(menu, rows(menu));
      if (menus.length === 0) portal.append(layer);
      const box = make('div', { class: 'menu-box', role: 'presentation' }, menu);
      portal.append(make('div', { 'data-base-ui-portal': '' }, box));
      control.setAttribute('aria-expanded', 'true');
      control.setAttribute('aria-controls', id);
      menus.push({ menu, control });
      menu.focus();
    }, moods.openingMs);
  };

  const closeLast = () => {
    const last = menus.pop();
    if (last === undefined) return;
    if (menus.length === 0) layer.remove();
    last.control.setAttribute('aria-expanded', 'false');
    last.control.removeAttribute('aria-controls');
    const disappear = () => {
      last.menu.closest('[data-base-ui-portal]')?.remove();
      last.control.focus();
    };
    if (moods.fadingMs === 0) disappear();
    else setTimeout(disappear, moods.fadingMs);
  };

  const closeAll = () => {
    while (menus.length > 0) closeLast();
  };

  const pick = (what: string, change: () => void) => {
    done.push(what);
    closeAll();
    if (moods.labelNeverChanges) return;
    change();
    setTimeout(showLabel, 15);
  };

  const openRoot = () =>
    open(button, (menu) => {
      const rows = models.filter(({ place }) => place === 'main').map(modelRow);
      const effort = effortOf.get(current.name) ?? null;
      if (effort !== null && !moods.hasNoEffortRow) {
        rows.push(submenuRow('Effort', effort, effortRows));
      }
      rows.push(
        submenuRow('More models', '', () => models.filter(({ place }) => place === 'more').map(modelRow)),
      );
      if (moods.incompleteMs === 0) return rows;
      setTimeout(() => fill(menu, rows), moods.incompleteMs);
      return rows.filter((row) => row.getAttribute('aria-checked') !== 'false');
    });

  const modelRow = (model: FakeModel) =>
    radioRow(
      { 'data-model-id': `claude-${model.name.toLowerCase().replaceAll(/[ .]/g, '-')}` },
      model.name,
      model.place === 'main' ? 'For all sorts of things' : '',
      model === current,
      model.isDisabled === true,
      () => pick(`model ${model.name}`, () => (current = model)),
    );

  const effortRows = () => {
    const rows = current.levels.map((level) =>
      radioRow(
        { 'data-effort-id': LEVEL_IDS[level] ?? level },
        level,
        level === 'Medium' ? 'Recommended' : '',
        level === effortOf.get(current.name) && !moods.marksNoCurrentLevel,
        false,
        () => pick(`effort ${level}`, () => effortOf.set(current.name, level)),
      ),
    );
    if (current.hasExtended === true) {
      const extended = make(
        'div',
        { role: 'menuitemcheckbox', 'aria-checked': 'true', tabindex: '-1' },
        'Extended',
      );
      extended.append(make('button', { type: 'button', role: 'switch', 'aria-checked': 'true' }));
      extended.addEventListener('click', () => done.push('extended'));
      rows.push(extended);
    }
    return rows;
  };

  const submenuRow = (name: string, value: string, rows: () => HTMLElement[]) => {
    const row = make(
      'div',
      {
        role: 'menuitem',
        id: `row-${nextId++}`,
        'aria-haspopup': 'menu',
        'aria-expanded': 'false',
        tabindex: '-1',
      },
      make('span', {}, name),
      make('span', {}, value),
    );
    row.addEventListener('click', () => {
      if (menus.at(-1)?.control === row) closeLast();
      else if (ready.has(row)) open(row, rows);
    });
    row.addEventListener('pointerenter', () => {
      if (menus.at(-1)?.control !== row && ready.has(row)) open(row, rows);
    });
    return row;
  };

  const radioRow = (
    ids: Record<string, string>,
    name: string,
    description: string,
    isCurrent: boolean,
    isDisabled: boolean,
    onClick: () => void,
  ) => {
    const row = make(
      'div',
      { role: 'menuitemradio', 'aria-checked': String(isCurrent), tabindex: '-1', ...ids },
      make('span', {}, make('span', {}, name)),
      make('span', {}, description),
    );
    if (isDisabled) row.setAttribute('aria-disabled', 'true');
    row.addEventListener('click', () => {
      if (!isDisabled && ready.has(row)) onClick();
    });
    return row;
  };

  // ── The page's own listeners ────────────────────────────────────────────────────────────────────────

  const note = (event: Event) => {
    const what = event instanceof KeyboardEvent ? event.key : (event.target as Element).tagName;
    seen.push(`${event.type} ${what}`);
  };
  for (const type of ['keydown', 'keyup', 'click'])
    window.addEventListener(type, note, { capture: true, signal });
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') closeLast();
    },
    { signal },
  );
  const closeFromOutside = (event: Event) => {
    const target = event.target as Node;
    if (![button, ...menus.map(({ menu }) => menu)].some((part) => part.contains(target))) closeAll();
  };
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
    document.addEventListener(type, closeFromOutside, { signal });

  build();

  return {
    moods,
    seen,
    done,
    get editor() {
      return editor;
    },
    get sendButton() {
      return sendButton;
    },
    get sentMessages() {
      return sentMessages;
    },
    get label() {
      return shownLabel;
    },
    get openMenus() {
      return menus.length;
    },
    modelButton: () => button,
    rebuild: () => {
      closeAll();
      build();
    },
    removeMessageBox: () => {
      closeAll();
      main.replaceChildren();
    },
    remove: () => {
      listening.abort();
      main.remove();
      portal.remove();
    },
  };
}

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Readonly<Record<string, string>>,
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}
