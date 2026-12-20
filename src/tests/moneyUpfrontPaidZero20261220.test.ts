import assert from 'node:assert/strict';
import { allocateAdvancePaymentFifo, calculateDuePaymentCycles } from '../utils/paymentUtils';

// Money fixes 2026-12-20: upfront nothing-paid due from cycle start,
// paid-on-0 never settles a 1-on-1 lesson, unnumbered lessons still
// segment at cycle boundaries, advance FIFO skips all-cancelled records.

const group: any = { id: 'g1', name: 'Omar Ihab', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 600, pricePerSession: 150 };
const student: any = { id: 's1', name: 'Omar Ihab', groupId: 'g1', bundleSize: 4, paymentDueTiming: 'on_completion' };
const upfront: any = { ...student, paymentDueTiming: 'upfront' };

// sessionNumber omitted entirely when `sess` is undefined (legacy lessons).
const lesson = (id: string, date: string, sess?: number, paid = false): any => ({
  id, date, time: '18:00', groupId: 'g1', status: 'completed',
  ...(sess !== undefined ? { sessionNumber: sess } : {}),
  totalSessionsInPackage: 4,
  studentPayments: { s1: { paymentStatus: paid ? 'paid' : 'pending', ...(paid ? { amountPaid: 150 } : {}) } },
});

// --- U1: upfront, report-save minted a PENDING record, nothing paid.
// Portal shows due from cycle start; Finance must too (600, not 0).
{
  const lessons = [lesson('cur1', '2026-12-12', 1), lesson('cur2', '2026-12-19', 2)];
  const pending: any = {
    id: 'ppend', studentId: 's1', groupId: 'g1', status: 'pending',
    amountDue: 600, amountPaid: 0, bundleSize: 4, lessonIds: ['cur1', 'cur2'],
    lessonDates: ['12/12/2026 (Session 1/4)', '19/12/2026 (Session 2/4)'],
  };
  const due = calculateDuePaymentCycles([upfront], [group], lessons, [pending]);
  assert.equal(due.length, 1, `U1: upfront pending due, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 600, 'U1: full package due upfront');
}

// --- U2: upfront, NO record at all, cycle started (sessions 1-2 done).
{
  const lessons = [lesson('cur1', '2026-12-12', 1), lesson('cur2', '2026-12-19', 2)];
  const due = calculateDuePaymentCycles([upfront], [group], lessons, []);
  assert.equal(due.length, 1, `U2: upfront no-record due, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 600);
  assert.deepEqual(due[0].lessonIds, ['cur1', 'cur2']);
}

// --- U3: upfront from the very first lesson.
{
  const due = calculateDuePaymentCycles([upfront], [group], [lesson('cur1', '2026-12-12', 1)], []);
  assert.equal(due.length, 1, `U3: upfront session 1 due, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 600);
}

// --- U4: upfront but cycle NOT started (only a scheduled lesson +
// pending record) — nothing due yet.
{
  const lessons = [{ ...lesson('cur1', '2026-12-26', 1), status: 'scheduled' }];
  const pending: any = {
    id: 'ppend', studentId: 's1', groupId: 'g1', status: 'pending',
    amountDue: 600, amountPaid: 0, bundleSize: 4, lessonIds: ['cur1'],
    lessonDates: ['26/12/2026 (Session 1/4)'],
  };
  const due = calculateDuePaymentCycles([upfront], [group], lessons, [pending]);
  assert.equal(due.length, 0, `U4: upfront not started, got ${JSON.stringify(due)}`);
}

// --- U5: on_completion pending mid-package stays NOT due (Taleen rule).
{
  const lessons = [lesson('cur1', '2026-12-12', 1), lesson('cur2', '2026-12-19', 2)];
  const pending: any = {
    id: 'ppend', studentId: 's1', groupId: 'g1', status: 'pending',
    amountDue: 600, amountPaid: 0, bundleSize: 4, lessonIds: ['cur1', 'cur2'],
    lessonDates: ['12/12/2026 (Session 1/4)', '19/12/2026 (Session 2/4)'],
  };
  const due = calculateDuePaymentCycles([student], [group], lessons, [pending]);
  assert.equal(due.length, 0, `U5: on_completion mid-package not due, got ${JSON.stringify(due)}`);
}

// --- U6: upfront, finished old package unpaid + current package
// started with a pending record: both due, no duplicate of current.
{
  const lessons = [
    lesson('old1', '2026-11-12', 1), lesson('old2', '2026-11-19', 2),
    lesson('old3', '2026-11-26', 3), lesson('old4', '2026-12-03', 4),
    lesson('cur1', '2026-12-10', 1), lesson('cur2', '2026-12-17', 2),
  ];
  const pending: any = {
    id: 'ppend', studentId: 's1', groupId: 'g1', status: 'pending',
    amountDue: 600, amountPaid: 0, bundleSize: 4, lessonIds: ['cur1', 'cur2'],
    lessonDates: ['10/12/2026 (Session 1/4)', '17/12/2026 (Session 2/4)'],
  };
  const due = calculateDuePaymentCycles([upfront], [group], lessons, [pending]);
  assert.equal(due.length, 2, `U6: old + current due, got ${JSON.stringify(due)}`);
  assert.equal(due.reduce((s, d) => s + d.amountDue, 0), 1200);
}

// --- U7: upfront, first lesson settled by entry, second unpaid, no
// record: full package minus the settled share.
{
  const lessons = [lesson('cur1', '2026-12-12', 1, true), lesson('cur2', '2026-12-19', 2)];
  const due = calculateDuePaymentCycles([upfront], [group], lessons, []);
  assert.equal(due.length, 1, `U7: upfront remainder due, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 450);
}

// --- P1: 1-on-1 top-level 'paid' with amountPaid 0 and an explicit
// pending entry — pending wins, lesson is due.
const solo: any = { id: 'solo1', name: 'Solo', bundleSize: 1, paymentPlan: 'per_lesson', pricePerLesson: 150 };
const soloLesson = (over: any = {}): any => ({
  id: 'sl1', date: '2026-12-12', time: '18:00', status: 'completed', type: 'online',
  studentId: 'solo1', paymentStatus: 'paid', amountPaid: 0, ...over,
});
{
  const lessons = [soloLesson({ studentPayments: { solo1: { paymentStatus: 'pending' } } })];
  const due = calculateDuePaymentCycles([solo], [], lessons, []);
  assert.equal(due.length, 1, `P1: paid-on-0 + pending entry due, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 150);
}

// --- P2: 1-on-1 top-level 'paid', amountPaid 0, no entry at all —
// 0 is never paid.
{
  const due = calculateDuePaymentCycles([solo], [], [soloLesson()], []);
  assert.equal(due.length, 1, `P2: paid-on-0 due, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 150);
}

// --- P3: 1-on-1 top-level 'paid' WITH money settles.
{
  const due = calculateDuePaymentCycles([solo], [], [soloLesson({ amountPaid: 150 })], []);
  assert.equal(due.length, 0, `P3: paid with money settled, got ${JSON.stringify(due)}`);
}

// --- P4: 1-on-1 top-level 'paid', amountPaid 0, but a paid entry
// carrying money settles.
{
  const lessons = [soloLesson({ studentPayments: { solo1: { paymentStatus: 'paid', amountPaid: 150 } } })];
  const due = calculateDuePaymentCycles([solo], [], lessons, []);
  assert.equal(due.length, 0, `P4: paid entry money settled, got ${JSON.stringify(due)}`);
}

// --- P5: 1-on-1 report-level 'paid' on 0 also never settles.
{
  const lessons = [soloLesson({ paymentStatus: 'pending', report: { paymentStatus: 'paid', amountPaid: 0 } })];
  const due = calculateDuePaymentCycles([solo], [], lessons, []);
  assert.equal(due.length, 1, `P5: report paid-on-0 due, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 150);
}

// --- N1: Omar straddle, PREVIOUS settled lessons unnumbered,
// current sessions 1-2 explicit: mid-package must not bill.
{
  const lessons = [
    lesson('old3', '2026-11-07', undefined, true),
    lesson('old4', '2026-11-14', undefined, true),
    lesson('cur1', '2026-12-12', 1),
    lesson('cur2', '2026-12-19', 2),
  ];
  const due = calculateDuePaymentCycles([student], [group], lessons, []);
  assert.equal(due.length, 0, `N1: unnumbered settled prev, got ${JSON.stringify(due)}`);
}

// --- N2: Omar straddle, previous settled explicit 3-4, CURRENT
// lessons unnumbered (really sessions 1-2): must not bill mid-package.
{
  const lessons = [
    lesson('old3', '2026-11-07', 3, true),
    lesson('old4', '2026-11-14', 4, true),
    lesson('cur1', '2026-12-12', undefined),
    lesson('cur2', '2026-12-19', undefined),
  ];
  const due = calculateDuePaymentCycles([student], [group], lessons, []);
  assert.equal(due.length, 0, `N2: unnumbered current, got ${JSON.stringify(due)}`);
}

// --- N3: both sides unnumbered, full history present (sessions 1-2
// absent, 3-4 settled, new cycle 1-2 unpaid): derivation from the
// chronological resolver segments the cycles.
{
  const absent = (id: string, date: string): any => ({
    ...lesson(id, date, undefined),
    report: { studentAttendance: { s1: 'absent' } },
  });
  const lessons = [
    absent('old1', '2026-10-24'), absent('old2', '2026-10-31'),
    lesson('old3', '2026-11-07', undefined, true),
    lesson('old4', '2026-11-14', undefined, true),
    lesson('cur1', '2026-12-12', undefined),
    lesson('cur2', '2026-12-19', undefined),
  ];
  const due = calculateDuePaymentCycles([student], [group], lessons, []);
  assert.equal(due.length, 0, `N3: all unnumbered with history, got ${JSON.stringify(due)}`);
}

// --- N4: existing-only half paid, unnumbered with full history:
// sessions 1-2 settled, 3-4 unpaid, cycle complete — 300 due.
// (Segmenting by settled boundary would wrongly hide this.)
{
  const lessons = [
    lesson('l1', '2026-11-07', undefined, true),
    lesson('l2', '2026-11-14', undefined, true),
    lesson('l3', '2026-11-21', undefined),
    lesson('l4', '2026-11-28', undefined),
  ];
  const due = calculateDuePaymentCycles([student], [group], lessons, []);
  assert.equal(due.length, 1, `N4: half-paid complete due, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 300);
  assert.deepEqual(due[0].lessonIds, ['l3', 'l4']);
}

// --- N5: complete cycle, all unnumbered, nothing paid: 600 due.
{
  const lessons = [
    lesson('l1', '2026-11-07', undefined), lesson('l2', '2026-11-14', undefined),
    lesson('l3', '2026-11-21', undefined), lesson('l4', '2026-11-28', undefined),
  ];
  const due = calculateDuePaymentCycles([student], [group], lessons, []);
  assert.equal(due.length, 1, `N5: unnumbered complete due, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 600);
}

// --- N6: old package share unpaid (explicit 3-4), current
// unnumbered 1-2: only the old 300 is due.
{
  const lessons = [
    lesson('old3', '2026-11-07', 3), lesson('old4', '2026-11-14', 4),
    lesson('cur1', '2026-12-12', undefined), lesson('cur2', '2026-12-19', undefined),
  ];
  const due = calculateDuePaymentCycles([student], [group], lessons, []);
  assert.equal(due.length, 1, `N6: old share only, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 300);
  assert.deepEqual(due[0].lessonIds, ['old3', 'old4']);
}

// --- F1: advance FIFO must not pay a record whose every real lesson
// is cancelled/deleted; cash goes to the real debt / advance credit.
{
  const lessons = [
    { ...lesson('cx1', '2026-11-07', 1), status: 'cancelled' },
    { ...lesson('cx2', '2026-11-14', 2), deleted: true },
    lesson('real1', '2026-12-12', 1),
  ];
  const cancelledRec: any = {
    id: 'pcancelled', studentId: 's1', groupId: 'g1', status: 'pending',
    amountDue: 300, amountPaid: 0, bundleSize: 2, lessonIds: ['cx1', 'cx2'],
    lessonDates: [], dueDate: '2026-11-14', createdAt: '2026-11-14',
  };
  const realRec: any = {
    id: 'preal', studentId: 's1', groupId: 'g1', status: 'pending',
    amountDue: 150, amountPaid: 0, bundleSize: 1, lessonIds: ['real1'],
    lessonDates: [], dueDate: '2026-12-12', createdAt: '2026-12-12',
  };
  const res = allocateAdvancePaymentFifo(
    { studentId: 's1', studentName: 'Omar Ihab', groupId: 'g1', groupName: 'Omar Ihab', numberOfLessons: 3, amount: 450 },
    [cancelledRec, realRec], [student], [group], lessons,
  );
  const afterCancelled = res.updatedPayments.find(p => p.id === 'pcancelled')!;
  const afterReal = res.updatedPayments.find(p => p.id === 'preal')!;
  assert.equal(afterCancelled.amountPaid, 0, 'F1: all-cancelled record takes no FIFO cash');
  assert.equal(afterCancelled.status, 'pending');
  assert.equal(afterReal.amountPaid, 150, 'F1: real debt settled');
  assert.equal(res.allocatedToDebtAmount, 150);
  assert.equal(res.excessAdvanceAmount, 300);
}

console.log('moneyUpfrontPaidZero20261220 ok');
