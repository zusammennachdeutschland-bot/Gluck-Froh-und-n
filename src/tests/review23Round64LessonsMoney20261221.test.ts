/** Review23 round64 LESSONS/MONEY.
 * Fresh beyond R63: قبضت الحساب كامل/التحويل وصل حسابي/money hit my
 * account re-billed, لسه عليها حساب مفتوح/amount remains unpaid owing
 * unknown, سددت جزء من الحساب/paid the first installment partial,
 * حضرت الحصة من أولها/was present for the whole class attendance
 * (+ ما جاتش درس النهاردة/غابت عن الحصة اليوم/was absent from class
 * absent), حصة بث مباشر أونلاين/virtual live lesson/per
 * Online-Meeting platform (+ حصة حضورية في المدرسة/in-person at
 * school offline), der Unterricht wurde abgesagt/الحصة اتشالت من
 * الجدول status, حصة بلا مقابل مادي/free session no charge exempt,
 * Ethiopic/Tibetan/Devanagari/Armenian/Hebrew/NKo/Lisu numeric dates
 * unparseable, كل سبعة وتلاتين/تمانية وتلاتين/تسعة وتلاتين/تمنمية
 * يوم وشهر frequencies advancing monthly, finance categories (دخل
 * الكورسات الأونلاين/online course income/مبيعات المذكرات الورقية
 * income, مصاريف التصوير/printing and copying/فاتورة الإنترنت
 * expense) signing 0, اكتب رقم أورانج كاش هنا/حط رقم اتصالات كاش
 * هنا/enter your Orange Cash number placeholders reaching parents,
 * homework homework completed in full/خلصت الواجب من أوله لآخره/
 * أنهت الواجب من أوله لآخره + الواجب ما اتحلش خالص/الواجب ما
 * اتكتبش خالص/homework never done.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round64LessonsMoney20261221.test.ts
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
for (const s of ['قبضت الحساب كامل', 'التحويل وصل حسابي', 'money hit my account']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه عليها حساب مفتوح', 'amount remains unpaid']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['سددت جزء من الحساب', 'paid the first installment'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضرت الحصة من أولها', 'was present for the whole class']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما جاتش درس النهاردة', 'غابت عن الحصة اليوم', 'was absent from class']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة بث مباشر أونلاين', 'virtual live lesson', 'per Online-Meeting']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة حضورية في المدرسة', 'in-person at school']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['der Unterricht wurde abgesagt', 'الحصة اتشالت من الجدول']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['حصة بلا مقابل مادي', 'free session no charge']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Ethiopic/Tibetan/Devanagari/Armenian/Hebrew/NKo/Lisu dates.
for (const sep of ['\u1361', '\u1363', '\u1364', '\u1365', '\u1366', '\u1367', '\u1368', '\u0F0D', '\u0F14', '\u0964', '\u0965', '\u055D', '\u055E', '\u05C0', '\u05C3', '\u05C6', '\u07F7', '\u07F8', '\uA4F8', '\uA4F9', '\uA4FA', '\uA4FB', '\uA4FC', '\uA4FD', '\uA4FE', '\uA4FF']) {
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${sep.codePointAt(0)!.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${sep.codePointAt(0)!.toString(16)}`);
}
eq(normalizeDateToISO('21\u136113\u13612026'), '', 'date Ethiopic invalid month stays invalid');
eq(normalizeDateToISO('31\u096402\u09642026'), '', 'date danda invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل سبعة وتلاتين يوم', '2027-01-27', 81.08],
  ['every thirty-seven days', '2027-01-27', 81.08],
  ['alle siebenunddreißig Tage', '2027-01-27', 81.08],
  ['كل سبعة وتلاتين شهر', '2030-01-21', 2.7],
  ['every thirty-seven months', '2030-01-21', 2.7],
  ['alle siebenunddreißig Monate', '2030-01-21', 2.7],
  ['كل تمانية وتلاتين يوم', '2027-01-28', 78.95],
  ['every thirty-eight days', '2027-01-28', 78.95],
  ['alle achtunddreißig Tage', '2027-01-28', 78.95],
  ['كل تسعة وتلاتين يوم', '2027-01-29', 76.92],
  ['every thirty-nine days', '2027-01-29', 76.92],
  ['alle neununddreißig Tage', '2027-01-29', 76.92],
  ['كل تمنمية يوم', '2029-02-28', 3.75],
  ['every eight hundred days', '2029-02-28', 3.75],
  ['alle achthundert Tage', '2029-02-28', 3.75],
  ['كل تمنمية شهر', '2093-08-21', 0.13],
  ['every eight hundred months', '2093-08-21', 0.13],
  ['alle achthundert Monate', '2093-08-21', 0.13],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل الكورسات الأونلاين', 'online course income', 'مبيعات المذكرات الورقية'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف التصوير', 'printing and copying', 'فاتورة الإنترنت'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['اكتب رقم أورانج كاش هنا', 'حط رقم اتصالات كاش هنا', 'enter your Orange Cash number', 'deine Orange-Cash-Nummer hier', 'اكتب معرف الدفع هنا']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['homework completed in full', 'خلصت الواجب من أوله لآخره', 'أنهت الواجب من أوله لآخره']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['الواجب ما اتحلش خالص', 'الواجب ما اتكتبش خالص', 'homework never done']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round64LessonsMoney: ${n} assertions passed`);
