import { type Browser, browser } from 'wxt/browser';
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
    const report = (changes: Record<string, Browser.storage.StorageChange>) => {
      for (const [key, change] of Object.entries(changes)) listener(key, change.newValue);
    };
    onChanged.addListener(report);
    signal.addEventListener('abort', () => onChanged.removeListener(report), { once: true });
  },
};
