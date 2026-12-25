import assert from 'node:assert/strict';
import { createStatusRequest, parseSiteStatus } from '../../src/core/status.ts';
import { type ClaudeTab, isBackIn } from './claude-tab.ts';
import { chord, type Driver, KEYS, type Page, tap, type, until } from './driver.ts';

/**
 * What a user does, written once for all browsers. Every step starts with a freshly loaded page, so a step that
 * fails does not take the next ones with it. Only the settings made in step 2 stay.
 */

export interface Scene {
  readonly driver: Driver;
  readonly claude: ClaudeTab;
  /** Where the extension's own pages are. */
  readonly extensionAddress: string;
  /** Saves pictures of a page in light and dark colours. */
  readonly takePictures: (page: Page, name: string) => Promise<void>;
}

export interface Step {
  readonly title: string;
  readonly run: (scene: Scene) => Promise<void>;
}

const MODELS = ['Fable 5.2', 'Opus 5.6', 'Sonnet 5.6', 'Haiku 5.5'];
const ARROWS = ['Lower effort', 'Raise effort'];
const SHORTCUT = [KEYS.Alt, KEYS.Shift];

function step(title: string, run: Step['run']): Step {
  return { title, run };
}

export const STEPS: readonly Step[] = [
  step('shows the toolbar, with its styles, without resizing the message box', async ({ claude }) => {
    const { buttons, boxSize, boxSizeAtStart, isInPlace } = await claude.state();
    assert.deepEqual(names(buttons), ['Set up models', ...ARROWS]);
    assert.deepEqual(new Set(buttons.map(({ height }) => height)), new Set([28]), 'Height of the buttons');
    assert.ok(isInPlace, 'The toolbar is beside the model button');
    assert.equal(boxSize, boxSizeAtStart, 'Size of the message box');
  }),
  step('sets up a button for each model without choosing one', async ({ claude, takePictures }) => {
    await claude.click('Set up models');
    const { buttons, done, selection } = await claude.until(
      'the model buttons are there and the menus are closed',
      (now) => now.buttons.length === MODELS.length + ARROWS.length && now.openMenus === 0,
    );
    assert.deepEqual(names(buttons), [...MODELS, ...ARROWS]);
    assert.deepEqual(names(buttons.filter(({ isPressed }) => isPressed)), ['Opus 5.6']);
    assert.deepEqual(done, []);
    assert.equal(selection, 'Opus 5.6 Medium');
    // For a picture as in everyday use, and to move the mouse off the toolbar.
    await claude.write();
    await takePictures(claude.page, 'claude');
  }),
  step("gives way to the page's own controls when there is little room", async ({ claude }) => {
    const { boxSizeAtStart, modelButtonSize } = await claude.state();
    await claude.page.evaluate("void (document.querySelector('form').style.width = '400px')");
    const now = await claude.state();
    assert.equal(now.boxSize, boxSizeAtStart.replace(/^\d+/, '400'), 'Size of the message box');
    assert.equal(now.modelButtonSize, modelButtonSize, 'Size of the model button');
  }),
  step('switches the model with a click and leaves the message alone', async ({ claude }) => {
    await claude.write();
    await claude.click('Sonnet 5.6');
    const now = await claude.until(
      'Sonnet 5.6 is selected and the focus is back',
      (state) => state.selection === 'Sonnet 5.6 Medium' && isBackIn('message box', state),
    );
    assert.deepEqual(names(now.buttons.filter(({ isPressed }) => isPressed)), ['Sonnet 5.6']);
    assert.deepEqual(now.done, ['model Sonnet 5.6']);
    claude.assertMessageIsUntouched(now);
  }),
  step('changes the effort with the keyboard shortcut', async ({ claude }) => {
    await claude.write();
    await claude.page.input(chord(SHORTCUT, KEYS.ArrowUp));
    await claude.until(
      'the effort is one level higher',
      (state) => state.selection === 'Opus 5.6 High' && isBackIn('message box', state),
    );
    await claude.page.input(chord(SHORTCUT, KEYS.ArrowDown, KEYS.ArrowDown));
    const lowest = await claude.until(
      'the effort is two levels lower',
      (state) => state.selection === 'Opus 5.6 Low' && isBackIn('message box', state),
    );
    await claude.page.input(chord(SHORTCUT, KEYS.ArrowDown));
    // Then it only says so, and the menu stays closed.
    const now = await claude.until('the toolbar has something to say', ({ message }) => message !== '');
    assert.equal(now.selection, 'Opus 5.6 Low');
    assert.deepEqual(now.done, lowest.done, 'Nothing changes at the lowest level');
    assert.equal(now.boxSize, now.boxSizeAtStart, 'Size of the message box');
    assert.deepEqual(
      now.seen.filter((event) => /Arrow(Up|Down)/.test(event)),
      [],
      'Arrow keys that the page saw',
    );
    claude.assertMessageIsUntouched(now);
  }),
  step('switches the model with the keyboard alone', async ({ claude }) => {
    const { page } = claude;
    await claude.write();
    await claude.tabToToolbar();
    await page.input([KEYS.ArrowRight, KEYS.ArrowRight].flatMap(tap));
    await claude.until('the third button has the focus', ({ focus }) => focus === 'toolbar: Sonnet 5.6');
    await page.input(tap(KEYS.Enter));
    await claude.until(
      'Enter has selected Sonnet 5.6 and the focus is back',
      (state) => state.selection === 'Sonnet 5.6 Medium' && isBackIn('toolbar: Sonnet 5.6', state),
    );
    await page.input([...tap(KEYS.ArrowRight), ...tap(KEYS.Space)]);
    const now = await claude.until(
      'Space has selected Haiku 5.5 and the focus is back',
      (state) => state.selection === 'Haiku 5.5 Medium' && isBackIn('toolbar: Haiku 5.5', state),
    );
    assert.deepEqual(now.done, ['model Sonnet 5.6', 'model Haiku 5.5']);
    assert.equal(now.text, 'hello world');
    assert.equal(now.sentMessages, 0, 'Messages sent');
  }),
  step('keeps what is typed right after a click out of the menu', async ({ claude }) => {
    await claude.write();
    await claude.click('Fable 5.2', [...tap(KEYS.Enter), ...tap(KEYS.Space), ...type('x')]);
    const now = await claude.until(
      'Fable 5.2 is selected and the focus is back',
      (state) => state.selection === 'Fable 5.2 Medium' && isBackIn('message box', state),
    );
    assert.deepEqual(now.keysInMenus, []);
    assert.deepEqual(now.done, ['model Fable 5.2']);
    claude.assertMessageIsUntouched(now);
  }),
  step('follows the message box when the page replaces or removes it', async ({ claude }) => {
    await claude.page.evaluate('fake.rebuild()');
    const { toolbars } = await claude.until('the toolbar is in the new box', ({ isInPlace }) => isInPlace);
    assert.equal(toolbars, 1);
    await claude.page.evaluate('fake.removeMessageBox()');
    await claude.until('the toolbar is gone', (state) => state.toolbars === 0);
  }),
  step('tells the popup how it is doing', async ({ claude, driver, extensionAddress }) => {
    await using popup = await openBehind(driver, `${extensionAddress}/popup.html`);
    const untilStatus = (expected: string) =>
      until(
        `both features report "${expected}"`,
        () => askForStatus(popup),
        (states) => states.join() === `${expected},${expected}`,
      );
    await untilStatus('ok');
    await claude.page.evaluate('fake.removeMessageBox()');
    await untilStatus('idle');
  }),
  step(
    'obeys the switch in the popup without a reload, and shows its settings',
    async ({ claude, driver, extensionAddress, takePictures }) => {
      {
        // Behind claude.ai, because the popup reports on the tab that is showing.
        await using popup = await openBehind(driver, `${extensionAddress}/popup.html`);
        await until(
          'the popup says that both features work',
          () => popup.evaluate('document.body.innerText'),
          (text) => String(text).split('Working').length === 3,
        );
        await showTab(popup);
        await takePictures(popup, 'popup');
        for (const expected of [MODELS, [...MODELS, ...ARROWS]]) {
          await popup.input([{ type: 'click', ...(await findSwitch(popup, 'Effort arrows')) }]);
          await claude.until(
            `the toolbar has only these buttons: ${expected.join(', ')}`,
            ({ buttons }) => names(buttons).join() === expected.join(),
          );
        }
      }
      await using options = await driver.newPage({ width: 800, height: 1000 });
      await options.load(`${extensionAddress}/options.html`);
      await until(
        'the settings page lists the models',
        () => options.evaluate('document.body.innerText'),
        (text) => String(text).includes('Always the newest Opus'),
      );
      await takePictures(options, 'options');
    },
  ),
  step('survives being reloaded, without leaving a dead toolbar behind', async ({ claude, driver }) => {
    const { page } = claude;
    await page.evaluate("void (window.oldToolbar = document.querySelector('website-customizer-toolbar'))");
    const { x, y } = await claude.findButton('Haiku 5.5');
    await driver.loadExtension();
    // Firefox replaces it by itself. In Chrome it stays until the user notices.
    if (await page.evaluate('oldToolbar.isConnected')) await page.input([{ type: 'click', x, y }]);
    await until(
      'the old toolbar is gone',
      () => page.evaluate('oldToolbar.isConnected'),
      (isThere) => isThere === false,
    );
    await claude.load();
    await claude.click('Sonnet 5.6');
    await claude.until('it works again', ({ selection }) => selection === 'Sonnet 5.6 Medium');
    assert.equal((await claude.state()).toolbars, 1);
  }),
];

function names(buttons: readonly { readonly name: string }[]): string[] {
  return buttons.map(({ name }) => name);
}

/** The extension's own way to show a tab. The remote control of Firefox cannot do it for extension pages. */
async function showTab(extensionPage: Page): Promise<void> {
  await extensionPage.evaluate(`(async () => {
    const { tabs } = globalThis.browser ?? chrome;
    await tabs.update((await tabs.getCurrent()).id, { active: true });
  })()`);
}

async function openBehind(driver: Driver, address: string): Promise<Page> {
  const page = await driver.newPage({ width: 320, height: 260, isInBackground: true });
  await page.load(address);
  return page;
}

/** Asks as the popup does, but asks every tab. Returns the state of each feature. */
async function askForStatus(extensionPage: Page): Promise<string[]> {
  const answers = await extensionPage.evaluate(`(async () => {
    const { tabs } = globalThis.browser ?? chrome;
    const ask = ({ id }) => tabs.sendMessage(id, ${JSON.stringify(createStatusRequest())}).catch(() => null);
    return Promise.all((await tabs.query({})).map(ask));
  })()`);
  return (answers as unknown[])
    .map(parseSiteStatus)
    .flatMap((status) => Object.values(status?.features ?? {}))
    .map(({ state }) => state);
}

async function findSwitch(page: Page, name: string): Promise<{ x: number; y: number }> {
  const middle = await page.evaluate(`(() => {
    const label = [...document.querySelectorAll('label')].find((each) => each.innerText.includes('${name}'));
    const { x, y, width, height } = label.querySelector('input').getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  })()`);
  return middle as { x: number; y: number };
}
