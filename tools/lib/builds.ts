import { existsSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export const ROOT = join(import.meta.dirname, '..', '..');

export const BROWSERS = ['chrome', 'firefox'] as const;
export type Browser = (typeof BROWSERS)[number];

/** Where WXT puts the production build. */
export function buildFolder(browser: Browser): string {
  return join(ROOT, '.output', `${browser}-mv3`);
}

/** A half-finished or missing build must never be read as "nothing found". */
export function missingBuilds(): string[] {
  return BROWSERS.filter((browser) => !existsSync(join(buildFolder(browser), 'manifest.json'))).map(
    (browser) => `There is no finished ${browser} build in .output. Run "npm run build" first.`,
  );
}

/** All files below a folder, as sorted paths with forward slashes. A missing folder has no files. */
export function filesIn(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll(sep, '/'))
    .sort();
}
