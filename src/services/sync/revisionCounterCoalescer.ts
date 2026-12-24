/**
 * Hang fix (2026-12-22, sync badge stuck at 4506): every local
 * mutation (wrapMutation / wrapDeletion / bumpSyncRevision in
 * AppContext) used to call setSyncState + storage.setItem(
 * 'dl_sync_state', ...) PER RECORD. A new syncState identity
 * recomputes the whole AppContext provider value (~116 useApp
 * consumers re-render) and invalidates the header badge memo,
 * which re-scans every local record (getLocalData incl. homework
 * JSON.parse from localStorage + calculatePendingOutbox). In a
 * bulk operation with an await between records (schedule
 * generation, healing, migrations) that full scan+render ran once
 * per record — the prime tap-hang suspect at thousands of records.
 *
 * The revision counter itself is not displayed anywhere; the
 * in-memory counter (syncRevisionRef) is authoritative while the
 * app runs. This coalescer batches the React-state + storage
 * publication of the counter: the first bump in a burst schedules
 * one trailing flush (default 250 ms, matching the storage write
 * debounce), later bumps in the burst are free. The flush reads
 * the LATEST counter and the freshest sync state at flush time,
 * so it can never regress a state written meanwhile (pairing,
 * watermark ack, unpair all spread the freshest ref).
 *
 * Durability: a kill inside the 250 ms window leaves the stored
 * counter behind the originRevisions already stamped on records.
 * That is the same exposure the storage layer's own 250 ms write
 * debounce already had, and it self-heals: new mutations reuse
 * revision numbers at/below the peer watermark, but their fresh
 * updatedAt still makes them sendable (timeNewer in
 * isRecordSendableToPeer) until the next completed exchange, and
 * merge ordering rests on updatedAt/HLC/version, not on
 * originRevision alone. Callers should also flush() on
 * pagehide/visibility-hidden to close the window on backgrounding.
 */
export interface RevisionCounterCoalescer {
  /** Record that the counter advanced; schedule one trailing flush. */
  bump: () => void;
  /** Flush now if a flush is pending (pagehide, unmount, tests). */
  flush: () => void;
  /** Drop any pending flush without running it (wipe/unmount). */
  cancel: () => void;
  /** Whether a flush is currently scheduled. */
  isPending: () => boolean;
}

export function createRevisionCounterCoalescer(
  publish: () => void,
  delayMs = 250,
  timers: {
    setTimeout: (fn: () => void, ms: number) => unknown;
    clearTimeout: (handle: unknown) => void;
  } = {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (handle) => clearTimeout(handle as any),
  },
  // Hang hunt 2026-12-24: with maxWaitMs, each bump pushes the
  // trailing flush out by delayMs but never past firstBump+maxWaitMs.
  // A bulk op awaiting ~250ms of persist debounce per record used to
  // outlive the fixed window and publish (full re-render + badge
  // scan) once per record; now the whole burst publishes once.
  maxWaitMs?: number
): RevisionCounterCoalescer {
  let handle: unknown = null;
  let firstBumpAt = 0;
  const run = () => {
    handle = null;
    firstBumpAt = 0;
    publish();
  };
  return {
    bump() {
      const now = Date.now();
      if (handle !== null) {
        if (!maxWaitMs) return; // burst already has a flush coming
        const wait = Math.min(delayMs, firstBumpAt + maxWaitMs - now);
        if (wait <= 0) return; // cap reached; imminent flush covers it
        timers.clearTimeout(handle);
        handle = timers.setTimeout(run, wait);
        (handle as any)?.unref?.();
        return;
      }
      firstBumpAt = now;
      handle = timers.setTimeout(run, delayMs);
      // Never keep a Node process (tests/server) alive for this.
      (handle as any)?.unref?.();
    },
    flush() {
      if (handle === null) return;
      timers.clearTimeout(handle);
      run();
    },
    cancel() {
      if (handle === null) return;
      timers.clearTimeout(handle);
      handle = null;
      firstBumpAt = 0;
    },
    isPending() {
      return handle !== null;
    },
  };
}
