import { beforeEach, describe, expect, test } from 'vitest';
import { type Feature, type FeatureContext, defineFeature } from './feature.ts';
import { onCleanUp, pause, silenceWarnings, startInput } from './fixtures/harness.ts';
import { MemoryAddress, MemoryStorage } from './fixtures/memory-ports.ts';
import { runSite } from './runtime.ts';
import { createSettings } from './settings.ts';
import type { PageEnv } from './site.ts';

interface Options {
  readonly size: number;
}
type Context = FeatureContext<string, Options>;

let log: string[];
let contexts: Record<string, Context>;
let storage: MemoryStorage;
let address: MemoryAddress;
let extension: AbortController;

beforeEach(() => {
  log = [];
  contexts = {};
  storage = new MemoryStorage();
  address = new MemoryAddress('https://example.test/chat');
  extension = new AbortController();
  onCleanUp(() => extension.abort());
  silenceWarnings();
});

function feature(name: string, onStart?: (context: Context) => void | Promise<void>): Feature<string> {
  return defineFeature<string, Options>(
    {
      id: `test/${name}`,
      title: name,
      description: '',
      enabledByDefault: name !== 'optional',
      parseOptions: (stored) => ({ size: (stored as Options | undefined)?.size ?? 1 }),
    },
    (context) => {
      log.push(`${name} starts with ${context.options.size}`);
      contexts[name] = context;
      context.signal.addEventListener('abort', () => log.push(`${name} stops`));
      return onStart?.(context);
    },
  );
}

async function run(features: Feature<string>[], openPage?: (env: PageEnv) => string) {
  const { input, gestures } = startInput();
  const site = runSite(
    {
      info: { id: 'test', title: 'Test', matches: [], features: features.map(({ info }) => info) },
      isActiveOn: ({ pathname }) => pathname !== '/settings',
      openPage:
        openPage ??
        (({ signal }) => {
          log.push('page opens');
          signal.addEventListener('abort', () => log.push('page closes'));
          return 'the page';
        }),
      features,
    },
    { address, settings: createSettings(storage), input, gestures, signal: extension.signal },
  );
  await pause(5);
  return { health: (name: string) => site.status().features[`test/${name}`]! };
}

const setOptions = (name: string, options: Options) =>
  createSettings(storage).changeOptions(`test/${name}`, () => options);
const setEnabled = (name: string, enabled: boolean) =>
  createSettings(storage).setEnabled(`test/${name}`, enabled);

test('starts the features that are on, with their stored options and one shared page', async () => {
  await setOptions('a', { size: 7 });
  const { health } = await run([feature('a'), feature('b'), feature('optional')]);
  expect(log).toEqual(['page opens', 'a starts with 7', 'b starts with 1']);
  expect(contexts['a']!.page).toBe('the page');
  expect(health('a')).toEqual({ state: 'ok', reason: '' });
  expect(health('optional')).toEqual({ state: 'off', reason: 'Turned off.' });
});

test('sets up nothing on pages it is not meant for, and follows the address', async () => {
  address.goTo('/settings');
  const { health } = await run([feature('a')]);
  expect(log).toEqual([]);
  expect(health('a')).toEqual({ state: 'idle', reason: 'Nothing to do on this page.' });

  address.goTo('/chat');
  address.goTo('/chat/2');
  address.goTo('/settings');
  expect(log).toEqual(['page opens', 'a starts with 1', 'a stops', 'page closes']);
});

test('obeys the switch and restarts with new options', async () => {
  await run([feature('a')]);
  log = [];
  await setOptions('a', { size: 2 });
  await setEnabled('a', false);
  await setEnabled('a', true);
  expect(log).toEqual([
    // The page model stays from one run to the next, so the toolbar does not flicker.
    ...['a stops', 'a starts with 2'],
    ...['a stops', 'page closes'],
    ...['page opens', 'a starts with 2'],
  ]);
});

test('is not disturbed by writes that change nothing', async () => {
  await setOptions('a', { size: 2 });
  await run([feature('a')]);
  log = [];
  await setOptions('a', { size: 2 });
  await setOptions('other', { size: 3 });
  expect(log).toEqual([]);
});

test('changing its own options restarts a feature, unless nothing changes', async () => {
  await run([feature('a')]);
  await contexts['a']!.changeOptions(({ size }) => ({ size: size + 8 }));
  expect(log.slice(-2)).toEqual(['a stops', 'a starts with 9']);
  const before = log.length;
  await contexts['a']!.changeOptions((now) => now);
  expect(log).toHaveLength(before);
});

describe('a feature that fails', () => {
  test.each([
    [
      'throws',
      () => {
        throw new Error('oops');
      },
    ],
    ['rejects', () => Promise.reject(new Error('oops'))],
  ])('when it %s: stops, says so, and leaves the others running', async (_how, onStart) => {
    const { health } = await run([feature('bad', onStart), feature('good')]);
    expect(health('bad')).toEqual({ state: 'off', reason: 'Stopped after an unexpected error.' });
    expect(health('good').state).toBe('ok');
    expect(log.filter((entry) => entry.startsWith('good'))).toEqual(['good starts with 1']);
    expect(log.filter((entry) => entry.startsWith('bad'))).toEqual(['bad starts with 1', 'bad stops']);
  });

  test('stays off when the address changes, and gets another chance when its settings do', async () => {
    const { health } = await run([feature('a')]);
    contexts['a']!.health.off('The site has changed.');
    expect(health('a')).toEqual({ state: 'off', reason: 'The site has changed.' });
    expect(log.slice(-2)).toEqual(['a stops', 'page closes']);

    address.goTo('/settings');
    address.goTo('/chat');
    expect(health('a').state).toBe('off');

    await setEnabled('a', true);
    expect(health('a').state).toBe('ok');
  });

  test('when there is no page model, all of them say so', async () => {
    const { health } = await run([feature('a'), feature('b')], () => {
      throw new Error('oops');
    });
    expect([health('a'), health('b')]).toEqual(
      Array(2).fill({ state: 'off', reason: 'This page could not be read.' }),
    );
    expect(log).toEqual([]);
  });
});

test('ignores what a run reports after it has ended', async () => {
  const { health } = await run([feature('a')]);
  const old = contexts['a']!.health;
  await setOptions('a', { size: 2 });
  old.idle('too late');
  old.off('too late');
  expect(health('a')).toEqual({ state: 'ok', reason: '' });
});

test('everything ends when the extension goes away', async () => {
  await run([feature('a'), feature('b')]);
  extension.abort();
  expect(log.slice(-3)).toEqual(['a stops', 'b stops', 'page closes']);
  await setOptions('a', { size: 2 });
  address.goTo('/chat/3');
  expect(log.slice(-3)).toEqual(['a stops', 'b stops', 'page closes']);
});

test('settings that cannot be read switch the feature off', async () => {
  storage.isBroken = true;
  const { health } = await run([feature('a')]);
  expect(health('a')).toEqual({ state: 'off', reason: 'The settings could not be read.' });
});
