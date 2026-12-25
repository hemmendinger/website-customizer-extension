import { beforeEach, describe, expect, test, vi } from 'vitest';
import {
  clickWithMouse,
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
import { effortStepper } from './features/effort-stepper/feature.ts';
import { effortStepperInfo } from './features/effort-stepper/settings.ts';
import { modelButtons } from './features/model-buttons/feature.ts';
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
  // Only these two, so that a new feature does not get in the way of what is tested here.
  const twoFeatures = { ...claudeSite, features: [modelButtons, effortStepper] };
  site = runSite(twoFeatures, { address, settings: createSettings(storage), input, gestures, signal });
  await eventually(() => expect(names()).toContain('Raise effort'));
  fake.editor.focus();
}

const only = (name: string) => ({ choices: [{ follow: 'exact', name }] });
/** Opus 5.7 has come out. */
const NEWER_MODELS: readonly FakeModel[] = [
  { name: 'Opus 5.7', place: 'main', levels: ['Medium'] },
  ...FAKE_MODELS,
];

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

const click = (name: string) => clickWithMouse(find(name));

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

test('runs on pages that may have a message box, and not on those about the account', () => {
  const isActiveOn = (path: string) => claudeSite.isActiveOn(new URL(path, 'https://claude.ai'));
  const accountPages = [
    ...['/login', '/logout', '/magic-link', '/oauth/authorize', '/sso', '/onboarding', '/invite/1'],
    ...['/settings', '/settings/billing', '/admin-settings', '/upgrade', '/security'],
  ];
  expect(accountPages.filter(isActiveOn)).toEqual([]);
  const otherPages = ['/', '/new', '/chat/1', '/project/1', '/recents', '/login-tips'];
  expect(otherPages.filter(isActiveOn)).toEqual(otherPages);
});

describe('at first', () => {
  test('there is a button for each model, and nothing happens on the page', async () => {
    await start();
    expect(names()).toEqual([...MAIN, 'Lower effort', 'Raise effort']);
    expect(pressed()).toEqual(['Opus 5.6']);
    await idle();
    expect(fake.seen).toEqual([]);
    expect(storage.entries.size).toBe(0);
  });

  test('the buttons that version 0.1.0 has stored do not count', async () => {
    await start({
      stored: {
        known: [{ name: 'Opus 5.6', place: 'main' }],
        buttons: [{ follow: 'newest', family: 'Opus' }],
        showVersions: true,
      },
    });
    expect(names()).toEqual([...MAIN, 'Lower effort', 'Raise effort']);
  });
});

describe('model buttons', () => {
  test('one click switches the model and the user can go on typing', async () => {
    await start();
    click('Sonnet 5.6');
    await eventually(() => expect(pressed()).toEqual(['Sonnet 5.6']));
    await idle();
    expect(fake.label).toBe('Model: Sonnet 5.6 Medium');
    expect(fake.done).toEqual(['model Sonnet 5.6']);
    expect(document.activeElement).toBe(fake.editor);
    expect(fake.sentMessages).toBe(0);
  });

  test('the button of the current model does not even open the menu', async () => {
    await start();
    click('Opus 5.6');
    await idle();
    expect(fake.seen).toEqual([]);
    expect(message()).toBe('');
  });

  test('but it counts while the change to another model is under way', async () => {
    await start();
    click('Sonnet 5.6');
    click('Opus 5.6');
    await eventually(() => expect(fake.done).toEqual(['model Sonnet 5.6', 'model Opus 5.6']));
    await idle();
    expect(fake.label).toBe('Model: Opus 5.6 Medium');
  });

  test('the others work as well when the main list has nothing but the current model', async () => {
    const models = FAKE_MODELS.map((model): FakeModel => {
      return { ...model, place: model.name === 'Opus 5.6' ? 'main' : 'more' };
    });
    await start({ models });
    click('Sonnet 5.6');
    await eventually(() => expect(pressed()).toEqual(['Sonnet 5.6']));
    await idle();
    expect(names()).toEqual([...MAIN, 'Lower effort', 'Raise effort']);
    click('Haiku 5.5');
    await eventually(() => expect(pressed()).toEqual(['Haiku 5.5']));
    expect(fake.done).toEqual(['model Sonnet 5.6', 'model Haiku 5.5']);
  });

  test('finds a pinned version under "More models"', async () => {
    await start({ stored: only('Opus 5.5') });
    expect(names()).toEqual(['Opus 5.5', 'Lower effort', 'Raise effort']);
    click('Opus 5.5');
    await eventually(() => expect(pressed()).toEqual(['Opus 5.5']));
    expect(fake.done).toEqual(['model Opus 5.5']);
  });

  test('any click finds out about a new version', async () => {
    await start({ models: NEWER_MODELS });
    click('Haiku 5.5');
    await eventually(() => expect(names()).toContain('Opus 5.7'));
    expect(names()).not.toContain('Opus 5.6');
    click('Opus 5.7');
    await eventually(() => expect(pressed()).toEqual(['Opus 5.7']));
    expect(fake.done).toEqual(['model Haiku 5.5', 'model Opus 5.7']);
    // The settings page can still offer the old one.
    expect(await storedOptions(modelButtonsInfo.id)).toMatchObject({
      models: expect.arrayContaining(['Opus 5.7', 'Opus 5.6']) as unknown,
    });
  });

  test('a second click is not lost when the first one has found a new version', async () => {
    await start({ models: NEWER_MODELS });
    click('Sonnet 5.6');
    click('Haiku 5.5');
    await eventually(() => expect(pressed()).toEqual(['Haiku 5.5']));
    expect(fake.done).toEqual(['model Sonnet 5.6', 'model Haiku 5.5']);
    // The news is stored after the last one.
    await eventually(() => expect(names()).toContain('Opus 5.7'));
  });

  test('can leave out the version numbers', async () => {
    await start({ stored: { showVersions: false } });
    expect(names()).toEqual(['Fable', 'Opus', 'Sonnet', 'Haiku', 'Lower effort', 'Raise effort']);
    expect(pressed()).toEqual(['Opus']);
  });

  test('says so when a model is not on offer, and stays on', async () => {
    await start({ stored: only('Opus 2') });
    for (let i = 0; i < 4; i++) {
      click('Opus 2');
      await idle();
    }
    expect(message()).toBe('claude.ai does not offer Opus 2 right now.');
    expect(fake.done).toEqual([]);
    expect(health(modelButtonsInfo.id)?.state).toBe('ok');
  });

  test('says what there is when that is little', async () => {
    await start({ models: FAKE_MODELS.filter(({ name }) => name === 'Opus 5.6') });
    click('Sonnet 5.6');
    await eventually(() =>
      expect(message()).toBe('claude.ai does not offer Sonnet 5.6 right now, only Opus 5.6.'),
    );
    await idle();
    // It may be there again the next time.
    expect(names()).toEqual([...MAIN, 'Lower effort', 'Raise effort']);
    expect(health(modelButtonsInfo.id)?.state).toBe('ok');
  });

  describe('with an older version under "More models"', () => {
    const OLD: FakeModel = { name: 'Sonnet 5.5', place: 'more', levels: ['Medium'] };

    test('waits for the one it shows when the list is not complete at first', async () => {
      await start({ models: [...FAKE_MODELS, OLD] });
      fake.moods.incompleteMs = 300;
      click('Sonnet 5.6');
      await eventually(() => expect(pressed()).toEqual(['Sonnet 5.6']));
      expect(fake.done).toEqual(['model Sonnet 5.6']);
    });

    test('does not choose that one instead when the one it shows is gone', async () => {
      await start({ models: [...FAKE_MODELS.filter(({ name }) => name !== 'Sonnet 5.6'), OLD] });
      click('Sonnet 5.6');
      await eventually(() => expect(message()).toBe('claude.ai does not offer Sonnet 5.6 right now.'));
      await idle();
      expect(fake.done).toEqual([]);
    });
  });

  test('does not click a model that cannot be chosen', async () => {
    const models = FAKE_MODELS.map((model) => ({ ...model, isDisabled: model.name === 'Fable 5.2' }));
    await start({ models });
    click('Fable 5.2');
    await eventually(() => expect(message()).toBe('claude.ai does not offer Fable 5.2 right now.'));
    await idle();
    expect(fake.done).toEqual([]);
  });

  test('stays with the version there is when a newer one cannot be chosen yet', async () => {
    const teaser: FakeModel = { name: 'Sonnet 6', place: 'main', levels: [], isDisabled: true };
    await start({ models: [teaser, ...FAKE_MODELS] });
    click('Sonnet 5.6');
    await eventually(() => expect(pressed()).toEqual(['Sonnet 5.6']));
    await idle();
    expect(names()).toEqual([...MAIN, 'Lower effort', 'Raise effort']);
  });

  test('quick clicks are carried out one after the other', async () => {
    await start();
    click('Sonnet 5.6');
    click('Haiku 5.5');
    await eventually(() => expect(pressed()).toEqual(['Haiku 5.5']));
    expect(fake.done).toEqual(['model Sonnet 5.6', 'model Haiku 5.5']);
  });

  test('a click that is still waiting when the feature is turned off does nothing', async () => {
    await start();
    click('Sonnet 5.6');
    click('Haiku 5.5');
    await eventually(() => expect(fake.done).toEqual(['model Sonnet 5.6']));
    await createSettings(storage).setEnabled(modelButtonsInfo.id, false);
    await idle();
    expect(fake.done).toEqual(['model Sonnet 5.6']);
  });

  test('Enter that is pressed right after a click, and held, does not send the message', async () => {
    await start();
    click('Sonnet 5.6');
    await eventually(() => expect(fake.openMenus).toBe(1));
    sendKey('keydown', 'Enter');
    await idle();
    expect(document.activeElement).toBe(fake.editor);
    sendKey('keydown', 'Enter', { repeat: true });
    sendKey('keydown', 'Enter');
    sendKey('keyup', 'Enter');
    expect(fake.sentMessages).toBe(0);
    expect(fake.done).toEqual(['model Sonnet 5.6']);
    // The next one is meant for the message box.
    sendKey('keydown', 'Enter');
    expect(fake.sentMessages).toBe(1);
  });
});

describe('effort', () => {
  test('the arrows go one level at a time', async () => {
    await start();
    click('Raise effort');
    await eventually(() => expect(fake.label).toBe('Model: Opus 5.6 High'));
    await idle();
    click('Lower effort');
    await eventually(() => expect(fake.label).toBe('Model: Opus 5.6 Medium'));
    expect(fake.done).toEqual(['effort High', 'effort Medium']);
  });

  test('a quick second click does not close the menu that the first one has opened', async () => {
    await start();
    click('Raise effort');
    await eventually(() => expect(fake.openMenus).toBe(1));
    click('Raise effort');
    await eventually(() => expect(fake.label).toBe('Model: Opus 5.6 Extra'));
    expect(fake.done).toEqual(['effort High', 'effort Extra']);
  });

  test('a quick second click counts although the levels have opened right over the arrow', async () => {
    await start();
    for (const element of [hosts()[0]!, find('Raise effort')])
      vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 30, 30));
    click('Raise effort');
    await eventually(() => expect(fake.openMenus).toBe(2));
    clickWithMouse(document.querySelector<HTMLElement>('[data-effort-id="low"]')!, { x: 115, y: 115 });
    await eventually(() => expect(fake.label).toBe('Model: Opus 5.6 Extra'));
    expect(fake.done).toEqual(['effort High', 'effort Extra']);
  });

  test('the shortcut works while typing, and the page never sees it', async () => {
    await start();
    press('ArrowUp');
    await eventually(() => expect(fake.label).toBe('Model: Opus 5.6 High'));
    await idle();
    expect(fake.seen.filter((event) => event.startsWith('key'))).toEqual([]);
    expect(document.activeElement).toBe(fake.editor);
    expect(fake.sentMessages).toBe(0);
  });

  test('quick presses are added up', async () => {
    await start();
    press('ArrowUp');
    press('ArrowUp');
    press('ArrowUp');
    press('ArrowDown');
    await eventually(() => expect(fake.label).toBe('Model: Opus 5.6 Extra'));
    await idle();
    expect(fake.done).toEqual(['effort High', 'effort Extra']);
  });

  test('stops at the top, says so, and then no longer opens the menu for nothing', async () => {
    await start();
    for (let i = 0; i < 9; i++) press('ArrowUp');
    await eventually(() => expect(fake.label).toBe('Model: Opus 5.6 Max 4× or more usage'));
    await idle();
    expect(isDisabled('Raise effort')).toBe(true);
    expect(isDisabled('Lower effort')).toBe(false);
    expect(message()).toBe('');
    const clicksSoFar = fake.seen.length;
    click('Raise effort');
    press('ArrowUp');
    await idle();
    expect(fake.seen).toHaveLength(clicksSoFar);
    expect(message()).toBe('Max is as far as it goes.');
    expect(health(effortStepperInfo.id)?.state).toBe('ok');
  });

  test('at the top of one model, a press right after the change to another counts for that one', async () => {
    await start();
    for (let i = 0; i < 4; i++) press('ArrowUp');
    await eventually(() => expect(isDisabled('Raise effort')).toBe(true));
    await idle();
    click('Sonnet 5.6');
    click('Raise effort');
    await eventually(() => expect(fake.label).toBe('Model: Sonnet 5.6 High'));
    expect(message()).toBe('');
  });

  test('can be turned round at the top before the last step is done', async () => {
    await start();
    for (let i = 0; i < 4; i++) press('ArrowUp');
    await eventually(() => expect(isDisabled('Raise effort')).toBe(true));
    await idle();
    click('Lower effort');
    click('Raise effort');
    await eventually(() => expect(fake.done.slice(-2)).toEqual(['effort Extra', 'effort Max']));
    expect(message()).toBe('');
  });

  test('uses the levels each model has, and never touches "Extended"', async () => {
    await start({ stored: only('Opus 4.6') });
    click('Opus 4.6');
    await eventually(() => expect(fake.label).toBe('Model: Opus 4.6 Medium'));
    press('ArrowUp');
    press('ArrowUp');
    await eventually(() => expect(fake.label).toContain('Model: Opus 4.6 Max'));
    expect(fake.done).not.toContain('extended');
  });

  test('finds out that a model has no levels, and says so', async () => {
    await start({ stored: only('Opus 3') });
    click('Opus 3');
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

  const ALT = { altKey: true };
  test.each([
    ['alt-shift-arrows', 'ArrowUp', 'ArrowDown', ALT_SHIFT],
    ['alt-arrows', 'ArrowUp', 'ArrowDown', ALT],
    ['alt-page-keys', 'PageUp', 'PageDown', ALT],
  ])('with the shortcut "%s"', async (shortcut, up, down, modifiers) => {
    await createSettings(storage).changeOptions(effortStepperInfo.id, () => ({ shortcut }));
    await start();
    sendKey('keydown', up, modifiers);
    await eventually(() => expect(fake.done).toEqual(['effort High']));
    await idle();
    sendKey('keydown', down, modifiers);
    await eventually(() => expect(fake.done).toEqual(['effort High', 'effort Medium']));
  });

  test('the shortcut can be switched off, also while the page is open', async () => {
    await start();
    await createSettings(storage).changeOptions(effortStepperInfo.id, () => ({ shortcut: 'none' }));
    await idle();
    press('ArrowUp');
    await idle();
    expect(fake.done).toEqual([]);
    expect(fake.seen).toEqual(['keydown ArrowUp', 'keyup ArrowUp']);
  });
});

describe('the page', () => {
  test('gets the toolbar back when the site swaps the message box, exactly once', async () => {
    await start();
    fake.rebuild();
    await eventually(() => expect(hosts()[0]?.previousElementSibling).toBe(fake.modelButton()));
    expect(hosts()).toHaveLength(1);
    click('Sonnet 5.6');
    await eventually(() => expect(fake.label).toBe('Model: Sonnet 5.6 Medium'));
  });

  test('has no toolbar without a message box, and the popup says why', async () => {
    await start();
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
    await start();
    fake.modelButton().click();
    await eventually(() => expect(fake.openMenus).toBe(1));
    await pause(50);
    document.querySelector<HTMLElement>('[data-model-id="claude-haiku-5-5"]')!.click();
    await eventually(() => expect(pressed()).toEqual(['Haiku 5.5']));
  });

  test('loses the toolbar on account pages and gets it back afterwards', async () => {
    await start();
    address.goTo('/settings/profile');
    expect(hosts()).toHaveLength(0);
    address.goTo('/chat/1');
    await eventually(() => expect(hosts()).toHaveLength(1));
  });

  test('is left alone after it has thrown the toolbar out again and again', async () => {
    silenceWarnings();
    await start();
    const hostile = new MutationObserver(() => hosts().forEach((host) => host.remove()));
    hostile.observe(document.body, { childList: true, subtree: true });
    onCleanUp(() => hostile.disconnect());
    hosts()[0]!.remove();
    await eventually(() => expect(health(modelButtonsInfo.id)?.state).toBe('off'));
    expect(health(modelButtonsInfo.id)?.reason).toBe('claude.ai keeps removing the toolbar.');
    expect(health(effortStepperInfo.id)?.state).toBe('off');
  });
});

describe('when menus fade out', () => {
  test('the user can still go on typing', async () => {
    await start();
    fake.moods.fadingMs = 200;
    click('Sonnet 5.6');
    await eventually(() => expect(pressed()).toEqual(['Sonnet 5.6']));
    await pause(1000);
    expect(document.activeElement).toBe(fake.editor);
  });
});

describe('when claude.ai no longer behaves as expected', () => {
  /** Long enough for a command to give up. */
  const outcome = () => pause(3000);

  test('a feature switches itself off after three faults in a row, and leaves the other alone', async () => {
    silenceWarnings();
    await start();
    const tryTwice = async () => {
      for (let i = 0; i < 2; i++) {
        click('Sonnet 5.6');
        await outcome();
        expect(message()).toBe('The menu did not open.');
      }
    };
    fake.moods.openingMs = Infinity;
    await tryTwice();
    // A command that works makes up for them.
    fake.moods.openingMs = 5;
    click('Haiku 5.5');
    await outcome();
    fake.moods.openingMs = Infinity;
    await tryTwice();
    expect(health(modelButtonsInfo.id)?.state).toBe('ok');
    click('Sonnet 5.6');
    await outcome();
    expect(health(modelButtonsInfo.id)).toEqual({
      state: 'off',
      reason: 'The menu did not open. Load the page again to retry.',
    });
    expect(names()).toEqual(['Lower effort', 'Raise effort']);
    expect(health(effortStepperInfo.id)?.state).toBe('ok');
  });

  test('it says what is wrong, and changes nothing by guessing', async () => {
    await start();
    const problemAfter = async (name: string) => {
      click(name);
      await outcome();
      return message();
    };
    fake.moods.labelNeverChanges = true;
    expect(await problemAfter('Sonnet 5.6')).toBe('claude.ai did not switch to Sonnet 5.6.');
    expect(await problemAfter('Raise effort')).toBe('claude.ai did not change the effort to High.');
    const { done } = fake;
    const doneSoFar = [...done];
    fake.moods.marksNoCurrentLevel = true;
    expect(await problemAfter('Raise effort')).toBe('The menu does not say which effort level is selected.');
    fake.moods.hasNoEffortRow = true;
    // Two faults before this one, so the feature gives up now.
    silenceWarnings();
    await problemAfter('Raise effort');
    expect(health(effortStepperInfo.id)?.reason).toMatch(/^The effort levels were not found in the menu\./);
    expect(done).toEqual(doneSoFar);
    expect(fake.openMenus).toBe(0);
  });

  test('a menu without models is a fault', async () => {
    await start({ models: FAKE_MODELS.filter(({ place }) => place === 'more') });
    click('Sonnet 5.6');
    await eventually(() => expect(message()).toBe('No models were found in the menu.'));
    expect(storage.entries.size).toBe(0);
  });
});

test('switching a feature off removes every trace of it', async () => {
  await start();
  await createSettings(storage).setEnabled(effortStepperInfo.id, false);
  await eventually(() => expect(names()).toEqual(MAIN));
  press('ArrowUp');
  await idle();
  expect(fake.done).toEqual([]);
  await createSettings(storage).setEnabled(modelButtonsInfo.id, false);
  await eventually(() => expect(hosts()).toHaveLength(0));
});
