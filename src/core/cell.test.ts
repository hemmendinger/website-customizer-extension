import { expect, test } from 'vitest';
import { Cell } from './cell.ts';

test('tells listeners the value now and after each change, until they stop', () => {
  const cell = new Cell(1);
  const heard: number[] = [];
  const stop = new AbortController();
  cell.subscribe((value) => heard.push(value), stop.signal);
  cell.set(2);
  cell.set(2);
  stop.abort();
  cell.set(3);
  expect(heard).toEqual([1, 2]);
});

test('a listener that stops another one in the same round is obeyed', () => {
  const cell = new Cell(1);
  const heard: number[] = [];
  const stop = new AbortController();
  cell.subscribe((value) => value === 2 && stop.abort(), new AbortController().signal);
  cell.subscribe((value) => heard.push(value), stop.signal);
  cell.set(2);
  expect(heard).toEqual([1]);
});
