import { expect, test } from 'vitest';
import { planEffortStep } from './effort.ts';

/** "Low *Medium (High)": the star marks the current level, brackets one that cannot be chosen. */
const levels = (text: string) =>
  text.split(' ').map((word) => ({
    name: word.replaceAll(/[*()]/g, ''),
    isCurrent: word.startsWith('*'),
    isAvailable: !word.startsWith('('),
  }));

test.each([
  ['Low *Medium High', 1, { kind: 'pick', name: 'High' }],
  ['Low *Medium High', -1, { kind: 'pick', name: 'Low' }],
  ['*Low Medium High Max', 2, { kind: 'pick', name: 'High' }],
  ['Low Medium *High Max', 5, { kind: 'pick', name: 'Max' }],
  ['Low Medium *High', 1, { kind: 'at-end' }],
  ['*Low Medium High', -1, { kind: 'at-end' }],
  ['Low *Medium High', 0, { kind: 'at-end' }],
  ['Low *Medium (High) Max', 1, { kind: 'pick', name: 'Max' }],
  ['Low *Medium (High)', 1, { kind: 'at-end' }],
  ['Low Medium High', 1, { kind: 'unclear' }],
  ['*Low *Medium High', 1, { kind: 'unclear' }],
])('%s, %i', (text, steps, expected) => {
  expect(planEffortStep(levels(text), steps)).toEqual(expected);
});

test('an empty list is unclear', () => {
  expect(planEffortStep([], 1)).toEqual({ kind: 'unclear' });
});
