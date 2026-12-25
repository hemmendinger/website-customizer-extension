// @ts-check
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';
import { FORBIDDEN, PAGE_ACTIONS } from './tools/guards/forbidden.ts';
import { layerRule } from './tools/guards/layers.ts';

/**
 * Two kinds of rules matter most here, and `tools/guards/lint-rules.test.ts` proves that each one fires:
 *
 * 1. Safety: only `src/core/page-actions/actuator.ts` may act on a page, and nothing may use the network.
 *    The list is in `tools/guards/forbidden.ts`.
 * 2. Layers: who may import whom. The table is in `tools/guards/layers.ts`.
 */

/**
 * The value for `no-restricted-syntax`. The last block below that fits a file replaces the others.
 *
 * @param {string[]} allowed names from the list
 * @returns {['error', ...{ selector: string, message: string }[]]}
 */
const forbidAllBut = (...allowed) => [
  'error',
  ...FORBIDDEN.filter(({ name }) => !allowed.includes(name)).map(({ selector, message }) => ({
    selector,
    message,
  })),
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

  // ── Safety and layers ─────────────────────────────────────────────────────────────────────────────────
  {
    files: ['src/**/*.ts'],
    plugins: { layers: { rules: { imports: layerRule } } },
    rules: { 'layers/imports': 'error', 'no-restricted-syntax': forbidAllBut() },
  },
  {
    // Our own pages may of course fill in their form fields and move the focus.
    files: ['src/{ui,entrypoints/options,entrypoints/popup,sites/*/options}/**/*.ts'],
    rules: { 'no-restricted-syntax': forbidAllBut('.focus(', '.blur(', '.value =') },
  },
  {
    files: ['src/core/page-actions/actuator.ts'],
    rules: { 'no-restricted-syntax': forbidAllBut('.click(', '.focus(', '.blur(') },
  },
  {
    // Tests and fixtures play the user and the website.
    files: ['src/**/*.test.ts', 'src/**/fixtures/**/*.ts'],
    rules: {
      'layers/imports': 'off',
      'no-restricted-syntax': forbidAllBut(...PAGE_ACTIONS.map(({ name }) => name)),
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },

  // ── Tools ─────────────────────────────────────────────────────────────────────────────────────────────
  {
    files: ['tools/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
