import { beforeEach, describe, expect, test, vi } from 'vitest';
import { type FakeClaude, installFakeClaude } from '../../sites/claude/fixtures/fake-claude.ts';
import {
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
  driver = createMenuDriver(env);
  fake.editor.focus();
});

const run = <T>(task: (menu: MenuSession) => Promise<T>) =>
  driver.run(newGesture(env.gestures), fake.modelButton(), task);
const row = (menu: HTMLElement, selector: string) => menu.querySelector<HTMLElement>(selector)!;
const effortRow = (menu: HTMLElement) => row(menu, '[role="menuitem"]');

test('opens a menu, picks a row, and leaves everything as it was', async () => {
  await run((menu) => menu.pick(row(menu.root, '[data-model-id="claude-sonnet-5-6"]')));
  expect(fake.done).toEqual(['model Sonnet 5.6']);
  expect(fake.openMenus).toBe(0);
  expect(document.activeElement).toBe(fake.editor);
});

test('waits until a submenu is ready for clicks', async () => {
  await run(async (menu) => {
    const submenu = await menu.openSubmenu(effortRow(menu.root));
    await menu.pick(row(submenu, '[data-effort-id="high"]'));
  });
  expect(fake.done).toEqual(['effort High']);
});

test('closes the menu when nothing was picked, with a submenu open or not', async () => {
  await run(() => Promise.resolve());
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

describe('refuses', () => {
  test('a gesture that was used before', async () => {
    const gesture = newGesture(env.gestures);
    await driver.run(gesture, fake.modelButton(), () => Promise.resolve());
    await expect(driver.run(gesture, fake.modelButton(), () => Promise.resolve())).rejects.toThrow(
      'took too long',
    );
  });

  test('a second session while one is running', async () => {
    const first = run(() => Promise.resolve());
    await expect(run(() => Promise.resolve())).rejects.toThrow('still being made');
    await first;
  });

  test('a menu the user has open already, and leaves it open', async () => {
    fake.modelButton().click();
    await eventually(() => expect(fake.openMenus).toBe(1));
    await expect(run(() => Promise.resolve())).rejects.toThrow('cannot be opened');
    expect(fake.openMenus).toBe(1);
  });

  test('buttons that are not menu buttons, above all "Send"', async () => {
    fake.editor.textContent = 'hello';
    const attempt = driver.run(newGesture(env.gestures), fake.sendButton, () => Promise.resolve());
    await expect(attempt).rejects.toThrow('cannot be opened');
    expect(fake.sentMessages).toBe(0);
  });

  test('a disabled menu button', async () => {
    fake.modelButton().setAttribute('aria-disabled', 'true');
    await expect(run(() => Promise.resolve())).rejects.toThrow('cannot be opened');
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
  fake.faults.menuNeverOpens = true;
  await expect(run(() => Promise.resolve())).rejects.toMatchObject({
    message: 'The menu did not open.',
    isFault: true,
  });
  expect(document.activeElement).toBe(fake.editor);
  fake.faults.menuNeverOpens = false;
  await expect(run(() => Promise.resolve('fine'))).resolves.toBe('fine');
});

test('holds back typing while a session runs, but not a moment longer', async () => {
  let duringSession: boolean[] = [];
  await run(() => {
    duringSession = [
      sendKey('keydown', 'KeyS'),
      sendKey('keydown', 'Enter'),
      sendKey('keydown', 'Alt', { key: 'Alt' }),
    ];
    return Promise.resolve();
  });
  expect(duringSession).toEqual([false, false, true]);
  expect(fake.seen.filter((event) => event.startsWith('key'))).toEqual(['keydown Alt']);
  expect(sendKey('keydown', 'KeyS')).toBe(true);
});

describe('stops', () => {
  test('after a few seconds, whatever the task is doing', async () => {
    const attempt = run(async (menu) => {
      await pause(4100);
      await menu.pick(row(menu.root, '[data-model-id="claude-sonnet-5-6"]'));
    });
    await expect(attempt).rejects.toThrow('was closed');
    expect(fake.done).toEqual([]);
    expect(fake.openMenus).toBe(0);
  });

  test('when the tab goes to the background', async () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    onCleanUp(() => hidden.mockRestore());
    const attempt = run(async (menu) => {
      document.dispatchEvent(new Event('visibilitychange'));
      await menu.pick(row(menu.root, '[data-model-id="claude-sonnet-5-6"]'));
    });
    await expect(attempt).rejects.toThrow('was closed');
    expect(fake.done).toEqual([]);
    expect(fake.openMenus).toBe(0);
  });

  test('when the feature behind it is stopped', async () => {
    const owner = new AbortController();
    const own = createMenuDriver({ ...env, signal: owner.signal });
    const attempt = own.run(newGesture(env.gestures), fake.modelButton(), async (menu) => {
      owner.abort();
      await menu.pick(row(menu.root, '[data-model-id="claude-sonnet-5-6"]'));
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
      await menu.pick(row(menu.root, '[data-model-id="claude-sonnet-5-6"]'));
      field.focus();
    });
    expect(document.activeElement).toBe(field);
  });

  test('is nowhere again if it was nowhere before', async () => {
    fake.editor.blur();
    await run(() => Promise.resolve());
    expect(document.activeElement).toBe(document.body);
  });
});
