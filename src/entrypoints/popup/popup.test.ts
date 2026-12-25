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

async function open(pageAnswer: unknown) {
  const storage = new MemoryStorage();
  const settings = createSettings(storage);
  const tab = new MemoryTab();
  tab.answer = pageAnswer;
  const root = createElement('main');
  document.body.replaceChildren(root);
  const calls: string[] = [];
  const show = () =>
    showPopup(root, {
      sites: [site],
      settings,
      tab,
      openSettingsPage: () => Promise.resolve(calls.push('open')).then(() => undefined),
      close: () => calls.push('close'),
    });
  await show();
  return {
    root,
    storage,
    settings,
    tab,
    calls,
    show,
    lines: () =>
      [...root.querySelectorAll<HTMLElement>('p')].filter((p) => !p.hidden).map((p) => p.textContent),
  };
}

test('shows each feature with its switch and how it is doing', async () => {
  const { root, tab, lines } = await open(allGood);
  expect(root.querySelector('h1')?.textContent).toBe('example.com');
  expect(findInput(root, 'Starts on').checked).toBe(true);
  expect(findInput(root, 'Starts off').checked).toBe(false);
  expect(lines()).toEqual(['Working', 'Turned off.']);
  expect(tab.asked).toEqual([createStatusRequest()]);
});

test('has words for a status without a reason and for a feature the page did not mention', async () => {
  const bare = await open(answer({ state: 'idle' }, { state: 'off' }));
  expect(bare.lines()).toEqual(['Nothing to do on this page', 'Off']);
  const missing = await open({ siteId: 'example', features: {} });
  expect(missing.lines()).toEqual(['Status unknown. Reload the page.', 'Status unknown. Reload the page.']);
});

test.each([undefined, null, 'something else', { siteId: 'another', features: {} }])(
  'says once that it is not running when the answer is %o',
  async (nothing) => {
    const { root, lines } = await open(nothing);
    expect(lines()).toEqual(['Not running on this page. If this is example.com, reload it.']);
    // The switches still work, for the pages where it does run.
    expect(findInput(root, 'Starts on').checked).toBe(true);
  },
);

test('stores a switch and asks the page again shortly afterwards', async () => {
  const { root, settings, tab, lines, show } = await open(allGood);
  tab.answer = answer({ state: 'off', reason: 'Turned off.' }, { state: 'off', reason: 'Turned off.' });
  findInput(root, 'Starts on').click();
  await vi.advanceTimersByTimeAsync(0);
  expect((await settings.read('example/on')).enabled).toBe(false);
  expect((await settings.read('example/off')).enabled).toBeNull();
  expect(lines()).toEqual(['Working', 'Turned off.']);

  await vi.advanceTimersByTimeAsync(1000);
  expect(tab.asked).toHaveLength(2);
  expect(lines()).toEqual(['Turned off.', 'Turned off.']);

  await show();
  expect(findInput(root, 'Starts on').checked).toBe(false);
});

test('puts the switch back when it cannot be saved', async () => {
  const logged = vi.spyOn(console, 'error').mockReturnValue();
  const { root, storage, lines } = await open(undefined);
  storage.isFull = true;
  findInput(root, 'Starts on').click();
  await vi.advanceTimersByTimeAsync(0);
  expect(findInput(root, 'Starts on').checked).toBe(true);
  expect(lines()).toContain('This change could not be saved.');
  expect(logged).toHaveBeenCalledOnce();
  logged.mockRestore();
});

test('opens the settings page and only then closes', async () => {
  const { root, calls } = await open(undefined);
  findButton(root, 'Settings').click();
  await vi.advanceTimersByTimeAsync(0);
  expect(calls).toEqual(['open', 'close']);
});
