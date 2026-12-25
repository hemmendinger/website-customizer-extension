import { expect, test } from 'vitest';
import { baselineFor, compare, scan, stableName, type FoundMatch } from './bundle-guard.ts';

const patternsIn = (code: string): string[] => scan(code).map(({ pattern }) => pattern);

test.each([
  ['button.click();', '.click('],
  ['button?.click();', '.click('],
  ['button.click?.();', '.click('],
  ['target.dispatchEvent(new Event("x"));', '.dispatchEvent('],
  ['form.submit();', '.submit('],
  ['form.requestSubmit();', '.requestSubmit('],
  ['field.focus();', '.focus('],
  ['field.blur();', '.blur('],
  ['document.execCommand("copy");', '.execCommand('],
  ['window.fetch(url);', 'fetch('],
  ['new XMLHttpRequest();', 'XMLHttpRequest'],
  ['new WebSocket(url);', 'WebSocket'],
  ['new EventSource(url);', 'EventSource'],
  ['new WebTransport(url);', 'WebTransport'],
  ['navigator.sendBeacon(url);', 'sendBeacon'],
  ['eval(code);', 'eval('],
  ['new Function("return 1");', 'new Function('],
  ['node.innerHTML = text;', 'innerHTML'],
  ['node.outerHTML = text;', 'outerHTML'],
  ['node.insertAdjacentHTML("beforeend", text);', 'insertAdjacentHTML'],
  ['document.writeln(text);', 'document.write'],
  ['window.postMessage(data, "*");', 'postMessage('],
  ['const page = await import("./page.js");', 'import('],
])('finds %s', (code, pattern) => {
  expect(patternsIn(code)).toEqual([pattern]);
});

test.each([
  'prefetch(url);',
  'button.onclick = handler;',
  'const { focus } = options;',
  'import { a } from "./a.js";',
  '// button.click()',
  '/**\n * button.click()\n */',
  'const a = `x ${ b /* button.click() */ } y`;',
])('ignores %s', (code) => {
  expect(patternsIn(code)).toEqual([]);
});

// Each of these could make a careless scanner believe that a comment has started.
test.each([
  'const matches = ["https://claude.ai/*"]; button.click();',
  "const url = 'https://claude.ai'; button.click();",
  'const url = `https://${ host ? `//${host}` : "" }//`; button.click();',
  'const slashes = text.replace(/[/*]/g, "").replace(/\\//, ""); button.click();',
  '// a comment\n/^\\//.test(text); button.click();',
  'const half = width / 2; button.click(); // half / 2',
])('is not fooled by %s', (code) => {
  expect(patternsIn(code)).toEqual(['.click(']);
});

test('reports the line in the original file and its text with comments', () => {
  expect(scan('/*\n\n*/\n  button.click(); // why\n')).toEqual([
    { pattern: '.click(', line: 4, source: 'button.click(); // why' },
  ]);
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
