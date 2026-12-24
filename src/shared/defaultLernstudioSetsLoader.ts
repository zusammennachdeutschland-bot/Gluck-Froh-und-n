/**
 * Lazy access to the bundled default curriculum sets (~1.9MB of data).
 *
 * The data module is loaded ONLY on first real need (Lernstudio tab,
 * Settings/backup, lesson homework picker, backup/workspace restore,
 * set fetch by id) via dynamic import — never at app boot, so it stays
 * out of the entry bundle. No prefetch: nothing here runs until a
 * caller asks.
 *
 * All built-in set ids are `curric_*` (verified across batch/grammar/
 * course sets), so id checks are prefix checks and need no data load.
 */
import type { LernstudioSet } from '../types/lernstudio.js';

let loadedDefaults: LernstudioSet[] | null = null;
let inFlight: Promise<LernstudioSet[]> | null = null;

export function isBuiltinLernstudioSetId(setId: string | null | undefined): boolean {
  const clean = String(setId || '').trim();
  return clean.startsWith('curric_') || clean.startsWith('set_def_');
}

/** Defaults if already loaded, else null (never triggers a load). */
export function getLoadedDefaultLernstudioSets(): LernstudioSet[] | null {
  return loadedDefaults;
}

export function loadDefaultLernstudioSets(): Promise<LernstudioSet[]> {
  if (loadedDefaults) return Promise.resolve(loadedDefaults);
  if (!inFlight) {
    inFlight = import('../data/defaultLernstudioSets.js')
      .then((mod) => {
        loadedDefaults = mod.DEFAULT_LERNSTUDIO_SETS;
        return loadedDefaults;
      })
      .catch((err) => {
        inFlight = null;
        throw err;
      });
  }
  return inFlight;
}

/**
 * Merge bundled defaults into the current set list: existing records
 * (teacher edits, soft-deletes) always win; missing defaults are
 * appended unless purged. Pure — caller normalizes/persists.
 */
export function mergeMissingDefaultSets<T extends { id: string }>(
  current: readonly T[],
  defaults: readonly T[],
  purgedIds?: ReadonlySet<string>
): T[] {
  const existingIds = new Set(current.map((s) => s.id));
  const missing = defaults.filter(
    (ds) => !existingIds.has(ds.id) && !(purgedIds && purgedIds.has(ds.id))
  );
  return missing.length > 0 ? [...current, ...missing] : [...current];
}
