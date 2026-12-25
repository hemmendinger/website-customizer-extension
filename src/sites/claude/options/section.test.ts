import { afterEach, expect, test, vi } from 'vitest';
import { createSettings } from '../../../core/settings.ts';
import { findButton, findInput, findSelect } from '../../../ui/fixtures/find.ts';
import { MemoryStorage } from '../../../core/fixtures/memory-ports.ts';
import { effortStepperInfo } from '../features/effort-stepper/settings.ts';
import { type ModelButtonsOptions, modelButtonsInfo } from '../features/model-buttons/settings.ts';
import { createClaudeSection } from './section.ts';

const setUp: ModelButtonsOptions = {
  known: [
    { name: 'Opus 5.6', place: 'main' },
    { name: 'Haiku 5.5', place: 'main' },
    { name: 'Opus 5.5', place: 'more' },
  ],
  buttons: [
    { follow: 'newest', family: 'Opus' },
    { follow: 'newest', family: 'Haiku' },
    { follow: 'exact', name: 'Opus 5.5' },
  ],
  showVersions: true,
};

let page = new AbortController();
afterEach(() => page.abort());

async function open(options: ModelButtonsOptions | null) {
  page = new AbortController();
  const storage = new MemoryStorage();
  const settings = createSettings(storage);
  if (options !== null) await settings.changeOptions(modelButtonsInfo.id, () => options);
  const section = await createClaudeSection(settings, page.signal);
  document.body.replaceChildren(section);
  const explanation = [...section.querySelectorAll('p')].find((p) =>
    p.textContent.includes('click “Set up models”'),
  );
  if (explanation === undefined) throw new Error('No explanation');
  const names = () => [...section.querySelectorAll('li strong')].map(({ textContent }) => textContent);
  return {
    section,
    explanation,
    storage,
    settings,
    modelButtons: async () =>
      modelButtonsInfo.parseOptions((await settings.read(modelButtonsInfo.id)).options),
    effort: async () => effortStepperInfo.parseOptions((await settings.read(effortStepperInfo.id)).options),
    rows: () =>
      [...section.querySelectorAll('li')].map((row) => [
        row.querySelector('strong')?.textContent,
        row.querySelector('.note')?.textContent,
      ]),
    names,
    remove: async (name: string) => {
      const others = names().filter((each) => each !== name);
      findButton(section, `Remove ${name}`).click();
      await vi.waitFor(() => expect(names()).toEqual(others));
    },
    offers: () => [...findSelect(section, 'Add a button for').options].map(({ text }) => text),
  };
}

function isVisible(element: Element): boolean {
  return element.closest('[hidden]') === null;
}

test('explains the first step until the buttons have been set up on claude.ai', async () => {
  const { section, explanation, settings } = await open(null);
  expect(isVisible(explanation)).toBe(true);
  expect(isVisible(findButton(section, 'Add'))).toBe(false);

  await settings.changeOptions(modelButtonsInfo.id, () => setUp);
  await vi.waitFor(() => expect(isVisible(findButton(section, 'Add'))).toBe(true));
  expect(isVisible(explanation)).toBe(false);
});

test('lists the buttons with what each one does', async () => {
  const { rows } = await open(setUp);
  expect(rows()).toEqual([
    ['Opus', 'Always the newest Opus, now 5.6'],
    ['Haiku', 'Always the newest Haiku, now 5.5'],
    ['Opus 5.5', 'Only Opus 5.5'],
  ]);
});

test('moves a button, stores the new order and keeps the focus on it', async () => {
  const { section, names, modelButtons } = await open(setUp);
  const down = findButton(section, 'Move down: Opus');
  down.focus();
  down.click();
  await vi.waitFor(() => expect(names()).toEqual(['Haiku', 'Opus', 'Opus 5.5']));
  expect((await modelButtons()).buttons).toEqual([
    { follow: 'newest', family: 'Haiku' },
    { follow: 'newest', family: 'Opus' },
    { follow: 'exact', name: 'Opus 5.5' },
  ]);
  expect(document.activeElement).toBe(down);

  // Also at the end of the list, where the button has nothing left to do.
  down.click();
  await vi.waitFor(() => expect(names()).toEqual(['Haiku', 'Opus 5.5', 'Opus']));
  expect(down.ariaDisabled).toBe('true');
  expect(document.activeElement).toBe(down);

  const up = findButton(section, 'Move up: Opus');
  up.focus();
  up.click();
  await vi.waitFor(() => expect(names()).toEqual(['Haiku', 'Opus', 'Opus 5.5']));
  expect(document.activeElement).toBe(up);
});

test('counts every one of several quick clicks', async () => {
  const { section, names } = await open(setUp);
  const up = findButton(section, 'Move up: Opus 5.5');
  up.click();
  up.click();
  findButton(section, 'Remove Haiku').click();
  await vi.waitFor(() => expect(names()).toEqual(['Opus 5.5', 'Opus']));
});

test('removes buttons, down to an empty list', async () => {
  const { section, names, modelButtons, offers } = await open(setUp);
  for (const name of ['Haiku', 'Opus', 'Opus 5.5']) findButton(section, `Remove ${name}`).click();
  await vi.waitFor(() => expect(names()).toEqual([]));
  expect((await modelButtons()).buttons).toEqual([]);
  expect(isVisible(findButton(section, 'Add'))).toBe(true);
  expect(offers()).toHaveLength(5);
});

test('moves the focus from a removed button to the one in its place, and at last to the list of models', async () => {
  const { section, names, settings, remove } = await open(setUp);
  findButton(section, 'Remove Haiku').focus();
  await remove('Haiku');
  expect(document.activeElement).toBe(findButton(section, 'Remove Opus 5.5'));
  await remove('Opus 5.5');
  expect(document.activeElement).toBe(findButton(section, 'Remove Opus'));

  // It does not matter which button of the row had the focus, nor who removed the row.
  findButton(section, 'Move up: Opus').focus();
  await settings.changeOptions(modelButtonsInfo.id, () => ({ ...setUp, buttons: [] }));
  await vi.waitFor(() => expect(names()).toEqual([]));
  expect(document.activeElement).toBe(findSelect(section, 'Add a button for'));
});

test('leaves the focus where it is when something else goes away', async () => {
  const { section, explanation, settings, remove } = await open(setUp);
  const otherRow = findButton(section, 'Remove Opus 5.5');
  otherRow.focus();
  await remove('Opus');
  expect(document.activeElement).toBe(otherRow);

  const otherPart = findInput(section, 'No shortcut');
  otherPart.focus();
  await remove('Haiku');
  expect(document.activeElement).toBe(otherPart);
  await settings.changeOptions(modelButtonsInfo.id, () => ({ ...setUp, buttons: null }));
  await vi.waitFor(() => expect(isVisible(explanation)).toBe(true));
  expect(document.activeElement).toBe(otherPart);
});

test('adds what is picked and offers only what is not in the list', async () => {
  const { section, names, modelButtons, offers } = await open(setUp);
  expect(offers()).toEqual(['Opus 5.6, only this version', 'Haiku 5.5, only this version']);

  findSelect(section, 'Add a button for').value = 'exact:Haiku 5.5';
  findButton(section, 'Add').click();
  await vi.waitFor(() => expect(names()).toEqual(['Opus', 'Haiku', 'Opus 5.5', 'Haiku 5.5']));
  expect((await modelButtons()).buttons?.at(-1)).toEqual({ follow: 'exact', name: 'Haiku 5.5' });

  findButton(section, 'Add').click();
  await vi.waitFor(() => expect(offers()).toEqual(['Nothing left to add']));
  findButton(section, 'Add').click();
  expect((await modelButtons()).buttons).toHaveLength(5);
});

test('stores whether version numbers are shown', async () => {
  const { section, modelButtons } = await open(setUp);
  const versions = findInput(section, 'Show version numbers');
  expect(versions.checked).toBe(true);
  versions.click();
  await vi.waitFor(async () => expect(await modelButtons()).toEqual({ ...setUp, showVersions: false }));
});

test('starts over without touching the other choices', async () => {
  const { section, explanation, modelButtons } = await open({ ...setUp, showVersions: false });
  const startOver = findButton(section, 'Start over');
  startOver.focus();
  startOver.click();
  await vi.waitFor(async () =>
    expect(await modelButtons()).toEqual({ known: [], buttons: null, showVersions: false }),
  );
  expect(isVisible(startOver)).toBe(false);
  expect(document.activeElement).toBe(explanation);
  // Only a script gets there; the Tab key passes it by.
  expect(explanation.getAttribute('tabindex')).toBe('-1');
});

test('moves the focus to the explanation when the list is cleared elsewhere', async () => {
  const { section, explanation, settings } = await open(setUp);
  findButton(section, 'Remove Haiku').focus();
  await settings.changeOptions(modelButtonsInfo.id, () => ({ ...setUp, known: [], buttons: null }));
  await vi.waitFor(() => expect(document.activeElement).toBe(explanation));
});

test('starts the name of every button with the words on it, for voice control', async () => {
  const { section } = await open(setUp);
  const buttons = [...section.querySelectorAll('button')];
  expect(buttons.map((button) => button.textContent)).toContain('Move up');
  for (const { ariaLabel, textContent } of buttons) {
    expect(ariaLabel ?? textContent).toMatch(new RegExp(`^${textContent}`));
  }
});

test('shows changes made elsewhere and keeps the focus and the unfinished pick', async () => {
  const { section, settings, rows, modelButtons } = await open(setUp);
  const down = findButton(section, 'Move down: Haiku');
  down.focus();
  const select = findSelect(section, 'Add a button for');
  select.value = 'exact:Haiku 5.5';

  const known = [{ name: 'Opus 5.7', place: 'main' } as const, ...setUp.known];
  await settings.changeOptions(modelButtonsInfo.id, () => ({ ...setUp, known }));
  await vi.waitFor(() => expect(rows()[0]).toEqual(['Opus', 'Always the newest Opus, now 5.7']));
  expect(document.activeElement).toBe(down);
  expect(select.value).toBe('exact:Haiku 5.5');

  // The next change here is made to what is stored now, not to what was there when the page opened.
  down.click();
  await vi.waitFor(async () =>
    expect((await modelButtons()).buttons?.at(-1)).toMatchObject({ family: 'Haiku' }),
  );
  expect((await modelButtons()).known).toEqual(known);
});

test('stores the shortcut for the effort arrows', async () => {
  const { section, settings, effort } = await open(null);
  expect(findInput(section, 'Alt + Shift + ↑ / ↓').checked).toBe(true);

  findInput(section, 'Alt + Page Up / Page Down').click();
  await vi.waitFor(async () => expect(await effort()).toEqual({ shortcut: 'alt-page-keys' }));

  await settings.changeOptions(effortStepperInfo.id, () => ({ shortcut: 'none' }));
  await vi.waitFor(() => expect(findInput(section, 'No shortcut').checked).toBe(true));
});

test('ties the warning about Chrome’s menu to the shortcuts it is about', async () => {
  const { section } = await open(null);
  const warned = [...section.querySelectorAll('input[type="radio"]')].filter((radio) =>
    section
      .querySelector(`#${radio.getAttribute('aria-describedby') ?? 'missing'}`)
      ?.textContent.startsWith('Chrome on Windows'),
  );
  expect(warned).toEqual([
    findInput(section, 'Alt + ↑ / ↓'),
    findInput(section, 'Alt + Page Up / Page Down'),
  ]);
});

test('says so when a change cannot be saved, and shows what is really stored', async () => {
  const logged = vi.spyOn(console, 'error').mockReturnValue();
  const { section, storage } = await open(setUp);
  storage.isFull = true;
  const versions = findInput(section, 'Show version numbers');
  versions.click();
  await vi.waitFor(() => expect(versions.checked).toBe(true));
  expect(section.querySelector('[role="alert"]')?.textContent).toContain('could not be');
  expect(logged).toHaveBeenCalledOnce();
  logged.mockRestore();
});
