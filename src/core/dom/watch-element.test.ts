import { beforeEach, expect, test, vi } from 'vitest';
import { letTimeFly, onCleanUp, pause, testSignal } from '../fixtures/harness.ts';
import { watchElement, whenLoaded } from './watch-element.ts';

beforeEach(letTimeFly);

const find = () => document.querySelector('b');
const add = () => {
  const node = document.createElement('b');
  document.body.append(node);
  onCleanUp(() => node.remove());
  return node;
};

test('reports what is there now and after each change, once per frame', async () => {
  const checks: (Element | null)[] = [];
  watchElement(find, (element) => checks.push(element), testSignal());
  expect(checks).toEqual([null]);

  const node = add();
  document.body.append(document.createElement('i'), document.createElement('i'));
  await pause(50);
  expect(checks).toEqual([null, node]);

  node.remove();
  await pause(50);
  expect(checks).toEqual([null, node, null]);
});

test('is silent after its signal, even for a change that came before', async () => {
  const stop = new AbortController();
  const onCheck = vi.fn();
  watchElement(find, onCheck, stop.signal);
  add();
  // Lets the observer notice the change, but not yet the next frame.
  await Promise.resolve();
  stop.abort();
  add();
  await pause(50);
  expect(onCheck).toHaveBeenCalledOnce();
});

test('whenLoaded waits for a page that is still loading', () => {
  const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');
  onCleanUp(() => state.mockRestore());
  const then = vi.fn();
  whenLoaded(then, testSignal());
  expect(then).not.toHaveBeenCalled();
  window.dispatchEvent(new Event('load'));
  window.dispatchEvent(new Event('load'));
  expect(then).toHaveBeenCalledOnce();

  state.mockReturnValue('complete');
  whenLoaded(then, testSignal());
  expect(then).toHaveBeenCalledTimes(2);
});
