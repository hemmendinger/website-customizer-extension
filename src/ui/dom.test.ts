import { expect, test } from 'vitest';
import { arrangeChildren, createElement } from './dom.ts';

function createList() {
  const [a, b, c] = ['a', 'b', 'c'].map((id) => createElement('button', { id }));
  if (a === undefined || b === undefined || c === undefined) throw new Error('Three buttons expected');
  const list = createElement('div', {}, a, b, c);
  document.body.replaceChildren(list);
  return { list, a, b, c, order: () => [...list.children].map(({ id }) => id).join('') };
}

test('puts the children in order and keeps the focus on whichever one has it', () => {
  const { list, a, b, c, order } = createList();
  for (const focused of [a, b, c]) {
    arrangeChildren(list, [a, b, c]);
    focused.focus();
    arrangeChildren(list, [c, a, b]);
    expect(order()).toBe('cab');
    expect(document.activeElement).toBe(focused);
  }
});

test('takes out what is no longer listed and puts in what is new', () => {
  const { list, a, b, c, order } = createList();
  b.focus();
  arrangeChildren(list, [createElement('button', { id: 'd' }), b, a]);
  expect(order()).toBe('dba');
  expect(document.activeElement).toBe(b);

  arrangeChildren(list, [c]);
  expect(order()).toBe('c');
  arrangeChildren(list, []);
  expect(order()).toBe('');
});

test('does not mind that something elsewhere has the focus', () => {
  const { list, a, b, c, order } = createList();
  const outside = createElement('button');
  document.body.append(outside);
  outside.focus();
  arrangeChildren(list, [b, c, a]);
  expect(order()).toBe('bca');
  expect(document.activeElement).toBe(outside);
});
