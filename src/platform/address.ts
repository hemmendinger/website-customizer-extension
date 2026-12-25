import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import type { AddressPort } from '../core/ports.ts';

/** The address of the page a content script runs in, kept up to date by WXT. */
export function pageAddress(context: ContentScriptContext): AddressPort {
  let current = new URL(location.href);
  return {
    get current() {
      return current;
    },
    watch(listener, signal) {
      context.addEventListener(window, 'wxt:locationchange', ({ newUrl }) => {
        if (signal.aborted) return;
        current = newUrl;
        listener(newUrl);
      });
    },
  };
}
