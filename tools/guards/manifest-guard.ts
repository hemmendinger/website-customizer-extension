import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { BROWSERS, buildFolder, type Browser } from '../lib/builds.ts';
import { readJson, writeJson } from '../lib/json.ts';

/**
 * The manifest decides what the extension may do and on which websites. Most of it is generated, so an
 * upgrade or an innocent-looking option can change it without anyone noticing.
 */

function snapshotFile(browser: Browser): string {
  return join(import.meta.dirname, 'manifests', `${browser}.json`);
}

/** Every single value with its place, for example `permissions[0]: "storage"`. */
function flatten(value: unknown, path = ''): string[] {
  if (typeof value !== 'object' || value === null || Object.keys(value).length === 0) {
    return path ? [`${path}: ${JSON.stringify(value)}`] : [];
  }
  return Object.entries(value).flatMap(([key, child]) => {
    if (Array.isArray(value)) return flatten(child, `${path}[${key}]`);
    return flatten(child, path ? `${path}.${key}` : key);
  });
}

/** The differences, one line each. Empty when both say the same. */
export function difference(before: unknown, after: unknown): string[] {
  const [old, now] = [flatten(before), flatten(after)];
  return [
    ...old.filter((line) => !now.includes(line)).map((line) => `- ${line}`),
    ...now.filter((line) => !old.includes(line)).map((line) => `+ ${line}`),
  ];
}

export async function checkManifests(update: boolean): Promise<string[]> {
  const problems: string[] = [];
  for (const browser of BROWSERS) {
    const manifest = readJson(join(buildFolder(browser), 'manifest.json')) as Record<string, unknown>;
    delete manifest['version'];
    const file = snapshotFile(browser);
    if (update) await writeJson(file, manifest);

    const lines = difference(existsSync(file) ? readJson(file) : {}, manifest);
    if (lines.length > 0) {
      problems.push(
        `The ${browser} manifest is not the one in tools/guards/manifests/${browser}.json:\n    ${lines.join('\n    ')}\n` +
          '  Permissions and match patterns decide what the extension may do. Change them only on purpose.',
      );
    }
  }
  return problems;
}
