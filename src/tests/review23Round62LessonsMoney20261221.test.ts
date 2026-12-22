/** Review23 round62 LESSONS/MONEY.
 * Fresh beyond R61: تم تحويل المبلغ بالكامل/الفلوس بقت عندي/Betrag ist
 * eingegangen re-billed, لسه المبلغ ما وصلش/outstanding balance remains
 * owing unknown, دفعت دفعة أولى/Anzahlung geleistet partial, حضرت من
 * أول الحصة لآخرها/was in class today attendance (+ ما جاتش الحصة
 * النهاردة/غابت عن درس النهاردة/she was absent today absent), حصة لايف
 * أونلاين/live online class/per Livestream platform (+ in-person class
 * session/حصة حضور شخصي offline), der Unterricht fällt heute aus
 * status, حصة مجانا من غير مقابل exempt, hyphenation-point/dot-operator/
 * katakana/fullwidth/Syriac/Mongolian/Myanmar/Khmer/Philippine/runic/
 * two-dot/double-hyphen/Armenian-hyphen/oblique-hyphen numeric dates
 * unparseable, كل اتنين وتلاتين/تلاتة وتلاتين/خمسة وأربعين/ستمية يوم
 * وشهر frequencies advancing monthly, finance categories (مبيعات
 * الكورسات/course sales/أرباح القناة/channel revenue income, مصاريف
 * الضيافة/hospitality costs/مصاريف الإعلانات/مصاريف الصيانة الدورية
 * expense) signing 0, اكتب رقم الواتساب هنا/deine WhatsApp-Nummer
 * hier/حط لينك الدفع هنا placeholders reaching parents, homework
 * الواجب اتحل من أوله لآخره/أنهت الواجب بالكامل + الواجب لسه ما
 * اتفتحش/homework still not done.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round62LessonsMoney20261221.test.ts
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
for (const s of ['تم تحويل المبلغ بالكامل', 'الفلوس بقت عندي', 'Betrag ist eingegangen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه المبلغ ما وصلش', 'outstanding balance remains']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
eq(normalizeRecordedToken('دفعت دفعة أولى'), 'partial', 'token دفعت دفعة أولى partial');
// Anzahlung = deposit/عربون: advance, not partial (R47).
eq(normalizeRecordedToken('Anzahlung geleistet'), 'advance_payment', 'token Anzahlung geleistet advance');

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضرت من أول الحصة لآخرها', 'was in class today']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما جاتش الحصة النهاردة', 'غابت عن درس النهاردة', 'she was absent today']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة لايف أونلاين', 'live online class', 'per Livestream']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['in-person class session', 'حصة حضور شخصي']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
eq(normalizeRecordedToken('der Unterricht fällt heute aus'), 'cancelled', 'token der Unterricht fällt heute aus cancelled');
deep(resolveReportGroupPayTargets(lesson({ status: 'der Unterricht fällt heute aus' }), [stu('s1')], 400, null, '2026-12-21'), [], 'der Unterricht fällt heute aus bills nobody');
eq(normalizeRecordedToken('حصة مجانا من غير مقابل'), 'exempted', 'token حصة مجانا من غير مقابل exempted');
deep(payT('حصة مجانا من غير مقابل', 0), [], 'payTargets حصة مجانا من غير مقابل never billed');

// --- 4. Hyphenation/dot-operator/fullwidth/Syriac/runic-like dates.
for (const sep of ['\u2027', '\u22C5', '\u30FB', '\uFF0E', '\uFF0C', '\u0701', '\u0702', '\u1803', '\u104A', '\u104B', '\u17D4', '\u1735', '\u1736', '\u16EB', '\u16EC', '\u16ED', '\u205A', '\u205D', '\u205E', '\u2E40', '\u058A', '\u1806', '\u2E17', '\u2E1A']) {
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${sep.codePointAt(0)!.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${sep.codePointAt(0)!.toString(16)}`);
}
eq(normalizeDateToISO('21\u202713\u20272026'), '', 'date hyphenation-point invalid month stays invalid');
eq(normalizeDateToISO('31\uFF0E02\uFF0E2026'), '', 'date fullwidth-stop invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل اتنين وتلاتين يوم', '2027-01-22', 93.75],
  ['every thirty-two days', '2027-01-22', 93.75],
  ['alle zweiunddreißig Tage', '2027-01-22', 93.75],
  ['كل اتنين وتلاتين شهر', '2029-08-21', 3.13],
  ['every thirty-two months', '2029-08-21', 3.13],
  ['alle zweiunddreißig Monate', '2029-08-21', 3.13],
  ['كل تلاتة وتلاتين يوم', '2027-01-23', 90.91],
  ['every thirty-three days', '2027-01-23', 90.91],
  ['alle dreiunddreißig Tage', '2027-01-23', 90.91],
  ['كل خمسة وأربعين يوم', '2027-02-04', 66.67],
  ['every forty-five days', '2027-02-04', 66.67],
  ['alle fünfundvierzig Tage', '2027-02-04', 66.67],
  ['كل ستمية يوم', '2028-08-12', 5],
  ['every six hundred days', '2028-08-12', 5],
  ['alle sechshundert Tage', '2028-08-12', 5],
  ['كل ستمية شهر', '2076-12-21', 0.17],
  ['every six hundred months', '2076-12-21', 0.17],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['مبيعات الكورسات', 'course sales', 'أرباح القناة', 'channel revenue'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف الضيافة', 'hospitality costs', 'مصاريف الإعلانات', 'مصاريف الصيانة الدورية'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['اكتب رقم الواتساب هنا', 'deine WhatsApp-Nummer hier', 'حط لينك الدفع هنا', 'enter payment link', 'اكتب اسم الحساب هنا']) {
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
for (const hw of ['الواجب اتحل من أوله لآخره', 'homework fully completed today', 'أنهت الواجب بالكامل', 'خلصت كل أسئلة الواجب']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['الواجب لسه ما اتفتحش', 'homework still not done']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round62LessonsMoney: ${n} assertions passed`);
