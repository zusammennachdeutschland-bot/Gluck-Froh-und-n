import { storage } from '../storageService';

export interface SyncOutgoingEvent {
  id: string;
  type: 'session_cancelled' | string;
  payload: any;
  timestamp: number;
  deviceId: string;
}

const OUTGOING_EVENTS_KEY = 'dl_sync_outgoing_events';

/**
 * N39: the outgoing queue is bounded — events older than 30 days are
 * dropped, the queue keeps at most the newest 200 events, and a repeated
 * `session_cancelled` for the same lesson replaces (never duplicates) the
 * pending one. Without this, events for a peer that never acks ride along
 * on every outbound delta forever and the stored value grows unbounded.
 */
export const SYNC_EVENT_QUEUE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const SYNC_EVENT_QUEUE_MAX_EVENTS = 200;

class SyncEventQueue {
  private events: SyncOutgoingEvent[] = [];
  private loaded: boolean = false;
  // R19-19: ids cleared while the stored queue could not be loaded.
  // Applied to the stored queue when a load finally succeeds, so a
  // clear during the outage neither resurrects acked events nor —
  // the original bug — saves an empty in-memory queue over the
  // stored one, wiping undelivered session_cancelled events.
  private pendingClearIds = new Set<string>();
  // R13-52: load + every mutation run through one chain. Two concurrent
  // first calls both awaited the stored queue and the second load
  // overwrote the first call's just-enqueued event (a lost
  // lesson-cancel); an enqueue racing clearEvents could likewise save
  // a stale array over the other operation.
  private chain: Promise<unknown> = Promise.resolve();
  private runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.then(() => undefined, () => undefined);
    return run;
  }

  /** R19-19: returns false when the stored queue could not be read.
   * The queue then stays UNloaded: events enqueued meanwhile are
   * retained in memory only and NOTHING is saved — saving the
   * in-memory subset over the unread stored queue destroyed every
   * stored event that had not been delivered yet. The next call
   * retries the load and merges retained + stored. */
  private async ensureLoaded(): Promise<boolean> {
    if (this.loaded) return true;
    let stored: unknown;
    try {
      stored = await storage.getItem<SyncOutgoingEvent[]>(OUTGOING_EVENTS_KEY);
    } catch (err) {
      console.warn('[SyncEventQueue] Failed to load outgoing events (retaining in memory, not saving):', err);
      return false;
    }
    // A double-encoded stored value is still the queue; anything
    // else non-array is unreadable, not empty — fail closed the
    // same way instead of overwriting it with the retained subset.
    if (typeof stored === 'string') {
      try { stored = JSON.parse(stored); } catch { stored = undefined; }
    }
    if (stored !== null && stored !== undefined && !Array.isArray(stored)) {
      console.warn('[SyncEventQueue] Stored outgoing events are not a list (retaining in memory, not saving).');
      return false;
    }
    const storedEvents: SyncOutgoingEvent[] = Array.isArray(stored) ? stored : [];
    // Merge: stored first (older), retained events enqueued during
    // the outage after; dedupe by id, apply clears recorded during
    // the outage, and let a retained session_cancelled replace a
    // stored one for the same lesson (the N39 dedup rule).
    const retained = this.events;
    const retainedCancelLessons = new Set(
      retained
        .filter((e) => e.type === 'session_cancelled' && typeof e.payload?.lessonId === 'string')
        .map((e) => e.payload.lessonId)
    );
    const seenIds = new Set<string>();
    const merged: SyncOutgoingEvent[] = [];
    for (const e of [...storedEvents, ...retained]) {
      if (!e || typeof e.id !== 'string' || seenIds.has(e.id)) continue;
      if (this.pendingClearIds.has(e.id)) continue;
      if (
        retainedCancelLessons.has(e.payload?.lessonId) &&
        e.type === 'session_cancelled' &&
        !retained.includes(e)
      ) continue;
      seenIds.add(e.id);
      merged.push(e);
    }
    this.events = merged;
    this.pendingClearIds.clear();
    this.loaded = true;
    // N39: drop expired / over-cap events found on disk, and persist
    // the merged/trimmed queue so the stored value is current.
    const pruned = this.prune();
    if (pruned || retained.length > 0) {
      await this.save();
    }
    return true;
  }

  /**
   * N39: expiry + cap, applied in memory. Returns true when anything was
   * dropped. Keeps the newest events (array order is enqueue order, so the
   * tail is the newest); expired events are dropped wherever they sit.
   */
  private prune(): boolean {
    const cutoff = Date.now() - SYNC_EVENT_QUEUE_MAX_AGE_MS;
    const before = this.events.length;
    const fresh = this.events.filter((e) => (e?.timestamp || 0) >= cutoff);
    this.events = fresh.length > SYNC_EVENT_QUEUE_MAX_EVENTS
      ? fresh.slice(fresh.length - SYNC_EVENT_QUEUE_MAX_EVENTS)
      : fresh;
    return this.events.length !== before;
  }

  public async enqueue(type: string, payload: any, deviceId: string = 'local'): Promise<SyncOutgoingEvent & { durable: boolean }> {
    return this.runExclusive(() => this.enqueueLocked(type, payload, deviceId));
  }

  // R20-sync16: a failed save used to be swallowed and enqueue returned
  // as if durable — a restart lost the event silently. Track it, retry
  // on the next queue touch, and report durability on the event itself.
  private lastSaveFailed = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  public hasUnsavedEvents(): boolean { return this.lastSaveFailed; }
  // R20P2-6: retry a failed save on a timer too, not only when the
  // queue happens to be touched again — and callers now read
  // `durable` and warn the teacher when it is false.
  private scheduleSaveRetry(): void {
    if (this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.runExclusive(async () => {
        const loaded = await this.ensureLoaded();
        if (loaded && this.lastSaveFailed) await this.save();
      }).catch(() => {});
    }, 30000);
    (this.retryTimer as any)?.unref?.();
  }

  private async enqueueLocked(type: string, payload: any, deviceId: string = 'local'): Promise<SyncOutgoingEvent & { durable: boolean }> {
    const loaded = await this.ensureLoaded();
    // N39: dedup — cancelling the same lesson twice must not enqueue two
    // `session_cancelled` events; the fresh one replaces the pending one.
    if (type === 'session_cancelled' && payload && typeof payload.lessonId === 'string') {
      this.events = this.events.filter(
        (e) => !(e.type === 'session_cancelled' && e.payload?.lessonId === payload.lessonId),
      );
    }
    const event: SyncOutgoingEvent = {
      id: 'evt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      type,
      payload,
      timestamp: Date.now(),
      deviceId
    };
    this.events.push(event);
    this.prune();
    // R19-19: unloaded = retained in memory only; saving now would
    // overwrite the unread stored queue.
    const durable = loaded ? await this.save() : false;
    if (!durable) { this.lastSaveFailed = true; this.scheduleSaveRetry(); }
    if (!durable) console.warn('[SyncEventQueue] Event retained in memory only (not durable):', event.id, event.type);
    return { ...event, durable };
  }

  public async getPendingEvents(): Promise<SyncOutgoingEvent[]> {
    return this.runExclusive(async () => {
      const loaded = await this.ensureLoaded();
      // R20-sync16: retry a previously failed save whenever the queue
      // is touched, so one transient quota failure self-heals.
      if (loaded && this.lastSaveFailed) await this.save();
      return [...this.events];
    });
  }

  public async clearEvents(eventIds: string[]): Promise<void> {
    return this.runExclusive(async () => {
      const loaded = await this.ensureLoaded();
      if (!eventIds || eventIds.length === 0) return;
      this.events = this.events.filter(e => !eventIds.includes(e.id));
      if (loaded) {
        await this.save();
      } else {
        // R19-19: remember the clear for the stored queue; do not
        // save the retained subset over it.
        for (const id of eventIds) this.pendingClearIds.add(id);
      }
    });
  }

  private async save(): Promise<boolean> {
    if (!this.loaded) return false; // R19-19: never overwrite an unread queue
    try {
      await storage.setItem(OUTGOING_EVENTS_KEY, this.events);
      this.lastSaveFailed = false;
      return true;
    } catch (err) {
      this.lastSaveFailed = true;
      this.scheduleSaveRetry();
      console.warn('[SyncEventQueue] Failed to save outgoing events (retained in memory, will retry):', err);
      return false;
    }
  }
}

export const syncEventQueue = new SyncEventQueue();

/** Test hook: forget in-memory queue state (stored value untouched). */
export function __resetSyncEventQueueForTests(): void {
  const q = syncEventQueue as any;
  q.events = [];
  q.loaded = false;
  q.pendingClearIds = new Set<string>();
  q.lastSaveFailed = false;
  q.chain = Promise.resolve();
}
