import { beforeEach, describe, expect, test } from 'vitest';
import { sendKey, startInput } from '../fixtures/harness.ts';
import { describeCombo, listenForShortcuts } from './shortcuts.ts';

const ALT_SHIFT = { altKey: true, shiftKey: true };
let ran: string[];
let page: string[];
let isActive: boolean;

function start(isFromUser?: (event: Event) => boolean) {
  const { input, gestures, signal } = startInput(isFromUser);
  ran = [];
  page = [];
  isActive = true;
  listenForShortcuts(
    [
      { combo: { code: 'ArrowUp', alt: true, shift: true }, run: () => ran.push('up') },
      { combo: { code: 'ArrowDown', alt: true, shift: true }, run: () => ran.push('down') },
    ],
    { input, gestures, isActive: () => isActive },
    signal,
  );
  for (const type of ['keydown', 'keyup'] as const) {
    window.addEventListener(type, (event) => page.push(`${type} ${event.code}`), { signal });
  }
}

describe('with the browser’s own events', () => {
  beforeEach(() => start());

  test('runs once per press and keeps the whole press from the page', () => {
    expect(sendKey('keydown', 'ArrowUp', ALT_SHIFT)).toBe(false);
    sendKey('keyup', 'ArrowUp', ALT_SHIFT);
    sendKey('keydown', 'ArrowDown', ALT_SHIFT);
    expect(ran).toEqual(['up', 'down']);
    expect(page).toEqual([]);
  });

  test.each([
    ['fewer modifiers', { altKey: true }],
    ['more modifiers', { ...ALT_SHIFT, ctrlKey: true }],
    ['the Windows key', { ...ALT_SHIFT, metaKey: true }],
    ['AltGr', { ...ALT_SHIFT, modifierAltGraph: true }],
    ['an unfinished word in another script', { ...ALT_SHIFT, isComposing: true }],
    ['a key that was already held', { ...ALT_SHIFT, repeat: true }],
  ])('leaves alone: %s', (_what, options) => {
    expect(sendKey('keydown', 'ArrowUp', options)).toBe(true);
    expect(ran).toEqual([]);
    expect(page).toEqual(['keydown ArrowUp']);
  });

  test('leaves the number pad alone', () => {
    sendKey('keydown', 'Numpad8', { ...ALT_SHIFT, key: 'ArrowUp' });
    expect(ran).toEqual([]);
  });

  test('a held key counts once, even if the browser passes repeats off as new presses', () => {
    sendKey('keydown', 'ArrowUp', ALT_SHIFT);
    expect(sendKey('keydown', 'ArrowUp', { ...ALT_SHIFT, repeat: true })).toBe(false);
    expect(sendKey('keydown', 'ArrowUp', { ...ALT_SHIFT, repeat: false })).toBe(false);
    expect(ran).toEqual(['up']);
    expect(page).toEqual([]);
  });

  test('a key stays ours when the modifiers are let go first', () => {
    sendKey('keydown', 'ArrowUp', ALT_SHIFT);
    expect(sendKey('keydown', 'ArrowUp', { repeat: true })).toBe(false);
    sendKey('keyup', 'ArrowUp');
    expect(page).toEqual([]);
    expect(sendKey('keydown', 'ArrowUp')).toBe(true);
    expect(page).toEqual(['keydown ArrowUp']);
  });

  test('letting go of Alt after a shortcut does not reach the browser’s menu; any other time it may', () => {
    sendKey('keydown', 'ArrowUp', ALT_SHIFT);
    sendKey('keyup', 'ArrowUp', ALT_SHIFT);
    expect(sendKey('keyup', 'AltLeft', { key: 'Alt' })).toBe(false);
    expect(sendKey('keyup', 'AltLeft', { key: 'Alt' })).toBe(true);
    expect(page).toEqual(['keyup AltLeft', 'keyup AltLeft']);
  });

  test('a key that was let go in another window works again', () => {
    sendKey('keydown', 'ArrowUp', ALT_SHIFT);
    window.dispatchEvent(new Event('blur'));
    sendKey('keydown', 'ArrowUp', ALT_SHIFT);
    expect(ran).toEqual(['up', 'up']);
  });
});

test('ignores events made up by a script', () => {
  start((event) => event.isTrusted);
  expect(sendKey('keydown', 'ArrowUp', ALT_SHIFT)).toBe(true);
  expect(ran).toEqual([]);
});

test('leaves all keys to the page while it is not active', () => {
  start();
  isActive = false;
  expect(sendKey('keydown', 'ArrowUp', ALT_SHIFT)).toBe(true);
  expect(ran).toEqual([]);
  expect(page).toEqual(['keydown ArrowUp']);
});

test('describeCombo', () => {
  expect(describeCombo({ code: 'ArrowUp', alt: true, shift: true })).toBe('Alt+Shift+↑');
  expect(describeCombo({ code: 'PageDown', ctrl: true })).toBe('Ctrl+Page Down');
  expect(describeCombo({ code: 'F2' })).toBe('F2');
});
