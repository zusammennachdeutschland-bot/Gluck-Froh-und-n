import { storage } from './storageService';
import { 
  Group, 
  Student, 
  Lesson, 
  PaymentRecord, 
  NotificationItem, 
  CertificateRecord, 
  TodoItem, 
  RecentlyDeletedData,
  TeacherProfile,
  NotificationSettings
} from '../types';
import { DEFAULT_FINANCE_CATEGORIES } from '../data/defaultFinanceCategories';
import { 
  INITIAL_TODOS,
  INITIAL_TEACHER_PROFILE,
  DEFAULT_NOTIFICATION_SETTINGS
} from '../data/initialData';
import { isDateMatchingGroupRecurrence, getAlternatingWeek } from '../utils/scheduleUtils';
import { formatLocalDate, normalizeDateToISO, parseHumanNumber } from '../utils/timeUtils';

export const ZOOM_STORAGE_KEYS = [
  'glueck_group_weekly_sessions_v1',
  'glueck_zoom_meeting_records_v1',
  'glueck_zoom_meeting_history_v1',
  'glueck_grain_recording_matches_v1',
] as const;

// P0-3 (C3 generalized): storage keys whose last sanitizeInitialData call
// found a present-but-unusable stored value. Read via getSanitizeCorruptKeys()
// (tests / diagnostics); the background persist inside sanitizeInitialData
// skips these keys so a corrupt value is never overwritten with []/defaults.
const corruptSanitizeKeys = new Set<string>();
export function getSanitizeCorruptKeys(): string[] {
  return Array.from(corruptSanitizeKeys);
}

export function sanitizeInitialData(rawData: Record<string, any>): Record<string, any> {
  const sanitized: Record<string, any> = { ...rawData };
  let needsPersistCleaned = false;
  // P0-3 (C3 generalized): keys whose stored value was present but unusable
  // (unparseable string / wrong shape). Their sanitized in-memory value must
  // NEVER be written back over storage — the raw bytes stay untouched so the
  // data can still be recovered. Snapshot per call for the async persist below.
  corruptSanitizeKeys.clear();

  // Helper to ensure an array
  const ensureArray = <T>(key: string, fallback: T[] = []): T[] => {
    let val = sanitized[key];
    const rawPresent = val !== null && val !== undefined;
    if (typeof val === 'string') {
      try {
        val = JSON.parse(val);
      } catch {
        if (rawPresent) corruptSanitizeKeys.add(key);
        val = fallback;
        needsPersistCleaned = true;
      }
    }
    if (!Array.isArray(val)) {
      if (rawPresent) corruptSanitizeKeys.add(key);
      val = fallback;
      needsPersistCleaned = true;
    }
    // Filter out null or non-objects for object-arrays
    return val.filter((item: any) => item !== null && item !== undefined);
  };

  // Helper to ensure an object
  const ensureObject = <T extends Record<string, any>>(key: string, fallback: T): T => {
    let val = sanitized[key];
    const rawPresent = val !== null && val !== undefined;
    if (typeof val === 'string') {
      try {
        val = JSON.parse(val);
      } catch {
        if (rawPresent) corruptSanitizeKeys.add(key);
        val = fallback;
        needsPersistCleaned = true;
      }
    }
    if (!val || typeof val !== 'object' || Array.isArray(val)) {
      if (rawPresent) corruptSanitizeKeys.add(key);
      val = fallback;
      needsPersistCleaned = true;
    }
    return val;
  };

  // 1. Groups
  const rawGroups = ensureArray<Group>('dl_groups', []);
  sanitized['dl_groups'] = rawGroups
    .filter(g => g && typeof g === 'object')
    .map((g, idx) => ({
      ...g,
      id: String(g.id || `grp_${Date.now()}_${idx}`),
      name: String(g.name || 'مجموعة بدون اسم')
    }));

  // 2. Students
  const rawStudents = ensureArray<Student>('dl_students', []);
  // Purge any lingering portal or student code keys from localStorage
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        // R20-data2: substring 'portal' also matched LIVE parent-portal
        // keys (tokens map, published hashes, accent/design) and wiped
        // them every boot — republishing every snapshot (Firestore quota)
        // and erasing archived-student revocation evidence. Whitelist the
        // live keys; only legacy student-code / other portal keys go.
        const LIVE_PORTAL_KEYS = new Set([
          'dl_parent_portal_tokens',
          'dl_parent_portal_published_hashes',
          'parent-portal-accent',
          'parent-portal-design',
        ]);
        if (k && !LIVE_PORTAL_KEYS.has(k) && (
          k.toLowerCase().includes('portal') ||
          k.toLowerCase().includes('elternportal') ||
          k.toLowerCase().includes('studentcode') ||
          k.toLowerCase().includes('student_code')
        )) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach(k => window.localStorage.removeItem(k));

      // Dock-order reset (2026-12-11): the nav-order / sidebar-order /
      // active-tab values were ALSO deleted here whenever their stored string
      // contained the substring "portal" — but the value ALWAYS contains it,
      // because 'parentPortal' is a legitimate nav id (one of the 14 default
      // dock entries). Deleting the key on every boot meant the custom order
      // survived exactly one cold restart (via the pre-sanitize initialData
      // snapshot) and then fell back to default — which is exactly the reset
      // Abdo sees on every app update (an update forces a cold restart).
      // The key-NAME purge above already removes actual portal/student-code
      // keys; a value merely naming the parentPortal tab is not a leak, so
      // these three values are never touched here.
    } catch {}
  }

  sanitized['dl_students'] = rawStudents
    .filter(s => s && typeof s === 'object')
    .map((s, idx) => {
      const st = { ...s };
      if ('studentCode' in st) {
        delete (st as any).studentCode;
        needsPersistCleaned = true;
      }
      if ('studentCodes' in st) {
        delete (st as any).studentCodes;
        needsPersistCleaned = true;
      }
      return {
        ...st,
        id: String(st.id || `st_${Date.now()}_${idx}`),
        name: String(st.name || 'طالب بدون اسم'),
        groupId: String(st.groupId || '')
      };
    });

  // 3. Lessons
  const rawLessons = ensureArray<Lesson>('dl_lessons', []);
  const groupsMap = new Map<string, Group>(
    (sanitized['dl_groups'] || []).map((g: Group) => [g.id, g])
  );
  const todayStr = formatLocalDate(new Date());

  sanitized['dl_lessons'] = rawLessons
    .filter(l => l && typeof l === 'object')
    .map((l, idx) => {
      const grp = groupsMap.get(l.groupId || '');
      const rec = (grp?.scheduleRecurrence && grp.scheduleRecurrence !== 'weekly')
        ? grp.scheduleRecurrence
        : (l.scheduleRecurrence || 'weekly');
      return {
        ...l,
        // R20-data12: group ids are stringified above; a numeric
        // lesson.groupId must follow or the lesson is orphaned.
        groupId: l.groupId === null || l.groupId === undefined ? l.groupId : String(l.groupId),
        id: String(l.id || `lsn_${Date.now()}_${idx}`),
        date: normalizeDateToISO(typeof l.date === 'string' ? l.date : ''),
        time: typeof l.time === 'string' ? l.time : '',
        scheduleRecurrence: rec,
        biweeklyWeek: l.biweeklyWeek || (l.date ? getAlternatingWeek(l.date) : undefined)
      };
    });

  // 4. Payments
  const rawPayments = ensureArray<PaymentRecord>('dl_payments', []);
  sanitized['dl_payments'] = rawPayments
    .filter(p => p && typeof p === 'object')
    .map((p, idx) => ({
      ...p,
      id: String(p.id || `pay_${Date.now()}_${idx}`),
      // R20-data12: a lone string lessonId is one lesson, not none;
      // string amounts must become numbers before money math sees them.
      lessonIds: Array.isArray(p.lessonIds) ? p.lessonIds.map(String) : (p.lessonIds ? [String(p.lessonIds)] : []),
      lessonDates: Array.isArray(p.lessonDates) ? p.lessonDates : [],
      // R20P2-4: human numbers — Arabic digits / thousands separators
      // must not zero or collapse at boot ('١٥٠٠' -> 1500, '1.500' -> 1500).
      ...(p.amountDue !== undefined ? { amountDue: (() => { const v = parseHumanNumber(p.amountDue as any); return Number.isFinite(v) ? v : 0; })() } : {}),
      ...(p.amountPaid !== undefined ? { amountPaid: (() => { const v = parseHumanNumber(p.amountPaid as any); return Number.isFinite(v) ? v : 0; })() } : {}),
    }));

  // 5. Notifications
  const rawNotifs = ensureArray<NotificationItem>('dl_notifications', []);
  sanitized['dl_notifications'] = rawNotifs
    .filter(n => n && typeof n === 'object')
    .map((n, idx) => ({
      ...n,
      id: String(n.id || `notif_${Date.now()}_${idx}`)
    }));

  // 6. Quick Todos
  const rawTodos = ensureArray<TodoItem>('dl_quick_todos', INITIAL_TODOS);
  sanitized['dl_quick_todos'] = rawTodos
    .filter(t => t && typeof t === 'object')
    .map((t, idx) => ({
      ...t,
      id: String(t.id || `todo_${Date.now()}_${idx}`),
      text: String(t.text || (t as any).title || '')
    }));

  // 7. Certificates
  const rawCerts = ensureArray<CertificateRecord>('dl_certificates', []);
  sanitized['dl_certificates'] = rawCerts.filter(c => c && typeof c === 'object');

  // 8. Recently Deleted
  const rawRecentlyDeleted = ensureObject<RecentlyDeletedData>('dl_recently_deleted', { students: [], groups: [], lessons: [] });
  sanitized['dl_recently_deleted'] = {
    students: Array.isArray(rawRecentlyDeleted.students) ? rawRecentlyDeleted.students : [],
    groups: Array.isArray(rawRecentlyDeleted.groups) ? rawRecentlyDeleted.groups : [],
    lessons: Array.isArray(rawRecentlyDeleted.lessons) ? rawRecentlyDeleted.lessons : [],
    // P0-1: preserve purge tombstones — dropping purgedRecords here made every
    // permanently deleted item come back from the peer after a restart.
    purgedRecords: Array.isArray(rawRecentlyDeleted.purgedRecords)
      ? rawRecentlyDeleted.purgedRecords.filter((p: any) => p && typeof p === 'object' && typeof p.id === 'string')
      : [],
    // R20-data1: payments/sets buckets were dropped here (and the boot
    // persist then made the loss permanent) — cascade-deleted payments
    // and trashed learning sets vanished on every restart.
    payments: Array.isArray((rawRecentlyDeleted as any).payments) ? (rawRecentlyDeleted as any).payments : [],
    sets: Array.isArray((rawRecentlyDeleted as any).sets) ? (rawRecentlyDeleted as any).sets : []
  };

  // 8b. Lernstudio Sets
  const rawLernstudioSets = ensureArray<any>('dl_lernstudio_sets', []);
  sanitized['dl_lernstudio_sets'] = rawLernstudioSets
    .filter(s => s && typeof s === 'object')
    .map((s, idx) => ({
      ...s,
      id: String(s.id || `set_${Date.now()}_${idx}`),
      title: String(s.title || 'مجموعة بدون اسم'),
      level: s.level || 'A1',
      items: Array.isArray(s.items) ? s.items : [],
      ...(s.grammarContent && typeof s.grammarContent === 'object' ? { grammarContent: s.grammarContent } : {}),
      ...(s.setKind ? { setKind: s.setKind } : {}),
      ...(s.contentOrigin ? { contentOrigin: s.contentOrigin } : {})
    }));

  // 9. Profile
  const rawProfile = ensureObject<TeacherProfile>('dl_profile', INITIAL_TEACHER_PROFILE);
  sanitized['dl_profile'] = {
    ...INITIAL_TEACHER_PROFILE,
    ...rawProfile,
    workingHours: {
      // R20-data12: fall back to the seed hours, not Mon-Fri 08-16.
      workingDays: Array.isArray(rawProfile.workingHours?.workingDays) ? rawProfile.workingHours.workingDays : INITIAL_TEACHER_PROFILE.workingHours.workingDays,
      startTime: rawProfile.workingHours?.startTime || INITIAL_TEACHER_PROFILE.workingHours.startTime,
      endTime: rawProfile.workingHours?.endTime || INITIAL_TEACHER_PROFILE.workingHours.endTime
    },
    weeklyWorkingHours: (rawProfile.weeklyWorkingHours && typeof rawProfile.weeklyWorkingHours === 'object') 
      ? rawProfile.weeklyWorkingHours 
      : {}
  };

  // 10. Notification Settings
  const rawNotifSettings = ensureObject<NotificationSettings>('dl_notification_settings', DEFAULT_NOTIFICATION_SETTINGS);
  // R20-data12: shallow merge dropped sound/priority of a partially
  // stored category ({lessonReminder:{enabled:false}}). Deep-merge the
  // per-category objects over their defaults.
  sanitized['dl_notification_settings'] = {
    ...DEFAULT_NOTIFICATION_SETTINGS,
    ...rawNotifSettings,
    ...Object.fromEntries(
      (['lessonReminder','lessonStart','paymentDue','dailySummary','attendanceReminder','schoolLessonReminder'] as const)
        .map((k) => [k, { ...(DEFAULT_NOTIFICATION_SETTINGS as any)[k], ...((rawNotifSettings as any)?.[k] || {}) }])
    )
  };

  // 11. Daily inspiration was removed: drop its legacy keys from the
  // loaded data and from storage so an old install can neither
  // resurrect the feature nor keep paying its quota cost.
  for (const legacyKey of ['dl_inspiration_settings', 'dl_inspiration_messages']) {
    const wasLoaded = legacyKey in sanitized;
    if (wasLoaded) delete sanitized[legacyKey];
    let wasMirrored = false;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        wasMirrored = window.localStorage.getItem(legacyKey) !== null;
        if (wasMirrored) window.localStorage.removeItem(legacyKey);
      }
    } catch {}
    if (wasLoaded || wasMirrored) {
      try {
        const removal = storage.removeItem(legacyKey) as unknown as Promise<void> | undefined;
        if (removal && typeof removal.catch === 'function') removal.catch(() => {});
      } catch {}
    }
  }

  // 12. Dismissed Dashboard Lessons
  sanitized['dl_dismissed_dashboard_lessons'] = ensureArray<string>('dl_dismissed_dashboard_lessons', [])
    .filter(id => typeof id === 'string');

  // 13. Notified Lesson Alerts
  const rawAlerts = ensureObject<Record<string, boolean>>('dl_notified_lesson_alerts', {});
  sanitized['dl_notified_lesson_alerts'] = (rawAlerts && typeof rawAlerts === 'object' && !Array.isArray(rawAlerts)) ? rawAlerts : {};

  // 14. Finance Collections
  sanitized['dl_finance_accounts'] = ensureArray('dl_finance_accounts', []).filter(a => a && typeof a === 'object');
  sanitized['dl_finance_categories'] = ensureArray('dl_finance_categories', DEFAULT_FINANCE_CATEGORIES).filter(c => c && typeof c === 'object');
  sanitized['dl_finance_transactions'] = ensureArray('dl_finance_transactions', []).filter(tx => tx && typeof tx === 'object');
  sanitized['dl_finance_recurring'] = ensureArray('dl_finance_recurring', []).filter(r => r && typeof r === 'object');
  sanitized['dl_finance_installments'] = ensureArray('dl_finance_installments', []).filter(i => i && typeof i === 'object');
  sanitized['dl_finance_notifications'] = ensureArray('dl_finance_notifications', []).filter(n => n && typeof n === 'object');

  // 15. HOD & School Notes
  sanitized['hod_german_students'] = ensureArray('hod_german_students', []).filter(s => s && typeof s === 'object');
  sanitized['hod_complaints'] = ensureArray('hod_complaints', []).filter(c => c && typeof c === 'object');
  sanitized['hod_student_action_plans'] = ensureArray('hod_student_action_plans', []).filter(p => p && typeof p === 'object');
  sanitized['hod_visit_records'] = ensureArray('hod_visit_records', []).filter(v => v && typeof v === 'object');
  sanitized['dl_school_notes'] = ensureArray('dl_school_notes', []).filter(n => n && typeof n === 'object');

  // 16. Zoom Weekly Sessions, Meeting Records, History, and Grain Recording Matches (never store secrets)
  sanitized['glueck_group_weekly_sessions_v1'] = ensureArray('glueck_group_weekly_sessions_v1', []).filter((s: any) => s && typeof s === 'object');
  sanitized['glueck_zoom_meeting_records_v1'] = ensureArray('glueck_zoom_meeting_records_v1', []).filter((r: any) => r && typeof r === 'object');
  sanitized['glueck_zoom_meeting_history_v1'] = ensureArray('glueck_zoom_meeting_history_v1', []).filter((h: any) => h && typeof h === 'object');
  sanitized['glueck_grain_recording_matches_v1'] = ensureArray('glueck_grain_recording_matches_v1', []).filter((m: any) => m && typeof m === 'object');

  // Asynchronously write back cleaned data if corruption or non-standard format was detected
  if (needsPersistCleaned) {
    console.log('[DataSanitizer] Repaired legacy data discrepancies. Persisting clean state to storage...');
    // P0-3: snapshot the corrupt keys now — a key whose stored value was
    // present but unusable is NEVER overwritten (its raw bytes stay for
    // recovery); only genuinely repairable keys are written back.
    const corruptAtSanitize = new Set(corruptSanitizeKeys);
    setTimeout(async () => {
      try {
        const persistIfClean = (key: string, value: any) => {
          if (corruptAtSanitize.has(key)) {
            console.warn(`[DataSanitizer] NOT overwriting corrupt stored value for ${key}; left untouched for recovery.`);
            return Promise.resolve();
          }
          return storage.setItem(key, value);
        };
        await persistIfClean('dl_groups', sanitized['dl_groups']);
        await persistIfClean('dl_students', sanitized['dl_students']);
        await persistIfClean('dl_lessons', sanitized['dl_lessons']);
        await persistIfClean('dl_payments', sanitized['dl_payments']);
        await persistIfClean('dl_notifications', sanitized['dl_notifications']);
        await persistIfClean('dl_recently_deleted', sanitized['dl_recently_deleted']);
        await persistIfClean('dl_profile', sanitized['dl_profile']);
        await persistIfClean('dl_notification_settings', sanitized['dl_notification_settings']);
      } catch (e) {
        console.warn('[DataSanitizer] Background persist warning:', e);
      }
    }, 1000);
  }

  return sanitized;
}

export async function clearAllLocalDataAndReset(): Promise<{
  backupSaved: boolean;
  backupTimestamp: string | null;
}> {
  // 1. Take a fallback snapshot BEFORE clearing. H5 (review 2026-12-06):
  // the old code wrote all 5 collections into ONE localStorage value
  // (dl_emergency_backup_<ts>) — a full dataset exceeds the ~5 MB quota,
  // setItem threw, the catch only logged, and the wipe proceeded with no
  // backup at all. It also read the legacy blobs back AFTER storage.clear()
  // had already wiped localStorage, so even a successful backup was
  // destroyed by the wipe it was meant to survive. saveEmergencyBackup()
  // below writes one IndexedDB key per collection and reports honestly
  // whether anything was actually saved.
  const backup = await saveEmergencyBackup();

  // 1b. Capture EVERY on-device backup BEFORE the wipe (N1, review
  // 2026-12-07): the old code only captured the emergency backups, so
  // storage.clear() below destroyed the local backup, all auto snapshots
  // and the restore point. captureWipePreservedBackups covers those plus
  // the emergency backups, exactly as clearAllData does.
  const preserved = await captureWipePreservedBackups();

  try {
    // 2. Clear IndexedDB
    await storage.clear();

    // R13-18: do NOT localStorage.clear() again here — storage.clear()
    // already cleared it while deliberately preserving dl_ota_* /
    // dl_update_* (downloaded bundle record + Wi-Fi-only setting); a
    // second bare clear wiped exactly that preserved OTA state.

    // 3b. Restore the preserved on-device backups into IndexedDB /
    // localStorage (includes the emergency backups + legacy blobs).
    await restoreWipePreservedBackups(preserved);

    // 4. Reload clean — only after the preserved backups are durably
    // written (flush the debounced writes first, or the reload could land
    // before they reach disk).
    await storage.flushPendingWrites();
    window.location.reload();
  } catch (err) {
    console.error('Failed to reset local data:', err);
    // A failed wipe may already have destroyed the on-device backups;
    // put the pre-wipe capture back before reloading either way.
    try {
      await restoreWipePreservedBackups(preserved);
      await storage.flushPendingWrites();
    } catch {}
    window.location.reload();
  }
  return { backupSaved: backup.saved, backupTimestamp: backup.timestamp };
}

// ---------------------------------------------------------------------------
// Emergency backups (H5, review 2026-12-06)
//
// The old emergency backup was a single localStorage value holding 5
// collections: over quota for a real dataset, unwritten on failure, and
// unread by anything anywhere. Emergency backups are now one IndexedDB
// key per collection (dl_emergency_backup_<ts>_<key>), tracked by a small
// index (dl_emergency_backup_index) so the Backup Center can list and
// restore them. A failed write for one collection never blocks the others.
// ---------------------------------------------------------------------------

/** Collections snapshotted by an emergency backup.
 * N1 (review 2026-12-07): the old list covered only 7 collections, so a
 * wipe survived by the emergency backup alone lost every finance
 * collection, certificates, school notes, notifications and HOD records
 * — while the confirm dialog promised a restorable backup. The list now
 * covers those too; collections with nothing stored are still skipped
 * per-key at save time. */
export const EMERGENCY_BACKUP_KEYS = [
  'dl_groups',
  'dl_students',
  'dl_lessons',
  'dl_payments',
  'dl_profile',
  'dl_recently_deleted',
  'dl_lernstudio_sets',
  'dl_finance_accounts',
  'dl_finance_categories',
  'dl_finance_transactions',
  'dl_finance_recurring',
  'dl_finance_installments',
  'dl_finance_notifications',
  'dl_certificates',
  'dl_school_notes',
  'dl_notifications',
  'hod_german_students',
  'hod_complaints',
  'hod_student_action_plans',
  'hod_visit_records',
  // D16-7: archived settled-lessons history — an emergency restore
  // must bring it back too, not just the live collections.
  'gluck_pruned_lessons_archive'
] as const;

export const EMERGENCY_BACKUP_INDEX_KEY = 'dl_emergency_backup_index';
export const EMERGENCY_BACKUP_KEY_PREFIX = 'dl_emergency_backup_';

export interface EmergencyBackupInfo {
  /** Timestamp (Date.now() ms) identifying this backup. */
  timestamp: string;
  /** ISO creation time. */
  createdAt: string;
  /** Live storage keys that were snapshotted. */
  keys: string[];
  /** Legacy single-blob localStorage backup (pre-H5 format). */
  legacy?: boolean;
}

export function emergencyBackupStorageKey(timestamp: string, liveKey: string): string {
  return `${EMERGENCY_BACKUP_KEY_PREFIX}${timestamp}_${liveKey}`;
}

/**
 * N10 (review 2026-12-07): the keys a backup actually saved, from its
 * index entry. saveEmergencyBackup skips collections that were empty at
 * save time, so restoring against the full EMERGENCY_BACKUP_KEYS list
 * reported those as "missing" on a perfectly good backup. Falls back to
 * the full list only when the index has no entry for this timestamp
 * (e.g. a backup whose index write failed).
 */
async function emergencyBackupSavedKeys(timestamp: string): Promise<string[]> {
  try {
    const index = await listEmergencyBackups();
    const entry = index.find((e) => e && e.timestamp === timestamp);
    if (entry && Array.isArray(entry.keys) && entry.keys.length > 0) {
      return [...entry.keys];
    }
  } catch {}
  return [...EMERGENCY_BACKUP_KEYS];
}

function isLegacyEmergencyBackupKey(key: string): boolean {
  // Legacy blobs are exactly `dl_emergency_backup_<digits>` (no second
  // underscore segment); the new per-key entries have `_<liveKey>` after it.
  return /^dl_emergency_backup_\d+$/.test(key);
}

function parseEmergencyBackupTimestamp(key: string): string | null {
  const match = key.match(/^dl_emergency_backup_(\d+)(?:_|$)/);
  return match ? match[1] : null;
}

/**
 * Snapshots the core collections into IndexedDB, one key per collection.
 * Returns which keys were actually saved — callers MUST use this (not a
 * blanket promise) when telling the user a backup exists.
 */
export async function saveEmergencyBackup(): Promise<{
  saved: boolean;
  timestamp: string | null;
  savedKeys: string[];
  failedKeys: string[];
  /** False when the index write failed — the backup is then unlistable. */
  indexSaved: boolean;
}> {
  const timestamp = String(Date.now());
  const savedKeys: string[] = [];
  const failedKeys: string[] = [];
  for (const liveKey of EMERGENCY_BACKUP_KEYS) {
    try {
      // D16-1: strict read — a READ FAILURE must count as a failed
      // key (saved=false), never as "nothing stored". The repair
      // path gates mounting empty data on this snapshot; a core
      // collection that failed to read was previously skipped
      // silently and the empty mount overwrote it.
      const value = await storage.getItemStrict(liveKey);
      if (value === null || value === undefined) {
        // Nothing stored for this collection — nothing to snapshot.
        continue;
      }
      await storage.setItem(emergencyBackupStorageKey(timestamp, liveKey), value);
      savedKeys.push(liveKey);
    } catch (err) {
      console.error(`Failed to write emergency backup for key ${liveKey}:`, err);
      failedKeys.push(liveKey);
    }
  }
  // N25 (review 2026-12-07): an index-write failure used to still return
  // saved=true, so the caller promised a backup the Backup Center could
  // never list (it reads only the index). The backup is only "saved" when
  // the index landed too.
  let indexSaved = false;
  if (savedKeys.length > 0) {
    try {
      const index = await listEmergencyBackups();
      index.unshift({
        timestamp,
        createdAt: new Date(Number(timestamp)).toISOString(),
        keys: savedKeys
      });
      const kept = index.slice(0, 5);
      // N25: the index keeps only the 5 newest entries, but the per-key
      // entries of dropped backups used to accumulate in IndexedDB
      // forever — unlisted and unrecoverable. Delete them.
      const dropped = index.slice(5);
      await storage.setItem(EMERGENCY_BACKUP_INDEX_KEY, kept);
      indexSaved = true;
      for (const entry of dropped) {
        if (!entry || entry.legacy || !Array.isArray(entry.keys)) continue;
        for (const liveKey of entry.keys) {
          try {
            await storage.removeItem(emergencyBackupStorageKey(entry.timestamp, liveKey));
          } catch {}
        }
      }
    } catch (err) {
      console.warn('Failed to record emergency backup in index:', err);
    }
  }
  // R20-sync2: a PARTIAL snapshot is not "saved" — callers gate
  // repair/wipe on `saved`, and proceeding on a snapshot missing a
  // collection makes that collection unrecoverable. Any failed key
  // (or a failed index) means not saved; failedKeys names them.
  const saved = savedKeys.length > 0 && failedKeys.length === 0 && indexSaved;
  return { saved, timestamp: saved ? timestamp : null, savedKeys, failedKeys, indexSaved };
}

/** Emergency backups on this device, newest first (index + legacy blobs). */
export async function listEmergencyBackups(): Promise<EmergencyBackupInfo[]> {
  const out: EmergencyBackupInfo[] = [];
  try {
    const index = await storage.getItem<EmergencyBackupInfo[]>(EMERGENCY_BACKUP_INDEX_KEY);
    if (Array.isArray(index)) {
      for (const entry of index) {
        if (entry && typeof entry.timestamp === 'string') out.push(entry);
      }
    }
  } catch {}
  // Legacy single-blob backups written by the old code (and by the repair
  // path before H5) — still restorable via their JSON payload.
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (!key || !isLegacyEmergencyBackupKey(key)) continue;
        const ts = parseEmergencyBackupTimestamp(key);
        if (!ts || out.some((e) => e.timestamp === ts)) continue;
        let keys: string[] = [];
        try {
          const parsed = JSON.parse(window.localStorage.getItem(key) || '{}');
          keys = Object.keys(parsed || {});
        } catch {}
        out.push({
          timestamp: ts,
          createdAt: new Date(Number(ts)).toISOString(),
          keys,
          legacy: true
        });
      }
    }
  } catch {}
  out.sort((a, b) => Number(b.timestamp) - Number(a.timestamp));
  return out;
}

/**
 * Restores one emergency backup: writes each snapshotted collection back
 * to its live key and flushes the debounced writes, so the caller can
 * safely reload right after. Returns which keys came back and which were
 * missing (a backup whose keys are all missing restores nothing).
 */
export async function restoreEmergencyBackup(timestamp: string): Promise<{
  restored: boolean;
  restoredKeys: string[];
  missingKeys: string[];
}> {
  const restoredKeys: string[] = [];
  const missingKeys: string[] = [];

  // Legacy single-blob format: one JSON object keyed by live key.
  let legacyPayload: Record<string, any> | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(`${EMERGENCY_BACKUP_KEY_PREFIX}${timestamp}`);
      if (raw) legacyPayload = JSON.parse(raw);
    }
  } catch {}

  const candidateKeys =
    legacyPayload && typeof legacyPayload === 'object'
      ? Object.keys(legacyPayload)
      : await emergencyBackupSavedKeys(timestamp);

  // R13-17: pre-read EVERY backup value (and the live value it would
  // overwrite) before writing anything. The old loop wrote key by key,
  // so a failure mid-restore left live data half-overwritten with no
  // way back. Now a write failure rolls the already-written keys back
  // to their pre-restore values (the caller also takes a restore point).
  const toWrite: Array<{ liveKey: string; value: unknown; prior: unknown }> = [];
  for (const liveKey of candidateKeys) {
    try {
      let value: unknown = null;
      let found = false;
      if (legacyPayload && Object.prototype.hasOwnProperty.call(legacyPayload, liveKey)) {
        value = legacyPayload[liveKey];
        found = value !== null && value !== undefined;
      } else {
        value = await storage.getItem(emergencyBackupStorageKey(timestamp, liveKey));
        found = value !== null && value !== undefined;
      }
      if (!found) {
        missingKeys.push(liveKey);
        continue;
      }
      const prior = await storage.getItem(liveKey);
      toWrite.push({ liveKey, value, prior });
    } catch (err) {
      console.error(`Failed to read emergency backup key ${liveKey}:`, err);
      missingKeys.push(liveKey);
    }
  }

  const written: typeof toWrite = [];
  for (const entry of toWrite) {
    try {
      await storage.setItem(entry.liveKey, entry.value);
      written.push(entry);
      restoredKeys.push(entry.liveKey);
    } catch (err) {
      console.error(`Failed to restore emergency backup key ${entry.liveKey}:`, err);
      missingKeys.push(entry.liveKey);
      // Roll back everything already overwritten — never leave a mix.
      for (const done of written) {
        try {
          if (done.prior === null || done.prior === undefined) {
            await storage.removeItem(done.liveKey);
          } else {
            await storage.setItem(done.liveKey, done.prior);
          }
        } catch (rollbackErr) {
          console.error(`Emergency-restore rollback failed for ${done.liveKey}:`, rollbackErr);
        }
      }
      restoredKeys.length = 0;
      break;
    }
  }

  // Flush before returning: the caller reloads right after, and a reload
  // inside the 250 ms debounce window would otherwise lose the restore.
  try {
    await storage.flushPendingWrites();
  } catch {}

  return { restored: restoredKeys.length > 0, restoredKeys, missingKeys };
}

export interface CapturedEmergencyBackups {
  index: EmergencyBackupInfo[];
  /** Per-key IndexedDB values, keyed by their emergency storage key. */
  entries: Record<string, unknown>;
  /** Legacy localStorage blobs, keyed by their localStorage key. */
  legacyBlobs: Record<string, string>;
}

/** Reads every emergency backup into memory (call BEFORE a wipe). */
export async function captureEmergencyBackups(): Promise<CapturedEmergencyBackups> {
  const index = await listEmergencyBackups();
  const entries: Record<string, unknown> = {};
  for (const info of index) {
    if (info.legacy) continue;
    for (const liveKey of info.keys) {
      const storageKey = emergencyBackupStorageKey(info.timestamp, liveKey);
      try {
        const value = await storage.getItem(storageKey);
        if (value !== null && value !== undefined) entries[storageKey] = value;
      } catch {}
    }
  }
  const legacyBlobs: Record<string, string> = {};
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (!key || !isLegacyEmergencyBackupKey(key)) continue;
        legacyBlobs[key] = window.localStorage.getItem(key) || '';
      }
    }
  } catch {}
  return { index, entries, legacyBlobs };
}

/** Writes a captured set of emergency backups back after a wipe. */
export async function restoreEmergencyBackups(
  captured: CapturedEmergencyBackups
): Promise<void> {
  if (captured.index.length > 0) {
    try {
      await storage.setItem(EMERGENCY_BACKUP_INDEX_KEY, captured.index);
    } catch {}
  }
  for (const [storageKey, value] of Object.entries(captured.entries)) {
    try {
      await storage.setItem(storageKey, value);
    } catch {}
  }
  // Legacy single-blob backups live in localStorage — put them back too.
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      for (const [key, value] of Object.entries(captured.legacyBlobs)) {
        try {
          window.localStorage.setItem(key, value);
        } catch {}
      }
    }
  } catch {}
}

// ---------------------------------------------------------------------------
// Danger-zone wipe preservation (H2, review 2026-12-06)
//
// clearAllData used to destroy the on-device backups too, so a mistaken
// tap had no recovery at all. These helpers capture every on-device backup
// before the wipe and restore it afterwards: the latest local backup, the
// auto-backup snapshots (+ their metadata index), the restore point, and
// the emergency backups above.
// ---------------------------------------------------------------------------

/** Live storage keys whose values must survive a danger-zone wipe. */
export const WIPE_PRESERVED_STORAGE_KEYS = [
  'dl_local_backup_data',
  'dl_auto_backup_history_snapshots',
  'dl_restore_point_snapshot',
  // N26 (review 2026-12-07): pruned-lesson tombstones — losing them lets
  // pruned lessons resurrect via sync after a wipe. Both spellings: the
  // storage-service key and the legacy localStorage key.
  'dl_pruned_lesson_ids',
  'gluck_pruned_lesson_ids',
  // D16-7: the archived settled-lessons history itself survives a
  // wipe like the other on-device backups (it is history, and the
  // wipe's preserved backups are the recovery net).
  'gluck_pruned_lessons_archive'
] as const;

// Key literals duplicated from hooks/useAutomatedDailyBackup.ts
// (AUTO_BACKUP_HISTORY_INDEX_KEY / AUTO_BACKUP_SNAPSHOT_KEY_PREFIX) —
// importing that module here would create a cycle through AppContext.
const WIPE_AUTO_BACKUP_INDEX_KEY = 'dl_auto_backup_history_snapshots';
const WIPE_AUTO_BACKUP_SNAPSHOT_KEY_PREFIX = 'dl_auto_backup_snapshot_';

export interface CapturedWipePreservedBackups {
  storageValues: Record<string, unknown>;
  emergency: CapturedEmergencyBackups;
}

/** Reads every on-device backup into memory (call BEFORE a wipe). */
export async function captureWipePreservedBackups(): Promise<CapturedWipePreservedBackups> {
  const storageValues: Record<string, unknown> = {};
  for (const key of WIPE_PRESERVED_STORAGE_KEYS) {
    try {
      const value = await storage.getItem(key);
      if (value !== null && value !== undefined) storageValues[key] = value;
    } catch {}
  }
  // Per-date auto-backup snapshots, enumerated via the metadata index.
  try {
    const rawIndex = storageValues[WIPE_AUTO_BACKUP_INDEX_KEY];
    const metas =
      typeof rawIndex === 'string' ? JSON.parse(rawIndex) : rawIndex;
    if (Array.isArray(metas)) {
      for (const meta of metas) {
        if (!meta || typeof meta.date !== 'string') continue;
        const snapKey = `${WIPE_AUTO_BACKUP_SNAPSHOT_KEY_PREFIX}${meta.date}`;
        try {
          const value = await storage.getItem(snapKey);
          if (value !== null && value !== undefined) storageValues[snapKey] = value;
        } catch {}
      }
    }
  } catch {}
  const emergency = await captureEmergencyBackups();
  return { storageValues, emergency };
}

/** Writes a captured set of on-device backups back after a wipe. */
export async function restoreWipePreservedBackups(
  captured: CapturedWipePreservedBackups
): Promise<void> {
  for (const [key, value] of Object.entries(captured.storageValues)) {
    try {
      await storage.setItem(key, value);
    } catch {}
  }
  await restoreEmergencyBackups(captured.emergency);
}
