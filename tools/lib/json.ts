import { readFileSync, writeFileSync } from 'node:fs';
import { runTool } from './node-tools.ts';

/** The caller names the shape. These are our own files, so there is no validation. */
export function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** Leaves the layout to Prettier, because `npm run check` also checks the format of these files. */
export async function writeJson(file: string, value: unknown): Promise<void> {
  writeFileSync(file, JSON.stringify(value, null, 2));
  const { ok, output } = await runTool('prettier', ['--write', file]);
  if (!ok) throw new Error(output);
}
