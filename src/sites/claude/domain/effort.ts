/** One effort level as claude.ai lists it for the current model. The list runs from lowest to highest. */
export interface EffortLevel {
  readonly name: string;
  readonly isCurrent: boolean;
  /** `false` for a level that is listed but cannot be chosen. */
  readonly isAvailable: boolean;
}

export type EffortStep =
  | { readonly kind: 'pick'; readonly name: string }
  /** Already at the lowest or highest level that can be chosen. */
  | { readonly kind: 'at-end' }
  /** The list does not say which level is the current one, so "one higher" means nothing. */
  | { readonly kind: 'unclear' };

/** Goes `steps` levels up (or down when negative), stopping at the ends and passing over unavailable levels. */
export function planEffortStep(levels: readonly EffortLevel[], steps: number): EffortStep {
  const choices = levels.filter((level) => level.isCurrent || level.isAvailable);
  const current = choices.findIndex((level) => level.isCurrent);
  if (current === -1 || choices.filter((level) => level.isCurrent).length > 1) return { kind: 'unclear' };
  const target = Math.min(Math.max(current + steps, 0), choices.length - 1);
  const level = choices[target];
  return level === undefined || target === current ? { kind: 'at-end' } : { kind: 'pick', name: level.name };
}
