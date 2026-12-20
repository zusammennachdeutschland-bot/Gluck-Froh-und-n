import assert from 'node:assert/strict';
import { calculateDuePaymentCycles } from '../utils/paymentUtils';

// Omar screenshot 2026-12-19: on_completion, Session 2/4, 300 of 600 due.
const group: any = { id: 'g1', name: 'Omar Ihab', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 600, pricePerSession: 150 };
const student: any = { id: 's1', name: 'Omar Ihab', groupId: 'g1', bundleSize: 4, paymentDueTiming: 'on_completion' };
const lesson = (id: string, date: string, sessionNumber: number, paid = false): any => ({
  id, date, time: '18:00', groupId: 'g1', status: 'completed', sessionNumber,
  totalSessionsInPackage: 4,
  studentPayments: { s1: { paymentStatus: paid ? 'paid' : 'pending', ...(paid ? { amountPaid: 150 } : {}) } },
});

// A: previous cycle's last two lessons settled (first two cancelled/absent,
// so only two settled slots exist) + current cycle sessions 1-2 unpaid.
// Chunking all history fills a fake 4-lesson chunk and bills mid-package.
{
  const lessons = [
    lesson('old3', '2026-11-07', 3, true),
    lesson('old4', '2026-11-14', 4, true),
    lesson('cur1', '2026-12-12', 1),
    lesson('cur2', '2026-12-19', 2),
  ];
  const paidRec: any = { id: 'pold', studentId: 's1', groupId: 'g1', status: 'paid', amountDue: 600, amountPaid: 600, bundleSize: 4, lessonIds: ['old3', 'old4'] };
  const due = calculateDuePaymentCycles([student], [group], lessons, [paidRec]);
  assert.equal(due.length, 0, `A: mid-package must not be due, got ${JSON.stringify(due)}`);
}

// A2: same straddle, settled by lesson entries only (no paid record).
{
  const lessons = [
    lesson('old3', '2026-11-07', 3, true),
    lesson('old4', '2026-11-14', 4, true),
    lesson('cur1', '2026-12-12', 1),
    lesson('cur2', '2026-12-19', 2),
  ];
  const due = calculateDuePaymentCycles([student], [group], lessons, []);
  assert.equal(due.length, 0, `A2: mid-package must not be due, got ${JSON.stringify(due)}`);
}

// B: partial record pre-minted for the whole package (4 lessonDates /
// 4 linked lessons, only sessions 1-2 completed, 3-4 still scheduled),
// 300 paid of 600. Labels must not prove cycle completion.
{
  const lessons = [
    lesson('cur1', '2026-12-12', 1),
    lesson('cur2', '2026-12-19', 2),
    { ...lesson('cur3', '2026-12-26', 3), status: 'scheduled' },
    { ...lesson('cur4', '2027-01-02', 4), status: 'scheduled' },
  ];
  const partial: any = {
    id: 'ppart', studentId: 's1', groupId: 'g1', status: 'partial',
    amountDue: 600, amountPaid: 300, bundleSize: 4,
    lessonIds: ['cur1', 'cur2', 'cur3', 'cur4'],
    lessonDates: ['12/12/2026 (Session 1/4)', '19/12/2026 (Session 2/4)', '26/12/2026 (Session 3/4)', '02/01/2027 (Session 4/4)'],
  };
  const due = calculateDuePaymentCycles([student], [group], lessons, [partial]);
  assert.equal(due.length, 0, `B: partial mid-package must not be due, got ${JSON.stringify(due)}`);
}

// C: legit complete cycle still due (sessions 1-4 unpaid).
{
  const lessons = [1, 2, 3, 4].map(i => lesson('l' + i, `2026-11-0${i}`, i));
  const due = calculateDuePaymentCycles([student], [group], lessons, []);
  assert.equal(due.length, 1, 'C: complete cycle due');
  assert.equal(due[0].amountDue, 600);
}

// D: legit old complete cycle due while new cycle is at session 2
// (Lojain card: Session 4/4 from the finished package).
{
  const lessons = [
    lesson('old1', '2026-11-12', 1), lesson('old2', '2026-11-19', 2),
    lesson('old3', '2026-11-26', 3), lesson('old4', '2026-12-03', 4),
    lesson('cur1', '2026-12-10', 1), lesson('cur2', '2026-12-17', 2),
  ];
  const due = calculateDuePaymentCycles([student], [group], lessons, []);
  assert.equal(due.length, 1, `D: only finished package due, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 600);
  assert.deepEqual(due[0].lessonIds, ['old1', 'old2', 'old3', 'old4']);
}

// E: upfront student mid-package IS due (timing choice respected).
{
  const upfront = { ...student, paymentDueTiming: 'upfront' };
  const lessons = [lesson('cur1', '2026-12-12', 1), lesson('cur2', '2026-12-19', 2)];
  const partial: any = {
    id: 'ppart', studentId: 's1', groupId: 'g1', status: 'partial',
    amountDue: 600, amountPaid: 300, bundleSize: 4,
    lessonIds: ['cur1', 'cur2'],
    lessonDates: ['12/12/2026 (Session 1/4)', '19/12/2026 (Session 2/4)'],
  };
  const due = calculateDuePaymentCycles([upfront], [group], lessons, [partial]);
  assert.ok(due.length >= 1, 'E: upfront mid-package due');
}

// F: old package ended at session 4 with only sessions 3-4 unpaid,
// new package at session 2: only the old share (300) is due.
{
  const lessons = [
    lesson('old3', '2026-11-07', 3), lesson('old4', '2026-11-14', 4),
    lesson('cur1', '2026-12-12', 1), lesson('cur2', '2026-12-19', 2),
  ];
  const due = calculateDuePaymentCycles([student], [group], lessons, []);
  assert.equal(due.length, 1, `F: old share due, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 300);
  assert.deepEqual(due[0].lessonIds, ['old3', 'old4']);
}

// G: teacher billed existing lessons only mid-package (bundleSize 2
// of 4, both completed) — due now by his explicit choice.
{
  const lessons = [lesson('cur1', '2026-12-12', 1), lesson('cur2', '2026-12-19', 2)];
  const rec: any = {
    id: 'pexist', studentId: 's1', groupId: 'g1', status: 'due',
    amountDue: 300, amountPaid: 0, bundleSize: 2, lessonIds: ['cur1', 'cur2'],
    lessonDates: ['12/12/2026 (Session 1/4)', '19/12/2026 (Session 2/4)'],
  };
  const due = calculateDuePaymentCycles([student], [group], lessons, [rec]);
  assert.equal(due.length, 1, `G: existing-only invoice due, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 300);
}

// H: complete package, first half settled, second half unpaid: 300 due.
{
  const lessons = [
    lesson('l1', '2026-11-07', 1, true), lesson('l2', '2026-11-14', 2, true),
    lesson('l3', '2026-11-21', 3), lesson('l4', '2026-11-28', 4),
  ];
  const due = calculateDuePaymentCycles([student], [group], lessons, []);
  assert.equal(due.length, 1, `H: unsettled half due, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 300);
  assert.deepEqual(due[0].lessonIds, ['l3', 'l4']);
}

// I: legacy record, no lessonIds, all 4 lessonDates in the past: due.
{
  const rec: any = {
    id: 'plegacy', studentId: 's1', groupId: 'g1', status: 'due',
    amountDue: 600, amountPaid: 0, bundleSize: 4, lessonIds: [],
    lessonDates: ['07/11/2026 (Session 1/4)', '14/11/2026 (Session 2/4)', '21/11/2026 (Session 3/4)', '28/11/2026 (Session 4/4)'],
  };
  const due = calculateDuePaymentCycles([student], [group], [], [rec]);
  assert.equal(due.length, 1, `I: legacy past-label record due, got ${JSON.stringify(due)}`);
  assert.equal(due[0].amountDue, 600);
}

console.log('packageDueEarly20261219 ok');
