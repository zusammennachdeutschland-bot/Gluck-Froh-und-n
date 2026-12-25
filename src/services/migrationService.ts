import { storage } from './storageService';
import { isDispatchedSentKey } from '../utils/whatsappQueueUtils';

const STORAGE_KEYS = [
  'dl_theme',
  'dl_quick_todos',
  'dl_language',
  'dl_profile',
  'dl_groups',
  'dl_students',
  'dl_lessons',
  'dl_payments',
  'dl_notifications',
  'dl_last_backup_time',
  'dl_dismissed_dashboard_lessons',
  'dl_recently_deleted',
  'dl_active_lesson_session',
  'dl_notified_lesson_alerts',
  'dl_local_backup_data',
  // M14 (review 2026-12-06): the original 17 keys left whole collections
  // localStorage-only (single-copy, quota-evictable) — certificates,
  // finance, HOD records, notification settings, lernstudio sets and
  // school notes were never migrated to IndexedDB.
  'dl_certificates',
  'dl_school_notes',
  'dl_notification_settings',
  'dl_finance_accounts',
  'dl_finance_categories',
  'dl_finance_transactions',
  'dl_finance_recurring',
  'dl_finance_installments',
  'dl_finance_notifications',
  'hod_german_students',
  'hod_complaints',
  'hod_student_action_plans',
  'hod_visit_records',
  'dl_lernstudio_sets',
  // Dock-order reset (2026-12-11): the bottom-dock / sidebar orders lived in
  // localStorage only and were never migrated, so a lost localStorage mirror
  // meant a reset to default. Migrate them like the other settings keys.
  'dl_mobile_bottom_nav_order',
  'dl_mobile_bottom_nav_count',
  'dl_sidebar_nav_order',
  // N26/N27 (review 2026-12-07): the pruned-lesson tombstones and the
  // downloaded-files registry used to live in localStorage only — migrate
  // any legacy localStorage copy into IndexedDB like the other keys.
  'dl_pruned_lesson_ids',
  'gluck_pruned_lesson_ids',
  'gluck_downloaded_files_registry_v1'
];

// M14: a legacy value that fails to parse is quarantined (raw bytes kept
// in IndexedDB) instead of being silently dropped, and the migration is
// NOT marked complete while any key failed — the next launch retries the
// failed keys instead of never running again.
export const MIGRATION_QUARANTINE_KEY_PREFIX = 'dl_migration_quarantine_';
export const MIGRATION_FAILED_KEYS_KEY = 'dl_migration_v2_failed_keys';
// R13-21: keys added to STORAGE_KEYS after dl_migrated_v2 was set on a
// device never migrated (dock order, pruned-lesson markers, downloaded-
// files registry stayed single-copy in quota-prone localStorage). Track
// WHICH keys migrated; every launch migrates any listed key not yet in
// the set — filling IndexedDB only where it has no value, so a stale
// localStorage mirror can never clobber a newer IndexedDB copy (N24).
export const MIGRATED_KEYS_KEY = 'dl_migrated_keys_v3';

export function quarantineKeyFor(key: string): string {
  return `${MIGRATION_QUARANTINE_KEY_PREFIX}${key}`;
}

/**
 * N24 (review 2026-12-07): readers for the Data Health Center — the
 * failed-keys list and the quarantined raw bytes had no reader anywhere,
 * so a collection that failed to migrate ran on empty/default data
 * indefinitely with no way to see or recover it in-app. The failed-keys
 * list IS the quarantine list (every failed key is quarantined).
 */
export async function getMigrationFailedKeys(): Promise<string[]> {
  try {
    const value = await storage.getItem<string[]>(MIGRATION_FAILED_KEYS_KEY);
    return Array.isArray(value) ? value.filter((k) => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

/** Raw quarantined bytes for one failed key (null when there is none). */
export async function getQuarantinedRawValue(key: string): Promise<string | null> {
  try {
    const value = await storage.getItem<string>(quarantineKeyFor(key));
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

export async function migrateFromLocalStorageToIndexedDB(): Promise<void> {
  try {
    // Daily inspiration was removed: delete its legacy keys (and any
    // migration quarantine copies) outright instead of migrating them,
    // so old installs neither resurrect it nor keep paying its quota.
    for (const legacyKey of [
      'dl_inspiration_settings',
      'dl_inspiration_messages',
      `${MIGRATION_QUARANTINE_KEY_PREFIX}dl_inspiration_settings`,
      `${MIGRATION_QUARANTINE_KEY_PREFIX}dl_inspiration_messages`
    ]) {
      try { window.localStorage.removeItem(legacyKey); } catch {}
      try { await storage.removeItem(legacyKey); } catch {}
    }
    // Check if localStorage is supported/available
    let isLocalStorageSupported = false;
    try {
      // FIX165-E (24-4): probe READABILITY, never writability. On an
      // essentially-full localStorage the old setItem test key threw
      // QuotaExceededError and migration aborted entirely, leaving
      // legacy keys single-copy forever. Migration only reads
      // localStorage (writes go to IndexedDB), so a full store is fine.
      const ls = window.localStorage;
      void ls.length;
      ls.getItem('__test_mig__');
      isLocalStorageSupported = true;
    } catch (e) {
      console.warn('localStorage is blocked or not supported during migration:', e);
      return;
    }

    if (!isLocalStorageSupported) return;

    // R15-13: migration now runs in the BACKGROUND (boot must not
    // wait on it). If the user wipes all data while it is running,
    // values captured from localStorage before the wipe must never
    // be written back after it — that resurrected whole collections.
    // Every write below is conditional on the wipe epoch captured
    // here; a wipe aborts the migration (next launch re-runs it
    // against whatever legitimately exists then).
    const clearGenerationAtStart = storage.clearGeneration();
    let abortedByWipe = false;
    const wipeHappened = () =>
      abortedByWipe || storage.clearGeneration() !== clearGenerationAtStart;
    const writeIfNoWipe = async (key: string, value: unknown): Promise<boolean> => {
      const written = await storage.setItemIfClearGeneration(
        key,
        value,
        clearGenerationAtStart
      );
      if (!written) abortedByWipe = true;
      return written;
    };

    // Boot-speed (2026-12-16): the bookkeeping reads run in parallel —
    // sequential awaits here (plus one debounced write per dynamic sent
    // key below) held the boot skeleton for tens of seconds on a device
    // with hundreds of accumulated sent markers.
    const [migratedKeysRaw, previouslyFailed, migratedV2] = await Promise.all([
      storage.getItem<string[]>(MIGRATED_KEYS_KEY),
      getMigrationFailedKeys(),
      storage.getItem<boolean>('dl_migrated_v2')
    ]);
    const migratedKeys = new Set<string>(
      Array.isArray(migratedKeysRaw) ? migratedKeysRaw.filter((k) => typeof k === 'string') : []
    );
    const pendingFixedKeys = STORAGE_KEYS.filter((k) => !migratedKeys.has(k));
    if (pendingFixedKeys.length === 0 && migratedKeys.size > 0) {
      // Still fall through to the dynamic sent-key scan below.
    } else {
      console.log('Starting migration from localStorage to IndexedDB...');
    }

    // N24 (review 2026-12-07): the retry used to re-write EVERY key from
    // localStorage on each launch — where a key's localStorage mirror was
    // stale (e.g. a quota-failed mirror write left the old value while
    // IndexedDB held the newer one), the retry clobbered the newer
    // IndexedDB value with the stale localStorage value, every launch,
    // forever. Retry ONLY the keys that failed last time; keys that
    // migrated cleanly are never touched again.
    const fixedKeysToMigrate =
      previouslyFailed.length > 0
        ? Array.from(new Set([
            ...previouslyFailed.filter((k) => STORAGE_KEYS.includes(k)),
            ...pendingFixedKeys
          ]))
        : pendingFixedKeys;
    // P17 (fifth-pass 2026-12-07): the dispatched/morning sent keys are
    // dynamic (one per date / per lesson), so no fixed list can enumerate
    // them — discover them by prefix at migration time. They are ALWAYS
    // (re-)migrated, not only on retry: unlike the fixed keys, their
    // writers use raw localStorage only, so IndexedDB can never hold a
    // newer value for them and re-copying cannot clobber anything (the
    // N24 rule above does not apply to this set). A failed dynamic key
    // is re-discovered by the scan on the next launch, so it is retried
    // even though it never appears in STORAGE_KEYS.
    const dynamicSentKeys: string[] = [];
    let dynamicScanOk = false;
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const candidate = window.localStorage.key(i);
        if (candidate && isDispatchedSentKey(candidate)) dynamicSentKeys.push(candidate);
      }
      dynamicScanOk = true;
    } catch {}
    const keysToMigrate = [...fixedKeysToMigrate, ...dynamicSentKeys];
    if (previouslyFailed.length > 0) {
      console.log(`Retrying migration for ${keysToMigrate.length} previously-failed key(s):`, keysToMigrate);
    }

    const failedKeys: string[] = [];
    const migratedKeysSizeBefore = migratedKeys.size;

    const migrateKey = async (key: string): Promise<void> => {
      if (wipeHappened()) return;
      const value = window.localStorage.getItem(key);
      if (value === null) {
        // Nothing legacy to migrate for this key; a value written later
        // goes through storage.setItem (IndexedDB) directly.
        if (STORAGE_KEYS.includes(key)) migratedKeys.add(key);
        return;
      }
      // R13-21/N24: never overwrite an existing IndexedDB value with the
      // localStorage mirror — it may be stale (quota-failed mirror write).
      try {
        // Dynamic sent keys are exempt: their writers use raw
        // localStorage only, so the mirror is the newer copy (P17).
        const existing = STORAGE_KEYS.includes(key) && (await storage.hasPrimaryItem(key));
        if (existing) {
          if (STORAGE_KEYS.includes(key)) migratedKeys.add(key);
          return;
        }
      } catch { /* read failure: fall through and try the copy */ }
      if (value !== null) {
        // R15-13: the mirror changed under us (edit or wipe) while
        // hasPrimaryItem was in flight — the captured value is stale.
        // Skip this key; a later launch migrates the current value
        // if IndexedDB still lacks it. Never write the stale copy.
        if (window.localStorage.getItem(key) !== value) return;
        try {
          let written = true;
          // Assume JSON parsing except for theme, language, dl_last_backup_time
          if (key === 'dl_theme' || key === 'dl_language' || key === 'dl_last_backup_time' || key === 'dl_local_backup_data') {
            written = await writeIfNoWipe(key, value);
          } else {
            const parsed = JSON.parse(value);
            // Only set if valid non-null parsed object/array
            if (parsed !== null && parsed !== undefined) {
              // R16-32: dynamic sent markers were re-copied into
              // IndexedDB on EVERY boot (a debounced write each,
              // hundreds of them) although nothing reads that copy
              // back. Skip the write when the primary copy already
              // holds the identical value; changed markers still copy.
              let unchanged = false;
              if (!STORAGE_KEYS.includes(key)) {
                try {
                  if (await storage.hasPrimaryItem(key)) {
                    const existingValue = await storage.getItem(key);
                    unchanged = JSON.stringify(existingValue) === JSON.stringify(parsed);
                  }
                } catch { /* fall through and copy */ }
              }
              // R15-13: the copy itself stays wipe-guarded.
              if (!unchanged) written = await writeIfNoWipe(key, parsed);
            }
          }
          if (!written) return; // wipe superseded this migration
          if (STORAGE_KEYS.includes(key)) migratedKeys.add(key);
        } catch (e) {
          if (wipeHappened()) return;
          // M14: never silently drop a corrupted value, and never mark
          // the migration done while it failed. Keep the raw bytes in
          // IndexedDB under a quarantine key (so a later fix/manual
          // recovery can still read them) and retry on the next launch.
          console.warn(`Failed to parse legacy JSON for key ${key}, quarantining raw value for retry:`, e);
          failedKeys.push(key);
          try {
            await writeIfNoWipe(quarantineKeyFor(key), value);
          } catch (quarantineErr) {
            console.error(`Failed to quarantine corrupted legacy value for key ${key}:`, quarantineErr);
          }
        }
      }
    };

    for (const key of fixedKeysToMigrate) {
      if (wipeHappened()) return;
      await migrateKey(key);
    }
    if (wipeHappened()) return;
    // Dynamic sent markers: parallel, so the whole set costs one
    // debounce window instead of 250 ms per accumulated marker.
    await Promise.all(dynamicSentKeys.map((key) => migrateKey(key)));

    // R16-32: delete orphaned IndexedDB sent-marker copies whose
    // localStorage original was cleared/pruned — they were never
    // deleted and accumulated forever. Only when the local scan
    // actually succeeded (a failed scan must not wipe the copies),
    // and in parallel so boot stays non-blocking.
    if (dynamicScanOk) {
      try {
        const liveSentKeys = new Set(dynamicSentKeys);
        const orphanSentKeys = (await storage.primaryKeys())
          .filter((k) => isDispatchedSentKey(k) && !liveSentKeys.has(k));
        await Promise.all(orphanSentKeys.map(async (key) => {
          try { await storage.removeItem(key); } catch { /* best-effort */ }
        }));
      } catch { /* best-effort cleanup */ }
    }

    // Persist progress even on partial failure so finished keys are
    // never re-copied; failed keys stay out of the set and retry.
    // Skip the bookkeeping write entirely when nothing changed —
    // it is another debounced write on every single boot otherwise.
    if (wipeHappened()) return;
    if (migratedKeys.size !== migratedKeysSizeBefore) {
      try {
        if (!(await writeIfNoWipe(MIGRATED_KEYS_KEY, Array.from(migratedKeys)))) return;
      } catch {}
    }
    if (failedKeys.length > 0) {
      // Migration is incomplete: record which keys failed and do NOT set
      // dl_migrated_v2, so the next app launch retries them — only the
      // failed keys (N24), never the ones that already migrated.
      try {
        await writeIfNoWipe(MIGRATION_FAILED_KEYS_KEY, failedKeys);
      } catch {}
      console.warn(
        `Migration partially completed — ${failedKeys.length} key(s) failed and will be retried on next launch:`,
        failedKeys
      );
      return;
    }

    if (wipeHappened()) return;
    if (previouslyFailed.length > 0) {
      try {
        // Guarded: removing after a wipe could delete a failed-keys
        // list written by a post-wipe migration.
        if (!wipeHappened()) await storage.removeItem(MIGRATION_FAILED_KEYS_KEY);
      } catch {}
    }
    if (migratedV2 !== true) {
      await writeIfNoWipe('dl_migrated_v2', true);
    }
    console.log('Migration completed successfully.');
  } catch (err) {
    console.error('Migration failed with error:', err);
  }
}
