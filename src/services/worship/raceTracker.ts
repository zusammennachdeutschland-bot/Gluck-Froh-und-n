/**
 * Worship race tracker + er4 shared board client.
 *
 * Same rules as er4 (Emad's app) so the two compete fairly:
 * 5 prayers + morning azkar + evening azkar + Quran wird + tasbih = 9,
 * + Al-Kahf on Friday = 10. Fasting is tracked/shown but scores 0,
 * exactly like er4. Scores are pushed to er4's public board worker
 * (no auth, same protocol er4 uses: POST put {pid,name,days,mask,prev?},
 * GET board?pid&name). The private Emad×Boda race key is deliberately
 * NOT used — this repo is public.
 *
 * Storage is tiny/device-local: last 120 days of small records.
 */
import {
  ADHAN_PRAYERS, computePrayerTimes, normalizeDateStr,
  type PrayerTimesOptions,
} from './prayerTimes';

export const RACE_BOARD_URL = 'https://er4-race.er4-mgr.workers.dev/';
/**
 * Review21 partial closed: the board name is FORCED to Abdo's exact
 * er4 row name «بودا». An editable name let a typo / second device
 * create a duplicate board row and split the race. Empty still means
 * "not joined / exited"; any non-empty name coerces to RACE_NAME at
 * every boundary (load, save, fetch, merge, push), so no caller —
 * UI, prayer card, Boody — can put another name on the board. A
 * legacy stored different name is queued as an owed `prev` cleanup
 * on load, so its old row is deleted by the next landed push.
 */
export const RACE_NAME = 'بودا';
// R23 R30: padded / ZWJ / bidi-control twins of a name hashed to a
// different pid and survived as distinct prev-name cleanups, so the
// board kept a duplicate row the cleanup never matched.
const canonicalRaceName = (v: unknown): string =>
  typeof v === 'string'
    ? Array.from(v.normalize('NFC')
        // R23 R38b: tatweel/diacritic twin 'بـُودا' never matched
        // forceRaceName 'بودا' — board row did not merge, prev dup.
        .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u0640\u064B-\u065F\u0670]/g, '')
        .replace(/\s+/g, ' ').trim()).slice(0, 40).join('')
    : '';
export function forceRaceName(name: string): string {
  // R23 R32: an invisible-only name (ZWSP/tatweel/diacritics) still
  // created a «بودا» board row — strip invisible marks first.
  const visible = String(name || '')
    .replace(/[\u200b-\u200f\u2060\ufeff\u0640\u064b-\u065f\u0670]/g, '')
    .replace(/\s+/g, ' ').trim();
  return visible ? RACE_NAME : '';
}
export const RACE_TRACK_KEY = 'gluck.worship.raceTrack.v1';
export const RACE_NAME_KEY = 'gluck.worship.raceName.v1';
export const RACE_PID_KEY = 'gluck.worship.racePid.v1';
/** Pending rename cleanups (`prev` rows) survive restarts (army28). */
export const RACE_PREV_NAMES_KEY = 'gluck.worship.racePrevNames.v1';
export const RACE_ITEM_NAMES = [
  'الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء',
  'أذكار الصباح', 'أذكار المساء', 'ورد القرآن', 'التسبيح',
] as const;

export interface RaceDay {
  /** 5 prayers: 0 not done, 1 on time, 2 late (both score 1, like er4). */
  p: number[];
  /** Azkar bits: 1 morning, 2 evening. */
  a: number;
  q: number;
  t: number;
  /** Al-Kahf (Friday point). */
  k: number;
  /** Fasting today — shown, never scored (er4 rule). */
  f: number;
  /** Suppression/tombstone mask (bits 0-4 prayers, 5-8
   * azkar/Quran/tasbih, 9 Kahf): a manual uncheck must stick —
   * auto-fill (army28) and the board OR-merge (crossC P2-2) used
   * to resurrect it. Re-marking clears the bit. */
  s?: number;
}
export type RaceStore = Record<string, RaceDay>;

export const emptyRaceDay = (): RaceDay => ({ p: [0, 0, 0, 0, 0], a: 0, q: 0, t: 0, k: 0, f: 0 });

/** Cairo calendar day `YYYY-MM-DD` (board days are Cairo days in er4).
 * Team36: an invalid Date threw RangeError here (render crash). */
export function cairoDateKey(now: Date = new Date()): string {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function shiftDateKey(key: string, days: number): string {
  // Team36: junk key / NaN days threw RangeError; an impossible
  // date (2026-02-31) silently rolled into March.
  const base = normalizeDateStr(key) ?? cairoDateKey();
  // Review23 R6: a huge finite shift overflowed Date and
  // toISOString() threw RangeError. ±100 years is beyond any caller.
  // R23 R31: Arabic-digit day counts ('٣') shifted by 0.
  const rawDays: unknown = days;
  const numDays = typeof rawDays === 'string' && rawDays.trim()
    ? Number(rawDays.trim()
      .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10)))
    : rawDays;
  const n = typeof numDays === 'number' && Number.isFinite(numDays)
    ? Math.max(-36600, Math.min(36600, Math.trunc(numDays))) : 0;
  const d = new Date(`${base}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const isFridayKey = (key: string): boolean => {
  // Review23 R6: an impossible key rolled into another month and
  // could score as a Friday (Kahf point / max 10 on a phantom day).
  // R23 R27: a padded/Arabic-digit Friday key scored max 9.
  const clean = normalizeDateStr(key);
  return !!clean && new Date(`${clean}T12:00:00Z`).getUTCDay() === 5;
};

// R23 R26: sanitizeDay accepts 1/'1'/true bits, but score/mask only
// counted exact 1/2 — a synced day scored less than it stored.
const raceBit = (v: unknown): boolean => v === 1 || v === true
  || (typeof v === 'string' && ['1', '١', 'true', 'yes', 'on', 'نعم']
    .includes(v.normalize('NFKC').trim().toLowerCase()));
const racePrayerDone = (v: unknown): boolean => raceBit(v) || v === 2
  || (typeof v === 'string' && ['2', '٢'].includes(v.trim()));
// R23 R31: a synced day with p as a digit string ('11111' /
// '١١٠٠٠') or Arabic azkar count ('٣') scored/stored as zero —
// the prayers the teacher marked vanished from the race.
const racePrayersOf = (p: unknown): unknown[] => {
  if (Array.isArray(p)) return p;
  if (typeof p === 'string') {
    return p.trim()
      .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
      .split('');
  }
  return [];
};
const raceAzkarOf = (v: unknown): number => {
  const raw = typeof v === 'string' && v.trim()
    ? Number(v.trim()
      .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10)))
    : Number(v);
  return Number.isInteger(raw) && raw > 0 ? raw : 0;
};

export function raceDayScore(day: RaceDay | undefined, key?: string): number {
  if (!day) return 0;
  // Team36: a corrupt in-memory day (p not an array, a NaN) threw
  // here and in raceMask — score/mask must never crash a render.
  const prayers = racePrayersOf(day.p);
  // R23 R19: a corrupt a=-1 set both azkar bits; string q/t ('false')
  // counted as done.
  const azkar = raceAzkarOf(day.a);
  let score = prayers.slice(0, 5).filter(racePrayerDone).length
    + (azkar & 1 ? 1 : 0) + (azkar & 2 ? 1 : 0)
    + (raceBit(day.q) ? 1 : 0) + (raceBit(day.t) ? 1 : 0);
  // Kahf counts only on Friday (er4 deducts it on other days).
  if (raceBit(day.k) && key && isFridayKey(key)) score += 1;
  return Math.min(score, key && isFridayKey(key) ? 10 : 9);
}

export const raceDayMax = (key: string): number => (isFridayKey(key) ? 10 : 9);

/** 9-bit mask of today's items, same bit order as er4's board. */
export function raceMask(day: RaceDay | undefined): number {
  if (!day) return 0;
  let m = 0;
  const prayers = racePrayersOf(day.p);
  const azkar = raceAzkarOf(day.a);
  prayers.slice(0, 5).forEach((v, i) => { if (racePrayerDone(v)) m |= 1 << i; });
  if (azkar & 1) m |= 1 << 5;
  if (azkar & 2) m |= 1 << 6;
  if (raceBit(day.q)) m |= 1 << 7;
  if (raceBit(day.t)) m |= 1 << 8;
  return m;
}

function sanitizeDay(raw: unknown): RaceDay {
  const d = emptyRaceDay();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<RaceDay>;
  const rawPrayers = racePrayersOf(r.p);
  if (rawPrayers.length) d.p = [0, 1, 2, 3, 4].map((i) => {
    const cell: unknown = rawPrayers[i];
    // R23 R38: 'نعم'/'true'/fullwidth cells scored via raceBit but
    // sanitised to 0 — the stored day lost prayers the score counted.
    if (racePrayerDone(cell) && !raceBit(cell)) return 2;
    if (raceBit(cell)) return 1;
    const v = Math.floor(Number(typeof cell === 'string'
      ? cell.trim().replace(/[٠-٩۰-۹]/g,
        (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
      : cell) || 0);
    return v === 1 || v === 2 ? v : 0;
  });
  // Review23 R22: a=-1 & 3 set BOTH azkar bits and q/t/k/f:'false'
  // (truthy string) sanitised to done — corrupt storage scored 5
  // points nobody earned. Only exact 1/'1'/true count, like the
  // score/mask readers already require.
  const bit = (v: unknown): number => raceBit(v) ? 1 : 0;
  d.a = raceAzkarOf(r.a) & 3;
  d.q = bit(r.q); d.t = bit(r.t); d.k = bit(r.k); d.f = bit(r.f);
  const suppressedRaw = raceAzkarOf(r.s);
  const suppressed =
    Number.isInteger(suppressedRaw) && suppressedRaw > 0
      ? suppressedRaw & 0b1111111111
      : 0;
  if (suppressed) d.s = suppressed; // absent when zero (stored shape unchanged)
  return d;
}

export function normalizeRaceStore(raw: unknown): RaceStore {
  if (!raw || typeof raw !== 'object') return {};
  const out: RaceStore = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    // Review23: real calendar dates only — 2026-02-31 sorted into the
    // 120-day window and could evict a real day / score as a phantom.
    // R23 R26: a padded day key was dropped with the whole day.
    const cleanKey = normalizeDateStr(key);
    if (!cleanKey) continue;
    out[cleanKey] = sanitizeDay(value);
  }
  const keep = Object.keys(out).sort().slice(-120);
  const trimmed: RaceStore = {};
  keep.forEach((k) => { trimmed[k] = out[k]; });
  return trimmed;
}

/** Pure patch of one day (keeps 120-day trim). */
export function patchRaceDay(store: RaceStore, key: string, fn: (d: RaceDay) => RaceDay): RaceStore {
  // Team36: an impossible/junk key was silently dropped by
  // normalize while callers reported success. No-op, same ref, so
  // callers can tell nothing landed.
  // R23 R27: normalizeRaceStore accepted a padded key (R26) but
  // patch/toggle/can-mark rejected it — the mark silently vanished.
  const cleanKey = normalizeDateStr(key);
  if (!cleanKey) return store;
  const cur = store[cleanKey] ?? store[key];
  const base: RaceDay = {
    ...(cur ?? emptyRaceDay()),
    p: Array.isArray(cur?.p) ? [...cur.p] : [0, 0, 0, 0, 0],
  };
  return normalizeRaceStore({ ...store, [cleanKey]: fn(base) });
}

/**
 * Prayer-name -> index in RaceDay.p (same order as RACE_ITEM_NAMES).
 * Sunrise is deliberately absent: it is a time marker, not one of the
 * 5 tracked/scored prayers, so it can never be marked prayed.
 */
export const RACE_PRAYER_INDEX: Readonly<Record<string, number>> = {
  fajr: 0, dhuhr: 1, asr: 2, maghrib: 3, isha: 4,
};

/**
 * Review21: a prayer whose time has not come yet is NOT markable
 * (card + today's tracker checklist) — race points for Isha at noon
 * were earnable. Past days stay backfillable; future days never.
 * Unmarking an already-marked future prayer (legacy/other device)
 * stays allowed: the guard blocks marking, never unmarking.
 */
export function canMarkRacePrayer(
  dayKey: string,
  prayerIndex: number,
  now: Date = new Date(),
  options: PrayerTimesOptions = {},
): boolean {
  // F3: index/date validity first — a past day used to accept index 5
  // (the sunrise slot) and impossible dates like 2026-02-31, so a
  // stray caller could mark a non-prayer / phantom day.
  if (!Number.isInteger(prayerIndex) || prayerIndex < 0
    || prayerIndex >= ADHAN_PRAYERS.length) return false;
  const cleanDay = normalizeDateStr(dayKey);
  if (!cleanDay) return false;
  const todayKey = cairoDateKey(now);
  if (cleanDay < todayKey) return true;
  if (cleanDay > todayKey) return false;
  const name = ADHAN_PRAYERS[prayerIndex];
  return computePrayerTimes(cleanDay, options).times[name].getTime()
    <= now.getTime();
}

/**
 * Home prayer-card quick mark, on the SAME store the tracker checklist
 * and the race score from (no duplicate state): tap toggles prayed
 * today — unmarked -> 1 (on time, the tracker's first state; the
 * tracker tap can still move it to 2 = late), marked (1 or 2) -> 0,
 * so a retap unmarks. When `guard` is given (the card always gives
 * it), marking a not-yet-due prayer returns null; unmarking always
 * works. Returns null for a non-tracked name (sunrise).
 */
export function toggleRacePrayer(
  store: RaceStore, key: string, prayerName: string,
  guard?: { now: Date; options?: PrayerTimesOptions },
): RaceStore | null {
  // R23 R19: a padded/cased prayer name (' Fajr ') marked nothing.
  const cleanName = typeof prayerName === 'string'
    ? prayerName.trim().toLowerCase()
    : '';
  const i = Object.prototype.hasOwnProperty.call(RACE_PRAYER_INDEX, cleanName)
    ? RACE_PRAYER_INDEX[cleanName]
    : undefined;
  if (i === undefined) return null;
  // Team36: junk/impossible key returned a store with nothing
  // marked (fake success); a future day could be marked by any
  // caller that forgot the guard. Unmarking a legacy future mark
  // stays allowed.
  const cleanKey = normalizeDateStr(key);
  if (!cleanKey) return null;
  const marked = (Array.isArray(store[cleanKey]?.p) ? store[cleanKey].p[i] : 0) ?? 0;
  if (marked === 0 && cleanKey > cairoDateKey(guard?.now)) return null;
  if (guard && marked === 0
    && !canMarkRacePrayer(cleanKey, i, guard.now, guard.options)) {
    return null;
  }
  return patchRaceDay(store, cleanKey, (d) => {
    const p = [...d.p];
    const unmarking = (p[i] ?? 0) > 0;
    p[i] = unmarking ? 0 : 1;
    // CrossC P2-2 tombstone: an offline unmark was resurrected by
    // the board merge OR-ing the stale mask bit back in.
    const s = unmarking ? (d.s ?? 0) | (1 << i) : (d.s ?? 0) & ~(1 << i);
    return { ...d, p, s };
  });
}

/** Last 8 Cairo days of scores, the exact window er4 pushes. */
export function raceBoardDays(store: RaceStore, todayKey: string = cairoDateKey()): Record<string, number> {
  todayKey = normalizeDateStr(todayKey) ?? cairoDateKey();
  const days: Record<string, number> = {};
  for (let i = 0; i < 8; i++) {
    const key = shiftDateKey(todayKey, -i);
    days[key] = raceDayScore(store[key], key);
  }
  return days;
}

// --- storage wrappers (never throw) ----------------------------------------
export interface RaceStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
function defaultStorage(): RaceStorageLike | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}
// Review20 P2-8: localStorage is essentially full on Abdo's phone, so
// writes can throw quota. The in-memory copies are the session truth:
// load* must never hand back an older stored copy over newer marks
// (the 30s board sync used to revert the board that way), and the UI
// can surface raceStorageHealthy()===false instead of faking "saved".
let cachedStore: RaceStore | null = null;
let cachedName: string | null = null;
// CrossC P3-2: per-key health. One shared flag let a successful
// race-name save hide the card's "mark not saved" warning while
// the store itself was still unpersisted (and vice versa).
let storeHealthy = true;
let nameHealthy = true;
let prevNamesHealthy = true;
/** Race STORE persistence only (card/tracker warnings). */
export function raceStorageHealthy(): boolean { return storeHealthy; }
/** Race name + owed-rename persistence (rename UI warning). */
export function raceNameStorageHealthy(): boolean {
  return nameHealthy && prevNamesHealthy;
}
/** CrossC P3-2 recovery: re-attempt persisting the in-memory
 * store (e.g. after the user freed space) so warnings clear on
 * truth, not on an unrelated write. No-op when already healthy
 * or nothing is cached. Returns store health. */
export function retryPersistRaceStore(
  storage: RaceStorageLike | null = defaultStorage(),
): boolean {
  if (storeHealthy || !cachedStore || storage !== cacheStorage) {
    return storeHealthy;
  }
  return saveRaceStore(cachedStore, storage);
}
// Pass2 P3: the in-memory cache must not ignore a DIFFERENT storage
// or an external write to the same storage (wipe/restore in-session
// used to resurrect the old name/scores). Track the raw value last
// seen per key: if storage now holds something else, it changed
// behind us and wins; if it holds what we last saw, our (possibly
// quota-failed) cache is newer and wins.
let lastSeenStoreRaw: string | null | undefined;
let lastSeenNameRaw: string | null | undefined;
let cacheStorage: RaceStorageLike | null | undefined;

function rawOf(storage: RaceStorageLike | null, key: string): string | null {
  try { return storage?.getItem(key) ?? null; } catch { return null; }
}

export function loadRaceStore(storage: RaceStorageLike | null = defaultStorage()): RaceStore {
  if (storage !== cacheStorage) {
    cacheStorage = storage;
    cachedStore = null;
    cachedName = null;
    lastSeenStoreRaw = undefined;
    lastSeenNameRaw = undefined;
  }
  const raw = rawOf(storage, RACE_TRACK_KEY);
  if (cachedStore && raw === lastSeenStoreRaw) return cachedStore;
  lastSeenStoreRaw = raw;
  try {
    cachedStore = normalizeRaceStore(raw ? JSON.parse(raw) : null);
  } catch { cachedStore = {}; }
  return cachedStore;
}
export function saveRaceStore(storeInput: RaceStore, storage: RaceStorageLike | null = defaultStorage()): boolean {
  // Review23: normalize on save too — an unsanitized store (Boody /
  // board merge) used to persist junk days/values that load then
  // served from cache verbatim until an external write.
  const store = normalizeRaceStore(storeInput);
  cacheStorage = storage;
  cachedStore = store;
  if (!storage) { storeHealthy = false; return false; }
  const raw = JSON.stringify(store);
  try {
    storage.setItem(RACE_TRACK_KEY, raw);
    lastSeenStoreRaw = raw;
    storeHealthy = true;
    return true;
  } catch {
    // Remember what storage still holds so load keeps our cache
    // until an external write actually changes it.
    lastSeenStoreRaw = rawOf(storage, RACE_TRACK_KEY);
    storeHealthy = false;
    return false;
  }
}
export function loadRaceName(storage: RaceStorageLike | null = defaultStorage()): string {
  if (storage !== cacheStorage) {
    cacheStorage = storage;
    cachedStore = null;
    cachedName = null;
    lastSeenStoreRaw = undefined;
    lastSeenNameRaw = undefined;
  }
  const raw = rawOf(storage, RACE_NAME_KEY);
  if (cachedName !== null && raw === lastSeenNameRaw) return cachedName;
  lastSeenNameRaw = raw;
  // Team36: slice(0,20) truncated a longer legacy name, so the
  // owed prev-deletion named a row that never existed and the real
  // old row stayed on the board forever. Keep up to the board cap.
  const stored = (raw || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  cachedName = forceRaceName(stored);
  if (stored && stored !== RACE_NAME) {
    // Legacy different name: owe the board a prev-deletion of that
    // row (persisted, survives restart) and heal the stored value.
    // Best-effort: quota failure keeps the coerced cache authoritative
    // for this session (raw === lastSeenNameRaw above).
    const prevs = loadRacePrevNames(storage);
    if (!prevs.includes(stored)) {
      saveRacePrevNames([...prevs, stored], storage);
    }
    try {
      storage?.setItem(RACE_NAME_KEY, RACE_NAME);
      lastSeenNameRaw = RACE_NAME;
    } catch { /* coerced cache wins until an external write */ }
  }
  return cachedName;
}
export function saveRaceName(name: string, storage: RaceStorageLike | null = defaultStorage()): string {
  // Forced «بودا» (see RACE_NAME): joining under any typed name lands
  // on the one board row; clearing still exits.
  const clean = forceRaceName(name);
  cacheStorage = storage;
  cachedName = clean;
  if (!storage) {
    // Pass2 P3: no storage = NOT healthy (was: marked healthy and
    // hid the storage warning banner).
    nameHealthy = false;
    return clean;
  }
  try {
    storage.setItem(RACE_NAME_KEY, clean);
    lastSeenNameRaw = clean;
    nameHealthy = true;
  } catch {
    lastSeenNameRaw = rawOf(storage, RACE_NAME_KEY);
    nameHealthy = false;
  }
  return clean;
}
let pidFallback = '';
let cachedPid = '';
let cachedPidStorage: RaceStorageLike | null | undefined;
/** Stable pid derived from the race name: if the pid write throws
 * quota, a per-session random pid made a NEW board row every restart
 * (review20 P2-8). Name-derived is identical across restarts. */
export function deterministicRacePid(name: string): string {
  name = canonicalRaceName(name);
  let h1 = 0x811c9dc5; let h2 = 0x01000193;
  for (let i = 0; i < name.length; i++) {
    h1 = Math.imul(h1 ^ name.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 + name.charCodeAt(i), 31) >>> 0;
  }
  return `gluck-${h1.toString(36)}${h2.toString(36)}`;
}
export function racePid(storage: RaceStorageLike | null = defaultStorage()): string {
  // Pass2 P3: once resolved, the pid is stable for the session even
  // if the name changes while its storage write keeps failing (a
  // name-derived pid changed on rename and made a second board row
  // despite prevName). Predictability note: the board is public and
  // its GET already lists every pid, so derivation is not a secret.
  if (cachedPid && storage === cachedPidStorage) return cachedPid;
  const name = loadRaceName(storage);
  const remember = (pid: string): string => {
    cachedPid = pid;
    cachedPidStorage = storage;
    return pid;
  };
  if (!storage) {
    if (name) return remember(deterministicRacePid(name));
    if (!pidFallback) pidFallback = `anon-${Math.random().toString(36).slice(2, 14)}`;
    return remember(pidFallback);
  }
  try {
    let v = storage?.getItem(RACE_PID_KEY) || '';
    if (!v) {
      v = name ? deterministicRacePid(name)
        : (globalThis.crypto?.randomUUID?.()
          ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`)
          .replace(/[^a-z0-9-]/gi, '');
      storage?.setItem(RACE_PID_KEY, v);
    }
    pidFallback = v;
    return remember(v);
  } catch {
    // Pid write failure: deterministic fallback covers it; it
    // must not flip the store/name health flags (crossC P3-2).
    if (name) return remember(deterministicRacePid(name));
    if (!pidFallback) pidFallback = `anon-${Math.random().toString(36).slice(2, 14)}`;
    return remember(pidFallback);
  }
}


// --- pending rename cleanups (army28 race-name orphan) ----------------------
// prevName lived only in RaceSection memory: closing the app (or the
// section) before the rename push landed orphaned the old-name row
// forever. Persist the owed prevs; clear only after a landed push.
/** Team36: one sanitizer for owed prevs — dedupe, drop blanks,
 * junk. («بودا» itself round-trips; RaceSection sync clears a
 * prev equal to the current name — Review23.) */
export function sanitizeRacePrevNames(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const x of raw) {
    if (typeof x !== 'string') continue;
    const name = canonicalRaceName(x);
    if (name && !out.includes(name)) out.push(name);
    if (out.length >= 5) break;
  }
  return out;
}
export function loadRacePrevNames(
  storage: RaceStorageLike | null = defaultStorage(),
): string[] {
  try {
    const raw = storage?.getItem(RACE_PREV_NAMES_KEY);
    return sanitizeRacePrevNames(raw ? JSON.parse(raw) : []);
  } catch { return []; }
}
export function saveRacePrevNames(
  prevs: string[],
  storage: RaceStorageLike | null = defaultStorage(),
): boolean {
  if (!storage) { prevNamesHealthy = false; return false; }
  try {
    storage.setItem(
      RACE_PREV_NAMES_KEY, JSON.stringify(sanitizeRacePrevNames(prevs)));
    prevNamesHealthy = true;
    return true;
  } catch { prevNamesHealthy = false; return false; }
}

// --- board client ------------------------------------------------------------
export interface BoardPlayer {
  pid: string; name: string; today: number; week: number; total: number;
  seen: number; mask?: number;
  /** Per-day scores when the worker sends them (merge source). */
  days?: Record<string, number>;
}
export interface BoardResponse { players: BoardPlayer[]; show: boolean; me?: string; isOwner?: boolean }

/**
 * Army28 board validation: the worker payload was trusted verbatim —
 * a non-string name crashed ranking (localeCompare), NaN scores
 * poisoned the sort, duplicate pids broke React keys, an unbounded
 * mask lit phantom items. Sanitize/clamp/dedupe everything; drop
 * entries without a usable pid+name.
 */
// R23 R33: board scores as Arabic/fullwidth digit strings read 0
// via Number(), so merge imported nothing and the next push
// lowered the board. Booleans are not scores.
const raceNumber = (v: unknown): number => {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string' || !v.trim()) return NaN;
  return Number(v.trim().normalize('NFKC')
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10)));
};
export function validateBoardResponse(raw: unknown): BoardResponse {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const clamp = (v: unknown, max: number): number => {
    const n = Math.floor(raceNumber(v) || 0);
    return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0;
  };
  const byPid = new Map<string, BoardPlayer>();
  // Team36: slice(0,200) in board order could drop MY row (or the
  // leaders) on a crowded public board, so merge missed my scores
  // and the next push overwrote them. Scan wider (still capped),
  // dedupe, then keep the top 200 by total plus my row.
  const list = Array.isArray(data.players) ? data.players.slice(0, 5000) : [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const r = entry as Record<string, unknown>;
    const pid = typeof r.pid === 'string' ? r.pid.trim().slice(0, 80) : '';
    const name = canonicalRaceName(r.name);
    if (!pid || !name) continue;
    const days: Record<string, number> = {};
    if (r.days && typeof r.days === 'object') {
      // Fix165 K (team16 P3): the board is unauthenticated — cap the
      // scan AND the kept set. A huge days object was iterated in
      // validation and again in merge; only the newest 16 valid
      // date keys can matter (push window is 8).
      const valid: Array<[string, number]> = [];
      let scanned = 0;
      // Review23 R6: future day keys (2099-…) sorted newest and
      // evicted every real day from the 16 kept, so merge imported
      // nothing and the next push lowered the board. Board days are
      // Cairo days; allow one day of clock skew, drop the rest.
      // The scan cap also let 128 junk keys placed first hide the
      // real days behind them — scan wider, still bounded.
      const maxKey = shiftDateKey(cairoDateKey(), 1);
      for (const [k, v] of Object.entries(r.days as Record<string, unknown>)) {
        if (++scanned > 4096) break;
        const cleanK = normalizeDateStr(k);
        if (cleanK && cleanK <= maxKey) valid.push([cleanK, clamp(v, 10)]);
      }
      valid.sort((a, b) => (a[0] < b[0] ? 1 : -1));
      for (const [k, v] of valid.slice(0, 16)) days[k] = v;
    }
    // Fix165 K (team16 P3): seen was the one unclamped field — a
    // finite-but-huge value (1e20) made new Date(seen) invalid and
    // cairoDateKey threw RangeError during RaceSection render.
    const seenRaw = Math.floor(raceNumber(r.seen)); // R39: Arabic-digit seen dropped
    const seen = Number.isFinite(seenRaw) && seenRaw > 0
      && seenRaw <= Date.now() + 15 * 60 * 1000 ? seenRaw : 0;
    const player: BoardPlayer = {
      pid, name,
      today: clamp(r.today, 10),
      week: clamp(r.week, 80),
      total: clamp(r.total, 100000),
      seen,
      // R22: mask:-1 & 511 lit every item; a negative/fractional
      // mask is corrupt, not a full day.
      mask: Number.isInteger(raceNumber(r.mask))
        ? Math.max(0, raceNumber(r.mask)) & 0b111111111 : undefined,
      ...(Object.keys(days).length ? { days } : {}),
    };
    const prev = byPid.get(pid);
    if (!prev) { byPid.set(pid, player); continue; }
    // Team36: duplicate pid rows — keep the best of BOTH. The old
    // higher-total-wins rule dropped the other row's mask/days,
    // so merge lost today's marks and pushed the loss back.
    const daysMerged: Record<string, number> = { ...(prev.days ?? {}) };
    for (const [k, v] of Object.entries(player.days ?? {})) {
      daysMerged[k] = Math.max(daysMerged[k] ?? 0, v);
    }
    byPid.set(pid, {
      pid,
      name: player.total >= prev.total ? player.name : prev.name,
      today: Math.max(prev.today, player.today),
      week: Math.max(prev.week, player.week),
      total: Math.max(prev.total, player.total),
      seen: Math.max(prev.seen, player.seen),
      mask: prev.mask === undefined ? player.mask
        : player.mask === undefined ? prev.mask
        : prev.mask | player.mask,
      ...(Object.keys(daysMerged).length ? { days: daysMerged } : {}),
    });
  }
  const me = typeof data.me === 'string' ? data.me.trim().slice(0, 80) || undefined : undefined;
  let players = [...byPid.values()];
  if (players.length > 200) {
    players.sort((a, b) => b.total - a.total);
    const kept = players.slice(0, 200);
    const mine = me ? byPid.get(me) : undefined;
    if (mine && !kept.includes(mine)) kept.push(mine);
    players = kept;
  }
  return {
    players,
    // R37: board show/isOwner as 'نعم'/'true' hid the board / owner row.
    // Army: garbage 'yes'/'on' from the unauthenticated board must not
    // flip visibility/ownership — only the server's own spellings count.
    show: data.show === true || data.show === 1
      || (typeof data.show === 'string' && ['1', 'true', 'نعم'].includes(data.show.trim().toLowerCase())),
    me,
    isOwner: data.isOwner === true || data.isOwner === 1
      || (typeof data.isOwner === 'string' && ['1', 'true', 'نعم'].includes(data.isOwner.trim().toLowerCase())),
  };
}

/**
 * Army28 P2 second-device overwrite: opening worship on the PC (or a
 * fresh phone) pushed its empty/stale store over the scores the
 * other device had already put on the board. Before any push the
 * caller fetches the board and merges MY row (same name — 'بودا'
 * must stay identical on both devices) into the local store: today's
 * mask is OR-ed in (respecting a manual-uncheck suppression), and
 * per-day scores, when the worker sends them, raise past days to at
 * least the board value by filling bits in item order. Returns the
 * merged store (same reference when nothing changed).
 */
export function mergeRaceBoardIntoStore(
  store: RaceStore,
  board: BoardResponse,
  name: string,
  todayKey: string = cairoDateKey(),
  options: { now?: Date } = {},
): RaceStore {
  // Team36: exited/not-joined (empty name) must merge NOTHING —
  // an unvalidated empty-name row matched forceRaceName('') and
  // imported a stranger's day into the local store.
  if (!forceRaceName(name)) return store;
  todayKey = normalizeDateStr(todayKey) ?? cairoDateKey(options.now);
  // NOTE (team36, checked): today's mask/score import can show a
  // not-yet-due prayer checked when the board score came from
  // another device — that is the F3 score-preservation invariant
  // (never lower the board on push); UI marking stays guarded.
  // F3: my own pid row first — name-only matching merged a same-name
  // stranger's row (anyone can join as «بودا») into the local store
  // and then pushed it as mine. Name match stays the fallback for
  // boards that do not report `me`.
  const mePid = typeof board.me === 'string' ? board.me.trim() : '';
  const mine = board.players.find((p) => mePid
      && typeof p.pid === 'string' && p.pid.trim() === mePid)
    ?? board.players.find((p) => canonicalRaceName(p.name) === forceRaceName(name));
  if (!mine) return store;
  let next = store;
  const fillDayToScore = (key: string, target: number) => {
    const cur = next[key] ?? emptyRaceDay();
    if (raceDayScore(cur, key) >= target) return;
    const d: RaceDay = { ...cur, p: Array.isArray(cur.p) ? [...cur.p] : [0, 0, 0, 0, 0] };
    // CrossC P2-2: never refill a tombstoned (manually unchecked)
    // bit from a stale board score — past-day unmarks resurrected.
    const suppressed = cur.s ?? 0;
    // Fill in checklist order; Friday Kahf last (only scores then).
    for (let i = 0; i < 5 && raceDayScore(d, key) < target; i++) {
      if (!d.p[i] && !(suppressed & (1 << i))) d.p[i] = 1;
    }
    if (raceDayScore(d, key) < target && !(d.a & 1) && !(suppressed & (1 << 5))) d.a |= 1;
    if (raceDayScore(d, key) < target && !(d.a & 2) && !(suppressed & (1 << 6))) d.a |= 2;
    if (raceDayScore(d, key) < target && !d.q && !(suppressed & (1 << 7))) d.q = 1;
    if (raceDayScore(d, key) < target && !d.t && !(suppressed & (1 << 8))) d.t = 1;
    if (raceDayScore(d, key) < target && isFridayKey(key) && !d.k
      && !(suppressed & (1 << 9))) d.k = 1;
    next = patchRaceDay(next, key, () => d);
  };
  if (mine.days) {
    // F3: only the last-8-days board window may import — older keys
    // (stale worker data) created phantom history and could evict a
    // real day from the 120-day store trim.
    const windowStart = shiftDateKey(todayKey, -7);
    for (const [rawKey, rawScore] of Object.entries(mine.days)) {
      // R23 R33: variant keys (Arabic/padded/slash/fullwidth)
      // string-compared outside the window and were dropped.
      const key = normalizeDateStr(rawKey);
      const score = raceNumber(rawScore);
      if (key && Number.isFinite(score) && key >= windowStart && key <= todayKey) {
        fillDayToScore(key, Math.max(0, Math.min(10, Math.floor(score))));
      }
    }
  }
  const boardMaskRaw = raceNumber(mine.mask);
  const boardToday = raceNumber(mine.today);
  if (Number.isInteger(boardMaskRaw)) {
    const mask = Math.max(0, boardMaskRaw) & 0b111111111;
    const cur = next[todayKey] ?? emptyRaceDay();
    const suppressed = cur.s ?? 0;
    const d: RaceDay = { ...cur, p: Array.isArray(cur.p) ? [...cur.p] : [0, 0, 0, 0, 0] };
    for (let i = 0; i < 5; i++) {
      if ((mask >> i) & 1 && !d.p[i] && !(suppressed & (1 << i))) d.p[i] = 1;
    }
    if ((mask >> 5) & 1 && !(suppressed & (1 << 5))) d.a |= 1;
    if ((mask >> 6) & 1 && !(suppressed & (1 << 6))) d.a |= 2;
    if ((mask >> 7) & 1 && !(suppressed & (1 << 7))) d.q = 1;
    if ((mask >> 8) & 1 && !(suppressed & (1 << 8))) d.t = 1;
    if (raceMask(d) !== raceMask(cur)) {
      next = patchRaceDay(next, todayKey, () => d);
    }
    // F3: the mask has no Kahf bit, so a Friday Kahf-only day (or any
    // board today score above the mask) was dropped here and the
    // next push lowered the board. Top up to the board score too.
    if (boardToday > raceDayScore(next[todayKey], todayKey)) {
      fillDayToScore(todayKey, Math.min(10, Math.floor(boardToday)));
    }
  } else if (boardToday > raceDayScore(next[todayKey], todayKey)) {
    fillDayToScore(todayKey, Math.min(10, Math.floor(boardToday)));
  }
  return next;
}


let lastSentBody = '';
let lastSentAt = 0;

/** Pass3 P2-5: board requests time out — a hung POST used to block
 * every later push behind pushChain for the whole session. */
export const RACE_FETCH_TIMEOUT_MS = 10000;
/** Identical bodies resend after this long (worker data loss must
 * not leave the row missing until the score changes). */
export const RACE_RESEND_AFTER_MS = 5 * 60 * 1000;

export function shouldSendRaceBody(
  body: string, lastBody: string, lastAt: number, now: number,
): boolean {
  if (body !== lastBody) return true;
  // R39: Arabic/fullwidth stamps read NaN and forced a resend.
  const last = typeof lastAt === 'string' ? raceNumber(lastAt) : lastAt;
  const at = typeof now === 'string' ? raceNumber(now) : now;
  // R23 R30: NaN/future last-send stamps wedged the periodic resend
  // off forever (now - NaN and now - future are never >= interval).
  if (!Number.isFinite(last) || !Number.isFinite(at) || last > at) return true;
  return at - last >= RACE_RESEND_AFTER_MS;
}

/** Run `work` under a hard deadline: aborts AND rejects even if the
 * underlying fetch ignores the signal, so callers never hang. The
 * deadline covers the WHOLE work — pass4 P3-4: the board GET used
 * to race only fetch() and then await r.json() unbounded, so a
 * headers-then-stall body hung the sync spinner indefinitely. */
export async function raceWithDeadline<T>(
  work: (signal: AbortSignal | undefined) => Promise<T>,
  timeoutMs: number = RACE_FETCH_TIMEOUT_MS,
): Promise<T> {
  const controller = typeof AbortController !== 'undefined'
    ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      work(controller?.signal),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          try { controller?.abort(); } catch { /* noop */ }
          reject(new Error('race board timeout'));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** fetch with a hard deadline (headers leg; see raceWithDeadline). */
export async function fetchRaceWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit = {},
  timeoutMs: number = RACE_FETCH_TIMEOUT_MS,
): Promise<Response> {
  return raceWithDeadline(
    (signal) => fetchFn(url, signal ? { ...init, signal } : init),
    timeoutMs,
  );
}
type PushArgs = [RaceStore, string, string[], typeof fetch];

/** Pass5 P3-1: rename cleanups (`prev`) must survive coalescing.
 * A checklist tap replacing the trailing rename push used to drop
 * `prevName`, so the worker never deleted the old-name row — and
 * the sync caller saw the trailing success and forgot the rename.
 * Merge instead: every not-yet-landed prev rides the latest push
 * (two coalesced renames A→B→C owe BOTH row deletions; the wire
 * protocol carries one `prev` per put, so runRacePush sends one
 * put per prev — same endpoint/fields, no protocol change). A prev
 * equal to the latest name is dropped (renamed back — never delete
 * the current row). */
export function mergeRacePrevNames(
  existing: string[], incoming: string[], name: string,
): string[] {
  // R23 R30: raw merge kept padded/junk prevs and resurrected the
  // current name as its own cleanup (deleting the live row).
  const current = canonicalRaceName(name);
  return sanitizeRacePrevNames([
    ...(Array.isArray(existing) ? existing : []),
    ...(Array.isArray(incoming) ? incoming : []),
  ]).filter((prev) => prev !== current);
}

async function runRacePush(
  store: RaceStore, rawName: string, prevNames: string[], fetchFn: typeof fetch,
): Promise<boolean> {
  const name = forceRaceName(rawName);
  if (!name) return false;
  const todayKey = cairoDateKey();
  const base = {
    pid: racePid(), name,
    days: raceBoardDays(store, todayKey),
    mask: raceMask(store[todayKey]),
  };
  const prevs = mergeRacePrevNames([], prevNames, name);
  // No prev: exactly the old single put. With prevs: one put each.
  const bodies = (prevs.length ? prevs : ['']).map((prev) => JSON.stringify(
    prev ? { ...base, prev } : base,
  ));
  for (const body of bodies) {
    if (!shouldSendRaceBody(body, lastSentBody, lastSentAt, Date.now())) {
      continue;
    }
    try {
      const r = await fetchRaceWithTimeout(fetchFn, `${RACE_BOARD_URL}put`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body,
      });
      if (!r.ok) return false;
      lastSentBody = body; lastSentAt = Date.now();
    } catch { return false; }
  }
  return true;
}

// Pass4 P3-4: coalesce like worshipSync — one running push + one
// trailing slot holding only the LATEST args. Every checklist tap
// used to enqueue a full POST; on a bad network each stale body
// burned the full 10s timeout before the latest score was sent.
let pushRunning: Promise<boolean> | null = null;
let pushTrailingArgs: PushArgs | null = null;
let pushTrailingPromise: Promise<boolean> | null = null;
let pushTrailingResolve: ((ok: boolean) => void) | null = null;

/** Push today's snapshot; deduped, serialized and coalesced
 * (review20 P3-15: overlapping fetches let an older body landing
 * last leave the board stale). Returns true when the board has it. */
export function pushRaceBoard(
  store: RaceStore,
  rawName: string,
  prevName = '',
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  const name = forceRaceName(rawName);
  const args: PushArgs = [
    store, name, mergeRacePrevNames([], [prevName], name), fetchFn,
  ];
  if (pushRunning) {
    // Pass5 P3-1: latest store/name win, but a superseded trailing
    // rename's prev is merged in, never dropped.
    if (pushTrailingArgs) {
      args[2] = mergeRacePrevNames(pushTrailingArgs[2], args[2], name);
    }
    pushTrailingArgs = args;
    if (!pushTrailingPromise) {
      pushTrailingPromise = new Promise<boolean>((resolve) => {
        pushTrailingResolve = resolve;
      });
    }
    return pushTrailingPromise;
  }
  pushRunning = (async (): Promise<boolean> => {
    try {
      let result = await runRacePush(...args);
      let landedPrevs = args[2];
      while (pushTrailingArgs) {
        const next = pushTrailingArgs;
        const resolve = pushTrailingResolve;
        pushTrailingArgs = null;
        pushTrailingPromise = null;
        pushTrailingResolve = null;
        // Pass5 P3-1: a FAILED push's prev was never deleted on the
        // board — carry it into the trailing push (the running
        // caller resolves with the trailing result, so without this
        // it would forget the rename on a prev-less success).
        if (!result) {
          next[2] = mergeRacePrevNames(landedPrevs, next[2], next[1]);
        }
        result = await runRacePush(...next);
        landedPrevs = next[2];
        resolve?.(result);
      }
      return result;
    } catch {
      // runRacePush catches fetch errors; this guards the rest so a
      // trailing caller can never hang on an unresolved promise.
      const resolve = pushTrailingResolve;
      pushTrailingArgs = null;
      pushTrailingPromise = null;
      pushTrailingResolve = null;
      resolve?.(false);
      return false;
    }
  })().finally(() => { pushRunning = null; });
  return pushRunning;
}

export async function fetchRaceBoard(
  rawName: string,
  fetchFn: typeof fetch = fetch,
  timeoutMs: number = RACE_FETCH_TIMEOUT_MS,
): Promise<BoardResponse> {
  const name = forceRaceName(rawName);
  // Pass4 P3-4: fetch AND body read inside the one deadline.
  const data = await raceWithDeadline(async (signal) => {
    const r = await fetchFn(
      `${RACE_BOARD_URL}board?pid=${encodeURIComponent(racePid())}&name=${encodeURIComponent(name)}`,
      signal ? { cache: 'no-store', signal } : { cache: 'no-store' },
    );
    if (!r.ok) throw new Error('board');
    return (await r.json()) as BoardResponse;
  }, timeoutMs);
  return validateBoardResponse(data);
}

/**
 * Fix165 K (team16 P2+P3): the ONLY safe way to push from a tap.
 * The prayer card and WorshipView.applyRace used to push their
 * local store directly, so a stale second device (PC dashboard
 * card, fresh phone) overwrote the other device's 8-day board
 * window — the Army28 overwrite, reintroduced by card marking.
 * Fetch the board first, merge MY row into the LATEST local store
 * (getter re-read at push time, so a tap that landed while the
 * fetch was in flight is never regressed by this push), adopt the
 * merged superset locally via onMerged, then push. If the board
 * cannot be read, skip the push entirely (next tap/sync retries)
 * rather than risk lowering the board.
 */
export async function pushRaceBoardMerged(
  getStore: () => RaceStore,
  rawName: string,
  options: {
    prevName?: string;
    fetchFn?: typeof fetch;
    onMerged?: (merged: RaceStore) => void;
  } = {},
): Promise<boolean> {
  const name = forceRaceName(rawName);
  if (!name) return false;
  const fetchFn = options.fetchFn ?? fetch;
  let board: BoardResponse;
  try {
    board = await fetchRaceBoard(name, fetchFn);
  } catch {
    return false;
  }
  const latest = getStore();
  const merged = mergeRaceBoardIntoStore(latest, board, name, cairoDateKey());
  if (merged !== latest) options.onMerged?.(merged);
  return pushRaceBoard(merged, name, options.prevName ?? '', fetchFn);
}
