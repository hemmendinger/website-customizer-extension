import { type ChildProcess, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { readJson } from '../lib/json.ts';
import { Connection, type Event } from './connection.ts';
import { asJson, type Action, type Driver, type NewPage, type Page, type Start, until } from './driver.ts';
import { assertNoUpdateIsWaiting, closeBrowser, endProcess } from './programs.ts';

/** Firefox over WebDriver BiDi: https://w3c.github.io/webdriver-bidi/ */

/** Firefox itself switches off much more as soon as it is started for remote control. */
const PREFERENCES = {
  'network.proxy.type': 1,
  'network.proxy.http': '127.0.0.1',
  'network.proxy.ssl': '127.0.0.1',
  'network.proxy.no_proxies_on': '',
  // Never past the proxy: no secure DNS, no lookups or connections made in advance, no HTTP/3.
  'network.trr.mode': 5,
  'network.dns.disablePrefetch': true,
  'network.http.speculative-parallel-limit': 0,
  'network.http.http3.enable': false,
  // claude.ai is on built-in lists of sites whose certificate may not be replaced.
  'network.stricttransportsecurity.preloadlist': false,
  'security.cert_pinning.enforcement_level': 0,
  'security.OCSP.enabled': 0,
  // No traffic of its own.
  'app.normandy.enabled': false,
  'media.gmp-manager.updateEnabled': false,
  'toolkit.telemetry.enabled': false,
  'browser.startup.page': 0,
  // The imitation has no icon, and its policy would turn the request for one into an error.
  'browser.chrome.site_icons': false,
};

const ENVIRONMENT = {
  // Firefox ends itself rather than connect to another computer. Its connection to the proxy is a local one.
  MOZ_DISABLE_NONLOCAL_CONNECTIONS: '1',
  // Needed to open extension pages. It holds for this one Firefox with its empty profile only.
  MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1',
};

export async function startFirefox(start: Start): Promise<Driver> {
  const { program, extension, profile, cleanup } = start;
  assertNoUpdateIsWaiting(program);
  const pagesId = randomUUID();
  writePreferences(start, pagesId);
  const child = spawn(
    program,
    // On Windows, firefox.exe starts the real browser. This way it stays until that ends, and takes it along.
    ['--headless', '--wait-for-browser', '--no-remote', '--profile', profile, '--remote-debugging-port', '0'],
    { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, ...ENVIRONMENT } },
  );
  cleanup.defer(() => endProcess(child));

  const socket = new WebSocket(`${await findAddress(child)}/session`);
  const problems: string[] = [];
  const connection = new Connection(
    (text) => socket.send(text),
    (event) => {
      const problem = describeProblem(event);
      if (problem !== null) problems.push(problem);
    },
  );
  socket.addEventListener('message', ({ data }) => connection.receive(String(data)));
  socket.addEventListener('close', () => connection.end(new Error('Firefox has ended.')));
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve);
    socket.addEventListener('error', () => reject(new Error('Firefox did not accept the connection.')));
  });
  cleanup.defer(() => closeBrowser(child, () => connection.call('browser.close')));

  await connection.call('session.new', { capabilities: { alwaysMatch: { acceptInsecureCerts: true } } });
  await connection.call('session.subscribe', { events: ['log.entryAdded'] });
  // Until its first tab is ready, Firefox cannot open another one.
  await until(
    'the first tab is ready',
    () => hasReadyTab(connection),
    (isReady) => isReady,
  );

  const address = `moz-extension://${pagesId}`;
  return {
    async takeProblems() {
      return [...problems.splice(0), ...(await takeExtensionPageErrors(connection, address))];
    },
    async loadExtension() {
      await connection.call('webExtension.install', { extensionData: { type: 'path', path: extension } });
      return address;
    },
    newPage: (options) => openPage(connection, options),
  };
}

function writePreferences({ extension, profile, proxyPort }: Start, pagesId: string): void {
  const { browser_specific_settings } = readJson(join(extension, 'manifest.json')) as {
    browser_specific_settings: { gecko: { id: string } };
  };
  const preferences = {
    ...PREFERENCES,
    'network.proxy.http_port': proxyPort,
    'network.proxy.ssl_port': proxyPort,
    // Decides the address of the extension's pages, which Firefox would otherwise choose at random.
    'extensions.webextensions.uuids': JSON.stringify({ [browser_specific_settings.gecko.id]: pagesId }),
  };
  mkdirSync(profile);
  writeFileSync(
    join(profile, 'user.js'),
    Object.entries(preferences)
      .map(([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});\n`)
      .join(''),
  );
}

/** Firefox writes the address for the remote control to its error output. */
function findAddress(child: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    if (child.stderr === null) throw new Error('Firefox has no error output.');
    createInterface(child.stderr).on('line', (line) => {
      const address = /WebDriver BiDi listening on (ws:\S+)/.exec(line)?.[1];
      if (address !== undefined) resolve(address);
    });
    child.once('error', reject);
    child.once('exit', () => reject(new Error('Firefox ended before it could be used.')));
  });
}

interface Tree {
  readonly contexts: readonly { readonly context: string }[];
}

async function hasReadyTab(connection: Connection): Promise<boolean> {
  const { contexts } = (await connection.call('browsingContext.getTree')) as Tree;
  if (contexts[0] === undefined) return false;
  return evaluate(connection, contexts[0], 'true').then(
    () => true,
    () => false,
  );
}

/**
 * Firefox sends no events about extension pages, but its own console has the errors that nobody caught.
 * What such a page writes with `console.error` cannot be seen.
 */
async function takeExtensionPageErrors(connection: Connection, address: string): Promise<string[]> {
  const { contexts } = (await connection.call('browsingContext.getTree', { 'moz:scope': 'chrome' })) as Tree;
  if (contexts[0] === undefined) return [];
  const errors = await evaluate(
    connection,
    contexts[0],
    `(() => {
      const messages = Services.console.getMessageArray();
      Services.console.reset();
      return messages
        .filter((message) => message instanceof Ci.nsIScriptError)
        .filter(({ flags }) => (flags & Ci.nsIScriptError.warningFlag) === 0)
        .filter(({ sourceName }) => sourceName.startsWith('${address}'))
        // There are events about these.
        .filter(({ sourceName }) => !sourceName.includes('/content-scripts/'))
        .map(String);
    })()`,
  );
  return errors as string[];
}

async function evaluate(
  connection: Connection,
  target: { readonly context: string },
  expression: string,
): Promise<unknown> {
  const { result, exceptionDetails } = (await connection.call('script.evaluate', {
    target,
    expression: asJson(expression),
    awaitPromise: true,
  })) as { result: { value: string }; exceptionDetails?: { text: string } };
  if (exceptionDetails !== undefined) throw new Error(exceptionDetails.text);
  return JSON.parse(result.value);
}

async function openPage(
  connection: Connection,
  { width, height, isInBackground = false }: NewPage,
): Promise<Page> {
  const target = (await connection.call('browsingContext.create', {
    type: 'tab',
    background: isInBackground,
  })) as { context: string };
  await connection.call('browsingContext.setViewport', { ...target, viewport: { width, height } });

  return {
    async load(url) {
      // Firefox remembers what is held down, also from a step that has failed.
      await connection.call('input.releaseActions', target);
      await connection.call('browsingContext.navigate', { ...target, url, wait: 'complete' });
    },
    evaluate: (expression) => evaluate(connection, target, expression),
    async input(actions) {
      const steps = actions.flatMap(inputSteps);
      await connection.call('input.performActions', {
        ...target,
        actions: [
          {
            type: 'pointer',
            id: 'mouse',
            actions: steps.map(({ mouse }) => mouse ?? { type: 'pause' }),
          },
          { type: 'key', id: 'keyboard', actions: steps.map(({ key }) => key ?? { type: 'pause' }) },
        ],
      });
    },
    async setColors(scheme) {
      // For all tabs, because Firefox refuses to do it for an extension page alone.
      await connection.call('emulation.setMediaFeaturesOverride', {
        features: { 'prefers-color-scheme': scheme },
      });
    },
    async screenshot() {
      const { data } = (await connection.call('browsingContext.captureScreenshot', target)) as {
        data: string;
      };
      return Buffer.from(data, 'base64');
    },
    async bringToFront() {
      await connection.call('browsingContext.activate', target);
    },
    async [Symbol.asyncDispose]() {
      await connection.call('browsingContext.close', target);
    },
  };
}

/** Mouse and keyboard move forward together: while one does something, the other pauses. */
function inputSteps(action: Action): { readonly mouse?: object; readonly key?: object }[] {
  if ('x' in action) {
    const down = [
      { mouse: { type: 'pointerMove', x: action.x, y: action.y } },
      { mouse: { type: 'pointerDown', button: 0 } },
    ];
    const up = [{ mouse: { type: 'pointerUp', button: 0 } }];
    return { click: [...down, ...up], 'mouse down': down, 'mouse up': up }[action.type];
  }
  return [{ key: { type: action.type === 'press' ? 'keyDown' : 'keyUp', value: action.key.webdriver } }];
}

/** Events of all tabs come here, from the page's own scripts as well as from content scripts. */
function describeProblem({ method, params }: Event): string | null {
  if (method !== 'log.entryAdded') return null;
  const { level, text, stackTrace } = params as {
    level: string;
    text: string | null;
    stackTrace?: { callFrames: { url: string }[] };
  };
  if (level !== 'error' && level !== 'warn') return null;
  return `${level}: ${text ?? ''} (${stackTrace?.callFrames[0]?.url ?? 'no address'})`;
}
