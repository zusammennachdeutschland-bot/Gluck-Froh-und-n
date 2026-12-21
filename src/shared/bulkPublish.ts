/**
 * Bulk-publish runner — portal "Alle Daten aktualisieren" (2026-12-03).
 *
 * Before this, the bulk loop fired one publish straight after the other
 * with no pacing and no breaker: a single slow write tripped the 45s
 * quota cooldown (see executeSafeFirestoreWrite) and every remaining
 * student then failed instantly — 1 of 70 published, 69 failed.
 *
 * The runner paces the loop (~300ms between students), stops after
 * 3 CONSECUTIVE failures (the rest will retry later instead of burning
 * through the whole list), and keeps the FIRST error message so the
 * caller can show the real reason instead of a bare "failed".
 */

export const BULK_PUBLISH_PAUSE_MS = 300;
export const BULK_PUBLISH_MAX_CONSECUTIVE_FAILURES = 3;

export interface BulkPublishResult {
  done: number;
  failed: number;
  /** True when the loop stopped early after maxConsecutiveFailures. */
  stoppedEarly: boolean;
  /** Message of the first per-item error, or null when nothing threw. */
  firstError: string | null;
}

export interface BulkPublishOptions {
  /** Pause between items (ms). Defaults to BULK_PUBLISH_PAUSE_MS. */
  pauseMs?: number;
  /** Stop after this many failures in a row. Defaults to 3. */
  maxConsecutiveFailures?: number;
  /** Injectable clock for tests (defaults to a real setTimeout sleep). */
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Run `publishOne` over `items` in order. `publishOne` returns true on
 * success and false on a per-item failure; it may also throw (caught
 * here and counted as a failure). The `onError` callback receives every
 * thrown error so the caller can surface the first one.
 */
export async function runBulkPublish<T>(
  items: readonly T[],
  publishOne: (item: T, onError: (err: unknown) => void) => Promise<boolean>,
  options: BulkPublishOptions = {}
): Promise<BulkPublishResult> {
  // R23 R21: null items/options (corrupt caller state) crashed the
  // whole publish run before the first student.
  const safeItems = Array.isArray(items) ? items : [];
  const safeOptions = options && typeof options === 'object' ? options : {};
  // R23 R12: junk options (0/NaN/Infinity) stopped the loop after a
  // SUCCESS (0 >= 0) or hung it in an infinite sleep.
  const pauseMs = Number.isFinite(safeOptions.pauseMs)
    ? Math.min(60_000, Math.max(0, safeOptions.pauseMs as number))
    : BULK_PUBLISH_PAUSE_MS;
  const maxConsecutiveFailures =
    Number.isFinite(safeOptions.maxConsecutiveFailures) &&
    (safeOptions.maxConsecutiveFailures as number) >= 1
      ? Math.floor(safeOptions.maxConsecutiveFailures as number)
      : BULK_PUBLISH_MAX_CONSECUTIVE_FAILURES;
  const sleep = typeof safeOptions.sleep === 'function' ? safeOptions.sleep : defaultSleep;
  let done = 0;
  let failed = 0;
  let consecutiveFailures = 0;
  let stoppedEarly = false;
  let firstError: string | null = null;
  const noteFirstError = (err: unknown) => {
    if (firstError !== null) return;
    // An empty first message must not mask the real later reason.
    let message = '';
    try { message = err instanceof Error ? err.message : String(err); } catch { message = ''; }
    if (message.trim()) firstError = message;
  };
  for (let i = 0; i < safeItems.length; i += 1) {
    const item = safeItems[i];
    let ok = false;
    try {
      ok = await publishOne(item, noteFirstError);
    } catch (err) {
      noteFirstError(err);
      ok = false;
    }
    if (ok) {
      done += 1;
      consecutiveFailures = 0;
    } else {
      failed += 1;
      consecutiveFailures += 1;
    }
    if (consecutiveFailures >= maxConsecutiveFailures && i < safeItems.length - 1) {
      stoppedEarly = true;
      break;
    }
    if (i < safeItems.length - 1 && pauseMs > 0) {
      // A throwing sleep must not lose the whole publish result.
      try { await sleep(pauseMs); } catch { /* pacing only */ }
    }
  }
  return { done, failed, stoppedEarly, firstError };
}
