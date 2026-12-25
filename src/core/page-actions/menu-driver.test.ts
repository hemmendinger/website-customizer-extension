import { beforeEach, describe, expect, test, vi } from 'vitest';
import { MENU_PARTS } from '../../sites/claude/adapter/locators.ts';
import { type FakeClaude, installFakeClaude } from '../../sites/claude/fixtures/fake-claude.ts';
import {
  clickWithMouse,
  eventually,
  letTimeFly,
  newGesture,
  onCleanUp,
  pause,
  sendKey,
  startInput,
  type TestInput,
} from '../fixtures/harness.ts';
import { createMenuDriver, type MenuDriver, type MenuSession } from './menu-driver.ts';

let env: TestInput;
let fake: FakeClaude;
let driver: MenuDriver;

beforeEach(() => {
  letTimeFly();
  env = startInput();
  fake = installFakeClaude();
  onCleanUp(() => fake.remove());
  driver = createMenuDriver({ ...env, menuParts: MENU_PARTS });
  fake.editor.focus();
});

const run = <T>(task: (menu: MenuSession) => Promise<T>) =>
  driver.run(newGesture(env.gestures), fake.modelButton(), task);
const nothing = () => Promise.resolve();
const row = (menu: HTMLElement, selector: string) => menu.querySelector<HTMLElement>(selector)!;
const effortRow = (menu: HTMLElement) => row(menu, '[role="menuitem"]');
const pickSonnet = (menu: MenuSession) => menu.pick(row(menu.root, '[data-model-id="claude-sonnet-5-6"]'));
/** The tab is in the background from now on. */
const hideTab = () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  onCleanUp(() => hidden.mockRestore());
  document.dispatchEvent(new Event('visibilitychange'));
};

test('opens a menu, picks a row, and leaves everything as it was', async () => {
  await run(pickSonnet);
  expect(fake.done).toEqual(['model Sonnet 5.6']);
  expect(fake.openMenus).toBe(0);
  expect(document.activeElement).toBe(fake.editor);
  expect(driver.isBusy).toBe(false);
});

test('waits until a submenu is ready for clicks', async () => {
  await run(async (menu) => {
    const submenu = await menu.openSubmenu(effortRow(menu.root));
    await menu.pick(row(submenu, '[data-effort-id="high"]'));
  });
  expect(fake.done).toEqual(['effort High']);
});

describe('waits for a row that is not there yet', () => {
  const SONNET = '[data-model-id="claude-sonnet-5-6"]';
  const find = (menu: MenuSession) => () => menu.root.querySelector<HTMLElement>(SONNET);

  test('until it is ready for clicks', async () => {
    fake.moods.incompleteMs = 300;
    await run(async (menu) => {
      expect(find(menu)()).toBeNull();
      await menu.pick((await menu.waitFor(find(menu), 1000))!);
    });
    expect(fake.done).toEqual(['model Sonnet 5.6']);
  });

  test('but not for ever', async () => {
    fake.moods.incompleteMs = 2000;
    await run(async (menu) => expect(await menu.waitFor(find(menu), 1000)).toBeNull());
    expect(fake.openMenus).toBe(0);
  });

  test('and not after the feature behind it has been stopped', async () => {
    fake.moods.incompleteMs = 2000;
    const feature = new AbortController();
    const start = performance.now();
    const attempt = driver.run(newGesture(env.gestures, feature.signal), fake.modelButton(), (menu) => {
      setTimeout(() => feature.abort(), 100);
      return menu.waitFor(find(menu), 3000);
    });
    await expect(attempt).rejects.toThrow('was closed');
    expect(performance.now() - start).toBeLessThan(1000);
    expect(fake.openMenus).toBe(0);
  });
});

test('uses a submenu that the mouse pointer has opened already', async () => {
  await run(async (menu) => {
    effortRow(menu.root).dispatchEvent(new MouseEvent('pointerenter'));
    await eventually(() => expect(fake.openMenus).toBe(2));
    const submenu = await menu.openSubmenu(effortRow(menu.root));
    await menu.pick(row(submenu, '[data-effort-id="high"]'));
  });
  expect(fake.done).toEqual(['effort High']);
});

test('closes the menu when nothing was picked, with a submenu open or not', async () => {
  await run(nothing);
  expect(fake.openMenus).toBe(0);
  await run((menu) => menu.openSubmenu(effortRow(menu.root)));
  expect(fake.openMenus).toBe(0);
  expect(fake.done).toEqual([]);
  expect(document.activeElement).toBe(fake.editor);
});

test('closes the menu when the task fails, and passes the error on', async () => {
  await expect(run(() => Promise.reject(new Error('oops')))).rejects.toThrow('oops');
  expect(fake.openMenus).toBe(0);
});

test('sends no key events at all', async () => {
  await run(async (menu) =>
    menu.pick(row(await menu.openSubmenu(effortRow(menu.root)), '[data-effort-id="low"]')),
  );
  expect(fake.seen.filter((event) => event.startsWith('key'))).toEqual([]);
  expect(fake.sentMessages).toBe(0);
});

describe('keeps the menu out of sight', () => {
  /** How many menus could be seen right now, going by the box around each. */
  const menusInSight = () => {
    const boxes = [...document.querySelectorAll('.menu-box')];
    return boxes.filter((box) => getComputedStyle(box).opacity !== '0').length;
  };
  /** The site's button, clicked by the user. */
  const openByHand = async () => {
    fake.modelButton().click();
    await eventually(() => expect(fake.openMenus).toBe(1));
  };

  test('until it has gone, but not when the user opens it', async () => {
    fake.moods.fadingMs = 200;
    let isFading = false;
    await run(async (menu) => {
      const submenu = await menu.openSubmenu(effortRow(menu.root));
      expect([fake.openMenus, menusInSight()]).toEqual([2, 0]);
      await menu.pick(row(submenu, '[data-effort-id="high"]'));
      isFading = submenu.isConnected && fake.openMenus === 0;
      expect(menusInSight()).toBe(0);
    });
    expect(isFading).toBe(true);
    expect(document.querySelector('.menu-box')).toBeNull();
    await openByHand();
    expect(menusInSight()).toBe(1);
  });

  test('unless it cannot be closed', async () => {
    await run(() => {
      fake.modelButton().setAttribute('aria-disabled', 'true');
      return nothing();
    });
    expect([fake.openMenus, menusInSight()]).toEqual([1, 1]);
  });

  test('and cleans up after an instance that was cut off', async () => {
    await run(() => {
      expect(menusInSight()).toBe(0);
      createMenuDriver({ ...env, menuParts: MENU_PARTS });
      expect(menusInSight()).toBe(1);
      return nothing();
    });
  });
});

describe('refuses', () => {
  test('a gesture that was used before', async () => {
    const gesture = newGesture(env.gestures);
    await driver.run(gesture, fake.modelButton(), nothing);
    await expect(driver.run(gesture, fake.modelButton(), nothing)).rejects.toThrow('took too long');
  });

  test('to start for a feature that has stopped', async () => {
    const feature = new AbortController();
    const gesture = newGesture(env.gestures, feature.signal);
    feature.abort();
    await expect(driver.run(gesture, fake.modelButton(), nothing)).rejects.toThrow();
    expect(fake.seen).toEqual([]);
  });

  test('to start in a tab in the background', async () => {
    hideTab();
    await expect(run(nothing)).rejects.toThrow('was closed');
    expect(fake.seen).toEqual([]);
  });

  test('a second session while one is running', async () => {
    const first = run(nothing);
    expect(driver.isBusy).toBe(true);
    await expect(run(nothing)).rejects.toThrow('still being made');
    await first;
  });

  test('a menu the user has open already, and leaves it open', async () => {
    fake.modelButton().click();
    await eventually(() => expect(fake.openMenus).toBe(1));
    await expect(run(nothing)).rejects.toThrow('cannot be opened');
    expect(fake.openMenus).toBe(1);
  });

  test('buttons without a menu, and "Send" even if it had one', async () => {
    const { sendButton } = fake;
    sendButton.setAttribute('aria-haspopup', 'menu');
    const plainButton = fake.modelButton().nextElementSibling as HTMLElement;
    expect(plainButton.textContent).toBe('Mode');
    for (const button of [sendButton, plainButton]) {
      const attempt = driver.run(newGesture(env.gestures), button, nothing);
      await expect(attempt).rejects.toThrow('cannot be opened');
    }
    expect(fake.seen).toEqual([]);
    expect(fake.sentMessages).toBe(0);
  });

  test('a disabled menu button', async () => {
    fake.modelButton().setAttribute('aria-disabled', 'true');
    await expect(run(nothing)).rejects.toThrow('cannot be opened');
    expect(fake.seen).toEqual([]);
  });

  test('rows outside the menus it has opened', async () => {
    const stray = document.createElement('div');
    stray.setAttribute('role', 'menu');
    stray.innerHTML = '<div role="menuitemradio">Delete everything</div>';
    document.body.append(stray);
    onCleanUp(() => stray.remove());
    const clicked = vi.fn();
    stray.addEventListener('click', clicked);
    await expect(run((menu) => menu.pick(row(stray, '[role="menuitemradio"]')))).rejects.toThrow(
      'was closed',
    );
    expect(clicked).not.toHaveBeenCalled();
    expect(fake.openMenus).toBe(0);
  });

  test('rows of any other kind, such as the "Extended" switch', async () => {
    await run((menu) =>
      menu
        .openSubmenu(row(menu.root, '[role="menuitem"]:last-child'))
        .then((more) => menu.pick(row(more, '[data-model-id="claude-opus-4-6"]'))),
    );
    await eventually(() => expect(fake.label).toContain('Opus 4.6'));
    await expect(
      run(async (menu) =>
        menu.pick(row(await menu.openSubmenu(effortRow(menu.root)), '[role="menuitemcheckbox"]')),
      ),
    ).rejects.toThrow('cannot be chosen');
    await expect(run((menu) => menu.pick(effortRow(menu.root)))).rejects.toThrow('cannot be chosen');
    expect(fake.done).toEqual(['model Opus 4.6']);
  });

  test('rows of a menu that has been closed in the meantime', async () => {
    const attempt = run(async (menu) => {
      const target = row(menu.root, '[data-model-id="claude-sonnet-5-6"]');
      fake.modelButton().click();
      await menu.pick(target);
    });
    await expect(attempt).rejects.toThrow('was closed');
    expect(fake.done).toEqual([]);
  });
});

test('gives up when the menu does not open, and is ready for the next try', async () => {
  fake.moods.openingMs = Infinity;
  await expect(run(nothing)).rejects.toMatchObject({ message: 'The menu did not open.', isFault: true });
  expect(document.activeElement).toBe(fake.editor);
  fake.moods.openingMs = 5;
  await expect(run(() => Promise.resolve('fine'))).resolves.toBe('fine');
});

describe('a menu that opens only after the driver has given up', () => {
  beforeEach(async () => {
    fake.moods.openingMs = 3000;
    await expect(run(nothing)).rejects.toThrow('did not open');
    expect(fake.openMenus).toBe(0);
  });

  test('is closed, and the user can go on typing', async () => {
    await pause(3000);
    expect(fake.seen).toEqual(['click BUTTON', 'click BUTTON']);
    expect(fake.openMenus).toBe(0);
    expect(document.activeElement).toBe(fake.editor);
  });

  test('gives the focus back to the place where the user is by then', async () => {
    const search = document.createElement('input');
    document.body.append(search);
    onCleanUp(() => search.remove());
    search.focus();
    await pause(3000);
    expect(fake.seen).toEqual(['click BUTTON', 'click BUTTON']);
    expect(document.activeElement).toBe(search);
  });

  test('gets nothing of what the user types before it is closed again', async () => {
    fake.moods.fadingMs = 200;
    await eventually(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
    // A moment later, when it has been noticed.
    await pause(50);
    expect(sendKey('keydown', 'Enter')).toBe(false);
    await pause(1000);
    expect(sendKey('keydown', 'KeyA')).toBe(true);
  });

  test('is left alone when the user has clicked the button in the meantime', async () => {
    clickWithMouse(fake.modelButton());
    await pause(3000);
    expect(fake.openMenus).toBe(1);
  });
});

describe('typing', () => {
  const type = () => [
    sendKey('keydown', 'KeyS'),
    sendKey('keyup', 'KeyS'),
    sendKey('keydown', 'Alt', { key: 'Alt' }),
  ];
  const keysSeen = () => fake.seen.filter((event) => event.startsWith('key'));

  test('is held back while a session runs, but not a moment longer', async () => {
    await run(() => {
      expect(type()).toEqual([false, true, true]);
      return Promise.resolve();
    });
    expect(keysSeen()).toEqual(['keydown Alt']);
    expect(sendKey('keydown', 'KeyS')).toBe(true);
  });

  test('is held back until the page is as it was, also when a session ends early', async () => {
    fake.moods.fadingMs = 200;
    const feature = new AbortController();
    const attempt = driver.run(newGesture(env.gestures, feature.signal), fake.modelButton(), async (menu) => {
      feature.abort();
      setTimeout(type, 100);
      await pickSonnet(menu);
    });
    await expect(attempt).rejects.toThrow('was closed');
    expect(keysSeen()).toEqual(['keydown Alt']);
    expect(sendKey('keydown', 'KeyS')).toBe(true);
  });
});

describe('clicks', () => {
  test('of the user do nothing in a menu that has just come up under the mouse pointer', async () => {
    await run(async (menu) => {
      const submenu = await menu.openSubmenu(effortRow(menu.root));
      clickWithMouse(row(submenu, '[data-effort-id="max"]'));
      clickWithMouse(row(menu.root, '[data-model-id="claude-haiku-5-5"]'));
      await menu.pick(row(submenu, '[data-effort-id="high"]'));
    });
    expect(fake.done).toEqual(['effort High']);
  });

  test('of the user work again in a menu that they have opened', async () => {
    await run(nothing);
    clickWithMouse(fake.modelButton());
    await eventually(() => expect(fake.openMenus).toBe(1));
    await pause(50);
    clickWithMouse(row(document.body, '[data-model-id="claude-haiku-5-5"]'));
    expect(fake.done).toEqual(['model Haiku 5.5']);
  });
});

describe('stops', () => {
  test('after a few seconds, whatever the task is doing', async () => {
    const attempt = run(async (menu) => {
      await pause(4100);
      await pickSonnet(menu);
    });
    await expect(attempt).rejects.toThrow('was closed');
    expect(fake.done).toEqual([]);
    expect(fake.openMenus).toBe(0);
  });

  test('when the tab goes to the background', async () => {
    const attempt = run(async (menu) => {
      hideTab();
      await pickSonnet(menu);
    });
    await expect(attempt).rejects.toThrow('was closed');
    expect(fake.done).toEqual([]);
    expect(fake.openMenus).toBe(0);
  });

  test('when the feature behind it is stopped', async () => {
    const feature = new AbortController();
    const gesture = newGesture(env.gestures, feature.signal);
    const attempt = driver.run(gesture, fake.modelButton(), async (menu) => {
      feature.abort();
      await pickSonnet(menu);
    });
    await expect(attempt).rejects.toThrow('was closed');
    expect(fake.done).toEqual([]);
    expect(fake.openMenus).toBe(0);
  });
});

describe('the focus', () => {
  test('stays where a dialog of the page or the user has put it', async () => {
    const field = document.createElement('input');
    document.body.append(field);
    onCleanUp(() => field.remove());
    await run(async (menu) => {
      await pickSonnet(menu);
      field.focus();
    });
    expect(document.activeElement).toBe(field);
  });

  test('is nowhere again if it was nowhere before', async () => {
    fake.editor.blur();
    await run(nothing);
    expect(document.activeElement).toBe(document.body);
  });

  test('comes back only after the menu has faded out, because then the page moves it once more', async () => {
    fake.moods.fadingMs = 200;
    await run(pickSonnet);
    await pause(500);
    expect(document.activeElement).toBe(fake.editor);
  });
});
