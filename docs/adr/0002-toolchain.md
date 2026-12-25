# 2. Toolchain

Accepted, 2026-12-24

## Decision

- **WXT** builds both extensions and writes both manifests. It is not yet at version 1.0, so only
  `wxt.config.ts`, `src/entrypoints` and `src/platform` know it. Its automatic imports are off. If it has to go,
  Vite or esbuild plus Mozilla's `web-ext` can take over.
- **TypeScript, strict**, with `domain` checked a second time without the DOM library.
- **ESLint** carries the safety and layer rules, **Prettier** the format, **Vitest** the tests.
- **Tools are TypeScript that Node runs directly.** No build step for the build tools.
- **Builds are not minified**, so the guards and a person can read them. Size does not matter here.
- **Exact versions, a lockfile, no install scripts,** and nothing younger than a week (`.npmrc`). A bad release
  of a package is usually noticed within days.
- **One permission: `storage`.** No access to tabs, no background script, no network.
- **The oldest supported browsers** are Chrome 148 and Firefox 153, the current long-term release. Chrome 148
  has the promise-based `browser` API built in, so no polyfill is needed.

## Consequences

- Without a background script, claude.ai tabs that were open before the extension was updated need a reload in
  Chrome. Firefox takes care of them itself.
- `npm audit` reports four advisories in the chain `wxt → linkedom → htmlparser2 → domutils`. WXT uses it at
  build time to read our own HTML files. None of it is in the finished extension, and there was no fixed
  version on 2026-12-24.
