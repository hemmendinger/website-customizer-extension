import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { type Browser, BROWSERS, buildFolder, missingBuilds, ROOT } from '../lib/builds.ts';
import { startChrome } from './chrome.ts';
import { ClaudeTab } from './claude-tab.ts';
import type { Page } from './driver.ts';
import { startFirefox } from './firefox.ts';
import { findProgram, Unavailable } from './programs.ts';
import { type Scene, type Step, STEPS } from './scenario.ts';
import { openSite } from './site.ts';

/**
 * `npm run smoke`: tries out the finished builds in the real Chrome and Firefox, on an imitation of claude.ai.
 * The browsers run without a window, each with an empty profile in a temporary folder, and reach only a server
 * on this computer. `npm run smoke -- firefox` tries out only that one.
 */

const START = { chrome: startChrome, firefox: startFirefox };
const PICTURES = join(ROOT, '.output', 'smoke');
/** Far more than a browser needs. Stops one that no longer answers. */
const LIMIT_MS = 90_000;

/** What each browser's test has to close and delete, in case the user stops it. */
const cleanups: AsyncDisposableStack[] = [];
const interruption = new AbortController();
const interrupted = interruption.signal;

type Outcome = 'passed' | 'failed' | 'skipped';

async function testBrowser(browser: Browser): Promise<Outcome> {
  await using cleanup = new AsyncDisposableStack();
  cleanups.push(cleanup);
  const limit = setTimeout(() => {
    console.log(`✗ ${browser.padEnd(8)}took too long and is stopped`);
    void cleanup.disposeAsync();
  }, LIMIT_MS);
  cleanup.defer(() => clearTimeout(limit));
  try {
    const program = findProgram(browser);
    const folder = mkdtempSync(join(tmpdir(), 'website-customizer-smoke-'));
    // Windows may keep a file locked for a moment after the browser has ended.
    cleanup.defer(() => rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
    // A copy, so that a new build does not get in the way.
    const extension = join(folder, 'extension');
    cpSync(buildFolder(browser), extension, { recursive: true });

    const { proxyPort, refused } = cleanup.use(await openSite(folder));
    const profile = join(folder, 'profile');
    const driver = await START[browser]({ program, extension, profile, proxyPort, cleanup });
    const extensionAddress = await driver.loadExtension();
    const claude = new ClaudeTab(await driver.newPage({ width: 900, height: 320 }));
    const takePictures = async (page: Page, name: string) => {
      for (const scheme of ['light', 'dark'] as const) {
        await page.setColors(scheme);
        writeFileSync(join(PICTURES, `${browser}-${name}-${scheme}.png`), await page.screenshot());
      }
    };

    const scene = { driver, claude, extensionAddress, takePictures };
    let outcome: Outcome = 'passed';
    for (const [index, step] of STEPS.entries()) {
      const isPassed = await runStep(`${browser.padEnd(8)}${index + 1}`, step, scene);
      if (interrupted.aborted) return 'failed';
      if (!isPassed) outcome = 'failed';
    }
    const asked = refused.size === 0 ? 'nothing else' : `${[...refused].join(', ')} (no connection)`;
    console.log(`  ${browser.padEnd(8)}asked for these addresses besides claude.ai: ${asked}`);
    return outcome;
  } catch (error) {
    if (interrupted.aborted) return 'failed';
    const isSkipped = error instanceof Unavailable;
    const name = browser.padEnd(8);
    console.log(isSkipped ? `– ${name}skipped: ${describe(error)}` : `✗ ${name}${describe(error)}`);
    return isSkipped ? 'skipped' : 'failed';
  }
}

async function runStep(label: string, { title, run }: Step, scene: Scene): Promise<boolean> {
  const start = performance.now();
  const failures: string[] = [];
  try {
    await scene.claude.load();
    await run(scene);
  } catch (error) {
    failures.push(describe(error));
  }
  // A step that worked still fails when there were errors on the way.
  const problems = await scene.driver.takeProblems().catch(() => []);
  failures.push(...problems.map((problem) => `Reported by the browser: ${problem}`));

  const isPassed = failures.length === 0;
  const time = `${Math.round(performance.now() - start)} ms`;
  if (!interrupted.aborted) {
    console.log(`${isPassed ? '✓' : '✗'} ${label.padEnd(12)}${title} (${time})`);
    if (!isPassed) console.log(failures.join('\n').replaceAll(/^/gm, '      '));
  }
  return isPassed;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.once(signal, () => {
    interruption.abort();
    console.log('Stopping the test browsers…');
    // The current step then fails, and the process ends once everything is closed.
    for (const cleanup of cleanups) void cleanup.disposeAsync();
  });
}

const start = performance.now();
const { positionals: chosen } = parseArgs({ allowPositionals: true });
const browsers = BROWSERS.filter((browser) => chosen.length === 0 || chosen.includes(browser));
const missing = missingBuilds();
if (missing.length > 0) {
  console.error(missing.map((problem) => `✗ ${problem}`).join('\n'));
  process.exitCode = 1;
} else {
  mkdirSync(PICTURES, { recursive: true });
  const outcomes = await Promise.all(browsers.map(testBrowser));
  if (!interrupted.aborted)
    console.log(`\nPictures: ${PICTURES}\nTime: ${((performance.now() - start) / 1000).toFixed(1)} s`);
  // Without any browser nothing was tested, which must not look like success.
  if (outcomes.includes('failed') || !outcomes.includes('passed')) process.exitCode = 1;
}
