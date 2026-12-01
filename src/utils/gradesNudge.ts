/**
 * Missing-grades nudge — shared helper (OLD-GRADES-NUDGE).
 *
 * A present student with no dictation grade, no exam grade and no
 * performance rating leaves the parent portal's Grades + Level sections
 * empty. The reminder is NON-BLOCKING everywhere it is used: show it once
 * per save attempt, offer Skip (which runs the pending save), and never
 * refuse to save.
 *
 * The predicate itself lives in lessonUtils (findStudentsMissingGrades) —
 * this file only wraps it so every save path shares exactly the same
 * check. Do NOT duplicate the predicate here.
 *
 * Save paths routed through this helper:
 * - LessonControlModal.handleSaveReport (the original gate, extracted here
 *   with identical behaviour).
 * - ArabicParentReportModal — every save path in the modal funnels through
 *   the single deferSaveIfGradesMissing gate there: persistRecordings
 *   (auto-save of recording links / generated text, which saves via
 *   saveLessonReport + updateLesson directly, bypassing handleSaveReport),
 *   persistExplanationField (explanation textarea onBlur) and
 *   handleStudentAttendanceChange (attendance tap-save). Both parents'
 *   onSaveReport callbacks (LessonControlModal and SessionHistoryView) are
 *   only invoked from inside persistRecordings, so gating it gates them
 *   too — there is exactly one call site of onSaveReport in the modal.
 */
import {
  findStudentsMissingGrades,
  type ReportGradesGap,
} from './lessonUtils';

export type { ReportGradesGap };

export interface GradesNudgeStudent {
  id: string;
  name: string;
}

/** The grade maps a nudge check reads — a LessonReport satisfies this. */
export interface GradesNudgeReportLike {
  studentAttendance?: Record<string, string>;
  studentDictationGrade?: Record<string, number | undefined>;
  studentExamGrade?: Record<string, number | undefined>;
  studentPerformance?: Record<string, { level?: string } | undefined>;
}

/**
 * Thin wrapper over findStudentsMissingGrades: present students with no
 * dictation grade, no exam grade and no performance rating. Absent
 * students are excluded (their grades are stripped at save anyway).
 */
export function getMissingGradesGaps(
  students: GradesNudgeStudent[],
  attendance: Record<string, string>,
  dictationGrades: Record<string, number | undefined>,
  examGrades: Record<string, number | undefined>,
  performance: Record<string, { level?: string } | undefined>
): ReportGradesGap[] {
  return findStudentsMissingGrades(
    students,
    attendance,
    dictationGrades,
    examGrades,
    performance
  );
}

/**
 * Same check, reading the grade maps straight off a lesson report (as
 * saved). Missing attendance entries count as present — the same default
 * the report form applies when it fills attendance before saving.
 */
export function getMissingGradesGapsForReport(
  students: GradesNudgeStudent[],
  report: GradesNudgeReportLike | null | undefined
): ReportGradesGap[] {
  return findStudentsMissingGrades(
    students,
    report?.studentAttendance || {},
    report?.studentDictationGrade || {},
    report?.studentExamGrade || {},
    report?.studentPerformance || {}
  );
}
