import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getAdvanceBadgeInfo,
  getDuePaymentRemindersUi,
  selectUnpaidSingleLessons,
  summarizeDueCyclesForBanner,
} from '../utils/moneyUi20261215';
import { findCycleCoverage, ingestParsedTransfers, markDetectedConfirmed } from '../services/autoPaymentDetectionService';
import { normalizeTransferReference, validateAiTransferJson } from '../utils/transferMessageAiParser';
import { parseVodafoneCashSms } from '../utils/vodafoneCashSmsParser';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';

// 2026-12-15 review, money UI/reminders/banner stream:
// P2-9, P2-12, P2-13, P2-14, P2-15, P2-18, P3-37, P3-45.
// Run: npx tsx src/tests/review11MoneyUi20261215.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};
const checkAsync = async (name: string, fn: () => Promise<void>) => {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};

// ---------------------------------------------------------------- P2-9
check('P2-9: custom-priced cycle reminds even when the group is unpriced', () => {
  const student: any = {
    id: 's1', name: 'Kid', groupId: 'g1', status: 'active',
    paymentPlan: 'custom_bundle', bundleSize: 2, customBundlePrice: 500,
    parentPhone: '01000000001',
  };
  const group: any = { id: 'g1', name: 'G', sessionCount: 2, paymentCycle: 'monthly' }; // no price
  const lessons: any = [1, 2].map((i) => ({
    id: 'l' + i, groupId: 'g1', date: `2026-12-0${i}`, status: 'completed',
    sessionNumber: i, report: { studentAttendance: { s1: 'present' } },
  }));
  const reminders = getDuePaymentRemindersUi([student], [group], lessons, []);
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].amountDue, 500);
  // No price anywhere: still no reminder, never an invented amount.
  const unpriced: any = { ...student, paymentPlan: '4_lessons', customBundlePrice: undefined };
  assert.equal(getDuePaymentRemindersUi([unpriced], [group], lessons, []).length, 0);
  assert.ok(read('src/components/WhatsAppDispatchQueueModal.tsx').includes('getDuePaymentRemindersUi'));
});

// ---------------------------------------------------------------- P2-12
const single = (id: string, date: string, over: any = {}): any => ({
  id, studentId: 's1', studentName: 'Kid', date, status: 'completed',
  paymentStatus: 'pending', amountDue: 300, amountPaid: 0, ...over,
});
check('P2-12: one advance credit covers one single, the rest stay listed', () => {
  const lessons = [single('a', '2026-12-02'), single('b', '2026-12-03'), single('c', '2026-12-04')];
  const advance: any = {
    id: 'adv', studentId: 's1', status: 'paid', paymentType: 'advance_payment',
    bundleSize: 1, amountDue: 300, amountPaid: 300, paidDate: '2026-12-01', lessonIds: [],
  };
  const out = selectUnpaidSingleLessons({ lessons, payments: [advance], groups: [] });
  assert.deepEqual(out.map((l) => l.id).sort(), ['b', 'c']);
  // Credit bought after the lessons covers none of them.
  const late = { ...advance, paidDate: '2026-12-10' };
  assert.equal(selectUnpaidSingleLessons({ lessons, payments: [late], groups: [] }).length, 3);
});
check('P2-12: date signature hides one same-day lesson, not both', () => {
  const lessons = [single('a', '2026-12-02'), single('b', '2026-12-02')];
  const paidByDate: any = {
    id: 'p1', studentId: 's1', status: 'paid', amountDue: 300, amountPaid: 300,
    lessonIds: [], lessonDates: ['02/12/2026 (Session 1/1)'],
  };
  const out = selectUnpaidSingleLessons({ lessons, payments: [paidByDate], groups: [] });
  assert.equal(out.length, 1);
  // A record WITH lesson IDs covers exactly that lesson; the other
  // same-day lesson must not be hidden by its date.
  const paidById: any = { ...paidByDate, lessonIds: ['a'] };
  assert.deepEqual(
    selectUnpaidSingleLessons({ lessons, payments: [paidById], groups: [] }).map((l) => l.id),
    ['b']
  );
  assert.ok(read('src/components/finance/FinanceStudentPayments.tsx').includes('selectUnpaidSingleLessons'));
});

// ---------------------------------------------------------------- P2-13
check('P2-13: badge ignores duplicate and pre-join linked IDs', () => {
  const student: any = { id: 's1', name: 'Kid', groupId: 'g1', joinedDate: '2026-12-01' };
  const advance: any = {
    id: 'adv', studentId: 's1', groupId: 'g1', status: 'paid',
    paymentType: 'advance_payment', bundleSize: 4, amountDue: 800, amountPaid: 800,
    paidDate: '2026-12-01', lessonIds: ['pre', 'pre', 'x', 'x'],
  };
  const lessons: any = [
    { id: 'pre', groupId: 'g1', date: '2026-11-01', status: 'completed', report: { studentAttendance: { s1: 'present' } } },
    { id: 'x', groupId: 'g1', date: '2026-12-02', status: 'completed', report: { studentAttendance: { s1: 'present' } } },
    // Unlinked pre-join group lesson must not consume credit either.
    { id: 'pre2', groupId: 'g1', date: '2026-11-08', status: 'completed', report: { studentAttendance: { s1: 'present' } } },
  ];
  const info = getAdvanceBadgeInfo(student, 's1', [advance], lessons);
  assert.equal(info.usedLessons, 1);
  assert.equal(info.remainingAdvanceLessons, 3);
  // Same ID linked on a second advance record still counts once.
  const adv2: any = { ...advance, id: 'adv2', bundleSize: 2, lessonIds: ['x'] };
  const info2 = getAdvanceBadgeInfo(student, 's1', [advance, adv2], lessons);
  assert.equal(info2.totalAdvanceLessons, 6);
  assert.equal(info2.usedLessons, 1);
  assert.ok(read('src/components/finance/FinanceStudentPayments.tsx').includes('getAdvanceBadgeInfo'));
});

// ---------------------------------------------------------------- P2-14
check('P2-14: sibling coverage finds an exact subset greedy misses', () => {
  const cyc = (id: string, amt: number, sid: string): any => ({
    id, amountDue: amt, studentId: sid, lessonIds: [], lessonDates: [],
  });
  const cov = findCycleCoverage(1000, [cyc('a', 500, 's1'), cyc('b', 600, 's2'), cyc('c', 400, 's2')]);
  assert.deepEqual(cov.cycles.map((c) => c.id), ['b', 'c']);
  assert.equal(cov.total, 1000);
  // Oldest-first exact prefix still wins; no exact subset = partial;
  // overpay and zero-price behaviour unchanged.
  assert.deepEqual(
    findCycleCoverage(1100, [cyc('a', 500, 's1'), cyc('b', 600, 's2')]).cycles.map((c) => c.id),
    ['a', 'b']
  );
  assert.equal(findCycleCoverage(700, [cyc('a', 500, 's1'), cyc('b', 600, 's2')]).kind, 'partial');
  assert.equal(findCycleCoverage(2000, [cyc('a', 500, 's1')]).kind, 'overpay');
  assert.equal(findCycleCoverage(0, [cyc('a', 500, 's1')]).kind, 'none');
});

// ---------------------------------------------------------------- P2-15
check('P2-15: AI reference is normalized to the dedup form', () => {
  assert.equal(normalizeTransferReference(' AB-123 '), 'ab123');
  assert.equal(normalizeTransferReference('ab 123'), 'ab123');
  assert.equal(normalizeTransferReference('١٢٣٤٥'), '12345');
  const ai = validateAiTransferJson(
    JSON.stringify({
      channel: 'instapay', direction: 'inbound', amount: 500, currency: 'EGP',
      senderName: 'X', reference: ' AB-123 ', dateTime: null,
    }),
    'CIB',
    0
  );
  assert.equal(ai?.reference, 'ab123');
});
await checkAsync('P2-15: ingest dedups across reference formats; confirm matches legacy', async () => {
  let detected: any[] = [{
    id: 'AB-123', reference: 'AB-123', status: 'confirmed', detectedAtMs: Date.now(),
    source: 'instapay', amount: 500, senderName: 'X', senderNameNormalized: 'x',
    transferDateIso: '2026-12-01T10:00:00', senderId: 'CIB', confidence: 'unknown',
  }];
  const store: any = {
    loadDetected: async () => detected,
    saveDetected: async (l: any[]) => { detected = l; },
    loadMappings: async () => [],
    saveMappings: async () => {},
  };
  const summary = await ingestParsedTransfers(store, [{
    source: 'instapay', amount: 500, senderName: 'X', senderNameNormalized: 'x',
    reference: 'ab123', transferDateIso: '2026-12-01T10:00:00', senderId: 'CIB',
  } as any], [], []);
  assert.equal(summary.added, 0);
  assert.equal(summary.duplicates, 1);
  await markDetectedConfirmed(store, 'ab 123');
  assert.equal(detected[0].status, 'confirmed');
});

// ---------------------------------------------------------------- P2-18
check('P2-18: banner prorates partially-overlapping pending records', () => {
  const cyc = (id: string, amt: number, ids: string[], sid = 's1'): any => ({
    id, amountDue: amt, studentId: sid, lessonIds: ids, lessonDates: [],
  });
  // Derived cycle 800 over l1..l4 + standalone record 800 over l3..l6:
  // only l5,l6 are new money → 800 + 400, both records counted.
  assert.deepEqual(
    summarizeDueCyclesForBanner([cyc('a', 800, ['l1', 'l2', 'l3', 'l4']), cyc('b', 800, ['l3', 'l4', 'l5', 'l6'])]),
    { count: 2, total: 1200 }
  );
  // Fully overlapping: contributes nothing, not counted.
  assert.deepEqual(
    summarizeDueCyclesForBanner([cyc('a', 800, ['l1', 'l2']), cyc('b', 800, ['l1', 'l2'])]),
    { count: 1, total: 800 }
  );
  // Different students sharing a group lesson ID are not overlap.
  assert.deepEqual(
    summarizeDueCyclesForBanner([cyc('a', 800, ['l1'], 's1'), cyc('b', 800, ['l1'], 's2')]),
    { count: 2, total: 1600 }
  );
  // Money unity 2026-12-22: the card now totals the shared due
  // shares (cycles + standalone records), not due cycles only.
  assert.ok(read('src/components/PaymentAlertsCard.tsx').includes('summarizeStudentDueForBanner'));
});

// ---------------------------------------------------------------- P3-37
check('P3-37: Vodafone Cash DMY date is not misparsed as YMD', () => {
  const sms = (date: string) =>
    `تم استلام مبلغ 300 جنيه من رقم 01000000001 المسجل بإسم أحمد محمد على رقم محفظتك 01000000002. رصيدك الحالي: 1500.50 جنيه. تاريخ العملية: 14:42 ${date}. رقم العملية: 012345678901`;
  // Integrator: Team15 added a proximity window vs receive time
  // (-90d/+2d) so a far-off message date cannot become paidDate;
  // pass a realistic receive time instead of epoch 0.
  const receivedAt = new Date(2026, 10, 5, 15, 0).getTime();
  const dmy = parseVodafoneCashSms('VF-Cash', sms('05-11-2026'), receivedAt);
  assert.equal(dmy.ok && dmy.transfer.transferDateIso, '2026-11-05T14:42:00');
  const ymd = parseVodafoneCashSms('VF-Cash', sms('26-11-05'), receivedAt);
  assert.equal(ymd.ok && ymd.transfer.transferDateIso, '2026-11-05T14:42:00');
});

// ---------------------------------------------------------------- P3-45
check('P3-45: portal attendance never defaults a missing entry to present', () => {
  const student: any = { id: 's1', name: 'Kid', groupId: 'g1', status: 'active' };
  const group: any = {
    id: 'g1', name: 'G', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 1200,
  };
  const lesson = (id: string, date: string, att: any): any => ({
    id, groupId: 'g1', groupName: 'G', title: 'L', date, time: '09:00',
    sessionNumber: 1, status: 'completed', paymentStatus: 'pending',
    report: att === undefined ? {} : { studentAttendance: att },
  });
  const snap = buildParentPortalSnapshotForStudent(student, group, [
    lesson('l1', '2026-12-01', { s1: 'present' }),
    lesson('l2', '2026-12-02', { other: 'present' }), // no entry for s1
    lesson('l3', '2026-12-03', undefined), // no attendance recorded
    lesson('l4', '2026-12-04', { s1: 'absent' }),
  ], [group], [], []);
  assert.equal(snap.attendance.present, 1);
  assert.equal(snap.attendance.absent, 1);
  assert.equal(snap.attendance.last.length, 2);
});

console.log(`review11MoneyUi20261215: ${passed} checks passed`);
