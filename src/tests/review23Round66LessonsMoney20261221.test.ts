/** Review23 round66 LESSONS/MONEY.
 * Fresh beyond R65: الفلوس وصلت كاملة/تم استلام مبلغ الحصة/Zahlung
 * vollständig eingegangen re-billed, المبلغ لسه ما اتدفعش/الفلوس لسه
 * ما جاتش owing unknown, دفعت جزء صغير من المبلغ/partial amount paid
 * partial, حضرت الدرس من أوله لآخره/was present for the whole lesson
 * attendance (+ غابت عن الحصة كلها/absent for the entire lesson),
 * حصة مباشرة على الإنترنت/lesson via video call/Online-
 * Unterrichtsstunde platform (+ حصة في مقر المدرسة/in-person lesson
 * at school offline), تم إلغاء حصة اليوم/die Stunde wurde abgesagt
 * status, درس مجاني تماما/free lesson for the student exempt,
 * Gurmukhi/Gujarati/Oriya/Telugu/Malayalam/Sinhala/Thai/Tibetan/
 * Myanmar/Khmer/Mongolian/Limbu/Balinese/Cham numeric dates
 * unparseable, كل أربعة/ستة/سبعة وأربعين وألف يوم وشهر frequencies
 * advancing monthly, finance categories (إيرادات الكورسات المسجلة/
 * online course revenue/مبيعات المذكرات الدراسية income, مصاريف
 * الإنترنت/internet costs/مصاريف الأدوات المكتبية expense) signing 0,
 * اكتبي رقم المحفظة هنا/deine InstaPay-Adresse/رقم المحفظة بتاع
 * حضرتك/حساب انستاباي الخاص بيك/bank account details here
 * placeholders reaching parents, homework خلصت كل الواجب من أوله
 * لآخره/all homework completed in full/أنهت كل أسئلة الواجب +
 * الواجب لسه ما اتعملش منه حاجة/homework completely untouched/
 * ما فتحتش كراسة الواجب.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round66LessonsMoney20261221.test.ts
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
for (const s of ['الفلوس وصلت كاملة', 'تم استلام مبلغ الحصة', 'Zahlung vollständig eingegangen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['المبلغ لسه ما اتدفعش', 'الفلوس لسه ما جاتش']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفعت جزء صغير من المبلغ', 'partial amount paid'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضرت الدرس من أوله لآخره', 'was present for the whole lesson']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['غابت عن الحصة كلها', 'absent for the entire lesson']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة مباشرة على الإنترنت', 'lesson via video call', 'Online-Unterrichtsstunde']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة في مقر المدرسة', 'in-person lesson at school']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['تم إلغاء حصة اليوم', 'die Stunde wurde abgesagt']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['درس مجاني تماما', 'free lesson for the student']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Gurmukhi/Gujarati/Oriya/Telugu/Malayalam/Sinhala/Thai/
// Tibetan/Myanmar/Khmer/Mongolian/Limbu/Balinese/Cham dates.
for (const sep of ['\u0A76', '\u0AF0', '\u0B77', '\u0C77', '\u0D4F', '\u0DF4', '\u0E5A', '\u0E5B', '\u0F04', '\u0F05', '\u0F06', '\u0F07', '\u0F0E', '\u0F11', '\u0F12', '\u104C', '\u104D', '\u17D9', '\u17DA', '\u1800', '\u1940', '\u1B5D', '\uAA5C', '\uAA5D', '\uAA5E', '\uAA5F']) {
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${sep.codePointAt(0)!.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${sep.codePointAt(0)!.toString(16)}`);
}
eq(normalizeDateToISO('21\u180013\u18002026'), '', 'date Mongolian invalid month stays invalid');
eq(normalizeDateToISO('31\u0E5A02\u0E5A2026'), '', 'date Thai invalid day stays invalid');

// --- 5. Frequencies advancing monthly (45 already covered earlier).
for (const [f, next, commit] of [
  ['كل أربعة وأربعين يوم', '2027-02-03', 68.18],
  ['every forty-four days', '2027-02-03', 68.18],
  ['alle vierundvierzig Tage', '2027-02-03', 68.18],
  ['كل أربعة وأربعين شهر', '2030-08-21', 2.27],
  ['every forty-four months', '2030-08-21', 2.27],
  ['alle vierundvierzig Monate', '2030-08-21', 2.27],
  ['كل ستة وأربعين يوم', '2027-02-05', 65.22],
  ['every forty-six days', '2027-02-05', 65.22],
  ['alle sechsundvierzig Tage', '2027-02-05', 65.22],
  ['كل سبعة وأربعين يوم', '2027-02-06', 63.83],
  ['every forty-seven days', '2027-02-06', 63.83],
  ['alle siebenundvierzig Tage', '2027-02-06', 63.83],
  ['كل ألف يوم', '2029-09-16', 3],
  ['every one thousand days', '2029-09-16', 3],
  ['alle tausend Tage', '2029-09-16', 3],
  ['كل ألف شهر', '2110-04-21', 0.1],
  ['every one thousand months', '2110-04-21', 0.1],
  ['alle tausend Monate', '2110-04-21', 0.1],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['إيرادات الكورسات المسجلة', 'online course revenue', 'مبيعات المذكرات الدراسية'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف الإنترنت', 'internet costs', 'مصاريف الأدوات المكتبية'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['اكتبي رقم المحفظة هنا', 'deine InstaPay-Adresse', 'رقم المحفظة بتاع حضرتك', 'حساب انستاباي الخاص بيك', 'bank account details here']) {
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
for (const hw of ['خلصت كل الواجب من أوله لآخره', 'all homework completed in full', 'أنهت كل أسئلة الواجب']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['الواجب لسه ما اتعملش منه حاجة', 'homework completely untouched', 'ما فتحتش كراسة الواجب']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round66LessonsMoney: ${n} assertions passed`);
