import { storage } from './storageService';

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
  'dl_inspiration_settings',
  'dl_inspiration_messages',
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
  'dl_lernstudio_sets'
];

// M14: a legacy value that fails to parse is quarantined (raw bytes kept
// in IndexedDB) instead of being silently dropped, and the migration is
// NOT marked complete while any key failed — the next launch retries the
// failed keys instead of never running again.
export const MIGRATION_QUARANTINE_KEY_PREFIX = 'dl_migration_quarantine_';
export const MIGRATION_FAILED_KEYS_KEY = 'dl_migration_v2_failed_keys';

export function quarantineKeyFor(key: string): string {
  return `${MIGRATION_QUARANTINE_KEY_PREFIX}${key}`;
}

export async function migrateFromLocalStorageToIndexedDB(): Promise<void> {
  try {
    // Check if localStorage is supported/available
    let isLocalStorageSupported = false;
    try {
      const testKey = '__test_mig__';
      window.localStorage.setItem(testKey, '1');
      window.localStorage.removeItem(testKey);
      isLocalStorageSupported = true;
    } catch (e) {
      console.warn('localStorage is blocked or not supported during migration:', e);
      return;
    }

    if (!isLocalStorageSupported) return;

    const isMigrated = await storage.getItem<boolean>('dl_migrated_v2');
    if (isMigrated) {
      return;
    }

    console.log('Starting migration from localStorage to IndexedDB...');

    const failedKeys: string[] = [];

    for (const key of STORAGE_KEYS) {
      const value = window.localStorage.getItem(key);
      if (value !== null) {
        try {
          // Assume JSON parsing except for theme, language, dl_last_backup_time
          if (key === 'dl_theme' || key === 'dl_language' || key === 'dl_last_backup_time' || key === 'dl_local_backup_data') {
            await storage.setItem(key, value);
          } else {
            const parsed = JSON.parse(value);
            // Only set if valid non-null parsed object/array
            if (parsed !== null && parsed !== undefined) {
              await storage.setItem(key, parsed);
            }
          }
        } catch (e) {
          // M14: never silently drop a corrupted value, and never mark
          // the migration done while it failed. Keep the raw bytes in
          // IndexedDB under a quarantine key (so a later fix/manual
          // recovery can still read them) and retry on the next launch.
          console.warn(`Failed to parse legacy JSON for key ${key}, quarantining raw value for retry:`, e);
          failedKeys.push(key);
          try {
            await storage.setItem(quarantineKeyFor(key), value);
          } catch (quarantineErr) {
            console.error(`Failed to quarantine corrupted legacy value for key ${key}:`, quarantineErr);
          }
        }
      }
    }

    if (failedKeys.length > 0) {
      // Migration is incomplete: record which keys failed and do NOT set
      // dl_migrated_v2, so the next app launch retries them. Keys that
      // migrated cleanly are simply re-written (idempotent) on retry.
      try {
        await storage.setItem(MIGRATION_FAILED_KEYS_KEY, failedKeys);
      } catch {}
      console.warn(
        `Migration partially completed — ${failedKeys.length} key(s) failed and will be retried on next launch:`,
        failedKeys
      );
      return;
    }

    try {
      await storage.removeItem(MIGRATION_FAILED_KEYS_KEY);
    } catch {}
    await storage.setItem('dl_migrated_v2', true);
    console.log('Migration completed successfully.');
  } catch (err) {
    console.error('Migration failed with error:', err);
  }
}
