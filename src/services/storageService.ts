import localforage from 'localforage';

// Setup an in-memory storage fallback
const memoryStore: Record<string, any> = {};

let isLocalforageSupported = false;

try {
  localforage.config({
    name: 'Glück_DB',
    storeName: 'ags19_store',
    description: 'Data storage for Glück'
  });
  isLocalforageSupported = true;
} catch (e) {
  console.warn('localforage configuration failed. Using in-memory/localStorage fallback.', e);
}

// Check if localStorage is available
let isLocalStorageSupported = false;
try {
  if (typeof localStorage !== 'undefined') {
    const testKey = '__test_storage__';
    localStorage.setItem(testKey, '1');
    localStorage.removeItem(testKey);
    isLocalStorageSupported = true;
  }
} catch (e) {
  console.warn('localStorage is not available in this context (probably blocked in iframe).', e);
}

export const HEAVY_EVICTABLE_LOCALSTORAGE_KEYS = [
  'dl_auto_backup_history_snapshots',
  'dl_local_backup_data',
  'dl_restore_point_snapshot',
  'dl_lernstudio_sets',
  'dl_web_scheduled_notifications'
];

const LOCALFORAGE_ONLY_HEAVY_KEYS = new Set([
  'dl_auto_backup_history_snapshots',
  'dl_local_backup_data',
  // P1-4 (2026-12-15): the restore point is a full dataset; mirroring it
  // into ~5 MB localStorage refilled quota and crashed Firestore/OTA.
  'dl_restore_point_snapshot'
]);

export const isHeavyStorageKey = (key: string): boolean => {
  if (!key || typeof key !== 'string') return false;
  if (LOCALFORAGE_ONLY_HEAVY_KEYS.has(key)) return true;
  // H1 (2026-12-06): per-snapshot auto-backup keys hold a full dataset
  // each — they must never be mirrored into the ~5 MB localStorage.
  if (key.startsWith('dl_auto_backup_snapshot_')) return true;
  if (key.startsWith('gluck_cloud_pending_remote_queue_v2_')) return true;
  return false;
};

const MAX_LOCALSTORAGE_MIRROR_BYTES = 512 * 1024; // 512 KB cap per key when localforage is active

// D16-16 (2026-12-24): the per-key cap alone let MANY ≤512 KB mirrors
// fill the whole ~5 MB localStorage quota between them (the full-
// storage hang/crash root cause). Optional mirrors (primary DB copy
// already saved) now also respect a TOTAL budget across all of
// localStorage; over budget, the mirror is skipped and any stale
// mirror for that key dropped (the primary copy is current). A
// mirror that is the SOLE copy (primary write failed / inactive)
// is never refused by this cap — losing it would lose the data.
export const MAX_LOCALSTORAGE_TOTAL_CHARS = 3_500_000;
// Only large writes pay the O(keys) total scan; small writes cannot
// move the total materially on their own.
const LOCALSTORAGE_TOTAL_CHECK_MIN_CHARS = 16 * 1024;

// Hang fix (2026-12-24): the total scan copied every value in
// localStorage (getItem per key) on every large mirror write — with a
// near-full ~5 MB store that is a multi-MB copy per write during boot
// storms. Cache {total, per-key value lengths, keyCount, timestamp}
// from one scan and reuse it while localStorage.length still matches
// keyCount and the scan is <30 s old. In-file mutations go through the
// ls* wrappers below, which update the cache incrementally (without
// refreshing the timestamp, so external drift stays TTL-bounded); a
// length mismatch at mutation time means an external add/remove and
// invalidates instead of masking it. External same-key overwrites
// (same keyCount) can stale the total for at most the TTL — acceptable
// because the budget only gates OPTIONAL mirrors (primary already
// saved); sole-copy writes never consult it. clearNow invalidates via
// lsClear. (The availability probe at module top predates the cache
// and nets to zero, so it needs no wrapper.)
interface LocalStorageTotalCache {
  total: number;
  lengths: Map<string, number>; // key -> value length (key length counted in total)
  keyCount: number;
  timestamp: number;
}
let localStorageTotalCache: LocalStorageTotalCache | null = null;
const LOCALSTORAGE_TOTAL_CACHE_TTL_MS = 30_000;

const invalidateLocalStorageTotalCache = (): void => {
  localStorageTotalCache = null;
};

/** Cache to update incrementally for an in-file mutation, or null when
 * there is no cache / external drift makes it untrustworthy. */
function lsMutationCache(): LocalStorageTotalCache | null {
  const cache = localStorageTotalCache;
  if (!cache) return null;
  try {
    if (typeof localStorage.length !== 'number' || localStorage.length !== cache.keyCount) {
      invalidateLocalStorageTotalCache();
      return null;
    }
  } catch {
    invalidateLocalStorageTotalCache();
    return null;
  }
  return cache;
}

const lsSetItem = (key: string, valStr: string): void => {
  const cache = lsMutationCache();
  localStorage.setItem(key, valStr);
  if (cache && localStorageTotalCache === cache) {
    const oldLength = cache.lengths.get(key);
    if (oldLength === undefined) {
      cache.keyCount++;
      cache.total += key.length + valStr.length;
    } else {
      cache.total += valStr.length - oldLength;
    }
    cache.lengths.set(key, valStr.length);
  }
};

const lsRemoveItem = (key: string): void => {
  const cache = lsMutationCache();
  localStorage.removeItem(key);
  if (cache && localStorageTotalCache === cache) {
    const oldLength = cache.lengths.get(key);
    if (oldLength !== undefined) {
      cache.keyCount--;
      cache.total -= key.length + oldLength;
      cache.lengths.delete(key);
    }
  }
};

const lsClear = (): void => {
  try {
    localStorage.clear();
  } finally {
    invalidateLocalStorageTotalCache();
  }
};

function getLocalStorageTotalCache(): LocalStorageTotalCache | null {
  try {
    const keyCount = localStorage.length;
    const cache = localStorageTotalCache;
    if (
      cache &&
      typeof keyCount === 'number' &&
      keyCount === cache.keyCount &&
      Date.now() - cache.timestamp < LOCALSTORAGE_TOTAL_CACHE_TTL_MS
    ) {
      return cache;
    }
    const lengths = new Map<string, number>();
    let total = 0;
    for (let i = 0; i < keyCount; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      const valueLength = localStorage.getItem(k)?.length ?? 0;
      lengths.set(k, valueLength);
      total += k.length + valueLength;
    }
    const fresh: LocalStorageTotalCache = {
      total,
      lengths,
      // Non-numeric length (test stubs): never reusable, rescanned.
      keyCount: typeof keyCount === 'number' ? keyCount : -1,
      timestamp: Date.now()
    };
    localStorageTotalCache = fresh;
    return fresh;
  } catch {
    invalidateLocalStorageTotalCache();
    return null; // unmeasurable = assume full
  }
}

export function localStorageTotalChars(): number {
  return getLocalStorageTotalCache()?.total ?? Number.POSITIVE_INFINITY;
}

// Problem 5 (2026-12-14): quota divergence. When the primary DB
// (IndexedDB) write fails but the localStorage mirror succeeds, the two
// stores diverge and getItem (primary-first) resurrects the STALE
// primary value on relaunch. A marker in localStorage records that the
// mirror is newer; getItem then serves the mirror and heals the primary.
const DIVERGED_MARKER_PREFIX = '__dl_storage_diverged__';
const divergedMarkerKey = (key: string): string => `${DIVERGED_MARKER_PREFIX}${key}`;

// Keys confirmed present in the primary DB this session (successful
// primary write or primary read hit). Quota eviction may only delete a
// localStorage copy that is known to also live in the primary DB —
// evicting an unconfirmed key can delete its sole copy (problem 5).
const confirmedInPrimaryDb = new Set<string>();

/** R19-5: a mirror carrying a divergence marker is NEWER than the
 * primary copy (its primary write failed) — it is the sole copy of
 * the newest value, never redundant. `confirmedInPrimaryDb` alone
 * said otherwise: the key was confirmed by an EARLIER write, then
 * diverged, and a later quota eviction deleted the newest mirror
 * and resurrected the stale primary value. Eviction must check the
 * marker, not just the session confirmation. */
const hasDivergedMirror = (key: string): boolean => {
  try {
    return typeof localStorage !== 'undefined'
      && localStorage.getItem(divergedMarkerKey(key)) !== null;
  } catch {
    return true; // cannot prove redundancy — do not evict
  }
};
const isEvictableMirror = (key: string): boolean =>
  confirmedInPrimaryDb.has(key) && !hasDivergedMirror(key);

export const isQuotaExceededError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const e = err as any;
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    (typeof e.message === 'string' && e.message.toLowerCase().includes('quota'))
  );
};

export type StorageFailureHook = ((op: 'get' | 'set' | 'remove', key: string) => void) | null;
let storageFailureHookForTests: StorageFailureHook = null;
let simulatePrimaryDbForTests = false;
let simulatePrimaryDbWriteFailureForTests = false;
let simulatePrimaryDbReadFailureForTests = false;
const simulatedPrimaryDbStore = new Map<string, any>();

export function __setStorageFailureHookForTests(hook: StorageFailureHook): void {
  storageFailureHookForTests = hook;
}

export function __setSimulatePrimaryDbForTests(enabled: boolean): void {
  simulatePrimaryDbForTests = enabled;
  if (!enabled) {
    simulatedPrimaryDbStore.clear();
    simulatePrimaryDbWriteFailureForTests = false;
    simulatePrimaryDbReadFailureForTests = false;
  }
}

/** Problem 5 tests: make the (simulated) primary DB reject writes while
 * reads keep serving the stale value — the quota-divergence scenario. */
export function __setSimulatePrimaryDbWriteFailureForTests(enabled: boolean): void {
  simulatePrimaryDbWriteFailureForTests = enabled;
}

/** D16-1 tests: make the (simulated) primary DB reject reads — the
 * boot read-failure scenario getItemStrict must surface, not hide. */
export function __setSimulatePrimaryDbReadFailureForTests(enabled: boolean): void {
  simulatePrimaryDbReadFailureForTests = enabled;
}

export function __clearMemoryStoreOnlyForTests(): void {
  for (const key in memoryStore) {
    delete memoryStore[key];
  }
}

export function __getSimulatedPrimaryDbValueForTests(key: string): any {
  return simulatedPrimaryDbStore.get(key);
}

const hasLocalStorageRuntime = (): boolean => {
  if (isLocalStorageSupported) return true;
  try {
    return typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function';
  } catch {
    return false;
  }
};

export const safeLocalStorageSetItem = (
  key: string,
  valStr: string,
  savedInPrimaryDb: boolean = false
): boolean => {
  if (!hasLocalStorageRuntime()) return false;

  // Heavy keys NEVER go to localStorage (P1-4): even when the primary
  // write failed, a full-dataset mirror refills the ~5 MB quota and
  // breaks unrelated writers. Return savedInPrimaryDb so a primary
  // failure still surfaces honestly instead of a quota-filling mirror.
  if (isHeavyStorageKey(key)) {
    // R13-47: only drop the localStorage copy once the primary DB
    // really holds the value. When localforage has no available
    // storage method (fallback) or the primary write failed, the
    // localStorage copy may be the ONLY copy — deleting it here
    // destroyed the old value while the new one saved nowhere.
    if (savedInPrimaryDb) {
      try {
        lsRemoveItem(key);
      } catch {
        // ignore
      }
    }
    return savedInPrimaryDb;
  }
  if (savedInPrimaryDb && valStr.length > MAX_LOCALSTORAGE_MIRROR_BYTES) {
    try {
      lsRemoveItem(key);
    } catch {
      // ignore
    }
    return true;
  }
  // D16-16 total cap (see MAX_LOCALSTORAGE_TOTAL_CHARS): an optional
  // mirror that would push localStorage over budget is skipped.
  if (savedInPrimaryDb && valStr.length >= LOCALSTORAGE_TOTAL_CHECK_MIN_CHARS) {
    // Existing length from the cached scan's lengths map — no getItem
    // copy of the current (possibly huge) mirror. Unmeasurable total
    // (null cache) projects to Infinity and skips the optional mirror,
    // exactly as the old scan-failure path did.
    const totalCache = getLocalStorageTotalCache();
    const existingChars = totalCache?.lengths.get(key) ?? 0;
    const projected =
      (totalCache ? totalCache.total : Number.POSITIVE_INFINITY) - existingChars + valStr.length;
    if (projected > MAX_LOCALSTORAGE_TOTAL_CHARS) {
      try {
        lsRemoveItem(key);
      } catch {
        // ignore
      }
      return true; // primary copy saved; mirror intentionally skipped
    }
  }

  try {
    lsSetItem(key, valStr);
    return true;
  } catch (e) {
    if (isQuotaExceededError(e)) {
      // Evict heavy/redundant keys from localStorage ONLY when a primary
      // DB copy is confirmed this session — otherwise the localStorage
      // copy may be the sole copy and eviction destroys it (problem 5).
      for (const evictKey of HEAVY_EVICTABLE_LOCALSTORAGE_KEYS) {
        if (evictKey === key) continue;
        if (!isEvictableMirror(evictKey)) continue; // R19-5: diverged mirror is the newest copy
        try {
          lsRemoveItem(evictKey);
        } catch {
          // ignore
        }
      }
      // Retry writing the target key if it fits
      if (!savedInPrimaryDb || valStr.length <= MAX_LOCALSTORAGE_MIRROR_BYTES) {
        try {
          lsSetItem(key, valStr);
          return true;
        } catch (retryErr) {
          console.warn('localStorage quota still exceeded after eviction for key:', key, retryErr);
          return false;
        }
      }
      return false;
    }
    console.warn('Error writing to localStorage:', key, e);
    return false;
  }
};

const writeDebounceTimers: Record<string, any> = {};

// Real write debounce (P1-7): setItem used to clear timers that were never
// set, so every write hit IndexedDB + a full JSON.stringify immediately.
// Writes for the same key within STORAGE_WRITE_DEBOUNCE_MS are coalesced
// into one durable write; the in-memory store (and getItem below) always
// reflects the latest value, so read-your-writes still holds. Pending
// writes are flushed on page hide/unload and by flushPendingWrites().
const STORAGE_WRITE_DEBOUNCE_MS = 250;
// Problem 31 (2026-12-14): a key written more often than the debounce
// window starved forever (timer reset on every write, never flushed).
// Cap the total wait from the first queued write.
export const STORAGE_WRITE_MAX_WAIT_MS = 2000;

// Sync-critical keys bypass the debounce: their callers (offline queue
// ack/removal, pending-push flag) depend on the write being durable before
// they proceed. Prefixes are duplicated here (same strings as in
// useGoogleCloudWorkspaceSync.ts) to avoid a circular import.
const IMMEDIATE_WRITE_KEY_PREFIXES = [
  'gluck_cloud_pending_remote_queue_v2_',
  'gluck_cloud_pending_local_push_'
];

const isImmediateWriteKey = (key: string): boolean =>
  IMMEDIATE_WRITE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));

interface PendingWrite {
  value: unknown;
  firstQueuedAt: number;
  resolvers: Array<{ resolve: () => void; reject: (err: unknown) => void }>;
  // Latest caller's promise for this pending flush; a repeat setItem
  // of the identical queued value returns it instead of re-debouncing.
  promise?: Promise<void>;
}

const pendingWrites: Record<string, PendingWrite> = {};

// R13-48: bumped on every setItem/removeItem/clear for a key. getItem
// captures it before its async primary read; if it changed while the
// read was in flight, the value read is stale and must neither be
// served nor cached over the newer memory value.
const keyWriteGenerations: Record<string, number> = {};
let storageClearGeneration = 0;
const bumpKeyGeneration = (key: string): void => {
  keyWriteGenerations[key] = (keyWriteGenerations[key] || 0) + 1;
};
const keyGenerationOf = (key: string): string =>
  `${storageClearGeneration}:${keyWriteGenerations[key] || 0}`;

// M12 (review 2026-12-06): the old cancelPendingWrite() resolved a
// superseded setItem promise WITHOUT writing anything — a setItem followed
// within the 250 ms debounce by removeItem()/clear() resolved as "saved"
// while the value never reached disk (getItem masked it by returning the
// pending in-memory value, so the loss only showed up after relaunch).
// There is no safe "cancel" for a write a caller already awaits: removeItem
// and clear() now FLUSH the pending write first (it reaches disk, then the
// removal happens), so the setItem promise only resolves when the value
// really was persisted. A newer setItem for the same key still coalesces
// (the pending value is simply overwritten before the timer fires).

// Per-key write serialization: a flush of value A still in flight
// while value B is queued+flushed for the same key used to let A land
// AFTER B (primary, mirror and memory all regressed to A). Writes for
// one key now run strictly in queue order; different keys stay parallel.
const keyWriteChains: Record<string, Promise<void>> = {};
// P2-27: a clear() in progress — writes queued DURING it must land after
// the wipe, not be deleted by it or resurrect wiped keys mid-clear.
let storageClearBarrier: Promise<void> | null = null;
function performWriteSerialized(key: string, value: unknown): Promise<void> {
  const prev = keyWriteChains[key] || Promise.resolve();
  const barrier = storageClearBarrier;
  const base = barrier ? Promise.allSettled([prev, barrier]) : prev;
  const run = base.then(
    () => performWrite(key, value),
    () => performWrite(key, value)
  );
  keyWriteChains[key] = run.catch(() => {});
  return run;
}

/** R15-13/R15-29: like performWriteSerialized, but the guard is
 * re-checked when the write actually runs on the per-key chain —
 * a wipe or a newer write that landed while this write queued
 * makes it a no-op (returns false) instead of resurrecting stale
 * data after the wipe / over the newer value. */
function performWriteSerializedIf(
  key: string,
  value: unknown,
  guard: () => boolean
): Promise<boolean> {
  const prev = keyWriteChains[key] || Promise.resolve();
  const barrier = storageClearBarrier;
  const base = barrier ? Promise.allSettled([prev, barrier]) : prev;
  const run = base.then(
    async () => {
      if (!guard()) return false;
      await performWrite(key, value);
      return true;
    },
    async () => {
      if (!guard()) return false;
      await performWrite(key, value);
      return true;
    }
  );
  keyWriteChains[key] = run.then(() => {}, () => {});
  return run;
}

async function performWrite(key: string, value: unknown): Promise<void> {
  let savedInForage = false;
  let forageError: unknown = null;
  const primaryDbActive = simulatePrimaryDbForTests || isLocalforageSupported;
  try {
    if (simulatePrimaryDbForTests) {
      if (simulatePrimaryDbWriteFailureForTests) {
        throw new Error('Simulated primary DB write failure (quota)');
      }
      simulatedPrimaryDbStore.set(key, value);
      savedInForage = true;
    } else if (isLocalforageSupported) {
      await localforage.setItem(key, value);
      savedInForage = true;
    }
    if (savedInForage) confirmedInPrimaryDb.add(key);
  } catch (e: any) {
    if (typeof e?.message === 'string' && e.message.includes('No available storage method')) {
      isLocalforageSupported = false;
    } else {
      forageError = e;
      console.warn('Error writing to localforage:', key, e);
    }
  }

  let savedInLocalStorage = false;
  if (hasLocalStorageRuntime()) {
    // Hang fix (2026-12-24): branch BEFORE JSON.stringify. Heavy keys
    // never mirror, yet every write paid a full-dataset stringify only
    // for safeLocalStorageSetItem to drop it; unserializable values
    // paid it only to throw / yield undefined. Outcomes preserved:
    // heavy -> stale mirror dropped iff the primary saved, result is
    // savedInForage (safeLocalStorageSetItem's heavy branch); undefined/
    // function/symbol/bigint -> savedInLocalStorage=false and any stale
    // mirror is left untouched, as the old throw/undefined path left it.
    if (isHeavyStorageKey(key)) {
      if (savedInForage) {
        try {
          lsRemoveItem(key);
        } catch {
          // ignore
        }
      }
      savedInLocalStorage = savedInForage;
    } else if (
      value === undefined ||
      typeof value === 'function' ||
      typeof value === 'symbol' ||
      typeof value === 'bigint'
    ) {
      console.warn(
        'Error serializing for localStorage:',
        key,
        new TypeError(`Value of type ${typeof value} is not JSON-serializable`)
      );
      savedInLocalStorage = false;
    } else {
      try {
        const valStr = typeof value === 'string' ? value : JSON.stringify(value);
        savedInLocalStorage = safeLocalStorageSetItem(key, valStr, savedInForage);
      } catch (e) {
        console.warn('Error serializing for localStorage:', key, e);
      }
    }
  }

  // Problem 5: primary DB failed but the mirror saved — the stores have
  // diverged and the stale primary value would resurrect on relaunch
  // (getItem reads primary first). Mark the mirror as newer so getItem
  // serves + heals from it, and still throw: the caller must know the
  // primary copy is not durable instead of believing the save landed.
  if (primaryDbActive && !savedInForage && savedInLocalStorage && forageError) {
    // R19-5: the primary copy just became the STALE one — drop the
    // session confirmation so no eviction path treats the mirror as
    // redundant (the marker check in isEvictableMirror is the belt;
    // this is the braces for a marker write that itself failed).
    confirmedInPrimaryDb.delete(key);
    // The marker itself can fail on the same quota that just bit us.
    // Retry after evicting confirmed-redundant heavy keys; if it still
    // cannot persist, delete the STALE primary copy instead so the
    // mirror is the sole copy and getItem can never resurrect the old
    // value. Silent marker loss was a divergence hole.
    let markerSaved = false;
    for (let attempt = 0; attempt < 2 && !markerSaved; attempt++) {
      try {
        lsSetItem(divergedMarkerKey(key), String(Date.now()));
        markerSaved = true;
      } catch {
        for (const evictKey of HEAVY_EVICTABLE_LOCALSTORAGE_KEYS) {
          if (evictKey === key || !isEvictableMirror(evictKey)) continue; // R19-5
          try { lsRemoveItem(evictKey); } catch { /* ignore */ }
        }
      }
    }
    if (!markerSaved) {
      try {
        if (simulatePrimaryDbForTests) simulatedPrimaryDbStore.delete(key);
        else if (isLocalforageSupported) await localforage.removeItem(key);
        confirmedInPrimaryDb.delete(key);
      } catch { /* primary unreachable; the throw below still surfaces it */ }
    }
    memoryStore[key] = value;
    throw forageError instanceof Error
      ? forageError
      : new Error(`Primary storage write failed for key: ${key} (localStorage mirror kept)`);
  }
  if (savedInForage && hasLocalStorageRuntime()) {
    // Primary is current again — any divergence marker is obsolete.
    try { lsRemoveItem(divergedMarkerKey(key)); } catch { /* ignore */ }
  }

  // If a persistent backing store is active in this environment and both failed, propagate the error
  if ((isLocalforageSupported || hasLocalStorageRuntime()) && !savedInForage && !savedInLocalStorage) {
    throw forageError instanceof Error
      ? forageError
      : new Error(`Durable storage write failed for key: ${key}`);
  }

  // Update memory store only after durable write succeeded — and never
  // regress it to this value when a newer write is already queued.
  if (!pendingWrites[key]) memoryStore[key] = value;
}

async function flushPendingWrite(key: string): Promise<void> {
  const pending = pendingWrites[key];
  if (!pending) return;
  if (writeDebounceTimers[key]) {
    clearTimeout(writeDebounceTimers[key]);
    delete writeDebounceTimers[key];
  }
  delete pendingWrites[key];
  try {
    // The failure hook fires at write time so simulated disk failures
    // still surface to callers awaiting setItem (see tests).
    if (storageFailureHookForTests) {
      storageFailureHookForTests('set', key);
    }
    await performWriteSerialized(key, pending.value);
    for (const { resolve } of pending.resolvers) resolve();
  } catch (err) {
    // N34 (third-pass 2026-12-07): the optimistic memory value never
    // reached disk — drop it before rejecting, so later reads serve the
    // last durable value (or null for a brand-new key) instead of a
    // phantom. A newer pending write for the same key owns the memory
    // value now, so roll back only when nothing newer is pending.
    if (!pendingWrites[key]) delete memoryStore[key];
    for (const { reject } of pending.resolvers) reject(err);
    throw err;
  }
}

async function flushAllPendingWrites(): Promise<void> {
  // Loop until empty: writes queued WHILE a flush runs (e.g. edits
  // landing during the OTA-apply flush) were missed by the one-shot
  // key snapshot and lost on the apply reload. Bounded rounds so a
  // continuously-writing key cannot spin the flush forever.
  // R20-syncfix P2: a failed key must not block flushing the rest, but
  // the flush itself must NOT resolve as if everything is durable —
  // OTA-apply / backup / sync-ack callers awaited this and proceeded
  // (reload, ack, "saved") over writes that never reached disk. The
  // first failure is rethrown after every other key had its chance;
  // still-pending writes after the round cap are a failure too.
  let firstError: unknown = null;
  for (let round = 0; round < 20; round++) {
    const keys = Object.keys(pendingWrites);
    if (keys.length === 0) break;
    for (const key of keys) {
      try {
        await flushPendingWrite(key);
      } catch (err) {
        if (firstError === null) firstError = err;
      }
    }
  }
  if (firstError !== null) throw firstError;
  if (Object.keys(pendingWrites).length > 0) {
    throw new Error('Storage flush incomplete: writes still pending after flush rounds.');
  }
}

// Best-effort flush when the page is hidden or unloaded so a debounced
// write is not lost if the app is closed within the debounce window.
let storageFlushListenersRegistered = false;
function registerStorageFlushListeners(): void {
  if (storageFlushListenersRegistered) return;
  storageFlushListenersRegistered = true;
  try {
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) void flushAllPendingWrites().catch(() => {});
      });
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', () => void flushAllPendingWrites().catch(() => {}));
      window.addEventListener('beforeunload', () => void flushAllPendingWrites().catch(() => {}));
    }
  } catch {
    // Non-browser runtimes (tests): flushing is driven by flushPendingWrites().
  }
}
registerStorageFlushListeners();

/** R20-fix3 (broad-sync #5): read the DURABLE copy with getItem
 * semantics — a divergence marker means the localStorage mirror is
 * newer than the primary, so the mirror is the durable truth and the
 * stale primary must never be compared against (false failure) or
 * counted as presence for the new value (false success). Bypasses
 * memoryStore/pendingWrites (callers flush first); waits out an
 * in-flight per-key write chain so a write still landing is not
 * read as the old value. `expectedHint` disambiguates mirror
 * parsing for raw string values ("123" stored raw vs JSON 123). */
async function readDurableValue(
  key: string,
  expectedHint?: unknown
): Promise<{ found: boolean; value: unknown }> {
  const chain = keyWriteChains[key];
  if (chain) {
    try { await chain; } catch { /* the write's own caller got the error */ }
  }
  const parseMirror = (raw: string): unknown => {
    if (typeof expectedHint === 'string' && raw === expectedHint) return raw;
    try { return JSON.parse(raw); } catch { return raw; }
  };
  // Diverged: mirror is newer — it is the only durable truth.
  try {
    if (hasLocalStorageRuntime() && localStorage.getItem(divergedMarkerKey(key)) !== null) {
      const raw = localStorage.getItem(key);
      if (raw !== null) return { found: true, value: parseMirror(raw) };
      // Marker without a mirror: fall through to the primary copy.
    }
  } catch { /* fall through */ }
  if (simulatePrimaryDbForTests) {
    if (simulatedPrimaryDbStore.has(key)) {
      return { found: true, value: simulatedPrimaryDbStore.get(key) };
    }
  } else if (isLocalforageSupported) {
    try {
      const forageVal = await localforage.getItem(key);
      if (forageVal !== null && forageVal !== undefined) {
        return { found: true, value: forageVal };
      }
    } catch (e: any) {
      if (typeof e?.message === 'string' && e.message.includes('No available storage method')) {
        isLocalforageSupported = false;
      }
    }
  }
  if (hasLocalStorageRuntime()) {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) return { found: true, value: parseMirror(raw) };
    } catch { /* ignore */ }
  }
  if (!isLocalforageSupported && !hasLocalStorageRuntime() && !simulatePrimaryDbForTests) {
    if (memoryStore[key] !== undefined && memoryStore[key] !== null) {
      return { found: true, value: memoryStore[key] };
    }
  }
  return { found: false, value: null };
}

/** Stable (key-order-insensitive) equality for durable read-back.
 * Returns null when the values cannot be serialized for comparison
 * (circular/BigInt) — callers then fall back to presence only. */
function durableValuesEqual(a: unknown, b: unknown): boolean | null {
  if (a === b) return true;
  const stable = (v: unknown): string | undefined => JSON.stringify(v, (_k, val) => {
    if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
      const sorted: Record<string, unknown> = {};
      for (const k of Object.keys(val).sort()) sorted[k] = val[k];
      return sorted;
    }
    return val;
  });
  try {
    const sa = stable(a);
    const sb = stable(b);
    if (sa === undefined || sb === undefined) return null;
    return sa === sb;
  } catch {
    return null;
  }
}

export const storage = {
  async getItem<T>(key: string): Promise<T | null> {
    if (storageFailureHookForTests) {
      storageFailureHookForTests('get', key);
    }
    const generationAtStart = keyGenerationOf(key);
    const supersededByNewerWrite = (): boolean => keyGenerationOf(key) !== generationAtStart;
    const newestKnownValue = (): T | null => {
      if (pendingWrites[key]) return pendingWrites[key].value as T;
      return (memoryStore[key] !== undefined ? memoryStore[key] : null) as T | null;
    };

    // A debounced write not yet flushed is still the freshest value.
    if (pendingWrites[key]) {
      const pendingValue = pendingWrites[key].value as T;
      memoryStore[key] = pendingValue;
      return pendingValue;
    }

    // Problem 5: a divergence marker means the localStorage mirror is
    // NEWER than the primary DB (its write failed on quota). Serve the
    // mirror — never the stale primary value — and heal the primary.
    try {
      if (hasLocalStorageRuntime() && localStorage.getItem(divergedMarkerKey(key)) !== null) {
        const raw = localStorage.getItem(key);
        if (raw !== null) {
          let parsed: T;
          try { parsed = JSON.parse(raw) as T; } catch { parsed = raw as unknown as T; }
          // R15-29: do NOT overwrite memoryStore yet — a newer write
          // may already own it, and newestKnownValue() below would
          // then serve this stale mirror value as if it were new.
          try {
            // Only clear the marker when the primary really got the
            // value. If localforage support flipped off since the
            // divergence, nothing was healed — clearing the marker
            // (and marking confirmed-in-primary) let quota eviction
            // later delete the mirror, the sole copy.
            // R15-29: heal THROUGH the per-key write chain with a
            // generation guard re-checked at run time. The direct
            // localforage.setItem bypassed the chain, so a heal
            // queued behind a newer write landed after it and
            // restored the stale mirror value as the primary copy.
            let healed = false;
            if (simulatePrimaryDbForTests || isLocalforageSupported) {
              if (simulatePrimaryDbForTests && simulatePrimaryDbWriteFailureForTests) {
                throw new Error('Simulated primary DB write failure (quota)');
              }
              healed = await performWriteSerializedIf(
                key,
                parsed,
                () => !supersededByNewerWrite() && !pendingWrites[key]
              );
            }
            if (healed) {
              confirmedInPrimaryDb.add(key);
              try { lsRemoveItem(divergedMarkerKey(key)); } catch {}
            }
          } catch { /* still diverged; marker stays for the next read */ }
          // R13-48: a write landed while healing — serve it, not the mirror.
          if (supersededByNewerWrite() && (pendingWrites[key] || memoryStore[key] !== undefined)) return newestKnownValue();
          memoryStore[key] = parsed;
          return parsed;
        }
        // Mirror gone but marker left: nothing newer exists, drop it.
        try { lsRemoveItem(divergedMarkerKey(key)); } catch { /* ignore */ }
      }
    } catch { /* fall through to the normal primary-first read */ }

    try {
      if (simulatePrimaryDbForTests) {
        if (simulatedPrimaryDbStore.has(key)) {
          const val = simulatedPrimaryDbStore.get(key);
          confirmedInPrimaryDb.add(key);
          if (supersededByNewerWrite() && (pendingWrites[key] || memoryStore[key] !== undefined)) return newestKnownValue();
          memoryStore[key] = val;
          return val;
        }
      } else if (isLocalforageSupported) {
        const val = await localforage.getItem<T>(key);
        if (val !== null && val !== undefined) {
          confirmedInPrimaryDb.add(key);
          if (supersededByNewerWrite() && (pendingWrites[key] || memoryStore[key] !== undefined)) return newestKnownValue();
          memoryStore[key] = val;
          return val;
        }
      }
    } catch (e: any) {
      if (typeof e?.message === 'string' && e.message.includes('No available storage method')) {
        isLocalforageSupported = false;
      } else {
        console.warn('Error reading from localforage:', key, e);
      }
    }

    try {
      if (supersededByNewerWrite() && (pendingWrites[key] || memoryStore[key] !== undefined)) return newestKnownValue();
      if (hasLocalStorageRuntime()) {
        const val = localStorage.getItem(key);
        if (val !== null) {
          try {
            const parsed = JSON.parse(val) as T;
            memoryStore[key] = parsed;
            return parsed;
          } catch {
            memoryStore[key] = val as unknown as T;
            return val as unknown as T;
          }
        }
      }
    } catch (e) {
      console.warn('Error reading from localStorage:', key, e);
    }

    return (memoryStore[key] !== undefined ? memoryStore[key] : null) as T | null;
  },

  async setItem<T>(key: string, value: T): Promise<void> {
    bumpKeyGeneration(key);
    // Latest value is visible to reads immediately (memoryStore + the
    // pending-write check in getItem); the durable write is debounced so
    // rapid successive saves of the same key collapse into one write.
    memoryStore[key] = value;
    if (isImmediateWriteKey(key)) {
      // Sync-critical keys (offline queue + pending-push flag) must be
      // durable before the caller proceeds: ack/removal ordering depends on
      // it, and the queue is written rarely, so there is nothing to coalesce.
      // N34 (third-pass 2026-12-07): same phantom-value rollback as the
      // debounced path below — a failed immediate write must not leave
      // the un-persisted value in the memory cache.
      try {
        if (storageFailureHookForTests) {
          storageFailureHookForTests('set', key);
        }
        await performWriteSerialized(key, value);
      } catch (err) {
        if (!pendingWrites[key]) delete memoryStore[key];
        throw err;
      }
      return;
    }
    // Hang fix (2026-12-24): a repeat setItem of the IDENTICAL queued
    // value (same reference/primitive) joins the pending flush — same
    // promise, debounce timer untouched. Re-setting the same array on
    // every render/effect used to reset the 250 ms timer each time and
    // starve the write to the max-wait cap. A changed value falls
    // through and re-debounces exactly as before.
    const existingPending = pendingWrites[key];
    if (existingPending && existingPending.value === value && existingPending.promise) {
      return existingPending.promise;
    }
    const pending = existingPending || (pendingWrites[key] = { value, firstQueuedAt: Date.now(), resolvers: [] });
    pending.value = value;
    if (writeDebounceTimers[key]) {
      clearTimeout(writeDebounceTimers[key]);
    }
    const promise = new Promise<void>((resolve, reject) => {
      pending.resolvers.push({ resolve, reject });
    });
    pending.promise = promise;
    // Debounce, but never past the max-wait deadline from first queue.
    const waitMs = Math.max(
      0,
      Math.min(STORAGE_WRITE_DEBOUNCE_MS, pending.firstQueuedAt + STORAGE_WRITE_MAX_WAIT_MS - Date.now())
    );
    writeDebounceTimers[key] = setTimeout(() => {
      delete writeDebounceTimers[key];
      // Rejection already reaches the setItem caller via the resolvers;
      // swallow here so the timer does not raise a second unhandled error.
      void flushPendingWrite(key).catch(() => {});
    }, waitMs);
    return promise;
  },

  /** D16-1 (2026-12-24): strict read for boot-critical keys.
   * getItem() swallows read failures into null, which boot could
   * not tell apart from "nothing stored" — the app mounted empty
   * and its saves overwrote the real data. This variant throws on
   * a primary/mirror READ FAILURE when no other copy can serve the
   * value; a genuinely absent key still resolves null. Callers
   * (boot loader, emergency backup) must stop on the throw. */
  async getItemStrict<T>(key: string): Promise<T | null> {
    if (storageFailureHookForTests) {
      storageFailureHookForTests('get', key);
    }
    if (pendingWrites[key]) return pendingWrites[key].value as T;
    if (memoryStore[key] !== undefined) return memoryStore[key] as T;

    const readMirror = (): { found: boolean; value: T | null } => {
      if (!hasLocalStorageRuntime()) return { found: false, value: null };
      const raw = localStorage.getItem(key); // may throw — caller decides
      if (raw === null) return { found: false, value: null };
      try {
        return { found: true, value: JSON.parse(raw) as T };
      } catch {
        return { found: true, value: raw as unknown as T };
      }
    };

    // Diverged mirror is the newest copy (see getItem).
    try {
      if (hasLocalStorageRuntime() && localStorage.getItem(divergedMarkerKey(key)) !== null) {
        const mirror = readMirror();
        if (mirror.found) return mirror.value;
      }
    } catch (err) {
      throw err instanceof Error ? err : new Error(`Storage read failed for key: ${key}`);
    }

    let primaryError: unknown = null;
    try {
      if (simulatePrimaryDbForTests) {
        if (simulatePrimaryDbReadFailureForTests) {
          throw new Error('Simulated primary DB read failure');
        }
        if (simulatedPrimaryDbStore.has(key)) {
          return simulatedPrimaryDbStore.get(key) as T;
        }
      } else if (isLocalforageSupported) {
        const val = await localforage.getItem<T>(key);
        if (val !== null && val !== undefined) {
          confirmedInPrimaryDb.add(key);
          return val;
        }
      }
    } catch (e: any) {
      if (typeof e?.message === 'string' && e.message.includes('No available storage method')) {
        isLocalforageSupported = false;
      } else {
        primaryError = e;
      }
    }

    try {
      const mirror = readMirror();
      if (mirror.found) return mirror.value;
    } catch (err) {
      // Neither copy readable: a failure, not an empty key.
      throw err instanceof Error ? err : new Error(`Storage read failed for key: ${key}`);
    }
    if (primaryError) {
      // Primary failed and no mirror exists to serve: the value may
      // well be there — never report it as absent/empty.
      throw primaryError instanceof Error
        ? primaryError
        : new Error(`Storage read failed for key: ${key}`);
    }
    return null;
  },

  /** Primary-DB-only presence (no localStorage mirror fallback) —
   * migration must distinguish "already in IndexedDB" from "only a
   * (possibly corrupt/stale) mirror exists" (R13-21). */
  async hasPrimaryItem(key: string): Promise<boolean> {
    if (pendingWrites[key]) return true;
    try {
      if (simulatePrimaryDbForTests) return simulatedPrimaryDbStore.has(key);
      if (isLocalforageSupported) {
        const val = await localforage.getItem(key);
        return val !== null && val !== undefined;
      }
    } catch { /* fall through */ }
    return false;
  },

  /** R15-13: wipe epoch. Background work that captured data before
   * a wipe (migration) compares this before writing it back. */
  clearGeneration(): number {
    return storageClearGeneration;
  },

  /** R15-13: write only if no wipe has happened (or is in progress)
   * since `generation` was captured. Returns false when the write
   * was refused because a wipe superseded it — the caller must
   * abort instead of resurrecting wiped data. Atomic w.r.t. clear():
   * a write queued before clear() is flushed/awaited then wiped; a
   * write attempted during/after clear() is refused. */
  async setItemIfClearGeneration<T>(
    key: string,
    value: T,
    generation: number
  ): Promise<boolean> {
    if (generation !== storageClearGeneration || storageClearBarrier) {
      return false;
    }
    bumpKeyGeneration(key);
    return performWriteSerializedIf(
      key,
      value,
      () => generation === storageClearGeneration
    );
  },

  /** R16-32: keys present in the primary DB (IndexedDB), for orphan
   * cleanup of copies whose localStorage original is gone. Pending
   * debounced writes count as present. Best-effort: [] on failure. */
  async primaryKeys(): Promise<string[]> {
    const keys = new Set<string>(Object.keys(pendingWrites));
    try {
      if (simulatePrimaryDbForTests) {
        for (const k of simulatedPrimaryDbStore.keys()) keys.add(k);
      } else if (isLocalforageSupported) {
        for (const k of await localforage.keys()) keys.add(k);
      }
    } catch { /* best-effort */ }
    return Array.from(keys);
  },

  async flushPendingWrites(): Promise<void> {
    await flushAllPendingWrites();
  },

  /** R20-fix3 (broad-sync #5): NOT presence-only anymore. The
   * durable copy (marker-aware: a diverged mirror is the truth) must
   * equal the value this session last wrote (memoryStore) — a stale
   * pre-restore copy no longer "verifies" a restore commit. Keys
   * with no session value keep the presence contract (nothing to
   * compare against); unserializable values fall back to presence. */
  async verifyDurableReadBack(keys: string[]): Promise<boolean> {
    try { await this.flushPendingWrites(); } catch { return false; }
    for (const key of keys) {
      try {
        if (storageFailureHookForTests) {
          storageFailureHookForTests('get', key);
        }
        const expected = memoryStore[key];
        const { found, value } = await readDurableValue(key, expected);
        if (!found || value === null || value === undefined) return false;
        if (expected !== undefined && expected !== null) {
          const equal = durableValuesEqual(expected, value);
          if (equal === false) return false;
        }
      } catch {
        return false;
      }
    }
    return true;
  },

  async verifyDurableReadBackValue<T>(
    key: string,
    expectedValue: T,
    equalityFn?: (a: T, b: T) => boolean
  ): Promise<boolean> {
    try { await this.flushPendingWrites(); } catch { return false; }
    try {
      if (storageFailureHookForTests) {
        storageFailureHookForTests('get', key);
      }
      // R20-fix3 (broad-sync #5): marker-aware durable read — when
      // the mirror is the newer copy, compare against the mirror,
      // never the stale primary.
      const { found, value: readVal } = await readDurableValue(key, expectedValue);
      if (!found || readVal === null || readVal === undefined) {
        return false;
      }
      if (equalityFn) {
        return equalityFn(expectedValue, readVal as T);
      }
      const equal = durableValuesEqual(expectedValue, readVal);
      // Unserializable expected value: presence is all we can prove.
      return equal === null ? true : equal;
    } catch {
      return false;
    }
  },

  async verifyDurableRemoved(key: string): Promise<boolean> {
    try { await this.flushPendingWrites(); } catch { return false; }
    try {
      if (storageFailureHookForTests) {
        storageFailureHookForTests('get', key);
      }
      if (simulatePrimaryDbForTests) {
        if (simulatedPrimaryDbStore.has(key)) {
          return false;
        }
      } else if (isLocalforageSupported) {
        const forageVal = await localforage.getItem(key);
        if (forageVal !== null && forageVal !== undefined) {
          return false;
        }
      }
      if (hasLocalStorageRuntime()) {
        const raw = localStorage.getItem(key);
        if (raw !== null) {
          return false;
        }
      }
      if (!simulatePrimaryDbForTests && !isLocalforageSupported && !hasLocalStorageRuntime()) {
        if (memoryStore[key] !== undefined && memoryStore[key] !== null) {
          return false;
        }
      }
      return true;
    } catch {
      return false;
    }
  },

  async removeItem(key: string): Promise<void> {
    bumpKeyGeneration(key);
    if (storageFailureHookForTests) {
      storageFailureHookForTests('remove', key);
    }
    // M12: flush a pending debounced write for this key BEFORE removing it
    // — the setItem caller only resolves once its value really reached
    // disk, and only then is the removal applied. A failed flush already
    // rejected the setItem caller; the removal still proceeds (the value
    // is not durable anyway).
    try {
      await flushPendingWrite(key);
    } catch {
      // Removal proceeds regardless (see above).
    }
    // P2-27: flushPendingWrite only covers writes still in the debounce
    // map. A write already flushed but still in flight (its pending
    // entry deleted, performWrite awaiting IndexedDB) landed AFTER the
    // removal and resurrected the key. Chain the removal itself onto
    // the per-key write chain: it runs after every write queued before
    // it, and writes queued after it land after the removal.
    const prevChain = keyWriteChains[key] || Promise.resolve();
    const removal = prevChain.then(
      () => this.removeItemNow(key),
      () => this.removeItemNow(key)
    );
    keyWriteChains[key] = removal.catch(() => {});
    return removal;
  },

  async removeItemNow(key: string): Promise<void> {

    let removedFromPrimary = false;
    let primaryError: unknown = null;

    try {
      if (simulatePrimaryDbForTests) {
        simulatedPrimaryDbStore.delete(key);
        removedFromPrimary = true;
      } else if (isLocalforageSupported) {
        await localforage.removeItem(key);
        removedFromPrimary = true;
      }
    } catch (e: any) {
      if (typeof e?.message === 'string' && e.message.includes('No available storage method')) {
        isLocalforageSupported = false;
      } else {
        primaryError = e;
        console.warn('Error removing from localforage:', key, e);
      }
    }

    let mirrorRemoveError: unknown = null;
    if (hasLocalStorageRuntime()) {
      try {
        lsRemoveItem(key);
        lsRemoveItem(divergedMarkerKey(key));
        // R13-48: a mirror that survived removal resurrects the deleted
        // value on the next primary-miss read — verify, don't assume.
        if (localStorage.getItem(key) !== null) {
          throw new Error(`localStorage mirror for ${key} survived removal`);
        }
      } catch (e) {
        mirrorRemoveError = e;
        console.warn('Error removing from localStorage:', key, e);
      }
    }
    confirmedInPrimaryDb.delete(key);
    delete memoryStore[key];

    if ((simulatePrimaryDbForTests || isLocalforageSupported) && !removedFromPrimary) {
      throw primaryError instanceof Error
        ? primaryError
        : new Error(`Durable storage remove failed for key: ${key}`);
    }
    if (mirrorRemoveError) {
      throw mirrorRemoveError instanceof Error
        ? mirrorRemoveError
        : new Error(`Durable storage remove failed for key: ${key} (mirror kept)`);
    }
  },

  async clear(): Promise<void> {
    // M12: flush every pending write before clearing — otherwise a setItem
    // racing clear() resolved as "saved" without ever reaching disk.
    // R20-syncfix: a flush FAILURE must not block the wipe — the data
    // is being erased either way; the failed setItem callers already
    // rejected with the real error.
    try { await flushAllPendingWrites(); } catch { /* wipe proceeds */ }
    // P2-27: also await writes already in flight (flushed, awaiting
    // IndexedDB) — one landing after the wipe resurrected wiped data.
    // Capture chains BEFORE raising the barrier: writes queued during
    // the clear wait on the barrier and land after it, so awaiting
    // their chains here would deadlock.
    const inFlight = Object.values(keyWriteChains);
    let releaseBarrier!: () => void;
    storageClearBarrier = new Promise<void>((resolve) => { releaseBarrier = resolve; });
    try {
      await Promise.allSettled(inFlight);
      await this.clearNow();
    } finally {
      storageClearBarrier = null;
      releaseBarrier();
    }
  },

  async clearNow(): Promise<void> {
    storageClearGeneration++;
    // Update state is not user data: localStorage.clear() used to wipe
    // the parked-OTA record (orphaning the native bundle on device,
    // never offered/applied again) and the Wi-Fi-only setting. Preserve
    // dl_ota_* / dl_update_* across the wipe.
    const preserved: Record<string, string> = {};
    if (hasLocalStorageRuntime()) {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          // R13-53: the HLC state is not user data either — wiping it
          // rolls the clock back and local edits lose merges.
          if (k && (k.startsWith('dl_ota_') || k.startsWith('dl_update_') || k === 'dl_hlc_state_v1')) {
            const v = localStorage.getItem(k);
            if (v !== null) preserved[k] = v;
          }
        }
      } catch { /* preservation best-effort */ }
    }
    // R16-34: the HLC clock lives in BOTH stores (localStorage boot
    // seed, throttled/quota-prone, + IndexedDB durable copy), but the
    // wipe only preserved the localStorage copy and localforage.clear()
    // destroyed the durable one — a missing/stale seed lost or rolled
    // back the clock despite the preserve intent. Read every copy
    // BEFORE wiping and keep the max.
    const HLC_KEY = 'dl_hlc_state_v1';
    let preservedHlc: { pt: number; c: number } | null = null;
    const considerHlc = (raw: unknown): void => {
      try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed.pt === 'number' && Number.isFinite(parsed.pt)) {
          const candidate = {
            pt: parsed.pt,
            c: typeof parsed.c === 'number' && Number.isFinite(parsed.c) ? Math.max(0, parsed.c) : 0
          };
          if (!preservedHlc
            || candidate.pt > preservedHlc.pt
            || (candidate.pt === preservedHlc.pt && candidate.c > preservedHlc.c)) {
            preservedHlc = candidate;
          }
        }
      } catch { /* unparseable copy ignored */ }
    };
    considerHlc(preserved[HLC_KEY]);
    considerHlc(memoryStore[HLC_KEY]);
    considerHlc(pendingWrites[HLC_KEY]?.value);
    try {
      if (simulatePrimaryDbForTests) {
        considerHlc(simulatedPrimaryDbStore.get(HLC_KEY));
      } else if (isLocalforageSupported) {
        considerHlc(await localforage.getItem(HLC_KEY));
      }
    } catch { /* best-effort; other copies still considered */ }
    if (preservedHlc) preserved[HLC_KEY] = JSON.stringify(preservedHlc);
    // Durable stores first, and FAIL LOUDLY: a silently failed clear
    // resurrects the wiped data on next read while the caller believes
    // the device was erased.
    const errors: unknown[] = [];
    if (simulatePrimaryDbForTests) {
      simulatedPrimaryDbStore.clear();
    } else if (isLocalforageSupported) {
      try {
        await localforage.clear();
      } catch (e) {
        console.warn('Error clearing localforage:', e);
        errors.push(e);
      }
    }
    if (hasLocalStorageRuntime()) {
      try {
        lsClear();
        for (const [k, v] of Object.entries(preserved)) {
          try { lsSetItem(k, v); } catch { /* ignore */ }
        }
      } catch (e) {
        console.warn('Error clearing localStorage:', e);
        errors.push(e);
      }
    }
    // R16-34: restore the HLC clock into the PRIMARY store too, not
    // only the localStorage seed — a quota-full localStorage restore
    // (swallowed above) must not be the clock's only surviving copy.
    if (preservedHlc) {
      try {
        if (simulatePrimaryDbForTests) {
          simulatedPrimaryDbStore.set(HLC_KEY, preservedHlc);
        } else if (isLocalforageSupported) {
          await localforage.setItem(HLC_KEY, preservedHlc);
        }
      } catch (e) {
        console.warn('Error restoring HLC clock after clear:', e);
        errors.push(e);
      }
    }
    if (errors.length > 0) {
      throw errors[0] instanceof Error
        ? errors[0]
        : new Error('Durable storage clear failed — wiped data may still be on device');
    }
    // Clear memory store only once the durable wipe really landed.
    for (const key in memoryStore) {
      delete memoryStore[key];
    }
    if (preservedHlc) memoryStore[HLC_KEY] = preservedHlc;
    confirmedInPrimaryDb.clear();
  }
};

export interface StoragePersistenceDiagnosticEntry {
  key: string;
  context?: string;
  message: string;
  recordedAt: string;
}

const MAX_STORAGE_FAILURE_DIAGNOSTICS = 50;
const storagePersistenceDiagnostics: StoragePersistenceDiagnosticEntry[] = [];

function sanitizePersistenceErrorMessage(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : 'Unknown storage persistence failure';
  return String(raw || 'Unknown storage persistence failure')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/grain_pat_[A-Za-z0-9._~+/=-]+/gi, 'grain_pat_[REDACTED]')
    .replace(/(access_token|refresh_token|client_secret)=([^&\s]+)/gi, '$1=[REDACTED]')
    .slice(0, 240);
}

export function recordStoragePersistenceFailure(
  key: string,
  err: unknown,
  context?: string
): void {
  try {
    const safeKey = String(key || 'unknown_key').slice(0, 120);
    const message = sanitizePersistenceErrorMessage(err);
    const entry: StoragePersistenceDiagnosticEntry = {
      key: safeKey,
      ...(context ? { context: String(context).slice(0, 80) } : {}),
      message,
      recordedAt: new Date().toISOString()
    };
    storagePersistenceDiagnostics.unshift(entry);
    if (storagePersistenceDiagnostics.length > MAX_STORAGE_FAILURE_DIAGNOSTICS) {
      storagePersistenceDiagnostics.length = MAX_STORAGE_FAILURE_DIAGNOSTICS;
    }
    console.warn(`[storage] Failed to persist "${safeKey}"${context ? ` (${context})` : ''}:`, message);
  } catch {
    // Diagnostics recording must never throw or block callers
  }
}

export function getStoragePersistenceDiagnostics(): StoragePersistenceDiagnosticEntry[] {
  return storagePersistenceDiagnostics.map((entry) => ({ ...entry }));
}

export function __resetStoragePersistenceDiagnosticsForTesting(): void {
  storagePersistenceDiagnostics.length = 0;
}


