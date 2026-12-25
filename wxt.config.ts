import { defineConfig } from 'wxt';

/**
 * The only file besides `src/entrypoints` and `src/platform` that knows the build framework.
 * What ends up in the manifests is pinned by the snapshots in `tools/guards`.
 */
export default defineConfig({
  srcDir: 'src',
  // Every import is written out, so a file says what it depends on.
  imports: false,
  manifestVersion: 3,
  targetBrowsers: ['chrome', 'firefox'],
  manifest: ({ browser }) => ({
    name: 'Website Customizer',
    description: 'Small improvements to the websites we use.',
    permissions: ['storage'],
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              // Random on purpose: it identifies the add-on, not a person.
              id: '{0cfbc034-3b6b-42f4-8893-d075713cbae8}',
              strict_min_version: '153.0',
              data_collection_permissions: { required: ['none'] },
            },
          },
        }
      : { minimum_chrome_version: '148' }),
  }),
  vite: () => ({
    build: {
      // Readable output: the bundle guard and anyone reviewing the build can follow it.
      minify: false,
      // A helper for old browsers that would bring a `fetch` into our pages.
      modulePreload: { polyfill: false },
    },
  }),
});
