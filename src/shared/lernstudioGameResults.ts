import { storage } from '../services/storageService';
import { LernstudioGameResult } from '../types/lernstudio';

export const LERNSTUDIO_GAME_RESULTS_STORAGE_KEY = 'dl_lernstudio_game_results';
const MAX_STORED_GAME_RESULTS = 200;

export interface LernstudioSetGameStats {
  attempts: number;
  bestScore: number;
  lastScore: number;
  lastAccuracy?: number;
  lastPlayedAt: number;
  lastMode: string;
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

export async function recordLernstudioGameResult(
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
    const prev = map.get(r.setId);
    if (!prev) {
      map.set(r.setId, {
        attempts: 1,
        bestScore: r.score,
        lastScore: r.score,
        lastAccuracy: r.accuracy,
        lastPlayedAt: r.playedAt,
        lastMode: r.gameMode
      });
    } else {
      prev.attempts += 1;
      if (r.score > prev.bestScore) prev.bestScore = r.score;
      if (r.playedAt >= prev.lastPlayedAt) {
        prev.lastScore = r.score;
        prev.lastAccuracy = r.accuracy;
        prev.lastPlayedAt = r.playedAt;
        prev.lastMode = r.gameMode;
      }
    }
  }
  return map;
}
