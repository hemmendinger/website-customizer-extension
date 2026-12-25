import { expect, test } from 'vitest';
import { createStatusRequest, isStatusRequest, parseSiteStatus } from './status.ts';

test('a request is recognised after its trip through the browser', () => {
  expect(isStatusRequest(structuredClone(createStatusRequest()))).toBe(true);
  expect([undefined, null, 'x', {}, { type: 'other' }].some(isStatusRequest)).toBe(false);
});

test('an answer survives the trip', () => {
  const status = { siteId: 'claude', features: { 'claude/x': { state: 'idle', reason: 'Nothing to do.' } } };
  expect(parseSiteStatus(structuredClone(status))).toEqual(status);
});

test('anything else is no answer', () => {
  expect(parseSiteStatus(undefined)).toBeNull();
  expect(parseSiteStatus({ features: {} })).toBeNull();
  expect(parseSiteStatus({ siteId: 'claude', features: { x: 'broken' } })).toEqual({
    siteId: 'claude',
    features: { x: { state: 'off', reason: '' } },
  });
});
