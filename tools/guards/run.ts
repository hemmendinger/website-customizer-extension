import { parseArgs } from 'node:util';
import { BROWSERS, missingBuilds } from '../lib/builds.ts';
import { runTool } from '../lib/node-tools.ts';
import { checkBundles } from './bundle-guard.ts';
import { checkManifests } from './manifest-guard.ts';

const { values } = parseArgs({ options: { update: { type: 'boolean', default: false } } });

if (values.update) {
  // What is approved has to be the code as it is now, not an old build.
  for (const browser of BROWSERS) {
    const { ok } = await runTool('wxt', ['build', '-b', browser], { showOutput: true });
    if (!ok) throw new Error(`The ${browser} build failed. Nothing was accepted.`);
  }
}

const missing = missingBuilds();
const problems =
  missing.length > 0
    ? missing
    : [...(await checkManifests(values.update)), ...(await checkBundles(values.update))];

if (problems.length === 0) {
  console.log('The builds do what the snapshots in tools/guards allow, and nothing else.');
} else {
  console.error(problems.map((problem) => `✗ ${problem}`).join('\n\n'));
  if (!values.update && missing.length === 0) {
    console.error(
      '\nIf this is what you want: npm run guards -- --update builds again and accepts it. Then review the changes in git.',
    );
  }
  process.exitCode = 1;
}
