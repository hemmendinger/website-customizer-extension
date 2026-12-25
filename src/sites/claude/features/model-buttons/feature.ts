import { defineFeature } from '../../../../core/feature.ts';
import type { Gesture } from '../../../../core/page-actions/gesture.ts';
import type { ToolbarButton } from '../../../../core/toolbar/toolbar.ts';
import type { ClaudePage, ModelLists } from '../../adapter/page.ts';
import {
  type ButtonChoice,
  defaultChoices,
  describeButton,
  resolveChoice,
  updateKnown,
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

    const setUp = async (gesture: Gesture) => {
      const lists = await runCommand(() => page.models.readLists(gesture));
      if (lists === null) return;
      await runCommand(() =>
        changeOptions((now) => {
          const next = learn(now, lists);
          return { ...next, buttons: now.buttons ?? defaultChoices(next.known) };
        }),
      );
    };

    const select = async (choice: ButtonChoice, gesture: Gesture) => {
      const lists = await runCommand(() =>
        page.models.select(gesture, (offered) => resolveChoice(choice, offered)),
      );
      // Storing something new starts this feature anew, which would end a click that is still waiting. The next one
      // reads the lists again anyway.
      if (lists === null || page.models.isBusy) return;
      await runCommand(() => changeOptions((now) => learn(now, lists)));
    };

    const setUpButton: ToolbarButton = {
      key: 'set-up',
      face: 'Set up models',
      hint: 'Reads the models from claude.ai’s menu and adds buttons for them',
      onPress: (gesture) => void setUp(gesture),
    };

    const modelButton = (choice: ButtonChoice, selection: Selection | null): ToolbarButton => {
      const { key, label, model } = describeButton(choice, options.known, options.showVersions);
      return {
        key,
        face: label,
        hint: `Switch to ${model ?? label}`,
        isPressed: selection !== null && model !== null && isModel(selection, model),
        onPress: (gesture) => void select(choice, gesture),
      };
    };

    page.selection.subscribe((selection) => {
      section.show(options.buttons?.map((choice) => modelButton(choice, selection)) ?? [setUpButton]);
    }, signal);
  },
);

/** Remembers the names the menu listed, so that a button can say which version is the newest. */
function learn(now: ModelButtonsOptions, { main, more }: ModelLists): ModelButtonsOptions {
  const withMain = updateKnown(now.known, 'main', main);
  const known = more === null ? withMain : updateKnown(withMain, 'more', more);
  return known === now.known ? now : { ...now, known };
}
