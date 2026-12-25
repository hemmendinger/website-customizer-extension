import type { FeatureInfo } from '../../../../core/feature.ts';
import { asBoolean, asList, asRecord, asText } from '../../../../core/parse.ts';
import type { ButtonChoice, KnownModel } from '../../domain/model-buttons.ts';

export interface ModelButtonsOptions {
  /** The models claude.ai listed when its menu was last read, in its order. */
  readonly known: readonly KnownModel[];
  /** The buttons to show, in order. `null` until "Set up models" has been clicked once. */
  readonly buttons: readonly ButtonChoice[] | null;
  /** Whether a button that follows the newest version says which version that is. */
  readonly showVersions: boolean;
}

export const modelButtonsInfo: FeatureInfo<ModelButtonsOptions> = {
  id: 'claude/model-buttons',
  title: 'Model buttons',
  description: 'One button per model you use, next to claude.ai’s own model menu.',
  enabledByDefault: true,
  parseOptions(stored) {
    const { known, buttons, showVersions } = asRecord(stored);
    return {
      known: asList(known, readKnownModel),
      buttons: Array.isArray(buttons) ? asList(buttons, readChoice) : null,
      showVersions: asBoolean(showVersions, true),
    };
  },
};

function readKnownModel(raw: unknown): KnownModel | null {
  const { name, place } = asRecord(raw);
  const text = asText(name);
  if (text === null || (place !== 'main' && place !== 'more')) return null;
  return { name: text, place };
}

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
