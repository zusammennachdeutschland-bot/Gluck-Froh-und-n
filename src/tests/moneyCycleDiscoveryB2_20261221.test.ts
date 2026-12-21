/**
 * Money discovery B2 2026-12-21 (unwired targeted test).
 * Run: TZ=Africa/Cairo npx tsx src/tests/moneyCycleDiscoveryB2_20261221.test.ts
 *
 * New problems beyond today's pricing-review / paid-on-0 / archived /
 * negative / legacy-date / price-change / unpay fixes:
 * explicit-unpaid vs stale exempted in due cycles, split pending
 * half-invoices, records spanning chunks, duplicate advance links,
 * expand-to-cycle cap, advance badge/coverage consumption, partially
 * cancelled records, ghost standalone records, forecast/overdue date
 * source, duplicate single-lesson rows, advance linking guards.
 */
import assert from 'node:assert/strict';
import {
  allocateAdvancePaymentFifo,
  applyAdvanceCreditCoverage,
  calculateDuePaymentCycles,
  calculateMonthlyIncomeForecast,
  expandPaidLessonIdsToCycles,
  getStudentAdvanceLessonCredits,
  linkPaidLessonsToAdvanceCredit,
} from '../utils/paymentUtils';
import { isDueCycleOverdue, selectUnpaidSingleLessons } from '../utils/moneyUi20261215';

let n = 0;
const eq = (a: unknown, b: unknown, msg: string) => { assert.equal(a, b, msg); n++; };
const deep = (a: unknown, b: unknown, msg: string) => { assert.deepEqual(a, b, msg); n++; };

const group: any = { id: 'g1', name: 'G1', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 1600, pricePerSession: 400 };
const student: any = { id: 's1', name: 'S', groupId: 'g1', bundleSize: 4, paymentDueTiming: 'on_completion' };
const lesson = (id: string, date: string, sessionNumber: number, over: any = {}): any => ({
  id, date, time: '10:00', groupId: 'g1', status: 'completed', sessionNumber,
  totalSessionsInPackage: 4,
  studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 0 } },
  ...over,
});
const cycle4 = (prefix: string, startDay: number): any[] =>
  [1, 2, 3, 4].map((i) => lesson(`${prefix}${i}`, `2026-11-${String(startDay + i).padStart(2, '0')}`, i));
const totalDue = (cycles: any[]) => Math.round(cycles.reduce((s, c) => s + c.amountDue, 0) * 100) / 100;

// 1. Explicit unpaid entry beats a stale top-level exempted stamp in
// the CURRENT group too (singles/report already agree): the lesson is
// billable, not dropped from the cycle entirely.
{
  const lessons = cycle4('l', 0);
  lessons[0] = { ...lessons[0], paymentStatus: 'exempted' }; // entry stays pending
  const due = calculateDuePaymentCycles([student], [group], lessons, []);
  eq(totalDue(due), 1600, `exempted-stamp + explicit unpaid bills the full cycle: ${JSON.stringify(due)}`);
  deep(due.flatMap((c) => c.lessonIds).sort(), ['l1', 'l2', 'l3', 'l4'], 'all four lessons listed');
}
// 1b. Same in an OLD group after a move (historical fee per lesson).
{
  const moved: any = {
    ...student, groupId: 'g1',
    groupHistory: [{ groupId: 'gOld', joinedDate: '2026-09-01', leftDate: '2026-11-20', amountDue: 1600, bundleSize: 4 }],
    previousGroupIds: ['gOld'],
  };
  const oldGroup: any = { id: 'gOld', name: 'Old', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 1600, pricePerSession: 400 };
  const lessons = [
    lesson('o1', '2026-11-01', 1, { groupId: 'gOld', amountDue: 400, paymentStatus: 'exempted' }),
    lesson('o2', '2026-11-08', 2, { groupId: 'gOld', amountDue: 400 }),
  ];
  const due = calculateDuePaymentCycles([moved], [group, oldGroup], lessons, []);
  eq(totalDue(due), 800, `old-group exempted-stamp + explicit unpaid bills both lessons: ${JSON.stringify(due)}`);
}

// 2. Two pending half-invoices for one complete cycle, at DIFFERENT
// recorded amounts (second half discounted/custom): total due is the
// sum of the records (1400). Half-cycle scaling billed the first
// record's price for both halves (1600) and dropped the second
// record as "covered" by the emitted cycle's lesson list.
{
  const lessons = cycle4('l', 0);
  const recA: any = { id: 'pA', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 800, amountPaid: 0, bundleSize: 2, lessonIds: ['l1', 'l2'], lessonDates: [] };
  const recB: any = { id: 'pB', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 600, amountPaid: 0, bundleSize: 2, lessonIds: ['l3', 'l4'], lessonDates: [] };
  const due = calculateDuePaymentCycles([student], [group], lessons, [recA, recB]);
  eq(totalDue(due), 1400, `split half-invoices total their recorded amounts: ${JSON.stringify(due)}`);
  deep(due.flatMap((c) => c.lessonIds).sort(), ['l1', 'l2', 'l3', 'l4'], 'each lesson billed once');
}
// 2b. Order reversed (second half listed first): same total — the
// first-half record must still surface as an existing-only invoice.
{
  const lessons = cycle4('l', 0);
  const recA: any = { id: 'pA', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 600, amountPaid: 0, bundleSize: 2, lessonIds: ['l3', 'l4'], lessonDates: [] };
  const recB: any = { id: 'pB', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 800, amountPaid: 0, bundleSize: 2, lessonIds: ['l1', 'l2'], lessonDates: [] };
  const due = calculateDuePaymentCycles([student], [group], lessons, [recA, recB]);
  eq(totalDue(due), 1400, `split half-invoices (reversed) total their recorded amounts: ${JSON.stringify(due)}`);
}
// 2c. A pending existing-only invoice mid-package (bundle 2 of 4,
// both lessons completed) is due by the teacher's explicit choice,
// even though its status is still 'pending'.
{
  const lessons = [lesson('l1', '2026-11-01', 1), lesson('l2', '2026-11-08', 2)];
  const rec: any = { id: 'pExist', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 800, amountPaid: 0, bundleSize: 2, lessonIds: ['l1', 'l2'], lessonDates: [] };
  const due = calculateDuePaymentCycles([student], [group], lessons, [rec]);
  eq(totalDue(due), 800, `pending existing-only invoice is due mid-package: ${JSON.stringify(due)}`);
}

// 3. One record spanning two cycles bills once: chunk 2 lessons are
// already on the matched record, not re-billed at the cycle gross.
{
  const lessons = [...cycle4('a', 0), ...cycle4('b', 10)];
  const rec: any = {
    id: 'pSpan', studentId: 's1', groupId: 'g1', status: 'pending',
    amountDue: 3200, amountPaid: 0, bundleSize: 8,
    lessonIds: lessons.map((l) => l.id), lessonDates: [],
  };
  const due = calculateDuePaymentCycles([student], [group], lessons, [rec]);
  eq(totalDue(due), 3200, `spanning record bills once across chunks: ${JSON.stringify(due)}`);
}
// 3b. Per-lesson group, one record covering three singles: total is
// the record net once, not net + gross for chunks 2 and 3.
{
  const perGroup: any = { id: 'g1', name: 'G1', sessionCount: 1, paymentCycle: 'per_lesson', pricePerSession: 400 };
  const perStudent: any = { ...student, bundleSize: 1, paymentPlan: 'per_lesson' };
  const lessons = [1, 2, 3].map((i) => lesson(`s${i}`, `2026-11-0${i}`, 1));
  const rec: any = {
    id: 'pSingles', studentId: 's1', groupId: 'g1', status: 'pending',
    amountDue: 1200, amountPaid: 0, bundleSize: 3,
    lessonIds: ['s1', 's2', 's3'], lessonDates: [],
  };
  const due = calculateDuePaymentCycles([perStudent], [perGroup], lessons, [rec]);
  eq(totalDue(due), 1200, `multi-single record bills once: ${JSON.stringify(due)}`);
}

// 4. Duplicate linked lesson IDs on an advance consume ONE credit
// everywhere (badge already dedupes; due engine / coverage / linking
// subtracted the duplicate again).
{
  const lessons = cycle4('l', 10);
  const oldPaid: any = lesson('x0', '2026-10-01', 1, {
    groupId: 'gOld', studentId: 's1',
    studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 400 } },
  });
  const adv: any = {
    id: 'adv1', studentId: 's1', groupId: 'g1', status: 'paid', paymentType: 'advance_payment',
    amountDue: 1600, amountPaid: 1600, advanceAmount: 1600, bundleSize: 4,
    paidDate: '2026-09-01', lessonIds: ['x0', 'x0'], lessonDates: [],
  };
  const paidRec: any = { id: 'pX', studentId: 's1', groupId: 'gOld', status: 'paid', amountDue: 400, amountPaid: 400, bundleSize: 1, lessonIds: ['x0'] };
  const due = calculateDuePaymentCycles([student], [group], [oldPaid, ...lessons], [adv, paidRec]);
  eq(totalDue(due), 400, `duplicate advance link leaves 3 credits for the cycle: ${JSON.stringify(due)}`);
}
{
  const candidates = [1, 2, 3].map((i) => lesson(`c${i}`, `2026-11-0${i}`, i));
  const adv: any = {
    id: 'adv1', studentId: 's1', groupId: 'g1', status: 'paid', paymentType: 'advance_payment',
    amountPaid: 1600, bundleSize: 4, paidDate: '2026-09-01', lessonIds: ['x0', 'x0'],
  };
  deep(applyAdvanceCreditCoverage('s1', [adv], candidates, candidates).map((l) => l.id), [],
    'coverage: duplicate link still leaves 3 credits');
  // Same lesson linked on TWO advances also consumes one credit total.
  const advA: any = { ...adv, id: 'advA', bundleSize: 2, lessonIds: ['x0'] };
  const advB: any = { ...adv, id: 'advB', bundleSize: 2, paidDate: '2026-09-02', lessonIds: ['x0'] };
  deep(applyAdvanceCreditCoverage('s1', [advA, advB], candidates, candidates).map((l) => l.id), [],
    'coverage: cross-record duplicate link consumes one credit');
}
{
  const adv: any = {
    id: 'adv1', studentId: 's1', groupId: 'g1', status: 'paid', paymentType: 'advance_payment',
    amountPaid: 1600, bundleSize: 4, paidDate: '2026-09-01', lessonIds: ['x0', 'x0'],
  };
  const targets = [1, 2, 3].map((i) => lesson(`t${i}`, `2026-11-0${i}`, i));
  const out = linkPaidLessonsToAdvanceCredit([adv], 's1', ['t1', 't2', 't3'], targets);
  deep([...(out[0].lessonIds || [])].sort(), ['t1', 't2', 't3', 'x0', 'x0'],
    'linking: duplicate link does not shrink capacity');
}

// 5. Expand-to-cycle cap is per RECORD, not per cycle: a 4-lesson
// paid record anchored in two cycles must not settle both cycles (8).
{
  const lessons = [...cycle4('a', 0), ...cycle4('b', 10)];
  const rec: any = {
    id: 'pPaid', studentId: 's1', groupId: 'g1', status: 'paid',
    amountDue: 1600, amountPaid: 1600, bundleSize: 4,
    lessonIds: ['a1', 'a2', 'b1', 'b2'],
  };
  const expanded = expandPaidLessonIdsToCycles({
    student, group, lessons, payments: [rec], paidLessonIds: new Set(rec.lessonIds),
  });
  deep([...expanded].sort(), ['a1', 'a2', 'b1', 'b2'],
    'paid bundle cap counts across cycles, not per cycle');
}

// 6. Advance badge: a future-dated completed lesson and a per-student
// exempted lesson consume no credit yet.
{
  const future = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const adv: any = {
    id: 'adv1', studentId: 's1', groupId: 'g1', status: 'paid', paymentType: 'advance_payment',
    amountPaid: 1600, bundleSize: 4, paidDate: '2026-09-01', lessonIds: [],
  };
  const lessons = [
    lesson('f1', future, 1),
    lesson('e1', '2026-11-01', 1, {
      studentPayments: { s1: { paymentStatus: 'exempted', amountPaid: 0 } },
    }),
  ];
  const badge = getStudentAdvanceLessonCredits('s1', [adv], lessons, 'S', student);
  eq(badge.usedLessons, 0, `future/exempted lessons consume no advance credit: ${JSON.stringify(badge)}`);
  eq(badge.remainingAdvanceLessons, 4, 'all advance credit remains');
}
// 6b. Coverage: an exempted candidate must not steal the one credit
// from the billable lesson after it.
{
  const adv: any = {
    id: 'adv1', studentId: 's1', groupId: 'g1', status: 'paid', paymentType: 'advance_payment',
    amountPaid: 400, bundleSize: 1, paidDate: '2026-09-01', lessonIds: [],
  };
  const exempted = lesson('e1', '2026-11-01', 1, {
    studentPayments: { s1: { paymentStatus: 'exempted', amountPaid: 0 } },
  });
  const billable = lesson('b1', '2026-11-08', 2);
  deep(applyAdvanceCreditCoverage('s1', [adv], [exempted, billable], [exempted, billable]).map((l) => l.id), [],
    'exempted candidate is removed free; credit covers the billable lesson');
}

// 7. Partially cancelled record: the cancelled share is not billed
// again beside the derived historical debt, and FIFO does not
// allocate cash to the cancelled share.
{
  const moved: any = {
    ...student, groupId: 'g1',
    groupHistory: [{ groupId: 'gOld', joinedDate: '2026-09-01', leftDate: '2026-11-20', amountDue: 1600, bundleSize: 4 }],
    previousGroupIds: ['gOld'],
  };
  const oldGroup: any = { id: 'gOld', name: 'Old', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 1600, pricePerSession: 400 };
  const lessons = [
    lesson('o1', '2026-11-01', 1, { groupId: 'gOld', amountDue: 400 }),
    lesson('o2', '2026-11-08', 2, { groupId: 'gOld', amountDue: 400 }),
    lesson('o3', '2026-11-15', 3, { groupId: 'gOld', amountDue: 400 }),
    lesson('o4', '2026-11-22', 4, { groupId: 'gOld', amountDue: 400, status: 'cancelled' }),
  ];
  const rec: any = {
    id: 'pOld', studentId: 's1', groupId: 'gOld', status: 'pending',
    amountDue: 1600, amountPaid: 0, bundleSize: 4, lessonIds: ['o1', 'o2', 'o3', 'o4'], lessonDates: [],
  };
  const due = calculateDuePaymentCycles([moved], [group, oldGroup], lessons, [rec]);
  eq(totalDue(due), 1200, `cancelled share of a record is not billed: ${JSON.stringify(due)}`);
  eq(due.some((c) => c.lessonIds.includes('o4')), false, 'cancelled lesson never listed as due');
}
{
  const lessons = [
    lesson('l1', '2026-11-01', 1), lesson('l2', '2026-11-08', 2),
    lesson('l3', '2026-11-15', 3),
    lesson('l4', '2026-11-22', 4, { status: 'cancelled' }),
  ];
  const rec: any = {
    id: 'pRec', studentId: 's1', groupId: 'g1', status: 'pending',
    amountDue: 1600, amountPaid: 0, bundleSize: 4, lessonIds: ['l1', 'l2', 'l3', 'l4'], lessonDates: [],
  };
  const fifo = allocateAdvancePaymentFifo(
    { studentId: 's1', studentName: 'S', groupId: 'g1', groupName: 'G1', numberOfLessons: 4, amount: 1600, todayStr: '2026-12-21' },
    [rec], [student], [group], lessons,
  );
  eq(fifo.allocatedToDebtAmount, 1200, 'FIFO allocates only the non-cancelled share');
  eq(fifo.excessAdvanceAmount, 400, 'cancelled share stays advance credit');
  eq(fifo.fullySettledLessonIds.includes('l4'), false, 'cancelled lesson is not settled by FIFO');
}

// 8. Ghost student standalone record (student purged, list known):
// not due, parity with Reports.
{
  const ghost: any = {
    id: 'pGhost', studentId: 'sGone', studentName: 'Gone', groupId: 'g1', status: 'due',
    amountDue: 400, amountPaid: 0, bundleSize: 1, lessonIds: [],
    lessonDates: ['01/11/2026 (Session 1/1)'],
  };
  const due = calculateDuePaymentCycles([student], [group], [], [ghost]);
  eq(due.length, 0, `ghost standalone record is not due: ${JSON.stringify(due)}`);
}

// 9. Forecast buckets by completed lesson dates, not future labels
// still on the record; overdue falls back to lessonDates when the
// completed labels carry no parseable date.
{
  const cycle: any = {
    id: 'c1', studentId: 's1', groupId: 'g1', amountDue: 400, status: 'due',
    lessonIds: ['l1'],
    lessonDates: ['01/12/2026 (Session 1/4)', '01/01/2027 (Session 4/4)'],
    completedLessonDates: ['01/12/2026 (Session 1/4)'],
  };
  const forecast = calculateMonthlyIncomeForecast([cycle], new Date(2026, 11, 21));
  deep(forecast.map((f) => [f.monthKey, f.totalAmount]), [['2026-12', 400]],
    'forecast uses completed dates, not future record labels');
  eq(isDueCycleOverdue(
    { lessonDates: ['01/11/2026 (Session 1/4)'], completedLessonDates: ['حصة سابقة'] },
    '2026-12-21',
  ), true, 'overdue falls back to parseable lessonDates');
}

// 10. Duplicate single-lesson rows list once in the finance singles.
{
  const single: any = {
    id: 'x1', date: '2026-11-01', time: '10:00', status: 'completed', type: 'online',
    studentId: 's1', studentName: 'S', amountDue: 400, amountPaid: 0, paymentStatus: 'pending',
  };
  const listed = selectUnpaidSingleLessons({
    lessons: [single, { ...single }], payments: [], groups: [], students: [student], todayStr: '2026-12-21',
  });
  eq(listed.length, 1, 'duplicate single-lesson row listed once');
}

// 11. Advance linking guards: no date evidence, cancelled, absent and
// exempted lessons never consume advance credit by linking.
{
  const adv: any = {
    id: 'adv1', studentId: 's1', groupId: 'g1', status: 'paid', paymentType: 'advance_payment',
    amountPaid: 1600, bundleSize: 4, paidDate: '2026-09-01', lessonIds: [],
  };
  const targets = [
    lesson('nodate', '', 1),
    lesson('canc', '2026-11-01', 1, { status: 'cancelled' }),
    lesson('abs', '2026-11-02', 2, { report: { studentAttendance: { s1: 'absent' } } }),
    lesson('exm', '2026-11-03', 3, { studentPayments: { s1: { paymentStatus: 'exempted', amountPaid: 0 } } }),
    lesson('ok1', '2026-11-04', 4),
  ];
  const out = linkPaidLessonsToAdvanceCredit(
    [adv], 's1', ['nodate', 'canc', 'abs', 'exm', 'ok1'], targets,
  );
  deep(out[0].lessonIds, ['ok1'], 'only the real attended lesson links onto advance credit');
}

console.log(`moneyCycleDiscoveryB2_20261221: ${n} checks passed`);
