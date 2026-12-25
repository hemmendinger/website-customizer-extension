import { runTool, type NodeTool } from './lib/node-tools.ts';

/** `npm run check`: the one command that says whether the code is fine. */

interface Step {
  name: string;
  tool: NodeTool;
  args: string[];
}

/** Steps in one group run at the same time; the groups run one after the other. */
const GROUPS: Step[][] = [
  // Writes .wxt/tsconfig.json, which the type checks and the type-aware lint rules build on.
  [{ name: 'wxt prepare', tool: 'wxt', args: ['prepare'] }],
  [
    { name: 'format', tool: 'prettier', args: ['--check', '.'] },
    { name: 'lint', tool: 'eslint', args: ['.'] },
    { name: 'types', tool: 'tsc', args: ['--noEmit'] },
    { name: 'types: domain', tool: 'tsc', args: ['--noEmit', '-p', 'tsconfig.domain.json'] },
    { name: 'types: tools', tool: 'tsc', args: ['--noEmit', '-p', 'tools/tsconfig.json'] },
    { name: 'tests', tool: 'vitest', args: ['run'] },
  ],
  // Not at the same time: both builds write to .wxt.
  [{ name: 'build: chrome', tool: 'wxt', args: ['build', '-b', 'chrome'] }],
  [{ name: 'build: firefox', tool: 'wxt', args: ['build', '-b', 'firefox'] }],
  [{ name: 'guards', tool: 'guards', args: [] }],
];

const seconds = (since: number): string => `${((performance.now() - since) / 1000).toFixed(1)} s`;

const failures: { name: string; output: string }[] = [];

async function run({ name, tool, args }: Step): Promise<void> {
  const start = performance.now();
  const { ok, output } = await runTool(tool, args);
  console.log(`${ok ? '✓' : '✗'} ${name.padEnd(16)} ${seconds(start).padStart(7)}`);
  if (!ok) failures.push({ name, output });
}

const start = performance.now();
for (const group of GROUPS) await Promise.all(group.map(run));

for (const { name, output } of failures) console.log(`\n── ${name} ──\n${output}`);

if (failures.length === 0) {
  console.log(`\nEverything is fine (${seconds(start)}).`);
} else {
  console.log(`\nFailed: ${failures.map(({ name }) => name).join(', ')} (${seconds(start)}).`);
  process.exitCode = 1;
}
