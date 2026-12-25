/**
 * Calls `onCheck` with whatever `find` returns: now, and again after every change to the page's structure, at
 * most once per frame. Checking is cheap and `onCheck` has to cope with being told the same thing twice.
 *
 * A tab in the background draws no frames, so there the next check waits until the user comes back.
 */
export function watchElement<T extends Element>(
  find: () => T | null,
  onCheck: (element: T | null) => void,
  signal: AbortSignal,
): void {
  if (signal.aborted) return;
  let isScheduled = false;
  const check = () => {
    isScheduled = false;
    if (!signal.aborted) onCheck(find());
  };
  const observer = new MutationObserver(() => {
    if (isScheduled) return;
    isScheduled = true;
    requestAnimationFrame(check);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  check();
}

/** Runs `then` once the page has finished loading, or right away if it already has. */
export function whenLoaded(then: () => void, signal: AbortSignal): void {
  if (signal.aborted) return;
  if (document.readyState === 'complete') then();
  else window.addEventListener('load', then, { once: true, signal });
}
