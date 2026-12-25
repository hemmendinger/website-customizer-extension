import { parseArgs } from 'node:util';
import { missingBuilds } from '../lib/builds.ts';
import { checkBundles } from './bundle-guard.ts';
import { checkManifests } from './manifest-guard.ts';

const { values } = parseArgs({ options: { update: { type: 'boolean', default: false } } });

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
    console.error('\nIf this is what you want: npm run guards -- --update, then review the changes in git.');
  }
  process.exitCode = 1;
}
