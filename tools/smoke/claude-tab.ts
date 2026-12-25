import assert from 'node:assert/strict';
import { type Action, KEYS, type Page, tap, type, until } from './driver.ts';
import type { ButtonState, PageState } from './page/main.ts';

const MESSAGE = 'hello world';
const CURSOR = 'hello'.length;

/** The tab with the imitation of claude.ai, as the scenario sees it. */
export class ClaudeTab {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  /** Starts over with a new page and waits for the toolbar. */
  async load(): Promise<void> {
    await this.page.bringToFront();
    await this.page.load('https://claude.ai/new');
    await this.until('the toolbar is there', ({ buttons }) => buttons.length > 0);
  }

  async state(): Promise<PageState> {
    return (await this.page.evaluate('state()')) as PageState;
  }

  until(what: string, isRight: (state: PageState) => boolean): Promise<PageState> {
    return until(what, () => this.state(), isRight);
  }

  async findButton(name: string): Promise<ButtonState> {
    const { buttons } = await this.state();
    const button = buttons.find((each) => each.name === name);
    assert.ok(button, `There is a button "${name}"`);
    return button;
  }

  /** Clicks a button of the toolbar. `next` follows without a pause. */
  async click(name: string, next: readonly Action[] = []): Promise<void> {
    const { x, y, isInReach } = await this.findButton(name);
    assert.ok(isInReach, `The mouse can reach the button "${name}"`);
    await this.page.input([{ type: 'click', x, y }, ...next]);
  }

  /** Clicks an element of the page, which is given as a script. `next` follows without a pause. */
  async clickOnPage(element: string, next: readonly Action[] = []): Promise<void> {
    const middle = await this.page.evaluate(`(() => {
      const { x, y, width, height } = (${element}).getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    })()`);
    await this.page.input([{ type: 'click', ...(middle as { x: number; y: number }) }, ...next]);
  }

  /** Clicks into the message box, writes a message and puts the cursor after its first word. */
  async write(): Promise<void> {
    const back = Array.from({ length: MESSAGE.length - CURSOR }, () => tap(KEYS.ArrowLeft)).flat();
    await this.clickOnPage('fake.editor', [...type(MESSAGE), ...back]);
    await this.until('the message is written', ({ text, cursor }) => text === MESSAGE && cursor === CURSOR);
  }

  assertMessageIsUntouched({ text, cursor, focus, sentMessages }: PageState): void {
    assert.deepEqual(
      { text, cursor, focus, sentMessages },
      { text: MESSAGE, cursor: CURSOR, focus: 'message box', sentMessages: 0 },
    );
  }

  /** Presses Tab until the focus is in the toolbar. */
  async tabToToolbar(): Promise<void> {
    for (let presses = 0; presses < 5; presses++) {
      await this.page.input(tap(KEYS.Tab));
      if ((await this.state()).focus.startsWith('toolbar')) return;
    }
    assert.fail('The toolbar cannot be reached with the Tab key');
  }
}

/** The menus are gone and the focus is where it was before they opened. */
export function isBackIn(place: string, { focus, menus }: PageState): boolean {
  return menus === 0 && focus === place;
}
