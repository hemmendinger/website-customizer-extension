import { describe, expect, test } from 'vitest';
import { sendKey, startInput } from '../fixtures/harness.ts';
import type { Verdict } from './input-hub.ts';

test('offers events layer by layer, and one that is kept goes no further', () => {
  const { input, signal } = startInput();
  const heard: string[] = [];
  const hear = (who: string, verdict: Verdict) => () => {
    heard.push(who);
    return verdict;
  };
  window.addEventListener('keydown', hear('page', 'pass'), { capture: true, signal });
  input.handle('toolbar', { key: hear('toolbar', 'keep') }, signal);
  input.handle('shortcuts', { key: hear('shortcuts', 'pass') }, signal);

  expect(sendKey('keydown', 'KeyA')).toBe(true);

  expect(heard).toEqual(['shortcuts', 'toolbar']);
});

test('the page gets everything that nobody keeps', () => {
  const { input, signal } = startInput();
  const heard: string[] = [];
  input.handle('toolbar', { mouse: () => 'pass' }, signal);
  document.body.addEventListener('click', () => heard.push('page'), { signal });
  document.body.click();
  expect(heard).toEqual(['page']);
});

test('a handler ends with its signal', () => {
  const { input } = startInput();
  const stop = new AbortController();
  const heard: string[] = [];
  const key = ({ code }: KeyboardEvent): Verdict => {
    heard.push(code);
    return 'keep';
  };
  input.handle('toolbar', { key }, stop.signal);
  sendKey('keydown', 'KeyA');
  stop.abort();
  sendKey('keydown', 'KeyB');
  input.handle('toolbar', { key }, stop.signal);
  sendKey('keydown', 'KeyC');
  expect(heard).toEqual(['KeyA']);
});

describe('a swallowed key', () => {
  /** Somebody swallows the first key press and is gone after that. The page notes the rest. */
  const swallowOne = (code: string, options?: KeyboardEventInit) => {
    const { input, signal } = startInput();
    const page: string[] = [];
    for (const type of ['keydown', 'keyup'] as const) {
      window.addEventListener(type, (event) => page.push(`${type} ${event.key}`), { signal });
    }
    const stop = new AbortController();
    input.handle('menu-session', { key: () => 'swallow' }, stop.signal);
    expect(sendKey('keydown', code, options)).toBe(false);
    stop.abort();
    return page;
  };

  test('stays swallowed while it is held, even when the browser passes repeats off as new presses', () => {
    const page = swallowOne('Enter');
    expect(sendKey('keydown', 'Enter', { repeat: true })).toBe(false);
    expect(sendKey('keydown', 'Enter')).toBe(false);
    expect(page).toEqual([]);
  });

  test('is an ordinary key again after it has been let go', () => {
    const page = swallowOne('Enter');
    // Not cancelled: the browser has to know that the key is up.
    expect(sendKey('keyup', 'Enter')).toBe(true);
    expect(page).toEqual([]);
    expect(sendKey('keydown', 'Enter')).toBe(true);
    expect(page).toEqual(['keydown Enter']);
  });

  test('does not hold up other keys', () => {
    const page = swallowOne('Enter');
    sendKey('keydown', 'KeyA');
    expect(page).toEqual(['keydown A']);
  });

  test('may have been let go in another window', () => {
    const page = swallowOne('Enter');
    window.dispatchEvent(new Event('blur'));
    sendKey('keydown', 'Enter');
    expect(page).toEqual(['keydown Enter']);
  });

  test('is told apart from others by its name when it has no code', () => {
    const page = swallowOne('', { key: 'Enter' });
    sendKey('keydown', '', { key: 'a' });
    sendKey('keydown', '', { key: 'Enter' });
    expect(page).toEqual(['keydown a']);
  });
});
