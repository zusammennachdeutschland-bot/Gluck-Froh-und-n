import Dexie, { type Table } from 'dexie';

/**
 * Dexie (IndexedDB) cache store — Abdo 2026-12-20, open-source batch
 * item 1. His localStorage is essentially full (~5 MB), so bulky
 * best-effort caches belong in IndexedDB, which has far more room.
 *
 * This is a SEPARATE database from the localforage one that holds the
 * real dataset ('Glück_DB'): caches here are disposable, never synced,
 * never backed up, and losing them only costs a regeneration. Every
 * operation is best-effort and resolves to null/false instead of
 * throwing, so a blocked/full IndexedDB degrades to the caller's
 * in-memory/localStorage fallback.
 */

export interface DexieCacheRow {
  key: string;
  value: unknown;
  updatedAtMs: number;
}

class GluckCacheDb extends Dexie {
  cache!: Table<DexieCacheRow, string>;

  constructor() {
    super('gluck-cache-db');
    this.version(1).stores({
      cache: '&key, updatedAtMs'
    });
  }
}

let db: GluckCacheDb | null = null;
let dbUnavailable = false;

// Test-only in-memory stand-in for IndexedDB (node has none): when
// set, get/put/delete run against it so migration/read-back/
// tombstone behaviour is exercised for real, and "reload" is
// simulated by __resetDexieCacheDbForTesting keeping the map.
let testStore: Map<string, unknown> | null = null;
export function __setDexieCacheTestStore(store: Map<string, unknown> | null): void {
  testStore = store;
}

function getDb(): GluckCacheDb | null {
  if (dbUnavailable) return null;
  if (typeof indexedDB === 'undefined') {
    dbUnavailable = true;
    return null;
  }
  if (!db) {
    try {
      db = new GluckCacheDb();
    } catch {
      dbUnavailable = true;
      return null;
    }
  }
  return db;
}

export function dexieCacheAvailable(): boolean {
  return testStore !== null || getDb() !== null;
}

/**
 * Area 9 (2026-12-22): a blocked IndexedDB open never settles, so
 * best-effort cache ops hung their callers forever (Grain library
 * hydration, weather) instead of degrading to the fallback this
 * module promises. Race every op; on timeout resolve the fallback.
 * A late put may still land — these are disposable caches, and the
 * verified-migration path treats timeout as failure and keeps the
 * localStorage copy, so nothing is lost either way.
 */
export const DEXIE_CACHE_TIMEOUT_MS = 6000;
export function withDexieTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

/**
 * Permanent IndexedDB failures (blocked version upgrade, invalid
 * state) will fail every retry the same way: mark the DB unavailable
 * so callers fall back to localStorage immediately instead of paying
 * a doomed open on every cache operation. Transient errors (quota)
 * keep the DB enabled.
 */
function noteDexieError(error: unknown): void {
  const name = String((error as { name?: string } | null)?.name ?? '')
    .normalize('NFKC').replace(/[\u200b-\u200f\ufeff\s_-]/g, '').toLowerCase(); // R45 variants
  if (name === 'versionerror' || name === 'invalidstateerror' || name === 'securityerror') {
    dbUnavailable = true;
    try {
      db?.close();
    } catch {
      // Already broken; nothing to close cleanly.
    }
    db = null;
  }
}

export async function dexieCacheGet<T>(key: string): Promise<T | null> {
  if (testStore) {
    // Team24: an uncloneable stored value must degrade to null like a
    // real IndexedDB failure, never throw into the caller.
    try {
      return testStore.has(key) ? (structuredClone(testStore.get(key)) as T) : null;
    } catch {
      return null;
    }
  }
  const database = getDb();
  if (!database) return null;
  try {
    const row = await withDexieTimeout(database.cache.get(key), DEXIE_CACHE_TIMEOUT_MS, undefined);
    return row ? (row.value as T) : null;
  } catch (error) {
    noteDexieError(error);
    return null;
  }
}

export async function dexieCachePut(key: string, value: unknown): Promise<boolean> {
  if (testStore) {
    try {
      testStore.set(key, structuredClone(value));
      return true;
    } catch {
      return false;
    }
  }
  const database = getDb();
  if (!database) return false;
  try {
    return await withDexieTimeout(database.cache.put({ key, value, updatedAtMs: Date.now() }).then(() => true), DEXIE_CACHE_TIMEOUT_MS, false);
  } catch (error) {
    noteDexieError(error);
    return false;
  }
}

export async function dexieCacheDelete(key: string): Promise<boolean> {
  if (testStore) {
    testStore.delete(key);
    return true;
  }
  const database = getDb();
  if (!database) return false;
  try {
    return await withDexieTimeout(database.cache.delete(key).then(() => true), DEXIE_CACHE_TIMEOUT_MS, false);
  } catch (error) {
    noteDexieError(error);
    return false;
  }
}

/**
 * Wipe every cached row (team6 2026-12-21). This DB now holds Grain
 * recording metadata (student names in titles) and Boody semantic
 * vectors, but storage.clear() only wiped localforage + localStorage,
 * so the danger-zone wipe and the restore/import wipe left them on
 * the device — resurrecting stale recording matches after a restore
 * and surviving an erase the teacher believed was total. Returns
 * 'unavailable' when IndexedDB itself is absent (nothing to wipe),
 * 'failed' when the DB exists but the clear did not land.
 */
export async function dexieCacheClearAll(): Promise<'cleared' | 'unavailable' | 'failed'> {
  if (testStore) {
    testStore.clear();
    return 'cleared';
  }
  const database = getDb();
  // Review23 round2: 'unavailable' must mean IndexedDB itself is
  // absent (nothing to wipe). A DB that exists but is broken/blocked
  // (dbUnavailable after a VersionError from a newer bundle, then a
  // rollback) still holds Grain metadata — reporting unavailable let
  // the wipe claim success over it. That is 'failed', loudly.
  if (!database) return typeof indexedDB === 'undefined' ? 'unavailable' : 'failed';
  try {
    const cleared = await withDexieTimeout(database.cache.clear().then(() => true), DEXIE_CACHE_TIMEOUT_MS, false);
    if (!cleared) return 'failed';
    const remaining = await withDexieTimeout(database.cache.count(), DEXIE_CACHE_TIMEOUT_MS, -1);
    return remaining === 0 ? 'cleared' : 'failed';
  } catch (error) {
    noteDexieError(error);
    return 'failed';
  }
}

/** Close the open connection so a deleteDatabase wipe is not blocked
 * (onblocked) by this handle and deferred past the reload. */
export function dexieCacheClose(): void {
  try {
    db?.close();
  } catch {
    // Already broken; nothing to close cleanly.
  }
  db = null;
}

/** Test hook: forget the cached instance (simulates an app restart). */
export function __resetDexieCacheDbForTesting(): void {
  try {
    db?.close();
  } catch {
    // Ignore; a fresh instance is created on next use.
  }
  db = null;
  dbUnavailable = false;
}

/**
 * Team 2 storage batch (2026-12-21): verified writes + one-way
 * localStorage -> Dexie migration for the remaining bulky/hot caches
 * (weather, web notification schedule, Grain group-learning records;
 * the downloaded-files registry already lives in the localforage DB
 * and only its localStorage mirror is dropped).
 *
 * Rules every migration here follows:
 *  - the localStorage copy is removed ONLY after a Dexie put whose
 *    read-back deep-equals what was written;
 *  - a failed/blocked IndexedDB leaves localStorage untouched, so the
 *    legacy copy stays the sole (still readable) home;
 *  - deletes write a tombstone row first, so an in-flight migration
 *    or hydration read that started before the delete cannot
 *    resurrect the value afterwards;
 *  - nothing here ever throws into a caller: full localStorage and
 *    blocked IndexedDB both degrade to the in-memory copy.
 */

const TOMBSTONE_PREFIX = '__tombstone__:';

export interface DexieTombstone {
  deletedAtMs: number;
  /** Round14: distinguishes deletes landing in the same millisecond
   * as the tombstone a verified put started under — a timestamp-only
   * comparison missed that delete and cleared its tombstone. */
  nonce?: string;
}

// R41: tombstone stamp shapes (string/Arabic/fullwidth digits, ISO,
// epoch-s, {seconds}) — typeof-number read a real delete as no
// tombstone and the deleted cache resurrected. Bool never a stamp.
const tombstoneStampMs41 = (v: unknown): number => {
  const fold = (s: string) => s.normalize('NFKC').replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
    (c) => String(c.charCodeAt(0) - (c.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  const asNum = (x: unknown): number | null =>
    typeof x === 'number' && Number.isFinite(x) ? x
    : typeof x === 'string' && /^\d+(\.\d+)?$/.test(fold(x.trim())) ? Number(fold(x.trim())) : null;
  const norm = (n: number): number => !Number.isFinite(n) || n <= 0 ? 0
    : n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
  const direct = asNum(v);
  if (direct !== null) return norm(direct);
  if (typeof v === 'string' && v.trim()) {
    const ms = Date.parse(fold(v.trim()));
    return Number.isFinite(ms) ? norm(ms) : 0;
  }
  if (v && typeof v === 'object') {
    const sec = asNum((v as any).seconds) ?? asNum((v as any)._seconds);
    if (sec !== null && sec > 0) return norm(sec * 1000);
  }
  return 0;
};

async function dexieCacheTombstoneToken(key: string): Promise<string> {
  const tomb = await dexieCacheGet<DexieTombstone>(TOMBSTONE_PREFIX + key);
  const tombMs41 = tombstoneStampMs41(tomb?.deletedAtMs); // R41
  if (!tomb || tombMs41 <= 0) return '';
  return `${tombMs41}:${typeof tomb.nonce === 'string' ? tomb.nonce : ''}`;
}

function jsonEquals(a: unknown, b: unknown): boolean {
  try {
    return canonicalJson(a) === canonicalJson(b);
  } catch {
    return false;
  }
}

/** Round8: JSON.stringify equality called Map/Set/Date/NaN/
 * undefined "verified" (all stringify to {} / null / a date string
 * the read-back does not hold as JSON) — callers then dropped the
 * localStorage fallback and the next load read a value their
 * sanitizer treated as empty. Verified puts carry JSON values
 * only, compared canonically (key order must not matter). */
function isJsonValue(value: unknown, seen = new Set<object>()): boolean {
  if (value === null || value === undefined || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object') return false;
  if (seen.has(value)) return false;
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.every((v) => isJsonValue(v, seen));
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return Object.values(value as Record<string, unknown>).every((v) => isJsonValue(v, seen));
  } finally {
    seen.delete(value);
  }
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'undefined';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/** Put + read-back verify. True only when Dexie provably holds `value`. */
export async function dexieCachePutVerified(key: string, value: unknown): Promise<boolean> {
  // Review23 R22: a throwing enumerable getter propagated out of
  // isJsonValue — this module promises never to throw into callers.
  let jsonOk = false;
  try {
    jsonOk = value !== undefined && isJsonValue(value);
  } catch {
    jsonOk = false;
  }
  if (!jsonOk) {
    // Same stale-row rule as a failed put: the caller's fallback
    // must not be shadowed by an older Dexie row on next load.
    await dexieCacheDelete(key).catch(() => false);
    return false;
  }
  // Round2-D: a delete landing DURING this put (tombstone written,
  // row deleted) was undone by the put landing after it — and the
  // verified path then cleared the tombstone, resurrecting a
  // cancelled notification / deleted learning rule. Remember the
  // tombstone we started under; a newer one appearing mid-put wins.
  // Round9: store the JSON-normalized form. Nested undefined props /
  // array holes are dropped/nulled by JSON (the localStorage fallback
  // shape), but structured-clone Dexie kept them — read-back then
  // "verified" a shape the fallback never held, and rejecting them
  // outright would push notification/learning saves back onto the
  // full localStorage. Normalized = exactly what JSON would keep.
  let normalized: unknown;
  try {
    normalized = JSON.parse(JSON.stringify(value));
  } catch {
    await dexieCacheDelete(key).catch(() => false);
    return false;
  }
  const tombstoneAtStart = await dexieCacheTombstoneToken(key).catch(() => '');
  if (!(await dexieCachePut(key, normalized))) {
    // Review23 round2: every caller falls back to a localStorage
    // copy on failure, but migrateLocalStorageJsonToDexie lets an
    // existing Dexie value win and drops the legacy copy — so a
    // stale Dexie row left behind by a failed put (quota) shadowed
    // the NEWER fallback and reverted it on next load (cancelled
    // notifications / deleted learning rules resurrecting). Remove
    // the stale row so the fallback is what migration imports. Only
    // on put-failure: a read-back mismatch may be a newer concurrent
    // writer, whose value must not be deleted.
    await dexieCacheDelete(key).catch(() => false);
    return false;
  }
  const back = await dexieCacheGet<unknown>(key);
  const verified = jsonEquals(back, normalized);
  if (verified) {
    const tombstoneNow = await dexieCacheTombstoneToken(key).catch(() => '');
    if (tombstoneNow !== tombstoneAtStart && tombstoneNow !== '') {
      await dexieCacheDelete(key).catch(() => false);
      return false;
    }
    // Team24: a verified rewrite after a delete supersedes the
    // tombstone. Leaving it made the next migration treat this newer
    // value as deleted (or, before migration honoured tombstones at
    // all, left the delete marker meaningless). Best-effort: the
    // row's updatedAtMs still outranks the tombstone in migration.
    await dexieCacheClearTombstone(key).catch(() => false);
  }
  return verified;
}

export async function dexieCacheTombstone(key: string): Promise<boolean> {
  const nonce = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;
  return dexieCachePut(
    TOMBSTONE_PREFIX + key,
    { deletedAtMs: Date.now(), nonce } satisfies DexieTombstone
  );
}

/** A post-delete rewrite (Dexie or localStorage fallback) supersedes
 * the tombstone; fallback writers must call this after a successful
 * localStorage write or migration will eat their newer copy. */
export async function dexieCacheClearTombstone(key: string): Promise<boolean> {
  return dexieCacheDelete(TOMBSTONE_PREFIX + key);
}

export async function dexieCacheTombstoneAtMs(key: string): Promise<number> {
  const tomb = await dexieCacheGet<DexieTombstone>(TOMBSTONE_PREFIX + key);
  // Team27: an Infinity/future tombstone outranked every genuine
  // rewrite forever in migration.
  const tombMs41 = tombstoneStampMs41(tomb?.deletedAtMs); // R41
  return tombMs41 > 0
    ? Math.min(tombMs41, Date.now() + 5 * 60_000)
    : 0;
}

/** Delete the value and leave a tombstone so stale writers lose. */
export async function dexieCacheDeleteWithTombstone(key: string): Promise<boolean> {
  const tombstoned = await dexieCacheTombstone(key);
  const deleted = await dexieCacheDelete(key);
  return tombstoned && deleted;
}

function safeLocalStorage(): Storage | null {
  try {
    const storage = (globalThis as any).localStorage;
    return storage && typeof storage.getItem === 'function' ? storage : null;
  } catch {
    return null;
  }
}

/** Guarded localStorage write: never throws on a full/blocked store.
 * Real-scenario 2026-12-22: a silently-dropping store (blocked/full
 * WebView that does not throw — same failure backupLocalState
 * Round8 guards) returned true, so the Grain learning fallback
 * cleared its delete-tombstone believing the records persisted;
 * on restart both records and tombstone were gone. Verify read-back. */
export function safeLocalStorageWrite(key: string, value: string): boolean {
  try {
    const storage = safeLocalStorage();
    if (!storage || typeof key !== 'string' || !key) return false;
    const text = typeof value === 'string' ? value : String(value ?? '');
    storage.setItem(key, text);
    return storage.getItem(key) === text;
  } catch {
    return false;
  }
}

export function safeLocalStorageRemove(key: string): boolean {
  try {
    const storage = safeLocalStorage();
    if (!storage) return false;
    storage.removeItem(key);
    return storage.getItem(key) == null;
  } catch {
    return false;
  }
}

export function safeLocalStorageRead(key: string): string | null {
  try {
    return safeLocalStorage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export type DexieMigrationResult =
  | 'migrated' // Dexie verified, localStorage copy removed
  | 'already-in-dexie' // Dexie already held a value; localStorage copy removed after verify
  | 'no-legacy-copy'
  | 'tombstoned' // a delete tombstone outranks both copies; both removed
  | 'kept-legacy'; // Dexie unavailable/unverified: localStorage untouched

/**
 * Move one JSON localStorage key into Dexie. When Dexie already holds
 * a value it wins (it is the newer home) and the legacy copy is only
 * dropped after that value is read back; otherwise the legacy value
 * is put and read-back-verified before its localStorage copy goes.
 * `transform` lets a caller sanitize/cap the legacy payload first.
 */
export async function migrateLocalStorageJsonToDexie(
  key: string,
  transform?: (parsed: unknown) => unknown
): Promise<{ result: DexieMigrationResult; value: unknown }> {
  const existing = await dexieCacheGet<unknown>(key);
  const raw = safeLocalStorageRead(key);
  // Team24: migration never consulted the tombstone, so a delete
  // whose localStorage removal failed (blocked/full store) — or whose
  // Dexie delete failed after the tombstone landed — resurrected on
  // the next load: cancelled web notifications and deleted Grain
  // learning rules came back. A tombstone outranks the legacy copy
  // (post-delete fallback writers clear it, see
  // dexieCacheClearTombstone) and any Dexie row written before it; a
  // row written after it is a genuine rewrite and wins.
  const tombstoneAtMs = await dexieCacheTombstoneAtMs(key);
  const tombstoneTokenAtStart = await dexieCacheTombstoneToken(key).catch(() => '');
  if (tombstoneAtMs > 0) {
    let rowUpdatedAtMs = 0;
    if (!testStore && existing !== null && existing !== undefined) {
      const database = getDb();
      try {
        rowUpdatedAtMs = tombstoneStampMs41((await database?.cache.get(key))?.updatedAtMs); // R43 ISO/Arabic row stamp
      } catch {
        rowUpdatedAtMs = 0;
      }
    }
    if (rowUpdatedAtMs <= tombstoneAtMs) {
      await dexieCacheDelete(key).catch(() => false);
      if (raw !== null) safeLocalStorageRemove(key);
      return { result: 'tombstoned', value: null };
    }
    await dexieCacheClearTombstone(key).catch(() => false);
  }
  if (existing !== null && existing !== undefined) {
    if (raw !== null) safeLocalStorageRemove(key);
    return { result: 'already-in-dexie', value: existing };
  }
  if (raw === null) return { result: 'no-legacy-copy', value: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Corrupt legacy payload: keep it (never destroy the sole copy on
    // a guess) and let the caller's sanitizer treat it as empty.
    return { result: 'kept-legacy', value: null };
  }
  let value: unknown;
  try {
    value = transform ? transform(parsed) : parsed;
  } catch {
    // Team27: a throwing sanitizer propagated into callers that
    // expect migration to never throw; keep the legacy copy.
    return { result: 'kept-legacy', value: null };
  }
  if (value === undefined) {
    // Team27: verified-put of undefined then removed the legacy
    // copy — the sole copy destroyed for a value Dexie reads back
    // as absent.
    return { result: 'kept-legacy', value: null };
  }
  // Round2-D: re-check the tombstone at write time — a delete that
  // landed after the check above (legacy copy already removed by
  // the deleter) must not be resurrected by this migration's put.
  // Round14: token (not just ms) so a same-millisecond delete counts.
  const tombstoneTokenNow = await dexieCacheTombstoneToken(key).catch(() => '');
  if (tombstoneTokenNow !== '' && tombstoneTokenNow !== tombstoneTokenAtStart) {
    return { result: 'tombstoned', value: null };
  }
  if (!(await dexieCachePutVerified(key, value))) {
    return { result: 'kept-legacy', value };
  }
  safeLocalStorageRemove(key);
  return { result: 'migrated', value };
}

/**
 * Team24: auxiliary IndexedDB databases outside storage.clear()'s
 * reach. The danger-zone wipe cleared localforage + localStorage +
 * this Dexie cache, but Lernstudio page images (teacher/student
 * material, up to 64 MB per bundle) and the Quran surah cache
 * survived it, and the device wipe's known-name fallback list missed
 * both when enumeration was unavailable. Returns the names that
 * could not be deleted (blocked/error) so callers can log honestly;
 * an absent IndexedDB deletes nothing and reports [].
 */
export const AUXILIARY_INDEXED_DB_NAMES = [
  'glueck_lernstudio_page_images_v1',
  'gluck-worship-quran',
] as const;

export async function deleteAuxiliaryIndexedDbs(): Promise<string[]> {
  if (typeof indexedDB === 'undefined') return [];
  const failed: string[] = [];
  await Promise.all(
    AUXILIARY_INDEXED_DB_NAMES.map(
      (name) =>
        new Promise<void>((resolve) => {
          try {
            const req = indexedDB.deleteDatabase(name);
            req.onsuccess = () => resolve();
            req.onerror = () => { failed.push(name); resolve(); };
            // Blocked by an open connection: deletion is queued but
            // has not landed — report it instead of claiming wiped.
            req.onblocked = () => { failed.push(name); resolve(); };
          } catch {
            failed.push(name);
            resolve();
          }
        })
    )
  );
  return failed;
}
