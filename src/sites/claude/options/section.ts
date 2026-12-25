import type { Settings } from '../../../core/settings.ts';
import { createElement } from '../../../ui/dom.ts';
import { openOptions } from '../../../ui/live-options.ts';
import { effortStepperInfo } from '../features/effort-stepper/settings.ts';
import { modelButtonsInfo } from '../features/model-buttons/settings.ts';
import { createEffortArrowsPart } from './effort-arrows.ts';
import { createModelButtonsPart } from './model-buttons.ts';

/** What the settings page shows for claude.ai. It stays up to date until `signal` aborts. */
export async function createClaudeSection(settings: Settings, signal: AbortSignal): Promise<HTMLElement> {
  // An alert is read out when text appears in it, so it is on the page from the start.
  const problem = createElement('p', { role: 'alert', className: 'problem' });
  const onProblem = (error: unknown) => {
    console.error(error);
    problem.textContent = 'Your settings could not be read or saved. Reload this page and try again.';
  };
  const [modelButtons, effortArrows] = await Promise.all([
    openOptions(modelButtonsInfo, settings, onProblem, signal),
    openOptions(effortStepperInfo, settings, onProblem, signal),
  ]);
  return createElement(
    'div',
    {},
    problem,
    createModelButtonsPart(modelButtons, signal),
    createEffortArrowsPart(effortArrows, signal),
  );
}
