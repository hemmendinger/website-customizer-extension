import { expect, test } from 'vitest';
import { baselineFor, compare, scan, stableName, type FoundMatch } from './bundle-guard.ts';
import { EXAMPLES, HARMLESS } from './forbidden-examples.ts';
import { FORBIDDEN } from './forbidden.ts';

test('finds everything in the list, exactly once', () => {
  expect(FORBIDDEN.map(({ name }) => name)).toEqual([...new Set(EXAMPLES.map(([name]) => name))]);
  expect(scan('a.js', EXAMPLES.map(([, code]) => code).join('\n'))).toEqual(
    EXAMPLES.map(([pattern, source], index) => ({ pattern, line: index + 1, source })),
  );
});

test.each(HARMLESS)('ignores %s', (code) => {
  expect(scan('a.js', code)).toEqual([]);
});

test('a comment cannot hide anything', () => {
  expect(scan('a.js', '/* eslint-disable */\n  button.click(); // eslint-disable-line')).toEqual([
    { pattern: '.click(', line: 2, source: 'button.click(); // eslint-disable-line' },
  ]);
});

test('does not pass over a file that it cannot read', () => {
  expect(() => scan('a.js', '\nconst = 1;')).toThrow('a.js:2 cannot be checked. Parsing error');
});

test('replaces the hash in chunk names only', () => {
  expect(stableName('chunks/options-B4_x-9Qz.js')).toBe('chunks/options-[hash].js');
  expect(stableName('content-scripts/some-features.js')).toBe('content-scripts/some-features.js');
});

const click = { file: 'a.js', pattern: '.click(', line: 7, source: 'button.click();' };
const inBoth: FoundMatch[] = [
  { ...click, browser: 'chrome' },
  { ...click, browser: 'firefox' },
];

test('accepts what the baseline explains', () => {
  expect(compare(inBoth, { 'a.js': { '.click(': { count: 1, why: 'The actuator.' } } })).toEqual([]);
});

test('shows where something new is', () => {
  const [problem] = compare(inBoth, {});
  expect(problem).toContain('a.js: ".click(" expected 0, found 1');
  expect(problem).toContain('.output/chrome-mv3/a.js:7  button.click();');
});

test('fails when something is gone, so that the baseline stays true', () => {
  const problems = compare([], { 'a.js': { '.click(': { count: 1, why: 'The actuator.' } } });
  expect(problems).toEqual(['a.js: ".click(" expected 1, found 0']);
});

test('fails when only one browser differs', () => {
  const [problem] = compare(inBoth.slice(0, 1), {
    'a.js': { '.click(': { count: 1, why: 'The actuator.' } },
  });
  expect(problem).toContain('expected 1, found 1 in chrome and 0 in firefox');
});

test('an update keeps explanations, asks for missing ones and records browser differences', () => {
  const previous = { 'a.js': { '.click(': { count: 5, why: 'The actuator.' } }, 'gone.js': {} };
  const found: FoundMatch[] = [...inBoth, { ...click, pattern: '.focus(', browser: 'firefox' }];
  const updated = baselineFor(found, previous);
  expect(updated).toEqual({
    'a.js': {
      '.click(': { count: 1, why: 'The actuator.' },
      '.focus(': { count: { chrome: 0, firefox: 1 }, why: '' },
    },
  });
  expect(compare(found, updated)).toEqual([expect.stringContaining('".focus(" needs a "why"')]);
});
