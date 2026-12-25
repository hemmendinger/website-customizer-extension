import { defineFeature } from '../../../../core/feature.ts';
import type { Gesture } from '../../../../core/page-actions/gesture.ts';
import type { ToolbarButton } from '../../../../core/toolbar/toolbar.ts';
import type { ClaudePage } from '../../adapter/page.ts';
import {
  type ButtonChoice,
  describeButton,
  learnModels,
  type ModelButton,
  resolveShownChoice,
} from '../../domain/model-buttons.ts';
import { isModel, type Selection } from '../../domain/selection.ts';
import { createCommandRunner } from '../command-runner.ts';
import { type ModelButtonsOptions, modelButtonsInfo } from './settings.ts';

/** Left of the effort arrows. */
const TOOLBAR_ORDER = 10;

export const modelButtons = defineFeature<ClaudePage, ModelButtonsOptions>(
  modelButtonsInfo,
  ({ page, options, changeOptions, health, signal }) => {
    const runCommand = createCommandRunner({ page, health, signal });
    const section = page.toolbar.addSection(TOOLBAR_ORDER, signal);

    const select = async (choice: ButtonChoice, button: ModelButton, gesture: Gesture) => {
      const result = await runCommand(() =>
        page.models.select(gesture, (offered) => resolveShownChoice(choice, button.model, offered)),
      );
      if (result === null) return;
      if (result.picked === null) page.toolbar.say(notOffered(button, result.offered));
      // Storing something new starts this feature anew, which would end a click that is still waiting. What is new
      // will be noticed again the next time.
      if (page.models.isBusy) return;
      await runCommand(() =>
        changeOptions((now) => {
          const models = learnModels(now.models, result.offered);
          return models === now.models ? now : { ...now, models };
        }),
      );
    };

    const modelButton = (choice: ButtonChoice, selection: Selection | null): ToolbarButton => {
      const button = describeButton(choice, options.models, options.showVersions);
      const { key, label, model } = button;
      const isCurrent = selection !== null && model !== null && isModel(selection, model);
      return {
        key,
        face: label,
        hint: isCurrent ? `${model} is selected` : `Switch to ${model ?? label}`,
        isPressed: isCurrent,
        onPress: (gesture) => {
          // Nothing to do then. But while a change is under way, nobody knows yet which model it will be.
          if (isCurrent && !page.models.isBusy) return;
          void select(choice, button, gesture);
        },
      };
    };

    page.selection.subscribe((selection) => {
      section.show(options.choices.map((choice) => modelButton(choice, selection)));
    }, signal);
  },
);

/** A short list looks like a fault of ours, and the menu itself is out of sight. So this says what is in it. */
function notOffered({ model, label }: ModelButton, offered: readonly string[]): string {
  const isShort = offered.length > 0 && offered.length <= 3;
  return `claude.ai does not offer ${model ?? label} right now${isShort ? `, only ${offered.join(', ')}` : ''}.`;
}
