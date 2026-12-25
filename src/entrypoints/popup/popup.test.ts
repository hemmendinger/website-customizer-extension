import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createSettings } from '../../core/settings.ts';
import type { SiteInfo } from '../../core/site.ts';
import { createStatusRequest } from '../../core/status.ts';
import { createElement } from '../../ui/dom.ts';
import { findButton, findInput } from '../../ui/fixtures/find.ts';
import { MemoryStorage, MemoryTab } from '../../core/fixtures/memory-ports.ts';
import { showPopup } from './popup.ts';

const site: SiteInfo = {
  id: 'example',
  title: 'example.com',
  matches: [],
  features: [
    {
      id: 'example/on',
      title: 'Starts on',
      description: '',
      enabledByDefault: true,
      parseOptions: () => ({}),
    },
    {
      id: 'example/off',
      title: 'Starts off',
      description: '',
      enabledByDefault: false,
      parseOptions: () => ({}),
    },
  ],
};

const answer = (on: object, off: object) => ({
  siteId: 'example',
  features: { 'example/on': on, 'example/off': off },
});
const allGood = answer({ state: 'ok', reason: '' }, { state: 'off', reason: 'Turned off.' });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function open(pageAnswer: unknown, storage = new MemoryStorage()) {
  const settings = createSettings(storage);
  const tab = new MemoryTab();
  tab.answer = pageAnswer;
  const root = createElement('main');
  document.body.replaceChildren(root);
  const calls: string[] = [];
  await showPopup(root, {
    sites: [site],
    settings,
    tab,
    openSettingsPage: () => Promise.resolve(calls.push('open')).then(() => undefined),
    close: () => calls.push('close'),
  });
  return {
    root,
    storage,
    settings,
    tab,
    calls,
    lines: () => [...root.querySelectorAll('p')].map((p) => p.textContent).filter((text) => text !== ''),
    /** What a screen reader adds to the name of a switch. It reads hidden text as well. */
    descriptionOf: (name: string) =>
      document.getElementById(findInput(root, name).getAttribute('aria-describedby') ?? '')?.textContent,
  };
}

/** Long enough for the popup to ask the page several times. */
const waitAWhile = () => vi.advanceTimersByTimeAsync(5000);

test('shows each feature with its switch and how it is doing', async () => {
  const { root, tab, lines, descriptionOf } = await open(allGood);
  expect(root.querySelector('h1')?.textContent).toBe('example.com');
  expect(findInput(root, 'Starts on').checked).toBe(true);
  expect(findInput(root, 'Starts off').checked).toBe(false);
  expect(lines()).toEqual(['Working', 'Turned off.']);
  expect(descriptionOf('Starts off')).toBe('Turned off.');
  expect(tab.asked).toEqual([createStatusRequest()]);
});

test.each([
  ['has no reason', answer({ state: 'idle' }, { state: 'off', reason: ' ' })],
  ['is missing', { siteId: 'example', features: {} }],
])('says so when the status of a feature %s', async (_, pageAnswer) => {
  const { lines } = await open(pageAnswer);
  expect(lines()).toEqual(['Status unknown. Reload the page.', 'Status unknown. Reload the page.']);
});

test.each([undefined, null, 'something else', { siteId: 'another', features: {} }])(
  'says once that it is not running when the answer is %o',
  async (nothing) => {
    const { root, lines, descriptionOf } = await open(nothing);
    expect(lines()).toEqual(['Not running on this page. If this is example.com, reload it.']);
    expect(descriptionOf('Starts on')).toBe('');
    // The switches still work, for the pages where it does run.
    expect(findInput(root, 'Starts on').checked).toBe(true);
  },
);

test('keeps up with the page, however long that takes to change', async () => {
  const { tab, lines } = await open(allGood);
  await waitAWhile();
  expect(lines()).toEqual(['Working', 'Turned off.']);
  tab.answer = answer({ state: 'idle', reason: 'No menu.' }, { state: 'ok', reason: '' });
  await waitAWhile();
  expect(lines()).toEqual(['No menu.', 'Working']);
  tab.answer = undefined;
  await waitAWhile();
  expect(lines()).toEqual(['Not running on this page. If this is example.com, reload it.']);
});

test('waits for an answer before it asks again', async () => {
  const { tab, lines } = await open(undefined);
  const slow = Promise.withResolvers<unknown>();
  const ask = vi.spyOn(tab, 'ask').mockReturnValue(slow.promise);
  await waitAWhile();
  expect(ask).toHaveBeenCalledOnce();
  slow.resolve(allGood);
  await waitAWhile();
  expect(lines()).toEqual(['Working', 'Turned off.']);
  expect(ask.mock.calls.length).toBeGreaterThan(1);
});

test.each([allGood, undefined])('leaves the popup alone while the answer stays %o', async (same) => {
  const { root, tab } = await open(same);
  const onChange = vi.fn();
  new MutationObserver(onChange).observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  });
  await waitAWhile();
  expect(tab.asked.length).toBeGreaterThan(1);
  expect(onChange).not.toHaveBeenCalled();
});

test('stores a switch and shows it the next time', async () => {
  const { root, settings, storage } = await open(allGood);
  findInput(root, 'Starts on').click();
  await vi.advanceTimersByTimeAsync(0);
  expect(findInput(root, 'Starts on').checked).toBe(false);
  expect((await settings.read('example/on')).enabled).toBe(false);
  expect((await settings.read('example/off')).enabled).toBeNull();

  const next = await open(allGood, storage);
  expect(findInput(next.root, 'Starts on').checked).toBe(false);
});

test('puts a switch back that cannot be saved, and says so until a change has been saved', async () => {
  const logged = vi.spyOn(console, 'error').mockReturnValue();
  const { root, storage } = await open(allGood);
  const alert = root.querySelector('[role="alert"]');
  expect(alert?.textContent).toBe('');

  storage.isFull = true;
  const toggle = findInput(root, 'Starts on');
  toggle.click();
  await waitAWhile();
  expect(toggle.checked).toBe(true);
  expect(alert?.textContent).toBe('This change could not be saved.');
  // The second of two quick clicks must not bring back what the first one failed to store.
  toggle.click();
  toggle.click();
  await waitAWhile();
  expect(toggle.checked).toBe(true);
  expect(logged).toHaveBeenCalledTimes(3);
  logged.mockRestore();

  storage.isFull = false;
  findInput(root, 'Starts off').click();
  await vi.advanceTimersByTimeAsync(0);
  expect(alert?.textContent).toBe('');
});

test('opens the settings page and only then closes', async () => {
  const { root, calls } = await open(undefined);
  findButton(root, 'Settings').click();
  await vi.advanceTimersByTimeAsync(0);
  expect(calls).toEqual(['open', 'close']);
});
