import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { ROOT } from './builds.ts';

/**
 * The JavaScript files behind the commands in node_modules/.bin. On Windows those commands are .cmd files,
 * which need a shell. Starting Node ourselves works the same everywhere.
 */
const ENTRY_FILES = {
  check: 'tools/check.ts',
  eslint: 'node_modules/eslint/bin/eslint.js',
  guards: 'tools/guards/run.ts',
  prettier: 'node_modules/prettier/bin/prettier.cjs',
  smoke: 'tools/smoke/run.ts',
  tsc: 'node_modules/typescript/bin/tsc',
  vitest: 'node_modules/vitest/vitest.mjs',
  wxt: 'node_modules/wxt/bin/wxt.mjs',
} as const;

export type NodeTool = keyof typeof ENTRY_FILES;

export interface ToolResult {
  ok: boolean;
  /** Empty when the output went straight to the terminal. */
  output: string;
}

export function runTool(
  tool: NodeTool,
  args: string[],
  { showOutput = false }: { showOutput?: boolean } = {},
): Promise<ToolResult> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(ROOT, ENTRY_FILES[tool]), ...args], {
      cwd: ROOT,
      stdio: showOutput ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    });
    const chunks: Buffer[] = [];
    child.stdout?.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stderr?.on('data', (chunk: Buffer) => chunks.push(chunk));
    const finish = (ok: boolean): void =>
      resolve({ ok, output: Buffer.concat(chunks).toString('utf8').trim() });
    child.on('error', (error) => {
      chunks.push(Buffer.from(String(error)));
      finish(false);
    });
    child.on('close', (code) => finish(code === 0));
  });
}
