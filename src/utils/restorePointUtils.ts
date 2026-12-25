import { storage } from '../services/storageService';
import {
  Student, Group, Lesson, PaymentRecord, CertificateRecord, NotificationItem,
  FinanceAccount, FinanceCategory, FinanceTransaction, FinanceRecurring, FinanceInstallment,
  FinanceNotification, SchoolNote, RecentlyDeletedData, TeacherProfile, NotificationSettings,
  TodoItem, HodGermanStudent,
  Complaint, StudentActionPlan, VisitRecord, AICertificateBackground,
  GroupWeeklySession, ZoomMeetingRecord, ZoomMeetingHistory, GrainRecordingMatch,
  GrainGroupLearningRecord, ActiveLessonSessionState, AccentColor, AppLanguage
} from '../types';
import { LernstudioSet } from '../types/lernstudio';
import { HomeworkAssignment, HomeworkSubmission } from '../shared/homeworkTypes';

// ---------------------------------------------------------------------------
// Restore-point / rollback helpers (H3, H6, M9, M10 — review 2026-12-06).
// Kept here (not in SmartBackupCenter.tsx) so the regression tests can
// import them without loading the component tree.
// ---------------------------------------------------------------------------

/**
 * H3: the restore point's authoritative copy lives in IndexedDB
 * (storage). The old code read the localStorage copy FIRST — but that
 * write routinely throws quota for a full dataset, so undo could silently
 * restore an OLDER dataset with a "rollback successful" message. Read
 * IndexedDB first; localStorage is only a fallback for restore points
 * written before this fix.
 */
/** S8-74: pick the NEWER restore point; IndexedDB wins ties/unknowns. */
export function pickNewerRestorePoint(
  fromStorage: RestorePointSnapshot | null | undefined,
  fromLocal: RestorePointSnapshot | null | undefined
): RestorePointSnapshot | null {
  const a = fromStorage && typeof fromStorage === 'object' ? fromStorage : null;
  const b = fromLocal && typeof fromLocal === 'object' ? fromLocal : null;
  if (!a) return b;
  if (!b) return a;
  const ta = Date.parse(a.timestamp || '');
  const tb = Date.parse(b.timestamp || '');
  if (Number.isFinite(tb) && (!Number.isFinite(ta) || tb > ta)) return b;
  return a;
}

export async function loadRestorePointSnapshot(): Promise<RestorePointSnapshot | null> {
  let fromStorage: RestorePointSnapshot | null = null;
  try {
    fromStorage = await storage.getItem<RestorePointSnapshot>('dl_restore_point_snapshot');
  } catch {}
  let fromLocal: RestorePointSnapshot | null = null;
  try {
    const raw = localStorage.getItem('dl_restore_point_snapshot');
    if (raw) {
      const parsed = JSON.parse(raw);
      fromLocal = parsed && typeof parsed === 'object' ? (parsed as RestorePointSnapshot) : null;
    }
  } catch {}
  // Daily inspiration was removed: an old restore point may still
  // carry its fields — drop them so Undo ignores them.
  for (const snapshot of [fromStorage, fromLocal]) {
    if (snapshot && typeof snapshot === 'object') {
      delete (snapshot as unknown as Record<string, unknown>).inspirationSettings;
      delete (snapshot as unknown as Record<string, unknown>).inspirationMessages;
    }
  }
  return pickNewerRestorePoint(fromStorage, fromLocal);
}

export interface RestorePointSnapshotInput {
  students: Student[];
  groups: Group[];
  lessons: Lesson[];
  payments: PaymentRecord[];
  notifications: NotificationItem[];
  certificates: CertificateRecord[];
  profile: TeacherProfile | null;
  notificationSettings: NotificationSettings;
  todos: TodoItem[];
  hodStudents: HodGermanStudent[];
  hodComplaints: Complaint[];
  hodActionPlans: StudentActionPlan[];
  hodVisits: VisitRecord[];
  schoolNotes: SchoolNote[];
  lernstudioSets: LernstudioSet[];
  financeAccounts: FinanceAccount[];
  financeCategories: FinanceCategory[];
  financeTransactions: FinanceTransaction[];
  financeRecurring: FinanceRecurring[];
  financeInstallments: FinanceInstallment[];
  recentlyDeleted: RecentlyDeletedData;
  /**
   * F7 (fourth-pass review 2026-12-07): the restore point used to
   * snapshot exactly the 23 sections above, so Undo after a restore
   * could not revert homework, finance notifications, Zoom/Grain
   * records, dismissed lessons, pruned-lesson ids, backgrounds,
   * theme/accent, nav orders, or the active session — the sections
   * `importBackupFile` restores but the Center paths skipped. The new
   * fields are optional so older callers/tests keep compiling; the
   * Backup Center always passes them (see buildFullRestorePointSnapshot).
   */
  homeworkAssignments?: HomeworkAssignment[];
  homeworkSubmissions?: HomeworkSubmission[];
  financeNotifications?: FinanceNotification[];
  zoomMeetingRecords?: ZoomMeetingRecord[];
  zoomMeetingHistory?: ZoomMeetingHistory[];
  grainRecordingMatches?: GrainRecordingMatch[];
  groupWeeklySessions?: GroupWeeklySession[];
  grainGroupLearningRecords?: GrainGroupLearningRecord[];
  dismissedDashboardLessons?: string[];
  prunedLessonIds?: string[];
  customAiBackgrounds?: AICertificateBackground[];
  theme?: 'light' | 'dark' | 'amoled' | 'tinted';
  accentColor?: AccentColor;
  reportLanguage?: AppLanguage;
  mobileBottomNavOrder?: string[];
  sidebarNavOrder?: string[];
  activeLessonSessionState?: ActiveLessonSessionState | null;
  // R20-sync10: picker names + dispatched-sent markers were absent from
  // the snapshot, so Undo/rollback left the restored values in place.
  pickerNames?: string[] | null;
  dispatchedSentState?: Record<string, string>;
}

export interface RestorePointSnapshot extends RestorePointSnapshotInput {
  timestamp: string;
}

/**
 * M9: the simple-restore path built its restore point WITHOUT
 * `recentlyDeleted`, so undoing a simple restore lost the delete
 * tombstones and deleted records could resurrect via P2P. Both restore
 * paths now build the point with this one builder, which always includes
 * the tombstones.
 */
export function buildRestorePointSnapshot(input: RestorePointSnapshotInput): RestorePointSnapshot {
  return {
    timestamp: new Date().toISOString(),
    students: input.students,
    groups: input.groups,
    lessons: input.lessons,
    payments: input.payments,
    notifications: input.notifications,
    certificates: input.certificates,
    profile: input.profile,
    notificationSettings: input.notificationSettings,
    todos: input.todos,
    hodStudents: input.hodStudents,
    hodComplaints: input.hodComplaints,
    hodActionPlans: input.hodActionPlans,
    hodVisits: input.hodVisits,
    schoolNotes: input.schoolNotes,
    lernstudioSets: input.lernstudioSets,
    financeAccounts: input.financeAccounts,
    financeCategories: input.financeCategories,
    financeTransactions: input.financeTransactions,
    financeRecurring: input.financeRecurring,
    financeInstallments: input.financeInstallments,
    recentlyDeleted: input.recentlyDeleted,
    // F7: the full BackupData field set — passed through when the caller
    // provides them so Undo can revert the sections the restore applied.
    homeworkAssignments: input.homeworkAssignments,
    homeworkSubmissions: input.homeworkSubmissions,
    financeNotifications: input.financeNotifications,
    zoomMeetingRecords: input.zoomMeetingRecords,
    zoomMeetingHistory: input.zoomMeetingHistory,
    grainRecordingMatches: input.grainRecordingMatches,
    groupWeeklySessions: input.groupWeeklySessions,
    grainGroupLearningRecords: input.grainGroupLearningRecords,
    dismissedDashboardLessons: input.dismissedDashboardLessons,
    prunedLessonIds: input.prunedLessonIds,
    customAiBackgrounds: input.customAiBackgrounds,
    theme: input.theme,
    accentColor: input.accentColor,
    reportLanguage: input.reportLanguage,
    mobileBottomNavOrder: input.mobileBottomNavOrder,
    sidebarNavOrder: input.sidebarNavOrder,
    activeLessonSessionState: input.activeLessonSessionState,
    pickerNames: input.pickerNames,
    dispatchedSentState: input.dispatchedSentState
  };
}

/**
 * H6: "Simple 1-tap Complete Restore" used to MERGE lessons/payments
 * (records present now but absent in the backup were kept) while logging
 * `mode: 'replace'` — restoring an older backup could never undo a bad
 * deletion or a bad edit. A simple restore is a REPLACE for
 * lessons/payments: the backup's collection is the whole collection.
 * (Purged tombstones are still swept out afterwards via
 * sweepPurgedIdsFromReplace, so a permanently deleted record never comes
 * back.)
 */
export function replaceRestoreCollection<T extends { id: string }>(incoming: T[] | undefined): T[] {
  return incoming ? [...incoming] : [];
}

export interface RollbackFailureTracker {
  /** Sections whose rollback write failed (empty = full rollback). */
  failedSections: string[];
  /** Runs one rollback write; records the section instead of throwing. */
  attempt: (section: string, fn: () => Promise<unknown>) => Promise<void>;
}

/**
 * M10: rollbacks used to swallow every failed write (`.catch(() => {})`)
 * and then report "restore failed" while the data was a mix of restored +
 * half-rolled-back. The tracker records each failed section so the user is
 * told exactly which sections are mixed.
 */
export function createRollbackFailureTracker(): RollbackFailureTracker {
  const failedSections: string[] = [];
  return {
    failedSections,
    async attempt(section: string, fn: () => Promise<unknown>): Promise<void> {
      try {
        await fn();
      } catch {
        failedSections.push(section);
      }
    }
  };
}

export function formatPartialRollbackMessage(failedSections: string[]): string {
  return `Restore failed AND rollback was incomplete — these sections could not be restored and may now hold mixed data: ${failedSections.join(', ')}. Restore the backup again or use Undo.`;
}
