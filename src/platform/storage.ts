import { browser } from 'wxt/browser';
import type { StoragePort } from '../core/ports.ts';

/** Settings stay in this browser. They are not synced. */
export const browserStorage: StoragePort = {
  async get(key) {
    const found: Record<string, unknown> = await browser.storage.local.get(key);
    return found[key];
  },
  async set(key, value) {
    await browser.storage.local.set({ [key]: value });
  },
  watch(listener, signal) {
    const { onChanged } = browser.storage.local;
    const report = (changes: object) => Object.keys(changes).forEach(listener);
    onChanged.addListener(report);
    signal.addEventListener('abort', () => onChanged.removeListener(report), { once: true });
  },
};
