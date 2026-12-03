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
  const pauseMs = options.pauseMs ?? BULK_PUBLISH_PAUSE_MS;
  const maxConsecutiveFailures =
    options.maxConsecutiveFailures ?? BULK_PUBLISH_MAX_CONSECUTIVE_FAILURES;
  const sleep = options.sleep ?? defaultSleep;
  let done = 0;
  let failed = 0;
  let consecutiveFailures = 0;
  let stoppedEarly = false;
  let firstError: string | null = null;
  const noteFirstError = (err: unknown) => {
    if (firstError !== null) return;
    firstError = err instanceof Error ? err.message : String(err);
  };
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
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
    if (consecutiveFailures >= maxConsecutiveFailures) {
      stoppedEarly = true;
      break;
    }
    if (i < items.length - 1 && pauseMs > 0) {
      await sleep(pauseMs);
    }
  }
  return { done, failed, stoppedEarly, firstError };
}
