import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import type { Group, Lesson, PaymentRecord, Student } from '../types';

// Ninth-pass fixes N9-F9, N9-F10 (parent portal payment block).
// Run with:
//   npx tsx src/tests/ninthFPortal.test.ts

console.log('--- Running Ninth-Pass Portal Tests (N9-F9/F10) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const makeStudent = (overrides?: Partial<Student>): Student =>
  ({
    id: 'stu_p9',
    name: 'Portal Test',
    groupId: 'grp_p9',
    status: 'active',
    ...overrides
  }) as Student;

const makeGroup = (overrides?: Partial<Group>): Group =>
  ({
    id: 'grp_p9',
    name: 'P9 Group',
    grade: 'Grade 5',
    type: 'online',
    sessionCount: 4,
    startingSessionNumber: 1,
    paymentCycle: 'monthly',
    monthlyPackagePrice: 1200,
    ...overrides
  }) as Group;

const makeLesson = (id: string, sessionNumber: number, date: string, groupId = 'grp_p9'): Lesson =>
  ({
    id,
    groupId,
    groupName: 'P9 Group',
    title: 'P9 Group Lektion',
    date,
    time: '09:00',
    sessionNumber,
    totalSessionsInPackage: 4,
    type: 'online',
    status: 'completed',
    paymentStatus: 'pending',
    amountDue: 300,
    amountPaid: 0,
    report: {}
  }) as unknown as Lesson;

const makeRecord = (overrides: Partial<PaymentRecord> & { id: string }): PaymentRecord =>
  ({
    studentId: 'stu_p9',
    studentName: 'Portal Test',
    groupId: 'grp_p9',
    groupName: 'P9 Group',
    status: 'partial',
    paymentType: 'cycle_payment',
    amountDue: 1200,
    amountPaid: 800,
    paidDate: '2026-12-05',
    createdAt: '2026-12-05T10:00:00.000Z',
    lessonIds: [],
    ...overrides
  }) as PaymentRecord;

// ---------------------------------------------------------------- N9-F9
check('N9-F9: lastPayment finds the older fully-paid entry past 5 partials', () => {
  const student = makeStudent();
  const group = makeGroup();
  // Five newest records are all partials; the only fully-paid record is older.
  const payments: PaymentRecord[] = [
    makeRecord({ id: 'pay_p9_partial_1', status: 'partial', amountPaid: 200, paidDate: '2026-12-09', createdAt: '2026-12-09T10:00:00.000Z' }),
    makeRecord({ id: 'pay_p9_partial_2', status: 'partial', amountPaid: 200, paidDate: '2026-12-08', createdAt: '2026-12-08T10:00:00.000Z' }),
    makeRecord({ id: 'pay_p9_partial_3', status: 'partial', amountPaid: 200, paidDate: '2026-12-07', createdAt: '2026-12-07T10:00:00.000Z' }),
    makeRecord({ id: 'pay_p9_partial_4', status: 'partial', amountPaid: 200, paidDate: '2026-12-06', createdAt: '2026-12-06T10:00:00.000Z' }),
    makeRecord({ id: 'pay_p9_partial_5', status: 'partial', amountPaid: 200, paidDate: '2026-12-05', createdAt: '2026-12-05T10:00:00.000Z' }),
    makeRecord({ id: 'pay_p9_paid_old', status: 'paid', amountPaid: 1200, amountDue: 1200, paidDate: '2026-11-20', createdAt: '2026-11-20T10:00:00.000Z' })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, [], [group], [], payments);
  assert.equal(snap.paymentHistory?.length, 5, 'history is capped at 5');
  assert.ok(
    snap.paymentHistory?.every((e) => e.status === 'partial'),
    'all five shown entries are partials — the old code would leave lastPayment null'
  );
  assert.deepEqual(
    snap.lastPayment,
    { date: '2026-11-20', amount: 1200 },
    'lastPayment is the older fully-paid record, not null'
  );
});

check('N9-F9: lastPayment is still the newest fully-paid entry when it is in view', () => {
  const student = makeStudent();
  const group = makeGroup();
  const payments: PaymentRecord[] = [
    makeRecord({ id: 'pay_p9_new_paid', status: 'paid', amountPaid: 1200, amountDue: 1200, paidDate: '2026-12-09', createdAt: '2026-12-09T10:00:00.000Z' }),
    makeRecord({ id: 'pay_p9_old_partial', status: 'partial', amountPaid: 200, paidDate: '2026-12-08', createdAt: '2026-12-08T10:00:00.000Z' })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, [], [group], [], payments);
  assert.deepEqual(snap.lastPayment, { date: '2026-12-09', amount: 1200 });
});

// ---------------------------------------------------------------- N9-F10
check('N9-F10: cyclePaid never exceeds the due-cycle total (review18 #21)', () => {
  const student = makeStudent();
  const group = makeGroup();
  // Eight completed lessons = two full 4-lesson cycles of 1200 each.
  const lessons = [1, 2, 3, 4, 5, 6, 7, 8].map((n) =>
    makeLesson(`les_p10_${n}`, n, `2026-12-0${n}`)
  );
  // Each cycle is partially paid: 800 of 1200. Summing the due cycles
  // naively gives 1600 against a cycle total of 1200 (the old bug).
  const payments: PaymentRecord[] = [
    makeRecord({
      id: 'pay_p10_c1', status: 'partial', amountPaid: 800, amountDue: 1200,
      paidDate: '2026-12-05', createdAt: '2026-12-05T10:00:00.000Z',
      lessonIds: ['les_p10_1', 'les_p10_2', 'les_p10_3', 'les_p10_4']
    }),
    makeRecord({
      id: 'pay_p10_c2', status: 'partial', amountPaid: 800, amountDue: 1200,
      paidDate: '2026-12-06', createdAt: '2026-12-06T10:00:00.000Z',
      lessonIds: ['les_p10_5', 'les_p10_6', 'les_p10_7', 'les_p10_8']
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], [], payments);
  // Review18 #21: two due cycles => total spans BOTH (2400), paid sums
  // both (1600), due = 800. The old 1200/1200 hid the second cycle.
  assert.equal(snap.payment?.cycleTotal, 2400, 'total spans both due cycles');
  assert.equal(snap.payment?.cyclePaid, 1600, 'paid sums both due cycles');
  assert.ok((snap.payment?.cyclePaid ?? 0) <= (snap.payment?.cycleTotal ?? 0), 'cyclePaid <= cycleTotal');
});

check('N9-F10: the publisher sums only the current group cycles', () => {
  const src = read('src/services/parentPortalSnapshotPublisher.ts');
  assert.ok(
    src.includes(".filter((c) => !currentGroupId || c.groupId === currentGroupId)"),
    'dueCyclePaidSum must filter to the current group'
  );
  assert.ok(
    src.includes('Math.min(cycleTotal, Math.max(0, dueCyclePaidSum))'),
    'cyclePaid must be clamped to cycleTotal'
  );
});

console.log('\nAll ninth-pass portal tests passed.');
