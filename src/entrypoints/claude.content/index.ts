import { defineContentScript } from 'wxt/utils/define-content-script';
import { createInputHub } from '../../core/dom/input-hub.ts';
import { createGestureDesk } from '../../core/page-actions/gesture.ts';
import { runSite } from '../../core/runtime.ts';
import { createSettings } from '../../core/settings.ts';
import { isStatusRequest } from '../../core/status.ts';
import { pageAddress } from '../../platform/address.ts';
import { answerMessages } from '../../platform/extension.ts';
import { browserStorage } from '../../platform/storage.ts';
import { claudeInfo } from '../../sites/claude/info.ts';
import { claudeSite } from '../../sites/claude/site.ts';

export default defineContentScript({
  matches: [...claudeInfo.matches],
  // Early, so that the input hub's listeners come before the page's own.
  runAt: 'document_start',
  // WXT would otherwise announce the extension to the page.
  noScriptStartedPostMessage: true,
  main(context) {
    const { signal } = context;
    const site = runSite(claudeSite, {
      address: pageAddress(context),
      settings: createSettings(browserStorage),
      input: createInputHub(signal),
      // `isValid` turns false once the extension has been reloaded. Asking also shuts this instance down.
      gestures: createGestureDesk((event) => event.isTrusted && context.isValid),
      signal,
    });
    answerMessages((message) => (isStatusRequest(message) ? site.status() : undefined), signal);
  },
});
