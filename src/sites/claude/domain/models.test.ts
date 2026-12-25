import { describe, expect, test } from 'vitest';
import { compareVersions, newestOf, parseModelName } from './models.ts';

describe('parseModelName', () => {
  test.each([
    ['Opus 5.6', { family: 'Opus', version: '5.6' }],
    ['Opus 3', { family: 'Opus', version: '3' }],
    ['  Haiku 5.5 ', { family: 'Haiku', version: '5.5' }],
    ['Claude Instant 1.2', { family: 'Claude Instant', version: '1.2' }],
    ['Opus 5.6 Fast', { family: 'Opus Fast', version: '5.6' }],
    ['Sonnet', { family: 'Sonnet', version: null }],
    ['4.1', { family: '4.1', version: null }],
  ])('%s', (name, expected) => {
    expect(parseModelName(name)).toEqual(expected);
  });
});

describe('compareVersions', () => {
  test.each([
    ['5.6', '5.5', 1],
    ['5.9', '5.10', -1],
    ['5', '5.1', -1],
    ['5.6', '5.6', 0],
    ['3', null, 1],
    [null, null, 0],
  ])('%s against %s', (a, b, expected) => {
    expect(compareVersions(a, b)).toBe(expected);
  });
});

describe('newestOf', () => {
  const models = ['Opus 5.9', 'Sonnet 6', 'Opus 5.10', 'Opus 3', 'Opus 7 Fast'].map((name) => ({ name }));

  test('compares versions, not positions', () => {
    expect(newestOf('Opus', models)).toEqual({ name: 'Opus 5.10' });
  });

  test('finds nothing for a family that is not listed', () => {
    expect(newestOf('Haiku', models)).toBeUndefined();
  });
});
