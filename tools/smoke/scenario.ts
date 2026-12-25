import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { type ClaudeTab, isBackIn } from './claude-tab.ts';
import { type Action, chord, type Driver, KEYS, type Page, tap, type, until } from './driver.ts';
import type { PageState } from './page/main.ts';
import { PAGE_THAT_NEVER_COMES } from './site.ts';

/**
 * What a user does, written once for all browsers. Every step starts with a freshly loaded page, so a step that
 * fails does not take the next ones with it.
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
  step(
    'shows a button for each model, without resizing the message box',
    async ({ claude, takePictures }) => {
      const { buttons, boxSize, boxSizeAtStart, isInPlace, seen } = await claude.state();
      assert.deepEqual(names(buttons), [...MODELS, ...ARROWS]);
      assert.deepEqual(names(buttons.filter(({ isPressed }) => isPressed)), ['Opus 5.6']);
      assert.deepEqual(new Set(buttons.map(({ height }) => height)), new Set([28]), 'Height of the buttons');
      assert.ok(isInPlace, 'The toolbar is right behind the model button');
      assert.equal(boxSize, boxSizeAtStart, 'Size of the message box');
      assert.deepEqual(seen, [], 'What the page saw of it');
      // For a picture as in everyday use.
      await claude.write();
      await takePictures(claude.page, 'claude');
    },
  ),
  step('looks the same whatever rules the page has for its buttons', async ({ claude }) => {
    const readStyles = async () => (await claude.page.evaluate('toolbarStyles()')) as string[];
    const before = new Set(await readStyles());
    assert.ok(before.size > 1000, 'There is something to compare');
    await claude.page.evaluate(`(() => {
      const [sheet] = document.styleSheets;
      const rules = 'all: initial !important; display: block !important; margin: 5px !important; border: 5px solid red !important; font-size: 40px !important; pointer-events: none !important';
      sheet.insertRule('button:not([data-testid]), website-customizer-toolbar { ' + rules + ' }', sheet.cssRules.length);
    })()`);
    const changed = (await readStyles()).filter((line) => !before.has(line));
    assert.deepEqual(changed, []);
  }),
  step("gives way to the page's own controls when there is little room", async ({ claude }) => {
    const { boxSizeAtStart, modelButtonSize } = await claude.state();
    await claude.page.evaluate("void (document.querySelector('form').style.width = '400px')");
    const now = await claude.state();
    assert.equal(now.boxSize, boxSizeAtStart.replace(/^\d+/, '400'), 'Size of the message box');
    assert.equal(now.modelButtonSize, modelButtonSize, 'Size of the model button');
    const inReach = names(now.buttons.filter(({ isInReach }) => isInReach));
    assert.ok(inReach.length < now.buttons.length, 'There is too little room for all buttons');
    assert.deepEqual(inReach.slice(-ARROWS.length), ARROWS, 'Buttons at the right end');
    // The others can still be reached with the keyboard.
    await claude.write();
    await claude.tabToToolbar();
    for (const name of MODELS) {
      const { focus, buttons } = await claude.state();
      assert.equal(focus, `toolbar: ${name}`);
      assert.ok(buttons.find((button) => button.name === name)?.isInReach, `"${name}" is in sight`);
      await claude.page.input(tap(KEYS.ArrowRight));
    }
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
  step('finds a model that the menu lists only a moment later', async ({ claude }) => {
    await claude.page.evaluate('void (fake.moods.incompleteMs = 300)');
    await claude.write();
    await claude.click('Sonnet 5.6');
    const now = await claude.until(
      'Sonnet 5.6 is selected and the focus is back',
      (state) => state.selection === 'Sonnet 5.6 Medium' && isBackIn('message box', state),
    );
    assert.deepEqual(now.done, ['model Sonnet 5.6']);
    claude.assertMessageIsUntouched(now);
  }),
  step("uses the page's menu without showing it", async ({ claude }) => {
    await claude.page.evaluate('void (fake.moods.fadingMs = 200)');
    await claude.write();
    await claude.click('Sonnet 5.6');
    await claude.until(
      'Sonnet 5.6 is selected and the focus is back',
      (state) => state.selection === 'Sonnet 5.6 Medium' && isBackIn('message box', state),
    );
    await claude.click('Raise effort');
    const now = await claude.until(
      'the effort is one level higher',
      (state) => state.selection === 'Sonnet 5.6 High' && isBackIn('message box', state),
    );
    assert.equal(now.framesWithMenu, 0, 'Frames in which a menu could be seen');
    // Whoever opens it by hand still sees it.
    await claude.clickOnPage('fake.modelButton()');
    await claude.until('the menu is in sight', ({ framesWithMenu }) => framesWithMenu > 0);
  }),
  step('takes quick clicks on an arrow one by one, and stays under the mouse', async ({ claude }) => {
    await claude.write();
    const { x, y } = await claude.findButton('Raise effort');
    await claude.click('Raise effort', [{ type: 'click', x, y }]);
    await claude.until(
      'the effort is two levels higher',
      (state) => state.selection === 'Opus 5.6 Extra' && isBackIn('message box', state),
    );
    // In the same place, although the model button has another width now.
    await claude.page.input([{ type: 'click', x, y }]);
    const now = await claude.until(
      'the effort is three levels higher',
      (state) => state.selection.startsWith('Opus 5.6 Max') && isBackIn('message box', state),
    );
    assert.deepEqual(now.done, ['effort High', 'effort Extra', 'effort Max']);
    claude.assertMessageIsUntouched(now);
  }),
  step('counts clicks on an arrow although the open menu lies over it', async ({ claude }) => {
    await claude.write();
    const { x, y } = await claude.findButton('Raise effort');
    const click: Action = { type: 'click', x, y };
    await letMenusCoverThePage(claude);
    await claude.page.input([click]);
    await claude.until('the menu lies over the arrows', isToolbarCovered);
    await claude.page.input([click, click]);
    const now = await claude.until(
      'the effort is three levels higher',
      (state) => state.selection.startsWith('Opus 5.6 Max') && isBackIn('message box', state),
    );
    assert.deepEqual(now.done, ['effort High', 'effort Max']);
    claude.assertMessageIsUntouched(now);
  }),
  step('counts a click although the menu comes or goes in the middle of it', async ({ claude }) => {
    const { page } = claude;
    await claude.write();
    const { x, y } = await claude.findButton('Raise effort');
    await letMenusCoverThePage(claude);
    // The mouse button goes down on the arrow and comes up on the menu.
    await page.input([{ type: 'mouse down', x, y }, ...chord(SHORTCUT, KEYS.ArrowUp)]);
    await claude.until('the menu lies over the arrows', isToolbarCovered);
    await page.input([{ type: 'mouse up', x, y }]);
    await claude.until(
      'the effort is two levels higher',
      (state) => state.selection === 'Opus 5.6 Extra' && isBackIn('message box', state),
    );
    // It goes down on the menu and comes up on the arrow.
    await page.input(chord(SHORTCUT, KEYS.ArrowDown));
    await claude.until('the menu lies over the arrows again', isToolbarCovered);
    await page.input([{ type: 'mouse down', x, y }]);
    await claude.until(
      'the effort is one level lower',
      (state) => state.selection === 'Opus 5.6 High' && isBackIn('message box', state),
    );
    await page.input([{ type: 'mouse up', x, y }]);
    const now = await claude.until(
      'the effort is one level higher',
      (state) => state.selection === 'Opus 5.6 Extra' && isBackIn('message box', state),
    );
    assert.deepEqual(now.done, ['effort High', 'effort Extra', 'effort High', 'effort Extra']);
    claude.assertMessageIsUntouched(now);
  }),
  step('waits for menus that fade out before it gives the focus back', async ({ claude }) => {
    await claude.page.evaluate('void (fake.moods.fadingMs = 200)');
    await claude.write();
    await claude.click('Sonnet 5.6');
    await claude.until(
      'Sonnet 5.6 is selected and the focus is back',
      (state) => state.selection === 'Sonnet 5.6 Medium' && isBackIn('message box', state),
    );
    // Nothing moves it any more.
    await wait(300);
    claude.assertMessageIsUntouched(await claude.state());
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
  step('does not send the message when Enter is held after a click', async ({ claude }) => {
    const holdEnter = Array.from({ length: 5 }, (): Action => ({ type: 'press', key: KEYS.Enter }));
    await claude.write();
    await claude.click('Fable 5.2', holdEnter);
    await claude.until(
      'Fable 5.2 is selected and the focus is back',
      (state) => state.selection === 'Fable 5.2 Medium' && isBackIn('message box', state),
    );
    await claude.page.input([...holdEnter, { type: 'release', key: KEYS.Enter }]);
    claude.assertMessageIsUntouched(await claude.state());
  }),
  step("ignores input that the page's own scripts make up", async ({ claude }) => {
    await claude.page.evaluate("makeUpInput('Sonnet 5.6')");
    // Commands are carried out in turn, so anything accepted by mistake would come before this one.
    await claude.click('Haiku 5.5');
    const { done } = await claude.until(
      'Haiku 5.5 is selected',
      ({ selection }) => selection === 'Haiku 5.5 Medium',
    );
    assert.deepEqual(done, ['model Haiku 5.5']);
  }),
  step('follows the message box when the page replaces or removes it', async ({ claude }) => {
    await claude.page.evaluate('fake.rebuild()');
    const { toolbars } = await claude.until('the toolbar is in the new box', ({ isInPlace }) => isInPlace);
    assert.equal(toolbars, 1);
    await claude.page.evaluate('fake.removeMessageBox()');
    await claude.until('the toolbar is gone', (state) => state.toolbars === 0);
  }),
  step('knows where it is, also when the page begins to load another and then stays', async ({ claude }) => {
    const { page } = claude;
    const isThere = ({ toolbars }: PageState) => toolbars === 1;
    await page.evaluate("history.pushState(null, '', '/settings/profile')");
    await claude.until('the toolbar is gone', ({ toolbars }) => toolbars === 0);
    await page.evaluate('history.back()');
    await claude.until('the toolbar is back', isThere);
    // Follows a link and presses "Stop". The page does both, because Chrome gives no answers in between.
    await page.evaluate(`void setTimeout(() => {
      location.href = '${PAGE_THAT_NEVER_COMES}';
      setTimeout(stop, 100);
    })`);
    await wait(200);
    await claude.until('the toolbar is still there', isThere);
    // Follows a link and presses "Back". The browser may have kept the old page as it was.
    await page.evaluate("void setTimeout(() => (location.href = '/upgrade'))");
    await untilLoaded(page, '/upgrade');
    await page.evaluate('void setTimeout(() => history.back())');
    await untilLoaded(page, '/new');
    await claude.until('the toolbar is there again', isThere);
  }),
  step('tells the popup how it is doing', async ({ claude, driver, extensionAddress }) => {
    await using popup = await openPopup(driver, extensionAddress);
    await untilPopupSays(popup, 'Working', 'Working');
    await claude.page.evaluate('fake.removeMessageBox()');
    await untilPopupSays(popup, 'This page has no model menu.', 'This page has no model menu.');
  }),
  step(
    'obeys the switch in the popup without a reload',
    async ({ claude, driver, extensionAddress, takePictures }) => {
      await using popup = await openPopup(driver, extensionAddress);
      await showPopup(popup);
      await untilPopupSays(popup, 'Working', 'Working');
      await takePictures(popup, 'popup');
      const toggle = { type: 'click', ...(await findSwitch(popup, 'Effort arrows')) } as const;
      await popup.input([toggle]);
      await untilPopupSays(popup, 'Working', 'Turned off.');
      assert.deepEqual(names((await claude.state()).buttons), MODELS);
      await popup.input([toggle]);
      await untilPopupSays(popup, 'Working', 'Working');
      assert.deepEqual(names((await claude.state()).buttons), [...MODELS, ...ARROWS]);
    },
  ),
  step('lists the models on the settings page', async ({ driver, extensionAddress, takePictures }) => {
    await using options = await driver.newPage({ width: 800, height: 1000 });
    await options.load(`${extensionAddress}/options.html`);
    await until(
      'the settings page lists the models',
      () => options.evaluate('document.body.innerText'),
      (text) => String(text).includes('Always the newest Opus'),
    );
    await takePictures(options, 'options');
  }),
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

/** So that every click hits a row of a menu until it has faded out. On claude.ai a menu may open over the toolbar. */
async function letMenusCoverThePage({ page }: ClaudeTab): Promise<void> {
  await page.evaluate('void (fake.moods.fadingMs = 300)');
  await page.evaluate(`(() => {
    const [sheet] = document.styleSheets;
    sheet.insertRule(".menu-box { inset: 0 }", sheet.cssRules.length);
    sheet.insertRule(".menu-box, [role='menu'] { display: grid }", sheet.cssRules.length);
  })()`);
}

function isToolbarCovered({ buttons }: PageState): boolean {
  return !buttons.some(({ isInReach }) => isInReach);
}

/** While the browser is between two pages, it does not answer. */
async function untilLoaded(page: Page, path: string): Promise<void> {
  await until(
    `${path} has loaded`,
    () => page.evaluate("location.pathname + ' ' + document.readyState").catch(() => 'no answer'),
    (answer) => answer === `${path} complete`,
  );
}

/** Opens the popup in a tab of its own, behind claude.ai. The remote controls cannot open the real one. */
async function openPopup(driver: Driver, extensionAddress: string): Promise<Page> {
  const popup = await driver.newPage({ width: 320, height: 260, isInBackground: true });
  await popup.load(`${extensionAddress}/popup.html`);
  return popup;
}

/**
 * Brings the popup to the front in the extension's own way, because Firefox does not let us do it for extension
 * pages. The real popup lies on top of claude.ai, which stays the active tab, so this one has to go on asking
 * that tab and not itself.
 */
async function showPopup(popup: Page): Promise<void> {
  await popup.evaluate(`(async () => {
    const { tabs } = globalThis.browser ?? chrome;
    const active = await tabs.query({ active: true, currentWindow: true });
    tabs.query = () => Promise.resolve(active);
    await tabs.update((await tabs.getCurrent()).id, { active: true });
  })()`);
}

/** Waits for these lines, one for each feature. */
async function untilPopupSays(popup: Page, ...expected: readonly string[]): Promise<void> {
  await until(
    `the popup says: ${expected.join(', ')}`,
    () => popup.evaluate("[...document.querySelectorAll('.feature p')].map((p) => p.textContent)"),
    (lines) => String(lines) === expected.join(),
  );
}

async function findSwitch(page: Page, name: string): Promise<{ x: number; y: number }> {
  const middle = await page.evaluate(`(() => {
    const label = [...document.querySelectorAll('label')].find((each) => each.innerText.includes('${name}'));
    const { x, y, width, height } = label.querySelector('input').getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  })()`);
  return middle as { x: number; y: number };
}
