import { beforeEach, describe, expect, test, vi } from 'vitest';
import { onCleanUp, sendKey, startInput, type TestInput } from '../fixtures/harness.ts';
import { OPEN_POPOVER } from '../fixtures/jsdom-gaps.ts';
import { createToolbar, type Toolbar, TOOLBAR_TAG, type ToolbarButton } from './toolbar.ts';

let env: TestInput;
let toolbar: Toolbar;
let anchor: HTMLElement;
let pageHeard: string[];
let pressed: string[];

const button = (key: string, more: Partial<ToolbarButton> = {}): ToolbarButton => ({
  key,
  face: key,
  onPress: () => pressed.push(key),
  ...more,
});
const hosts = () => [...document.querySelectorAll(TOOLBAR_TAG)];
const shown = () => [...hosts()[0]!.shadowRoot!.querySelectorAll('button')];
const named = (name: string) =>
  shown().find((node) => (node.getAttribute('aria-label') ?? node.textContent) === name)!;
const focused = () => hosts()[0]!.shadowRoot!.activeElement?.textContent;

beforeEach(() => {
  env = startInput();
  pageHeard = [];
  pressed = [];
  const row = document.createElement('div');
  anchor = document.createElement('button');
  row.append(anchor);
  document.body.append(row);
  onCleanUp(() => row.remove());
  // The page listens everywhere: above the toolbar, and early.
  for (const type of ['click', 'keydown', 'keyup', 'mousedown']) {
    window.addEventListener(type, () => pageHeard.push(`window ${type}`), {
      capture: true,
      signal: env.signal,
    });
    row.addEventListener(type, () => pageHeard.push(`row ${type}`));
  }
  toolbar = createToolbar({ label: 'Test', ...env });
  toolbar.placeBefore(anchor);
});

test('sits in front of its anchor, once, and moves along', () => {
  toolbar.placeBefore(anchor);
  expect(hosts()).toHaveLength(1);
  expect(anchor.previousElementSibling).toBe(hosts()[0]);

  const elsewhere = document.createElement('div');
  const other = document.createElement('button');
  elsewhere.append(other);
  toolbar.placeBefore(other);
  expect(other.previousElementSibling?.localName).toBe(TOOLBAR_TAG);

  toolbar.placeBefore(null);
  expect(toolbar.isPlaced).toBe(false);
});

test('removes what an earlier instance has left behind', () => {
  toolbar = createToolbar({ label: 'Second', ...env });
  toolbar.placeBefore(anchor);
  expect(hosts()).toHaveLength(1);
  expect(hosts()[0]!.shadowRoot!.querySelector('[role=toolbar]')?.getAttribute('aria-label')).toBe('Second');
});

test('shows sections in order, whichever came first', () => {
  toolbar.addSection(20, env.signal).show([button('C')]);
  toolbar.addSection(10, env.signal).show([button('A'), button('B')]);
  expect(shown().map((node) => node.textContent)).toEqual(['A', 'B', 'C']);
});

test('a section goes when its feature stops', () => {
  const stop = new AbortController();
  toolbar.addSection(10, stop.signal).show([button('A')]);
  toolbar.addSection(20, env.signal).show([button('B')]);
  stop.abort();
  expect(shown().map((node) => node.textContent)).toEqual(['B']);
  expect(shown()[0]!.tabIndex).toBe(0);
});

test('tells assistive technology what each button is and does', () => {
  toolbar
    .addSection(10, env.signal)
    .show([
      button('A', { isPressed: true, hint: 'Hint' }),
      button('up', { face: { icon: 'arrow-up', name: 'Raise' }, isDisabled: true }),
    ]);
  expect(named('A').getAttribute('aria-pressed')).toBe('true');
  expect(named('A').title).toBe('Hint');
  expect(named('Raise').getAttribute('aria-disabled')).toBe('true');
  expect(named('Raise').querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  expect(named('Raise').hasAttribute('aria-pressed')).toBe(false);
});

describe('presses', () => {
  beforeEach(() => {
    toolbar.addSection(10, env.signal).show([button('A'), button('B', { isDisabled: true })]);
  });

  test('a click reaches the feature and not the page', () => {
    named('A').click();
    expect(pressed).toEqual(['A']);
    expect(pageHeard).toEqual([]);
  });

  test('a disabled button does nothing, and the page does not hear of it either', () => {
    named('B').click();
    expect(pressed).toEqual([]);
    expect(pageHeard).toEqual([]);
  });

  test('a click made up by a script does nothing', () => {
    const strict = startInput((event) => event.isTrusted);
    const other = createToolbar({ label: 'Strict', ...strict });
    other.placeBefore(anchor);
    other.addSection(10, strict.signal).show([button('A')]);
    named('A').click();
    expect(pressed).toEqual([]);
  });

  test('pressing the mouse button leaves the focus alone', () => {
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, composed: true });
    named('A').dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});

describe('the keyboard', () => {
  beforeEach(() => {
    toolbar.addSection(10, env.signal).show([button('A'), button('B'), button('C')]);
    named('A').focus();
  });

  test('one tab stop; arrows, Home and End move inside', () => {
    expect(shown().map((node) => node.tabIndex)).toEqual([0, -1, -1]);
    sendKey('keydown', 'ArrowRight');
    expect(focused()).toBe('B');
    expect(shown().map((node) => node.tabIndex)).toEqual([-1, 0, -1]);
    sendKey('keydown', 'End');
    expect(focused()).toBe('C');
    sendKey('keydown', 'ArrowRight');
    expect(focused()).toBe('A');
    sendKey('keydown', 'ArrowLeft');
    expect(focused()).toBe('C');
    sendKey('keydown', 'Home');
    expect(focused()).toBe('A');
    expect(pageHeard).toEqual([]);
  });

  test.each([
    ['Enter', { key: 'Enter' }],
    ['Ctrl+Enter', { key: 'Enter', ctrlKey: true }],
    ['Space', { key: ' ' }],
  ])('%s stays in the toolbar and still works the button', (_name, options) => {
    // `true` means the browser goes on to click the button.
    expect(sendKey('keydown', 'any', options)).toBe(true);
    expect(sendKey('keyup', 'any', options)).toBe(true);
    expect(pageHeard).toEqual([]);
  });

  test('holding Enter counts as one press', () => {
    expect(sendKey('keydown', 'Enter', { key: 'Enter', repeat: true })).toBe(false);
  });

  test('all other keys go to the page as always', () => {
    sendKey('keydown', 'KeyK', { ctrlKey: true });
    sendKey('keydown', 'ArrowRight', { altKey: true });
    expect(pageHeard).toEqual(['window keydown', 'row keydown', 'window keydown', 'row keydown']);
    expect(focused()).toBe('A');
  });
});

test('a focused button keeps the focus when the toolbar is shown again', () => {
  const section = toolbar.addSection(10, env.signal);
  section.show([button('A'), button('B')]);
  named('B').focus();
  section.show([button('A', { isPressed: true }), button('B', { face: 'B 2' }), button('C')]);
  expect(focused()).toBe('B 2');
  section.show([button('C'), button('A')]);
  expect(shown().map((node) => node.textContent)).toEqual(['C', 'A']);
  expect(shown().filter((node) => node.tabIndex === 0)).toHaveLength(1);
});

describe('a message', () => {
  const heard = () => hosts()[0]!.shadowRoot!.querySelector('[role=status]')!.textContent;
  const seen = () => hosts()[0]!.shadowRoot!.querySelector(`[${OPEN_POPOVER}]`)?.textContent;
  beforeEach(() => {
    vi.useFakeTimers();
    onCleanUp(() => vi.useRealTimers());
  });

  test('can be seen and heard, and goes away by itself', () => {
    toolbar.say('First');
    vi.advanceTimersByTime(4000);
    toolbar.say('Second');
    vi.advanceTimersByTime(4000);
    expect([seen(), heard()]).toEqual(['Second', 'Second']);
    vi.advanceTimersByTime(1000);
    expect([seen(), heard()]).toEqual([undefined, '']);
  });

  test('does no harm when the toolbar is not on the page', () => {
    toolbar.placeBefore(null);
    toolbar.say('Nobody is here');
    vi.advanceTimersByTime(5000);
    toolbar.placeBefore(anchor);
    expect(seen()).toBeUndefined();
  });
});

test('leaves no trace', () => {
  const own = startInput();
  const stop = new AbortController();
  const other = createToolbar({ label: 'Other', ...own, signal: stop.signal });
  other.placeBefore(anchor);
  stop.abort();
  other.placeBefore(anchor);
  expect(hosts()).toHaveLength(0);
});
