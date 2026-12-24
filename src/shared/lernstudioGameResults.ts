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

export async function loadLernstudioGameResults(): Promise<LernstudioGameResult[]> {
  try {
    const raw = await storage.getItem<LernstudioGameResult[]>(LERNSTUDIO_GAME_RESULTS_STORAGE_KEY);
    if (!Array.isArray(raw)) return [];
    return raw.filter((r) => r && typeof r.id === 'string' && typeof r.setId === 'string');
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
  const entry: LernstudioGameResult = {
    ...result,
    id: result.id || `ls_res_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    playedAt: typeof result.playedAt === 'number' ? result.playedAt : Date.now(),
    score: Number.isFinite(result.score) ? result.score : 0
  };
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
  for (const r of Array.isArray(local) ? local : []) {
    if (r && typeof r.id === 'string') byId.set(r.id, r);
  }
  for (const r of Array.isArray(incoming) ? incoming : []) {
    if (!r || typeof r.id !== 'string' || typeof r.setId !== 'string') continue;
    if (!byId.has(r.id)) byId.set(r.id, r);
  }
  return Array.from(byId.values())
    .sort((a, b) => (Number(b.playedAt) || 0) - (Number(a.playedAt) || 0))
    .slice(0, MAX_STORED_GAME_RESULTS);
}

export function buildSetGameStatsMap(
  results: LernstudioGameResult[]
): Map<string, LernstudioSetGameStats> {
  const map = new Map<string, LernstudioSetGameStats>();
  for (const r of results) {
    if (!r || !r.setId) continue;
    const mode = r.gameMode || 'unknown';
    const prev = map.get(r.setId);
    if (!prev) {
      map.set(r.setId, {
        attempts: 1,
        bestScore: r.score,
        lastScore: r.score,
        lastAccuracy: r.accuracy,
        lastPlayedAt: r.playedAt,
        lastMode: mode,
        bestByMode: { [mode]: r.score }
      });
    } else {
      prev.attempts += 1;
      prev.bestByMode[mode] = Math.max(prev.bestByMode[mode] ?? r.score, r.score);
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
