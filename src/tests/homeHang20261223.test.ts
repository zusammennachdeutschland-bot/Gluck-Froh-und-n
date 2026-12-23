/**
 * Home hang hunt 2026-12-23 (countdown frozen ~10 s at 2:44 am,
 * compositor scroll alive = main-thread block).
 *
 * Pins the equivalence of the perf fixes so the caches/indexes can
 * never drift from the scans they replaced:
 * - lessonCleanupService: paid-covered id set vs per-lesson payment
 *   scan; prune-0 analyze invariance without the post-dues pass.
 * - homeworkDeadline: cached cairoEndOfDayMs / parseHomeworkDateMs
 *   repeat + DST + invalid shapes.
 * - firebaseCloudSync: cached sanitizeDocId repeat shapes.
 * - lessonUtils: doesLessonMatchScope group/name scopes,
 *   normalizeName cache.
 * - parentPortalSnapshotPublisher: live-lesson buckets — group
 *   lesson, studentId lesson carrying a groupId, groupless student,
 *   deleted/archived lessons never publish.
 * - homeworkFollowUpUtils: linked-lesson index picks the latest
 *   eligible lesson for a standalone assignment.
 *
 * Run: tsx src/tests/homeHang20261223.test.ts
 */
import assert from 'node:assert/strict';
import {
  analyzeLessonCleanup,
  buildPaidCoveredLessonIds,
  isLessonFullySettled,
} from '../services/lessonCleanupService';
import { cairoEndOfDayMs, parseHomeworkDateMs } from '../shared/homeworkDeadline';
import { sanitizeDocId } from '../shared/firebaseCloudSync';
import { doesLessonMatchScope, normalizeName } from '../utils/lessonUtils';
import {
  buildParentPortalSnapshotForStudent,
  collectStudentSnapshotMirrorIds,
  isLessonForStudent,
} from '../services/parentPortalSnapshotPublisher';
import { buildSeparatedHomeworkTrackingLists } from '../utils/homeworkFollowUpUtils';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

// --- lessonCleanupService: paid-covered set -------------------------
const payments: any[] = [
  { id: 'p1', status: 'paid', lessonIds: [' L1 ', 'L2', ''] },
  { id: 'p2', status: 'unpaid', lessonIds: ['L3'] },
  { id: 'p3', status: 'paid', deleted: true, lessonIds: ['L4'] },
  { id: 'p4', status: ' PAID ', lessonIds: ['L5'] },
  { id: 'p5', status: 'paid', lessonIds: 'L6' },
  null,
];
check('buildPaidCoveredLessonIds matches old scan predicate', () => {
  const covered = buildPaidCoveredLessonIds(payments);
  assert.equal(covered.has('L1'), true); // padded id trimmed
  assert.equal(covered.has('L2'), true);
  assert.equal(covered.has(''), true); // blank edge preserved
  assert.equal(covered.has('L3'), false); // unpaid
  assert.equal(covered.has('L4'), false); // deleted payment
  assert.equal(covered.has('L5'), true); // status token normalized
  assert.equal(covered.has('L6'), false); // non-array lessonIds
});

check('isLessonFullySettled with set equals without set', () => {
  // NB: the old per-lesson scan crashes on a null payment row; the
  // set builder guards it. Equivalence is over real rows.
  const realPayments = payments.filter(Boolean);
  const covered = buildPaidCoveredLessonIds(realPayments);
  const mk = (id: string): any => ({
    id, groupId: 'g1', date: '2025-01-01', time: '10:00', status: 'completed',
    report: { paymentStatus: 'paid' },
  });
  for (const id of ['L1', ' L1', 'L3', 'L4', 'L5', 'LX', '']) {
    assert.equal(
      isLessonFullySettled(mk(id), [], realPayments, covered),
      isLessonFullySettled(mk(id), [], realPayments),
      `settled mismatch for ${JSON.stringify(id)}`
    );
  }
});

check('analyzeLessonCleanup prune-0 keeps invariance + totals', () => {
  const lessons: any[] = [
    { id: 'a', groupId: 'g1', date: '2026-12-20', time: '10:00', status: 'completed' },
    { id: 'b', groupId: 'g1', date: '2026-12-21', time: '10:00', status: 'scheduled' },
  ];
  const groups: any[] = [{ id: 'g1', name: 'G1', pricePerSession: 100, sessionCount: 4 }];
  const students: any[] = [{ id: 's1', name: 'S One', groupId: 'g1' }];
  const out = analyzeLessonCleanup(lessons, groups, students, [], [], new Date('2026-12-23T02:44:00'));
  assert.equal(out.totalToPrune, 0);
  assert.equal(out.financialInvarianceVerified, true);
  assert.equal(out.postUnpaidBalancesTotal, out.preUnpaidBalancesTotal);
});

// --- homeworkDeadline caches ---------------------------------------
check('cairoEndOfDayMs cached repeats + invalid + DST', () => {
  const a = cairoEndOfDayMs('2026-12-23');
  assert.equal(a, cairoEndOfDayMs('2026-12-23'));
  assert.ok(Number.isFinite(a));
  // Egypt DST starts last Friday of April: end-of-day still finite
  // and after start-of-day on the transition date.
  const dst = cairoEndOfDayMs('2026-04-24');
  assert.ok(Number.isFinite(dst));
  assert.ok(dst > cairoEndOfDayMs('2026-04-23'));
  assert.ok(Number.isNaN(cairoEndOfDayMs('not-a-date')));
  assert.ok(Number.isNaN(cairoEndOfDayMs('not-a-date'))); // NaN cached too
});

check('parseHomeworkDateMs cached repeats across shapes', () => {
  for (const raw of ['2026-12-23', '23/12/2026', '٢٣/١٢/٢٠٢٦', 'garbage', '']) {
    assert.equal(parseHomeworkDateMs(raw), parseHomeworkDateMs(raw), raw);
  }
  assert.ok(Number.isFinite(parseHomeworkDateMs('2026-12-23')));
});

// --- sanitizeDocId cache -------------------------------------------
check('sanitizeDocId cached repeats', () => {
  assert.equal(sanitizeDocId(' hw_1 '), sanitizeDocId(' hw_1 '));
  assert.equal(sanitizeDocId(''), 'hw_default');
  assert.equal(sanitizeDocId(''), 'hw_default');
  assert.equal(sanitizeDocId('ＨＷ１'), sanitizeDocId('ＨＷ１'));
  assert.equal(sanitizeDocId(null as any), 'hw_default');
});

// --- lessonUtils scope + normalizeName ------------------------------
check('doesLessonMatchScope group and name scopes', () => {
  const groupLesson: any = { id: 'l1', groupId: 'g1', studentName: 'Ahmed Samy' };
  assert.equal(doesLessonMatchScope({ id: 'c1', groupId: 'g1' } as any, groupLesson), true);
  assert.equal(doesLessonMatchScope({ id: 'c2', groupId: 'g2' } as any, groupLesson), false);
  const privateLesson: any = { id: 'l2', studentId: 's1', studentName: 'Ahmed Samy' };
  assert.equal(
    doesLessonMatchScope({ id: 'c3', studentName: 'ahmed  samy' } as any, privateLesson),
    true
  );
  assert.equal(
    doesLessonMatchScope({ id: 'c4', studentName: 'Mona Ali' } as any, privateLesson),
    false
  );
});

check('normalizeName cached repeats', () => {
  assert.equal(normalizeName('  Ahmed_Samy '), 'ahmed samy');
  assert.equal(normalizeName('  Ahmed_Samy '), 'ahmed samy');
  assert.equal(normalizeName(undefined), '');
  assert.equal(normalizeName(''), '');
});

// --- portal live-lesson buckets -------------------------------------
check('portal buckets: group / studentId / deleted / archived', () => {
  const student: any = { id: 's1', name: 'S One', groupId: 'g1' };
  const other: any = { id: 's2', name: 'S Two', groupId: 'g1' };
  const lessons: any[] = [
    { id: 'gl1', groupId: 'g1', date: '2026-12-01', time: '10:00', status: 'completed',
      report: { recordingLink: 'https://youtu.be/gl1' } },
    // studentId lesson carrying a groupId belongs ONLY to that student
    { id: 'own1', groupId: 'g1', studentId: 's1', date: '2026-12-02', time: '10:00',
      status: 'completed', report: { recordingLink: 'https://youtu.be/own1' } },
    { id: 'own2', groupId: 'g1', studentId: 's2', date: '2026-12-03', time: '10:00',
      status: 'completed', report: { recordingLink: 'https://youtu.be/own2' } },
    { id: 'del1', groupId: 'g1', date: '2026-12-04', time: '10:00', status: 'completed',
      deleted: true, report: { recordingLink: 'https://youtu.be/del1' } },
    { id: 'arc1', groupId: 'g1', date: '2026-12-05', time: '10:00', status: 'completed',
      archived: true, report: { recordingLink: 'https://youtu.be/arc1' } },
    { id: 'other-group', groupId: 'g2', date: '2026-12-06', time: '10:00',
      status: 'completed', report: { recordingLink: 'https://youtu.be/og' } },
  ];
  assert.equal(isLessonForStudent(lessons[1], student), true);
  assert.equal(isLessonForStudent(lessons[1], other), false);
  const idsS1 = collectStudentSnapshotMirrorIds(student, lessons);
  const idsS2 = collectStudentSnapshotMirrorIds(other, lessons);
  // mirror ids derive from youtube links; deleted/archived/other-group
  // lessons must never appear for either student.
  for (const banned of ['del1', 'arc1', 'og']) {
    assert.equal(idsS1.includes(banned), false, `s1 leaked ${banned}`);
    assert.equal(idsS2.includes(banned), false, `s2 leaked ${banned}`);
  }
  assert.equal(idsS1.includes('own2'), false, 's1 leaked s2 lesson');
  assert.equal(idsS2.includes('own1'), false, 's2 leaked s1 lesson');
  // Full snapshot builds for both students over the same array
  // (second build hits the bucket cache) without throwing.
  const groups: any[] = [{ id: 'g1', name: 'G1', pricePerSession: 100, sessionCount: 4 }];
  const snap1 = buildParentPortalSnapshotForStudent(student, groups[0], lessons, groups, [], []);
  const snap2 = buildParentPortalSnapshotForStudent(other, groups[0], lessons, groups, [], []);
  assert.ok(snap1 && snap2);
  assert.equal(JSON.stringify(snap1).includes('del1'), false);
  assert.equal(JSON.stringify(snap2).includes('arc1'), false);
});

// --- homework followup linked-lesson index --------------------------
check('followup index picks latest eligible linked lesson', () => {
  const now = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const recent = iso(new Date(now.getTime() - 2 * 86400000));
  const older = iso(new Date(now.getTime() - 5 * 86400000));
  const lessons: any[] = [
    { id: 'old', groupId: 'g1', date: older, time: '10:00', status: 'completed',
      report: { onlineHomeworkAssignmentId: 'hw1' } },
    { id: 'new', groupId: 'g1', date: recent, time: '10:00', status: 'completed',
      report: { onlineHomeworkAssignmentId: 'hw1' } },
    { id: 'gone', groupId: 'g1', date: recent, time: '12:00', status: 'completed',
      deleted: true, report: { onlineHomeworkAssignmentId: 'hw1' } },
  ];
  const out = buildSeparatedHomeworkTrackingLists({
    lessons,
    groups: [{ id: 'g1', name: 'G1' } as any],
    students: [{ id: 's1', name: 'S One', groupId: 'g1' } as any],
    assignments: [{
      id: 'hw1', groupId: 'g1', title: 'HW', status: 'open',
      createdAt: recent, dueDate: recent,
    } as any],
    submissions: [],
    now,
  } as any);
  const all = [...out.normalFollowUps, ...out.onlineFollowUps];
  const item = all.find((i: any) => i.latestCompletedLesson?.id === 'new');
  assert.ok(item, `expected latest linked lesson 'new', got ${all.map((i: any) => i.latestCompletedLesson?.id)}`);
});

console.log(`\nhomeHang20261223: ${passed} checks passed`);
