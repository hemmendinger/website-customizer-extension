import { expect, test } from 'vitest';
import { testSignal } from './fixtures/harness.ts';
import { MemoryStorage } from './fixtures/memory-ports.ts';
import { createSettings } from './settings.ts';

const ID = 'site/feature';

test('a feature nobody has touched has no settings of its own', async () => {
  expect(await createSettings(new MemoryStorage()).read(ID)).toEqual({ enabled: null, options: undefined });
});

test('remembers the switch and the options', async () => {
  const settings = createSettings(new MemoryStorage());
  await settings.changeOptions(ID, () => ({ a: 1 }));
  await settings.setEnabled(ID, false);
  expect(await settings.read(ID)).toEqual({ enabled: false, options: { a: 1 } });
});

test('a page that stores options does not undo a switch that is flipped at the same moment', async () => {
  const storage = new MemoryStorage();
  const [page, popup] = [createSettings(storage), createSettings(storage)];
  await page.setEnabled(ID, true);
  await Promise.all([page.changeOptions(ID, () => ({ a: 1 })), popup.setEnabled(ID, false)]);
  expect(await page.read(ID)).toEqual({ enabled: false, options: { a: 1 } });
});

test('edits made at the same time all count', async () => {
  const settings = createSettings(new MemoryStorage());
  const addOne = (stored: unknown) => ((stored as number | undefined) ?? 0) + 1;
  await Promise.all([settings.changeOptions(ID, addOne), settings.changeOptions(ID, addOne)]);
  expect(await settings.read(ID)).toMatchObject({ options: 2 });
});

test('an edit that changes nothing writes nothing', async () => {
  const storage = new MemoryStorage();
  await createSettings(storage).changeOptions(ID, (stored) => stored);
  expect(storage.entries.size).toBe(0);
});

test('one edit that fails does not hold up the next', async () => {
  const storage = new MemoryStorage();
  const settings = createSettings(storage);
  storage.isFull = true;
  await expect(settings.changeOptions(ID, () => 1)).rejects.toThrow('full');
  storage.isFull = false;
  await settings.changeOptions(ID, () => 2);
  expect(await settings.read(ID)).toMatchObject({ options: 2 });
});

test.each([undefined, null, 'true', 1, {}])('a switch can only be on or off, not %j', async (stored) => {
  const storage = new MemoryStorage({ [`enabled:${ID}`]: stored });
  expect(await createSettings(storage).read(ID)).toMatchObject({ enabled: null });
});

test('reports which feature has new settings, whoever stored them, and nothing else', async () => {
  const storage = new MemoryStorage();
  const changed: string[] = [];
  createSettings(storage).watch((id) => changed.push(id), testSignal());
  await storage.set('something else', 1);
  await createSettings(storage).setEnabled('site/a', true);
  await createSettings(storage).changeOptions('site/b', () => ({}));
  expect(changed).toEqual(['site/a', 'site/b']);
});
