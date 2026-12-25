import { expect, test } from 'vitest';
import { createSettings } from '../../core/settings.ts';
import { createElement } from '../../ui/dom.ts';
import { MemoryStorage } from '../../core/fixtures/memory-ports.ts';
import { showSettings } from './settings-page.ts';

test('shows each site with the section written for it', async () => {
  const root = createElement('div');
  const site = (id: string) => ({ id, title: `${id}.example`, matches: [], features: [] });
  await showSettings(root, {
    sites: [site('one'), site('two')],
    sections: { one: () => Promise.resolve(createElement('p', { textContent: 'Settings of one' })) },
    settings: createSettings(new MemoryStorage()),
    signal: new AbortController().signal,
  });
  expect(
    [...root.children].map((section) => [...section.children].map((child) => child.textContent)),
  ).toEqual([
    ['one.example', 'Settings of one'],
    ['two.example', 'There is nothing to set for this website.'],
  ]);
});
