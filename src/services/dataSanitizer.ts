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
import { isDateMatchingGroupRecurrence, getAlternatingWeek } from '../utils/scheduleUtils';
import { formatLocalDate, normalizeDateToISO } from '../utils/timeUtils';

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
        if (k && (
          k.toLowerCase().includes('portal') ||
          k.toLowerCase().includes('elternportal') ||
          k.toLowerCase().includes('studentcode') ||
          k.toLowerCase().includes('student_code')
        )) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach(k => window.localStorage.removeItem(k));

      const navOrderRaw = window.localStorage.getItem('dl_mobile_bottom_nav_order');
      if (navOrderRaw && navOrderRaw.toLowerCase().includes('portal')) {
        window.localStorage.removeItem('dl_mobile_bottom_nav_order');
      }

      const sidebarNavOrderRaw = window.localStorage.getItem('dl_sidebar_nav_order');
      if (sidebarNavOrderRaw && sidebarNavOrderRaw.toLowerCase().includes('portal')) {
        window.localStorage.removeItem('dl_sidebar_nav_order');
      }

      const activeTabRaw = window.localStorage.getItem('dl_active_tab');
      if (activeTabRaw && activeTabRaw.toLowerCase().includes('portal')) {
        window.localStorage.removeItem('dl_active_tab');
      }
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
      lessonIds: Array.isArray(p.lessonIds) ? p.lessonIds : [],
      lessonDates: Array.isArray(p.lessonDates) ? p.lessonDates : []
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
      : []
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
      workingDays: Array.isArray(rawProfile.workingHours?.workingDays) ? rawProfile.workingHours.workingDays : [1, 2, 3, 4, 5],
      startTime: rawProfile.workingHours?.startTime || '08:00',
      endTime: rawProfile.workingHours?.endTime || '16:00'
    },
    weeklyWorkingHours: (rawProfile.weeklyWorkingHours && typeof rawProfile.weeklyWorkingHours === 'object') 
      ? rawProfile.weeklyWorkingHours 
      : {}
  };

  // 10. Notification Settings
  const rawNotifSettings = ensureObject<NotificationSettings>('dl_notification_settings', DEFAULT_NOTIFICATION_SETTINGS);
  sanitized['dl_notification_settings'] = {
    ...DEFAULT_NOTIFICATION_SETTINGS,
    ...rawNotifSettings
  };

  // 11. Inspiration Settings & Messages
  const rawInspSettings = ensureObject<InspirationSettings>('dl_inspiration_settings', INITIAL_INSPIRATION_SETTINGS);
  sanitized['dl_inspiration_settings'] = {
    ...INITIAL_INSPIRATION_SETTINGS,
    ...rawInspSettings
  };

  const rawInspMsgs = ensureArray<InspirationMessage>('dl_inspiration_messages', INITIAL_INSPIRATION_MESSAGES);
  sanitized['dl_inspiration_messages'] = rawInspMsgs.filter(m => m && typeof m === 'object');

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

export async function clearAllLocalDataAndReset(): Promise<void> {
  try {
    // 1. Take a fallback snapshot in localStorage before clearing
    try {
      const keys = ['dl_groups', 'dl_students', 'dl_lessons', 'dl_payments', 'dl_profile'];
      const snapshot: Record<string, any> = {};
      for (const k of keys) {
        snapshot[k] = await storage.getItem(k);
      }
      window.localStorage.setItem('dl_emergency_backup_' + Date.now(), JSON.stringify(snapshot));
    } catch (backupErr) {
      console.error('Failed to write emergency backup snapshot before reset:', backupErr);
    }

    // 2. Clear IndexedDB
    await storage.clear();

    // 3. Clear localStorage except for emergency backups
    if (typeof window !== 'undefined' && window.localStorage) {
      const backupKeys = Object.keys(window.localStorage).filter(k => k.startsWith('dl_emergency_backup_'));
      const backups: Record<string, string> = {};
      backupKeys.forEach(k => { backups[k] = window.localStorage.getItem(k) || ''; });
      window.localStorage.clear();
      Object.entries(backups).forEach(([k, v]) => window.localStorage.setItem(k, v));
    }

    // 4. Reload clean
    window.location.reload();
  } catch (err) {
    console.error('Failed to reset local data:', err);
    window.location.reload();
  }
}
