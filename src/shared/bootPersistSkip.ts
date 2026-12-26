/**
 * Slice D #5 (2026-12-25): boot save wave. Every persistence effect
 * depends on bootSettled, so ~150 ms after mount they ALL fire and
 * re-save the collections that were just loaded from storage —
 * full JSON.stringify + IndexedDB write per heavy key, for values
 * that did not change. The first post-settle save of a heavy key is
 * that boot wave (explicit boot heals persist themselves before
 * settle), so it is skipped exactly once per heavy key; every later
 * save — the first real change included — persists normally.
 *
 * Light keys (theme, profile, settings) are NOT skipped: their
 * boot write is cheap and some carry first-run defaults that only
 * the boot wave persists.
 *
 * Cue review (2026-12-25): the original skip assumed "a user edit
 * cannot land inside the settle window" and skipped the first
 * post-settle save WITHOUT comparing values. An edit made in the
 * first ~150 ms through the state+effect path (no direct save)
 * was therefore dropped: the effect fired at settle, the skip
 * swallowed it, and nothing re-saved until the next change.
 * Fix: each persistence effect notes its boot value (the exact
 * state reference at mount, before settle); the skip now applies
 * only when the value being saved is still that same reference.
 * State updates in this codebase are immutable (a real edit is a
 * new array/object), so a changed reference always persists.
 * A boot heal that replaces state before settle also persists
 * (one harmless duplicate write) instead of risking a lost edit.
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
   * Record the boot (mount-time) value for a heavy key. Called by
   * the persistence effect on its pre-settle run. Only the first
   * noted value counts — later notes never move the baseline.
   */
  noteBootValue: (key: string, value: unknown) => void;
  /**
   * True exactly once per heavy key — for its first post-settle
   * save (the boot wave) — and only when `value` is still the
   * noted boot value (or no value/boot note was supplied, the
   * legacy call shape). A changed value is a real edit that
   * landed inside the settle window: never skipped. False for
   * light keys and for every later save of a heavy key.
   */
  shouldSkipBootSave: (key: string, value?: unknown) => boolean;
}

export function createBootPersistSkipper(): BootPersistSkipper {
  const skipped = new Set<string>();
  const bootValues = new Map<string, unknown>();
  return {
    noteBootValue(key: string, value: unknown): void {
      if (!HEAVY_BOOT_PERSIST_KEYS.has(key)) return;
      if (!bootValues.has(key)) bootValues.set(key, value);
    },
    shouldSkipBootSave(key: string, value?: unknown): boolean {
      if (!HEAVY_BOOT_PERSIST_KEYS.has(key)) return false;
      if (skipped.has(key)) return false;
      skipped.add(key);
      // Value comparison: a first post-settle save whose value is
      // no longer the boot reference is a real edit (or a boot
      // heal) — it must persist, not be swallowed as boot wave.
      if (value !== undefined && bootValues.has(key) && bootValues.get(key) !== value) {
        return false;
      }
      return true;
    },
  };
}
