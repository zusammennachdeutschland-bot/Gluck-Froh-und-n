/** Review23 round63 LESSONS/MONEY.
 * Fresh beyond R62: الفلوس دخلت جيبي/وصلني التحويل كامل/payment
 * landed in my account re-billed, لسه الحساب ما اتسددش/balance is
 * still unpaid owing unknown, دفعت أول قسط/erste Rate bezahlt
 * partial, حضرت الدرس كامل/attended class in full attendance
 * (+ ما حضرتش درس النهاردة/لم تحضر الحصة اليوم/did not show up for
 * class absent), حصة عبر الإنترنت مباشرة/online live session/per
 * Zoom-Meeting platform (+ حصة وجهاً لوجه في المركز/on-site lesson
 * offline), der Termin wurde gestrichen status, حصة من غير فلوس
 * خالص/kostenlose Stunde exempt, supplemental-punctuation/Vai
 * numeric dates unparseable, كل أربعة وتلاتين/خمسة وتلاتين/ستة
 * وتلاتين/سبعمية يوم وشهر frequencies advancing monthly, finance
 * categories (دخل الدروس الخصوصية/private lesson income/مبيعات
 * الملازم income, مصاريف التسويق/marketing expenses/utility bills
 * expense) signing 0, اكتب رقم فودافون كاش هنا/حط معرف انستاباي
 * هنا/enter your InstaPay handle placeholders reaching parents,
 * homework الواجب خلص كله النهاردة/homework done completely/أنجزت
 * الواجب كامل + الواجب ما اتعملش خالص/homework was not done at all.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round63LessonsMoney20261221.test.ts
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
for (const s of ['الفلوس دخلت جيبي', 'وصلني التحويل كامل', 'payment landed in my account']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه الحساب ما اتسددش', 'balance is still unpaid']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفعت أول قسط', 'erste Rate bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضرت الدرس كامل', 'attended class in full']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرتش درس النهاردة', 'لم تحضر الحصة اليوم', 'did not show up for class']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة عبر الإنترنت مباشرة', 'online live session', 'per Zoom-Meeting']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة وجهاً لوجه في المركز', 'on-site lesson']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
eq(normalizeRecordedToken('der Termin wurde gestrichen'), 'cancelled', 'token der Termin wurde gestrichen cancelled');
deep(resolveReportGroupPayTargets(lesson({ status: 'der Termin wurde gestrichen' }), [stu('s1')], 400, null, '2026-12-21'), [], 'der Termin wurde gestrichen bills nobody');
for (const s of ['حصة من غير فلوس خالص', 'kostenlose Stunde']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Supplemental-punctuation / Vai numeric dates.
for (const sep of ['\u2E0F', '\u2E10', '\u2E11', '\u2E12', '\u2E13', '\u2E14', '\u2E15', '\u2E16', '\u2E18', '\u2E19', '\u2E1B', '\u2E1E', '\u2E1F', '\u2E20', '\u2E21', '\u2E22', '\u2E23', '\u2E24', '\u2E25', '\u2E26', '\u2E27', '\u2E28', '\u2E29', '\u2E2A', '\u2E2B', '\u2E2C', '\u2E2D', '\u2E2E', '\u2E2F', '\u2E30', '\u2E31', '\u2E32', '\u2E33', '\u2E35', '\u2E36', '\u2E37', '\u2E38', '\u2E39', '\u2E3C', '\u2E3D', '\u2E44', '\u2E45', '\uA60E', '\uA60F', '\uA6F2', '\uA6F3']) {
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${sep.codePointAt(0)!.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${sep.codePointAt(0)!.toString(16)}`);
}
eq(normalizeDateToISO('21\u2E0F13\u2E0F2026'), '', 'date paragraphos invalid month stays invalid');
eq(normalizeDateToISO('31\uA60E02\uA60E2026'), '', 'date Vai-stop invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل أربعة وتلاتين يوم', '2027-01-24', 88.24],
  ['every thirty-four days', '2027-01-24', 88.24],
  ['alle vierunddreißig Tage', '2027-01-24', 88.24],
  ['كل أربعة وتلاتين شهر', '2029-10-21', 2.94],
  ['every thirty-four months', '2029-10-21', 2.94],
  ['alle vierunddreißig Monate', '2029-10-21', 2.94],
  ['كل خمسة وتلاتين يوم', '2027-01-25', 85.71],
  ['every thirty-five days', '2027-01-25', 85.71],
  ['alle fünfunddreißig Tage', '2027-01-25', 85.71],
  ['كل ستة وتلاتين يوم', '2027-01-26', 83.33],
  ['every thirty-six days', '2027-01-26', 83.33],
  ['alle sechsunddreißig Tage', '2027-01-26', 83.33],
  ['كل سبعمية يوم', '2028-11-20', 4.29],
  ['every seven hundred days', '2028-11-20', 4.29],
  ['alle siebenhundert Tage', '2028-11-20', 4.29],
  ['كل سبعمية شهر', '2085-04-21', 0.14],
  ['every seven hundred months', '2085-04-21', 0.14],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل الدروس الخصوصية', 'private lesson income', 'مبيعات الملازم'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف التسويق', 'marketing expenses', 'utility bills'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['اكتب رقم فودافون كاش هنا', 'حط معرف انستاباي هنا', 'enter your InstaPay handle', 'اكتب رقم المحفظة الإلكترونية هنا', 'deine Wallet-Nummer hier']) {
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
for (const hw of ['الواجب خلص كله النهاردة', 'homework done completely', 'أنجزت الواجب كامل']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['الواجب ما اتعملش خالص', 'homework was not done at all']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round63LessonsMoney: ${n} assertions passed`);
