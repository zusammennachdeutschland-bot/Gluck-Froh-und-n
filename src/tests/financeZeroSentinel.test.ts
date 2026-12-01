import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  resolveHistoricalLessonFeeForStudent,
  corroboratedPerLessonFee,
  isInventedStored200Fee,
  cleanInvented200FeesForLesson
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
const appContext = read('src/context/AppContext.tsx');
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
    appContext.includes('cleanInvented200FeesForLesson(l, students, healedGroups)'),
    'the one-time startup healing must clean invented 200s'
  );
});

check('P2-6: PaymentAlertsCard no longer claims the app assumes 2400', () => {
  assert.ok(!alerts.includes('2400'), 'no 2400 anywhere in the alerts card');
  assert.ok(!alerts.includes('assumes 2400'), 'the false hint must be gone');
  assert.ok(alerts.includes('مش بيحسب أي مبلغ'), 'the hint must say the app charges nothing without a price');
});

check('P2-4: portal shows an honest "fee not set yet" state, not a bare pending badge', () => {
  assert.ok(portal.includes('paymentNoPrice'), 'the page must compute a no-price state');
  assert.ok(portal.includes("paymentNoPrice: 'الرسوم لم تُحدَّد بعد'"), 'Arabic no-price label must exist');
  assert.ok(portal.includes("paymentNoPrice: 'Gebühr noch nicht festgelegt'"), 'German no-price label must exist');
  assert.ok(portal.includes("paymentNoPrice: 'Fee not set yet'"), 'English no-price label must exist');
  assert.ok(portal.includes('paymentNoPriceSub'), 'the explanation line must exist');
  assert.ok(
    portal.includes('dto.payment.amountDue <= 0'),
    'the no-price state must key on a 0/missing amount'
  );
  assert.ok(
    portal.includes('dto.payment.amountDue > 0 ? ('),
    'the "I paid" button must stay gated on a real amount due'
  );
});

console.log('All finance zero-sentinel tests passed.');
