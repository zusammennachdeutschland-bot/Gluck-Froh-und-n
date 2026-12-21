import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyAbsentLessonPaymentReversal,
  computePaymentRemainingBalance,
  resolveCycleIncomeTxAmount,
  scaleDiscountAfterLessonRemoval,
} from '../context/AppContext';
import {
  expandPaidLessonIdsToCycles,
  isPaymentRecordDueBy,
} from '../utils/paymentUtils';
import {
  isCrossCurrencyTransfer,
  monthlyCommitmentForInstallment,
  sumAccountBalancesByCurrency,
  transactionCurrency,
} from '../services/financeService';
import {
  createMemoryDetectionStore,
  recordTransferAllocation,
  remainingTransferAllocations,
} from '../services/autoPaymentDetectionService';

// Review 2026-12-16 (68-problem batch) stream A: items 2,3,4,5,6,21,22,23,24,25,26.
// Run: npx tsx src/tests/review14Money.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
const check = (name: string, fn: () => void | Promise<void>) => Promise.resolve()
  .then(fn)
  .then(() => { passed += 1; console.log(`  ✓ ${name}`); });

// ------------------------------------------------------------------ #2
await check('#2: advance remainder 200 + settle 1400 books income 1600, not 1400', () => {
  // Remainder record pending, its 200 advance income tx is linked.
  assert.equal(resolveCycleIncomeTxAmount({
    linkedIncomeTotal: 200, prevRecordStatus: 'pending', prevAmountPaid: 200, newCash: 1400,
  }), 1600);
  // Mixed advance tx (1200 debt + 200 remainder) linked: nothing erased.
  assert.equal(resolveCycleIncomeTxAmount({
    linkedIncomeTotal: 1400, prevRecordStatus: 'pending', prevAmountPaid: 200, newCash: 1400,
  }), 2800);
  // Partial instalments consolidate: 800 booked + 800 new = 1600.
  assert.equal(resolveCycleIncomeTxAmount({
    linkedIncomeTotal: 800, prevRecordStatus: 'partial', prevAmountPaid: 800, newCash: 800,
  }), 1600);
  // No linked tx, remainder money booked under the advance record:
  // only the new cash books here (no double count).
  assert.equal(resolveCycleIncomeTxAmount({
    linkedIncomeTotal: null, prevRecordStatus: 'pending', prevAmountPaid: 200, newCash: 1400,
  }), 1400);
  // No linked tx, partial instalment unbooked: prior + new.
  assert.equal(resolveCycleIncomeTxAmount({
    linkedIncomeTotal: null, prevRecordStatus: 'partial', prevAmountPaid: 800, newCash: 800,
  }), 1600);
  // No-op re-mark brings no new cash.
  assert.equal(resolveCycleIncomeTxAmount({
    linkedIncomeTotal: 1600, prevRecordStatus: 'paid', prevAmountPaid: 1600, newCash: 0,
  }), 1600);
  const src = read('src/context/AppContext.tsx');
  assert.ok(src.includes('resolveCycleIncomeTxAmount({'), 'settle reconcile uses the helper');
  assert.ok(src.includes('linkedTxs.slice(1).forEach(tx => deleteFinanceTransaction(tx.id))'),
    'H10 consolidation kept');
});

// ------------------------------------------------------------------ #3
const group: any = {
  id: 'g1', name: 'Gruppe', grade: 'Grade 10', type: 'online',
  sessionCount: 4, startingSessionNumber: 1,
  paymentCycle: 'monthly', paymentModel: 'package',
  monthlyPackagePrice: 1600, scheduleDays: ['Monday'], scheduleTime: '17:00',
};
const student: any = { id: 'st_1', name: 'Ahmed', groupId: 'g1', status: 'active', bundleSize: 4 };
const lesson = (id: string, date: string, sessionNumber: number, over: any = {}): any => ({
  id, date, time: '17:00', groupId: 'g1', groupName: 'Gruppe',
  title: 'Gruppe Lektion', type: 'online', status: 'completed',
  sessionNumber, totalSessionsInPackage: 4, paymentStatus: 'pending',
  ...over,
});

await check('#3: replacement lesson after a paid-cycle cancel stays billable', () => {
  // L3 cancelled (share reversed, record shrunk to bundleSize 3 listing
  // L1/L2/L4); replacement L3b takes number 3.
  const lessons = [
    lesson('l1', '2026-11-02', 1), lesson('l2', '2026-11-09', 2),
    lesson('l3', '2026-11-16', 3, { status: 'cancelled' }),
    lesson('l3b', '2026-11-18', 3), lesson('l4', '2026-11-23', 4),
  ];
  const record: any = {
    id: 'pay1', studentId: 'st_1', groupId: 'g1', status: 'paid',
    paymentType: 'package_bundle', bundleSize: 3, amountDue: 1200, amountPaid: 1200,
    lessonIds: ['l1', 'l2', 'l4'],
  };
  const settled = expandPaidLessonIdsToCycles({
    student, group, lessons, payments: [record], paidLessonIds: new Set(['l1', 'l2', 'l4']),
  });
  assert.ok(!settled.has('l3b'), 'replacement is claimed, not free');
  assert.deepEqual([...settled].sort(), ['l1', 'l2', 'l4']);

  // Prepaid bundle listing fewer than bundleSize still expands to cap.
  const prepaid: any = { ...record, bundleSize: 4, amountDue: 1600, amountPaid: 1600, lessonIds: ['l1'] };
  const expanded = expandPaidLessonIdsToCycles({
    student, group, lessons: lessons.filter(l => l.id !== 'l3b' && l.id !== 'l3'),
    payments: [prepaid], paidLessonIds: new Set(['l1']),
  });
  assert.deepEqual([...expanded].sort(), ['l1', 'l2', 'l4']);

  const src = read('src/context/AppContext.tsx');
  assert.ok((src.match(/bundleSize: p\.bundleSize \? Math\.max\(1, p\.bundleSize - 1\)/g) || []).length >= 3,
    'cancel/exempt/absent all shrink bundleSize');
});

// ------------------------------------------------------------------ #4
// Integrator finisher: pin updated to sanitised/normalised form; rule unchanged.
await check('#4: currencies never fold 1:1 into EGP totals; cross-currency transfer blocked', () => {
  const accounts: any[] = [
    { id: 'a1', currency: 'EGP', currentBalance: 1000 },
    { id: 'a2', currency: 'USD', currentBalance: 100 },
    { id: 'a3', currency: 'USD', currentBalance: 50 },
    { id: 'a4', currency: 'EGP', currentBalance: 999, deleted: true },
  ];
  assert.deepEqual(
    sumAccountBalancesByCurrency(accounts, a => a.currentBalance),
    [{ currency: 'EGP', total: 1000 }, { currency: 'USD', total: 150 }]
  );
  assert.equal(isCrossCurrencyTransfer({ currency: 'USD' }, { currency: 'EGP' }), true);
  assert.equal(isCrossCurrencyTransfer({ currency: 'EGP' }, { currency: 'egp' }), false);
  assert.equal(isCrossCurrencyTransfer(undefined, { currency: 'EGP' }), false);
  assert.equal(transactionCurrency({ accountId: 'a2' }, accounts), 'USD');
  assert.equal(transactionCurrency({ accountId: 'missing' }, accounts), 'EGP');
  const modal = read('src/components/finance/modals/AddFinanceTransactionModal.tsx');
  assert.ok(modal.includes('isCrossCurrencyTransfer('), 'transfer modal blocks cross-currency');
  const dash = read('src/components/finance/FinanceDashboard.tsx');
  assert.ok(dash.includes("transactionCurrency(tx, accounts) !== 'EGP'"),
    'dashboard EGP sums exclude other currencies');
  assert.ok(dash.includes('otherCurrencyNet'), 'other currencies listed separately');
});

// ------------------------------------------------------------------ #5
await check('#5: fully-discounted cycle (paid 0) is not a +amountDue gain', () => {
  for (const rel of [
    'src/components/finance/FinanceStudentPayments.tsx',
    'src/components/MonthlyOverviewWidget.tsx',
    'src/components/WeeklyOverviewWidget.tsx',
    'src/components/SmartDailySummaryWidget.tsx',
    'src/services/widgetService.ts',
  ]) {
    assert.ok(!read(rel).includes('p.amountPaid || p.amountDue'),
      `${rel}: gain sums read amountPaid only`);
  }
  const paid = [{ amountPaid: 0, amountDue: 1200 }, { amountPaid: 400, amountDue: 400 }];
  assert.equal(paid.reduce((sum, p) => sum + (p.amountPaid || 0), 0), 400);
});

// ------------------------------------------------------------------ #6
await check('#6: sibling transfer retry records only the unrecorded remainder', async () => {
  const cycles: any[] = [
    { id: 'c1', studentId: 's1', amountDue: 600 },
    { id: 'c2', studentId: 's2', amountDue: 600 },
  ];
  // First attempt recorded c1 (600), c2 failed. Retry:
  const transfer: any = {
    amount: 1200,
    recordedAllocations: [{ cycleId: 'c1', studentId: 's1', amount: 600 }],
  };
  const remaining = remainingTransferAllocations(transfer, cycles);
  assert.equal(remaining.amountLeft, 600, 'not the full 1200 again (1800 total)');
  assert.deepEqual(remaining.cycles.map(c => c.id), ['c2']);
  // Nothing recorded yet: full amount, all cycles.
  const fresh = remainingTransferAllocations({ amount: 1200 }, cycles);
  assert.equal(fresh.amountLeft, 1200);
  assert.equal(fresh.cycles.length, 2);

  // Persistence is durable + idempotent per cycle.
  const store = createMemoryDetectionStore({
    detected: [{ id: 'ref1', reference: 'REF1', amount: 1200, status: 'pending' } as any],
  });
  await recordTransferAllocation(store, 'REF1', { cycleId: 'c1', studentId: 's1', amount: 600 });
  await recordTransferAllocation(store, 'REF1', { cycleId: 'c1', studentId: 's1', amount: 600 });
  const [saved] = await store.loadDetected();
  assert.deepEqual(saved.recordedAllocations, [{ cycleId: 'c1', studentId: 's1', amount: 600 }]);

  const card = read('src/components/finance/AutoPaymentDetectionCard.tsx');
  assert.ok(card.includes('remainingTransferAllocations(transfer, selected)'), 'confirm splits only the remainder');
  assert.ok(card.includes('await recordTransferAllocation(activeStore'), 'each allocation persists before the next');
});

// ----------------------------------------------------------------- #21
await check('#21: native save failure throws — no «تم الحفظ», no phantom registry entry', () => {
  const src = read('src/services/downloadedFilesService.ts');
  const throwAt = src.indexOf('throw new Error(`Could not save ${safeFileName} on this device`)');
  assert.ok(throwAt > 0, 'failure throws');
  assert.ok(throwAt < src.indexOf('تم الحفظ في هاتفك'), 'throw precedes the success toast');
  assert.ok(throwAt < src.indexOf('saveRegistryNow([record'),
    'throw precedes registry write');
  assert.ok(src.includes('Capacitor.isNativePlatform() && (input.base64OrDataUrl || input.textContent) && !savedNativeUri'),
    'only a real native write failure throws (web register path untouched)');
});

// ----------------------------------------------------------------- #22
await check('#22: bulk certificates never overwrite the Latin name with Arabic / deselected edits', () => {
  const src = read('src/components/certificates/BulkCertificateModal.tsx');
  assert.ok(src.includes("const namesToUpdate = (language === 'en' || language === 'de')"),
    'Latin names persist only in a Latin language');
  assert.ok(src.includes('targetIds.has(studentId)'), 'deselected students are not saved');
  assert.ok(!src.includes('(customVal || student.certificateName || recipientName)'),
    'studentCertificateName never falls back to the Arabic recipient');
});

// ----------------------------------------------------------------- #23
await check('#23: remaining excludes not-yet-due money; last-lesson alert excludes future lessons', () => {
  const today = '2026-12-16';
  assert.equal(isPaymentRecordDueBy({ status: 'pending', dueDate: '2026-12-01' } as any, today), true);
  assert.equal(isPaymentRecordDueBy({ status: 'not_yet', dueDate: '2026-12-01' } as any, today), false);
  assert.equal(isPaymentRecordDueBy({ status: 'pending', dueDate: '2027-01-01' } as any, today), false);
  assert.equal(isPaymentRecordDueBy({ status: 'partial', dueDate: today } as any, today), true);
  assert.equal(isPaymentRecordDueBy({ status: 'paid', dueDate: '2026-12-01' } as any, today), false);
  const src = read('src/components/ReportsView.tsx');
  assert.ok(src.includes('getReportUnpaidContributions(validPayments, students, formatLocalDate())'), 'remaining total is due-only (shared contributions, Review20 money P2)');
  // Integrator: normalized status tokens.
  assert.ok(src.includes("normTok21(l.status) === 'completed' && normTok21(l.paymentStatus) !== 'paid'"),
    'last-lesson alert counts taught lessons only');
});

// ----------------------------------------------------------------- #24
await check('#24: installment notification carries an amount; yearly counts monthly', () => {
  assert.equal(monthlyCommitmentForInstallment('yearly', 12000), 1000);
  assert.equal(monthlyCommitmentForInstallment('monthly', 500), 500);
  assert.equal(monthlyCommitmentForInstallment('weekly', 100), 400);
  assert.equal(monthlyCommitmentForInstallment('daily', 10), 300);
  const view = read('src/components/finance/FinanceView.tsx');
  assert.ok(!view.includes('amount: inst.monthlyAmount'), 'never-written monthlyAmount no longer read');
  // Integrator: amount sanitized via money21 first.
  assert.ok(view.includes('Math.min(money21(inst.installmentAmount), resolveInstallmentRemainingAmount(inst))'), 'notification amount is the installment amount');
  const inst = read('src/components/finance/FinanceInstallments.tsx');
  assert.ok(inst.includes('monthlyCommitmentForInstallment(inst.frequency, instAmt)'),
    'monthly commitment covers every frequency');
});

// ----------------------------------------------------------------- #25
await check('#25: partial cancel/exempt scales the discount, remaining stays visible', () => {
  assert.equal(scaleDiscountAfterLessonRemoval(400, 4), 300);
  assert.equal(scaleDiscountAfterLessonRemoval(0, 4), 0);
  assert.equal(scaleDiscountAfterLessonRemoval(400, 1), 400);
  // due 1600, discount 400, paid 0; remove one of 4 lessons:
  // due 1200, discount 300 -> remaining 900 (was hidden at 800).
  assert.equal(computePaymentRemainingBalance(1200, 0, scaleDiscountAfterLessonRemoval(400, 4)), 900);

  const record: any = {
    id: 'pay1', studentId: 'st_1', groupId: 'g1', status: 'pending',
    paymentType: 'package_bundle', bundleSize: 4,
    amountDue: 1600, amountPaid: 0, discountAmount: 400,
    lessonIds: ['l1', 'l2', 'l3', 'l4'], lessonDates: [],
  };
  const { payments } = applyAbsentLessonPaymentReversal([record], {
    studentId: 'st_1', lessonId: 'l3', contribution: 0, lessonFee: 400,
  });
  assert.equal(payments[0].amountDue, 1200);
  assert.equal(payments[0].discountAmount, 300);
  assert.equal(payments[0].remainingBalance, 900);
  assert.equal(payments[0].bundleSize, 3);
});

// ----------------------------------------------------------------- #26
await check('#26: investment/adjustment transactions stamp the local date, not UTC', () => {
  const view = read('src/components/finance/FinanceView.tsx');
  assert.ok(view.includes('const periodDate = formatLocalDate(nextDate)') && view.includes('date: periodDate'), 'contribution local date');
  assert.ok(view.includes('const periodDate = formatLocalDate(lastDate)'), 'return local date');
  assert.ok(!view.includes('nextDate.toISOString()') && !view.includes('lastDate.toISOString()'),
    'no UTC stamps left in investment processing');
  const adj = read('src/components/finance/modals/BalanceAdjustmentModal.tsx');
  assert.ok(adj.includes('date: formatLocalDate()'), 'balance adjustment local date');
  assert.ok(!adj.includes('date: new Date().toISOString()'), 'no UTC stamp in adjustment');
});

console.log(`\nreview14Money: ${passed} checks passed`);
