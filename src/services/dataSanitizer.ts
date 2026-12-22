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
  NotificationSettings,
  InspirationSettings,
  InspirationMessage
} from '../types';
import { DEFAULT_FINANCE_CATEGORIES } from '../data/defaultFinanceCategories';
import { 
  INITIAL_TODOS,
  INITIAL_TEACHER_PROFILE,
  DEFAULT_NOTIFICATION_SETTINGS,
  INITIAL_INSPIRATION_SETTINGS,
  INITIAL_INSPIRATION_MESSAGES
} from '../data/initialData';
import { isDateMatchingGroupRecurrence, getAlternatingWeek, normalizeScheduleRecurrence } from '../utils/scheduleUtils';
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

  // Area 9 (2026-12-22): an array row ([...] where a record belongs)
  // passed the typeof-object filter and became a phantom
  // student/group ("طالب بدون اسم") at startup; duplicate IDs
  // survived and double-counted lessons/money in period stats.
  // Rows must be plain objects; IDs are unique by design, so a
  // duplicate is corruption — keep the first, like the trash buckets.
  const isRow = (v: any): boolean => !!v && typeof v === 'object' && !Array.isArray(v);
  const dedupeById = <T extends { id?: any }>(rows: T[]): T[] => {
    const seen = new Set<string>();
    return rows.filter((r) => {
      if (r.id === null || r.id === undefined || String(r.id) === '') return true;
      const id = String(r.id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  };

  // 1. Groups
  const rawGroups = ensureArray<Group>('dl_groups', []);
  sanitized['dl_groups'] = dedupeById(rawGroups
    .filter(isRow)
    .map((g, idx) => ({
      ...g,
      id: String(g.id || `grp_${Date.now()}_${idx}`),
      name: String(g.name || 'مجموعة بدون اسم')
    })));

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
    .filter(isRow)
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
    .filter(isRow)
    .map((l, idx) => {
      const grp = groupsMap.get(l.groupId || '');
      // Round27: variant spellings propagated onto every lesson.
      const grpRec = normalizeScheduleRecurrence(grp?.scheduleRecurrence);
      const rec = (grpRec && grpRec !== 'weekly')
        ? grpRec
        : (normalizeScheduleRecurrence(l.scheduleRecurrence) || 'weekly');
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
    .filter(isRow)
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
    .filter(isRow)
    .map((n, idx) => ({
      ...n,
      id: String(n.id || `notif_${Date.now()}_${idx}`)
    }));

  // 6. Quick Todos
  const rawTodos = ensureArray<TodoItem>('dl_quick_todos', INITIAL_TODOS);
  sanitized['dl_quick_todos'] = rawTodos
    .filter(isRow)
    .map((t, idx) => ({
      ...t,
      id: String(t.id || `todo_${Date.now()}_${idx}`),
      text: String(t.text || (t as any).title || '')
    }));

  // 7. Certificates
  const rawCerts = ensureArray<CertificateRecord>('dl_certificates', []);
  sanitized['dl_certificates'] = rawCerts.filter(isRow);

  // 8. Recently Deleted
  const rawRecentlyDeleted = ensureObject<RecentlyDeletedData>('dl_recently_deleted', { students: [], groups: [], lessons: [] });
  // Team40: validate trash entries — corrupt entries (no item / no id)
  // crashed the trash modal and duplicate ids rendered duplicate
  // rows; numeric ids are stringified like everywhere else instead
  // of being dropped (a dropped purge tombstone resurrects).
  const sanitizeTrashBucket = (bucket: unknown): any[] => {
    if (!Array.isArray(bucket)) return [];
    const seen = new Set<string>();
    const out: any[] = [];
    for (const entry of bucket) {
      if (!isRow(entry)) continue;
      const item = (entry as any).item;
      if (!isRow(item)) continue;
      if (item.id === null || item.id === undefined || String(item.id) === '') continue;
      const id = String(item.id);
      if (seen.has(id)) continue;
      seen.add(id);
      const deletedAtRaw = (entry as any).deletedAt;
      const deletedAt = typeof deletedAtRaw === 'string' && !Number.isNaN(Date.parse(deletedAtRaw))
        ? deletedAtRaw
        : new Date(0).toISOString();
      out.push({ ...entry, item: { ...item, id }, deletedAt });
    }
    return out;
  };
  sanitized['dl_recently_deleted'] = {
    students: sanitizeTrashBucket(rawRecentlyDeleted.students),
    groups: sanitizeTrashBucket(rawRecentlyDeleted.groups),
    lessons: sanitizeTrashBucket(rawRecentlyDeleted.lessons),
    // P0-1: preserve purge tombstones — dropping purgedRecords here made every
    // permanently deleted item come back from the peer after a restart.
    // Team40: numeric-id tombstones are kept (stringified), not dropped.
    purgedRecords: Array.isArray(rawRecentlyDeleted.purgedRecords)
      ? rawRecentlyDeleted.purgedRecords
          .filter((p: any) => p && typeof p === 'object' && p.id !== null && p.id !== undefined && String(p.id) !== '')
          .map((p: any) => ({ ...p, id: String(p.id) }))
      : [],
    // R20-data1: payments/sets buckets were dropped here (and the boot
    // persist then made the loss permanent) — cascade-deleted payments
    // and trashed learning sets vanished on every restart.
    payments: sanitizeTrashBucket((rawRecentlyDeleted as any).payments),
    sets: sanitizeTrashBucket((rawRecentlyDeleted as any).sets)
  };

  // 8b. Lernstudio Sets
  // Live-browser 2026-12-22: ensureArray turned a MISSING key (fresh
  // profile) into [], and AppContext reads a present-but-empty/non-array
  // value as corrupt — every first load toasted "sets corrupted,
  // defaults restored". Preserve the distinction AppContext's C3 path
  // was built for: missing -> null (first run, no toast, no persist),
  // present-but-unusable -> raw bytes untouched (quarantine + warn),
  // array -> sanitized below.
  const rawSetsValue = sanitized['dl_lernstudio_sets'];
  if (rawSetsValue === null || rawSetsValue === undefined) {
    sanitized['dl_lernstudio_sets'] = null;
  } else if (!Array.isArray(rawSetsValue)
      && !(typeof rawSetsValue === 'string' && (() => { try { return Array.isArray(JSON.parse(rawSetsValue)); } catch { return false; } })())) {
    corruptSanitizeKeys.add('dl_lernstudio_sets');
    sanitized['dl_lernstudio_sets'] = rawSetsValue;
  } else {
  const rawLernstudioSets = ensureArray<any>('dl_lernstudio_sets', []);
  sanitized['dl_lernstudio_sets'] = rawLernstudioSets
    .filter(isRow)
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
  }

  // 9. Profile
  const rawProfile = ensureObject<TeacherProfile>('dl_profile', INITIAL_TEACHER_PROFILE);
  sanitized['dl_profile'] = {
    ...INITIAL_TEACHER_PROFILE,
    ...rawProfile,
    workingHours: {
      // R20-data12: fall back to the seed hours, not Mon-Fri 08-16.
      workingDays: Array.isArray(rawProfile.workingHours?.workingDays) ? rawProfile.workingHours.workingDays.filter((d: any) => typeof d === 'string') : INITIAL_TEACHER_PROFILE.workingHours.workingDays,
      startTime: rawProfile.workingHours?.startTime || INITIAL_TEACHER_PROFILE.workingHours.startTime,
      endTime: rawProfile.workingHours?.endTime || INITIAL_TEACHER_PROFILE.workingHours.endTime
    },
    // Area 9: an array weeklyWorkingHours passed the typeof check.
    weeklyWorkingHours: isRow(rawProfile.weeklyWorkingHours)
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
        .map((k) => [k, { ...(DEFAULT_NOTIFICATION_SETTINGS as any)[k], ...(isRow((rawNotifSettings as any)?.[k]) ? (rawNotifSettings as any)[k] : {}) }])
    )
  };

  // 11. Inspiration Settings & Messages
  const rawInspSettings = ensureObject<InspirationSettings>('dl_inspiration_settings', INITIAL_INSPIRATION_SETTINGS);
  sanitized['dl_inspiration_settings'] = {
    ...INITIAL_INSPIRATION_SETTINGS,
    ...rawInspSettings
  };

  const rawInspMsgs = ensureArray<InspirationMessage>('dl_inspiration_messages', INITIAL_INSPIRATION_MESSAGES);
  sanitized['dl_inspiration_messages'] = rawInspMsgs.filter(isRow);

  // 12. Dismissed Dashboard Lessons
  // Review23 round12: numeric dismissed ids were dropped (the
  // dismissed lesson resurfaced) while every other id in this
  // sanitizer is stringified. Stringify + dedupe, drop empties.
  sanitized['dl_dismissed_dashboard_lessons'] = Array.from(new Set(
    ensureArray<any>('dl_dismissed_dashboard_lessons', [])
      .filter(id => (typeof id === 'string' && id !== '')
        || (typeof id === 'number' && Number.isFinite(id)))
      .map(id => String(id))
  ));

  // 13. Notified Lesson Alerts
  const rawAlerts = ensureObject<Record<string, boolean>>('dl_notified_lesson_alerts', {});
  sanitized['dl_notified_lesson_alerts'] = (rawAlerts && typeof rawAlerts === 'object' && !Array.isArray(rawAlerts)) ? rawAlerts : {};

  // 14. Finance Collections
  sanitized['dl_finance_accounts'] = ensureArray('dl_finance_accounts', []).filter(isRow);
  sanitized['dl_finance_categories'] = ensureArray('dl_finance_categories', DEFAULT_FINANCE_CATEGORIES).filter(isRow);
  sanitized['dl_finance_transactions'] = ensureArray('dl_finance_transactions', []).filter(isRow);
  sanitized['dl_finance_recurring'] = ensureArray('dl_finance_recurring', []).filter(isRow);
  sanitized['dl_finance_installments'] = ensureArray('dl_finance_installments', []).filter(isRow);
  sanitized['dl_finance_notifications'] = ensureArray('dl_finance_notifications', []).filter(isRow);

  // 15. HOD & School Notes
  sanitized['hod_german_students'] = ensureArray('hod_german_students', []).filter(isRow);
  sanitized['hod_complaints'] = ensureArray('hod_complaints', []).filter(isRow);
  sanitized['hod_student_action_plans'] = ensureArray('hod_student_action_plans', []).filter(isRow);
  sanitized['hod_visit_records'] = ensureArray('hod_visit_records', []).filter(isRow);
  sanitized['dl_school_notes'] = ensureArray('dl_school_notes', []).filter(isRow);

  // 16. Zoom Weekly Sessions, Meeting Records, History, and Grain Recording Matches (never store secrets)
  sanitized['glueck_group_weekly_sessions_v1'] = ensureArray('glueck_group_weekly_sessions_v1', []).filter(isRow);
  sanitized['glueck_zoom_meeting_records_v1'] = ensureArray('glueck_zoom_meeting_records_v1', []).filter(isRow);
  sanitized['glueck_zoom_meeting_history_v1'] = ensureArray('glueck_zoom_meeting_history_v1', []).filter(isRow);
  sanitized['glueck_grain_recording_matches_v1'] = ensureArray('glueck_grain_recording_matches_v1', []).filter(isRow);

  // Area 9: duplicate IDs (corrupt import / double-applied sync)
  // double-counted lessons and money and rendered duplicate React
  // keys. IDs are unique by design; keep the first row per ID.
  for (const key of [
    'dl_students', 'dl_lessons', 'dl_payments', 'dl_notifications',
    'dl_quick_todos', 'dl_certificates', 'dl_lernstudio_sets',
    'dl_finance_accounts', 'dl_finance_transactions',
    'dl_finance_recurring', 'dl_finance_installments'
  ]) {
    if (Array.isArray(sanitized[key])) sanitized[key] = dedupeById(sanitized[key]);
  }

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

export async function clearAllLocalDataAndReset(
  options?: { allowWithoutBackup?: boolean }
): Promise<{
  backupSaved: boolean;
  backupTimestamp: string | null;
  wiped: boolean;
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

  // Team40: never wipe on a failed/partial emergency backup unless
  // the caller already disclosed that to the user and got explicit
  // consent for a no-backup erase (ErrorBoundary). The old code
  // wiped regardless and reported backupSaved only after reload.
  if (!backup.saved && !options?.allowWithoutBackup) {
    console.error('Wipe aborted: emergency backup was not saved.', backup.failedKeys);
    return { backupSaved: false, backupTimestamp: backup.timestamp, wiped: false };
  }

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
    return { backupSaved: backup.saved, backupTimestamp: backup.timestamp, wiped: true };
  } catch (err) {
    console.error('Failed to reset local data:', err);
    // A failed wipe may already have destroyed the on-device backups;
    // put the pre-wipe capture back. Team40: do NOT reload after a
    // possibly half-completed wipe — the caller reports the failure
    // and the preserved backups stay restorable.
    try {
      await restoreWipePreservedBackups(preserved);
      await storage.flushPendingWrites();
    } catch {}
    return { backupSaved: backup.saved, backupTimestamp: backup.timestamp, wiped: false };
  }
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
  'hod_visit_records'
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
  /** Team40: collections that were EMPTY at backup time. Recorded so
   * restoring clears them instead of resurrecting records deleted
   * before the backup. */
  emptyKeys?: string[];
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
async function emergencyBackupSavedKeys(timestamp: string): Promise<{ savedKeys: string[]; emptyKeys: string[] }> {
  try {
    const index = await listEmergencyBackups();
    const entry = index.find((e) => e && e.timestamp === timestamp);
    if (entry && Array.isArray(entry.keys) && (entry.keys.length > 0 || (entry.emptyKeys?.length || 0) > 0)) {
      return { savedKeys: [...entry.keys], emptyKeys: [...(entry.emptyKeys || [])] };
    }
  } catch {}
  return { savedKeys: [...EMERGENCY_BACKUP_KEYS], emptyKeys: [] };
}

function isLegacyEmergencyBackupKey(key: string): boolean {
  // Legacy blobs are exactly `dl_emergency_backup_<digits>` (no second
  // underscore segment); the new per-key entries have `_<liveKey>` after it.
  return /^dl_emergency_backup_\d+$/.test(key);
}

// Review23 round12: an absurd digit timestamp (e.g. 20 digits)
// made Number(ts) Infinity and new Date(...).toISOString() throw
// RangeError, wiping the WHOLE backup list. Only plausible
// epoch-ms timestamps (up to 2100; small legacy values still
// attempt a restore and report their missing keys) are backups.
function isPlausibleEmergencyTimestamp(ts: string): boolean {
  if (!/^\d+$/.test(ts)) return false;
  const n = Number(ts);
  return Number.isSafeInteger(n) && n > 0 && n <= 4102444800000;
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
  emptyKeys: string[];
  failedKeys: string[];
  /** False when the index write failed — the backup is then unlistable. */
  indexSaved: boolean;
}> {
  // Team25: two saves in the same millisecond shared one timestamp
  // (and one set of per-key entries) — pruning one deleted the
  // other's data while it stayed listed. Step past existing entries.
  let timestampMs = Date.now();
  try {
    const existing = await listEmergencyBackups();
    const taken = new Set(existing.map((e) => e.timestamp));
    while (taken.has(String(timestampMs))) timestampMs++;
  } catch {}
  const timestamp = String(timestampMs);
  const savedKeys: string[] = [];
  const emptyKeys: string[] = [];
  const failedKeys: string[] = [];
  for (const liveKey of EMERGENCY_BACKUP_KEYS) {
    try {
      const value = await storage.getItem(liveKey);
      if (value === null || value === undefined) {
        // Team40: record the empty collection — restoring this
        // backup must CLEAR it, or records deleted before the
        // backup come back on a device where it exists.
        emptyKeys.push(liveKey);
        continue;
      }
      await storage.setItem(emergencyBackupStorageKey(timestamp, liveKey), value);
      // Team25: verified save — this backup gates wipe/repair, so
      // a write that did not land counts as failed, not saved.
      const stored = await storage.getItem(emergencyBackupStorageKey(timestamp, liveKey));
      if (JSON.stringify(stored) !== JSON.stringify(value)) {
        failedKeys.push(liveKey);
        continue;
      }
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
  if (savedKeys.length > 0 || emptyKeys.length > 0) {
    try {
      const index = await listEmergencyBackups();
      index.unshift({
        timestamp,
        createdAt: new Date(Number(timestamp)).toISOString(),
        keys: savedKeys,
        emptyKeys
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
  const saved = (savedKeys.length > 0 || emptyKeys.length > 0) && failedKeys.length === 0 && indexSaved;
  return { saved, timestamp: saved ? timestamp : null, savedKeys, emptyKeys, failedKeys, indexSaved };
}

/** Emergency backups on this device, newest first (index + legacy blobs). */
export async function listEmergencyBackups(): Promise<EmergencyBackupInfo[]> {
  const out: EmergencyBackupInfo[] = [];
  try {
    const index = await storage.getItem<EmergencyBackupInfo[]>(EMERGENCY_BACKUP_INDEX_KEY);
    if (Array.isArray(index)) {
      const seenTimestamps = new Set<string>();
      for (const entry of index) {
        // Team25: entries were trusted verbatim — non-digit or
        // duplicate timestamps (shared data keys) and foreign /
        // non-array keys reached restore and the UI as-is.
        if (!entry || typeof entry.timestamp !== 'string' ||
            !isPlausibleEmergencyTimestamp(entry.timestamp)
            || seenTimestamps.has(entry.timestamp)) continue;
        seenTimestamps.add(entry.timestamp);
        const whitelist = new Set<string>(EMERGENCY_BACKUP_KEYS as readonly string[]);
        out.push({
          timestamp: entry.timestamp,
          createdAt: typeof entry.createdAt === 'string' && entry.createdAt
            ? entry.createdAt
            : new Date(Number(entry.timestamp)).toISOString(),
          keys: Array.isArray(entry.keys)
            ? entry.keys.filter((k) => typeof k === 'string' && whitelist.has(k))
            : [],
          ...(Array.isArray(entry.emptyKeys)
            ? { emptyKeys: entry.emptyKeys.filter((k) => typeof k === 'string' && whitelist.has(k)) }
            : {}),
          ...(entry.legacy ? { legacy: true } : {})
        });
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
        if (!ts || !isPlausibleEmergencyTimestamp(ts)
          || out.some((e) => e.timestamp === ts)) continue;
        let keys: string[] = [];
        try {
          const parsed = JSON.parse(window.localStorage.getItem(key) || '{}');
          keys = Object.keys(parsed || {}).filter((k) =>
            (EMERGENCY_BACKUP_KEYS as readonly string[]).includes(k));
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
  /** True only for a COMPLETE restore (Team40: a partial restore no
   * longer reports restored:true — see `complete`/`missingKeys`). */
  restored: boolean;
  complete: boolean;
  restoredKeys: string[];
  /** Collections cleared because they were empty at backup time. */
  clearedKeys: string[];
  missingKeys: string[];
}> {
  const restoredKeys: string[] = [];
  const clearedKeys: string[] = [];
  const missingKeys: string[] = [];
  // Team25: the timestamp becomes part of every storage key read.
  if (!isPlausibleEmergencyTimestamp(String(timestamp))) {
    return { restored: false, complete: false, restoredKeys, clearedKeys, missingKeys: ['invalid-timestamp'] };
  }

  // Legacy single-blob format: one JSON object keyed by live key.
  let legacyPayload: Record<string, any> | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(`${EMERGENCY_BACKUP_KEY_PREFIX}${timestamp}`);
      if (raw) legacyPayload = JSON.parse(raw);
    }
  } catch {}

  // Team40: candidate keys are whitelisted against
  // EMERGENCY_BACKUP_KEYS — a blob/index naming e.g.
  // dl_recently_deleted is in the list, but dl_pruned_lesson_ids or
  // any other live key must never be overwritten by a backup payload.
  const whitelist = new Set<string>(EMERGENCY_BACKUP_KEYS as readonly string[]);
  let candidateKeys: string[];
  let emptyKeys: string[] = [];
  if (legacyPayload && typeof legacyPayload === 'object') {
    candidateKeys = Object.keys(legacyPayload).filter((k) => whitelist.has(k));
    for (const k of Object.keys(legacyPayload)) {
      if (!whitelist.has(k)) missingKeys.push(k);
    }
  } else {
    const info = await emergencyBackupSavedKeys(timestamp);
    candidateKeys = info.savedKeys.filter((k) => whitelist.has(k));
    emptyKeys = info.emptyKeys.filter((k) => whitelist.has(k));
    for (const k of [...info.savedKeys, ...info.emptyKeys]) {
      if (!whitelist.has(k)) missingKeys.push(k);
    }
  }

  // R13-17: pre-read EVERY backup value (and the live value it would
  // overwrite) before writing anything. The old loop wrote key by key,
  // so a failure mid-restore left live data half-overwritten with no
  // way back. Now a write failure rolls the already-written keys back
  // to their pre-restore values (the caller also takes a restore point).
  const toWrite: Array<{ liveKey: string; value: unknown; prior: unknown; clear?: boolean }> = [];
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
      // Team25: shape-check before overwriting live data — a
      // corrupt dl_students='garbage' value was written verbatim
      // and the reload after restore booted on it.
      const objectKeys = new Set(['dl_profile', 'dl_recently_deleted']);
      const shapeOk = objectKeys.has(liveKey)
        ? !!value && typeof value === 'object' && !Array.isArray(value)
        : Array.isArray(value);
      if (!shapeOk) {
        missingKeys.push(liveKey);
        continue;
      }
      const prior = await storage.getItem(liveKey);
      // Team40: restoring dl_recently_deleted must not roll back
      // purge tombstones / trash recorded AFTER the backup — union
      // them, or a deliberate delete resurrects via the restore.
      if (liveKey === 'dl_recently_deleted' && value && typeof value === 'object'
        && prior && typeof prior === 'object') {
        const backupTrash: any = value;
        const liveTrash: any = prior;
        const unionBucket = (a: any, b: any) => {
          const seen = new Set<string>();
          const out: any[] = [];
          for (const e of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
            const id = e?.item?.id !== undefined ? String(e.item.id) : null;
            if (id && seen.has(id)) continue;
            if (id) seen.add(id);
            out.push(e);
          }
          return out;
        };
        const purgedSeen = new Set<string>();
        const purgedRecords: any[] = [];
        for (const rec of [...(backupTrash.purgedRecords || []), ...(liveTrash.purgedRecords || [])]) {
          if (!rec || rec.id === undefined) continue;
          const k = `${rec.type}:${String(rec.id)}`;
          if (purgedSeen.has(k)) continue;
          purgedSeen.add(k);
          purgedRecords.push(rec);
        }
        value = {
          ...backupTrash,
          students: unionBucket(backupTrash.students, liveTrash.students),
          groups: unionBucket(backupTrash.groups, liveTrash.groups),
          lessons: unionBucket(backupTrash.lessons, liveTrash.lessons),
          payments: unionBucket(backupTrash.payments, liveTrash.payments),
          sets: unionBucket(backupTrash.sets, liveTrash.sets),
          purgedRecords
        };
      }
      toWrite.push({ liveKey, value, prior });
    } catch (err) {
      console.error(`Failed to read emergency backup key ${liveKey}:`, err);
      missingKeys.push(liveKey);
    }
  }
  // Team40: collections empty at backup time are cleared (with the
  // same pre-read prior for rollback), never left to resurrect.
  // Review23 round12: a corrupt index naming one key in BOTH keys
  // and emptyKeys restored it and then cleared it, reporting
  // complete. A collection with saved data is never also cleared.
  const candidateKeySet = new Set(candidateKeys);
  for (const liveKey of emptyKeys) {
    if (candidateKeySet.has(liveKey)) continue;
    try {
      const prior = await storage.getItem(liveKey);
      toWrite.push({ liveKey, value: null, prior, clear: true });
    } catch (err) {
      console.error(`Failed to read live key ${liveKey} before emergency clear:`, err);
      missingKeys.push(liveKey);
    }
  }

  const written: typeof toWrite = [];
  for (const entry of toWrite) {
    try {
      if (entry.clear) {
        await storage.removeItem(entry.liveKey);
        clearedKeys.push(entry.liveKey);
      } else {
        await storage.setItem(entry.liveKey, entry.value);
        restoredKeys.push(entry.liveKey);
      }
      written.push(entry);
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
      clearedKeys.length = 0;
      break;
    }
  }

  // Flush before returning: the caller reloads right after, and a reload
  // inside the 250 ms debounce window would otherwise lose the restore.
  try {
    await storage.flushPendingWrites();
  } catch {}

  const complete = missingKeys.length === 0 && (restoredKeys.length > 0 || clearedKeys.length > 0);
  return { restored: complete, complete, restoredKeys, clearedKeys, missingKeys };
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
  // Team25: without the last-auto-backup marker, the first boot
  // after a wipe ran the daily backup over the EMPTY workspace and
  // overwrote today's good snapshot (and dl_local_backup_data via
  // performBackup) before the teacher could restore.
  'dl_last_auto_backup_date',
  'dl_last_backup_time',
  // N26 (review 2026-12-07): pruned-lesson tombstones — losing them lets
  // pruned lessons resurrect via sync after a wipe. Both spellings: the
  // storage-service key and the legacy localStorage key.
  'dl_pruned_lesson_ids',
  'gluck_pruned_lesson_ids'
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
        // Team25: date becomes a storage key — YYYY-MM-DD only.
        if (!meta || typeof meta.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) continue;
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
