import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allocateAdvancePaymentFifo, calculateDuePaymentCycles } from '../utils/paymentUtils';
import {
  calculateStudentDueBannerTotals,
  computeStudentDueShares,
  computeStudentPaymentGains,
} from '../services/financeService';

// Sandbox findings 2026-12-22 (finance):
// 1. Finance overview showed 100 EGP due while the student-payments
//    page showed no package due — the overview totalled due cycles
//    PLUS standalone open records, the student page due cycles only.
// 2. The gains counter read "2 payments" after ONE advance payment —
//    that single cash receipt is split across records (advance
//    credit + sub-lesson remainder, plus any FIFO-settled debt) and
//    the counter counted records, not collections.

let n = 0;
const eq = (a: any, b: any, msg: string) => { assert.equal(a, b, msg); n++; };

const today = '2026-12-22';
const student: any = { id: 's1', name: 'A', groupId: 'g1' };
const group: any = { id: 'g1', name: 'G', pricePerSession: 100, sessionCount: 4, paymentCycle: 'package' };
const lesson1: any = {
  id: 'l1', groupId: 'g1', studentId: 's1', date: '2026-12-01', time: '10:00',
  status: 'completed', sessionNumber: 1,
  report: { studentAttendance: { s1: 'present' } },
};
const mkLessons = (count: number) => Array.from({ length: count }, (_, i) => ({
  ...lesson1,
  id: `l${i + 1}`,
  date: `2026-12-${String(1 + i * 7).padStart(2, '0')}`,
  sessionNumber: i + 1,
}));

// --- 1. Overview 100 due / student page no package due -------------
// One completed lesson of a 4x100 package, invoiced as a standalone
// pending record (prorated invoice): no due CYCLE exists yet, but
// the overview counts the open record. The shared shares must
// expose that same 100 as a standalone due for the student page.
const invoiced: any = {
  id: 'p1', studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G',
  status: 'pending', paymentType: 'package_bundle', bundleSize: 4,
  amountDue: 100, amountPaid: 0, lessonIds: ['l1'],
  lessonDates: ['01/12/2026 (Session 1/4)'], dueDate: today,
};
const cycles1 = calculateDuePaymentCycles([student], [group], [lesson1], [invoiced]);
eq(cycles1.length, 0, 'mid-package invoiced lesson is not a due cycle');
const banner1 = calculateStudentDueBannerTotals(cycles1, [invoiced]);
eq(banner1.totalAmountDueFromStudents, 100, 'overview shows 100 due');
eq(banner1.totalStudentsNeedingPayment, 1, 'overview counts the student');
const shares1 = computeStudentDueShares(cycles1, [invoiced]);
eq(shares1.cycleShares.length, 0, 'no cycle shares');
eq(shares1.standaloneShares.length, 1, 'standalone due exposed for the student page');
eq(shares1.standaloneShares[0].payment.id, 'p1', 'standalone share is the invoiced record');
eq(shares1.standaloneShares[0].amountDue, 100, 'standalone share equals the overview 100');
eq(
  shares1.cycleShares.reduce((s, x) => s + x.amountDue, 0)
    + shares1.standaloneShares.reduce((s, x) => s + x.amountDue, 0),
  banner1.totalAmountDueFromStudents,
  'student-page shares sum to the overview total',
);

// Cycle + standalone together: shares still sum to the banner
// (500 cycle + 600-250 partial standalone = 850, no double count).
const mixedCycles: any[] = [{ id: 'pay_unpaid_1', studentId: 's1', existingPaymentRecordId: 'pay_unpaid_1', amountDue: 500, lessonIds: [] }];
const mixedPayments: any[] = [
  { id: 'pay_unpaid_1', studentId: 's1', status: 'pending', amountDue: 500, amountPaid: 0, lessonIds: [] },
  { id: 'pay_partial_1', studentId: 's2', status: 'partial', amountDue: 600, amountPaid: 250, lessonIds: [] },
];
const mixedShares = computeStudentDueShares(mixedCycles, mixedPayments);
eq(mixedShares.standaloneShares.length, 1, 'only the uncovered partial is standalone');
eq(
  mixedShares.cycleShares.reduce((s, x) => s + x.amountDue, 0)
    + mixedShares.standaloneShares.reduce((s, x) => s + x.amountDue, 0),
  calculateStudentDueBannerTotals(mixedCycles, mixedPayments).totalAmountDueFromStudents,
  'mixed shares sum to the banner total',
);

// An advance-remainder credit record is NOT overview debt, even if
// it later gains lessonDates labels (orphan shape: advanceAmount
// cash, no lessons).
const remainderWithDates: any = {
  id: 'pay_adv_s1_9_rem', studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G',
  status: 'pending', paymentType: 'package_bundle', bundleSize: 4,
  amountDue: 400, amountPaid: 50, advanceAmount: 50,
  lessonIds: [], lessonDates: ['22/12/2026'], dueDate: today, paidDate: today,
};
eq(
  calculateStudentDueBannerTotals([], [remainderWithDates]).totalAmountDueFromStudents,
  0,
  'advance remainder with date labels is credit, not due',
);
eq(computeStudentDueShares([], [remainderWithDates]).standaloneShares.length, 0,
  'advance remainder never lists as a standalone due');

// --- 2. One advance payment = one payment in the counter -----------
// 350 at 100/lesson splits into 300 advance credit + 50 remainder.
const allocSplit = allocateAdvancePaymentFifo(
  { studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G', numberOfLessons: 4, amount: 350, todayStr: today, paymentId: 'pay_adv_s1_1' },
  [], [student], [group], []);
eq(allocSplit.updatedPayments.length, 2, 'advance split mints advance + remainder records');
const gainsSplit = computeStudentPaymentGains(allocSplit.updatedPayments, today);
eq(gainsSplit.dailyTotal, 350, 'gains total is the cash received');
eq(gainsSplit.dailyPayments.length, 1, 'one advance payment counts once (daily)');
eq(gainsSplit.weeklyPayments.length, 1, 'one advance payment counts once (weekly)');
eq(gainsSplit.monthlyPayments.length, 1, 'one advance payment counts once (monthly)');
eq(gainsSplit.dailyPayments[0].amountPaid, 350, 'representative row carries the whole collection');
eq(
  calculateStudentDueBannerTotals(
    calculateDuePaymentCycles([student], [group], [], allocSplit.updatedPayments),
    allocSplit.updatedPayments,
  ).totalAmountDueFromStudents,
  0,
  'advance credit creates no overview due',
);

// Advance overpaying a due package: 500 against a 400 cycle settles
// the debt record AND mints 100 advance credit — still one payment.
const allocOverpay = allocateAdvancePaymentFifo(
  { studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G', numberOfLessons: 4, amount: 500, todayStr: today, paymentId: 'pay_adv_s1_2' },
  [], [student], [group], mkLessons(4));
const gainsOverpay = computeStudentPaymentGains(allocOverpay.updatedPayments, today);
eq(gainsOverpay.dailyTotal, 500, 'overpay gains total is the cash received');
eq(gainsOverpay.dailyPayments.length, 1, 'FIFO settlement + excess counts once');
eq(gainsOverpay.dailyPayments[0].amountPaid, 500, 'representative row carries debt + excess');

// Legacy split minted before collection stamps existed: advance
// record + `_rem` sibling with unstamped history still counts once.
const legacySplit: any[] = [
  {
    id: 'pay_adv_s1_7', studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G',
    status: 'paid', paymentType: 'advance_payment', bundleSize: 3,
    amountDue: 300, amountPaid: 300, advanceAmount: 300, lessonIds: [],
    dueDate: today, paidDate: today,
    paymentHistory: [{ date: today, amount: 300 }],
  },
  {
    id: 'pay_adv_s1_7_rem', studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G',
    status: 'pending', paymentType: 'package_bundle', bundleSize: 4,
    amountDue: 400, amountPaid: 50, advanceAmount: 50, lessonIds: [], lessonDates: [],
    dueDate: today, paidDate: today,
    paymentHistory: [{ date: today, amount: 50 }],
  },
];
const gainsLegacy = computeStudentPaymentGains(legacySplit, today);
eq(gainsLegacy.dailyTotal, 350, 'legacy split gains total');
eq(gainsLegacy.dailyPayments.length, 1, 'legacy advance + remainder counts once');
eq(gainsLegacy.dailyPayments[0].amountPaid, 350, 'legacy representative carries the collection');
// A lone remainder (advance sibling outside the window) is its own
// payment in that window, never swallowed.
eq(computeStudentPaymentGains([legacySplit[1]], today).dailyPayments.length, 1,
  'lone remainder still counts');

// Two genuinely separate advance payments on the same day count two.
const allocA = allocateAdvancePaymentFifo(
  { studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G', numberOfLessons: 1, amount: 100, todayStr: today, paymentId: 'pay_adv_s1_a' },
  [], [student], [group], []);
const allocB = allocateAdvancePaymentFifo(
  { studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G', numberOfLessons: 1, amount: 100, todayStr: today, paymentId: 'pay_adv_s1_b' },
  allocA.updatedPayments, [student], [group], []);
const gainsTwo = computeStudentPaymentGains(allocB.updatedPayments, today);
eq(gainsTwo.dailyTotal, 200, 'two advances gains total');
eq(gainsTwo.dailyPayments.length, 2, 'two separate advances count two');

// --- Wiring: the student page consumes the shared computation ------
const here = dirname(fileURLToPath(import.meta.url));
const studentPage = readFileSync(join(here, '../components/finance/FinanceStudentPayments.tsx'), 'utf8');
eq(studentPage.includes('computeStudentDueShares(dueCycles, payments, students)'), true,
  'student page derives dues from the overview computation');
eq(studentPage.includes('[...dueCycles, ...standaloneDueCycles]'), true,
  'standalone dues list beside due cycles');
eq(studentPage.includes('sumListedDueShares(filteredDueCycles)'), true,
  'student-page total sums the shared shares');

console.log(`financeSandbox20261222: ${n} checks passed`);
