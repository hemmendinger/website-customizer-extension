import { defineConfig } from 'vitest/config';

/**
 * Two groups: logic runs in plain Node, so it cannot lean on a page by accident;
 * everything that touches a page runs in jsdom.
 */
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'logic',
          environment: 'node',
          include: ['src/**/domain/**/*.test.ts', 'tools/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'page',
          environment: 'jsdom',
          include: ['src/**/*.test.ts'],
          exclude: ['src/**/domain/**'],
          setupFiles: ['src/core/fixtures/jsdom-gaps.ts'],
        },
      },
    ],
  },
});
