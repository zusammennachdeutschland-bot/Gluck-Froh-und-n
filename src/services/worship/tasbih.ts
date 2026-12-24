/**
 * Tasbih counter (السبحة / العدّاد).
 *
 * Storage is deliberately TINY (the app's localStorage is essentially
 * full): one small key holding today's phrase/target/round count/daily
 * total. A new Cairo day zeroes the counts but keeps the chosen phrase
 * and target. Pure transitions, injectable storage, never throws.
 *
 * Race link: reaching a daily total of 33 (one standard round) feeds
 * the race tracker's tasbih bit (`t`) — see WorshipView.
 */
import { cairoDateKey } from './raceTracker';

export const TASBIH_STORAGE_KEY = 'gluck.worship.tasbih.v1';
/** Daily total that earns the race tasbih point. */
export const TASBIH_RACE_THRESHOLD = 33;

export interface TasbihPhrase {
  id: string;
  text: string;
}

export const TASBIH_PHRASES: readonly TasbihPhrase[] = [
  { id: 'subhanallah', text: 'سُبْحَانَ الله' },
  { id: 'alhamdulillah', text: 'الْحَمْدُ لِلَّه' },
  { id: 'allahu-akbar', text: 'اللهُ أَكْبَر' },
  { id: 'la-ilaha-illallah', text: 'لَا إِلَهَ إِلَّا الله' },
  { id: 'astaghfirullah', text: 'أَسْتَغْفِرُ الله' },
  { id: 'salawat', text: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّد' },
];

/** 33 / 100, or 0 = free counting (no round target). */
export type TasbihTarget = 33 | 100 | 0;
export const TASBIH_TARGETS: readonly TasbihTarget[] = [33, 100, 0];

export interface TasbihState {
  /** Cairo day `YYYY-MM-DD` the counts belong to. */
  date: string;
  phraseId: string;
  target: TasbihTarget;
  /** Count in the current round (resets on phrase/target change). */
  count: number;
  /** Total taps today, all phrases. */
  total: number;
}

export function emptyTasbih(
  date: string = cairoDateKey(),
  phraseId = TASBIH_PHRASES[0].id,
  target: TasbihTarget = 33,
): TasbihState {
  return { date, phraseId, target, count: 0, total: 0 };
}

const validPhrase = (id: unknown): string =>
  TASBIH_PHRASES.some((p) => p.id === id) ? (id as string) : TASBIH_PHRASES[0].id;

const validTarget = (v: unknown): TasbihTarget =>
  v === 100 ? 100 : v === 0 ? 0 : 33;

const clampCount = (v: unknown): number => {
  const n = Math.floor(Number(v) || 0);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 100000) : 0;
};

/** Coerce anything into a valid record; another day zeroes the counts. */
export function normalizeTasbih(raw: unknown, today: string = cairoDateKey()): TasbihState {
  if (!raw || typeof raw !== 'object') return emptyTasbih(today);
  const r = raw as Partial<TasbihState>;
  const phraseId = validPhrase(r.phraseId);
  const target = validTarget(r.target);
  if (r.date !== today) return emptyTasbih(today, phraseId, target);
  return {
    date: today,
    phraseId,
    target,
    count: clampCount(r.count),
    total: clampCount(r.total),
  };
}

export function tasbihPhrase(state: TasbihState): TasbihPhrase {
  return TASBIH_PHRASES.find((p) => p.id === state.phraseId) ?? TASBIH_PHRASES[0];
}

/** Current round finished? (Free mode never "finishes" a round.) */
export function isTasbihRoundDone(state: TasbihState): boolean {
  return state.target > 0 && state.count >= state.target;
}

/** Daily total reached the race threshold? */
export function tasbihFeedsRace(state: TasbihState): boolean {
  return state.total >= TASBIH_RACE_THRESHOLD;
}

/**
 * One tap. Pure. `completed` is true exactly on the tap that reaches
 * the target; tapping again after a finished round starts a new round
 * at 1 (daily total keeps accumulating).
 */
export function tapTasbih(state: TasbihState): { state: TasbihState; completed: boolean } {
  const count = isTasbihRoundDone(state) ? 1 : state.count + 1;
  const next = { ...state, count, total: state.total + 1 };
  return { state: next, completed: state.target > 0 && count === state.target };
}

/** Switch phrase: round restarts, daily total is kept. Pure. */
export function setTasbihPhrase(state: TasbihState, phraseId: string): TasbihState {
  const id = validPhrase(phraseId);
  if (id === state.phraseId) return state;
  return { ...state, phraseId: id, count: 0 };
}

/** Switch target: round restarts, daily total is kept. Pure. */
export function setTasbihTarget(state: TasbihState, target: TasbihTarget): TasbihState {
  const t = validTarget(target);
  if (t === state.target) return state;
  return { ...state, target: t, count: 0 };
}

/** Reset the current round only (daily total kept). Pure. */
export function resetTasbihRound(state: TasbihState): TasbihState {
  return { ...state, count: 0 };
}

// --- storage wrappers (never throw) ----------------------------------------
export interface TasbihStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
function defaultStorage(): TasbihStorageLike | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}
// CrossC P3-5: session cache (see azkarProgress) — quota-failed
// counts survive section switches; external writes still win.
let cachedTasbih: TasbihState | null = null;
let lastSeenRaw: string | null | undefined;
let cacheStorage: TasbihStorageLike | null | undefined;
function rawOf(storage: TasbihStorageLike | null): string | null {
  try { return storage?.getItem(TASBIH_STORAGE_KEY) ?? null; } catch { return null; }
}
export function loadTasbih(
  storage: TasbihStorageLike | null = defaultStorage(),
  today: string = cairoDateKey(),
): TasbihState {
  if (storage !== cacheStorage) {
    cacheStorage = storage; cachedTasbih = null; lastSeenRaw = undefined;
  }
  const raw = rawOf(storage);
  if (cachedTasbih && raw === lastSeenRaw) {
    cachedTasbih = normalizeTasbih(cachedTasbih, today);
    return cachedTasbih;
  }
  lastSeenRaw = raw;
  try {
    cachedTasbih = normalizeTasbih(raw ? JSON.parse(raw) : null, today);
  } catch { cachedTasbih = emptyTasbih(today); }
  return cachedTasbih;
}
export function saveTasbih(
  state: TasbihState,
  storage: TasbihStorageLike | null = defaultStorage(),
): boolean {
  cacheStorage = storage;
  cachedTasbih = state;
  if (!storage) return false;
  const raw = JSON.stringify(state);
  try {
    storage.setItem(TASBIH_STORAGE_KEY, raw);
    lastSeenRaw = raw;
    return true;
  } catch {
    lastSeenRaw = rawOf(storage);
    return false;
  }
}
