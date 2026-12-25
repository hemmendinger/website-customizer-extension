// @ts-check
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

/**
 * Two kinds of rules matter most here, and `tools/guards/lint-rules.test.ts` proves that each one fires:
 *
 * 1. Safety: only `src/core/page-actions/actuator.ts` may act on a page, and nothing may use the network.
 * 2. Layers: who may import whom. The picture is in docs/ARCHITECTURE.md.
 *
 * When several blocks below set the same rule for a file, the last one replaces the others completely.
 * So each block is written out in full, from the lists at the top.
 */

/** @param {string} name @param {string} message */
const forbidCall = (name, message) => ({
  selector: `CallExpression[callee.property.name='${name}']`,
  message,
});

/** What the actuator is there for. */
const CLICK = forbidCall('click', 'Only core/page-actions/actuator.ts may click.');
const MOVE_FOCUS = [
  forbidCall('focus', 'Only core/page-actions/actuator.ts may move the focus.'),
  forbidCall('blur', 'Only core/page-actions/actuator.ts may move the focus.'),
];

/** What nobody may do. */
const NEVER = [
  forbidCall('dispatchEvent', 'Nothing may send made-up events to a page.'),
  forbidCall('submit', 'Nothing may submit a form.'),
  forbidCall('requestSubmit', 'Nothing may submit a form.'),
  forbidCall('execCommand', 'Nothing may edit page text.'),
  forbidCall('postMessage', 'Nothing may send messages to a page.'),
  forbidCall('sendBeacon', 'The extension never uses the network.'),
  forbidCall('insertAdjacentHTML', 'Build elements with createElement.'),
  forbidCall('write', 'Build elements with createElement.'),
  {
    selector: 'AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/]',
    message: 'Build elements with createElement.',
  },
  {
    selector: 'ImportExpression',
    message: 'Import at the top of the file, where the layer rules can see it.',
  },
];

/** For page code. Our own pages may of course fill in their form fields and move the focus. */
const FIELD_WRITES = [
  {
    selector: "AssignmentExpression[left.property.name='value'][left.object.type!='ThisExpression']",
    message: 'Nothing may change what is in a field of a page.',
  },
];

const NETWORK = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport'].map((name) => ({
  name,
  message: 'The extension never uses the network.',
}));

/** @param {string} regex @param {string} message */
const forbidImport = (regex, message) => ({ regex, message });

const EXTENSION_API = forbidImport('^(wxt|@wxt-dev)(/|$)', 'Only src/platform and src/entrypoints use WXT.');
const PLATFORM = forbidImport('/platform(/|$)', 'Use a port from core/ports.ts; the entrypoints plug it in.');
const SITES = forbidImport('/sites(/|$)', 'Shared code knows no website.');
const OWN_PAGES = forbidImport('/ui(/|$)', 'src/ui is for the popup and the settings page.');
const PAGE_CODE = forbidImport('/(adapter|page-actions|dom|toolbar)/', 'Our own pages contain no page code.');
const FEATURE_CODE = forbidImport('/feature\\.ts$', 'Our own pages use a feature’s settings.ts.');
const ACTUATOR = forbidImport('/actuator\\.ts$', 'Only the menu driver and the toolbar use the actuator.');
const LOCATORS = forbidImport('/adapter/(?!page\\.ts$)', 'Features use the adapter through adapter/page.ts.');
const DRIVER = forbidImport('/menu-driver\\.ts$', 'Features act on the page through their site’s adapter.');
const SITE_OPTIONS = forbidImport('/options/', 'Page code does not know the settings page.');
const FEATURES = forbidImport('/features/', 'The adapter does not know what it is used for.');
const OUTSIDE = forbidImport('^(?!\\./[^.])', 'domain is pure logic: it only imports from its own folder.');

/** @type {[files: string, forbidden: ReturnType<typeof forbidImport>[]][]} */
const LAYERS = [
  ['src/core/**/*.ts', [EXTENSION_API, PLATFORM, SITES, OWN_PAGES, ACTUATOR]],
  ['src/core/{page-actions/menu-driver,toolbar/toolbar}.ts', [EXTENSION_API, PLATFORM, SITES, OWN_PAGES]],
  ['src/platform/**/*.ts', [SITES, OWN_PAGES, PAGE_CODE]],
  ['src/ui/**/*.ts', [EXTENSION_API, PLATFORM, SITES, PAGE_CODE]],
  ['src/sites/**/*.ts', [EXTENSION_API, PLATFORM, OWN_PAGES, ACTUATOR]],
  ['src/sites/*/domain/**/*.ts', [OUTSIDE]],
  ['src/sites/*/adapter/**/*.ts', [EXTENSION_API, PLATFORM, OWN_PAGES, ACTUATOR, FEATURES, SITE_OPTIONS]],
  [
    'src/sites/*/features/**/*.ts',
    [EXTENSION_API, PLATFORM, OWN_PAGES, ACTUATOR, DRIVER, LOCATORS, SITE_OPTIONS],
  ],
  ['src/sites/*/options/**/*.ts', [EXTENSION_API, PLATFORM, PAGE_CODE, FEATURE_CODE]],
  ['src/entrypoints/{options,popup}/**/*.ts', [EXTENSION_API, PAGE_CODE, FEATURE_CODE]],
];

export default defineConfig(
  globalIgnores(['.output/', '.wxt/', 'release/', 'node_modules/']),

  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    linterOptions: {
      // Rules cannot be switched off from inside a file.
      noInlineConfig: true,
    },
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.mjs'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      eqeqeq: 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
    },
  },

  // ── Safety ────────────────────────────────────────────────────────────────────────────────────────────
  {
    files: ['src/**/*.ts'],
    languageOptions: { globals: { window: 'readonly', self: 'readonly' } },
    rules: {
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-globals': [
        'error',
        { globals: NETWORK, checkGlobalObject: true, globalObjects: ['window', 'self'] },
      ],
      'no-restricted-syntax': ['error', CLICK, ...MOVE_FOCUS, ...NEVER, ...FIELD_WRITES],
    },
  },
  {
    files: ['src/{ui,entrypoints/options,entrypoints/popup,sites/*/options}/**/*.ts'],
    rules: { 'no-restricted-syntax': ['error', CLICK, ...NEVER] },
  },
  {
    files: ['src/core/page-actions/actuator.ts'],
    rules: { 'no-restricted-syntax': ['error', ...NEVER, ...FIELD_WRITES] },
  },

  // ── Layers ────────────────────────────────────────────────────────────────────────────────────────────
  ...LAYERS.map(([files, patterns]) => ({
    files: [files],
    rules: { 'no-restricted-imports': /** @type {const} */ (['error', { patterns }]) },
  })),

  // ── Tests, fixtures and tools ─────────────────────────────────────────────────────────────────────────
  {
    files: ['src/**/*.test.ts', 'src/**/fixtures/**/*.ts'],
    rules: {
      // They play the user and the website, so they do what the extension may not.
      'no-restricted-syntax': 'off',
      'no-restricted-imports': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    files: ['tools/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
