import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyCycleExemptionToLesson,
  applyLessonPaymentToRecord,
  resolveSavePrevLessonContribution,
} from '../context/AppContext';
import { resolveReportGroupPayTargets } from '../components/ReportsView';
import {
  allocateAdvancePaymentFifo,
  calculateDuePaymentCycles,
} from '../utils/paymentUtils';
import { executeTeacherCommand } from '../services/teacherCommandExecutors';

// Review 2026-12-16 money stream: problems 1, 2, 4, 5, 6, 17, 18.
// Run: npx tsx src/tests/review12Money.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
const check = (name: string, fn: () => void | Promise<void>) => Promise.resolve()
  .then(fn)
  .then(() => { passed += 1; console.log(`  ✓ ${name}`); });

// ------------------------------------------------------------------ P1
await check('P1: first offline save swaps the concurrent share, never doubles 400 -> 800', () => {
  // Record created by the modal's updateLessonPaymentStatus write after
  // the save started, already holding the 400 share; pre-save entry
  // absent so prev reads 0.
  const prev = resolveSavePrevLessonContribution(0, false, 400, 400);
  assert.equal(prev, 400);
  assert.equal(applyLessonPaymentToRecord(400, prev, 400), 400);
  // Cycle record updated concurrently (other lessons 1200 + this 400).
  assert.equal(applyLessonPaymentToRecord(1600, resolveSavePrevLessonContribution(0, false, 400, 1600), 400), 1600);
  // Record already contained the lesson at save start, entry pending:
  // paying now still adds.
  assert.equal(applyLessonPaymentToRecord(0, resolveSavePrevLessonContribution(0, true, 400, 0), 400), 400);
  // Concurrent writer left a 0-amount pending record: share still added.
  assert.equal(applyLessonPaymentToRecord(0, resolveSavePrevLessonContribution(0, false, 400, 0), 400), 400);
  // Known previous share wins unchanged (plain re-save is a no-op).
  assert.equal(resolveSavePrevLessonContribution(400, true, 400, 400), 400);
});

await check('P1: save wiring snapshots records at save start and resolves in both branches', () => {
  const src = read('src/context/AppContext.tsx');
  assert.ok(src.includes('paymentRecordIdsContainingLessonAtSaveStart'), 'save-start snapshot');
  assert.equal(src.split('resolveSavePrevLessonContribution(').length - 1, 2,
    'open-cycle branch + already-billed branch both resolve through the helper');
  assert.ok(src.includes('computeProratedFirstCycleAmountDue(\n                    bundlePrice, bundleSize, virtualOffset,'),
    'concurrent single-lesson record due healed to the cycle price');
});

// ------------------------------------------------------------------ P2
await check('P2: Reports pay targets skip absent/pre-join/exempt/paid, top up partial only', () => {
  const lesson: any = {
    id: 'l1', groupId: 'g1', date: '2026-12-04', amountDue: 400,
    report: { studentAttendance: { absent1: 'absent' } },
    studentPayments: {
      partial1: { paymentStatus: 'partial', amountPaid: 150, amountDue: 400 },
      paid1: { paymentStatus: 'paid', amountPaid: 400, amountDue: 400 },
      exempt1: { paymentStatus: 'exempted', amountPaid: 0, amountDue: 0 },
    },
  };
  const students: any[] = [
    { id: 'present1', groupId: 'g1' },
    { id: 'absent1', groupId: 'g1' },
    { id: 'prejoin1', groupId: 'g1', joinedDate: '2026-12-10' },
    { id: 'partial1', groupId: 'g1' },
    { id: 'paid1', groupId: 'g1' },
    { id: 'exempt1', groupId: 'g1' },
  ];
  const targets = resolveReportGroupPayTargets(lesson, students, 400);
  assert.deepEqual(targets, [
    { studentId: 'present1', amount: 400, remaining: 400 },
    { studentId: 'partial1', amount: 400, remaining: 250 },
  ]);
  const src = read('src/components/ReportsView.tsx');
  assert.ok(src.includes('resolveReportGroupPayTargets(lesson, groupStudents, due,'), 'handler uses the resolver');
  assert.ok(!src.includes('groupStudentIds.forEach'), 'no more bill-every-member loop');
  const app = read('src/context/AppContext.tsx');
  assert.ok(app.includes("prevStudentPayEntry?.paymentStatus === 'partial'"),
    'updateLessonPaymentStatus swaps a partial share instead of adding the full fee atop it');
});

// ------------------------------------------------------------- P4 + P17
function makeExecutorCtx(over: { lessons?: any[]; payments?: any[] } = {}) {
  const lessons: any[] = over.lessons ?? [{
    id: 'l1', groupId: 'g1', groupName: 'Gruppe', date: '2026-12-04', status: 'completed',
    paymentStatus: 'paid', amountDue: 400, amountPaid: 400,
    studentPayments: { s1: { studentId: 's1', studentName: 'Ali', paymentStatus: 'paid', amountPaid: 400, amountDue: 400 } },
    report: { studentPayments: { s1: { status: 'paid', amount: 400 } } },
  }];
  let payments: any[] = over.payments ?? [{
    id: 'p1', studentId: 's1', studentName: 'Ali', groupId: 'g1', amountDue: 1600,
    amountPaid: 1600, status: 'paid', paidDate: '2026-11-30', lessonIds: ['l1'], lessonDates: ['2026-12-04'],
  }];
  const financeTxs: any[] = [{ id: 'tx1', type: 'income', amount: 1600, relatedPaymentId: 'p1' }];
  const ctx: any = {
    students: [{ id: 's1', name: 'Ali', groupId: 'g1', status: 'active' }],
    groups: [{ id: 'g1', name: 'Gruppe' }],
    lessons,
    payments,
    updateLesson: (id: string, updates: any) => {
      const l = lessons.find((x) => x.id === id);
      if (l) Object.assign(l, updates);
    },
    updateFullPaymentsStorage: async (updater: (all: any[]) => any[]) => {
      payments = updater(payments.map((p) => ({ ...p })));
      return payments.map((p) => ({ ...p }));
    },
    app: {
      financeTransactions: financeTxs,
      financeAccounts: [{ id: 'acc_main_cash' }],
      addFinanceTransaction: (data: any) => { financeTxs.push({ ...data, id: 'tx_new' }); return data; },
      updateFinanceTransaction: (id: string, updates: any) => {
        const tx = financeTxs.find((t) => t.id === id);
        if (tx) Object.assign(tx, updates);
      },
      deleteFinanceTransaction: (id: string) => {
        const tx = financeTxs.find((t) => t.id === id);
        if (tx) tx.deleted = true;
      },
    },
  };
  return { ctx, lessons, payments: () => payments, financeTxs };
}
const cmd = (type: string, payload: any): any => ({
  id: `cmd_${type}`, type, payload, status: 'pending',
  createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86400000).toISOString(),
  createdBy: 'mcp', ownerUid: 'teacher1',
});

await check('P4: MCP delete clears the lesson paid mark so the debt reappears', async () => {
  const { ctx, lessons, payments } = makeExecutorCtx();
  const res = await executeTeacherCommand(cmd('delete_payment_record', { recordId: 'p1' }), ctx);
  assert.equal(res.ok, true, res.message);
  assert.equal(payments().find((p) => p.id === 'p1')!.deleted, true);
  assert.equal(lessons[0].studentPayments.s1.paymentStatus, 'pending');
  assert.equal(lessons[0].studentPayments.s1.amountPaid, 0);
  assert.equal(lessons[0].paymentStatus, 'pending');
  assert.equal(lessons[0].amountPaid, 0);
});

await check('P4: MCP zeroing a record clears the lesson paid mark too', async () => {
  const { ctx, lessons, payments } = makeExecutorCtx();
  const res = await executeTeacherCommand(cmd('update_payment_record', { recordId: 'p1', amount: 0 }), ctx);
  assert.equal(res.ok, true, res.message);
  assert.equal(payments().find((p) => p.id === 'p1')!.status, 'pending');
  assert.equal(lessons[0].studentPayments.s1.paymentStatus, 'pending');
  assert.equal(lessons[0].paymentStatus, 'pending');
  assert.ok(res.message.includes('غير مدفوعة'), 'message says lessons are unpaid now');
});

await check('P17: MCP edit nets the discount in remaining, status and message', async () => {
  const record = {
    id: 'p1', studentId: 's1', studentName: 'Ali', groupId: 'g1', amountDue: 1600,
    amountPaid: 1600, discountAmount: 400, status: 'paid', paidDate: '2026-11-30',
    lessonIds: ['l1'], lessonDates: ['2026-12-04'],
  };
  const settled = makeExecutorCtx({ payments: [{ ...record }] });
  const res1 = await executeTeacherCommand(cmd('update_payment_record', { recordId: 'p1', amount: 1200 }), settled.ctx);
  assert.equal(res1.ok, true, res1.message);
  const saved1 = settled.payments().find((p) => p.id === 'p1')!;
  assert.equal(saved1.status, 'paid', '1200 + 400 discount settles 1600');
  assert.equal(saved1.remainingBalance, 0);
  assert.ok(!res1.message.includes('جزئيًا'), 'message does not claim partial');

  const partial = makeExecutorCtx({ payments: [{ ...record }] });
  const res2 = await executeTeacherCommand(cmd('update_payment_record', { recordId: 'p1', amount: 800 }), partial.ctx);
  assert.equal(res2.ok, true, res2.message);
  const saved2 = partial.payments().find((p) => p.id === 'p1')!;
  assert.equal(saved2.status, 'partial');
  assert.equal(saved2.remainingBalance, 400, '1600 - 800 - 400 discount');
  assert.ok(res2.message.includes('المتبقي 400'), 'message names the net remaining');
});

// ------------------------------------------------------------------ P5
await check('P5: cancelling never deletes/shrinks/unlinks an exemption record; exempted status survives', () => {
  const src = read('src/context/AppContext.tsx');
  const cancelStart = src.indexOf('const cancelLesson = useCallback');
  const cancelEnd = src.indexOf('const generateGroupScheduleLessons', cancelStart);
  const cancel = src.slice(cancelStart, cancelEnd);
  assert.ok(cancel.includes("if (p.paymentType === 'exemption' || p.status === 'exempted') {\n          return;\n        }"),
    'exemption records get no reversal plan at all');
  assert.ok(cancel.includes("wasExempted ? 'exempted' : 'pending'"),
    'lesson paymentStatus stays exempted through the cancel');
  assert.ok(cancel.includes("plan.advanceOnly"), 'advance unlink behaviour unchanged');
});

// ------------------------------------------------------------------ P6
const groupPriced: any = {
  id: 'g1', name: 'Gruppe', grade: 'Grade 10', type: 'online',
  sessionCount: 4, startingSessionNumber: 1, paymentCycle: 'monthly',
  paymentModel: 'package', monthlyPackagePrice: 1600,
  scheduleDays: ['Monday'], scheduleTime: '17:00',
};
const groupNoPrice: any = { ...groupPriced, monthlyPackagePrice: 0 };
const student: any = { id: 'st_1', name: 'Ahmed', groupId: 'g1', status: 'active', bundleSize: 4 };
const lesson = (id: string, date: string, sessionNumber: number): any => ({
  id, date, time: '17:00', groupId: 'g1', groupName: 'Gruppe', title: 'Gruppe Lektion',
  type: 'online', status: 'completed', sessionNumber, totalSessionsInPackage: 4,
  paymentStatus: 'pending',
});
const lessons8 = [
  lesson('l1', '2026-11-02', 1), lesson('l2', '2026-11-09', 2),
  lesson('l3', '2026-11-16', 3), lesson('l4', '2026-11-23', 4),
  lesson('l5', '2026-11-30', 1), lesson('l6', '2026-12-07', 2),
  lesson('l7', '2026-12-14', 3), lesson('l8', '2026-12-15', 4), // past: review15 #1 future-completed lessons do not bill
];

await check('P6: advance taken with no price survives as cash credit and nets off once priced', () => {
  const res = allocateAdvancePaymentFifo(
    { studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Gruppe', numberOfLessons: 4, amount: 1000, todayStr: '2026-11-01', paymentId: 'adv_np' },
    [], [student], [groupNoPrice], [],
  );
  assert.equal(res.updatedPayments.some((p) => p.paymentType === 'advance_payment'), false,
    'no bundleSize:0 advance record is minted');
  const credit = res.updatedPayments.find((p) => p.id === 'adv_np_rem')!;
  assert.ok(credit, 'future-cycle cash credit record exists');
  assert.equal(credit.status, 'pending');
  assert.equal(credit.amountPaid, 1000);
  assert.equal(credit.advanceAmount, 1000);
  assert.equal(credit.amountDue, 0, 'no price invented');

  // Price set later (1600/cycle): the 1000 nets off the first cycle.
  const cycles = calculateDuePaymentCycles([student], [groupPriced], lessons8.slice(0, 4), res.updatedPayments);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].amountDue, 600);
  assert.equal(cycles[0].existingPaymentRecordId, 'adv_np_rem');
});

await check('P6: no-price credit larger than one cycle carries the over-cover forward', () => {
  const res = allocateAdvancePaymentFifo(
    { studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Gruppe', numberOfLessons: 8, amount: 2000, todayStr: '2026-11-01', paymentId: 'adv_np2' },
    [], [student], [groupNoPrice], [],
  );
  const cycles = calculateDuePaymentCycles([student], [groupPriced], lessons8, res.updatedPayments);
  assert.equal(cycles.length, 1, 'first cycle fully covered, only the second surfaces');
  assert.equal(cycles[0].amountDue, 1200, '1600 - 400 carried over-cover');
  assert.deepEqual(cycles[0].lessonIds, ['l5', 'l6', 'l7', 'l8']);
});

await check('P6 heal: a pre-existing bundleSize:0 advance discounts lessons once priced', () => {
  const stranded: any = {
    id: 'adv_old', studentId: 'st_1', groupId: 'g1', status: 'paid',
    paymentType: 'advance_payment', bundleSize: 0, amountDue: 800, amountPaid: 800,
    advanceAmount: 800, paidDate: '2026-11-01', createdAt: '2026-11-01', lessonIds: [],
  };
  const cycles = calculateDuePaymentCycles([student], [groupPriced], lessons8.slice(0, 6), [stranded]);
  assert.equal(cycles.length, 1);
  // FIX165-C settled-slot model: waived l1-l2 keep cycle slots, so
  // cycle 1 (l1-l4) owes its unsettled half 800 now; l5-l6 wait for
  // their own cycle to complete.
  assert.equal(cycles[0].amountDue, 800);
  assert.deepEqual(cycles[0].lessonIds, ['l3', 'l4'],
    '800 at 400/lesson waives the first two lessons');
});

// ----------------------------------------------------------------- P18
await check('P18: cycle exemption clears status/amount in both entry shapes', () => {
  const groupLesson: any = {
    id: 'l1', groupId: 'g1', paymentStatus: 'paid', amountPaid: 800,
    studentPayments: {
      s1: { paymentStatus: 'paid', amountPaid: 400, amountDue: 400 },
      s2: { paymentStatus: 'paid', amountPaid: 400, amountDue: 400 },
    },
    report: {
      paymentStatus: 'paid', amountPaid: 800,
      studentPayments: {
        s1: { status: 'paid', amount: 400 },
        s2: { status: 'paid', amount: 400 },
      },
    },
  };
  const out: any = applyCycleExemptionToLesson(groupLesson, 's1', ['s1', 's2']);
  assert.equal(out.studentPayments.s1.paymentStatus, 'exempted');
  assert.equal(out.studentPayments.s1.status, 'exempted');
  assert.equal(out.studentPayments.s1.amountPaid, 0);
  assert.equal(out.studentPayments.s1.amount, 0);
  assert.equal(out.report.studentPayments.s1.status, 'exempted');
  assert.equal(out.report.studentPayments.s1.amount, 0);
  assert.equal(out.report.amountPaid, 400, 'only the other student\'s money remains');
  assert.equal(out.studentPayments.s2.amountPaid, 400, 'other student untouched');

  const solo: any = {
    id: 'l2', paymentStatus: 'paid', amountDue: 400, amountPaid: 400,
    studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 400, amountDue: 400 } },
    report: { paymentStatus: 'paid', amountPaid: 400, studentPayments: { s1: { status: 'paid', amount: 400 } } },
  };
  const soloOut: any = applyCycleExemptionToLesson(solo, 's1', ['s1']);
  assert.equal(soloOut.paymentStatus, 'exempted');
  assert.equal(soloOut.report.paymentStatus, 'exempted');
  assert.equal(soloOut.report.studentPayments.s1.status, 'exempted');
  assert.equal(soloOut.report.studentPayments.s1.amount, 0);
  assert.equal(soloOut.report.amountPaid, 0);
});

console.log(`\nreview12Money: ${passed} checks passed`);
