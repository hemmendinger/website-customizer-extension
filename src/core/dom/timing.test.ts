import { beforeEach, expect, test, vi } from 'vitest';
import { letTimeFly, onCleanUp, pause } from '../fixtures/harness.ts';
import { nextFrame, waitFor } from './timing.ts';

beforeEach(letTimeFly);

test('waitFor answers as soon as there is something', async () => {
  let answer: string | null = null;
  setTimeout(() => (answer = 'here'), 200);
  await expect(waitFor(() => answer, 1000)).resolves.toBe('here');
  expect(performance.now()).toBeLessThan(250);
});

test('waitFor gives up when the time is over, but asks once in any case', async () => {
  await expect(waitFor(() => null, 1000)).resolves.toBeNull();
  await expect(waitFor(() => 'at once', 0)).resolves.toBe('at once');
});

test('waitFor stops with its signal', async () => {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 50);
  await expect(waitFor(() => null, 10_000, stop.signal)).resolves.toBeNull();
  expect(performance.now()).toBeLessThan(200);
});

test('a tab in the background, which draws no frames, does not hang', async () => {
  const frames = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(0);
  onCleanUp(() => frames.mockRestore());
  await expect(Promise.race([nextFrame().then(() => 'done'), pause(1000)])).resolves.toBe('done');
});
