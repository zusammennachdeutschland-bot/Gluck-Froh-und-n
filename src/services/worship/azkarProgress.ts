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
import { getAzkar, getZikr, type AzkarPeriod } from './azkarData';
import { normalizeDateStr } from './prayerTimes';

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
  // Team36: invalid Date produced 'NaN-NaN-NaN' as the day key.
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) now = new Date();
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
  return { date: normalizeDateStr(date) ?? localDateKey(), morning: {}, evening: {} };
}

function sanitizeCounts(period: AzkarPeriod, raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    const zikr = getZikr(period, id);
    if (!zikr) continue; // unknown/renamed id: drop, don't carry junk forever
    // R23 R24: padded stored id key was kept verbatim (reader looks up
    // the clean id, count lost) and a numeric-string count dropped.
    const n = Math.floor(azkarNum(value));
    if (!Number.isFinite(n) || n <= 0) continue;
    out[zikr.id] = Math.max(out[zikr.id] || 0, Math.min(n, zikr.repeat));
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
  // R23 R26: a padded stored date read as another day and wiped
  // today's counts (tasbih got this fix in R24, azkar did not).
  // R23 R27: Arabic-digit stored/today keys too (normalizeDateStr).
  const storedDate = normalizeDateStr(r.date) ?? '';
  const cleanToday = normalizeDateStr(today) ?? localDateKey();
  if (storedDate !== cleanToday) return emptyAzkarProgress(cleanToday);
  today = cleanToday;
  return {
    date: today,
    morning: sanitizeCounts('morning', r.morning),
    evening: sanitizeCounts('evening', r.evening),
  };
}

// R23 R19: getZikr/getAzkar canonicalize period/id (R16), but the
// writers/readers here used the raw values — a padded period created
// a stray ' Morning ' key in the stored record and the real counter
// never moved; a null progress threw; counts above the repeat target
// were reported verbatim.
// R23 R34: getAzkar learned Arabic periods in R29 but the progress
// helpers did not — 'صباح' counts read 0 and taps were no-ops;
// Arabic-digit counts ('٢') dropped in sanitize/set.
const azkarNum = (v: unknown): number =>
  typeof v === 'number' ? v
  : typeof v === 'string' && v.trim()
    ? Number(v.normalize('NFKC').trim()
        .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10)))
    : NaN;
const cleanPeriod = (period: unknown): AzkarPeriod | null => {
  const key = typeof period === 'string'
    ? period.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase() : '';
  if (['morning', 'صباح', 'الصباح', 'أذكار الصباح', 'اذكار الصباح', 'أذكار صباح', 'اذكار صباح'].includes(key)) return 'morning';
  if (['evening', 'مساء', 'المساء', 'أذكار المساء', 'اذكار المساء', 'أذكار مساء', 'اذكار مساء'].includes(key)) return 'evening';
  return null;
};
const cleanId = (id: unknown): string =>
  typeof id === 'string'
    ? id.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase() : '';

export function azkarCount(
  progress: AzkarProgress,
  period: AzkarPeriod,
  id: string,
): number {
  const clean = cleanPeriod(period);
  if (!clean) return 0;
  // Team36: a corrupt count (negative/NaN/float) flowed into
  // completion percents (negative %) and ate the next tap.
  const bucket = progress?.[clean] && typeof progress[clean] === 'object'
    ? progress[clean] : {};
  const rawCount = bucket[cleanId(id)]
    ?? Object.entries(bucket).find(([k]) => cleanId(k) === cleanId(id))?.[1];
  const n = Math.floor(azkarNum(rawCount) || 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const zikr = getZikr(clean, cleanId(id));
  return zikr ? Math.min(n, zikr.repeat) : n;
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
  const clean = cleanPeriod(period);
  const zikr = clean ? getZikr(clean, cleanId(id)) : undefined;
  if (!clean || !zikr) return progress;
  const base = normalizeAzkarProgress(
    progress,
    normalizeDateStr(progress?.date) ?? undefined,
  );
  // Team36: NaN count silently DELETED the entry; junk is a no-op.
  // R23 R26: a numeric-string count (sync) was a silent no-op too.
  const numCount = azkarNum(count);
  if (typeof numCount !== 'number' || Number.isNaN(numCount)) {
    return progress && typeof progress === 'object' ? progress : base;
  }
  const clamped = Math.max(0, Math.min(Math.floor(numCount) || 0, zikr.repeat));
  const next = { ...base[clean] };
  if (clamped === 0) delete next[zikr.id];
  else next[zikr.id] = clamped;
  return { ...base, [clean]: next };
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
  // R23 R7: a junk period added a stray key to the stored record.
  const clean = cleanPeriod(period);
  const base = normalizeAzkarProgress(
    progress,
    normalizeDateStr(progress?.date) ?? undefined,
  );
  if (clean) return { ...base, [clean]: {} };
  if (period) return progress && typeof progress === 'object' ? progress : base;
  return emptyAzkarProgress(base.date);
}

export function azkarCompletion(
  progress: AzkarProgress,
  period: AzkarPeriod,
): AzkarCompletion {
  // R23 R14: direct indexing bypassed getAzkar's prototype guard —
  // '__proto__'/'constructor' resolved to a non-iterable and threw.
  const list = getAzkar(period);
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
  progressInput: AzkarProgress,
  storage: AzkarStorageLike | null = defaultStorage(),
): boolean {
  // Team36: shape-only check kept an impossible date (2026-02-31)
  // as the record day; load then reset it as "another day".
  const progress = normalizeAzkarProgress(progressInput,
    normalizeDateStr(progressInput?.date) ?? undefined);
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
