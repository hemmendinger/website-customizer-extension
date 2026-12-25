import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { buildFolder, filesIn, ROOT, type Browser } from './lib/builds.ts';
import { readJson } from './lib/json.ts';
import { runTool } from './lib/node-tools.ts';

/**
 * `npm run release`: refreshes the two folders that the everyday browsers load. Nothing else writes there,
 * so an unfinished build can never end up in them.
 */

const RELEASE = join(ROOT, 'release');
const TARGETS: { folder: string; browser: Browser }[] = [
  { folder: 'chromium', browser: 'chrome' },
  { folder: 'firefox', browser: 'firefox' },
];

function fail(message: string): never {
  // `console.error` can lose text when the process ends right after it.
  writeSync(process.stderr.fd, `✗ ${message}\n`);
  process.exit(1);
}

function git(...args: string[]): string {
  const { status, stdout, stderr, error } = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  if (status !== 0) fail(`git ${args.join(' ')} failed: ${error?.message ?? stderr}`);
  return stdout.trimEnd();
}

/** The commit that the files on disk are exactly equal to. BUILD.txt would be wrong without one. */
function cleanCommit(): string {
  const changes = git('status', '--porcelain', '--untracked-files=normal');
  if (changes) fail(`Commit or put away these changes first:\n${changes}`);
  return git('rev-parse', 'HEAD');
}

function lineCount(file: string): number {
  return readFileSync(file, 'utf8').trimEnd().split('\n').length;
}

/** Compares files that git does not track. */
function changedLines(before: string, after: string): string {
  const { stdout } = spawnSync('git', ['diff', '--no-index', '--numstat', '--', before, after], {
    encoding: 'utf8',
  });
  const [added = '?', removed = '?'] = stdout.split('\t');
  return `+${added} −${removed} lines`;
}

/** One line for each file that would be added, removed or changed. */
function changes(from: string, to: string): string[] {
  const [before, after] = [new Set(filesIn(from)), new Set(filesIn(to))];
  return [...new Set([...before, ...after])].sort().flatMap((file) => {
    const [old, now] = [join(from, file), join(to, file)];
    if (!before.has(file)) return [`added    ${file} (${lineCount(now)} lines)`];
    if (!after.has(file)) return [`removed  ${file} (${lineCount(old)} lines)`];
    if (readFileSync(old).equals(readFileSync(now))) return [];
    return [`changed  ${file} (${changedLines(old, now)})`];
  });
}

/** The folder to refresh, once it is certain that it is ours to empty. */
function ownFolder(folder: string): string {
  const target = join(RELEASE, folder);
  mkdirSync(target, { recursive: true });
  // If `release` or the folder is a link, its files are really somewhere else.
  if (realpathSync(target) !== join(realpathSync(ROOT), 'release', folder)) {
    fail(`${target} is a link to another place. Nothing was changed.`);
  }
  return target;
}

/** Keeps the folder itself, because the browsers remember it. */
function replaceContents(target: string, source: string): void {
  for (const name of readdirSync(target)) rmSync(join(target, name), { recursive: true });
  cpSync(source, target, { recursive: true });
}

const { values } = parseArgs({ options: { yes: { type: 'boolean', default: false } } });

const commit = cleanCommit();
for (const test of ['check', 'smoke'] as const) {
  const { ok } = await runTool(test, [], { showOutput: true });
  if (!ok) fail(`No release: "npm run ${test}" has to pass first.`);
}
if (cleanCommit() !== commit) fail('No release: the code changed while it was being tested.');

for (const { folder, browser } of TARGETS) {
  const list = changes(join(RELEASE, folder), buildFolder(browser));
  console.log(`\nrelease/${folder}: ${list.length} changed files`);
  for (const line of list) console.log(`  ${line}`);
}

if (!values.yes) {
  console.log('\nNothing was written. To refresh the release folders: npm run release -- --yes');
} else {
  // Both are checked before the first one is touched.
  const folders = TARGETS.map(({ folder, browser }) => ({ target: ownFolder(folder), browser }));
  for (const { target, browser } of folders) replaceContents(target, buildFolder(browser));
  const { version } = readJson(join(ROOT, 'package.json')) as { version: string };
  writeFileSync(
    join(RELEASE, 'BUILD.txt'),
    `version  ${version}\ncommit   ${commit}\ndate     ${new Date().toISOString()}\n`,
  );
  console.log(`\nWrote release/ (version ${version}). Now reload the extension in each browser.`);
}
