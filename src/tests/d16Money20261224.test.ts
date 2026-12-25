import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateDuePaymentCycles, getMidCycleJoinVirtualOffset } from '../utils/paymentUtils';
import { selectDuePaymentCycles } from '../utils/duePaymentCyclesSelector';
import { summarizeDueCyclesForBanner } from '../utils/moneyUi20261215';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';

// D16 money (2026-12-24):
// (3) advance payment then cycle completes -> due deducts the advance,
//     never the full cycle again (Finance dues + parent portal).
// (4) student joining mid-cycle is charged only from joining.
// (5) finance strip summarizes the same dues as the dues list.
// (13) dues computed once via the shared selector in render.

const mkGroup = (price: number, per: number): any => ({
  id: 'g1', name: 'G', sessionCount: 4, paymentCycle: 'monthly',
  monthlyPackagePrice: price, pricePerSession: per,
});
const mkStudent = (extra: any = {}): any => ({
  id: 's1', name: 'S', groupId: 'g1', bundleSize: 4,
  paymentDueTiming: 'on_completion', ...extra,
});
const lesson = (id: string, date: string, n: number): any => ({
  id, date, time: '18:00', groupId: 'g1', status: 'completed',
  sessionNumber: n, totalSessionsInPackage: 4,
  studentPayments: { s1: { paymentStatus: 'pending' } },
});
const lessons4 = () => [
  lesson('l1', '2026-11-02', 1), lesson('l2', '2026-11-09', 2),
  lesson('l3', '2026-11-16', 3), lesson('l4', '2026-11-23', 4),
];
const pendingFull = (amount: number, ids = ['l1', 'l2', 'l3', 'l4']): any => ({
  id: 'pend', studentId: 's1', groupId: 'g1', status: 'pending',
  amountDue: amount, amountPaid: 0, bundleSize: 4, lessonIds: ids,
  lessonDates: ids.map((_, i) => `${String(2 + i * 7).padStart(2, '0')}/11/2026 (Session ${i + 1}/4)`),
});

// (3a) 600 advance (3 x 200) on an 800 cycle + pending full record
// listing all four lessons: only 200 stays due.
{
  const adv: any = {
    id: 'adv', studentId: 's1', groupId: 'g1', status: 'paid',
    paymentType: 'advance_payment', amountDue: 600, amountPaid: 600,
    advanceAmount: 600, bundleSize: 3, lessonIds: [],
    paidDate: '2026-11-01', createdAt: '2026-11-01T00:00:00Z',
  };
  const due = calculateDuePaymentCycles(
    [mkStudent()], [mkGroup(800, 200)], lessons4(), [adv, pendingFull(800)]);
  assert.equal(due.length, 1, '3a one due cycle');
  assert.equal(due[0].amountDue, 200, '3a 800 - 600 advance = 200 due');
  assert.equal(due[0].amountPaid, 600, '3a advance counts as paid');
  assert.equal(due[0].originalAmountDue, 800, '3a fee stays the cycle price');
  assert.deepEqual(due[0].lessonIds, ['l4'], '3a only the uncovered lesson is listed');

  // Portal shows the same 200 (fee 800, paid 600).
  const snap: any = buildParentPortalSnapshotForStudent(
    mkStudent(), mkGroup(800, 200), lessons4(), [mkGroup(800, 200)], [],
    [adv, pendingFull(800)]);
  assert.equal(snap.payment.amountDue, 200, '3a portal due deducts the advance');
  assert.equal(snap.payment.cycleTotal, 800, '3a portal fee');
  assert.equal(snap.payment.cyclePaid, 600, '3a portal paid');
}

// (3b) 600 advance on a 1000 cycle = 2 whole lessons (500) + 100
// remainder cash; pending full record linked instead of the
// remainder: both parts deduct, 400 stays due.
{
  const adv: any = {
    id: 'adv', studentId: 's1', groupId: 'g1', status: 'paid',
    paymentType: 'advance_payment', amountDue: 500, amountPaid: 500,
    advanceAmount: 500, bundleSize: 2, lessonIds: [],
    paidDate: '2026-11-01', createdAt: '2026-11-01T00:00:00Z',
  };
  const rem: any = {
    id: 'adv_rem', studentId: 's1', groupId: 'g1', status: 'pending',
    paymentType: 'package_bundle', amountDue: 1000, amountPaid: 100,
    advanceAmount: 100, bundleSize: 4, lessonIds: [], lessonDates: [],
    paidDate: '2026-11-01',
  };
  const due = calculateDuePaymentCycles(
    [mkStudent()], [mkGroup(1000, 250)], lessons4(), [adv, rem, pendingFull(1000)]);
  assert.equal(due.length, 1, '3b one due cycle');
  assert.equal(due[0].amountDue, 400, '3b 1000 - 600 advance = 400 due');
  assert.equal(due[0].amountPaid, 600, '3b whole lessons + remainder count as paid');
  assert.equal(due[0].originalAmountDue, 1000, '3b fee');
}

// (3c) 600 advance covering the whole 600 cycle + pending record:
// nothing is due again.
{
  const adv: any = {
    id: 'adv', studentId: 's1', groupId: 'g1', status: 'paid',
    paymentType: 'advance_payment', amountDue: 600, amountPaid: 600,
    advanceAmount: 600, bundleSize: 4, lessonIds: [],
    paidDate: '2026-11-01', createdAt: '2026-11-01T00:00:00Z',
  };
  const due = calculateDuePaymentCycles(
    [mkStudent()], [mkGroup(600, 150)], lessons4(), [adv, pendingFull(600)]);
  assert.equal(due.length, 0, '3c fully advance-covered cycle is not due again');
}

// (4a) Joining at session 3 of a 600 cycle: charged sessions 3-4 only.
{
  const st = mkStudent({ joinedDate: '2026-11-15' });
  assert.equal(
    getMidCycleJoinVirtualOffset(st, 'g1', lessons4(), 4).offset, 2,
    '4a join offset = pre-join sessions');
  const due = calculateDuePaymentCycles([st], [mkGroup(600, 150)], lessons4(), []);
  assert.equal(due.length, 1, '4a one due cycle');
  assert.equal(due[0].amountDue, 300, '4a only sessions from joining are charged');
  assert.deepEqual(due[0].lessonIds, ['l3', 'l4'], '4a pre-join lessons not listed');

  // A pending record minted at the full package price must not
  // re-inflate the joiner to 600.
  const duePend = calculateDuePaymentCycles(
    [st], [mkGroup(600, 150)], lessons4(), [pendingFull(600, ['l3', 'l4'])]);
  assert.equal(duePend[0]?.amountDue, 300, '4a full-price record capped at prorated gross');
  assert.equal(duePend[0]?.originalAmountDue, 300, '4a fee line is the prorated gross');

  // Portal agrees.
  const snap: any = buildParentPortalSnapshotForStudent(
    st, mkGroup(600, 150), lessons4(), [mkGroup(600, 150)], [], []);
  assert.equal(snap.payment.amountDue, 300, '4a portal charges from joining only');
  assert.equal(snap.payment.cycleTotal, 300, '4a portal fee is prorated');
}

// (4b) Upfront joiner, first attended lesson done: the remaining
// share from joining (300) is due, not the full package.
{
  const st = mkStudent({ joinedDate: '2026-11-15', paymentDueTiming: 'upfront' });
  const lessons = lessons4().slice(0, 3);
  const due = calculateDuePaymentCycles([st], [mkGroup(600, 150)], lessons, []);
  assert.equal(due[0]?.amountDue, 300, '4b upfront joiner owes from-joining share');
  const snap: any = buildParentPortalSnapshotForStudent(
    st, mkGroup(600, 150), lessons, [mkGroup(600, 150)], [], []);
  assert.equal(snap.payment.amountDue, 300, '4b portal upfront joiner share');
  assert.equal(snap.payment.cycleTotal, 300, '4b portal fee prorated');
}

// (4c) Joined BEFORE the cycle, absent sessions 1-2, attended 3-4:
// those sessions were available — existing full-cycle rule stands.
{
  const st = mkStudent({ joinedDate: '2026-10-01' });
  assert.equal(
    getMidCycleJoinVirtualOffset(st, 'g1', lessons4(), 4).offset, 0,
    '4c no join offset when earlier sessions postdate joining');
  const due = calculateDuePaymentCycles([st], [mkGroup(600, 150)], lessons4(), []);
  assert.equal(due[0]?.amountDue, 600, '4c absent early sessions stay billable');
}

// (5) Finance strip = dues list summary: a mid-cycle pending record
// (on_completion) is not due in the list, so the strip total is 0 —
// no early due from standalone records.
{
  const lessons = [lesson('l1', '2026-12-07', 1), lesson('l2', '2026-12-14', 2)];
  const pend: any = {
    id: 'pend', studentId: 's1', groupId: 'g1', status: 'pending',
    amountDue: 600, amountPaid: 0, bundleSize: 4, lessonIds: ['l1', 'l2'],
    lessonDates: ['07/12/2026 (Session 1/4)', '14/12/2026 (Session 2/4)'],
  };
  const due = calculateDuePaymentCycles([mkStudent()], [mkGroup(600, 150)], lessons, [pend]);
  assert.equal(due.length, 0, '5 mid-cycle is not due in the list');
  assert.equal(summarizeDueCyclesForBanner(due).total, 0, '5 strip total matches the list');
  const dash = readFileSync(
    new URL('../components/finance/FinanceDashboard.tsx', import.meta.url), 'utf8');
  assert.ok(dash.includes('summarizeDueCyclesForBanner(dueCycles)'),
    '5 dashboard strip summarizes dueCycles like the dues list');
  assert.ok(!dash.includes('calculateStudentDueBannerTotals'),
    '5 dashboard strip no longer counts standalone early records');
}

// (13) Shared selector: same snapshot arrays return the identical
// result object (one computation); a new payments array recomputes
// with the identical financial result.
{
  const students = [mkStudent()];
  const groups = [mkGroup(600, 150)];
  const lessons = lessons4();
  const payments: any[] = [];
  const first = selectDuePaymentCycles(students, groups, lessons, payments);
  const second = selectDuePaymentCycles(students, groups, lessons, payments);
  assert.equal(first, second, '13 same snapshot shares one computation');
  assert.equal(first[0]?.amountDue, 600, '13 result unchanged');
  const third = selectDuePaymentCycles(students, groups, lessons, [...payments]);
  assert.notEqual(third, first, '13 new snapshot recomputes');
  assert.deepEqual(
    third.map(c => c.amountDue), first.map(c => c.amountDue),
    '13 financial result identical after recompute');
  // Render callers go through the selector, not the raw engine.
  for (const rel of [
    '../components/BottomNav.tsx',
    '../components/desktop/DesktopSidebar.tsx',
    '../components/PaymentAlertsCard.tsx',
    '../components/SmartDailySummaryWidget.tsx',
    '../components/finance/FinanceView.tsx',
    '../components/finance/FinanceDashboard.tsx',
    '../components/finance/FinanceStudentPayments.tsx',
  ]) {
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
    // Cue1: nav/home render callers use the deferred hook (which
    // derives through the same shared selector on idle); finance
    // keeps the synchronous selector.
    assert.ok(
      src.includes('selectDuePaymentCycles') || src.includes('useDuePaymentCycles'),
      `13 ${rel} uses shared selector (directly or via deferred hook)`);
    assert.ok(!/[^a-zA-Z]calculateDuePaymentCycles\(/.test(src),
      `13 ${rel} does not recompute dues directly`);
  }
}

console.log('d16Money20261224: all assertions passed');
