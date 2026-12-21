/** Review23 round28 LESSONS/MONEY.
 * Lead: broader Number(amount…) reads in paymentUtils — grouped /
 * Arabic-digit recorded money read as 0 and boolean true read as an
 * invented 1 across advance-credit, prorate, startup reconcile, the
 * due-cycle core entry, forecast/reports, FIFO and repricing; plus
 * variant deleted/archived flags (deleted:'false' is live,
 * isDeleted/deletedAt/archived:'true' doesn't exist).
 * Missing/boolean money is 0 — never paid, never a notice.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round28LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import {
  advanceCreditCapacity, computeProratedFirstCycleAmountDue, resolveCycleBundleSize,
  planStartupIncomeReconcile, hasExplicitCustomStudentPlan, shouldRepairPendingRecordBundle,
  isQuickPayableRecord, resolveMarkCycleRecordScope, freshShareBundleSize,
  whatsappNoticeLessonCount, selectDueCycleForQuickPay, calculateDuePaymentCycles,
  calculateMonthlyIncomeForecast, getPaymentRecordNetRemaining, isPaymentRecordDueBy,
  getReportUnpaidContributions, isAdvanceCreditPaymentRecord, linkPaidLessonsToAdvanceCredit,
  getStudentAdvanceLessonCredits, applyAdvanceCreditCoverage, allocateAdvancePaymentFifo,
  shouldSkipFallbackPaymentMatch, removeStudentPaymentFromLessons,
  recalculatePendingPaymentsForGroupPriceChange, convertPaidOnZeroEntriesToPending,
  corroboratedPerLessonFee, isGrouplessPaidOnZeroLesson, sanitizePaymentLessonDates,
  calculateEstimatedPastDate, expandPaidLessonIdsToCycles,
} from '../utils/paymentUtils';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };

// 1. Advance-credit capacity / prorate / bundle readers.
eq(advanceCreditCapacity({ bundleSize: '٤' } as any), 4, 'advance: Arabic bundleSize is capacity');
eq(advanceCreditCapacity({ bundleSize: true } as any, { amountDue: 1600, cycleLength: 4 }), 0,
  'advance: boolean bundleSize invents no lesson');
eq(advanceCreditCapacity({ bundleSize: 0, advanceAmount: '1,600' } as any, { amountDue: 1600, cycleLength: 4 }), 4,
  'advance: grouped cash heals capacity');
eq(advanceCreditCapacity({ bundleSize: 0, amountPaid: '٨٠٠' } as any, { amountDue: '١٦٠٠', cycleLength: '٤' } as any), 2,
  'advance: Arabic cash + Arabic pricing heal capacity');
eq(advanceCreditCapacity({ bundleSize: 0, advanceAmount: true } as any, { amountDue: 400, cycleLength: 1 }), 0,
  'advance: boolean cash is 0, never paid');
eq(computeProratedFirstCycleAmountDue(1600, '٤' as any, '٢' as any, '٢' as any), 800,
  'prorate: Arabic size/offset/actual');
eq(computeProratedFirstCycleAmountDue(1600, true as any, 1, 1), null, 'prorate: boolean size is no package');
eq(computeProratedFirstCycleAmountDue(1600, 4, true as any, 2), null, 'prorate: boolean offset is no offset');
eq(resolveCycleBundleSize({ bundleSize: '٤' } as any), 4, 'bundle: Arabic explicit size');
eq(resolveCycleBundleSize({ bundleSize: true, lessonIds: ['l1', 'l2'] } as any), 2,
  'bundle: boolean explicit falls to covered lessons');
eq(resolveCycleBundleSize({}, '٨' as any), 8, 'bundle: Arabic fallback');
eq(resolveCycleBundleSize({ lessonDates: ['01/11/2026 (Session ٣/٤)'] }), 4, 'bundle: Arabic session label denominator');
eq(whatsappNoticeLessonCount({ lessonDates: [], lessonIds: [], cycleLength: '٤' } as any), 4,
  'notice count: Arabic cycleLength');
eq(whatsappNoticeLessonCount({ lessonDates: [], lessonIds: [123, ' 123 '] as any, cycleLength: 4 } as any), 1,
  'notice count: numeric/padded lesson id is one lesson');
eq(whatsappNoticeLessonCount({ lessonDates: [], lessonIds: [], cycleLength: true } as any), 1,
  'notice count: boolean cycleLength invents no lessons beyond floor 1');

// 2. Scope / fresh-share / repair / quick-pay / custom-plan readers.
deep(resolveMarkCycleRecordScope(
  { amountDue: '1,600', amountPaid: '٤٠٠', discountAmount: '100', bundleSize: '٤', lessonIds: ['l1', 'l2', 'l3', 'l4'], status: 'partial' } as any,
  { amountDue: '٥٥٠', lessonIds: ['l1', 'l2'] } as any),
  { effectiveAmountDue: 1050, bundleSize: 2, scopeChanged: true, shrink: true },
  'mark scope: grouped/Arabic money implied gross');
eq(resolveMarkCycleRecordScope(
  { amountDue: 1600, amountPaid: true, discountAmount: true, bundleSize: 4, lessonIds: ['l1'] } as any,
  { amountDue: 400, lessonIds: ['l1'], bundleSize: true } as any).effectiveAmountDue, 1600,
  'mark scope: boolean money/bundle changes nothing');
eq(freshShareBundleSize({ amountDue: '٤٠٠', amountPaid: '400', discountAmount: 0, originalAmountDue: '1,600', lessonIds: ['l1', 'l2'], cycleLength: '٤' } as any), 2,
  'fresh share: grouped/Arabic accounted vs original');
eq(freshShareBundleSize({ amountDue: 1600, amountPaid: true, originalAmountDue: 1600, lessonIds: ['l1'], cycleLength: 4 } as any), undefined,
  'fresh share: boolean paid is not a settled share');
eq(shouldRepairPendingRecordBundle(
  { amountDue: '1,600', lessonIds: ['l1'], deleted: 'false' } as any,
  { sessionCount: 4, price: 1600, isPerLesson: false }), true,
  'repair: grouped full price evidence, deleted:false live');
eq(shouldRepairPendingRecordBundle(
  { amountDue: 1600, lessonIds: ['l1', 'l2', 'l3', 'l4'], isDeleted: true } as any,
  { sessionCount: 4, price: 1600, isPerLesson: false }), false, 'repair: isDeleted record does not exist');
eq(shouldRepairPendingRecordBundle(
  { amountDue: true, lessonIds: ['l1'] } as any,
  { sessionCount: 4, price: 1, isPerLesson: false }), false, 'repair: boolean due is not price evidence');
eq(isQuickPayableRecord({ amountDue: '٤٠٠', amountPaid: 0, status: 'pending', deleted: 'false' } as any), true,
  'quick pay: Arabic due, deleted:false live');
eq(isQuickPayableRecord({ amountDue: true, status: 'pending' } as any), false, 'quick pay: boolean due never payable');
eq(isQuickPayableRecord({ amountDue: 400, status: 'pending', deletedAt: '2026-12-01' } as any), false,
  'quick pay: deletedAt record does not exist');
eq(hasExplicitCustomStudentPlan({ bundleSize: '٨' } as any, 'monthly', 4), true, 'custom plan: Arabic bundle differs');
eq(hasExplicitCustomStudentPlan({ bundleSize: '٤', paymentPlan: true } as any, 'monthly', 4), false,
  'custom plan: boolean plan / equal Arabic bundle is not custom');
eq(selectDueCycleForQuickPay([{ amountDue: '٤٠٠', lessonIds: ['l1'], groupId: 'g1', status: 'due', needsPricingReview: 'false' }] as any, 'g1')?.amountDue, '٤٠٠',
  'quick cycle: Arabic due, needsPricingReview:false string is not a block');
eq(selectDueCycleForQuickPay([{ amountDue: true, lessonIds: ['l1'], groupId: 'g1', status: 'due' }] as any, 'g1'), undefined,
  'quick cycle: boolean due never payable');

// 3. Startup income reconcile: variant flags/tokens, grouped money.
{
  const plan = planStartupIncomeReconcile([
    { id: 'p1', studentId: 's1', status: ' Paid ', amountPaid: '1,000', lessonIds: ['l1'], paidDate: '2026-12-01', deleted: 'false' },
    { id: 'p2', studentId: 's1', status: 'paid', amountPaid: true, lessonIds: ['l2'] },
    { id: 'p3', studentId: 's2', status: ' Exempted ', amountPaid: 500, lessonIds: ['l3'] },
    { id: 'p4', studentId: 's3', status: 'paid', amountPaid: 500, lessonIds: ['l4'], isDeleted: true },
  ] as any, [
    { id: 't1', type: ' Income ', amount: '٤٠٠', categoryId: 'cat_student_fees', relatedStudentId: 's1', deleted: 'false' },
    { id: 't2', type: 'income', amount: 9999, categoryId: 'cat_student_fees', relatedStudentId: 's1', deletedAt: '2026-12-02' },
  ] as any);
  deep(plan.map(x => [x.payment.id, x.amount]), [['p1', 600]],
    'startup: grouped paid minus Arabic booked, boolean/exempted/deleted mint nothing');
}

// 4. Due-cycle core entry: variant archived/deleted, grouped record money.
const grp: any = { id: 'g1', name: 'G1', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 1600, pricePerSession: 400, scheduleDays: ['Tuesday'], scheduleTime: '17:00', type: 'online' };
const stu: any = { id: 's1', name: 'S', groupId: 'g1', bundleSize: 4, paymentDueTiming: 'on_completion', parentPhone: '01000000000' };
const lessons4 = (over: any = {}) => [1, 2, 3, 4].map((i) => ({
  id: `l${i}`, date: `2026-11-0${i}`, time: '10:00', groupId: 'g1', status: 'completed', sessionNumber: i,
  totalSessionsInPackage: 4, studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 0 } }, ...over,
}));
const total = (cycles: any[]) => cycles.reduce((s, c) => s + c.amountDue, 0);
eq(total(calculateDuePaymentCycles([{ ...stu, archived: 'true' }], [grp], lessons4() as any, [])), 0,
  'due: archived:true student does not exist');
eq(total(calculateDuePaymentCycles([{ ...stu, deleted: 'false' }], [grp], lessons4() as any, [])), 1600,
  'due: deleted:false student bills');
eq(total(calculateDuePaymentCycles([{ ...stu, isDeleted: true }], [grp], lessons4() as any, [])), 0,
  'due: isDeleted student does not exist');
eq(total(calculateDuePaymentCycles([stu], [grp], lessons4({ deleted: 'false' }) as any, [])), 1600,
  'due: deleted:false lessons bill');
eq(total(calculateDuePaymentCycles([stu], [grp], lessons4({ deletedAt: '2026-11-05' }) as any, [])), 0,
  'due: deletedAt lessons do not exist');
eq(total(calculateDuePaymentCycles([stu], [grp], lessons4() as any, [
  { id: 'p1', studentId: 's1', groupId: 'g1', status: 'partial', amountDue: '1,600', amountPaid: '٤٠٠', discountAmount: '100', bundleSize: '٤', lessonIds: ['l1', 'l2', 'l3', 'l4'], deleted: 'false' } as any,
])), 1100, 'due: grouped/Arabic record money nets, deleted:false record counts');
eq(total(calculateDuePaymentCycles([stu], [grp], lessons4() as any, [
  { id: 'p1', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: true, amountPaid: true, bundleSize: true, lessonIds: ['l1', 'l2', 'l3', 'l4'] } as any,
])), 1600, 'due: boolean record money/bundle invents no price or payment');

// 5. Forecast / reports / net / due-by / advance-record readers.
eq(calculateMonthlyIncomeForecast([
  { id: 'c1', status: 'due', amountDue: '1,600', studentId: 's1', lessonDates: ['04/11/2026 (Session 4/4)'] },
  { id: 'c2', status: 'due', amountDue: true, studentId: 's2', lessonDates: ['04/11/2026'] },
  { id: 'c3', status: 'due', amountDue: 400, studentId: ' s1 ', lessonDates: ['04/11/2026'], needsPricingReview: 'false' },
] as any, new Date(2026, 11, 21))[0]?.totalAmount, 2000, 'forecast: grouped due counts, boolean invents nothing');
eq(calculateMonthlyIncomeForecast([
  { id: 'c1', status: 'due', amountDue: 400, studentId: 's1', lessonDates: ['04/11/2026'] },
  { id: 'c3', status: 'due', amountDue: 400, studentId: ' s1 ', lessonDates: ['04/11/2026'] },
] as any, new Date(2026, 11, 21))[0]?.studentCount, 1, 'forecast: padded studentId is one student');
eq(getPaymentRecordNetRemaining({ amountDue: 400, amountPaid: 100, deleted: 'false' } as any), 300,
  'net: deleted:false record still owes');
eq(getPaymentRecordNetRemaining({ amountDue: 400, amountPaid: 100, isDeleted: true } as any), 0,
  'net: isDeleted record owes nothing');
eq(isPaymentRecordDueBy({ status: 'pending', dueDate: '2026-12-01', deleted: 'false' } as any, '2026-12-21'), true,
  'due-by: deleted:false live');
eq(isPaymentRecordDueBy({ status: 'pending', dueDate: '2026-12-01', deletedAt: '2026-12-02' } as any, '2026-12-21'), false,
  'due-by: deletedAt does not exist');
deep(getReportUnpaidContributions([
  { id: 'p1', studentId: 's1', status: 'pending', amountDue: '٤٠٠', amountPaid: 0, lessonIds: ['l1'], dueDate: '2026-12-01', deleted: 'false' },
  { id: 'p2', studentId: 's2', status: 'pending', amountDue: 400, amountPaid: 0, lessonIds: ['l2'], dueDate: '2026-12-01' },
  { id: 'p3', studentId: 's1', status: 'pending', amountDue: 400, amountPaid: '٤٠٠', lessonIds: [], lessonDates: [], dueDate: '2026-12-01' },
] as any, [
  { id: 's1', deleted: 'false' }, { id: 's2', archived: 'true' },
] as any, '2026-12-21').map(x => [x.record.id, x.amount]), [['p1', 400]],
  'reports: live student owes Arabic due; archived student + Arabic advance remainder excluded');
eq(isAdvanceCreditPaymentRecord({ status: 'paid', paymentType: 'advance_payment', deleted: 'false' } as any), true,
  'advance record: deleted:false live');
eq(isAdvanceCreditPaymentRecord({ status: 'paid', paymentType: 'advance_payment', isDeleted: true } as any), false,
  'advance record: isDeleted does not exist');
eq(isAdvanceCreditPaymentRecord({ status: 'paid', bundleSize: '٤', notes: 'مقدم', lessonIds: [] } as any), true,
  'advance record: Arabic bundleSize legacy مقدم');
eq(isAdvanceCreditPaymentRecord({ status: 'paid', bundleSize: true, notes: 'مقدم', lessonIds: [] } as any), false,
  'advance record: boolean bundleSize is no credit');

// 6. Advance link / credits / coverage variant tokens.
{
  const adv: any = { id: 'a1', studentId: 's1', groupId: 'g1', status: ' Paid ', paymentType: ' Advance_Payment ', bundleSize: '٢', lessonIds: [], paidDate: '2026-11-01', deleted: 'false' };
  const lesson: any = { id: 'l1', groupId: 'g1', date: '2026-11-03', status: ' Completed ', deleted: 'false', report: { studentAttendance: { s1: ' Present ' } } };
  const linked = linkPaidLessonsToAdvanceCredit([adv], 's1', ['l1'], [lesson]);
  deep(linked[0].lessonIds, ['l1'], 'link: variant advance + deleted:false completed lesson consumes');
  const cancelled: any = { ...lesson, id: 'l2', status: ' Cancelled ' };
  deep(linkPaidLessonsToAdvanceCredit([adv], 's1', ['l2'], [cancelled])[0].lessonIds, [],
    'link: variant cancelled consumes no credit');
  const credits = getStudentAdvanceLessonCredits('s1', [adv], [{ ...lesson, status: ' Completed ' }]);
  deep(credits, { totalAdvanceLessons: 2, usedLessons: 1, remainingAdvanceLessons: 1 },
    'credits: Arabic bundle, variant paid/completed, deleted:false');
  const remaining = applyAdvanceCreditCoverage('s1', [adv], [lesson], [{ ...lesson, status: 'completed' }]);
  eq(remaining.length, 0, 'coverage: variant advance covers candidate');
}

// 7. FIFO + repricing grouped/variant reads.
{
  const student: any = { id: 's1', name: 'A', groupId: 'g1', pricePerLesson: 400, paymentPlan: 'per_lesson' };
  const group: any = { id: 'g1', name: 'G', pricePerSession: 400, paymentCycle: 'per_lesson', sessionCount: 1 };
  const partial: any = { id: 'p1', studentId: 's1', groupId: 'g1', status: ' Partial ', amountDue: '1,600', amountPaid: '٨٠٠', discountAmount: '100', lessonIds: ['l1'], deleted: 'false', paidDate: '2026-12-01', paymentHistory: [{ date: '2026-12-01', amount: '٨٠٠' }] };
  const alloc = allocateAdvancePaymentFifo(
    { studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G', numberOfLessons: 0, amount: '٧٠٠', todayStr: '2026-12-21' } as any,
    [partial], [student], [group], []);
  const rec = alloc.updatedPayments.find(p => p.id === 'p1')!;
  eq(rec.amountPaid, 1500, 'FIFO: Arabic cash onto grouped/Arabic partial');
  eq(rec.remainingBalance, 0, 'FIFO: grouped gross minus Arabic paid/discount settles');
  eq(rec.status, 'paid', 'FIFO: variant partial record settles');
  const boolAlloc = allocateAdvancePaymentFifo(
    { studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G', numberOfLessons: 0, amount: true, todayStr: '2026-12-21' } as any,
    [partial], [student], [group], []);
  eq(boolAlloc.allocatedToDebtAmount, 0, 'FIFO: boolean cash allocates nothing');
  const reprice = recalculatePendingPaymentsForGroupPriceChange([
    { id: 'p1', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 800, amountPaid: '٤٠٠', discountAmount: '100', lessonIds: ['l1', 'l2', 'l3', 'l4'], lessonDates: [], deleted: 'false' } as any,
  ], 'g1', new Set(['s1']), '1,600' as any, '٤' as any);
  eq(reprice.updatedPayments[0].amountDue, 1600, 'reprice: grouped price / Arabic bundle');
  eq(reprice.updatedPayments[0].remainingBalance, 1100, 'reprice: Arabic paid + grouped discount preserved');
  eq(recalculatePendingPaymentsForGroupPriceChange([
    { id: 'p1', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 800, lessonIds: ['l1'] } as any,
  ], 'g1', new Set(['s1']), true as any, 4).changed, false, 'reprice: boolean price reprices nothing');
}

// 8. Entry-level money/status readers.
{
  const converted = convertPaidOnZeroEntriesToPending({
    a: { paymentStatus: ' Paid ', amountPaid: '٤٠٠', amountDue: 400 },
    b: { paymentStatus: ' Paid ', amountPaid: true, amountDue: true },
    c: { status: 'PAID', amount: '1,000' },
  }, false);
  deep(converted.convertedIds, ['b'], 'convert: variant paid with real grouped/Arabic money stays, boolean money converts');
  eq(corroboratedPerLessonFee({ groupId: 'g1' } as any, { id: 's1' } as any,
    { id: 'g1', monthlyPackagePrice: '1,600', sessionCount: '٤', paymentCycle: 'monthly' } as any), 400,
    'corroborated: grouped package / Arabic session count');
  eq(isGrouplessPaidOnZeroLesson({ studentId: 's1', paymentStatus: 'paid', amountPaid: '٤٠٠' } as any, 's1'), false,
    'paid-on-zero: Arabic money is money');
  eq(isGrouplessPaidOnZeroLesson({ studentId: 's1', paymentStatus: 'paid', amountPaid: true } as any, 's1'), true,
    'paid-on-zero: boolean money is zero, never paid');
  eq(shouldSkipFallbackPaymentMatch(['l1'], ['l1', 'l2'], '1,600' as any, '٤٠٠' as any), true,
    'fallback skip: grouped incoming vs Arabic record due');
  eq(shouldSkipFallbackPaymentMatch(['l1'], ['l1', 'l2'], true as any, 0), false,
    'fallback skip: boolean incoming invents nothing');
  const unpay = removeStudentPaymentFromLessons([{
    id: 'l1', studentId: 's1', studentPayments: {
      s1: { paymentStatus: 'paid', amountPaid: 400 },
      s2: { paymentStatus: 'paid', amountPaid: '٤٠٠' },
      s3: { paymentStatus: 'paid', amountPaid: true },
    },
  } as any], { studentId: 's1', lessonIds: ['l1'] });
  eq(unpay[0].amountPaid, 400, 'un-pay: remaining Arabic entry counts, boolean entry is 0');
  deep(sanitizePaymentLessonDates(['Session ٣/٤'], '2026-12-21', '٤' as any, ['Monday']).length, 1,
    'sanitize: Arabic session label yields an estimated label');
  eq(sanitizePaymentLessonDates(['Session ٣/٤'], '2026-12-21', 4, ['Monday'])[0].includes('(Session 3/4)'), true,
    'sanitize: Arabic session numbers canonicalised');
  eq(calculateEstimatedPastDate('2026-12-21', '٣' as any, '٤' as any, ['Monday']), '2026-12-14',
    'estimated: Arabic session numbers walk back a week');
  const expanded = expandPaidLessonIdsToCycles({
    student: stu, group: grp, lessons: lessons4() as any,
    payments: [{ id: 'p1', studentId: 's1', status: 'paid', bundleSize: '٤', amountDue: '1,600', lessonIds: ['l1'], deleted: 'false' } as any],
    paidLessonIds: ['l1'],
  });
  deep([...expanded].sort(), ['l1', 'l2', 'l3', 'l4'], 'expand: Arabic bundle + grouped due settles cycle');
}

console.log(`review23Round28LessonsMoney: ${n} checks passed`);
