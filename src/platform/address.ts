import type { AddressPort } from '../core/ports.ts';

/**
 * The address of the page a content script runs in.
 *
 * WXT has an event for this too, but that one comes as soon as the page starts to load another address. It would
 * be wrong when the user stops the loading, or comes back to this page with the Back button.
 */
export function pageAddress(): AddressPort {
  return {
    get current() {
      return new URL(location.href);
    },
    watch(listener, signal) {
      navigation.addEventListener('currententrychange', () => listener(new URL(location.href)), { signal });
    },
  };
}
