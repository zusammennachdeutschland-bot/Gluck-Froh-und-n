import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getSignedTransactionAmount,
  computeAccountBalance,
  cumulativeContributionsAsOf
} from '../services/financeService';
import { buildFinanceSnapshot } from '../services/financeSnapshotService';
import {
  applyAdvanceCreditCoverage,
  allocateAdvancePaymentFifo,
  getPaymentRecordNetRemaining
} from '../utils/paymentUtils';
import { computeRecurringCatchUp, isRecurringDue } from '../components/finance/FinanceRecurring';
import { buildQueueMessageForStudent } from '../utils/whatsappQueueUtils';
import { selectUnpaidSingleLessons } from '../utils/moneyUi20261215';

// Eighth-review w6 finance/dispatch: S8-57..65, S8-132..134.
// Behavioural where pure; source pins for component wiring.
// Run: ./node_modules/.bin/tsx src/tests/eighthW6.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

// --- S8-57: credit snapshot mirrors like computeAccountBalance --------
check('S8-57 signed amount mirrors credit, not adjustment', () => {
  const spend: any = { id: 't1', type: 'expense', amount: 500, accountId: 'card' };
  const refund: any = { id: 't2', type: 'income', amount: 200, accountId: 'card' };
  const payBill: any = { id: 't3', type: 'transfer', amount: 300, accountId: 'cash', toAccountId: 'card' };
  const adj: any = { id: 't4', type: 'adjustment', amount: 50, accountId: 'card' };
  assert.equal(getSignedTransactionAmount(spend, 'card', 'credit'), 500); // debt grows
  assert.equal(getSignedTransactionAmount(refund, 'card', 'credit'), -200);
  assert.equal(getSignedTransactionAmount(payBill, 'card', 'credit'), -300);
  assert.equal(getSignedTransactionAmount(payBill, 'cash', 'cash'), -300);
  assert.equal(getSignedTransactionAmount(adj, 'card', 'credit'), 50); // own units
  assert.equal(getSignedTransactionAmount(spend, 'card', 'cash'), -500);
  assert.equal(getSignedTransactionAmount({ ...spend, deleted: true }, 'card', 'credit'), 0);
});

check('S8-57 snapshot computedBalance equals computeAccountBalance for credit', () => {
  const card: any = { id: 'card', name: 'Card', type: 'credit', currency: 'EGP', currentBalance: 0, initialBalance: 1000, createdAt: '2026-01-01' };
  const txs: any[] = [
    { id: 't1', type: 'expense', amount: 500, accountId: 'card', date: '2026-12-01' },
    { id: 't2', type: 'transfer', amount: 300, accountId: 'cash', toAccountId: 'card', date: '2026-12-02' }
  ];
  const snap = buildFinanceSnapshot('owner', [card], txs, () => computeAccountBalance(card, txs));
  assert.equal(snap.accounts[0].computedBalance, 1200); // 1000 + 500 - 300
  assert.equal(snap.accounts[0].computedBalance, computeAccountBalance(card, txs));
});

// --- S8-58/64/60 component wiring pins --------------------------------
check('S8-58 in-progress cycles use live filters + due-cycle matching', () => {
  const src = read('src/components/finance/FinanceStudentPayments.tsx');
  // Review23 round10: legacy archived:true excluded too.
  // Integrator finisher: deduped boolish21/isArchived21 live filter (deleted +
  // status-archived + legacy archived flag all excluded, duplicates dropped).
  // Pin updated: isGone21 covers deleted/archived/tombstone variants — stronger.
  assert.ok(src.includes('const activeStudents = dedupeById21(students.filter(st => st && !isGone21(st) && !isArchived21(st)));'));
  assert.ok(src.includes('const activeLessons = dedupeById21(lessons.filter(l => l && !isGone21(l)));'));
  assert.ok(src.includes('activeStudents.forEach(st => {'));
  assert.ok(!src.includes('const matchesStudent = l.studentId === st.id || l.studentName === st.name;'));
});

check('S8-64 unpaid single list is groupless only, no first-roster lookup', () => {
  // P2-12 (review 2026-12-15) moved the single-lesson list into
  // selectUnpaidSingleLessons (moneyUi20261215); the S8-64 groupless
  // guard lives there now, Finance only wires it in.
  const src = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.ok(src.includes('selectUnpaidSingleLessons({ lessons, payments, groups, students, searchTerm, selectedGroupId })'));
  assert.ok(!src.includes("students.find(s => s.groupId === l.groupId && !s.deleted && s.status !== 'archived')?.id"));
  const helper = read('src/utils/moneyUi20261215.ts');
  // Pin updated: isGoneRecord/trimId cover tombstone + padded groupId — stronger.
  assert.ok(helper.includes('if (!l || isGoneRecord(l) || trimId(l.groupId)) return false;'));
  // Behavioural: a group lesson never enters the single list; a
  // groupless unpaid single does.
  const single: any = {
    id: 's1', studentId: 'st1', studentName: 'Kid', date: '2026-12-02',
    status: 'completed', paymentStatus: 'pending', amountDue: 300, amountPaid: 0,
  };
  const groupLesson: any = { ...single, id: 'g1l', groupId: 'g1' };
  assert.deepEqual(
    selectUnpaidSingleLessons({ lessons: [single, groupLesson], payments: [], groups: [] }).map(l => l.id),
    ['s1']
  );
});

check('S8-60 zero advance blocked in UI and AppContext', () => {
  const src = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.ok(src.includes('if (!(advanceCustomAmount > 0)) return;'));
  assert.ok(src.includes('!(advanceCustomAmount > 0)}'));
  assert.ok(!src.includes('advanceCustomAmount < 0'));
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('if (!(Number(data.amount) > 0)) return;'));
});

// --- S8-59: prepaid coverage is time-gated ----------------------------
check('S8-59 advance credit never swallows pre-purchase lessons', () => {
  const lessons: any[] = [
    { id: 'old1', date: '2026-11-01', status: 'completed', groupId: 'g1' },
    { id: 'old2', date: '2026-11-08', status: 'completed', groupId: 'g1' },
    { id: 'new1', date: '2026-12-06', status: 'completed', groupId: 'g1' },
    { id: 'new2', date: '2026-12-13', status: 'completed', groupId: 'g1' }
  ];
  const payments: any[] = [{
    id: 'adv1', studentId: 'st1', status: 'paid', paymentType: 'advance_payment',
    bundleSize: 4, amountDue: 1600, amountPaid: 1600,
    paidDate: '2026-12-01', createdAt: '2026-12-01T00:00:00.000Z', lessonIds: []
  }];
  const billable = applyAdvanceCreditCoverage('st1', payments, lessons, lessons);
  assert.deepEqual(billable.map(l => l.id), ['old1', 'old2']);
});

check('S8-59 credit count caps coverage; linked/legacy consumption counts', () => {
  const mk = (id: string, date: string): any => ({ id, date, status: 'completed', groupId: 'g1' });
  const lessons = [mk('a', '2026-12-02'), mk('b', '2026-12-09'), mk('c', '2026-12-16')];
  const adv: any = {
    id: 'adv1', studentId: 'st1', status: 'paid', paymentType: 'advance_payment',
    bundleSize: 2, paidDate: '2026-12-01', createdAt: '2026-12-01T00:00:00.000Z', lessonIds: []
  };
  // 2 credits cover a+b; c stays billable.
  assert.deepEqual(
    applyAdvanceCreditCoverage('st1', [adv], lessons, lessons).map(l => l.id), ['c']);
  // One credit already consumed by a post-purchase lesson paid elsewhere
  // (not a candidate): only a is covered now.
  const paidElsewhere: any = {
    id: 'p1', studentId: 'st1', status: 'paid', paymentType: 'package_bundle',
    amountDue: 400, amountPaid: 400, createdAt: '2026-12-20T00:00:00.000Z', lessonIds: ['x']
  };
  const all = [...lessons, mk('x', '2026-12-03')];
  assert.deepEqual(
    applyAdvanceCreditCoverage('st1', [adv, paidElsewhere], all, lessons).map(l => l.id),
    ['b', 'c']);
  // No advance -> untouched.
  assert.deepEqual(applyAdvanceCreditCoverage('st1', [], lessons, lessons), lessons);
});

// --- S8-60: zero advance FIFO is a no-op ------------------------------
check('S8-60 allocateAdvancePaymentFifo with 0/negative changes nothing', () => {
  const student: any = { id: 'st1', name: 'Ahmed', groupId: 'g1' };
  const group: any = { id: 'g1', name: 'G', sessionCount: 4, monthlyPackagePrice: 1600 };
  const lessons: any[] = [1, 2, 3, 4].map(i => ({
    id: `l${i}`, groupId: 'g1', date: `2026-11-0${i}`, time: '17:00',
    status: 'completed', sessionNumber: i, type: 'online'
  }));
  for (const amount of [0, -100]) {
    const res = allocateAdvancePaymentFifo(
      { studentId: 'st1', studentName: 'Ahmed', groupId: 'g1', groupName: 'G', numberOfLessons: 4, amount },
      [], [student], [group], lessons
    );
    assert.deepEqual(res.updatedPayments, []); // no materialized debt
    assert.equal(res.advancePaymentRecord, null);
    assert.deepEqual(res.fullySettledLessonIds, []);
  }
});

// --- S8-61: early recurring payment advances one period ---------------
check('S8-61 paying early advances nextDueDate one period', () => {
  assert.deepEqual(computeRecurringCatchUp('2026-04-20', '2026-04-15', 'monthly', 500),
    { nextDueDate: '2026-05-20', lastDueDate: '2026-04-20', skippedPeriods: [] }); // lastDueDate: review15 #2 auto-register
  assert.equal(computeRecurringCatchUp('2026-01-31', '2026-01-15', 'monthly', 500).nextDueDate, '2026-02-28');
  assert.equal(computeRecurringCatchUp('2026-04-20', '2026-04-15', 'weekly', 500).nextDueDate, '2026-04-27');
  // Due today / overdue behaviour unchanged.
  assert.equal(computeRecurringCatchUp('2026-04-15', '2026-04-15', 'monthly', 500).nextDueDate, '2026-05-15');
});

// --- S8-62: contributions as of historical day ------------------------
check('S8-62 cumulative contributions only count paid-by-that-day', () => {
  const events = [
    { date: '2026-01-01', amount: 1000 },
    { date: '2026-02-01', amount: 1000 },
    { date: '2026-03-01', amount: 1000 }
  ];
  assert.equal(cumulativeContributionsAsOf(events, '2025-12-31'), 0);
  assert.equal(cumulativeContributionsAsOf(events, '2026-01-15'), 1000);
  assert.equal(cumulativeContributionsAsOf(events, '2026-03-01'), 3000);
  const src = read('src/components/finance/FinanceView.tsx');
  assert.ok(src.includes('cumulativeContributionsAsOf('));
  assert.ok(!src.includes('updates.totalContributions ?? (acc.totalContributions || 0)'));
});

// --- S8-63: net remaining ---------------------------------------------
check('S8-63 net remaining subtracts paid and discount, floors at 0', () => {
  assert.equal(getPaymentRecordNetRemaining({ amountDue: 1600, amountPaid: 600, discountAmount: 100 } as any), 900);
  assert.equal(getPaymentRecordNetRemaining({ amountDue: 1600, amountPaid: 1600 } as any), 0);
  assert.equal(getPaymentRecordNetRemaining({ amountDue: 0, amountPaid: 0 } as any), 0);
  assert.equal(getPaymentRecordNetRemaining({ amountPaid: 100 } as any), 0);
  const src = read('src/components/ReportsView.tsx');
  // Review20 money P2: weekly unpaid comes from the shared
  // getReportUnpaidContributions (net-remaining based, prorated).
  assert.ok(src.includes('unp += amount;'));
  assert.ok(!src.includes('unp += p.amountDue;'));
  assert.ok(!src.includes('sum + p.amountDue, 0'));
});

// --- S8-65: no fabricated report content ------------------------------
check('S8-65 projected/fallback lessons carry no invented report', () => {
  const src = read('src/components/WhatsAppDispatchQueueModal.tsx');
  assert.ok(!src.includes('مراجعة شاملة وتدريبات'));
  assert.ok(!src.includes('حل تدريبات الملزمة'));
  assert.ok(src.includes('activeLessonIsProjected'));
  // A reportless lesson's message omits taught/homework lines.
  const student: any = { id: 'st1', name: 'Ahmed' };
  const lesson: any = {
    id: 'proj_g1_2026-12-10_1700', groupId: 'g1', groupName: 'G', title: 'G',
    date: '2026-12-10', time: '17:00', status: 'scheduled', sessionNumber: 1
  };
  const profile: any = { name: 'Herr Abdul-rahman', arabicName: 'عبد الرحمن' };
  const msg = buildQueueMessageForStudent(student, lesson, profile, { templateType: 'egyptian' } as any);
  assert.ok(!msg.includes('مراجعة شاملة'));
  assert.ok(!msg.includes('حل تدريبات'));
});

// --- S8-132: counters intersect queue ---------------------------------
check('S8-132 sent/skipped counters are restricted to the queue', () => {
  const src = read('src/components/WhatsAppDispatchQueueModal.tsx');
  assert.ok(src.includes('Object.keys(sentMap).filter(id => queueStudentIds.has(id)).length'));
  assert.ok(src.includes('[...skippedSet].filter(id => queueStudentIds.has(id)).length'));
  assert.ok(!src.includes('const sentCount = Object.keys(sentMap).length;'));
});

// --- S8-133: recurring due notifications ------------------------------
check('S8-133 isRecurringDue: active + nextDueDate, every frequency', () => {
  const base: any = { isActive: true, nextDueDate: '2026-12-10', startDate: '2026-01-01' };
  assert.equal(isRecurringDue(base, '2026-12-10'), true);
  assert.equal(isRecurringDue(base, '2026-12-09'), false); // not yet due
  assert.equal(isRecurringDue({ ...base, isActive: false }, '2026-12-20'), false);
  assert.equal(isRecurringDue({ ...base, deleted: true }, '2026-12-20'), false);
  assert.equal(isRecurringDue({ isActive: true, startDate: '2026-12-01' }, '2026-12-10'), true);
  assert.equal(isRecurringDue({ isActive: true }, '2026-12-10'), false);
  const src = read('src/components/finance/FinanceView.tsx');
  assert.ok(src.includes('isRecurringDue(rec, formatLocalDate())'));
  assert.ok(!src.includes("if (rec.frequency !== 'monthly') return false;"));
});

// --- S8-134: negative amounts + sign display --------------------------
check('S8-134 modals reject non-positive amounts; dashboard one sign rule', () => {
  const rec = read('src/components/finance/modals/AddFinanceRecurringModal.tsx');
  assert.ok(rec.includes('!Number.isFinite(parsedAmount) || !(parsedAmount > 0)')); // Team14: + finite
  const inst = read('src/components/finance/modals/AddFinanceInstallmentModal.tsx');
  assert.ok(inst.includes('!Number.isFinite(orig)') && inst.includes('!(orig > 0)')); // Team14: + finite
  const dash = read('src/components/finance/FinanceDashboard.tsx');
  assert.ok(dash.includes('getSignedTransactionAmount(tx, viewingTxsAccountId, account?.type)'));
  // investment_return is positive, negative adjustment keeps its sign.
  assert.equal(getSignedTransactionAmount(
    { type: 'investment_return', amount: 80, accountId: 'inv' } as any, 'inv', 'investment'), 80);
  assert.equal(getSignedTransactionAmount(
    { type: 'adjustment', amount: -40, accountId: 'cash' } as any, 'cash', 'cash'), -40);
});

console.log('eighthW6: all checks passed');
