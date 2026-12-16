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

  private async ensureLoaded() {
    if (this.loaded) return;
    try {
      const stored = await storage.getItem<SyncOutgoingEvent[]>(OUTGOING_EVENTS_KEY);
      if (stored && Array.isArray(stored)) {
        this.events = stored;
      }
    } catch (err) {
      console.warn('[SyncEventQueue] Failed to load outgoing events:', err);
    }
    this.loaded = true;
    // N39: drop expired / over-cap events found on disk, and persist the
    // trimmed queue so the stored value shrinks instead of growing back.
    if (this.prune()) {
      await this.save();
    }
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

  public async enqueue(type: string, payload: any, deviceId: string = 'local'): Promise<SyncOutgoingEvent> {
    return this.runExclusive(() => this.enqueueLocked(type, payload, deviceId));
  }

  private async enqueueLocked(type: string, payload: any, deviceId: string = 'local'): Promise<SyncOutgoingEvent> {
    await this.ensureLoaded();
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
    await this.save();
    return event;
  }

  public async getPendingEvents(): Promise<SyncOutgoingEvent[]> {
    return this.runExclusive(async () => {
      await this.ensureLoaded();
      return [...this.events];
    });
  }

  public async clearEvents(eventIds: string[]): Promise<void> {
    return this.runExclusive(async () => {
      await this.ensureLoaded();
      if (!eventIds || eventIds.length === 0) return;
      this.events = this.events.filter(e => !eventIds.includes(e.id));
      await this.save();
    });
  }

  private async save() {
    try {
      await storage.setItem(OUTGOING_EVENTS_KEY, this.events);
    } catch (err) {
      console.warn('[SyncEventQueue] Failed to save outgoing events:', err);
    }
  }
}

export const syncEventQueue = new SyncEventQueue();
