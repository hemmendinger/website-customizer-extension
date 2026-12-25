import { waitFor } from '../../../core/dom/timing.ts';
import type { Gesture } from '../../../core/page-actions/gesture.ts';
import type { MenuDriver, MenuSession } from '../../../core/page-actions/menu-driver.ts';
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

/** The names in claude.ai's two lists of models, as far as they were read. */
export interface ModelLists {
  readonly main: readonly string[];
  /** `null` when there was no need to open "More models". */
  readonly more: readonly string[] | null;
}

export interface EffortResult {
  readonly model: string;
  /** The levels this model offers, lowest first. Empty when it has none. */
  readonly levels: readonly string[];
  /** `false` when there was nowhere to go. */
  readonly hasChanged: boolean;
}

/** Finds the wanted model among those on offer. */
export type FindModel = <T extends { readonly name: string }>(offered: readonly T[]) => T | undefined;

/**
 * The commands of claude.ai's model menu. Each needs a gesture, opens the site's own menu for a moment and
 * checks the outcome on the model button. They run one after the other and reject with a `PageProblem`.
 */
export interface ModelMenu {
  /** Whether a command is being carried out or waiting. What the model button shows may be out of date then. */
  readonly isBusy: boolean;
  /** Reads both lists and changes nothing. */
  readLists(gesture: Gesture): Promise<ModelLists>;
  /** `findModel` is asked about the main list, and about "More models" only when it finds nothing there. */
  select(gesture: Gesture, findModel: FindModel): Promise<ModelLists>;
  /** Goes up (or down, when negative) by a number of levels and stops at the ends. */
  stepEffort(gesture: Gesture, steps: number): Promise<EffortResult>;
}

/** How long the model button may take to show a change. claude.ai took less than 100 ms. */
const CONFIRM_MS = 2000;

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

    readLists: (gesture) =>
      inTurn(() =>
        driver.run(gesture, requireModelButton().button, async (menu) => ({
          main: namesOf(requireModelRows(menu.root)),
          more: namesOf(await openMoreModels(menu)),
        })),
      ),

    select: (gesture, findModel) =>
      inTurn(async () => {
        const { lists, picked } = await driver.run(gesture, requireModelButton().button, async (menu) => {
          const main = requireModelRows(menu.root);
          let row = findModel(main);
          let more: Row[] | null = null;
          if (row === undefined) {
            more = await openMoreModels(menu);
            row = findModel(more);
          }
          if (row === undefined)
            throw new PageProblem('claude.ai does not list this model.', { isFault: false });
          await pickRow(menu, row);
          return { lists: { main: namesOf(main), more: more && namesOf(more) }, picked: row.name };
        });
        await confirm((now) => isModel(now, picked), `claude.ai did not switch to ${picked}.`);
        return lists;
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
          if (row !== undefined) await pickRow(menu, row);
          return {
            levels: namesOf(rows.filter(({ isCurrent, isAvailable }) => isCurrent || isAvailable)),
            picked: row?.name ?? null,
          };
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

function requireModelRows(menu: HTMLElement): Row[] {
  const rows = findModelRows(menu);
  if (rows.length === 0) throw unexpected('No models were found in the menu.');
  return rows;
}

async function openMoreModels(menu: MenuSession): Promise<Row[]> {
  const row = findSubmenuRow(menu.root, 'More models');
  return row === null ? [] : findModelRows(await menu.openSubmenu(row));
}

async function pickRow(menu: MenuSession, row: Row): Promise<void> {
  if (row.isCurrent) return;
  if (!row.isAvailable) throw new PageProblem(`${row.name} cannot be chosen right now.`, { isFault: false });
  await menu.pick(row.element);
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

function namesOf(rows: readonly Row[]): string[] {
  return rows.map(({ name }) => name);
}

/** The menu is not what it was on the day of the live check. */
function unexpected(message: string): PageProblem {
  return new PageProblem(message, { isFault: true });
}
