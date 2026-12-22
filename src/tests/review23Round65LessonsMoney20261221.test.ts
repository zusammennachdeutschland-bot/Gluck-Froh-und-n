/** Review23 round65 LESSONS/MONEY.
 * Fresh beyond R64: استلمت فلوس الحصة كاملة/وصلني المبلغ على المحفظة/
 * Betrag vollständig erhalten re-billed, لسه ما دفعتش حاجة/لسه المبلغ
 * ما اتدفعش owing unknown, دفعت نص المبلغ/half the amount paid
 * partial, حضرت الحصة كلها من الأول للآخر/attended the entire lesson
 * attendance (+ ما جاتش الحصة خالص/missed the whole lesson absent),
 * حصة لايف على زوم/live on Zoom lesson/per Videoanruf platform
 * (+ حصة في السنتر/lesson at the center offline), der Unterricht ist
 * ausgefallen/الحصة اتلغت من الجدول status, completely free lesson/
 * kostenlose Unterrichtsstunde exempt, Gujarati/Oriya/Malayalam/Thai/
 * Tibetan/Myanmar/Khmer/Mongolian/Limbu/Balinese/Javanese/TaiViet/
 * Meetei numeric dates unparseable, كل واحد/اتنين/تلاتة وأربعين
 * وتسعمية يوم وشهر frequencies advancing monthly, finance categories
 * (دخل حصص التقوية/tutoring income/مبيعات الكتب المدرسية income,
 * مصاريف المواصلات/transportation costs/مصاريف صيانة العربية
 * expense) signing 0, رقم وي كاش بتاعك هنا/معرف انستاباي بتاعك/رقم
 * حسابك البنكي هنا placeholders reaching parents, homework خلصت
 * الواجب كله من أوله لآخره/homework done from start to finish/أنهت
 * حل الواجب بالكامل + الواجب ما اتعملش ولا سؤال/homework not even
 * started/ما حلتش ولا سؤال في الواجب.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round65LessonsMoney20261221.test.ts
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
for (const s of ['استلمت فلوس الحصة كاملة', 'وصلني المبلغ على المحفظة', 'Betrag vollständig erhalten']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه ما دفعتش حاجة', 'لسه المبلغ ما اتدفعش']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفعت نص المبلغ', 'half the amount paid'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضرت الحصة كلها من الأول للآخر', 'attended the entire lesson']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما جاتش الحصة خالص', 'missed the whole lesson']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة لايف على زوم', 'live on Zoom lesson', 'per Videoanruf']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة في السنتر', 'lesson at the center']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['der Unterricht ist ausgefallen', 'الحصة اتلغت من الجدول']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['completely free lesson', 'kostenlose Unterrichtsstunde']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Gujarati/Oriya/Malayalam/Thai/Tibetan/Myanmar/Khmer/Mongolian/
// Limbu/Balinese/Javanese/TaiViet/Meetei dates.
for (const sep of ['\u0AF1', '\u0B70', '\u0D79', '\u0E4F', '\u0F08', '\u104F', '\u109E', '\u17D8', '\u1801', '\u1802', '\u1804', '\u1805', '\u1807', '\u1808', '\u1809', '\u180A', '\u1944', '\u1945', '\u1B5E', '\u1B5F', '\uA9DE', '\uA9DF', '\uAADE', '\uAAF0', '\uAAF1']) {
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${sep.codePointAt(0)!.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${sep.codePointAt(0)!.toString(16)}`);
}
eq(normalizeDateToISO('21\u180113\u18012026'), '', 'date Mongolian invalid month stays invalid');
eq(normalizeDateToISO('31\u0E4F02\u0E4F2026'), '', 'date Thai invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل واحد وأربعين يوم', '2027-01-31', 73.17],
  ['every forty-one days', '2027-01-31', 73.17],
  ['alle einundvierzig Tage', '2027-01-31', 73.17],
  ['كل واحد وأربعين شهر', '2030-05-21', 2.44],
  ['every forty-one months', '2030-05-21', 2.44],
  ['alle einundvierzig Monate', '2030-05-21', 2.44],
  ['كل اتنين وأربعين يوم', '2027-02-01', 71.43],
  ['every forty-two days', '2027-02-01', 71.43],
  ['alle zweiundvierzig Tage', '2027-02-01', 71.43],
  ['كل تلاتة وأربعين يوم', '2027-02-02', 69.77],
  ['every forty-three days', '2027-02-02', 69.77],
  ['alle dreiundvierzig Tage', '2027-02-02', 69.77],
  ['كل تسعمية يوم', '2029-06-08', 3.33],
  ['every nine hundred days', '2029-06-08', 3.33],
  ['alle neunhundert Tage', '2029-06-08', 3.33],
  ['كل تسعمية شهر', '2101-12-21', 0.11],
  ['every nine hundred months', '2101-12-21', 0.11],
  ['alle neunhundert Monate', '2101-12-21', 0.11],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل حصص التقوية', 'tutoring income', 'مبيعات الكتب المدرسية'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف المواصلات', 'transportation costs', 'مصاريف صيانة العربية'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['رقم وي كاش بتاعك هنا', 'معرف انستاباي بتاعك', 'رقم حسابك البنكي هنا', 'your WE Pay number here', 'deine Bankverbindung hier']) {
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
for (const hw of ['خلصت الواجب كله من أوله لآخره', 'homework done from start to finish', 'أنهت حل الواجب بالكامل']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['الواجب ما اتعملش ولا سؤال', 'homework not even started', 'ما حلتش ولا سؤال في الواجب']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round65LessonsMoney: ${n} assertions passed`);
