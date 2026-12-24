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
  createPendingPersistQueue,
  stableStringify,
} from '../utils/gradesNudge';
import type { LessonReport } from '../types';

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


// --- 7. Bypass save 4+5: explanation blur-save + attendance tap-save ----
// Re-review 2026-12-01 (small-stuff P2): persistExplanationField (the
// explanation textarea's onBlur) and handleStudentAttendanceChange (the
// attendance tap) persisted straight past the gate — a report could be
// saved with empty Grades/Level sections without ever seeing the nudge.
// Both now funnel through the same deferSaveIfGradesMissing gate as
// persistRecordings; the local UI state updates immediately, only the
// persistence defers, and Skip runs the pending save of either kind.
check('OGN-7: explanation blur-save + attendance tap-save go through the nudge gate', () => {
  const reportSrc = src('../components/ArabicParentReportModal.tsx');
  assert.ok(
    reportSrc.includes('function deferSaveIfGradesMissing('),
    'one shared gate function in the modal'
  );
  assert.ok(
    reportSrc.includes("kind: 'explanation'"),
    'explanation blur-save defers with a kind'
  );
  assert.ok(
    reportSrc.includes("kind: 'attendance'"),
    'attendance tap-save defers with a kind'
  );
  assert.ok(
    reportSrc.includes('deferSaveIfGradesMissing(updatedReport'),
    'both paths check the updated report before persisting'
  );
  assert.ok(
    reportSrc.includes("pending.kind === 'recordings'"),
    'Skip dispatches on the pending kind'
  );
  assert.ok(
    reportSrc.includes('pending.report && lesson.id'),
    'Skip runs a deferred direct (explanation/attendance) save'
  );
  // The gate is the only nudge check: no second copy of the predicate.
  assert.equal(
    count(reportSrc, 'getMissingGradesGapsForReport('),
    1,
    'one nudge check in the modal (inside the shared gate)'
  );
  // The funnel is unchanged: onSaveReport still has exactly one call site.
  assert.equal(
    count(reportSrc, 'onSaveReport('),
    1,
    'onSaveReport still has exactly one call site, inside persistRecordings'
  );
});

// --- 8. Dead translation keys removed (small-stuff P2) --------------------
// P2-19 (re-review 2026-12-01): the v2 redesign left auto_start_session /
// auto_pause / auto_resume_session / auto_end_session with no caller, and
// six older auto_present / auto_late / auto_absent / auto_completed /
// auto_assigned / auto_not_completed keys were never called either (only
// their suffixed siblings are used: auto_present_10, auto_absent_11,
// auto_absent_exempt_from_grades, auto_completed_lesson_dates_17,
// auto_assigned_group, auto_not_completed_13).
check('SUM-5: the ten dead auto_* translation keys are gone from translations.ts', () => {
  const i18nSrc = src('../i18n/translationTypes.ts') + src('../i18n/translationsAr.ts') + src('../i18n/translationsEn.ts') + src('../i18n/translationsDe.ts'); // Bundle E split
  for (const key of [
    'auto_start_session',
    'auto_pause',
    'auto_resume_session',
    'auto_end_session',
    'auto_present',
    'auto_late',
    'auto_absent',
    'auto_completed',
    'auto_assigned',
    'auto_not_completed',
  ]) {
    // Exact-key match (word boundary): the live suffixed siblings
    // (auto_present_10, auto_absent_11, ...) must NOT trip this check.
    assert.ok(
      !new RegExp(`'${key}'|${key}:`).test(i18nSrc),
      `dead translation key still present: ${key}`
    );
  }
  // The live suffixed siblings are untouched.
  for (const key of [
    'auto_present_10',
    'auto_absent_11',
    'auto_absent_exempt_from_grades',
    'auto_completed_lesson_dates_17',
    'auto_assigned_group',
    'auto_not_completed_13',
    'auto_cancel_session',
  ]) {
    assert.ok(i18nSrc.includes(key), `live key wrongly removed: ${key}`);
  }
});


// --- 8b. Save + Send are large and pinned (2026-12-01 decision) --------
// Abdo delegated the call ("شوف الصح إيه و اعمله"): LARGE + PINNED — the
// report is a long scrolling form on a phone, so the primary action must
// stay in the thumb zone. Save: originally a sticky bar inside the scroll
// container; device bug 2026-12-18 (raised bar, content peeking below)
// moved it to a pinned shrink-0 footer below the scroll area, Save 56px.
// Send: the footer row was already pinned by the
// flex-column structure (shrink-0 outside the scroll area); the Send
// button itself grows to 56px and stays dominant. No new text labels.
check('OGN-8: report Save is large + pinned footer, send-screen Send is large + pinned', () => {
  const modalSrc = src('../components/LessonControlModal.tsx');
  assert.ok(
    modalSrc.includes('data-lesson-report-action-bar') && !modalSrc.includes('sticky bottom-0'),
    'Save bar is a pinned footer below the scroll area, not sticky inside it'
  );
  assert.ok(
    modalSrc.includes('min-h-[56px]'),
    'Save button is 56px tall (large, thumb-reachable)'
  );
  assert.ok(
    modalSrc.includes("onClick={() => handleSaveReport()}"),
    'footer Save still calls handleSaveReport (gate + guards intact)'
  );
  assert.ok(
    modalSrc.includes("t('auto_cancel_session')"),
    'quiet red cancel line still under Save'
  );
  assert.ok(
    modalSrc.includes('setShowCancelPrompt(true)'),
    'cancel prompt still reachable from the footer bar'
  );
  const reportSrc = src('../components/ArabicParentReportModal.tsx');
  assert.ok(
    reportSrc.includes('shrink-0 pb-[max(10px,env(safe-area-inset-bottom,10px))]'),
    'send footer stays pinned below the scroll area'
  );
  assert.equal(
    count(reportSrc, 'min-h-[56px]'),
    2,
    'both Send buttons (bulk + individual) are 56px tall'
  );
  assert.ok(
    reportSrc.includes('id="send-whatsapp-parent-btn"'),
    'individual Send button still present'
  );
  assert.ok(
    reportSrc.includes('id="send-whatsapp-group-btn"'),
    'bulk Send button still present'
  );
  assert.ok(
    reportSrc.includes('pendingSendConfirm'),
    'X-P1-9 send-confirmation banner still wired'
  );
  assert.ok(
    reportSrc.includes('handleShareCertificatePdf'),
    'Award (certificate PDF) button still wired'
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
  // lives at the bottom only, now as a large pinned footer bar
  // (LARGE + STICKY, 2026-12-01) so it stays reachable while scrolling.
  assert.ok(!modalSrc.includes('auto_unified_session_report'), 'report header bar removed');
  assert.ok(!modalSrc.includes('auto_hide_report'), 'hide-report button removed');
  assert.ok(modalSrc.includes('data-lesson-report-action-bar'), 'Save lives in the pinned bottom footer');
  assert.ok(modalSrc.includes('min-h-[56px]'), 'Save is large (56px)');
  assert.ok(modalSrc.includes('onClick={() => handleSaveReport()}'), 'bottom Save still present and wired');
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
  const i18nSrc = src('../i18n/translationTypes.ts') + src('../i18n/translationsAr.ts') + src('../i18n/translationsEn.ts') + src('../i18n/translationsDe.ts'); // Bundle E split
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
  // R1-7 (2026-12-06): the gate is now isEffectivelyOnline (which itself
  // requires type === 'online') — same intent, tighter gate.
  assert.ok(
    modalSrc.includes('{isEffectivelyOnline && (') &&
      modalSrc.includes('<GrainLessonMatcherPanel'),
    'Grain panel rendered only for online lessons'
  );
  // N22 (third pass): the rule moved into the shared helper in
  // lessonUtils.ts — the modal calls it, the helper keeps the rule.
  assert.ok(
    modalSrc.includes('isEffectivelyOnlineLesson(selectedLesson, targetGroup)') &&
      src('../utils/lessonUtils.ts').includes("normToken(lesson.type) === 'online' && !(isUntargetedGroupLesson && normToken(targetGroup?.type) === 'offline')"),
    'isEffectivelyOnline still requires an online lesson type'
  );
  // Round30: the bail-out compares the NORMALIZED token (trim/case/
  // separator/synonym spellings like ' Offline '/'in_person'), which is
  // strictly stronger than the old exact compare this pin named.
  assert.ok(
    panelSrc.includes("if (normalizeModeToken(selectedLesson.type) === 'offline') return null;"),
    'panel bails out for offline lessons'
  );
  assert.ok(
    panelSrc.includes("if (normalizeModeToken(selectedLesson.status) === 'cancelled') return null;"),
    'panel bails out for cancelled lessons'
  );
  // The modal itself asks for no Zoom link: the canonical online link is
  // shown as an "open link" button (Zoom Manager / group profile) and as a
  // read-only row in the Grain panel — never as a typed field. The Zoom-link
  // state is only passed down to the online-only Grain panel, never bound
  // to an input in this modal. (The two type="url" inputs here are the Grain
  // recording-link fields.)
  assert.ok(!modalSrc.includes('value={lessonZoomMeetingLink}'), 'no Zoom-link input in the modal');
  // R1-7 (2026-12-06): the header Zoom button gate is now isEffectivelyOnline
  // (which itself requires type === 'online') — same intent, tighter gate.
  assert.ok(
    modalSrc.includes('isEffectivelyOnline && canonicalZoomStatus?.url'),
    'header Zoom button online-only, from the canonical synced link'
  );
  // v2: the Grain panel shows the canonical link read-only (open + copy) and
  // a warning row when unsynced — no typing field anywhere.
  assert.ok(!panelSrc.includes('onChangeZoomMeetingLink'), 'no Zoom-link typing callback in the panel');
  assert.ok(panelSrc.includes('handleCopyZoomLink'), 'canonical link copyable from the panel');
  assert.ok(panelSrc.includes('-Link — vom Programm, nicht von dir') && panelSrc.includes('meetingPlatformName'), 'read-only meeting row labelled as program-provided, platform from link');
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
  // CROSS165-X6: session pills 30px -> 44px touch targets.
  assert.ok(modalSrc.includes('min-w-[44px] min-h-[44px] text-xs font-black rounded-lg'), 'compact session pill row present');
  // The "none" toggles moved into the label rows (so the 11 pills fit).
  assert.ok(modalSrc.includes("key={`dict-${st.id}-none`}"), 'dictation none-toggle present');
  assert.ok(modalSrc.includes("key={`exam-${st.id}-none`}"), 'exam none-toggle present');
});

// --- 13. Lesson-report cleanup: removed translation keys are gone ---------
check('LRC-3: the nine timer/header translation keys are gone', () => {
  const i18nSrc = src('../i18n/translationTypes.ts') + src('../i18n/translationsAr.ts') + src('../i18n/translationsEn.ts') + src('../i18n/translationsDe.ts'); // Bundle E split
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

// --- 14. P1-2 (review round 3): the grades-nudge gate must not lose edits
// Push 4 unified the gate but kept ONE pending slot for the three save
// paths, so (a) Skip replayed a stale snapshot over a newer saved report,
// and (b) a deferred recordings save overwrote a deferred attendance save
// — the attendance tap vanished from the stored report (and the portal)
// while the UI and the sent WhatsApp text still showed it. The fix is a
// per-kind queue (one pending per kind, latest wins), Skip drains them all
// (direct first, then recordings), a successful save stamps the sequence
// and clears the queue, Skip ignores pendings deferred before the last
// successful save, and persistRecordings spreads the local report into
// the saved report.
check('OGN-9a: P1-2 regression — defer attendance then recordings, Skip keeps both', () => {
  const queue = createPendingPersistQueue();
  const attendanceReport = {
    studentAttendance: { s1: 'absent', single: 'absent' },
    arabicTopicsExplained: 'شرح الدرس',
  } as LessonReport;
  // Teacher taps attendance (grades missing) -> deferred ...
  queue.defer({ kind: 'attendance', report: attendanceReport }, 0);
  // ... then pastes a recording link -> also deferred (before the fix it
  // overwrote the single slot and the attendance tap was lost).
  queue.defer({ kind: 'recordings', r1: 'https://grain.co/r/1', currentText: 'تقرير الواتساب' }, 0);
  assert.equal(queue.count(), 2, 'both pendings kept — one slot per kind');
  // Skip drains both, direct first, then recordings (no successful save in between).
  const drained = queue.drain(0);
  assert.deepEqual(drained.map((e) => e.kind), ['attendance', 'recordings'], 'direct save runs before recordings');
  assert.equal(queue.count(), 0, 'queue emptied by drain');
  // Mirror what Skip + persistRecordings do with the drained pendings: the
  // direct save stores its snapshot, then the recordings save spreads the
  // newest local report (which holds the same attendance tap) over it.
  let stored: Record<string, unknown> = {};
  for (const pending of drained) {
    if (pending.kind === 'recordings') {
      stored = { ...stored, ...(attendanceReport as unknown as Record<string, unknown>), recordingLink: pending.r1 };
    } else if (pending.report) {
      stored = { ...(pending.report as unknown as Record<string, unknown>) };
    }
  }
  assert.equal((stored.studentAttendance as Record<string, string>).s1, 'absent', 'stored report keeps the attendance tap');
  assert.equal(stored.recordingLink, 'https://grain.co/r/1', 'stored report keeps the recording link');
});

check('OGN-9b: same kind deferred twice — latest snapshot wins, one entry', () => {
  const queue = createPendingPersistQueue();
  queue.defer({ kind: 'attendance', report: { studentAttendance: { s1: 'absent' } } as LessonReport }, 0);
  queue.defer({ kind: 'attendance', report: { studentAttendance: { s1: 'present' } } as LessonReport }, 0);
  assert.equal(queue.count(), 1, 'one pending per kind');
  const [only] = queue.drain(0);
  assert.equal((only.report as LessonReport).studentAttendance?.s1, 'present', 'latest snapshot wins');
});

check('OGN-9c: pending deferred before a successful save is stale and skipped', () => {
  const queue = createPendingPersistQueue();
  queue.defer({ kind: 'explanation', report: { arabicTopicsExplained: 'قديم' } as LessonReport }, 0);
  // A save succeeded afterwards (sequence 1) — replaying would clobber it.
  assert.deepEqual(queue.drain(1), [], 'stale pending dropped');
  // But a pending deferred AFTER that save still runs.
  queue.defer({ kind: 'explanation', report: { arabicTopicsExplained: 'جديد' } as LessonReport }, 1);
  const [fresh] = queue.drain(1);
  assert.equal((fresh.report as LessonReport).arabicTopicsExplained, 'جديد', 'fresh pending runs');
  queue.clear();
  assert.equal(queue.count(), 0, 'clear empties the queue');
});

check('OGN-9d: stableStringify fingerprints content, not key order', () => {
  assert.equal(
    stableStringify({ b: 1, a: { d: 4, c: 3 } }),
    stableStringify({ a: { c: 3, d: 4 }, b: 1 }),
    'same content, different key order — same fingerprint'
  );
  assert.notEqual(
    stableStringify({ a: 1 }),
    stableStringify({ a: 2 }),
    'different content — different fingerprint'
  );
  assert.equal(
    stableStringify([1, { b: 2, a: 1 }]),
    stableStringify([1, { a: 1, b: 2 }]),
    'arrays keep order, objects sort keys'
  );
});

check('OGN-9e: modal wires the per-kind queue + staleness guard + localReport spread', () => {
  const reportSrc = src('../components/ArabicParentReportModal.tsx');
  assert.ok(reportSrc.includes('createPendingPersistQueue'), 'modal uses the per-kind queue');
  assert.ok(reportSrc.includes('pendingPersistRef.current.defer('), 'defer stores per kind');
  assert.ok(reportSrc.includes('pendingPersistRef.current.drain(saveSeqRef.current)'), 'Skip drains with the save sequence');
  assert.ok(reportSrc.includes('pendingPersistRef.current.clear()'), 'gate-pass and dismiss clear the queue');
  assert.ok(reportSrc.includes('saveSeqRef.current += 1'), 'successful saves stamp the sequence');
  assert.ok(reportSrc.includes('stableStringify(lesson.report)'), 'newer saved reports stamp the sequence too');
  // persistRecordings spreads the local report into BOTH saved reports
  // (updateLesson + saveLessonReport) so a recordings save cannot wipe
  // local edits; the other two occurrences are the gate's gap check and
  // the merged-report memo.
  assert.equal(count(reportSrc, '...(localReport || {})'), 4, 'localReport spread in gate check + both recordings saves + merged memo');
});

console.log(`\n🎉 ALL OLD-GRADES-NUDGE TESTS PASSED (${passed} checks)!`);
