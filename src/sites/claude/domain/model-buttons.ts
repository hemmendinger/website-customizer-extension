import { isOlder, newestOf } from './models.ts';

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

/**
 * What claude.ai offered on 2026-12-24, in its order: the main list, then "More models". `learnModels` adds what
 * comes later.
 */
export const FIRST_MODELS: readonly string[] = [
  ...['Fable 5.2', 'Opus 5.6', 'Sonnet 5.6', 'Haiku 5.5'],
  ...['Fable 5.1', 'Fable 5', 'Opus 5.5', 'Opus 5', 'Opus 4.8', 'Opus 4.7', 'Opus 4.6', 'Opus 3'],
  ...['Sonnet 5.5', 'Sonnet 5'],
];

/** The buttons to begin with: the newest of each family. */
export const FIRST_CHOICES: readonly ButtonChoice[] = ['Fable', 'Opus', 'Sonnet', 'Haiku'].map((family) => ({
  follow: 'newest',
  family,
}));

export function choiceKey(choice: ButtonChoice): string {
  return choice.follow === 'newest' ? `newest:${choice.family}` : `exact:${choice.name}`;
}

export function describeButton(
  choice: ButtonChoice,
  known: readonly string[],
  showVersions: boolean,
): ModelButton {
  const key = choiceKey(choice);
  const model = resolveChoice(choice, known) ?? null;
  if (choice.follow === 'newest')
    return { key, label: showVersions && model !== null ? model : choice.family, model };
  // A button for one version always says which one.
  return { key, label: choice.name, model };
}

/** Finds the model a button stands for among those on offer. */
export function resolveChoice(choice: ButtonChoice, offered: readonly string[]): string | undefined {
  return choice.follow === 'newest'
    ? newestOf(choice.family, offered)
    : offered.find((name) => name === choice.name);
}

/**
 * The same for a button that says which model it selects. It may get a newer one, but never an older one: then the
 * model is gone, or claude.ai has not listed it yet.
 */
export function resolveShownChoice(
  choice: ButtonChoice,
  shown: string | null,
  offered: readonly string[],
): string | undefined {
  const model = resolveChoice(choice, offered);
  return model !== undefined && shown !== null && isOlder(model, shown) ? undefined : model;
}

/**
 * Adds the models that are new to us, in claude.ai's order. It never forgets one, because a list can be short for
 * a while. Returns the same array when there is nothing new.
 */
export function learnModels(known: readonly string[], offered: readonly string[]): readonly string[] {
  return offered.every((name) => known.includes(name)) ? known : [...new Set([...offered, ...known])];
}
