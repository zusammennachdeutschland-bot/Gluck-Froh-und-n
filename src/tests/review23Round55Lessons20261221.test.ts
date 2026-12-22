/** Review23 round55 LESSONS/MONEY.
 * Fresh beyond R54: amount received in full/تم استلام المبلغ كاملا/
 * received the money/وصلني المبلغ/payment confirmed/تم تأكيد الدفع/
 * Zahlung bestätigt re-billed, payment not yet received/لسه الفلوس
 * ما وصلتش/still waiting for payment/مستني الدفع/amount still
 * pending/المبلغ لسه معلق owing unknown, paid a third/دفعت التلت/
 * paid one third/fifty percent paid/fünfzig Prozent bezahlt/دفعت
 * شوية منها/paid a little of it partial, showed up for class/حضرت
 * الحصة كلها/كانت موجودة في الحصة/attended fully + غابت عن الحصة/
 * war abwesend/ما جتش الحصة/skipped the lesson attendance, Telegram
 * lesson/حصة تيليجرام/per Telegram/Teams lesson/حصة تيمز/Google Meet
 * lesson platform (+ حصة وجها لوجه/vor Ort Unterricht offline),
 * lesson dropped/اتلغت حصة النهاردة/Unterricht abgesagt/الحصة
 * اتكنسلت status, من غير مقابل/بدون رسوم/مجانا بالكامل exempt,
 * bracket numeric dates 21(12)2026/21[12]2026/21{12}2026/21<12>2026
 * unparseable, كل تلاتاشر يوم/شهر وكل خمستاشر يوم وكل خمسين يوم
 * frequencies advancing monthly, finance categories (extra income/
 * بيع كتب/book sales/Buchverkauf income, household expenses/
 * Haushaltskosten/تصليح موبايل/phone repair/Handyreparatur expense)
 * signing 0, put-number/username/account placeholders reaching
 * parents, الواجب محلول بالكامل/homework fully solved/Hausaufgabe
 * komplett erledigt + الواجب ما اتعملش خالص/ما فتحتش الواجب/
 * Hausaufgabe gar nicht gemacht homework blank.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round55Lessons20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { resolveReportGroupPayTargets } from '../components/ReportsView';
import { searchPaymentIsPaid, searchGroupIsOnline } from '../components/GlobalSearchModal';
import { resolveStudentReportAttendance, resolvePreviousHomeworkStatusText, isEffectivelyOnlineLesson } from '../utils/lessonUtils';
import { normalizeRecordedToken, extractLessonLabelIsoDate } from '../utils/paymentUtils';
import { getSignedTransactionAmount, monthlyCommitmentForInstallment } from '../services/financeService';
import { advanceDueDateByFrequency, normalizeDateToISO } from '../utils/timeUtils';
import { buildLessonReportCardData } from '../utils/reportCardShare';
import { buildPaymentMethodLines } from '../utils/paymentMethodsUtils';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const stu = (id: string) => ({ id, groupId: 'g1' } as any);
const lesson = (o: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed', ...o } as any);
const payT = (s: string, amt = 400) =>
  resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: s, amountPaid: amt } } }), [stu('s1')], 400, null, '2026-12-21');

// --- 1. Paid phrases re-billed.
for (const s of ['amount received in full', 'تم استلام المبلغ كاملا', 'received the money', 'وصلني المبلغ', 'payment confirmed', 'تم تأكيد الدفع', 'Zahlung bestätigt']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['payment not yet received', 'لسه الفلوس ما وصلتش', 'still waiting for payment', 'مستني الدفع', 'amount still pending', 'المبلغ لسه معلق']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['paid a third', 'دفعت التلت', 'paid one third', 'fifty percent paid', 'fünfzig Prozent bezahlt', 'دفعت شوية منها', 'paid a little of it'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['showed up for class', 'حضرت الحصة كلها', 'كانت موجودة في الحصة', 'attended fully']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['غابت عن الحصة', 'war abwesend', 'ما جتش الحصة', 'skipped the lesson']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['Telegram lesson', 'حصة تيليجرام', 'per Telegram', 'Teams lesson', 'حصة تيمز', 'Google Meet lesson']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة وجها لوجه', 'vor Ort Unterricht']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['lesson dropped', 'اتلغت حصة النهاردة', 'Unterricht abgesagt', 'الحصة اتكنسلت']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['من غير مقابل', 'بدون رسوم', 'مجانا بالكامل']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Bracket numeric dates.
for (const d of ['21(12)2026', '21[12]2026', '21{12}2026', '21<12>2026', '٢١(١٢)٢٠٢٦', '21(12)26', '2026(12)21']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
eq(normalizeDateToISO('21(13)2026'), '', 'date () invalid month stays invalid');
eq(normalizeDateToISO('31[02]2026'), '', 'date [] invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تلاتاشر يوم', '2027-01-03', 230.77],
  ['every thirteen days', '2027-01-03', 230.77],
  ['alle dreizehn Tage', '2027-01-03', 230.77],
  ['كل تلاتاشر شهر', '2028-01-21', 7.69],
  ['every thirteen months', '2028-01-21', 7.69],
  ['alle dreizehn Monate', '2028-01-21', 7.69],
  ['كل خمستاشر يوم', '2027-01-05', 200],
  ['every fifteen days', '2027-01-05', 200],
  ['alle fünfzehn Tage', '2027-01-05', 200],
  ['كل خمسين يوم', '2027-02-09', 60],
  ['every fifty days', '2027-02-09', 60],
  ['alle fünfzig Tage', '2027-02-09', 60],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['extra income', 'بيع كتب', 'book sales', 'Buchverkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['household expenses', 'Haushaltskosten', 'تصليح موبايل', 'phone repair', 'Handyreparatur'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['ضع رقمك هنا', 'اكتب اسم المستخدم هنا', 'username here', 'حط الحساب هنا', 'account here']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');
eq(buildPaymentMethodLines({ instaPayId: '0', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'zero destination suppressed');

// --- 8. Homework done / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['الواجب محلول بالكامل', 'homework fully solved', 'Hausaufgabe komplett erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['الواجب ما اتعملش خالص', 'ما فتحتش الواجب', 'Hausaufgabe gar nicht gemacht']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round55Lessons: ${n} assertions passed`);
