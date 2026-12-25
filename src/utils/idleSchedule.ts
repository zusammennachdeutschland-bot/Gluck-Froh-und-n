/**
 * Shared idle scheduling (Cue slice B, 2026-12-25): heavy background
 * work (dues derivation, auto-backup stringify) must not run inside a
 * tap/render commit. requestIdleCallback with a timeout cap so the
 * work still lands promptly on a busy main thread; setTimeout fallback
 * where idle callbacks do not exist (older WebViews, tests).
 */
export function scheduleIdle(cb: () => void, timeoutMs = 2000): () => void {
  const ric = (globalThis as any).requestIdleCallback as
    | ((cb: () => void, opts?: { timeout: number }) => number)
    | undefined;
  if (typeof ric === 'function') {
    const id = ric(cb, { timeout: timeoutMs });
    return () => {
      try { (globalThis as any).cancelIdleCallback?.(id); } catch { /* already fired */ }
    };
  }
  const timer = setTimeout(cb, 50);
  return () => clearTimeout(timer);
}

/** Promise form: resolves on the next idle slice (timeout-capped). */
export function waitForIdle(timeoutMs = 2000): Promise<void> {
  return new Promise<void>((resolve) => { scheduleIdle(resolve, timeoutMs); });
}
