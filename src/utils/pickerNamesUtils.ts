export const PICKER_CANONICAL_KEY = 'glueck_picker_custom_names';
export const PICKER_LEGACY_KEY = 'dl_picker_names';
export const PICKER_NAMES_CLEARED_SENTINEL = '__gluck_cleared__';

function parsePickerNamesRaw(raw: string | null): string[] | null {
  if (raw === null || raw === undefined) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const cleaned: string[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      cleaned.push(trimmed);
    }
    return cleaned;
  } catch {
    return null;
  }
}

/**
 * Safely reads and merges picker names from both `glueck_picker_custom_names`
 * and legacy `dl_picker_names` without overwriting or discarding existing user data.
 *
 * Semantics:
 * - If one key is explicitly `[]` (written by an intentional clear via writeSyncedPickerNames)
 *   and the other key is ALSO `[]` or absent -> returns `[]`.
 * - If BOTH keys exist and one has non-empty items while the other is `null`/absent -> preserves non-empty items.
 * - If BOTH keys have items -> non-destructively unions them preserving order.
 */
// R20-sync11: session memory for the newest picker-names write. A quota
// failure used to be swallowed while UI state updated, so a removed name
// silently reappeared after restart (and the stale stored copy won every
// read until then). Memory is session truth; reads retry the persist.
let pickerNamesMemory: string[] | null = null;
let pickerNamesPersisted = true;
// R20P2-5: raw snapshot at a FAILED write. Unpersisted memory beats
// storage only while storage still holds that snapshot; a changed
// stored value is a newer external write and wins.
let pickerNamesFailedSnapshot: string | null = null;
export function lastPickerNamesWritePersisted(): boolean {
  return pickerNamesPersisted;
}

function persistPickerNames(serialized: string): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  const writeBoth = (): boolean => {
    let ok = true;
    try { window.localStorage.setItem(PICKER_CANONICAL_KEY, serialized); } catch { ok = false; }
    try { window.localStorage.setItem(PICKER_LEGACY_KEY, serialized); } catch { ok = false; }
    return ok;
  };
  if (writeBoth()) return true;
  // Eviction retry (dead Firestore keys, same as OTA/ready-APK paths):
  // on a near-full localStorage this is often enough to land the write.
  try {
    const ls = window.localStorage;
    for (let i = ls.length - 1; i >= 0; i--) {
      const k = ls.key(i);
      if (k && /^(firestore_clients_|firestore_targets_|firestore_mutations_|firestore_online_state_|firestore_sequence_number_|firestore_zombie_)/.test(k)) {
        ls.removeItem(k);
      }
    }
  } catch {}
  return writeBoth();
}

export function readMergedPickerNames(): { names: string[] | null; needsMirrorSync: boolean } {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { names: pickerNamesMemory, needsMirrorSync: false };
  }
  try {
    const canonicalRaw = window.localStorage.getItem(PICKER_CANONICAL_KEY);
    const legacyRaw = window.localStorage.getItem(PICKER_LEGACY_KEY);

    const canonical = parsePickerNamesRaw(canonicalRaw);
    const legacy = parsePickerNamesRaw(legacyRaw);

    if (canonical === null && legacy === null) {
      // Memory only resurrects a write that never landed (quota). If
      // it did persist and storage is now empty, another tab cleared
      // it — stored state is truth, do not bring the names back.
      if (pickerNamesMemory !== null && !pickerNamesPersisted) {
        pickerNamesPersisted = persistPickerNames(JSON.stringify(pickerNamesMemory));
        return { names: [...pickerNamesMemory], needsMirrorSync: !pickerNamesPersisted };
      }
      pickerNamesMemory = null;
      pickerNamesPersisted = true;
      return { names: null, needsMirrorSync: false };
    }

    const canonicalList = canonical || [];
    const legacyList = legacy || [];

    // R23 R9: an explicit canonical [] is an intentional clear whose
    // legacy mirror write failed (quota) — unioning the stale legacy
    // list resurrected every cleared name. Canonical empty wins and
    // the mirror is re-synced. (Legacy-only data has canonical null,
    // not [], so first-run migration is unaffected.)
    if (canonical !== null && canonical.length === 0 && legacyList.length > 0) {
      if (pickerNamesMemory !== null && !pickerNamesPersisted && pickerNamesMemory.length > 0) {
        // Our own unpersisted write is newer than the stored clear.
      } else {
        pickerNamesMemory = [];
        pickerNamesPersisted = true;
        return { names: [], needsMirrorSync: true };
      }
    }

    // If canonical exists as explicit [] and legacy doesn't exist, it's an intentional empty list
    // If both exist and differ ONLY because one wasn't synced yet, preserve any non-empty entries safely.
    const merged: string[] = [];
    const seen = new Set<string>();
    for (const name of [...canonicalList, ...legacyList]) {
      if (!seen.has(name)) {
        seen.add(name);
        merged.push(name);
      }
    }

    // Session memory wins ONLY while its write never landed (quota):
    // then storage holds a stale copy and reads retry persisting.
    // Once persisted, storage is truth — a newer write from another
    // tab must not be clobbered by this tab's older memory.
    if (
      pickerNamesMemory !== null &&
      !pickerNamesPersisted &&
      JSON.stringify(pickerNamesMemory) !== JSON.stringify(merged)
    ) {
      const snapshotNow = `${canonicalRaw ?? ''}\u0000${legacyRaw ?? ''}`;
      if (pickerNamesFailedSnapshot === null || snapshotNow === pickerNamesFailedSnapshot) {
        pickerNamesPersisted = persistPickerNames(JSON.stringify(pickerNamesMemory));
        if (pickerNamesPersisted) pickerNamesFailedSnapshot = null;
        return { names: [...pickerNamesMemory], needsMirrorSync: !pickerNamesPersisted };
      }
      // Storage changed since our failed write: newer external list wins.
      pickerNamesFailedSnapshot = null;
    }
    pickerNamesMemory = [...merged];
    pickerNamesPersisted = true;

    const needsMirrorSync =
      JSON.stringify(canonicalList) !== JSON.stringify(merged) ||
      JSON.stringify(legacyList) !== JSON.stringify(merged) ||
      canonical === null ||
      legacy === null;

    return { names: merged, needsMirrorSync };
  } catch {
    return { names: null, needsMirrorSync: false };
  }
}

/**
 * Safely writes picker names to BOTH `glueck_picker_custom_names` and `dl_picker_names`
 * so legacy and canonical readers never drift apart.
 */
export function writeSyncedPickerNames(names: string[], emitEvent = true): string[] {
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const entry of Array.isArray(names) ? names : []) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    cleaned.push(trimmed);
  }

  pickerNamesMemory = [...cleaned];
  if (typeof window !== 'undefined' && window.localStorage) {
    let beforeSnapshot: string | null = null;
    try {
      beforeSnapshot = `${window.localStorage.getItem(PICKER_CANONICAL_KEY) ?? ''}\u0000${window.localStorage.getItem(PICKER_LEGACY_KEY) ?? ''}`;
    } catch {}
    pickerNamesPersisted = persistPickerNames(JSON.stringify(cleaned));
    pickerNamesFailedSnapshot = pickerNamesPersisted ? null : beforeSnapshot;
    if (emitEvent && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(
          new CustomEvent('glueck-picker-names-updated', { detail: { names: cleaned } })
        );
      } catch {
        // Ignore dispatch errors
      }
    }
  }

  return cleaned;
}
