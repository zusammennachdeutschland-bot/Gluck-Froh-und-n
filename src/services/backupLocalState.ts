/**
 * Discovery D 2026-12-21: performBackup/importBackupFile carried core
 * collections but NOT the local-only state Abdo actually feels losing:
 * worship progress/settings and Boody's soul/memory/tasks. A restore
 * on a new phone silently reset all of it behind a success message.
 *
 * Backup-only, deliberately NOT sync: whether worship/Boody state
 * enters P2P sync is still Abdo's open decision. Whitelist only —
 * never device identity (racePid), caches, history, pending cards,
 * portal tokens or any secret.
 */
export const BACKUP_LOCAL_STATE_KEYS = [
  'dl_worship_settings_v1',
  'gluck.worship.azkarProgress.v1',
  'gluck.worship.quranReading.v1',
  'gluck.worship.raceTrack.v1',
  'gluck.worship.raceName.v1',
  'gluck.worship.racePrevNames.v1',
  'gluck.worship.tasbih.v1',
  'gluck_assistant_soul',
  'gluck_assistant_memory',
  'gluck_assistant_tasks',
] as const;

const KEY_SET = new Set<string>(BACKUP_LOCAL_STATE_KEYS);
/** One value cap: memory/tasks are small; anything bigger is corrupt. */
export const BACKUP_LOCAL_STATE_MAX_VALUE_BYTES = 512 * 1024;

type LocalStore = Pick<Storage, 'getItem' | 'setItem'>;

/** Round8: the cap is BYTES but was checked in UTF-16 code units —
 * Arabic soul/memory text is 2 bytes per char, so a value twice
 * the cap passed collect/restore/sanitize. */
function utf8ByteLength(value: string): number {
  try {
    return new TextEncoder().encode(value).length;
  } catch {
    return value.length * 2;
  }
}
function withinByteCap(value: string, cap: number): boolean {
  return value.length <= cap && utf8ByteLength(value) <= cap;
}

function defaultStore(): LocalStore | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function collectBackupLocalState(store: LocalStore | null = defaultStore()): Record<string, string> {
  const out: Record<string, string> = {};
  if (!store) return out;
  for (const key of BACKUP_LOCAL_STATE_KEYS) {
    try {
      const value = store.getItem(key);
      if (typeof value === 'string' && value.length > 0 && withinByteCap(value, BACKUP_LOCAL_STATE_MAX_VALUE_BYTES)) {
        out[key] = value;
      }
    } catch { /* one unreadable key never blocks the backup */ }
  }
  return out;
}

/** Restore whitelisted keys only. Returns keys actually written;
 * a quota failure on one key is reported by its absence, never thrown
 * into the middle of a restore. */
export function restoreBackupLocalState(
  state: unknown,
  store: LocalStore | null = defaultStore(),
): string[] {
  const written: string[] = [];
  if (!store || !state || typeof state !== 'object' || Array.isArray(state)) return written;
  for (const [key, value] of Object.entries(state as Record<string, unknown>)) {
    if (!KEY_SET.has(key)) continue;
    if (typeof value !== 'string' || value.length === 0 || !withinByteCap(value, BACKUP_LOCAL_STATE_MAX_VALUE_BYTES)) continue;
    try {
      store.setItem(key, value);
      // Round8: a silently-failed write (full/blocked store that
      // does not throw) was reported written — restore claimed the
      // soul/memory came back when it never landed.
      if (store.getItem(key) === value) written.push(key);
    } catch { /* full storage: skip, caller sees it missing */ }
  }
  return written;
}

/** Validator-side twin: keep only whitelisted string values. */
export function sanitizeBackupLocalState(state: unknown): Record<string, string> | undefined {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return undefined;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(state as Record<string, unknown>)) {
    if (KEY_SET.has(key) && typeof value === 'string' && value.length > 0 && withinByteCap(value, BACKUP_LOCAL_STATE_MAX_VALUE_BYTES)) {
      out[key] = value;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Team25: exact pre-restore capture for Undo/rollback. Unlike
 * collectBackupLocalState (export shape: present keys only), this
 * records null for absent keys so an exact restore can REMOVE keys
 * a restore added — and a legacy snapshot without the field
 * (undefined) stays distinguishable from "nothing existed".
 */
export function captureBackupLocalStateExact(
  store: LocalStore | null = defaultStore(),
): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const key of BACKUP_LOCAL_STATE_KEYS) {
    try {
      const value = store?.getItem(key);
      out[key] = typeof value === 'string' ? value : null;
    } catch {
      // Round2-D: unreadable is NOT absent. Recording null made the
      // exact rollback REMOVE a key it never read (blocked storage
      // at capture, healthy at rollback = soul/memory deleted).
      // Omit the key: exact restore leaves it untouched.
    }
  }
  return out;
}

/**
 * Team25: put localState back EXACTLY as captured (null = remove).
 * Returns the keys that failed (quota), never throws — rollback
 * trackers record them as failed sections. A non-object snapshot
 * (legacy restore point) leaves current state untouched.
 */
export function restoreBackupLocalStateExact(
  snapshot: unknown,
  store: LocalStore | null = defaultStore(),
): string[] {
  const failures: string[] = [];
  if (!store || !snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    return failures;
  }
  const removable = store as LocalStore & { removeItem?: (key: string) => void };
  for (const key of BACKUP_LOCAL_STATE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(snapshot, key)) continue;
    const value = (snapshot as Record<string, unknown>)[key];
    try {
      if (typeof value === 'string') {
        // Round2-D: the 512 KB cap is for untrusted backup payloads;
        // an exact snapshot captured a value that really lived in
        // localStorage, and refusing it left the restored value in
        // place behind a rollback. Sanity-cap far above the export
        // cap; a quota failure is reported honestly below.
        if (!withinByteCap(value, BACKUP_LOCAL_STATE_MAX_VALUE_BYTES * 16)) {
          failures.push(key);
          continue;
        }
        store.setItem(key, value);
        if (store.getItem(key) !== value) failures.push(key);
      } else if (value === null) {
        if (typeof removable.removeItem === 'function') removable.removeItem(key);
        else store.setItem(key, '');
        // R23R9: verify the removal landed — a silently-blocked
        // removeItem was reported as a successful exact rollback
        // while the restored value stayed in place.
        const after = store.getItem(key);
        if (after != null && after !== '') failures.push(key);
      } else {
        // Round2-D: corrupt snapshot value was silently skipped —
        // rollback claimed success with the restored value in place.
        failures.push(key);
      }
    } catch {
      failures.push(key);
    }
  }
  return failures;
}
