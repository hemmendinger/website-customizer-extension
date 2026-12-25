import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, test } from 'vitest';
import { ROOT } from '../lib/builds.ts';

/**
 * Proves that the safety and layer rules in eslint.config.mjs really fire. A typo in a selector or a file
 * pattern would switch a rule off without any other sign.
 */

// Type-aware rules need files that exist, and loading the whole project would take most of the time.
const eslint = new ESLint({ cwd: ROOT, overrideConfig: tseslint.configs.disableTypeChecked });

async function brokenRules(filePath: string, code: string): Promise<(string | null)[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return result?.messages.map(({ ruleId }) => ruleId) ?? ['not linted'];
}

const CORE = 'src/core/some-module.ts';
const ACTUATOR = 'src/core/page-actions/actuator.ts';

const CLICK_AND_FOCUS = ['button.click();', 'button?.click();', 'field.focus();', 'field.blur();'];

const NEVER_ALLOWED = [
  ['button.dispatchEvent(new Event("click"));', 'no-restricted-syntax'],
  ['form.submit();', 'no-restricted-syntax'],
  ['form.requestSubmit();', 'no-restricted-syntax'],
  ['document.execCommand("insertText", false, "x");', 'no-restricted-syntax'],
  ['node.insertAdjacentHTML("beforeend", "x");', 'no-restricted-syntax'],
  ['node.innerHTML = "x";', 'no-restricted-syntax'],
  ['node.outerHTML = "x";', 'no-restricted-syntax'],
  ['field.value = "x";', 'no-restricted-syntax'],
  ['document.write("x");', 'no-restricted-syntax'],
  ['window.postMessage("x");', 'no-restricted-syntax'],
  ['void import("../sites/index.ts");', 'no-restricted-syntax'],
  ['navigator.sendBeacon("x");', 'no-restricted-syntax'],
  ['void fetch("x");', 'no-restricted-globals'],
  ['void window.fetch("x");', 'no-restricted-globals'],
  ['void self.fetch("x");', 'no-restricted-globals'],
  ['void globalThis.fetch("x");', 'no-restricted-globals'],
  ['export const x = new window.WebSocket("x");', 'no-restricted-globals'],
  ['export const x = new XMLHttpRequest();', 'no-restricted-globals'],
  ['export const x = new WebSocket("x");', 'no-restricted-globals'],
  ['export const x = new EventSource("x");', 'no-restricted-globals'],
  ['export const x = new WebTransport("x");', 'no-restricted-globals'],
  ['eval("x");', 'no-eval'],
  ['export const x = new Function("x");', 'no-new-func'],
] as const;

describe('safety', () => {
  test.each(CLICK_AND_FOCUS)('core may not: %s', async (code) => {
    expect(await brokenRules(CORE, code)).toEqual(['no-restricted-syntax']);
  });

  test.each(CLICK_AND_FOCUS)('the actuator may: %s', async (code) => {
    expect(await brokenRules(ACTUATOR, code)).toEqual([]);
  });

  test.each(NEVER_ALLOWED)('neither core nor the actuator may: %s', async (code, rule) => {
    expect(await brokenRules(CORE, code)).toEqual([rule]);
    expect(await brokenRules(ACTUATOR, code)).toEqual([rule]);
  });

  test('our own pages may move their focus and fill in their fields, but not click or submit', async () => {
    for (const filePath of ['src/ui/dom.ts', 'src/entrypoints/popup/popup.ts']) {
      expect(await brokenRules(filePath, 'field.focus(); field.value = "x";')).toEqual([]);
      expect(await brokenRules(filePath, 'button.click();')).toEqual(['no-restricted-syntax']);
      expect(await brokenRules(filePath, 'form.submit();')).toEqual(['no-restricted-syntax']);
    }
  });

  test.each([
    '// eslint-disable-next-line\n',
    '/* eslint-disable */\n',
    '/* eslint no-restricted-syntax: "off" */\n',
  ])('a comment does not switch a rule off: %s', async (comment) => {
    expect(await brokenRules(CORE, `${comment}button.click();`)).toContain('no-restricted-syntax');
  });
});

describe('layers', () => {
  const MENU_DRIVER = 'src/core/page-actions/menu-driver.ts';
  const PLATFORM = 'src/platform/storage.ts';
  const UI = 'src/ui/some-module.ts';
  const FEATURE = 'src/sites/claude/features/some-feature/feature.ts';
  const ADAPTER = 'src/sites/claude/adapter/page.ts';
  const DOMAIN = 'src/sites/claude/domain/some-logic.ts';
  const SITE_OPTIONS = 'src/sites/claude/options/section.ts';
  const OPTIONS_PAGE = 'src/entrypoints/options/main.ts';
  const POPUP = 'src/entrypoints/popup/main.ts';

  test.each([
    ['core → sites', CORE, '../sites/index.ts'],
    ['core → sites, without a file name', CORE, '../sites'],
    ['core → ui', CORE, '../ui/dom.ts'],
    ['core → actuator', CORE, './page-actions/actuator.ts'],
    ['core → platform', CORE, '../platform/storage.ts'],
    ['core → wxt', CORE, 'wxt/browser'],
    ['core → @wxt-dev', CORE, '@wxt-dev/storage'],
    ['menu driver → sites', MENU_DRIVER, '../../sites/index.ts'],
    ['platform → sites', PLATFORM, '../sites/index.ts'],
    ['platform → page code', PLATFORM, '../core/page-actions/gesture.ts'],
    ['ui → sites', UI, '../sites/index.ts'],
    ['ui → platform', UI, '../platform/storage.ts'],
    ['ui → wxt', UI, 'wxt/browser'],
    ['ui → page code', UI, '../core/toolbar/toolbar.ts'],
    ['sites → platform', 'src/sites/index.ts', '../platform/storage.ts'],
    ['sites → wxt', 'src/sites/index.ts', 'wxt/browser'],
    ['domain → its own site', DOMAIN, '../info.ts'],
    ['domain → its own site, in disguise', DOMAIN, './../info.ts'],
    ['domain → core', DOMAIN, '../../../core/parse.ts'],
    ['domain → a package', DOMAIN, 'wxt/browser'],
    ['adapter → features', ADAPTER, '../features/some-feature/settings.ts'],
    ['adapter → actuator', ADAPTER, '../../../core/page-actions/actuator.ts'],
    ['adapter → platform', ADAPTER, '../../../platform/storage.ts'],
    ['adapter → wxt', ADAPTER, 'wxt/browser'],
    ['features → actuator', FEATURE, '../../../../core/page-actions/actuator.ts'],
    ['features → menu driver', FEATURE, '../../../../core/page-actions/menu-driver.ts'],
    ['features → locators', FEATURE, '../../adapter/locators.ts'],
    ['features → platform', FEATURE, '../../../../platform/storage.ts'],
    ['features → wxt', FEATURE, 'wxt/browser'],
    ['site options → adapter', SITE_OPTIONS, '../adapter/page.ts'],
    ['site options → feature code', SITE_OPTIONS, '../features/some-feature/feature.ts'],
    ['site options → platform', SITE_OPTIONS, '../../../platform/storage.ts'],
    ['site options → wxt', SITE_OPTIONS, 'wxt/browser'],
    ['options page → adapter', OPTIONS_PAGE, '../../sites/claude/adapter/page.ts'],
    ['popup → adapter', POPUP, '../../sites/claude/adapter/page.ts'],
    ['popup → wxt', POPUP, 'wxt/browser'],
  ])('forbidden: %s', async (_name, filePath, target) => {
    expect(await brokenRules(filePath, `export * from '${target}';`)).toEqual(['no-restricted-imports']);
    expect(await brokenRules(filePath, `import '${target}';`)).toEqual(['no-restricted-imports']);
  });

  test.each([
    ['core → core', CORE, './ports.ts'],
    ['sites → core', 'src/sites/index.ts', '../core/site.ts'],
    ['domain → domain', DOMAIN, './models.ts'],
    ['menu driver → actuator', MENU_DRIVER, './actuator.ts'],
    ['toolbar → actuator', 'src/core/toolbar/toolbar.ts', '../page-actions/actuator.ts'],
    ['adapter → menu driver', ADAPTER, '../../../core/page-actions/menu-driver.ts'],
    ['adapter → domain', ADAPTER, '../domain/models.ts'],
    ['features → page', FEATURE, '../../adapter/page.ts'],
    ['features → domain', FEATURE, '../../domain/models.ts'],
    ['site options → settings', SITE_OPTIONS, '../features/some-feature/settings.ts'],
    ['options page → settings', OPTIONS_PAGE, '../../sites/claude/features/some-feature/settings.ts'],
    ['options page → platform', OPTIONS_PAGE, '../../platform/storage.ts'],
    ['site options → ui', SITE_OPTIONS, '../../../ui/dom.ts'],
    ['platform → wxt', 'src/platform/storage.ts', 'wxt/browser'],
  ])('allowed: %s', async (_name, filePath, target) => {
    expect(await brokenRules(filePath, `export * from '${target}';`)).toEqual([]);
  });
});
