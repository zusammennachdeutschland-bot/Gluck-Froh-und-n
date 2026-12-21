import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateOverallAttendance,
  stripAbsentStudentGradesFromReport,
  resolveReportHomework,
  findStudentsMissingGrades,
} from '../utils/lessonUtils';
import { buildLessonReportCardData, reportCardDateLabel } from '../utils/reportCardShare';
import {
  autoSuggestReplacements,
  formatSecretaryNotification,
  getTeacherStageName,
  calculateStaffAttendanceMetrics,
} from '../utils/staffAttendanceUtils';
import { detectPreviousHomework, resolveAbsentSafeStudentPayment } from '../components/LessonControlModal';
import { findArabicReportPreviousHomework } from '../components/ArabicParentReportModal';
import { buildQueueMessageForStudent } from '../utils/whatsappQueueUtils';
import { resolveReportGroupPayTargets } from '../components/ReportsView';
import { countStudentAttendanceForCertificate } from '../utils/certificateUtils';

// Team 12/40 (2026-12-21): attendance / lesson reports substance.
// Run: npx tsx src/tests/team12ReportsAttendance20261221.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};

check('overall attendance: deleted/archived/1:1-in-group/unrecorded/duplicate never invented', () => {
  const students: any[] = [
    { id: 's1', groupId: 'g1' }, { id: 's2', groupId: 'g1' },
    { id: 's3', groupId: 'g1', status: 'archived' },
    { id: 's4', groupId: 'g1', deleted: true },
  ];
  const lessons: any[] = [
    // group lesson, map names s1 present + s2 absent; s3/s4 excluded,
    // a later joiner missing from the map is not present
    { id: 'l1', groupId: 'g1', status: 'completed', report: { studentAttendance: { s1: 'present', s2: 'absent' } } },
    { id: 'l1', groupId: 'g1', status: 'completed', report: { studentAttendance: { s1: 'present', s2: 'absent' } } },
    // deleted lesson
    { id: 'l2', groupId: 'g1', status: 'completed', deleted: true, report: { attendanceStatus: 'present' } },
    // 1:1 lesson carrying groupId counts only its student
    { id: 'l3', groupId: 'g1', studentId: 's1', status: 'completed', report: { attendanceStatus: 'late' } },
    // unrecorded is not present
    { id: 'l4', groupId: 'g1', status: 'completed', report: {} },
    // old format: overall status, live roster only (s1+s2)
    { id: 'l5', groupId: 'g1', status: 'completed', report: { attendanceStatus: 'present' } },
  ];
  assert.deepEqual(calculateOverallAttendance(lessons, students),
    { presentCount: 3, lateCount: 1, absentCount: 1 });
});

check('absent strip also removes legacy studentScores', () => {
  const out: any = stripAbsentStudentGradesFromReport({
    studentAttendance: { s1: 'absent', s2: 'present' },
    studentScores: { s1: 9, s2: 7 },
    studentDictationGrade: { s1: 9, s2: 7 },
  } as any);
  assert.deepEqual(out.studentScores, { s2: 7 });
  assert.deepEqual(out.studentDictationGrade, { s2: 7 });
});

check('report homework: explicit-none/unspecified with punctuation', () => {
  assert.equal(resolveReportHomework({ arabicHomeworkRequired: 'لا يوجد واجب.' } as any, null, 'ar').isExplicitNone, true);
  assert.equal(resolveReportHomework({ arabicHomeworkRequired: 'غير محدد.' } as any, null, 'ar').isMissing, true);
  assert.equal(resolveReportHomework({ arabicHomeworkRequired: 'حل صـ 25.' } as any, null, 'ar').text, 'حل صـ 25.');
});

check('missing-grades nudge: NaN/out-of-range/whitespace level do not hide it', () => {
  const gaps = findStudentsMissingGrades(
    [{ id: 's1', name: 'A' }, { id: 's2', name: 'B' }, { id: 's3', name: 'C' }],
    { s1: 'present', s2: 'present', s3: 'present' },
    { s1: NaN, s2: 15, s3: 0 },
    {},
    { s1: { level: '  ' } }
  );
  assert.deepEqual(gaps.map(g => g.studentId), ['s1', 's2']);
});

check('report card: absent gets no stars/homework%, archived out of group total, maps merge', () => {
  const lesson: any = {
    id: 'l1', groupId: 'g1', date: '2026-12-20', title: 'G',
    report: {
      studentAttendance: { s1: 'absent' },
      studentHomeworkDone: { s1: 'yes' },
      studentPerformance: { s1: { participationScore: 10, speakingScore: 10, readingScore: 10 } },
    },
  };
  const card = buildLessonReportCardData({
    lesson, students: [{ id: 's1', name: 'A' } as any], student: { id: 's1', name: 'A' } as any,
    mode: 'individual', localReport: { studentHomeworkDone: {}, studentPerformance: {} } as any,
  });
  assert.equal(card.stars, 0);
  assert.equal(card.homeworkPctLabel, '');
  assert.equal(card.attendanceLabel, '0 / 1');

  const groupCard = buildLessonReportCardData({
    lesson: { ...lesson, report: { studentAttendance: { s1: 'present', s2: 'present' } } },
    students: [
      { id: 's1', name: 'A' }, { id: 's2', name: 'B' },
      { id: 's3', name: 'C', status: 'archived' }, { id: 's4', name: 'D', deleted: true },
    ] as any,
    mode: 'group',
  });
  assert.equal(groupCard.attendanceLabel, '2 / 2');

  // partial local map must not shadow the saved homework entry
  const merged = buildLessonReportCardData({
    lesson: { ...lesson, report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: 'yes' } } },
    students: [{ id: 's1', name: 'A' } as any], student: { id: 's1', name: 'A' } as any,
    mode: 'individual', localReport: { studentHomeworkDone: {} } as any,
  });
  assert.equal(merged.homeworkPctLabel, '100%');
  assert.ok(reportCardDateLabel({ date: '20.12.2026' } as any).includes('20/12/2026'));
});

check('staff: stage casing canonical, secretary message normalized', () => {
  assert.equal(getTeacherStageName({ stage: 'primary' } as any), 'Primary');
  assert.ok(formatSecretaryNotification('ABSENCE' as any, 'أحمد', '2026-9-3').includes('غياب'));
  assert.ok(formatSecretaryNotification('absence', 'أحمد', '2026-9-3').includes('03/09/2026'));
  assert.ok(formatSecretaryNotification('late_arrival', 'أحمد', '2026-09-03', -5).includes('بمقدار 0'));
  assert.ok(formatSecretaryNotification('early_leave', 'أحمد', '2026-09-03', NaN).includes('بمقدار 0'));
});

check('staff: one substitute cannot cover two classes in the same period', () => {
  const out = autoSuggestReplacements(
    'absent1', 'sunday',
    [{ periodNumber: 1, className: '5A' }, { periodNumber: 1, className: '5B' }, { periodNumber: 2, className: '5A' }],
    [
      { id: 't1', name: 'One', isActive: true },
      { id: 't2', name: 'Two', isActive: true },
      { id: 't3', name: 'Gone', isActive: true, deleted: true },
    ] as any,
    { teacherSchedules: {} } as any,
    {}
  );
  assert.notEqual(out[0].replacementTeacherId, out[1].replacementTeacherId);
  assert.ok(out.every(a => a.replacementTeacherId !== 't3'));
});

check('staff metrics: zero-minute/unknown are not violations, Infinity cannot poison totals', () => {
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const metrics = calculateStaffAttendanceMetrics(
    [
      { id: 'r1', teacherId: 't1', teacherName: 'T', date: iso, type: 'late_arrival', delayMinutes: 0 },
      { id: 'r2', teacherId: 't1', teacherName: 'T', date: iso, type: 'note' },
      { id: 'r3', teacherId: 't1', teacherName: 'T', date: iso, type: 'late_arrival', delayMinutes: Infinity },
      { id: 'r4', teacherId: 't1', teacherName: 'T', date: iso, type: 'absence', absenceStatus: 'unexcused' },
    ] as any,
    [{ id: 't1', name: 'T', isActive: true }] as any,
    {} as any,
    'all', 'all'
  );
  assert.equal(metrics.totalLateArrivals, 0);
  assert.equal(metrics.totalDelayMinutes, 0);
  assert.equal(metrics.teacherStats[0].totalViolations, 1);
  assert.equal(metrics.teachersWithViolationsCount, 1);
});

check('partial payment amount survives report save; partial-on-0 becomes pending', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('present', { status: 'partial', amount: 150 } as any, false, 400),
    { status: 'partial', amount: 150 });
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('present', { status: 'partial', amount: 0 } as any, false, 400),
    { status: 'pending', amount: 0 });
  const src = read('src/components/LessonControlModal.tsx');
  assert.ok(src.includes('allStudentsAbsent'), 'all-absent group saves absent overall');
  // Integrator: normalized status token.
  assert.ok(src.includes("normTok22(sp?.status) === 'partial'"), 'amountPaid includes partial collections');
});

check('previous homework: classmate private, future range-time, explicit-none, same-time all excluded', () => {
  const current: any = { id: 'cur', groupId: 'g1', studentId: 's1', studentName: 'Ali', date: '2026-12-20', time: '21:00' };
  const lessons: any[] = [
    current,
    // classmate private lesson in same group, earlier
    { id: 'p1', groupId: 'g1', studentId: 's2', date: '2026-12-19', time: '21:00', report: { arabicHomeworkRequired: 'واجب زميل' } },
    // future lesson with range time (NaN parse used to count as prior)
    { id: 'f1', groupId: 'g1', date: '2026-12-27', time: '21:00-22:00', report: { arabicHomeworkRequired: 'واجب مستقبلي' } },
    // same start time
    { id: 'same', groupId: 'g1', date: '2026-12-20', time: '21:00', report: { arabicHomeworkRequired: 'واجب نفس الوقت' } },
    // explicit none, earlier than the real one
    { id: 'none1', groupId: 'g1', date: '2026-12-18', time: '21:00', report: { arabicHomeworkRequired: 'لا يوجد واجب' } },
    // the real previous homework
    { id: 'real', groupId: 'g1', date: '2026-12-13', time: '21:00-22:00', report: { arabicHomeworkRequired: 'حل صـ 10' } },
  ];
  assert.equal(detectPreviousHomework(lessons, current), 'حل صـ 10');
  assert.equal(findArabicReportPreviousHomework(lessons, current, 'g1', 's1', 'Ali'), 'حل صـ 10');
});

check('queue report: absent feedback hidden, invalid grade/hwDone omitted, unrecorded not present', () => {
  const student: any = { id: 's1', name: 'Ali', gender: 'male' };
  const profile: any = { displayName: 'Herr X', arabicName: 'الأستاذ' };
  const absentLesson: any = {
    id: 'l1', groupId: 'g1', date: '2026-12-20', time: '21:00', title: 'G',
    report: {
      studentAttendance: { s1: 'absent' },
      studentPerformance: { s1: { generatedFeedback: { parent: 'أداء ممتاز اليوم' } } },
      studentDictationGrade: { s1: 15 },
      studentHomeworkDone: { s1: 'maybe' },
      arabicHomeworkRequired: 'غير محدد',
    },
  };
  const msg = buildQueueMessageForStudent(student, absentLesson, profile, { templateType: 'egyptian' } as any);
  assert.ok(msg.includes('غائب'), 'absence stated');
  assert.ok(!msg.includes('أداء ممتاز'), 'no performance feedback for absent');
  assert.ok(!msg.includes('15'), 'no invalid grade');
  assert.ok(!msg.includes('غير محدد'), 'unspecified homework not printed');

  const unrecorded: any = { ...absentLesson, report: {} };
  const custom = buildQueueMessageForStudent(student, unrecorded, profile,
    { templateType: 'custom', customTemplate: 'الحالة: {الحالة}' } as any);
  assert.ok(custom.includes('غير مسجل') && !custom.includes('حاضر'), 'unrecorded is not present');
});

check('reports pay targets: deleted/exempt/invalid-date bill nobody, paid entry settled', () => {
  const students: any[] = [{ id: 's1', groupId: 'g1' }, { id: 's2', groupId: 'g1', status: 'archived' }];
  const base: any = { id: 'l1', groupId: 'g1', date: '2026-12-10', status: 'completed', amountDue: 400 };
  assert.deepEqual(resolveReportGroupPayTargets({ ...base, deleted: true }, students, 400, null, '2026-12-16'), []);
  assert.deepEqual(resolveReportGroupPayTargets({ ...base, paymentStatus: 'exempted' }, students, 400, null, '2026-12-16'), []);
  assert.deepEqual(resolveReportGroupPayTargets({ ...base, date: 'not-a-date' }, students, 400, null, '2026-12-16'), []);
  const paidDiscounted: any = {
    ...base,
    studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 300, amountDue: 400 } },
  };
  assert.deepEqual(resolveReportGroupPayTargets(paidDiscounted, students, 400, null, '2026-12-16'), []);
  const src = read('src/components/ReportsView.tsx');
  // Integrator: normalized status tokens.
  assert.ok(src.includes("normTok21(l.status) === 'completed' && normTok21(l.paymentStatus) !== 'paid' && normTok21(l.paymentStatus) !== 'exempted'"),
    'unpaid filter + last-session warning require completed, non-exempt');
});

check('certificate attendance: classmate private, duplicates, cancelled current excluded', () => {
  const lessons: any[] = [
    { id: 'a', groupId: 'g1', status: 'completed', report: { attendanceStatus: 'present' } },
    { id: 'a', groupId: 'g1', status: 'completed', report: { attendanceStatus: 'present' } },
    // classmate private lesson, old report no map
    { id: 'b', groupId: 'g1', studentId: 's2', status: 'completed', report: { attendanceStatus: 'present' } },
    { id: 'cur', groupId: 'g1', status: 'cancelled', report: { attendanceStatus: 'present' } },
  ];
  assert.deepEqual(countStudentAttendanceForCertificate(lessons, 's1', 'g1', 'cur', 'present'),
    { presentCount: 1, lateCount: 0, absentCount: 0 });
});

check('parent modal source guards: unrecorded EN/DE, clean absence, hw window, per-student prev-hw', () => {
  const src = read('src/components/ArabicParentReportModal.tsx');
  assert.ok(src.includes("resolvedAtt === 'present' ? '✅ Present' : ''"), 'EN unrecorded not Present');
  assert.ok(src.includes("resolvedAtt === 'present' ? '✅ Anwesend' : ''"), 'DE unrecorded not Anwesend');
  assert.ok(src.includes('cleanAttLine'), 'student-clean report states absence/late');
  assert.ok(src.includes('seenHwLessonIds'), 'hw completion dedupes and windows to current lesson');
  assert.ok(src.includes('prevHwStudentRef'), 'previous-homework resets per report student');
});

console.log(`\nteam12ReportsAttendance20261221: ${passed} checks passed`);
