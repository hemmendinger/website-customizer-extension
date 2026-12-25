import { arrangeChildren, createButton, createElement } from '../../../ui/dom.ts';
import type { LiveOptions } from '../../../ui/live-options.ts';
import {
  addChoice,
  choiceName,
  choicesToAdd,
  describeChoice,
  describeOffer,
  moveChoice,
  removeChoice,
} from '../domain/button-list.ts';
import { type ButtonChoice, choiceKey, type KnownModel } from '../domain/model-buttons.ts';
import { type ModelButtonsOptions, modelButtonsInfo } from '../features/model-buttons/settings.ts';

type Choices = readonly ButtonChoice[];

export function createModelButtonsPart(
  options: LiveOptions<ModelButtonsOptions>,
  signal: AbortSignal,
): HTMLElement {
  const editList = (edit: (list: Choices) => Choices) => {
    options.change((now) => (now.buttons === null ? now : { ...now, buttons: edit(now.buttons) }));
  };
  const adder = createAdder((choice) => editList((buttons) => addChoice(buttons, choice)));
  const list = createList(editList, adder.select);
  const versions = createElement('input', {
    type: 'checkbox',
    onchange: () => {
      const showVersions = versions.checked;
      options.change((now) => ({ ...now, showVersions }));
    },
  });

  const beforeSetup = createElement('p', {
    textContent: 'Open claude.ai and click “Set up models” beside the model menu, then come back here.',
    // Lets a script, but not the Tab key, move the focus here.
    tabIndex: -1,
  });
  const afterSetup = createElement(
    'div',
    {},
    list.element,
    adder.element,
    createElement('label', { className: 'choice' }, versions, 'Show version numbers'),
    createStartOver(() => options.change((now) => ({ ...now, known: [], buttons: null }))),
  );

  options.stored.subscribe(({ known, buttons, showVersions }) => {
    // Asked first, because what is hidden or removed below loses the focus.
    const hadFocus = afterSetup.contains(document.activeElement);
    beforeSetup.hidden = buttons !== null;
    afterSetup.hidden = buttons === null;
    list.show(buttons ?? [], known);
    adder.show(choicesToAdd(buttons ?? [], known));
    versions.checked = showVersions;
    if (hadFocus && buttons === null) beforeSetup.focus();
  }, signal);

  return createElement(
    'section',
    {},
    createElement('h3', { textContent: modelButtonsInfo.title }),
    createElement('p', { textContent: modelButtonsInfo.description }),
    beforeSetup,
    afterSetup,
  );
}

/**
 * The buttons in order. A row is made once and then only moved, so that the focus stays on it. When the row with
 * the focus is removed, the focus goes to the row in its place, or to `focusWhenEmpty` when none is left.
 */
function createList(editList: (edit: (list: Choices) => Choices) => void, focusWhenEmpty: HTMLElement) {
  const rows = createElement('ol', { className: 'rows' });
  const empty = createElement('p', {
    textContent: 'The list is empty, so claude.ai shows no model buttons.',
  });
  let shown = new Map<string, ReturnType<typeof createRow>>();

  return {
    element: createElement('div', {}, rows, empty),
    show(list: Choices, known: readonly KnownModel[]): void {
      const next = new Map(
        list.map((choice) => {
          const key = choiceKey(choice);
          return [key, shown.get(key) ?? createRow(choice, editList)] as const;
        }),
      );
      const ordered = [...next.values()];
      ordered.forEach((row, i) => row.update({ known, isFirst: i === 0, isLast: i === ordered.length - 1 }));
      const focusedAt = [...shown.values()].findIndex(({ element }) =>
        element.contains(document.activeElement),
      );
      arrangeChildren(
        rows,
        ordered.map(({ element }) => element),
      );
      shown = next;
      rows.hidden = list.length === 0;
      empty.hidden = list.length > 0;
      if (focusedAt !== -1 && !rows.contains(document.activeElement)) {
        const row = ordered[focusedAt] ?? ordered.at(-1);
        (row?.remove ?? focusWhenEmpty).focus();
      }
    },
  };
}

interface RowState {
  readonly known: readonly KnownModel[];
  readonly isFirst: boolean;
  readonly isLast: boolean;
}

function createRow(choice: ButtonChoice, editList: (edit: (list: Choices) => Choices) => void) {
  const key = choiceKey(choice);
  const name = choiceName(choice);
  const description = createElement('span', { className: 'note' });
  const up = createButton('Move up', () => editList((list) => moveChoice(list, key, -1)));
  const down = createButton('Move down', () => editList((list) => moveChoice(list, key, 1)));
  const remove = createButton('Remove', () => editList((list) => removeChoice(list, key)));
  // Voice control finds a button by the words on it, so its name has to contain them.
  up.ariaLabel = `Move up: ${name}`;
  down.ariaLabel = `Move down: ${name}`;
  remove.ariaLabel = `Remove ${name}`;

  return {
    remove,
    element: createElement(
      'li',
      {},
      createElement(
        'div',
        { className: 'row-text' },
        createElement('strong', { textContent: name }),
        description,
      ),
      createElement('div', { className: 'row-buttons' }, up, down, remove),
    ),
    update({ known, isFirst, isLast }: RowState): void {
      description.textContent = describeChoice(choice, known);
      // Not `disabled`: a button that is turned off while it has the focus loses it.
      up.ariaDisabled = String(isFirst);
      down.ariaDisabled = String(isLast);
    },
  };
}

function createAdder(add: (choice: ButtonChoice) => void) {
  let offers: Choices = [];
  const select = createElement('select', { id: 'model-button-to-add' });
  const button = createButton('Add', () => {
    const chosen = offers.find((choice) => choiceKey(choice) === select.value);
    if (chosen !== undefined) add(chosen);
  });

  return {
    select,
    element: createElement(
      'div',
      { className: 'adder' },
      createElement('label', { htmlFor: select.id, textContent: 'Add a button for' }),
      select,
      button,
    ),
    show(next: Choices): void {
      offers = next;
      const chosen = select.value;
      const items = next.map((choice) => new Option(describeOffer(choice), choiceKey(choice)));
      select.replaceChildren(...(items.length > 0 ? items : [new Option('Nothing left to add', '')]));
      // Keeps what the user has picked but not added yet.
      if (items.some(({ value }) => value === chosen)) select.value = chosen;
      button.ariaDisabled = String(items.length === 0);
    },
  };
}

function createStartOver(startOver: () => void): HTMLElement {
  const id = 'start-over-note';
  const button = createButton('Start over', startOver);
  button.setAttribute('aria-describedby', id);
  return createElement(
    'div',
    { className: 'start-over' },
    button,
    createElement('p', {
      id,
      className: 'note',
      textContent: 'Clears this list. claude.ai then offers “Set up models” again.',
    }),
  );
}
