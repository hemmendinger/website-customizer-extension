/** A tab in the background draws no frames. Then this much time has to do. */
const NO_FRAME_MS = 100;

/** Resolves at the next animation frame. */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      resolve();
    };
    const frame = requestAnimationFrame(done);
    const timer = setTimeout(done, NO_FRAME_MS);
  });
}

/** Gives the page two frames to finish what it started. One was enough on claude.ai; see the live check. */
export async function settle(): Promise<void> {
  await nextFrame();
  await nextFrame();
}

/** Asks once per frame until there is an answer. Returns `null` when time runs out or `signal` aborts. */
export async function waitFor<T>(
  ask: () => T | null | undefined | false,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T | null> {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    if (signal?.aborted === true) return null;
    const answer = ask();
    if (answer !== null && answer !== undefined && answer !== false) return answer;
    if (performance.now() >= deadline) return null;
    await nextFrame();
  }
}
