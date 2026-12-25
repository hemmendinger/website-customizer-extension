import type { FeatureInfo } from '../../../../core/feature.ts';
import { asOneOf, asRecord } from '../../../../core/parse.ts';

/**
 * The key pairs on offer, the default first. The first two are the ones that no published list claims while
 * a web page has the focus; `docs/research/key-check-published-shortcuts.md` has the evidence.
 */
export const EFFORT_SHORTCUTS = ['alt-shift-arrows', 'alt-arrows', 'alt-page-keys', 'none'] as const;
export type EffortShortcut = (typeof EFFORT_SHORTCUTS)[number];

export interface EffortStepperOptions {
  readonly shortcut: EffortShortcut;
}

export const effortStepperInfo: FeatureInfo<EffortStepperOptions> = {
  id: 'claude/effort-stepper',
  title: 'Effort arrows',
  description: 'Two arrows and a keyboard shortcut that lower or raise the effort level.',
  enabledByDefault: true,
  parseOptions: (stored) => ({
    shortcut: asOneOf(asRecord(stored)['shortcut'], EFFORT_SHORTCUTS, EFFORT_SHORTCUTS[0]),
  }),
};
