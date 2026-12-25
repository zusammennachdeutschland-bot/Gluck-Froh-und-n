/**
 * Slice D #5 (2026-12-25): boot save wave. Every persistence effect
 * depends on bootSettled, so ~150 ms after mount they ALL fire and
 * re-save the collections that were just loaded from storage —
 * full JSON.stringify + IndexedDB write per heavy key, for values
 * that did not change. The first post-settle save of a heavy key is
 * that boot wave (explicit boot heals persist themselves before
 * settle, and a user edit cannot land inside the settle window),
 * so it is skipped exactly once per heavy key; every later save —
 * the first real change included — persists normally.
 *
 * Light keys (theme, profile, settings) are NOT skipped: their
 * boot write is cheap and some carry first-run defaults that only
 * the boot wave persists.
 */
export const HEAVY_BOOT_PERSIST_KEYS: ReadonlySet<string> = new Set([
  'dl_lessons',
  'dl_payments',
  'dl_students',
  'dl_groups',
  'dl_notifications',
  'dl_certificates',
  'dl_recently_deleted',
  'dl_finance_transactions',
  'glueck_group_weekly_sessions_v1',
  'glueck_zoom_meeting_records_v1',
  'glueck_zoom_meeting_history_v1',
  'glueck_grain_recording_matches_v1',
]);

export interface BootPersistSkipper {
  /**
   * True exactly once per heavy key — for its first post-settle
   * save (the boot wave). False for light keys and for every
   * later save of a heavy key.
   */
  shouldSkipBootSave: (key: string) => boolean;
}

export function createBootPersistSkipper(): BootPersistSkipper {
  const skipped = new Set<string>();
  return {
    shouldSkipBootSave(key: string): boolean {
      if (!HEAVY_BOOT_PERSIST_KEYS.has(key)) return false;
      if (skipped.has(key)) return false;
      skipped.add(key);
      return true;
    },
  };
}
