import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer as createHttpServer, type Server } from 'node:http';
import { createServer as createHttpsServer, type Server as HttpsServer } from 'node:https';
import { type AddressInfo, connect } from 'node:net';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import typescript from 'typescript';
import { ROOT } from '../lib/builds.ts';
import { findProgram } from './programs.ts';

/**
 * The imitation of claude.ai under its real address. The browser is given a proxy that leads `claude.ai` to a
 * server on this computer. It refuses every other address, so nothing can leave the computer through it.
 */
export interface Site extends AsyncDisposable {
  readonly proxyPort: number;
  /** Addresses that something in the browser asked for and did not get. */
  readonly refused: ReadonlySet<string>;
}

/** An account page, where the toolbar does not belong. */
export const PAGE_THAT_NEVER_COMES = '/settings/slow';
const PAGE = '/tools/smoke/page/index.html';
const FILES = [
  PAGE,
  '/tools/smoke/page/style.css',
  '/tools/smoke/page/main.ts',
  '/src/sites/claude/fixtures/fake-claude.ts',
];
const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ts': 'text/javascript; charset=utf-8',
};
/** Strict, because the toolbar's styles have to work on a page that allows no inline styles. */
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'";

/** `folder` is for the certificate. */
export async function openSite(folder: string): Promise<Site> {
  const refused = new Set<string>();
  const server = createHttpsServer(await createCertificate(folder), (request, response) => {
    // The browser goes on waiting until somebody stops it.
    if (request.url === PAGE_THAT_NEVER_COMES) return;
    // Any address on claude.ai shows the same page, as on the real one.
    const file = FILES.find((name) => name === request.url) ?? PAGE;
    const source = readFileSync(join(ROOT, file), 'utf8');
    response.setHeader('Content-Type', TYPES[extname(file)] ?? '');
    response.setHeader('Content-Security-Policy', POLICY);
    response.end(file.endsWith('.ts') ? toJavaScript(source) : source);
  });
  const sitePort = await listen(server);

  const proxy = createHttpServer((request, response) => {
    // Unencrypted requests come here. claude.ai needs none.
    refused.add(request.url ?? '');
    response.writeHead(403).end();
  });
  proxy.on('connect', ({ url = '' }, browser, firstBytes) => {
    browser.on('error', () => browser.destroy());
    if (url !== 'claude.ai:443') {
      refused.add(url);
      browser.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    const site = connect(sitePort, '127.0.0.1');
    site.on('error', () => browser.destroy());
    browser.on('close', () => site.destroy());
    browser.write('HTTP/1.1 200 Connection established\r\n\r\n');
    site.write(firstBytes);
    browser.pipe(site).pipe(browser);
  });
  const proxyPort = await listen(proxy);

  return {
    proxyPort,
    refused,
    [Symbol.asyncDispose]() {
      for (const each of [proxy, server]) {
        each.close();
        each.closeAllConnections();
      }
      return Promise.resolve();
    },
  };
}

function toJavaScript(source: string): string {
  const { ModuleKind, ScriptTarget, transpileModule } = typescript;
  const compilerOptions = { target: ScriptTarget.ESNext, module: ModuleKind.ESNext };
  return transpileModule(source, { compilerOptions }).outputText;
}

function listen(server: Server | HttpsServer): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    // The servers do not keep the test running when everything else has ended.
    server.unref();
    // This computer only, on any free port.
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
  });
}

/** Self-signed, made for this run and deleted with the folder. Only the test browsers accept it. */
async function createCertificate(folder: string): Promise<{ key: Buffer; cert: Buffer }> {
  const [key, cert] = [join(folder, 'key.pem'), join(folder, 'certificate.pem')];
  await promisify(execFile)(findProgram('openssl'), [
    ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2'],
    ...['-subj', '/CN=claude.ai', '-addext', 'subjectAltName=DNS:claude.ai'],
    ...['-keyout', key, '-out', cert],
  ]);
  return { key: readFileSync(key), cert: readFileSync(cert) };
}
