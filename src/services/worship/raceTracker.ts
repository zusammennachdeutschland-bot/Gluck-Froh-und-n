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
export const RACE_BOARD_URL = 'https://er4-race.er4-mgr.workers.dev/';
export const RACE_TRACK_KEY = 'gluck.worship.raceTrack.v1';
export const RACE_NAME_KEY = 'gluck.worship.raceName.v1';
export const RACE_PID_KEY = 'gluck.worship.racePid.v1';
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
let storageHealthy = true;
export function raceStorageHealthy(): boolean { return storageHealthy; }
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
  if (!storage) { storageHealthy = false; return false; }
  const raw = JSON.stringify(store);
  try {
    storage.setItem(RACE_TRACK_KEY, raw);
    lastSeenStoreRaw = raw;
    storageHealthy = true;
    return true;
  } catch {
    // Remember what storage still holds so load keeps our cache
    // until an external write actually changes it.
    lastSeenStoreRaw = rawOf(storage, RACE_TRACK_KEY);
    storageHealthy = false;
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
    storageHealthy = false;
    return clean;
  }
  try {
    storage.setItem(RACE_NAME_KEY, clean);
    lastSeenNameRaw = clean;
    storageHealthy = true;
  } catch {
    lastSeenNameRaw = rawOf(storage, RACE_NAME_KEY);
    storageHealthy = false;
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
    storageHealthy = false;
    if (name) return remember(deterministicRacePid(name));
    if (!pidFallback) pidFallback = `anon-${Math.random().toString(36).slice(2, 14)}`;
    return remember(pidFallback);
  }
}

// --- board client ------------------------------------------------------------
export interface BoardPlayer {
  pid: string; name: string; today: number; week: number; total: number;
  seen: number; mask?: number;
}
export interface BoardResponse { players: BoardPlayer[]; show: boolean; me?: string; isOwner?: boolean }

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
  return { players: Array.isArray(data.players) ? data.players : [], show: !!data.show, me: data.me, isOwner: data.isOwner };
}
