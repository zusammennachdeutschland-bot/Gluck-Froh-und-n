/**
 * Hybrid Logical Clock (HLC) for Glück P2P Synchronization.
 * Combines physical time (ms), logical counter, and node/device identifier
 * to provide a causal, monotonic, deterministic partial ordering across devices
 * with clock skews.
 */

export interface HlcState {
  pt: number;     // Physical time (milliseconds since epoch)
  c: number;      // Logical counter
  nodeId: string; // Unique node/device identifier for tie-breaking
}

export const HLC_STORAGE_KEY = 'dl_hlc_state_v1';

/** R15-12: a remote/persisted stamp must be finite and sane. Infinity
 * wins every merge forever, NaN makes comparisons arbitrary, and both
 * survive IndexedDB structured clone (unlike JSON) — one poisoned
 * stamp used to infect both devices and re-seed every boot. pt is
 * capped at 2100 (far beyond any real clock skew we adopt, M5) and
 * the counter at a value no real device reaches by incrementing. */
export const HLC_MAX_PT_MS = Date.UTC(2100, 0, 1);
export const HLC_MAX_COUNTER = 1_000_000_000;
export function isValidHlcPt(pt: unknown): pt is number {
  return typeof pt === 'number' && Number.isFinite(pt) && pt > 0 && pt <= HLC_MAX_PT_MS;
}
export function isValidHlcCounter(c: unknown): c is number {
  return typeof c === 'number' && Number.isFinite(c) && c >= 0 && c <= HLC_MAX_COUNTER;
}
export function isValidHlcStamp(s: { pt?: unknown; c?: unknown } | null | undefined): boolean {
  return !!s && isValidHlcPt(s.pt) && isValidHlcCounter(s.c);
}

function readPersistedHlc(): { pt: number; c: number } | null {
  try {
    const raw = (globalThis as any)?.localStorage?.getItem?.(HLC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // JSON.parse('1e999') yields Infinity — never re-seed from poison.
    if (isValidHlcStamp(parsed)) return parsed;
  } catch {}
  return null;
}
// R13-53: the clock lived only in localStorage and was written on
// EVERY incoming record during a merge (mergeEntities calls update()
// per record) — hundreds of writes into Abdo's full localStorage, and
// a wipe/restore that cleared it rolled the clock back so the next
// local edit lost its merge. Now: localStorage writes are throttled
// to 1/s (it is only the synchronous boot seed, and storage.clear()
// preserves the key), and the global clock also persists to IndexedDB
// via the storage service (debounced/coalesced there) and re-seeds
// from it at boot, taking the max of both copies.
let lastLocalStoragePersistAt = 0;
let durablePersistEnabled = false;
function persistHlc(state: HlcState, forceLocalStorage: boolean = false): void {
  if (!isValidHlcStamp(state)) return; // R15-12: never persist poison
  const nowMs = Date.now();
  const seedMissing = (() => { try { return !(globalThis as any)?.localStorage?.getItem?.(HLC_STORAGE_KEY); } catch { return false; } })();
  if (forceLocalStorage || seedMissing || nowMs - lastLocalStoragePersistAt >= 1000) {
    lastLocalStoragePersistAt = nowMs;
    try {
      (globalThis as any)?.localStorage?.setItem?.(
        HLC_STORAGE_KEY,
        JSON.stringify({ pt: state.pt, c: state.c })
      );
    } catch {}
  }
  if (durablePersistEnabled) {
    // Lazy import: storageService must not become a boot-path cycle.
    void import('../storageService')
      .then(({ storage }) => storage.setItem(HLC_STORAGE_KEY, { pt: state.pt, c: state.c }))
      .catch(() => {});
  }
}

export class HybridLogicalClock {
  private state: HlcState;
  private maxDriftMs: number;

  constructor(nodeId: string, maxDriftMs = 60000) {
    const cleanNodeId = nodeId || 'default_node';
    this.maxDriftMs = maxDriftMs;
    this.state = {
      pt: Date.now(),
      c: 0,
      nodeId: cleanNodeId
    };
    // S8-35: restore the persisted clock — a restart must never rewind
    // below stamps this device already issued (wall clock alone loses
    // the logical counter and any adopted future pt).
    const saved = readPersistedHlc();
    if (saved) {
      this.state.pt = Math.max(this.state.pt, saved.pt);
      if (saved.pt >= this.state.pt) this.state.c = Math.max(this.state.c, Math.max(0, saved.c));
    }
  }

  get nodeId(): string {
    return this.state.nodeId;
  }

  setNodeId(id: string) {
    if (id && id.trim()) {
      this.state.nodeId = id.trim();
    }
  }

  getState(): HlcState {
    return { ...this.state };
  }

  /** R13-53: global clock only — persist to IndexedDB + re-seed from it. */
  enableDurablePersistence(): void {
    if (durablePersistEnabled) return;
    // R17-13: READ the durable copy before writing anything. The old
    // order persisted the current (possibly rewound, localStorage-wiped)
    // state first — storage.getItem then returned that just-written
    // pending value instead of the higher stored seed, erasing it, so
    // the clock went backwards and local edits lost their merges.
    // Durable writes stay gated off until the read lands; mutations in
    // the meantime live in memory and are covered by the persist below
    // (setState takes the max of both copies first).
    void import('../storageService')
      .then(async ({ storage }) => {
        let saved: { pt: number; c: number } | null = null;
        try {
          saved = await storage.getItem<{ pt: number; c: number }>(HLC_STORAGE_KEY);
        } catch {
          // One retry: persisting after a failed read could erase a
          // higher stored seed we never saw.
          await new Promise(r => setTimeout(r, 1000));
          saved = await storage.getItem<{ pt: number; c: number }>(HLC_STORAGE_KEY).catch(() => null);
        }
        if (isValidHlcStamp(saved)) {
          // setState takes the max — a restored/wiped localStorage seed
          // can never rewind below the IndexedDB copy.
          this.setState(saved);
        }
      })
      .catch(() => {})
      .finally(() => {
        durablePersistEnabled = true;
        persistHlc(this.state, true);
      });
  }

  setState(saved: Partial<HlcState>) {
    // R20-sync14: the counter only belongs to its own pt. Maxing c
    // regardless of pt imported a maxed counter from an older pt and
    // the next increment overflowed past HLC_MAX_COUNTER (invalid stamp).
    const prevPt = this.state.pt;
    if (saved && isValidHlcPt(saved.pt)) {
      this.state.pt = Math.max(this.state.pt, saved.pt);
    }
    if (saved && isValidHlcCounter(saved.c) && isValidHlcPt(saved.pt)) {
      if (saved.pt > prevPt) {
        this.state.c = Math.max(0, saved.c);
      } else {
        // M5: never rewind the counter. R20-sync14: cap an adopted
        // older-pt counter below MAX so the next increment cannot
        // overflow into an invalid stamp.
        this.state.c = Math.max(this.state.c, Math.min(Math.max(0, saved.c), HLC_MAX_COUNTER - 1));
      }
    }
    if (saved && typeof saved.nodeId === 'string' && saved.nodeId.trim()) {
      this.state.nodeId = saved.nodeId.trim();
    }
    persistHlc(this.state);
  }

  /**
   * Generates a new HLC timestamp for a local mutation.
   */
  now(): HlcState {
    // R15-12 self-heal: a state poisoned before this guard existed
    // (in-memory only — persisted copies are rejected on read) resets
    // to wall time instead of stamping Infinity/NaN forever.
    if (!isValidHlcStamp(this.state)) {
      this.state.pt = Date.now();
      this.state.c = 0;
    }
    const wallTime = Date.now();
    const ptOld = this.state.pt;
    const cOld = this.state.c;

    if (wallTime > ptOld) {
      this.state.pt = wallTime;
      this.state.c = 0;
    } else if (cOld >= HLC_MAX_COUNTER) {
      // R20-sync14: never mint c > MAX (invalid, unpersistable) — step
      // pt forward 1ms and restart the counter instead.
      this.state.pt = ptOld + 1;
      this.state.c = 0;
    } else {
      this.state.c = cOld + 1;
    }
    persistHlc(this.state);
    return { ...this.state };
  }

  /**
   * Updates local HLC state upon receiving a remote HLC timestamp.
   */
  update(remote: { pt: number; c: number; nodeId?: string }): HlcState {
    if (!isValidHlcStamp(remote)) {
      // R15-12: Infinity/NaN/absurd remote stamps are ignored, never
      // adopted — adopting one poisoned this clock and every merge.
      return this.now();
    }

    const wallTime = Date.now();
    const ptOld = this.state.pt;
    const cOld = this.state.c;

    // M5: maxDriftMs is the skew tolerance. A remote stamp further ahead
    // than that is NOT clamped — HLC correctness requires adopting it, or
    // a fast clock keeps winning conflicts (the M5 bug). It is surfaced
    // instead: a device that far ahead has a wrong clock and should be
    // fixed, not silently papered over.
    const remotePt = remote.pt;
    const remoteC = remote.c;
    if (remotePt > wallTime + this.maxDriftMs) {
      console.warn(
        `[hlc] Remote timestamp ${remotePt - wallTime}ms ahead of local wall clock ` +
        `(tolerance ${this.maxDriftMs}ms) — adopting it for causal order; check that device's clock.`
      );
    }

    const maxPt = Math.max(ptOld, remotePt, wallTime);

    if (maxPt === ptOld && maxPt === remotePt) {
      this.state.c = Math.max(cOld, remoteC) + 1;
    } else if (maxPt === ptOld) {
      this.state.c = cOld + 1;
    } else if (maxPt === remotePt) {
      this.state.c = remoteC + 1;
    } else {
      this.state.c = 0;
    }

    this.state.pt = maxPt;
    // R20-sync14: remote c == MAX used to increment past the cap.
    if (this.state.c > HLC_MAX_COUNTER) {
      this.state.pt = maxPt + 1;
      this.state.c = 0;
    }
    persistHlc(this.state);
    return { ...this.state };
  }

  /**
   * Compares two HLC timestamps or legacy updatedAt/HLC objects.
   * Returns:
   *  1 if a > b
   * -1 if a < b
   *  0 if a == b
   */
  static compare(
    a: { pt?: number; c?: number; nodeId?: string; updatedAt?: any; hlc?: { pt?: number; c?: number; nodeId?: string } },
    b: { pt?: number; c?: number; nodeId?: string; updatedAt?: any; hlc?: { pt?: number; c?: number; nodeId?: string } }
  ): number {
    const aHlc = HybridLogicalClock.toHlc(a);
    const bHlc = HybridLogicalClock.toHlc(b);

    if (aHlc.pt !== bHlc.pt) {
      return aHlc.pt > bHlc.pt ? 1 : -1;
    }
    if (aHlc.c !== bHlc.c) {
      return aHlc.c > bHlc.c ? 1 : -1;
    }
    // Tie-breaker by node ID / device ID / revision
    if (aHlc.nodeId !== bHlc.nodeId) {
      return aHlc.nodeId > bHlc.nodeId ? 1 : -1;
    }
    return 0;
  }

  /**
   * Normalizes any record or object into a standardized HlcState view.
   * Records stamped by trackLocalMutation carry the stamp nested under
   * `hlc`; bare `{pt, c}` objects and legacy `updatedAt`-only records are
   * also accepted (legacy records order by wall clock with c = 0).
   */
  static toHlc(record: { pt?: number; c?: number; nodeId?: string; updatedAt?: any; originRevision?: any; deviceId?: any; hlc?: { pt?: number; c?: number; nodeId?: string } }): HlcState {
    const nested = (record as any)?.hlc;
    if (isValidHlcStamp(nested)) {
      return {
        pt: nested.pt,
        c: nested.c,
        nodeId: nested.nodeId || record.nodeId || record.deviceId || String(record.originRevision || 'legacy')
      };
    }
    if (isValidHlcStamp(record)) {
      return {
        pt: record.pt,
        c: record.c,
        nodeId: record.nodeId || record.deviceId || String(record.originRevision || 'legacy')
      };
    }

    // Fallback to parsing legacy updatedAt (string or number)
    const rawUpdatedAt = record?.updatedAt;
    let parsedPt = 0;
    if (isValidHlcPt(rawUpdatedAt)) {
      parsedPt = rawUpdatedAt;
    } else if (typeof rawUpdatedAt === 'string' && rawUpdatedAt.trim()) {
      const parsed = Date.parse(rawUpdatedAt);
      parsedPt = isValidHlcPt(parsed) ? parsed : 0;
    }

    return {
      pt: parsedPt || 1,
      c: 0,
      nodeId: record?.nodeId || record?.deviceId || String(record?.originRevision || 'legacy')
    };
  }
}

/** Test hook: re-arm the durable re-seed (simulates a fresh boot). */
export function __resetHlcDurablePersistenceForTests(): void {
  durablePersistEnabled = false;
}

// Global default singleton instance for local runtime
export const globalHlc = new HybridLogicalClock('local_device');
globalHlc.enableDurablePersistence();
