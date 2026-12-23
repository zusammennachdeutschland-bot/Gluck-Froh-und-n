import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateDuePaymentCycles,
  calculateMonthlyIncomeForecast,
  getReportUnpaidContributions,
} from '../utils/paymentUtils';
import {
  buildDueForecastCycles,
  calculateStudentDueBannerTotals,
  summarizeStudentDueForBanner,
} from '../services/financeService';

// Money unity counters 2026-12-22 (team 3/12): the sandbox round made
// the Finance overview and the student-payments page share one due
// computation (due cycles + standalone open records). The remaining
// money surfaces still totalled due cycles only, so the same student
// showed different money depending on where Abdo looked:
// 1. Home PaymentAlertsCard hid / understated a standalone due.
// 2. Finance tab student-payments badge counted cycles only.
// 3. Monthly income forecast dropped standalone dues (and raw-summed
//    overlapping cycles the overview prorates).
// 4. Reports unpaid counted an advance-remainder credit record as
//    debt once it gained lessonDates labels (overview: credit, 0).

let n = 0;
const eq = (a: any, b: any, msg: string) => { assert.deepEqual(a, b, msg); n++; };
const read = (rel: string) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', rel), 'utf8');

const today = '2026-12-22';
const student: any = { id: 's1', name: 'A', groupId: 'g1', status: 'active' };
const group: any = { id: 'g1', name: 'G', pricePerSession: 100, sessionCount: 4, paymentCycle: 'package' };
const lesson1: any = {
  id: 'l1', groupId: 'g1', studentId: 's1', date: '2026-12-01', time: '10:00',
  status: 'completed', sessionNumber: 1,
  report: { studentAttendance: { s1: 'present' } },
};

// --- 1+2. Standalone invoiced due reaches alerts card + badge ------
const invoiced: any = {
  id: 'p1', studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G',
  status: 'pending', paymentType: 'package_bundle', bundleSize: 4,
  amountDue: 100, amountPaid: 0, lessonIds: ['l1'],
  lessonDates: ['01/12/2026 (Session 1/4)'], dueDate: today,
};
const cycles1 = calculateDuePaymentCycles([student], [group], [lesson1], [invoiced]);
eq(cycles1.length, 0, 'mid-package invoiced lesson is not a due cycle');
eq(summarizeStudentDueForBanner(cycles1, [invoiced]), { count: 1, total: 100 },
  'alerts/badge summary sees the standalone 100 the overview shows');
eq(
  summarizeStudentDueForBanner(cycles1, [invoiced]).total,
  calculateStudentDueBannerTotals(cycles1, [invoiced]).totalAmountDueFromStudents,
  'alerts total equals Finance overview total',
);

// Cycle + partial standalone + discounted standalone: count is due
// items, total is the overview total (500 + 350 + 300).
const mixedCycles: any[] = [{ id: 'pay_unpaid_1', studentId: 's1', existingPaymentRecordId: 'pay_unpaid_1', amountDue: 500, lessonIds: [] }];
const mixedPayments: any[] = [
  { id: 'pay_unpaid_1', studentId: 's1', status: 'pending', amountDue: 500, amountPaid: 0, lessonIds: [] },
  { id: 'pay_partial_1', studentId: 's2', status: 'partial', amountDue: 600, amountPaid: 250, lessonIds: [] },
  { id: 'pay_disc_1', studentId: 's3', status: 'partial', amountDue: 600, amountPaid: 200, discountAmount: 100, lessonIds: [] },
];
eq(summarizeStudentDueForBanner(mixedCycles, mixedPayments), { count: 3, total: 1150 },
  'partial and discounted standalone dues count at net remainder');
eq(
  summarizeStudentDueForBanner(mixedCycles, mixedPayments).total,
  calculateStudentDueBannerTotals(mixedCycles, mixedPayments).totalAmountDueFromStudents,
  'mixed alerts total equals overview total',
);

// --- 3. Forecast includes standalone dues at their share -----------
const forecast = calculateMonthlyIncomeForecast(
  buildDueForecastCycles(cycles1, [invoiced]) as any,
  new Date(2026, 11, 22),
);
eq(forecast.map(f => [f.monthKey, f.totalAmount, f.cycleCount]), [['2026-12', 100, 1]],
  'forecast buckets the standalone invoiced 100 in its lesson month');
const forecastMixed = calculateMonthlyIncomeForecast(
  buildDueForecastCycles(
    [{ id: 'c1', studentId: 's1', status: 'due', amountDue: 400, lessonIds: ['l1', 'l2'], lessonDates: ['01/12/2026', '08/12/2026'], completedLessonDates: ['01/12/2026', '08/12/2026'] }] as any,
    [
      // l1 already paid under another record: overview prorates the
      // cycle to its fresh-lesson share (200), forecast must too.
      { id: 'paid1', studentId: 's1', status: 'paid', amountDue: 200, amountPaid: 200, lessonIds: ['l1'] },
      { id: 'pay_partial_1', studentId: 's2', status: 'partial', amountDue: 600, amountPaid: 250, lessonIds: [], lessonDates: ['10/12/2026'], dueDate: '2026-12-10' },
    ] as any,
  ) as any,
  new Date(2026, 11, 22),
);
eq(forecastMixed.map(f => [f.monthKey, f.totalAmount]), [['2026-12', 550]],
  'forecast = prorated cycle share 200 + partial standalone 350, like the overview');

// --- 4. Advance remainder is credit in Reports too -----------------
const remainderWithDates: any = {
  id: 'pay_adv_s1_9_rem', studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G',
  status: 'pending', paymentType: 'package_bundle', bundleSize: 4,
  amountDue: 400, amountPaid: 50, advanceAmount: 50,
  lessonIds: [], lessonDates: ['22/12/2026'], dueDate: today, paidDate: today,
};
eq(getReportUnpaidContributions([remainderWithDates], [student], today), [],
  'reports unpaid: advance remainder with date labels is credit, not 350 debt');
eq(summarizeStudentDueForBanner([], [remainderWithDates]), { count: 0, total: 0 },
  'alerts summary: advance remainder is not due');
eq(buildDueForecastCycles([], [remainderWithDates]).length, 0,
  'forecast: advance remainder is not expected income');

// --- Wiring: the surfaces actually consume the shared summary ------
const alerts = read('src/components/PaymentAlertsCard.tsx');
eq(alerts.includes('summarizeStudentDueForBanner(dueCycles, payments, students)'), true,
  'PaymentAlertsCard uses the shared due summary');
eq(alerts.includes('summarizeDueCyclesForBanner'), false,
  'PaymentAlertsCard no longer totals due cycles only');
const financeView = read('src/components/finance/FinanceView.tsx');
eq(financeView.includes('summarizeStudentDueForBanner(dueCycles, payments, students).count'), true,
  'Finance student-payments badge counts standalone dues too');
const dashboard = read('src/components/finance/FinanceDashboard.tsx');
eq(dashboard.includes('calculateMonthlyIncomeForecast(buildDueForecastCycles(dueCycles, payments, students))'), true,
  'Finance forecast is built from the shared due shares');

console.log(`moneyUnityCounters20261222: ${n} assertions passed`);
