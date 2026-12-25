import { expect, test } from 'vitest';
import { difference } from './manifest-guard.ts';

test('names each added and removed value', () => {
  const before = { permissions: ['storage'], content_scripts: [{ matches: ['https://claude.ai/*'] }] };
  const after = { permissions: ['storage', 'tabs'], content_scripts: [{ matches: ['<all_urls>'] }] };
  expect(difference(before, after)).toEqual([
    '- content_scripts[0].matches[0]: "https://claude.ai/*"',
    '+ permissions[1]: "tabs"',
    '+ content_scripts[0].matches[0]: "<all_urls>"',
  ]);
});

test('sees empty values, but not the order of keys', () => {
  expect(difference({ a: 1 }, { a: 1, optional_permissions: [] })).toEqual(['+ optional_permissions: []']);
  expect(difference({ a: 1, b: 2 }, { b: 2, a: 1 })).toEqual([]);
});
