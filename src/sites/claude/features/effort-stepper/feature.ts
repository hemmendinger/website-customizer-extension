import { describeCombo, type KeyCombo } from '../../../../core/dom/shortcuts.ts';
import { defineFeature } from '../../../../core/feature.ts';
import type { Gesture } from '../../../../core/page-actions/gesture.ts';
import type { ToolbarButton } from '../../../../core/toolbar/toolbar.ts';
import type { ClaudePage } from '../../adapter/page.ts';
import { createCommandRunner } from '../command-runner.ts';
import { type EffortShortcut, type EffortStepperOptions, effortStepperInfo } from './settings.ts';

/** Right of the model buttons. */
const TOOLBAR_ORDER = 20;

const KEYS: Record<EffortShortcut, { readonly up: KeyCombo; readonly down: KeyCombo } | null> = {
  'alt-shift-arrows': {
    up: { code: 'ArrowUp', alt: true, shift: true },
    down: { code: 'ArrowDown', alt: true, shift: true },
  },
  'alt-arrows': { up: { code: 'ArrowUp', alt: true }, down: { code: 'ArrowDown', alt: true } },
  'alt-page-keys': { up: { code: 'PageUp', alt: true }, down: { code: 'PageDown', alt: true } },
  none: null,
};

const ARROW_UP = 'M8 13V3M4 7l4-4 4 4';
const ARROW_DOWN = 'M8 3v10M4 9l4 4 4-4';

type Direction = 1 | -1;

export const effortStepper = defineFeature<ClaudePage, EffortStepperOptions>(
  effortStepperInfo,
  ({ page, options, health, signal }) => {
    const runCommand = createCommandRunner({ page, health, signal });
    const section = page.toolbar.addSection(TOOLBAR_ORDER, signal);
    const keys = KEYS[options.shortcut];
    /** The levels of each model, lowest first, for the models whose menu has been open. */
    const levelsOf = new Map<string, readonly string[]>();

    /** Why a step would do nothing, or `null` when it is worth a try. */
    const obstacleTo = (direction: Direction): string | null => {
      const { value: selection } = page.selection;
      const levels = selection === null ? undefined : levelsOf.get(selection.model);
      if (selection === null || levels === undefined) return null;
      if (levels.length === 0) return 'This model has no effort levels.';
      const end = direction === 1 ? levels.at(-1) : levels[0];
      return selection.effort === end ? `${selection.effort} is as far as it goes.` : null;
    };

    const show = () => {
      const arrow = (direction: Direction, name: string, combo: KeyCombo | undefined): ToolbarButton => {
        const obstacle = obstacleTo(direction);
        return {
          key: name,
          face: { icon: direction === 1 ? ARROW_UP : ARROW_DOWN, name },
          hint: obstacle ?? (combo === undefined ? name : `${name} (${describeCombo(combo)})`),
          isDisabled: obstacle !== null,
          onPress: (gesture) => step(direction, gesture),
        };
      };
      section.show([arrow(-1, 'Lower effort', keys?.down), arrow(1, 'Raise effort', keys?.up)]);
    };

    let waiting: { readonly steps: number; readonly gesture: Gesture } | null = null;
    let isWorking = false;

    /** Presses that come in while the menu is busy are added up, so that it opens once more and not once each. */
    const step = (direction: Direction, gesture: Gesture) => {
      // While a change is under way, also one of the model, nobody knows yet where the end is.
      const obstacle = page.models.isBusy ? null : obstacleTo(direction);
      if (obstacle !== null) {
        page.toolbar.say(obstacle);
        return;
      }
      waiting = { steps: (waiting?.steps ?? 0) + direction, gesture };
      if (!isWorking) void work();
    };

    const work = async () => {
      isWorking = true;
      while (waiting !== null && !signal.aborted) {
        const { steps, gesture } = waiting;
        waiting = null;
        if (steps === 0) continue;
        const result = await runCommand(() => page.models.stepEffort(gesture, steps));
        if (result === null) continue;
        levelsOf.set(result.model, result.levels);
        show();
        const obstacle = result.hasChanged ? null : obstacleTo(steps > 0 ? 1 : -1);
        if (obstacle !== null) page.toolbar.say(obstacle);
      }
      isWorking = false;
    };

    page.selection.subscribe(show, signal);
    if (keys !== null) {
      page.listenForShortcuts(
        [
          { combo: keys.up, run: (gesture) => step(1, gesture) },
          { combo: keys.down, run: (gesture) => step(-1, gesture) },
        ],
        signal,
      );
    }
  },
);
