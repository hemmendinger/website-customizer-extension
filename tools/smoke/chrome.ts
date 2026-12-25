import { spawn } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import { Connection, type Event, type Params } from './connection.ts';
import { asJson, type Action, type Driver, type NewPage, type Page, type Start, until } from './driver.ts';
import { closeBrowser, endProcess } from './programs.ts';

/** Chrome over the DevTools protocol: https://chromedevtools.github.io/devtools-protocol/ */

const FLAGS = [
  '--headless',
  // Chrome lets only a debugger on a pipe load an unpacked extension.
  '--remote-debugging-pipe',
  '--enable-unsafe-extension-debugging',
  '--ignore-certificate-errors',
  // Looks up no names, also where Chrome would go past the proxy.
  '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
  '--proxy-bypass-list=<-loopback>',
  // No traffic of its own.
  '--disable-background-networking',
  '--disable-client-side-phishing-detection',
  '--disable-component-extensions-with-background-pages',
  '--disable-component-update',
  '--disable-default-apps',
  '--disable-domain-reliability',
  '--disable-quic',
  '--disable-sync',
  `--disable-features=${[
    'AimEnabled',
    'MediaRouter',
    'NetworkTimeServiceQuerying',
    'OptimizationHints',
    'SafeBrowsingHashPrefixRealTimeLookups',
  ].join()}`,
  '--no-default-browser-check',
  '--no-first-run',
  '--no-pings',
];

const MODIFIERS: Readonly<Record<string, number>> = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };

export function startChrome({ program, extension, profile, proxyPort, cleanup }: Start): Driver {
  const child = spawn(
    program,
    [...FLAGS, `--proxy-server=http://127.0.0.1:${proxyPort}`, `--user-data-dir=${profile}`, 'about:blank'],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  );
  cleanup.defer(() => endProcess(child));
  const [, , , toChrome, fromChrome] = child.stdio as [null, null, null, Writable, Readable];
  const problems: string[] = [];
  const connection = new Connection(
    (text) => toChrome.write(`${text}\0`),
    (event) => {
      const problem = describeProblem(event);
      if (problem !== null) problems.push(problem);
    },
  );
  cleanup.defer(() => closeBrowser(child, () => connection.call('Browser.close')));
  const onEnd = () => connection.end(new Error('Chrome has ended.'));
  child.once('error', onEnd).once('exit', onEnd);
  toChrome.on('error', onEnd);

  let unfinished = '';
  fromChrome.setEncoding('utf8').on('data', (chunk: string) => {
    const messages = (unfinished + chunk).split('\0');
    unfinished = messages.pop() ?? '';
    for (const message of messages) connection.receive(message);
  });

  return {
    takeProblems: () => Promise.resolve(problems.splice(0)),
    async loadExtension() {
      const { id } = (await connection.call('Extensions.loadUnpacked', { path: extension })) as {
        id: string;
      };
      return `chrome-extension://${id}`;
    },
    newPage: (options) => openPage(connection, options),
  };
}

async function openPage(
  connection: Connection,
  { width, height, isInBackground = false }: NewPage,
): Promise<Page> {
  const target = (await connection.call('Target.createTarget', {
    url: 'about:blank',
    background: isInBackground,
  })) as { targetId: string };
  const session = (await connection.call('Target.attachToTarget', { ...target, flatten: true })) as {
    sessionId: string;
  };
  const call = (method: string, params?: Params) => connection.call(method, params, session);
  // Before anything is loaded, so that no error is missed.
  await Promise.all([
    call('Runtime.enable'),
    call('Log.enable'),
    call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }),
  ]);

  const evaluate = async (expression: string) => {
    const { result, exceptionDetails } = (await call('Runtime.evaluate', {
      expression: asJson(expression),
      awaitPromise: true,
      returnByValue: true,
    })) as { result: { value: string }; exceptionDetails?: ExceptionDetails };
    if (exceptionDetails !== undefined) throw new Error(describeException(exceptionDetails));
    return JSON.parse(result.value) as unknown;
  };

  let modifiers = 0;
  const send = (action: Action) => {
    if ('x' in action) {
      const mouse = { x: action.x, y: action.y, modifiers, button: 'left', clickCount: 1 };
      const down = [
        { ...mouse, type: 'mouseMoved', button: 'none' },
        { ...mouse, type: 'mousePressed' },
      ];
      const up = [{ ...mouse, type: 'mouseReleased' }];
      const events = { click: [...down, ...up], 'mouse down': down, 'mouse up': up }[action.type];
      return events.map((event) => call('Input.dispatchMouseEvent', event));
    }
    const { key, code, keyCode, text } = action.key;
    const isPress = action.type === 'press';
    const modifier = MODIFIERS[key] ?? 0;
    modifiers = isPress ? modifiers | modifier : modifiers & ~modifier;
    const event = { key, code, modifiers, windowsVirtualKeyCode: keyCode };
    if (!isPress) return [call('Input.dispatchKeyEvent', { ...event, type: 'keyUp' })];
    return [
      call('Input.dispatchKeyEvent', {
        ...event,
        ...(text === undefined ? { type: 'rawKeyDown' } : { type: 'keyDown', text }),
      }),
    ];
  };

  return {
    evaluate,
    async load(url) {
      const { errorText } = (await call('Page.navigate', { url })) as { errorText?: string };
      if (errorText !== undefined) throw new Error(`${url} did not load: ${errorText}`);
      await until(
        `${url} has loaded`,
        () => evaluate('document.readyState'),
        (readyState) => readyState === 'complete',
      );
    },
    async input(actions) {
      // Waiting for each answer would leave gaps between the actions.
      await Promise.all(actions.flatMap(send));
    },
    async setColors(scheme) {
      await call('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: scheme }],
      });
    },
    async screenshot() {
      const { data } = (await call('Page.captureScreenshot')) as { data: string };
      return Buffer.from(data, 'base64');
    },
    async bringToFront() {
      await call('Page.bringToFront');
    },
    async [Symbol.asyncDispose]() {
      await connection.call('Target.closeTarget', target);
    },
  };
}

interface ExceptionDetails {
  readonly text: string;
  readonly url?: string;
  readonly exception?: { readonly description?: string };
}

function describeException({ text, exception }: ExceptionDetails): string {
  return `${text} ${exception?.description ?? ''}`.trim();
}

/** Events of all tabs come here, from the page's own scripts as well as from content scripts. */
function describeProblem({ method, params }: Event): string | null {
  if (method === 'Runtime.exceptionThrown') {
    const { exceptionDetails } = params as { exceptionDetails: ExceptionDetails };
    return `${describeException(exceptionDetails)} (${exceptionDetails.url ?? 'no address'})`;
  }
  if (method === 'Runtime.consoleAPICalled') {
    const { type, args } = params as {
      type: string;
      args: readonly { readonly value?: unknown; readonly description?: string }[];
    };
    if (!['error', 'warning', 'assert'].includes(type)) return null;
    return `console.${type}: ${args.map(({ value, description }) => description ?? String(value)).join(' ')}`;
  }
  if (method === 'Log.entryAdded') {
    const { entry } = params as { entry: { level: string; text: string; url?: string } };
    if (!['error', 'warning'].includes(entry.level)) return null;
    return `${entry.level}: ${entry.text} (${entry.url ?? 'no address'})`;
  }
  return null;
}
