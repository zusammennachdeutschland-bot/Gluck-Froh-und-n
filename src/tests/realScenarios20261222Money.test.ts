/**
 * Real-scenario money testing 2026-12-22 (Area 2, unwired).
 * Run: TZ=Africa/Cairo TMPDIR=~/workspace/.tmp npx tsx src/tests/realScenarios20261222Money.test.ts
 *
 * End-to-end teacher scenarios, not corrupt-input forms: 4/8-lesson
 * cycles, package due at completion, advance linking, installments,
 * discounts/exemptions, offline auto-paid, report payment, per-student
 * timing, mid-cycle billing, cancelled/absent vs advance, debts,
 * forecast, duplicate guard, zero price, report-save = Finance.
 *
 * REAL FAILURE FOUND+FIXED here: absent / pre-join slots were dropped
 * from cycle chunking, so virtual fill padded the chunk with unsettled
 * slots — at cycle completion a late joiner (sessions 3-4/4) or a
 * student absent once was billed the FULL 600, then the same debt
 * dropped to 300/450 once the next cycle started; an absent last
 * session never completed the cycle. Absent/pre-join lessons now hold
 * a non-billable slot in calculateDuePaymentCycles.
 */
import assert from 'node:assert/strict';
import {
  calculateDuePaymentCycles, getDuePaymentReminders, allocateAdvancePaymentFifo,
  getStudentAdvanceLessonCredits, getReportUnpaidContributions,
  calculateMonthlyIncomeForecast, getPaymentRecordNetRemaining,
  recalculatePendingPaymentsForGroupPriceChange,
} from '../utils/paymentUtils';
import { deduplicatePaymentsList, shouldShowLessonPaymentCollection } from '../utils/lessonUtils';
import {
  recomputeInstallmentRemainingAmount, resolveInstallmentRemainingAmount,
  shouldSettlePendingCycleRecord,
} from '../services/financeService';
import { resolvePortalPaymentPresentation } from '../shared/parentPortalPaymentPresentation';

let n = 0;
const eq = (a: unknown, b: unknown, m: string) => { assert.deepEqual(a, b, m); n++; };

const grp = (o: any = {}): any => ({ id: 'g1', name: 'G', type: 'online', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 600, pricePerSession: 150, ...o });
const stu = (o: any = {}): any => ({ id: 's1', name: 'S1', groupId: 'g1', bundleSize: 4, paymentDueTiming: 'on_completion', status: 'active', joinedDate: '2026-08-01', ...o });
const les = (id: string, date: string, sn: number, o: any = {}): any => ({
  id, date, time: '18:00', groupId: 'g1', type: 'online', status: 'completed',
  sessionNumber: sn, totalSessionsInPackage: o.total ?? 4,
  studentPayments: { s1: { paymentStatus: 'pending' } },
  report: { studentAttendance: { s1: 'present' } }, ...o,
});
const cyc = (p: string, month: string, total = 4) =>
  Array.from({ length: total }, (_, i) => les(`${p}${i + 1}`, `2026-${month}-${String(5 + i * 7).padStart(2, '0')}`, i + 1, { total }));
const dueOf = (students: any[], groups: any[], lessons: any[], payments: any[] = []) =>
  calculateDuePaymentCycles(students, groups, lessons, payments);
const amounts = (d: any[]) => d.map(x => [x.studentId, x.amountDue]);

// 1. 8-lesson cycle (Taleen shape): 7/8 nothing, 8/8 full, +1 next cycle only first due.
{
  const g = grp({ sessionCount: 8, monthlyPackagePrice: 1200 });
  const s = stu({ bundleSize: 8 });
  const L = cyc('a', '09', 8);
  eq(dueOf([s], [g], L.slice(0, 7)).length, 0, '8-cycle 7/8 not due');
  eq(amounts(dueOf([s], [g], L)), [['s1', 1200]], '8-cycle 8/8 due 1200');
  eq(amounts(dueOf([s], [g], [...L, les('a9', '2026-11-07', 1, { total: 8 })])), [['s1', 1200]], '8+1: only finished cycle due');
}
// 2. Two students same group lessons, one paid: only the other is in debts.
{
  const s2 = stu({ id: 's2', name: 'S2' });
  const L = cyc('b', '09').map(l => ({
    ...l,
    studentPayments: { s1: { paymentStatus: 'pending' }, s2: { paymentStatus: 'pending' } },
    report: { studentAttendance: { s1: 'present', s2: 'present' } },
  }));
  const paid: any = { id: 'p2', studentId: 's2', groupId: 'g1', status: 'paid', amountDue: 600, amountPaid: 600, bundleSize: 4, lessonIds: L.map(l => l.id), dueDate: '2026-09-26' };
  eq(amounts(dueOf([stu(), s2], [grp()], L, [paid])), [['s1', 600]], 'paid classmate not billed again');
  // Archived student never in debts (archived = does not exist).
  const sArch = stu({ id: 's3', name: 'S3', status: 'archived', archived: true });
  const L3 = L.map(l => ({ ...l, studentPayments: { ...l.studentPayments, s3: { paymentStatus: 'pending' } }, report: { studentAttendance: { s1: 'present', s2: 'present', s3: 'present' } } }));
  eq(amounts(dueOf([stu(), s2, sArch], [grp()], L3, [paid])), [['s1', 600]], 'archived student excluded from debts');
}
// 3. Per-student timing in one group: upfront due mid-package, on_completion waits.
{
  const up = stu({ id: 's2', name: 'Up', paymentDueTiming: 'upfront' });
  const L = cyc('c', '09').slice(0, 2).map(l => ({
    ...l,
    studentPayments: { s1: { paymentStatus: 'pending' }, s2: { paymentStatus: 'pending' } },
    report: { studentAttendance: { s1: 'present', s2: 'present' } },
  }));
  eq(amounts(dueOf([stu(), up], [grp()], L)), [['s2', 600]], 'upfront due at session 2, on_completion not');
}
// 4. Advance: full package prepaid covers cycle 1 only; half advance leaves half due.
{
  const adv: any = { id: 'adv1', studentId: 's1', groupId: 'g1', status: 'paid', paymentType: 'advance_payment', amountDue: 600, amountPaid: 600, advanceAmount: 600, bundleSize: 4, lessonIds: [], paidDate: '2026-08-25', dueDate: '2026-08-25' };
  const L1 = cyc('d', '09'); const L2 = cyc('e', '10');
  eq(dueOf([stu()], [grp()], L1, [adv]).length, 0, 'advance 600 covers first cycle');
  eq(amounts(dueOf([stu()], [grp()], [...L1, ...L2], [adv])), [['s1', 600]], 'second cycle due after advance exhausted');
  eq(getStudentAdvanceLessonCredits('s1', [adv], [...L1, ...L2]).remainingAdvanceLessons, 0, 'advance badge exhausted');
  const adv300 = { ...adv, id: 'adv2', amountDue: 300, amountPaid: 300, advanceAmount: 300, bundleSize: 2 };
  eq(amounts(dueOf([stu()], [grp()], L1, [adv300])), [['s1', 300]], 'half advance leaves 300 due');
  // Cancelled + absent lessons do not eat advance credit.
  const Lc = [
    les('x0', '2026-09-01', 1, { status: 'cancelled' }),
    les('x1', '2026-09-05', 1),
    les('x2', '2026-09-12', 2, { report: { studentAttendance: { s1: 'absent' } } }),
    les('x3', '2026-09-19', 2), les('x4', '2026-09-26', 3), les('x5', '2026-10-03', 4),
  ];
  eq(dueOf([stu()], [grp()], Lc, [adv]).length, 0, 'cancelled/absent do not eat advance');
  eq(getStudentAdvanceLessonCredits('s1', [adv], Lc).usedLessons, 4, 'advance used by 4 attended only');
}
// 5. FIFO: pay 900 against a finished 600 cycle -> debt settled, 300 = 2 lessons credit.
{
  const L1 = cyc('f', '09');
  const r = allocateAdvancePaymentFifo(
    { studentId: 's1', studentName: 'S1', groupId: 'g1', groupName: 'G', numberOfLessons: 6, amount: 900, todayStr: '2026-10-01' },
    [], [stu()], [grp()], L1);
  eq([r.allocatedToDebtAmount, r.excessAdvanceAmount, r.excessAdvanceLessons], [600, 300, 2], 'FIFO splits debt vs excess');
  const L2 = cyc('g', '10');
  eq(amounts(dueOf([stu()], [grp()], [...L1, ...L2], r.updatedPayments)), [['s1', 300]], 'excess credit covers 2 of next cycle');
  // Partial installment toward the debt: 200 now, 400 still due; then 400 settles.
  const r2 = allocateAdvancePaymentFifo(
    { studentId: 's1', studentName: 'S1', groupId: 'g1', groupName: 'G', numberOfLessons: 4, amount: 200, todayStr: '2026-10-01' },
    [], [stu()], [grp()], L1);
  eq(amounts(dueOf([stu()], [grp()], L1, r2.updatedPayments)), [['s1', 400]], 'partial payment leaves 400');
  const r3 = allocateAdvancePaymentFifo(
    { studentId: 's1', studentName: 'S1', groupId: 'g1', groupName: 'G', numberOfLessons: 4, amount: 400, todayStr: '2026-10-08' },
    r2.updatedPayments, [stu()], [grp()], L1);
  eq(dueOf([stu()], [grp()], L1, r3.updatedPayments).length, 0, 'second installment settles cycle');
}
// 6. Finance installment plan: 1000, 200 down, 4x200; after 2 paid 400 remains.
{
  eq(recomputeInstallmentRemainingAmount(1000, 200, 2, 200), 400, 'installment remainder after 2');
  eq(recomputeInstallmentRemainingAmount(1000, 200, 4, 200), 0, 'installment plan completed');
  eq(resolveInstallmentRemainingAmount({ originalAmount: 1000, downPayment: 200, paidInstallments: 2, installmentAmount: 200 } as any), 400, 'legacy plan remainder includes down payment');
}
// 7. Discount / exemption.
{
  const L = cyc('h', '09');
  const rec: any = { id: 'p1', studentId: 's1', groupId: 'g1', status: 'partial', amountDue: 600, amountPaid: 0, discountAmount: 100, bundleSize: 4, lessonIds: L.map(l => l.id), dueDate: '2026-09-26' };
  eq(amounts(dueOf([stu()], [grp()], L, [rec])), [['s1', 500]], 'discount 100 -> 500 due');
  eq(getPaymentRecordNetRemaining({ ...rec, amountPaid: 500 }), 0, 'discount + 500 paid = settled');
  eq(dueOf([stu()], [grp()], L, [{ ...rec, status: 'paid', amountPaid: 500 }]).length, 0, 'discounted cycle paid, not due');
  const exempt = L.map(l => ({ ...l, studentPayments: { s1: { paymentStatus: 'exempted' } } }));
  eq(dueOf([stu()], [grp()], exempt).length, 0, 'fully exempted cycle never due');
  const oneExempt = [...L.slice(0, 3), { ...L[3], studentPayments: { s1: { paymentStatus: 'exempted' } } }];
  eq(amounts(dueOf([stu()], [grp()], oneExempt)), [['s1', 450]], 'one exempted lesson prorates');
}
// 8. Offline auto-paid vs online; explicit unpaid mark sticks offline.
{
  const gOff = grp({ type: 'offline' });
  const L = cyc('i', '09').map(l => ({ ...l, type: 'offline', studentPayments: undefined }));
  eq(dueOf([stu()], [gOff], L).length, 0, 'offline cycle auto-paid');
  const L2 = L.map((l, i) => i === 3 ? { ...l, studentPayments: { s1: { paymentStatus: 'pending' } } } : l);
  eq(amounts(dueOf([stu()], [gOff], L2)), [['s1', 150]], 'offline explicit unpaid still due');
  eq(amounts(dueOf([stu()], [grp()], cyc('i', '09'))), [['s1', 600]], 'online cycle due in full');
}
// 9. Report payment section: cycle groups last lesson only; per-lesson/quick every report.
{
  eq([2, 3, 4].map(cur => shouldShowLessonPaymentCollection({ currentSessionNumber: cur, cycleTotalSessions: 4 })),
    [false, false, true], 'cycle report payment only on last lesson');
  eq(shouldShowLessonPaymentCollection({ currentSessionNumber: 7, cycleTotalSessions: 8 }), false, '8-cycle session 7 no payment section');
  eq(shouldShowLessonPaymentCollection({ isPerLessonGroup: true, currentSessionNumber: 1, cycleTotalSessions: 4 }), true, 'per-lesson every report');
  eq(shouldShowLessonPaymentCollection({ isQuick: true, currentSessionNumber: 1, cycleTotalSessions: 4 }), true, 'quick lesson report shows payment');
  // Saving report as paid records paid in Finance: paid entries + open record -> not due,
  // and the pending cycle record is the one the save settles.
  const L = cyc('j', '09').map(l => ({ ...l, studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 150 } } }));
  const open: any = { id: 'po', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 600, amountPaid: 0, bundleSize: 4, lessonIds: L.map(l => l.id), dueDate: '2026-09-26' };
  eq(dueOf([stu()], [grp()], L, [open]).length, 0, 'report paid clears Finance due');
  eq(shouldSettlePendingCycleRecord(open, { studentId: 's1', lessonIds: L.map(l => l.id) }), true, 'report save settles its pending record');
  eq(shouldSettlePendingCycleRecord(open, { studentId: 's1', lessonIds: [L[0].id] }), false, 'one lesson does not settle whole cycle record');
}
// 10. Mid-cycle billing (teacher bills existing lessons only), then cycle completes.
{
  const L3 = cyc('k', '09').slice(0, 3);
  const rec: any = { id: 'pm', studentId: 's1', groupId: 'g1', status: 'due', amountDue: 450, amountPaid: 0, bundleSize: 3, lessonIds: L3.map(l => l.id), lessonDates: ['05/09/2026 (Session 1/4)', '12/09/2026 (Session 2/4)', '19/09/2026 (Session 3/4)'], dueDate: '2026-09-19' };
  eq(amounts(dueOf([stu()], [grp()], L3, [rec])), [['s1', 450]], 'mid-cycle bill of 3 due now');
  const L4 = [...L3, les('k4', '2026-09-26', 4)];
  eq(amounts(dueOf([stu()], [grp()], L4, [rec])), [['s1', 600]], 'unpaid mid-bill + 4th = full cycle');
  eq(amounts(dueOf([stu()], [grp()], L4, [{ ...rec, status: 'paid', amountPaid: 450 }])), [['s1', 150]], 'paid mid-bill leaves only 4th lesson');
}
// 11. FIXED: late joiner / absent amount is the same at completion and later.
{
  const s2 = stu({ id: 's2', name: 'Old' });
  const late = stu({ name: 'Late', joinedDate: '2026-09-15' });
  const both = (l: any, ids: string[]) => ({
    ...l,
    studentPayments: Object.fromEntries(ids.map(i => [i, { paymentStatus: 'pending' }])),
    report: { studentAttendance: Object.fromEntries(ids.map(i => [i, 'present'])) },
  });
  const c1 = [both(les('l1', '2026-09-05', 1), ['s2']), both(les('l2', '2026-09-12', 2), ['s2']),
    both(les('l3', '2026-09-19', 3), ['s1', 's2']), both(les('l4', '2026-09-26', 4), ['s1', 's2'])];
  eq(amounts(dueOf([late, s2], [grp()], c1)), [['s1', 300], ['s2', 600]], 'late joiner prorated at completion');
  const c2 = [both(les('m1', '2026-10-03', 1), ['s1', 's2']), both(les('m2', '2026-10-10', 2), ['s1', 's2'])];
  eq(amounts(dueOf([late, s2], [grp()], [...c1, ...c2])), [['s1', 300], ['s2', 600]], 'late joiner amount unchanged next cycle');
  // A full-price record minted for the late joiner does not re-inflate.
  const fullRec: any = { id: 'pf', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 600, amountPaid: 0, bundleSize: 4, lessonIds: ['l3', 'l4'], dueDate: '2026-09-26' };
  eq(amounts(dueOf([late, s2], [grp()], c1, [fullRec])).filter(([id]) => id === 's1'), [['s1', 300]], 'full-price record capped to prorated share');
  // Absent once: 450 at completion, still 450 later; absent last session completes cycle.
  const A = cyc('n', '09'); A[1] = { ...A[1], report: { studentAttendance: { s1: 'absent' } } };
  eq(amounts(dueOf([stu()], [grp()], A)), [['s1', 450]], 'absent once prorated at completion');
  eq(amounts(dueOf([stu()], [grp()], [...A, les('n5', '2026-10-03', 1)])), [['s1', 450]], 'absent amount unchanged next cycle');
  const A2 = cyc('o', '09'); A2[3] = { ...A2[3], report: { studentAttendance: { s1: 'absent' } } };
  eq(amounts(dueOf([stu()], [grp()], A2)), [['s1', 450]], 'absent last session still completes cycle');
  // Cancelled lesson renumbered: number freed, 4 attended = full cycle.
  const C = [les('y1', '2026-09-05', 1), les('yc', '2026-09-12', 2, { status: 'cancelled' }),
    les('y2', '2026-09-19', 2), les('y3', '2026-09-26', 3), les('y4', '2026-10-03', 4)];
  eq(amounts(dueOf([stu()], [grp()], C)), [['s1', 600]], 'cancelled frees number, cycle bills attended 4');
}
// 12. Debts list agreement: reminders total = report unpaid total; future credit is not debt.
{
  const L = cyc('p', '09');
  const rec: any = { id: 'pd', studentId: 's1', groupId: 'g1', status: 'partial', amountDue: 600, amountPaid: 200, bundleSize: 4, lessonIds: L.map(l => l.id), dueDate: '2026-09-26' };
  const reminders = getDuePaymentReminders([stu()], [grp()], L, [rec]);
  eq(reminders.map(d => d.amountDue), [400], 'debts list shows net 400');
  eq(getReportUnpaidContributions([rec], [stu()], '2026-12-22').map(c => c.amount), [400], 'reports unpaid agrees with debts');
  const futureCredit: any = { id: 'pc', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 600, amountPaid: 300, advanceAmount: 300, bundleSize: 4, lessonIds: [], lessonDates: [], dueDate: '2026-12-01' };
  eq(getReportUnpaidContributions([futureCredit], [stu()], '2026-12-22').length, 0, 'advance remainder credit is not debt');
}
// 13. Forecast: due cycles bucketed by completion month, partial net only.
{
  const due: any[] = [
    { id: 'c1', studentId: 's1', status: 'due', amountDue: 600, lessonDates: ['26/09/2026 (Session 4/4)'] },
    { id: 'c2', studentId: 's2', status: 'due', amountDue: 400, lessonDates: ['24/10/2026 (Session 4/4)'] },
    { id: 'c3', studentId: 's1', status: 'not_yet', amountDue: 600, lessonDates: ['21/11/2026 (Session 2/4)'] },
  ];
  eq(calculateMonthlyIncomeForecast(due, new Date('2026-12-22')).map(f => [f.monthKey, f.totalAmount]),
    [['2026-09', 600], ['2026-10', 400]], 'forecast by month, not_yet excluded');
}
// 14. Duplicate payment guard: same cycle paid/pending twice counts once; two real cycles both count.
{
  const base: any = { studentId: 's1', groupId: 'g1', status: 'paid', amountDue: 600, amountPaid: 600, bundleSize: 4, lessonIds: ['q1', 'q2', 'q3', 'q4'], dueDate: '2026-09-26' };
  eq(deduplicatePaymentsList([{ ...base, id: 'p1' }, { ...base, id: 'p2' }]).deduplicated.map((p: any) => p.id), ['p1'], 'duplicate paid record removed');
  eq(deduplicatePaymentsList([{ ...base, id: 'p1' }, { ...base, id: 'p2', lessonIds: ['q5', 'q6', 'q7', 'q8'] }]).deduplicated.length, 2, 'two real cycles both kept');
  const L = cyc('q', '09');
  const pend = { ...base, status: 'pending', amountPaid: 0, lessonIds: L.map(l => l.id) };
  eq(amounts(dueOf([stu()], [grp()], L, [{ ...pend, id: 'p1' }, { ...pend, id: 'p2' }])), [['s1', 600]], 'duplicate pending bills once');
  eq(getReportUnpaidContributions([{ ...pend, id: 'p1' }, { ...pend, id: 'p2' }], [stu()], '2026-12-22').map(c => c.amount), [600], 'reports count duplicate once');
}
// 15. Zero price: never a payment notice/reminder, portal shows no amount/button.
{
  const g0 = grp({ monthlyPackagePrice: 0, pricePerSession: 0 });
  const L = cyc('r', '09');
  eq(getDuePaymentReminders([stu()], [g0], L, []).length, 0, 'zero price no reminder');
  const pres = resolvePortalPaymentPresentation({ status: 'pending', amountDue: 0, dueTiming: 'on_completion', cycleDue: true, cycle: { current: 4, total: 4 } });
  eq([pres.showAmountDue, pres.showIPaidButton], [false, false], 'zero price portal no amount/button');
}
// 16. Group price change mid-cycle: pending full record reprices, paid and prorated untouched.
{
  const full: any = { id: 'p1', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 600, amountPaid: 200, bundleSize: 4, lessonIds: ['a', 'b', 'c', 'd'] };
  const paid: any = { ...full, id: 'p2', status: 'paid', amountPaid: 600 };
  const prorated: any = { ...full, id: 'p3', amountDue: 300, amountPaid: 0, bundleSize: 2, lessonIds: ['a', 'b'] };
  const { updatedPayments } = recalculatePendingPaymentsForGroupPriceChange(
    [full, paid, prorated], 'g1', new Set(['s1']), 800, 4);
  eq(updatedPayments.map((p: any) => [p.id, p.amountDue]), [['p1', 800], ['p2', 600], ['p3', 300]], 'price change reprices pending full only');
}

console.log(`realScenarios20261222Money ok (${n} checks)`);
