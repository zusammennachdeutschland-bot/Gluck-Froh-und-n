import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { useDialogFocus } from '../shared/useDialogFocus';
import { DrillInPageShell } from '../shared/components/DrillInPageShell';
import { useApp } from '../context/AppContext';
import { StudentProfileModal } from './StudentProfileModal';
// Hang hunt team 5 (2026-12-24): GroupProfileModal is tap-opened only; lazy so
// it is not parsed on first entry/open of this surface.
const GroupProfileModal = React.lazy(() =>
  import('./GroupProfileModal').then(m => ({ default: m.GroupProfileModal })));
import { Student, Group, Lesson, PaymentRecord, PurgedRecordTombstone } from '../types';
import { storage } from '../services/storageService';
import { LESSON_DELETION_AUDIT_KEY, lessonDeletionReasonLabel, LessonDeletionAuditEntry, appendLessonDeletionAudit } from '../utils/lessonDeletionAudit';
import { addPrunedLessonIds } from '../services/lessonCleanupService';
import { isDeletedRecord, isLiveActiveRecord } from '../utils/studentGroupGuards'; // R33 variant tombstones
const trimId33 = (v: unknown): string => typeof v === 'string' ? v.trim() : '';
const isScheduled33 = (v: unknown): boolean => ['scheduled', 'مجدولة', 'مجدول'].includes(typeof v === 'string' ? v.trim().toLowerCase() : '');
// R36: أونلاين group without Zoom / حضوري without address unflagged.
const groupType36 = (v: unknown): string => ({ 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline' } as Record<string,string>)[String(v || '').trim().toLowerCase()] || String(v || '').trim().toLowerCase();
import { 
  X, CheckCircle2, AlertTriangle, AlertCircle, ChevronRight, Activity, 
  Video, MapPin, RefreshCw, Trash2, Eye, Database, ShieldCheck, 
  Users, UserX, Calendar, DollarSign, CheckSquare, BookOpen, Award, Sparkles,
  MessageSquare
} from 'lucide-react';

interface DataHealthCenterModalProps {
  onClose: () => void;
}

export type OrphanCategoryType = 
  | 'students' 
  | 'sessions' 
  | 'calendarSessions' 
  | 'payments' 
  | 'attendance' 
  | 'homework' 
  | 'exams';

export interface CleanupBreakdown {
  students: number;
  sessions: number;
  calendarEvents: number;
  payments: number;
  attendance: number;
  homework: number;
  exams: number;
  storageRecoveredMb: number;
}

export const DataHealthCenterModal: React.FC<DataHealthCenterModalProps> = ({ onClose }) => {
  const { 
    students, setStudents, 
    groups, 
    groupWeeklySessions,
    lessons, setLessons, 
    payments, setPayments, 
    getHistoricalLessons, getHistoricalPayments,
    updateFullLessonsStorage,
    updateFullPaymentsStorage,
    updateFullStudentsStorage,
    refreshCalendarAndDashboard,
    setRecentlyDeleted,
    language, t, _t 
  } = useApp();

  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);

  // Async Scan States
  const [isScanning, setIsScanning] = useState(false);
  const [lastScanTime, setLastScanTime] = useState<string | null>(null);

  // Scanned Data Storage
  const [orphanedStudents, setOrphanedStudents] = useState<Student[]>([]);
  const [orphanedSessions, setOrphanedSessions] = useState<Lesson[]>([]);
  const [orphanedCalendarSessions, setOrphanedCalendarSessions] = useState<Lesson[]>([]);
  const [orphanedPayments, setOrphanedPayments] = useState<PaymentRecord[]>([]);
  const [orphanedAttendanceLessons, setOrphanedAttendanceLessons] = useState<Lesson[]>([]);
  const [orphanedHomeworkLessons, setOrphanedHomeworkLessons] = useState<Lesson[]>([]);
  const [orphanedExamLessons, setOrphanedExamLessons] = useState<Lesson[]>([]);

  // Health Stats
  const [healthyRecordsCount, setHealthyRecordsCount] = useState(0);
  const [storageUsedMb, setStorageUsedMb] = useState(0);
  // P2-21 (review 2026-12-02): a failed automatic backup used to fail
  // silently (console.warn only) — surface it here.
  const [autoBackupFailure, setAutoBackupFailure] = useState<{ at: string; reason: string } | null>(null);
  // N24 (review 2026-12-07): keys that failed migration had no reader
  // anywhere — their raw bytes sit quarantined with no UI. Surface them
  // here with a retry + view-preserved action.
  const [migrationFailedKeys, setMigrationFailedKeys] = useState<string[]>([]);
  const [migrationRetryBusy, setMigrationRetryBusy] = useState(false);
  const [migrationRetryMsg, setMigrationRetryMsg] = useState<string | null>(null);
  const [migrationRawShown, setMigrationRawShown] = useState<Record<string, string | null>>({});
  // 2026-12-19: lesson deletion audit — pull-refresh restored 5
  // standing lessons and the teacher asked why they were deleted.
  // The audit log existed but had no reader anywhere.
  const [deletionAudit, setDeletionAudit] = useState<LessonDeletionAuditEntry[]>([]);

  // Interactive Modals
  const [viewCategory, setViewCategory] = useState<OrphanCategoryType | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<OrphanCategoryType | 'all' | null>(null);
  const [singleDeleteItemId, setSingleDeleteItemId] = useState<string | null>(null);
  const [cleanupResults, setCleanupResults] = useState<CleanupBreakdown | null>(null);
  // FIX165-E (24-3): re-entrancy guard + visible failure state.
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupError, setCleanupError] = useState<string | null>(null);

  const isRtl = language === 'ar';

  // Set of active valid group IDs (excluding soft-deleted groups)
  const validGroupIds = useMemo(() => {
    return new Set(groups.filter(g => !isDeletedRecord(g)).map(g => trimId33(g.id))); // R33 deleted:'false' group is valid — its rows are not orphans
  }, [groups]);

  // Main Asynchronous Scanner Function
  const scanDatabaseAsync = useCallback(async () => {
    setIsScanning(true);
    // Non-blocking asynchronous yield
    await new Promise(r => setTimeout(r, 80));

    try {
      const [rawHistoricalLessons, rawHistoricalPayments] = await Promise.all([
        getHistoricalLessons(),
        getHistoricalPayments()
      ]);

      const activeGroups = groups.filter(g => !isDeletedRecord(g));
      const activeStudents = students.filter(s => isLiveActiveRecord(s)); // Team40/R23R10/R33: archived variants = doesn't exist, never cleanup fodder
      const allHistoricalLessons = rawHistoricalLessons.filter(l => !isDeletedRecord(l));
      const allHistoricalPayments = rawHistoricalPayments.filter(p => !isDeletedRecord(p));

      const currentGroupIds = new Set(activeGroups.map(g => trimId33(g.id)));

      // Helper: check if a group reference is missing, invalid, or points to deleted group
      const isOrphanedGroupRef = (groupId: string | undefined): boolean => {
        if (!groupId || groupId.trim() === '') return true;
        if (groupId.trim() === 'quick_group') return false; // Quick lesson exception if applicable
        return !currentGroupIds.has(groupId.trim()); // R33 padded group ref is not an orphan
      };

      // Live Team A 2026-12-22: quick/groupless lessons and open
      // payments whose STUDENT is gone are orphans too — the
      // quick_group exception hid a deleted student's quick lesson
      // forever, and their open record resurrected as due. Group
      // lessons belong to the group (not flagged for one departed
      // student); paid payments are money history (not flagged).
      const liveStudentIds = new Set(activeStudents.map(st => trimId33(st.id)));
      const isStudentOrphanLesson = (l: Lesson): boolean =>
        Boolean(trimId33(l.studentId)) && !liveStudentIds.has(trimId33(l.studentId))
        && (!trimId33(l.groupId) || trimId33(l.groupId) === 'quick_group')
        && ['scheduled', 'in_progress', 'pending_action'].includes(String(l.status || '').trim().toLowerCase());
      const isStudentOrphanPayment = (p: PaymentRecord): boolean =>
        Boolean(trimId33(p.studentId)) && !liveStudentIds.has(trimId33(p.studentId))
        && ['pending', 'partial', 'due', 'not_paid', 'overdue', 'unpaid'].includes(String(p.status || '').trim().toLowerCase());

      // 1. Students Without Group
      const stOrphans = activeStudents.filter(st => isOrphanedGroupRef(st.groupId));

      // 2 & 3. Sessions vs Calendar Sessions Without Group
      const sessionOrphans: Lesson[] = [];
      const calendarOrphans: Lesson[] = [];
      const attendanceOrphans: Lesson[] = [];
      const homeworkOrphans: Lesson[] = [];
      const examOrphans: Lesson[] = [];

      allHistoricalLessons.forEach(l => {
        const isOrphanGroup = isOrphanedGroupRef(l.groupId) || isStudentOrphanLesson(l);

        if (isOrphanGroup) {
          if (isScheduled33(l.status)) {
            calendarOrphans.push(l);
          } else {
            sessionOrphans.push(l);
          }

          // Check for attendance records in orphaned lesson
          if (l.report?.attendanceStatus || (l.report?.studentAttendance && Object.keys(l.report.studentAttendance).length > 0)) {
            attendanceOrphans.push(l);
          }

          // Check for homework records in orphaned lesson
          if (l.report?.homeworkStatus || l.report?.homeworkTitle || (l.report?.studentHomeworkDone && Object.keys(l.report.studentHomeworkDone).length > 0)) {
            homeworkOrphans.push(l);
          }

          // Check for exam/quiz records in orphaned lesson
          if (
            l.report?.quizScore !== undefined || 
            l.report?.examScore !== undefined || 
            l.report?.dictationScore || 
            l.report?.arabicExamScore ||
            (l.report?.studentDictationGrade && Object.keys(l.report.studentDictationGrade).length > 0) ||
            (l.report?.studentExamGrade && Object.keys(l.report.studentExamGrade).length > 0)
          ) {
            examOrphans.push(l);
          }
        }
      });

      // 4. Payments Without Group
      const paymentOrphans = allHistoricalPayments.filter(p => isOrphanedGroupRef(p.groupId) || isStudentOrphanPayment(p));

      // Update state arrays
      setOrphanedStudents(stOrphans);
      setOrphanedSessions(sessionOrphans);
      setOrphanedCalendarSessions(calendarOrphans);
      setOrphanedPayments(paymentOrphans);
      setOrphanedAttendanceLessons(attendanceOrphans);
      setOrphanedHomeworkLessons(homeworkOrphans);
      setOrphanedExamLessons(examOrphans);

      // Compute healthy count
      const healthySts = activeStudents.length - stOrphans.length;
      const healthySess = allHistoricalLessons.length - (sessionOrphans.length + calendarOrphans.length);
      const healthyPay = allHistoricalPayments.length - paymentOrphans.length;
      const totalHealthy = Math.max(0, healthySts + healthySess + healthyPay + activeGroups.length);
      setHealthyRecordsCount(totalHealthy);

      // Estimate storage used in MB. FIX165-E (24-6): the old figure
      // measured only 4 collections, so localStorage-full pressure
      // never showed on the page meant to diagnose it. Take the
      // largest honest lower bound: collection snapshot, real
      // localStorage key+value bytes, and origin estimate (IndexedDB).
      try {
        const snapshotStr = JSON.stringify({
          students: activeStudents,
          groups: activeGroups,
          lessons: allHistoricalLessons,
          payments: allHistoricalPayments
        });
        let bytes = new Blob([snapshotStr]).size;
        try {
          let lsBytes = 0;
          for (let i = 0; i < window.localStorage.length; i++) {
            const k = window.localStorage.key(i);
            if (k) lsBytes += (k.length + (window.localStorage.getItem(k)?.length || 0)) * 2;
          }
          bytes = Math.max(bytes, lsBytes);
        } catch {}
        try {
          const est = await navigator.storage?.estimate?.();
          if (est?.usage) bytes = Math.max(bytes, est.usage);
        } catch {}
        setStorageUsedMb(parseFloat((bytes / (1024 * 1024)).toFixed(2)));
      } catch {
        setStorageUsedMb(0);
      }

      setLastScanTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch (err) {
      console.warn('Error during database health scan:', err);
    } finally {
      setIsScanning(false);
    }
  }, [students, groups, getHistoricalLessons, getHistoricalPayments]);

  // Initial scan on mount
  useEffect(() => {
    scanDatabaseAsync();
  }, [scanDatabaseAsync]);

  // P2-21: read the automatic-backup failure flag (written by
  // useAutomatedDailyBackup; cleared on the next successful backup).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { storage } = await import('../services/storageService');
        const failureRaw = await storage.getItem('dl_auto_backup_last_failure');
        if (cancelled || !failureRaw) return;
        const parsed = typeof failureRaw === 'string' ? JSON.parse(failureRaw) : failureRaw;
        if (parsed && typeof parsed.at === 'string') {
          setAutoBackupFailure({ at: parsed.at, reason: String(parsed.reason || '') });
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Lesson deletion audit: who/what removed each lesson, newest first.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await storage.getItem(LESSON_DELETION_AUDIT_KEY);
        if (!cancelled && Array.isArray(raw)) setDeletionAudit(raw as LessonDeletionAuditEntry[]);
      } catch {}
    })();
    return () => { cancelled = true; };
  }, []);

  // N24 (review 2026-12-07): load the failed-migration keys list so the
  // Data Health Center can show it (previously unreadable anywhere).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { getMigrationFailedKeys } = await import('../services/migrationService');
        const keys = await getMigrationFailedKeys();
        if (!cancelled) setMigrationFailedKeys(keys);
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // N24: retry the failed-keys migration, then refresh the list.
  const retryMigration = async () => {
    setMigrationRetryBusy(true);
    setMigrationRetryMsg(null);
    try {
      const { migrateFromLocalStorageToIndexedDB, getMigrationFailedKeys } = await import('../services/migrationService');
      await migrateFromLocalStorageToIndexedDB();
      const keys = await getMigrationFailedKeys();
      setMigrationFailedKeys(keys);
      setMigrationRetryMsg(
        keys.length === 0
          ? _t('تم ترحيل كل المفاتيح بنجاح', 'All keys migrated successfully', 'Alle Schlüssel erfolgreich migriert')
          : _t(`باقي ${keys.length} مفاتيح فشلت`, `${keys.length} keys still failing`, `${keys.length} Schlüssel weiterhin fehlerhaft`)
      );
    } catch {
      setMigrationRetryMsg(_t('فشلت إعادة المحاولة', 'Retry failed', 'Erneuter Versuch fehlgeschlagen'));
    } finally {
      setMigrationRetryBusy(false);
    }
  };

  // N24: toggle the preserved (quarantined) raw bytes for one failed key.
  const toggleMigrationRaw = async (key: string) => {
    if (migrationRawShown[key] !== undefined) {
      setMigrationRawShown((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }
    try {
      const { getQuarantinedRawValue } = await import('../services/migrationService');
      const raw = await getQuarantinedRawValue(key);
      setMigrationRawShown((prev) => ({ ...prev, [key]: raw === null ? null : raw.slice(0, 500) }));
    } catch {
      setMigrationRawShown((prev) => ({ ...prev, [key]: null }));
    }
  };

  // Calculated totals
  // FIX165-E (24-6): attendance/homework/exam orphans are subsets of
  // the same orphan lessons — count UNIQUE records for the header
  // total, health-score denominator and Clean-All confirmation
  // (per-category counts stay as they are).
  const totalOrphanedRecords = useMemo(() => {
    const lessonIds = new Set<string>();
    for (const l of [
      ...orphanedSessions, ...orphanedCalendarSessions,
      ...orphanedAttendanceLessons, ...orphanedHomeworkLessons, ...orphanedExamLessons,
    ]) lessonIds.add(l.id);
    return orphanedStudents.length + lessonIds.size + orphanedPayments.length;
  }, [
    orphanedStudents, orphanedSessions, orphanedCalendarSessions,
    orphanedPayments, orphanedAttendanceLessons,
    orphanedHomeworkLessons, orphanedExamLessons,
  ]);

  const totalRecords = healthyRecordsCount + totalOrphanedRecords;

  const healthScore = useMemo(() => {
    if (totalRecords === 0) return 100;
    return Math.min(100, Math.max(0, Math.round((healthyRecordsCount / totalRecords) * 100)));
  }, [healthyRecordsCount, totalRecords]);

  const healthStatusInfo = useMemo(() => {
    if (healthScore >= 90) {
      return {
        badge: _t('🟢 ممتاز', '🟢 Excellent', '🟢 Ausgezeichnet'),
        bg: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
        scoreColor: 'text-emerald-600 dark:text-emerald-400',
        level: 'excellent'
      };
    } else if (healthScore >= 60) {
      return {
        badge: _t('🟡 يحتاج تنظيف', '🟡 Needs Cleanup', '🟡 Wartung erforderlich'),
        bg: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30',
        scoreColor: 'text-amber-600 dark:text-amber-400',
        level: 'needs_cleanup'
      };
    } else {
      return {
        badge: _t('🔴 حرج', '🔴 Critical', '🔴 Kritisch'),
        bg: 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30',
        scoreColor: 'text-rose-600 dark:text-rose-400',
        level: 'critical'
      };
    }
  }, [healthScore, language, t, _t]);

  // Existing profile consistency checks (missing parent phone, missing group details)
  const healthData = useMemo(() => {
    const studentsWithoutParentPhone: Student[] = [];
    const studentsWithoutEnglishName: Student[] = [];
    const groupsWithoutSchedule: Group[] = [];
    const groupsWithoutPrice: Group[] = [];
    const groupsWithoutZoomLink: Group[] = [];
    const groupsWithoutAddress: Group[] = [];
    const groupsWithMultipleStudentsWithoutWhatsApp: { group: Group; studentCount: number }[] = [];

    // Map active student count per group
    const studentCountByGroupId: Record<string, number> = {};

    const profileStudents = students.filter(st => isLiveActiveRecord(st)); // Team40/R23R10/R33
    profileStudents.forEach(st => {
      if (st.groupId) {
        studentCountByGroupId[st.groupId] = (studentCountByGroupId[st.groupId] || 0) + 1;
      }
      if (!st.parentPhone || st.parentPhone.trim() === '') {
        studentsWithoutParentPhone.push(st);
      }
      if (!st.certificateName || st.certificateName.trim() === '') {
        studentsWithoutEnglishName.push(st);
      }
    });

    groups.filter(g => isLiveActiveRecord(g)).forEach(g => { // R23R10/R33
      const hasSchedule = (g.scheduleDays && g.scheduleDays.length > 0) || (g.schedules && g.schedules.length > 0);
      if (!hasSchedule) {
        groupsWithoutSchedule.push(g);
      }
      if (!g.pricePerSession && !g.monthlyPackagePrice) {
        groupsWithoutPrice.push(g);
      }
      const hasStandardizedSessionLink = (groupWeeklySessions || []).some(
        (s) => !isDeletedRecord(s) && trimId33(s.groupId) === trimId33(g.id) && Boolean((s.zoomJoinUrl || '').trim())
      );
      if (groupType36(g.type) === 'online' && !hasStandardizedSessionLink && (!g.zoomLink || g.zoomLink.trim() === '')) {
        groupsWithoutZoomLink.push(g);
      }
      if (groupType36(g.type) === 'offline' && (!g.address || g.address.trim() === '')) {
        groupsWithoutAddress.push(g);
      }
      
      const count = studentCountByGroupId[g.id] || 0;
      if (count > 1 && (!g.whatsAppGroupLink || g.whatsAppGroupLink.trim() === '')) {
        groupsWithMultipleStudentsWithoutWhatsApp.push({ group: g, studentCount: count });
      }
    });

    const completeStudentsCount = profileStudents.filter(st => st.parentPhone?.trim() && st.certificateName?.trim()).length; // Team40: missing both counted once

    return {
      completeStudentsCount,
      studentsWithoutParentPhone,
      studentsWithoutEnglishName,
      groupsWithoutSchedule,
      groupsWithoutPrice,
      groupsWithoutZoomLink,
      groupsWithoutAddress,
      groupsWithMultipleStudentsWithoutWhatsApp
    };
  }, [students, groups, groupWeeklySessions]);

  // Perform actual safe cleanup.
  // FIX165-E (24-1/2/3/6): single-delete honours singleItemId in EVERY
  // category (attendance/homework/exams used to strip all orphans);
  // category/all cleanup excludes soft-deleted records the scan never
  // counted; busy guard + try/catch so a storage-full partial delete
  // is reported with completed categories instead of silent; recovered
  // MB computed from fresh data with no fabricated floor.
  // Team40: single deletes REVALIDATE category criteria at execution
  // (a record that stopped being an orphan is kept); attendance/
  // homework/exam stripping runs before lesson deletion so the
  // Clean-All breakdown counts what the scan counted; every hard
  // delete leaves a purge tombstone (+ pruned-lesson tombstone and a
  // teacher-delete audit entry for lessons) so a peer/backup copy
  // cannot resurrect it.
  const executeCleanup = async (target: OrphanCategoryType | 'all', singleItemId?: string) => {
    if (cleanupBusy) return;
    setCleanupBusy(true);
    setCleanupError(null);
    let deletedStCount = 0;
    let deletedSessCount = 0;
    let deletedCalCount = 0;
    let deletedPayCount = 0;
    let deletedAttCount = 0;
    let deletedHwCount = 0;
    let deletedExamsCount = 0;
    const completed: string[] = [];
    let freshStudents: Student[] | null = null;
    const purgedToAdd: PurgedRecordTombstone[] = [];
    const removedLessons: Lesson[] = [];
    let tombstonesPersisted = false;
    const persistTombstones = async () => {
      if (tombstonesPersisted || purgedToAdd.length === 0) return;
      tombstonesPersisted = true;
      setRecentlyDeleted(prev => {
        const existing = prev.purgedRecords || [];
        const seen = new Set(existing.map(r => `${r.type}:${r.id}`));
        const merged = [...existing, ...purgedToAdd.filter(r => !seen.has(`${r.type}:${r.id}`))];
        // Also drop any trash copies of the purged records.
        const purgedIds = new Set(purgedToAdd.map(r => r.id));
        const dropTrashed = (bucket: any[] | undefined) =>
          (bucket || []).filter(e => !purgedIds.has(String(e?.item?.id)));
        return {
          ...prev,
          students: dropTrashed(prev.students),
          groups: prev.groups,
          lessons: dropTrashed(prev.lessons),
          payments: dropTrashed(prev.payments),
          sets: prev.sets,
          purgedRecords: merged
        };
      });
      if (removedLessons.length > 0) {
        addPrunedLessonIds(removedLessons.map(l => l.id));
        try {
          const existingAudit = await storage.getItem(LESSON_DELETION_AUDIT_KEY);
          await storage.setItem(
            LESSON_DELETION_AUDIT_KEY,
            appendLessonDeletionAudit(existingAudit, removedLessons, 'teacher-data-health-cleanup')
          );
        } catch {}
      }
    };
    const recordPurged = (type: PurgedRecordTombstone['type'], id: string) => {
      purgedToAdd.push({ id: String(id), type, purgedAt: new Date().toISOString(), updatedAt: Date.now() });
    };

    const snapshotMb = (sts: unknown, less: unknown, pays: unknown) => {
      try {
        return new Blob([JSON.stringify({
          students: sts, groups: groups.filter(g => !isDeletedRecord(g)), lessons: less, payments: pays,
        })]).size / (1024 * 1024);
      } catch { return 0; }
    };

    try {
      const currentGroupIds = new Set(groups.filter(g => !isDeletedRecord(g)).map(g => trimId33(g.id)));
      const isOrphan = (groupId: string | undefined) => !groupId || (groupId.trim() !== 'quick_group' && !currentGroupIds.has(groupId.trim())); // R33
      // Live Team A: mirror the scan's student-orphan rules at
      // execution; students purged in this same Clean-All run count
      // as gone so their quick lessons/open records go with them.
      const purgedThisRunStudentIds = (target === 'students' || target === 'all')
        ? new Set(students.filter(st => isLiveActiveRecord(st) && isOrphan(st.groupId)).map(st => trimId33(st.id)))
        : new Set<string>();
      const liveStudentIds = new Set(students
        .filter(st => isLiveActiveRecord(st) && !purgedThisRunStudentIds.has(trimId33(st.id)))
        .map(st => trimId33(st.id)));
      const isStudentOrphanLesson = (l: Lesson): boolean =>
        Boolean(trimId33(l.studentId)) && !liveStudentIds.has(trimId33(l.studentId))
        && (!trimId33(l.groupId) || trimId33(l.groupId) === 'quick_group')
        && ['scheduled', 'in_progress', 'pending_action'].includes(String(l.status || '').trim().toLowerCase());
      const isStudentOrphanPayment = (p: PaymentRecord): boolean =>
        Boolean(trimId33(p.studentId)) && !liveStudentIds.has(trimId33(p.studentId))
        && ['pending', 'partial', 'due', 'not_paid', 'overdue', 'unpaid'].includes(String(p.status || '').trim().toLowerCase());
      const initialStorageMb = snapshotMb(
        students.filter(st => !isDeletedRecord(st)),
        (await getHistoricalLessons()).filter(l => !isDeletedRecord(l)),
        (await getHistoricalPayments()).filter(pay => !isDeletedRecord(pay)),
      );

      // Targets 5-7 first (Team40): stripping report fields before
      // the lessons themselves are deleted keeps the Clean-All
      // breakdown honest instead of reporting 0.
      const inScope = (l: Lesson) =>
        !isDeletedRecord(l) && isOrphan(l.groupId) && (!singleItemId || trimId33(l.id) === trimId33(singleItemId));

      // Target 5: Attendance Records Without Group
      if (target === 'attendance' || target === 'all') {
        let attCount = 0;
        await updateFullLessonsStorage(all => all.map(l => {
          if (inScope(l) && l.report && (l.report.attendanceStatus || l.report.studentAttendance)) {
            attCount++;
            const updatedReport = { ...l.report };
            delete updatedReport.attendanceStatus;
            delete updatedReport.studentAttendance;
            // Round2-D: stamp the strip — without updatedAt the
            // peer's unstripped copy tied/won the merge and the
            // report fields resurrected on next sync.
            return { ...l, report: updatedReport, updatedAt: Date.now() };
          }
          return l;
        }));
        deletedAttCount = attCount;
        completed.push('attendance');
      }

      // Target 6: Homework Records Without Group
      if (target === 'homework' || target === 'all') {
        let hwCount = 0;
        await updateFullLessonsStorage(all => all.map(l => {
          if (inScope(l) && l.report && (l.report.homeworkStatus || l.report.homeworkTitle || l.report.studentHomeworkDone)) {
            hwCount++;
            const updatedReport = { ...l.report };
            delete updatedReport.homeworkStatus;
            delete updatedReport.homeworkTitle;
            delete updatedReport.homeworkDescription;
            delete updatedReport.studentHomeworkDone;
            delete updatedReport.arabicHomeworkOption;
            delete updatedReport.arabicHomeworkRequired;
            return { ...l, report: updatedReport, updatedAt: Date.now() }; // Round2-D stamp (see attendance strip)
          }
          return l;
        }));
        deletedHwCount = hwCount;
        completed.push('homework');
      }

      // Target 7: Exam Records Without Group
      if (target === 'exams' || target === 'all') {
        let examCount = 0;
        await updateFullLessonsStorage(all => all.map(l => {
          if (inScope(l) && l.report && (
            l.report.quizScore !== undefined ||
            l.report.examScore !== undefined ||
            l.report.dictationScore ||
            l.report.arabicExamScore ||
            l.report.studentDictationGrade ||
            l.report.studentExamGrade
          )) {
            examCount++;
            const updatedReport = { ...l.report };
            delete updatedReport.quizScore;
            delete updatedReport.examScore;
            delete updatedReport.dictationScore;
            delete updatedReport.arabicExamScore;
            delete updatedReport.studentDictationGrade;
            delete updatedReport.studentExamGrade;
            return { ...l, report: updatedReport, updatedAt: Date.now() }; // Round2-D stamp (see attendance strip)
          }
          return l;
        }));
        deletedExamsCount = examCount;
        completed.push('exams');
      }

      // Target 1: Students (single delete revalidates orphan+active)
      if (target === 'students' || target === 'all') {
        freshStudents = await updateFullStudentsStorage(all => {
          const removable = (st: Student) =>
            isLiveActiveRecord(st) && isOrphan(st.groupId) // R23R10/R33: archived variants never purgeable
            && (!singleItemId || trimId33(st.id) === trimId33(singleItemId));
          const removed = all.filter(removable);
          removed.forEach(st => recordPurged('student', st.id));
          deletedStCount = removed.length;
          return all.filter(st => !removable(st));
        });
        completed.push('students');
      }

      // Target 2: Sessions (non-scheduled lessons without group)
      if (target === 'sessions' || target === 'all') {
        await updateFullLessonsStorage(all => {
          const removable = (l: Lesson) =>
            !isDeletedRecord(l) && !isScheduled33(l.status) && (isOrphan(l.groupId) || isStudentOrphanLesson(l))
            && (!singleItemId || trimId33(l.id) === trimId33(singleItemId));
          const removed = all.filter(removable);
          removed.forEach(l => { recordPurged('lesson', l.id); removedLessons.push(l); });
          deletedSessCount = removed.length;
          return all.filter(l => !removable(l));
        });
        completed.push('sessions');
      }

      // Target 3: Calendar Sessions (scheduled lessons without group)
      if (target === 'calendarSessions' || target === 'all') {
        await updateFullLessonsStorage(all => {
          const removable = (l: Lesson) =>
            !isDeletedRecord(l) && isScheduled33(l.status) && (isOrphan(l.groupId) || isStudentOrphanLesson(l))
            && (!singleItemId || trimId33(l.id) === trimId33(singleItemId));
          const removed = all.filter(removable);
          removed.forEach(l => { recordPurged('lesson', l.id); removedLessons.push(l); });
          deletedCalCount = removed.length;
          return all.filter(l => !removable(l));
        });
        completed.push('calendarSessions');
      }

      // Target 4: Payments
      if (target === 'payments' || target === 'all') {
        await updateFullPaymentsStorage(all => {
          const removable = (pay: PaymentRecord) =>
            !isDeletedRecord(pay) && (isOrphan(pay.groupId) || isStudentOrphanPayment(pay))
            && (!singleItemId || trimId33(pay.id) === trimId33(singleItemId));
          const removed = all.filter(removable);
          removed.forEach(pay => recordPurged('payment', pay.id));
          deletedPayCount = removed.length;
          return all.filter(pay => !removable(pay));
        });
        completed.push('payments');
      }

      await persistTombstones();
      refreshCalendarAndDashboard();

      const endingStorageMb = snapshotMb(
        (freshStudents ?? students).filter(st => !isDeletedRecord(st)),
        (await getHistoricalLessons()).filter(l => !isDeletedRecord(l)),
        (await getHistoricalPayments()).filter(pay => !isDeletedRecord(pay)),
      );
      const recoveredMb = Math.max(0, parseFloat((initialStorageMb - endingStorageMb).toFixed(2)));

      await scanDatabaseAsync();
      setConfirmDeleteTarget(null);
      setSingleDeleteItemId(null);
      setViewCategory(null);
      setCleanupResults({
        students: deletedStCount,
        sessions: deletedSessCount,
        calendarEvents: deletedCalCount,
        payments: deletedPayCount,
        attendance: deletedAttCount,
        homework: deletedHwCount,
        exams: deletedExamsCount,
        storageRecoveredMb: recoveredMb
      });
    } catch (err: any) {
      // Partial cleanup is named, never presented as nothing/success.
      // Tombstones for the categories that DID complete still land.
      try { await persistTombstones(); } catch {}
      console.error('Data health cleanup failed:', err);
      setCleanupError(
        _t(
          `فشل التنظيف${completed.length ? ` بعد إكمال: ${completed.join('، ')}` : ''}. قد تكون المساحة ممتلئة — حرّر مساحة ثم أعد المحاولة.`,
          `Cleanup failed${completed.length ? ` after completing: ${completed.join(', ')}` : ''}. Storage may be full — free space and retry.`,
          `Bereinigung fehlgeschlagen${completed.length ? ` nach: ${completed.join(', ')}` : ''}. Speicher ggf. voll — Platz schaffen und erneut versuchen.`
        )
      );
      try { await scanDatabaseAsync(); } catch {}
    } finally {
      setCleanupBusy(false);
    }
  };

  // Helper labels for category titles
  const getCategoryTitle = (cat: OrphanCategoryType): string => {
    switch (cat) {
      case 'students':
        return _t('طلاب بدون مجموعة', 'Students Without Group', 'Schüler ohne Gruppe');
      case 'sessions':
        return _t('حصص بدون مجموعة', 'Sessions Without Group', 'Sitzungen ohne Gruppe');
      case 'calendarSessions':
        return _t('أحداث تقويم بدون مجموعة', 'Calendar Sessions Without Group', 'Kalenderevents ohne Gruppe');
      case 'payments':
        return _t('مدفوعات بدون مجموعة', 'Payments Without Group', 'Zahlungen ohne Gruppe');
      case 'attendance':
        return _t('سجلات حضور بدون مجموعة', 'Attendance Records Without Group', 'Anwesenheit ohne Gruppe');
      case 'homework':
        return _t('سجلات واجبات بدون مجموعة', 'Homework Records Without Group', 'Hausaufgaben ohne Gruppe');
      case 'exams':
        return _t('سجلات اختبارات بدون مجموعة', 'Exam Records Without Group', 'Prüfungen ohne Gruppe');
    }
  };

  const getCategoryCount = (cat: OrphanCategoryType): number => {
    switch (cat) {
      case 'students': return orphanedStudents.length;
      case 'sessions': return orphanedSessions.length;
      case 'calendarSessions': return orphanedCalendarSessions.length;
      case 'payments': return orphanedPayments.length;
      case 'attendance': return orphanedAttendanceLessons.length;
      case 'homework': return orphanedHomeworkLessons.length;
      case 'exams': return orphanedExamLessons.length;
    }
  };

  const dhCategoryRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus(dhCategoryRef, !!viewCategory); // Fix165-L
  const dhConfirmRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus(dhConfirmRef, !!confirmDeleteTarget); // Fix165-L
  const dhResultsRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus(dhResultsRef, !!cleanupResults); // Fix165-L
  return (
    <DrillInPageShell
      pageId="data-health"
      title={_t('صحة البيانات والتنظيف', 'Data Health Center', 'Daten-Gesundheitszentrum')}
      onBack={onClose}
      backLabel={_t('رجوع', 'Back', 'Zurück')}
      width="wide"
    >
      <div className={`w-full flex-1 min-h-0 bg-surface flex flex-col ${isRtl ? 'text-right' : 'text-left'}`}>
        {/* Top Bar Header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 sm:p-4 border-b border-surface-border bg-surface-hover/40 shrink-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="p-1.5 sm:p-2.5 bg-primary/10 text-primary rounded-lg sm:rounded-xl shrink-0">
              <ShieldCheck className="w-4 h-4 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-xs sm:text-base text-text-main truncate">
                {_t('صحة البيانات والتنظيف', 'Data Health Center', 'Daten-Gesundheitszentrum')}
              </h2>
              {lastScanTime && (
                <p className="text-[10px] sm:text-[11px] text-text-muted font-medium truncate">
                  {_t(`آخر فحص: ${lastScanTime}`, `Last scan: ${lastScanTime}`, `Letzter Scan: ${lastScanTime}`)}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Quick Action: Scan Database */}
            <button
              onClick={scanDatabaseAsync}
              disabled={isScanning}
              className="min-h-[44px] px-2.5 py-1 sm:px-3 sm:py-1.5 bg-primary/10 hover:bg-primary/20 text-primary rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold transition-all flex items-center gap-1.5 border border-primary/20 cursor-pointer disabled:opacity-50"
              title={_t('فحص قاعدة البيانات واختبار اتساق السجلات', 'Scan Database', 'Datenbank scannen')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{_t('فحص قاعدة البيانات', 'Scan Database', 'Scan durchführen')}</span>
            </button>

          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-6 text-sm">
          
          {/* SECTION 8: Data Health Summary Card */}
          <div className="bg-surface-hover/30 border border-surface-border rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-wider text-text-muted">
                  {_t('ملخص صحة البيانات', 'Data Health Summary', 'Zusammenfassung der Datengesundheit')}
                </span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className={`text-3xl font-black ${healthStatusInfo.scoreColor}`}>
                    {healthScore}%
                  </span>
                  <span className="text-xs text-text-muted font-bold">
                    {_t('مؤشر السلامة', 'Database Health Score', 'Gesundheitswert')}
                  </span>
                </div>
              </div>

              {/* Status Indicator Badge */}
              <div className={`min-h-[44px] px-3 py-1.5 rounded-xl border text-xs font-extrabold flex items-center gap-1.5 ${healthStatusInfo.bg}`}>
                <span>{healthStatusInfo.badge}</span>
              </div>
            </div>

            {/* Health Metrics Grid */}
            <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-surface-border/60 text-center">
              <div className="p-2.5 bg-surface rounded-xl border border-surface-border">
                <span className="block text-xs text-text-muted font-semibold">{_t('سجلات سليمة', 'Healthy Records', 'Gesunde Datensätze')}</span>
                <span className="text-base font-black text-emerald-600 dark:text-emerald-400 mt-0.5 block">{healthyRecordsCount}</span>
              </div>
              <div className="p-2.5 bg-surface rounded-xl border border-surface-border">
                <span className="block text-xs text-text-muted font-semibold">{_t('سجلات معزولة', 'Orphaned Records', 'Isolierte Datensätze')}</span>
                <span className={`text-base font-black mt-0.5 block ${totalOrphanedRecords > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-text-main'}`}>
                  {totalOrphanedRecords}
                </span>
              </div>
              <div className="p-2.5 bg-surface rounded-xl border border-surface-border">
                <span className="block text-xs text-text-muted font-semibold">{_t('المساحة', 'Storage Used', 'Speicherplatz')}</span>
                <span className="text-base font-black text-text-main mt-0.5 block">{storageUsedMb} MB</span>
              </div>
            </div>

            {/* Clean All Button */}
            {totalOrphanedRecords > 0 && (
              <button
                onClick={() => setConfirmDeleteTarget('all')}
                className="w-full mt-2 py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{_t('تنظيف كافة البيانات المعزولة الآن', 'Clean All Orphan Data', 'Alle isolierten Daten bereinigen')} ({totalOrphanedRecords})</span>
              </button>
            )}
          </div>

          {/* MAIN SECTION: Data Integrity & Cleanup */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-primary" />
                <h3 className="font-extrabold text-sm text-text-main uppercase tracking-wider">
                  {_t('سلامة البيانات والتنظيف', 'Data Integrity & Cleanup', 'Integrität & Datenbereinigung')}
                </h3>
              </div>
              <span className="text-xs text-text-muted font-medium">
                {_t('الكشف عن البيانات غير المرتبطة بمجموعات', 'Detect unlinked orphaned data', 'Verwaiste Daten erkennen')}
              </span>
            </div>

            {/* The 7 Orphan Detection Cards */}
            <div className="space-y-2.5">

              {/* 1. Students Without Group */}
              <OrphanCategoryCard
                title={_t('1. طلاب بدون مجموعة', '1. Students Without Group', '1. Schüler ohne Gruppe')}
                definition={_t('سجلات الطلاب التي تفتقد groupId أو تشير إلى مجموعة محذوفة.', 'Student records whose groupId is missing, invalid, or points to a deleted group.', 'Schüler ohne gültige Gruppenzuweisung.')}
                count={orphanedStudents.length}
                icon={<UserX className="w-4 h-4 text-rose-500" />}
                onView={() => setViewCategory('students')}
                onDeleteAll={() => setConfirmDeleteTarget('students')}
                isRtl={isRtl}
                _t={_t}
              />

              {/* 2. Sessions Without Group */}
              <OrphanCategoryCard
                title={_t('2. حصص بدون مجموعة', '2. Sessions Without Group', '2. Sitzungen ohne Gruppe')}
                definition={_t('سجلات الحصص المنفذة والتاريخية غير المرتبطة بمجموعة صحيحة.', 'Lesson sessions whose groupId is missing, invalid, or linked to a deleted group.', 'Unterrichtssitzungen ohne zugewiesene Gruppe.')}
                count={orphanedSessions.length}
                icon={<Activity className="w-4 h-4 text-amber-500" />}
                onView={() => setViewCategory('sessions')}
                onDeleteAll={() => setConfirmDeleteTarget('sessions')}
                isRtl={isRtl}
                _t={_t}
              />

              {/* 3. Calendar Sessions Without Group */}
              <OrphanCategoryCard
                title={_t('3. أحداث تقويم بدون مجموعة', '3. Calendar Sessions Without Group', '3. Kalenderevents ohne Gruppe')}
                definition={_t('أحداث المواعيد المجدولة في التقويم غير المرتبطة بمجموعة مفعّلة.', 'Calendar events whose groupId is missing, invalid, or linked to a deleted group.', 'Geplante Kalendertermine ohne gültige Gruppe.')}
                count={orphanedCalendarSessions.length}
                icon={<Calendar className="w-4 h-4 text-sky-500" />}
                onView={() => setViewCategory('calendarSessions')}
                onDeleteAll={() => setConfirmDeleteTarget('calendarSessions')}
                isRtl={isRtl}
                _t={_t}
              />

              {/* 4. Payments Without Group */}
              <OrphanCategoryCard
                title={_t('4. مدفوعات بدون مجموعة', '4. Payments Without Group', '4. Zahlungen ohne Gruppe')}
                definition={_t('سجلات المعاملات والرسوم المالية المرتبطة بمجموعات محذوفة.', 'Payment records linked to missing or deleted groups.', 'Zahlungsdatensätze ohne verknüpfte Gruppe.')}
                count={orphanedPayments.length}
                icon={<DollarSign className="w-4 h-4 text-emerald-500" />}
                onView={() => setViewCategory('payments')}
                onDeleteAll={() => setConfirmDeleteTarget('payments')}
                isRtl={isRtl}
                _t={_t}
              />

              {/* 5. Attendance Records Without Group */}
              <OrphanCategoryCard
                title={_t('5. سجلات حضور بدون مجموعة', '5. Attendance Records Without Group', '5. Anwesenheit ohne Gruppe')}
                definition={_t('سجلات كشوف الحضور والغياب لل حصص غير المرتبطة بمجموعة.', 'Attendance records linked to missing or deleted groups.', 'Anwesenheitseinträge ohne zugewiesene Gruppe.')}
                count={orphanedAttendanceLessons.length}
                icon={<CheckSquare className="w-4 h-4 text-indigo-500" />}
                onView={() => setViewCategory('attendance')}
                onDeleteAll={() => setConfirmDeleteTarget('attendance')}
                isRtl={isRtl}
                _t={_t}
              />

              {/* 6. Homework Records Without Group */}
              <OrphanCategoryCard
                title={_t('6. سجلات واجبات بدون مجموعة', '6. Homework Records Without Group', '6. Hausaufgaben ohne Gruppe')}
                definition={_t('بيانات متابعة الواجبات المنزلية المرتبطة بمجموعات ملغاة.', 'Homework records linked to missing or deleted groups.', 'Hausaufgabeneinträge ohne verknüpfte Gruppe.')}
                count={orphanedHomeworkLessons.length}
                icon={<BookOpen className="w-4 h-4 text-purple-500" />}
                onView={() => setViewCategory('homework')}
                onDeleteAll={() => setConfirmDeleteTarget('homework')}
                isRtl={isRtl}
                _t={_t}
              />

              {/* 7. Exam/Quiz Records Without Group */}
              <OrphanCategoryCard
                title={_t('7. سجلات اختبارات بدون مجموعة', '7. Exam/Quiz Records Without Group', '7. Prüfungen ohne Gruppe')}
                definition={_t('درجات الامتحانات والاختبارات القصيرة المرتبطة بمجموعات غير موجودة.', 'Exam results linked to missing or deleted groups.', 'Prüfungsergebnisse ohne zugewiesene Gruppe.')}
                count={orphanedExamLessons.length}
                icon={<Award className="w-4 h-4 text-orange-500" />}
                onView={() => setViewCategory('exams')}
                onDeleteAll={() => setConfirmDeleteTarget('exams')}
                isRtl={isRtl}
                _t={_t}
              />
            </div>
          </div>

          {/* SECTION: Student & Group Profile Consistency Checks */}
          <div className="pt-4 border-t border-surface-border space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-text-muted" />
              <h3 className="font-extrabold text-xs uppercase tracking-wider text-text-muted">
                {_t('اكتمل الملف والتفاصيل', 'Profile Field Integrity', 'Profilvollständigkeit')}
              </h3>
            </div>

            {/* Complete Students Counter */}
            <div className="flex items-center gap-3 p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-700 dark:text-emerald-400 font-bold text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{healthData.completeStudentsCount} {_t('طالب مكتمل البيانات', 'Students with complete data', 'Schüler mit vollständigen Daten')}</span>
            </div>

            {/* Automatic backup failure (P2-21) */}
            {autoBackupFailure && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-xs">
                  <AlertTriangle className="w-4 h-4" />
                  <span>{_t('فشل آخر نسخة احتياطية تلقائية — لم تُحفظ', 'Last automatic backup failed — nothing was saved', 'Letzte automatische Sicherung fehlgeschlagen — nichts gespeichert')}</span>
                </div>
                <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs text-text-main">
                  {_t(
                    'النسخ التلقائية على جهازك بس، وآخر محاولة فشلت — صدّر نسخة برّه الجهاز من مركز النسخ الاحتياطي.',
                    'Automatic backups stay on this device only, and the last attempt failed — export a copy outside the device from the Backup Center.',
                    'Automatische Sicherungen bleiben nur auf diesem Gerät, und der letzte Versuch ist fehlgeschlagen — exportiere eine Kopie aus dem Backup-Center.'
                  )}
                  {autoBackupFailure.at ? ` · ${new Date(autoBackupFailure.at).toLocaleDateString()}` : ''}
                  {autoBackupFailure.reason ? ` — ${autoBackupFailure.reason}` : ''}
                </div>
              </div>
            )}

            {/* N24: keys that failed migration — raw bytes quarantined, data runs on empty defaults */}
            {migrationFailedKeys.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-xs">
                  <AlertTriangle className="w-4 h-4" />
                  <span>{migrationFailedKeys.length} {_t('مفاتيح فشل ترحيلها — بياناتها محفوظة ولم تُرحَّل', 'Keys failed to migrate — data preserved but not migrated', 'Schlüssel konnten nicht migriert werden — Daten erhalten, aber nicht migriert')}</span>
                </div>
                <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs text-text-main">
                  {_t(
                    'مجموعة بيانات لم تنتقل للتخزين الجديد وبتشتغل على بيانات افتراضية فاضية — النسخة الأصلية محفوظة. جرّب إعادة المحاولة أو اعرض النسخة المحفوظة.',
                    'A data collection did not move to the new storage and runs on empty defaults — the original bytes are preserved. Retry the migration or view the preserved copy.',
                    'Eine Datensammlung wurde nicht in den neuen Speicher übernommen und läuft mit leeren Standardwerten — die Originaldaten sind erhalten. Versuche die Migration erneut oder sieh dir die erhaltene Kopie an.'
                  )}
                </div>
                <div className="space-y-1 pl-6 rtl:pl-0 rtl:pr-6">
                  {migrationFailedKeys.map((key) => (
                    <div key={key} className="p-2 bg-surface-hover/50 rounded-lg text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium text-text-main break-all">{key}</span>
                        <button
                          onClick={() => toggleMigrationRaw(key)}
                          className="min-h-[44px] px-3 py-1 bg-amber-500 text-white rounded-md font-bold hover:bg-amber-600 transition-colors cursor-pointer shrink-0"
                        >
                          {migrationRawShown[key] !== undefined ? _t('إخفاء', 'Hide', 'Ausblenden') : _t('عرض المحفوظ', 'View preserved', 'Erhaltene anzeigen')}
                        </button>
                      </div>
                      {migrationRawShown[key] !== undefined && (
                        <pre className="max-h-24 overflow-auto whitespace-pre-wrap break-all text-[10px] text-text-muted bg-surface rounded p-1.5" dir="ltr">
                          {migrationRawShown[key] === null
                            ? _t('لا توجد نسخة محفوظة لهذا المفتاح.', 'No preserved copy for this key.', 'Keine erhaltene Kopie für diesen Schlüssel.')
                            : (migrationRawShown[key] || _t('(فارغ)', '(empty)', '(leer)'))}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
                <button
                  onClick={retryMigration}
                  disabled={migrationRetryBusy}
                  className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{migrationRetryBusy ? _t('جارٍ إعادة المحاولة…', 'Retrying…', 'Wird erneut versucht…') : _t('إعادة محاولة الترحيل', 'Retry migration', 'Migration erneut versuchen')}</span>
                </button>
                {migrationRetryMsg && (
                  <div className="text-xs font-bold text-text-main">{migrationRetryMsg}</div>
                )}
              </div>
            )}

            {/* Missing Parent Phone (Students) */}
            {healthData.studentsWithoutParentPhone.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-xs">
                  <AlertTriangle className="w-4 h-4" />
                  <span>{healthData.studentsWithoutParentPhone.length} {_t('طلاب بدون رقم ولي أمر', 'Students missing parent phone', 'Schüler ohne Eltern-Telefonnummer')}</span>
                </div>
                <div className="space-y-1 pl-6 rtl:pl-0 rtl:pr-6">
                  {healthData.studentsWithoutParentPhone.map(st => (
                    <div key={st.id} className="flex items-center justify-between p-2 bg-surface-hover/50 rounded-lg text-xs">
                      <span className="font-medium text-text-main">{st.name}</span>
                      <button 
                        onClick={() => setSelectedStudent(st)}
                        className="min-h-[44px] px-3 py-1 bg-amber-500 text-white rounded-md font-bold hover:bg-amber-600 transition-colors cursor-pointer"
                      >
                        {_t('إصلاح', 'Fix Now', 'Jetzt beheben')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Missing English/Latin Certificate Name (Students) */}
            {healthData.studentsWithoutEnglishName.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-xs">
                  <AlertTriangle className="w-4 h-4" />
                  <span>{healthData.studentsWithoutEnglishName.length} {_t('طلاب بدون اسم إنجليزي للشهادات', 'Students missing English name for certificates', 'Schülern fehlt der englische Name für Zertifikate')}</span>
                </div>
                <div className="space-y-1 pl-6 rtl:pl-0 rtl:pr-6">
                  {healthData.studentsWithoutEnglishName.map(st => (
                    <div key={st.id} className="flex items-center justify-between p-2 bg-surface-hover/50 rounded-lg text-xs">
                      <span className="font-medium text-text-main">{st.name}</span>
                      <button 
                        onClick={() => setSelectedStudent(st)}
                        className="min-h-[44px] px-3 py-1 bg-amber-500 text-white rounded-md font-bold hover:bg-amber-600 transition-colors cursor-pointer"
                      >
                        {_t('إصلاح', 'Fix Now', 'Jetzt beheben')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Missing Schedule (Groups) */}
            {healthData.groupsWithoutSchedule.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-bold text-xs">
                  <AlertCircle className="w-4 h-4" />
                  <span>{healthData.groupsWithoutSchedule.length} {_t('جروب بدون جدول زمني', 'Groups missing schedule', 'Gruppen ohne Zeitplan')}</span>
                </div>
                <div className="space-y-1 pl-6 rtl:pl-0 rtl:pr-6">
                  {healthData.groupsWithoutSchedule.map(g => (
                    <div key={g.id} className="flex items-center justify-between p-2 bg-surface-hover/50 rounded-lg text-xs">
                      <span className="font-medium text-text-main">{g.name}</span>
                      <button 
                        onClick={() => setSelectedGroup(g)}
                        className="min-h-[44px] px-3 py-1 bg-rose-500 text-white rounded-md font-bold hover:bg-rose-600 transition-colors cursor-pointer"
                      >
                        {_t('إصلاح', 'Fix Now', 'Jetzt beheben')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Missing Price (Groups) */}
            {healthData.groupsWithoutPrice.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-bold text-xs">
                  <AlertCircle className="w-4 h-4" />
                  <span>{healthData.groupsWithoutPrice.length} {_t('جروب بدون سعر حصة', 'Groups missing session price', 'Gruppen ohne Sitzungspreis')}</span>
                </div>
                <div className="space-y-1 pl-6 rtl:pl-0 rtl:pr-6">
                  {healthData.groupsWithoutPrice.map(g => (
                    <div key={g.id} className="flex items-center justify-between p-2 bg-surface-hover/50 rounded-lg text-xs">
                      <span className="font-medium text-text-main">{g.name}</span>
                      <button 
                        onClick={() => setSelectedGroup(g)}
                        className="min-h-[44px] px-3 py-1 bg-rose-500 text-white rounded-md font-bold hover:bg-rose-600 transition-colors cursor-pointer"
                      >
                        {_t('إصلاح', 'Fix Now', 'Jetzt beheben')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Online Groups Missing Zoom Link */}
            {healthData.groupsWithoutZoomLink.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sky-600 dark:text-sky-400 font-bold text-xs">
                  <Video className="w-4 h-4" />
                  <span>{healthData.groupsWithoutZoomLink.length} {_t('جروب أونلاين بدون رابط زووم', 'Online groups missing Zoom link', 'Online-Gruppen ohne Zoom-Link')}</span>
                </div>
                <div className="space-y-1 pl-6 rtl:pl-0 rtl:pr-6">
                  {healthData.groupsWithoutZoomLink.map(g => (
                    <div key={g.id} className="flex items-center justify-between p-2 bg-surface-hover/50 rounded-lg text-xs">
                      <span className="font-medium text-text-main">{g.name}</span>
                      <button 
                        onClick={() => setSelectedGroup(g)}
                        className="min-h-[44px] px-3 py-1 bg-primary text-white rounded-md font-bold hover:bg-primary-hover transition-colors cursor-pointer"
                      >
                        {_t('إصلاح', 'Fix Now', 'Jetzt beheben')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Offline Groups Missing Location Address */}
            {healthData.groupsWithoutAddress.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-xs">
                  <MapPin className="w-4 h-4" />
                  <span>{healthData.groupsWithoutAddress.length} {_t('جروب أوفلاين بدون عنوان المكان', 'Offline groups missing location address', 'Offline-Gruppen ohne Ortsadresse')}</span>
                </div>
                <div className="space-y-1 pl-6 rtl:pl-0 rtl:pr-6">
                  {healthData.groupsWithoutAddress.map(g => (
                    <div key={g.id} className="flex items-center justify-between p-2 bg-surface-hover/50 rounded-lg text-xs">
                      <span className="font-medium text-text-main">{g.name}</span>
                      <button 
                        onClick={() => setSelectedGroup(g)}
                        className="min-h-[44px] px-3 py-1 bg-amber-500 text-white rounded-md font-bold hover:bg-amber-600 transition-colors cursor-pointer"
                      >
                        {_t('إصلاح', 'Fix Now', 'Jetzt beheben')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Groups with More Than 1 Student Missing WhatsApp Link */}
            {healthData.groupsWithMultipleStudentsWithoutWhatsApp.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold text-xs">
                  <MessageSquare className="w-4 h-4" />
                  <span>{healthData.groupsWithMultipleStudentsWithoutWhatsApp.length} {_t('مجموعات (أكثر من طالب) بدون رابط واتساب', 'Groups (>1 student) missing WhatsApp link', 'Gruppen (>1 Schüler) ohne WhatsApp-Link')}</span>
                </div>
                <div className="space-y-1 pl-6 rtl:pl-0 rtl:pr-6">
                  {healthData.groupsWithMultipleStudentsWithoutWhatsApp.map(({ group: g, studentCount }) => (
                    <div key={g.id} className="flex items-center justify-between p-2 bg-surface-hover/50 rounded-lg text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-text-main">{g.name}</span>
                        <span className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold px-1.5 py-0.5 rounded">
                          {studentCount} {_t('طلاب', 'students', 'Schüler')}
                        </span>
                      </div>
                      <button 
                        onClick={() => setSelectedGroup(g)}
                        className="min-h-[44px] px-3 py-1 bg-primary text-white rounded-md font-bold hover:bg-primary-hover transition-colors cursor-pointer"
                      >
                        {_t('إصلاح', 'Fix Now', 'Jetzt beheben')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* SECTION: Lesson deletion audit (2026-12-19) */}
          <div className="pt-4 border-t border-surface-border space-y-3">
            <div className="flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-text-muted" />
              <h3 className="font-extrabold text-xs uppercase tracking-wider text-text-muted">
                {_t('سجل حذف الحصص — ليه الحصة اتحذفت؟', 'Lesson deletion log — why was a lesson deleted?', 'Löschprotokoll — warum wurde eine Lektion gelöscht?')}
              </h3>
            </div>
            {deletionAudit.length === 0 ? (
              <div className="p-2.5 bg-surface-hover/50 rounded-lg text-xs text-text-muted">
                {_t('مفيش أي حذف مسجل على الجهاز دا لحد دلوقتي. من هنا ورايح كل حذف حصة (تلقائي أو يدوي) هيتسجل هنا بسببه ووقته.', 'No lesson deletion recorded on this device yet. From now on every lesson deletion (automatic or manual) is recorded here with its reason and time.', 'Noch keine Löschung auf diesem Gerät aufgezeichnet. Ab jetzt wird jede Löschung hier mit Grund und Zeit aufgezeichnet.')}
              </div>
            ) : (
              <div className="space-y-1.5">
                {deletionAudit.slice(0, 30).map((entry, idx) => (
                  <div key={`${entry.lessonId}-${entry.at}-${idx}`} className="p-2.5 bg-surface-hover/50 rounded-lg text-xs space-y-0.5">
                    <div className="font-bold text-text-main">
                      {[entry.groupName || entry.studentName, entry.date, entry.time].filter(Boolean).join(' · ') || entry.lessonId}
                    </div>
                    <div className={entry.reason === 'pull-refresh-restored' ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
                      {lessonDeletionReasonLabel(entry.reason, language)}
                    </div>
                    <div className="text-text-muted">
                      {entry.at ? new Date(entry.at).toLocaleString() : ''}
                      {entry.status ? ` · ${entry.status}` : ''}
                    </div>
                  </div>
                ))}
                {deletionAudit.length > 30 && (
                  <div className="text-xs text-text-muted">
                    {_t(`و${deletionAudit.length - 30} سجل أقدم من كده`, `Plus ${deletionAudit.length - 30} older entries`, `Plus ${deletionAudit.length - 30} ältere Einträge`)}
                  </div>
                )}
              </div>
            )}
          </div>

        </div>
      </div>

      {/* ----------------- MODAL 1: VIEW CATEGORY DETAIL MODAL ----------------- */}
      {viewCategory && (
        <div ref={dhCategoryRef} role="dialog" aria-modal="true" aria-label={_t('تفاصيل الفئة', 'Category details', 'Kategoriedetails')} className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-surface border border-surface-border rounded-2xl w-full max-w-lg shadow-2xl flex flex-col max-h-[85vh] animate-scale-up">
            <div className="flex items-center justify-between px-3.5 py-2.5 sm:p-4 border-b border-surface-border bg-surface-hover/30">
              <div className="min-w-0">
                <h3 className="font-black text-xs sm:text-sm text-text-main truncate">
                  {getCategoryTitle(viewCategory)}
                </h3>
                <p className="text-[10px] sm:text-xs text-text-muted mt-0.5 truncate">
                  {_t(`إجمالي السجلات المعزولة: ${getCategoryCount(viewCategory)}`, `Total: ${getCategoryCount(viewCategory)}`, `Verwaiste Einträge: ${getCategoryCount(viewCategory)}`)}
                </p>
              </div>
              <button 
                onClick={() => setViewCategory(null)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1 sm:p-1.5 bg-surface-hover rounded-lg text-text-muted hover:text-text-main cursor-pointer shrink-0" aria-label={_t('إغلاق', 'Close', 'Schließen')}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2 text-xs">
              {getCategoryCount(viewCategory) === 0 ? (
                <div className="py-10 text-center text-text-muted space-y-2">
                  <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500 opacity-80" />
                  <p className="font-bold">{_t('لا توجد سجلات معزولة في هذه الفئة!', 'No orphaned records in this category!', 'Keine verwaisten Einträge in dieser Kategorie!')}</p>
                </div>
              ) : (
                <>
                  {viewCategory === 'students' && orphanedStudents.map(st => (
                    <DetailRecordRow 
                      key={st.id} 
                      title={st.name} 
                      subtitle={`Parent: ${st.parentName || 'N/A'} • Phone: ${st.parentPhone || 'N/A'}`}
                      tag={`Grade: ${st.grade}`}
                      onDeleteSingle={() => {
                        setSingleDeleteItemId(st.id);
                        setConfirmDeleteTarget('students');
                      }}
                      _t={_t}
                    />
                  ))}

                  {viewCategory === 'sessions' && orphanedSessions.map(l => (
                    <DetailRecordRow 
                      key={l.id} 
                      title={l.title || l.groupName || 'Lesson Session'} 
                      subtitle={`Date: ${l.date} • Time: ${l.time} • Status: ${l.status}`}
                      tag={`Amount Paid: ${l.amountPaid || 0}`}
                      onDeleteSingle={() => {
                        setSingleDeleteItemId(l.id);
                        setConfirmDeleteTarget('sessions');
                      }}
                      _t={_t}
                    />
                  ))}

                  {viewCategory === 'calendarSessions' && orphanedCalendarSessions.map(l => (
                    <DetailRecordRow 
                      key={l.id} 
                      title={l.title || 'Scheduled Calendar Event'} 
                      subtitle={`Date: ${l.date} • Time: ${l.time}`}
                      tag={l.type || 'Lesson'}
                      onDeleteSingle={() => {
                        setSingleDeleteItemId(l.id);
                        setConfirmDeleteTarget('calendarSessions');
                      }}
                      _t={_t}
                    />
                  ))}

                  {viewCategory === 'payments' && orphanedPayments.map(p => (
                    <DetailRecordRow 
                      key={p.id} 
                      title={`Payment: ${p.studentName || 'Student'}`} 
                      subtitle={`Due: ${p.amountDue} • Paid: ${p.amountPaid} • Date: ${p.dueDate}`}
                      tag={p.status}
                      onDeleteSingle={() => {
                        setSingleDeleteItemId(p.id);
                        setConfirmDeleteTarget('payments');
                      }}
                      _t={_t}
                    />
                  ))}

                  {viewCategory === 'attendance' && orphanedAttendanceLessons.map(l => (
                    <DetailRecordRow 
                      key={l.id} 
                      title={`Attendance: ${l.title || l.groupName || 'Lesson'}`} 
                      subtitle={`Date: ${l.date} • Status: ${l.report?.attendanceStatus || 'Recorded'}`}
                      tag="Attendance Log"
                      onDeleteSingle={() => {
                        setSingleDeleteItemId(l.id);
                        setConfirmDeleteTarget('attendance');
                      }}
                      _t={_t}
                    />
                  ))}

                  {viewCategory === 'homework' && orphanedHomeworkLessons.map(l => (
                    <DetailRecordRow 
                      key={l.id} 
                      title={`Homework: ${l.report?.homeworkTitle || l.title || 'Lesson Homework'}`} 
                      subtitle={`Date: ${l.date} • Status: ${l.report?.homeworkStatus || 'Assigned'}`}
                      tag="Homework Log"
                      onDeleteSingle={() => {
                        setSingleDeleteItemId(l.id);
                        setConfirmDeleteTarget('homework');
                      }}
                      _t={_t}
                    />
                  ))}

                  {viewCategory === 'exams' && orphanedExamLessons.map(l => (
                    <DetailRecordRow 
                      key={l.id} 
                      title={`Exam/Quiz: ${l.title || 'Lesson Quiz'}`} 
                      subtitle={`Date: ${l.date} • Quiz Score: ${l.report?.quizScore ?? l.report?.examScore ?? 'N/A'}`}
                      tag="Exam Log"
                      onDeleteSingle={() => {
                        setSingleDeleteItemId(l.id);
                        setConfirmDeleteTarget('exams');
                      }}
                      _t={_t}
                    />
                  ))}
                </>
              )}
            </div>

            <div className="p-4 border-t border-surface-border bg-surface-hover/20 flex items-center justify-between gap-3">
              <button
                onClick={() => setViewCategory(null)}
                className="px-4 py-2 bg-surface-hover hover:bg-surface-border/50 text-text-main font-bold text-xs rounded-xl cursor-pointer"
              >
                {_t('إغلاق', 'Close', 'Schließen')}
              </button>

              {getCategoryCount(viewCategory) > 0 && (
                <button
                  onClick={() => setConfirmDeleteTarget(viewCategory)}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{_t('حذف الكل لهذا القسم', 'Delete All in Category', 'Alle in dieser Kategorie löschen')}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ----------------- MODAL 2: CLEANUP CONFIRMATION MODAL ----------------- */}
      {confirmDeleteTarget && (
        <div ref={dhConfirmRef} role="dialog" aria-modal="true" aria-label={_t('تأكيد التنظيف', 'Cleanup confirmation', 'Bereinigung bestätigen')} className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[120] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-surface border border-rose-500/30 rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-4 text-center animate-scale-up">
            <div className="w-12 h-12 bg-rose-500/10 text-rose-500 rounded-2xl flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-black text-text-main">
                {_t('⚠️ تنظيف البيانات المعزولة', '⚠️ Cleanup Orphan Data', '⚠️ Verwaiste Daten bereinigen')}
              </h3>
              <p className="text-xs text-text-muted leading-relaxed">
                {_t(
                  'السجلات المحددة غير مرتبطة بأي مجموعة حالية أو تم إلغاء مجموعتها.',
                  'The selected records are not linked to any existing group.',
                  'Die ausgewählten Datensätze sind mit keiner bestehenden Gruppe verknüpft.'
                )}
              </p>
            </div>

            <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs font-extrabold text-rose-700 dark:text-rose-400">
              {_t(
                `السجلات المراد حذفها: ${singleDeleteItemId ? 1 : confirmDeleteTarget === 'all' ? totalOrphanedRecords : getCategoryCount(confirmDeleteTarget)}`,
                `Records to delete: ${singleDeleteItemId ? 1 : confirmDeleteTarget === 'all' ? totalOrphanedRecords : getCategoryCount(confirmDeleteTarget)}`,
                `Zu löschende Datensätze: ${singleDeleteItemId ? 1 : confirmDeleteTarget === 'all' ? totalOrphanedRecords : getCategoryCount(confirmDeleteTarget)}`
              )}
            </div>

            {cleanupError && (
              <div role="alert" className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs font-bold text-rose-700 dark:text-rose-400">
                {cleanupError}
              </div>
            )}

            <p className="text-[11px] font-bold text-rose-500 uppercase tracking-wide">
              {_t('هذا الإجراء نهائي ولا يمكن التراجع عنه.', 'This action cannot be undone.', 'Diese Aktion kann nicht rückgängig gemacht werden.')}
            </p>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                disabled={cleanupBusy}
                onClick={() => {
                  setConfirmDeleteTarget(null);
                  setSingleDeleteItemId(null);
                  setCleanupError(null);
                }}
                className="w-full py-2.5 px-4 bg-surface-hover hover:bg-surface-border text-text-main font-bold text-xs rounded-xl cursor-pointer transition-colors disabled:opacity-40"
              >
                {_t('إلغاء', 'Cancel', 'Abbrechen')}
              </button>

              <button
                disabled={cleanupBusy}
                onClick={() => executeCleanup(confirmDeleteTarget, singleDeleteItemId || undefined)}
                className="w-full py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-40"
              >
                {cleanupBusy
                  ? _t('جارٍ الحذف…', 'Deleting…', 'Löschen…')
                  : _t('حذف نهائياً', 'Delete Permanently', 'Endgültig löschen')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ----------------- MODAL 3: CLEANUP RESULTS MODAL ----------------- */}
      {cleanupResults && (
        <div ref={dhResultsRef} role="dialog" aria-modal="true" aria-label={_t('نتائج التنظيف', 'Cleanup results', 'Ergebnisse der Bereinigung')} className="fixed inset-0 bg-black/75 backdrop-blur-md z-[130] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-surface border border-emerald-500/30 rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-4 text-center animate-scale-up">
            <div className="w-12 h-12 bg-emerald-500/10 text-emerald-500 rounded-2xl flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>

            <div>
              <h3 className="text-base font-black text-text-main">
                {_t('اكتمل التنظيف بنجاح', 'Cleanup Complete', 'Bereinigung abgeschlossen')}
              </h3>
              <p className="text-xs text-text-muted mt-0.5">
                {_t('تم تحديث الشاشات والقواعد تلقائياً', 'Dashboard & views automatically refreshed', 'Ansichten automatisch aktualisiert')}
              </p>
            </div>

            <div className="bg-surface-hover/50 border border-surface-border rounded-xl p-3 text-xs text-left rtl:text-right space-y-1.5 font-medium">
              <div className="font-extrabold text-text-main pb-1 border-b border-surface-border/60">
                {_t('السجلات التي تم حذفها:', 'Deleted Records Breakdown:', 'Gelöschte Datensätze:')}
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-text-muted">
                <div>• {_t('الطلاب', 'Students', 'Schüler')}: <span className="font-bold text-text-main">{cleanupResults.students}</span></div>
                <div>• {_t('الحصص', 'Sessions', 'Sitzungen')}: <span className="font-bold text-text-main">{cleanupResults.sessions}</span></div>
                <div>• {_t('أحداث التقويم', 'Calendar Events', 'Kalendertermine')}: <span className="font-bold text-text-main">{cleanupResults.calendarEvents}</span></div>
                <div>• {_t('المدفوعات', 'Payments', 'Zahlungen')}: <span className="font-bold text-text-main">{cleanupResults.payments}</span></div>
                <div>• {_t('الحضور', 'Attendance', 'Anwesenheit')}: <span className="font-bold text-text-main">{cleanupResults.attendance}</span></div>
                <div>• {_t('الواجبات', 'Homework', 'Hausaufgaben')}: <span className="font-bold text-text-main">{cleanupResults.homework}</span></div>
                <div>• {_t('الاختبارات', 'Exams', 'Prüfungen')}: <span className="font-bold text-text-main">{cleanupResults.exams}</span></div>
              </div>
            </div>

            <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-xs font-extrabold text-emerald-700 dark:text-emerald-400 flex items-center justify-center gap-2">
              <Sparkles className="w-4 h-4" />
              <span>{_t(`المساحة المستردة: ${cleanupResults.storageRecoveredMb} MB`, `Storage Recovered: ${cleanupResults.storageRecoveredMb} MB`, `Freigegebener Speicher: ${cleanupResults.storageRecoveredMb} MB`)}</span>
            </div>

            <button
              onClick={() => setCleanupResults(null)}
              className="w-full py-2.5 px-4 bg-primary text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              {_t('تم العودة للتطوير', 'Done', 'Fertig')}
            </button>
          </div>
        </div>
      )}

      {/* Profile Modals for "Fix Now" Quick Actions */}
      {selectedStudent && (
        <StudentProfileModal
          student={selectedStudent}
          onClose={() => setSelectedStudent(null)}
          initialTab="edit"
        />
      )}

      {selectedGroup && (
        <React.Suspense fallback={null}>
        <GroupProfileModal
          group={selectedGroup}
          onClose={() => setSelectedGroup(null)}
        />
        </React.Suspense>
      )}
    </DrillInPageShell>
  );
};

// Subcomponent: Individual Orphan Category Card
interface OrphanCategoryCardProps {
  title: string;
  definition: string;
  count: number;
  icon: React.ReactNode;
  onView: () => void;
  onDeleteAll: () => void;
  isRtl: boolean;
  _t: (ar: string, en: string, de?: string) => string;
}

const OrphanCategoryCard: React.FC<OrphanCategoryCardProps> = ({
  title,
  definition,
  count,
  icon,
  onView,
  onDeleteAll,
  _t
}) => {
  return (
    <div className="bg-surface border border-surface-border rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs hover:border-surface-border/80 transition-all">
      <div className="flex items-start gap-3">
        <div className="p-2 bg-surface-hover rounded-xl shrink-0 mt-0.5">
          {icon}
        </div>
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <h4 className="font-extrabold text-xs text-text-main">{title}</h4>
            <span className={`px-2 py-0.5 rounded-md text-[11px] font-black ${count > 0 ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400' : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'}`}>
              {count}
            </span>
          </div>
          <p className="text-[11px] text-text-muted leading-relaxed max-w-sm">
            {definition}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 self-end sm:self-center shrink-0 pt-1 sm:pt-0">
        <button
          onClick={onView}
          disabled={count === 0}
          className="min-h-[44px] px-3 py-1.5 bg-surface-hover hover:bg-surface-border/50 disabled:opacity-40 text-text-main font-bold text-xs rounded-lg transition-all flex items-center gap-1.5 border border-surface-border cursor-pointer disabled:cursor-not-allowed"
        >
          <Eye className="w-3.5 h-3.5 text-text-muted" />
          <span>{_t('عرض', 'View', 'Anzeigen')}</span>
        </button>

        <button
          onClick={onDeleteAll}
          disabled={count === 0}
          className="min-h-[44px] px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 disabled:opacity-40 font-bold text-xs rounded-lg transition-all flex items-center gap-1.5 border border-rose-500/20 cursor-pointer disabled:cursor-not-allowed"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{_t('حذف الكل', 'Delete All', 'Alle löschen')}</span>
        </button>
      </div>
    </div>
  );
};

// Subcomponent: Row in Category View Detail List
interface DetailRecordRowProps {
  title: string;
  subtitle: string;
  tag: string;
  onDeleteSingle: () => void;
  _t: (ar: string, en: string, de?: string) => string;
}

const DetailRecordRow: React.FC<DetailRecordRowProps> = ({
  title,
  subtitle,
  tag,
  onDeleteSingle,
  _t
}) => {
  return (
    <div className="flex items-center justify-between p-2.5 bg-surface-hover/40 border border-surface-border/60 rounded-xl hover:bg-surface-hover transition-all gap-2">
      <div className="space-y-0.5 overflow-hidden">
        <div className="flex items-center gap-2">
          <span className="font-bold text-text-main truncate text-xs">{title}</span>
          <span className="px-1.5 py-0.5 bg-surface-border/60 text-text-muted text-[10px] rounded font-medium shrink-0">{tag}</span>
        </div>
        <p className="text-[11px] text-text-muted truncate">{subtitle}</p>
      </div>

      {/* L15 (2026-12-06): icon-only delete needs a name for screen
          readers and a 44px touch target (was ~30px). */}
      <button
        onClick={onDeleteSingle}
        aria-label={_t('حذف هذا السجل فقط', 'Delete this record', 'Diesen Eintrag löschen')}
        className="p-1.5 min-w-11 min-h-11 flex items-center justify-center bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 rounded-lg transition-colors shrink-0 cursor-pointer"
        title={_t('حذف هذا السجل فقط', 'Delete this record', 'Diesen Eintrag löschen')}
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
