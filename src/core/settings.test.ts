import { expect, test } from 'vitest';
import { testSignal } from './fixtures/harness.ts';
import { MemoryStorage } from './fixtures/memory-ports.ts';
import { createSettings, type StoredFeature } from './settings.ts';

const ID = 'site/feature';
const KEY = `feature:${ID}`;
const UNTOUCHED = { enabled: null, options: undefined };

test('a feature nobody has touched has no settings of its own', async () => {
  expect(await createSettings(new MemoryStorage()).read(ID)).toEqual(UNTOUCHED);
});

test('switch and options are stored together and do not overwrite each other', async () => {
  const settings = createSettings(new MemoryStorage());
  await settings.changeOptions(ID, () => ({ a: 1 }));
  await settings.setEnabled(ID, false);
  expect(await settings.read(ID)).toEqual({ enabled: false, options: { a: 1 } });
});

test('changes made at the same time all count', async () => {
  const settings = createSettings(new MemoryStorage());
  const addOne = (stored: unknown) => ((stored as number | undefined) ?? 0) + 1;
  await Promise.all([
    settings.changeOptions(ID, addOne),
    settings.setEnabled(ID, true),
    settings.changeOptions(ID, addOne),
  ]);
  expect(await settings.read(ID)).toEqual({ enabled: true, options: 2 });
});

test('an edit that changes nothing writes nothing', async () => {
  const storage = new MemoryStorage();
  await createSettings(storage).changeOptions(ID, (stored) => stored);
  expect(storage.entries.size).toBe(0);
});

test('one change that fails does not hold up the next', async () => {
  const storage = new MemoryStorage();
  const settings = createSettings(storage);
  storage.isFull = true;
  await expect(settings.setEnabled(ID, false)).rejects.toThrow('full');
  storage.isFull = false;
  await settings.setEnabled(ID, false);
  expect(await settings.read(ID)).toMatchObject({ enabled: false });
});

test.each([
  undefined,
  null,
  'text',
  7,
  [],
  {},
  { version: 2, enabled: true, options: {} },
  { enabled: true },
])('ignores what it cannot read: %j', async (stored) => {
  expect(await createSettings(new MemoryStorage({ [KEY]: stored })).read(ID)).toEqual(UNTOUCHED);
});

test('reports changes from elsewhere, but only those to features', async () => {
  const storage = new MemoryStorage();
  const changes: [string, StoredFeature][] = [];
  createSettings(storage).watch((id, next) => changes.push([id, next]), testSignal());
  await storage.set('something else', 1);
  await createSettings(storage).setEnabled(ID, true);
  expect(changes).toEqual([[ID, { enabled: true, options: undefined }]]);
});
