import { expect, test } from 'vitest';
import {
  addChoice,
  choiceName,
  choicesToAdd,
  describeChoice,
  describeOffer,
  moveChoice,
  removeChoice,
} from './button-list.ts';
import type { ButtonChoice, KnownModel } from './model-buttons.ts';

const opus: ButtonChoice = { follow: 'newest', family: 'Opus' };
const haiku: ButtonChoice = { follow: 'newest', family: 'Haiku' };
const opus55: ButtonChoice = { follow: 'exact', name: 'Opus 5.5' };
const list = [opus, haiku, opus55];

const known: KnownModel[] = [
  { name: 'Opus 5.6', place: 'main' },
  { name: 'Haiku 5.5', place: 'main' },
  { name: 'Opus 5.5', place: 'more' },
];

test('moves a button one place up or down', () => {
  expect(moveChoice(list, 'newest:Haiku', -1)).toEqual([haiku, opus, opus55]);
  expect(moveChoice(list, 'newest:Haiku', 1)).toEqual([opus, opus55, haiku]);
});

test('leaves the list alone when a button cannot move further or is not there', () => {
  expect(moveChoice(list, 'newest:Opus', -1)).toBe(list);
  expect(moveChoice(list, 'exact:Opus 5.5', 1)).toBe(list);
  expect(moveChoice(list, 'newest:Sonnet', 1)).toBe(list);
  expect(moveChoice([], 'newest:Opus', 1)).toEqual([]);
});

test('removes only the button that was named', () => {
  expect(removeChoice(list, 'newest:Opus')).toEqual([haiku, opus55]);
  expect(removeChoice([opus], 'newest:Opus')).toEqual([]);
});

test('adds a button at the end, but never twice', () => {
  expect(addChoice([haiku], opus)).toEqual([haiku, opus]);
  expect(addChoice(list, { follow: 'newest', family: 'Opus' })).toBe(list);
});

test('offers families first, then models, without what is in the list', () => {
  expect(choicesToAdd([], known).map(describeOffer)).toEqual([
    'Opus, always the newest',
    'Haiku, always the newest',
    'Opus 5.6, only this version',
    'Haiku 5.5, only this version',
    'Opus 5.5, only this version',
  ]);
  expect(choicesToAdd(list, known).map(describeOffer)).toEqual([
    'Opus 5.6, only this version',
    'Haiku 5.5, only this version',
  ]);
  expect(choicesToAdd([], [])).toEqual([]);
});

test('says what a button does', () => {
  expect(describeChoice(opus, known)).toBe('Always the newest Opus, now 5.6');
  expect(describeChoice(opus55, known)).toBe('Only Opus 5.5');
  expect(choiceName(opus)).toBe('Opus');
  expect(choiceName(opus55)).toBe('Opus 5.5');
});

test('leaves the version out when it is not known', () => {
  expect(describeChoice({ follow: 'newest', family: 'Sonnet' }, known)).toBe('Always the newest Sonnet');
  expect(describeChoice({ follow: 'newest', family: 'Muse' }, [{ name: 'Muse', place: 'main' }])).toBe(
    'Always the newest Muse',
  );
});
