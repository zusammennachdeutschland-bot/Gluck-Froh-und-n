import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateDuePaymentCycles,
  allocateAdvancePaymentFifo
} from '../utils/paymentUtils';
import { recalculateAllAccountBalances, resolveFinanceAccountId } from '../services/financeService';
import { buildNoticePaymentInput } from '../shared/parentPortalService';

// Finance fix batch w2 (2026-12-06): pins for H7, H8, M41, M24, M22 and
// R1-5, plus source-wiring checks for the AppContext / component fixes
// (H9, H10, H11, H12, H13, H14, M20, M21, M23, M25, M26, M27, M28, M39,
// M40, L19, R1-6, R1-12, R1-20) that cannot be unit-tested without the
// React provider. Run with:
//   npx tsx src/tests/financeFixBatchW2.test.ts

console.log('--- Running Finance Fix Batch w2 Tests (2026-12-06) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const pricedGroup: any = { id: 'g1', name: 'Group 1', sessionCount: 4, monthlyPackagePrice: 800 };
const unpricedGroup: any = { id: 'g1', name: 'Group 1', sessionCount: 4 };
const student: any = { id: 'st_1', name: 'Ahmed', groupId: 'g1' };

const lesson = (id: string, date: string, sessionNumber: number): any => ({
  id,
  date,
  time: '17:00',
  groupId: 'g1',
  groupName: 'Group 1',
  title: 'Group 1 Lektion',
  status: 'completed',
  sessionNumber,
  totalSessionsInPackage: 4
});

const openRecord = (over: any = {}): any => ({
  id: 'pay_1',
  studentId: 'st_1',
  studentName: 'Ahmed',
  groupId: 'g1',
  groupName: 'Group 1',
  status: 'pending',
  amountDue: 800,
  amountPaid: 0,
  remainingBalance: 0,
  dueDate: '2026-11-01',
  createdAt: '2026-11-01',
  lessonIds: ['l1', 'l2', 'l3', 'l4'],
  lessonDates: [],
  ...over
});

// ------------------------------------------------------------------- H7
check('H7: 400 EGP advance for 4 lessons at the recorded 200/lesson buys 2 lessons, not 4', () => {
  const res = allocateAdvancePaymentFifo(
    { studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Group 1', numberOfLessons: 4, amount: 400 },
    [],
    [student],
    [pricedGroup],
    []
  );
  assert.equal(res.excessAdvanceAmount, 400);
  assert.equal(res.excessAdvanceLessons, 2);
  assert.ok(res.advancePaymentRecord, 'the cash is still recorded');
  assert.equal(res.advancePaymentRecord!.bundleSize, 2);
  assert.equal(res.advancePaymentRecord!.amountPaid, 400);
});

check('H7: advance with no recorded price buys 0 lessons but the cash is still recorded', () => {
  const res = allocateAdvancePaymentFifo(
    { studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Group 1', numberOfLessons: 4, amount: 400 },
    [],
    [student],
    [unpricedGroup],
    []
  );
  assert.equal(res.excessAdvanceLessons, 0);
  assert.ok(res.advancePaymentRecord, 'the cash is still recorded');
  assert.equal(res.advancePaymentRecord!.amountPaid, 400);
});

check('H7: advance paid 2026-11-10 covering 2 lessons skips only lessons on/after that date — older lessons stay billable', () => {
  const lessons = [
    lesson('l1', '2026-11-01', 1),
    lesson('l2', '2026-11-03', 2),
    lesson('l3', '2026-11-05', 3),
    lesson('l4', '2026-11-08', 4),
    lesson('l5', '2026-11-12', 5),
    lesson('l6', '2026-11-15', 6)
  ];
  const advance: any = {
    id: 'adv_1',
    studentId: 'st_1',
    studentName: 'Ahmed',
    groupId: 'g1',
    groupName: 'Group 1',
    status: 'paid',
    paymentType: 'advance_payment',
    bundleSize: 2,
    amountDue: 400,
    amountPaid: 400,
    paidDate: '2026-11-10',
    createdAt: '2026-11-10',
    lessonIds: []
  };
  const cycles = calculateDuePaymentCycles([student], [pricedGroup], lessons, [advance]);
  assert.equal(cycles.length, 1);
  assert.deepEqual(cycles[0].lessonIds, ['l1', 'l2', 'l3', 'l4']);
  assert.equal(cycles[0].amountDue, 800);
});

// ------------------------------------------------------------- H8 / M41
check('H8/M41: open record with stale stored remaining 0 is due for its computed 800, not 0', () => {
  const lessons = [lesson('l1', '2026-11-01', 1), lesson('l2', '2026-11-03', 2), lesson('l3', '2026-11-05', 3), lesson('l4', '2026-11-08', 4)];
  const cycles = calculateDuePaymentCycles([student], [pricedGroup], lessons, [openRecord({ remainingBalance: 0 })]);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].amountDue, 800);
  assert.equal(cycles[0].existingPaymentRecordId, 'pay_1');
});

check('H8/M41: fully-paid record with stale stored remaining 9999 produces no due cycle', () => {
  const lessons = [lesson('l1', '2026-11-01', 1), lesson('l2', '2026-11-03', 2), lesson('l3', '2026-11-05', 3), lesson('l4', '2026-11-08', 4)];
  const cycles = calculateDuePaymentCycles(
    [student],
    [pricedGroup],
    lessons,
    [openRecord({ amountPaid: 800, remainingBalance: 9999 })]
  );
  assert.equal(cycles.length, 0);
});

check('H8/tenth P2: zero-price linked record surfaces at the recorded cycle price once pricing exists; still 0 while unpriced', () => {
  const lessons = [lesson('l1', '2026-11-01', 1), lesson('l2', '2026-11-03', 2), lesson('l3', '2026-11-05', 3), lesson('l4', '2026-11-08', 4)];
  const rec = openRecord({ amountDue: 0, amountPaid: 0, remainingBalance: 0 });
  const cycles = calculateDuePaymentCycles([student], [pricedGroup], lessons, [rec]);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].amountDue, 800);
  assert.equal(cycles[0].originalAmountDue, 800);
  assert.equal(cycles[0].existingPaymentRecordId, 'pay_1');
  // Fee genuinely not set anywhere: never invent a price.
  assert.equal(calculateDuePaymentCycles([student], [unpricedGroup], lessons, [rec]).length, 0);
});

// ------------------------------------------------------------------ M24
check('M24: account with no opening balance starts from 0 — balance is exactly the sum of transactions', () => {
  const accounts: any[] = [{ id: 'acc_main_cash', name: 'Cash', type: 'cash', currentBalance: 5000, currency: 'EGP' }];
  const txs: any[] = [{ id: 'tx1', type: 'income', amount: 1000, accountId: 'acc_main_cash', date: '2026-12-06' }];
  const [acc] = recalculateAllAccountBalances(accounts, txs);
  assert.equal(acc.currentBalance, 1000);
  assert.equal(acc.initialBalance, 0);
});

check('M24: openingBalance is still honoured as the baseline', () => {
  const accounts: any[] = [{ id: 'acc_main_cash', name: 'Cash', type: 'cash', openingBalance: 2000, currency: 'EGP' }];
  const txs: any[] = [{ id: 'tx1', type: 'income', amount: 1000, accountId: 'acc_main_cash', date: '2026-12-06' }];
  const [acc] = recalculateAllAccountBalances(accounts, txs);
  assert.equal(acc.currentBalance, 3000);
});

// ------------------------------------------------------------------ M22
check('M22: live requested account wins', () => {
  const accounts: any[] = [
    { id: 'acc_main_cash', name: 'Cash', type: 'cash' },
    { id: 'acc_b', name: 'Bank', type: 'bank' }
  ];
  assert.equal(resolveFinanceAccountId('acc_b', accounts), 'acc_b');
});

check('M22: deleted requested account falls back to the live default cash account', () => {
  const accounts: any[] = [
    { id: 'acc_main_cash', name: 'Cash', type: 'cash' },
    { id: 'acc_dead', name: 'Old', type: 'cash', deleted: true }
  ];
  assert.equal(resolveFinanceAccountId('acc_dead', accounts), 'acc_main_cash');
});

check('M22: unknown requested account with no live default falls back to the first live account', () => {
  const accounts: any[] = [{ id: 'acc_x', name: 'X', type: 'cash' }];
  assert.equal(resolveFinanceAccountId('acc_gone', accounts), 'acc_x');
});

check('M22: no live accounts at all returns the default id', () => {
  assert.equal(resolveFinanceAccountId('acc_gone', []), 'acc_main_cash');
});

// ----------------------------------------------------------------- R1-5
const notice: any = { id: 'n1', studentId: 'st_1', studentName: 'Ahmed', amountDue: 600, createdAt: '2026-12-06' };
const groupRef: any = { id: 'g1', name: 'Group 1' };

check('R1-5: notice settles the open record whose remaining equals the amount', () => {
  const payments: any[] = [
    { id: 'pay_open', studentId: 'st_1', status: 'partial', amountDue: 800, amountPaid: 200, lessonIds: ['l1', 'l2', 'l3', 'l4'], lessonDates: ['2026-11-01'], dueDate: '2026-11-01', createdAt: '2026-11-01' }
  ];
  const res = buildNoticePaymentInput(notice, student, groupRef, [], payments);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.input.existingPaymentRecordId, 'pay_open');
    assert.deepEqual(res.input.lessonIds, ['l1', 'l2', 'l3', 'l4']);
    assert.equal(res.input.amountDue, 800);
    assert.equal(res.input.amountPaid, 600);
  }
});

check('R1-5: no open record → new-record input without an existing id', () => {
  const res = buildNoticePaymentInput(notice, student, groupRef, [], []);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.input.existingPaymentRecordId, undefined);
    assert.deepEqual(res.input.lessonIds, []);
    assert.equal(res.input.amountDue, 600);
  }
});

check('R1-5: paid/exempted records are never matched', () => {
  const payments: any[] = [
    { id: 'pay_paid', studentId: 'st_1', status: 'paid', amountDue: 600, amountPaid: 600, lessonIds: ['l1'], dueDate: '2026-11-01' },
    { id: 'pay_ex', studentId: 'st_1', status: 'exempted', amountDue: 600, amountPaid: 0, lessonIds: ['l2'], dueDate: '2026-11-01' }
  ];
  const res = buildNoticePaymentInput(notice, student, groupRef, [], payments);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.input.existingPaymentRecordId, undefined);
  }
});

// ------------------------------------------------------- wiring checks
const appContext = read('src/context/AppContext.tsx');
const typesSrc = read('src/types/index.ts');
const mergeSrc = read('src/services/sync/mergeEngine.ts');

check('wiring H9: 0-amount records can never be marked paid (quick toggle + student toggle)', () => {
  assert.ok(appContext.includes("(targetRec.amountDue || 0) <= 0"), 'quick-toggle pre-check');
  assert.ok(appContext.includes('لا يوجد سعر مسجّل لهذا الطالب'), 'pending-record toast on no-price toggle');
});

check('wiring H10: cycle income is reconciled to ONE transaction at the record total', () => {
  assert.ok(appContext.includes('linkedTxs.slice(1).forEach(tx => deleteFinanceTransaction(tx.id))'), 'extra linked txs deleted');
  assert.ok(appContext.includes("if (p.status === 'paid' && data.amountPaid <= (p.amountPaid || 0))"), 'already-paid re-mark is a no-op');
});

check('wiring M26/R1-20: new record status is derived from its amounts', () => {
  // Pin updated: status now via derivePaymentRecordStatus (same
  // paid/partial/pending derivation, plus 0/0/0 stays pending) on the
  // capped amount — excess is still advance, never inflates paid.
  assert.ok(appContext.includes('const cappedPaid = excessCash > 0 ? Math.min(data.amountPaid, netDueForExcess) : data.amountPaid;'), 'new-record paid capped at net due (P1-5)');
  assert.ok(appContext.includes('const newStatus: PaymentStatus = derivePaymentRecordStatus(cappedPaid, data.amountDue, newDiscount);'), 'derived new-record status (P1-5: capped at net due, excess is advance)');
});

check('wiring R1-12: paidDate is preserved on re-save', () => {
  // Review17 #4: first stamp is the transfer's own date
  // (effectivePaidDate), existing paidDate still preserved on re-save.
  assert.ok(appContext.includes('paidDate: p.paidDate || effectivePaidDate'), 'paidDate preserved');
});

check('wiring M23: recordPayment needs money moved (or a full discount) to settle', () => {
  assert.ok(appContext.includes("rem === 0 && (newPaid > 0 || totalDiscount > 0) ? 'paid'"), 'paid requires money or full discount');
});

check('wiring H11: exemption soft-deletes and reverses collected income', () => {
  assert.ok(appContext.includes('reverseRecordIncomeTransactions(exemptTarget.id, collectedAmount)'), 'cycle exemption reverses income');
  assert.ok(appContext.includes('recordLessonIds(p)'), 'single-lesson exemption reduces multi-lesson records');
});

check('wiring H12: cascade wipe narrowed, payments trashed, restore re-links', () => {
  assert.ok(typesSrc.includes("payments?: DeletedItem<PaymentRecord>[]"), 'trash payments bucket');
  assert.ok(typesSrc.includes('unlinkedStudentIds?: string[]'), 'unlinked student ids on trash entry');
  assert.ok(typesSrc.includes("| 'payment'"), 'payment tombstone type');
  assert.ok(mergeSrc.includes('mergedPayments'), 'trash merge covers payments');
  assert.ok(appContext.includes("type === 'payment'"), 'restoreItem payment branch');
  assert.ok(appContext.includes('(target.unlinkedStudentIds || [])'), 'group restore re-links unlinked students');
  // Pin updated: modal now trims ids and also counts group members'
  // payments (same narrowed wipe, stronger matching).
  assert.ok(read('src/components/CascadeDeleteGroupModal.tsx').includes("(trim35(p.groupId) === gid35 && !trim35(p.studentId))"), 'modal count matches narrowed wipe');
});

check('wiring H13: stale-lesson purge is auto-generated-only, name purge needs no resolvable student, orphan payments persist', () => {
  assert.ok(appContext.includes('lesson.isAutoGenerated &&'), 'slot/completed purge gated to auto-generated lessons');
  assert.ok(appContext.includes("!(lesson.studentId && currentStudentIds.has(lesson.studentId))"), 'name purge only without resolvable student');
  assert.ok(appContext.includes('updateFullPaymentsStorage(all => all.map(payment =>'), 'orphan payments cleaned in storage');
});

check('wiring H14: duplicate-name guard scoped to the target group', () => {
  // Integrator: DiscoveryA moved the guard into the shared
  // findDuplicateNameInGroup helper (still group-scoped, plus
  // Arabic-respelling + archived-student handling).
  assert.ok(appContext.includes('findDuplicateNameInGroup(students, studentData.name, assignedGroupId)'), 'addStudent scoped guard');
  // Pin updated: scope via studentBelongsToGroup (trimmed ids,
  // primary + extra membership) — still target-group only, stronger.
  assert.ok(read('src/utils/studentGroupGuards.ts').includes('studentBelongsToGroup(s as any, groupId)'), 'helper scopes to the target group');
});

check('wiring M20: student deletion cancels future 1:1 lessons and soft-deletes open records', () => {
  assert.ok(appContext.includes('cleanupDeletedStudentData'), 'shared cleanup exists');
  assert.ok(appContext.includes('cleanupDeletedStudentData([id])'), 'deleteStudent calls it');
});

check('wiring M21: session numbering per-slot at own date, not count/latest anchor', () => {
  // Superseded 2026-12-19 (cycleSessionNumberStable20261219): numbering
  // from the latest far-future lesson (sessionSequenceAnchor) made cycle
  // numbers move on their own; the generator now numbers each lesson at
  // its own slot via assignSessionNumberForNewLesson.
  assert.ok(!appContext.includes('sessionSequenceAnchor'), 'latest-lesson anchor removed by cycle fix');
  assert.ok(appContext.includes('assignSessionNumberForNewLesson('), 'per-slot numbering wired');
  assert.ok(!appContext.includes('activeGroupLessonsCount'), 'count-based anchor gone');
});

check('wiring M27: payment writes chain after lesson writes with retry', () => {
  assert.ok(appContext.includes('runCancelPaymentReversals'), 'cancel reversal chained with retry');
  assert.ok(appContext.includes('.catch(() => updateFullPaymentsStorage(paymentUpdater))'), 'save payment write retried');
});

check('wiring M25: markCyclePaymentNotYet updates the existing record in place', () => {
  // N28 (third-pass 2026-12-07): the id is now resolved first (explicit id
  // or an overlapping open record found by lesson ids), then updated by
  // the resolved id — same in-place update, no duplicate mint.
  assert.ok(appContext.includes('if (p.id !== resolvedExistingId'), 'in-place update by record id');
  assert.ok(read('src/components/finance/FinanceStudentPayments.tsx').includes('existingPaymentRecordId: prorateModalItem.existingPaymentRecordId'), 'prorate modal passes the record id');
});

check('wiring R1-6: one lesson collects the per-lesson share, never the bundle price', () => {
  const modal = read('src/components/LessonControlModal.tsx');
  // Integrator finisher: money22-sanitised per-lesson share (missing/boolean = 0).
  assert.ok(modal.includes('return Math.max(0, money22(stPricing.pricePerSession));'), 'collection fee is the per-lesson share');
  assert.ok(!modal.includes('stPricing.pricePerSession * cycleTotalSessions'), 'bundle-price multiplication gone');
});

check('wiring M28: manual transactions can be edited/deleted, system ones cannot', () => {
  const modal = read('src/components/finance/modals/AddFinanceTransactionModal.tsx');
  const txs = read('src/components/finance/FinanceTransactions.tsx');
  assert.ok(modal.includes('editingTx?: FinanceTransaction'), 'modal accepts an edit target');
  assert.ok(modal.includes('updateFinanceTransaction(editingTx.id'), 'edit saves in place');
  assert.ok(txs.includes('isManualTx(tx)'), 'rows gate actions on manual txs');
});

check('wiring L19: no invented 30,000 goal', () => {
  const dash = read('src/components/finance/FinanceDashboard.tsx');
  // Integrator finisher: money21-sanitised goal (missing/boolean = 0, never 30000).
  assert.ok(dash.includes('const currentGoal = money21(profile.monthlyIncomeGoal);'), 'goal defaults to 0');
  assert.ok(!dash.includes('|| 30000'), 'invented 30000 gone');
});

check('wiring M39: investment catch-up is capped per mount', () => {
  const view = read('src/components/finance/FinanceView.tsx');
  assert.ok(view.includes('MAX_INVESTMENT_CATCHUP_PER_MOUNT = 100'), 'named cap');
  assert.ok(view.includes('const mintCap = Math.min(MAX_INVESTMENT_CATCHUP_PER_MOUNT, sessionCapLeft);'), 'per-mount cap folded into mintCap (Review20 session cap)');
  assert.ok(view.includes('catchupMinted < mintCap'), 'cap enforced');
  assert.ok(view.includes('processedThrough'), 'returns resume from the last processed date');
});

check('wiring M40: double-tap guard, completed/inactive checks, overdue catch-up', () => {
  const inst = read('src/components/finance/FinanceInstallments.tsx');
  const rec = read('src/components/finance/FinanceRecurring.tsx');
  assert.ok(inst.includes('payingRef.current.has(inst.id)'), 'installments double-tap guard');
  // Review 15 #3: payability is remaining debt — a plan with nothing
  // left is never paid again; a completed plan edited up (debt back)
  // must be payable again.
  assert.ok(inst.includes('if (freshRemaining <= 0) return;'), 'plan with no remaining debt never paid again');
  assert.ok(rec.includes('payingRef.current.has(rec.id)'), 'recurring double-tap guard');
  // Integrator: Team14 one-rule active check (undefined = active)
  // plus ended plans never paid.
  assert.ok(rec.includes('if (!isFinanceRecurringActive(freshest) || isFinanceRecurringEnded(freshest)) return;'), 'inactive recurring never paid');
  // Integrator: Team14 raised the cap (1200 silently forgave periods
  // past it) and compares ISO dates, not midnight instants.
  assert.ok(rec.includes('while (formatLocalDate(nextDue) <= todayIso && steps < 12000)'), 'overdue due date steps forward');
  assert.ok(inst.includes('resolveFinanceAccountId(selectedAccountId || freshest.accountId, financeAccounts)'), 'installments account fallback'); // Review16 #1: display==pay account
  assert.ok(rec.includes('resolveFinanceAccountId(selectedAccountId || freshest.accountId, financeAccounts)'), 'recurring account fallback'); // Review16 #1
});

console.log('All finance fix batch w2 checks passed.');
