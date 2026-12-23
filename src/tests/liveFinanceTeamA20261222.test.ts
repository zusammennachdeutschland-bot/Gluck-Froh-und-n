import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateDuePaymentCycles,
  getReportUnpaidContributions,
} from '../utils/paymentUtils';
import {
  buildDueForecastCycles,
  calculateStudentDueBannerTotals,
  summarizeStudentDueForBanner,
} from '../services/financeService';
import { isDeletableFinanceTransaction } from '../components/finance/FinanceTransactions';

// Live Team A finance findings 2026-12-22:
// 1. EGP/USD: a fresh/cleaned-up profile defaulted to USD while the
//    finance header/accounts are EGP — due showed "100 USD", Reports
//    labelled totals USD.
// 2. Stale-name due: a renamed student still showed the old name on
//    the record-backed due row (record snapshot beat the live name).
// 3. After cleanup deleted the student/group, the open records
//    resurrected as due (100 due, 350 total) — ghost-student guards
//    only fired when some other student remained, and the standalone
//    banner shares never checked the student exists at all.
// 4. No transaction delete control: a payment-linked transaction
//    whose payment record is gone (orphan) could never be deleted.
// 5. Quick lesson survived student+group deletion: student cleanup
//    only cancelled groupless lessons (quick lessons carry
//    groupId 'quick_group'), and Data Health exempted quick lessons
//    from orphan detection even when their student is gone.

let n = 0;
const eq = (a: any, b: any, msg: string) => { assert.deepEqual(a, b, msg); n++; };
const read = (rel: string) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', rel), 'utf8');

const group: any = { id: 'g1', name: 'G', pricePerSession: 150, sessionCount: 4, paymentCycle: 'package' };
const lessons: any[] = [1, 2, 3, 4].map(i => ({
  id: `l${i}`, groupId: 'g1', studentId: 's1',
  date: `2026-11-${String(i * 7).padStart(2, '0')}`, time: '10:00',
  status: 'completed', sessionNumber: i,
  report: { studentAttendance: { s1: 'present' } },
}));

// --- 1. Currency defaults agree (EGP) ------------------------------
const appContext = read('src/context/AppContext.tsx');
eq(appContext.includes("currency: 'USD'"), false,
  'no USD profile default: fresh/cleaned-up profile is EGP like finance');
const reports = read('src/components/ReportsView.tsx');
eq(reports.includes('${profile.currency}'), false,
  'Reports totals fall back to EGP, never a bare profile currency');
eq(reports.includes('{profile.currency}'), false,
  'Reports labels fall back to EGP');

// --- 2. Renamed student: due row carries the live name -------------
const renamed: any = { id: 's1', name: 'New Name', groupId: 'g1', status: 'active' };
const staleRecord: any = {
  id: 'p1', studentId: 's1', studentName: 'Old Name', groupId: 'g1', groupName: 'Old Group',
  status: 'partial', paymentType: 'package_bundle', bundleSize: 4,
  amountDue: 600, amountPaid: 500, lessonIds: ['l1', 'l2', 'l3', 'l4'],
  lessonDates: ['07/11/2026 (Session 1/4)', '14/11/2026 (Session 2/4)', '21/11/2026 (Session 3/4)', '28/11/2026 (Session 4/4)'],
  dueDate: '2026-11-28',
};
const dueRenamed = calculateDuePaymentCycles([renamed], [group], lessons, [staleRecord]);
eq(dueRenamed.map(c => [c.studentName, c.amountDue]), [['New Name', 100]],
  'record-backed due shows live student name, not the stale record snapshot');
const forecastRenamed = buildDueForecastCycles([], [{ ...staleRecord, status: 'pending', lessonIds: [] }], [renamed]);
eq(forecastRenamed.map((c: any) => c.studentName), ['New Name'],
  'standalone forecast row shows live student name');
const studentPayments = read('src/components/finance/FinanceStudentPayments.tsx');
eq(studentPayments.includes('studentName: student?.name || rec.studentName'), true,
  'standalone due row prefers the live student name');

// --- 3. Cleanup ghost: no students left, records must not resurrect -
const ghostPayments: any[] = [
  { ...staleRecord, studentName: 'Gone Kid' },
  {
    id: 'p2', studentId: 's1', studentName: 'Gone Kid', groupId: 'g1', groupName: 'G',
    status: 'pending', paymentType: 'package_bundle', bundleSize: 4,
    amountDue: 250, amountPaid: 0, lessonIds: [], lessonDates: [], dueDate: '2026-12-01',
  },
];
eq(calculateDuePaymentCycles([], [group], lessons, ghostPayments), [],
  'due cycles: purged student (empty roster) resurrects no 100 due');
eq(calculateStudentDueBannerTotals([], ghostPayments, []),
  { totalStudentsNeedingPayment: 0, totalAmountDueFromStudents: 0 },
  'overview: ghost standalone records total 0, not 350');
eq(summarizeStudentDueForBanner([], ghostPayments, []), { count: 0, total: 0 },
  'alerts/badge: ghost records count nothing');
eq(getReportUnpaidContributions(ghostPayments, [], '2026-12-22'), [],
  'reports unpaid: ghost records are not debt');
// Archived (not purged) student: same, via the shares student check.
const archived: any = { id: 's1', name: 'Gone Kid', groupId: '', status: 'archived', archived: true, deleted: true };
eq(calculateStudentDueBannerTotals([], ghostPayments, [archived]).totalAmountDueFromStudents, 0,
  'overview: archived student standalone records total 0');
// Live student still counts exactly as before.
eq(calculateStudentDueBannerTotals([], ghostPayments, [renamed]).totalAmountDueFromStudents, 350,
  'live student standalone records still total 350');

// --- 4. Orphan-linked transaction is deletable ---------------------
eq(isDeletableFinanceTransaction({ id: 't1', type: 'income' } as any, new Set(), new Set(), new Set()), true,
  'manual transaction deletable');
eq(isDeletableFinanceTransaction({ id: 't2', type: 'income', relatedPaymentId: 'pay_live' } as any,
  new Set(['pay_live']), new Set(), new Set()), false,
  'transaction linked to a live payment stays locked (recreated by reconcile)');
eq(isDeletableFinanceTransaction({ id: 't3', type: 'income', relatedPaymentId: 'pay_gone' } as any,
  new Set(), new Set(), new Set()), true,
  'orphan payment-linked transaction gets a delete control');
eq(isDeletableFinanceTransaction({ id: 't4', type: 'expense', relatedInstallmentId: 'inst_gone' } as any,
  new Set(), new Set(), new Set()), true,
  'orphan installment-linked transaction gets a delete control');
eq(isDeletableFinanceTransaction({ id: 't5', type: 'investment_return', investmentPeriodKey: 'k1' } as any,
  new Set(), new Set(), new Set()), false,
  'investment system transaction stays locked');
const txView = read('src/components/finance/FinanceTransactions.tsx');
eq(txView.includes('isDeletableFinanceTransaction(tx,'), true,
  'transactions list renders the delete control from the shared predicate');

// --- 5. Quick lesson orphan ----------------------------------------
// Deletion cascade itself was fixed by Team2 (isFutureLessonOfDeletedStudent);
// the remaining gap is Data Health never flagging an already-orphaned one.
eq(read('src/utils/lessonUtils.ts').includes('isFutureLessonOfDeletedStudent'), true,
  'student deletion cancels future quick lessons too, not only groupless ones');
const dataHealth = read('src/components/DataHealthCenterModal.tsx');
eq(dataHealth.includes('isStudentOrphanLesson'), true,
  'Data Health flags a quick/groupless lesson whose student is gone');
eq(dataHealth.includes('isStudentOrphanPayment'), true,
  'Data Health flags an open payment whose student is gone');

console.log(`liveFinanceTeamA20261222: ${n} assertions passed`);
