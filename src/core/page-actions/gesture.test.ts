import { afterEach, expect, test, vi } from 'vitest';
import { createGestureDesk } from './gesture.ts';

afterEach(() => vi.restoreAllMocks());

test('a gesture is good for one action', () => {
  const desk = createGestureDesk(() => true);
  const gesture = desk.accept(new Event('click'))!;
  expect(desk.redeem(gesture)).toBe(true);
  expect(desk.redeem(gesture)).toBe(false);
});

test('events made up by a script are no gestures', () => {
  expect(createGestureDesk((event) => event.isTrusted).accept(new Event('click'))).toBeNull();
});

test('a gesture goes stale', () => {
  const desk = createGestureDesk(() => true);
  const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
  const gesture = desk.accept(new Event('click'))!;
  now.mockReturnValue(3001);
  expect(desk.redeem(gesture)).toBe(false);
});

test('a gesture from one desk is worth nothing at another', () => {
  const gesture = createGestureDesk(() => true).accept(new Event('click'))!;
  expect(createGestureDesk(() => true).redeem(gesture)).toBe(false);
});
