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
export function loadRaceStore(storage: RaceStorageLike | null = defaultStorage()): RaceStore {
  if (!storage) return {};
  try {
    const raw = storage.getItem(RACE_TRACK_KEY);
    return normalizeRaceStore(raw ? JSON.parse(raw) : null);
  } catch { return {}; }
}
export function saveRaceStore(store: RaceStore, storage: RaceStorageLike | null = defaultStorage()): boolean {
  if (!storage) return false;
  try { storage.setItem(RACE_TRACK_KEY, JSON.stringify(store)); return true; } catch { return false; }
}
export function loadRaceName(storage: RaceStorageLike | null = defaultStorage()): string {
  try { return (storage?.getItem(RACE_NAME_KEY) || '').trim().slice(0, 20); } catch { return ''; }
}
export function saveRaceName(name: string, storage: RaceStorageLike | null = defaultStorage()): string {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, 20);
  try { storage?.setItem(RACE_NAME_KEY, clean); } catch { /* keep in memory */ }
  return clean;
}
let pidFallback = '';
export function racePid(storage: RaceStorageLike | null = defaultStorage()): string {
  if (!storage) {
    if (!pidFallback) pidFallback = `anon-${Math.random().toString(36).slice(2, 14)}`;
    return pidFallback;
  }
  try {
    let v = storage?.getItem(RACE_PID_KEY) || '';
    if (!v) {
      v = (globalThis.crypto?.randomUUID?.()
        ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`)
        .replace(/[^a-z0-9-]/gi, '');
      storage?.setItem(RACE_PID_KEY, v);
    }
    return v;
  } catch {
    if (!pidFallback) pidFallback = `anon-${Math.random().toString(36).slice(2, 14)}`;
    return pidFallback;
  }
}

// --- board client ------------------------------------------------------------
export interface BoardPlayer {
  pid: string; name: string; today: number; week: number; total: number;
  seen: number; mask?: number;
}
export interface BoardResponse { players: BoardPlayer[]; show: boolean; me?: string; isOwner?: boolean }

let lastSentBody = '';
/** Push today's snapshot; deduped. Returns true when the board has it. */
export async function pushRaceBoard(
  store: RaceStore,
  name: string,
  prevName = '',
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  if (!name) return false;
  const todayKey = cairoDateKey();
  const body = JSON.stringify({
    pid: racePid(), name,
    days: raceBoardDays(store, todayKey),
    mask: raceMask(store[todayKey]),
    ...(prevName && prevName !== name ? { prev: prevName } : {}),
  });
  if (body === lastSentBody) return true;
  const r = await fetchFn(`${RACE_BOARD_URL}put`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body,
  });
  if (r.ok) { lastSentBody = body; return true; }
  return false;
}

export async function fetchRaceBoard(
  name: string,
  fetchFn: typeof fetch = fetch,
): Promise<BoardResponse> {
  const r = await fetchFn(
    `${RACE_BOARD_URL}board?pid=${encodeURIComponent(racePid())}&name=${encodeURIComponent(name)}`,
    { cache: 'no-store' },
  );
  if (!r.ok) throw new Error('board');
  const data = (await r.json()) as BoardResponse;
  return { players: Array.isArray(data.players) ? data.players : [], show: !!data.show, me: data.me, isOwner: data.isOwner };
}
