import { newestOf, parseModelName } from './models.ts';

/** A model claude.ai listed, and in which of its two lists. */
export interface KnownModel {
  readonly name: string;
  /** `main`: in the menu itself. `more`: under "More models". */
  readonly place: 'main' | 'more';
}

/** What a button stands for: always the newest of a family, or one version and no other. */
export type ButtonChoice =
  | { readonly follow: 'newest'; readonly family: string }
  | { readonly follow: 'exact'; readonly name: string };

export interface ModelButton {
  /** The same for the same choice, whatever the label says. */
  readonly key: string;
  readonly label: string;
  /** The full name of the model it selects as far as we know, or `null` when it was never listed. */
  readonly model: string | null;
}

/** One button for each family in the main list, in claude.ai's order. */
export function defaultChoices(known: readonly KnownModel[]): ButtonChoice[] {
  const families = known
    .filter(({ place }) => place === 'main')
    .map(({ name }) => parseModelName(name).family);
  return [...new Set(families)].map((family) => ({ follow: 'newest', family }));
}

export function choiceKey(choice: ButtonChoice): string {
  return choice.follow === 'newest' ? `newest:${choice.family}` : `exact:${choice.name}`;
}

export function describeButton(
  choice: ButtonChoice,
  known: readonly KnownModel[],
  showVersions: boolean,
): ModelButton {
  const key = choiceKey(choice);
  const model = resolveChoice(choice, known)?.name ?? null;
  if (choice.follow === 'newest')
    return { key, label: showVersions && model !== null ? model : choice.family, model };
  // A button for one version always says which one.
  return { key, label: choice.name, model };
}

/** Finds the model a button stands for among those on offer. */
export function resolveChoice<T extends { readonly name: string }>(
  choice: ButtonChoice,
  offered: readonly T[],
): T | undefined {
  return choice.follow === 'newest'
    ? newestOf(choice.family, offered)
    : offered.find(({ name }) => name === choice.name);
}

/**
 * Brings the remembered lists up to date with one that was just read.
 * Returns the same array when nothing changed.
 */
export function updateKnown(
  known: readonly KnownModel[],
  place: KnownModel['place'],
  names: readonly string[],
): readonly KnownModel[] {
  const before = known.filter((model) => model.place === place).map(({ name }) => name);
  if (names.length === before.length && names.every((name, i) => name === before[i])) return known;
  const fresh = names.map((name): KnownModel => ({ name, place }));
  const others = known.filter((model) => model.place !== place && !names.includes(model.name));
  return place === 'main' ? [...fresh, ...others] : [...others, ...fresh];
}
