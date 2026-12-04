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
 * - NEVER delete a student/group/lesson/set. NEVER send WhatsApp/email.
 * - Push 19: update/delete payment record reuse ctx.updateFullPaymentsStorage
 *   (fail honestly when the seam is absent); a 0 amount can NEVER be paid
 *   (it flips the record to pending and clears paidDate); below due on a
 *   paid record -> partial. delete soft-deletes (deleted: true); the
 *   record's lessons become unpaid, but a lesson REPORT that still says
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
import { TEACHER_COMMANDS_COLLECTION, TYPE_LABELS_AR } from '../shared/teacherCommands';
import type { GradeLevel, Group, GroupScheduleSlot, GroupWeeklySession, Lesson, PaymentRecord, Student, TeacherProfile } from '../types';
import { getDayNumber, NUM_TO_SHORT_DAY } from '../utils/scheduleUtils';
import { resolveActiveWeeklySessionForLesson } from '../services/zoomSessionStandardizer';
import { isMeetGroup } from '../utils/groupPlatformUtils';
import type { CertificateRecord } from '../types';
import type { HomeworkAssignment, HomeworkContentSource } from '../shared/homeworkTypes';
import type { LernstudioItem, LernstudioSet, LernstudioSetKind } from '../types/lernstudio';
import type { PendingDispatchMessage } from '../utils/whatsappQueueUtils';
import { openCourseLevelForStudent as openCourseLevelForStudentReal } from '../shared/courseLevelUnlocks';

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
  buildQueueMessageForStudent?: (
    student: Student,
    lesson: Lesson,
    profile: TeacherProfile | null,
    options: { templateType: string; group?: Group },
  ) => string;
  buildPaymentReminderMessage?: (cycle: {
    studentName: string;
    groupName: string;
    amountDue: number;
    cycleLength: number;
  }) => string;
  getDuePaymentReminders?: (
    students: Student[],
    groups: Group[],
    lessons: Lesson[],
    payments: PaymentRecord[],
  ) => Array<{
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    cycleLength: number;
    amountDue: number;
    lessonDates: string[];
    lessonIds: string[];
  }>;
  enqueuePendingDispatchMessage?: (
    entry: Omit<PendingDispatchMessage, 'id' | 'createdAt' | 'status'>,
  ) => PendingDispatchMessage;
  downloadCertificatePDF?: (cert: Partial<CertificateRecord>) => Promise<{ success: boolean; path?: string }>;
  regenerateParentPortalToken?: (studentId: string) => Promise<string>;
  openCourseLevelForStudent?: (studentId: string, level: 'B1' | 'B2') => void;
  /**
   * W5: ask the portal snapshot publisher for a republish pass after
   * `open_level_for_student` (the hook debounces ~5s and hash-dedupes,
   * so only the unlocked student's changed snapshot is written).
   * Tests inject a spy here; production falls back to the lazy import
   * of requestPortalRepublish from portalPublishEvents.
   */
  requestPortalRepublish?: () => void;
  findCourseLessonTitle?: (lessonId: string) => Promise<string | null>;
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
  /** Push 16: PATCH one rescheduled lesson's Zoom meeting (same meeting/link). */
  patchZoomMeetingForReschedule?: (params: {
    session: GroupWeeklySession;
    newDate: string;
    newTime: string;
    durationMinutes: number;
    timezone?: string;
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

export function buildGroupTimeChangeSlots(group: Group, weekday: number, time: string): GroupTimeChangeSlots {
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
  const parts = String(time || '').trim().split(':');
  if (parts.length < 2) return String(time || '').trim();
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return String(time || '').trim();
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
): Promise<TeacherCommandResult> {
  const except = new Set(payload.exceptStudentIds || []);
  let promoted = 0;
  let keptGrade12 = 0;
  let keptKlasse5 = 0;
  let skippedCefr = 0;
  let skippedUnknown = 0;
  for (const student of ctx.students) {
    if (student.deleted || except.has(student.id)) continue;
    const { next, reason } = nextGrade(student.grade);
    if (!next) {
      if (reason === 'grade12') keptGrade12++;
      else if (reason === 'klasse5') keptKlasse5++;
      else if (reason === 'cefr') skippedCefr++;
      else skippedUnknown++;
      continue;
    }
    ctx.updateStudent(student.id, { grade: next as GradeLevel });
    promoted++;
  }
  const parts = [`تم ترقية ${promoted} طالباً إلى الصف التالي`];
  if (keptGrade12 > 0) parts.push(`بقي ${keptGrade12} في Grade 12 (لا يوجد صف أعلى)`);
  if (keptKlasse5 > 0) parts.push(`بقي ${keptKlasse5} في Klasse 5 (لا يوجد ترقية رقمية)`);
  if (skippedCefr > 0) parts.push(`تم تخطي ${skippedCefr} بمستويات CEFR (ليست صفوفاً مدرسية)`);
  if (skippedUnknown > 0) parts.push(`تم تخطي ${skippedUnknown} بصف غير معروف`);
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
  const todayStr = todayLocalDateStr();

  // 1. Fixed slots: EXACTLY ONE slot per weekday (Arabic-aware match).
  //    The old code appended a second Friday slot for 'Fr'/'الجمعة'
  //    groups, which made every regeneration recreate the old-time
  //    lessons forever. This also repairs already-broken groups: their
  //    stale slot is dropped here, so nothing can regenerate it again.
  const slots = buildGroupTimeChangeSlots(group, weekday, time);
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
  const before = (ctx.getFullLessonsSnapshot?.() ?? ctx.lessons ?? []).filter((l) => l && !l.deleted);
  const futureGroupLessons = before.filter(
    (l) => l.groupId === group.id && l.status === 'scheduled' && l.date >= todayStr,
  );
  const plannedOccupancy = new Map<string, string>();
  for (const l of futureGroupLessons) {
    if (slotMatches(l)) plannedOccupancy.set(`${l.date}_${normalizeHm(l.time)}`, l.id);
  }
  let movedCount = 0;
  let deletedDupCount = 0;
  const conflicts: string[] = [];
  const movedLessons: Lesson[] = [];
  const toMove = futureGroupLessons
    .filter((l) => !slotMatches(l))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.time < b.time ? -1 : 1)));
  for (const lesson of toMove) {
    const newTime = newTimeForWeekday(lesson.date);
    if (newTime === null) continue; // Weekday left the schedule: deleteFuture below handles it.
    const targetKey = `${lesson.date}_${newTime}`;
    const occupantId = plannedOccupancy.get(targetKey);
    if (occupantId && occupantId !== lesson.id) {
      const occupant = before.find((l) => l.id === occupantId);
      if (occupant && isFreshLesson(occupant) && ctx.deleteLesson) {
        // Already-broken group: a fresh regenerated duplicate sits on the
        // new slot. Remove it so the ORIGINAL record can move in.
        await ctx.deleteLesson(occupant.id);
        deletedDupCount++;
        plannedOccupancy.delete(targetKey);
      } else {
        conflicts.push(`${lesson.date} ${lesson.time}`);
        continue;
      }
    }
    await ctx.updateLesson(lesson.id, { time: newTime });
    movedCount++;
    movedLessons.push({ ...lesson, time: newTime });
    plannedOccupancy.set(targetKey, lesson.id);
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
    (l) => l.groupId === group.id && l.status === 'scheduled' && l.date >= todayStr && !slotMatches(l),
  );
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
    const originalLesson =
      futureGroupLessons
        .filter((l) => new Date(`${l.date}T00:00:00`).getDay() === weekday)
        .sort((a, b) => (a.date < b.date ? -1 : 1))[0] ?? null;
    const session =
      (originalLesson
        ? resolveActiveWeeklySessionForLesson({ group, lesson: originalLesson, groupWeeklySessions: sessions })
        : null) ??
      resolveActiveWeeklySessionForLesson({ group, groupWeeklySessions: sessions, targetDay: weekday, targetTime: group.scheduleTime });
    if (session) {
      const nearestDate =
        movedLessons
          .filter((l) => new Date(`${l.date}T00:00:00`).getDay() === weekday)
          .sort((a, b) => (a.date < b.date ? -1 : 1))[0]?.date ?? nextWeekdayDate(weekday, todayStr);
      const updatedSession: GroupWeeklySession = {
        ...session,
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
      const zoomRes = await patchZoomForReschedule(ctx, {
        session: updatedSession,
        newDate: nearestDate,
        newTime: time,
        durationMinutes: group.lessonDurationMinutes || session.durationMinutes || 60,
        timezone: session.timezone,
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
    } else if (sessions.some((s) => s && !s.deleted && s.groupId === group.id && s.weekday === weekday && s.meetingSource === 'zoom_api')) {
      zoomNote = ' ملاحظة: لم يتم العثور على اجتماع Zoom مرتبط بهذا الميعاد — راجع إعدادات Zoom للمجموعة.';
    }
  }

  const parts = [
    `تم تغيير ميعاد مجموعة ${group.name} إلى يوم ${AR_DAY_NAMES[weekday]} الساعة ${time}، وتم تجديد الحصص القادمة لمدة 8 أسابيع.`,
  ];
  if (movedCount > 0) parts.push(`تم نقل ${movedCount} ${movedCount === 1 ? 'حصة' : 'حصص'} إلى الميعاد الجديد دون تغيير أرقام الحصص.`);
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
  const ok = leftovers.length === 0 && remainingConflicts.length === 0 && duplicateSlots === 0;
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
  params: { session: GroupWeeklySession; newDate: string; newTime: string; durationMinutes: number; timezone?: string },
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
  const group = findGroup(ctx, student.groupId);
  const groupId = group?.id ?? student.groupId;
  const groupName = group?.name ?? '';

  // An existing open cycle record for this student (same group first)
  // is settled through markCyclePaymentPaid (it accumulates partials and
  // only flips to 'paid' when fully covered). Otherwise a standalone
  // paid record is created. The amount comes ONLY from the payload.
  const openRecord = ctx.payments
    .filter(
      (p) =>
        !p.deleted &&
        p.studentId === studentId &&
        (p.status === 'pending' || p.status === 'partial' || p.status === 'due' || p.status === 'not_paid') &&
        (p.amountDue ?? 0) > 0,
    )
    .sort((a, b) => {
      const aSame = a.groupId === groupId ? 0 : 1;
      const bSame = b.groupId === groupId ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      return String(b.dueDate || '').localeCompare(String(a.dueDate || ''));
    })[0];

  const today = todayLocalDateStr();
  if (openRecord) {
    const lessonIds = [
      ...(Array.isArray(openRecord.lessonIds) ? openRecord.lessonIds : []),
      ...(openRecord.lessonId ? [openRecord.lessonId] : []),
    ].filter(Boolean);
    const res = await ctx.markCyclePaymentPaid({
      studentId: student.id,
      studentName: student.name,
      groupId,
      groupName,
      amountDue: openRecord.amountDue,
      amountPaid: amount,
      lessonDates: openRecord.lessonDates || [],
      lessonIds,
      existingPaymentRecordId: openRecord.id,
      notes: notes || `دفعة ${amount} جنيه`,
    });
    if (!res.ok) return fail('تعذر تسجيل الدفع — لم يتم حفظ أي مبلغ.');
    return { ok: true, message: `تم تسجيل دفع ${amount} جنيه للطالب ${student.name}.` };
  }

  // GUARD (push 17 — one lesson = one payment record): the open-record
  // lookup above only finds unpaid records, so a second approval (or a
  // re-run) of the same payment would mint a twin record. The MCP payload
  // carries no lessonIds, so match on what it does carry: if this student
  // already has a non-deleted PAID record with the same amount and the
  // same paid date (today), the payment is already recorded — refuse
  // instead of creating a duplicate. A 0 amount can never be marked paid
  // (validated above).
  const alreadyRecorded = ctx.payments.find(p =>
    p && !p.deleted && p.studentId === studentId && p.status === 'paid' &&
    Number(p.amountPaid || 0) === amount && p.paidDate === today
  );
  if (alreadyRecorded) {
    return fail(`الدفع مسجَّل بالفعل للطالب ${student.name} (${amount} جنيه اليوم) — لم يتم إنشاء سجل ثانٍ.`);
  }

  ctx.addPaymentRecord({
    studentId: student.id,
    studentName: student.name,
    groupId,
    groupName,
    amountDue: amount,
    amountPaid: amount,
    remainingBalance: 0,
    dueDate: today,
    paidDate: today,
    status: 'paid',
    paymentType: 'lesson_fee',
    ...(method ? { paymentMethod: method } : {}),
    notes: notes || `دفعة ${amount} جنيه`,
    createdAt: new Date().toISOString(),
  });
  return { ok: true, message: `تم تسجيل دفع ${amount} جنيه للطالب ${student.name}.` };
}

/* ------------------------------------------------------------------ */
/* Homework helpers (create_homework / assign_course_lesson /          */
/* extend_homework_deadline share the app's save path)                 */
/* ------------------------------------------------------------------ */

interface HomeworkServiceSet {
  createHomeworkIds: () => { id: string; shortId: string; shareToken: string };
  saveAssignmentWithConfirmation: NonNullable<TeacherCommandServiceOverrides['saveAssignmentWithConfirmation']>;
  saveLocalAssignment: NonNullable<TeacherCommandServiceOverrides['saveLocalAssignment']>;
  getLocalAssignments: NonNullable<TeacherCommandServiceOverrides['getLocalAssignments']>;
}

async function resolveHomeworkServices(ctx: TeacherCommandContext): Promise<HomeworkServiceSet> {
  const overrides = getOverrides(ctx);
  if (
    overrides.createHomeworkIds &&
    overrides.saveAssignmentWithConfirmation &&
    overrides.saveLocalAssignment &&
    overrides.getLocalAssignments
  ) {
    return {
      createHomeworkIds: overrides.createHomeworkIds,
      saveAssignmentWithConfirmation: overrides.saveAssignmentWithConfirmation,
      saveLocalAssignment: overrides.saveLocalAssignment,
      getLocalAssignments: overrides.getLocalAssignments,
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
    targetStudents = ctx.students.filter((s) => !s.deleted && s.groupId === targetGroup!.id);
  } else if (studentIds && studentIds.length > 0) {
    const found: Student[] = [];
    for (const sid of studentIds) {
      const st = findStudent(ctx, sid);
      if (!st) return { audience: null, error: 'أحد الطلبة المحددين غير موجود.' };
      found.push(st);
    }
    targetStudents = found;
    targetGroup = found[0] ? findGroup(ctx, found[0].groupId) : undefined;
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
): Promise<TeacherCommandResult> {
  const sets = getLernstudioSets(ctx);
  const set = sets.find((s) => s.id === payload.setId && !s.deleted);
  if (!set) return fail('السيت التعليمي غير موجود.');
  const { audience, error } = resolveHomeworkAudience(ctx, payload.groupId, payload.studentIds);
  if (!audience || error) return fail(error || 'تعذر تحديد المستلمين.');
  const services = await resolveHomeworkServices(ctx);
  const ids = services.createHomeworkIds();
  const title = payload.title?.trim() || `واجب: ${set.title}`;
  const items = Array.isArray(set.items) ? set.items : [];
  const assignment: HomeworkAssignment = {
    id: ids.id,
    shortId: ids.shortId,
    shareToken: ids.shareToken,
    title,
    contentSource: mapSetKindToContentSource(set.setKind),
    setId: set.id,
    setSnapshot: {
      id: set.id,
      title: set.title,
      category: set.category || set.topic || '',
      ...(set.setKind ? { setKind: set.setKind } : {}),
      ...(set.level ? { level: set.level } : {}),
      items,
    },
    selectedItemIds: items.map((it) => it.id),
    allowedGameModes: ['classic_quiz'],
    questionCount: items.length,
    targetQuestionCount: items.length,
    flowMode: 'teacher_then_quiz',
    maxAttempts: 3,
    allowReplay: true,
    ...(payload.dueDate && isValidDateStr(payload.dueDate)
      ? { dueDate: payload.dueDate, deadline: new Date(`${payload.dueDate}T00:00:00`).toISOString() }
      : {}),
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
    return { ok: true, message: `تم إنشاء الواجب «${title}» (معرّف ${saved.id}).` };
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
  // Keep the original time-of-day; only the date moves.
  ctx.updateLesson(lesson.id, { date: payload.newDate });
  return { ok: true, message: `تم تأجيل الحصة من ${lesson.date} إلى ${payload.newDate} (الوقت ${lesson.time} كما هو).` };
}

async function execCancelLesson(
  payload: TeacherCommandPayloads['cancel_lesson'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const lesson = findLesson(ctx, payload.lessonId);
  if (!lesson) return fail('الحصة غير موجودة.');
  if (lesson.status === 'cancelled') return fail('الحصة ملغاة بالفعل.');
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

async function execAddStudent(
  payload: TeacherCommandPayloads['add_student'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const name = asNonEmptyString(payload.name);
  if (!name) return fail('اسم الطالب مطلوب.');
  // Parent phone is required by the app's own rule for adding a student.
  const parentPhone = asNonEmptyString(payload.parentPhone);
  if (!parentPhone) return fail('رقم هاتف ولي الأمر مطلوب لإضافة الطالب.');
  if (!ALL_GRADES.includes(payload.grade)) return fail('الصف الدراسي غير صحيح.');
  if (payload.groupId) {
    const group = findGroup(ctx, payload.groupId);
    if (!group) return fail('المجموعة غير موجودة.');
  }
  const duplicate = ctx.students.find(
    (s) => !s.deleted && (s.name || '').trim().toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) return fail(`يوجد طالب بنفس الاسم بالفعل (${duplicate.name}).`);
  const created = ctx.addStudent({
    name,
    grade: payload.grade,
    groupId: payload.groupId ?? '',
    // The MCP payload carries no parent name / student phone: the app's
    // own type requires both fields, so they default to '' (the modal
    // derives a parent name from the relation, which the command lacks).
    parentName: '',
    parentPhone,
    studentPhone: payload.phone ?? '',
    ...(payload.phone ? { phone: payload.phone } : {}),
  });
  return { ok: true, message: `تمت إضافة الطالب ${name} (معرّف ${created.id}).` };
}

/* ------------------------------------------------------------------ */
/* Dispatch-queue helpers (QUEUE ONLY — never send)                    */
/* ------------------------------------------------------------------ */

async function resolveQueueServices(ctx: TeacherCommandContext): Promise<{
  buildQueueMessageForStudent: NonNullable<TeacherCommandServiceOverrides['buildQueueMessageForStudent']>;
  buildPaymentReminderMessage: NonNullable<TeacherCommandServiceOverrides['buildPaymentReminderMessage']>;
  enqueuePendingDispatchMessage: NonNullable<TeacherCommandServiceOverrides['enqueuePendingDispatchMessage']>;
}> {
  const overrides = getOverrides(ctx);
  if (overrides.buildQueueMessageForStudent && overrides.buildPaymentReminderMessage && overrides.enqueuePendingDispatchMessage) {
    return {
      buildQueueMessageForStudent: overrides.buildQueueMessageForStudent,
      buildPaymentReminderMessage: overrides.buildPaymentReminderMessage,
      enqueuePendingDispatchMessage: overrides.enqueuePendingDispatchMessage,
    };
  }
  const mod = await import('../utils/whatsappQueueUtils');
  return {
    buildQueueMessageForStudent: overrides.buildQueueMessageForStudent ?? (mod.buildQueueMessageForStudent as never),
    buildPaymentReminderMessage: overrides.buildPaymentReminderMessage ?? (mod.buildPaymentReminderMessage as never),
    enqueuePendingDispatchMessage:
      overrides.enqueuePendingDispatchMessage ?? mod.enqueuePendingDispatchMessage,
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
  const { buildQueueMessageForStudent, enqueuePendingDispatchMessage } = await resolveQueueServices(ctx);
  const profile = getTeacherProfile(ctx);
  const seenStudents = new Set<string>();
  let queued = 0;
  for (const lesson of lessons) {
    const group = findGroup(ctx, lesson.groupId);
    const students = ctx.students.filter((s) => !s.deleted && s.groupId === lesson.groupId);
    for (const student of students) {
      if (seenStudents.has(student.id)) continue;
      seenStudents.add(student.id);
      const message = buildQueueMessageForStudent(student, lesson, profile, {
        templateType: 'egyptian',
        group,
      });
      enqueuePendingDispatchMessage({
        kind: 'parent_report',
        studentId: student.id,
        studentName: student.name,
        groupId: lesson.groupId,
        groupName: group?.name,
        lessonId: lesson.id,
        dateStr,
        message,
      });
      queued++;
    }
  }
  if (queued === 0) return fail(`لا يوجد طلبة في حصص ${dateStr} لتجهيز تقاريرهم.`);
  return {
    ok: true,
    message: `تم تجهيز ${queued} تقريراً لأولياء الأمور في طابور الإرسال لتاريخ ${dateStr} — لم يُرسل شيء.`,
  };
}

/* ------------------------------------------------------------------ */
/* 9. generate_certificate (build the PDF only — NEVER send)           */
/* ------------------------------------------------------------------ */

async function execGenerateCertificate(
  payload: TeacherCommandPayloads['generate_certificate'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const student = findStudent(ctx, payload.studentId);
  if (!student) return fail('الطالب غير موجود.');
  const group = findGroup(ctx, student.groupId);
  // Attendance counts — same formula as StudentProfileModal: completed
  // lessons with a report; per-student status, else the lesson-wide
  // status, else 'present'.
  const studentLessons = ctx.lessons.filter(
    (l) => !l.deleted && (l.groupId === student.groupId || l.studentId === student.id),
  );
  const completed = studentLessons.filter((l) => l.status === 'completed' && l.report);
  const statusOf = (l: Lesson): 'present' | 'late' | 'absent' => {
    const perStudent = l.report?.studentAttendance?.[student.id];
    if (perStudent === 'present' || perStudent === 'late' || perStudent === 'absent') return perStudent;
    const wide = l.report?.attendanceStatus;
    if (wide === 'present' || wide === 'late' || wide === 'absent') return wide;
    return 'present';
  };
  const presentCount = completed.filter((l) => statusOf(l) === 'present').length;
  const lateCount = completed.filter((l) => statusOf(l) === 'late').length;
  const absentCount = completed.filter((l) => statusOf(l) === 'absent').length;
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
  // German certificates need a Latin/transliterated name; without one the
  // app falls back to an Arabic certificate (uses the student's own name).
  const latinName = (student.certificateName || '').trim();
  const language = latinName ? 'de' : 'ar';
  const recipientName = latinName || student.name;
  const cert: Partial<CertificateRecord> = {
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
  };

  const overrides = getOverrides(ctx);
  let downloadCertificatePDF = overrides.downloadCertificatePDF;
  if (!downloadCertificatePDF) {
    const mod = await import('../utils/certificateExportUtils');
    downloadCertificatePDF = mod.downloadCertificatePDF;
  }
  let res: { success: boolean; path?: string };
  try {
    res = await downloadCertificatePDF(cert);
  } catch (err) {
    return fail(`تعذر إنشاء الشهادة: ${err instanceof Error ? err.message : 'خطأ غير معروف'}`);
  }
  if (!res.success) return fail('تعذر إنشاء ملف الشهادة PDF.');
  return { ok: true, message: `تم إنشاء شهادة PDF للطالب ${student.name} — لم تُرسل لأحد.` };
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
  const group = findGroup(ctx, payload.toGroupId);
  if (!group) return fail('المجموعة المستهدفة غير موجودة.');
  if (student.groupId === group.id) return fail(`الطالب ${student.name} في مجموعة ${group.name} بالفعل.`);
  ctx.moveStudent(student.id, group.id);
  return { ok: true, message: `تم نقل الطالب ${student.name} إلى مجموعة ${group.name}.` };
}

/* ------------------------------------------------------------------ */
/* 11. assign_course_lesson                                            */
/* ------------------------------------------------------------------ */

const COURSE_LESSON_ID_RE = /^l\d+$/;

async function resolveCourseLessonTitle(
  ctx: TeacherCommandContext,
  lessonId: string,
): Promise<string | null> {
  const overrides = getOverrides(ctx);
  if (overrides.findCourseLessonTitle) return overrides.findCourseLessonTitle(lessonId);
  try {
    const mod = await import('../course/data');
    const lessons = (mod as { LESSONS?: Array<{ id: string; title?: { ar?: string; en?: string } | string }> }).LESSONS;
    const found = Array.isArray(lessons) ? lessons.find((l) => l.id === lessonId) : undefined;
    if (!found?.title) return null;
    if (typeof found.title === 'string') return found.title;
    return found.title.ar || found.title.en || null;
  } catch {
    return null;
  }
}

async function execAssignCourseLesson(
  payload: TeacherCommandPayloads['assign_course_lesson'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  if (!COURSE_LESSON_ID_RE.test(payload.lessonId || '')) {
    return fail('معرّف درس الكورس غير صحيح — يجب أن يكون مثل l351.');
  }
  if (!payload.studentId && !payload.groupId) {
    return fail('حدد الطالب أو المجموعة لتكليف درس الكورس.');
  }
  let audience: { audienceMode: 'group'; groupId: string; groupName?: string; assignedStudents: Array<{ id: string; name: string; groupId: string }> } | null = null;
  if (payload.studentId) {
    const st = findStudent(ctx, payload.studentId);
    if (!st) return fail('الطالب غير موجود.');
    const grp = findGroup(ctx, st.groupId);
    audience = {
      audienceMode: 'group',
      groupId: st.groupId,
      groupName: grp?.name,
      assignedStudents: [{ id: st.id, name: st.name, groupId: st.groupId }],
    };
  } else {
    const resolved = resolveHomeworkAudience(ctx, payload.groupId, undefined);
    if (!resolved.audience || resolved.error) return fail(resolved.error || 'تعذر تحديد المستلمين.');
    audience = resolved.audience;
  }
  const lessonTitle = (await resolveCourseLessonTitle(ctx, payload.lessonId)) || `درس ${payload.lessonId}`;
  const services = await resolveHomeworkServices(ctx);
  const ids = services.createHomeworkIds();
  const title = `واجب كورس: ${lessonTitle}`;
  const assignment: HomeworkAssignment = {
    id: ids.id,
    shortId: ids.shortId,
    shareToken: ids.shareToken,
    title,
    contentSource: 'course_lesson',
    courseLessonId: payload.lessonId,
    setSnapshot: {
      id: `course_${payload.lessonId}`,
      title: lessonTitle,
      courseLessonId: payload.lessonId,
      items: [],
    },
    selectedItemIds: [],
    allowedGameModes: ['classic_quiz'],
    questionCount: 0,
    targetQuestionCount: 0,
    flowMode: 'teacher_then_quiz',
    maxAttempts: 3,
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
    return { ok: true, message: `تم تكليف درس الكورس «${lessonTitle}» كواجب (معرّف ${saved.id}).` };
  } catch (err) {
    return fail(`تعذر تكليف درس الكورس: ${err instanceof Error ? err.message : 'خطأ غير معروف'}`);
  }
}

/* ------------------------------------------------------------------ */
/* 12. extend_homework_deadline                                        */
/* ------------------------------------------------------------------ */

async function execExtendHomeworkDeadline(
  payload: TeacherCommandPayloads['extend_homework_deadline'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  if (!isValidDateStr(payload.newDueDate)) {
    return fail('التاريخ الجديد غير صحيح — استخدم صيغة YYYY-MM-DD.');
  }
  const services = await resolveHomeworkServices(ctx);
  const assignments = services.getLocalAssignments();
  const assignment = assignments.find((a) => a.id === payload.assignmentId);
  if (!assignment) return fail('الواجب غير موجود.');
  const updated: HomeworkAssignment = {
    ...assignment,
    dueDate: payload.newDueDate,
    deadline: new Date(`${payload.newDueDate}T00:00:00`).toISOString(),
    updatedAt: Date.now(),
  };
  services.saveLocalAssignment(updated, true, { throwOnError: true });
  return { ok: true, message: `تم مدّ ميعاد تسليم الواجب «${assignment.title}» إلى ${payload.newDueDate}.` };
}

/* ------------------------------------------------------------------ */
/* 13. open_level_for_student                                          */
/* ------------------------------------------------------------------ */

async function execOpenLevelForStudent(
  payload: TeacherCommandPayloads['open_level_for_student'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  if (payload.level !== 'B1' && payload.level !== 'B2') {
    return fail('المستوى غير صحيح — يمكن فتح B1 أو B2 فقط.');
  }
  const student = findStudent(ctx, payload.studentId);
  if (!student) return fail('الطالب غير موجود.');
  const overrides = getOverrides(ctx);
  const opener = overrides.openCourseLevelForStudent ?? openCourseLevelForStudentReal;
  opener(student.id, payload.level);
  // Best-effort snapshot republish (W5): the unlock lives in the
  // teacher's LOCAL store until the next snapshot publish, and the
  // parent's browser only learns it from the snapshot (via
  // course-identity). Ask the publisher hook for a republish pass —
  // it debounces ~5s and hash-dedupes, so only this student's
  // (changed) snapshot is actually written. The trigger is the
  // publisher's own exposed entry point (requestPortalRepublish, the
  // same one AppContext fires after a lesson save/cancel) — NOT a new
  // per-student publish call: the executor's context carries no
  // ownerUid / weekly sessions, so the direct per-student publisher
  // (publishParentPortalSnapshotForStudentNow) cannot be invoked
  // correctly from here. A republish failure must NEVER fail the
  // command: the unlock itself already succeeded, and the next lesson
  // save/cancel (or manual "حدّث البيانات الآن") publishes it.
  let republishNote = '';
  try {
    const republish =
      overrides.requestPortalRepublish ??
      (await import('../shared/portalPublishEvents')).requestPortalRepublish;
    republish();
  } catch (err) {
    console.warn(
      'open_level_for_student: portal republish request failed (unlock kept, will publish on next save):',
      err
    );
    republishNote =
      ' (تعذّر تحديث بوابة ولي الأمر تلقائيًا — سيصل الفتح مع تحديث البيانات التالي.)';
  }
  return { ok: true, message: `تم فتح مستوى ${payload.level} في الكورس للطالب ${student.name}.${republishNote}` };
}

/* ------------------------------------------------------------------ */
/* 14. regenerate_portal_link (NEVER return the token value)           */
/* ------------------------------------------------------------------ */

async function execRegeneratePortalLink(
  payload: TeacherCommandPayloads['regenerate_portal_link'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const student = findStudent(ctx, payload.studentId);
  if (!student) return fail('الطالب غير موجود.');
  const overrides = getOverrides(ctx);
  let regen = overrides.regenerateParentPortalToken;
  if (!regen) {
    const mod = await import('../shared/parentPortalService');
    regen = mod.regenerateParentPortalToken;
  }
  // The new token is intentionally discarded — the result must never
  // contain it; the teacher opens the portal link from the app.
  await regen(student.id);
  return { ok: true, message: `تم تجديد الرابط الخاص ببورتال الطالب ${student.name}.` };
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
  const cycles = getDue(ctx.students, ctx.groups, ctx.lessons, ctx.payments);
  const cycle = cycles.find((c) => c.studentId === student.id);
  if (!cycle) return fail(`لا يوجد مبلغ مستحق على الطالب ${student.name} حالياً.`);
  if (!(cycle.amountDue > 0)) return fail(`لا يوجد مبلغ مستحق على الطالب ${student.name} حالياً.`);
  const { buildPaymentReminderMessage, enqueuePendingDispatchMessage } = await resolveQueueServices(ctx);
  const message = buildPaymentReminderMessage({
    studentName: cycle.studentName,
    groupName: cycle.groupName,
    amountDue: cycle.amountDue,
    cycleLength: cycle.cycleLength,
  });
  enqueuePendingDispatchMessage({
    kind: 'payment_reminder',
    studentId: student.id,
    studentName: student.name,
    groupId: cycle.groupId,
    groupName: cycle.groupName,
    dateStr: todayLocalDateStr(),
    message,
  });
  return {
    ok: true,
    message: `تم تجهيز تذكير بالدفع للطالب ${student.name} (${cycle.amountDue} جنيه) في طابور الإرسال — لم يُرسل شيء.`,
  };
}

/* ------------------------------------------------------------------ */
/* 16. block_date                                                      */
/* ------------------------------------------------------------------ */

async function execBlockDate(
  payload: TeacherCommandPayloads['block_date'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  if (!isValidDateStr(payload.date)) {
    return fail('التاريخ غير صحيح — استخدم صيغة YYYY-MM-DD.');
  }
  // Design choice: the app has NO holidays/blocked-dates store, so a
  // blocked day is implemented by cancelling that date's scheduled
  // lessons (notes = reason). Completed lessons are never touched.
  const reason = payload.reason?.trim() || 'يوم إجازة';
  const todays = ctx.lessons.filter((l) => !l.deleted && l.date === payload.date);
  let cancelled = 0;
  let keptCompleted = 0;
  for (const lesson of todays) {
    if (lesson.status === 'completed') {
      keptCompleted++;
      continue;
    }
    if (lesson.status === 'cancelled') continue;
    ctx.cancelLesson(lesson.id, reason);
    cancelled++;
  }
  if (cancelled === 0 && keptCompleted === 0) {
    return { ok: true, message: `لا توجد حصص مجدولة في ${payload.date} — اليوم مسجل إجازة ولا شيء لإلغائه.` };
  }
  const extra = keptCompleted > 0 ? `، وبقيت ${keptCompleted} حصة مكتملة كما هي` : '';
  return { ok: true, message: `تم إلغاء ${cancelled} حصة في ${payload.date} (يوم إجازة: ${reason})${extra}.` };
}

/* ------------------------------------------------------------------ */
/* 17. create_learning_set (+ pure validator)                          */
/* ------------------------------------------------------------------ */

/**
 * v1 kids-safety denylist (case-insensitive substring on de + ar).
 * Deliberately small and strict: clearly adult/vulgar terms only.
 * A body-part word that is also a normal curriculum word (e.g. Brust)
 * is NOT on this list. Expand only with the teacher's approval.
 */
export const LEARNING_SET_DENYLIST: readonly string[] = [
  // German — adult / vulgar
  'sex', 'porno', 'penis', 'vagina', 'arsch', 'scheiße', 'scheisse',
  'fick', 'hure', 'wichs', 'titten',
  // Arabic — adult / vulgar
  'جنس', 'إباح', 'شرموط', 'نيك', 'قضيب', 'مهبل', 'طيز',
];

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
  if (!Array.isArray(input.words)) return { ok: false, reason: 'قائمة الكلمات مطلوبة.' };
  if (input.words.length === 0) return { ok: false, reason: 'السيت يحتاج كلمة واحدة على الأقل.' };
  if (input.words.length > 200) {
    return { ok: false, reason: 'عدد الكلمات كبير جداً — الحد الأقصى 200 كلمة للأمر الواحد.' };
  }
  for (const w of input.words) {
    const de = typeof w?.de === 'string' ? w.de.trim() : '';
    if (!de) return { ok: false, reason: 'كل كلمة تحتاج نصاً ألمانياً (de).' };
    const ar = typeof w?.ar === 'string' ? w.ar : '';
    const haystack = `${de}\n${ar}`.toLowerCase();
    const hit = LEARNING_SET_DENYLIST.find((bad) => haystack.includes(bad.toLowerCase()));
    if (hit) return { ok: false, reason: `محتوى غير مناسب للأطفال — تم رفض كلمة تحتوي على «${hit}».` };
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
): Promise<TeacherCommandResult> {
  const validation = validateLearningSetInput(payload);
  if (validation.ok === false) return fail(validation.reason);
  const kind = mapSetType(payload.type)!;
  const level = payload.level.trim();
  // LernstudioSet.level is CEFR-only in the type; a school grade lives
  // in `grade`, with level defaulting to A1.
  const cefrLevel = level === 'A1' || level === 'A2' ? level : 'A1';
  const grade = SCHOOL_GRADES.includes(level) ? level : payload.grade?.trim() || undefined;
  const setId = `set_mcp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const title = payload.title.trim();
  const items: LernstudioItem[] = (payload.words as CreateLearningSetWord[]).map((w, i) => {
    const { german, article } = parseArticle(w.de);
    const explicit = (w.article || '').trim().toLowerCase();
    const resolvedArticle =
      explicit === 'der' || explicit === 'die' || explicit === 'das' ? explicit : article;
    return {
      id: `${setId}_it${i + 1}`,
      german,
      arabic: (w.ar || '').trim(),
      ...(resolvedArticle ? { article: resolvedArticle } : {}),
    };
  });
  const set: LernstudioSet = {
    id: setId,
    title,
    level: cefrLevel,
    topic: title,
    ...(grade ? { grade } : {}),
    ...(payload.series?.trim() ? { series: payload.series.trim() } : {}),
    difficulty: 'easy',
    setKind: kind,
    contentOrigin: 'teacher_created',
    items,
    createdAt: new Date().toISOString(),
    updatedAt: Date.now(),
  };
  const overrides = getOverrides(ctx);
  const saver = overrides.saveLernstudioSet ?? getAppField<(s: LernstudioSet, o?: { silent?: boolean }) => void>(ctx, 'saveLernstudioSet');
  if (!saver) return fail('تعذر حفظ السيت — مسار حفظ السيتات غير متاح.');
  // saveLernstudioSet persists locally + notifies P2P (lernstudioSets).
  // Sets are NEVER published to Firestore.
  saver(set, { silent: true });
  return { ok: true, message: `تم إنشاء السيت التعليمي «${title}» (${items.length} كلمة).` };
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
    const haystack = `${de}\n${ar}`.toLowerCase();
    const hit = LEARNING_SET_DENYLIST.find((bad) => haystack.includes(bad.toLowerCase()));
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

/** One SetWordInput -> LernstudioItem (article parse + explicit-article-wins, like create_learning_set). */
function setWordToItem(w: SetWordInput, id: string): LernstudioItem {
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
  };
}

function asTrimmed(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t ? t : null;
}

async function execCreateSet(
  payload: TeacherCommandPayloads['create_set'],
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  const title = asTrimmed(payload.name);
  if (!title) return fail('اسم السيت مطلوب.');
  if (title.length > 300) return fail('اسم السيت طويل جداً (الحد الأقصى 300 حرف).');
  const topic = asTrimmed(payload.lesson);
  if (!topic) return fail('موضوع/درس السيت مطلوب.');
  const resolved = resolveSetGradeLevel(payload.grade);
  if (resolved.ok === false) return fail(resolved.reason);
  const saver = getSetSaver(ctx);
  if (!saver) return fail('تعذر حفظ السيت — مسار حفظ السيتات غير متاح.');
  const setId = `set_mcp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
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
): Promise<TeacherCommandResult> {
  const sets = getSetsSource(ctx);
  if (!sets) return fail('تعذر الوصول للسيتات — مسار قراءة السيتات غير متاح.');
  const set = findLiveSet(sets, typeof payload.setId === 'string' ? payload.setId : '');
  if (!set) return fail('السيت غير موجود.');
  const validation = validateSetWordsInput(payload.words);
  if (validation.ok === false) return fail(validation.reason);
  const saver = getSetSaver(ctx);
  if (!saver) return fail('تعذر حفظ السيت — مسار حفظ السيتات غير متاح.');
  let n = nextItemNumber(set);
  const newItems = (payload.words as SetWordInput[]).map((w) => setWordToItem(w, `${set.id}_it${n++}`));
  saver({ ...set, items: [...set.items, ...newItems], updatedAt: Date.now() }, { silent: true });
  return {
    ok: true,
    message: `تمت إضافة ${newItems.length} كلمة إلى السيت «${set.title}» — أول كلمة: ${newItems[0].german}.`,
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
  if (hasGerman || hasArabic) {
    const haystack = `${newGerman}\n${newArabic}`.toLowerCase();
    const hit = LEARNING_SET_DENYLIST.find((bad) => haystack.includes(bad.toLowerCase()));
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
  const newRemaining = Math.max(0, amountDue - newAmount);
  // Standing rule: a 0 amount can NEVER be paid — it flips the record to
  // pending AND clears the payment date. Below due on a paid record ->
  // partial; at/above due -> paid (date = today when it had none).
  let newStatus: PaymentRecord['status'] = record.status;
  let newPaidDate: string | undefined = payload.paidDate ?? record.paidDate;
  if (newAmount === 0) {
    newStatus = 'pending';
    newPaidDate = undefined;
  } else if (newAmount < amountDue) {
    newStatus = 'partial';
  } else {
    newStatus = 'paid';
    if (!newPaidDate) newPaidDate = todayLocalDateStr();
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
  const studentName = record.studentName || findStudent(ctx, record.studentId)?.name || 'الطالب';
  const bits = [`تم تعديل سجل دفع الطالب ${studentName}`];
  if (payload.amount !== undefined) bits.push(`المبلغ من ${oldAmount} إلى ${newAmount} جنيه`);
  if (payload.paidDate !== undefined) bits.push(`التاريخ من ${oldDate} إلى ${payload.paidDate}`);
  let consequence: string;
  if (newAmount === 0) {
    consequence = 'السجل أصبح غير مدفوع وأُلغي تاريخ الدفع.';
  } else if (newStatus === 'partial') {
    consequence = `الحصة أصبحت مدفوعة جزئيًا — المتبقي ${newRemaining} جنيه.`;
  } else if (newStatus === 'paid' && record.status !== 'paid') {
    consequence = 'السجل أصبح مدفوعًا بالكامل.';
  } else {
    consequence = 'تم حفظ التعديل.';
  }
  return { ok: true, message: `${bits.join('، ')} — ${consequence}` };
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
    const phone = payload.parentPhone.trim();
    if (!phone) return fail('هاتف ولي الأمر لا يمكن أن يكون فارغًا.');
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
  if (payload.notes !== undefined) {
    updates.notes = payload.notes;
    changes.push(`الملاحظات من «${truncateNote(student.notes ?? '')}» إلى «${truncateNote(payload.notes)}»`);
  }
  if (Object.keys(updates).length === 0) return fail('لا توجد حقول لتعديلها.');
  ctx.updateStudent(student.id, updates);
  // Best-effort portal republish (same pattern as open_level_for_student):
  // a price/plan change propagates to cycles/portal/reminders on the next
  // computation + republish. A republish failure must NEVER fail the
  // command — the student edit itself already succeeded.
  let republishNote = '';
  try {
    const overrides = getOverrides(ctx);
    const republish =
      overrides.requestPortalRepublish ??
      (await import('../shared/portalPublishEvents')).requestPortalRepublish;
    republish();
  } catch (err) {
    console.warn(
      'update_student: portal republish request failed (edit kept, will publish on next save):',
      err,
    );
    republishNote = ' (تعذّر تحديث بوابة ولي الأمر تلقائيًا — سيصل التعديل مع تحديث البيانات التالي.)';
  }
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
/* Dispatcher                                                          */
/* ------------------------------------------------------------------ */

export async function executeTeacherCommand(
  cmd: TeacherCommandDoc,
  ctx: TeacherCommandContext,
): Promise<TeacherCommandResult> {
  try {
    switch (cmd.type) {
      case 'promote_students':
        return await execPromoteStudents(cmd.payload as unknown as TeacherCommandPayloads['promote_students'], ctx);
      case 'change_group_time':
        return await execChangeGroupTime(cmd.payload as unknown as TeacherCommandPayloads['change_group_time'], ctx);
      case 'record_payment':
        return await execRecordPayment(cmd.payload as unknown as TeacherCommandPayloads['record_payment'], ctx);
      case 'create_homework':
        return await execCreateHomework(cmd.payload as unknown as TeacherCommandPayloads['create_homework'], ctx);
      case 'reschedule_lesson':
        return await execRescheduleLesson(cmd.payload as unknown as TeacherCommandPayloads['reschedule_lesson'], ctx);
      case 'cancel_lesson':
        return await execCancelLesson(cmd.payload as unknown as TeacherCommandPayloads['cancel_lesson'], ctx);
      case 'add_student':
        return await execAddStudent(cmd.payload as unknown as TeacherCommandPayloads['add_student'], ctx);
      case 'prepare_parent_reports':
        return await execPrepareParentReports(cmd.payload as unknown as TeacherCommandPayloads['prepare_parent_reports'], ctx);
      case 'generate_certificate':
        return await execGenerateCertificate(cmd.payload as unknown as TeacherCommandPayloads['generate_certificate'], ctx);
      case 'move_student_to_group':
        return await execMoveStudentToGroup(cmd.payload as unknown as TeacherCommandPayloads['move_student_to_group'], ctx);
      case 'assign_course_lesson':
        return await execAssignCourseLesson(cmd.payload as unknown as TeacherCommandPayloads['assign_course_lesson'], ctx);
      case 'extend_homework_deadline':
        return await execExtendHomeworkDeadline(cmd.payload as unknown as TeacherCommandPayloads['extend_homework_deadline'], ctx);
      case 'open_level_for_student':
        return await execOpenLevelForStudent(cmd.payload as unknown as TeacherCommandPayloads['open_level_for_student'], ctx);
      case 'regenerate_portal_link':
        return await execRegeneratePortalLink(cmd.payload as unknown as TeacherCommandPayloads['regenerate_portal_link'], ctx);
      case 'send_payment_reminder':
        return await execSendPaymentReminder(cmd.payload as unknown as TeacherCommandPayloads['send_payment_reminder'], ctx);
      case 'block_date':
        return await execBlockDate(cmd.payload as unknown as TeacherCommandPayloads['block_date'], ctx);
      case 'create_learning_set':
        return await execCreateLearningSet(cmd.payload as unknown as TeacherCommandPayloads['create_learning_set'], ctx);
      case 'create_set':
        return await execCreateSet(cmd.payload as unknown as TeacherCommandPayloads['create_set'], ctx);
      case 'update_set':
        return await execUpdateSet(cmd.payload as unknown as TeacherCommandPayloads['update_set'], ctx);
      case 'add_set_words':
        return await execAddSetWords(cmd.payload as unknown as TeacherCommandPayloads['add_set_words'], ctx);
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
      default:
        return { ok: false, message: 'unknown command type' };
    }
  } catch (err) {
    return { ok: false, message: `تعذر تنفيذ الأمر: ${err instanceof Error ? err.message : 'خطأ غير معروف'}` };
  }
}
