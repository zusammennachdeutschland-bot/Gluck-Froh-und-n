/**
 * Teacher command executors (MCP write path).
 *
 * One small function per command in TEACHER_COMMAND_TYPES. The listener
 * (Firestore `teacher_commands` onSnapshot + confirmation card) guarantees
 * single-use: each doc is executed at most once. These functions just do
 * the work once and return { ok, message } (message in Arabic, naming
 * what changed). Unknown type -> { ok:false, message:'unknown command type' }.
 *
 * Safety rules (see ~/workspace/review/mcp-plan-ar.md + teacherCommands.ts):
 * - record_payment: a 0 amount can NEVER be marked paid; the amount comes
 *   only from the payload — never invent a price.
 * - prepare_parent_reports / send_payment_reminder QUEUE ONLY — the message
 *   text is built with the existing builders and persisted in the pending
 *   dispatch outbox (enqueuePendingDispatchMessage); nothing is ever sent.
 * - generate_certificate builds the PDF only (downloadCertificatePDF);
 *   sending is the teacher's own tap.
 * - create_learning_set NEVER publishes to Firestore — sets live in the
 *   app + P2P only (saveLernstudioSet).
 * - NEVER delete a student/group/set, and NEVER send WhatsApp/email.
 *   The ONE exception (Abdo-approved dangerous item, 2026-12-03):
 *   delete_lesson soft-deletes ONE lesson only (undo in recently-deleted)
 *   and refuses a lesson whose payment is recorded.
 * - complete_lesson NEVER touches payment — it saves the report only;
 *   payment is recorded separately via record_payment.
 * - Push 19: update/delete payment record reuse ctx.updateFullPaymentsStorage
 *   (fail honestly when the seam is absent); a 0 amount can NEVER be paid
 *   (it flips the record to pending and clears paidDate); below the net
 *   due (discount counted) -> partial. delete soft-deletes (deleted:
 *   true) and clears the student's paid marks on the record's lessons
 *   (explicit pending entry; zeroing a record does the same), but a
 *   lesson REPORT that still says
 *   'paid' can make the payment re-appear in the portal snapshot until
 *   the report is re-saved (never rewrite report history).
 * - Push 19: cancel_pending_command re-reads the target's LIVE status
 *   first and never cancels its own id.
 *
 * Service seams: executors prefer the named ctx fields, then
 * `ctx.app` (the whole AppContext value: saveLernstudioSet,
 * lernstudioSets, profile), then lazy dynamic imports of the service
 * modules. Tests inject fakes via `ctx.app.teacherCommandServices`
 * (see TeacherCommandServiceOverrides) so the test run under tsx never
 * loads Firebase/DOM-heavy modules.
 */

import type {
  TeacherCommandDoc,
  TeacherCommandResult,
  TeacherCommandPayloads,
  TeacherCommandContext,
  TeacherCommandStatus,
  TeacherCommandType,
  CreateLearningSetWord,
  SetWordInput,
} from '../shared/teacherCommands';
import {
  SET_STUDENT_CURRICULUMS_MAX_BATCH,
  SET_STUDENT_SCHOOLS_MAX_BATCH,
  STUDENT_CURRICULUM_TYPE_MAX_CHARS,
  STUDENT_SCHOOL_MAX_CHARS,
  countKnownCurriculumWords,
  deriveLearningSetKind,
  hasLearningSetGrammarContent,
  isNounLikeLearningSetWord,
  isValidMeetingLink,
  isValidStudentCurriculumType,
  isValidStudentSchool,
  isVerbLikeLearningSetWord,
  normalizeLearningSetSeries,
  resolveLearningSetEdition,
} from '../shared/teacherCommands';
import { normalizeGrammarContent } from '../shared/grammarEngine';
import type { GrammarContent } from '../types/lernstudio';
import { TEACHER_COMMANDS_COLLECTION, TYPE_LABELS_AR } from '../shared/teacherCommands';
import type { AttendanceStatus, FinanceAccount, FinanceTransaction, GradeLevel, Group, GroupScheduleSlot, GroupWeeklySession, Lesson, LessonReport, PaymentRecord, PerformanceLevel, Student, TeacherProfile } from '../types';
// N37: the app's own finance-account resolver (M22 chain: requested live
// account, else the default cash account, else the first live account) —
// the executor must not keep its own first-account fallback.
import { resolveFinanceAccountId, appendPaymentHistory } from './financeService';
import type { BulkPublishResult } from '../shared/bulkPublish';
import { getDayNumber, NUM_TO_SHORT_DAY, weekdayMoveDeltaDays, isDateMatchingGroupRecurrence, projectStandingGroupSlotsForDate, alignStudentRecurrenceForGroup, getGroupScheduleSlots, isPhantomLesson } from '../utils/scheduleUtils';
import { isStudentMatchingLessonWeek } from '../utils/scheduleUtils';
import { resolveActiveWeeklySessionForLesson } from '../services/zoomSessionStandardizer';
import { isMeetGroup } from '../utils/groupPlatformUtils';
import { toEnglishGroupName, hasArabicText } from '../utils/nameUtils';
import type { LessonCycleOptions, LessonCycleResolution } from '../utils/lessonUtils';
import { countStudentAttendanceForCertificate } from '../utils/certificateUtils';
import type { CertificateRecord } from '../types';
import type { AdvanceFifoAllocationInput, AdvanceFifoAllocationResult, DuePaymentCycle } from '../utils/paymentUtils';
import { DEFAULT_HOMEWORK_QUESTION_TYPES, GRAMMAR_HOMEWORK_QUESTION_TYPES, VERB_HOMEWORK_QUESTION_TYPES, type HomeworkAssignment, type HomeworkContentSource, type HomeworkQuestionType, type HomeworkSubmission } from '../shared/homeworkTypes';
import { resolveVerbsFromSelection, verbEntryToLernstudioItem } from '../shared/verbEngine';
import { getGrammarLessonExercises, stripHeavyGrammarMediaForSync } from '../shared/grammarEngine';
import type { LernstudioItem, LernstudioSet, LernstudioSetKind } from '../types/lernstudio';
import type { PendingDispatchMessage } from '../utils/whatsappQueueUtils';
import { getFamilyStudentIds, type ParentPortalTokenDoc } from '../shared/parentPortalToken';
// MCP8 A3: the app's own phone normalizer (contactsStandardizer — the
// audit pin said phoneUtils, but the function lives here; AddStudentModal
// imports it from this module) + the username helpers from phoneUtils.
import { normalizeEgyptianPhone } from '../utils/contactsStandardizer';
import { cleanWhatsAppUsername, isWhatsAppUsername } from '../utils/phoneUtils';

export interface TeacherCommandServiceOverrides {
  saveLernstudioSet?: (set: LernstudioSet, opts?: { silent?: boolean }) => void;
  getLernstudioSets?: () => LernstudioSet[];
  getTeacherProfile?: () => TeacherProfile | null;
  createHomeworkIds?: () => { id: string; shortId: string; shareToken: string };
  saveAssignmentWithConfirmation?: (hw: HomeworkAssignment) => Promise<{
    assignment: HomeworkAssignment;
    cloudSynced: boolean;
  }>;
  saveLocalAssignment?: (hw: HomeworkAssignment, syncCloud?: boolean, opts?: { throwOnError?: boolean }) => boolean;
  getLocalAssignments?: () => HomeworkAssignment[];
  /** prepare_parent_reports (G1-B): previous-homework results need the
   * local submissions (same family as getLocalAssignments). */
  getLocalSubmissions?: () => HomeworkSubmission[];
  buildQueueMessageForStudent?: (
    student: Student,
    lesson: Lesson,
    profile: TeacherProfile | null,
    options: {
      templateType: string;
      customTemplate?: string;
      language?: 'ar' | 'en' | 'de';
      group?: Group;
      currentSessionNumber?: number;
      totalCycleSessions?: number;
      targetRecipient?: 'parent' | 'student';
      onlineHomeworkTitle?: string;
      onlineHomeworkShareUrl?: string | null;
      previousOnlineResultLines?: string[];
      meetingLink?: string;
    },
  ) => string;
  /**
   * send_payment_reminder (S1): the REAL buildPaymentReminderMessage
   * signature — a full DuePaymentCycle + the teacher profile. The old
   * narrowed type let the executor pass a partial object with no profile,
   * which produced a degraded message (no portal link, no greeting name).
   */
  buildPaymentReminderMessage?: (
    cycle: DuePaymentCycle,
    profile: TeacherProfile | null,
    options?: { language?: 'ar' | 'en' | 'de' },
  ) => string;
  /**
   * Dedup (G1-A/S2): read the pending outbox before enqueueing, and the
   * per-cycle per-day sent-record for reminders. Same override-or-lazy-
   * import pattern as the other queue services (whatsappQueueUtils).
   */
  getPendingDispatchMessages?: () => Array<{
    id?: string;
    kind: string;
    studentId: string;
    lessonId?: string;
    dateStr: string;
    message: string;
    status: string;
  }>;
  /**
   * Review20 calendar #8: the sent-report record (isStudentReportDispatched)
   * — prepare_parent_reports must not re-queue a report already sent
   * and confirmed (its pending entry is gone by then).
   */
  isStudentReportDispatched?: (
    studentId: string,
    context?: { lessonId?: string; dateStr?: string; target?: 'parent' | 'student' | 'group' },
  ) => { isSent: boolean; target?: string };
  /**
   * Review20 calendar #16 (executor side): drop a stale pending entry
   * (clearPendingDispatchMessage) when a re-prepared payment reminder
   * supersedes it, so the old-amount text is no longer sendable.
   */
  clearPendingDispatchMessage?: (id: string) => boolean;
  isPaymentReminderSent?: (
    cycleId: string,
    dateStr?: string,
  ) => { isSent: boolean; time?: string; studentId?: string };
  getDuePaymentReminders?: (
    students: Student[],
    groups: Group[],
    lessons: Lesson[],
    payments: PaymentRecord[],
  ) => Array<{
    id: string;
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    cycleLength: number;
    amountDue: number;
    lessonDates: string[];
    lessonIds: string[];
    status: 'due' | 'not_yet';
  }>;
  /**
   * create_homework (G4): the app's own total-question calculator
   * (calculateTotalHomeworkQuestions — words × default question types,
   * NOT items.length). Tests inject the real function here; production
   * falls back to the lazy import of ../shared/homeworkStorageSync.
   */
  calculateTotalHomeworkQuestions?: (
    wordsCount: number,
    questionTypes?: HomeworkQuestionType[],
    questionTypeCounts?: Partial<Record<HomeworkQuestionType, number>>,
    verbCount?: number,
    grammarCount?: number,
  ) => number;
  /**
   * create_homework (G8): the app's own share-link builder
   * (buildHomeworkShareUrl — short link or minimal URL). Same
   * override-or-lazy-import pattern as calculateTotalHomeworkQuestions.
   */
  buildHomeworkShareUrl?: (hw: HomeworkAssignment) => string;
  /**
   * The student's local portal token, if any (getLocalParentPortalToken
   * — local map only; the publisher is docs-first since push 15, so a
   * missing local token is a warning, not a refusal). Tests inject a
   * fake; production falls back to the lazy import of
   * ../shared/parentPortalService.
   */
  getLocalParentPortalToken?: (studentId: string) => string | null;
  /**
   * Coverage expansion 2 (publish_portal_snapshot): the app's own
   * per-student snapshot publisher (publishParentPortalSnapshotForStudentNow
   * — build + 2 writes + onError naming). Tests inject a fake; production
   * falls back to the lazy import of ./parentPortalSnapshotPublisher.
   * The file itself is owned by the portal auto-update work — this
   * executor only CALLS its exported function, never edits it.
   */
  publishParentPortalSnapshotForStudentNow?: (
    student: Student,
    group: Group | undefined,
    lessons: Lesson[],
    groups: Group[],
    groupWeeklySessions: GroupWeeklySession[],
    ownerUid: string,
    payments?: PaymentRecord[],
    onError?: (err: unknown) => void,
    tokenOverride?: string | null,
    certificates?: CertificateRecord[],
  ) => Promise<boolean>;
  /**
   * Coverage expansion 2 (publish all): the paced bulk runner
   * (runBulkPublish — ~300ms between students, breaker after 3
   * consecutive failures, first error kept). Tests inject a fake;
   * production falls back to the lazy import of ../shared/bulkPublish.
   */
  runBulkPublish?: <T>(
    items: readonly T[],
    publishOne: (item: T, onError: (err: unknown) => void) => Promise<boolean>,
    options?: { pauseMs?: number; maxConsecutiveFailures?: number; sleep?: (ms: number) => Promise<void> },
  ) => Promise<BulkPublishResult>;
  /**
   * Coverage expansion 3 (add_lesson): the app's own overlap check.
   * Pass9 #2: the including-same-group variant — a manual
   * add/reschedule overlapping the SAME group's lesson at a
   * different time is a real double-booking (only the exact same
   * slot, handled as a duplicate by the callers, and
   * completed/cancelled/deleted lessons never conflict). Tests
   * inject the real function here; production falls back to the
   * lazy import of ../utils/lessonUtils.
   */
  checkLessonOverlap?: (a: unknown, b: unknown) => boolean;
  /**
   * MCP8 (generate_certificate G2-C): the app's own cycle-number resolver
   * (resolveLessonCycleNumber — the same function the one-tap certificate
   * suggestion gates on: the lesson being saved completes the cycle when
   * sessionNumber === totalCycleSessions). Tests inject the real function
   * here; production falls back to the lazy import of
   * ../utils/lessonUtils.
   */
  resolveLessonCycleNumber?: (
    lesson: Partial<Lesson> | null | undefined,
    allLessons: Lesson[],
    options?: LessonCycleOptions,
  ) => LessonCycleResolution;
  /**
   * record_payment (R2/R7): the app's own FIFO allocator
   * (allocateAdvancePaymentFifo) — oldest debts first, excess becomes
   * advance credit, partials accumulate regardless of record status.
   * Tests inject the real allocator here; production falls back to the
   * lazy import of ../utils/paymentUtils.
   */
  allocateAdvancePaymentFifo?: (
    input: AdvanceFifoAllocationInput,
    payments: PaymentRecord[],
    students: Student[],
    groups: Group[],
    lessons: Lesson[],
  ) => AdvanceFifoAllocationResult;
  enqueuePendingDispatchMessage?: (
    entry: Omit<PendingDispatchMessage, 'id' | 'createdAt' | 'status'>,
  ) => PendingDispatchMessage;
  downloadCertificatePDF?: (cert: Partial<CertificateRecord>) => Promise<{ success: boolean; path?: string }>;
  regenerateParentPortalToken?: (studentId: string) => Promise<string>;
  /**
   * regenerate_portal_link (G3-A, MCP8 portal): read the student's current
   * portal token doc (one doc read by token) and, when there is no local
   * token, list the teacher's server token docs. Tests inject fakes;
   * production falls back to the lazy imports of
   * ../shared/parentPortalService. getCurrentHomeworkOwnerUid resolves
   * the owner for the server list (lazy import of
   * ../shared/firebaseCloudSync); tests inject it.
   */
  getParentPortalTokenDoc?: (token: string) => Promise<ParentPortalTokenDoc | null>;
  listLocalParentPortalTokens?: () => Record<string, string>;
  listParentPortalTokens?: (ownerUid: string) => Promise<ParentPortalTokenDoc[]>;
  getCurrentHomeworkOwnerUid?: () => string | null;
  /**
   * Ask the portal snapshot publisher for a republish pass after a
   * command that changed portal-visible data (the hook debounces ~5s
   * and hash-dedupes, so only changed snapshots are actually written).
   * Tests inject a spy here; production falls back to the lazy import
   * of requestPortalRepublish from portalPublishEvents.
   */
  requestPortalRepublish?: (detail?: { studentIds?: string[]; groupIds?: string[]; lessonIds?: string[] }) => void;
  /**
   * Push 19: cancel a still-pending command (cancel_pending_command).
   * Returns the target's LIVE status as read just before the write:
   * ok:true means it was still pending and is now rejected; ok:false
   * carries the live status ('applied' | 'rejected' | 'failed') or a
   * message when the target does not exist. Tests inject a fake here;
   * production falls back to the Firestore read-then-write below.
   */
  cancelTeacherCommand?: (targetCommandId: string) => Promise<{
    ok: boolean;
    status?: TeacherCommandStatus;
    message?: string;
  }>;
  /** Push 16 (group-time change): the group's weekly Zoom/Calendar sessions. */
  getGroupWeeklySessions?: () => GroupWeeklySession[];
  /** Push 16: persist an updated session list (local record + storage). */
  applyZoomWorkspaceSnapshot?: (snapshot: { sessions?: GroupWeeklySession[] }) => Promise<{ ok: boolean; verified?: boolean }>;
  /**
   * Push 16: PATCH a Zoom meeting (same meeting/link). `scope` makes
   * the intent explicit (pass4 learning #1): 'occurrence' (default)
   * moves ONE lesson's occurrence, identified by originalDate/Time,
   * fail-closed; 'series' deliberately moves the whole weekly series
   * (change_group_time) and must not carry an originalDate.
   */
  patchZoomMeetingForReschedule?: (params: {
    session: GroupWeeklySession;
    newDate: string;
    newTime: string;
    durationMinutes: number;
    timezone?: string;
    scope?: 'occurrence' | 'series';
    originalDate?: string;
    originalTime?: string;
  }) => Promise<{ ok: boolean; zoomMeetingId: string; joinUrl: string; skipped?: string; error?: string }>;
  /** Push 16: UPDATE one session's existing Google Calendar event (never create a duplicate). */
  syncSessionToGoogleCalendar?: (params: {
    session: GroupWeeklySession;
    allSessions: GroupWeeklySession[];
  }) => Promise<{ ok: boolean; updated: boolean; skipped?: string; error?: string; sessions?: GroupWeeklySession[] }>;
}

/** The `app` escape hatch may carry test/listener-provided overrides. */
function getOverrides(ctx: TeacherCommandContext): TeacherCommandServiceOverrides {
  const app = (ctx as { app?: unknown }).app as
    | { teacherCommandServices?: TeacherCommandServiceOverrides }
    | null
    | undefined;
  return (app && typeof app === 'object' && app.teacherCommandServices) || {};
}

function getAppField<T>(ctx: TeacherCommandContext, key: string): T | undefined {
  const app = (ctx as { app?: unknown }).app as Record<string, unknown> | null | undefined;
  if (app && typeof app === 'object') return app[key] as T | undefined;
  return undefined;
}

function getTeacherProfile(ctx: TeacherCommandContext): TeacherProfile | null {
  const overrides = getOverrides(ctx);
  if (overrides.getTeacherProfile) return overrides.getTeacherProfile();
  return getAppField<TeacherProfile>(ctx, 'profile') ?? null;
}

function getLernstudioSets(ctx: TeacherCommandContext): LernstudioSet[] {
  const overrides = getOverrides(ctx);
  if (overrides.getLernstudioSets) return overrides.getLernstudioSets();
  const sets = getAppField<LernstudioSet[]>(ctx, 'lernstudioSets');
  return Array.isArray(sets) ? sets : [];
}

/**
 * F11 (fourth pass): live certificates, via the same `app` escape hatch
 * as getLernstudioSets — the M2 reuse lookup for generate_certificate
 * reads the AppContext value (activeCertificates), so a re-run finds the
 * record the first run saved. Test fakes expose their saved certs the
 * same way (ctx.app.certificates).
 */
function getCertificates(ctx: TeacherCommandContext): CertificateRecord[] {
  const certs = getAppField<CertificateRecord[]>(ctx, 'certificates');
  return Array.isArray(certs) ? certs : [];
}

/* ------------------------------------------------------------------ */
/* Small pure helpers                                                  */
/* ------------------------------------------------------------------ */

const EN_DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const AR_DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/**
 * Push 16 — rebuild a group's weekly slots for a time change.
 *
 * THE LIVE BUG (2026-12-03): the old local dayNameToNumber knew English
 * + German-full only, so 'Fr' (what the app's own group form stores) and
 * 'الجمعة' both mapped to -1 and the Friday slot was APPENDED instead of
 * replaced. The group then held BOTH Friday times and every regeneration
 * recreated the old-time lessons, so the teacher's manual deletes never
 * stuck. This builder uses the app's own Arabic-aware getDayNumber and
 * collapses to EXACTLY ONE slot per weekday — the changed weekday at the
 * new time (keeping its existing day spelling), every other weekday
 * untouched (first occurrence wins, spelling preserved so the group form's
 * day toggles keep working).
 */
export interface GroupTimeChangeSlots {
  schedules: GroupScheduleSlot[];
  scheduleDays: string[];
  scheduleDayTimes: Record<string, string>;
  scheduleTime?: string;
}

export function groupScheduleWeekdays(group: Group): number[] {
  const days = new Set<number>();
  for (const s of Array.isArray(group.schedules) ? group.schedules : []) {
    const n = getDayNumber(s.day);
    if (n >= 0) days.add(n);
  }
  for (const d of Array.isArray(group.scheduleDays) ? group.scheduleDays : []) {
    const n = getDayNumber(d);
    if (n >= 0) days.add(n);
  }
  return [...days].sort((a, b) => a - b);
}

export function buildGroupTimeChangeSlots(
  group: Group,
  weekday: number,
  time: string,
  moveFromWeekday?: number | null,
): GroupTimeChangeSlots {
  const spellingByWeekday = new Map<number, string>();
  const timeByWeekday = new Map<number, string>();
  for (const s of Array.isArray(group.schedules) ? group.schedules : []) {
    const n = getDayNumber(s.day);
    if (n < 0) continue;
    if (!spellingByWeekday.has(n)) spellingByWeekday.set(n, s.day);
    if (!timeByWeekday.has(n) && s.time) timeByWeekday.set(n, s.time);
  }
  for (const d of Array.isArray(group.scheduleDays) ? group.scheduleDays : []) {
    const n = getDayNumber(d);
    if (n < 0) continue;
    if (!spellingByWeekday.has(n)) spellingByWeekday.set(n, d);
    if (!timeByWeekday.has(n)) {
      const dayTimes = group.scheduleDayTimes || {};
      const shortKey = NUM_TO_SHORT_DAY[n];
      const found = dayTimes[d] ?? dayTimes[shortKey] ?? dayTimes[EN_DAY_NAMES[n]] ?? group.scheduleTime;
      if (found) timeByWeekday.set(n, found);
    }
  }
  // Review20 pass5 core #1: a weekday CHANGE is a MOVE, not an addition.
  // When the payload weekday is new and the group has exactly one slot,
  // that old weekday is removed here so the group never ends up holding
  // both days (double weekly lessons + inflated cycle/billing counts).
  if (typeof moveFromWeekday === 'number' && moveFromWeekday !== weekday) {
    spellingByWeekday.delete(moveFromWeekday);
    timeByWeekday.delete(moveFromWeekday);
  }
  // The changed weekday: new time, existing spelling (or English when new).
  spellingByWeekday.set(weekday, spellingByWeekday.get(weekday) ?? EN_DAY_NAMES[weekday]);
  timeByWeekday.set(weekday, time);
  const ordered = [...spellingByWeekday.keys()].sort((a, b) => a - b);
  const schedules: GroupScheduleSlot[] = ordered.map((n) => ({
    day: spellingByWeekday.get(n) as string,
    time: timeByWeekday.get(n) ?? time,
  }));
  const scheduleDays = ordered.map((n) => spellingByWeekday.get(n) as string);
  const scheduleDayTimes: Record<string, string> = {};
  for (const s of schedules) scheduleDayTimes[s.day] = s.time;
  return {
    schedules,
    scheduleDays,
    scheduleDayTimes,
    ...(schedules.length === 1 ? { scheduleTime: time } : {}),
  };
}

/** 'HH:mm' normalizer for lesson-time comparison (strips seconds, pads). */
function normalizeHm(time: string | undefined | null): string {
  // CROSS165-X1: legacy 12h/Arabic times ('4:00 PM', '٤:٠٠ م' digits
  // aside) must normalize to the same HH:MM — the old split/Number
  // parse returned them raw, so a no-op reschedule looked like a
  // move and slot matching missed the lesson entirely.
  const raw = String(time || '').trim();
  const match = raw.match(/^(\d{1,2}):(\d{1,2})(?::\d{1,2})?\s*(AM|PM|ص|م)?$/i);
  if (!match) return raw;
  let h = Number(match[1]);
  const m = Number(match[2]);
  const ampm = match[3]?.toUpperCase();
  if (ampm === 'PM' || ampm === 'م') { if (h < 12) h += 12; }
  else if ((ampm === 'AM' || ampm === 'ص') && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Next date on/after `fromDateStr` (YYYY-MM-DD) whose weekday is `weekday`. */
function nextWeekdayDate(weekday: number, fromDateStr: string): string {
  const [y, m, d] = fromDateStr.split('-').map(Number);
  const base = new Date(y, (m || 1) - 1, d || 1);
  for (let i = 0; i < 7; i++) {
    const cand = new Date(base);
    cand.setDate(base.getDate() + i);
    if (cand.getDay() === weekday) return todayLocalDateStr(cand);
  }
  return fromDateStr;
}

function addDaysToDateStr(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return todayLocalDateStr(d);
}

/**
 * A lesson whose record carries no attendance, payment or notes yet — the
 * regenerated duplicate of a moved lesson. Only such a fresh record may be
 * deleted to make room for the original lesson moving into its slot.
 */
function isFreshLesson(l: Lesson): boolean {
  if (!l || l.deleted) return false;
  if (l.status !== 'scheduled') return false;
  const report = l.report as { attendanceStatus?: unknown; teacherNotes?: unknown; homeworkTitle?: unknown; quizScore?: unknown } | undefined;
  if (report && (report.attendanceStatus || report.teacherNotes || report.homeworkTitle || report.quizScore !== undefined)) return false;
  const sp = (l as { studentPayments?: Record<string, unknown> }).studentPayments;
  if (sp && Object.keys(sp).length > 0) return false;
  if ((l.amountPaid || 0) > 0) return false;
  return true;
}

export function todayLocalDateStr(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isValidDateStr(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function isValidTimeStr(value: unknown): value is string {
  return typeof value === 'string' && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value);
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t ? t : null;
}

function fail(message: string): TeacherCommandResult {
  return { ok: false, message };
}

function findStudent(ctx: TeacherCommandContext, id: string): Student | undefined {
  return ctx.students.find((s) => s.id === id && !s.deleted);
}

/**
 * Student.school (free-text school name). Read through this shape so
 * students saved before the field existed (no school key at all) read
 * as '' — never undefined leaking into a card or a result message.
 */
type StudentWithSchool = Student & { school?: string; curriculumType?: string };

function studentSchoolOf(student: Student): string {
  const school = (student as StudentWithSchool).school;
  return typeof school === 'string' ? school.trim() : '';
}

/** Student.curriculumType, read the same pre-field-safe way as school. */
function studentCurriculumTypeOf(student: Student): string {
  const curriculumType = (student as StudentWithSchool).curriculumType;
  return typeof curriculumType === 'string' ? curriculumType.trim() : '';
}

function findGroup(ctx: TeacherCommandContext, id: string): Group | undefined {
  return ctx.groups.find((g) => g.id === id && !g.deleted);
}

function findLesson(ctx: TeacherCommandContext, id: string): Lesson | undefined {
  return ctx.lessons.find((l) => l.id === id && !l.deleted);
}

/* ------------------------------------------------------------------ */
/* 1. promote_students                                                 */
/* ------------------------------------------------------------------ */

const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/** Next school grade, or null when the grade has no next step. */
function nextGrade(grade: string): { next: string | null; reason: 'grade12' | 'klasse5' | 'cefr' | 'unknown' } {
  const g = (grade || '').trim();
  const m = /^Grade (\d+)$/.exec(g);
  if (m) {
    const n = Number(m[1]);
    if (n >= 1 && n < 12) return { next: `Grade ${n + 1}`, reason: 'unknown' };
    if (n === 12) return { next: null, reason: 'grade12' };
    return { next: null, reason: 'unknown' };
  }
  if (g === 'Klasse 5') return { next: null, reason: 'klasse5' };
  if (CEFR_LEVELS.includes(g)) return { next: null, reason: 'cefr' };
  return { next: null, reason: 'unknown' };
}

async function execPromoteStudents(
  payload: TeacherCommandPayloads['promote_students'],
  ctx: TeacherCommandContext,
  commandId?: string,
): Promise<TeacherCommandResult> {
  const except = new Set(payload.exceptStudentIds || []);
  let promoted = 0;
  let alreadyPromoted = 0;
  let keptGrade12 = 0;
  let keptKlasse5 = 0;
  let skippedCefr = 0;
  let skippedUnknown = 0;
  let skippedArchived = 0;
  // N17 (double-execution idempotency): a re-run of the SAME command must
  // never promote twice. Each promoted student is stamped with the command
  // id (see below); a stamped student is skipped, and a full re-run — every
  // promotable student already stamped by this command — fails honestly
  // instead of promoting Grade 6 → 7 → 8 in one approval round. A later
  // school year's promotion is a different command id, so it is unaffected.
  const promotedBefore: Array<{ name: string; from: string; to: string }> = [];
  // P2: the group's grade must follow its students — collect the next
  // grade per group (a group is updated only when ALL its promoted
  // students agree on one next grade; mixed grades are never guessed).
  const nextGradesByGroup = new Map<string, Set<string>>();
  for (const student of ctx.students) {
    if (student.deleted || except.has(student.id)) continue;
    // P1: archived students are never promoted — the confirmation card
    // counts non-archived students only, so the executor must agree.
    if (student.status === 'archived') {
      skippedArchived++;
      continue;
    }
    const { next, reason } = nextGrade(student.grade);
    if (!next) {
      if (reason === 'grade12') keptGrade12++;
      else if (reason === 'klasse5') keptKlasse5++;
      else if (reason === 'cefr') skippedCefr++;
      else skippedUnknown++;
      continue;
    }
    // N17: already promoted by this exact command — skip, never promote twice.
    if (commandId && (student as Student & { promotedByCommandId?: string }).promotedByCommandId === commandId) {
      alreadyPromoted++;
      continue;
    }
    // N17: stamp the command id on the student so a re-run finds it; the
    // pre-promotion grade is snapshotted into the result message below, so
    // a double run is detectable from the result alone.
    promotedBefore.push({ name: student.name, from: student.grade, to: next });
    ctx.updateStudent(student.id, {
      grade: next as GradeLevel,
      ...(commandId ? { promotedByCommandId: commandId } : {}),
    } as Partial<Student>);
    promoted++;
    if (student.groupId) {
      const set = nextGradesByGroup.get(student.groupId) ?? new Set<string>();
      set.add(next);
      nextGradesByGroup.set(student.groupId, set);
    }
  }
  // P2: update each affected group's grade through the app's own
  // updateGroup (the same setter GroupProfileModal saves through) so the
  // group no longer sits on the old grade. Archived groups are left alone.
  const updatedGroups: string[] = [];
  const mixedGroups: string[] = [];
  for (const [groupId, nextSet] of nextGradesByGroup) {
    const group = findGroup(ctx, groupId);
    if (!group || group.status === 'archived') continue;
    if (nextSet.size !== 1) {
      mixedGroups.push(group.name);
      continue;
    }
    const next = [...nextSet][0];
    if (group.grade === next) continue;
    await ctx.updateGroup(group.id, { grade: next as GradeLevel });
    updatedGroups.push(group.name);
  }
  // N17: full re-run of the same command — refuse honestly, promote nobody.
  if (promoted === 0 && alreadyPromoted > 0) {
    return fail(
      `هذا الأمر نُفِّذ من قبل — تمت ترقية ${alreadyPromoted} طالباً به بالفعل، ولم تتم ترقية أحد مرة أخرى.`,
    );
  }
  const parts = [`تم ترقية ${promoted} طالباً إلى الصف التالي`];
  // N17: snapshot the pre-promotion grades into the result so a double
  // run is detectable (each entry is "name: Grade 6 → Grade 7" pre → post).
  if (promotedBefore.length > 0) {
    parts.push(
      `قبل الترقية: ${promotedBefore.map((p) => `${p.name} ${p.from} → ${p.to}`).join('، ')}`,
    );
  }
  if (alreadyPromoted > 0) parts.push(`تم تخطي ${alreadyPromoted} طالب رُقّي بهذا الأمر من قبل`);
  if (keptGrade12 > 0) parts.push(`بقي ${keptGrade12} في Grade 12 (لا يوجد صف أعلى)`);
  if (keptKlasse5 > 0) parts.push(`بقي ${keptKlasse5} في Klasse 5 (لا يوجد ترقية رقمية)`);
  if (skippedCefr > 0) parts.push(`تم تخطي ${skippedCefr} بمستويات CEFR (ليست صفوفاً مدرسية)`);
  if (skippedUnknown > 0) parts.push(`تم تخطي ${skippedUnknown} بصف غير معروف`);
  if (skippedArchived > 0) parts.push(`تم تخطي ${skippedArchived} طالب مؤرشف`);
  if (updatedGroups.length > 0) {
    parts.push(
      updatedGroups.length === 1
        ? `تم تحديث صف مجموعة ${updatedGroups[0]} للصف الجديد`
        : `تم تحديث صف ${updatedGroups.length} مجموعات للصف الجديد (${updatedGroups.join('، ')})`,
    );
  }
  if (mixedGroups.length > 0) {
    parts.push(
      `لم يُحدَّث صف ${mixedGroups.length === 1 ? `مجموعة ${mixedGroups[0]}` : `${mixedGroups.length} مجموعات`} — صفوف الطلبة فيها مختلفة بعد الترقية`,
    );
  }
  return { ok: true, message: parts.join('، ') + '.' };
}

/* ------------------------------------------------------------------ */
/* 2. change_group_time                                                */
/* ------------------------------------------------------------------ */

async function execChangeGroupTime(
  payload: TeacherCommandPayloads['change_group_time'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const { groupId, weekday, time } = payload;
  if (typeof weekday !== 'number' || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
    return fail('يوم الأسبوع غير صحيح — يجب أن يكون رقماً من 0 (الأحد) إلى 6 (السبت).');
  }
  if (!isValidTimeStr(time)) {
    return fail('الوقت غير صحيح — استخدم صيغة HH:mm مثل 17:00.');
  }
  const group = findGroup(ctx, groupId);
  if (!group) return fail('المجموعة غير موجودة.');
  // Review20 pass3 core #3: archived group — same refusal as add_lesson/edit_group.
  if (group.status === 'archived') return fail('لا يمكن تغيير موعد مجموعة مؤرشفة.');
  const todayStr = todayLocalDateStr();

  // Review20 pass5 core #1 — MOVE semantics. The tool promises changing
  // the group's weekday ("اليوم الجديد" on the card), so a payload
  // weekday the group does not have must REPLACE the old day, never add
  // a second weekly slot. With exactly one existing weekday that day
  // moves; with several, the payload names no source day, so guessing
  // which one moves would hijack the wrong lessons/Zoom series — refuse
  // honestly and change nothing. (No existing weekday = first slot.)
  const existingWeekdays = groupScheduleWeekdays(group);
  const isNewWeekday = !existingWeekdays.includes(weekday);
  if (isNewWeekday && existingWeekdays.length > 1) {
    return fail(
      `لا يمكن نقل مجموعة ${group.name} إلى يوم ${AR_DAY_NAMES[weekday]}: المجموعة لها حصص في أكثر من يوم (${existingWeekdays.map((d) => AR_DAY_NAMES[d]).join('، ')}) والأمر لا يحدد أي يوم يُنقَل. غيّر وقت يوم موجود، أو عدّل أيام المجموعة من داخل البرنامج. لم يتم تغيير أي شيء.`,
    );
  }
  const moveFromWeekday = isNewWeekday && existingWeekdays.length === 1 ? existingWeekdays[0] : null;

  // 1. Fixed slots: EXACTLY ONE slot per weekday (Arabic-aware match).
  //    The old code appended a second Friday slot for 'Fr'/'الجمعة'
  //    groups, which made every regeneration recreate the old-time
  //    lessons forever. This also repairs already-broken groups: their
  //    stale slot is dropped here, so nothing can regenerate it again.
  const slots = buildGroupTimeChangeSlots(group, weekday, time, moveFromWeekday);
  const { schedules, scheduleDays, scheduleDayTimes } = slots;
  const updates: Partial<Group> = { schedules, scheduleDays, scheduleDayTimes };
  if (slots.scheduleTime) updates.scheduleTime = slots.scheduleTime;
  const updatedGroup: Group = { ...group, ...updates };
  const timeByWeekday = new Map<number, string>();
  for (const s of schedules) {
    const n = getDayNumber(s.day);
    if (n >= 0) timeByWeekday.set(n, normalizeHm(s.time));
  }
  const newTimeForWeekday = (dateStr: string): string | null => {
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    return timeByWeekday.get(d.getDay()) ?? null;
  };
  const slotMatches = (l: Lesson): boolean => {
    const target = newTimeForWeekday(l.date);
    return target !== null && normalizeHm(l.time) === target;
  };

  // 2. Move the existing future lessons IN PLACE (never delete+regenerate):
  //    the record keeps its id, session number, payment stamps, report and
  //    Zoom link — so numbering (Session x/4) and the cycle anchor survive.
  //    Only 'scheduled' lessons move: completed/cancelled/in-progress
  //    lessons are history and must never be moved or counted as leftovers.
  //    Planned up front from the authoritative snapshot, then applied in
  //    date order so every storage write is awaited before the next step.
  const beforeWithTombstones = ctx.getFullLessonsSnapshot?.() ?? ctx.lessons ?? [];
  const before = beforeWithTombstones.filter((l) => l && !l.deleted);
  const futureGroupLessons = before.filter(
    (l) => l.groupId === group.id && l.status === 'scheduled' && l.date >= todayStr,
  );
  // FIX165-A: a genuinely manual makeup (flag false, NOT sitting on
  // the group's old slot) is not part of the series — moving the
  // group time used to drag it into the new slot, deleting the
  // fresh series lesson there as a "duplicate". A manual-flag row
  // exactly ON the old slot is series-shaped (incl. rows poisoned
  // by a past MCP move): it moves with the series and heals.
  const oldTimeByWeekday = new Map<number, string>();
  for (const slot of getGroupScheduleSlots(group)) {
    const n = getDayNumber(slot.day);
    if (n >= 0 && !oldTimeByWeekday.has(n)) oldTimeByWeekday.set(n, normalizeHm(slot.time));
  }
  const isManualMakeup = (l: Lesson): boolean => {
    if (l.isAutoGenerated !== false) return false;
    const wd = new Date(`${l.date}T00:00:00`).getDay();
    return normalizeHm(l.time) !== oldTimeByWeekday.get(wd);
  };
  // Weekday move: every future lesson on the old weekday shifts by the
  // same delta to the new weekday (order/numbering/spacing preserved,
  // paid/report lessons move with the series, never stranded).
  // Same-week delta first; if that would land any lesson in the past,
  // the WHOLE series shifts later instead (uniform delta, so no two
  // moved lessons can collide with each other).
  // Review20 pass6 core #1: for a biweekly (أسبوع/أسبوع) group the
  // delta must preserve Monday-anchored A/B parity — the plain
  // weekday difference crosses a Monday boundary for pairs like
  // Sun->Sat (+6) or Mon->Sun (-1), flipping parity so the
  // updateGroup/generator recurrence sweeps soft-delete the moved
  // lessons and regenerate them on the opposite weeks (paid/report
  // lessons survive on the wrong parity, Zoom anchors wrong). The
  // parity delta lands on the new weekday of the SAME Monday-week
  // (weekdayMoveDeltaDays), and the past-avoidance step is +14, not
  // +7 (which would flip parity again). The recurrence label itself
  // never flips, so group/student/lesson recurrence stay consistent.
  const isBiweekly = group.scheduleRecurrence === 'biweekly_a' || group.scheduleRecurrence === 'biweekly_b';
  let moveDeltaDays = 0;
  if (moveFromWeekday !== null) {
    moveDeltaDays = weekdayMoveDeltaDays(moveFromWeekday, weekday, group.scheduleRecurrence);
    const oldDayLessons = futureGroupLessons.filter(
      (l) => new Date(`${l.date}T00:00:00`).getDay() === moveFromWeekday,
    );
    if (oldDayLessons.some((l) => addDaysToDateStr(l.date, moveDeltaDays) < todayStr)) {
      moveDeltaDays += isBiweekly ? 14 : 7;
    }
  }
  const plannedOccupancy = new Map<string, string>();
  for (const l of futureGroupLessons) {
    if (slotMatches(l)) plannedOccupancy.set(`${l.date}_${normalizeHm(l.time)}`, l.id);
  }
  let movedCount = 0;
  let deletedDupCount = 0;
  const conflicts: string[] = [];
  const movedLessons: Lesson[] = [];
  const toMove = futureGroupLessons
    .filter((l) => !slotMatches(l) && !isManualMakeup(l))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.time < b.time ? -1 : 1)));
  // Plan every target BEFORE mutating anything. A target occupied by a
  // lesson with data (not a fresh regenerated duplicate) is a hard
  // conflict: refuse the whole change with nothing moved — a weekday
  // move must never half-apply (slot changed, some lessons stranded on
  // the old day, Zoom series already moved).
  interface PlannedMove { lesson: Lesson; targetDate: string; newTime: string; freshDupId?: string }
  const plan: PlannedMove[] = [];
  const simOccupancy = new Map(plannedOccupancy);
  for (const lesson of toMove) {
    const lessonWeekday = new Date(`${lesson.date}T00:00:00`).getDay();
    const isWeekdayMove = moveFromWeekday !== null && lessonWeekday === moveFromWeekday;
    const newTime = isWeekdayMove ? time : newTimeForWeekday(lesson.date);
    if (newTime === null) continue; // Weekday left the schedule: sweep/leftover handling below.
    const targetDate = isWeekdayMove ? addDaysToDateStr(lesson.date, moveDeltaDays) : lesson.date;
    const targetKey = `${targetDate}_${newTime}`;
    const occupantId = simOccupancy.get(targetKey);
    let freshDupId: string | undefined;
    if (occupantId && occupantId !== lesson.id) {
      const occupant = before.find((l) => l.id === occupantId);
      if (occupant && isFreshLesson(occupant) && ctx.deleteLesson) {
        freshDupId = occupant.id;
      } else {
        conflicts.push(`${lesson.date} ${lesson.time} ← ${targetDate} ${newTime}`);
        continue;
      }
    }
    plan.push({ lesson, targetDate, newTime, freshDupId });
    simOccupancy.set(targetKey, lesson.id);
  }
  // Review20 pass6 core #2: cross-group conflict preflight. The plan
  // above only consulted THIS group's lessons, so a move/time-change
  // onto another group's slot double-booked the teacher with a success
  // message (updateLesson has no overlap guard; only the 8-week
  // generation refused other-group conflicts). Run the app's own
  // checkOverlap (same seam as add_lesson/reschedule_lesson) for every
  // planned target against all other groups' live lessons BEFORE
  // mutating anything, and refuse the whole change atomically naming
  // the occupying group. Completed/cancelled/deleted lessons never
  // conflict (checkOverlap's own rule, filtered here too).
  const checkOverlap = await resolveCheckOverlap(ctx);
  const crossConflicts: Array<{ targetDate: string; newTime: string; occupantName: string; occupantDate: string; occupantTime: string }> = [];
  // Review20 pass7 core #3: materialized lessons only cover the
  // 14-day rolling window (+4-8 weeks at create/edit), so another
  // group's standing weekly/biweekly slot beyond that horizon was
  // invisible here and the move double-booked it weeks later. Probe
  // the projected standing slots for every target date too, like the
  // UI conflict checks (AddLessonModal/ScheduleView).
  const projectedCache = new Map<string, Lesson[]>();
  const projectedFor = (dateStr: string): Lesson[] => {
    let rows = projectedCache.get(dateStr);
    if (!rows) {
      rows = projectStandingGroupSlotsForDate(ctx.groups || [], dateStr, {
        excludeGroupId: group.id,
        // Pass8 #2: tombstones suppress projection of a deleted
        // standing slot; `before` has them filtered out.
        explicitLessons: beforeWithTombstones,
      });
      projectedCache.set(dateStr, rows);
    }
    return rows;
  };
  const probeOccupant = (probe: { id: string; date: string; time: string; durationMinutes: number; groupId: string; status: string }, includeMaterialized: boolean) =>
    (includeMaterialized
      ? before.find(
          (l) =>
            l.groupId !== group.id &&
            l.status !== 'cancelled' &&
            l.status !== 'completed' &&
            // CROSS165-X1: a phantom lesson never blocks a move.
            !isPhantomLesson(l, ctx.students, ctx.groups) &&
            checkOverlap(probe, l),
        )
      : undefined) ||
    projectedFor(probe.date).find((l) => checkOverlap(probe, l));
  for (const { lesson, targetDate, newTime } of plan) {
    const probe = {
      id: lesson.id,
      date: targetDate,
      time: newTime,
      durationMinutes: lesson.durationMinutes || group.lessonDurationMinutes || 60,
      groupId: group.id,
      status: 'scheduled',
    };
    const occupant = probeOccupant(probe, true);
    if (occupant) {
      const occupantGroup = occupant.groupId ? findGroup(ctx, occupant.groupId) : undefined;
      crossConflicts.push({
        targetDate,
        newTime,
        occupantName: occupantGroup?.name || occupant.groupName || occupant.title || 'حصة أخرى',
        occupantDate: occupant.date,
        occupantTime: occupant.time,
      });
    }
  }
  // Standing-vs-standing: the moved series continues past the last
  // materialized lesson, so probe the new slots themselves over the
  // next 8 weeks against other groups' projected slots (a one-off
  // materialized lesson far out only skips that week's generation —
  // the generator guard handles it — but a standing collision would
  // recur forever). Biweekly A vs B at the same time never shares a
  // date in the window and stays allowed.
  if (crossConflicts.length === 0) {
    for (let offset = 0; offset < 56 && crossConflicts.length === 0; offset++) {
      const dateStr = addDaysToDateStr(todayStr, offset);
      // Only the CHANGED weekday's slot is new standing territory —
      // a pre-existing collision on an unchanged weekday must not
      // block an unrelated time fix.
      if (new Date(`${dateStr}T00:00:00`).getDay() !== weekday) continue;
      if (!isDateMatchingGroupRecurrence(group.scheduleRecurrence, dateStr)) continue;
      const slotTime = newTimeForWeekday(dateStr);
      if (!slotTime) continue;
      const probe = {
        id: 'mcp_standing_probe',
        date: dateStr,
        time: slotTime,
        durationMinutes: group.lessonDurationMinutes || 60,
        groupId: group.id,
        status: 'scheduled',
      };
      const occupant = probeOccupant(probe, false);
      if (occupant) {
        const occupantGroup = occupant.groupId ? findGroup(ctx, occupant.groupId) : undefined;
        crossConflicts.push({
          targetDate: dateStr,
          newTime: slotTime,
          occupantName: occupantGroup?.name || occupant.groupName || occupant.title || 'حصة أخرى',
          occupantDate: occupant.date,
          occupantTime: occupant.time,
        });
      }
    }
  }
  if (crossConflicts.length > 0) {
    const named = crossConflicts
      .map((c) => `${c.targetDate} ${c.newTime} (${c.occupantName} ${c.occupantDate} ${c.occupantTime})`)
      .join('، ');
    const first = crossConflicts[0];
    return fail(
      `لا يمكن تغيير ميعاد مجموعة ${group.name} إلى يوم ${AR_DAY_NAMES[weekday]} الساعة ${time}: الميعاد الجديد يتعارض مع حصة مجموعة ${first.occupantName} (${named}) — سيحدث تعارض مزدوج في نفس الوقت. لم يتم تغيير أي شيء. ` +
        `Refused: moving ${group.name} to ${EN_DAY_NAMES[weekday]} ${time} would double-book against ${first.occupantName} (${named}); nothing was changed. ` +
        `Abgelehnt: ${group.name} auf ${EN_DAY_NAMES[weekday]} ${time} zu verlegen würde sich mit ${first.occupantName} überschneiden (${named}); es wurde nichts geändert.` +
        (conflicts.length > 0 ? ` كما أن الميعاد محجوز بحصص لها بيانات (${conflicts.join('، ')}).` : ''),
    );
  }
  if (conflicts.length > 0) {
    return fail(
      `لا يمكن تغيير ميعاد مجموعة ${group.name} إلى يوم ${AR_DAY_NAMES[weekday]} الساعة ${time}: الميعاد الجديد محجوز بحصص لها بيانات (${conflicts.join('، ')}). لم يتم تغيير أي شيء — راجع هذه الحصص أولاً.`,
    );
  }
  for (const { lesson, targetDate, newTime, freshDupId } of plan) {
    if (freshDupId && ctx.deleteLesson) {
      // Already-broken group: a fresh regenerated duplicate sits on the
      // new slot. Remove it so the ORIGINAL record can move in.
      await ctx.deleteLesson(freshDupId);
      deletedDupCount++;
    }
    await ctx.updateLesson(lesson.id, {
      ...(targetDate !== lesson.date ? { date: targetDate } : {}),
      time: newTime,
      // FIX165-A (final review 01 P1): this is a SERIES move, not a
      // one-lesson manual reschedule. updateLesson treats any time
      // edit as an explicit field edit and flips isAutoGenerated to
      // false (+ slot tombstone), poisoning every moved lesson as a
      // manual makeup: the next UI time change then duplicated the
      // series (manual 13:00 + projected 14:00) or stranded it.
      // Passing isAutoGenerated:true for lessons that were auto
      // (flag set, or deterministic l_auto_ id with no flag) tells
      // updateLesson to preserve series membership and skip the
      // tombstone; genuinely manual lessons keep their flag.
      ...(lesson.isAutoGenerated === true ||
      (lesson.isAutoGenerated === undefined && lesson.id.startsWith('l_auto_')) ||
      // Poisoned series-shaped row (manual flag on the old slot):
      // heal it back to series membership instead of tombstoning.
      (lesson.isAutoGenerated === false && !isManualMakeup(lesson))
        ? { isAutoGenerated: true }
        : {}),
    });
    movedCount++;
    movedLessons.push({ ...lesson, date: targetDate, time: newTime });
  }

  // 3. Persist the fixed schedule, then fill ONLY weeks that have no lesson
  //    at all. NO blanket deleteFutureGroupLessons here — G3 (audit
  //    2026-12-03): the old delete+regenerate wiped UNCHANGED weekdays,
  //    because a regenerated lesson's deterministic id
  //    (l_auto_<group>_<date>_<time>) equals the just-soft-deleted one's
  //    and the generator filters it out as a duplicate. Unchanged
  //    weekdays are never touched now: their lessons stay in place and the
  //    generator's slot check skips their dates. The updateGroup sweep can
  //    still remove an unlocked lesson that no longer matches any slot
  //    (only a conflict leftover, see below) — that is reported, not hidden.
  await ctx.updateGroup(group.id, updates);
  const allDays = schedules.map((s) => s.day);
  const allDayTimes: Record<string, string> = {};
  for (const s of schedules) allDayTimes[s.day] = s.time;
  await ctx.generateGroupScheduleLessons(group.id, allDays, time, 8, allDayTimes, updatedGroup);

  // 4. Verify against the authoritative list: no future SCHEDULED lesson may
  //    sit on a time the group no longer holds, and no slot may hold two
  //    lessons.
  const after = (ctx.getFullLessonsSnapshot?.() ?? ctx.lessons ?? []).filter((l) => l && !l.deleted);
  const leftovers = after.filter(
    (l) => l.groupId === group.id && l.status === 'scheduled' && l.date >= todayStr && !slotMatches(l) && !isManualMakeup(l),
  );
  // Pass6 core #1: weekday/time matching alone is blind to parity —
  // a future lesson sitting on the slot weekday/time but the WRONG
  // A/B week (e.g. a locked paid/report lesson the sweep kept) means
  // both parities coexist; name it instead of reporting a clean move.
  const parityLeftovers = isBiweekly
    ? after.filter(
        (l) =>
          l.groupId === group.id &&
          l.status === 'scheduled' &&
          l.date >= todayStr &&
          slotMatches(l) &&
          !isDateMatchingGroupRecurrence(group.scheduleRecurrence, l.date),
      )
    : [];
  const seenSlots = new Set<string>();
  let duplicateSlots = 0;
  for (const l of after) {
    if (l.groupId !== group.id || l.status !== 'scheduled' || l.date < todayStr) continue;
    const key = `${l.date}_${normalizeHm(l.time)}`;
    if (seenSlots.has(key)) duplicateSlots++;
    seenSlots.add(key);
  }

  // 5. Zoom + Google Calendar for the changed weekday's recurring session.
  //    The meeting is PATCHED (same meeting, same link); the calendar
  //    event is UPDATED (same event). Nothing is ever created twice.
  let zoomNote = '';
  let calendarNote = '';
  const isOnline = group.type === 'online' && !isMeetGroup(group);
  if (isOnline) {
    const sessions = getGroupWeeklySessions(ctx);
    // Review20 pass5 core #1 (strict half): the series that moves is the
    // SOURCE weekday's session — the old day on a weekday move, the same
    // day on a time change. Resolution is strictly same-weekday:
    // resolveActiveWeeklySessionForLesson falls back to the group's
    // newest approved session on ANY weekday, which used to hijack
    // another day's Zoom/Calendar series onto this slot. Only call it
    // when a same-weekday session exists (its same-weekday branch then
    // returns that day's approved session or null, never another day's),
    // and re-check the weekday of whatever it returns.
    const sourceWeekday = moveFromWeekday ?? weekday;
    const hasSourceSession = sessions.some(
      (s) => s && !s.deleted && s.groupId === group.id && s.weekday === sourceWeekday,
    );
    const originalLesson =
      futureGroupLessons
        .filter((l) => new Date(`${l.date}T00:00:00`).getDay() === sourceWeekday)
        .sort((a, b) => (a.date < b.date ? -1 : 1))[0] ?? null;
    const resolvedSession = !hasSourceSession
      ? null
      : (originalLesson
          ? resolveActiveWeeklySessionForLesson({ group, lesson: originalLesson, groupWeeklySessions: sessions })
          : null) ??
        resolveActiveWeeklySessionForLesson({ group, groupWeeklySessions: sessions, targetDay: sourceWeekday, targetTime: originalLesson?.time || group.scheduleTime });
    const session = resolvedSession && resolvedSession.weekday === sourceWeekday ? resolvedSession : null;
    if (session) {
      // Series anchor date: a real lesson date on this weekday keeps
      // a biweekly series on its phase (pass6 core #1: moved lessons
      // now preserve parity, and the anchor must too — a wrong-parity
      // stray or the generic next-weekday would put the Zoom series
      // on the opposite weeks from the lessons). Only parity-matching
      // lesson dates qualify; the no-lessons fallback walks to the
      // next weekday date that matches the recurrence.
      const anchorCandidates = [...movedLessons, ...futureGroupLessons]
        .filter(
          (l) =>
            new Date(`${l.date}T00:00:00`).getDay() === weekday &&
            l.date >= todayStr &&
            isDateMatchingGroupRecurrence(group.scheduleRecurrence, l.date),
        )
        .sort((a, b) => (a.date < b.date ? -1 : 1));
      let nearestDate = anchorCandidates[0]?.date;
      if (!nearestDate) {
        nearestDate = nextWeekdayDate(weekday, todayStr);
        for (let i = 0; i < 14 && !isDateMatchingGroupRecurrence(group.scheduleRecurrence, nearestDate); i++) {
          nearestDate = addDaysToDateStr(nearestDate, 7);
        }
      }
      const updatedSession: GroupWeeklySession = {
        ...session,
        weekday,
        startTime: time,
        weekdayName: EN_DAY_NAMES[weekday],
        standardizedTitle: `${EN_DAY_NAMES[weekday]} - ${time} - ${group.name}`,
        calendarSyncStatus:
          session.googleCalendarEventId || session.calendarSyncStatus === 'synced' || session.calendarSyncStatus === 'needs_update'
            ? 'needs_update'
            : session.calendarSyncStatus,
        updatedAt: Date.now(),
        version: (session.version || 1) + 1,
      };
      const sessionsAfterUpdate = sessions.map((s) => (s.id === session.id ? updatedSession : s));
      await applyZoomWorkspaceSnapshot(ctx, { sessions: sessionsAfterUpdate });
      // Pass4 learning #1: this is a WHOLE-SERIES slot change, not a
      // one-lesson reschedule — say so explicitly. Omitting
      // originalDate used to mean "series" before the fail-closed
      // occurrence fix, and after it meant "refuse", so the Zoom
      // series never moved. scope:'series' restores the series move
      // without weakening the one-lesson fail-closed path.
      const zoomRes = await patchZoomForReschedule(ctx, {
        session: updatedSession,
        newDate: nearestDate,
        newTime: time,
        durationMinutes: group.lessonDurationMinutes || session.durationMinutes || 60,
        timezone: session.timezone,
        scope: 'series',
      });
      if (zoomRes.ok) {
        zoomNote = ` تم نقل اجتماع Zoom إلى الساعة ${time} بنفس الرابط.`;
      } else if (!zoomRes.skipped) {
        zoomNote = ' تحذير: تعذّر نقل اجتماع Zoom — الرابط ما زال على الميعاد القديم. انقله يدويًا من Zoom.';
      }
      const wasCalendarSynced = Boolean(session.googleCalendarEventId) || session.calendarSyncStatus === 'synced' || session.calendarSyncStatus === 'needs_update';
      if (wasCalendarSynced) {
        const calRes = await syncSessionCalendar(ctx, { session: updatedSession, allSessions: sessionsAfterUpdate });
        if (calRes.ok && calRes.updated) {
          calendarNote = ' تم تحديث حدث Google Calendar إلى الميعاد الجديد.';
        } else if (calRes.ok) {
          calendarNote = '';
        } else if (calRes.skipped === 'calendar_not_connected') {
          calendarNote = ' ملاحظة: Google Calendar غير متصل — حدّث الحدث يدويًا إن وُجد.';
        } else if (calRes.skipped === 'calendar_auth_expired') {
          calendarNote = ' ملاحظة: انتهت صلاحية اتصال Google Calendar — أعد الاتصال ثم حدّث الحدث يدويًا.';
        } else {
          calendarNote = ' تحذير: تعذّر تحديث Google Calendar — حدّث الحدث يدويًا.';
        }
      }
    } else if (sessions.some((s) => s && !s.deleted && s.groupId === group.id && s.meetingSource === 'zoom_api')) {
      // No approved session for the source weekday: say so and leave
      // every other weekday's session exactly where it is.
      zoomNote = ` ملاحظة: لا يوجد اجتماع Zoom مرتبط بيوم ${AR_DAY_NAMES[sourceWeekday]} لهذه المجموعة — لم يتم نقل أي اجتماع آخر، راجع إعدادات Zoom للمجموعة.`;
    }
  }

  const parts = [
    moveFromWeekday !== null
      ? `تم نقل مجموعة ${group.name} من يوم ${AR_DAY_NAMES[moveFromWeekday]} إلى يوم ${AR_DAY_NAMES[weekday]} الساعة ${time} (أُزيل يوم ${AR_DAY_NAMES[moveFromWeekday]} من جدولها)، وتم تجديد الحصص القادمة لمدة 8 أسابيع.`
      : `تم تغيير ميعاد مجموعة ${group.name} إلى يوم ${AR_DAY_NAMES[weekday]} الساعة ${time}، وتم تجديد الحصص القادمة لمدة 8 أسابيع.`,
  ];
  if (movedCount > 0) parts.push(`تم نقل ${movedCount} ${movedCount === 1 ? 'حصة' : 'حصص'} إلى الميعاد الجديد دون تغيير أرقام الحصص.`);
  if (isBiweekly && moveFromWeekday !== null) {
    const firstMoved = movedLessons
      .filter((l) => new Date(`${l.date}T00:00:00`).getDay() === weekday)
      .sort((a, b) => (a.date < b.date ? -1 : 1))[0];
    parts.push(
      `المجموعة أسبوع/أسبوع (${group.scheduleRecurrence === 'biweekly_a' ? 'أسبوع أ' : 'أسبوع ب'}) وتم الحفاظ على نفس دورة الأسابيع بعد النقل${firstMoved ? ` — أول حصة بعد النقل ${firstMoved.date}` : ''}.`,
    );
  }
  if (deletedDupCount > 0) parts.push(`تم حذف ${deletedDupCount} ${deletedDupCount === 1 ? 'حصة' : 'حصص'} مكررة من الميعاد الجديد.`);
  if (zoomNote) parts.push(zoomNote.trim());
  if (calendarNote) parts.push(calendarNote.trim());
  if (duplicateSlots > 0) parts.push(`تحذير: ما زالت هناك ${duplicateSlots} خانات مكررة — راجع الحصص يدويًا.`);
  // A conflict lesson that is still present is a real failure (ok:false).
  // One the updateGroup sweep already removed is gone — say so honestly
  // instead of claiming it "could not be moved".
  const leftoverKeys = new Set(leftovers.map((l) => `${l.date} ${l.time}`));
  const remainingConflicts = conflicts.filter((c) => leftoverKeys.has(c));
  const removedConflicts = conflicts.filter((c) => !leftoverKeys.has(c));
  if (remainingConflicts.length > 0) {
    parts.push(
      `تعذّر نقل ${remainingConflicts.length} ${remainingConflicts.length === 1 ? 'حصة' : 'حصص'} (ميعادها محجوز بحصة لها بيانات): ${remainingConflicts.join('، ')}.`,
    );
  }
  if (removedConflicts.length > 0) {
    parts.push(`تم حذف ${removedConflicts.length} ${removedConflicts.length === 1 ? 'حصة' : 'حصص'} قديمة لم يعد لها ميعاد (${removedConflicts.join('، ')}).`);
  }
  if (leftovers.length > 0) {
    parts.push(
      `بقيت ${leftovers.length} ${leftovers.length === 1 ? 'حصة' : 'حصص'} على الميعاد القديم (${leftovers.map((l) => `${l.date} ${l.time}`).join('، ')}) — راجعها يدويًا.`,
    );
  }
  if (parityLeftovers.length > 0) {
    parts.push(
      `تحذير: بقيت ${parityLeftovers.length} ${parityLeftovers.length === 1 ? 'حصة' : 'حصص'} على نفس اليوم والوقت لكن في الأسبوع المعاكس لدورة المجموعة (${parityLeftovers.map((l) => `${l.date} ${l.time}`).join('، ')}) — راجعها يدويًا.`,
    );
  }
  const ok = leftovers.length === 0 && remainingConflicts.length === 0 && duplicateSlots === 0 && parityLeftovers.length === 0;
  return { ok, message: parts.join(' ') };
}

function getGroupWeeklySessions(ctx: TeacherCommandContext): GroupWeeklySession[] {
  const overrides = getOverrides(ctx);
  if (overrides.getGroupWeeklySessions) return overrides.getGroupWeeklySessions();
  const sessions = getAppField<GroupWeeklySession[]>(ctx, 'groupWeeklySessions');
  return Array.isArray(sessions) ? sessions : [];
}

async function applyZoomWorkspaceSnapshot(
  ctx: TeacherCommandContext,
  snapshot: { sessions?: GroupWeeklySession[] },
): Promise<{ ok: boolean; verified?: boolean }> {
  const overrides = getOverrides(ctx);
  if (overrides.applyZoomWorkspaceSnapshot) return overrides.applyZoomWorkspaceSnapshot(snapshot);
  const apply = getAppField<(snapshot: { sessions?: GroupWeeklySession[] }) => Promise<{ ok: boolean; verified?: boolean }>>(
    ctx,
    'applyZoomWorkspaceSnapshot',
  );
  if (apply) {
    try {
      return await apply(snapshot);
    } catch {
      return { ok: false };
    }
  }
  return { ok: false };
}

async function patchZoomForReschedule(
  ctx: TeacherCommandContext,
  params: { session: GroupWeeklySession; newDate: string; newTime: string; durationMinutes: number; timezone?: string; scope?: 'occurrence' | 'series'; originalDate?: string; originalTime?: string },
): Promise<{ ok: boolean; zoomMeetingId: string; joinUrl: string; skipped?: string; error?: string }> {
  const overrides = getOverrides(ctx);
  if (overrides.patchZoomMeetingForReschedule) return overrides.patchZoomMeetingForReschedule(params);
  try {
    const mod = await import('../services/zoomService');
    return await mod.patchZoomMeetingForLessonReschedule(params);
  } catch (err) {
    return { ok: false, zoomMeetingId: '', joinUrl: '', error: err instanceof Error ? err.message : 'Zoom patch failed' };
  }
}

async function syncSessionCalendar(
  ctx: TeacherCommandContext,
  params: { session: GroupWeeklySession; allSessions: GroupWeeklySession[] },
): Promise<{ ok: boolean; updated: boolean; skipped?: string; error?: string }> {
  const overrides = getOverrides(ctx);
  if (overrides.syncSessionToGoogleCalendar) {
    const res = await overrides.syncSessionToGoogleCalendar(params);
    return { ok: res.ok, updated: res.updated, skipped: res.skipped, error: res.error };
  }
  try {
    const cal = await import('../services/calendarSyncService');
    const authRes = await cal.verifyOrSilentlyReauthorizeGoogleCalendar({ forceSilentCheck: true });
    if (!authRes.ok || !authRes.accessToken) {
      const code = (authRes as { code?: string }).code;
      return {
        ok: false,
        updated: false,
        skipped: code === 'NOT_CONNECTED' ? 'calendar_not_connected' : 'calendar_auth_expired',
        error: (authRes as { error?: string }).error || 'Google Calendar is not connected.',
      };
    }
    const syncRes = await cal.syncSingleSessionToGoogleCalendar({
      allSessions: params.allSessions,
      sessionId: params.session.id,
      accessToken: authRes.accessToken,
      forceUpdateSynced: true,
    });
    if (syncRes.authExpired) {
      return { ok: false, updated: false, skipped: 'calendar_auth_expired', error: 'Google Calendar authorization expired.' };
    }
    if (syncRes.failedCount > 0) {
      return { ok: false, updated: false, error: syncRes.errors[0]?.error || 'Google Calendar sync failed.' };
    }
    if (syncRes.sessions) {
      await applyZoomWorkspaceSnapshot(ctx, { sessions: syncRes.sessions });
    }
    return { ok: true, updated: syncRes.updatedCount > 0 };
  } catch (err) {
    return { ok: false, updated: false, error: err instanceof Error ? err.message : 'Google Calendar sync failed' };
  }
}

/* ------------------------------------------------------------------ */
/* 3. record_payment                                                   */
/* ------------------------------------------------------------------ */

async function execRecordPayment(
  payload: TeacherCommandPayloads['record_payment'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const { studentId, amount, method, notes } = payload;
  // Standing rule: a 0 (or invalid) amount can NEVER be marked paid.
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    return fail('مبلغ 0 لا يمكن تسجيله مدفوعاً أبداً');
  }
  const student = findStudent(ctx, studentId);
  if (!student) return fail('الطالب غير موجود.');
  if (student.status === 'archived') return fail(`الطالب ${student.name} مؤرشف — لا يمكن تسجيل دفع له.`);
  const group = findGroup(ctx, student.groupId);
  const groupId = group?.id ?? student.groupId;
  const groupName = group?.name ?? '';

  // R3 — settle ONLY what the app itself considers due. getDuePaymentReminders
  // is the app's own priced, review-clean due-cycle computation; open unpaid
  // records are debts too. If there is nothing due at all, refuse instead of
  // minting an orphan paid record (R1: no lessonIds, no account, no Finance
  // transaction — the portal would keep showing the amount due).
  const overrides = getOverrides(ctx);
  let getDue: NonNullable<TeacherCommandServiceOverrides['getDuePaymentReminders']>;
  if (overrides.getDuePaymentReminders) {
    getDue = overrides.getDuePaymentReminders;
  } else {
    const mod = await import('../utils/paymentUtils');
    getDue = mod.getDuePaymentReminders;
  }
  const dueCycles = getDue(ctx.students, ctx.groups, ctx.lessons, ctx.payments).filter(
    (c) => c.studentId === student.id,
  );
  const hasOpenDebt = ctx.payments.some(
    (p) =>
      !p.deleted &&
      p.studentId === student.id &&
      (p.status === 'pending' || p.status === 'partial' || p.status === 'due' || p.status === 'not_paid') &&
      (p.amountDue ?? 0) - (p.amountPaid ?? 0) - (p.discountAmount ?? 0) > 0,
  );
  if (dueCycles.length === 0 && !hasOpenDebt) {
    return fail(`لا يوجد مبلغ مستحق على الطالب ${student.name} حالياً — لم يتم تسجيل أي دفع.`);
  }

  // GUARD (push 17 — one lesson = one payment record): if this student
  // already has a non-deleted PAID or PARTIAL record with the same amount
  // and the same paid date (today), the payment is already recorded —
  // refuse instead of recording it twice. This is the only defence
  // against a re-run after a failed status write-back, so it stays
  // unconditional. P4 (fifth-pass 2026-12-07): the guard used to match
  // only status 'paid', but a partial payment genuinely produces a
  // 'partial' record (allocateAdvancePaymentFifo sets status 'partial'
  // until the cycle is fully paid) — on re-run the no-debt refusal does
  // not save it (debt remains), so the partial was recorded a second
  // time and the cycle flipped to paid for half the money.
  const today = todayLocalDateStr();
  const alreadyRecorded = ctx.payments.find(
    (p) =>
      p &&
      !p.deleted &&
      p.studentId === studentId &&
      (p.status === 'paid' || p.status === 'partial') &&
      Number(p.amountPaid || 0) === amount &&
      p.paidDate === today,
  );
  if (alreadyRecorded) {
    return fail(`الدفع مسجَّل بالفعل للطالب ${student.name} (${amount} جنيه اليوم) — لم يتم إنشاء سجل ثانٍ.`);
  }

  // R2 — the app's own FIFO allocator (allocateAdvancePaymentFifo): oldest
  // debts first, and ONLY the excess becomes advance lesson credit. Preview
  // it first for the honest result message; the preview is pure (no writes)
  // and deterministic on amounts. R7 is fixed as a side effect — the
  // allocator accumulates amountPaid regardless of record status, so a
  // previous partial is never zeroed (unlike markCyclePaymentPaid's
  // status-gated accumulator).
  const allocator =
    overrides.allocateAdvancePaymentFifo ??
    (await import('../utils/paymentUtils')).allocateAdvancePaymentFifo;
  // R4 — the app stores NO payment method on cycle payments (zero
  // paymentMethod writes in AppContext/Finance); the method rides in the
  // human-visible notes instead. Account: the group's configured default
  // (recordAdvancePayment falls back to the first live account when omitted).
  const accountId = group?.defaultFinanceAccountId || undefined;
  const noteText = notes || `دفعة ${amount} جنيه`;
  const fullNotes = method ? `${noteText} — ${method}` : noteText;
  const preview = allocator(
    {
      studentId: student.id,
      studentName: student.name,
      groupId,
      groupName,
      numberOfLessons: 0,
      amount,
      ...(accountId ? { accountId } : {}),
      notes: fullNotes,
      todayStr: today,
    },
    ctx.payments,
    ctx.students,
    ctx.groups,
    ctx.lessons,
  );

  // Delegate to the app's own advance-payment path (AppContext
  // recordAdvancePayment, via ctx.app): FIFO allocation + persistence +
  // lesson marking + exactly ONE treasury income transaction.
  const recordAdvance = getAppField<
    (data: {
      studentId: string;
      studentName: string;
      groupId: string;
      groupName: string;
      numberOfLessons: number;
      amount: number;
      accountId?: string;
      notes?: string;
    }) => void
  >(ctx, 'recordAdvancePayment');
  if (!recordAdvance) {
    return fail('تعذر تسجيل الدفع — مسار الدفع غير متاح في هذا الإصدار من التطبيق.');
  }
  recordAdvance({
    studentId: student.id,
    studentName: student.name,
    groupId,
    groupName,
    numberOfLessons: 0,
    amount,
    ...(accountId ? { accountId } : {}),
    notes: fullNotes,
  });
  const settled = preview.allocatedToDebtAmount;
  const excess = preview.excessAdvanceAmount;
  const advanceLessons = preview.excessAdvanceLessons;
  const advancePart =
    excess > 0
      ? `، والباقي ${excess} جنيه رصيد مقدّم (${
          advanceLessons === 1 ? 'حصة واحدة' : advanceLessons === 2 ? 'حصتان' : `${advanceLessons} حصص`
        })`
      : '';
  return {
    ok: true,
    message: `تم تسجيل دفع ${amount} جنيه للطالب ${student.name}: سدّد ${settled} جنيه من المستحق${advancePart}.`,
  };
}

/* ------------------------------------------------------------------ */
/* Homework helpers (create_homework / extend_homework_deadline share the app's save path) */
/* ------------------------------------------------------------------ */

interface HomeworkServiceSet {
  createHomeworkIds: () => { id: string; shortId: string; shareToken: string };
  saveAssignmentWithConfirmation: NonNullable<TeacherCommandServiceOverrides['saveAssignmentWithConfirmation']>;
  saveLocalAssignment: NonNullable<TeacherCommandServiceOverrides['saveLocalAssignment']>;
  getLocalAssignments: NonNullable<TeacherCommandServiceOverrides['getLocalAssignments']>;
  getLocalSubmissions: NonNullable<TeacherCommandServiceOverrides['getLocalSubmissions']>;
  calculateTotalHomeworkQuestions: NonNullable<TeacherCommandServiceOverrides['calculateTotalHomeworkQuestions']>;
  buildHomeworkShareUrl: NonNullable<TeacherCommandServiceOverrides['buildHomeworkShareUrl']>;
}

async function resolveHomeworkServices(ctx: TeacherCommandContext): Promise<HomeworkServiceSet> {
  const overrides = getOverrides(ctx);
  if (
    overrides.createHomeworkIds &&
    overrides.saveAssignmentWithConfirmation &&
    overrides.saveLocalAssignment &&
    overrides.getLocalAssignments
  ) {
    const mod = await import('../shared/homeworkStorageSync');
    return {
      createHomeworkIds: overrides.createHomeworkIds,
      saveAssignmentWithConfirmation: overrides.saveAssignmentWithConfirmation,
      saveLocalAssignment: overrides.saveLocalAssignment,
      getLocalAssignments: overrides.getLocalAssignments,
      getLocalSubmissions: overrides.getLocalSubmissions ?? mod.getLocalSubmissions,
      calculateTotalHomeworkQuestions:
        overrides.calculateTotalHomeworkQuestions ?? mod.calculateTotalHomeworkQuestions,
      buildHomeworkShareUrl: overrides.buildHomeworkShareUrl ?? mod.buildHomeworkShareUrl,
    };
  }
  const mod = await import('../shared/homeworkStorageSync');
  return {
    createHomeworkIds: () => ({
      id: mod.createHomeworkAssignmentId(),
      shortId: mod.createHomeworkShortId(7),
      shareToken: mod.createHomeworkShareToken(),
    }),
    saveAssignmentWithConfirmation: mod.saveAssignmentWithConfirmation,
    saveLocalAssignment: mod.saveLocalAssignment,
    getLocalAssignments: mod.getLocalAssignments,
    getLocalSubmissions: mod.getLocalSubmissions,
    calculateTotalHomeworkQuestions: mod.calculateTotalHomeworkQuestions,
    buildHomeworkShareUrl: mod.buildHomeworkShareUrl,
  };
}

function mapSetKindToContentSource(kind: LernstudioSetKind | undefined): HomeworkContentSource {
  if (kind === 'verb_group') return 'verb';
  if (kind === 'grammar') return 'grammar';
  if (kind === 'mixed') return 'mixed';
  return 'vocab';
}

interface HomeworkAudience {
  audienceMode: 'group';
  groupId: string;
  groupName?: string;
  assignedStudents: Array<{ id: string; name: string; code?: string; groupId: string }>;
}

/** Resolve groupId/studentIds payloads into an assignment audience. */
function resolveHomeworkAudience(
  ctx: TeacherCommandContext,
  groupId: string | undefined,
  studentIds: string[] | undefined,
): { audience: HomeworkAudience | null; error?: string } {
  let targetGroup: Group | undefined;
  let targetStudents: Student[] = [];
  if (groupId) {
    targetGroup = findGroup(ctx, groupId);
    if (!targetGroup) return { audience: null, error: 'المجموعة غير موجودة.' };
    // G6: archived students are never assigned homework.
    targetStudents = ctx.students.filter(
      (s) => !s.deleted && s.status !== 'archived' && s.groupId === targetGroup!.id,
    );
  } else if (studentIds && studentIds.length > 0) {
    const found: Student[] = [];
    for (const sid of studentIds) {
      const st = findStudent(ctx, sid);
      if (!st) return { audience: null, error: 'أحد الطلبة المحددين غير موجود.' };
      if (st.status === 'archived') return { audience: null, error: `الطالب ${st.name} مؤرشف — لا يمكن تكليفه بواجب.` };
      found.push(st);
    }
    targetStudents = found;
    targetGroup = found[0] ? findGroup(ctx, found[0].groupId) : undefined;
    // G6: one group only — studentIds from different groups were silently
    // truncated at save time and the child got an error when solving.
    const groupIds = new Set(found.map((s) => s.groupId));
    if (groupIds.size > 1) {
      return { audience: null, error: 'الطلبة المحددون من مجموعات مختلفة — حدد مجموعة واحدة للواجب.' };
    }
  } else {
    return { audience: null, error: 'حدد المجموعة أو الطلبة للواجب.' };
  }
  if (targetStudents.length === 0) return { audience: null, error: 'لا يوجد طلبة في المجموعة المحددة.' };
  return {
    audience: {
      audienceMode: 'group',
      groupId: targetGroup?.id ?? targetStudents[0].groupId,
      groupName: targetGroup?.name,
      assignedStudents: targetStudents.map((s) => ({
        id: s.id,
        name: s.name,
        ...((s as unknown as { code?: string }).code ? { code: (s as unknown as { code: string }).code } : {}),
        groupId: s.groupId,
      })),
    },
  };
}

async function saveHomeworkAssignment(
  ctx: TeacherCommandContext,
  assignment: HomeworkAssignment,
): Promise<HomeworkAssignment> {
  const services = await resolveHomeworkServices(ctx);
  const res = await services.saveAssignmentWithConfirmation(assignment);
  const finalAssignment: HomeworkAssignment = { ...res.assignment, id: assignment.id };
  services.saveLocalAssignment(finalAssignment, false, { throwOnError: true });
  return finalAssignment;
}

async function execCreateHomework(
  payload: TeacherCommandPayloads['create_homework'],
  ctx: TeacherCommandContext,
  commandId?: string,
): Promise<TeacherCommandResult> {
  const sets = getLernstudioSets(ctx);
  const set = sets.find((s) => s.id === payload.setId && !s.deleted);
  if (!set) return fail('السيت التعليمي غير موجود.');
  // G1/G7 — the MCP envelope is NO dueDate: the old code wrote
  // deadline = 00:00 on the due day, so the server refused solving on
  // that very day while the teacher's app showed it as open. A deadline
  // is set from the app only, where the teacher sees it.
  // Boody runs INSIDE the app (inApp) — Abdo sees the due date on the
  // confirmation card, so a deadline he said is honoured (date-only,
  // local end-of-day, same convention as the homework modal).
  if (payload.dueDate && !payload.inApp) {
    return fail('الواجب من MCP يُنشأ بدون ميعاد تسليم — حدّد الميعاد من التطبيق إن أردت.');
  }
  if (payload.dueDate && !isValidDateStr(payload.dueDate)) {
    return fail('ميعاد تسليم الواجب غير صحيح — استخدم صيغة YYYY-MM-DD.');
  }
  // G2/G3 — vocab/mixed only: grammar sets need grammarContent +
  // selectedGrammarExerciseIds and verb sets need verbSnapshot +
  // selectedVerbIds, which this command cannot build — without them the
  // player yields a 0-question homework or a plain vocab quiz.
  const contentSource = mapSetKindToContentSource(set.setKind);
  // Grammar/verb homework needs the full snapshot (exercises /
  // verbSnapshot) the modal builds — Boody (inApp) builds it here;
  // MCP keeps refusing instead of minting a 0-question homework.
  if (!payload.inApp && contentSource === 'grammar') {
    return fail(`السيت «${set.title}» سيت قواعد — واجبات القواعد تُنشأ من التطبيق فقط.`);
  }
  if (!payload.inApp && contentSource === 'verb') {
    return fail(`السيت «${set.title}» سيت أفعال — واجبات الأفعال تُنشأ من التطبيق فقط.`);
  }
  const { audience, error } = resolveHomeworkAudience(ctx, payload.groupId, payload.studentIds);
  if (!audience || error) return fail(error || 'تعذر تحديد المستلمين.');
  const services = await resolveHomeworkServices(ctx);
  const title = payload.title?.trim() || `واجب: ${set.title}`;
  // N16 (double-execution idempotency, same pattern as execCreateLearningSet
  // / execCreateSet): a re-run of the SAME command reuses the assignment it
  // already created — found via the createdByCommandId stamp — instead of
  // minting a second identical homework with a different short link. The
  // stamp lives on the assignment object (HomeworkAssignment carries no
  // typed field for it, so it is read/written through a cast, exactly like
  // the set stamp is read through a cast at :2276/:2545).
  if (commandId) {
    const prior = services.getLocalAssignments().find(
      (a) => (a as HomeworkAssignment & { createdByCommandId?: string }).createdByCommandId === commandId,
    );
    if (prior && !prior.deleted && prior.status !== 'deleted') {
      let shareUrl = '';
      try {
        shareUrl = services.buildHomeworkShareUrl(prior);
      } catch {
        shareUrl = '';
      }
      return {
        ok: true,
        message: shareUrl
          ? `الواجب «${prior.title}» أُنشئ بهذا الأمر من قبل — رابط الواجب: ${shareUrl}`
          : `الواجب «${prior.title}» أُنشئ بهذا الأمر من قبل (معرّف ${prior.id}) — لم يُنشأ واجب ثانٍ.`,
      };
    }
  }
  const ids = services.createHomeworkIds();
  const vocabItems = contentSource === 'grammar' || contentSource === 'verb'
    ? [] : (Array.isArray(set.items) ? set.items : []);
  // Verb stage (verb/mixed): resolve the set's verbs, A2 cap like the modal.
  const verbs = (contentSource === 'verb' || contentSource === 'mixed')
    ? resolveVerbsFromSelection({ verbIds: (set as any).verbIds || [], groupIds: [set.id] })
        .filter((v) => v.level === 'A1' || v.level === 'A2')
    : [];
  const verbItems = verbs.map((v) => verbEntryToLernstudioItem(v, { compact: verbs.length > 180 }));
  const items = contentSource === 'verb' ? verbItems : [...vocabItems, ...verbItems];
  // Grammar stage (grammar/mixed): only the set's real exercises.
  const grammarExercises = (contentSource === 'grammar' || contentSource === 'mixed')
    ? getGrammarLessonExercises(set as any) : [];
  if (contentSource === 'grammar' && grammarExercises.length === 0) {
    return fail(`السيت «${set.title}» لا يحتوي على تمارين قواعد صالحة — لا يمكن إنشاء واجب بلا أسئلة.`);
  }
  if (contentSource === 'verb' && verbs.length === 0) {
    return fail(`السيت «${set.title}» لا يحتوي على أفعال صالحة — لا يمكن إنشاء واجب بلا أسئلة.`);
  }
  // A 0-item set would create a 0-question homework, which the app itself
  // refuses to create.
  if (items.length === 0 && grammarExercises.length === 0) {
    return fail(`السيت «${set.title}» فارغ — لا يمكن إنشاء واجب بلا أسئلة.`);
  }
  const questionTypes = contentSource === 'grammar'
    ? [...GRAMMAR_HOMEWORK_QUESTION_TYPES]
    : verbs.length > 0
      ? [...VERB_HOMEWORK_QUESTION_TYPES, ...(grammarExercises.length ? GRAMMAR_HOMEWORK_QUESTION_TYPES : [])]
      : [...DEFAULT_HOMEWORK_QUESTION_TYPES, ...(grammarExercises.length ? GRAMMAR_HOMEWORK_QUESTION_TYPES : [])];
  // G4 — the question count is the app's own total across the question
  // types, not the item count.
  const totalQ = services.calculateTotalHomeworkQuestions(
    vocabItems.length, questionTypes, undefined, verbs.length, grammarExercises.length);
  if (totalQ === 0) {
    return fail(`السيت «${set.title}» لا ينتج أسئلة — لا يمكن إنشاء واجب بلا أسئلة.`);
  }
  const strippedSet = stripHeavyGrammarMediaForSync(set as any);
  const grammarSnapshot = grammarExercises.length && strippedSet?.grammarContent
    ? { ...strippedSet.grammarContent, exercises: JSON.parse(JSON.stringify(grammarExercises)) }
    : undefined;
  const assignment: HomeworkAssignment & { createdByCommandId?: string } = {
    id: ids.id,
    shortId: ids.shortId,
    shareToken: ids.shareToken,
    // N16: stamp the command id so a re-run of the same command finds
    // this assignment and reuses it instead of creating a duplicate.
    ...(commandId ? { createdByCommandId: commandId } : {}),
    title,
    contentSource,
    setId: set.id,
    setSnapshot: {
      id: set.id,
      title: set.title,
      category: set.category || set.topic || '',
      ...(set.setKind ? { setKind: set.setKind } : {}),
      ...(set.level ? { level: set.level } : {}),
      ...(verbs.length ? { verbIds: verbs.map((v) => v.id) } : {}),
      ...(grammarSnapshot ? { grammarContent: grammarSnapshot } : {}),
      items,
    },
    selectedItemIds: items.map((it) => it.id),
    ...(verbs.length ? {
      selectedVerbIds: verbs.map((v) => v.id),
      verbSnapshot: JSON.parse(JSON.stringify(verbs)),
      verbSubjectPoolMode: 'pronouns_and_names' as const,
    } : {}),
    ...(grammarExercises.length ? {
      selectedGrammarExerciseIds: grammarExercises.map((ex) => ex.id),
      includeGrammarStudy: true,
    } : {}),
    questionTypes,
    ...(payload.dueDate ? { deadline: payload.dueDate, dueDate: payload.dueDate } : {}),
    allowedGameModes: ['classic_quiz'],
    questionCount: totalQ,
    targetQuestionCount: totalQ,
    flowMode: 'teacher_then_quiz',
    // G5 — the app default is unlimited attempts (0), not 3.
    maxAttempts: 0,
    allowReplay: true,
    audienceMode: audience.audienceMode,
    groupId: audience.groupId,
    groupName: audience.groupName,
    assignedStudents: audience.assignedStudents,
    isActive: true,
    status: 'active',
    createdAt: new Date().toISOString(),
    createdBy: 'Teacher',
  };
  try {
    const saved = await saveHomeworkAssignment(ctx, assignment);
    // G8 — return the share link so the teacher can send it.
    let shareUrl = '';
    try {
      shareUrl = services.buildHomeworkShareUrl(saved);
    } catch {
      shareUrl = '';
    }
    return {
      ok: true,
      message: shareUrl
        ? `تم إنشاء الواجب «${title}» — رابط الواجب: ${shareUrl} — ملاحظة: الواجب يظهر في البورتال بعد ربطه بتقرير حصة من التطبيق (اختيار الواجب الأونلاين في تقرير الحصة)، لأن سنابشوت البورتال يُبنى من تقارير الحصص.`
        : `تم إنشاء الواجب «${title}» (معرّف ${saved.id}) — ملاحظة: الواجب يظهر في البورتال بعد ربطه بتقرير حصة من التطبيق (اختيار الواجب الأونلاين في تقرير الحصة)، لأن سنابشوت البورتال يُبنى من تقارير الحصص.`,
    };
  } catch (err) {
    return fail(`تعذر إنشاء الواجب: ${err instanceof Error ? err.message : 'خطأ غير معروف'}`);
  }
}

/* ------------------------------------------------------------------ */
/* 5. reschedule_lesson / 6. cancel_lesson                            */
/* ------------------------------------------------------------------ */

async function execRescheduleLesson(
  payload: TeacherCommandPayloads['reschedule_lesson'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const lesson = findLesson(ctx, payload.lessonId);
  if (!lesson) return fail('الحصة غير موجودة.');
  if (lesson.status === 'completed') return fail('لا يمكن تأجيل حصة مكتملة.');
  if (lesson.status === 'cancelled') return fail('لا يمكن تأجيل حصة ملغاة.');
  if (!isValidDateStr(payload.newDate)) return fail('التاريخ الجديد غير صحيح — استخدم صيغة YYYY-MM-DD.');
  // MCP8 (G5 date-only note): the app changes date AND time — newTime is
  // optional and defaults to the lesson's current time.
  const newTime = payload.newTime ?? lesson.time;
  if (!isValidTimeStr(newTime)) return fail('الوقت الجديد غير صحيح — استخدم صيغة HH:MM (مثال: 17:30).');
  // calendar #11: never move a lesson into the past (add_lesson
  // already refuses) — a misheard/stale date would strand it as a
  // pending past lesson and PATCH Zoom to a past time. A no-op
  // reschedule (same date+time) stays allowed.
  {
    const today = todayLocalDateStr();
    const now = new Date();
    const nowHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const isNoop = payload.newDate === lesson.date && normalizeHm(newTime) === normalizeHm(lesson.time);
    if (!isNoop && (payload.newDate < today || (payload.newDate === today && normalizeHm(newTime) < nowHm))) {
      return fail(
        `لا يمكن تأجيل الحصة إلى وقت ماضٍ (${payload.newDate} الساعة ${newTime}) — اختر تاريخاً ووقتاً في المستقبل. لم يُنفَّذ أي شيء.`,
      );
    }
  }
  const durationMinutes = lesson.durationMinutes || 60;
  // MCP8 (G6): the app blocks saving on a conflicting time
  // (ScheduleView checkTimeConflict/findConflictingLesson) — refuse
  // honestly instead of double-booking. Same check as execAddLesson:
  // pass9 #2 including-same-group overlap (a non-exact overlap with
  // the SAME group's lesson refuses too) PLUS an exact duplicate of
  // this group at the same date+time, which the including variant
  // exempts as a duplicate record. Completed/cancelled lessons
  // never conflict; the lesson itself is excluded.
  const checkOverlap = await resolveCheckOverlap(ctx);
  const probe = { id: 'mcp_reschedule_probe', date: payload.newDate, time: newTime, durationMinutes, groupId: lesson.groupId };
  // Review20 pass7 core #3: include projected standing slots for the
  // target date (however far out), like ScheduleView's reschedule
  // check — materialized lessons alone miss another group's weekly
  // slot beyond the rolling window. The lesson's own slot is
  // suppressed by its materialized row, so a no-op reschedule of a
  // standing lesson never conflicts with itself.
  // Pass8 #2: full snapshot incl. deleted tombstones — ctx.lessons
  // is the RAM window with deleted rows filtered out, so a standing
  // slot soft-deleted for that week (genuinely free) still projected
  // and false-refused the reschedule onto it.
  const allLessons = ctx.getFullLessonsSnapshot?.() ?? ctx.lessons;
  const projected = projectStandingGroupSlotsForDate(ctx.groups || [], payload.newDate, {
    explicitLessons: allLessons,
  });
  const conflict = [...allLessons, ...projected].find((l) => {
    if (l.deleted || l.id === lesson.id || l.status === 'cancelled' || l.status === 'completed') return false;
    if (isPhantomLesson(l, ctx.students, ctx.groups)) return false; // CROSS165-X1
    if (l.groupId === lesson.groupId && l.date === payload.newDate && normalizeHm(l.time) === normalizeHm(newTime)) return true;
    return checkOverlap(probe, l);
  });
  if (conflict) {
    return fail(`يتعارض مع حصة موجودة: ${conflict.date} الساعة ${conflict.time} (${conflict.groupName || conflict.title || 'حصة'}).`);
  }
  // MCP8 (G5): an online lesson's date/time change must also PATCH the
  // Zoom meeting itself (same meeting id/link), exactly like the app
  // (ScheduleView handleSaveReschedule -> patchZoomMeetingForLessonReschedule).
  // The Zoom patch runs FIRST: a real PATCH failure fails the whole
  // command honestly — the lesson is NOT moved while the meeting still
  // sits on the old time. A lesson whose time did not change needs no
  // patch; a lesson with no API-managed meeting ('skipped') moves locally.
  const dateChanged = payload.newDate !== lesson.date;
  // CROSS165-X1: normalized compare — a legacy '4:00 PM' stored time
  // rescheduled to '16:00' is a no-op, not a move (no Zoom PATCH,
  // no manual flip in updateLesson).
  const timeChanged = normalizeHm(newTime) !== normalizeHm(lesson.time);
  // Only the fields that actually change are written: an unchanged time
  // is left untouched (the old 'date moves, time untouched' behaviour);
  // a supplied newTime is written with the date, like the app.
  const updates: { date: string; time?: string } = { date: payload.newDate };
  if (timeChanged) updates.time = newTime;
  if (dateChanged || timeChanged) {
    // Same group lookup as the app (ScheduleView handleSaveReschedule):
    // by id, falling back to a name match.
    const group =
      (lesson.groupId ? findGroup(ctx, lesson.groupId) : undefined) ??
      (lesson.groupName
        ? ctx.groups.find((g) => g.name && g.name.trim().toLowerCase() === lesson.groupName!.trim().toLowerCase())
        : undefined);
    const isOnlineLesson = lesson.type === 'online' || group?.type === 'online';
    if (isOnlineLesson && !isMeetGroup(group)) {
      const sessions = getGroupWeeklySessions(ctx);
      const session = resolveActiveWeeklySessionForLesson({
        group,
        lesson,
        groupWeeklySessions: sessions,
      });
      if (session) {
        const zoomRes = await patchZoomForReschedule(ctx, {
          session,
          newDate: payload.newDate,
          newTime,
          durationMinutes: lesson.durationMinutes || group?.lessonDurationMinutes || 60,
          timezone: session.timezone,
          scope: 'occurrence',
          originalDate: lesson.date,
          originalTime: lesson.time,
        });
        if (!zoomRes.ok && !zoomRes.skipped) {
          return fail(
            `تعذّر نقل اجتماع Zoom إلى ${payload.newDate} الساعة ${newTime} — الاجتماع ما زال على الميعاد القديم، ولم تُنقَل الحصة. انقل الاجتماع يدويًا من Zoom ثم أعد المحاولة.${zoomRes.error ? ` (${zoomRes.error})` : ''}`,
          );
        }
        if (zoomRes.ok) {
          ctx.updateLesson(lesson.id, updates);
          return { ok: true, message: `تم تأجيل الحصة من ${lesson.date} الساعة ${lesson.time} إلى ${payload.newDate} الساعة ${newTime}، وتم نقل اجتماع Zoom بنفس الرابط.` };
        }
      }
    }
  }
  ctx.updateLesson(lesson.id, updates);
  return { ok: true, message: `تم تأجيل الحصة من ${lesson.date} الساعة ${lesson.time} إلى ${payload.newDate} الساعة ${newTime}.` };
}

async function execCancelLesson(
  payload: TeacherCommandPayloads['cancel_lesson'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const lesson = findLesson(ctx, payload.lessonId);
  if (!lesson) return fail('الحصة غير موجودة.');
  if (lesson.status === 'cancelled') return fail('الحصة ملغاة بالفعل.');
  // G7 (parity audit): the app hides the cancel button for completed
  // lessons — cancelling one would strip its report (CANCELLED_LESSON_REPORT_STRIP),
  // revert its payment to pending and wipe its payments. Never cancel completed.
  if (lesson.status === 'completed') {
    return fail('لا يمكن إلغاء حصة مكتملة — تقريرها وحضورها ودفعها محفوظون.');
  }
  ctx.cancelLesson(lesson.id, payload.notes);
  return { ok: true, message: `تم إلغاء حصة ${lesson.date} الساعة ${lesson.time}.` };
}

/* ------------------------------------------------------------------ */
/* 7. add_student                                                      */
/* ------------------------------------------------------------------ */

const ALL_GRADES: GradeLevel[] = [
  'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6',
  'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12',
  'Klasse 5', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2',
];

/** Mirror AddStudentModal exactly: a WhatsApp username stays `@user`,
 * anything else is normalized to +20… — a raw phone is never stored. */
function normalizeContactForStudent(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (isWhatsAppUsername(trimmed)) return `@${cleanWhatsAppUsername(trimmed)}`;
  return normalizeEgyptianPhone(trimmed);
}

async function execAddStudent(
  payload: TeacherCommandPayloads['add_student'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const name = asNonEmptyString(payload.name);
  if (!name) return fail('اسم الطالب مطلوب.');
  // A1: the app refuses groupless students (AddStudentModal) — so does the command.
  const groupId = asNonEmptyString(payload.groupId);
  if (!groupId) return fail('المجموعة مطلوبة لإضافة الطالب — اختر مجموعة أولاً.');
  const group = findGroup(ctx, groupId);
  if (!group) return fail('المجموعة غير موجودة.');
  // Review20 pass3 core #3: an active student in an archived group vanishes
  // from every active list — refuse like add_lesson/edit_group do.
  if (group.status === 'archived') return fail('لا يمكن إضافة طالب لمجموعة مؤرشفة.');
  // A2: the app blocks saving without the certificate (English) name —
  // without it German certificates fall back to Arabic silently.
  const certificateName = asNonEmptyString(payload.certificateName);
  if (!certificateName) return fail('اسم الطالب بالإنجليزية (للشهادات) مطلوب لإضافة الطالب.');
  // Parent phone is required by the app's own rule for adding a student.
  const parentPhoneRaw = asNonEmptyString(payload.parentPhone);
  if (!parentPhoneRaw) return fail('رقم هاتف ولي الأمر مطلوب لإضافة الطالب.');
  if (!ALL_GRADES.includes(payload.grade)) return fail('الصف الدراسي غير صحيح.');
  if (payload.gender !== undefined && payload.gender !== 'male' && payload.gender !== 'female') {
    return fail('النوع غير صحيح — male أو female فقط.');
  }
  if (
    payload.scheduleRecurrence !== undefined &&
    payload.scheduleRecurrence !== 'weekly' &&
    payload.scheduleRecurrence !== 'biweekly_a' &&
    payload.scheduleRecurrence !== 'biweekly_b'
  ) {
    return fail('تكرار الحصص غير صحيح — weekly أو biweekly_a أو biweekly_b فقط.');
  }
  if (payload.school !== undefined && !isValidStudentSchool(payload.school)) {
    return fail(`اسم المدرسة غير صحيح — نص غير فارغ حتى ${STUDENT_SCHOOL_MAX_CHARS} حرف.`);
  }
  if (payload.curriculumType !== undefined && !isValidStudentCurriculumType(payload.curriculumType)) {
    return fail(`نوع المنهج غير صحيح — نص غير فارغ حتى ${STUDENT_CURRICULUM_TYPE_MAX_CHARS} حرف.`);
  }
  const duplicate = ctx.students.find(
    (s) => !s.deleted && (s.name || '').trim().toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) return fail(`يوجد طالب بنفس الاسم بالفعل (${duplicate.name}).`);
  // A3: normalize exactly like AddStudentModal — a value that normalizes
  // to nothing is not a phone at all, so refuse it honestly.
  const parentPhone = normalizeContactForStudent(parentPhoneRaw);
  if (!parentPhone) return fail('رقم هاتف ولي الأمر غير صحيح.');
  let studentPhone = '';
  const rawStudentPhone = asNonEmptyString(payload.phone);
  if (rawStudentPhone) {
    studentPhone = normalizeContactForStudent(rawStudentPhone);
    if (!studentPhone) return fail('رقم هاتف الطالب غير صحيح.');
  }
  // Pass8 #3: inherit/align recurrence to the group — an explicit
  // opposite biweekly label strands the student invisible in every
  // lesson, an omitted label left a weekly student in a biweekly
  // group. Core addStudent aligns too; doing it here lets the
  // result message name the alignment honestly.
  const recurrenceAlignment = alignStudentRecurrenceForGroup(
    payload.scheduleRecurrence,
    group.scheduleRecurrence
  );
  const created = ctx.addStudent({
    name,
    certificateName,
    grade: payload.grade,
    groupId,
    // A4: the app tolerates/defaults these — pass them through when given.
    // parentName has no MCP derivation (the modal derives it from the
    // relation, which the command lacks), so it defaults to ''.
    parentName: (payload.parentName || '').trim(),
    parentPhone,
    studentPhone,
    ...(studentPhone ? { phone: studentPhone } : {}),
    ...(payload.gender ? { gender: payload.gender } : {}),
    scheduleRecurrence: recurrenceAlignment.recurrence,
    ...(payload.notes ? { notes: payload.notes.trim() } : {}),
    ...(payload.school ? { school: payload.school.trim() } : {}),
    ...(payload.curriculumType ? { curriculumType: payload.curriculumType.trim() } : {}),
  } as Omit<StudentWithSchool, 'id' | 'documents' | 'joinedDate'>);
  const alignNote = recurrenceAlignment.aligned
    ? ` تم ضبط نظام حضوره ليتوافق مع نظام مجموعة ${group.name} حتى يظهر في حصصها وتقاريرها. Attendance rhythm aligned to ${group.name}. Teilnahme-Rhythmus an ${group.name} angepasst.`
    : '';
  return { ok: true, message: `تمت إضافة الطالب ${name} إلى مجموعة ${group.name} (معرّف ${created.id}).${alignNote}` };
}

/* ------------------------------------------------------------------ */
/* Dispatch-queue helpers (QUEUE ONLY — never send)                    */
/* ------------------------------------------------------------------ */

async function resolveQueueServices(ctx: TeacherCommandContext): Promise<{
  buildQueueMessageForStudent: NonNullable<TeacherCommandServiceOverrides['buildQueueMessageForStudent']>;
  buildPaymentReminderMessage: NonNullable<TeacherCommandServiceOverrides['buildPaymentReminderMessage']>;
  enqueuePendingDispatchMessage: NonNullable<TeacherCommandServiceOverrides['enqueuePendingDispatchMessage']>;
  getPendingDispatchMessages: NonNullable<TeacherCommandServiceOverrides['getPendingDispatchMessages']>;
  isPaymentReminderSent: NonNullable<TeacherCommandServiceOverrides['isPaymentReminderSent']>;
  isStudentReportDispatched: NonNullable<TeacherCommandServiceOverrides['isStudentReportDispatched']>;
  clearPendingDispatchMessage: NonNullable<TeacherCommandServiceOverrides['clearPendingDispatchMessage']>;
  resolveDispatchQueueStudentIds: typeof import('../utils/whatsappQueueUtils').resolveDispatchQueueStudentIds;
}> {
  const overrides = getOverrides(ctx);
  const mod = await import('../utils/whatsappQueueUtils');
  return {
    buildQueueMessageForStudent: overrides.buildQueueMessageForStudent ?? (mod.buildQueueMessageForStudent as never),
    buildPaymentReminderMessage: overrides.buildPaymentReminderMessage ?? (mod.buildPaymentReminderMessage as never),
    enqueuePendingDispatchMessage:
      overrides.enqueuePendingDispatchMessage ?? mod.enqueuePendingDispatchMessage,
    getPendingDispatchMessages: overrides.getPendingDispatchMessages ?? mod.getPendingDispatchMessages,
    isPaymentReminderSent: overrides.isPaymentReminderSent ?? mod.isPaymentReminderSent,
    isStudentReportDispatched: overrides.isStudentReportDispatched ?? mod.isStudentReportDispatched,
    clearPendingDispatchMessage: overrides.clearPendingDispatchMessage ?? mod.clearPendingDispatchMessage,
    resolveDispatchQueueStudentIds: mod.resolveDispatchQueueStudentIds,
  };
}

/* ------------------------------------------------------------------ */
/* 8. prepare_parent_reports (QUEUE ONLY)                              */
/* ------------------------------------------------------------------ */

async function execPrepareParentReports(
  payload: TeacherCommandPayloads['prepare_parent_reports'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const dateStr = payload.date && isValidDateStr(payload.date) ? payload.date : todayLocalDateStr();
  if (payload.groupId && !findGroup(ctx, payload.groupId)) return fail('المجموعة غير موجودة.');
  const lessons = ctx.lessons.filter(
    (l) =>
      !l.deleted &&
      l.date === dateStr &&
      l.status !== 'cancelled' &&
      (!payload.groupId || l.groupId === payload.groupId),
  );
  if (lessons.length === 0) return fail(`لا توجد حصص في ${dateStr} لتجهيز تقاريرها.`);
  const {
    buildQueueMessageForStudent,
    enqueuePendingDispatchMessage,
    getPendingDispatchMessages,
    isStudentReportDispatched,
    resolveDispatchQueueStudentIds,
  } = await resolveQueueServices(ctx);
  const profile = getTeacherProfile(ctx);
  // G1-B — the same resolution chain as WhatsAppDispatchQueueModal: the
  // lesson's own linked online homework (title + share link) and the
  // previous lesson's per-student online result lines. The old executor
  // passed none of them, so MCP reports had no homework link and no
  // previous results. (meetingLink is NOT passed for reports — the app
  // itself only passes it for the reminder template.)
  const hwServices = await resolveHomeworkServices(ctx);
  const assignments = hwServices.getLocalAssignments();
  const submissions = hwServices.getLocalSubmissions();
  const linkUtils = await import('../utils/lessonHomeworkLinkUtils');
  // G1-A — dedup against the pending outbox: re-running the command (or
  // running it after some reports were sent) used to re-queue the same
  // reports, so the same report could be sent twice.
  const pending = getPendingDispatchMessages();
  const alreadyQueued = (studentId: string, lessonId: string) =>
    pending.some(
      (e) =>
        e.kind === 'parent_report' &&
        e.studentId === studentId &&
        e.lessonId === lessonId &&
        e.dateStr === dateStr &&
        e.status === 'pending',
    );
  // Review20 calendar #8: pending-only dedup re-queued a report after
  // it was SENT and confirmed (confirming clears the pending entry).
  // The dispatched record is the sent truth: a parent-target (or
  // legacy untargeted) dispatched record for this lesson means the
  // parent already got it. A student-target send does not count —
  // the parent report is still owed.
  const alreadySent = (studentId: string, lesson: Lesson) => {
    try {
      const rec = isStudentReportDispatched(studentId, { lessonId: lesson.id, dateStr });
      if (rec.isSent) {
        if (!rec.target || rec.target === 'parent' || rec.target === 'group') return true;
        // Review20 pass2 #6: the latest record is a STUDENT-target
        // send. The lesson's whatsAppDispatchedStudents map carries no
        // target and is written for student sends too, so it must not
        // block the parent report. Only an actual parent/group-scoped
        // record (e.g. queue progress from an earlier parent send
        // that the student send overwrote in the shared stores) counts.
        for (const target of ['parent', 'group'] as const) {
          const scoped = isStudentReportDispatched(studentId, {
            lessonId: lesson.id,
            dateStr,
            target,
          });
          if (scoped.isSent && (!scoped.target || scoped.target === target)) return true;
        }
        return false;
      }
    } catch {
      return false;
    }
    // No dispatch record at all: the lesson map is the legacy truth
    // (parent/group sends from before target records existed).
    return Boolean(lesson.whatsAppDispatchedStudents?.[studentId]);
  };
  // M3 (2026-12-06): NO seenStudents gate — a student with two lessons
  // on the same day gets a report for EACH lesson. The per-(student,
  // lesson) alreadyQueued dedup above is the only dedup, so re-running
  // the command still never re-queues the same report.
  let queued = 0;
  let skippedDuplicates = 0;
  let skippedSent = 0;
  // G1-C — completed lessons with no report (or an empty one: no
  // explanation, no homework, no scores, no linked online homework)
  // would queue an EMPTY parent report. Skip them and say so.
  // Scheduled lessons are NOT skipped: their report is legitimately not
  // written yet, and the queued entry is the draft the teacher completes
  // in the app before sending.
  let skippedEmpty = 0;
  // G1-D — students with no parent phone can never receive the report.
  const noPhoneNames = new Set<string>();
  let persistFailed = 0;
  const lessonReportHasContent = (lesson: Lesson): boolean => {
    const r = lesson.report as unknown as Record<string, unknown> | undefined;
    if (!r || typeof r !== 'object') return false;
    const textFields = [
      'arabicTopicsExplained',
      'homeworkDescription',
      'arabicHomeworkRequired',
      'homeworkTitle',
      'teacherNotes',
      'onlineHomeworkTitle',
    ];
    if (textFields.some((f) => typeof r[f] === 'string' && (r[f] as string).trim())) return true;
    if (typeof r.onlineHomeworkAssignmentId === 'string' && r.onlineHomeworkAssignmentId.trim()) return true;
    for (const f of ['studentPerformance', 'studentNotes'] as const) {
      const v = r[f] as Record<string, unknown> | undefined;
      if (v && typeof v === 'object' && Object.keys(v).length > 0) return true;
    }
    if (typeof r.quizScore === 'number' || typeof r.examScore === 'number' || typeof r.participationScore === 'number') {
      return true;
    }
    return false;
  };
  for (const lesson of lessons) {
    if (lesson.status === 'completed' && !lessonReportHasContent(lesson)) {
      skippedEmpty++;
      continue;
    }
    const group = findGroup(ctx, lesson.groupId);
    // Review20 calendar #8: archived students never get a prepared
    // report (archived = does not exist), and a 1:1 lesson carries
    // studentId with no groupId — its student is that one student,
    // not "everyone whose groupId is empty".
    // calendar #6: lesson-day membership snapshot, exactly like the
    // dispatch queue modal — a later joiner must not get yesterday's
    // report and a student who moved groups must not vanish.
    const snapshotIds = [
      ...Object.keys(lesson.report?.studentAttendance || {}),
      ...Object.keys((lesson as any).attendance || {}),
    ];
    const currentMemberIds = ctx.students
      .filter((s) => !s.deleted && s.status !== 'archived' && !!lesson.groupId && s.groupId === lesson.groupId)
      .map((s) => s.id);
    const memberIds = new Set(resolveDispatchQueueStudentIds(snapshotIds, currentMemberIds));
    const students = lesson.studentId
      ? ctx.students.filter(
          (s) => !s.deleted && s.status !== 'archived' && s.id === lesson.studentId,
        )
      : ctx.students.filter(
          (s) => !s.deleted && s.status !== 'archived' && memberIds.has(s.id),
        );
    for (const student of students) {
      if (!(student.parentPhone || '').trim()) noPhoneNames.add(student.name);
      if (alreadyQueued(student.id, lesson.id)) {
        skippedDuplicates++;
        continue;
      }
      if (alreadySent(student.id, lesson)) {
        skippedSent++;
        continue;
      }
      const currentHw = linkUtils.resolveLinkedOnlineHomeworkForLesson(lesson, assignments);
      const prevEligibleLesson = linkUtils.findLatestEligiblePreviousLesson(
        { ...lesson, studentId: student.id, studentName: student.name },
        ctx.lessons,
        { requireCompletedOrReported: true },
      );
      const prevHw = prevEligibleLesson?.report?.onlineHomeworkAssignmentId
        ? linkUtils.resolveLinkedOnlineHomeworkForLesson(prevEligibleLesson, assignments)
        : null;
      const prevPersonal =
        prevHw?.assignment && prevHw.status !== 'unauthorized'
          ? linkUtils.resolveStudentPersonalOnlineHomeworkResult(
              prevHw.assignment,
              submissions,
              student,
              prevEligibleLesson,
            )
          : null;
      const previousOnlineResultLines =
        prevPersonal && !prevPersonal.wasAbsent
          ? linkUtils.formatStudentPersonalPreviousHwLines(prevPersonal, 'ar')
          : [];
      const message = buildQueueMessageForStudent(student, lesson, profile, {
        templateType: 'egyptian',
        group,
        onlineHomeworkTitle: currentHw?.title,
        onlineHomeworkShareUrl: currentHw?.isValid ? currentHw.shareUrl : null,
        previousOnlineResultLines,
      });
      const enqueued = enqueuePendingDispatchMessage({
        kind: 'parent_report',
        studentId: student.id,
        studentName: student.name,
        groupId: lesson.groupId,
        groupName: group?.name,
        lessonId: lesson.id,
        dateStr,
        message,
      });
      // Review20 pass2 #5: count only what actually queued — a
      // dismissed (already-sent) entry must not inflate the report.
      // calendar #2: a persist failure is neither queued nor sent.
      if (enqueued?.status === 'pending') queued++;
      else if ((enqueued as any)?.persistFailed) persistFailed++;
      else skippedSent++;
    }
  }
  const skippedEmptyNote =
    skippedEmpty > 0
      ? ` تم تخطي ${skippedEmpty} حصة مكتملة بلا تقرير (لا شرح ولا واجب) — لن تُرسل تقارير فارغة.`
      : '';
  const noPhoneNote =
    noPhoneNames.size > 0
      ? ` تنبيه: ${noPhoneNames.size} ${noPhoneNames.size === 1 ? 'طالب' : 'طلاب'} بلا رقم ولي أمر (${[...noPhoneNames].join('، ')}) — لن يصلهم التقرير.`
      : '';
  const skippedSentNote =
    skippedSent > 0 ? ` تم تخطي ${skippedSent} تقريراً أُرسل لولي الأمر بالفعل.` : '';
  if (persistFailed > 0 && queued === 0) {
    return fail(
      `تعذّر حفظ ${persistFailed} تقريراً في طابور الإرسال (مساحة التخزين المحلية ممتلئة على الأرجح) — لم يُجهَّز شيء. حرّر مساحة ثم أعد المحاولة.`,
    );
  }
  const persistFailedNote =
    persistFailed > 0
      ? ` تنبيه: تعذّر حفظ ${persistFailed} تقريراً في الطابور (التخزين المحلي ممتلئ على الأرجح) — أعد المحاولة بعد تحرير مساحة.`
      : '';
  if (queued === 0 && skippedDuplicates === 0 && skippedEmpty === 0 && skippedSent === 0) return fail(`لا يوجد طلبة في حصص ${dateStr} لتجهيز تقاريرهم.`);
  if (queued === 0 && skippedDuplicates === 0 && skippedSent === 0) {
    return {
      ok: true,
      message: `كل حصص ${dateStr} المكتملة بلا تقرير (${skippedEmpty} ${skippedEmpty === 1 ? 'حصة' : 'حصص'}) — لم يُجهَّز شيء، ولن تُرسل تقارير فارغة.${noPhoneNote}`,
    };
  }
  if (queued === 0) {
    return {
      ok: true,
      message: `كل تقارير ${dateStr} ${skippedDuplicates > 0 ? `موجودة في طابور الإرسال بالفعل (${skippedDuplicates} تقريراً)` : 'أُرسلت لأولياء الأمور بالفعل'} — لم يُضف شيء جديد ولم يُرسل شيء.${skippedSentNote}${skippedEmptyNote}${noPhoneNote}`,
    };
  }
  return {
    ok: true,
    message: `تم تجهيز ${queued} تقريراً لأولياء الأمور في طابور الإرسال لتاريخ ${dateStr} — لم يُرسل شيء.${skippedDuplicates > 0 ? ` تم تخطي ${skippedDuplicates} تقريراً كانت في الطابور بالفعل.` : ''}${skippedSentNote}${skippedEmptyNote}${noPhoneNote}${persistFailedNote}`,
  };
}

/**
 * MCP8 (G2-C): is the student's cycle complete? The latest completed
 * lesson of the student's group, resolved with the app's own
 * resolveLessonCycleNumber, must be the last session of its cycle
 * (sessionNumber === totalCycleSessions) — the exact condition the
 * one-tap certificate suggestion fires on. Returns { ok: true } only
 * then; every other outcome carries the honest Arabic refusal.
 */
async function checkStudentCycleComplete(
  ctx: TeacherCommandContext,
  student: Student,
  group: Group | undefined,
): Promise<{ ok: boolean; message: string }> {
  if (!group) {
    return { ok: false, message: `الطالب ${student.name} ليس في مجموعة — لا توجد دورة مكتملة لمنح شهادة عنها.` };
  }
  const allLessons = ctx.getFullLessonsSnapshot?.() ?? ctx.lessons ?? [];
  const completed = allLessons
    .filter((l) => !l.deleted && l.status === 'completed' && l.groupId === group.id)
    .sort((a, b) =>
      a.date !== b.date
        ? (a.date < b.date ? 1 : -1)
        : a.time !== b.time
          ? (a.time < b.time ? 1 : -1)
          : 0,
    );
  if (completed.length === 0) {
    return { ok: false, message: `الطالب ${student.name} لم يكمل أي حصة بعد — الشهادة تُمنح عند إكمال دورة.` };
  }
  const resolve = await resolveCycleNumber(ctx);
  const res = resolve(completed[0], allLessons, { group, student, students: ctx.students });
  if (res.isPerLesson) {
    return { ok: false, message: `مجموعة ${group.name} بالحصة وليست بدورة — الشهادة تُمنح عند إكمال دورة.` };
  }
  // UNIFIED numbering (2026-12-11): the certificate decision uses the STORED
  // session number of the last completed lesson, same as every other screen.
  const storedLast = typeof completed[0].sessionNumber === 'number' && completed[0].sessionNumber >= 1
    ? (((Math.floor(completed[0].sessionNumber) - 1) % res.totalCycleSessions) + res.totalCycleSessions) % res.totalCycleSessions + 1
    : res.sessionNumber;
  if (storedLast !== res.totalCycleSessions) {
    return {
      ok: false,
      message: `دورة الطالب ${student.name} لم تكتمل بعد — آخر حصة مكتملة هي رقم ${storedLast} من ${res.totalCycleSessions}. الشهادة تُمنح عند إكمال الدورة.`,
    };
  }
  return { ok: true, message: '' };
}

/* ------------------------------------------------------------------ */
/* 9. generate_certificate (build the PDF only — NEVER send)           */
/* ------------------------------------------------------------------ */

async function execGenerateCertificate(
  payload: TeacherCommandPayloads['generate_certificate'],
  ctx: TeacherCommandContext,
  commandId?: string,
): Promise<TeacherCommandResult> {
  const student = findStudent(ctx, payload.studentId);
  if (!student) return fail('الطالب غير موجود.');
  const group = findGroup(ctx, student.groupId);
  // G2-B — attendance counts use the SAME shared helper as the app's own
  // certificate flows (countStudentAttendanceForCertificate): a student
  // missing from a lesson's attendance map was not in that lesson (e.g.
  // joined the group later) and is never counted present for it. The old
  // inline formula fell back to the lesson-wide status and then to
  // 'present', which could flip the achievement (e.g. perfect_attendance
  // for a student who was never there).
  const { presentCount, lateCount, absentCount } = countStudentAttendanceForCertificate(
    ctx.lessons,
    student.id,
    student.groupId,
    null,
    null,
  );
  const total = presentCount + lateCount + absentCount;
  const attended = presentCount + lateCount;
  const attendanceRate = total > 0 ? Math.round((attended / total) * 100) : null;
  const level = (group?.level || '').trim();
  const grade = (student.grade || '').trim();
  const courseLevel = level || (CEFR_LEVELS.includes(grade) ? grade : '');
  // Certificate type rule mirrors buildOneTapCertificatePrefill
  // (CreateCertificateModal): 100% -> perfect_attendance,
  // >=90% -> excellent_attendance, else achievement.
  const type =
    attendanceRate === 100
      ? 'perfect_attendance'
      : attendanceRate !== null && attendanceRate >= 90
        ? 'excellent_attendance'
        : 'achievement';
  // MCP8 (G2-D): the app's modal REQUIRES a Latin name for de/en
  // certificates (CreateCertificateModal validation) and defaults to
  // 'de'. The old MCP fallback silently switched to Arabic when no
  // certificateName existed. Now: language defaults to 'de'; a de/en
  // certificate without any Latin name is refused honestly; 'ar'
  // proceeds in Arabic with the student's own name.
  const language = payload.language ?? 'de';
  const latinName = payload.certificateName?.trim() || student.certificateName?.trim() || '';
  if (language !== 'ar' && !latinName) {
    return fail(
      'الشهادة بالألمانية أو الإنجليزية تحتاج اسماً باللاتينية — أرسل certificateName (مثال: Ali Ahmed) أو اختر اللغة العربية (language: "ar").',
    );
  }
  const recipientName = language === 'ar' ? student.name : latinName;
  // F11 (fourth pass, M2 double-execution guard): the cycle gate does
  // NOT consume the cycle, so a re-approval used to mint a second
  // certificate for the same student/cycle. Mirror
  // create_learning_set/create_set — stamp the command id on the saved
  // record and, on a re-run of the SAME command, reuse the stamped
  // record (re-export its PDF) instead of saving a duplicate.
  const priorCert =
    commandId !== undefined
      ? getCertificates(ctx).find((c) => (c as CertificateRecord).createdByCommandId === commandId)
      : undefined;
  const cert: Omit<CertificateRecord, 'id' | 'createdAt'> & { createdByCommandId?: string } = {
    studentId: student.id,
    studentName: student.name,
    recipientName,
    certificateType: type,
    type,
    language,
    template: 'classic',
    templateId: 'classic',
    title: courseLevel ? `Deutschkurs ${courseLevel}` : 'شهادة تقدير',
    description: `شهادة تقدير للطالب ${student.name}`,
    issueDate: todayLocalDateStr(),
    groupId: group?.id,
    groupName: group?.name,
    courseOrLevelTitle: courseLevel ? `Deutschkurs ${courseLevel}` : undefined,
    gradeOrScore: attendanceRate !== null ? `${attendanceRate}% (${attended}/${total})` : undefined,
    level: courseLevel || undefined,
    ...(commandId ? { createdByCommandId: commandId } : {}),
  };

  // G2-A — save FIRST, then export the PDF from the saved record, exactly
  // like CreateCertificateModal.handleSave -> handleExportPDF. Before this
  // fix the PDF was built from an unsaved object and the certificate never
  // existed in the app's records.
  if (!ctx.addCertificate) {
    return fail('تعذّر حفظ الشهادة — حفظ الشهادات غير متاح في هذا الإصدار من التطبيق.');
  }
  // MCP8 (G2-C): the cycle-completion gate — the same check the app's
  // one-tap certificate suggestion gates on (LessonControlModal: the
  // suggestion fires only when the lesson being saved completes the
  // cycle, currentSessionNumber === cycleTotalSessions). For MCP there
  // is no lesson being saved, so the student's latest completed lesson
  // in the group must be the last session of its cycle. Per-lesson
  // groups have no cycle and never qualify.
  const cycleGate = await checkStudentCycleComplete(ctx, student, group);
  if (!cycleGate.ok) return fail(cycleGate.message);
  // MCP8 (G2-D): the app's modal also persists a changed Latin name on
  // the student (CreateCertificateModal) — do the same for a name the
  // AI supplied, so the next certificate does not need it again.
  const suppliedName = (payload.certificateName || '').trim();
  if (suppliedName && suppliedName !== (student.certificateName || '').trim() && ctx.updateStudent) {
    ctx.updateStudent(student.id, { certificateName: suppliedName });
  }
  // F11 (M2): a re-run of the same command reuses the certificate it
  // already saved — the PDF is re-exported from the saved record, no
  // second record is minted. The cycle gate above already passed again
  // (the certificate does not consume the cycle), so reuse is safe here.
  const saved = priorCert ?? ctx.addCertificate(cert);
  const overrides = getOverrides(ctx);
  let downloadCertificatePDF = overrides.downloadCertificatePDF;
  if (!downloadCertificatePDF) {
    const mod = await import('../utils/certificateExportUtils');
    downloadCertificatePDF = mod.downloadCertificatePDF;
  }
  let res: { success: boolean; path?: string };
  try {
    res = await downloadCertificatePDF(saved);
  } catch (err) {
    return fail(`تم حفظ الشهادة في سجل الشهادات، لكن تعذّر إنشاء ملف PDF: ${err instanceof Error ? err.message : 'خطأ غير معروف'} — يمكن تصديره من التطبيق.`);
  }
  if (!res.success) return fail('تم حفظ الشهادة في سجل الشهادات، لكن تعذّر إنشاء ملف PDF — يمكن تصديره من التطبيق.');
  return { ok: true, message: `تم إنشاء شهادة PDF للطالب ${student.name} وحُفظت في سجل الشهادات — لم تُرسل لأحد.${priorCert ? ' (أُعيد استخدام الشهادة المحفوظة من التنفيذ السابق — لم تُنشأ شهادة مكررة.)' : ''}` };
}

/* ------------------------------------------------------------------ */
/* 10. move_student_to_group                                           */
/* ------------------------------------------------------------------ */

async function execMoveStudentToGroup(
  payload: TeacherCommandPayloads['move_student_to_group'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const student = findStudent(ctx, payload.studentId);
  if (!student) return fail('الطالب غير موجود.');
  // M2: an archived student must never be moved.
  if (student.status === 'archived') return fail(`الطالب ${student.name} مؤرشف — لا يمكن نقله لمجموعة أخرى.`);
  const group = findGroup(ctx, payload.toGroupId);
  if (!group) return fail('المجموعة المستهدفة غير موجودة.');
  // Review20 pass3 core #3: archived target group (student guard above is not enough).
  if (group.status === 'archived') return fail('لا يمكن نقل الطالب لمجموعة مؤرشفة.');
  if (student.groupId === group.id) return fail(`الطالب ${student.name} في مجموعة ${group.name} بالفعل.`);
  // Review20 pass7 core #2: buildMovedStudentRecord aligns an
  // opposite-parity/weekly label to the target biweekly group so the
  // student stays visible in its rosters/reports — name the change
  // instead of silently rewriting the attendance rhythm.
  const { aligned, recurrence } = alignStudentRecurrenceForGroup(student.scheduleRecurrence, group.scheduleRecurrence);
  // P2-3: moveStudent refuses a duplicate name in the target group.
  if (ctx.moveStudent(student.id, group.id) === false) {
    return fail(`لم يتم نقل الطالب ${student.name} — يوجد طالب آخر بنفس الاسم في مجموعة ${group.name}.`);
  }
  const alignNote = aligned
    ? ` تم ضبط نظام حضوره إلى ${recurrence === 'biweekly_a' ? 'أسبوع وأسبوع (أ)' : 'أسبوع وأسبوع (ب)'} ليتوافق مع المجموعة الجديدة حتى يظهر في حصصها وتقاريرها.`
    : '';
  return { ok: true, message: `تم نقل الطالب ${student.name} إلى مجموعة ${group.name}.${alignNote}` };
}

/* ------------------------------------------------------------------ */
/* 12. extend_homework_deadline                                        */
/* ------------------------------------------------------------------ */

async function execExtendHomeworkDeadline(
  payload: TeacherCommandPayloads['extend_homework_deadline'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  // DISABLED (item 4): the tool is removed from the MCP server list, and
  // any stale queued doc for it must refuse here too — deadline = 00:00
  // closes the homework on its due day while reporting success, and a
  // closed homework cannot be reopened.
  return fail('أمر مدّ ميعاد الواجب موقوف مؤقتاً — كان يمكن أن يُغلق الواجب في يوم ميعاده مع إظهار نجاح. لم يُنفَّذ أي شيء.');
}

/* ------------------------------------------------------------------ */
/* 14. regenerate_portal_link (NEVER return the token value)           */
/* ------------------------------------------------------------------ */

/**
 * G10a — duplicate-run window for regenerate_portal_link: when the
 * listener re-executes a still-pending command after a failed status
 * write-back, the first run has already minted a fresh token. A token
 * minted inside this window is almost certainly that first run, not a
 * deliberate second regeneration — reuse it instead of minting a second
 * token and killing the link the parent may already hold. Residual: a
 * re-run after the window still mints a second token (the token doc
 * records no command id, so the two runs cannot be told apart later),
 * and a deliberate regeneration within the window of a freshly minted
 * token is treated as a duplicate and skipped.
 */
const REGENERATE_FRESH_TOKEN_WINDOW_MS = 15 * 60 * 1000;

/** G3-B — every regenerate result must carry this: the new link only
 * reaches the parent when Abdo sends it (the tool never returns it). */
const SEND_NEW_PORTAL_LINK_NOTE = 'أرسل الرابط الجديد لولي الأمر — الرابط القديم توقف.';

type PortalTokenFamily =
  | { token: string; studentIds: string[]; createdAt: string | null; revoked: boolean }
  | null
  | 'lookup-failed';

/**
 * MCP8 portal (G3-A): the student's CURRENT portal token family, from
 * the local map first (one doc read by token) and, when the map has no
 * token, from the teacher's server token list. Returns the token's
 * family (studentIds from the doc), its createdAt and revoked flag — or
 * null when the student has no token at all. 'lookup-failed' means the
 * server list could not be read, so the caller must refuse honestly
 * instead of revoking blindly (regenerate would revoke every active
 * server token for the student, family token included).
 */
async function readPortalTokenFamily(
  ctx: TeacherCommandContext,
  studentId: string,
): Promise<PortalTokenFamily> {
  const overrides = getOverrides(ctx);
  // Local token (override or the app's own local map).
  let localToken: string | null = null;
  try {
    const getToken =
      overrides.getLocalParentPortalToken ??
      (await import('../shared/parentPortalService')).getLocalParentPortalToken;
    localToken = getToken(studentId);
  } catch {
    localToken = null;
  }
  if (localToken) {
    // (i) Siblings sharing the SAME token in the local map are family
    // even when the server doc cannot be read (offline): the map is
    // written per student, so a shared value means a merged token.
    try {
      const listMap =
        overrides.listLocalParentPortalTokens ??
        (await import('../shared/parentPortalService')).listLocalParentPortalTokens;
      const map = listMap();
      const shared = Object.entries(map)
        .filter(([id, token]) => id !== studentId && token === localToken)
        .map(([id]) => id);
      if (shared.length > 0) {
        return { token: localToken, studentIds: [studentId, ...shared], createdAt: null, revoked: false };
      }
    } catch {
      // Fall through to the doc read below.
    }
    // (ii) The token doc is the source of truth (studentIds array).
    try {
      const getDoc =
        overrides.getParentPortalTokenDoc ??
        (await import('../shared/parentPortalService')).getParentPortalTokenDoc;
      const doc = await getDoc(localToken);
      if (doc) {
        return {
          token: localToken,
          studentIds: getFamilyStudentIds(doc),
          createdAt: typeof doc.createdAt === 'string' ? doc.createdAt : null,
          revoked: doc.revoked === true,
        };
      }
    } catch {
      // Doc unreadable (offline): the local map above already said solo.
    }
    return { token: localToken, studentIds: [studentId], createdAt: null, revoked: false };
  }
  // No local token: the server list is the only source of truth.
  let ownerUid: string | null = null;
  try {
    const getUid =
      overrides.getCurrentHomeworkOwnerUid ??
      (await import('../shared/firebaseCloudSync')).getCurrentHomeworkOwnerUid;
    ownerUid = getUid();
  } catch {
    ownerUid = null;
  }
  if (!ownerUid) return 'lookup-failed';
  let docs: ParentPortalTokenDoc[];
  try {
    const list =
      overrides.listParentPortalTokens ??
      (await import('../shared/parentPortalService')).listParentPortalTokens;
    docs = await list(ownerUid);
  } catch {
    return 'lookup-failed';
  }
  const active = (docs || []).filter(
    (d) => d && d.revoked !== true && getFamilyStudentIds(d).includes(studentId),
  );
  if (active.length === 0) return null;
  const newest = [...active].sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
  )[0];
  return {
    token: newest.token,
    studentIds: getFamilyStudentIds(newest),
    createdAt: typeof newest.createdAt === 'string' ? newest.createdAt : null,
    revoked: false,
  };
}

async function execRegeneratePortalLink(
  payload: TeacherCommandPayloads['regenerate_portal_link'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const student = findStudent(ctx, payload.studentId);
  if (!student) return fail('الطالب غير موجود.');
  // Review20 P2-2: archived = link revoked + snapshot deleted. Never
  // mint a fresh live token for an archived student (the republish
  // sweep re-revoking it later is racy and may never run).
  if (student.status === 'archived') {
    return fail(`الطالب ${student.name} مؤرشف — رابط البوابة ملغى ولا يمكن تجديده. فك أرشفته الأول لو رجع.`);
  }
  // G3-A — family-shared token: regenerating here would revoke the ONE
  // token the siblings share and strand them on a dead link. Refuse
  // honestly; the in-app family flow regenerates it correctly.
  const family = await readPortalTokenFamily(ctx, student.id);
  if (family === 'lookup-failed') {
    return fail(
      `تعذّر التحقق من نوع رابط البورتال للطالب ${student.name} — تحقق من الاتصال وحاول مرة أخرى. لم يتم تجديد أي رابط.`,
    );
  }
  if (family && family.studentIds.length > 1) {
    const siblings = family.studentIds
      .filter((id) => id !== student.id)
      .map((id) => findStudent(ctx, id)?.name || id);
    return fail(
      `رابط البورتال الخاص بالطالب ${student.name} رابط عائلي مشترك مع ${siblings.join('، ')} — تجديده من هنا سيوقف الرابط عن الإخوات. جدّد الرابط العائلي من صفحة إدارة البورتال في التطبيق.`,
    );
  }
  // G10a — the first run of this very command already minted a fresh
  // token (the status write-back failed, so the command stayed pending):
  // reuse it instead of minting a second one.
  if (family && family.createdAt && !family.revoked) {
    const ageMs = Date.now() - Date.parse(family.createdAt);
    if (!Number.isNaN(ageMs) && ageMs >= 0 && ageMs < REGENERATE_FRESH_TOKEN_WINDOW_MS) {
      return {
        ok: true,
        message: `الرابط الخاص ببورتال الطالب ${student.name} تم تجديده منذ لحظات — لم يُنشأ رابط جديد. ${SEND_NEW_PORTAL_LINK_NOTE}`,
      };
    }
  }
  const overrides = getOverrides(ctx);
  let regen = overrides.regenerateParentPortalToken;
  if (!regen) {
    const mod = await import('../shared/parentPortalService');
    regen = mod.regenerateParentPortalToken;
  }
  // The new token is intentionally discarded — the result must never
  // contain it; the teacher opens the portal link from the app.
  await regen(student.id);
  return { ok: true, message: `تم تجديد الرابط الخاص ببورتال الطالب ${student.name}. ${SEND_NEW_PORTAL_LINK_NOTE}` };
}

/* ------------------------------------------------------------------ */
/* 15. send_payment_reminder (QUEUE ONLY)                              */
/* ------------------------------------------------------------------ */

async function execSendPaymentReminder(
  payload: TeacherCommandPayloads['send_payment_reminder'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const student = findStudent(ctx, payload.studentId);
  if (!student) return fail('الطالب غير موجود.');
  const overrides = getOverrides(ctx);
  let getDue: NonNullable<TeacherCommandServiceOverrides['getDuePaymentReminders']>;
  if (overrides.getDuePaymentReminders) {
    getDue = overrides.getDuePaymentReminders;
  } else {
    const mod = await import('../utils/paymentUtils');
    getDue = mod.getDuePaymentReminders;
  }
  const today = todayLocalDateStr();
  // S2 — ALL due cycles for this student, not just the first: the old code
  // took cycles.find and silently dropped the rest.
  const cycles = getDue(ctx.students, ctx.groups, ctx.lessons, ctx.payments).filter(
    (c) => c.studentId === student.id && c.amountDue > 0,
  );
  if (cycles.length === 0) return fail(`لا يوجد مبلغ مستحق على الطالب ${student.name} حالياً.`);
  const {
    buildPaymentReminderMessage,
    enqueuePendingDispatchMessage,
    getPendingDispatchMessages,
    isPaymentReminderSent,
    clearPendingDispatchMessage,
  } = await resolveQueueServices(ctx);
  const profile = getTeacherProfile(ctx);
  const pending = getPendingDispatchMessages();
  let skippedSent = 0;
  // S1 — the FULL cycle + the teacher profile for every unsent cycle.
  const desired: Array<{ cycle: (typeof cycles)[number]; message: string }> = [];
  for (const cycle of cycles) {
    // Already SENT today for this cycle → skip (per-cycle per-day record).
    if (isPaymentReminderSent(cycle.id, today).isSent) {
      skippedSent++;
      continue;
    }
    desired.push({ cycle, message: buildPaymentReminderMessage(cycle, profile) });
  }
  const stalePending = pending.filter(
    (e) =>
      e.kind === 'payment_reminder' &&
      e.studentId === student.id &&
      e.dateStr === today &&
      e.status === 'pending',
  );
  // Identical pending set → skip, not re-queue (S2). Review20 pass2
  // #14: compare as a MULTISET — two cycles with identical message
  // text vs pending [A, B] used to read as "same", leaving stale B
  // sendable and never queueing the second cycle.
  const pendingMessageCounts = new Map<string, number>();
  for (const e of stalePending) {
    pendingMessageCounts.set(e.message, (pendingMessageCounts.get(e.message) || 0) + 1);
  }
  const sameMessages =
    stalePending.length === desired.length &&
    desired.every((d) => {
      const left = pendingMessageCounts.get(d.message) || 0;
      if (left <= 0) return false;
      pendingMessageCounts.set(d.message, left - 1);
      return true;
    });
  if (desired.length === 0) {
    // Everything due was already sent today — but a stale pending
    // reminder (old amount) must stop being sendable instead of
    // surviving behind the early return (pass2 #14).
    let clearedStale = 0;
    for (const entry of stalePending) {
      if (entry.id) {
        clearPendingDispatchMessage(entry.id);
        clearedStale++;
      }
    }
    return fail(
      `تذكير الدفع للطالب ${student.name} موجود بالفعل اليوم${
        skippedSent > 0 ? ' (تم إرساله)' : ' (في طابور الإرسال)'
      } — لم يُضف شيء جديد.${
        clearedStale > 0 ? ` تم إلغاء ${clearedStale} تذكيراً قديماً من الطابور عشان ما يتبعتش بالمبلغ القديم.` : ''
      }`,
    );
  }
  if (sameMessages) {
    return fail(
      `تذكير الدفع للطالب ${student.name} موجود بالفعل اليوم (في طابور الإرسال) — لم يُضف شيء جديد.`,
    );
  }
  // Review20 calendar #16 (executor side): the amount changed since
  // the pending reminder was prepared. The old text must stop being
  // sendable — but calendar #2: queue the fresh set FIRST and clear
  // the stale entries only once every replacement is durably stored.
  // Clearing first meant a full localStorage lost both old and new
  // while the command claimed success.
  const queuedParts: string[] = [];
  const freshIds = new Set<string>();
  let persistFailed = 0;
  for (const { cycle, message } of desired) {
    const enqueued = enqueuePendingDispatchMessage({
      kind: 'payment_reminder',
      studentId: student.id,
      studentName: student.name,
      groupId: cycle.groupId,
      groupName: cycle.groupName,
      dateStr: today,
      message,
    });
    if (enqueued?.status === 'pending') {
      queuedParts.push(`${cycle.amountDue} جنيه`);
      if (enqueued.id) freshIds.add(enqueued.id);
    } else if ((enqueued as any)?.persistFailed) {
      persistFailed++;
    }
  }
  if (queuedParts.length === 0) {
    return fail(
      persistFailed > 0
        ? `تعذّر حفظ تذكير الدفع للطالب ${student.name} في طابور الإرسال (مساحة التخزين المحلية ممتلئة على الأرجح) — التذكير القديم ما زال في الطابور كما هو. حرّر مساحة ثم أعد المحاولة.`
        : `تعذّر تجهيز تذكير الدفع للطالب ${student.name} — لم يُضف شيء إلى طابور الإرسال.`,
    );
  }
  let replacedStale = 0;
  if (persistFailed === 0) {
    for (const entry of stalePending) {
      if (entry.id && !freshIds.has(entry.id)) {
        if (clearPendingDispatchMessage(entry.id)) replacedStale++;
      }
    }
  }
  const skippedNote = skippedSent > 0 ? ` تم تخطي ${skippedSent} تذكيراً مكرراً.` : '';
  const replacedNote =
    replacedStale > 0
      ? ` تم استبدال ${replacedStale} تذكيراً قديماً في الطابور (المبلغ اتغيّر) فمش هيتبعت بالمبلغ القديم.`
      : '';
  return {
    ok: true,
    message: `تم تجهيز تذكير بالدفع للطالب ${student.name} (${queuedParts.join(' + ')}) في طابور الإرسال — لم يُرسل شيء.${replacedNote}${skippedNote}`,
  };
}

/* ------------------------------------------------------------------ */
/* 16. block_date                                                      */
/* ------------------------------------------------------------------ */

async function execBlockDate(
  payload: TeacherCommandPayloads['block_date'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  // DISABLED (MCP8, audit G8/G9): the tool is removed from the MCP server
  // list, and any stale queued doc for it must refuse here too. The app
  // has NO holidays/blocked-dates store, so "record a holiday" was a
  // mass-cancel that recorded nothing (and could cancel an in-progress
  // lesson in every group at once) while reporting success. Do not
  // re-enable until a real holidays store exists.
  return fail('أمر تسجيل يوم الإجازة موقوف مؤقتاً — البرنامج لا يملك سجل إجازات، وكان الأمر يلغي الحصص دون تسجيل اليوم إجازة فعلاً. لم يُنفَّذ أي شيء.');
}

/* ------------------------------------------------------------------ */
/* 17. create_learning_set (+ pure validator)                          */
/* ------------------------------------------------------------------ */

/**
 * v1 kids-safety denylist (case-insensitive, TOKEN-based on de + ar).
 * Deliberately small and strict: clearly adult/vulgar terms only.
 * A body-part word that is also a normal curriculum word (e.g. Brust)
 * is NOT on this list. Expand only with the teacher's approval.
 *
 * Gap 8: the old code did substring matching on the whole text, which
 * blocked legitimate words (الجنسية contains جنس) and missed real vulgar
 * words in inflected/compound forms (ficken contains fick only as a
 * prefix). Matching is now per-token, with a per-entry mode:
 * - German entries match as a token PREFIX (German vulgar stems are
 *   productive: fick- covers ficken, scheiß- covers Scheiße…).
 * - Arabic entries match WHOLE TOKEN, except إباح (إباحية/إباحي are
 *   always porn-related, so it is a prefix). جنس stays whole-token:
 *   الجنسية/جنسية (nationality) must pass, while جنس alone is blocked.
 * Tokens are lower-cased and stripped of a leading definite article
 * (القضيب -> قضيب still hits; الجنسية -> جنسية still passes).
 */
export const LEARNING_SET_DENYLIST: readonly string[] = [
  // German — adult / vulgar
  'sex', 'porno', 'penis', 'vagina', 'arsch', 'scheiße', 'scheisse',
  'fick', 'hure', 'wichs', 'titten',
  // Arabic — adult / vulgar
  'جنس', 'إباح', 'شرموط', 'نيك', 'قضيب', 'مهبل', 'طيز',
];

const DENYLIST_GERMAN_PREFIX: readonly string[] = [
  'sex', 'porno', 'penis', 'vagina', 'arsch', 'scheiße', 'scheisse',
  'fick', 'hure', 'wichs', 'titten',
];
const DENYLIST_ARABIC_WHOLE: readonly string[] = ['جنس', 'شرموط', 'نيك', 'قضيب', 'مهبل', 'طيز'];
const DENYLIST_ARABIC_PREFIX: readonly string[] = ['إباح'];

function denylistTokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((t) => (t.startsWith('ال') && t.length > 2 ? t.slice(2) : t));
}

/** The denylist entry a word hits, or undefined when the word is clean. */
export function findLearningSetDenylistHit(de: string, ar: string): string | undefined {
  return findDenylistHit(de, ar, false);
}

function findDenylistHit(de: string, ar: string, freeText: boolean): string | undefined {
  const tokens = [...denylistTokens(de), ...denylistTokens(ar)];
  for (const tok of tokens) {
    for (const bad of DENYLIST_GERMAN_PREFIX) if (tok.startsWith(bad)) return bad;
    for (const bad of DENYLIST_ARABIC_PREFIX) if (tok.startsWith(bad)) return bad;
    for (const bad of DENYLIST_ARABIC_WHOLE) {
      // Review13 #40: in free text (grammar explanation) جنس means
      // grammatical gender ("حسب جنس الاسم") — a legit curriculum term.
      // It stays blocked as a standalone vocab word, not in sentences.
      if (freeText && bad === 'جنس') continue;
      if (tok === bad) return bad;
    }
  }
  return undefined;
}

/** Review13 #40: denylist over ANY child-facing text (grammar, sentences, titles). */
export function findDenylistHitInText(text: unknown): string | undefined {
  return typeof text === 'string' && text.trim() ? findDenylistHit(text, '', true) : undefined;
}

function denylistReason(hit: string): string {
  return `محتوى غير مناسب للأطفال — تم رفض محتوى يحتوي على «${hit}».`;
}

export type LearningSetValidationResult = { ok: true } | { ok: false; reason: string };

const SCHOOL_GRADES: readonly string[] = [
  'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6',
  'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12',
  'Klasse 5',
];

function mapSetType(input: string): LernstudioSetKind | null {
  if (input === 'vocab') return 'vocab';
  if (input === 'verbs') return 'verb_group';
  if (input === 'grammar') return 'grammar';
  if (input === 'mixed') return 'mixed';
  return null;
}

export function validateLearningSetInput(
  input: TeacherCommandPayloads['create_learning_set'],
): LearningSetValidationResult {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) return { ok: false, reason: 'عنوان السيت مطلوب.' };
  if (title.length > 300) return { ok: false, reason: 'عنوان السيت طويل جداً (الحد الأقصى 300 حرف).' };
  if (!mapSetType(input.type)) {
    return { ok: false, reason: 'نوع السيت غير صحيح — يجب أن يكون vocab أو verbs أو grammar أو mixed.' };
  }
  const level = typeof input.level === 'string' ? input.level.trim() : '';
  if (!level) return { ok: false, reason: 'مستوى السيت مطلوب.' };
  if (level === 'A1' || level === 'A2') {
    // allowed CEFR levels
  } else if (level === 'B1' || level === 'B2' || level === 'C1' || level === 'C2') {
    return { ok: false, reason: 'مستوى B1 أو أعلى مرفوض — البرنامج للأطفال حتى A2 كحد أقصى.' };
  } else if (SCHOOL_GRADES.includes(level)) {
    // allowed school grade
  } else {
    return { ok: false, reason: 'مستوى السيت غير معروف.' };
  }
  // Gap 2/3 — series must normalize to a real series id, and an edition
  // must be a stage of that series (or derivable from the grade).
  let seriesId: string | undefined;
  if (input.series !== undefined) {
    const norm = normalizeLearningSetSeries(input.series);
    if (norm.ok === false) return { ok: false, reason: norm.reason };
    seriesId = norm.series;
  }
  const gradeForEdition = SCHOOL_GRADES.includes(level)
    ? level
    : typeof input.grade === 'string'
      ? input.grade.trim()
      : undefined;
  const editionRes = resolveLearningSetEdition(seriesId, input.edition, gradeForEdition);
  if (editionRes.ok === false) return { ok: false, reason: editionRes.reason };
  // Gap 4 — a grammar set needs grammar content, exactly like the app's
  // own set form (explanation / rule / example / exercise).
  if (input.grammar !== undefined && (typeof input.grammar !== 'object' || input.grammar === null || Array.isArray(input.grammar))) {
    return { ok: false, reason: 'محتوى القواعد غير صحيح.' };
  }
  const hasGrammar = hasLearningSetGrammarContent(input.grammar);
  if (input.type === 'grammar' && !hasGrammar) {
    return { ok: false, reason: 'سيت القواعد يحتاج شرحاً أو تمريناً واحداً على الأقل — مثل التطبيق.' };
  }
  if (!Array.isArray(input.words)) return { ok: false, reason: 'قائمة الكلمات مطلوبة.' };
  if (input.words.length === 0) return { ok: false, reason: 'السيت يحتاج كلمة واحدة على الأقل.' };
  if (input.words.length > 200) {
    return { ok: false, reason: 'عدد الكلمات كبير جداً — الحد الأقصى 200 كلمة للأمر الواحد.' };
  }
  for (const w of input.words) {
    const de = typeof w?.de === 'string' ? w.de.trim() : '';
    if (!de) return { ok: false, reason: 'كل كلمة تحتاج نصاً ألمانياً (de).' };
    const ar = typeof w?.ar === 'string' ? w.ar : '';
    const hit = findLearningSetDenylistHit(de, ar);
    if (hit) return { ok: false, reason: `محتوى غير مناسب للأطفال — تم رفض كلمة تحتوي على «${hit}».` };
  }
  // Review13 #40: title + grammar explanation/exercises/options are
  // child-facing exactly like the words — same denylist.
  const titleHit = findDenylistHitInText(title);
  if (titleHit) return { ok: false, reason: denylistReason(titleHit) };
  const grammar = input.grammar as { explanation?: unknown; exercises?: unknown } | undefined;
  const explanationHit = findDenylistHitInText(grammar?.explanation);
  if (explanationHit) return { ok: false, reason: denylistReason(explanationHit) };
  if (Array.isArray(grammar?.exercises)) {
    for (const ex of grammar.exercises as Array<Record<string, unknown>>) {
      for (const field of [ex?.question, ex?.correctAnswer, ...(Array.isArray(ex?.options) ? ex.options : [])]) {
        const hit = findDenylistHitInText(field);
        if (hit) return { ok: false, reason: denylistReason(hit) };
      }
    }
  }
  return { ok: true };
}

function parseArticle(de: string): { german: string; article?: 'der' | 'die' | 'das' } {
  const m = /^(der|die|das)\s+(.+)$/i.exec(de.trim());
  if (m) return { german: m[2].trim(), article: m[1].toLowerCase() as 'der' | 'die' | 'das' };
  return { german: de.trim() };
}

async function execCreateLearningSet(
  payload: TeacherCommandPayloads['create_learning_set'],
  ctx: TeacherCommandContext,
  commandId?: string,
): Promise<TeacherCommandResult> {
  const validation = validateLearningSetInput(payload);
  if (validation.ok === false) return fail(validation.reason);
  const overrides = getOverrides(ctx);
  const saver = overrides.saveLernstudioSet ?? getAppField<(s: LernstudioSet, o?: { silent?: boolean }) => void>(ctx, 'saveLernstudioSet');
  if (!saver) return fail('تعذر حفظ السيت — مسار حفظ السيتات غير متاح.');
  // Gap 9 — the collision check needs the live set list; without any set
  // source the id cannot be verified, so fail instead of risking a silent
  // overwrite of an existing set.
  const liveSets = getSetsSource(ctx);
  if (!liveSets) return fail('تعذر الوصول للسيتات — لا يمكن التحقق من عدم تصادم معرّف السيت.');
  const hasGrammar = hasLearningSetGrammarContent(payload.grammar);
  // Gap 7 — the kind is DERIVED from the content (verbs with markers,
  // nouns with articles, grammar content), not trusted from the payload.
  const kind = deriveLearningSetKind(payload.type, payload.words, hasGrammar);
  const level = payload.level.trim();
  // LernstudioSet.level is CEFR-only in the type; a school grade lives
  // in `grade`, with level defaulting to A1.
  const cefrLevel = level === 'A1' || level === 'A2' ? level : 'A1';
  const grade = SCHOOL_GRADES.includes(level) ? level : payload.grade?.trim() || undefined;
  // Gap 2/3 — normalized series id + validated/derived edition.
  let seriesId: string | undefined;
  if (payload.series !== undefined) {
    const norm = normalizeLearningSetSeries(payload.series);
    if (norm.ok) seriesId = norm.series;
  }
  const editionRes = resolveLearningSetEdition(seriesId, payload.edition, grade);
  const edition = editionRes.ok ? editionRes.edition : undefined;
  // Gap 9 — the app's own set-id scheme (LernstudioView / AiModal /
  // SetEditorModal: `set_${Date.now()}_${random 5}`), with a collision
  // check against the live sets. A collision regenerates; after 5
  // colliding attempts the command refuses — never overwrites silently.
  // (saveLernstudioSet upserts by id, so a colliding id would replace an
  // existing set.)
  // M2 (double-approve idempotency): when the command id is known, a
  // re-run of the SAME command reuses the set it already created — found
  // via the createdByCommandId stamp — instead of creating a duplicate
  // with identical content. The id itself stays the app's own scheme
  // above (never a derived `set_mcp_…` id: Gap 9 forbids that scheme, and
  // a derived id would overwrite whatever happens to hold it). Without a
  // command id the lookup is skipped.
  let setId: string | undefined;
  if (commandId) {
    const prior = liveSets.find((s) => (s as LernstudioSet).createdByCommandId === commandId);
    if (prior) setId = prior.id;
  }
  if (!setId) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = `set_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      if (!liveSets.some((s) => s.id === candidate)) {
        setId = candidate;
        break;
      }
    }
  }
  if (!setId) return fail('تعذّر إنشاء معرّف جديد غير متصادم للسيت — حاول مرة أخرى.');
  const title = payload.title.trim();
  const items: LernstudioItem[] = (payload.words as CreateLearningSetWord[]).map((w, i) => {
    const { german, article } = parseArticle(w.de);
    const explicit = (w.article || '').trim().toLowerCase();
    const resolvedArticle =
      explicit === 'der' || explicit === 'die' || explicit === 'das' ? explicit : article;
    // Gap 7 — store the derivation markers so the player/homework can
    // use them (conjugation stages need verbId/conjugation; nouns keep
    // their articles for article questions).
    const verbLike = isVerbLikeLearningSetWord(w);
    const nounLike = isNounLikeLearningSetWord(w);
    const conj = w.conjugation && typeof w.conjugation === 'object' ? w.conjugation : undefined;
    const conjComplete =
      conj &&
      ['ich', 'du', 'er_sie_es', 'wir', 'ihr', 'sie_Sie'].every(
        (f) => typeof (conj as Record<string, unknown>)[f] === 'string' && ((conj as Record<string, unknown>)[f] as string).trim(),
      )
        ? {
            ich: (conj.ich as string).trim(),
            du: (conj.du as string).trim(),
            er_sie_es: (conj.er_sie_es as string).trim(),
            wir: (conj.wir as string).trim(),
            ihr: (conj.ihr as string).trim(),
            sie_Sie: (conj.sie_Sie as string).trim(),
          }
        : undefined;
    const verbId = typeof w.verbId === 'string' && w.verbId.trim() ? w.verbId.trim() : undefined;
    return {
      id: `${setId}_it${i + 1}`,
      german,
      arabic: (w.ar || '').trim(),
      ...(resolvedArticle ? { article: resolvedArticle } : {}),
      ...(verbLike ? { wordType: 'verb' as const } : nounLike ? { wordType: 'noun' as const } : {}),
      ...(verbId ? { verbId } : {}),
      ...(conjComplete ? { conjugation: conjComplete } : {}),
    };
  });
  // Gap 4 — store the grammar content through the app's own normalizer
  // (same normalizeGrammarContent the set editor uses), so a grammar set
  // actually carries its explanation/exercises.
  let grammarContent: GrammarContent | undefined;
  if (hasGrammar) {
    const g = payload.grammar as { explanation?: string; exercises?: Array<{ question: string; correctAnswer: string; options?: string[] }> };
    grammarContent = normalizeGrammarContent(
      {
        lessonTitle: title,
        grammarTopic: title,
        explanationAr: (g.explanation || '').trim(),
        rules: [],
        examples: [],
        exercises: (g.exercises || []).filter(
          (ex) => ex && typeof ex.question === 'string' && ex.question.trim() && typeof ex.correctAnswer === 'string' && ex.correctAnswer.trim(),
        ),
        origin: 'teacher_created',
      },
      title,
      title,
      'teacher_created',
    );
  }
  const verbIds = Array.from(new Set(items.map((it) => it.verbId).filter((id): id is string => Boolean(id))));
  const set: LernstudioSet = {
    id: setId,
    title,
    level: cefrLevel,
    topic: title,
    ...(grade ? { grade } : {}),
    ...(seriesId ? { series: seriesId } : {}),
    ...(edition ? { edition } : {}),
    difficulty: 'easy',
    setKind: kind,
    contentOrigin: 'teacher_created',
    items,
    ...(grammarContent ? { grammarContent } : {}),
    ...(verbIds.length > 0 ? { verbIds } : {}),
    ...(items.some((it) => it.article) ? { hasArticles: true } : {}),
    // M2: stamp the command id so a re-run of the same command finds
    // this set and reuses its id instead of creating a duplicate.
    ...(commandId ? { createdByCommandId: commandId } : {}),
    createdAt: new Date().toISOString(),
    updatedAt: Date.now(),
  };
  // saveLernstudioSet persists locally + notifies P2P (lernstudioSets).
  // Sets are NEVER published to Firestore.
  saver(set, { silent: true });
  // Gap 5 — per-word level: the app has no per-word CEFR table; its level
  // data IS the sets (each labelled A1/A2). Words missing from every live
  // A1/A2 set are unverified, not proven above A2 — warn, never reject.
  const coverage = countKnownCurriculumWords(payload.words, liveSets);
  const requestedKind = mapSetType(payload.type)!;
  const KIND_LABELS_AR: Record<string, string> = { vocab: 'مفردات', verb_group: 'أفعال', grammar: 'قواعد', mixed: 'متنوع' };
  const derivedNote =
    kind !== requestedKind ? ` النوع المشتق من المحتوى: ${KIND_LABELS_AR[kind] || kind}.` : '';
  const coverageNote =
    coverage.unknownWords.length > 0
      ? ` تنبيه: ${coverage.unknownWords.length} من ${coverage.total} كلمات غير موجودة في مفردات A1/A2 على الجهاز — راجعها قبل الاعتماد عليها للأطفال.`
      : '';
  return {
    ok: true,
    message: `تم إنشاء السيت التعليمي «${title}» (${items.length} كلمة).${derivedNote}${coverageNote}`,
  };
}

/* ------------------------------------------------------------------ */
/* 17b. Sets CRUD via MCP: create_set / update_set / add_set_words /  */
/*      update_set_word / delete_set_word (W4)                         */
/* ------------------------------------------------------------------ */

/**
 * W4 note on payload shapes: the sibling worker owns the 5 new payload
 * shapes in src/shared/teacherCommands.ts, but they are NOT in this
 * base clone (push-20: only the 21 types exist there). The interfaces
 * below therefore use the brief's field names verbatim; if the sibling's
 * shapes differ at merge, the brief's field names win and the coordinator
 * must re-point these executors. The dispatch cases below cast the new
 * type strings for the same reason — the whitelist lives in the shared
 * contract, not here.
 *
 * Set-source wiring (verified, no listener/App.tsx change needed):
 * App.tsx builds teacherCommandContext with `app: appContextValue`, and
 * the AppContext value carries BOTH `lernstudioSets` (the live array)
 * and `saveLernstudioSet` — so the existing getLernstudioSets(ctx)
 * helper (overrides.getLernstudioSets ?? app.lernstudioSets) already
 * reads sets in production. getSetsSource() below is the same lookup
 * but returns null (instead of []) when NO source exists at all, so the
 * executors can fail honestly instead of reporting a live set missing.
 * saveLernstudioSet upserts by id (AppContext ~1311: find by id, else
 * append) and persists locally + P2P notify; sets are NEVER Firestore.
 */

type SetGradeResolution =
  | { ok: true; level: 'A1' | 'A2'; grade?: string }
  | { ok: false; reason: string };

/** Same grade/level rule as validateLearningSetInput, shared by create/update. */
function resolveSetGradeLevel(raw: unknown): SetGradeResolution {
  const grade = typeof raw === 'string' ? raw.trim() : '';
  if (!grade) return { ok: false, reason: 'مستوى/جريد السيت غير معروف.' };
  if (grade === 'A1' || grade === 'A2') return { ok: true, level: grade };
  if (grade === 'B1' || grade === 'B2' || grade === 'C1' || grade === 'C2') {
    return { ok: false, reason: 'مستوى B1 أو أعلى مرفوض — البرنامج للأطفال حتى A2 كحد أقصى.' };
  }
  if (SCHOOL_GRADES.includes(grade)) return { ok: true, level: 'A1', grade };
  return { ok: false, reason: 'مستوى/جريد السيت غير معروف.' };
}

/**
 * Pure validator for add_set_words input. Intentionally standalone:
 * validateLearningSetInput must NOT be modified, so the small denylist
 * loop is duplicated here (same messages, but over `german`/`arabic`
 * instead of `de`/`ar`).
 */
export function validateSetWordsInput(words: unknown): LearningSetValidationResult {
  if (!Array.isArray(words)) return { ok: false, reason: 'قائمة الكلمات مطلوبة.' };
  if (words.length === 0) return { ok: false, reason: 'لا توجد كلمات للإضافة.' };
  if (words.length > 200) {
    return { ok: false, reason: 'عدد الكلمات كبير جداً — الحد الأقصى 200 كلمة للأمر الواحد.' };
  }
  for (const w of words as Array<Partial<SetWordInput>>) {
    const de = typeof w?.german === 'string' ? w.german.trim() : '';
    if (!de) return { ok: false, reason: 'كل كلمة تحتاج نصاً ألمانياً (german).' };
    const ar = typeof w?.arabic === 'string' ? w.arabic : '';
    const hit = findLearningSetDenylistHit(de, ar) || findDenylistHitInText(w?.sentence);
    if (hit) return { ok: false, reason: `محتوى غير مناسب للأطفال — تم رفض كلمة تحتوي على «${hit}».` };
  }
  return { ok: true };
}

/** Set saver, same fallback chain as execCreateLearningSet. */
function getSetSaver(
  ctx: TeacherCommandContext,
): ((set: LernstudioSet, opts?: { silent?: boolean }) => void) | undefined {
  const overrides = getOverrides(ctx);
  return (
    overrides.saveLernstudioSet ??
    getAppField<(s: LernstudioSet, o?: { silent?: boolean }) => void>(ctx, 'saveLernstudioSet')
  );
}

/**
 * Live set list, or null when NO set source is wired at all (neither the
 * overrides getter nor the app's lernstudioSets array). An empty-but-live
 * list returns [] — only a missing source returns null.
 */
function getSetsSource(ctx: TeacherCommandContext): LernstudioSet[] | null {
  const overrides = getOverrides(ctx);
  if (overrides.getLernstudioSets) return overrides.getLernstudioSets();
  const sets = getAppField<LernstudioSet[]>(ctx, 'lernstudioSets');
  return Array.isArray(sets) ? sets : null;
}

/** Live sets only — deleted/archived sets are treated as missing (never upserted). */
function findLiveSet(sets: LernstudioSet[], id: string): LernstudioSet | undefined {
  if (!id) return undefined;
  return sets.find((s) => s.id === id && !s.deleted && !s.isArchived);
}

/**
 * Next `_itN` number: past the highest existing numeric `_itN` suffix
 * AND past items.length, so an id is never reused after a deletion.
 */
function nextItemNumber(set: LernstudioSet): number {
  let max = set.items.length;
  for (const it of set.items) {
    const m = /_it(\d+)$/.exec(it.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max + 1;
}

/** Normalized German text for dedup: article-stripped, trimmed, lowercased. */
function normalizeSetWordGerman(text: string): string {
  return parseArticle(text || '').german.trim().toLowerCase();
}

/** One SetWordInput -> LernstudioItem (article parse + explicit-article-wins, like create_learning_set). */
function setWordToItem(w: SetWordInput, id: string, commandId?: string): LernstudioItem {
  const { german, article } = parseArticle(w.german);
  const explicit = (w.article || '').trim().toLowerCase();
  const resolvedArticle =
    explicit === 'der' || explicit === 'die' || explicit === 'das' ? explicit : article;
  const sentence = (w.sentence || '').trim();
  const emoji = (w.emoji || '').trim();
  return {
    id,
    german,
    arabic: (w.arabic || '').trim(),
    ...(resolvedArticle ? { article: resolvedArticle } : {}),
    ...(sentence ? { exampleSentenceGerman: sentence } : {}),
    ...(emoji ? { emoji } : {}),
    // N18: stamp the command id on each added item so a re-run of the same
    // command can tell its own words apart from pre-existing ones.
    // (LernstudioItem carries no typed field for it — read via a cast,
    // like the set-level createdByCommandId stamp.)
    ...(commandId ? { createdByCommandId: commandId } : {}),
  } as LernstudioItem;
}

function asTrimmed(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t ? t : null;
}

async function execCreateSet(
  payload: TeacherCommandPayloads['create_set'],
  ctx: TeacherCommandContext,
  commandId?: string,
): Promise<TeacherCommandResult> {
  const title = asTrimmed(payload.name);
  if (!title) return fail('اسم السيت مطلوب.');
  if (title.length > 300) return fail('اسم السيت طويل جداً (الحد الأقصى 300 حرف).');
  const topic = asTrimmed(payload.lesson);
  if (!topic) return fail('موضوع/درس السيت مطلوب.');
  const nameHit = findDenylistHitInText(title) || findDenylistHitInText(topic);
  if (nameHit) return fail(denylistReason(nameHit));
  const resolved = resolveSetGradeLevel(payload.grade);
  if (resolved.ok === false) return fail(resolved.reason);
  const saver = getSetSaver(ctx);
  if (!saver) return fail('تعذر حفظ السيت — مسار حفظ السيتات غير متاح.');
  // M2 (double-approve idempotency): when the command id is known, a
  // re-run of the SAME command reuses the set it already created — found
  // via the createdByCommandId stamp — instead of creating a duplicate.
  // The id stays a fresh random one (same scheme as before); only the
  // re-run reuses an existing id, and only the set this command created.
  const liveSetsForReuse = getSetsSource(ctx);
  let setId: string | undefined;
  if (commandId && liveSetsForReuse) {
    const prior = liveSetsForReuse.find((s) => (s as LernstudioSet).createdByCommandId === commandId);
    if (prior) setId = prior.id;
  }
  if (!setId) {
    // N35: same 5-attempt collision loop as execCreateLearningSet —
    // saveLernstudioSet upserts by id, so a colliding id would silently
    // replace an existing set. When no set source is wired at all
    // (liveSetsForReuse is null) there is nothing to check against, so a
    // single fresh id is minted as before.
    if (liveSetsForReuse) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = `set_mcp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
        if (!liveSetsForReuse.some((s) => s.id === candidate)) {
          setId = candidate;
          break;
        }
      }
    } else {
      setId = `set_mcp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    }
  }
  if (!setId) return fail('تعذّر إنشاء معرّف جديد غير متصادم للسيت — حاول مرة أخرى.');
  const set: LernstudioSet = {
    id: setId,
    title,
    level: resolved.level,
    topic,
    ...(resolved.grade ? { grade: resolved.grade } : {}),
    difficulty: 'easy',
    setKind: 'vocab',
    contentOrigin: 'teacher_created',
    items: [],
    // M2: stamp the command id so a re-run of the same command finds
    // this set and reuses its id instead of creating a duplicate.
    ...(commandId ? { createdByCommandId: commandId } : {}),
    createdAt: new Date().toISOString(),
    updatedAt: Date.now(),
  };
  saver(set, { silent: true });
  return { ok: true, message: `تم إنشاء السيت «${title}» (id: ${setId}).` };
}

async function execUpdateSet(
  payload: TeacherCommandPayloads['update_set'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const sets = getSetsSource(ctx);
  if (!sets) return fail('تعذر الوصول للسيتات — مسار قراءة السيتات غير متاح.');
  const set = findLiveSet(sets, typeof payload.setId === 'string' ? payload.setId : '');
  if (!set) return fail('السيت غير موجود.');
  const next: LernstudioSet = { ...set, items: [...set.items] };
  let changed = false;
  if (payload.name !== undefined) {
    const title = asTrimmed(payload.name);
    if (!title) return fail('اسم السيت مطلوب.');
    if (title.length > 300) return fail('اسم السيت طويل جداً (الحد الأقصى 300 حرف).');
    const hit = findDenylistHitInText(title);
    if (hit) return fail(denylistReason(hit));
    if (title !== set.title) {
      next.title = title;
      changed = true;
    }
  }
  if (payload.grade !== undefined) {
    const resolved = resolveSetGradeLevel(payload.grade);
    if (resolved.ok === false) return fail(resolved.reason);
    if (resolved.level !== set.level) {
      next.level = resolved.level;
      changed = true;
    }
    if ((resolved.grade ?? undefined) !== set.grade) {
      if (resolved.grade) next.grade = resolved.grade;
      else delete next.grade;
      changed = true;
    }
  }
  if (payload.lesson !== undefined) {
    const topic = asTrimmed(payload.lesson);
    if (!topic) return fail('موضوع/درس السيت مطلوب.');
    const hit = findDenylistHitInText(topic);
    if (hit) return fail(denylistReason(hit));
    if (topic !== set.topic) {
      next.topic = topic;
      changed = true;
    }
  }
  if (!changed) {
    return {
      ok: true,
      message: `السيت «${set.title}» كما هو بالفعل (${set.items.length} كلمة) — لا يوجد تغيير.`,
    };
  }
  const saver = getSetSaver(ctx);
  if (!saver) return fail('تعذر حفظ السيت — مسار حفظ السيتات غير متاح.');
  next.updatedAt = Date.now();
  saver(next, { silent: true });
  return { ok: true, message: `تم تعديل السيت «${next.title}» (${next.items.length} كلمة).` };
}

async function execAddSetWords(
  payload: TeacherCommandPayloads['add_set_words'],
  ctx: TeacherCommandContext,
  commandId?: string,
): Promise<TeacherCommandResult> {
  const sets = getSetsSource(ctx);
  if (!sets) return fail('تعذر الوصول للسيتات — مسار قراءة السيتات غير متاح.');
  const set = findLiveSet(sets, typeof payload.setId === 'string' ? payload.setId : '');
  if (!set) return fail('السيت غير موجود.');
  const validation = validateSetWordsInput(payload.words);
  if (validation.ok === false) return fail(validation.reason);
  const saver = getSetSaver(ctx);
  if (!saver) return fail('تعذر حفظ السيت — مسار حفظ السيتات غير متاح.');
  // N18 (double-execution idempotency): a re-run of the SAME command must
  // never append the same words again. Two guards, either sufficient alone:
  // (a) words this command already added (createdByCommandId stamp) are
  // skipped; (b) a word whose normalized German text already exists in the
  // set is skipped — so even a stamp lost in transit cannot duplicate it.
  // Words already present are counted, not re-added; when nothing is new
  // the set is left untouched and the run reports the words as already there.
  const existingGerman = new Set(set.items.map((it) => normalizeSetWordGerman(it.german)));
  const alreadyAddedByCommand = new Set(
    set.items
      .filter((it) => commandId && (it as LernstudioItem & { createdByCommandId?: string }).createdByCommandId === commandId)
      .map((it) => normalizeSetWordGerman(it.german)),
  );
  let skipped = 0;
  const wordsToAdd = (payload.words as SetWordInput[]).filter((w) => {
    const norm = normalizeSetWordGerman(w.german);
    if (alreadyAddedByCommand.has(norm) || existingGerman.has(norm)) {
      skipped++;
      return false;
    }
    existingGerman.add(norm);
    return true;
  });
  if (wordsToAdd.length === 0) {
    return {
      ok: true,
      message: `الكلمات موجودة بالفعل في السيت «${set.title}» — لم تتم إضافة كلمات مكررة${skipped > 0 ? ` (${skipped} كلمة)` : ''}.`,
    };
  }
  let n = nextItemNumber(set);
  const newItems = wordsToAdd.map((w) => setWordToItem(w, `${set.id}_it${n++}`, commandId));
  saver({ ...set, items: [...set.items, ...newItems], updatedAt: Date.now() }, { silent: true });
  return {
    ok: true,
    message:
      `تمت إضافة ${newItems.length} كلمة إلى السيت «${set.title}» — أول كلمة: ${newItems[0].german}.` +
      (skipped > 0 ? ` (تم تخطي ${skipped} كلمة موجودة بالفعل.)` : ''),
  };
}

async function execUpdateSetWord(
  payload: TeacherCommandPayloads['update_set_word'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const sets = getSetsSource(ctx);
  if (!sets) return fail('تعذر الوصول للسيتات — مسار قراءة السيتات غير متاح.');
  const set = findLiveSet(sets, typeof payload.setId === 'string' ? payload.setId : '');
  if (!set) return fail('السيت غير موجود.');
  const idx = set.items.findIndex((it) => it.id === payload.wordId);
  if (idx === -1) return fail('الكلمة غير موجودة.');
  const item = set.items[idx];
  const hasGerman = payload.german !== undefined;
  const hasArabic = payload.arabic !== undefined;
  const hasArticle = payload.article !== undefined;
  const hasSentence = payload.sentence !== undefined;
  const hasEmoji = payload.emoji !== undefined;
  if (!hasGerman && !hasArabic && !hasArticle && !hasSentence && !hasEmoji) {
    return { ok: true, message: `الكلمة «${item.german}» كما هي — لا يوجد تغيير.` };
  }
  let newGerman = item.german;
  let newArticle = item.article;
  if (hasGerman) {
    const raw = asTrimmed(payload.german);
    if (!raw) return fail('النص الألماني للكلمة مطلوب.');
    const parsed = parseArticle(raw);
    newGerman = parsed.german;
    newArticle = parsed.article;
  }
  let newArabic = item.arabic;
  if (hasArabic) {
    if (typeof payload.arabic !== 'string') return fail('الترجمة العربية للكلمة يجب أن تكون نصاً.');
    newArabic = payload.arabic.trim();
  }
  if (hasGerman || hasArabic || hasSentence) {
    const hit =
      findLearningSetDenylistHit(newGerman, newArabic) ||
      (hasSentence ? findDenylistHitInText(payload.sentence) : undefined);
    if (hit) return fail(`محتوى غير مناسب للأطفال — تم رفض كلمة تحتوي على «${hit}».`);
  }
  if (hasArticle) {
    const explicit = typeof payload.article === 'string' ? payload.article.trim().toLowerCase() : '';
    if (explicit === 'der' || explicit === 'die' || explicit === 'das') newArticle = explicit;
    // An invalid explicit article is ignored (same as create_learning_set).
  }
  const nextItem: LernstudioItem = { ...item, german: newGerman, arabic: newArabic };
  if (newArticle) nextItem.article = newArticle;
  else delete nextItem.article;
  if (hasSentence) {
    const s = typeof payload.sentence === 'string' ? payload.sentence.trim() : '';
    if (s) nextItem.exampleSentenceGerman = s;
    else delete nextItem.exampleSentenceGerman;
  }
  if (hasEmoji) {
    const e = typeof payload.emoji === 'string' ? payload.emoji.trim() : '';
    if (e) nextItem.emoji = e;
    else delete nextItem.emoji;
  }
  const changed =
    nextItem.german !== item.german ||
    nextItem.arabic !== item.arabic ||
    nextItem.article !== item.article ||
    nextItem.exampleSentenceGerman !== item.exampleSentenceGerman ||
    nextItem.emoji !== item.emoji;
  if (!changed) {
    return { ok: true, message: `الكلمة «${item.german}» كما هي — لا يوجد تغيير.` };
  }
  const saver = getSetSaver(ctx);
  if (!saver) return fail('تعذر حفظ السيت — مسار حفظ السيتات غير متاح.');
  const items = [...set.items];
  items[idx] = nextItem;
  saver({ ...set, items, updatedAt: Date.now() }, { silent: true });
  return { ok: true, message: `تم تعديل الكلمة «${nextItem.german}» في السيت «${set.title}».` };
}

async function execDeleteSetWord(
  payload: TeacherCommandPayloads['delete_set_word'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const sets = getSetsSource(ctx);
  if (!sets) return fail('تعذر الوصول للسيتات — مسار قراءة السيتات غير متاح.');
  const set = findLiveSet(sets, typeof payload.setId === 'string' ? payload.setId : '');
  if (!set) return fail('السيت غير موجود.');
  const item = set.items.find((it) => it.id === payload.wordId);
  if (!item) return fail('الكلمة غير موجودة.');
  const saver = getSetSaver(ctx);
  if (!saver) return fail('تعذر حفظ السيت — مسار حفظ السيتات غير متاح.');
  const items = set.items.filter((it) => it.id !== payload.wordId);
  saver({ ...set, items, updatedAt: Date.now() }, { silent: true });
  return {
    ok: true,
    message: `تم حذف الكلمة «${item.german}» من السيت «${set.title}» (بقي ${items.length} كلمة).`,
  };
}

/* ------------------------------------------------------------------ */
/* 18. update_payment_record / 19. delete_payment_record (push 19)     */
/* ------------------------------------------------------------------ */

/** The app's own full-payments writer (named ctx field, else app field). */
function getUpdateFullPaymentsStorage(
  ctx: TeacherCommandContext,
): TeacherCommandContext['updateFullPaymentsStorage'] {
  return (
    ctx.updateFullPaymentsStorage ??
    getAppField<TeacherCommandContext['updateFullPaymentsStorage']>(ctx, 'updateFullPaymentsStorage')
  );
}

/** All lesson ids a payment record covers (lessonIds + legacy lessonId). */
function paymentRecordLessonIds(p: PaymentRecord): string[] {
  return [...new Set([...(p.lessonIds || []).filter(Boolean), ...(p.lessonId ? [p.lessonId] : [])])];
}

/** What the record actually paid (amountPaid, legacy `amount`, else due). */
function paymentRecordAmount(p: PaymentRecord): number {
  return Number(p.amountPaid ?? p.amount ?? p.amountDue ?? 0) || 0;
}

/**
 * Finance income linked to a payment record — the app's own link
 * (AppContext F-P1-4/5): an income transaction whose relatedPaymentId is
 * the record id, or the legacy per-lesson id `pay_l_<lessonId>` (used
 * when the payment was recorded through a lesson's payment status before
 * any Finance record existed). Array order is the app's (newest first).
 */
function linkedRecordIncomeTransactions(
  ctx: TeacherCommandContext,
  record: PaymentRecord,
): FinanceTransaction[] {
  const all = getAppField<FinanceTransaction[]>(ctx, 'financeTransactions');
  if (!Array.isArray(all)) return [];
  const legacy = new Set(paymentRecordLessonIds(record).map((id) => `pay_l_${id}`));
  return all.filter(
    (tx) =>
      !tx.deleted &&
      tx.type === 'income' &&
      (tx.relatedPaymentId === record.id ||
        (tx.relatedPaymentId !== undefined && legacy.has(tx.relatedPaymentId))),
  );
}

/**
 * The Finance seams the record-amount adjustment needs. All four live on
 * the AppContext value (App.tsx passes it as ctx.app). Null when the app
 * does not expose them — the caller fails honestly instead of changing a
 * record while Finance stays inflated.
 */
function getFinanceSeams(ctx: TeacherCommandContext): {
  addFinanceTransaction: (
    transaction: Omit<
      FinanceTransaction,
      'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'
    >,
  ) => FinanceTransaction;
  updateFinanceTransaction: (id: string, updates: Partial<FinanceTransaction>) => void;
  deleteFinanceTransaction: (id: string) => void;
} | null {
  const addFinanceTransaction = getAppField<
    (
      transaction: Omit<
        FinanceTransaction,
        'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'
      >,
    ) => FinanceTransaction
  >(ctx, 'addFinanceTransaction');
  const updateFinanceTransaction = getAppField<(id: string, updates: Partial<FinanceTransaction>) => void>(
    ctx,
    'updateFinanceTransaction',
  );
  const deleteFinanceTransaction = getAppField<(id: string) => void>(ctx, 'deleteFinanceTransaction');
  if (
    typeof addFinanceTransaction !== 'function' ||
    typeof updateFinanceTransaction !== 'function' ||
    typeof deleteFinanceTransaction !== 'function'
  ) {
    return null;
  }
  return { addFinanceTransaction, updateFinanceTransaction, deleteFinanceTransaction };
}

// N37: the local first-account fallback resolver is gone — the account for
// a newly created income transaction is resolved by the app's own
// resolveFinanceAccountId from financeService (M22 chain), called at the
// single use site in adjustFinanceForRecordAmount below.

/**
 * Keep the Finance income in step with a payment record's paid amount
 * (Abdo 2026-12-04: delete/update_payment_record must also adjust the
 * linked revenue transaction, or totals stay inflated). The linked income
 * moves BY THE DELTA — the app's own rule (AppContext
 * updateLessonPaymentStatus, F-P1-4/5):
 * - decrease (incl. to 0, and delete): reverse the amount from the linked
 *   income transactions, newest first, via the app's own
 *   planIncomeReversal (fully covered → deleted, partly covered →
 *   shrunk). Money with no linked transaction has nothing to reverse —
 *   reported, not guessed at (the app's own caveat: cash that entered
 *   through a multi-record FIFO advance whose transaction is linked to
 *   another record).
 * - increase: grow the newest linked transaction by the delta; with no
 *   linked transaction, create one for the full new amount (same as the
 *   app does when a payment has no income transaction yet).
 * Returns the Arabic note for the result message ('' when nothing
 * changed). Throws when the Finance seams are absent — the caller checks
 * this BEFORE any record write, so a record is never changed while
 * Finance stays inflated.
 */
async function adjustFinanceForRecordAmount(
  ctx: TeacherCommandContext,
  record: PaymentRecord,
  oldAmount: number,
  newAmount: number,
): Promise<string> {
  const delta = Math.round((newAmount - oldAmount) * 100) / 100;
  if (delta === 0) return '';
  const seams = getFinanceSeams(ctx);
  if (!seams) throw new Error('FINANCE_SEAM_MISSING');
  const linked = linkedRecordIncomeTransactions(ctx, record);
  const linkedTotal = linked.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  const studentName = record.studentName || findStudent(ctx, record.studentId)?.name || 'الطالب';
  const groupName = record.groupName || findGroup(ctx, record.groupId)?.name || '';
  if (delta < 0) {
    const toReverse = -delta;
    if (linked.length === 0) {
      return 'لا توجد معاملة إيراد مرتبطة بهذا السجل في المالية، فلم يتغير أي شيء في المالية.';
    }
    const { planIncomeReversal } = await import('../context/AppContext');
    const actions = planIncomeReversal(
      linked.map((tx) => ({ id: tx.id, amount: tx.amount })),
      toReverse,
    );
    for (const action of actions) {
      if (action.action === 'delete') seams.deleteFinanceTransaction(action.id);
      else if (action.action === 'update' && typeof action.amount === 'number') {
        seams.updateFinanceTransaction(action.id, { amount: action.amount });
      }
    }
    const reversed = Math.min(linkedTotal, toReverse);
    const remainder = Math.round((toReverse - reversed) * 100) / 100;
    let note = `وتم تعديل المالية: معاملة الإيراد المرتبطة نقصت ${reversed} جنيه.`;
    if (remainder > 0) {
      note += ` (${remainder} جنيه من المبلغ لم يكن لها معاملة إيراد مرتبطة.)`;
    }
    return note;
  }
  // delta > 0 — grow the linked income by the delta.
  if (linked.length === 0) {
    // N37: resolve via financeService (M22 chain) — the record's own
    // account wins when live, else the group's default finance account,
    // else the default cash account, else the first live account.
    const student = findStudent(ctx, record.studentId);
    const group = student ? findGroup(ctx, student.groupId) : undefined;
    const financeAccounts = getAppField<FinanceAccount[]>(ctx, 'financeAccounts') ?? [];
    seams.addFinanceTransaction({
      type: 'income',
      amount: newAmount,
      accountId: resolveFinanceAccountId(record.financeAccountId || group?.defaultFinanceAccountId, financeAccounts),
      categoryId: 'cat_student_fees',
      date: todayLocalDateStr(),
      note: `زيادة مبلغ سجل دفع: ${studentName}${groupName ? ` (${groupName})` : ''}`,
      relatedStudentId: record.studentId,
      relatedPaymentId: record.id,
    });
    return `وتم تعديل المالية: أُنشئت معاملة إيراد جديدة بمبلغ ${newAmount} جنيه لأنه لم تكن هناك معاملة مرتبطة.`;
  }
  const newest = linked[0];
  seams.updateFinanceTransaction(newest.id, {
    amount: Math.round(((Number(newest.amount) || 0) + delta) * 100) / 100,
  });
  return `وتم تعديل المالية: معاملة الإيراد المرتبطة زادت ${delta} جنيه.`;
}

/**
 * Does a lesson's REPORT still say this student paid? The portal
 * snapshot publisher rebuilds paymentHistory from Finance records AND
 * from lesson reports: a lesson whose report says 'paid' and which no
 * Finance record covers re-appears as a report-derived entry at the
 * next publish (parentPortalSnapshotPublisher.ts ~689-735). So deleting
 * the Finance record does NOT erase the payment from the portal until
 * the report itself is re-saved — the delete message must say so.
 */
function lessonReportSaysPaid(lesson: Lesson | undefined, studentId: string): boolean {
  if (!lesson) return false;
  const detail = (lesson.report as { studentPayments?: Record<string, { status?: unknown }> } | undefined)
    ?.studentPayments?.[studentId];
  return detail?.status === 'paid';
}

/**
 * Review 2026-12-16 P4: deleting a payment record (or zeroing it) must
 * also clear the student's 'paid' marks on its lessons — otherwise the
 * lessons still read paid, the debt vanishes from due screens and
 * reminders, and the parent is never billed again. Writes an explicit
 * top-level pending/0 entry (which beats the stale report entry and
 * the offline auto-paid default in isLessonEffectivelyPaidForStudent)
 * and recomputes the lesson's overall status/amount from the entries
 * that remain. The report history itself is not rewritten (the portal
 * caveat in the delete message still applies). Lessons still covered
 * by ANOTHER live paid billing record, and exempted entries, are left
 * alone. Returns how many lessons were cleared.
 */
async function clearRecordLessonPaidMarks(
  ctx: TeacherCommandContext,
  record: PaymentRecord,
): Promise<number> {
  if (!record.studentId) return 0;
  let cleared = 0;
  for (const lessonId of paymentRecordLessonIds(record)) {
    const lesson = findLesson(ctx, lessonId);
    if (!lesson || lesson.deleted || lesson.status === 'cancelled') continue;
    const coveredElsewhere = ctx.payments.some((p) =>
      p.id !== record.id && !p.deleted && p.studentId === record.studentId
      && p.status === 'paid' && p.paymentType !== 'advance_payment' && p.paymentType !== 'exemption'
      && paymentRecordLessonIds(p).includes(lessonId));
    if (coveredElsewhere) continue;
    const topEntry: any = (lesson.studentPayments as any)?.[record.studentId];
    const reportEntry: any = (lesson.report?.studentPayments as any)?.[record.studentId];
    const entry = topEntry || reportEntry;
    const entryStatus = entry?.paymentStatus || entry?.status;
    if (entryStatus === 'exempted') continue;
    const soloPaidMark = !lesson.groupId
      && (lesson.studentId === record.studentId || !lesson.studentId)
      && (lesson.paymentStatus === 'paid' || lesson.paymentStatus === 'partial');
    if (entryStatus !== 'paid' && entryStatus !== 'partial' && !soloPaidMark) continue;
    const nextStudentPayments: Record<string, any> = {
      ...((lesson.studentPayments as Record<string, any>) || {}),
      [record.studentId]: {
        studentId: record.studentId,
        studentName: entry?.studentName || record.studentName || findStudent(ctx, record.studentId)?.name || 'الطالب',
        paymentStatus: 'pending',
        amountPaid: 0,
        amountDue: Number(entry?.amountDue ?? lesson.amountDue ?? 0) || 0,
      },
    };
    const rosterIds = lesson.groupId
      ? ctx.students.filter((s) => s.groupId === lesson.groupId && !s.deleted && s.status !== 'archived').map((s) => s.id)
      : [record.studentId];
    if (!rosterIds.includes(record.studentId)) rosterIds.push(record.studentId);
    const settledCount = rosterIds.filter((id) => {
      const e: any = nextStudentPayments[id] || (lesson.report?.studentPayments as any)?.[id];
      const st = e?.paymentStatus || e?.status;
      return st === 'paid' || st === 'exempted';
    }).length;
    const totalPaid = Math.round(Object.values(nextStudentPayments)
      .reduce((sum: number, e: any) => sum + (Number(e?.amountPaid ?? e?.amount ?? 0) || 0), 0) * 100) / 100;
    const overallStatus = rosterIds.length > 0 && settledCount === rosterIds.length
      ? 'paid'
      : (settledCount > 0 || totalPaid > 0 ? 'partial' : 'pending');
    await ctx.updateLesson(lesson.id, {
      paymentStatus: overallStatus,
      amountPaid: totalPaid,
      studentPayments: nextStudentPayments,
      // Mirror the overall status into the report header (its
      // per-student history entries stay untouched) so readers that
      // check report.paymentStatus do not still see 'paid'.
      ...(lesson.report ? {
        report: { ...lesson.report, paymentStatus: overallStatus, amountPaid: totalPaid },
      } : {}),
    } as Partial<Lesson>);
    cleared += 1;
  }
  return cleared;
}

async function execUpdatePaymentRecord(
  payload: TeacherCommandPayloads['update_payment_record'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const record = ctx.payments.find((p) => p.id === payload.recordId && !p.deleted);
  if (!record) return fail('سجل الدفع غير موجود.');
  if (payload.paidDate !== undefined && !isValidDateStr(payload.paidDate)) {
    return fail('تاريخ الدفع غير صحيح — استخدم صيغة YYYY-MM-DD.');
  }
  const seam = getUpdateFullPaymentsStorage(ctx);
  if (!seam) return fail('تعذر تعديل سجل الدفع — مسار التعديل غير متاح.');
  const oldAmount = paymentRecordAmount(record);
  const oldDate = record.paidDate ?? record.dueDate ?? '—';
  const amountDue = Number(record.amountDue ?? 0) || 0;
  const newAmount = payload.amount !== undefined ? payload.amount : oldAmount;
  // Fix #2 (Abdo 2026-12-04): the linked Finance income moves with the
  // record — check the Finance seams BEFORE any write, so a record is
  // never changed while Finance stays inflated.
  const amountChanges = newAmount !== oldAmount;
  // Review20 pass3 core #5: a date edit must move the paymentHistory entry
  // (gains bucket by it) and the linked income transaction's date, or the
  // Finance gains / today's-income keep the old day while portal shows new.
  const dateChanges = payload.paidDate !== undefined && payload.paidDate !== record.paidDate;
  if (dateChanges && newAmount > 0 && linkedRecordIncomeTransactions(ctx, record).length > 0 && !getFinanceSeams(ctx)) {
    return fail('تعذر تعديل سجل الدفع — مسار تعديل المالية غير متاح في هذا الإصدار من التطبيق.');
  }
  if (amountChanges && !getFinanceSeams(ctx)) {
    return fail('تعذر تعديل سجل الدفع — مسار تعديل المالية غير متاح في هذا الإصدار من التطبيق.');
  }
  // Review 2026-12-16 P17: the discount is part of settling the record
  // — remaining/status/message must net it out (due 1600, discount 400,
  // paid 1200 is settled, not "partial, 400 remaining").
  const discountAmount = Number(record.discountAmount || 0) || 0;
  let newRemaining = Math.max(0, Math.round((amountDue - newAmount - discountAmount) * 100) / 100);
  // Standing rule: a 0 amount can NEVER be paid on its own — it flips
  // the record to pending AND clears the payment date, unless a
  // discount settles the due (or the record is an exemption). Below
  // the net due -> partial; net settled -> paid (date = today when it
  // had none).
  let newStatus: PaymentRecord['status'] = record.status;
  let newPaidDate: string | undefined = payload.paidDate ?? record.paidDate;
  if ((record.status === 'exempted' || record.paymentType === 'exemption') && newAmount === 0) {
    newStatus = 'exempted';
    newRemaining = 0;
  } else if (newRemaining <= 0 && (newAmount > 0 || discountAmount > 0)) {
    newStatus = 'paid';
    if (!newPaidDate) newPaidDate = todayLocalDateStr();
  } else if (newAmount > 0) {
    newStatus = 'partial';
  } else {
    newStatus = 'pending';
    newPaidDate = undefined;
  }
  const next: PaymentRecord = {
    ...record,
    amountPaid: newAmount,
    remainingBalance: newRemaining,
    status: newStatus,
  };
  // Keep the legacy `amount` alias in sync when the record carries it.
  if (typeof record.amount === 'number') next.amount = newAmount;
  if (newPaidDate) next.paidDate = newPaidDate;
  else delete next.paidDate;
  // Pass3 core #5 + pass4 core #3: keep paymentHistory (what the gains
  // bucket by) in step with BOTH axes of the edit.
  // - Date edit: redate the newest history entry (earlier instalments
  //   keep their real dates).
  // - Amount edit: append/trim the delta on the correction day
  //   (today, or the new paidDate when the date is edited too) via
  //   appendPaymentHistory — an increase must not seed its shortfall
  //   on the old paidDate, and a decrease trims the newest entries
  //   (a refund reverses the latest collection). Zeroing empties the
  //   history, matching the pending/never-paid-on-0 rule.
  // Order: date first (so an increase's delta and the redated newest
  // entry both land on the new date), then the amount delta; a
  // decrease that fully trims the redated entry re-dates the newest
  // remaining entry so gains still agree with the edited paidDate.
  {
    const redateNewest = (history: Array<{ date: string; amount: number }>) => {
      if (!newPaidDate || history.length === 0) return history;
      let newestIdx = 0;
      history.forEach((h, i) => {
        if (String(h?.date || '') >= String(history[newestIdx]?.date || '')) newestIdx = i;
      });
      return history.map((h, i) => (i === newestIdx ? { ...h, date: newPaidDate } : h));
    };
    let history = Array.isArray((record as any).paymentHistory)
      ? ((record as any).paymentHistory as Array<{ date: string; amount: number }>)
      : undefined;
    if (dateChanges && newPaidDate && history && history.length > 0) {
      history = redateNewest(history);
    }
    if (amountChanges) {
      const delta = Math.round((newAmount - oldAmount) * 100) / 100;
      history = appendPaymentHistory(
        { ...record, paymentHistory: history } as PaymentRecord,
        oldAmount,
        delta,
        dateChanges && newPaidDate ? newPaidDate : todayLocalDateStr(),
      );
      if (dateChanges && newPaidDate && delta < 0) history = redateNewest(history);
    }
    if (history !== undefined) (next as any).paymentHistory = history;
  }
  let saved: PaymentRecord[];
  try {
    saved = await seam((all) => all.map((p) => (p.id === record.id ? next : p)));
  } catch {
    return fail('تعذر تعديل سجل الدفع — لم يتم حفظ التعديل.');
  }
  // The storage dedup may drop a record it considers covered by another
  // paid record — if our edited record did not survive, say so honestly
  // instead of reporting success.
  if (!saved.some((p) => p.id === record.id && !p.deleted)) {
    return fail('تعذر تعديل سجل الدفع — لم يتم حفظ التعديل.');
  }
  // Fix #2: adjust the linked Finance income by the same amount, after
  // the record itself is saved.
  let financeNote = '';
  // Pass3 core #5: move the linked income date with the record — the
  // transaction(s) dated on the old paidDate, else the newest linked one.
  if (dateChanges && newPaidDate) {
    const seams = getFinanceSeams(ctx);
    const linked = linkedRecordIncomeTransactions(ctx, record);
    if (seams && linked.length > 0) {
      const onOldDate = linked.filter((tx) => String(tx.date || '').substring(0, 10) === record.paidDate);
      const toMove = onOldDate.length > 0 ? onOldDate : [linked[0]];
      try {
        for (const tx of toMove) seams.updateFinanceTransaction(tx.id, { date: newPaidDate });
        financeNote = 'وتم نقل تاريخ معاملة الإيراد المرتبطة في المالية لنفس التاريخ.';
      } catch {
        return fail('تم حفظ تعديل السجل، لكن تعذّر نقل تاريخ معاملة الإيراد المرتبطة — راجع المالية يدويًا.');
      }
    }
  }
  if (amountChanges) {
    try {
      const amountNote = await adjustFinanceForRecordAmount(ctx, record, oldAmount, newAmount);
      financeNote = [financeNote, amountNote].filter(Boolean).join(' ');
    } catch {
      return fail('تم حفظ تعديل السجل، لكن تعذّر تعديل معاملة الإيراد المرتبطة — راجع المالية يدويًا.');
    }
  }
  // Review 2026-12-16 P4: zeroing the record reopens the debt — clear
  // the lessons' paid marks too, or due screens keep hiding it.
  let clearedLessons = 0;
  if (newAmount === 0 && newStatus === 'pending') {
    try {
      clearedLessons = await clearRecordLessonPaidMarks(ctx, record);
    } catch {
      return fail('تم حفظ تعديل السجل، لكن تعذّر إلغاء علامة السداد من الحصص المرتبطة — راجعها يدويًا.');
    }
  }
  const studentName = record.studentName || findStudent(ctx, record.studentId)?.name || 'الطالب';
  const bits = [`تم تعديل سجل دفع الطالب ${studentName}`];
  if (payload.amount !== undefined) bits.push(`المبلغ من ${oldAmount} إلى ${newAmount} جنيه`);
  if (payload.paidDate !== undefined) bits.push(`التاريخ من ${oldDate} إلى ${payload.paidDate}`);
  let consequence: string;
  if (newAmount === 0 && newStatus === 'pending') {
    consequence = clearedLessons > 0
      ? 'السجل أصبح غير مدفوع وأُلغي تاريخ الدفع، وأصبحت الحصص المرتبطة غير مدفوعة الآن.'
      : 'السجل أصبح غير مدفوع وأُلغي تاريخ الدفع.';
  } else if (newStatus === 'partial') {
    consequence = `الحصة أصبحت مدفوعة جزئيًا — المتبقي ${newRemaining} جنيه.`;
  } else if (newStatus === 'paid' && record.status !== 'paid') {
    consequence = 'السجل أصبح مدفوعًا بالكامل.';
  } else {
    consequence = 'تم حفظ التعديل.';
  }
  return { ok: true, message: `${bits.join('، ')} — ${consequence}${financeNote ? ` ${financeNote}` : ''}` };
}

async function execDeletePaymentRecord(
  payload: TeacherCommandPayloads['delete_payment_record'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const record = ctx.payments.find((p) => p.id === payload.recordId && !p.deleted);
  if (!record) return fail('سجل الدفع غير موجود أو محذوف بالفعل.');
  const seam = getUpdateFullPaymentsStorage(ctx);
  if (!seam) return fail('تعذر حذف سجل الدفع — مسار التعديل غير متاح.');
  const lessonIds = paymentRecordLessonIds(record);
  const lessons = lessonIds.map((id) => findLesson(ctx, id)).filter((l): l is Lesson => Boolean(l));
  const reportStillPaid = lessons.some((l) => lessonReportSaysPaid(l, record.studentId));
  const amount = paymentRecordAmount(record);
  const date = record.paidDate ?? record.dueDate ?? '—';
  const studentName = record.studentName || findStudent(ctx, record.studentId)?.name || 'الطالب';
  // Fix #2 (Abdo 2026-12-04): the linked Finance income goes with the
  // record — check the Finance seams BEFORE any write, so a record is
  // never deleted while Finance stays inflated. A 0-amount record holds
  // no money, so there is nothing to adjust.
  if (amount > 0 && !getFinanceSeams(ctx)) {
    return fail('تعذر حذف سجل الدفع — مسار تعديل المالية غير متاح في هذا الإصدار من التطبيق.');
  }
  let saved: PaymentRecord[];
  try {
    saved = await seam((all) => all.map((p) => (p.id === record.id ? { ...p, deleted: true } : p)));
  } catch {
    return fail('تعذر حذف سجل الدفع — لم يتم حفظ الحذف.');
  }
  if (saved.some((p) => p.id === record.id && !p.deleted)) {
    return fail('تعذر حذف سجل الدفع — لم يتم حفظ الحذف.');
  }
  const parts = [`تم حذف سجل دفع الطالب ${studentName} (${amount} جنيه، بتاريخ ${date}).`];
  // Fix #2: reverse the record's full amount from the linked Finance
  // income, after the record itself is deleted.
  if (amount > 0) {
    try {
      parts.push(await adjustFinanceForRecordAmount(ctx, record, amount, 0));
    } catch {
      return fail('تم حذف السجل، لكن تعذّر تعديل معاملة الإيراد المرتبطة — راجع المالية يدويًا.');
    }
  }
  // Review 2026-12-16 P4: actually un-mark the lessons (the message
  // below already claimed they became unpaid) — a stale 'paid' entry
  // hid the reopened debt from due screens and reminders.
  try {
    await clearRecordLessonPaidMarks(ctx, record);
  } catch {
    return fail('تم حذف السجل، لكن تعذّر إلغاء علامة السداد من الحصص المرتبطة — راجعها يدويًا.');
  }
  if (lessons.length > 0) {
    const labels = lessons.map((l) => `${l.date}${l.groupName ? ` (${l.groupName})` : ''}`);
    parts.push(`الحصص المرتبطة (${labels.join('، ')}) أصبحت غير مدفوعة الآن.`);
  } else if (lessonIds.length > 0) {
    parts.push('الحصص المرتبطة أصبحت غير مدفوعة الآن.');
  } else {
    parts.push('لم يكن السجل مرتبطًا بحصص محددة.');
  }
  // VERIFIED in code (publisher ~689-735): the portal snapshot rebuilds
  // a report-derived payment entry for any lesson whose report says
  // 'paid' once no Finance record covers it — so the payment can still
  // show in the parent portal until the lesson report is re-saved. The
  // report history itself is never rewritten.
  if (reportStillPaid) {
    parts.push(
      'ملاحظة: تقرير الحصة ما زال يقول إن الدفع تم، فقد يظهر الدفع في بورتال ولي الأمر حتى إعادة حفظ التقرير.',
    );
  }
  return { ok: true, message: parts.join(' ') };
}

/* ------------------------------------------------------------------ */
/* 20. update_student (push 19)                                        */
/* ------------------------------------------------------------------ */

const PAYMENT_PLAN_LABELS_AR: Record<string, string> = {
  per_lesson: 'بالحصة',
  '4_lessons': 'باقة 4 حصص',
  '8_lessons': 'باقة 8 حصص',
  '12_lessons': 'باقة 12 حصة',
  custom_bundle: 'باقة مخصصة',
};

function paymentPlanLabel(plan: string | undefined): string {
  if (!plan) return 'غير محدد';
  return PAYMENT_PLAN_LABELS_AR[plan] || plan;
}

function truncateNote(value: string, max = 60): string {
  const t = (value || '').trim();
  if (!t) return '—';
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

async function execUpdateStudent(
  payload: TeacherCommandPayloads['update_student'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const student = findStudent(ctx, payload.studentId);
  if (!student) return fail('الطالب غير موجود.');
  const updates: Partial<Student> = {};
  const changes: string[] = [];
  if (payload.name !== undefined) {
    const name = payload.name.trim();
    if (!name) return fail('اسم الطالب لا يمكن أن يكون فارغًا.');
    updates.name = name;
    changes.push(`الاسم من ${student.name} إلى ${name}`);
  }
  if (payload.parentPhone !== undefined) {
    // N36: normalize exactly like execAddStudent — a raw `010…` / `00201…`
    // phone must never be stored; a value that normalizes to nothing is
    // not a phone at all, so refuse it honestly.
    const phone = normalizeContactForStudent(payload.parentPhone);
    if (!phone) return fail('رقم هاتف ولي الأمر غير صحيح.');
    updates.parentPhone = phone;
    changes.push(`هاتف ولي الأمر من ${student.parentPhone} إلى ${phone}`);
  }
  if (payload.packagePrice !== undefined) {
    // packagePrice maps to the student's customBundlePrice (package price).
    updates.customBundlePrice = payload.packagePrice;
    changes.push(
      `سعر الباقة من ${student.customBundlePrice != null ? `${student.customBundlePrice} جنيه` : 'غير محدد'} إلى ${payload.packagePrice} جنيه (يسري على الدورات القادمة والبورتال والتذكيرات)`,
    );
  }
  if (payload.paymentPlan !== undefined) {
    updates.paymentPlan = payload.paymentPlan;
    changes.push(`خطة الدفع من ${paymentPlanLabel(student.paymentPlan)} إلى ${paymentPlanLabel(payload.paymentPlan)}`);
  }
  if (payload.bundleSize !== undefined) {
    updates.bundleSize = payload.bundleSize;
    changes.push(
      `عدد حصص الباقة من ${student.bundleSize != null ? String(student.bundleSize) : 'غير محدد'} إلى ${payload.bundleSize}`,
    );
  }
  if (payload.school !== undefined) {
    if (!isValidStudentSchool(payload.school, true)) {
      return fail(`اسم المدرسة غير صحيح — نص حتى ${STUDENT_SCHOOL_MAX_CHARS} حرف (الفارغ يمسح المدرسة).`);
    }
    const school = payload.school.trim();
    (updates as Partial<StudentWithSchool>).school = school;
    changes.push(
      `المدرسة من ${studentSchoolOf(student) || 'غير محددة'} إلى ${school || '— (تم المسح)'}`,
    );
  }
  if (payload.curriculumType !== undefined) {
    if (!isValidStudentCurriculumType(payload.curriculumType, true)) {
      return fail(`نوع المنهج غير صحيح — نص حتى ${STUDENT_CURRICULUM_TYPE_MAX_CHARS} حرف (الفارغ يمسح نوع المنهج).`);
    }
    const curriculumType = payload.curriculumType.trim();
    (updates as Partial<StudentWithSchool>).curriculumType = curriculumType;
    changes.push(
      `نوع المنهج من ${studentCurriculumTypeOf(student) || 'غير محدد'} إلى ${curriculumType || '— (تم المسح)'}`,
    );
  }
  if (payload.notes !== undefined) {
    updates.notes = payload.notes;
    changes.push(`الملاحظات من «${truncateNote(student.notes ?? '')}» إلى «${truncateNote(payload.notes)}»`);
  }
  if (Object.keys(updates).length === 0) return fail('لا توجد حقول لتعديلها.');
  ctx.updateStudent(student.id, updates);
  // Best-effort portal republish after a portal-visible change:
  // a price/plan/school/curriculumType change propagates to cycles/portal/reminders on
  // the next computation + republish.
  const republishNote = await requestPortalRepublishBestEffort(ctx, [student.id], 'update_student');
  return { ok: true, message: `تم تعديل بيانات الطالب ${student.name}: ${changes.join('، ')}.${republishNote}` };
}

/* ------------------------------------------------------------------ */
/* 21. cancel_pending_command (push 19)                                */
/* ------------------------------------------------------------------ */

/** Best-effort summary the server embeds at queue time (never trusted for the decision). */
interface CancelTargetSummary {
  type?: string;
  studentName?: string;
  createdAt?: string;
}

function cancelTargetStatusMessage(status: TeacherCommandStatus): string {
  switch (status) {
    case 'applied':
      return 'الأمر المستهدف تم تنفيذه بالفعل.';
    case 'rejected':
      return 'الأمر المستهدف مرفوض بالفعل.';
    case 'failed':
      return 'الأمر المستهدف منتهي الصلاحية.';
    default:
      return 'الأمر المستهدف لم يعد معلقًا.';
  }
}

/**
 * Production fallback: Firestore read-then-write via the client SDK.
 * The doc is re-read first (status must still be 'pending' AND ownerUid
 * must match the signed-in user); only then is it marked rejected.
 * Firestore rules allow ONLY pending → applied / rejected / failed with
 * everything else unchanged — so the write is ONLY {status, result}.
 */
async function cancelTeacherCommandViaFirestore(
  targetCommandId: string,
): Promise<{ ok: boolean; status?: TeacherCommandStatus; message?: string }> {
  try {
    const firestore = await import('firebase/firestore');
    const cloudSync = await import('../shared/firebaseCloudSync');
    const ref = firestore.doc(cloudSync.db, TEACHER_COMMANDS_COLLECTION, targetCommandId);
    const snap = await firestore.getDoc(ref);
    if (!snap.exists()) return { ok: false, message: 'الأمر غير موجود.' };
    const data = snap.data() as { status?: TeacherCommandStatus; ownerUid?: string };
    if (data.status !== 'pending') {
      return { ok: false, status: data.status, message: cancelTargetStatusMessage(data.status ?? 'failed') };
    }
    const uid = cloudSync.auth?.currentUser?.uid;
    if (!uid || data.ownerUid !== uid) return { ok: false, message: 'الأمر لا يخص هذا المعلم.' };
    await firestore.updateDoc(ref, {
      status: 'rejected',
      result: { ok: false, message: 'cancelled by teacher via MCP' },
    });
    return { ok: true, status: 'rejected' };
  } catch (err) {
    return { ok: false, message: `تعذر إلغاء الأمر: ${err instanceof Error ? err.message : 'خطأ غير معروف'}` };
  }
}

async function execCancelPendingCommand(
  payload: TeacherCommandPayloads['cancel_pending_command'],
  ctx: TeacherCommandContext,
  cmd: TeacherCommandDoc,
): Promise<TeacherCommandResult> {
  const targetId = payload.targetCommandId;
  if (!targetId) return fail('معرّف الأمر المستهدف مطلوب.');
  // Defensive re-check (validation already rejects it): never cancel its own id.
  if (targetId === cmd.id) return fail('لا يمكن للأمر إلغاء نفسه.');
  const overrides = getOverrides(ctx);
  const cancel = overrides.cancelTeacherCommand ?? cancelTeacherCommandViaFirestore;
  let res: { ok: boolean; status?: TeacherCommandStatus; message?: string };
  try {
    res = await cancel(targetId);
  } catch (err) {
    return fail(`تعذر إلغاء الأمر: ${err instanceof Error ? err.message : 'خطأ غير معروف'}`);
  }
  // The decision comes ONLY from the live re-read above — targetSummary
  // (if the server embedded one) is used for the message text only.
  if (!res.ok) {
    return fail(res.message || (res.status ? cancelTargetStatusMessage(res.status) : 'تعذر إلغاء الأمر.'));
  }
  const summary = (payload as { targetSummary?: CancelTargetSummary }).targetSummary;
  const typeLabel =
    summary?.type && typeof summary.type === 'string'
      ? TYPE_LABELS_AR[summary.type as TeacherCommandType] || summary.type
      : null;
  const who = summary?.studentName ? ` للطالب ${summary.studentName}` : '';
  const when = summary?.createdAt ? ` (أُنشئ في ${summary.createdAt})` : '';
  const what = typeLabel ? `الأمر «${typeLabel}»${who}` : `الأمر ${targetId}`;
  return { ok: true, message: `تم إلغاء ${what}${when} قبل تنفيذه.` };
}

/* ------------------------------------------------------------------ */
/* Coverage expansion (audit gaps 1/2/3/5/7, 2026-12-04)              */
/* ------------------------------------------------------------------ */

/** The lesson's roster: active group members matching the lesson's
 * recurrence week (biweekly parity) + already-marked students + the
 * single student, if any — same rule as LessonControlModal. */
function lessonRoster(ctx: TeacherCommandContext, lesson: Lesson): Student[] {
  const byId = new Map<string, Student>();
  const marked = lesson.report?.studentAttendance || {};
  for (const s of ctx.students) {
    if (s.deleted || s.status === 'archived') continue;
    const member = (lesson.groupId && s.groupId === lesson.groupId) || (lesson.studentId && s.id === lesson.studentId);
    if (!member) continue;
    if (marked[s.id] === undefined && lesson.date
      && !isStudentMatchingLessonWeek(s.scheduleRecurrence, lesson.date)) continue;
    byId.set(s.id, s);
  }
  return [...byId.values()];
}

/** Overall attendance status for a report, mirroring LessonControlModal. */
function overallAttendanceStatus(map: Record<string, AttendanceStatus>): AttendanceStatus {
  const values = Object.values(map);
  if (values.length > 0 && values.every((v) => v === 'absent')) return 'absent';
  if (values.some((v) => v === 'late')) return 'late';
  return 'present';
}

async function execCompleteLesson(
  payload: TeacherCommandPayloads['complete_lesson'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const lesson = findLesson(ctx, payload.lessonId);
  if (!lesson) return fail('الحصة غير موجودة.');
  // Archived guard at the executor layer: archived = doesn't exist,
  // its lessons never complete/report (and never stamp paid).
  const lessonGroup = lesson.groupId ? ctx.groups.find((g) => g.id === lesson.groupId) : undefined;
  const lessonStudent = lesson.studentId ? ctx.students.find((st) => st.id === lesson.studentId) : undefined;
  if ((lessonGroup && (lessonGroup as any).status === 'archived')
    || (lessonStudent && lessonStudent.status === 'archived'))
    return fail('الحصة دي لطالب أو مجموعة مؤرشفة — لا يمكن حفظ تقريرها.');
  if (lesson.status === 'cancelled') return fail('لا يمكن إكمال حصة ملغاة — ألغِ الإلغاء من التطبيق أولاً إن كانت بالخطأ.');
  // Review20 pass3 core #2: a future lesson has not been taught — completing
  // it stamps offline students paid and books Finance income early.
  const lessonDateStr = String(lesson.date || '').substring(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(lessonDateStr) && lessonDateStr > todayLocalDateStr()) {
    return fail(`لا يمكن إكمال حصة مستقبلية (${lessonDateStr}) قبل يومها.`);
  }
  const wasCompleted = lesson.status === 'completed';
  const roster = lessonRoster(ctx, lesson);
  if (roster.length === 0) return fail('لا يوجد طلبة في هذه الحصة — لا يمكن حفظ تقريرها.');
  const rosterIds = new Set(roster.map((s) => s.id));
  for (const id of Object.keys(payload.attendance)) {
    if (!rosterIds.has(id)) return fail(`الطالب ${id} ليس من طلبة هذه الحصة — صحّح الحضور.`);
  }
  if (payload.performance) {
    for (const id of Object.keys(payload.performance)) {
      if (!rosterIds.has(id)) return fail(`الطالب ${id} ليس من طلبة هذه الحصة — صحّح التقييم.`);
    }
  }
  // Review20 pass3 core #1: re-completing MERGES into the existing report —
  // the old build-from-payload-only report wiped grades, skill scores,
  // studentHomeworkDone, feedback, notes, the online-homework link,
  // grainMeta, recordingLink2 and report studentPayments on every re-run.
  const existingReport: LessonReport = lesson.report || {};
  // Unlisted roster students keep their existing mark, else default present
  // (the app's own behaviour for a first completion).
  const fullMap: Record<string, AttendanceStatus> = {};
  for (const s of roster) {
    fullMap[s.id] = payload.attendance[s.id] ?? existingReport.studentAttendance?.[s.id] ?? 'present';
  }
  const performanceMap: Record<string, any> = { ...(existingReport.studentPerformance || {}) };
  if (payload.performance) {
    for (const [id, perf] of Object.entries(payload.performance)) {
      if (perf.level) performanceMap[id] = { ...(performanceMap[id] || {}), level: perf.level };
    }
  }
  if (payload.recordingLink !== undefined && !isValidMeetingLink(payload.recordingLink, 'https')) {
    return fail('لينك التسجيل غير صالح — يجب أن يكون رابط https صحيحاً.');
  }
  const taught = typeof payload.taught === 'string' ? payload.taught.trim() : '';
  const homework = typeof payload.homework === 'string' ? payload.homework.trim() : '';
  const report: LessonReport = {
    ...existingReport,
    attendanceStatus: overallAttendanceStatus(fullMap),
    studentAttendance: fullMap,
    ...(Object.keys(performanceMap).length > 0 ? { studentPerformance: performanceMap } : {}),
    ...(taught ? { teacherNotes: taught, arabicTopicsExplained: taught } : {}),
    ...(homework ? { homeworkDescription: homework, arabicHomeworkRequired: homework, homeworkStatus: 'assigned' as const } : {}),
    ...(payload.recordingLink?.trim() ? { recordingLink: payload.recordingLink.trim() } : {}),
    savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
  // Route through the app's own save — it completes the lesson, strips
  // absent students' grades, converts paid-on-0, and publishes the
  // snapshot. Payment fields only ride along when an existing report
  // already carried them (preserved by the merge, never invented here).
  const saveLessonReport = getAppField<(
    lessonId: string,
    report: LessonReport,
    packageCount?: number,
    sessionNumber?: number,
    lessonSnapshot?: Lesson,
  ) => void>(ctx, 'saveLessonReport');
  if (!saveLessonReport) return fail('تعذّر حفظ التقرير — وظيفة حفظ التقارير غير متاحة على هذا الجهاز.');
  saveLessonReport(lesson.id, report, undefined, undefined, lesson);
  const absent = roster.filter((s) => fullMap[s.id] === 'absent');
  const late = roster.filter((s) => fullMap[s.id] === 'late');
  const groupName = lesson.groupName || '';
  const where = groupName ? ` (${groupName})` : '';
  const bits: string[] = [];
  if (absent.length > 0) bits.push(`الغائب: ${absent.map((s) => s.name).join('، ')}`);
  if (late.length > 0) bits.push(`المتأخر: ${late.map((s) => s.name).join('، ')}`);
  const tail = bits.length > 0 ? ` — ${bits.join(' · ')}` : ' — كل الطلبة حاضرون';
  return {
    ok: true,
    message: wasCompleted
      ? `تم تحديث تقرير حصة ${lesson.date} الساعة ${lesson.time}${where}${tail}.`
      : `تم إكمال حصة ${lesson.date} الساعة ${lesson.time}${where}${tail}.`,
  };
}

async function resolveSnapshotPublisher(
  ctx: TeacherCommandContext,
): Promise<NonNullable<TeacherCommandServiceOverrides['publishParentPortalSnapshotForStudentNow']>> {
  const overrides = getOverrides(ctx);
  if (overrides.publishParentPortalSnapshotForStudentNow) return overrides.publishParentPortalSnapshotForStudentNow;
  return (await import('./parentPortalSnapshotPublisher')).publishParentPortalSnapshotForStudentNow;
}

async function resolveBulkPublish(
  ctx: TeacherCommandContext,
): Promise<NonNullable<TeacherCommandServiceOverrides['runBulkPublish']>> {
  const overrides = getOverrides(ctx);
  if (overrides.runBulkPublish) return overrides.runBulkPublish;
  return (await import('../shared/bulkPublish')).runBulkPublish;
}

async function execPublishPortalSnapshot(
  payload: TeacherCommandPayloads['publish_portal_snapshot'],
  ctx: TeacherCommandContext,
  cmd: TeacherCommandDoc,
): Promise<TeacherCommandResult> {
  const ownerUid = typeof cmd.ownerUid === 'string' ? cmd.ownerUid.trim() : '';
  if (!ownerUid) return fail('تعذّر النشر — لا يوجد معرّف معلّم في الأمر.');
  // R1-19: the failure messages below promise an automatic retry — make
  // it true via the publisher hook (debounced pass + its own 60s retry).
  // Same overrides pattern as resolveSnapshotPublisher (tests inject a
  // spy; production lazy-imports the real dispatcher, a no-op without
  // window). Best-effort: a republish failure never fails this command.
  const requestRepublishBestEffort = async (studentIds?: string[]): Promise<void> => {
    try {
      const overrides = getOverrides(ctx);
      const republish =
        overrides.requestPortalRepublish ??
        (await import('../shared/portalPublishEvents')).requestPortalRepublish;
      republish(studentIds && studentIds.length > 0 ? { studentIds } : undefined);
    } catch {
      // Best-effort only.
    }
  };
  const publishOne = await resolveSnapshotPublisher(ctx);
  // S8-22: production fallback to the real local token map — the old
  // override-only getter returned null in production, so publish-all
  // always found zero attemptable students and failed.
  const tokenOverrideFn = getOverrides(ctx).getLocalParentPortalToken;
  const realGetToken = tokenOverrideFn
    ? null
    : (await import('../shared/parentPortalService')).getLocalParentPortalToken;
  const getToken = (studentId: string): string | null =>
    tokenOverrideFn ? tokenOverrideFn(studentId) : realGetToken!(studentId);
  const publishStudent = async (student: Student): Promise<boolean> => {
    const group = student.groupId ? findGroup(ctx, student.groupId) : undefined;
    let failReason: string | null = null;
    try {
      return await publishOne(
        student,
        group,
        // S8-23: full history, not the 60-day RAM window — attendance /
        // grades / recordings must not shrink on an MCP publish.
        ctx.getFullLessonsSnapshot?.() ?? ctx.lessons,
        ctx.groups,
        getGroupWeeklySessions(ctx),
        ownerUid,
        ctx.payments,
        (err) => {
          if (failReason === null) failReason = err instanceof Error ? err.message : String(err);
        },
        getToken(student.id),
        // S8-23: certificates ride the snapshot like every other path.
        ctx.certificates ?? (ctx.app as any)?.certificates ?? [],
      );
    } catch (err) {
      if (failReason === null) failReason = err instanceof Error ? err.message : String(err);
      return false;
    }
  };
  if (payload.studentId) {
    const student = findStudent(ctx, payload.studentId);
    if (!student) return fail('الطالب غير موجود.');
    if (student.status === 'archived') return fail('لا يمكن نشر سنابشوت طالب مؤرشف.');
    const ok = await publishStudent(student);
    if (!ok) {
      // R1-19: the message promises an automatic retry — request the pass.
      await requestRepublishBestEffort([student.id]);
      return { ok: false, message: `تعذّر تحديث بيانات بوابة ${student.name} — تحقّق من الإنترنت أو الكوتا، وسيُعاد تلقائياً.` };
    }
    return { ok: true, message: `تم تحديث بيانات بوابة ${student.name} — السنابشوت منشور الآن.` };
  }
  // all === true: every ACTIVE student with a local portal token (a
  // student with no link yet is skipped, not counted as failed — the
  // link must be created first, exactly like "Alle Daten aktualisieren").
  const attemptable = ctx.students.filter((s) => !s.deleted && s.status !== 'archived' && getToken(s.id));
  const skipped = ctx.students.filter((s) => !s.deleted && s.status !== 'archived' && !getToken(s.id)).length;
  if (attemptable.length === 0) return fail('لا يوجد طالب له لينك بورتال — أنشئ اللينكات أولاً.');
  const bulkPublish = await resolveBulkPublish(ctx);
  const result = await bulkPublish(attemptable, async (s) => publishStudent(s), {});
  // R1-19: the tail promises the rest will retry later — request the pass
  // (also heals plain per-student failures the same way).
  if (result.failed > 0 || result.stoppedEarly) await requestRepublishBestEffort(attemptable.map((s) => s.id));
  const tail = result.stoppedEarly ? ' — توقّف النشر مبكراً بعد أخطاء متتالية، والباقي سيُعاد لاحقاً' : '';
  const skipNote = skipped > 0 ? ` (${skipped} طالب بلا لينك تم تخطيهم)` : '';
  const errNote = result.firstError ? ` — أول خطأ: ${result.firstError}` : '';
  if (result.done === 0) {
    return { ok: false, message: `فشل تحديث كل البوابات (${result.failed} طالب)${errNote} — تحقّق من الإنترنت أو الكوتا.` };
  }
  return {
    ok: true,
    message: `تم تحديث ${result.done} بوابة${result.failed > 0 ? ` — وفشل ${result.failed}` : ''}${skipNote}${tail}${errNote}.`,
  };
}

async function resolveCheckOverlap(
  ctx: TeacherCommandContext,
): Promise<NonNullable<TeacherCommandServiceOverrides['checkLessonOverlap']>> {
  const overrides = getOverrides(ctx);
  if (overrides.checkLessonOverlap) return overrides.checkLessonOverlap;
  return (await import('../utils/lessonUtils')).checkOverlapIncludingSameGroup;
}

/** MCP8 (G2-C): the app's own cycle-number resolver, same seam pattern. */
async function resolveCycleNumber(
  ctx: TeacherCommandContext,
): Promise<NonNullable<TeacherCommandServiceOverrides['resolveLessonCycleNumber']>> {
  const overrides = getOverrides(ctx);
  if (overrides.resolveLessonCycleNumber) return overrides.resolveLessonCycleNumber;
  return (await import('../utils/lessonUtils')).resolveLessonCycleNumber;
}

async function execAddLesson(
  payload: TeacherCommandPayloads['add_lesson'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const group = findGroup(ctx, payload.groupId);
  if (!group) return fail('المجموعة غير موجودة.');
  if (group.status === 'archived') return fail('لا يمكن إضافة حصة لمجموعة مؤرشفة.');
  const today = todayLocalDateStr();
  if (payload.date < today) return fail('لا يمكن إضافة حصة في تاريخ ماضٍ.');
  let targetStudent: Student | undefined;
  if (payload.studentId) {
    targetStudent = findStudent(ctx, payload.studentId);
    if (!targetStudent) return fail('الطالب غير موجود.');
    if (targetStudent.groupId !== group.id) return fail(`الطالب ${targetStudent.name} ليس في مجموعة ${group.name}.`);
  }
  const durationMinutes = payload.durationMinutes ?? group.lessonDurationMinutes ?? 60;
  const type = payload.type ?? group.type ?? 'online';
  const checkOverlap = await resolveCheckOverlap(ctx);
  const dummy = {
    id: 'mcp_new_lesson',
    date: payload.date,
    time: payload.time,
    durationMinutes,
    groupId: group.id,
  };
  // (a) Pass9 #2 including-same-group overlap (other groups AND a
  // non-exact overlap with this group's own lesson) and (b) an
  // exact duplicate of this group at the same date+time, which the
  // including variant exempts as a duplicate record.
  // Review20 pass7 core #3: projected standing slots for the target
  // date are included, like AddLessonModal — a far-future weekly
  // slot that exists only as a projection still conflicts, and this
  // group's own projected slot is an exact duplicate.
  // Pass8 #2: full snapshot incl. deleted tombstones (see
  // reschedule) — a deleted standing slot is free to re-book.
  const allLessons = ctx.getFullLessonsSnapshot?.() ?? ctx.lessons;
  const projected = projectStandingGroupSlotsForDate(ctx.groups || [], payload.date, {
    explicitLessons: allLessons,
  });
  const conflict = [...allLessons, ...projected].find((l) => {
    if (l.deleted || l.status === 'cancelled' || l.status === 'completed') return false;
    if (isPhantomLesson(l, ctx.students, ctx.groups)) return false; // CROSS165-X1
    if (l.groupId === group.id && l.date === payload.date && normalizeHm(l.time) === normalizeHm(payload.time)) return true;
    return checkOverlap(dummy, l);
  });
  if (conflict) {
    return fail(`يتعارض مع حصة موجودة: ${conflict.date} الساعة ${conflict.time} (${conflict.groupName || conflict.title || 'حصة'}).`);
  }
  const perLesson = group.paymentCycle === 'per_lesson' || group.paymentModel === 'per_session' || (group.sessionCount ?? 4) <= 1;
  const amountDue = perLesson
    ? (group.pricePerSession || 0)
    : Math.round((group.monthlyPackagePrice || 0) / (group.sessionCount || 4));
  const created = ctx.addLesson({
    groupId: group.id,
    groupName: group.name,
    studentId: targetStudent?.id,
    studentName: targetStudent?.name,
    title: payload.title?.trim() || targetStudent?.name || group.name,
    date: payload.date,
    time: payload.time,
    durationMinutes,
    type,
    grade: group.grade,
    status: 'scheduled',
    paymentStatus: type === 'offline' ? undefined : 'pending',
    amountDue,
    amountPaid: 0,
  }, 1);
  const first = created?.[0];
  return {
    ok: true,
    message: `تمت إضافة حصة ${group.name} يوم ${payload.date} الساعة ${payload.time} (${type === 'online' ? 'أونلاين' : 'حضوري'})${first ? ` — رقم الحصة ${first.sessionNumber ?? ''}` : ''}.`,
  };
}

async function execDeleteLesson(
  payload: TeacherCommandPayloads['delete_lesson'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const lesson = findLesson(ctx, payload.lessonId);
  if (!lesson) return fail('الحصة غير موجودة.');
  if (lesson.status === 'cancelled') return fail('الحصة ملغاة بالفعل — لا يوجد ما يُحذف.');
  // Per-type reversibility: a lesson whose payment is recorded is never
  // deleted from MCP — deleting it would orphan the Finance record and
  // un-complete its cycle. The teacher deletes it in the app instead.
  const paidAmount = typeof lesson.amountPaid === 'number' ? lesson.amountPaid : 0;
  const hasPaidRecord = paidAmount > 0 || (lesson.report?.studentPayments
    ? Object.values(lesson.report.studentPayments).some((e) => e?.status === 'paid' && (e?.amount || 0) > 0)
    : false);
  if (hasPaidRecord) {
    return fail('لا يمكن حذف حصة مدفوعة من MCP — سجل الدفع مرتبط بها؛ احذفها من التطبيق إن لزم الأمر.');
  }
  if (!ctx.deleteLesson) return fail('تعذّر حذف الحصة — وظيفة الحذف غير متاحة على هذا الجهاز.');
  const hadReport = Boolean(lesson.report && (lesson.report.attendanceStatus || lesson.report.teacherNotes || lesson.report.homeworkTitle));
  const groupName = lesson.groupName || '';
  await ctx.deleteLesson(lesson.id);
  return {
    ok: true,
    message: `تم حذف حصة ${lesson.date} الساعة ${lesson.time}${groupName ? ` (${groupName})` : ''} — حذف ناعم، يمكن التراجع عنه من "المحذوفة مؤخراً"${hadReport ? ' (تقريرها وحضورها محفوظان هناك)' : ''} — اجتماع زوم لم يُحذف، احذفه من زوم يدوياً إن أردت.`,
  };
}

async function execEditGroup(
  payload: TeacherCommandPayloads['edit_group'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const group = findGroup(ctx, payload.groupId);
  if (!group) return fail('المجموعة غير موجودة.');
  if (group.status === 'archived') return fail('لا يمكن تعديل مجموعة مؤرشفة.');
  const updates: Partial<Group> = {};
  if (payload.name !== undefined) {
    // Group names are always English: convert an Arabic rename here
    // (ctx.updateGroup also converts centrally) so the result message
    // names the English name that was actually saved.
    const rawName = payload.name.trim();
    updates.name = hasArabicText(rawName)
      ? toEnglishGroupName(rawName, (ctx.students || []).filter((s) => s.groupId === group.id))
      : rawName;
  }
  if (payload.sessionCount !== undefined) updates.sessionCount = payload.sessionCount;
  if (payload.monthlyPackagePrice !== undefined) updates.monthlyPackagePrice = payload.monthlyPackagePrice;
  if (payload.pricePerSession !== undefined) updates.pricePerSession = payload.pricePerSession;
  if (payload.lessonDurationMinutes !== undefined) updates.lessonDurationMinutes = payload.lessonDurationMinutes;
  // Review13 #9: refuse non-Zoom/non-Meet destinations outright.
  if (payload.zoomLink !== undefined) {
    if (!isValidMeetingLink(payload.zoomLink, 'zoom')) return fail('لينك زوم غير صالح — يجب أن يكون رابط https على zoom.us أو zoom.com.');
    updates.zoomLink = payload.zoomLink.trim();
  }
  if (payload.meetLink !== undefined) {
    if (!isValidMeetingLink(payload.meetLink, 'meet')) return fail('لينك Meet غير صالح — يجب أن يكون رابط https على meet.google.com.');
    updates.meetLink = payload.meetLink.trim();
  }
  const oldName = group.name;
  const oldSessionCount = group.sessionCount ?? 4;
  const oldMonthlyPackagePrice = group.monthlyPackagePrice;
  const oldPricePerSession = group.pricePerSession;
  const oldLessonDurationMinutes = group.lessonDurationMinutes ?? 60;
  const wasPerLesson = (group.paymentCycle === 'per_lesson' || group.paymentModel === 'per_session' || oldSessionCount <= 1);
  const becomesPerLesson = (updates.sessionCount ?? oldSessionCount) <= 1;
  // Review20 pass7 core #4: lengthening lessons is an overlap path —
  // updateGroup propagates the new duration to every upcoming lesson
  // with no conflict check, so 60->120min at 17:00 silently overlaps
  // the 18:00 group every week. Preflight an INCREASE before mutating
  // anything: upcoming materialized lessons at the new duration
  // against other groups' materialized + projected slots, plus the
  // standing slots over the next 8 weeks against projected slots
  // (the tail collision recurs past the materialized horizon).
  // Refuse atomically, naming the first collision ar/en/de.
  if (updates.lessonDurationMinutes !== undefined && updates.lessonDurationMinutes > oldLessonDurationMinutes) {
    const newDuration = updates.lessonDurationMinutes;
    // Pass8 #1: same-group makeup/locked occupants count (exact
    // same slot exempt) — checkOverlap alone ignores same-group.
    const { checkOverlapIncludingSameGroup } = await import('../utils/lessonUtils');
    const todayStr = todayLocalDateStr();
    // Pass8 #2: keep tombstones for projection suppression.
    const allLessonsWithTombstones = ctx.getFullLessonsSnapshot?.() ?? ctx.lessons ?? [];
    const allLessons = allLessonsWithTombstones.filter((l) => l && !l.deleted);
    const projectedCache = new Map<string, Lesson[]>();
    const projectedFor = (dateStr: string): Lesson[] => {
      let rows = projectedCache.get(dateStr);
      if (!rows) {
        rows = projectStandingGroupSlotsForDate(ctx.groups || [], dateStr, {
          // No excludeGroupId (pass8 #1): the group's OTHER standing
          // slot that day is an occupant at the new duration; the
          // exact slot is exempt in the including-same-group helper.
          explicitLessons: allLessonsWithTombstones,
        });
        projectedCache.set(dateStr, rows);
      }
      return rows;
    };
    let collision: { date: string; time: string; occupantName: string; occupantTime: string } | null = null;
    // Pass8 #4: updateGroup's sync map lengthens every upcoming
    // lesson except completed/cancelled/past — in-progress and
    // quiz/attendance-only locked lessons included. Probe that set.
    const willBeLengthened = (l: Lesson) =>
      l.groupId === group.id && !l.deleted && l.status !== 'completed' && l.status !== 'cancelled' && l.date >= todayStr;
    const findOccupant = (probe: { id: string; date: string; time: string; durationMinutes: number; groupId: string; status: string }) => {
      const adjust = (l: Lesson): Lesson =>
        willBeLengthened(l) ? { ...l, durationMinutes: newDuration } : l;
      return (
        allLessons.find((l) => l.id !== probe.id && l.status !== 'cancelled' && l.status !== 'completed'
          && !isPhantomLesson(l, ctx.students, ctx.groups)
          && checkOverlapIncludingSameGroup(probe, adjust(l))) ||
        projectedFor(probe.date).find((l) => checkOverlapIncludingSameGroup(probe, adjust(l)))
      );
    };
    const upcoming = allLessons
      .filter(willBeLengthened)
      .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
    for (const lesson of upcoming) {
      const probe = { id: lesson.id, date: lesson.date, time: lesson.time, durationMinutes: newDuration, groupId: group.id, status: 'scheduled' };
      const occupant = findOccupant(probe);
      if (occupant) {
        const occupantGroup = occupant.groupId ? findGroup(ctx, occupant.groupId) : undefined;
        collision = { date: lesson.date, time: lesson.time, occupantName: occupantGroup?.name || occupant.groupName || occupant.title || 'حصة أخرى', occupantTime: occupant.time };
        break;
      }
    }
    if (!collision) {
      const ownSlots = getGroupScheduleSlots(group);
      for (let offset = 0; offset < 56 && !collision; offset++) {
        const dateStr = addDaysToDateStr(todayStr, offset);
        if (!isDateMatchingGroupRecurrence(group.scheduleRecurrence, dateStr)) continue;
        const weekday = new Date(`${dateStr}T00:00:00`).getDay();
        for (const slot of ownSlots) {
          if (getDayNumber(slot.day) !== weekday) continue;
          const probe = { id: 'mcp_duration_probe', date: dateStr, time: slot.time, durationMinutes: newDuration, groupId: group.id, status: 'scheduled' };
          const occupant = findOccupant(probe);
          if (occupant) {
            const occupantGroup = occupant.groupId ? findGroup(ctx, occupant.groupId) : undefined;
            collision = { date: dateStr, time: slot.time, occupantName: occupantGroup?.name || occupant.groupName || occupant.title || 'حصة أخرى', occupantTime: occupant.time };
            break;
          }
        }
      }
    }
    if (collision) {
      return fail(
        `لا يمكن إطالة مدة حصة مجموعة ${group.name} من ${oldLessonDurationMinutes} إلى ${newDuration} دقيقة: حصة ${collision.date} الساعة ${collision.time} ستتعارض مع مجموعة ${collision.occupantName} الساعة ${collision.occupantTime}. لم يتم تغيير أي شيء. ` +
          `Refused: lengthening ${group.name} lessons from ${oldLessonDurationMinutes} to ${newDuration} minutes would overlap ${collision.occupantName} on ${collision.date} (${collision.time} vs ${collision.occupantTime}); nothing was changed. ` +
          `Abgelehnt: ${group.name} von ${oldLessonDurationMinutes} auf ${newDuration} Minuten zu verlängern würde sich am ${collision.date} mit ${collision.occupantName} überschneiden (${collision.time} vs. ${collision.occupantTime}); es wurde nichts geändert.`,
      );
    }
  }
  await ctx.updateGroup(group.id, updates);
  const changes: string[] = [];
  const fmt = (label: string, oldV: unknown, newV: unknown) => {
    if (String(oldV) !== String(newV)) changes.push(`${label}: ${oldV} ← ${newV}`);
  };
  if (updates.name !== undefined) fmt('الاسم', oldName, updates.name);
  if (updates.sessionCount !== undefined) fmt('عدد الحصص في الدورة', oldSessionCount, updates.sessionCount);
  if (updates.monthlyPackagePrice !== undefined) fmt('سعر الباقة', `${oldMonthlyPackagePrice} جنيه`, `${updates.monthlyPackagePrice} جنيه`);
  if (updates.pricePerSession !== undefined) fmt('سعر الحصة', `${oldPricePerSession ?? 0} جنيه`, `${updates.pricePerSession} جنيه`);
  if (updates.lessonDurationMinutes !== undefined) fmt('مدة الحصة', `${oldLessonDurationMinutes} دقيقة`, `${updates.lessonDurationMinutes} دقيقة`);
  if (updates.zoomLink !== undefined) changes.push('تم تحديث لينك زوم المجموعة');
  if (updates.meetLink !== undefined) changes.push('تم تحديث لينك Meet المجموعة');
  const flipNote = wasPerLesson !== becomesPerLesson
    ? (becomesPerLesson ? ' — تنبيه: المجموعة أصبحت بالحصة (per-lesson) بدل الباقة.' : ' — تنبيه: المجموعة أصبحت باقة بدل الدفع بالحصة.')
    : '';
  return {
    ok: true,
    message: `تم تعديل مجموعة ${updates.name ?? oldName} — ${changes.join(' · ') || 'لا تغييرات'}${flipNote}`,
  };
}

/**
 * Best-effort portal republish after a portal-visible student edit.
 * A republish failure must NEVER fail the command — the edit itself
 * already succeeded — so this returns the Arabic note to append to the
 * result message ('' when the request went through).
 */
async function requestPortalRepublishBestEffort(
  ctx: TeacherCommandContext,
  studentIds: string[],
  logTag: string,
): Promise<string> {
  try {
    const overrides = getOverrides(ctx);
    const republish =
      overrides.requestPortalRepublish ??
      (await import('../shared/portalPublishEvents')).requestPortalRepublish;
    republish({ studentIds });
    return '';
  } catch (err) {
    console.warn(
      `${logTag}: portal republish request failed (edit kept, will publish on next save):`,
      err,
    );
    return ' (تعذّر تحديث بوابة ولي الأمر تلقائيًا — سيصل التعديل مع تحديث البيانات التالي.)';
  }
}

/* ------------------------------------------------------------------ */
/* set_student_schools (school backfill, small batches)                */
/* ------------------------------------------------------------------ */

/**
 * Set the school of 1..SET_STUDENT_SCHOOLS_MAX_BATCH existing students
 * in one confirmed batch. ALL-OR-NOTHING: every entry is resolved and
 * checked BEFORE any updateStudent call, so an unknown, deleted or
 * archived student (archived = doesn't exist) refuses the WHOLE batch
 * and nothing changes — the caller fixes that entry and re-queues the
 * batch, instead of the teacher discovering a half-applied backfill.
 * A batch over the cap is refused whole too (never truncated): split
 * it into batches of at most the cap, one confirmation card each.
 */
async function execSetStudentSchools(
  payload: TeacherCommandPayloads['set_student_schools'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const entries = Array.isArray(payload.entries) ? payload.entries : [];
  if (entries.length < 1) return fail('لا توجد طلبة في الدفعة — أضف طالبًا واحدًا على الأقل.');
  if (entries.length > SET_STUDENT_SCHOOLS_MAX_BATCH) {
    return fail(
      `الدفعة كبيرة: ${entries.length} طالب، والحد الأقصى ${SET_STUDENT_SCHOOLS_MAX_BATCH} طلبة في بطاقة تأكيد واحدة — قسّمها إلى دفعات من ${SET_STUDENT_SCHOOLS_MAX_BATCH} أو أقل وأعد الإرسال. لم يتم تغيير أي شيء. ` +
        `Batch too large: ${entries.length} students, max ${SET_STUDENT_SCHOOLS_MAX_BATCH} per confirmation card — split it into batches of ${SET_STUDENT_SCHOOLS_MAX_BATCH} or fewer and resend. Nothing was changed.`,
    );
  }
  const seen = new Set<string>();
  const resolved: Array<{ student: Student; school: string }> = [];
  const unknownIds: string[] = [];
  const archivedNames: string[] = [];
  for (const entry of entries) {
    const studentId = asNonEmptyString(entry?.studentId);
    if (!studentId) return fail('كل عنصر في الدفعة يحتاج معرّف طالب (studentId). لم يتم تغيير أي شيء.');
    if (seen.has(studentId)) {
      return fail(`الطالب ${studentId} مكرر في نفس الدفعة — اذكره مرة واحدة فقط. لم يتم تغيير أي شيء.`);
    }
    seen.add(studentId);
    if (!isValidStudentSchool(entry?.school)) {
      return fail(`اسم المدرسة للطالب ${studentId} غير صحيح — نص غير فارغ حتى ${STUDENT_SCHOOL_MAX_CHARS} حرف. لم يتم تغيير أي شيء.`);
    }
    const student = findStudent(ctx, studentId);
    if (!student) {
      unknownIds.push(studentId);
      continue;
    }
    if (student.status === 'archived') {
      archivedNames.push(student.name);
      continue;
    }
    resolved.push({ student, school: (entry.school as string).trim() });
  }
  if (unknownIds.length > 0 || archivedNames.length > 0) {
    const problems: string[] = [];
    if (unknownIds.length > 0) problems.push(`طلبة غير موجودين: ${unknownIds.join('، ')}`);
    if (archivedNames.length > 0) problems.push(`طلبة مؤرشفون: ${archivedNames.join('، ')}`);
    return fail(`رفض الدفعة كلها (${problems.join('؛ ')}) — صحّح الدفعة وأعد إرسالها. لم يتم تغيير أي شيء.`);
  }
  const changes = resolved.map(
    ({ student, school }) =>
      `${student.name}: ${studentSchoolOf(student) || 'غير محددة'} ← ${truncateNote(school, 40)}`,
  );
  for (const { student, school } of resolved) {
    ctx.updateStudent(student.id, { school } as Partial<StudentWithSchool>);
  }
  const republishNote = await requestPortalRepublishBestEffort(
    ctx,
    resolved.map(({ student }) => student.id),
    'set_student_schools',
  );
  return {
    ok: true,
    message: `تم تسجيل مدارس ${resolved.length} طالب: ${changes.join('، ')}.${republishNote}`,
  };
}

/* ------------------------------------------------------------------ */
/* set_student_curriculums (curriculum type backfill, small batches)   */
/* ------------------------------------------------------------------ */

/**
 * Set the curriculum type of 1..SET_STUDENT_CURRICULUMS_MAX_BATCH
 * existing students in one confirmed batch. ALL-OR-NOTHING: every entry
 * is resolved and checked BEFORE any updateStudent call, so an unknown,
 * deleted or archived student (archived = doesn't exist) refuses the
 * WHOLE batch and nothing changes — the caller fixes that entry and
 * re-queues the batch, instead of the teacher discovering a
 * half-applied backfill. A batch over the cap is refused whole too
 * (never truncated): split it into batches of at most the cap, one
 * confirmation card each. Mirrors execSetStudentSchools.
 */
async function execSetStudentCurriculums(
  payload: TeacherCommandPayloads['set_student_curriculums'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const entries = Array.isArray(payload.entries) ? payload.entries : [];
  if (entries.length < 1) return fail('لا توجد طلبة في الدفعة — أضف طالبًا واحدًا على الأقل.');
  if (entries.length > SET_STUDENT_CURRICULUMS_MAX_BATCH) {
    return fail(
      `الدفعة كبيرة: ${entries.length} طالب، والحد الأقصى ${SET_STUDENT_CURRICULUMS_MAX_BATCH} طلبة في بطاقة تأكيد واحدة — قسّمها إلى دفعات من ${SET_STUDENT_CURRICULUMS_MAX_BATCH} أو أقل وأعد الإرسال. لم يتم تغيير أي شيء. ` +
        `Batch too large: ${entries.length} students, max ${SET_STUDENT_CURRICULUMS_MAX_BATCH} per confirmation card — split it into batches of ${SET_STUDENT_CURRICULUMS_MAX_BATCH} or fewer and resend. Nothing was changed.`,
    );
  }
  const seen = new Set<string>();
  const resolved: Array<{ student: Student; curriculumType: string }> = [];
  const unknownIds: string[] = [];
  const archivedNames: string[] = [];
  for (const entry of entries) {
    const studentId = asNonEmptyString(entry?.studentId);
    if (!studentId) return fail('كل عنصر في الدفعة يحتاج معرّف طالب (studentId). لم يتم تغيير أي شيء.');
    if (seen.has(studentId)) {
      return fail(`الطالب ${studentId} مكرر في نفس الدفعة — اذكره مرة واحدة فقط. لم يتم تغيير أي شيء.`);
    }
    seen.add(studentId);
    if (!isValidStudentCurriculumType(entry?.curriculumType)) {
      return fail(`نوع المنهج للطالب ${studentId} غير صحيح — نص غير فارغ حتى ${STUDENT_CURRICULUM_TYPE_MAX_CHARS} حرف. لم يتم تغيير أي شيء.`);
    }
    const student = findStudent(ctx, studentId);
    if (!student) {
      unknownIds.push(studentId);
      continue;
    }
    if (student.status === 'archived') {
      archivedNames.push(student.name);
      continue;
    }
    resolved.push({ student, curriculumType: (entry.curriculumType as string).trim() });
  }
  if (unknownIds.length > 0 || archivedNames.length > 0) {
    const problems: string[] = [];
    if (unknownIds.length > 0) problems.push(`طلبة غير موجودين: ${unknownIds.join('، ')}`);
    if (archivedNames.length > 0) problems.push(`طلبة مؤرشفون: ${archivedNames.join('، ')}`);
    return fail(`رفض الدفعة كلها (${problems.join('؛ ')}) — صحّح الدفعة وأعد إرسالها. لم يتم تغيير أي شيء.`);
  }
  const changes = resolved.map(
    ({ student, curriculumType }) =>
      `${student.name}: ${studentCurriculumTypeOf(student) || 'غير محدد'} ← ${truncateNote(curriculumType, 40)}`,
  );
  for (const { student, curriculumType } of resolved) {
    ctx.updateStudent(student.id, { curriculumType } as Partial<StudentWithSchool>);
  }
  const republishNote = await requestPortalRepublishBestEffort(
    ctx,
    resolved.map(({ student }) => student.id),
    'set_student_curriculums',
  );
  return {
    ok: true,
    message: `تم تسجيل أنواع مناهج ${resolved.length} طالب: ${changes.join('، ')}.${republishNote}`,
  };
}

/* ------------------------------------------------------------------ */
/* Dispatcher                                                          */
/* ------------------------------------------------------------------ */

export async function executeTeacherCommand(
  cmd: TeacherCommandDoc,
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  try {
    switch (cmd.type) {
      case 'promote_students':
        return await execPromoteStudents(cmd.payload as unknown as TeacherCommandPayloads['promote_students'], ctx, cmd.id);
      case 'change_group_time':
        return await execChangeGroupTime(cmd.payload as unknown as TeacherCommandPayloads['change_group_time'], ctx);
      case 'record_payment':
        return await execRecordPayment(cmd.payload as unknown as TeacherCommandPayloads['record_payment'], ctx);
      case 'create_homework':
        return await execCreateHomework(cmd.payload as unknown as TeacherCommandPayloads['create_homework'], ctx, cmd.id);
      case 'reschedule_lesson':
        return await execRescheduleLesson(cmd.payload as unknown as TeacherCommandPayloads['reschedule_lesson'], ctx);
      case 'cancel_lesson':
        return await execCancelLesson(cmd.payload as unknown as TeacherCommandPayloads['cancel_lesson'], ctx);
      case 'add_student':
        return await execAddStudent(cmd.payload as unknown as TeacherCommandPayloads['add_student'], ctx);
      case 'prepare_parent_reports':
        return await execPrepareParentReports(cmd.payload as unknown as TeacherCommandPayloads['prepare_parent_reports'], ctx);
      case 'generate_certificate':
        return await execGenerateCertificate(cmd.payload as unknown as TeacherCommandPayloads['generate_certificate'], ctx, cmd.id);
      case 'move_student_to_group':
        return await execMoveStudentToGroup(cmd.payload as unknown as TeacherCommandPayloads['move_student_to_group'], ctx);
      case 'extend_homework_deadline':
        return await execExtendHomeworkDeadline(cmd.payload as unknown as TeacherCommandPayloads['extend_homework_deadline'], ctx);
      case 'regenerate_portal_link':
        return await execRegeneratePortalLink(cmd.payload as unknown as TeacherCommandPayloads['regenerate_portal_link'], ctx);
      case 'send_payment_reminder':
        return await execSendPaymentReminder(cmd.payload as unknown as TeacherCommandPayloads['send_payment_reminder'], ctx);
      case 'block_date':
        return await execBlockDate(cmd.payload as unknown as TeacherCommandPayloads['block_date'], ctx);
      case 'create_learning_set':
        return await execCreateLearningSet(cmd.payload as unknown as TeacherCommandPayloads['create_learning_set'], ctx, cmd.id);
      case 'create_set':
        return await execCreateSet(cmd.payload as unknown as TeacherCommandPayloads['create_set'], ctx, cmd.id);
      case 'update_set':
        return await execUpdateSet(cmd.payload as unknown as TeacherCommandPayloads['update_set'], ctx);
      case 'add_set_words':
        return await execAddSetWords(cmd.payload as unknown as TeacherCommandPayloads['add_set_words'], ctx, cmd.id);
      case 'update_set_word':
        return await execUpdateSetWord(cmd.payload as unknown as TeacherCommandPayloads['update_set_word'], ctx);
      case 'delete_set_word':
        return await execDeleteSetWord(cmd.payload as unknown as TeacherCommandPayloads['delete_set_word'], ctx);
      case 'update_payment_record':
        return await execUpdatePaymentRecord(cmd.payload as unknown as TeacherCommandPayloads['update_payment_record'], ctx);
      case 'delete_payment_record':
        return await execDeletePaymentRecord(cmd.payload as unknown as TeacherCommandPayloads['delete_payment_record'], ctx);
      case 'update_student':
        return await execUpdateStudent(cmd.payload as unknown as TeacherCommandPayloads['update_student'], ctx);
      case 'cancel_pending_command':
        return await execCancelPendingCommand(cmd.payload as unknown as TeacherCommandPayloads['cancel_pending_command'], ctx, cmd);
      case 'complete_lesson':
        return await execCompleteLesson(cmd.payload as unknown as TeacherCommandPayloads['complete_lesson'], ctx);
      case 'publish_portal_snapshot':
        return await execPublishPortalSnapshot(cmd.payload as unknown as TeacherCommandPayloads['publish_portal_snapshot'], ctx, cmd);
      case 'add_lesson':
        return await execAddLesson(cmd.payload as unknown as TeacherCommandPayloads['add_lesson'], ctx);
      case 'delete_lesson':
        return await execDeleteLesson(cmd.payload as unknown as TeacherCommandPayloads['delete_lesson'], ctx);
      case 'edit_group':
        return await execEditGroup(cmd.payload as unknown as TeacherCommandPayloads['edit_group'], ctx);
      case 'set_student_schools':
        return await execSetStudentSchools(cmd.payload as unknown as TeacherCommandPayloads['set_student_schools'], ctx);
      case 'set_student_curriculums':
        return await execSetStudentCurriculums(cmd.payload as unknown as TeacherCommandPayloads['set_student_curriculums'], ctx);
      default:
        return { ok: false, message: 'unknown command type' };
    }
  } catch (err) {
    return { ok: false, message: `تعذر تنفيذ الأمر: ${err instanceof Error ? err.message : 'خطأ غير معروف'}` };
  }
}
