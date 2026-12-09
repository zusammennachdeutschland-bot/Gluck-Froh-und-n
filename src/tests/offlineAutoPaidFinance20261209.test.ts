/**
 * Offline auto-paid / report-card paid must register in Finance
 * (Abdo 2026-12-09): Tarek Mohamed Course, OFFLINE Grade 4, report card
 * 'Bezahlt ✓' 250 EGP taken — yet Finanzen > Fällige Zyklen showed the
 * same 09/12/2026 Session 1/1 lesson due for 250. Online lessons where he
 * chooses paid in the report card must clear Finance too; offline
 * additionally defaults to paid unless explicitly marked unpaid.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateDuePaymentCycles, getDuePaymentReminders } from '../utils/paymentUtils';
import { isLessonEffectivelyPaidForStudent } from '../utils/lessonUtils';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const student: any = {
  id: 'stu_tarek',
  name: 'طارق إسلام',
  groupId: 'grp_tarek',
  status: 'active',
  joinedDate: '2026-09-01',
};
const group: any = {
  id: 'grp_tarek',
  name: 'Tarek Mohamed Course',
  grade: 'Grade 4',
  type: 'offline',
  sessionCount: 1,
  startingSessionNumber: 1,
  paymentCycle: 'per_lesson',
  pricePerSession: 250,
};
const lesson = (over: any = {}): any => ({
  id: 'les_tarek_20261209',
  groupId: 'grp_tarek',
  groupName: 'Tarek Mohamed Course',
  title: 'Tarek Mohamed Course Lektion',
  date: '2026-12-09',
  time: '16:00',
  durationMinutes: 60,
  type: 'offline',
  status: 'completed',
  sessionNumber: 1,
  totalSessionsInPackage: 1,
  amountDue: 250,
  report: { studentAttendance: { stu_tarek: 'present' } },
  ...over,
});
const openRecord = (over: any = {}): any => ({
  id: 'pay_tarek_open',
  studentId: 'stu_tarek',
  studentName: 'طارق إسلام',
  groupId: 'grp_tarek',
  groupName: 'Tarek Mohamed Course',
  bundleSize: 1,
  amountDue: 250,
  amountPaid: 0,
  status: 'pending',
  lessonIds: ['les_tarek_20261209'],
  lessonDates: ['09/12/2026 (Session 1/1)'],
  dueDate: '2026-12-09',
  ...over,
});
const due = (lessons: any[], payments: any[] = [], grp: any = group, st: any = student) =>
  calculateDuePaymentCycles([st], [grp], lessons, payments);

check('Tarek exact: report paid 250 + open pending record => not due in Finance', () => {
  const l = lesson({
    paymentStatus: 'paid',
    amountPaid: 250,
    studentPayments: { stu_tarek: { paymentStatus: 'paid', amountPaid: 0, amountDue: 250 } },
    report: {
      studentAttendance: { stu_tarek: 'present' },
      paymentStatus: 'paid',
      amountPaid: 250,
      studentPayments: { stu_tarek: { status: 'paid', amount: 0 } },
    },
  });
  assert.deepEqual(due([l], [openRecord()]), []);
  assert.deepEqual(getDuePaymentReminders([student], [group], [l], [openRecord()]), []);
});

check('offline completed, no payment entry at all => auto-paid, not due', () => {
  assert.deepEqual(due([lesson({ paymentStatus: 'pending' })]), []);
  assert.deepEqual(due([lesson()], [openRecord()]), []);
});

check('online report-card paid (entry paid 250) + open record => not due', () => {
  const onlineGroup = { ...group, type: 'online' };
  const l = lesson({
    type: 'online',
    paymentStatus: 'paid',
    amountPaid: 250,
    report: {
      studentAttendance: { stu_tarek: 'present' },
      paymentStatus: 'paid',
      amountPaid: 250,
      studentPayments: { stu_tarek: { status: 'paid', amount: 250 } },
    },
  });
  assert.deepEqual(due([l], [openRecord()], onlineGroup), []);
});

check('online unpaid still due; offline explicit unpaid still due', () => {
  const onlineGroup = { ...group, type: 'online' };
  assert.equal(due([lesson({ type: 'online', paymentStatus: 'pending' })], [], onlineGroup).length, 1);
  const explicit = lesson({
    paymentStatus: 'pending',
    studentPayments: { stu_tarek: { paymentStatus: 'pending', amountPaid: 0, amountDue: 250 } },
    report: {
      studentAttendance: { stu_tarek: 'present' },
      paymentStatus: 'pending',
      studentPayments: { stu_tarek: { status: 'pending', amount: 0 } },
    },
  });
  const cycles = due([explicit]);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].amountDue, 250);
});

check('0-amount offline never auto-paid; cancelled never auto-paid', () => {
  assert.equal(
    isLessonEffectivelyPaidForStudent(lesson({ amountDue: 0 }), 'stu_tarek', { group, hasPrice: false }),
    false
  );
  assert.equal(
    isLessonEffectivelyPaidForStudent(lesson({ status: 'cancelled' }), 'stu_tarek', { group, hasPrice: true }),
    false
  );
  const freeGroup = { ...group, pricePerSession: 0 };
  assert.deepEqual(due([lesson({ amountDue: 0 })], [], freeGroup), [], 'no price => no invented due amount');
});

check('offline cycle: all auto-paid => no due cycle; one explicit unpaid => only its share', () => {
  const cycleGroup: any = {
    ...group,
    sessionCount: 4,
    paymentCycle: 'monthly',
    monthlyPackagePrice: 1000,
    pricePerSession: 250,
  };
  const lessons = [1, 2, 3, 4].map((n) =>
    lesson({
      id: `les_cycle_${n}`,
      date: `2026-11-${String(n * 7).padStart(2, '0')}`,
      sessionNumber: n,
      totalSessionsInPackage: 4,
    })
  );
  assert.deepEqual(due(lessons, [], cycleGroup), []);
  const oneUnpaid = lessons.map((l, i) =>
    i === 3
      ? {
          ...l,
          studentPayments: { stu_tarek: { paymentStatus: 'pending', amountPaid: 0, amountDue: 250 } },
        }
      : l
  );
  const rec = openRecord({
    id: 'pay_cycle_open',
    bundleSize: 4,
    amountDue: 1000,
    amountPaid: 750,
    status: 'partial',
    lessonIds: lessons.map((l) => l.id),
    lessonDates: lessons.map((l, i) => `0${i + 1}/11/2026 (Session ${i + 1}/4)`),
  });
  const cycles = due(oneUnpaid, [rec], cycleGroup);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].amountDue, 250);
});

check('portal snapshot: offline per-lesson paid, online unpaid pending', () => {
  const snap = buildParentPortalSnapshotForStudent(student, group, [lesson()], [group], [], []);
  assert.equal((snap as any).payment.status, 'paid');
  assert.equal((snap as any).payment.amountDue, 0);
  const onlineGroup = { ...group, type: 'online' };
  const snapOnline = buildParentPortalSnapshotForStudent(
    student,
    onlineGroup,
    [lesson({ type: 'online', paymentStatus: 'pending' })],
    [onlineGroup],
    [],
    []
  );
  assert.equal((snapOnline as any).payment.status, 'pending');
  assert.equal((snapOnline as any).payment.amountDue, 250);
});

check('save path pins: single-student paid entry carries the amount; projected lesson registers in Finance', () => {
  const modal = read('src/components/LessonControlModal.tsx');
  assert.ok(
    modal.includes('singleEffectiveAmount'),
    'modal must derive the single-student paid amount'
  );
  assert.ok(
    !modal.includes('return studentPayments;'),
    'raw paid/0 map must not be saved untouched for the single student'
  );
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(
    ctx.includes('lessonSnapshot?: Lesson') && ctx.includes('updateLessonPaymentStatus'),
    'updateLessonPaymentStatus must accept a projected-lesson snapshot'
  );
});

console.log(`offlineAutoPaidFinance20261209: ${passed} checks passed`);
