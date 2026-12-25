/** Finds controls the way a screen reader names them. Throws when there is not exactly one. */

export function findButton(root: ParentNode, name: string): HTMLButtonElement {
  return findOne(
    [...root.querySelectorAll('button')],
    name,
    (button) => button.ariaLabel ?? button.textContent,
  );
}

/** A checkbox, switch or radio button. */
export function findInput(root: ParentNode, name: string): HTMLInputElement {
  return findOne([...root.querySelectorAll('input')], name, labelOf);
}

export function findSelect(root: ParentNode, name: string): HTMLSelectElement {
  return findOne([...root.querySelectorAll('select')], name, labelOf);
}

function labelOf(control: HTMLInputElement | HTMLSelectElement): string {
  return control.labels?.[0]?.textContent ?? '';
}

function findOne<E extends Element>(all: readonly E[], name: string, nameOf: (element: E) => string): E {
  const [found, another] = all.filter((element) => nameOf(element).trim() === name);
  if (found === undefined) throw new Error(`Nothing is called "${name}"`);
  if (another !== undefined) throw new Error(`More than one thing is called "${name}"`);
  return found;
}
