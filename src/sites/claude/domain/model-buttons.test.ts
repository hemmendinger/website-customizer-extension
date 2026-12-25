import { describe, expect, test } from 'vitest';
import {
  defaultChoices,
  describeButton,
  type KnownModel,
  resolveChoice,
  updateKnown,
} from './model-buttons.ts';

const known: readonly KnownModel[] = [
  { name: 'Opus 5.6', place: 'main' },
  { name: 'Sonnet 5.6', place: 'main' },
  { name: 'Opus 5.5', place: 'more' },
];

test('starts with one button for each family in the main list', () => {
  expect(defaultChoices(known)).toEqual([
    { follow: 'newest', family: 'Opus' },
    { follow: 'newest', family: 'Sonnet' },
  ]);
});

describe('describeButton', () => {
  const newest = { follow: 'newest', family: 'Opus' } as const;
  const exact = { follow: 'exact', name: 'Opus 5.5' } as const;

  test('says which version is the newest, if wanted', () => {
    expect(describeButton(newest, known, true)).toEqual({
      key: 'newest:Opus',
      label: 'Opus 5.6',
      model: 'Opus 5.6',
    });
    expect(describeButton(newest, known, false)).toMatchObject({ label: 'Opus', model: 'Opus 5.6' });
  });

  test('always names the version of a button that stands for one version', () => {
    expect(describeButton(exact, known, false)).toEqual({
      key: 'exact:Opus 5.5',
      label: 'Opus 5.5',
      model: 'Opus 5.5',
    });
  });

  test('copes with a model that is not listed any more', () => {
    expect(describeButton({ follow: 'newest', family: 'Fable' }, known, true)).toMatchObject({
      label: 'Fable',
      model: null,
    });
    expect(describeButton({ follow: 'exact', name: 'Opus 1' }, known, true)).toMatchObject({
      label: 'Opus 1',
      model: null,
    });
  });
});

test('resolveChoice follows a new version, but not for a button that stands for one version', () => {
  const offered = [{ name: 'Opus 5.7' }, { name: 'Opus 5.6' }];
  expect(resolveChoice({ follow: 'newest', family: 'Opus' }, offered)).toEqual({ name: 'Opus 5.7' });
  expect(resolveChoice({ follow: 'exact', name: 'Opus 5.6' }, offered)).toEqual({ name: 'Opus 5.6' });
  expect(resolveChoice({ follow: 'exact', name: 'Opus 5.5' }, offered)).toBeUndefined();
});

describe('updateKnown', () => {
  test('returns the same list when nothing changed', () => {
    expect(updateKnown(known, 'main', ['Opus 5.6', 'Sonnet 5.6'])).toBe(known);
  });

  test('replaces one list and leaves the other alone', () => {
    expect(updateKnown(known, 'main', ['Opus 5.7', 'Sonnet 5.6'])).toEqual([
      { name: 'Opus 5.7', place: 'main' },
      { name: 'Sonnet 5.6', place: 'main' },
      { name: 'Opus 5.5', place: 'more' },
    ]);
  });

  test('lists a model once when it moves from one list to the other', () => {
    expect(updateKnown(known, 'more', ['Opus 5.6', 'Opus 5.5'])).toEqual([
      { name: 'Sonnet 5.6', place: 'main' },
      { name: 'Opus 5.6', place: 'more' },
      { name: 'Opus 5.5', place: 'more' },
    ]);
  });
});
