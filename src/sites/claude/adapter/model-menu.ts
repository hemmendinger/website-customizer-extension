import { waitFor } from '../../../core/dom/timing.ts';
import type { Gesture } from '../../../core/page-actions/gesture.ts';
import type { MenuDriver } from '../../../core/page-actions/menu-driver.ts';
import { PageProblem } from '../../../core/page-actions/page-problem.ts';
import { planEffortStep } from '../domain/effort.ts';
import { isEffort, isModel, type Selection } from '../domain/selection.ts';
import {
  findEffortRows,
  findModelButton,
  findModelRows,
  findSubmenuRow,
  readSelection,
  type Row,
} from './locators.ts';

export interface SelectResult {
  /** `null` when the wanted model was not on offer. Then nothing has changed. */
  readonly picked: string | null;
  /** The models that can be chosen, in claude.ai's order. Those under "More models" only if it looked there. */
  readonly offered: readonly string[];
}

export interface EffortResult {
  readonly model: string;
  /** The levels this model offers, lowest first. Empty when it has none. */
  readonly levels: readonly string[];
  /** `false` when there was nowhere to go. */
  readonly hasChanged: boolean;
}

/** Says which of the models on offer is wanted, if any. */
export type FindModel = (offered: readonly string[]) => string | undefined;

/**
 * The commands of claude.ai's model menu. Each needs a gesture, opens the site's own menu for a moment and
 * checks the outcome on the model button. They run one after the other and reject with a `PageProblem`.
 */
export interface ModelMenu {
  /** Whether a command is being carried out or waiting. What the model button shows may be out of date then. */
  readonly isBusy: boolean;
  /**
   * `findModel` is asked about the main list first. If it finds nothing there, it is asked about both lists, for a
   * second at most.
   */
  select(gesture: Gesture, findModel: FindModel): Promise<SelectResult>;
  /** Goes up (or down, when negative) by a number of levels and stops at the ends. */
  stepEffort(gesture: Gesture, steps: number): Promise<EffortResult>;
}

/** How long the model button may take to show a change. claude.ai took less than 100 ms. */
const CONFIRM_MS = 2000;
/**
 * How long to wait for a model that the menu does not list. On 2026-12-25, in Firefox, version 0.1.0 found only
 * one family of models in the main list. Why is not known. The others may have come a moment later.
 */
const LATE_MODELS_MS = 1000;

export function createModelMenu(driver: MenuDriver): ModelMenu {
  let previous: Promise<unknown> = Promise.resolve();
  let unfinished = 0;
  const inTurn = <T>(command: () => Promise<T>): Promise<T> => {
    unfinished++;
    const result = previous.then(command).finally(() => unfinished--);
    previous = result.catch(() => undefined);
    return result;
  };

  return {
    get isBusy() {
      return unfinished > 0;
    },

    select: (gesture, findModel) =>
      inTurn(async () => {
        const result = await driver.run(gesture, requireModelButton().button, async (menu) => {
          const lists = [menu.root];
          const findOffers = () => onOffer(lists.flatMap((list) => findModelRows(list)));
          const findWanted = () => {
            const rows = findOffers();
            const wanted = findModel(namesOf(rows));
            return rows.find(({ name }) => name === wanted) ?? null;
          };
          let row = findWanted();
          if (row === null) {
            const opener = findSubmenuRow(menu.root, 'More models');
            if (opener !== null) lists.push(await menu.openSubmenu(opener));
            row = await menu.waitFor(findWanted, LATE_MODELS_MS);
          }
          // At least the current one should be there.
          if (row === null && findModelRows(menu.root).length === 0)
            throw unexpected('No models were found in the menu.');
          const offered = namesOf(findOffers());
          if (row !== null && !row.isCurrent) await menu.pick(row.element);
          return { picked: row?.name ?? null, offered };
        });
        const { picked } = result;
        if (picked !== null)
          await confirm((now) => isModel(now, picked), `claude.ai did not switch to ${picked}.`);
        return result;
      }),

    stepEffort: (gesture, steps) =>
      inTurn(async () => {
        const { button, selection } = requireModelButton();
        const { levels, picked } = await driver.run(gesture, button, async (menu) => {
          const effortRow = findSubmenuRow(menu.root, 'Effort');
          if (effortRow === null) {
            // Some models have no levels. But when the button names one, the row must be there somewhere.
            if (selection.effort !== null) throw unexpected('The effort levels were not found in the menu.');
            return { levels: [], picked: null };
          }
          const rows = findEffortRows(await menu.openSubmenu(effortRow));
          const step = planEffortStep(rows, steps);
          if (step.kind === 'unclear')
            throw unexpected('The menu does not say which effort level is selected.');
          const row = step.kind === 'pick' ? rows.find(({ name }) => name === step.name) : undefined;
          if (row !== undefined) await menu.pick(row.element);
          return { levels: namesOf(onOffer(rows)), picked: row?.name ?? null };
        });
        if (picked !== null) {
          await confirm((now) => isEffort(now, picked), `claude.ai did not change the effort to ${picked}.`);
        }
        return { model: selection.model, levels, hasChanged: picked !== null };
      }),
  };
}

function requireModelButton(): { button: HTMLElement; selection: Selection } {
  const button = findModelButton();
  const selection = button && readSelection(button);
  if (button === null || selection === null) {
    throw new PageProblem('This page has no model menu.', { isFault: false });
  }
  return { button, selection };
}

/** The model button is what the user sees, so it decides whether a command has worked. */
async function confirm(isRight: (now: Selection) => boolean, complaint: string): Promise<void> {
  const isConfirmed = await waitFor(() => {
    const button = findModelButton();
    const now = button && readSelection(button);
    return now !== null && isRight(now);
  }, CONFIRM_MS);
  if (isConfirmed === null) throw unexpected(complaint);
}

/** The rows that can be chosen, and the one that is. Others may be there just to advertise something. */
function onOffer(rows: readonly Row[]): Row[] {
  return rows.filter(({ isCurrent, isAvailable }) => isCurrent || isAvailable);
}

function namesOf(rows: readonly Row[]): string[] {
  return rows.map(({ name }) => name);
}

/** The menu is not what it was on the day of the live check. */
function unexpected(message: string): PageProblem {
  return new PageProblem(message, { isFault: true });
}
