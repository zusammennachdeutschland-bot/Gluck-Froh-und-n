import { storage } from '../storageService';

export interface SyncOutgoingEvent {
  id: string;
  type: 'session_cancelled' | string;
  payload: any;
  timestamp: number;
  deviceId: string;
}

const OUTGOING_EVENTS_KEY = 'dl_sync_outgoing_events';

// R23 R38: stored/inbound event type spellings ('Session-Cancelled',
// fullwidth, US 'session_canceled') never deduped in the queue and
// the peer orchestrator never applied them (cancel lost, event acked
// away or resent forever); stored timestamp shapes (ISO / numeric-
// string / seconds-epoch / Firestore {seconds}) were dropped on load
// as malformed. One canonical reader for queue + orchestrator.
export function normalizeSyncEventType(v: unknown): string {
  if (typeof v !== 'string') return '';
  const t = v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
    .trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '');
  return t === 'session_canceled' ? 'session_cancelled' : t;
}
// R46: numeric/padded ids at the queue boundary.
const id46 = (v: unknown): string =>
  typeof v === 'string' ? v.trim()
  : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
export function parseSyncEventTimestampMs(v: unknown): number {
  const epochMs = (n: number): number => {
    if (!Number.isFinite(n) || n <= 0) return 0;
    return n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
  };
  const asNum = (x: unknown): number | null => {
    if (typeof x === 'number') return Number.isFinite(x) ? x : null;
    if (typeof x === 'string' && x.trim()) {
      const t = x.trim().replace(/[٠-٩۰-۹０-９]/g, (d) => {
        const c = d.charCodeAt(0);
        return String(c - (c >= 0xff10 ? 0xff10 : c >= 0x06f0 ? 0x06f0 : 0x0660));
      });
      if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
    }
    return null;
  };
  const direct = asNum(v);
  if (direct !== null) return epochMs(direct);
  if (typeof v === 'string' && v.trim()) {
    // R42: ISO with Arabic/fullwidth digits never parsed.
    const parsed = Date.parse(v.trim().replace(/[٠-٩۰-۹０-９]/g, (d) => {
      const c = d.charCodeAt(0);
      return String(c - (c >= 0xff10 ? 0xff10 : c >= 0x06f0 ? 0x06f0 : 0x0660));
    }));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
  if (v && typeof v === 'object') {
    const seconds = asNum((v as any).seconds) ?? asNum((v as any)._seconds);
    if (seconds !== null && seconds > 0) {
      const nanos = asNum((v as any).nanoseconds) ?? asNum((v as any)._nanoseconds) ?? 0;
      return Math.round(seconds * 1000 + (Number.isFinite(nanos) ? nanos / 1e6 : 0));
    }
  }
  return 0;
}

/**
 * N39: the outgoing queue is bounded — events older than 30 days are
 * dropped, the queue keeps at most the newest 200 events, and a repeated
 * `session_cancelled` for the same lesson replaces (never duplicates) the
 * pending one. Without this, events for a peer that never acks ride along
 * on every outbound delta forever and the stored value grows unbounded.
 */
export const SYNC_EVENT_QUEUE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const SYNC_EVENT_QUEUE_MAX_EVENTS = 200;

// Review23 round13: queued events were shared references — mutating
// the caller's payload after enqueue, or a getPendingEvents()
// snapshot, rewrote the queued event (lessonId/type) in place, so
// dedup/clear/ack identity no longer matched what was sent.
function cloneSyncEvent<T>(value: T): T {
  try {
    return structuredClone(value);
  } catch {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch {
      return value;
    }
  }
}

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
        .filter((e) => normalizeSyncEventType(e.type) === 'session_cancelled' && id46(e.payload?.lessonId))
        .map((e) => id46(e.payload.lessonId))
    );
    const seenIds = new Set<string>();
    const merged: SyncOutgoingEvent[] = [];
    for (const rawEvent of [...storedEvents, ...retained]) {
      // Team22: malformed stored events (no type / NaN timestamp) were
      // retained and re-sent to the peer on every exchange.
      // R38: variant type/timestamp/id/lessonId shapes canonicalize
      // instead of dropping a real cancel on load.
      if (!rawEvent || typeof rawEvent !== 'object') continue;
      const id = id46(rawEvent.id);
      const type = normalizeSyncEventType(rawEvent.type);
      const timestamp = parseSyncEventTimestampMs(rawEvent.timestamp);
      if (!id || !type || !timestamp || seenIds.has(id)) continue;
      if (this.pendingClearIds.has(id)) continue;
      const payload = rawEvent.payload && typeof rawEvent.payload === 'object'
        && id46(rawEvent.payload.lessonId)
        ? { ...rawEvent.payload, lessonId: id46(rawEvent.payload.lessonId) }
        : rawEvent.payload;
      if (
        retainedCancelLessons.has(payload?.lessonId) &&
        type === 'session_cancelled' &&
        !retained.includes(rawEvent)
      ) continue;
      seenIds.add(id);
      merged.push(cloneSyncEvent({
        ...rawEvent, id, type, timestamp, payload,
        deviceId: id46(rawEvent.deviceId) || 'local',
      }));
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
    const now = Date.now();
    const cutoff = now - SYNC_EVENT_QUEUE_MAX_AGE_MS;
    const before = this.events.length;
    let clamped = false;
    // Review23 round5: a far-future stored timestamp never aged out
    // (age stays negative until that date + 30 days), so one poisoned
    // event rode every delta effectively forever. Clamp it to now
    // instead of dropping it — a genuine event enqueued before a
    // clock correction still delivers, then expires on schedule.
    const fresh = this.events
      .filter((e) => (e?.timestamp || 0) >= cutoff)
      .map((e) => {
        if (e.timestamp > now + 5 * 60 * 1000) {
          clamped = true;
          return { ...e, timestamp: now };
        }
        return e;
      });
    // R46: cap by timestamp, not array position — a stored queue
    // out of order dropped its newest events.
    this.events = fresh.length > SYNC_EVENT_QUEUE_MAX_EVENTS
      ? [...fresh].sort((a, b) => a.timestamp - b.timestamp)
          .slice(fresh.length - SYNC_EVENT_QUEUE_MAX_EVENTS)
      : fresh;
    return clamped || this.events.length !== before;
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
    // Round19: validate BEFORE queueing. A junk type was sent to the
    // peer then filtered out on reload; a non-string lessonId cancel
    // never matched a lesson on the peer yet was acked away; and one
    // unserializable payload (circular/BigInt) stayed in the queue
    // making EVERY later save fail, so all subsequent events were
    // undurable forever. Reject the junk event, keep the queue clean.
    const cleanType = normalizeSyncEventType(type); // R38 variant spellings canonical
    if (!cleanType) throw new Error('Sync event type is required.');
    if (cleanType === 'session_cancelled' || cleanType === 'lesson_updated') {
      const lessonId = payload && typeof payload === 'object' ? payload.lessonId : undefined;
      if (!id46(lessonId)) {
        throw new Error(`Sync event ${cleanType} requires a lesson id.`);
      }
    }
    try {
      if (JSON.stringify(payload) === undefined && payload !== undefined) {
        throw new Error('unserializable');
      }
    } catch {
      throw new Error('Sync event payload is not serializable.');
    }
    const cleanDeviceId = id46(deviceId) || 'local';
    // Round23: a padded lessonId passed validation but was stored raw —
    // dedup against the clean id missed (two pending cancels) and the
    // peer's exact-id lesson match never fired. Store the trimmed id.
    const cleanPayload = payload && typeof payload === 'object' && id46(payload.lessonId)
      ? { ...payload, lessonId: id46(payload.lessonId) }
      : payload;
    const loaded = await this.ensureLoaded();
    // N39: dedup — cancelling the same lesson twice must not enqueue two
    // `session_cancelled` events; the fresh one replaces the pending one.
    if (cleanType === 'session_cancelled' && cleanPayload && id46(cleanPayload.lessonId)) {
      this.events = this.events.filter(
        (e) => !(normalizeSyncEventType(e.type) === 'session_cancelled'
          && id46(e.payload?.lessonId) === cleanPayload.lessonId),
      );
    }
    const event: SyncOutgoingEvent = {
      id: 'evt_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 6),
      type: cleanType,
      payload: cloneSyncEvent(cleanPayload),
      timestamp: Date.now(),
      deviceId: cleanDeviceId
    };
    this.events.push(event);
    this.prune();
    // R19-19: unloaded = retained in memory only; saving now would
    // overwrite the unread stored queue.
    const durable = loaded ? await this.save() : false;
    if (!durable) { this.lastSaveFailed = true; this.scheduleSaveRetry(); }
    if (!durable) console.warn('[SyncEventQueue] Event retained in memory only (not durable):', event.id, event.type);
    return { ...cloneSyncEvent(event), durable };
  }

  public async getPendingEvents(): Promise<SyncOutgoingEvent[]> {
    return this.runExclusive(async () => {
      const loaded = await this.ensureLoaded();
      // Team22: expiry/cap only ran on load+enqueue — in a long-lived
      // session, >30-day events kept riding every delta. Prune on read.
      const pruned = this.prune();
      // R20-sync16: retry a previously failed save whenever the queue
      // is touched, so one transient quota failure self-heals.
      if (loaded && (pruned || this.lastSaveFailed)) await this.save();
      return this.events.map((e) => cloneSyncEvent(e));
    });
  }

  public async clearEvents(eventIds: string[]): Promise<void> {
    return this.runExclusive(async () => {
      const loaded = await this.ensureLoaded();
      // Team22: a bare string argument made includes() a substring
      // test, clearing unrelated events whose id was a substring.
      if (!Array.isArray(eventIds) || eventIds.length === 0) return;
      const idSet = new Set(eventIds.map(id46).filter(Boolean)); // R46 padded/numeric ack
      if (idSet.size === 0) return;
      this.events = this.events.filter(e => !idSet.has(e.id));
      if (loaded) {
        await this.save();
      } else {
        // R19-19: remember the clear for the stored queue; do not
        // save the retained subset over it.
        for (const id of idSet) this.pendingClearIds.add(id);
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
  if (q.retryTimer) { clearTimeout(q.retryTimer); q.retryTimer = null; }
  q.chain = Promise.resolve();
}
