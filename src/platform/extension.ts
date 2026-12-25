import { browser } from 'wxt/browser';

export async function openSettingsPage(): Promise<void> {
  await browser.runtime.openOptionsPage();
}

/** Answers messages from our own pages. `answer` returns `undefined` for messages it does not know. */
export function answerMessages(answer: (message: unknown) => object | undefined, signal: AbortSignal): void {
  const listener = (message: unknown, _sender: unknown, sendResponse: (response: object) => void) => {
    const response = answer(message);
    if (response !== undefined) sendResponse(response);
  };
  browser.runtime.onMessage.addListener(listener);
  signal.addEventListener('abort', () => browser.runtime.onMessage.removeListener(listener), { once: true });
}
