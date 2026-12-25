import { type ButtonChoice, choiceKey, type KnownModel, resolveChoice } from './model-buttons.ts';
import { parseModelName } from './models.ts';

/** Editing the list of model buttons, and saying in words what each one does. */

/** Swaps a button with its neighbour. At the end of the list nothing happens. */
export function moveChoice(
  list: readonly ButtonChoice[],
  key: string,
  step: -1 | 1,
): readonly ButtonChoice[] {
  const from = list.findIndex((choice) => choiceKey(choice) === key);
  const moved = list[from];
  const neighbour = list[from + step];
  if (moved === undefined || neighbour === undefined) return list;
  return list.map((choice) => (choice === moved ? neighbour : choice === neighbour ? moved : choice));
}

export function removeChoice(list: readonly ButtonChoice[], key: string): readonly ButtonChoice[] {
  return list.filter((choice) => choiceKey(choice) !== key);
}

/** Adds a button at the end, unless it is there already. */
export function addChoice(list: readonly ButtonChoice[], added: ButtonChoice): readonly ButtonChoice[] {
  const key = choiceKey(added);
  return list.some((choice) => choiceKey(choice) === key) ? list : [...list, added];
}

/** What is not in the list yet: first every known family, then every known model, in claude.ai's order. */
export function choicesToAdd(list: readonly ButtonChoice[], known: readonly KnownModel[]): ButtonChoice[] {
  const families = new Set(known.map(({ name }) => parseModelName(name).family));
  const names = new Set(known.map(({ name }) => name));
  const all: ButtonChoice[] = [
    ...[...families].map((family) => ({ follow: 'newest', family }) as const),
    ...[...names].map((name) => ({ follow: 'exact', name }) as const),
  ];
  const taken = new Set(list.map(choiceKey));
  return all.filter((choice) => !taken.has(choiceKey(choice)));
}

/** "Opus" or "Opus 5.5". */
export function choiceName(choice: ButtonChoice): string {
  return choice.follow === 'newest' ? choice.family : choice.name;
}

/** For a button in the list: "Always the newest Opus, now 5.6" or "Only Opus 5.5". */
export function describeChoice(choice: ButtonChoice, known: readonly KnownModel[]): string {
  if (choice.follow === 'exact') return `Only ${choice.name}`;
  const newest = resolveChoice(choice, known);
  const version = newest === undefined ? null : parseModelName(newest.name).version;
  return `Always the newest ${choice.family}${version === null ? '' : `, now ${version}`}`;
}

/** For a button that can be added: "Opus, always the newest" or "Opus 5.5, only this version". */
export function describeOffer(choice: ButtonChoice): string {
  return `${choiceName(choice)}, ${choice.follow === 'newest' ? 'always the newest' : 'only this version'}`;
}
