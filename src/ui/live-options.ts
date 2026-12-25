import { Cell, type ReadonlyCell } from '../core/cell.ts';
import { editParsed, type FeatureInfo } from '../core/feature.ts';
import type { Settings } from '../core/settings.ts';

/** A feature's options on a page without a Save button. */
export interface LiveOptions<O extends object> {
  /** What is stored now, whoever stored it. */
  readonly stored: ReadonlyCell<O>;
  /** Stores what `edit` makes of the stored options. */
  change(edit: (now: O) => O): void;
}

export async function openOptions<O extends object>(
  info: FeatureInfo<O>,
  settings: Settings,
  onProblem: (error: unknown) => void,
  signal: AbortSignal,
): Promise<LiveOptions<O>> {
  const stored = new Cell(info.parseOptions(undefined));
  const refresh = () =>
    settings.read(info.id).then(({ options }) => stored.set(info.parseOptions(options)), onProblem);

  settings.watch((featureId) => {
    if (featureId === info.id) void refresh();
  }, signal);
  await refresh();

  return {
    stored,
    change(edit) {
      settings.changeOptions(info.id, editParsed(info, edit)).catch((error: unknown) => {
        onProblem(error);
        // Puts the controls back to what is really stored.
        void refresh();
      });
    },
  };
}
