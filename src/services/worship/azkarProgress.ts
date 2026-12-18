/**
 * Per-day azkar counter progress.
 *
 * Storage is deliberately TINY (the app's localStorage is essentially full):
 * one key holding `{ date, morning: {id: count}, evening: {id: count} }`,
 * only ids actually tapped, counts clamped to each zikr's repeat target.
 * A new Cairo calendar day resets everything — no history is kept.
 * Cairo (not device-local) so azkar/Quran/race/tasbih all share one
 * day boundary on PC/travel (review20 P3-12).
 *
 * All state transitions are pure functions (testable without a browser);
 * the load/save wrappers take an injectable storage and never throw
 * (a full/blocked localStorage must not break the counter UI).
 */
import { AZKAR_BY_PERIOD, getZikr, type AzkarPeriod } from './azkarData';

export const AZKAR_PROGRESS_STORAGE_KEY = 'gluck.worship.azkarProgress.v1';

export interface AzkarProgress {
  /** Cairo calendar day this record belongs to, `YYYY-MM-DD`. */
  date: string;
  morning: Record<string, number>;
  evening: Record<string, number>;
}

export interface AzkarCompletion {
  /** Azkar whose counter reached the repeat target. */
  done: number;
  /** Total azkar in the period. */
  total: number;
  /** done/total as 0–100, rounded to a whole number. */
  percent: number;
  /** Sum of tapped counts (clamped per zikr). */
  completedRepeats: number;
  /** Sum of repeat targets. */
  totalRepeats: number;
  /** completedRepeats/totalRepeats as 0–100, rounded (smoother for x100). */
  repeatPercent: number;
}

export interface AzkarStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Cairo `YYYY-MM-DD` — azkar reset at Cairo midnight, same day
 * boundary as the race tracker they feed (review20 P3-12). Name kept
 * for existing callers/tests. */
export function localDateKey(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(now);
  } catch {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

export function emptyAzkarProgress(date: string = localDateKey()): AzkarProgress {
  return { date, morning: {}, evening: {} };
}

function sanitizeCounts(period: AzkarPeriod, raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    const zikr = getZikr(period, id);
    if (!zikr) continue; // unknown/renamed id: drop, don't carry junk forever
    const n = typeof value === 'number' ? Math.floor(value) : NaN;
    if (!Number.isFinite(n) || n <= 0) continue;
    out[id] = Math.min(n, zikr.repeat);
  }
  return out;
}

/**
 * Coerce anything (parsed JSON, null, garbage) into a valid record for
 * `today`. A record from another day resets to empty — that IS the daily
 * reset; there is no separate cron/timer.
 */
export function normalizeAzkarProgress(
  raw: unknown,
  today: string = localDateKey(),
): AzkarProgress {
  if (!raw || typeof raw !== 'object') return emptyAzkarProgress(today);
  const r = raw as Partial<AzkarProgress>;
  if (r.date !== today) return emptyAzkarProgress(today);
  return {
    date: today,
    morning: sanitizeCounts('morning', r.morning),
    evening: sanitizeCounts('evening', r.evening),
  };
}

export function azkarCount(
  progress: AzkarProgress,
  period: AzkarPeriod,
  id: string,
): number {
  return progress[period][id] ?? 0;
}

export function isZikrDone(
  progress: AzkarProgress,
  period: AzkarPeriod,
  id: string,
): boolean {
  const zikr = getZikr(period, id);
  return !!zikr && azkarCount(progress, period, id) >= zikr.repeat;
}

/** Set one counter (clamped 0..repeat; 0 removes the entry). Pure. */
export function setAzkarCount(
  progress: AzkarProgress,
  period: AzkarPeriod,
  id: string,
  count: number,
): AzkarProgress {
  const zikr = getZikr(period, id);
  if (!zikr) return progress;
  const clamped = Math.max(0, Math.min(Math.floor(count) || 0, zikr.repeat));
  const next = { ...progress[period] };
  if (clamped === 0) delete next[id];
  else next[id] = clamped;
  return { ...progress, [period]: next };
}

/** One tap on the counter. Stays at the target once done. Pure. */
export function incrementAzkar(
  progress: AzkarProgress,
  period: AzkarPeriod,
  id: string,
): AzkarProgress {
  return setAzkarCount(progress, period, id, azkarCount(progress, period, id) + 1);
}

/** Mark a zikr fully done (long-press / "done" affordance). Pure. */
export function completeZikr(
  progress: AzkarProgress,
  period: AzkarPeriod,
  id: string,
): AzkarProgress {
  const zikr = getZikr(period, id);
  return zikr ? setAzkarCount(progress, period, id, zikr.repeat) : progress;
}

/** Clear one period (or both when omitted), keeping the same date. Pure. */
export function resetAzkarProgress(
  progress: AzkarProgress,
  period?: AzkarPeriod,
): AzkarProgress {
  if (period) return { ...progress, [period]: {} };
  return emptyAzkarProgress(progress.date);
}

export function azkarCompletion(
  progress: AzkarProgress,
  period: AzkarPeriod,
): AzkarCompletion {
  const list = AZKAR_BY_PERIOD[period];
  let done = 0;
  let completedRepeats = 0;
  let totalRepeats = 0;
  for (const zikr of list) {
    const count = Math.min(azkarCount(progress, period, zikr.id), zikr.repeat);
    completedRepeats += count;
    totalRepeats += zikr.repeat;
    if (count >= zikr.repeat) done += 1;
  }
  const total = list.length;
  return {
    done,
    total,
    percent: total ? Math.round((done / total) * 100) : 0,
    completedRepeats,
    totalRepeats,
    repeatPercent: totalRepeats
      ? Math.round((completedRepeats / totalRepeats) * 100)
      : 0,
  };
}

// --- storage wrappers (never throw) ----------------------------------------

function defaultStorage(): AzkarStorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

// CrossC P3-5: session cache like raceTracker — quota-failed
// counts used to revert on section switch (load re-read storage).
// Cache wins while storage raw is unchanged; an external write
// (raw changed) wins over the cache.
let cachedProgress: AzkarProgress | null = null;
let lastSeenRaw: string | null | undefined;
let cacheStorage: AzkarStorageLike | null | undefined;
function rawOf(storage: AzkarStorageLike | null): string | null {
  try { return storage?.getItem(AZKAR_PROGRESS_STORAGE_KEY) ?? null; } catch { return null; }
}

export function loadAzkarProgress(
  storage: AzkarStorageLike | null = defaultStorage(),
  now: Date = new Date(),
): AzkarProgress {
  const today = localDateKey(now);
  if (storage !== cacheStorage) {
    cacheStorage = storage; cachedProgress = null; lastSeenRaw = undefined;
  }
  const raw = rawOf(storage);
  if (cachedProgress && raw === lastSeenRaw) {
    cachedProgress = normalizeAzkarProgress(cachedProgress, today);
    return cachedProgress;
  }
  lastSeenRaw = raw;
  try {
    cachedProgress = normalizeAzkarProgress(raw ? JSON.parse(raw) : null, today);
  } catch {
    cachedProgress = emptyAzkarProgress(today);
  }
  return cachedProgress;
}

/** Returns false when storage is missing/full — caller keeps in-memory state. */
export function saveAzkarProgress(
  progress: AzkarProgress,
  storage: AzkarStorageLike | null = defaultStorage(),
): boolean {
  cacheStorage = storage;
  cachedProgress = progress;
  if (!storage) return false;
  const raw = JSON.stringify(progress);
  try {
    storage.setItem(AZKAR_PROGRESS_STORAGE_KEY, raw);
    lastSeenRaw = raw;
    return true;
  } catch {
    lastSeenRaw = rawOf(storage);
    return false;
  }
}
