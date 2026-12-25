import { dirname, join, posix, relative, resolve, sep } from 'node:path';
import type { Rule } from 'eslint';
import { ROOT } from '../lib/builds.ts';

/** For code that runs in a website's page. */
const PAGE_CODE = ['core/*.ts', 'core/{dom,toolbar}/*', 'core/page-actions/{gesture,page-problem}.ts'];
const MENU_DRIVER = 'core/page-actions/menu-driver.ts';
const ACTUATOR = 'core/page-actions/actuator.ts';

/** For the popup and the settings page. */
const OWN_PAGE = ['core/*.ts', 'platform/*.ts', 'ui/*.ts', 'sites/index.ts'];

/**
 * Who may import whom in `src`. Everything else is forbidden, packages included. The first row that fits a
 * file counts. `<site>` is the website the file belongs to, or any website if it belongs to none.
 *
 * The ideas behind it are in docs/ARCHITECTURE.md.
 */
export const LAYERS: [files: string, mayImport: string[]][] = [
  ['core/{page-actions/menu-driver,toolbar/toolbar}.ts', [...PAGE_CODE, ACTUATOR]],
  ['core/**', [...PAGE_CODE, MENU_DRIVER]],
  ['platform/*', ['platform/*.ts', 'core/ports.ts', 'wxt/**']],
  ['ui/*', ['ui/*.ts', 'core/*.ts']],
  ['sites/index.ts', ['core/*.ts', '<site>/info.ts']],
  ['<site>/info.ts', ['core/*.ts', '<site>/features/*/settings.ts']],
  [
    '<site>/site.ts',
    ['core/*.ts', '<site>/info.ts', '<site>/adapter/page.ts', '<site>/features/*/feature.ts'],
  ],
  ['<site>/domain/**', ['<site>/domain/**']],
  ['<site>/adapter/**', [...PAGE_CODE, MENU_DRIVER, '<site>/adapter/**', '<site>/domain/**']],
  ['<site>/features/*/settings.ts', ['core/*.ts', '<site>/domain/**']],
  ['<site>/features/**', [...PAGE_CODE, '<site>/features/**', '<site>/adapter/page.ts', '<site>/domain/**']],
  [
    '<site>/options/**',
    ['<site>/options/**', '<site>/features/*/settings.ts', '<site>/domain/**', 'core/*.ts', 'ui/*.ts'],
  ],
  ['entrypoints/popup/*', [...OWN_PAGE, 'entrypoints/popup/*.ts']],
  ['entrypoints/options/*', [...OWN_PAGE, 'entrypoints/options/*.ts', '<site>/options/**']],
  ['entrypoints/*.content/*', [...PAGE_CODE, 'platform/*.ts', '<site>/{info,site}.ts', 'wxt/**']],
];

/** For example `core/ports.ts`. */
function nameInSource(path: string): string {
  return relative(join(ROOT, 'src'), path).replaceAll(sep, '/');
}

/** The ESLint rule that looks up every import in the table. */
export const layerRule: Rule.RuleModule = {
  create(context) {
    const file = nameInSource(context.filename);
    const site = /^sites\/[^/]+(?=\/)/.exec(file)?.[0] ?? 'sites/*';
    const fits = (name: string, pattern: string): boolean =>
      posix.matchesGlob(name, pattern.replace('<site>', site));
    const mayImport = LAYERS.find(([files]) => fits(file, files))?.[1] ?? [];

    return {
      // What stands after `from`, in every kind of import and export.
      'Literal.source'(node: Rule.Node) {
        if (node.type !== 'Literal' || typeof node.value !== 'string') return;
        const target = node.value.startsWith('.')
          ? nameInSource(resolve(dirname(context.filename), node.value))
          : node.value;
        if (mayImport.some((pattern) => fits(target, pattern))) return;
        context.report({ node, message: `${file} may not import ${target}. See tools/guards/layers.ts.` });
      },
    };
  },
};
