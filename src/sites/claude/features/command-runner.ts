import type { FeatureContext } from '../../../core/feature.ts';
import { PageProblem } from '../../../core/page-actions/page-problem.ts';
import type { ClaudePage } from '../adapter/page.ts';

/** Runs a command. Resolves to its result, or to `null` when it did not work and the user has been told. */
export type RunCommand = <T>(command: () => Promise<T>) => Promise<T | null>;

/** After this many faults in a row the site has probably changed, and trying on would only get in the way. */
const MAX_FAULTS = 3;

/**
 * What both features do around their commands: say in the toolbar when one does not work, switch the feature
 * off when claude.ai no longer behaves as expected, and keep the feature's status for the popup up to date.
 */
export function createCommandRunner({
  page,
  health,
  signal,
}: Pick<FeatureContext<ClaudePage, object>, 'page' | 'health' | 'signal'>): RunCommand {
  let faults = 0;

  page.selection.subscribe((selection) => {
    if (selection === null) health.idle('This page has no model menu.');
    else health.ok();
  }, signal);
  page.trouble.subscribe((trouble) => {
    if (trouble !== null) health.off(trouble);
  }, signal);

  return async (command) => {
    try {
      const result = await command();
      faults = 0;
      return result;
    } catch (error) {
      if (signal.aborted) return null;
      const problem = error instanceof PageProblem ? error : ownMistake(error);
      page.toolbar.say(problem.message);
      if (problem.isFault) faults++;
      if (faults >= MAX_FAULTS) health.off(`${problem.message} Load the page again to retry.`);
      return null;
    }
  };
}

function ownMistake(error: unknown): PageProblem {
  console.error('[Website Customizer]', error);
  return new PageProblem('Something went wrong in the extension.', { isFault: true });
}
