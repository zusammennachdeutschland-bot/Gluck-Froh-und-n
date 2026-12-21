/** Review23 round4 lessons+money (NEW cross-review only; R1-R3 not repeated).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round4LessonsMoney20261221.test.ts */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getBookedSlotsForDate, isValidTimeString } from '../utils/timeUtils';
import { compareLessonsChronologically, normalizeTime } from '../utils/lessonUtils';
import { detectCurrentScheduledGroup } from '../utils/groupScheduleUtils';
import { allocateAdvancePaymentFifo, calculateDuePaymentCycles, calculateMonthlyIncomeForecast, extractLessonLabelIsoDate, linkPaidLessonsToAdvanceCredit, planStartupIncomeReconcile, removeStudentPaymentFromLessons, sanitizePaymentLessonDates } from '../utils/paymentUtils';
import { computeStudentPaymentGains, resolveInvestmentEligibilityReset } from '../services/financeService';
import { reportCollectedAmount, reportCollectedEntries } from '../components/ReportsView';

let n = 0; const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };

// --- 0 AM is a real time on every surface; junk time is no time. ---
eq(isValidTimeString('0:30 AM'), true, '0:30 AM valid');
eq(isValidTimeString('٠:٣٠ ص'), true, 'Arabic 0:30 AM valid');
eq(isValidTimeString('0:30 PM'), false, '0:30 PM still invalid');
eq(getBookedSlotsForDate('2026-12-21', [{ id: 'l', date: '2026-12-21', time: '0:30 AM', status: 'scheduled', durationMinutes: 60 }] as any, [])[0]?.startMin, 30, '0:30 AM lesson blocks its slot');
eq(detectCurrentScheduledGroup([{ id: 'g', name: 'G', scheduleDays: ['Monday'], scheduleTime: '0:30 AM' }] as any, new Date(2026, 11, 21, 0, 45)).isExactTime, true, '0:30 AM group is current');
eq(normalizeTime('abc'), '', 'junk time normalizes empty, not raw');
eq(compareLessonsChronologically({ date: '2026-12-21', time: 'abc', id: 'a' } as any, { date: '2026-12-21', time: '23:00', id: 'b' } as any) < 0, true, 'junk time sorts first like other corrupt times');

// --- One label extractor: DD.MM / DD-MM / Arabic-digit labels everywhere. ---
eq(extractLessonLabelIsoDate('٠١.١٢.٢٠٢٦ (Session 1/4)'), '2026-12-01', 'Arabic-digit label extracts');
eq(extractLessonLabelIsoDate('junk'), '', 'junk label empty');
const stu: any = { id: 's1', name: 'S', groupId: 'g1' };
const grp: any = { id: 'g1', name: 'G', type: 'online', sessionCount: 4, monthlyPackagePrice: 1600, paymentCycle: 'monthly', scheduleDays: ['Monday'], scheduleTime: '17:00' };
const lessons = [1, 8, 15, 22].map((d, i) => ({ id: 'l' + i, groupId: 'g1', date: `2026-11-${String(d).padStart(2, '0')}`, time: '17:00', status: 'completed', type: 'online', sessionNumber: i + 1, totalSessionsInPackage: 4 })) as any;
for (const fmt of [(d: string) => d.split('-').reverse().join('.'), (d: string) => d.split('-').reverse().join('-')]) {
  const labels = lessons.map((l: any, i: number) => `${fmt(l.date)} (Session ${i + 1}/4)`);
  const rec: any = { id: 'p1', studentId: 's1', groupId: 'g1', status: 'paid', amountDue: 1600, amountPaid: 1600, lessonIds: [], lessonDates: labels, paidDate: '2026-11-22' };
  deep(calculateDuePaymentCycles([stu], [grp], lessons, [rec]), [], `paid ${labels[0]} cycle does not re-bill`);
}
const paidLesson: any = { id: 'l1', date: '2026-12-01', time: '10:00', status: 'completed', studentId: 's1', studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 400, amountDue: 400 } } };
for (const lbl of ['01.12.2026 (Session 1/4)', '01-12-2026', '٠١.١٢.٢٠٢٦']) {
  eq(removeStudentPaymentFromLessons([paidLesson], { studentId: 's1', lessonDates: [lbl] })[0].studentPayments.s1.paymentStatus, 'pending', `un-pay honours ${lbl}`);
}
deep(sanitizePaymentLessonDates(['٠٧.١٢.٢٠٢٦ (Session 3/4)'], '2026-12-21', 4, ['Monday']), ['٠٧.١٢.٢٠٢٦ (Session 3/4)'], 'Arabic-digit real label not replaced by estimate');
eq(calculateMonthlyIncomeForecast([{ status: 'due', amountDue: 400, lessonDates: ['٠٧.١١.٢٠٢٦ (Session 4/4)'], studentId: 's1' }] as any, new Date(2026, 11, 21))[0]?.monthKey, '2026-11', 'forecast buckets Arabic-digit label in its month');
const fsp = readFileSync(new URL('../components/finance/FinanceStudentPayments.tsx', import.meta.url), 'utf8');
eq(fsp.includes('const dateNormalized = extractLessonLabelIsoDate(dStr);'), true, 'FinanceStudentPayments in-progress uses shared extractor');
eq(fsp.includes('const dateIn = (d: string) => extractLessonLabelIsoDate(d);'), true, 'FinanceStudentPayments card date uses shared extractor');

// --- FIFO order is chronological across stored formats. ---
const adv = (id: string, paidDate: string): any => ({ id, studentId: 's1', status: 'paid', paymentType: 'advance_payment', amountPaid: 400, amountDue: 400, bundleSize: 1, lessonIds: [], paidDate });
const linked = linkPaidLessonsToAdvanceCredit([adv('nov', '2026-11-01'), adv('dec', '01.12.2026')], 's1', ['lx'], [{ id: 'lx', groupId: 'g1', date: '2026-12-21', time: '17:00', status: 'completed' }] as any);
eq(linked.find((p: any) => p.id === 'nov')?.lessonIds?.length, 1, 'older November advance consumed first');
eq(linked.find((p: any) => p.id === 'dec')?.lessonIds?.length, 0, 'newer December advance untouched');
const startup = planStartupIncomeReconcile([
  { id: 'nov', studentId: 's1', status: 'paid', amountPaid: 400, paidDate: '2026-11-01' },
  { id: 'dec', studentId: 's1', status: 'paid', amountPaid: 400, paidDate: '01.12.2026' },
] as any, []);
eq(startup[0]?.payment.id, 'nov', 'startup reconcile oldest first across formats');

// --- Infinity never becomes money on the remaining surfaces. ---
deep(planStartupIncomeReconcile([{ id: 'inf', studentId: 's1', status: 'paid', amountPaid: Infinity, paidDate: '2026-12-01' }] as any, []), [], 'Infinity paid plans no startup tx');
eq(computeStudentPaymentGains([{ id: 'p', status: 'paid', amountPaid: Infinity, paidDate: '2026-12-21' }] as any, '2026-12-21').dailyTotal, 0, 'gains Infinity total 0');
eq(reportCollectedAmount({ status: 'paid', amountPaid: Infinity } as any), 0, 'report collected Infinity 0');
deep(reportCollectedEntries({ status: 'paid', amountDue: 400, amountPaid: 400, paidDate: '2026-12-07', paymentHistory: [{ date: '2026-12-07', amount: Infinity }] } as any), [{ date: '2026-12-07', amount: 400 }], 'Infinity history entry ignored, real total kept');

// --- Variant today/earliest dates are normalized at write. ---
const alloc = allocateAdvancePaymentFifo(
  { studentId: 's1', studentName: 'S', groupId: 'g1', amount: 400, todayStr: '21.12.2026', paymentId: 'pay1' } as any,
  [], [stu], [grp], lessons);
eq(alloc.updatedPayments.some((p: any) => p.paidDate === '2026-12-21'), true, 'FIFO paidDate written ISO');
eq(alloc.updatedPayments.some((p: any) => p.paidDate === '21.12.2026' || p.dueDate === '21.12.2026'), false, 'no variant date written');
eq(resolveInvestmentEligibilityReset(null, { type: 'investment', isActive: true, annualInterestRate: 10 } as any, '21.12.2026').lastCompoundedDate, '2026-12-21', 'investment reset stamp written ISO');

console.log(`review23Round4LessonsMoney: ${n} checks passed`);
