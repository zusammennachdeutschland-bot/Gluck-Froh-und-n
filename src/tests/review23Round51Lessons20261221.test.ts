/** Review23 round51 LESSONS/MONEY.
 * Fresh beyond R50: Betrag überwiesen/amount received/سددت الحساب
 * re-billed, ausstehende Zahlung/الفاتورة مفتوحة owing unknown,
 * دفعت نص الحساب not partial, حضرت النهاردة/war da variants +
 * ما جاتش النهاردة/did not show up attendance, Zoom-Unterricht/
 * video lesson/حصة فيديو/عن طريق النت platform + الدرس خلص/
 * Stunde ausgefallen status + free lesson/حصة مجانية/معفية من
 * الدفع exempt unknown, tilde/star/plus/curly-quoted dates
 * unparseable, كل ست أيام/alle sechs Tage/every six days/كل عشر
 * أيام/كل أربع شهور/alle vier Monate/every four months/كل خمس
 * شهور frequencies advancing monthly, finance categories
 * (Schulmaterial/ضريبة/Bankgebühren/Medikamente/راتب شهري…)
 * signing 0, test/name/phone@instapay + رقمك هنا placeholders
 * reaching parents, الواجب جاهز/homework ready/ناقص سؤال/
 * الواجب مش جاهز homework blank.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round51Lessons20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { resolveReportGroupPayTargets } from '../components/ReportsView';
import { searchPaymentIsPaid, searchGroupIsOnline } from '../components/GlobalSearchModal';
import { resolveStudentReportAttendance, resolvePreviousHomeworkStatusText, isEffectivelyOnlineLesson, isEffectivelyOfflineLesson } from '../utils/lessonUtils';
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
for (const s of ['Betrag überwiesen', 'amount received', 'سددت الحساب',
  'حسابها اتسدد', 'money transferred', 'الفلوس اتحولت']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['ausstehende Zahlung', 'الفاتورة مفتوحة', 'لسه الفاتورة مفتوحة',
  'offener Posten', 'balance still owed']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفعت نص الحساب', 'سددت نصف الحساب', 'half of it paid', 'دفعت ربع المبلغ'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضرت النهاردة', 'وصلت الحصة', 'sie war da', 'she attended']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما جاتش النهاردة', 'did not show up', 'هي ما جاتش']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['Zoom-Unterricht', 'video lesson', 'حصة فيديو', 'عن طريق النت']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
eq(normalizeRecordedToken('الدرس خلص'), 'completed', 'token الدرس خلص completed');
eq(resolveReportGroupPayTargets(lesson({ status: 'الدرس خلص' }), [stu('s1')], 400, null, '2026-12-21').length, 1, 'الدرس خلص bills');
eq(normalizeRecordedToken('Stunde ausgefallen'), 'cancelled', 'token Stunde ausgefallen cancelled');
for (const s of ['free lesson', 'حصة مجانية', 'معفية من الدفع']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Tilde/star/plus/curly-quoted numeric dates.
for (const d of ['21~12~2026', '21*12*2026', '21+12+2026',
  '“21/12/2026”', '2026~12~21', '21~12~26']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
eq(normalizeDateToISO('21~13~2026'), '', 'date tilde invalid month stays invalid');
eq(normalizeDateToISO('31~02~2026'), '', 'date tilde invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل ست أيام', '2026-12-27', 500],
  ['alle sechs Tage', '2026-12-27', 500],
  ['every six days', '2026-12-27', 500],
  ['كل عشر أيام', '2026-12-31', 300],
  ['كل أربع شهور', '2027-04-21', 25],
  ['alle vier Monate', '2027-04-21', 25],
  ['every four months', '2027-04-21', 25],
  ['كل خمس شهور', '2027-05-21', 20],
  ['alle fünf Monate', '2027-05-21', 20],
  ['every five months', '2027-05-21', 20],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['راتب شهري', 'Gehaltseingang', 'دخل شهري'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['Schulmaterial', 'أدوات مدرسية', 'ضريبة', 'رسوم بنكية',
  'Bankgebühren', 'Medikamente', 'إيجار شقة', 'Geschenke',
  'مصاريف بيت', 'Supermarkt', 'Versicherungsbeitrag', 'اشتراك شهري'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Test/name/phone placeholders never reach parents.
for (const ph of ['test@test.com', 'name@instapay', 'phone@instapay',
  'رقمك هنا', 'اكتب الرقم هنا', '0100###', 'user@instapay',
  'yournumber@instapay', 'test@instapay']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
// A real-looking handle is NOT a placeholder.
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');
// 0 is never a paid destination / never paid.
eq(buildPaymentMethodLines({ instaPayId: '0', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'zero destination suppressed');

// --- 8. Homework done / partial / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['الواجب جاهز', 'homework ready', 'Hausaufgaben fertig', 'واجبها جاهز']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['half the homework', 'almost done homework', 'واجبها ناقص سؤال', 'حلت أغلب الواجب']) {
  eq(cardHw(hw).homeworkPctLabel, '50%', `card hw ${hw} 50%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('جزئي'), true, `prev hw ${hw} partial`);
}
for (const hw of ['الواجب مش جاهز', 'نسيت تعمل الواجب', 'الواجب اتنسى', 'homework not ready']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round51Lessons: ${n} assertions passed`);
