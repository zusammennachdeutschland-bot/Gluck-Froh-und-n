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
  return getDb() !== null;
}

/**
 * Permanent IndexedDB failures (blocked version upgrade, invalid
 * state) will fail every retry the same way: mark the DB unavailable
 * so callers fall back to localStorage immediately instead of paying
 * a doomed open on every cache operation. Transient errors (quota)
 * keep the DB enabled.
 */
function noteDexieError(error: unknown): void {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'VersionError' || name === 'InvalidStateError' || name === 'SecurityError') {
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
  const database = getDb();
  if (!database) return null;
  try {
    const row = await database.cache.get(key);
    return row ? (row.value as T) : null;
  } catch (error) {
    noteDexieError(error);
    return null;
  }
}

export async function dexieCachePut(key: string, value: unknown): Promise<boolean> {
  const database = getDb();
  if (!database) return false;
  try {
    await database.cache.put({ key, value, updatedAtMs: Date.now() });
    return true;
  } catch (error) {
    noteDexieError(error);
    return false;
  }
}

export async function dexieCacheDelete(key: string): Promise<boolean> {
  const database = getDb();
  if (!database) return false;
  try {
    await database.cache.delete(key);
    return true;
  } catch (error) {
    noteDexieError(error);
    return false;
  }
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
