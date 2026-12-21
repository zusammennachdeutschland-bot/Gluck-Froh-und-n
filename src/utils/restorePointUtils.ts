import { storage } from '../services/storageService';
import {
  Student, Group, Lesson, PaymentRecord, CertificateRecord, NotificationItem,
  FinanceAccount, FinanceCategory, FinanceTransaction, FinanceRecurring, FinanceInstallment,
  FinanceNotification, SchoolNote, RecentlyDeletedData, TeacherProfile, NotificationSettings,
  InspirationSettings, InspirationMessage, TodoItem, HodGermanStudent,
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
  // R23R8: an array is typeof 'object' — a corrupt '[]' restore
  // point was picked and Undo applied its undefined sections.
  const isSnap = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);
  const a = isSnap(fromStorage) ? fromStorage : null;
  const b = isSnap(fromLocal) ? fromLocal : null;
  if (!a) return b;
  if (!b) return a;
  // R23R9: a far-future corrupt timestamp ('2999-…') won over the
  // real point forever, and a numeric epoch stamp was unparseable.
  // Beyond 48h of clock slack a stamp is corrupt, not newer.
  const stampOf = (v: any): number => {
    const t = typeof v?.timestamp === 'number' ? v.timestamp
      : Date.parse(v?.timestamp || '');
    return Number.isFinite(t) && t > 0 && t <= Date.now() + 48 * 60 * 60 * 1000
      ? t : NaN;
  };
  const ta = stampOf(a);
  const tb = stampOf(b);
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
      fromLocal = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as RestorePointSnapshot) : null;
    }
  } catch {}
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
  inspirationSettings: InspirationSettings;
  inspirationMessages: InspirationMessage[];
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
  // Team25: worship + Boody soul/memory/tasks (backup localState)
  // were applied by restores but never snapshotted, so Undo and
  // commit rollback left the restored values in place. Exact
  // capture: null = key absent before the restore. Undefined =
  // legacy snapshot without the field (leave current untouched).
  localState?: Record<string, string | null>;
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
  const snapshot: RestorePointSnapshot = {
    timestamp: new Date().toISOString(),
    students: input.students,
    groups: input.groups,
    lessons: input.lessons,
    payments: input.payments,
    notifications: input.notifications,
    certificates: input.certificates,
    profile: input.profile,
    notificationSettings: input.notificationSettings,
    inspirationSettings: input.inspirationSettings,
    inspirationMessages: input.inspirationMessages,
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
    recentlyDeleted: input.recentlyDeleted
  };
  // F7: the full BackupData field set — passed through when the caller
  // provides them so Undo can revert the sections the restore applied.
  // Team40: optional sections the caller did NOT provide are omitted
  // entirely (not carried as explicit undefined) so an apply-side
  // replace can never wipe a section the snapshot never captured.
  const optionalKeys = [
    'homeworkAssignments', 'homeworkSubmissions', 'financeNotifications',
    'zoomMeetingRecords', 'zoomMeetingHistory', 'grainRecordingMatches',
    'groupWeeklySessions', 'grainGroupLearningRecords',
    'dismissedDashboardLessons', 'prunedLessonIds', 'customAiBackgrounds',
    'theme', 'accentColor', 'reportLanguage', 'mobileBottomNavOrder',
    'sidebarNavOrder', 'activeLessonSessionState', 'pickerNames',
    'dispatchedSentState', 'localState'
  ] as const;
  for (const key of optionalKeys) {
    if (input[key] !== undefined) {
      (snapshot as any)[key] = input[key];
    }
  }
  return snapshot;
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
