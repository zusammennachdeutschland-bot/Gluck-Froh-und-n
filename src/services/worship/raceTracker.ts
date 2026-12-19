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
  ADHAN_PRAYERS, computePrayerTimes, type PrayerTimesOptions,
} from './prayerTimes';

export const RACE_BOARD_URL = 'https://er4-race.er4-mgr.workers.dev/';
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

/** Cairo calendar day `YYYY-MM-DD` (board days are Cairo days in er4). */
export function cairoDateKey(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function shiftDateKey(key: string, days: number): string {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const isFridayKey = (key: string): boolean =>
  new Date(`${key}T12:00:00Z`).getUTCDay() === 5;

export function raceDayScore(day: RaceDay | undefined, key?: string): number {
  if (!day) return 0;
  let score = day.p.slice(0, 5).filter((x) => x > 0).length
    + (day.a & 1 ? 1 : 0) + (day.a & 2 ? 1 : 0)
    + (day.q ? 1 : 0) + (day.t ? 1 : 0);
  // Kahf counts only on Friday (er4 deducts it on other days).
  if (day.k && key && isFridayKey(key)) score += 1;
  return Math.min(score, key && isFridayKey(key) ? 10 : 9);
}

export const raceDayMax = (key: string): number => (isFridayKey(key) ? 10 : 9);

/** 9-bit mask of today's items, same bit order as er4's board. */
export function raceMask(day: RaceDay | undefined): number {
  if (!day) return 0;
  let m = 0;
  day.p.slice(0, 5).forEach((v, i) => { if (v > 0) m |= 1 << i; });
  if (day.a & 1) m |= 1 << 5;
  if (day.a & 2) m |= 1 << 6;
  if (day.q) m |= 1 << 7;
  if (day.t) m |= 1 << 8;
  return m;
}

function sanitizeDay(raw: unknown): RaceDay {
  const d = emptyRaceDay();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<RaceDay>;
  if (Array.isArray(r.p)) d.p = [0, 1, 2, 3, 4].map((i) => {
    const v = Math.floor(Number(r.p?.[i]) || 0);
    return v === 1 || v === 2 ? v : 0;
  });
  d.a = (Number(r.a) || 0) & 3;
  d.q = r.q ? 1 : 0; d.t = r.t ? 1 : 0; d.k = r.k ? 1 : 0; d.f = r.f ? 1 : 0;
  const suppressed = (Number(r.s) || 0) & 0b1111111111;
  if (suppressed) d.s = suppressed; // absent when zero (stored shape unchanged)
  return d;
}

export function normalizeRaceStore(raw: unknown): RaceStore {
  if (!raw || typeof raw !== 'object') return {};
  const out: RaceStore = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(key)) out[key] = sanitizeDay(value);
  }
  const keep = Object.keys(out).sort().slice(-120);
  const trimmed: RaceStore = {};
  keep.forEach((k) => { trimmed[k] = out[k]; });
  return trimmed;
}

/** Pure patch of one day (keeps 120-day trim). */
export function patchRaceDay(store: RaceStore, key: string, fn: (d: RaceDay) => RaceDay): RaceStore {
  return normalizeRaceStore({ ...store, [key]: fn({ ...(store[key] ?? emptyRaceDay()), p: [...(store[key]?.p ?? [0, 0, 0, 0, 0])] }) });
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
  const todayKey = cairoDateKey(now);
  if (dayKey < todayKey) return true;
  if (dayKey > todayKey) return false;
  const name = ADHAN_PRAYERS[prayerIndex];
  if (!name) return false;
  return computePrayerTimes(dayKey, options).times[name].getTime()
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
  const i = RACE_PRAYER_INDEX[prayerName];
  if (i === undefined) return null;
  if (guard && (store[key]?.p[i] ?? 0) === 0
    && !canMarkRacePrayer(key, i, guard.now, guard.options)) {
    return null;
  }
  return patchRaceDay(store, key, (d) => {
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
export function saveRaceStore(store: RaceStore, storage: RaceStorageLike | null = defaultStorage()): boolean {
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
  cachedName = (raw || '').trim().slice(0, 20);
  return cachedName;
}
export function saveRaceName(name: string, storage: RaceStorageLike | null = defaultStorage()): string {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, 20);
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
export function loadRacePrevNames(
  storage: RaceStorageLike | null = defaultStorage(),
): string[] {
  try {
    const raw = storage?.getItem(RACE_PREV_NAMES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && !!x.trim())
        .map((x) => x.trim().slice(0, 20)).slice(0, 5)
      : [];
  } catch { return []; }
}
export function saveRacePrevNames(
  prevs: string[],
  storage: RaceStorageLike | null = defaultStorage(),
): boolean {
  if (!storage) { prevNamesHealthy = false; return false; }
  try {
    storage.setItem(RACE_PREV_NAMES_KEY, JSON.stringify(prevs.slice(0, 5)));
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
export function validateBoardResponse(raw: unknown): BoardResponse {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const clamp = (v: unknown, max: number): number => {
    const n = Math.floor(Number(v) || 0);
    return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0;
  };
  const byPid = new Map<string, BoardPlayer>();
  const list = Array.isArray(data.players) ? data.players.slice(0, 200) : [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const r = entry as Record<string, unknown>;
    const pid = typeof r.pid === 'string' ? r.pid.trim().slice(0, 80) : '';
    const name = typeof r.name === 'string' ? r.name.trim().slice(0, 40) : '';
    if (!pid || !name) continue;
    const days: Record<string, number> = {};
    if (r.days && typeof r.days === 'object') {
      // Fix165 K (team16 P3): the board is unauthenticated — cap the
      // scan AND the kept set. A huge days object was iterated in
      // validation and again in merge; only the newest 16 valid
      // date keys can matter (push window is 8).
      const valid: Array<[string, number]> = [];
      let scanned = 0;
      for (const [k, v] of Object.entries(r.days as Record<string, unknown>)) {
        if (++scanned > 128) break;
        if (/^\d{4}-\d{2}-\d{2}$/.test(k)) valid.push([k, clamp(v, 10)]);
      }
      valid.sort((a, b) => (a[0] < b[0] ? 1 : -1));
      for (const [k, v] of valid.slice(0, 16)) days[k] = v;
    }
    // Fix165 K (team16 P3): seen was the one unclamped field — a
    // finite-but-huge value (1e20) made new Date(seen) invalid and
    // cairoDateKey threw RangeError during RaceSection render.
    const seenRaw = Math.floor(Number(r.seen));
    const seen = Number.isFinite(seenRaw) && seenRaw > 0
      && seenRaw <= Date.now() + 15 * 60 * 1000 ? seenRaw : 0;
    const player: BoardPlayer = {
      pid, name,
      today: clamp(r.today, 10),
      week: clamp(r.week, 80),
      total: clamp(r.total, 100000),
      seen,
      mask: typeof r.mask === 'number' && Number.isFinite(r.mask)
        ? Math.floor(r.mask) & 0b111111111 : undefined,
      ...(Object.keys(days).length ? { days } : {}),
    };
    const prev = byPid.get(pid);
    if (!prev || player.total >= prev.total) byPid.set(pid, player);
  }
  return {
    players: [...byPid.values()],
    show: data.show === true,
    me: typeof data.me === 'string' ? data.me.slice(0, 80) : undefined,
    isOwner: data.isOwner === true,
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
): RaceStore {
  const mine = board.players.find((p) => p.name === name)
    ?? board.players.find((p) => board.me && p.pid === board.me);
  if (!mine) return store;
  let next = store;
  const fillDayToScore = (key: string, target: number) => {
    const cur = next[key] ?? emptyRaceDay();
    if (raceDayScore(cur, key) >= target) return;
    const d: RaceDay = { ...cur, p: [...cur.p] };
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
    for (const [key, score] of Object.entries(mine.days)) {
      if (key <= todayKey) fillDayToScore(key, score);
    }
  }
  if (typeof mine.mask === 'number') {
    const cur = next[todayKey] ?? emptyRaceDay();
    const suppressed = cur.s ?? 0;
    const d: RaceDay = { ...cur, p: [...cur.p] };
    for (let i = 0; i < 5; i++) {
      if ((mine.mask >> i) & 1 && !d.p[i] && !(suppressed & (1 << i))) d.p[i] = 1;
    }
    if ((mine.mask >> 5) & 1 && !(suppressed & (1 << 5))) d.a |= 1;
    if ((mine.mask >> 6) & 1 && !(suppressed & (1 << 6))) d.a |= 2;
    if ((mine.mask >> 7) & 1 && !(suppressed & (1 << 7))) d.q = 1;
    if ((mine.mask >> 8) & 1 && !(suppressed & (1 << 8))) d.t = 1;
    if (raceMask(d) !== raceMask(cur)) {
      next = patchRaceDay(next, todayKey, () => d);
    }
  } else if (mine.today > raceDayScore(next[todayKey], todayKey)) {
    fillDayToScore(todayKey, mine.today);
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
  return body !== lastBody || now - lastAt >= RACE_RESEND_AFTER_MS;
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
  const merged: string[] = [];
  for (const prev of [...existing, ...incoming]) {
    if (prev && prev !== name && !merged.includes(prev)) merged.push(prev);
  }
  return merged;
}

async function runRacePush(
  store: RaceStore, name: string, prevNames: string[], fetchFn: typeof fetch,
): Promise<boolean> {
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
  name: string,
  prevName = '',
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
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
  name: string,
  fetchFn: typeof fetch = fetch,
  timeoutMs: number = RACE_FETCH_TIMEOUT_MS,
): Promise<BoardResponse> {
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
  name: string,
  options: {
    prevName?: string;
    fetchFn?: typeof fetch;
    onMerged?: (merged: RaceStore) => void;
  } = {},
): Promise<boolean> {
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
