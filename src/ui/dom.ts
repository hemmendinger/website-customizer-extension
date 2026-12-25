/** Tiny helpers for our own pages: the popup and the settings page. */

/** Everything an element has, except the two ways to write HTML as text. */
type Properties<E extends HTMLElement> = Partial<Omit<E, 'innerHTML' | 'outerHTML'>>;

export function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  properties: Properties<HTMLElementTagNameMap[K]> = {},
  ...children: readonly (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  Object.assign(element, properties);
  element.append(...children);
  return element;
}

export function createButton(text: string, onclick: () => void): HTMLButtonElement {
  // Without a type a button would submit the form around it.
  return createElement('button', { type: 'button', textContent: text, onclick });
}

/**
 * Makes `children` the content of `parent`, in this order.
 * An element that leaves the page for a moment loses the focus. So the child with the focus stays where it
 * is, and the others are moved around it.
 */
export function arrangeChildren(parent: Element, children: readonly Element[]): void {
  const focused = children.find((child) => child.contains(document.activeElement));
  if (focused?.parentElement !== parent) {
    parent.replaceChildren(...children);
    return;
  }
  for (const child of [...parent.children]) {
    if (!children.includes(child)) child.remove();
  }
  const place = children.indexOf(focused);
  focused.before(...children.slice(0, place));
  focused.after(...children.slice(place + 1));
}

/** An element that the page's own HTML contains. */
export function getById(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`This page has no element with the id "${id}"`);
  return element;
}
