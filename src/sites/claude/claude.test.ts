import { beforeEach, describe, expect, test } from 'vitest';
import {
  eventually,
  letTimeFly,
  onCleanUp,
  pause,
  sendKey,
  silenceWarnings,
  startInput,
} from '../../core/fixtures/harness.ts';
import { MemoryAddress, MemoryStorage } from '../../core/fixtures/memory-ports.ts';
import { runSite, type SiteRuntime } from '../../core/runtime.ts';
import { createSettings } from '../../core/settings.ts';
import { TOOLBAR_TAG } from '../../core/toolbar/toolbar.ts';
import { effortStepperInfo } from './features/effort-stepper/settings.ts';
import { modelButtonsInfo } from './features/model-buttons/settings.ts';
import { FAKE_MODELS, type FakeClaude, type FakeModel, installFakeClaude } from './fixtures/fake-claude.ts';
import { claudeInfo } from './info.ts';
import { claudeSite } from './site.ts';

/** The whole claude.ai part of the extension against the imitation page. Only the browser itself is missing. */

const ALT_SHIFT = { altKey: true, shiftKey: true };
const MAIN = ['Fable 5.2', 'Opus 5.6', 'Sonnet 5.6', 'Haiku 5.5'];

let fake: FakeClaude;
let site: SiteRuntime;
let storage: MemoryStorage;
let address: MemoryAddress;

beforeEach(() => {
  letTimeFly();
  storage = new MemoryStorage();
  address = new MemoryAddress('https://claude.ai/new');
});

async function start({
  models,
  stored,
}: { models?: readonly FakeModel[]; stored?: object } = {}): Promise<void> {
  if (stored !== undefined) await createSettings(storage).changeOptions(modelButtonsInfo.id, () => stored);
  const { input, gestures, signal } = startInput();
  fake = installFakeClaude(models);
  onCleanUp(() => fake.remove());
  site = runSite(claudeSite, { address, settings: createSettings(storage), input, gestures, signal });
  await eventually(() => expect(names()).toContain('Raise effort'));
  fake.editor.focus();
}

const known = FAKE_MODELS.map(({ name, place }) => ({ name, place }));
const buttons = (...families: string[]) => families.map((family) => ({ follow: 'newest', family }));
const READY = { known, buttons: buttons('Fable', 'Opus', 'Sonnet', 'Haiku'), showVersions: true };

const hosts = () => document.querySelectorAll(TOOLBAR_TAG);
const shown = () => [...(hosts()[0]?.shadowRoot?.querySelectorAll('button') ?? [])];
const nameOf = (button: Element) => button.getAttribute('aria-label') ?? button.textContent;
const names = () => shown().map(nameOf);
const pressed = () =>
  shown()
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map(nameOf);
const isDisabled = (name: string) => find(name).getAttribute('aria-disabled') === 'true';
const message = () => hosts()[0]?.shadowRoot?.querySelector('[role=status]')?.textContent;
const health = (id: string) => site.status().features[id];
const storedOptions = async (id: string) => (await createSettings(storage).read(id)).options;

function find(name: string): HTMLElement {
  const button = shown().find((candidate) => nameOf(candidate) === name);
  if (button === undefined) throw new Error(`No button "${name}" among ${names().join(', ')}`);
  return button;
}

function press(code: string): void {
  sendKey('keydown', code, ALT_SHIFT);
  sendKey('keyup', code, ALT_SHIFT);
}

/** Menus closed again, focus settled, nothing else on its way. */
const idle = async () => {
  await pause(50);
  await eventually(() => expect(fake.openMenus).toBe(0));
  await pause(100);
};

test('the site description lists exactly the features that run', () => {
  expect(claudeSite.features.map(({ info }) => info)).toEqual(claudeInfo.features);
});

describe('setting up', () => {
  test('one click reads both lists, changes nothing on the site and adds a button per model', async () => {
    await start();
    expect(names()).toEqual(['Set up models', 'Lower effort', 'Raise effort']);
    find('Set up models').click();
    await eventually(() => expect(names()).toEqual([...MAIN, 'Lower effort', 'Raise effort']));
    expect(pressed()).toEqual(['Opus 5.6']);
    await idle();
    expect(fake.done).toEqual([]);
    expect(await storedOptions(modelButtonsInfo.id)).toEqual(READY);
  });

  test('nothing is read from the menu before that click', async () => {
    await start();
    await idle();
    expect(fake.seen).toEqual([]);
    expect(storage.entries.size).toBe(0);
  });
});

describe('model buttons', () => {
  test('one click switches the model and the user can go on typing', async () => {
    await start({ stored: READY });
    find('Sonnet 5.6').click();
    await eventually(() => expect(pressed()).toEqual(['Sonnet 5.6']));
    await idle();
    expect(fake.label).toBe('Model: Sonnet 5.6 Medium');
    expect(fake.done).toEqual(['model Sonnet 5.6']);
    expect(document.activeElement).toBe(fake.editor);
    expect(fake.sentMessages).toBe(0);
  });

  test('the button of the current model does nothing', async () => {
    await start({ stored: READY });
    find('Opus 5.6').click();
    await idle();
    expect(fake.done).toEqual([]);
    expect(message()).toBe('');
  });

  test('finds a pinned version under "More models"', async () => {
    await start({ stored: { ...READY, buttons: [{ follow: 'exact', name: 'Opus 5.5' }] } });
    expect(names()).toEqual(['Opus 5.5', 'Lower effort', 'Raise effort']);
    find('Opus 5.5').click();
    await eventually(() => expect(pressed()).toEqual(['Opus 5.5']));
    expect(fake.done).toEqual(['model Opus 5.5']);
  });

  test('follows a new version and remembers its name', async () => {
    const models = [{ name: 'Opus 5.7', place: 'main', levels: ['Medium'] } as const, ...FAKE_MODELS];
    await start({ models, stored: { ...READY, buttons: buttons('Opus') } });
    expect(names()).toContain('Opus 5.6');
    find('Opus 5.6').click();
    await eventually(() => expect(pressed()).toEqual(['Opus 5.7']));
    expect(fake.done).toEqual(['model Opus 5.7']);
  });

  test('can leave out the version numbers', async () => {
    await start({ stored: { ...READY, showVersions: false } });
    expect(names()).toEqual(['Fable', 'Opus', 'Sonnet', 'Haiku', 'Lower effort', 'Raise effort']);
    expect(pressed()).toEqual(['Opus']);
  });

  test('says so when a model is not on offer, and stays on', async () => {
    await start({ stored: { ...READY, buttons: [{ follow: 'exact', name: 'Opus 2' }] } });
    for (let i = 0; i < 4; i++) {
      find('Opus 2').click();
      await idle();
    }
    expect(message()).toBe('claude.ai does not list this model.');
    expect(fake.done).toEqual([]);
    expect(health(modelButtonsInfo.id)?.state).toBe('ok');
  });

  test('does not click a model that cannot be chosen', async () => {
    const models = FAKE_MODELS.map((model) => ({ ...model, isDisabled: model.name === 'Fable 5.2' }));
    await start({ models, stored: READY });
    find('Fable 5.2').click();
    await eventually(() => expect(message()).toBe('Fable 5.2 cannot be chosen right now.'));
    expect(fake.done).toEqual([]);
  });

  test('quick clicks are carried out one after the other', async () => {
    await start({ stored: READY });
    find('Sonnet 5.6').click();
    find('Haiku 5.5').click();
    await eventually(() => expect(pressed()).toEqual(['Haiku 5.5']));
    expect(fake.done).toEqual(['model Sonnet 5.6', 'model Haiku 5.5']);
  });
});

describe('effort', () => {
  test('the arrows go one level at a time', async () => {
    await start({ stored: READY });
    find('Raise effort').click();
    await eventually(() => expect(fake.label).toBe('Model: Opus 5.6 High'));
    await idle();
    find('Lower effort').click();
    await eventually(() => expect(fake.label).toBe('Model: Opus 5.6 Medium'));
    expect(fake.done).toEqual(['effort High', 'effort Medium']);
  });

  test('the shortcut works while typing, and the page never sees it', async () => {
    await start({ stored: READY });
    press('ArrowUp');
    await eventually(() => expect(fake.label).toBe('Model: Opus 5.6 High'));
    await idle();
    expect(fake.seen.filter((event) => event.startsWith('key'))).toEqual([]);
    expect(document.activeElement).toBe(fake.editor);
    expect(fake.sentMessages).toBe(0);
  });

  test('quick presses are added up', async () => {
    await start({ stored: READY });
    press('ArrowUp');
    press('ArrowUp');
    press('ArrowUp');
    press('ArrowDown');
    await eventually(() => expect(fake.label).toBe('Model: Opus 5.6 Extra'));
    await idle();
    expect(fake.done).toEqual(['effort High', 'effort Extra']);
  });

  test('stops at the top, says so, and then no longer opens the menu for nothing', async () => {
    await start({ stored: READY });
    for (let i = 0; i < 9; i++) press('ArrowUp');
    await eventually(() => expect(fake.label).toBe('Model: Opus 5.6 Max 4× or more usage'));
    await idle();
    expect(isDisabled('Raise effort')).toBe(true);
    expect(isDisabled('Lower effort')).toBe(false);
    expect(message()).toBe('');
    const clicksSoFar = fake.seen.length;
    find('Raise effort').click();
    press('ArrowUp');
    await idle();
    expect(fake.seen).toHaveLength(clicksSoFar);
    expect(message()).toBe('Max is as far as it goes.');
    expect(health(effortStepperInfo.id)?.state).toBe('ok');
  });

  test('uses the levels each model has, and never touches "Extended"', async () => {
    await start({ stored: { ...READY, buttons: [{ follow: 'exact', name: 'Opus 4.6' }] } });
    find('Opus 4.6').click();
    await eventually(() => expect(fake.label).toBe('Model: Opus 4.6 Medium'));
    press('ArrowUp');
    press('ArrowUp');
    await eventually(() => expect(fake.label).toContain('Model: Opus 4.6 Max'));
    expect(fake.done).not.toContain('extended');
  });

  test('finds out that a model has no levels, and says so', async () => {
    await start({ stored: { ...READY, buttons: [{ follow: 'exact', name: 'Opus 3' }] } });
    find('Opus 3').click();
    await eventually(() => expect(fake.label).toBe('Model: Opus 3'));
    await idle();
    press('ArrowUp');
    await eventually(() => expect(message()).toBe('This model has no effort levels.'));
    await idle();
    expect([isDisabled('Lower effort'), isDisabled('Raise effort')]).toEqual([true, true]);
    const before = fake.seen.length;
    press('ArrowUp');
    await idle();
    expect(fake.seen).toHaveLength(before);
    expect(fake.done).toEqual(['model Opus 3']);
    expect(health(effortStepperInfo.id)?.state).toBe('ok');
  });

  test('the shortcut can be changed or switched off', async () => {
    await createSettings(storage).changeOptions(effortStepperInfo.id, () => ({ shortcut: 'none' }));
    await start({ stored: READY });
    press('ArrowUp');
    await idle();
    expect(fake.done).toEqual([]);
    await createSettings(storage).changeOptions(effortStepperInfo.id, () => ({ shortcut: 'alt-page-keys' }));
    sendKey('keydown', 'PageUp', { altKey: true });
    await eventually(() => expect(fake.done).toEqual(['effort High']));
  });
});

describe('the page', () => {
  test('gets the toolbar back when the site swaps the message box, exactly once', async () => {
    await start({ stored: READY });
    fake.rebuild();
    await eventually(() => expect(hosts()[0]?.nextElementSibling).toBe(fake.modelButton()));
    expect(hosts()).toHaveLength(1);
    find('Sonnet 5.6').click();
    await eventually(() => expect(fake.label).toBe('Model: Sonnet 5.6 Medium'));
  });

  test('has no toolbar without a message box, and the popup says why', async () => {
    await start({ stored: READY });
    expect(health(effortStepperInfo.id)).toEqual({ state: 'ok', reason: '' });
    fake.removeMessageBox();
    await eventually(() =>
      expect(health(effortStepperInfo.id)).toEqual({ state: 'idle', reason: 'This page has no model menu.' }),
    );
    expect(hosts()).toHaveLength(0);
    // The shortcut is the page's again.
    expect(sendKey('keydown', 'ArrowUp', ALT_SHIFT)).toBe(true);
    expect(fake.seen).toEqual(['keydown ArrowUp']);
  });

  test('follows changes that the user makes in the site’s own menu', async () => {
    await start({ stored: READY });
    fake.modelButton().click();
    await eventually(() => expect(fake.openMenus).toBe(1));
    document.querySelector<HTMLElement>('[data-model-id="claude-haiku-5-5"]')!.click();
    await eventually(() => expect(pressed()).toEqual(['Haiku 5.5']));
  });

  test('loses the toolbar on account pages and gets it back afterwards', async () => {
    await start({ stored: READY });
    address.goTo('/settings/profile');
    expect(hosts()).toHaveLength(0);
    address.goTo('/chat/1');
    await eventually(() => expect(hosts()).toHaveLength(1));
  });

  test('is left alone after it has thrown the toolbar out again and again', async () => {
    silenceWarnings();
    await start({ stored: READY });
    const hostile = new MutationObserver(() => hosts().forEach((host) => host.remove()));
    hostile.observe(document.body, { childList: true, subtree: true });
    onCleanUp(() => hostile.disconnect());
    hosts()[0]!.remove();
    await eventually(() => expect(health(modelButtonsInfo.id)?.state).toBe('off'));
    expect(health(modelButtonsInfo.id)?.reason).toBe('claude.ai keeps removing the toolbar.');
    expect(health(effortStepperInfo.id)?.state).toBe('off');
  });
});

describe('when claude.ai no longer behaves as expected', () => {
  test('a command that has no effect is reported, and after three the feature switches itself off', async () => {
    silenceWarnings();
    await start({ stored: READY });
    fake.faults.menuNeverOpens = true;
    for (let i = 0; i < 2; i++) {
      find('Sonnet 5.6').click();
      await eventually(() => expect(message()).toBe('The menu did not open.'));
      await idle();
    }
    expect(health(modelButtonsInfo.id)?.state).toBe('ok');
    find('Sonnet 5.6').click();
    await eventually(() => expect(health(modelButtonsInfo.id)?.state).toBe('off'));
    expect(names()).toEqual(['Lower effort', 'Raise effort']);
    expect(health(effortStepperInfo.id)?.state).toBe('ok');
  });

  test('a change that does not show on the model button counts as failed', async () => {
    await start({ stored: READY });
    fake.faults.labelNeverChanges = true;
    find('Sonnet 5.6').click();
    await eventually(() => expect(message()).toBe('claude.ai did not switch to Sonnet 5.6.'));
  });
});

test('switching a feature off removes every trace of it', async () => {
  await start({ stored: READY });
  await createSettings(storage).setEnabled(effortStepperInfo.id, false);
  expect(names()).toEqual(MAIN);
  press('ArrowUp');
  await idle();
  expect(fake.done).toEqual([]);
  await createSettings(storage).setEnabled(modelButtonsInfo.id, false);
  expect(hosts()).toHaveLength(0);
});
