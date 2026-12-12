import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  resolveHistoricalLessonFeeForStudent,
  corroboratedPerLessonFee,
  isInventedStored200Fee,
  cleanInvented200FeesForLesson,
  convertPaidOnZeroEntriesToPending
} from '../utils/paymentUtils';
import { resolveEffectiveLessonPaid } from '../utils/lessonUtils';

// Finance / 0-sentinel fixes (P2-3, P2-4, P2-5, P2-6 — re-review
// 2026-12-01). Invariant: 0 means "no price", never "0 due" and never a
// real price — a genuinely free lesson is 'exempted'. A stored 200 is
// treated as invented ONLY when no price on record could have produced it
// (see isInventedStored200Fee); anything else is left alone.
// Run with:
//   npx tsx src/tests/financeZeroSentinel.test.ts

console.log('--- Running Finance Zero-Sentinel Tests (P2-3/4/5/6) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const noPriceGroup: any = { id: 'g_old', name: 'Old Group', sessionCount: 4 };
const pricedGroup800: any = { id: 'g_old', name: 'Old Group', sessionCount: 4, monthlyPackagePrice: 800 };
const pricedGroup1000: any = { id: 'g_old', name: 'Old Group', sessionCount: 4, monthlyPackagePrice: 1000 };
const stNoHistory: any = { id: 'st_1', name: 'Ahmed' };
const stHistory800: any = { id: 'st_1', name: 'Ahmed', groupHistory: [{ groupId: 'g_old', amountDue: 800, bundleSize: 4 }] };
const stHistory200ps: any = { id: 'st_1', name: 'Ahmed', groupHistory: [{ groupId: 'g_old', pricePerSession: 200 }] };
const stHistoryEmpty: any = { id: 'st_1', name: 'Ahmed', groupHistory: [{ groupId: 'g_old', leftDate: '2026-11-01' }] };

const lessonWith = (over: any = {}): any => ({
  id: 'l1',
  date: '2026-11-15',
  groupId: 'g_old',
  groupName: 'Old Group',
  ...over
});

// ------------------------------------------------------- P2-5: the resolver
check('P2-5: stored unpaid 200 with no price anywhere => fee null (unresolved, never billed)', () => {
  const lesson = lessonWith({
    studentPayments: { st_1: { studentId: 'st_1', paymentStatus: 'pending', amountPaid: 0, amountDue: 200 } }
  });
  const resolved = resolveHistoricalLessonFeeForStudent(lesson, stNoHistory, noPriceGroup);
  assert.equal(resolved.fee, null);
});

check('P2-5: stored 200 + groupHistory 800/4 => real 200, kept', () => {
  const lesson = lessonWith({
    studentPayments: { st_1: { studentId: 'st_1', paymentStatus: 'pending', amountPaid: 0, amountDue: 200 } }
  });
  const resolved = resolveHistoricalLessonFeeForStudent(lesson, stHistory800, noPriceGroup);
  assert.equal(resolved.fee, 200);
});

check('P2-5: stored 200 + current group price 800/4 => real 200, kept', () => {
  const lesson = lessonWith({
    studentPayments: { st_1: { studentId: 'st_1', paymentStatus: 'pending', amountPaid: 0, amountDue: 200 } }
  });
  const resolved = resolveHistoricalLessonFeeForStudent(lesson, stNoHistory, pricedGroup800);
  assert.equal(resolved.fee, 200);
});

check('P2-5: stored 200 already paid (amountPaid 200) => fee 0, entry untouched', () => {
  const lesson = lessonWith({
    studentPayments: { st_1: { studentId: 'st_1', paymentStatus: 'paid', amountPaid: 200, amountDue: 200 } }
  });
  const resolved = resolveHistoricalLessonFeeForStudent(lesson, stNoHistory, noPriceGroup);
  assert.equal(resolved.fee, 0);
});

check('P2-5: stored 250 with no price => 250 (only the 200 constant is distrusted)', () => {
  const lesson = lessonWith({
    studentPayments: { st_1: { studentId: 'st_1', paymentStatus: 'pending', amountPaid: 0, amountDue: 250 } }
  });
  const resolved = resolveHistoricalLessonFeeForStudent(lesson, stNoHistory, noPriceGroup);
  assert.equal(resolved.fee, 250);
});

check('P2-5: stored 200 + group price 1000 (250/lesson) => 200 kept (ambiguous, left alone)', () => {
  const lesson = lessonWith({
    studentPayments: { st_1: { studentId: 'st_1', paymentStatus: 'pending', amountPaid: 0, amountDue: 200 } }
  });
  const resolved = resolveHistoricalLessonFeeForStudent(lesson, stHistoryEmpty, pricedGroup1000);
  assert.equal(resolved.fee, 200);
});

check('P2-5: partial payment against a stored 200 => remainder kept (real money may have moved)', () => {
  const lesson = lessonWith({
    studentPayments: { st_1: { studentId: 'st_1', paymentStatus: 'partial', amountPaid: 100, amountDue: 200 } }
  });
  const resolved = resolveHistoricalLessonFeeForStudent(lesson, stNoHistory, noPriceGroup);
  assert.equal(resolved.fee, 100);
});

check('P2-5: lesson.amountDue 200 uncorroborated => null; corroborated => 200', () => {
  const bare = lessonWith({ amountDue: 200 });
  assert.equal(resolveHistoricalLessonFeeForStudent(bare, stNoHistory, noPriceGroup).fee, null);
  assert.equal(resolveHistoricalLessonFeeForStudent(bare, stNoHistory, pricedGroup800).fee, 200);
});

check('P2-5: report-shape entry amountDue 200 uncorroborated => null', () => {
  const lesson = lessonWith({
    report: { studentPayments: { st_1: { status: 'pending', amountDue: 200, amountPaid: 0 } } }
  });
  const resolved = resolveHistoricalLessonFeeForStudent(lesson, stNoHistory, noPriceGroup);
  assert.equal(resolved.fee, null);
});

check('P2-5: stored 200 + history pricePerSession 200 => real 200, kept', () => {
  const lesson = lessonWith({
    studentPayments: { st_1: { studentId: 'st_1', paymentStatus: 'pending', amountPaid: 0, amountDue: 200 } }
  });
  const resolved = resolveHistoricalLessonFeeForStudent(lesson, stHistory200ps, noPriceGroup);
  assert.equal(resolved.fee, 200);
});

check('P2-5: corroboratedPerLessonFee — null with no price, 200 from history or group', () => {
  const lesson = lessonWith({});
  assert.equal(corroboratedPerLessonFee(lesson, stNoHistory, noPriceGroup), null);
  assert.equal(corroboratedPerLessonFee(lesson, stHistory800, noPriceGroup), 200);
  assert.equal(corroboratedPerLessonFee(lesson, stNoHistory, pricedGroup800), 200);
  assert.equal(isInventedStored200Fee(200, 0, lesson, stNoHistory, noPriceGroup), true);
  assert.equal(isInventedStored200Fee(200, 0, lesson, stHistory800, noPriceGroup), false);
  assert.equal(isInventedStored200Fee(200, 200, lesson, stNoHistory, noPriceGroup), false);
  assert.equal(isInventedStored200Fee(250, 0, lesson, stNoHistory, noPriceGroup), false);
});

// ------------------------------------------------------- P2-5: the cleaner
check('P2-5 cleaner: unpaid 200s + lesson amountDue 200, no price => all zeroed', () => {
  const lesson = lessonWith({
    amountDue: 200,
    studentPayments: { st_1: { studentId: 'st_1', paymentStatus: 'pending', amountPaid: 0, amountDue: 200 } },
    report: { studentPayments: { st_1: { status: 'pending', amount: 200 } } }
  });
  const { lesson: cleaned, cleanedEntries } = cleanInvented200FeesForLesson(lesson, [stNoHistory], [noPriceGroup]);
  assert.equal(cleanedEntries, 3);
  assert.equal(cleaned.amountDue, 0);
  assert.equal((cleaned.studentPayments as any).st_1.amountDue, 0);
  assert.equal((cleaned.report as any).studentPayments.st_1.amount, 0);
  assert.equal((cleaned.studentPayments as any).st_1.paymentStatus, 'pending');
});

check('P2-5 cleaner: paid 200 entries are untouched', () => {
  const lesson = lessonWith({
    amountDue: 200,
    studentPayments: { st_1: { studentId: 'st_1', paymentStatus: 'paid', amountPaid: 200, amountDue: 200 } }
  });
  const { lesson: cleaned, cleanedEntries } = cleanInvented200FeesForLesson(lesson, [stNoHistory], [noPriceGroup]);
  assert.equal(cleanedEntries, 0);
  assert.equal(cleaned, lesson);
});

check('P2-5 cleaner: corroborated 200s and non-200 amounts are untouched', () => {
  const lesson = lessonWith({
    amountDue: 200,
    studentPayments: {
      st_1: { studentId: 'st_1', paymentStatus: 'pending', amountPaid: 0, amountDue: 200 },
      st_2: { studentId: 'st_2', paymentStatus: 'pending', amountPaid: 0, amountDue: 250 }
    }
  });
  const students = [stNoHistory, { id: 'st_2', name: 'Sara' }];
  const { lesson: cleaned, cleanedEntries } = cleanInvented200FeesForLesson(lesson, students, [pricedGroup800]);
  assert.equal(cleanedEntries, 0);
  assert.equal(cleaned, lesson);
  assert.equal((cleaned.studentPayments as any).st_2.amountDue, 250);
});

check('P2-5 cleaner: idempotent — second run changes nothing', () => {
  const lesson = lessonWith({
    amountDue: 200,
    studentPayments: { st_1: { studentId: 'st_1', paymentStatus: 'pending', amountPaid: 0, amountDue: 200 } }
  });
  const first = cleanInvented200FeesForLesson(lesson, [stNoHistory], [noPriceGroup]);
  assert.equal(first.cleanedEntries, 2);
  const second = cleanInvented200FeesForLesson(first.lesson, [stNoHistory], [noPriceGroup]);
  assert.equal(second.cleanedEntries, 0);
  assert.equal(second.lesson, first.lesson);
});

// ------------------------------------------------- P2-16: deleted group => ambiguous, left alone
check('P2-16 cleaner: a 200 in a lesson whose group is deleted is AMBIGUOUS, left alone', () => {
  const lesson = lessonWith({
    amountDue: 200,
    studentPayments: { st_1: { studentId: 'st_1', paymentStatus: 'pending', amountPaid: 0, amountDue: 200 } },
    report: { studentPayments: { st_1: { status: 'pending', amount: 200 } } }
  });
  // g_old is NOT in the groups array at all — the group was deleted, so
  // no price on record can corroborate the fee, but that proves nothing:
  // an original student has no groupHistory entry, so a REAL 200 (e.g. an
  // 800/4 package) would read as "invented". Leave the whole lesson alone.
  const { lesson: cleaned, cleanedEntries } = cleanInvented200FeesForLesson(lesson, [stNoHistory], []);
  assert.equal(cleanedEntries, 0);
  assert.equal(cleaned, lesson);
  assert.equal(cleaned.amountDue, 200);
});

check('P2-16 cleaner: a private lesson (no groupId) still cleans an uncorroborated 200', () => {
  const lesson = lessonWith({
    groupId: undefined,
    groupName: undefined,
    amountDue: 200,
    studentPayments: { st_1: { studentId: 'st_1', paymentStatus: 'pending', amountPaid: 0, amountDue: 200 } }
  });
  const { lesson: cleaned, cleanedEntries } = cleanInvented200FeesForLesson(lesson, [stNoHistory], []);
  assert.equal(cleanedEntries, 2);
  assert.equal(cleaned.amountDue, 0);
  assert.equal((cleaned.studentPayments as any).st_1.amountDue, 0);
});

// ------------------------------------------------------- P2-6: paid-on-0 -> pending
check('P2-6: convertPaidOnZeroEntriesToPending flips paid/0/0 to pending, keeps real payments (canonical shape)', () => {
  const map: any = {
    st_1: { studentId: 'st_1', paymentStatus: 'paid', amountPaid: 0, amountDue: 0 },
    st_2: { studentId: 'st_2', paymentStatus: 'paid', amountPaid: 200, amountDue: 200 },
    st_3: { studentId: 'st_3', paymentStatus: 'paid', amountPaid: 0, amountDue: 200 },
    st_4: { studentId: 'st_4', paymentStatus: 'pending', amountPaid: 0, amountDue: 0 }
  };
  const { map: out, convertedIds } = convertPaidOnZeroEntriesToPending(map, false);
  assert.deepEqual(convertedIds, ['st_1']);
  assert.equal((out as any).st_1.paymentStatus, 'pending');
  assert.equal((out as any).st_1.amountPaid, 0);
  assert.equal((out as any).st_2.paymentStatus, 'paid');
  assert.equal((out as any).st_3.paymentStatus, 'paid');
  assert.equal((out as any).st_4.paymentStatus, 'pending');
  assert.notEqual(out, map);
});

check('P2-6: convertPaidOnZeroEntriesToPending flips the report shape, never touches an exempted lesson', () => {
  const map: any = {
    st_1: { status: 'paid', amount: 0 },
    st_2: { status: 'paid', amount: 150 }
  };
  const { map: out, convertedIds } = convertPaidOnZeroEntriesToPending(map, false);
  assert.deepEqual(convertedIds, ['st_1']);
  assert.equal((out as any).st_1.status, 'pending');
  assert.equal((out as any).st_1.amount, 0);
  assert.equal((out as any).st_2.status, 'paid');
  const exempted = convertPaidOnZeroEntriesToPending(map, true);
  assert.deepEqual(exempted.convertedIds, []);
  assert.equal(exempted.map, map);
  const cleanInput: any = { st_2: { status: 'paid', amount: 150 } };
  const clean = convertPaidOnZeroEntriesToPending(cleanInput, false);
  assert.deepEqual(clean.convertedIds, []);
  assert.equal(clean.map, cleanInput);
});

// ------------------------------------------------- P2-3: offline default, price-aware
check('P2-3: offline fresh lesson with no priced student does NOT default to paid', () => {
  assert.equal(
    resolveEffectiveLessonPaid({ type: 'offline', status: 'scheduled' }, ['s1'], false),
    false
  );
  assert.equal(
    resolveEffectiveLessonPaid({ type: 'offline', status: 'scheduled' }, ['s1'], true),
    true
  );
  assert.equal(
    resolveEffectiveLessonPaid({ type: 'offline', status: 'scheduled' }, ['s1']),
    true,
    'unknown price-awareness keeps the old behaviour (backward compatible)'
  );
  assert.equal(
    resolveEffectiveLessonPaid(
      { type: 'offline', status: 'scheduled', studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 200 } } },
      ['s1'],
      false
    ),
    true,
    'an explicit paid entry still wins even with no priced student'
  );
});

// ------------------------------------------------------------- wiring pins
// Since the AppContext split (2026-12-11), the provider code lives in
// src/context/domains/*.ts with AppContext.tsx as a thin composition root.
// These pins check the split code as one combined source, so a pin keeps
// working whichever domain file now holds the mechanism.
const appContext = [
  'src/context/AppContext.tsx',
  'src/context/domains/core.ts',
  'src/context/domains/lessons.ts',
  'src/context/domains/finance.ts',
  'src/context/domains/sync.ts',
  'src/context/domains/grain.ts',
  'src/context/domains/portal.ts',
  'src/context/domains/financeMath.ts',
  'src/context/domains/shared.ts',
  'src/context/domains/ctx.ts',
].map((f) => read(f)).join('\n');
const finance = read('src/components/finance/FinanceStudentPayments.tsx');
const reports = read('src/components/ReportsView.tsx');
const modal = read('src/components/LessonControlModal.tsx');
const alerts = read('src/components/PaymentAlertsCard.tsx');
const portal = read('src/pages/ParentPortalPage.tsx');
const lessonUtils = read('src/utils/lessonUtils.ts');

check('P2-3: Finance WhatsApp notice blocks a 0 amount (not just undefined/null)', () => {
  assert.ok(
    finance.includes('lesson.amountDue === undefined || lesson.amountDue === null || lesson.amountDue <= 0'),
    'handleSingleLessonWhatsApp must block amountDue <= 0'
  );
});

check('P2-3: Finance mark-paid paths block a 0 amount', () => {
  assert.ok(
    finance.includes('if (lesson.amountDue === undefined || lesson.amountDue === null || lesson.amountDue <= 0)'),
    'handleMarkSingleLessonPaid must block amountDue <= 0'
  );
  assert.ok(
    finance.includes('if ((item.amountDue ?? 0) <= 0)'),
    'handleMarkPaid (cycle) must block amountDue <= 0'
  );
  assert.ok(
    reports.includes('if (lesson.amountDue === undefined || lesson.amountDue === null || lesson.amountDue <= 0)'),
    'ReportsView handleMarkAsPaid must block amountDue <= 0'
  );
});

check('P2-3: updateLessonPaymentStatus refuses paid-at-0 at the choke point', () => {
  assert.ok(
    appContext.includes("if (status === 'paid' && finalPaid <= 0)"),
    'the guard must key on the final recorded amount, not only on a missing amount'
  );
  assert.ok(
    !appContext.includes('A price of 0 is a real (free) lesson'),
    'the stale "0 is a free lesson" comment must be gone'
  );
});

check('P2-3: markCyclePaymentPaid refuses a zero cycle', () => {
  assert.ok(
    appContext.includes('if ((data.amountDue ?? 0) <= 0 && (data.amountPaid ?? 0) <= 0)'),
    'markCyclePaymentPaid must refuse a 0/0 cycle'
  );
});

check('P2-3: report-modal toggle never writes paid-at-0', () => {
  assert.ok(
    modal.includes('if (markPaid && fee <= 0)'),
    'per-student toggle must refuse a 0 fee'
  );
  assert.ok(
    modal.includes("const stMarkPaid = markPaid && studentAttendance[st.id] !== 'absent' && fee > 0;"),
    'mark-all must skip fee-less students'
  );
  assert.ok(
    modal.includes('if (!isGroup && singleEffectiveMarkPaid && singleAmount <= 0)'),
    'single toggle must refuse a 0 amount'
  );
});

check('P2-3: offline default is fee-gated in the resolver, the pre-fill and the display', () => {
  assert.ok(
    modal.includes('entry?.status || (isOfflineLesson && fee > 0 ? \'paid\' : \'pending\')'),
    'resolveAbsentSafeStudentPayment must only default paid when fee > 0'
  );
  assert.ok(
    modal.includes('knownAbsentAtOpen(st.id) || fee <= 0'),
    'the offline pre-fill must leave fee-less students pending'
  );
  assert.ok(
    lessonUtils.includes('hasPricedStudent?: boolean'),
    'resolveEffectiveLessonPaid must accept price-awareness'
  );
  assert.ok(
    modal.includes('groupStudents.some((st) => getCollectionFeeForStudent(st) > 0)'),
    'the modal must pass price-awareness to the effective-paid rule'
  );
});

check('P2-5: startup healing runs the stored-200 cleanup', () => {
  assert.ok(
    appContext.includes('cleanInvented200FeesForLesson(l, ctx.students, healedGroups)'),
    'the one-time startup healing must clean invented 200s'
  );
});

check('P2-6: PaymentAlertsCard no longer claims the app assumes 2400', () => {
  assert.ok(!alerts.includes('2400'), 'no 2400 anywhere in the alerts card');
  assert.ok(!alerts.includes('assumes 2400'), 'the false hint must be gone');
  assert.ok(alerts.includes('مش بيحسب أي مبلغ'), 'the hint must say the app charges nothing without a price');
});

check('P2-6: saveLessonReport converts old paid-on-0 entries at the choke point', () => {
  assert.ok(
    appContext.includes('convertPaidOnZeroEntriesToPending(report.studentPayments as any, isExemptedLesson)'),
    'saveLessonReport must convert the report map before storing'
  );
  assert.ok(
    appContext.includes('convertPaidOnZeroEntriesToPending(reportToStore.studentPayments as any, isExemptedLesson)'),
    'the stored report map must be converted too'
  );
  assert.ok(
    appContext.includes('normalizeStudentPaymentsForLesson(reportPaymentsForSave as any, ctx.students, targetLesson.amountDue ?? 0)'),
    'the normalized top-level map must come from the converted map'
  );
  assert.ok(
    appContext.includes('report: reportToStoreFinal'),
    'the stored report must carry the converted map'
  );
  assert.ok(
    appContext.includes('const stPayChoice = reportPaymentsForSave?.[st.id];'),
    'the payment-record updater must read the converted map (a paid/0 entry must not create a paid bundle record)'
  );
  assert.ok(
    appContext.includes('const stPayChoice = reportPaymentsForSave?.[s.id];'),
    'the student status update must read the converted map'
  );
});

check('P2-6: modal save passes the exempted flag to the resolver and converts old entries on open', () => {
  assert.ok(
    modal.includes('isExempted?: boolean'),
    'resolveAbsentSafeStudentPayment must accept the exempted flag'
  );
  assert.ok(
    modal.includes("if (status === 'paid' && amount <= 0 && !isExempted)"),
    'the resolver must return a paid-on-0 entry to pending unless exempted'
  );
  assert.ok(
    modal.includes('isOldPaidOnZero'),
    'buildInitialStudentPayments must convert old paid-on-0 entries on open'
  );
});

check('P2-15: markCyclePaymentPaid settlement branch skips a 0-amount pending record', () => {
  // N12 (third-pass 2026-12-07): the branch is additionally gated on the
  // cycle being fully settled — the amountDue > 0 guard it pins is intact.
  assert.ok(
    appContext.includes('if (recordFullySettled && (p.amountDue ?? 0) > 0 && shouldSettlePendingCycleRecord('),
    'the settlement branch must skip records with amountDue <= 0'
  );
});

check('P2-4: portal shows an honest "fee not set yet" state, not a bare pending badge', () => {
  assert.ok(portal.includes('paymentNoPrice'), 'the page must compute a no-price state');
  assert.ok(portal.includes("paymentNoPrice: 'الرسوم لم تُحدَّد بعد'"), 'Arabic no-price label must exist');
  assert.ok(portal.includes("paymentNoPrice: 'Gebühr noch nicht festgelegt'"), 'German no-price label must exist');
  assert.ok(portal.includes("paymentNoPrice: 'Fee not set yet'"), 'English no-price label must exist');
  assert.ok(portal.includes('paymentNoPriceSub'), 'the explanation line must exist');
  assert.ok(
    portal.includes('paymentAmountDue <= 0'),
    'the no-price state must key on a 0/missing amount'
  );
  assert.ok(
    portal.includes('paymentAmountDue > 0 ? ('),
    'the "I paid" button must stay gated on a real amount due'
  );
});

console.log('All finance zero-sentinel tests passed.');
