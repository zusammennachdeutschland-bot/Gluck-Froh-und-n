import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateDuePaymentCycles,
  linkPaidLessonsToAdvanceCredit,
  getStudentAdvanceLessonCredits
} from '../utils/paymentUtils';
import { isManualFinanceTransaction } from '../components/finance/FinanceTransactions';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';
import {
  storage,
  __setSimulatePrimaryDbForTests,
  __setStorageFailureHookForTests
} from '../services/storageService';

// Third-pass finance fixes W2 (2026-12-07): N2, N3, N11, N12, N13, N14,
// N28, N29, N30, N31, N32, N33, N34. N15 is BLOCKED (no live finance
// account read exists — see the task report) and has no code change.
// Behavioural checks where the logic is pure; source-wiring checks for the
// AppContext / component fixes that need the React provider.
// Run with:
//   ./node_modules/.bin/tsx src/tests/thirdPassFinanceW2.test.ts

console.log('--- Running Third-Pass Finance W2 Tests (2026-12-07) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const pricedGroup: any = { id: 'g1', name: 'Group 1', sessionCount: 4, monthlyPackagePrice: 1600 };
const student: any = { id: 'st_1', name: 'Ahmed', groupId: 'g1' };

const lesson = (id: string, date: string, sessionNumber: number, extra: any = {}): any => ({
  id,
  date,
  time: '17:00',
  groupId: 'g1',
  groupName: 'Group 1',
  title: 'Group 1 Lektion',
  status: 'completed',
  sessionNumber,
  totalSessionsInPackage: 4,
  ...extra
});

const paidEntryLesson = (id: string, date: string, sessionNumber: number): any =>
  lesson(id, date, sessionNumber, {
    studentPayments: {
      st_1: { studentId: 'st_1', studentName: 'Ahmed', paymentStatus: 'paid', amountPaid: 100, amountDue: 100 }
    }
  });

// ------------------------------------------------------------------- N2
check('N2: partial record (400/1600) whose lessons carry legacy paid entries still lists the 1200 remainder as due', () => {
  const lessons = [
    paidEntryLesson('l1', '2026-11-02', 1),
    paidEntryLesson('l2', '2026-11-04', 2),
    paidEntryLesson('l3', '2026-11-06', 3),
    paidEntryLesson('l4', '2026-11-08', 4)
  ];
  const partial: any = {
    id: 'pay_1', studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Group 1',
    status: 'partial', amountDue: 1600, amountPaid: 400, remainingBalance: 1200,
    dueDate: '2026-11-08', createdAt: '2026-11-08', lessonIds: ['l1', 'l2', 'l3', 'l4'], lessonDates: []
  };
  const cycles = calculateDuePaymentCycles([student], [pricedGroup], lessons, [partial]);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].amountDue, 1200);
  assert.equal(cycles[0].existingPaymentRecordId, 'pay_1');
});

check('N2: fully-paid record with paid lesson entries produces no due cycle', () => {
  const lessons = [
    paidEntryLesson('l1', '2026-11-02', 1),
    paidEntryLesson('l2', '2026-11-04', 2),
    paidEntryLesson('l3', '2026-11-06', 3),
    paidEntryLesson('l4', '2026-11-08', 4)
  ];
  const paid: any = {
    id: 'pay_1', studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Group 1',
    status: 'paid', amountDue: 1600, amountPaid: 1600, remainingBalance: 0,
    dueDate: '2026-11-08', createdAt: '2026-11-08', lessonIds: ['l1', 'l2', 'l3', 'l4'], lessonDates: []
  };
  const cycles = calculateDuePaymentCycles([student], [pricedGroup], lessons, [paid]);
  assert.equal(cycles.length, 0);
});

check('N2 wiring: markCyclePaymentPaid accumulates lesson entries and gates paid on full settlement', () => {
  const appContext = read('src/context/domains/finance.ts');
  // P14 (fifth-pass 2026-12-07): the accumulator now credits the larger
  // of the entry vs the record's prior-paid share (a recordPayment
  // instalment wrote no entry) and adds only this call's new money.
  assert.ok(appContext.includes('const cumulativePaid = round2(Math.max(prevEntryPaid, priorShare) + perLessonFee)'), 'lesson entry accumulates (P14: prior-share fallback, new money only)');
  assert.ok(appContext.includes("const entryStatus: PaymentStatus = recordFullySettled"), 'entry paid only when fully settled');
  assert.ok(appContext.includes("paymentStatus: recordFullySettled ? 'paid' : (data.amountPaid > 0 ? 'partial' : s.paymentStatus)"), 'student flips to partial, not paid');
  assert.ok(read('src/utils/paymentUtils.ts').includes('studentPaidByRecordLessons'), 'record-only paid set exists');
});

// ------------------------------------------------------------------- N3
check('N3 wiring: quick toggle books only the remainder, skipping the tx when it is 0', () => {
  const appContext = read('src/context/domains/finance.ts');
  assert.ok(appContext.includes('const remainder = computePaymentRemainingBalance(p.amountDue, p.amountPaid, p.discountAmount)'), 'remainder computed');
  assert.ok(appContext.includes('if (remainder > 0) {'), 'tx skipped when remainder is 0');
  assert.ok(appContext.includes('amountPaid: round2((p.amountPaid || 0) + remainder)'), 'amountPaid accumulates the remainder');
  assert.ok(!appContext.includes("amount: p.amountDue,\n              accountId: p.financeAccountId || targetAccountId,\n              categoryId: 'cat_student_fees',\n              date: today,\n              note: `سداد اشتراك (1-كليك)"), 'full-amountDue booking gone');
});

// ------------------------------------------------------------------ N11
check('N11: linking paid lessons onto the advance record consumes the credit once, never twice', () => {
  const advance: any = {
    id: 'adv_1', studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Group 1',
    status: 'paid', paymentType: 'advance_payment', bundleSize: 4, amountDue: 1600, amountPaid: 1600,
    paidDate: '2026-11-10', createdAt: '2026-11-10', lessonIds: []
  };
  const lessons = [
    lesson('l1', '2026-11-12', 1), lesson('l2', '2026-11-15', 2),
    lesson('l3', '2026-11-18', 3), lesson('l4', '2026-11-22', 4)
  ];
  const once = linkPaidLessonsToAdvanceCredit([advance], 'st_1', ['l1', 'l2'], lessons);
  assert.deepEqual(once[0].lessonIds, ['l1', 'l2']);
  const twice = linkPaidLessonsToAdvanceCredit(once, 'st_1', ['l1', 'l2', 'l3'], lessons);
  assert.deepEqual(twice[0].lessonIds, ['l1', 'l2', 'l3']);
});

check('N11: lessons completed before the advance purchase are never linked onto it', () => {
  const advance: any = {
    id: 'adv_1', studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Group 1',
    status: 'paid', paymentType: 'advance_payment', bundleSize: 4, amountDue: 1600, amountPaid: 1600,
    paidDate: '2026-11-10', createdAt: '2026-11-10', lessonIds: []
  };
  const lessons = [lesson('l0', '2026-11-01', 1)];
  const out = linkPaidLessonsToAdvanceCredit([advance], 'st_1', ['l0'], lessons);
  assert.deepEqual(out[0].lessonIds, []);
});

check('N11: waived lessons paid elsewhere do not re-apply the credit to the next lessons (legacy, unlinked)', () => {
  const lessons = [
    lesson('l1', '2026-11-12', 1), lesson('l2', '2026-11-15', 2),
    lesson('l3', '2026-11-18', 3), lesson('l4', '2026-11-22', 4),
    lesson('l5', '2026-11-25', 5), lesson('l6', '2026-11-28', 6),
    lesson('l7', '2026-12-01', 7), lesson('l8', '2026-12-04', 8)
  ];
  const advance: any = {
    id: 'adv_1', studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Group 1',
    status: 'paid', paymentType: 'advance_payment', bundleSize: 4, amountDue: 1600, amountPaid: 1600,
    paidDate: '2026-11-10', createdAt: '2026-11-10', lessonIds: []
  };
  // l1–l4 paid through a cycle record created AFTER the advance was bought.
  const paidCycle: any = {
    id: 'pay_c1', studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Group 1',
    status: 'paid', amountDue: 1600, amountPaid: 1600, remainingBalance: 0,
    dueDate: '2026-11-22', createdAt: '2026-11-20', lessonIds: ['l1', 'l2', 'l3', 'l4'], lessonDates: []
  };
  const cycles = calculateDuePaymentCycles([student], [pricedGroup], lessons, [advance, paidCycle]);
  assert.equal(cycles.length, 1, 'l5–l8 are billable — the credit was consumed by l1–l4');
  assert.deepEqual(cycles[0].lessonIds, ['l5', 'l6', 'l7', 'l8']);
  assert.equal(cycles[0].amountDue, 1600);
});

check('N11: a record created BEFORE the advance does not consume the credit', () => {
  const lessons = [
    lesson('l1', '2026-11-12', 1), lesson('l2', '2026-11-15', 2),
    lesson('l3', '2026-11-18', 3), lesson('l4', '2026-11-22', 4),
    lesson('l5', '2026-11-25', 5), lesson('l6', '2026-11-28', 6),
    lesson('l7', '2026-12-01', 7), lesson('l8', '2026-12-04', 8)
  ];
  const advance: any = {
    id: 'adv_1', studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Group 1',
    status: 'paid', paymentType: 'advance_payment', bundleSize: 4, amountDue: 1600, amountPaid: 1600,
    paidDate: '2026-11-10', createdAt: '2026-11-10', lessonIds: []
  };
  // Same lessons, but the paying record predates the advance (pre-billed).
  const paidCycle: any = {
    id: 'pay_c1', studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Group 1',
    status: 'paid', amountDue: 1600, amountPaid: 1600, remainingBalance: 0,
    dueDate: '2026-11-22', createdAt: '2026-11-05', lessonIds: ['l1', 'l2', 'l3', 'l4'], lessonDates: []
  };
  const cycles = calculateDuePaymentCycles([student], [pricedGroup], lessons, [advance, paidCycle]);
  assert.equal(cycles.length, 0, 'credit still waives l5–l8 — it was never spent on l1–l4');
});

check('N11: linked advance lessons count as used credit', () => {
  const advance: any = {
    id: 'adv_1', studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Group 1',
    status: 'paid', paymentType: 'advance_payment', bundleSize: 4, amountDue: 1600, amountPaid: 1600,
    paidDate: '2026-11-10', createdAt: '2026-11-10', lessonIds: ['l1', 'l2']
  };
  const credits = getStudentAdvanceLessonCredits('st_1', [advance], []);
  assert.equal(credits.totalAdvanceLessons, 4);
  assert.equal(credits.usedLessons, 2);
  assert.equal(credits.remainingAdvanceLessons, 2);
});

check('N11 wiring: cycle/record payments link settled lessons onto advance records', () => {
  const appContext = read('src/context/domains/finance.ts');
  assert.ok(appContext.includes('linkPaidLessonsToAdvanceCredit(next, data.studentId, data.lessonIds'), 'markCyclePaymentPaid links');
  assert.ok(appContext.includes('linkPaidLessonsToAdvanceCredit(mapped, linkStudentId, coveredLessonIds'), 'recordPayment links');
});

// ------------------------------------------------------------------ N12
check('N12 wiring: a duplicate pending record settles only when the cycle is fully settled', () => {
  const appContext = read('src/context/domains/finance.ts');
  assert.ok(appContext.includes("if (recordFullySettled && (p.amountDue ?? 0) > 0 && shouldSettlePendingCycleRecord"), 'duplicate settle gated on full settlement');
});

// ------------------------------------------------------------------ N13
check('N13 wiring: lastCompoundedDate advances only when a day was actually processed', () => {
  const view = read('src/components/finance/FinanceView.tsx');
  assert.ok(view.includes('if (processedThrough) {'), 'marker gated on processedThrough');
  assert.ok(!view.includes('processedThrough ? formatLocalDate(processedThrough) : todayStr'), 'today fallback gone');
});

// ------------------------------------------------------------------ N14
check('N14 wiring: quick-toggle un-pay reverses ALL linked income, not just the first tx', () => {
  const appContext = read('src/context/domains/finance.ts');
  assert.ok(appContext.includes('reverseRecordIncomeTransactions(pendingReversal.paymentId, pendingReversal.amount)'), 'full reversal on un-pay');
  assert.ok(!appContext.includes("const existingTx = ctx.financeTransactions.find(tx => tx.relatedPaymentId === paymentId"), 'single-find void gone');
});

// ------------------------------------------------------------------ N28
check('N28 wiring: markCyclePaymentNotYet resolves an existing open record before minting', () => {
  const appContext = read('src/context/domains/finance.ts');
  assert.ok(appContext.includes('let resolvedExistingId = data.existingPaymentRecordId;'), 'id resolution first');
  assert.ok(appContext.includes('if (p.id !== resolvedExistingId || p.deleted'), 'in-place update by resolved id');
});

// ------------------------------------------------------------------ N29
check('N29 wiring: exemption falls back to a lesson-id lookup and clears report/studentPayments state', () => {
  const appContext = read('src/context/domains/finance.ts');
  assert.ok(appContext.includes('const exemptSources = (ctx.fullPaymentsRef.current && ctx.fullPaymentsRef.current.length > 0) ? ctx.fullPaymentsRef.current : ctx.payments;'), 'lesson-id lookup source');
  // clearStudentEntry is a pure helper in the financeMath domain module.
  assert.ok(read('src/context/domains/financeMath.ts').includes('const clearStudentEntry = (entries: Record<string, any> | undefined)'), 'per-student state cleared');
  assert.ok(appContext.includes('const resolvedExemptId = exemptTarget?.id;'), 'record resolved by lookup');
});

// ------------------------------------------------------------------ N30
check('N30: installment and recurring transactions are system, manual ones stay manual', () => {
  const base: any = { id: 'tx1', type: 'expense', amount: 100, accountId: 'acc_main_cash', date: '2026-12-07' };
  assert.equal(isManualFinanceTransaction({ ...base, relatedInstallmentId: 'inst_1' }), false);
  assert.equal(isManualFinanceTransaction({ ...base, relatedRecurringId: 'rec_1' }), false);
  assert.equal(isManualFinanceTransaction({ ...base, relatedPaymentId: 'pay_1' }), false);
  assert.equal(isManualFinanceTransaction({ ...base, note: 'Recurring Contribution' }), false);
  assert.equal(isManualFinanceTransaction({ ...base, note: 'Groceries' }), true);
  assert.equal(isManualFinanceTransaction({ ...base, note: 'Rent - قسط رقم 2' }), true, 'legacy note-only txs stay manual (no marker to trust)');
});

check('N30 wiring: installment/recurring payments stamp the real marker field at creation', () => {
  assert.ok(read('src/components/finance/FinanceInstallments.tsx').includes('relatedInstallmentId: freshest.id'), 'installment marker');
  assert.ok(read('src/components/finance/FinanceRecurring.tsx').includes('relatedRecurringId: rec.id'), 'recurring marker');
});

// ------------------------------------------------------------------ N31
check('N31 wiring: Finance income is minted only after the payment write resolves', () => {
  const appContext = read('src/context/domains/finance.ts');
  assert.ok(appContext.includes('let pendingIncomeTx: { amount: number; accountId: string; note: string; relatedStudentId: string; relatedPaymentId: string } | null = null;'), 'income staged, not minted in the updater');
  assert.ok(appContext.includes('if (pendingIncomeTx) {'), 'income minted in the write .then');
  assert.ok(appContext.includes('paymentsPromise.then(() => {'), 'payment write awaited');
});

// ------------------------------------------------------------------ N32
check('N32: 4-months-overdue monthly bill skips 3 periods and settles the most recent one', () => {
  const res = computeRecurringCatchUp('2026-01-01', '2026-04-15', 'monthly', 500);
  assert.equal(res.nextDueDate, '2026-05-01');
  assert.deepEqual(res.skippedPeriods, [
    { dueDate: '2026-01-01', amount: 500 },
    { dueDate: '2026-02-01', amount: 500 },
    { dueDate: '2026-03-01', amount: 500 }
  ]);
});

check('N32: monthly step clamps Jan 31 to Feb 28, and a current bill skips nothing', () => {
  const res = computeRecurringCatchUp('2026-01-31', '2026-03-15', 'monthly', 500);
  assert.equal(res.nextDueDate, '2026-03-31');
  assert.deepEqual(res.skippedPeriods, [{ dueDate: '2026-01-31', amount: 500 }]);
  // S8-61 (eighth review): paying a not-yet-due bill early settles
  // that period and advances one period (was pinned unchanged).
  const current = computeRecurringCatchUp('2026-04-20', '2026-04-15', 'monthly', 500);
  assert.equal(current.nextDueDate, '2026-05-20');
  assert.deepEqual(current.skippedPeriods, []);
});

check('N32 wiring: skipped periods are stored on the bill and shown on its card', () => {
  const rec = read('src/components/finance/FinanceRecurring.tsx');
  assert.ok(rec.includes('skippedPeriods: [...(freshest.skippedPeriods || []), ...skippedPeriods]'), 'skipped periods accumulated on the record');
  assert.ok(read('src/types/index.ts').includes('skippedPeriods?: { dueDate: string; amount: number }[]'), 'type carries skipped periods');
});

// ------------------------------------------------------------------ N33
check('N33 wiring: modal defaults to the default cash account and refuses self-transfers', () => {
  const modal = read('src/components/finance/modals/AddFinanceTransactionModal.tsx');
  assert.ok(modal.includes('resolveFinanceAccountId(undefined, activeAccounts)'), 'default via resolveFinanceAccountId');
  assert.ok(modal.includes("if (type === 'transfer' && accountId === toAccountId) return;"), 'self-transfer refused in save');
  assert.ok(!modal.includes('activeAccounts[0]?.id'), 'first-account default gone');
});

// ------------------------------------------------------------------ N34
const memoryLocalStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memoryLocalStorage.has(k) ? memoryLocalStorage.get(k)! : null),
  setItem: (k: string, v: string) => { memoryLocalStorage.set(k, String(v)); },
  removeItem: (k: string) => { memoryLocalStorage.delete(k); },
  clear: () => { memoryLocalStorage.clear(); },
  key: (i: number) => Array.from(memoryLocalStorage.keys())[i] ?? null,
  get length() { return memoryLocalStorage.size; }
};
(globalThis as any).window = globalThis;

__setSimulatePrimaryDbForTests(true);

async function runStorageChecks() {
  // N34: a failed debounced write must not leave a phantom value in memory.
  __setStorageFailureHookForTests((op) => {
    if (op === 'set') throw new Error('simulated disk failure');
  });
  const p = storage.setItem('n34_k1', { a: 1 });
  await assert.rejects(p, /simulated disk failure/);
  assert.equal(await storage.getItem('n34_k1'), null, 'N34: failed write reads back null, not the phantom value');
  process.stdout.write('✓ N34: failed debounced write leaves no phantom value in memory\n');

  // N34: same rollback on the immediate-write path.
  const p2 = storage.setItem('gluck_cloud_pending_remote_queue_v2_n34', { q: 1 });
  await assert.rejects(p2, /simulated disk failure/);
  assert.equal(await storage.getItem('gluck_cloud_pending_remote_queue_v2_n34'), null, 'N34: failed immediate write reads back null');
  process.stdout.write('✓ N34: failed immediate write leaves no phantom value in memory\n');

  __setStorageFailureHookForTests(null);
  __setSimulatePrimaryDbForTests(false);
}

await runStorageChecks();

console.log('All third-pass finance W2 checks passed.');
