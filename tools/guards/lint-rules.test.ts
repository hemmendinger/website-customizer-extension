import { posix } from 'node:path';
import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, test } from 'vitest';
import { ROOT } from '../lib/builds.ts';
import { EXAMPLES, HARMLESS } from './forbidden-examples.ts';

/**
 * Proves that the safety and layer rules in eslint.config.mjs really fire. A typo in a selector or a file
 * pattern would switch a rule off without any other sign.
 */

// Type-aware rules need files that exist, and loading the whole project would take most of the time.
const eslint = new ESLint({ cwd: ROOT, overrideConfig: tseslint.configs.disableTypeChecked });

/** The lines in which the rule finds an error, once for each error. A warning would not stop anyone. */
async function linesFound(rule: string, file: string, lines: string[]): Promise<string[]> {
  const [result] = await eslint.lintText(lines.join('\n'), { filePath: `src/${file}` });
  const errors = result?.messages.filter(({ ruleId, severity }) => ruleId === rule && severity === 2) ?? [];
  return errors.map(({ line }) => lines[line - 1] ?? '');
}

describe('safety', () => {
  const ALLOWED_IN_ACTUATOR = ['.click(', '.focus(', '.blur('];
  const ALLOWED_IN_OWN_PAGES = ['.focus(', '.blur(', '.value ='];
  // The network and running text as code, from `fetch(` on, are forbidden in tests too.
  const names = EXAMPLES.map(([name]) => name);
  const ALLOWED_IN_TESTS = names.slice(0, names.indexOf('fetch('));

  test.each<[file: string, allowed: string[]]>([
    ['core/runtime.ts', []],
    ['core/page-actions/menu-driver.ts', []],
    ['core/page-actions/actuator.ts', ALLOWED_IN_ACTUATOR],
    ['platform/storage.ts', []],
    ['sites/claude/adapter/page.ts', []],
    ['sites/claude/features/some-feature/feature.ts', []],
    ['sites/claude/options/section.ts', ALLOWED_IN_OWN_PAGES],
    ['ui/dom.ts', ALLOWED_IN_OWN_PAGES],
    ['entrypoints/popup/popup.ts', ALLOWED_IN_OWN_PAGES],
    ['entrypoints/options/main.ts', ALLOWED_IN_OWN_PAGES],
    ['entrypoints/claude.content/index.ts', []],
    ['core/runtime.test.ts', ALLOWED_IN_TESTS],
    ['core/fixtures/harness.ts', ALLOWED_IN_TESTS],
  ])('%s may only: %j', async (file, allowed) => {
    const lines = [...EXAMPLES.map(([, code]) => code), ...HARMLESS];
    const forbidden = EXAMPLES.filter(([name]) => !allowed.includes(name)).map(([, code]) => code);
    expect(await linesFound('no-restricted-syntax', file, lines)).toEqual(forbidden);
  });

  test.each([
    '// eslint-disable-next-line',
    '/* eslint-disable */',
    '/* eslint no-restricted-syntax: "off" */',
  ])('a comment does not switch a rule off: %s', async (comment) => {
    const lines = [comment, 'button.click();'];
    expect(await linesFound('no-restricted-syntax', 'core/runtime.ts', lines)).toEqual(['button.click();']);
  });
});

describe('layers', () => {
  const CORE = ['core/ports.ts', 'core/settings.ts'];
  const PAGE_CODE = [
    ...CORE,
    'core/dom/timing.ts',
    'core/page-actions/gesture.ts',
    'core/page-actions/page-problem.ts',
    'core/toolbar/toolbar.ts',
    'core/toolbar/toolbar.css?inline',
  ];
  const DRIVER = 'core/page-actions/menu-driver.ts';
  const ACTUATOR = 'core/page-actions/actuator.ts';
  const OWN_PAGE = [...CORE, 'platform/storage.ts', 'ui/dom.ts', 'sites/index.ts'];
  const WXT = 'wxt/utils/define-content-script';

  const filesOf = (site: string) => ({
    info: `sites/${site}/info.ts`,
    site: `sites/${site}/site.ts`,
    domain: `sites/${site}/domain/models.ts`,
    page: `sites/${site}/adapter/page.ts`,
    locators: `sites/${site}/adapter/locators.ts`,
    settings: `sites/${site}/features/some-feature/settings.ts`,
    feature: `sites/${site}/features/some-feature/feature.ts`,
    helper: `sites/${site}/features/command-runner.ts`,
    options: `sites/${site}/options/section.ts`,
  });
  const claude = filesOf('claude');
  const other = filesOf('other');

  /** A file for every row of the table, and all that it may import. */
  const MAY_IMPORT: Record<string, string[]> = {
    'core/runtime.ts': [...PAGE_CODE, DRIVER],
    'core/page-actions/gesture.ts': [...PAGE_CODE, DRIVER],
    'core/page-actions/menu-driver.ts': [...PAGE_CODE, ACTUATOR],
    'core/toolbar/buttons.ts': [...PAGE_CODE, DRIVER],
    'core/toolbar/toolbar.ts': [...PAGE_CODE, ACTUATOR],
    'platform/storage.ts': ['core/ports.ts', 'platform/storage.ts', WXT],
    'ui/dom.ts': [...CORE, 'ui/dom.ts'],
    'sites/index.ts': [...CORE, claude.info, other.info],
    [claude.info]: [...CORE, claude.settings],
    [claude.site]: [...CORE, claude.info, claude.page, claude.feature],
    [claude.domain]: [claude.domain],
    [claude.locators]: [...PAGE_CODE, DRIVER, claude.domain, claude.page, claude.locators],
    [claude.settings]: [...CORE, claude.domain],
    [claude.feature]: [
      ...PAGE_CODE,
      claude.domain,
      claude.page,
      claude.settings,
      claude.feature,
      claude.helper,
    ],
    [claude.options]: [...CORE, 'ui/dom.ts', claude.domain, claude.settings, claude.options],
    'entrypoints/popup/main.ts': [...OWN_PAGE, 'entrypoints/popup/main.ts'],
    'entrypoints/options/main.ts': [
      ...OWN_PAGE,
      'entrypoints/options/main.ts',
      claude.options,
      other.options,
    ],
    'entrypoints/claude.content/index.ts': [
      ...PAGE_CODE,
      'platform/storage.ts',
      claude.info,
      claude.site,
      other.info,
      other.site,
      WXT,
    ],
  };

  const NOBODY_MAY_IMPORT = [
    'core/fixtures/harness.ts',
    'ui/fixtures/find.ts',
    'entrypoints/claude.content/index.ts',
    'core/page-actions/not-in-the-table.ts',
    'sites/not-in-the-table.ts',
    'sites/claude/not-in-the-table.ts',
    'core/toolbar',
    'sites',
    'wxt',
    '@wxt-dev/storage',
    'vitest',
  ];

  const TARGETS = [
    ...new Set([...Object.values(MAY_IMPORT).flat(), ...Object.values(other), ...NOBODY_MAY_IMPORT]),
  ];
  const isPackage = (target: string): boolean => /^(@?wxt|vitest)/.test(target);

  /** `import` lines for all targets, as the file would have to write them. */
  const importLines = (file: string, targets: string[]): string[] =>
    targets.map((target) => {
      const path = posix.relative(posix.dirname(file), target);
      return `import '${isPackage(target) ? target : path.startsWith('.') ? path : `./${path}`}';`;
    });

  test.each(Object.entries(MAY_IMPORT))('%s may import only %j', async (file, allowed) => {
    const forbidden = TARGETS.filter((target) => !allowed.includes(target));
    expect(await linesFound('layers/imports', file, importLines(file, TARGETS))).toEqual(
      importLines(file, forbidden),
    );
  });

  test.each(['core/runtime.test.ts', 'sites/claude/fixtures/fake-claude.ts'])(
    '%s may import anything',
    async (file) => {
      expect(await linesFound('layers/imports', file, importLines(file, TARGETS))).toEqual([]);
    },
  );

  test('sees every kind of import', async () => {
    const lines = [
      "import '../info.ts';",
      "import { a } from '../info.ts';",
      "import type { B } from '../info.ts';",
      "export * from '../info.ts';",
      "export { c } from '../info.ts';",
      "export type { D } from '../info.ts';",
      "export type E = import('../info.ts').E;",
    ];
    expect(await linesFound('layers/imports', claude.domain, lines)).toEqual(lines);
  });
});
