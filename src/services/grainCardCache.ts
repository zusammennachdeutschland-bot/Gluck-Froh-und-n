import type { GrainEducationalDraft } from '../types';
import { dexieCacheAvailable, dexieCacheDelete, dexieCacheGet, dexieCachePut } from './dexieCacheDb';

/**
 * Grain AI lesson-card cache (Abdo 2026-12-17): reopening the lesson
 * report for the SAME lesson + SAME recording(s) must show the AI
 * title/homework options that were already generated instead of
 * re-syncing Grain, re-fetching the recording detail/transcript and
 * re-calling the AI. Before this, the only cache was the in-memory
 * composed-summary map inside generateEducationalDraftForRecording —
 * and reaching it still cost a Grain sync (when the last one was
 * >5 min old) plus a detail + transcript fetch on every reopen.
 *
 * Storage discipline (his localStorage is essentially full): the
 * persisted payload is ONLY the tiny card options — composed title,
 * the short Arabic explanation, up to 8 German title options and up
 * to 8 Arabic homework options, each length-capped. No transcript,
 * no AI summary, no template sections ever enter this cache. At most
 * 8 entries (LRU), 14-day TTL, hard serialized-size cap, and every
 * write is best-effort: a quota failure keeps the in-memory copy and
 * never throws into the report flow.
 *
 * Invalidation is by identity: the key is lessonId + the sorted
 * recording id set, so a different lesson, a re-matched recording, or
 * part 2 landing (the set grows) all miss and regenerate. An entry
 * generated while part 2 was still pending is stored with
 * `complete: false` — the picker renders it instantly on reopen but
 * still re-checks Grain for part 2 instead of serving it as final.
 * The card's «إعادة بناء الهومورك» regenerate button (2026-12-18)
 * overwrites the entry via putCachedGrainCard after re-running the
 * AI over all recording parts; disconnecting Grain clears the cache
 * (see disconnectGrainAccount).
 */

export const GRAIN_CARD_CACHE_STORAGE_KEY = 'glueck_grain_card_cache_v1';
export const GRAIN_CARD_CACHE_MAX_ENTRIES = 8;
export const GRAIN_CARD_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const GRAIN_CARD_CACHE_MAX_SERIALIZED_CHARS = 16 * 1024;
const MAX_TITLE_OPTIONS = 8;
const MAX_HOMEWORK_OPTIONS = 8;
const MAX_OPTION_CHARS = 200;
const MAX_TITLE_CHARS = 120;
const MAX_EXPLAINED_CHARS = 600;

export interface GrainCardCacheEntry {
  key: string;
  lessonId: string;
  /** Sorted recording id set the options were generated from. */
  recordingIds: string[];
  /** The matched recording the draft was generated for (draft.recordingId). */
  primaryRecordingId: string;
  /**
   * False when part 2 (or its material) was still pending at
   * generation time: render instantly, but keep re-checking Grain.
   */
  complete: boolean;
  cachedAtMs: number;
  source: GrainEducationalDraft['source'];
  title: string;
  explainedAr: string;
  titlesDe: string[];
  homeworkOptionsAr: string[];
}

/** Identity key: same lesson + same recording set, order-independent. */
export function buildGrainCardCacheKey(lessonId: string, recordingIds: string[]): string {
  const ids = [...new Set((Array.isArray(recordingIds) ? recordingIds : []).map((id) => String(id || '').trim()).filter(Boolean))].sort();
  return `${String(lessonId || '').trim()}::${ids.join('+')}`;
}

const memoryCache = new Map<string, GrainCardCacheEntry>();
let hydratedFromStorage = false;

function getStorage(): Storage | null {
  try {
    const storage = (globalThis as any).localStorage;
    return storage && typeof storage.getItem === 'function' ? storage : null;
  } catch {
    return null;
  }
}

function capOptions(value: unknown, maxItems: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const clean = String(item || '').trim().slice(0, MAX_OPTION_CHARS);
    if (clean && !out.includes(clean)) out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** Validate + re-cap an untrusted persisted entry; null when unusable. */
function sanitizeEntry(raw: any, nowMs: number): GrainCardCacheEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const lessonId = String(raw.lessonId || '').trim();
  const recordingIds: string[] = Array.isArray(raw.recordingIds)
    ? [...new Set<string>(raw.recordingIds.map((id: any) => String(id || '').trim()).filter(Boolean))].sort()
    : [];
  const cachedAtMs = Number(raw.cachedAtMs);
  if (!lessonId || recordingIds.length === 0 || !Number.isFinite(cachedAtMs)) return null;
  if (nowMs - cachedAtMs > GRAIN_CARD_CACHE_TTL_MS || cachedAtMs > nowMs + 60 * 1000) return null;
  const title = String(raw.title || '').trim().slice(0, MAX_TITLE_CHARS);
  const explainedAr = String(raw.explainedAr || '').trim().slice(0, MAX_EXPLAINED_CHARS);
  // army22 #1: title/explainedAr are unused by the picker — a card
  // carrying only titlesDe/homeworkOptionsAr is still usable and must
  // cache/rehydrate instead of being dropped here.
  const homeworkOptionsAr = capOptions(raw.homeworkOptionsAr, MAX_HOMEWORK_OPTIONS);
  if (!title && !explainedAr && capOptions(raw.titlesDe, MAX_TITLE_OPTIONS).length === 0 && homeworkOptionsAr.length === 0) return null;
  const primaryRecordingId = recordingIds.includes(raw.primaryRecordingId)
    ? String(raw.primaryRecordingId)
    : recordingIds[0];
  const titlesDe = capOptions(raw.titlesDe, MAX_TITLE_OPTIONS);
  return {
    key: buildGrainCardCacheKey(lessonId, recordingIds),
    lessonId,
    recordingIds,
    primaryRecordingId,
    // Review20 #5: a card with zero German title options is never
    // complete — the AI may succeed on retry, so a reopen must re-check
    // instead of serving the empty card for the whole TTL. (Empty
    // homework options can be genuine and do not block completeness.)
    complete: raw.complete === true && titlesDe.length > 0,
    cachedAtMs,
    source:
      raw.source === 'transcript_analysis' || raw.source === 'recording_metadata'
        ? raw.source
        : 'grain_ai_summary',
    title,
    explainedAr,
    titlesDe,
    homeworkOptionsAr
  };
}

function pruneExpired(nowMs: number): void {
  for (const [key, entry] of memoryCache.entries()) {
    if (nowMs - entry.cachedAtMs > GRAIN_CARD_CACHE_TTL_MS) memoryCache.delete(key);
  }
}

/**
 * Dexie (IndexedDB) is the primary persisted home since 2026-12-20:
 * localStorage is essentially full, IndexedDB is not. Hydration stays
 * synchronous from the legacy localStorage copy (first run after the
 * switch), then this async pass merges whatever Dexie holds and, once
 * Dexie confirms it has the entries, drops the localStorage copy to
 * hand the space back. All best-effort; failures keep the old path.
 */
let dexieHydrationPromise: Promise<void> | null = null;
let dexieHydrationSettled = false;
// Review 2026-12-20: a clear that lands while the async Dexie read is
// still in flight must not be undone by that read merging the old
// entries back (Grain disconnect resurrecting cards). Tombstones skip
// any Dexie entry cached at or before the clear.
let clearedAllAtMs = 0;
const clearedLessonAtMs = new Map<string, number>();
function isTombstoned(entry: GrainCardCacheEntry): boolean {
  if (entry.cachedAtMs <= clearedAllAtMs) return true;
  const lessonClearedAt = clearedLessonAtMs.get(entry.lessonId);
  return lessonClearedAt !== undefined && entry.cachedAtMs <= lessonClearedAt;
}
function hydrateFromDexie(nowMs: number): void {
  if (dexieHydrationPromise) return;
  dexieHydrationPromise = (async () => {
    const stored = await dexieCacheGet<unknown>(GRAIN_CARD_CACHE_STORAGE_KEY);
    if (Array.isArray(stored)) {
      for (const item of [...stored].reverse()) {
        const entry = sanitizeEntry(item, nowMs);
        if (!entry || isTombstoned(entry)) continue;
        const existing = memoryCache.get(entry.key);
        // Dexie is authoritative: a newer Dexie entry beats a stale
        // legacy localStorage copy that was never removed.
        if (!existing || entry.cachedAtMs > existing.cachedAtMs) {
          memoryCache.delete(entry.key);
          memoryCache.set(entry.key, entry);
        }
      }
      pruneExpired(nowMs);
      while (memoryCache.size > GRAIN_CARD_CACHE_MAX_ENTRIES) {
        const oldest = memoryCache.keys().next().value;
        if (oldest === undefined) break;
        memoryCache.delete(oldest);
      }
    }
    // Migrate/refresh Dexie from memory, then free the localStorage copy.
    if (memoryCache.size > 0) {
      const ok = await dexieCachePut(
        GRAIN_CARD_CACHE_STORAGE_KEY,
        [...memoryCache.values()].reverse()
      );
      if (ok) {
        try {
          getStorage()?.removeItem(GRAIN_CARD_CACHE_STORAGE_KEY);
        } catch {
          // Space stays taken; Dexie copy is still authoritative.
        }
      }
    }
  })().catch(() => {
    // Cache only: never break the report flow. The stored promise
    // never rejects, so persist writes chained on it always run.
  });
  // Registered before any persist() chain, so chained writes re-run
  // with the settled flag already set.
  void dexieHydrationPromise.then(() => {
    dexieHydrationSettled = true;
  });
}

function hydrate(nowMs: number): void {
  if (hydratedFromStorage) return;
  hydratedFromStorage = true;
  hydrateFromDexie(nowMs);
  const storage = getStorage();
  if (!storage) return;
  try {
    const raw = storage.getItem(GRAIN_CARD_CACHE_STORAGE_KEY);
    if (!raw || raw.length > GRAIN_CARD_CACHE_MAX_SERIALIZED_CHARS * 2) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    // Persisted newest-first; insert oldest-first so Map order is LRU.
    for (const item of [...parsed].reverse()) {
      const entry = sanitizeEntry(item, nowMs);
      if (entry) memoryCache.set(entry.key, entry);
    }
    while (memoryCache.size > GRAIN_CARD_CACHE_MAX_ENTRIES) {
      const oldest = memoryCache.keys().next().value;
      if (oldest === undefined) break;
      memoryCache.delete(oldest);
    }
  } catch {
    // Corrupt payload: start empty, never break the report.
  }
}

/**
 * Best-effort persist, newest-first. On quota failure drop the oldest
 * half and retry once; if storage is still full the in-memory copy
 * alone serves this session. Never throws, never evicts other keys.
 */
function persist(): void {
  // Review 2026-12-20: a put/clear landing before the async Dexie
  // hydration merge must not overwrite Dexie with a snapshot that is
  // missing the not-yet-merged entries (that silently dropped every
  // Dexie-only card). Chain the write after hydration; the snapshot
  // is taken then, from the merged memory.
  if (dexieHydrationPromise && !dexieHydrationSettled && dexieCacheAvailable()) {
    // Interim localStorage copy so the entry survives an immediate
    // app kill; the chained Dexie write removes it again on success.
    persistToLocalStorage();
    void dexieHydrationPromise.then(() => persist());
    return;
  }
  // Dexie first (roomy IndexedDB); localStorage only as fallback when
  // IndexedDB is unavailable, so the full localStorage stops growing.
  if (!dexieCacheAvailable()) {
    persistToLocalStorage();
    return;
  }
  const entriesSnapshot = [...memoryCache.values()].reverse();
  void dexieCachePut(GRAIN_CARD_CACHE_STORAGE_KEY, entriesSnapshot)
    .then((ok) => {
      if (ok) {
        try {
          getStorage()?.removeItem(GRAIN_CARD_CACHE_STORAGE_KEY);
        } catch {
          // Ignore; Dexie holds the copy now.
        }
      } else {
        persistToLocalStorage();
      }
    })
    .catch(() => persistToLocalStorage());
}

function persistToLocalStorage(): void {
  const storage = getStorage();
  if (!storage) return;
  let entries = [...memoryCache.values()].reverse();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const serialized = JSON.stringify(entries);
      if (serialized.length > GRAIN_CARD_CACHE_MAX_SERIALIZED_CHARS) {
        entries = entries.slice(0, Math.max(1, Math.floor(entries.length / 2)));
        continue;
      }
      storage.setItem(GRAIN_CARD_CACHE_STORAGE_KEY, serialized);
      return;
    } catch {
      if (entries.length <= 1) return;
      entries = entries.slice(0, Math.max(1, Math.floor(entries.length / 2)));
    }
  }
}

/**
 * Cached card options for exactly this lesson + recording set, or
 * null. A hit touches LRU order in memory only (no storage write on
 * the open path — storage is nearly full).
 */
export function getCachedGrainCard(
  lessonId: string,
  recordingIds: string[],
  nowMs: number = Date.now()
): GrainCardCacheEntry | null {
  if (!lessonId || !Array.isArray(recordingIds) || recordingIds.length === 0) return null;
  hydrate(nowMs);
  pruneExpired(nowMs);
  const key = buildGrainCardCacheKey(lessonId, recordingIds);
  const hit = memoryCache.get(key);
  if (!hit) return null;
  memoryCache.delete(key);
  memoryCache.set(key, hit);
  return hit;
}

/**
 * Store the card options from a generated draft. Only drafts with a
 * composed AI summary are cacheable — a not-ready/failed draft must
 * never be served later as if it were the answer. Returns the stored
 * entry, or null when the draft is not cacheable.
 */
export function putCachedGrainCard(input: {
  lessonId: string;
  recordingIds: string[];
  draft: GrainEducationalDraft;
  complete: boolean;
  nowMs?: number;
}): GrainCardCacheEntry | null {
  const { lessonId, recordingIds, draft } = input;
  const nowMs = input.nowMs ?? Date.now();
  if (!lessonId || !Array.isArray(recordingIds) || recordingIds.length === 0 || !draft?.composedSummary) return null;
  hydrate(nowMs);
  pruneExpired(nowMs);
  const entry = sanitizeEntry(
    {
      lessonId,
      recordingIds,
      primaryRecordingId: draft.recordingId,
      complete: input.complete,
      cachedAtMs: nowMs,
      source: draft.source,
      title: draft.composedSummary.title,
      explainedAr: draft.composedSummary.explainedAr,
      titlesDe: draft.lectureTitleOptionsDe ?? draft.composedSummary.titlesDe ?? [],
      homeworkOptionsAr:
        draft.lectureHomeworkOptionsAr ?? draft.composedSummary.homeworkOptionsAr ?? []
    },
    nowMs
  );
  if (!entry) return null;
  // FIX165-I P2-2: never overwrite a cached card that has options
  // with one that has none (weak AI response destroying good options).
  const existing = memoryCache.get(entry.key);
  if (
    existing &&
    (existing.titlesDe.length > 0 || existing.homeworkOptionsAr.length > 0) &&
    entry.titlesDe.length === 0 &&
    entry.homeworkOptionsAr.length === 0
  ) {
    return existing;
  }
  memoryCache.delete(entry.key);
  memoryCache.set(entry.key, entry);
  while (memoryCache.size > GRAIN_CARD_CACHE_MAX_ENTRIES) {
    const oldest = memoryCache.keys().next().value;
    if (oldest === undefined) break;
    memoryCache.delete(oldest);
  }
  persist();
  return entry;
}

/** Rebuild the picker-facing draft shape from a cached entry. */
export function grainCardCacheEntryToDraft(entry: GrainCardCacheEntry): GrainEducationalDraft {
  const homeworkOptionsAr = [...entry.homeworkOptionsAr];
  const titlesDe = [...entry.titlesDe];
  return {
    recordingId: entry.primaryRecordingId,
    generatedAt: new Date(entry.cachedAtMs).toISOString(),
    source: entry.source,
    status: 'teacher_review_required',
    whatWasCoveredAr: entry.explainedAr,
    mainLearningObjectives: entry.title ? [entry.title] : [],
    importantExamples: [],
    topicsNeedingRevision: [],
    vocabulary: [],
    grammar: [],
    homework: [],
    composedSummary: {
      title: entry.title,
      explainedAr: entry.explainedAr,
      homeworkAr: homeworkOptionsAr.length > 0 ? homeworkOptionsAr.join('؛ ') : null,
      homeworkOptionsAr,
      titlesDe
    },
    composedSummarySource: 'ai',
    lectureTitleOptionsDe: titlesDe,
    lectureHomeworkOptionsAr: homeworkOptionsAr
  };
}

/** Drop every cached card (Grain disconnect), or one lesson's cards. */
export function clearGrainCardCache(lessonId?: string): void {
  hydrate(Date.now());
  if (lessonId) {
    clearedLessonAtMs.set(lessonId, Date.now());
    for (const [key, entry] of memoryCache.entries()) {
      if (entry.lessonId === lessonId) memoryCache.delete(key);
    }
    persist();
    return;
  }
  clearedAllAtMs = Date.now();
  memoryCache.clear();
  void dexieCacheDelete(GRAIN_CARD_CACHE_STORAGE_KEY).catch(() => false);
  const storage = getStorage();
  try {
    storage?.removeItem(GRAIN_CARD_CACHE_STORAGE_KEY);
  } catch {
    // Ignore storage errors; memory is already clear.
  }
}

export function getGrainCardCacheSizeForTesting(nowMs: number = Date.now()): number {
  hydrate(nowMs);
  pruneExpired(nowMs);
  return memoryCache.size;
}

/** Test hook: forget the in-memory copy (simulates an app restart). */
export function __resetGrainCardCacheMemoryForTesting(): void {
  memoryCache.clear();
  hydratedFromStorage = false;
  dexieHydrationPromise = null;
  dexieHydrationSettled = false;
  clearedAllAtMs = 0;
  clearedLessonAtMs.clear();
}
