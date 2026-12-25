import { beforeEach, describe, expect, test } from 'vitest';
import { onCleanUp } from '../../../core/fixtures/harness.ts';
import { type FakeClaude, installFakeClaude } from '../fixtures/fake-claude.ts';
import { findModelButton, findModelRows, findSubmenuRow, readSelection } from './locators.ts';

let fake: FakeClaude;
beforeEach(() => {
  fake = installFakeClaude();
  onCleanUp(() => fake.remove());
});

describe('the model button', () => {
  test('is the one next to the message box', () => {
    expect(findModelButton()).toBe(fake.modelButton());
    expect(readSelection(fake.modelButton())).toEqual({ model: 'Opus 5.6', effort: 'Medium' });
  });

  test('is not found when there are two, because either could be wrong', () => {
    const copy = fake.modelButton().cloneNode(true);
    fake.modelButton().after(copy);
    expect(findModelButton()).toBeNull();
  });

  test.each([
    ['another language', (button: HTMLElement) => button.setAttribute('aria-label', 'Modèle : Opus 5.6')],
    ['no menu behind it', (button: HTMLElement) => button.removeAttribute('aria-haspopup')],
    ['not next to a message box', (button: HTMLElement) => document.body.append(button)],
  ])('is not found: %s', (_why, change) => {
    const button = fake.modelButton();
    onCleanUp(() => button.remove());
    change(button);
    expect(findModelButton()).toBeNull();
  });
});

describe('rows', () => {
  const menuOf = (html: string) => {
    const menu = document.createElement('div');
    menu.innerHTML = html;
    return menu;
  };

  test('are named by their first text, and say whether they are selected and can be chosen', () => {
    const rows = findModelRows(
      menuOf(`
        <div role="menuitemradio" data-model-id="a" aria-checked="true"><i> </i><b>Opus 5.6</b> For hard work</div>
        <div role="menuitemradio" data-model-id="b" aria-checked="false" aria-disabled="true">Fable 5.2</div>
        <div role="menuitemradio" data-model-id="c" aria-checked="false" data-disabled>Haiku 5.5</div>
        <div role="menuitem" data-model-id="d">Upgrade for more</div>
      `),
    );
    expect(rows).toMatchObject([
      { name: 'Opus 5.6', isCurrent: true, isAvailable: true },
      { name: 'Fable 5.2', isCurrent: false, isAvailable: false },
      { name: 'Haiku 5.5', isCurrent: false, isAvailable: false },
    ]);
  });

  test('a submenu is found by its name, but not when two could be meant', () => {
    const one = '<div role="menuitem" aria-haspopup="menu"><b>Effort</b> Medium</div>';
    expect(findSubmenuRow(menuOf(one), 'Effort')?.textContent).toBe('Effort Medium');
    expect(findSubmenuRow(menuOf(one), 'More models')).toBeNull();
    expect(findSubmenuRow(menuOf(one + one), 'Effort')).toBeNull();
  });
});
