import { browser } from 'wxt/browser';
import type { ActiveTabPort } from '../core/ports.ts';

/** Needs no "tabs" permission: only the tab's id is used, not its address or title. */
export const activeTab: ActiveTabPort = {
  async ask(message) {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined) return undefined;
    try {
      const answer: unknown = await browser.tabs.sendMessage(tab.id, message);
      return answer;
    } catch {
      // No content script of ours in that tab.
      return undefined;
    }
  },
};
