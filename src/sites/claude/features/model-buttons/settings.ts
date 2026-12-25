import type { FeatureInfo } from '../../../../core/feature.ts';
import { asBoolean, asList, asRecord, asText } from '../../../../core/parse.ts';
import { type ButtonChoice, FIRST_CHOICES, FIRST_MODELS } from '../../domain/model-buttons.ts';

/** Version 0.1.0 used other names for the first two. Its set-up step could store too few models and buttons. */
export interface ModelButtonsOptions {
  /** The models claude.ai offers as far as we know, in its order. */
  readonly models: readonly string[];
  /** The buttons to show, in order. */
  readonly choices: readonly ButtonChoice[];
  /** Whether a button that follows the newest version says which version that is. */
  readonly showVersions: boolean;
}

export const modelButtonsInfo: FeatureInfo<ModelButtonsOptions> = {
  id: 'claude/model-buttons',
  title: 'Model buttons',
  description: 'One button per model you use, next to claude.ai’s own model menu.',
  enabledByDefault: true,
  parseOptions(stored) {
    const { models, choices, showVersions } = asRecord(stored);
    return {
      models: Array.isArray(models) ? asList(models, asText) : FIRST_MODELS,
      choices: Array.isArray(choices) ? asList(choices, readChoice) : FIRST_CHOICES,
      showVersions: asBoolean(showVersions, true),
    };
  },
};

function readChoice(raw: unknown): ButtonChoice | null {
  const { follow, family, name } = asRecord(raw);
  if (follow === 'newest') {
    const text = asText(family);
    return text === null ? null : { follow, family: text };
  }
  if (follow === 'exact') {
    const text = asText(name);
    return text === null ? null : { follow, name: text };
  }
  return null;
}
