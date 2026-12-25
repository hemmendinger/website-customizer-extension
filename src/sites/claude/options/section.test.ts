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
  return {
    section,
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
    names: () => [...section.querySelectorAll('li strong')].map(({ textContent }) => textContent),
    offers: () => [...findSelect(section, 'Add a button for').options].map(({ text }) => text),
  };
}

function isVisible(element: Element): boolean {
  return element.closest('[hidden]') === null;
}

test('explains the first step until the buttons have been set up on claude.ai', async () => {
  const { section, settings } = await open(null);
  const explanation = [...section.querySelectorAll('p')].find((p) =>
    p.textContent.includes('“Set up models”'),
  );
  if (explanation === undefined) throw new Error('No explanation');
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
  const down = findButton(section, 'Move Opus down');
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

  const up = findButton(section, 'Move Opus up');
  up.focus();
  up.click();
  await vi.waitFor(() => expect(names()).toEqual(['Haiku', 'Opus', 'Opus 5.5']));
  expect(document.activeElement).toBe(up);
});

test('counts every one of several quick clicks', async () => {
  const { section, names } = await open(setUp);
  const up = findButton(section, 'Move Opus 5.5 up');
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
  const { section, modelButtons } = await open({ ...setUp, showVersions: false });
  findButton(section, 'Start over').click();
  await vi.waitFor(async () =>
    expect(await modelButtons()).toEqual({ known: [], buttons: null, showVersions: false }),
  );
  expect(isVisible(findButton(section, 'Start over'))).toBe(false);
});

test('shows changes made elsewhere and keeps the focus and the unfinished pick', async () => {
  const { section, settings, rows, modelButtons } = await open(setUp);
  const down = findButton(section, 'Move Haiku down');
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

test('ties the warning about Chrome’s menu to the shortcut it is about', async () => {
  const { section } = await open(null);
  const id = findInput(section, 'Alt + ↑ / ↓').getAttribute('aria-describedby');
  expect(section.querySelector(`#${id ?? 'missing'}`)?.textContent).toMatch(/^Chrome on Windows/);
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
