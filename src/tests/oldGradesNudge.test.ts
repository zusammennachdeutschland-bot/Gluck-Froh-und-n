/**
 * OLD-GRADES-NUDGE tests (REVIEW-2026-12-01-ar.md, "فجوة تنبيه الدرجات"):
 * the missing-grades nudge lived ONLY inside LessonControlModal
 * .handleSaveReport, while the parent-report modal's onSaveReport
 * handlers (LessonControlModal + SessionHistoryView) and the auto-save
 * persistRecordings called saveLessonReport + updateLesson directly —
 * reports went out with empty Grades + Level sections in the portal.
 *
 * Fix: the check lives in the shared helper src/utils/gradesNudge.ts
 * (wrapping lessonUtils.findStudentsMissingGrades) and every bypass save
 * is routed through it. The nudge stays NON-BLOCKING everywhere: show
 * once per save attempt, Skip runs the pending save.
 *
 * Pure-function tests (node:assert, tsx) + structural pins (no DOM
 * harness in the repo): the pins read the component sources and assert
 * the gate, the Skip path and the single funnel exist.
 *
 * Run: npx tsx src/tests/oldGradesNudge.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { findStudentsMissingGrades } from '../utils/lessonUtils';
import {
  getMissingGradesGaps,
  getMissingGradesGapsForReport,
} from '../utils/gradesNudge';

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const src = (rel: string): string =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

const count = (text: string, needle: string): number =>
  text.split(needle).length - 1;

// --- 1. Helper delegates exactly to the lessonUtils predicate ------------
check('OGN-1: helper returns the same gaps as findStudentsMissingGrades', () => {
  const students = [
    { id: 's1', name: 'Judy' },
    { id: 's2', name: 'Adam' },
    { id: 's3', name: 'Omar' },
    { id: 's4', name: 'Kinda' },
  ];
  const attendance = { s1: 'present', s2: 'present', s3: 'absent', s4: 'present' };
  const dictation = { s2: 8 };
  const exam = {};
  const performance = { s4: { level: 'good' } };
  const expected = [{ studentId: 's1', studentName: 'Judy' }];
  assert.deepEqual(
    getMissingGradesGaps(students, attendance, dictation, exam, performance),
    expected,
    'only the present student with nothing at all is flagged'
  );
  assert.deepEqual(
    getMissingGradesGaps(students, attendance, dictation, exam, performance),
    findStudentsMissingGrades(students, attendance, dictation, exam, performance),
    'helper delegates to the predicate (no second copy of the logic)'
  );
});

// --- 2. Report-shaped check ----------------------------------------------
check('OGN-2: gaps read straight off a saved lesson report', () => {
  const students = [
    { id: 's1', name: 'Judy' },
    { id: 's2', name: 'Adam' },
  ];
  assert.deepEqual(
    getMissingGradesGapsForReport(students, {
      studentAttendance: { s1: 'present', s2: 'present' },
      studentDictationGrade: {},
      studentExamGrade: {},
      studentPerformance: {},
    }),
    [
      { studentId: 's1', studentName: 'Judy' },
      { studentId: 's2', studentName: 'Adam' },
    ],
    'a report with no grades at all flags every present student'
  );
  assert.deepEqual(
    getMissingGradesGapsForReport(students, {
      studentAttendance: { s1: 'absent', s2: 'present' },
      studentDictationGrade: {},
      studentExamGrade: { s2: 9 },
      studentPerformance: {},
    }),
    [],
    'absent student excluded, exam grade alone clears the other'
  );
  // Missing attendance entry counts as present — same default the report
  // form applies when it fills attendance before saving.
  assert.deepEqual(
    getMissingGradesGapsForReport([{ id: 's1', name: 'Judy' }], {
      studentDictationGrade: {},
      studentExamGrade: {},
      studentPerformance: {},
    }),
    [{ studentId: 's1', studentName: 'Judy' }],
    'no attendance entry means present, so the nudge fires'
  );
  assert.deepEqual(getMissingGradesGapsForReport([], {}), [], 'no students, no nudge');
  assert.deepEqual(
    getMissingGradesGapsForReport([{ id: 's1', name: 'Judy' }], null),
    [{ studentId: 's1', studentName: 'Judy' }],
    'a missing report still nudges (nothing saved means nothing graded)'
  );
});

// --- 3. Helper wraps the predicate, does not re-implement it -------------
check('OGN-3: gradesNudge.ts imports the predicate and defines no second one', () => {
  const helperSrc = src('../utils/gradesNudge.ts');
  assert.ok(
    helperSrc.includes("from './lessonUtils'"),
    'helper imports from lessonUtils (do NOT edit lessonUtils.ts)'
  );
  assert.ok(
    helperSrc.includes('findStudentsMissingGrades'),
    'helper wraps findStudentsMissingGrades'
  );
  assert.ok(
    !helperSrc.includes('export function findStudentsMissingGrades'),
    'helper does not re-define the predicate'
  );
});

// --- 4. Report form gate extracted, behaviour identical -------------------
check('OGN-4: LessonControlModal.handleSaveReport gates through the helper', () => {
  const modalSrc = src('../components/LessonControlModal.tsx');
  assert.ok(
    modalSrc.includes("from '../utils/gradesNudge'"),
    'form imports the shared helper'
  );
  assert.ok(
    modalSrc.includes('getMissingGradesGaps('),
    'handleSaveReport calls the helper'
  );
  assert.ok(
    !modalSrc.includes('findStudentsMissingGrades'),
    'form no longer calls the predicate directly'
  );
  assert.ok(
    modalSrc.includes('تخطي — احفظ من غير درجات'),
    'skip button still saves without grades'
  );
  assert.ok(
    modalSrc.includes('gradesNudgeSkippedRef'),
    'skip path still re-enters the save'
  );
});

// --- 5. Bypass save 1+2+3: the parent-report modal gate -------------------
check('OGN-5: ArabicParentReportModal.persistRecordings gates through the helper', () => {
  const reportSrc = src('../components/ArabicParentReportModal.tsx');
  assert.ok(
    reportSrc.includes("from '../utils/gradesNudge'"),
    'modal imports the shared helper'
  );
  assert.ok(
    reportSrc.includes('getMissingGradesGapsForReport('),
    'persistRecordings checks the report being saved'
  );
  assert.ok(
    reportSrc.includes('pendingPersistRef'),
    'deferred save is kept for the Skip path'
  );
  assert.ok(
    reportSrc.includes('gradesNudgeSkippedRef'),
    'skip re-arms like the report form'
  );
  assert.ok(
    reportSrc.includes('تخطي — احفظ من غير درجات'),
    'modal shows the same Skip button as the form'
  );
  assert.ok(
    reportSrc.includes('أضف الدرجات'),
    'modal shows the same add-grades dismiss as the form'
  );
  // The funnel: onSaveReport is invoked exactly once in the modal, inside
  // persistRecordings — so the gate above also gates both parents'
  // onSaveReport handlers (LessonControlModal + SessionHistoryView).
  assert.equal(
    count(reportSrc, 'onSaveReport('),
    1,
    'onSaveReport has exactly one call site, inside the gated persistRecordings'
  );
  assert.ok(
    reportSrc.includes('onSaveReport(textToCheck,'),
    'that call site is the persistRecordings tail'
  );
});

// --- 6. SessionHistoryView save path is the gated callback only -----------
check('OGN-6: SessionHistoryView saves only via the modal onSaveReport callback', () => {
  const historySrc = src('../components/SessionHistoryView.tsx');
  assert.equal(
    count(historySrc, 'saveLessonReport('),
    1,
    'the only saveLessonReport call is inside its onSaveReport handler'
  );
  assert.ok(
    historySrc.includes('onSaveReport={(arabicReportText, extraFields)'),
    'the save is the ArabicParentReportModal callback (gated at the funnel)'
  );
  assert.ok(
    historySrc.includes('<ArabicParentReportModal'),
    'history opens the report through the modal'
  );
});


// --- 7. KURZE ZUSAMMENFASSUNG card removed entirely -----------------------
check('SUM-1: the quick-review summary card is gone from LessonControlModal', () => {
  const modalSrc = src('../components/LessonControlModal.tsx');
  for (const needle of [
    'auto_quick_review',
    'auto_report_saved',
    'auto_1_attendance',
    'auto_2_homework',
    'auto_3_teacher_notes',
    'auto_edit_report',
    'QUICK REVIEW SUMMARY CARD',
    'selectedLesson.report && !isEditingReport',
  ]) {
    assert.ok(!modalSrc.includes(needle), `card remnant still present: ${needle}`);
  }
});

// --- 8. Report form still opens with the saved values --------------------
check('SUM-2: opening a lesson with a saved report pre-fills the form', () => {
  const modalSrc = src('../components/LessonControlModal.tsx');
  // Mount effect: report branch initialises every field from the report.
  assert.ok(modalSrc.includes('setHomeworkStatus(selectedLesson.report.homeworkStatus'), 'homework status pre-filled');
  assert.ok(modalSrc.includes('setTeacherNotes(selectedLesson.report.teacherNotes'), 'teacher notes pre-filled');
  assert.ok(modalSrc.includes('setStudentDictationGrade'), 'per-student dictation grades pre-filled');
  assert.ok(modalSrc.includes('setStudentExamGrade'), 'per-student exam grades pre-filled');
  assert.ok(modalSrc.includes('setShowReportForm(true)'), 'form is shown for a saved report');
  // The form itself (save handler + validation) is still rendered.
  assert.ok(modalSrc.includes('handleSaveReport'), 'save handler still wired');
  // Lesson-report cleanup (approved 2026-12-01): the header bar with the
  // unified-report title + quick Save + "hide report" is REMOVED — Save
  // lives at the bottom of the form only.
  assert.ok(!modalSrc.includes('auto_unified_session_report'), 'report header bar removed');
  assert.ok(!modalSrc.includes('auto_hide_report'), 'hide-report button removed');
  assert.ok(modalSrc.includes('Action Buttons: Save Edits / End Session'), 'bottom Save still present');
});

// --- 9. Send-screen back-to-report flow still works -----------------------
check('SUM-3: onBackToReport still returns to the report form in edit mode', () => {
  const modalSrc = src('../components/LessonControlModal.tsx');
  assert.ok(modalSrc.includes('onBackToReport={() => {'), 'send screen back-to-report handler still present');
  assert.ok(modalSrc.includes('setIsEditingReport(true)'), 'back-to-report re-enters edit mode');
  assert.ok(modalSrc.includes('setShowReportForm(true)'), 'back-to-report re-opens the form');
  // Cancel-edit button inside the form still exits edit mode.
  assert.ok(modalSrc.includes('إلغاء التعديل'), 'cancel-edit button still present');
});

// --- 10. Dead card translation keys removed -------------------------------
check('SUM-4: the six card-only translation keys are gone from translations.ts', () => {
  const i18nSrc = src('../i18n/translations.ts');
  for (const key of [
    'auto_quick_review',
    'auto_report_saved',
    'auto_1_attendance',
    'auto_2_homework',
    'auto_3_teacher_notes',
    'auto_edit_report',
  ]) {
    assert.ok(!i18nSrc.includes(key), `translation key still present: ${key}`);
  }
});

// --- 11. Lesson-report redesign v2: start/pause/end buttons removed -------
// The report form IS the lesson flow now: Save marks the lesson completed
// and ends the active timer session. The start/pause/end buttons (and their
// handlers + labels) are gone; cancel stays as a small text line under Save.
check('LRC-1: v2 — start/pause/end buttons gone, cancel kept, form always shown', () => {
  const modalSrc = src('../components/LessonControlModal.tsx');
  for (const needle of [
    'SECTION 2',
    'SESSION TIMER',
    'formatTimer',
    'auto_live_lesson_timer',
    'auto_elapsed_time',
    'auto_completed_9',
    'auto_in_progress',
    'auto_paused',
    'auto_scheduled',
  ]) {
    assert.ok(!modalSrc.includes(needle), `timer remnant still present: ${needle}`);
  }
  for (const needle of [
    'handleStartLesson',
    'handlePauseLesson',
    'handleEndLesson',
    "t('auto_start_session')",
    "t('auto_end_session')",
    'auto_pause',
    'auto_resume_session',
  ]) {
    assert.ok(!modalSrc.includes(needle), `removed lifecycle remnant still present: ${needle}`);
  }
  // Cancel stays — as a quiet text line under the Save button, opening the
  // same confirmation prompt.
  assert.ok(modalSrc.includes("t('auto_cancel_session')"), 'cancel label still wired');
  assert.ok(modalSrc.includes('setShowCancelPrompt(true)'), 'cancel prompt still reachable');
  // The report form is always shown on open now (fresh lessons too).
  assert.ok(modalSrc.includes('setShowReportForm(true)'), 'form shown on open');
  // The shared active-lesson timer is still started (auto-start effect for
  // in_progress lessons) and ended by Save.
  assert.ok(modalSrc.includes('startActiveLessonTimer'), 'shared active-lesson timer still started');
  assert.ok(modalSrc.includes('timerSeconds > 0'), 'report-form gate kept');
});

// --- 12. Lesson-report cleanup: no Zoom-link ask on offline lessons -------
check('LRC-2: Zoom-link field never shown for offline lessons', () => {
  const modalSrc = src('../components/LessonControlModal.tsx');
  const panelSrc = src('../components/GrainLessonMatcherPanel.tsx');
  // The Grain panel (which owns the Zoom-link input) is rendered only for
  // online lessons, and the panel itself returns null for offline lessons.
  assert.ok(
    modalSrc.includes("{selectedLesson.type === 'online' && (") &&
      modalSrc.includes('<GrainLessonMatcherPanel'),
    'Grain panel rendered only for online lessons'
  );
  assert.ok(
    panelSrc.includes("if (selectedLesson.type === 'offline') return null;"),
    'panel bails out for offline lessons'
  );
  // The modal itself asks for no Zoom link: the canonical online link is
  // shown as an "open link" button (Zoom Manager / group profile) and as a
  // read-only row in the Grain panel — never as a typed field. The Zoom-link
  // state is only passed down to the online-only Grain panel, never bound
  // to an input in this modal. (The two type="url" inputs here are the Grain
  // recording-link fields.)
  assert.ok(!modalSrc.includes('value={lessonZoomMeetingLink}'), 'no Zoom-link input in the modal');
  assert.ok(
    modalSrc.includes("selectedLesson.type === 'online' && canonicalZoomStatus?.url"),
    'header Zoom button online-only, from the canonical synced link'
  );
  // v2: the Grain panel shows the canonical link read-only (open + copy) and
  // a warning row when unsynced — no typing field anywhere.
  assert.ok(!panelSrc.includes('onChangeZoomMeetingLink'), 'no Zoom-link typing callback in the panel');
  assert.ok(panelSrc.includes('handleCopyZoomLink'), 'canonical link copyable from the panel');
  assert.ok(panelSrc.includes('Zoom-Link — vom Programm, nicht von dir'), 'read-only Zoom row labelled as program-provided');
});

// --- 12b. Lesson-report redesign v2: compact grades + one session edit ---
check('LRC-2b: v2 — 28px grade pills, one session-number edit', () => {
  const modalSrc = src('../components/LessonControlModal.tsx');
  // Dictation / quiz / homework grade pills shrank 44px -> 28px, one line.
  assert.ok(!modalSrc.includes('min-h-11 min-w-11 rounded-lg text-xs font-black'), '44px grade pills still present');
  assert.ok(modalSrc.includes('h-7 w-7 min-h-7 min-w-7 rounded-md text-[11px] font-black'), '28px grade pills present');
  // Session number: the big "Sitzungsnummer bearbeiten" card + stepper +
  // explicit save button are gone; one pencil opens a compact 30px pill row.
  assert.ok(!modalSrc.includes('Zyklusänderung speichern'), 'big session-save button still present');
  assert.ok(!modalSrc.includes('Save Cycle Edit & Apply Sequence'), 'big session-save button still present');
  assert.ok(modalSrc.includes('w-[30px] h-[30px]'), 'compact session pill row present');
  // The "none" toggles moved into the label rows (so the 11 pills fit).
  assert.ok(modalSrc.includes("key={`dict-${st.id}-none`}"), 'dictation none-toggle present');
  assert.ok(modalSrc.includes("key={`exam-${st.id}-none`}"), 'exam none-toggle present');
});

// --- 13. Lesson-report cleanup: removed translation keys are gone ---------
check('LRC-3: the nine timer/header translation keys are gone', () => {
  const i18nSrc = src('../i18n/translations.ts');
  for (const key of [
    'auto_live_lesson_timer',
    'auto_completed_9',
    'auto_cancelled',
    'auto_in_progress',
    'auto_paused',
    'auto_scheduled',
    'auto_elapsed_time',
    'auto_unified_session_report',
    'auto_hide_report',
  ]) {
    assert.ok(!i18nSrc.includes(key), `translation key still present: ${key}`);
  }
});

console.log(`\n🎉 ALL OLD-GRADES-NUDGE TESTS PASSED (${passed} checks)!`);
