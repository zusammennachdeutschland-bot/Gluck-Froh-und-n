import { storage } from '../services/storageService';
import { LernstudioGameResult } from '../types/lernstudio';

export const LERNSTUDIO_GAME_RESULTS_STORAGE_KEY = 'dl_lernstudio_game_results';
const MAX_STORED_GAME_RESULTS = 200;

export interface LernstudioSetGameStats {
  attempts: number;
  /** Best raw score within the last-played mode only (see N9-S6). */
  bestScore: number;
  lastScore: number;
  lastAccuracy?: number;
  lastPlayedAt: number;
  lastMode: string;
  /**
   * N9-S6: best raw score per game mode. Arcade scores are combo-inflated
   * (hundreds) while quiz scores are counts (~10), so taking the max score
   * across all modes let one WordNinja run permanently dwarf every quiz
   * best. `bestScore` is now the best of `lastMode` only; per-mode bests
   * live here.
   */
  bestByMode: Record<string, number>;
}

function setOwnScore(map: Record<string, number>, key: string, value: number): void {
  // Team33 #3: defineProperty so a '__proto__' key is an own property,
  // not a prototype mutation that swallows the score.
  Object.defineProperty(map, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true
  });
}

// R23 R25: string numbers from sync zeroed score/accuracy/team
// scores, and passed:'false' (truthy) passed at >=60% accuracy.
const resultNumber = (v: unknown): number => {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string' || !v.trim()) return NaN;
  // R23 R28: Arabic-Indic digit scores/accuracy zeroed the result.
  // R30: grouped ('1,000'/'١٬٠٠٠') and percent ('60%') forms too.
  let t = v.trim()
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٪|%/g, '').trim();
  if (/^[+-]?\d{1,3}([,٬]\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/[,٬]/g, '');
  else t = t.replace('٫', '.').replace(',', '.');
  return Number(t);
};
const resultId = (v: unknown): string =>
  typeof v === 'string' ? v.trim()
  : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const resultFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  (typeof v === 'string' && ['true', 'yes'].includes(v.trim().toLowerCase()));

function sanitizeTeamScores(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [rawName, value] of Object.entries(raw as Record<string, unknown>)) {
    const name = rawName.normalize('NFC').trim().replace(/\s+/g, ' ');
    if (!name) continue;
    const n = resultNumber(value);
    const score = Number.isFinite(n) ? Math.max(0, n) : 0;
    // R23 R28: padded team-name twins split into two teams.
    const prev = Object.prototype.hasOwnProperty.call(out, name) ? out[name] : 0;
    setOwnScore(out, name, Math.max(prev, score));
  }
  return out;
}

/**
 * Team33 #2: ONE sanitiser for every path a game result can take —
 * record, load, P2P merge and stats. The record path already enforced
 * the games' invariants (F2), but a synced/legacy entry claiming
 * passed:true at 10% accuracy or score 9999/100 survived load+merge
 * verbatim, was written back to storage, and poisoned the stats.
 * Returns null for entries without a usable id/setId.
 */
export function sanitizeLernstudioGameResult(
  result: LernstudioGameResult
): LernstudioGameResult | null {
  // Review23 R4: empty-string id/setId passed the typeof check — every
  // such entry collapsed into one merge slot / orphan stats bucket.
  // R23 R30: numeric id/setId (123) dropped the whole result instead
  // of canonicalising to the string twin other devices merge by.
  if (!result || !resultId(result.id) || !resultId(result.setId)) return null;
  const accuracyNum = resultNumber(result.accuracy);
  const accuracy = Number.isFinite(accuracyNum)
    ? Math.min(100, Math.max(0, Math.floor(accuracyNum)))
    : 0;
  const maxScoreNum = resultNumber(result.maxScore);
  const maxScore = Number.isFinite(maxScoreNum) && maxScoreNum > 0
    ? maxScoreNum
    : undefined;
  const scoreNum = resultNumber(result.score);
  const rawScore = Number.isFinite(scoreNum) ? Math.max(0, scoreNum) : 0;
  const playedRaw = resultNumber(result.playedAt);
  // R23 R30: epoch SECONDS (1766000000) read as ms = 1970, pinning
  // the result as oldest and evicting it from the merge cap.
  const playedNum = Number.isFinite(playedRaw)
    ? (playedRaw > 0 && playedRaw < 1e11 ? playedRaw * 1000 : playedRaw)
    : typeof (result.playedAt as unknown) === 'string'
      ? Date.parse((result.playedAt as unknown as string).trim()) : NaN;
  const durationNum = resultNumber(result.durationSeconds);
  const teamScores = sanitizeTeamScores(result.teamScores);
  // R23 R17: padded id/setId/mode (' r1 '/' quiz ') split merge slots
  // and stats buckets from their unpadded twins; whitespace-only mode
  // survived as its own mode. Canonicalise all three.
  return {
    id: resultId(result.id),
    setId: resultId(result.setId),
    gameMode:
      typeof result.gameMode === 'string' && result.gameMode.trim()
        // R23 R28: 'word-ninja' split the best-by-mode bucket.
        // R30: camelCase 'wordNinja' split it too.
        ? (result.gameMode.trim()
            .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
            .toLowerCase().replace(/[\s-]+/g, '_') as LernstudioGameResult['gameMode'])
        : ('game' as LernstudioGameResult['gameMode']),
    score: maxScore !== undefined ? Math.min(rawScore, maxScore) : rawScore,
    ...(maxScore !== undefined ? { maxScore } : {}),
    accuracy,
    passed: resultFlag(result.passed) && accuracy >= 60,
    // Review23 R4: a far-future playedAt (clock skew / synced junk)
    // pinned itself as 'last played' forever and evicted real results
    // from the 200 cap in merge sort. Clamp to now.
    playedAt: Number.isFinite(playedNum)
      ? Math.min(Math.max(0, playedNum), Date.now())
      : 0,
    ...(Number.isFinite(durationNum) && durationNum >= 0
      ? { durationSeconds: durationNum }
      : {}),
    ...(typeof result.playerName === 'string' && result.playerName.trim()
      ? { playerName: result.playerName.normalize('NFC').trim().replace(/\s+/g, ' ') } : {}),
    ...(teamScores ? { teamScores } : {}),
    ...(typeof result.difficulty === 'string' && result.difficulty.trim()
      ? { difficulty: result.difficulty.trim().toLowerCase() as LernstudioGameResult['difficulty'] } : {})
  };
}

export async function loadLernstudioGameResults(): Promise<LernstudioGameResult[]> {
  try {
    const raw = await storage.getItem<LernstudioGameResult[]>(LERNSTUDIO_GAME_RESULTS_STORAGE_KEY);
    if (!Array.isArray(raw)) return [];
    // Team33 #2: stored entries obey the same invariants as recorded ones.
    return raw
      .map((r) => sanitizeLernstudioGameResult(r))
      .filter((r): r is LernstudioGameResult => r !== null);
  } catch {
    return [];
  }
}

// N9-S7: module-level write queue for recordLernstudioGameResult.
let recordWriteChain: Promise<unknown> = Promise.resolve();

export async function recordLernstudioGameResult(
  result: Omit<LernstudioGameResult, 'id' | 'playedAt'> & { id?: string; playedAt?: number }
): Promise<LernstudioGameResult[]> {
  // N9-S7: serialize writes through a promise chain. The old
  // load → prepend → slice → setItem read-modify-write let two
  // near-simultaneous completions read the same list, so the second write
  // dropped the first entry (and the P2P delta event never carried it).
  const run = recordWriteChain.then(() => recordLernstudioGameResultNow(result));
  // Keep the chain alive after a failure so one failed write cannot wedge
  // every later recording.
  recordWriteChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function recordLernstudioGameResultNow(
  result: Omit<LernstudioGameResult, 'id' | 'playedAt'> & { id?: string; playedAt?: number }
): Promise<LernstudioGameResult[]> {
  const existing = await loadLernstudioGameResults();
  // Team7: recording the same result id twice (retry/double callback)
  // stored two entries and double-counted attempts in the stats.
  if (resultId(result.id) && existing.some((r) => r.id === resultId(result.id))) return existing;
  // F2 + Team33 #2: the stored record must obey the games' own
  // invariants — a payload claiming passed:true below 60% accuracy (or
  // score above its declared max / NaN accuracy from a buggy game)
  // used to be stored verbatim and fed the stats/homework linkage as
  // a pass. Same sanitiser as load/merge/stats.
  const entry = sanitizeLernstudioGameResult({
    ...result,
    setId: resultId(result.setId) || 'unknown_set',
    id: resultId(result.id) || `ls_res_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    playedAt: Number.isFinite(resultNumber(result.playedAt)) && resultNumber(result.playedAt) > 0
      ? result.playedAt as number : Date.now()
  });
  if (!entry) return existing;
  const next = [entry, ...existing].slice(0, MAX_STORED_GAME_RESULTS);
  await storage.setItem(LERNSTUDIO_GAME_RESULTS_STORAGE_KEY, next);
  // S7 (sixth pass): AppContext listens for this and feeds the new list
  // into the P2P delta (getLocalData) + triggers a sync cycle, so game
  // history reaches the paired device instead of staying single-device.
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('gluck-lernstudio-game-results-updated', { detail: { results: next } })
    );
  }
  return next;
}

/**
 * S7 (sixth pass): append-only union merge for P2P sync. Game results are
 * immutable once recorded, so merging is a union by id — no last-write-wins
 * per field. Newest-first by playedAt, capped at 200 per device as before.
 */
export function mergeLernstudioGameResults(
  local: LernstudioGameResult[],
  incoming: LernstudioGameResult[]
): LernstudioGameResult[] {
  const byId = new Map<string, LernstudioGameResult>();
  // Team33 #2: sanitise BOTH sides — a synced/legacy entry must not
  // survive the union verbatim and get written back to storage.
  for (const raw of Array.isArray(local) ? local : []) {
    const r = sanitizeLernstudioGameResult(raw);
    if (r && !byId.has(r.id)) byId.set(r.id, r);
  }
  for (const raw of Array.isArray(incoming) ? incoming : []) {
    const r = sanitizeLernstudioGameResult(raw);
    if (r && !byId.has(r.id)) byId.set(r.id, r);
  }
  return Array.from(byId.values())
    .sort((a, b) => (Number(b.playedAt) || 0) - (Number(a.playedAt) || 0))
    .slice(0, MAX_STORED_GAME_RESULTS);
}

export function buildSetGameStatsMap(
  results: LernstudioGameResult[]
): Map<string, LernstudioSetGameStats> {
  const map = new Map<string, LernstudioSetGameStats>();
  for (const raw of Array.isArray(results) ? results : []) {
    // Team33 #2/#3: stats read through the same sanitiser (score capped
    // at maxScore, accuracy floored/clamped, NaN -> 0) so a poisoned
    // synced entry can never inflate best/last. F2: Math.max(NaN, x)
    // is NaN, so this must happen before any max().
    const r = sanitizeLernstudioGameResult(raw);
    if (!r || !r.setId) continue;
    const mode = r.gameMode || 'unknown';
    const prev = map.get(r.setId);
    if (!prev) {
      const bestByMode: Record<string, number> = {};
      setOwnScore(bestByMode, mode, r.score);
      map.set(r.setId, {
        attempts: 1,
        bestScore: r.score,
        lastScore: r.score,
        lastAccuracy: r.accuracy,
        lastPlayedAt: r.playedAt,
        lastMode: mode,
        bestByMode
      });
    } else {
      prev.attempts += 1;
      const prevBest = Object.prototype.hasOwnProperty.call(prev.bestByMode, mode)
        ? prev.bestByMode[mode]
        : r.score;
      setOwnScore(prev.bestByMode, mode, Math.max(prevBest, r.score));
      if (r.playedAt >= prev.lastPlayedAt) {
        prev.lastScore = r.score;
        prev.lastAccuracy = r.accuracy;
        prev.lastPlayedAt = r.playedAt;
        prev.lastMode = mode;
      }
    }
  }
  // N9-S6: the headline best is the best of the LAST-PLAYED mode only, so
  // scores from different modes (and different scales) are never compared
  // against each other. A WordNinja 320 no longer overwrites a quiz best
  // of 10 — each mode keeps its own best in `bestByMode`.
  for (const stats of map.values()) {
    stats.bestScore = stats.bestByMode[stats.lastMode] ?? stats.bestScore;
  }
  return map;
}
