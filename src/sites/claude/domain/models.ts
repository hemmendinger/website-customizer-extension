/** Model names as claude.ai shows them: "Opus 5.6", "Haiku 5.5", "Opus 3". */

export interface ModelName {
  /** The name without its version: "Opus". */
  readonly family: string;
  /** `null` for a name without a number. */
  readonly version: string | null;
}

export function parseModelName(name: string): ModelName {
  const match = /^(.*?)\s*(\d+(?:\.\d+)*)(.*)$/.exec(name.trim());
  if (match === null) return { family: name.trim(), version: null };
  const [, before = '', version = '', after = ''] = match;
  // Words after the number make it a different line of models: "Opus 5.6 Fast" is not a plain "Opus".
  const family = `${before} ${after.trim()}`.trim();
  return family === '' ? { family: name.trim(), version: null } : { family, version };
}

/** Compares part by part, so that 5.10 is newer than 5.9. A name without a number counts as the oldest. */
export function compareVersions(a: string | null, b: string | null): number {
  const left = toParts(a);
  const right = toParts(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? -1) - (right[i] ?? -1);
    if (difference !== 0) return Math.sign(difference);
  }
  return 0;
}

/** The newest model of a family, or `undefined` when none of them belongs to it. */
export function newestOf<T extends { readonly name: string }>(
  family: string,
  models: readonly T[],
): T | undefined {
  return models
    .filter((model) => parseModelName(model.name).family === family)
    .reduce<T | undefined>((newest, model) => {
      if (newest === undefined) return model;
      const isNewer =
        compareVersions(parseModelName(model.name).version, parseModelName(newest.name).version) > 0;
      return isNewer ? model : newest;
    }, undefined);
}

function toParts(version: string | null): number[] {
  return version === null ? [] : version.split('.').map(Number);
}
