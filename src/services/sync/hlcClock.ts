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
  // Review23 round7: fractional pt/c were "valid" — a poisoned stamp
  // ordered between real integer stamps forever and persisted as-is.
  return typeof pt === 'number' && Number.isSafeInteger(pt) && pt > 0 && pt <= HLC_MAX_PT_MS;
}
export function isValidHlcCounter(c: unknown): c is number {
  return typeof c === 'number' && Number.isSafeInteger(c) && c >= 0 && c <= HLC_MAX_COUNTER;
}
function cleanHlcNodeId(value: unknown): string {
  if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 128);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return 'legacy';
}
export function isValidHlcStamp(s: { pt?: unknown; c?: unknown } | null | undefined): boolean {
  return !!s && isValidHlcPt(s.pt) && isValidHlcCounter(s.c);
}
/** R43: pt/c transported/persisted as string/Arabic/fullwidth digits
 * were ignored — clock rolled back and newer edits lost merges.
 * Normalize to real integers (fractional/bool still poison). */
export function normalizeHlcStamp43(
  s: { pt?: unknown; c?: unknown } | null | undefined
): { pt: number; c: number } | null {
  if (!s || typeof s !== 'object') return null;
  const num = (v: unknown): number | null => {
    if (typeof v === 'number') return Number.isSafeInteger(v) ? v : null;
    if (typeof v !== 'string') return null;
    const t = v.normalize('NFKC').trim()
      .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
        (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
    return /^\d+$/.test(t) && Number.isSafeInteger(Number(t)) ? Number(t) : null;
  };
  const pt = num(s.pt); const c = num(s.c);
  return pt !== null && c !== null && isValidHlcPt(pt) && isValidHlcCounter(c)
    ? { pt, c } : null;
}

function readPersistedHlc(): { pt: number; c: number } | null {
  try {
    const raw = (globalThis as any)?.localStorage?.getItem?.(HLC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // JSON.parse('1e999') yields Infinity — never re-seed from poison.
    return normalizeHlcStamp43(parsed); // R43 string/Arabic seed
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
    const cleanNodeId = typeof nodeId === 'string' && nodeId.trim()
      ? nodeId.trim().slice(0, 128) : 'default_node';
    // Round7: NaN/Infinity drift made the skew warning compare false
    // forever; an invalid tolerance is the default, not "no warning".
    this.maxDriftMs = Number.isFinite(maxDriftMs) && maxDriftMs >= 0 ? maxDriftMs : 60000;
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
    if (typeof id === 'string' && id.trim()) {
      this.state.nodeId = id.trim().slice(0, 128);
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
        const saved43 = normalizeHlcStamp43(saved); // R43
        if (saved43) {
          // setState takes the max — a restored/wiped localStorage seed
          // can never rewind below the IndexedDB copy.
          this.setState(saved43);
        }
      })
      .catch(() => {})
      .finally(() => {
        durablePersistEnabled = true;
        persistHlc(this.state, true);
      });
  }

  setState(savedRaw: Partial<HlcState>) {
    const saved = normalizeHlcStamp43(savedRaw as any) ?? savedRaw; // R43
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
      } else if (saved.pt === prevPt) {
        // M5: never rewind the counter at the same pt; cap below MAX
        // so the next increment cannot overflow into an invalid stamp.
        this.state.c = Math.max(this.state.c, Math.min(Math.max(0, saved.c), HLC_MAX_COUNTER - 1));
      }
      // Round14: saved.pt < prevPt — the counter belongs to that older
      // pt only. Maxing it into the current pt inflated this clock
      // (and could saturate it) from a stale restored stamp.
    }
    // Round14: setState restores a stamp, it never renames this
    // device — adopting saved.nodeId made local stamps tie-break as
    // the other device. Identity changes go through setNodeId.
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
      // pt forward 1ms and restart the counter instead. Round7: at
      // pt == MAX that step minted pt = MAX+1 (also invalid) — the
      // clock saturates at the cap instead of leaving valid range.
      if (ptOld < HLC_MAX_PT_MS) {
        this.state.pt = ptOld + 1;
        this.state.c = 0;
      }
    } else {
      this.state.c = cOld + 1;
    }
    persistHlc(this.state);
    return { ...this.state };
  }

  /**
   * Updates local HLC state upon receiving a remote HLC timestamp.
   */
  update(remoteRaw: { pt: number; c: number; nodeId?: string }): HlcState {
    const remote = normalizeHlcStamp43(remoteRaw as any) ?? remoteRaw; // R43
    if (!isValidHlcStamp(remote)) {
      // R15-12: Infinity/NaN/absurd remote stamps are ignored, never
      // adopted — adopting one poisoned this clock and every merge.
      return this.now();
    }

    // Round7: now() self-heals a poisoned in-memory state, update()
    // did not — one Infinity pt adopted pre-guard made every merge
    // stamp Infinity forever. Same heal before adopting the remote.
    if (!isValidHlcStamp(this.state)) {
      this.state.pt = Date.now();
      this.state.c = 0;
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
    // Round7: maxPt == MAX_PT stepped to MAX_PT+1, an invalid stamp
    // that then poisoned persist/compare — saturate at the cap.
    if (this.state.c > HLC_MAX_COUNTER) {
      if (maxPt < HLC_MAX_PT_MS) {
        this.state.pt = maxPt + 1;
        this.state.c = 0;
      } else {
        this.state.c = HLC_MAX_COUNTER;
      }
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
    const nested = normalizeHlcStamp43((record as any)?.hlc); // R43
    if (nested) {
      return {
        pt: nested.pt,
        c: nested.c,
        nodeId: cleanHlcNodeId((record as any)?.hlc?.nodeId ?? record.nodeId ?? record.deviceId ?? record.originRevision)
      };
    }
    const bare43 = normalizeHlcStamp43(record as any); // R43
    if (bare43) {
      return {
        pt: bare43.pt,
        c: bare43.c,
        nodeId: cleanHlcNodeId(record.nodeId ?? record.deviceId ?? record.originRevision)
      };
    }

    // Fallback to parsing legacy updatedAt. Review23 round28: this
    // must accept the same synced shapes mergeEngine.parseTimestampMs
    // does (numeric strings, seconds-epoch, Firestore
    // {seconds,nanoseconds}) — when one merge side carries an hlc
    // stamp, ordering switches to compare() and the legacy side's
    // numeric-string updatedAt read as pt=1, so a newer legacy edit
    // lost to an older hlc-stamped copy. A far-future legacy stamp
    // is likewise not ordering evidence (same now+5min bound).
    const rawUpdatedAt = record?.updatedAt;
    const normalizeLegacyMs = (n: number): number => {
      if (!Number.isFinite(n) || n <= 0) return 0;
      const ms = n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
      return ms <= Date.now() + 5 * 60 * 1000 ? ms : 0;
    };
    let parsedPt = 0;
    if (typeof rawUpdatedAt === 'number') {
      parsedPt = normalizeLegacyMs(rawUpdatedAt);
    } else if (typeof rawUpdatedAt === 'string' && rawUpdatedAt.trim()) {
      // R29: fold Arabic/Persian/fullwidth digits like parseTimestampMs.
      const trimmed = rawUpdatedAt.trim().replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d: string) => {
        const c = d.charCodeAt(0);
        return String(c - (c >= 0xFF10 ? 0xFF10 : c >= 0x06F0 ? 0x06F0 : 0x0660));
      });
      parsedPt = /^\d+(\.\d+)?$/.test(trimmed)
        ? normalizeLegacyMs(Number(trimmed))
        : normalizeLegacyMs(Date.parse(trimmed));
    } else if (rawUpdatedAt && typeof rawUpdatedAt === 'object') {
      const asNum = (v: any): number | null => {
        if (typeof v === 'number') return Number.isFinite(v) ? v : null;
        if (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim().replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d: string) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0xFF10 ? 0xFF10 : d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))))) {
          return Number(v.trim().replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d: string) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0xFF10 ? 0xFF10 : d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))));
        }
        return null;
      };
      const seconds = asNum(rawUpdatedAt.seconds) ?? asNum(rawUpdatedAt._seconds);
      if (seconds !== null && seconds > 0) {
        const nanos = asNum(rawUpdatedAt.nanoseconds) ?? asNum(rawUpdatedAt._nanoseconds) ?? 0;
        parsedPt = normalizeLegacyMs(seconds * 1000 + (Number.isFinite(nanos) ? nanos / 1e6 : 0));
      } else if (rawUpdatedAt instanceof Date) {
        parsedPt = normalizeLegacyMs(rawUpdatedAt.getTime());
      } else if (typeof rawUpdatedAt.toMillis === 'function') {
        try { parsedPt = normalizeLegacyMs(rawUpdatedAt.toMillis()); } catch { parsedPt = 0; }
      }
    }

    return {
      pt: parsedPt || 1,
      c: 0,
      nodeId: cleanHlcNodeId(record?.nodeId ?? record?.deviceId ?? record?.originRevision)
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
