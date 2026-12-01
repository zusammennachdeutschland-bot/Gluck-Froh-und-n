import assert from 'node:assert/strict';
import {
  stripAbsentStudentGradesFromReport,
  isLessonTopicLeakedFromTeacherNotes
} from '../utils/lessonUtils';

// PORTAL P2 FIXES — re-review 2026-12-01:
// - P2-12: bypass saves (parent-report modal's onSaveReport, history view,
//   blur-saves, StartLessonNow, timeline) called saveLessonReport directly
//   and persisted unstripped absent-student grades. The strip now lives in
//   saveLessonReport (single choke point); these tests lock the pure helper.
// - P2-13: lessons saved before the X-P1-2 fix may carry a topic copied
//   verbatim from the teacher-private teacherNotes. The publisher suppresses
//   such a topic at publish time; these tests lock the leak detector.
// Run with:
//   npx tsx src/tests/portalP2Fixes.test.ts

console.log('--- Running Portal P2 Fixes Tests ---');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  process.stdout.write(`✓ ${name}\n`);
}

// --- P2-12: stripAbsentStudentGradesFromReport -----------------------------

const baseReport = (): any => ({
  arabicTopicsExplained: 'شرحنا الجمع',
  studentAttendance: { s_absent: 'absent', s_present: 'present' },
  studentHomeworkDone: { s_absent: 'yes', s_present: 'yes' },
  studentDictationGrade: { s_absent: 8, s_present: 9 },
  studentExamGrade: { s_absent: 7, s_present: 10 },
  studentHomeworkGrade: { s_absent: 6, s_present: 8 },
  studentPerformance: {
    s_absent: { level: 'good' },
    s_present: { level: 'excellent' }
  }
});

check('P2-12: absent student loses grades/performance/homework-done', () => {
  const stripped = stripAbsentStudentGradesFromReport(baseReport());
  assert.equal(stripped.studentHomeworkDone.s_absent, undefined);
  assert.equal(stripped.studentDictationGrade.s_absent, undefined);
  assert.equal(stripped.studentExamGrade.s_absent, undefined);
  assert.equal(stripped.studentHomeworkGrade.s_absent, undefined);
  assert.equal(stripped.studentPerformance.s_absent, undefined);
});

check('P2-12: present student keeps everything', () => {
  const stripped = stripAbsentStudentGradesFromReport(baseReport());
  assert.equal(stripped.studentHomeworkDone.s_present, 'yes');
  assert.equal(stripped.studentDictationGrade.s_present, 9);
  assert.equal(stripped.studentExamGrade.s_present, 10);
  assert.equal(stripped.studentHomeworkGrade.s_present, 8);
  assert.equal(stripped.studentPerformance.s_present.level, 'excellent');
  assert.equal(stripped.arabicTopicsExplained, 'شرحنا الجمع');
});

check('P2-12: no absent students returns the report unchanged', () => {
  const report = baseReport();
  report.studentAttendance = { s_present: 'present' };
  assert.strictEqual(stripAbsentStudentGradesFromReport(report), report);
});

check('P2-12: report without any attendance map is returned unchanged', () => {
  const report = baseReport();
  delete report.studentAttendance;
  assert.strictEqual(stripAbsentStudentGradesFromReport(report), report);
});

check('P2-12: student with no attendance entry keeps their grades', () => {
  const report = baseReport();
  report.studentHomeworkDone.s_unrecorded = 'yes';
  report.studentDictationGrade.s_unrecorded = 5;
  const stripped = stripAbsentStudentGradesFromReport(report);
  assert.equal(stripped.studentHomeworkDone.s_unrecorded, 'yes');
  assert.equal(stripped.studentDictationGrade.s_unrecorded, 5);
});

check('P2-12: input report is not mutated', () => {
  const report = baseReport();
  const before = JSON.stringify(report);
  stripAbsentStudentGradesFromReport(report);
  assert.equal(JSON.stringify(report), before);
});

check('P2-12: stripping is idempotent', () => {
  const once = stripAbsentStudentGradesFromReport(baseReport());
  const twice = stripAbsentStudentGradesFromReport(once);
  assert.deepEqual(twice, once);
});

// --- P2-13: isLessonTopicLeakedFromTeacherNotes ----------------------------

const leakedLesson = (topic: string, notes: string): any => ({
  topic,
  report: { teacherNotes: notes }
});

check('P2-13: topic identical to the private notes is a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('ملاحظة سرية عن الطالب', 'ملاحظة سرية عن الطالب')
    ),
    true
  );
});

check('P2-13: whitespace differences do not hide the leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('ملاحظة  سرية\nعن الطالب', 'ملاحظة سرية عن الطالب')
    ),
    true
  );
});

check('P2-13: long verbatim topic passage from the notes is a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson(
        'شرحنا قاعدة الجمع بالتفصيل مع أمثلة كثيرة',
        'شرحنا قاعدة الجمع بالتفصيل مع أمثلة كثيرة وكان الطالب ممتاز'
      )
    ),
    true
  );
});

check('P2-13: long notes fully inside the topic are a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson(
        'شرحنا قاعدة الجمع بالتفصيل وكان الطالب ممتاز جدا اليوم',
        'شرحنا قاعدة الجمع بالتفصيل'
      )
    ),
    true
  );
});

check('P2-13: genuine different topic is not a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('الأفعال المنفصلة', 'ملاحظة مختلفة تماما')
    ),
    false
  );
});

check('P2-13: short shared word is not a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('Verben', 'راجعنا اليوم Verben مع الطالب وكان ضعيفا فيها')
    ),
    false
  );
});

check('P2-13: missing topic or missing notes is not a leak', () => {
  assert.equal(isLessonTopicLeakedFromTeacherNotes({ topic: 'الجمع' } as any), false);
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes({
      report: { teacherNotes: 'ملاحظة' }
    } as any),
    false
  );
  assert.equal(isLessonTopicLeakedFromTeacherNotes(null), false);
  assert.equal(isLessonTopicLeakedFromTeacherNotes(undefined), false);
});

console.log(`--- All Portal P2 Fixes Tests passed (${passed} checks) ---`);
