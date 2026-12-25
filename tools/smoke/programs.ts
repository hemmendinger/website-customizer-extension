import { type ChildProcess } from 'node:child_process';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const { env } = process;
const PROGRAM_FILES = [env['ProgramFiles'], env['ProgramFiles(x86)'], env['LOCALAPPDATA']].filter(
  (folder) => folder !== undefined,
);
const inProgramFiles = (...files: string[]) =>
  PROGRAM_FILES.flatMap((folder) => files.map((file) => join(folder, file)));

/** The usual places on Windows and Linux. The variable overrides them. */
const PROGRAMS = {
  chrome: {
    variable: 'SMOKE_CHROME',
    places: [
      ...inProgramFiles('Google/Chrome/Application/chrome.exe'),
      '/usr/bin/google-chrome',
      '/opt/google/chrome/chrome',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
    ],
  },
  firefox: {
    variable: 'SMOKE_FIREFOX',
    places: [
      ...inProgramFiles('Mozilla Firefox/firefox.exe'),
      '/usr/bin/firefox',
      '/usr/lib/firefox/firefox',
      '/opt/firefox/firefox',
    ],
  },
  openssl: {
    variable: 'SMOKE_OPENSSL',
    // Comes with Git for Windows.
    places: [...inProgramFiles('Git/usr/bin/openssl.exe', 'Git/mingw64/bin/openssl.exe'), '/usr/bin/openssl'],
  },
} as const;

export type Program = keyof typeof PROGRAMS;

/** Throws `Unavailable` with a hint when the program is not there. */
export function findProgram(name: Program): string {
  const { variable, places } = PROGRAMS[name];
  const chosen = env[variable];
  const found = (chosen === undefined ? places : [chosen]).find((file) => existsSync(file));
  if (found === undefined) {
    const where = chosen === undefined ? 'in the usual places' : `at ${chosen}`;
    throw new Unavailable(`${name} is not ${where}. Set ${variable} to its full path.`);
  }
  return found;
}

/** This browser cannot be tested right now, and that is no fault of the extension. */
export class Unavailable extends Error {}

/**
 * Firefox downloads updates while it runs and installs them at the next start of any Firefox, ours included.
 * That would change the program under a Firefox that the user has open, so then we do not start one.
 */
export function assertNoUpdateIsWaiting(firefox: string): void {
  const status = 'updates/0/update.status';
  const files = [
    ...globSync(`Mozilla*/updates/*/${status}`, { cwd: env['ProgramData'] ?? '/nowhere' }).map((file) =>
      join(env['ProgramData'] ?? '', file),
    ),
    join(dirname(firefox), status),
  ].filter((file) => existsSync(file));
  if (files.some((file) => /^(pending|appl)/.test(readFileSync(file, 'utf8')))) {
    throw new Unavailable(
      'Firefox has an update waiting, which this test would install. Restart Firefox first.',
    );
  }
}

/** Asks a browser to close, and gives it a few seconds to do so. */
export async function closeBrowser(child: ChildProcess, ask: () => Promise<unknown>): Promise<void> {
  if (hasEnded(child)) return;
  const ended = new Promise((resolve) => child.once('exit', resolve));
  // The connection breaks while the browser closes, so the answer may never come.
  ask().catch(() => undefined);
  await Promise.race([ended, wait(5000, undefined, { ref: false })]);
}

/** Ends a process that we started, in case it is still running. */
export async function endProcess(child: ChildProcess): Promise<void> {
  if (hasEnded(child)) return;
  const ended = new Promise((resolve) => child.once('exit', resolve));
  child.kill();
  await ended;
}

function hasEnded({ pid, exitCode, signalCode }: ChildProcess): boolean {
  return pid === undefined || exitCode !== null || signalCode !== null;
}
