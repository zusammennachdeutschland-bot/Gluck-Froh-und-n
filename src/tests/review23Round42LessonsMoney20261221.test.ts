/** Review23 round42 LESSONS/MONEY.
 * Fresh beyond R41: decorated recorded tokens ((paid)/"paid"/
 * مدفوع ✅ re-billed), cancelled-by-x/in-session/left-early/
 * partial-attendance states, refunded/void/charged/invoiced/
 * pay-later payments read as settled-or-unknown, waived-fee,
 * on-hold/paused lessons billed as taught, Arabic/German month-name
 * + 2-digit-year + weekday-prefixed dates unparseable (and lesson
 * labels carrying them), h/dot/Uhr/Egyptian ونص-وربع times,
 * every-other/alle-2/jeden/thrice-weekly/every-3-days frequencies
 * advancing monthly, finance categories (gift/commission/taxes/
 * insurance/…) signing 0, accounting (400)/underscore/fraction
 * amounts, folgt/later/قيد الانتظار payment placeholders reaching
 * parents, partial homework blank on card + previous-homework text,
 * AiImport h/dot schedule times rejected.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round42LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { resolveReportGroupPayTargets, reportCollectedAmount } from '../components/ReportsView';
import { searchPaymentIsPaid } from '../components/GlobalSearchModal';
import { normalizeTime, resolveStudentReportAttendance, resolvePreviousHomeworkStatusText } from '../utils/lessonUtils';
import { normalizeRecordedToken, extractLessonLabelIsoDate } from '../utils/paymentUtils';
import { getSignedTransactionAmount, monthlyCommitmentForInstallment } from '../services/financeService';
import { advanceDueDateByFrequency, normalizeDateToISO, parseHumanNumber } from '../utils/timeUtils';
import { buildLessonReportCardData } from '../utils/reportCardShare';
import { buildPaymentMethodLines } from '../utils/paymentMethodsUtils';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';
import { parseAiImportText } from '../utils/aiImportParser';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const stu = (id: string) => ({ id, groupId: 'g1' } as any);
const lesson = (o: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed', ...o } as any);
const payT = (s: string, amt = 400) =>
  resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: s, amountPaid: amt } } }), [stu('s1')], 400, null, '2026-12-21');

// --- 1. Decorated tokens + cancelled-by / in-session / left-early.
for (const s of ['(paid)', '"paid"', '[paid]', 'مدفوع ✅', '✅ مدفوع', '«مدفوع»']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
for (const s of ['cancelled by student', 'cancelled by teacher', 'canceled by parent']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
eq(normalizeRecordedToken('in session'), 'in_progress', 'token in session');
for (const a of ['left early', 'مشي بدري', 'حضر نص الحصة', 'partial attendance']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}

// --- 2. Refunded/void/charged/pay-later owing; waived fee exempt;
// on-hold/paused lesson not taught, bills nobody.
for (const s of ['refunded', 'void', 'voided', 'تم الاسترداد', 'charged', 'invoiced', 'billed', 'to be paid', 'yet to pay', 'pay later', 'لسه هيدفع', 'هيدفع بعدين']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
eq(reportCollectedAmount({ status: 'refunded', amountPaid: 400 } as any), 0, 'collected refunded not cash');
for (const s of ['waived fee', 'fee waived']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} exempt`);
}
for (const s of ['on hold', 'paused', 'frozen', 'معلقة', 'موقوفة', 'مجمدة']) {
  eq(normalizeRecordedToken(s), 'pending', `token ${s} pending`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}

// --- 3. Month-name / 2-digit-year / weekday-prefixed dates + labels.
for (const [d, want] of [
  ['21 ديسمبر 2026', '2026-12-21'], ['٢١ ديسمبر ٢٠٢٦', '2026-12-21'],
  ['21 يناير 2027', '2027-01-21'], ['5 مارس 2026', '2026-03-05'],
  ['21. Dezember 2026', '2026-12-21'], ['21 Dezember 2026', '2026-12-21'],
  ['21/12/26', '2026-12-21'], ['21.12.26', '2026-12-21'], ['21-12-26', '2026-12-21'],
  ['الأحد 21/12/2026', '2026-12-21'], ['Sunday 21/12/2026', '2026-12-21'],
  ['الخميس، 21 ديسمبر 2026', '2026-12-21'],
] as const) eq(normalizeDateToISO(d), want, `date ${d}`);
for (const [l, want] of [
  ['حصة 21 ديسمبر 2026', '2026-12-21'], ['Lesson Dec 21, 2026', '2026-12-21'],
  ['حصة 21/12/26', '2026-12-21'], ['21. Dezember 2026', '2026-12-21'],
] as const) eq(extractLessonLabelIsoDate(l), want, `label ${l}`);

// --- 4. h / dot / Uhr / Egyptian fraction times.
for (const [t, want] of [
  ['20h30', '20:30'], ['8h30pm', '20:30'], ['8.30pm', '20:30'], ['20.30', '20:30'],
  ['20:30 Uhr', '20:30'], ['8 ونص مساء', '20:30'], ['٨ ونص مساء', '20:30'],
  ['8 وربع مساء', '20:15'], ['9 إلا ربع مساء', '20:45'], ['٨ ونص', '08:30'],
] as const) eq(normalizeTime(t), want, `time ${t}`);

// --- 5. Frequencies: commitment + advance + catch-up agree.
eq(monthlyCommitmentForInstallment('every 2 weeks', 100), 200, 'commitment every 2 weeks');
eq(monthlyCommitmentForInstallment('every other week', 100), 200, 'commitment every other week');
eq(monthlyCommitmentForInstallment('every other month', 100), 50, 'commitment every other month');
eq(monthlyCommitmentForInstallment('semi-annual', 1200), 200, 'commitment semi-annual');
eq(monthlyCommitmentForInstallment('كل نصف سنة', 1200), 200, 'commitment كل نصف سنة');
eq(monthlyCommitmentForInstallment('كل ربع سنة', 300), 100, 'commitment كل ربع سنة');
eq(monthlyCommitmentForInstallment('jeden Monat', 100), 100, 'commitment jeden Monat');
eq(monthlyCommitmentForInstallment('jede Woche', 100), 400, 'commitment jede Woche');
eq(monthlyCommitmentForInstallment('alle 2 Wochen', 100), 200, 'commitment alle 2 Wochen');
eq(monthlyCommitmentForInstallment('3 times a week', 100), 1200, 'commitment 3 times a week');
eq(monthlyCommitmentForInstallment('three times a week', 100), 1200, 'commitment three times a week');
eq(monthlyCommitmentForInstallment('كل ٣ أيام', 10), 100, 'commitment كل ٣ أيام');
eq(monthlyCommitmentForInstallment('كل ثلاثة أيام', 10), 100, 'commitment كل ثلاثة أيام');
eq(advanceDueDateByFrequency('2026-01-15', 'every 2 weeks'), '2026-01-29', 'advance every 2 weeks');
eq(advanceDueDateByFrequency('2026-01-15', 'every other week'), '2026-01-29', 'advance every other week');
eq(advanceDueDateByFrequency('2026-01-15', 'every other month'), '2026-03-15', 'advance every other month');
eq(advanceDueDateByFrequency('2026-01-15', 'semi-annual'), '2026-07-15', 'advance semi-annual');
eq(advanceDueDateByFrequency('2026-01-15', 'كل نصف سنة'), '2026-07-15', 'advance كل نصف سنة');
eq(advanceDueDateByFrequency('2026-01-15', 'jeden Monat'), '2026-02-15', 'advance jeden Monat');
eq(advanceDueDateByFrequency('2026-01-15', 'jede Woche'), '2026-01-22', 'advance jede Woche');
eq(advanceDueDateByFrequency('2026-01-15', 'alle 2 Wochen'), '2026-01-29', 'advance alle 2 Wochen');
eq(advanceDueDateByFrequency('2026-01-15', '3 times a week'), '2026-01-17', 'advance 3 times a week');
eq(advanceDueDateByFrequency('2026-01-15', 'كل ٣ أيام'), '2026-01-18', 'advance كل ٣ أيام');
eq(computeRecurringCatchUp('2026-01-01', '2026-01-20', 'every other week' as any, 100).nextDueDate, '2026-01-29', 'catchUp every other week');
eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', '3 times a week' as any, 100).nextDueDate, '2026-01-17', 'catchUp thrice weekly');
eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', 'كل ٣ أيام' as any, 10).nextDueDate, '2026-01-18', 'catchUp every 3 days');

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['gift', 'هدية', 'commission', 'عمولة'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['taxes', 'ضرائب', 'insurance', 'تأمين', 'subscription', 'اشتراك', 'utilities', 'مرافق', 'كهرباء', 'food', 'طعام', 'health', 'علاج', 'shopping', 'تسوق', 'travel', 'سفر', 'fees', 'رسوم', 'penalty', 'غرامة', 'donation', 'تبرع'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Accounting / underscore / fraction amounts.
eq(parseHumanNumber('(400)'), -400, 'num (400) negative');
eq(parseHumanNumber('(1,600.50)'), -1600.5, 'num (1,600.50) negative');
eq(parseHumanNumber('1_600'), 1600, 'num 1_600');
eq(parseHumanNumber('400½'), 400.5, 'num 400½');
eq(parseHumanNumber('½'), 0.5, 'num ½');
eq(parseHumanNumber('¼'), 0.25, 'num ¼');

// --- 8. Payment-method placeholders never reach parents.
for (const ph of ['folgt', 'later', 'قيد الانتظار', 'to be sent', 'will send', 'هبعت', 'لسه هيتبعت', 'wird gesendet', 'demnächst', 'coming soon'])
  eq(buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any).length, 1, `placeholder ${ph} suppressed`);

// --- 9. Partial homework: card 50%, previous text partial; done verbs.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['حل نصها', 'نص الواجب', 'half done', 'partially done', 'حل جزء', 'partial']) {
  eq(cardHw(hw).homeworkPctLabel, '50%', `card hw ${hw} 50%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('جزئي'), true, `prev hw ${hw} partial`);
}
for (const hw of ['عمل الواجب', 'done it', 'finished it']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
eq(resolvePreviousHomeworkStatusText('محلهاش', 'ar').includes('لم يتم'), true, 'prev hw محلهاش not done');

// --- 10. AiImport h/dot schedule times.
const imp = (sched: string) => parseAiImportText(
  `[GROUP]\nname=G\ngrade=Grade 5\ntype=online\nlesson_price=100\npayment_type=every_4_lessons\npayment_amount=400\nzoom_link=https://zoom.us/j/123\n\n[SCHEDULE]\n${sched}\n\n[STUDENTS]\nA B|A B|01001234567|`);
for (const [sched, want] of [['Thursday|20h30', '20:30'], ['Thursday|8.30pm', '20:30']] as const) {
  const r = imp(sched);
  eq(r.isValid, true, `import sched ${sched} valid (${r.errors.join(';')})`);
  eq(r.groups[0]?.group?.dayTimes?.Do, want, `import sched ${sched} ${want}`);
}

console.log(`review23Round42LessonsMoney: ${n} assertions passed`);
