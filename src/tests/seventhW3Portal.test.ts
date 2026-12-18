/**
 * Seventh-pass W3 (2026-12-09): parent portal S7-20..S7-27.
 * Publisher behaviour is tested through buildParentPortalSnapshotForStudent;
 * server-DTO rules through the pure helpers expressApp exports for them
 * (the DTO builder itself needs Firestore), plus source pins that the
 * helpers are actually wired into the DTO / confirm-payment / page.
 * Run: ./node_modules/.bin/tsx src/tests/seventhW3Portal.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import {
  canParentConfirmPayment,
  capPortalHomeworkRows,
  clampPortalCount,
  clampPortalPercent,
  derivePortalCourseGuestKey,
  isLiveAssignmentVisibleToPortalStudent,
  isLiveHomeworkUpcoming,
  sanitizePortalGrade,
  sanitizePortalHttpUrl
} from '../api/expressApp';
import type { Group, Lesson, Student } from '../types';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};

const SID = 'stu_s7';
const day = (offset: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${dd}`;
};
const student = (over: any = {}): Student =>
  ({ id: SID, name: 'Test', groupId: 'grp_s7', status: 'active', ...over }) as Student;
const group = { id: 'grp_s7', name: 'G', type: 'online', sessionCount: 4, startingSessionNumber: 1 } as Group;
const lesson = (id: string, date: string, report: any, over: any = {}): Lesson =>
  ({
    id,
    date,
    groupId: 'grp_s7',
    title: 'G Lektion',
    time: '09:00',
    type: 'online',
    status: 'completed',
    report,
    ...over
  }) as Lesson;
const snap = (lessons: Lesson[], stu: Student = student()) =>
  buildParentPortalSnapshotForStudent(stu, group, lessons, [group], []);

// --- S7-21: absent at the checking lesson must not freeze the row Pending.
check('S7-21 homework checked at the next attended lesson, grade shown', () => {
  const s = snap([
    lesson('l1', day(-14), { arabicHomeworkRequired: 'Seite 5' }),
    lesson('l2', day(-7), {
      studentAttendance: { [SID]: 'absent' },
      studentHomeworkDone: { [SID]: 'no' },
      studentHomeworkGrade: { [SID]: 3 }
    }),
    lesson('l3', day(-1), {
      arabicHomeworkRequired: 'Seite 9',
      studentHomeworkDone: { [SID]: 'yes' },
      studentHomeworkGrade: { [SID]: 8 }
    })
  ]);
  const older = s.openHomework.find((r) => r.writtenText === 'Seite 5') as any;
  assert.ok(older, 'older homework row present');
  assert.equal(older.done, true, 'done from the attended checking lesson');
  assert.equal(older.upcoming, false);
  assert.equal(older.grade, 8, 'grade from the attended checking lesson');
  const newest = s.openHomework.find((r) => r.writtenText === 'Seite 9') as any;
  assert.equal(newest.upcoming, true, 'newest assignment still upcoming');
  assert.equal(newest.done, false, 'upcoming never Done');
  assert.equal(newest.grade ?? null, null);
});

check('S7-21 only absent/no-data lessons after assignment stays upcoming', () => {
  const s = snap([
    lesson('l1', day(-14), { arabicHomeworkRequired: 'Seite 5' }),
    lesson('l2', day(-7), { studentAttendance: { [SID]: 'absent' } }),
    lesson('l3', day(-1), { studentAttendance: { [SID]: 'present' } })
  ]);
  const row = s.openHomework[0] as any;
  assert.equal(row.upcoming, true);
  assert.equal(row.done, false);
  assert.equal(row.grade ?? null, null);
});

// --- S7-23: pre-join group content (homework + taught) never reaches them.
check('S7-23 homework/taught from before joining are excluded', () => {
  const stu = student({ joinedDate: day(-10) });
  const s = snap(
    [
      lesson('l0', day(-20), {
        arabicHomeworkRequired: 'PreJoinHW',
        arabicTopicsExplained: 'PreJoinTopic'
      }),
      lesson('l1', day(-1), {
        arabicHomeworkRequired: 'AfterJoinHW',
        arabicTopicsExplained: 'AfterJoinTopic'
      })
    ],
    stu
  );
  assert.ok(!s.openHomework.some((r) => r.writtenText === 'PreJoinHW'));
  assert.ok(s.openHomework.some((r) => r.writtenText === 'AfterJoinHW'));
  assert.equal(s.taught, 'AfterJoinTopic');
  assert.ok(!(s.taughtHistory || []).some((h) => h.text === 'PreJoinTopic'));
});

// --- S7-24: future/scheduled lessons carrying a report publish nothing.
check('S7-24 future scheduled report leaks no homework/grade/note/taught/recording', () => {
  const s = snap([
    lesson('l1', day(-2), {
      arabicHomeworkRequired: 'Seite 5',
      arabicTopicsExplained: 'PastTopic',
      studentDictationGrade: { [SID]: 7 },
      studentPerformance: { [SID]: { generatedFeedback: { parent: 'PastNote' } } }
    }),
    lesson(
      'l2',
      day(7),
      {
        arabicHomeworkRequired: 'FutureHW',
        arabicTopicsExplained: 'FutureTopic',
        studentDictationGrade: { [SID]: 10 },
        studentHomeworkDone: { [SID]: 'yes' },
        studentHomeworkGrade: { [SID]: 10 },
        studentPerformance: { [SID]: { generatedFeedback: { parent: 'FutureNote' } } },
        recordingLink: 'https://www.youtube.com/watch?v=future12345'
      },
      { status: 'scheduled' }
    ),
    lesson(
      'l3',
      day(-1),
      {
        arabicHomeworkRequired: 'ScheduledPastHW',
        arabicTopicsExplained: 'ScheduledPastTopic',
        recordingLink: 'https://www.youtube.com/watch?v=schedpast12'
      },
      { status: 'scheduled' }
    )
  ]);
  assert.ok(!s.openHomework.some((r) => r.writtenText === 'FutureHW'));
  assert.ok(!s.openHomework.some((r) => r.writtenText === 'ScheduledPastHW'));
  const row = s.openHomework.find((r) => r.writtenText === 'Seite 5') as any;
  assert.equal(row.upcoming, true, 'future checking lesson does not check homework');
  assert.equal(row.done, false);
  assert.equal(s.taught, 'PastTopic');
  assert.equal(s.feedback?.text, 'PastNote');
  assert.ok(!(s.dictationGrades || []).some((g) => g.grade === 10));
  assert.ok(!(s.recordings || []).some((r) => r.url.includes('future12345')));
  assert.ok(!(s.recordings || []).some((r) => r.url.includes('schedpast12')));
});

// --- S7-20: live group assignment roster is honoured.
check('S7-20 assignedStudents roster gates the live assignment', () => {
  const rostered = {
    id: 'a1',
    groupId: 'grp_s7',
    audienceMode: 'group',
    assignedStudents: [{ id: 'other1', name: 'A' }, { id: 'other2', name: 'B' }]
  };
  assert.equal(isLiveAssignmentVisibleToPortalStudent(rostered, SID), false);
  assert.equal(
    isLiveAssignmentVisibleToPortalStudent(
      { ...rostered, assignedStudents: [{ id: SID, name: 'Test' }] },
      SID
    ),
    true
  );
  // Legacy whole-group assignment (no roster recorded) stays visible.
  assert.equal(
    isLiveAssignmentVisibleToPortalStudent({ id: 'a2', groupId: 'grp_s7', audienceMode: 'group', assignedStudents: [] }, SID),
    true
  );
  assert.equal(
    isLiveAssignmentVisibleToPortalStudent({ id: 'a3', groupId: 'grp_s7' }, SID),
    true
  );
  const dto = read('src/api/expressApp.ts');
  assert.ok(dto.includes('isLiveAssignmentVisibleToPortalStudent(a, studentId)'), 'DTO loop applies the roster gate');
});

// --- S7-22: server-side I-paid guard.
check('S7-22 confirm-payment rejects 0/paid/exempted/not-due, allows real due', () => {
  assert.equal(canParentConfirmPayment(null), false, 'no snapshot');
  assert.equal(canParentConfirmPayment({ status: 'pending', amountDue: 0, cycleDue: true }), false, '0 amount');
  assert.equal(canParentConfirmPayment({ status: 'paid', amountDue: 500, cycleDue: true }), false);
  assert.equal(canParentConfirmPayment({ status: 'exempted', amountDue: 500, cycleDue: true }), false);
  // Review20 fix3 (army18 P3-5): ONE contract with the presentation
  // layer — cycleDue=false rejects only the neutral state
  // (on-completion, cycle running, nothing paid); the states where
  // the page shows amount + button are accepted.
  assert.equal(canParentConfirmPayment({ status: 'pending', amountDue: 500, cycleDue: false, dueTiming: 'on_completion' }, { current: 2, total: 4 }), false, 'neutral: cycle running, nothing due yet');
  assert.equal(canParentConfirmPayment({ status: 'partial', amountDue: 250, cycleDue: false, dueTiming: 'on_completion' }, { current: 2, total: 4 }), true, 'partial mid-cycle');
  assert.equal(canParentConfirmPayment({ status: 'pending', amountDue: 500, cycleDue: false, dueTiming: 'on_completion' }, { current: 4, total: 4 }), true, 'cycle complete');
  assert.equal(canParentConfirmPayment({ status: 'pending', amountDue: 500, cycleDue: false, dueTiming: 'upfront' }, { current: 1, total: 4 }), true, 'upfront');
  assert.equal(canParentConfirmPayment({ status: 'pending', amountDue: 500, cycleDue: false }), true, 'per-lesson (no cycle)');
  assert.equal(canParentConfirmPayment({ status: 'pending', amountDue: 500, cycleDue: true }), true);
  assert.equal(canParentConfirmPayment({ status: 'partial', amountDue: 250 }), true, 'old snapshot without cycleDue');
  assert.equal(canParentConfirmPayment({ status: 'pending', amountDue: -5 }), false);
  assert.equal(canParentConfirmPayment({ status: 'pending', amountDue: Number.NaN }), false);
  const dto = read('src/api/expressApp.ts');
  const handler = dto.slice(dto.indexOf("app.post('/api/parent/confirm-payment'"));
  assert.ok(handler.includes('canParentConfirmPayment(snapshot?.payment, (snapshot as any)?.cycle)'), 'handler enforces the guard server-side with cycle');
});

// --- S7-25: homework list cap + stale live rows are pending, not upcoming.
check('S7-25 DTO homework capped at newest 10; old live row not upcoming', () => {
  const rows = Array.from({ length: 15 }, (_, i) => ({
    assignmentId: `a${i}`,
    date: day(-i),
    done: i % 2 === 0
  })) as any[];
  const capped = capPortalHomeworkRows(rows);
  assert.equal(capped.length, 10);
  assert.equal(capped[0].assignmentId, 'a0', 'newest first kept');
  assert.equal(capped[9].assignmentId, 'a9');
  assert.equal(isLiveHomeworkUpcoming({ createdAt: `${day(-2)}T09:00:00.000Z` }), true);
  assert.equal(isLiveHomeworkUpcoming({ createdAt: `${day(-90)}T09:00:00.000Z` }), false, 'stale undone is pending');
  assert.equal(
    isLiveHomeworkUpcoming({ createdAt: `${day(-90)}T09:00:00.000Z`, deadline: day(3) }),
    true,
    'future deadline still upcoming'
  );
  const dto = read('src/api/expressApp.ts');
  assert.ok(dto.includes('dto.homework = capPortalHomeworkRows('), 'DTO applies the cap (header ratio uses same set)');
});

// --- S7-26: stable opaque course guest key.
check('S7-26 course guest key stable per student, opaque, token-independent', () => {
  const k1 = derivePortalCourseGuestKey('ownerUid123', SID);
  const k2 = derivePortalCourseGuestKey('ownerUid123', SID);
  assert.equal(k1, k2, 'same student + owner -> same key across links/rotation');
  assert.ok(k1.length >= 16);
  assert.ok(!k1.includes(SID), 'does not contain the studentId');
  assert.ok(!k1.includes('ownerUid123'), 'does not contain the ownerUid');
  assert.notEqual(derivePortalCourseGuestKey('ownerUid123', 'other'), k1);
  assert.notEqual(derivePortalCourseGuestKey('otherOwner', SID), k1);
  assert.match(k1, /^[A-Za-z0-9_-]+$/, 'URL-safe guest key');
  const dto = read('src/api/expressApp.ts');
  assert.ok(dto.includes('dto.courseGuestKey = derivePortalCourseGuestKey(ownerUid, studentId)'));
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(page.includes('courseGuestKey'), 'page consumes the DTO key');
  assert.ok(!page.includes("q.set('guest', token)"), 'raw token never in course URL');
});

// --- S7-27: DTO sanitization bounds.
check('S7-27 grade/percent/count/url sanitizers bound corrupt snapshot values', () => {
  assert.equal(sanitizePortalGrade(9), 9);
  assert.equal(sanitizePortalGrade(99), null, '99/10 dropped');
  assert.equal(sanitizePortalGrade(-1), null);
  assert.equal(sanitizePortalGrade('8'), null);
  assert.equal(sanitizePortalGrade(Number.NaN), null);
  assert.equal(clampPortalPercent(140), 100);
  assert.equal(clampPortalPercent(-20), 0);
  assert.equal(clampPortalPercent(55), 55);
  assert.equal(clampPortalPercent(Number.NaN), null);
  assert.equal(clampPortalCount(-3), 0);
  assert.equal(clampPortalCount(4.9), 4);
  assert.equal(clampPortalCount('x'), 0);
  assert.equal(clampPortalCount(Number.POSITIVE_INFINITY), 0);
  assert.equal(sanitizePortalHttpUrl('https://www.youtube.com/watch?v=x'), 'https://www.youtube.com/watch?v=x');
  assert.equal(sanitizePortalHttpUrl('javascript:alert(1)'), '');
  assert.equal(sanitizePortalHttpUrl('data:text/html;base64,x'), '');
  assert.equal(sanitizePortalHttpUrl('ftp://example.com/x'), '');
  assert.equal(sanitizePortalHttpUrl(undefined), '');
  const dto = read('src/api/expressApp.ts');
  for (const pin of [
    'present: clampPortalCount(att.present)',
    'grade: sanitizePortalGrade(',
    'row.scorePercent = clampPortalPercent(',
    'youtubeUrl: sanitizePortalHttpUrl(r?.youtubeUrl)',
    'dailymotionEmbedUrl: sanitizePortalHttpUrl(r?.dailymotionEmbedUrl)'
  ]) {
    assert.ok(dto.includes(pin), `DTO wiring pin: ${pin}`);
  }
});

console.log(`\n🎉 seventhW3Portal: ${passed} checks passed`);
