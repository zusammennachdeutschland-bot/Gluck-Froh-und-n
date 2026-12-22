/** Review23 round39 LESSONS/MONEY.
 * Fresh beyond R38: collected/received paid phrases (تم التحصيل/
 * محصلة/قبضت/fully paid re-billed), orthographic spellings (diacritics
 * مَدْفُوع, tatweel مدفــوع, trailing punctuation, fullwidth ｐａｉｄ,
 * ة/ه and ى/ي forms), debt negations (مش دافع/ما دفعش/مديون),
 * exempt phrases (معفيه/إعفاء كامل/free of charge), partial phrases
 * (دفع جزء/part paid), advance phrases (دفعة أولى/تحت الحساب),
 * attendance verbs (انضم/ماجاش/تغيب/مريض/جه متأخر), platform types
 * (teams/تيمز/على الزوم/في السنتر), lesson-state verbs (لغيتها/
 * اتكنسلت/خلصنا/محجوزة/بدأنا), finance types (إيرادات/حوالة/إيداع/
 * سحب/راتب) + frequencies (quarterly/ربع سنوي/biweekly/كل شهرين
 * read monthly in commitment AND due-date advance), and raw reads:
 * DesktopSidebar badge list, DesktopTopBar un-normalized status,
 * portal presentation, report-card hw verbs, payment-method
 * placeholders, reminder hook map.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round39LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveReportGroupPayTargets, reportCollectedAmount } from '../components/ReportsView';
import { searchPaymentIsPaid, searchGroupIsOnline } from '../components/GlobalSearchModal';
import { isEffectivelyOfflineLesson, isEffectivelyOnlineLesson, resolveStudentReportAttendance, resolvePreviousHomeworkStatusText } from '../utils/lessonUtils';
import { normalizeRecordedToken } from '../utils/paymentUtils';
import { getSignedTransactionAmount, monthlyCommitmentForInstallment } from '../services/financeService';
import { advanceDueDateByFrequency } from '../utils/timeUtils';
import { buildLessonReportCardData } from '../utils/reportCardShare';
import { getPendingPastLessons } from '../utils/dailyLessonUtils';
import { countScheduleBadgeLessons } from '../components/desktop/DesktopSidebar';
import { findUrgentUpcomingLesson } from '../components/desktop/DesktopTopBar';
import { deriveGroupLessonPaymentStatus, isAdvanceOrExemptionRecord } from '../context/AppContext';
import { buildPaymentMethodLines } from '../utils/paymentMethodsUtils';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';
import { resolvePortalPaymentPresentation } from '../shared/parentPortalPaymentPresentation';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const stu = (id: string) => ({ id, groupId: 'g1' } as any);
const lesson = (o: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed', ...o } as any);
const payT = (s: string, amt = 400) =>
  resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: s, amountPaid: amt } } }), [stu('s1')], 400, null, '2026-12-21');

// --- 1. Collected/received paid phrases never re-billed.
for (const s of ['تم التحصيل', 'محصلة', 'محصل', 'قبضت', 'تم القبض', 'مدفوع بالكامل', 'دفع بالكامل', 'سدد بالكامل', 'تم استلام المبلغ', 'المدفوعة', 'fully paid', 'payment received', 'prepaid', 'مدفوع مقدماً']) {
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
eq(deriveGroupLessonPaymentStatus({ s1: { status: 'تم التحصيل' } as any }, ['s1']), 'paid', 'derive تم التحصيل paid');

// --- 2. Orthographic spellings: diacritics/tatweel/punctuation/
// fullwidth/zero-width/ة-ه/ى-ي are the same recorded state.
for (const s of ['مَدْفُوع', 'مدفــوع', 'مدفوع.', 'paid!', 'ｐａｉｄ', 'مدفوع\u200B', 'مُسَدَّدَة']) {
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(normalizeRecordedToken(s), 'paid', `token ${s}`);
}
eq(normalizeRecordedToken('مكتملة.'), 'completed', 'token مكتملة. completed');
eq(normalizeRecordedToken('ملغاة.'), 'cancelled', 'token ملغاة. cancelled');
eq(normalizeRecordedToken('معفيه'), 'exempted', 'token معفيه exempted');
eq(normalizeRecordedToken('مجانى'), 'exempted', 'token مجانى exempted');
eq(normalizeRecordedToken('جارى'), 'in_progress', 'token جارى in_progress');
eq(getPendingPastLessons([{ id: 'l1', groupId: 'g1', date: '2026-12-19', time: '10:00', status: 'مكتملة.' } as any], '2026-12-20').length, 0, 'pendingPast مكتملة. done');
eq(countScheduleBadgeLessons([{ id: 'l1', date: '2026-12-20', status: 'ملغاة.' }], '2026-12-20'), 0, 'badge ملغاة. hidden');

// --- 3. Debt negations are not_paid, never settled.
for (const s of ['مش دافع', 'ما دفعش', 'مادفعش', 'لم يسدد', 'ما سددش', 'مديون', 'مديونة', 'عليه فلوس', 'مش مدفوعة', 'متأخر في الدفع', 'outstanding', 'overdue']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
}
eq(resolvePortalPaymentPresentation({ status: 'مش دافع', amountDue: 400, cycle: null }).showAmountDue, true, 'portal مش دافع owing');

// --- 4. Exempt phrases never billed, never cash collected.
for (const s of ['معفيه', 'إعفاء كامل', 'اعفاء كامل', 'خصم كامل', 'free of charge', 'no charge', 'بدون فلوس', 'من غير فلوس', 'على حسابي']) {
  deep(payT(s, 0), [], `payTargets ${s} exempt`);
  eq(reportCollectedAmount({ status: s, amountPaid: 400 } as any), 0, `collected ${s} not cash`);
}
eq(isAdvanceOrExemptionRecord({ paymentType: 'إعفاء كامل' }), true, 'exemption paymentType إعفاء كامل');
eq(isAdvanceOrExemptionRecord({ paymentType: 'مجاناً' }), true, 'exemption paymentType مجاناً');
eq(isAdvanceOrExemptionRecord({ status: 'إعفاء' }), true, 'exemption status إعفاء');

// --- 5. Partial phrases: full cash paid leaves no top-up; derive partial.
for (const s of ['دفع جزء', 'جزء مدفوع', 'دفعة جزئية', 'سدد جزء', 'نص المبلغ', 'part paid', 'partially'])
  deep(payT(s), [], `payTargets ${s} partial full-paid no top-up`);
eq(deriveGroupLessonPaymentStatus({ s1: { status: 'دفع جزء' } as any, s2: { status: 'مش دافع' } as any }, ['s1', 's2']), 'partial', 'derive دفع جزء partial');
eq(resolvePortalPaymentPresentation({ status: 'دفع جزء', amountDue: 200, cycle: { current: 2, total: 4 } }).showAmountDue, true, 'portal دفع جزء remaining shown');

// --- 6. Advance phrases are advance credit, not billings.
for (const s of ['دفعة أولى', 'دفعة اولى', 'قسط مقدم', 'مقدم الحجز', 'رصيد مقدم', 'تحت الحساب', 'advance'])
  eq(isAdvanceOrExemptionRecord({ paymentType: s }), true, `advance ${s}`);

// --- 7. Attendance verbs: joined/present, didn't-come/sick absent
// (absent never billed), came-late late.
for (const a of ['دخل الحصة', 'دخلت', 'انضم', 'انضمت', 'حضر الحصة', 'joined', 'attended'])
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
for (const a of ['ماجاش', 'ما جاش', 'مجاش', 'ما حضرتش', 'تغيب', 'تغيبت', 'متغيب', 'متغيبة', 'فاتته الحصة', 'مريض', 'مريضة', 'عيان', 'sick']) {
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
  deep(resolveReportGroupPayTargets(lesson({ report: { studentAttendance: { s1: a } } }), [stu('s1')], 400, null, '2026-12-21'), [], `${a} absent not billed`);
}
for (const a of ['جه متأخر', 'جت متأخرة', 'دخل متأخر', 'دخلت متأخرة', 'arrived late'])
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'late', `att ${a} late`);

// --- 8. Platform/place types.
for (const t of ['على الزوم', 'عن طريق الزوم', 'عبر الإنترنت', 'teams', 'microsoft teams', 'تيمز', 'skype', 'سكايب', 'مكالمة صوتية', 'هاتفي']) {
  eq(isEffectivelyOnlineLesson({ type: t }, null), true, `online ${t}`);
  eq(isEffectivelyOfflineLesson({ type: t }, null), false, `${t} not offline`);
}
eq(searchGroupIsOnline({ type: 'تيمز' }), true, 'search group تيمز online');
for (const t of ['في السنتر', 'بالسنتر', 'سنتر', 'حضور في السنتر', 'in centre']) {
  eq(isEffectivelyOfflineLesson({ type: t }, null), true, `offline ${t}`);
  eq(isEffectivelyOnlineLesson({ type: t }, null), false, `${t} not online`);
}

// --- 9. Lesson-state verbs.
for (const s of ['لغيت', 'لغيتها', 'ألغيتها', 'اتكنسلت', 'كنسلت', 'ملغيه', 'الملغية', 'تم إلغاؤها', 'اتلغت الحصة']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  eq(countScheduleBadgeLessons([{ id: 'l1', date: '2026-12-20', status: s }], '2026-12-20'), 0, `badge ${s} hidden`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['خلصنا', 'خلصنا الحصة', 'الحصة خلصت', 'منتهيه', 'المنتهية', 'taught'])
  eq(getPendingPastLessons([{ id: 'l1', groupId: 'g1', date: '2026-12-19', time: '10:00', status: s } as any], '2026-12-20').length, 0, `pendingPast ${s} done`);
for (const s of ['محجوزة', 'محددة', 'مخططة', 'booked', 'planned'])
  eq(normalizeRecordedToken(s), 'scheduled', `token ${s} scheduled`);
for (const s of ['بدأنا', 'شغالين', 'في الحصة', 'live'])
  eq(normalizeRecordedToken(s), 'in_progress', `token ${s} in_progress`);
// TopBar raw status: cancelled verb / punctuated completed never alert.
eq(findUrgentUpcomingLesson([{ id: 'l1', date: '2026-12-20', time: '10:10', status: 'لغيتها' }], '2026-12-20', 600), undefined, 'topbar لغيتها no alert');
eq(findUrgentUpcomingLesson([{ id: 'l1', date: '2026-12-20', time: '10:10', status: 'مكتملة.' }], '2026-12-20', 600), undefined, 'topbar مكتملة. no alert');
eq(findUrgentUpcomingLesson([{ id: 'l1', date: '2026-12-20', time: '10:10', status: 'محجوزة' }], '2026-12-20', 600)?.id, 'l1', 'topbar محجوزة alerts');

// --- 10. Finance transaction types.
for (const t of ['إيرادات', 'مدخول', 'مقبوضات', 'إيداع', 'ايداع', 'راتب', 'مرتب'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['نفقات', 'سحب', 'withdrawal'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
for (const t of ['حوالة', 'تحويل بنكي'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1', toAccountId: 'a2' } as any, 'a2'), 100, `finance ${t} transfer in`);

// --- 11. Frequencies beyond monthly: commitment + due-date advance
// agree (quarterly was 3x commitment and advanced monthly).
eq(monthlyCommitmentForInstallment('quarterly', 1200), 400, 'commitment quarterly');
eq(monthlyCommitmentForInstallment('ربع سنوي', 1200), 400, 'commitment ربع سنوي');
eq(monthlyCommitmentForInstallment('semiannual', 1200), 200, 'commitment semiannual');
eq(monthlyCommitmentForInstallment('نصف سنوي', 1200), 200, 'commitment نصف سنوي');
eq(monthlyCommitmentForInstallment('biweekly', 100), 200, 'commitment biweekly');
eq(monthlyCommitmentForInstallment('كل أسبوعين', 100), 200, 'commitment كل أسبوعين');
eq(monthlyCommitmentForInstallment('كل شهرين', 200), 100, 'commitment كل شهرين');
eq(monthlyCommitmentForInstallment('مرتين شهرياً', 100), 200, 'commitment مرتين شهرياً');
eq(advanceDueDateByFrequency('2026-01-15', 'quarterly'), '2026-04-15', 'advance quarterly');
eq(advanceDueDateByFrequency('2026-01-15', 'ربع سنوي'), '2026-04-15', 'advance ربع سنوي');
eq(advanceDueDateByFrequency('2026-01-15', 'semiannual'), '2026-07-15', 'advance semiannual');
eq(advanceDueDateByFrequency('2026-01-15', 'biweekly'), '2026-01-29', 'advance biweekly');
eq(advanceDueDateByFrequency('2026-01-15', 'كل أسبوعين'), '2026-01-29', 'advance كل أسبوعين');
eq(advanceDueDateByFrequency('2026-01-15', 'كل شهرين'), '2026-03-15', 'advance كل شهرين');
eq(advanceDueDateByFrequency('2026-01-31', 'quarterly'), '2026-04-30', 'advance quarterly clamps');
eq(advanceDueDateByFrequency('2026-01-15', 'أسبوعي'), '2026-01-22', 'advance أسبوعي weekly');
eq(advanceDueDateByFrequency('2026-01-15', 'سنوي'), '2027-01-15', 'advance سنوي yearly');
eq(advanceDueDateByFrequency('2026-01-15', 'يومي'), '2026-01-16', 'advance يومي daily');
eq(computeRecurringCatchUp('2026-01-15', '2026-01-20', 'quarterly' as any, 100).nextDueDate, '2026-04-15', 'catchUp quarterly next');
eq(computeRecurringCatchUp('2026-01-01', '2026-01-20', 'biweekly' as any, 100).nextDueDate, '2026-01-29', 'catchUp biweekly next');
eq(computeRecurringCatchUp('2026-01-01', '2026-01-20', 'biweekly' as any, 100).skippedPeriods.length, 1, 'catchUp biweekly one skipped');

// --- 12. Raw surfaces: portal settled phrases, report-card hw verbs
// + platform type, payment-method placeholders, reminder map pins.
for (const s of ['تم التحصيل', 'معفيه', 'مَدْفُوع'])
  eq(resolvePortalPaymentPresentation({ status: s, amountDue: 400, cycle: { current: 2, total: 4 } }).showAmountDue, false, `portal ${s} settled`);
const cardHw = (hw: string, type = 'على الزوم') => buildLessonReportCardData({
  lesson: lesson({ type, report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['عملها', 'حلها', 'خلصها', 'أنجزها'])
  eq(cardHw(hw).homeworkPctLabel.includes('100'), true, `card hw ${hw} 100% (${cardHw(hw).homeworkPctLabel})`);
for (const hw of ['ما عملهاش', 'لم يحل', 'ما حلهاش'])
  eq(cardHw(hw).homeworkPctLabel.includes('0'), true, `card hw ${hw} 0% (${cardHw(hw).homeworkPctLabel})`);
eq(cardHw('عملها').isOnline, true, 'card على الزوم online');
eq(cardHw('عملها', 'في السنتر').isOnline, false, 'card في السنتر offline');
for (const ph of ['غير معروف', 'مفيش', 'مش موجود', 'لم يحدد', 'unknown', 'null', 'قريباً'])
  deep(buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any).length, 1, `placeholder ${ph} suppressed, phone fallback`);
eq(src('hooks/useLessonReminders.ts').includes('محجوزة'), true, 'reminders محجوزة scheduled');
eq(src('hooks/useLessonReminders.ts').includes('على_الزوم'), true, 'reminders على الزوم online label');
eq(src('hooks/useLessonReminders.ts').includes('لغيتها'), true, 'reminders لغيتها cancelled');
eq(resolvePreviousHomeworkStatusText('عملها', 'ar').includes('تم الحل'), true, 'prev hw عملها done');
eq(resolvePreviousHomeworkStatusText('ما عملهاش', 'ar').includes('لم يتم'), true, 'prev hw ما عملهاش not done');

console.log(`review23Round39LessonsMoney: ${n} assertions passed`);
