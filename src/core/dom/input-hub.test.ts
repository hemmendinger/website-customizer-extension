import { expect, test } from 'vitest';
import { sendKey, startInput } from '../fixtures/harness.ts';

test('offers events layer by layer, and one that is kept goes no further', () => {
  const { input, signal } = startInput();
  const heard: string[] = [];
  window.addEventListener('keydown', () => heard.push('page'), { capture: true, signal });
  input.handle('toolbar', { key: () => (heard.push('toolbar'), true) }, signal);
  input.handle('shortcuts', { key: () => (heard.push('shortcuts'), false) }, signal);

  sendKey('keydown', 'KeyA');

  expect(heard).toEqual(['shortcuts', 'toolbar']);
});

test('the page gets everything that nobody keeps', () => {
  const { input, signal } = startInput();
  const heard: string[] = [];
  input.handle('toolbar', { mouse: () => false }, signal);
  document.body.addEventListener('click', () => heard.push('page'), { signal });
  document.body.click();
  expect(heard).toEqual(['page']);
});

test('a handler ends with its signal', () => {
  const { input } = startInput();
  const stop = new AbortController();
  const heard: string[] = [];
  input.handle('toolbar', { key: () => (heard.push('toolbar'), true) }, stop.signal);
  sendKey('keydown', 'KeyA');
  stop.abort();
  sendKey('keydown', 'KeyB');
  input.handle('toolbar', { key: () => (heard.push('late'), true) }, stop.signal);
  sendKey('keydown', 'KeyC');
  expect(heard).toEqual(['toolbar']);
});
