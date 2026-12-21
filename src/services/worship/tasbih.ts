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
import { normalizeDateStr } from './prayerTimes';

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
  // R23 R19: junk args were returned verbatim as a "valid" record.
  // R23 R26: cased phrase / string target reset to defaults here
  // while normalizeTasbih accepted both.
  const cleanPhrase = cleanTasbihPhraseId(phraseId);
  const numTarget = tasbihNum(target);
  return {
    date: normalizeDateStr(date) ?? cairoDateKey(),
    phraseId: TASBIH_PHRASES.some((p) => p.id === cleanPhrase)
      ? cleanPhrase
      : TASBIH_PHRASES[0].id,
    target: numTarget === 100 || numTarget === 0 ? numTarget : 33,
    count: 0,
    total: 0,
  };
}

// R23 R34: Arabic/fullwidth digits ('١٠٠' target, '٣٣' count) read
// NaN and reset the round; ZWSP/fullwidth phrase ids fell to default.
const tasbihNum = (v: unknown): unknown =>
  typeof v === 'string' && v.trim()
    ? Number(v.normalize('NFKC').trim()
        .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10)))
    : v;
const cleanTasbihPhraseId = (id: unknown): string =>
  typeof id === 'string'
    ? id.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()
        .replace(/[\s_]+/g, '-')
    : '';
const validPhrase = (id: unknown): string => {
  const clean = cleanTasbihPhraseId(id);
  return TASBIH_PHRASES.some((p) => p.id === clean) ? clean : TASBIH_PHRASES[0].id;
};

const validTarget = (v: unknown): TasbihTarget => {
  // R23 R24: numeric-string target from sync reset 100 -> 33.
  const n = tasbihNum(v);
  return n === 100 ? 100 : n === 0 ? 0 : 33;
};

const clampCount = (v: unknown): number => {
  const n = Math.floor(Number(tasbihNum(v)) || 0);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 100000) : 0;
};

/** Coerce anything into a valid record; another day zeroes the counts. */
export function normalizeTasbih(raw: unknown, today: string = cairoDateKey()): TasbihState {
  if (!raw || typeof raw !== 'object') return emptyTasbih(today);
  const r = raw as Partial<TasbihState>;
  const phraseId = validPhrase(r.phraseId);
  const target = validTarget(r.target);
  // R23 R24: padded stored date read as another day and zeroed counts.
  // R23 R27: Arabic-digit keys + a padded `today` argument too.
  const cleanToday = normalizeDateStr(today) ?? cairoDateKey();
  if (normalizeDateStr(r.date) !== cleanToday) return emptyTasbih(cleanToday, phraseId, target);
  today = cleanToday;
  const count = clampCount(r.count);
  return {
    date: today,
    phraseId,
    target,
    count,
    // Daily total includes the current round; a corrupt record with
    // total < count would under-report / miss the race threshold.
    total: Math.max(count, clampCount(r.total)),
  };
}

export function tasbihPhrase(state: TasbihState): TasbihPhrase {
  // R23 R26: padded/cased stored phraseId displayed the default phrase.
  const id = cleanTasbihPhraseId(state?.phraseId);
  return TASBIH_PHRASES.find((p) => p.id === id) ?? TASBIH_PHRASES[0];
}
// R23 R19: setters/reset used the raw state — a corrupt record
// (NaN count, negative total, junk phrase/target) survived a phrase
// or target switch. Normalize like tapTasbih does (same day kept).
const tasbihBase = (state: TasbihState): TasbihState => {
  // Identity preserved for an already-valid record (unknown
  // phrase/target stays a true no-op for callers comparing refs).
  if (
    state && typeof state === 'object' && normalizeDateStr(state.date) === state.date &&
    TASBIH_PHRASES.some((p) => p.id === state.phraseId) &&
    (state.target === 33 || state.target === 100 || state.target === 0) &&
    Number.isInteger(state.count) && state.count >= 0 &&
    Number.isInteger(state.total) && state.total >= state.count
  ) return state;
  return normalizeTasbih(state, normalizeDateStr(state?.date) ?? undefined);
};

/** Current round finished? (Free mode never "finishes" a round.) */
export function isTasbihRoundDone(state: TasbihState): boolean {
  return !!state && state.target > 0 && Number.isFinite(state.count) && state.count >= state.target;
}

/** Daily total reached the race threshold? */
export function tasbihFeedsRace(state: TasbihState): boolean {
  return !!state && Number.isFinite(state.total) && state.total >= TASBIH_RACE_THRESHOLD;
}

/**
 * One tap. Pure. `completed` is true exactly on the tap that reaches
 * the target; tapping again after a finished round starts a new round
 * at 1 (daily total keeps accumulating).
 */
export function tapTasbih(stateInput: TasbihState): { state: TasbihState; completed: boolean } {
  // Team36: a corrupt state (NaN counts, junk phrase/target) tapped
  // into NaN forever. Normalize first (same day kept).
  const state = normalizeTasbih(stateInput,
    normalizeDateStr(stateInput?.date) ?? undefined);
  const count = isTasbihRoundDone(state) ? 1 : state.count + 1;
  const next = { ...state, count, total: state.total + 1 };
  return { state: next, completed: state.target > 0 && count === state.target };
}

/** Switch phrase: round restarts, daily total is kept. Pure. */
export function setTasbihPhrase(stateInput: TasbihState, phraseId: string): TasbihState {
  const state = tasbihBase(stateInput);
  // Team36: an unknown phrase id silently switched to the default
  // phrase AND zeroed the round. Unknown = no-op.
  const cleanPhraseId = cleanTasbihPhraseId(phraseId);
  if (!TASBIH_PHRASES.some((p) => p.id === cleanPhraseId)) return state;
  if (cleanPhraseId === state.phraseId) return state;
  return { ...state, phraseId: cleanPhraseId, count: 0 };
}

/** Switch target: round restarts, daily total is kept. Pure. */
export function setTasbihTarget(stateInput: TasbihState, target: TasbihTarget): TasbihState {
  const state = tasbihBase(stateInput);
  // Team36: an invalid target silently became 33 and zeroed the round.
  // R23 R26: a numeric-string target was a silent no-op.
  const numTarget = tasbihNum(target);
  if (numTarget !== 33 && numTarget !== 100 && numTarget !== 0) return state;
  if (numTarget === state.target) return state;
  return { ...state, target: numTarget as TasbihTarget, count: 0 };
}

/** Reset the current round only (daily total kept). Pure. */
export function resetTasbihRound(state: TasbihState): TasbihState {
  return { ...tasbihBase(state), count: 0 };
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
  stateInput: TasbihState,
  storage: TasbihStorageLike | null = defaultStorage(),
): boolean {
  const state = normalizeTasbih(stateInput,
    normalizeDateStr(stateInput?.date) ?? undefined);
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
