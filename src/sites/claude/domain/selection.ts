/**
 * Reads the accessible label of claude.ai's model button. Seen on 2026-12-24:
 *
 * - `Model: Opus 5.6 Medium`
 * - `Model: Opus 3` (a model without effort levels)
 * - `Model: Opus 5.6 Max 4× or more usage` (a note after the level)
 */

export interface Selection {
  /** "Opus 5.6". A level we do not know cannot be told from the name and ends up in here. */
  readonly model: string;
  /** "Medium", or `null` when the label names no level that we know. */
  readonly effort: string | null;
}

/** Only used to split the label. Which levels exist is always read from the site's menu. */
const EFFORT_NAMES = ['Low', 'Medium', 'High', 'Extra', 'Max'];
const LABEL = new RegExp(`^Model: (\\S.*?)(?: (${EFFORT_NAMES.join('|')})(?: .*)?)?$`);

/** Returns `null` for anything that is not such a label. */
export function parseSelection(label: string): Selection | null {
  const [, model, effort] = LABEL.exec(label.trim()) ?? [];
  return model === undefined ? null : { model, effort: effort ?? null };
}

export function isSameSelection(a: Selection | null, b: Selection | null): boolean {
  return a?.model === b?.model && a?.effort === b?.effort;
}

/** Whether `model` is the selected one, also when a level we do not know follows its name. */
export function isModel(selection: Selection, model: string): boolean {
  return selection.model === model || (selection.effort === null && selection.model.startsWith(`${model} `));
}

/** Whether `effort` is the selected level, also when it is one we do not know. */
export function isEffort(selection: Selection, effort: string): boolean {
  return (
    selection.effort === effort ||
    (selection.effort === null && `${selection.model} `.includes(` ${effort} `))
  );
}
