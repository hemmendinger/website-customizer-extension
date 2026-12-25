import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { blankComments } from '../lib/blank-comments.ts';
import { BROWSERS, buildFolder, filesIn, type Browser } from '../lib/builds.ts';
import { readJson, writeJson } from '../lib/json.ts';

/**
 * A second line of defence behind lint. Lint sees only our source; this looks at what actually ships,
 * including code that came from a dependency.
 */

const BASELINE_FILE = join(import.meta.dirname, 'bundle-baseline.json');

/** Calls that act on a page, use the network or run text as code. */
const PATTERNS = [
  '.click(',
  '.dispatchEvent(',
  '.submit(',
  '.requestSubmit(',
  '.focus(',
  '.blur(',
  '.execCommand(',
  'fetch(',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'WebTransport',
  'sendBeacon',
  'eval(',
  'new Function(',
  'innerHTML',
  'outerHTML',
  'insertAdjacentHTML',
  'document.write',
  'postMessage(',
  'import(',
].map((name) => {
  // Also finds `el.click ()` and `el.click?.()`, but not `prefetch(`.
  const source = name.replace('.', String.raw`\.`).replace('(', String.raw`\s*(?:\?\.\s*)?\(`);
  return { name, regex: new RegExp(/^\w/.test(name) ? String.raw`\b${source}` : source, 'g') };
});

export interface Match {
  pattern: string;
  line: number;
  source: string;
}

export interface FoundMatch extends Match {
  browser: Browser;
  file: string;
}

/** One number when both builds agree, which is what we want. */
type Count = number | Record<Browser, number>;

/** File → pattern → how often it occurs and why that is fine. */
export type Baseline = Record<string, Record<string, { count: Count; why: string }>>;

export function scan(code: string): Match[] {
  const lines = code.split('\n');
  return blankComments(code)
    .split('\n')
    .flatMap((text, index) =>
      PATTERNS.flatMap(({ name, regex }) =>
        Array.from(text.matchAll(regex), () => ({
          pattern: name,
          line: index + 1,
          source: (lines[index] ?? '').trim(),
        })),
      ),
    );
}

/** Chunk names contain a hash of their content, which would make every change look like a new file. */
export function stableName(file: string): string {
  return file.replace(/^(chunks\/.+)-[\w-]{8}\.js$/, '$1-[hash].js');
}

function matchesOf(found: FoundMatch[], file: string, pattern: string): FoundMatch[] {
  return found.filter((match) => stableName(match.file) === file && match.pattern === pattern);
}

/** The baseline that would accept everything found. New entries have no `why`: a person has to write it. */
export function baselineFor(found: FoundMatch[], previous: Baseline): Baseline {
  const baseline: Baseline = {};
  const files = new Set(found.map(({ file }) => stableName(file)));
  for (const file of [...files].sort()) {
    const entries: Baseline[string] = {};
    for (const { name: pattern } of PATTERNS) {
      const matches = matchesOf(found, file, pattern);
      if (matches.length === 0) continue;
      const chrome = matches.filter(({ browser }) => browser === 'chrome').length;
      const firefox = matches.length - chrome;
      const count = chrome === firefox ? chrome : { chrome, firefox };
      entries[pattern] = { count, why: previous[file]?.[pattern]?.why ?? '' };
    }
    baseline[file] = entries;
  }
  return baseline;
}

/** One message for each difference between what was found and what the baseline allows. */
export function compare(found: FoundMatch[], baseline: Baseline): string[] {
  const actual = baselineFor(found, baseline);
  const problems: string[] = [];
  for (const file of new Set([...Object.keys(actual), ...Object.keys(baseline)])) {
    for (const pattern of new Set([
      ...Object.keys(actual[file] ?? {}),
      ...Object.keys(baseline[file] ?? {}),
    ])) {
      const allowed = baseline[file]?.[pattern];
      const present = actual[file]?.[pattern]?.count ?? 0;
      const [expected, counted] = [describeCount(allowed?.count ?? 0), describeCount(present)];
      if (counted !== expected) {
        const places = matchesOf(found, file, pattern)
          // Equal builds would only show everything twice.
          .filter(({ browser }) => typeof present !== 'number' || browser === 'chrome')
          .map(
            (match) =>
              `\n    .output/${match.browser}-mv3/${match.file}:${match.line}  ${match.source.slice(0, 160)}`,
          );
        problems.push(`${file}: "${pattern}" expected ${expected}, found ${counted}${places.join('')}`);
      } else if (!allowed?.why.trim()) {
        problems.push(
          `${file}: "${pattern}" needs a "why" in bundle-baseline.json: one sentence on why it is fine`,
        );
      }
    }
  }
  return problems;
}

function describeCount(count: Count): string {
  return typeof count === 'number'
    ? String(count)
    : `${count.chrome} in chrome and ${count.firefox} in firefox`;
}

export async function checkBundles(update: boolean): Promise<string[]> {
  const found = BROWSERS.flatMap((browser) =>
    filesIn(buildFolder(browser))
      .filter((file) => file.endsWith('.js'))
      .flatMap((file) =>
        scan(readFileSync(join(buildFolder(browser), file), 'utf8')).map((match) => ({
          ...match,
          browser,
          file,
        })),
      ),
  );
  const baseline = existsSync(BASELINE_FILE) ? (readJson(BASELINE_FILE) as Baseline) : {};
  if (!update) return compare(found, baseline);

  const updated = baselineFor(found, baseline);
  await writeJson(BASELINE_FILE, updated);
  return compare(found, updated);
}
