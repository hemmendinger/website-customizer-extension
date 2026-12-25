import { describe, expect, test } from 'vitest';
import { isEffort, isModel, parseSelection } from './selection.ts';

test.each([
  ['Model: Opus 5.6 Medium', { model: 'Opus 5.6', effort: 'Medium' }],
  ['Model: Opus 3', { model: 'Opus 3', effort: null }],
  ['Model: Opus 5.6 Max 4× or more usage', { model: 'Opus 5.6', effort: 'Max' }],
  ['Model: Opus 5.6 Fast High', { model: 'Opus 5.6 Fast', effort: 'High' }],
  ['Model: Opus 5.6 Ultra', { model: 'Opus 5.6 Ultra', effort: null }],
  ['Modèle : Opus 5.6', null],
  ['Model: ', null],
  ['', null],
])('parseSelection(%s)', (label, expected) => {
  expect(parseSelection(label)).toEqual(expected);
});

describe('comparing', () => {
  const selected = (label: string) => parseSelection(label)!;

  test('does not mix up names that begin alike', () => {
    expect(isModel(selected('Model: Opus 5 Medium'), 'Opus 5')).toBe(true);
    expect(isModel(selected('Model: Opus 5.6 Medium'), 'Opus 5')).toBe(false);
    expect(isModel(selected('Model: Opus 5.6 Fast High'), 'Opus 5.6')).toBe(false);
  });

  test('knows the level with and without words after it', () => {
    expect(isEffort(selected('Model: Opus 5.6 Max 4× or more usage'), 'Max')).toBe(true);
    expect(isEffort(selected('Model: Opus 5.6 Medium'), 'High')).toBe(false);
    expect(isEffort(selected('Model: Opus 3'), 'High')).toBe(false);
  });

  test('copes with a level that is new to us', () => {
    const label = selected('Model: Opus 5.6 Ultra 9× usage');
    expect(isModel(label, 'Opus 5.6')).toBe(true);
    expect(isEffort(label, 'Ultra')).toBe(true);
    expect(isEffort(label, 'High')).toBe(false);
  });
});
