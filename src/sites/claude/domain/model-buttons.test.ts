import { describe, expect, test } from 'vitest';
import {
  describeButton,
  FIRST_CHOICES,
  FIRST_MODELS,
  learnModels,
  resolveChoice,
  resolveShownChoice,
} from './model-buttons.ts';

const known = ['Opus 5.6', 'Sonnet 5.6', 'Opus 5.5'];

test('starts with a button for each family, and knows their versions', () => {
  const labels = FIRST_CHOICES.map((choice) => describeButton(choice, FIRST_MODELS, true).label);
  expect(labels).toEqual(['Fable 5.2', 'Opus 5.6', 'Sonnet 5.6', 'Haiku 5.5']);
  expect(new Set(FIRST_MODELS).size).toBe(FIRST_MODELS.length);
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
  const offered = ['Opus 5.7', 'Opus 5.6'];
  expect(resolveChoice({ follow: 'newest', family: 'Opus' }, offered)).toBe('Opus 5.7');
  expect(resolveChoice({ follow: 'exact', name: 'Opus 5.6' }, offered)).toBe('Opus 5.6');
  expect(resolveChoice({ follow: 'exact', name: 'Opus 5.5' }, offered)).toBeUndefined();
});

test('resolveShownChoice takes a newer version than the button shows, but not an older one', () => {
  const newest = { follow: 'newest', family: 'Opus' } as const;
  expect(resolveShownChoice(newest, 'Opus 5.6', ['Opus 5.5', 'Opus 5.7'])).toBe('Opus 5.7');
  expect(resolveShownChoice(newest, 'Opus 5.6', ['Opus 5.5', 'Opus 5.6'])).toBe('Opus 5.6');
  expect(resolveShownChoice(newest, 'Opus 5.6', ['Opus 5.5'])).toBeUndefined();
  // It shows no version when none is known.
  expect(resolveShownChoice(newest, null, ['Opus 5.5'])).toBe('Opus 5.5');
  expect(resolveShownChoice({ follow: 'exact', name: 'Opus 5.5' }, 'Opus 5.5', known)).toBe('Opus 5.5');
});

describe('learnModels', () => {
  test('adds what is new, in the order of claude.ai', () => {
    expect(learnModels(known, ['Opus 5.7', 'Sonnet 5.6', 'Opus 5.6'])).toEqual([
      ...['Opus 5.7', 'Sonnet 5.6', 'Opus 5.6'],
      'Opus 5.5',
    ]);
  });

  test('forgets nothing when a list is short, and returns the same one', () => {
    expect(learnModels(known, ['Opus 5.6'])).toBe(known);
    expect(learnModels(known, [])).toBe(known);
  });
});
