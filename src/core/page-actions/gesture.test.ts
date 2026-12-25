import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createGestureDesk } from './gesture.ts';

const yes = () => true;
const press = () => new Event('click');
let feature: AbortController;
beforeEach(() => (feature = new AbortController()));
afterEach(() => vi.restoreAllMocks());

test('a gesture is good for one action, and says for which feature', () => {
  const desk = createGestureDesk(yes, yes);
  const gesture = desk.accept(press(), feature.signal)!;
  expect(desk.redeem(gesture)).toBe(feature.signal);
  expect(desk.redeem(gesture)).toBeNull();
});

test('events made up by a script are no gestures', () => {
  expect(createGestureDesk(yes).accept(press(), feature.signal)).toBeNull();
});

test('nothing is accepted once the extension is gone', () => {
  expect(createGestureDesk(() => false, yes).accept(press(), feature.signal)).toBeNull();
});

test('a gesture goes stale', () => {
  const desk = createGestureDesk(yes, yes);
  const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
  const gesture = desk.accept(press(), feature.signal)!;
  now.mockReturnValue(3001);
  expect(desk.redeem(gesture)).toBeNull();
});

test('a gesture is void once its feature has stopped', () => {
  const desk = createGestureDesk(yes, yes);
  const gesture = desk.accept(press(), feature.signal)!;
  feature.abort();
  expect(desk.redeem(gesture)).toBeNull();
});

test('a gesture from one desk is worth nothing at another', () => {
  const gesture = createGestureDesk(yes, yes).accept(press(), feature.signal)!;
  expect(createGestureDesk(yes, yes).redeem(gesture)).toBeNull();
});
