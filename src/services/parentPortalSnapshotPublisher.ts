/**
 * Parent portal — snapshot builder (teacher device, browser only).
 *
 * Builds one ParentPortalSnapshotDoc per student from the teacher's LOCAL
 * data (AppContext: students / lessons / groups). The snapshot is the only
 * thing the parent ever sees, and only through the server-built DTO — the
 * parent browser never reads Firestore directly.
 *
 * Data rules (plan §7 + review corrections):
 * - Attendance counts come from Lesson.report.studentAttendance over the
 *   student's group lessons (past lessons with a report only).
 * - Open homework rows carry the WRITTEN text (arabicHomeworkRequired /
 *   homeworkDescription) + online-homework linkage when present. Never
 *   answers or answer keys.
 * - Latest feedback = newest report studentPerformance[studentId]
 *   .generatedFeedback.parent.
 * - Next lesson: PRIMARY getProjectedLessonsForRange (real + projected
 *   recurring lessons), FALLBACK getUpcomingGroupSchedule (weekly slot).
 * - amountDue: Lesson.studentPayments[studentId].amountDue, then
 *   Lesson.amountDue — NEVER report.studentPayments.
 */
import {
  getDayNumber,
  getProjectedLessonsForRange,
  getUpcomingGroupSchedule
} from '../utils/scheduleUtils';
import { publishParentPortalSnapshot } from '../shared/parentPortalService';
import type { Group, GroupWeeklySession, Lesson, Student } from '../types';
import type {
  ParentPortalAttendanceEntry,
  ParentPortalHomeworkRow,
  ParentPortalSnapshotDoc
} from '../shared/parentPortalTypes';

function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function todayTimeStr(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const SHORT_KEY_TO_DAY_NUM: Record<string, number> = {
  So: 0,
  Mo: 1,
  Di: 2,
  Mi: 3,
  Do: 4,
  Fr: 5,
  Sa: 6
};

/** Next calendar date (YYYY-MM-DD) for a weekly slot day, at or after today. */
function nextDateForWeekday(dayKey: string, time: string, now: Date): string {
  let num = SHORT_KEY_TO_DAY_NUM[dayKey];
  if (num === undefined) num = getDayNumber(dayKey);
  if (num === -1 || num === undefined) return toLocalDateStr(now);
  const todayNum = now.getDay();
  let diff = num - todayNum;
  if (diff < 0) diff += 7;
  if (diff === 0 && time <= todayTimeStr(now)) diff += 7;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  return toLocalDateStr(d);
}

function lessonKey(l: Lesson): string {
  return `${l.date || ''}T${l.time || '00:00'}`;
}

export function buildParentPortalSnapshotForStudent(
  student: Student,
  group: Group | undefined,
  lessons: Lesson[],
  groups: Group[],
  groupWeeklySessions: GroupWeeklySession[]
): ParentPortalSnapshotDoc {
  const now = new Date();
  const todayStr = toLocalDateStr(now);
  const nowTime = todayTimeStr(now);

  const studentLessons = (lessons || []).filter(
    (l) => !l.deleted && (l.groupId === student.groupId || l.studentId === student.id)
  );

  // --- Attendance: past lessons with a report only (future lessons excluded).
  let present = 0;
  let absent = 0;
  let late = 0;
  const last: ParentPortalAttendanceEntry[] = [];
  const counted = studentLessons
    .filter((l) => l.report && l.date && l.date <= todayStr)
    .sort((a, b) => (lessonKey(b) < lessonKey(a) ? -1 : lessonKey(b) > lessonKey(a) ? 1 : 0));
  for (const l of counted) {
    const status =
      l.report?.studentAttendance?.[student.id] ||
      (l.studentId === student.id ? l.report?.attendanceStatus : undefined) ||
      'present';
    if (status === 'absent') absent += 1;
    else if (status === 'late') late += 1;
    else present += 1;
  }
  for (const l of counted.slice(0, 5)) {
    const status =
      l.report?.studentAttendance?.[student.id] ||
      (l.studentId === student.id ? l.report?.attendanceStatus : undefined) ||
      'present';
    last.push({
      date: l.date,
      title: l.title || undefined,
      status: status === 'absent' || status === 'late' ? status : 'present'
    });
  }

  // --- Open homework: latest lessons with written homework text.
  const openHomework: ParentPortalHomeworkRow[] = [];
  const withHomework = studentLessons
    .filter((l) => l.report)
    .sort((a, b) => (lessonKey(b) < lessonKey(a) ? -1 : lessonKey(b) > lessonKey(a) ? 1 : 0));
  for (const l of withHomework) {
    const writtenText = String(
      l.report?.arabicHomeworkRequired || l.report?.homeworkDescription || ''
    ).trim();
    if (!writtenText) continue;
    openHomework.push({
      assignmentId: l.report?.onlineHomeworkAssignmentId
        ? String(l.report.onlineHomeworkAssignmentId)
        : null,
      title: String(
        l.report?.onlineHomeworkTitle || l.report?.homeworkTitle || l.title || 'Hausaufgabe'
      ),
      writtenText,
      deadline: null,
      shortId: l.report?.onlineHomeworkShortId
        ? String(l.report.onlineHomeworkShortId)
        : null,
      done: l.report?.studentHomeworkDone?.[student.id] === 'yes'
    });
    if (openHomework.length >= 5) break;
  }

  // --- Next lesson: primary projected lessons, fallback weekly schedule.
  let nextLesson: ParentPortalSnapshotDoc['nextLesson'] = null;
  try {
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 60);
    const projected = getProjectedLessonsForRange(
      todayStr,
      toLocalDateStr(end),
      groups || [],
      lessons || [],
      undefined,
      groupWeeklySessions || []
    );
    const upcoming = (projected || [])
      .filter(
        (l) =>
          l.groupId === student.groupId &&
          l.status === 'scheduled' &&
          l.date &&
          (l.date > todayStr || (l.date === todayStr && (l.time || '00:00') >= nowTime))
      )
      .sort((a, b) => (lessonKey(a) < lessonKey(b) ? -1 : lessonKey(a) > lessonKey(b) ? 1 : 0));
    const first = upcoming[0];
    if (first) {
      nextLesson = {
        date: first.date,
        time: first.time || '',
        type: String((first as any).type || ''),
        title: String(first.title || group?.name || '')
      };
    }
  } catch (err) {
    console.warn('Parent portal: projected-lessons lookup failed:', err);
  }
  if (!nextLesson && group) {
    try {
      const slot = getUpcomingGroupSchedule(group);
      if (slot) {
        nextLesson = {
          date: nextDateForWeekday(slot.day, slot.time, now),
          time: slot.time,
          type: String((group as any).lessonType || (group as any).type || 'group'),
          title: String(group.name || '')
        };
      }
    } catch (err) {
      console.warn('Parent portal: weekly-schedule fallback failed:', err);
    }
  }

  // --- Payment: latest lesson's per-student detail, then lesson amountDue.
  let paymentStatus: string = student.paymentStatus || 'pending';
  let amountDue = 0;
  const byDateDesc = [...studentLessons].sort((a, b) =>
    lessonKey(b) < lessonKey(a) ? -1 : lessonKey(b) > lessonKey(a) ? 1 : 0
  );
  for (const l of byDateDesc) {
    const detail = l.studentPayments?.[student.id];
    if (detail) {
      if (detail.paymentStatus) paymentStatus = detail.paymentStatus;
      amountDue = Number(detail.amountDue) || Number(l.amountDue) || 0;
      break;
    }
  }
  if (amountDue === 0) {
    const latest = byDateDesc[0];
    if (latest) amountDue = Number(latest.amountDue) || 0;
  }

  // --- Latest feedback text (newest report first).
  let feedback: { text: string } | null = null;
  for (const l of byDateDesc) {
    const perf = l.report?.studentPerformance?.[student.id];
    const fb: any = perf?.generatedFeedback;
    const text =
      typeof fb === 'string' ? fb : typeof fb?.parent === 'string' ? fb.parent : '';
    if (text.trim()) {
      feedback = { text: text.trim() };
      break;
    }
  }

  return {
    studentId: student.id,
    ownerUid: '',
    groupId: student.groupId || 'ungrouped',
    student: {
      name: student.name || '',
      groupName: group?.name || ''
    },
    openHomework,
    attendance: { present, absent, late, last },
    nextLesson,
    payment: { status: paymentStatus, amountDue: Math.max(0, amountDue) },
    feedback,
    lastUpdatedAt: new Date().toISOString()
  };
}

/**
 * Force-publish one student's snapshot right now (used by "حدّث البيانات
 * الآن" buttons). Returns false when skipped (no token / quota cooldown /
 * offline) — the caller shows that to the teacher.
 */
export async function publishParentPortalSnapshotForStudentNow(
  student: Student,
  group: Group | undefined,
  lessons: Lesson[],
  groups: Group[],
  groupWeeklySessions: GroupWeeklySession[],
  ownerUid: string
): Promise<boolean> {
  const snapshot = buildParentPortalSnapshotForStudent(
    student,
    group,
    lessons,
    groups,
    groupWeeklySessions
  );
  snapshot.ownerUid = ownerUid;
  return publishParentPortalSnapshot(snapshot);
}
