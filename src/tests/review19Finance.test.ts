import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateStudentDueBannerTotals,
  computeStudentPaymentGains,
  defaultNewFinanceAccountId,
  installmentBookAmount,
  investmentCapitalBase,
  resolveInvestmentCapitalEdit,
} from '../services/financeService';
import { suggestTransferAccountId } from '../services/autoPaymentDetectionService';
import { createFinanceSnapshotScheduler } from '../services/financeSnapshotService';
import { confirmableCyclesForDayFilter } from '../components/finance/AutoPaymentDetectionCard';
import {
  calculateDuePaymentCycles,
  whatsappNoticeLessonCount,
  whatsappNoticeLessonDates,
} from '../utils/paymentUtils';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';

// Review19 finance lane: items 1,2,3,4,7,8,9,10,11,35,36,37.
// Run: npx tsx src/tests/review19Finance.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};

const day = (offset: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// ------------------------------------------------------------------ #1
check('#1: editing an investment account keeps the adjustment, never doubles', () => {
  // Capital 100000, balance adjustment +10000 folded into capital.
  const existing = { initialCapital: 110000, initialBalance: 100000 };
  // Rename only (field shows current capital, unchanged): no change.
  assert.deepEqual(resolveInvestmentCapitalEdit(existing, 110000),
    { initialCapital: 110000, initialBalance: 100000 },
    'unchanged capital must not wipe the adjustment or double the balance');
  // Deliberate raise to 120000: opening balance moves by the delta only.
  assert.deepEqual(resolveInvestmentCapitalEdit(existing, 120000),
    { initialCapital: 120000, initialBalance: 110000 });
  // Zeroing: capital 0, opening balance drops by the full capital.
  assert.deepEqual(resolveInvestmentCapitalEdit(existing, 0),
    { initialCapital: 0, initialBalance: -10000 });
  const modal = read('src/components/finance/modals/AddFinanceAccountModal.tsx');
  assert.ok(modal.includes('investmentCapitalBase(existingAccount).toString()'),
    'edit field seeds the CURRENT capital');
  assert.ok(modal.includes('resolveInvestmentCapitalEdit(existingAccount, balanceNum)'),
    'save applies the delta rule');
});

// ------------------------------------------------------------------ #2
check('#2: zeroed capital earns no return on the phantom opening balance', () => {
  assert.equal(investmentCapitalBase({ initialCapital: 0, initialBalance: 100000 }), 0,
    'recorded 0 capital is real');
  assert.equal(investmentCapitalBase({ initialBalance: 100000 }), 100000,
    'legacy account without initialCapital still falls back');
  assert.equal(investmentCapitalBase({ initialCapital: 110000, initialBalance: 100000 }), 110000);
  for (const f of [
    'src/components/finance/FinanceView.tsx',
    'src/components/finance/BankCard.tsx',
    'src/components/finance/FinanceAccounts.tsx',
    'src/components/finance/FinanceDashboard.tsx',
  ]) {
    assert.ok(!read(f).includes('initialCapital ||'), `${f} must not fall back on 0 capital`);
  }
  assert.ok(read('src/components/finance/FinanceView.tsx').includes('investmentCapitalBase(acc)'),
    'return base uses the recorded capital');
});

// ------------------------------------------------------------------ #3
check('#3: day filter never confirms hidden cycles, confirm button stays', () => {
  const selected = [{ id: 'c1' }, { id: 'c2' }];
  assert.deepEqual(
    confirmableCyclesForDayFilter(selected, [{ id: 'c1' }], '2026-12-17').map(c => c.id),
    ['c1'], 'hidden selected cycle is not confirmable');
  assert.deepEqual(
    confirmableCyclesForDayFilter(selected, [], '2026-12-17'), [],
    'filter hiding everything confirms nothing');
  assert.deepEqual(
    confirmableCyclesForDayFilter(selected, [{ id: 'c1' }], '').map(c => c.id),
    ['c1', 'c2'], 'no filter confirms the whole selection');
  const card = read('src/components/finance/AutoPaymentDetectionCard.tsx');
  assert.ok(card.includes('confirmableCyclesForDayFilter(selectedCyclesFor(transfer), visible, day)'),
    'handleConfirm records visible cycles only');
  assert.ok(card.includes('const hasDueCycles = familyAll.length > 0;'),
    'confirm button does not vanish when the filter hides all cycles');
  assert.ok(card.includes('hiddenSelectedCount'), 'hidden selections are named on the card');
});

// ------------------------------------------------------------------ #4
check('#4: in-progress cycle cannot duplicate a due cycle; future lessons excluded', () => {
  const group: any = {
    id: 'g1', name: 'Gruppe', grade: 'Grade 5', monthlyPackagePrice: 1600, sessionCount: 4,
    startingSessionNumber: 3, scheduleDays: [], type: 'online',
  };
  const student: any = {
    id: 's1', name: 'Ali', groupId: 'g1', grade: 'Grade 5', joinedDate: day(-90),
    parentName: 'P', parentPhone: '', studentPhone: '', documents: [], status: 'active',
  };
  const lessons: any[] = [3, 4].map((sessionNumber, i) => ({
    id: `l${sessionNumber}`, groupId: 'g1', groupName: 'Gruppe', title: 'Gruppe',
    date: day(-14 + i * 7), time: '10:00', type: 'online', status: 'completed',
    paymentStatus: 'pending', amountDue: 400, sessionNumber, totalSessionsInPackage: 4,
    grade: 'Grade 5', report: { studentAttendance: { s1: 'present' } },
  }));
  // Old paid payment OUTSIDE this group must not end first-cycle prorating.
  const payments: any[] = [{
    id: 'pay_old', studentId: 's1', studentName: 'Ali', groupId: 'g_old', groupName: 'Old',
    status: 'paid', amountDue: 800, amountPaid: 800, dueDate: day(-60), paidDate: day(-60),
    lessonIds: ['old_l1'],
  }];
  const due = calculateDuePaymentCycles([student], [group], lessons, payments)
    .filter(c => c.studentId === 's1' && c.groupId === 'g1');
  assert.equal(due.length, 1, 'one due cycle');
  assert.equal(due[0].amountDue, 800, 'prorated half cycle (sessions 3+4 of 4)');
  assert.equal(due[0].completedLessonDates?.length, 2, 'two real lessons');

  // A future-dated completed lesson does not complete a cycle.
  const group2: any = { ...group, startingSessionNumber: 1 };
  const lessons2: any[] = [1, 2, 3].map((sessionNumber, i) => ({
    ...lessons[0], id: `f${sessionNumber}`, sessionNumber, date: day(-21 + i * 7),
  }));
  lessons2.push({ ...lessons[0], id: 'f4', sessionNumber: 4, date: day(7) });
  const due2 = calculateDuePaymentCycles([student], [group2], lessons2, [])
    .filter(c => c.studentId === 's1');
  assert.equal(due2.length, 0, 'future completed lesson bills nobody today');

  const page = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.ok(page.includes("prorateGroupId ? p.groupId === prorateGroupId : !p.groupId"),
    'in-progress prorate scope mirrors the due list (old outside payment ignored)');
  assert.ok(page.includes('.filter(l => !dueLessonIds.has(l.id))'),
    'in-progress excludes lessons already in a due cycle');
  assert.ok(page.includes('if (lessonIso && lessonIso > todayStr) return false;'),
    'in-progress excludes future-dated completed lessons');
});

// ------------------------------------------------------------------ #7
check('#7: transfer receiving account is active + EGP, never silently redirected', () => {
  const accounts: any[] = [
    { id: 'usd_bank', type: 'bank', currency: 'USD', accountNumber: '1234' },
    { id: 'suspended_bank', type: 'bank', currency: 'EGP', isActive: false, accountNumber: '1234' },
    { id: 'egp_bank', type: 'bank', currency: 'EGP', accountNumber: '9999' },
    { id: 'egp_wallet', type: 'wallet', currency: 'EGP' },
  ];
  assert.equal(
    suggestTransferAccountId({ source: 'instapay', accountLast4: '1234' }, accounts),
    'egp_bank', 'last-4 match on USD/suspended accounts is skipped');
  assert.equal(
    suggestTransferAccountId({ source: 'vodafonecash' }, accounts), 'egp_wallet');
  assert.equal(
    suggestTransferAccountId({ source: 'instapay' }, accounts.slice(0, 2)), undefined,
    'no eligible account -> no suggestion');
  const card = read('src/components/finance/AutoPaymentDetectionCard.tsx');
  // Integrator: active check sanitized (isActive21 + not deleted).
  assert.ok(card.includes('isActive21(a.isActive)'), 'picker offers active accounts only');
  assert.ok(!card.includes('— الحساب الافتراضي —'), 'no hidden default destination option');
  assert.ok(card.includes('financeAccounts !== undefined && !accountFor(transfer)'),
    'confirm blocks when no eligible account is shown');
});

// ------------------------------------------------------------------ #9
check('#9: installment confirm shows the booked remainder, not the nominal rate', () => {
  assert.equal(installmentBookAmount(1000, 100, true), 100);
  assert.equal(installmentBookAmount(1000, 100, false), 100);
  const view = read('src/components/finance/FinanceInstallments.tsx');
  assert.ok(view.includes(
    "installmentBookAmount(instAmt, remAmt, paidCount + 1 >= totalCount && paidCount < totalCount).toLocaleString('en-US')"),
    'confirmation panel displays the amount that will be recorded');
});

// ----------------------------------------------------------------- #10
check('#10: partial payments count in day/week/month gains', () => {
  const today = day(0);
  const payments: any[] = [
    { id: 'p1', studentId: 's1', status: 'partial', amountDue: 1600, amountPaid: 800, paidDate: today, dueDate: today },
    { id: 'p2', studentId: 's2', status: 'paid', amountDue: 1600, amountPaid: 1600, paidDate: day(-3), dueDate: day(-3) },
    { id: 'p3', studentId: 's3', status: 'paid', amountDue: 1600, amountPaid: 0, discountAmount: 1600, paidDate: today, dueDate: today },
    { id: 'p4', studentId: 's4', status: 'exempted', paymentType: 'exemption', amountDue: 1600, amountPaid: 0, paidDate: today, dueDate: today },
    { id: 'p5', studentId: 's5', status: 'partial', amountDue: 1600, amountPaid: 500, paidDate: today, dueDate: today, deleted: true },
  ];
  const gains = computeStudentPaymentGains(payments, today);
  assert.equal(gains.dailyTotal, 800, 'partial 800 today is a gain today, not 0');
  assert.equal(gains.weeklyTotal, 2400);
  assert.equal(gains.monthlyTotal, today.substring(0, 7) === day(-3).substring(0, 7) ? 2400 : 800);
  assert.equal(gains.dailyPayments.length, 1, '0-paid/exempted/deleted never list as gains');
});

// ----------------------------------------------------------------- #11
check('#11: WhatsApp notice lists only real completed lessons with matching count', () => {
  const cycle: any = {
    cycleLength: 4,
    amountDue: 800,
    lessonIds: ['l3', 'l4'],
    lessonDates: [
      'حصة سابقة (Session 1/4)', 'حصة سابقة (Session 2/4)',
      '03/12/2026 (Session 3/4)', '10/12/2026 (Session 4/4)',
    ],
  };
  assert.deepEqual(whatsappNoticeLessonDates(cycle),
    ['03/12/2026 (Session 3/4)', '10/12/2026 (Session 4/4)'],
    'virtual slots never pose as completed lessons');
  assert.equal(whatsappNoticeLessonCount(cycle), 2,
    'half-cycle amount is described as 2 lessons, not 4');
  const withReal: any = { ...cycle, completedLessonDates: ['03/12/2026 (Session 3/4)', '10/12/2026 (Session 4/4)'] };
  assert.equal(whatsappNoticeLessonCount(withReal), 2);
  const page = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.ok(page.includes('whatsappNoticeLessonDates(item)'), 'notice uses real dates');
  assert.ok(page.includes('noticeLessonCount'), 'notice count matches the amount');
});

// ----------------------------------------------------------------- #35
check('#35: portal fee − discount − paid = due', () => {
  const group: any = {
    id: 'g1', name: 'Gruppe', grade: 'Grade 5', monthlyPackagePrice: 1600, sessionCount: 4,
    scheduleDays: [], type: 'online',
  };
  const student: any = {
    id: 's1', name: 'Ali', groupId: 'g1', grade: 'Grade 5', joinedDate: day(-90),
    parentName: 'P', parentPhone: '', studentPhone: '', documents: [], status: 'active',
  };
  const lessons: any[] = Array.from({ length: 4 }, (_, i) => ({
    id: `l${i + 1}`, groupId: 'g1', groupName: 'Gruppe', title: 'Gruppe',
    date: day(-28 + i * 7), time: '10:00', type: 'online', status: 'completed',
    paymentStatus: 'pending', amountDue: 400, sessionNumber: i + 1,
    totalSessionsInPackage: 4, grade: 'Grade 5',
    report: { studentAttendance: { s1: 'present' } },
  }));
  const payments: any[] = [{
    id: 'pay_disc', studentId: 's1', studentName: 'Ali', groupId: 'g1', groupName: 'Gruppe',
    status: 'pending', amountDue: 1600, amountPaid: 0, discountAmount: 400,
    dueDate: day(-7), lessonIds: lessons.map(l => l.id),
  }];
  const snap: any = buildParentPortalSnapshotForStudent(student, group, lessons, [group], [], payments);
  assert.equal(snap.payment.cycleTotal, 1600);
  assert.equal(snap.payment.cycleDiscount, 400, 'discount is published');
  assert.equal(snap.payment.cyclePaid, 0);
  assert.equal(snap.payment.amountDue, 1200);
  assert.equal(
    snap.payment.cycleTotal - snap.payment.cycleDiscount - snap.payment.cyclePaid,
    snap.payment.amountDue, 'portal numbers add up');
  assert.ok(read('src/pages/ParentPortalPage.tsx').includes('dto.payment.cycleDiscount'),
    'portal page shows the discount');
  assert.ok(read('src/api/expressApp.ts').includes('cycleDiscount'),
    'server DTO passes the discount through');
});

// ----------------------------------------------------------------- #36
check('#36: new installment/bill defaults to a live account only', () => {
  const accounts: any[] = [
    { id: 'suspended', isActive: false },
    { id: 'deleted_acc', deleted: true },
    { id: 'live_bank' },
  ];
  assert.equal(defaultNewFinanceAccountId(accounts), 'live_bank',
    'first account suspended -> preselect the live one');
  assert.equal(defaultNewFinanceAccountId(accounts.slice(0, 2)), '',
    'no live account -> nothing preselected, save stays blocked');
  for (const f of [
    'src/components/finance/modals/AddFinanceInstallmentModal.tsx',
    'src/components/finance/modals/AddFinanceRecurringModal.tsx',
  ]) {
    const src = read(f);
    assert.ok(src.includes('defaultNewFinanceAccountId(financeAccounts)'), `${f} seeds a live account`);
    assert.ok(src.includes('accountSelectable'), `${f} guards the saved account`);
  }
});

// ----------------------------------------------------------------- #37
check('#37: dues banner does not count a 0-EGP student', () => {
  const totals = calculateStudentDueBannerTotals(
    [
      { id: 'c_zero', studentId: 's_zero', amountDue: 0, lessonIds: ['l1'] },
      { id: 'c_real', studentId: 's_real', amountDue: 1200, lessonIds: ['l2'] },
    ] as any[],
    [] as any[]
  );
  assert.equal(totals.totalStudentsNeedingPayment, 1, 'only the student who owes money counts');
  assert.equal(totals.totalAmountDueFromStudents, 1200);
  const onlyZero = calculateStudentDueBannerTotals(
    [{ id: 'c_zero', studentId: 's_zero', amountDue: 0, lessonIds: ['l1'] }] as any[], [] as any[]);
  assert.equal(onlyZero.totalStudentsNeedingPayment, 0);
  assert.equal(onlyZero.totalAmountDueFromStudents, 0);
});

// ------------------------------------------------------------------ #8
const runAsync = async () => {
  // Older publish is slow, newer is fast: writes must land old -> new,
  // so the newest snapshot is what Firestore (and the MCP) ends with.
  const writes: string[] = [];
  const publish = async (snapshot: any): Promise<boolean> => {
    const label = snapshot.accounts[0].name;
    await new Promise(r => setTimeout(r, label === 'old' ? 40 : 1));
    writes.push(label);
    return true;
  };
  const scheduler = createFinanceSnapshotScheduler(publish as any, 0, [], 60000);
  const snap = (name: string): any => ({
    ownerUid: 'u1', updatedAt: new Date().toISOString(),
    accounts: [{ id: 'a1', name, computedBalance: name === 'old' ? 100 : 200 }],
  });
  scheduler.schedule(snap('old'));
  const first = scheduler.flush();
  scheduler.schedule(snap('new'));
  const second = scheduler.flush();
  await Promise.all([first, second]);
  assert.deepEqual(writes, ['old', 'new'],
    'older snapshot never overwrites the newer one');
  passed += 1;
  console.log('  ✓ #8: older finance snapshot cannot overwrite a newer one');
};

runAsync()
  .then(() => console.log(`review19Finance: ${passed} checks passed`))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
