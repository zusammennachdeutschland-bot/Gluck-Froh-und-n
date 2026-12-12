// Internal Grain storage: keys, in-memory fallbacks, library-change events.
// Not part of the public grainService surface.

import { GrainDiscoveredRecording, GrainGroupLearningRecord } from '../../types';

export const grainMemoryFallbacks: {
  learning: GrainGroupLearningRecord[];
  removed: Set<string>;
  discovered: GrainDiscoveredRecording[];
} = { learning: [], removed: new Set<string>(), discovered: [] };

export const GRAIN_LOCAL_META_KEY = 'glueck_grain_integration_meta_v1';

export const GRAIN_LOCAL_DISCOVERED_KEY = 'glueck_grain_discovered_recordings_v1';

export const GRAIN_GROUP_LEARNING_STORAGE_KEY = 'glueck_grain_group_learning_records_v1';

export const GRAIN_REMOVED_LIBRARY_IDS_KEY = 'glueck_grain_removed_library_ids_v1';

/**
 * S6 (sixth-pass 2026-12-07): Grain library removals + group-learning
 * records travel in the P2P settings record, which is only re-sent when
 * its timestamp / revision bumps. Writers below dispatch
 * `gluck-grain-library-changed` — but ONLY when the stored content
 * actually changed, so applying an already-known set received over P2P
 * does not re-bump the revision and ping-pong the record back forever.
 * AppContext listens and bumps the settings timestamp + sync revision +
 * the memo version counter. The Grain token/connection store
 * (`glueck_grain_integration_meta_v1`) is intentionally NEVER synced —
 * secrets must not travel over P2P.
 */
export const GRAIN_LIBRARY_CHANGED_EVENT = 'gluck-grain-library-changed';

export function dispatchGrainLibraryChanged(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(GRAIN_LIBRARY_CHANGED_EVENT));
    }
  } catch {
    // Ignore — the library state itself is already written.
  }
}
