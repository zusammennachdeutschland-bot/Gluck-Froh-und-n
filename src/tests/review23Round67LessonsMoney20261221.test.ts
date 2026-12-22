/** Review23 round67 LESSONS/MONEY.
 * Fresh beyond R66: تم سداد مبلغ الدرس بالكامل/وصل تحويل الحصة/
 * lesson fee fully settled/Kursgebühr vollständig bezahlt re-billed,
 * الفلوس لسه ما وصلتش لحسابي/fee still not paid/Gebühr noch nicht
 * bezahlt owing unknown, دفعت جزء من فلوس الحصة/part of the fee
 * paid/einen Teil der Gebühr bezahlt partial, حضرت الحصة كاملة/
 * attended from start to finish/die ganze Stunde anwesend
 * attendance (+ did not show up for the lesson/heute nicht zum
 * Unterricht gekommen absent), درس عبر مكالمة فيديو/remote lesson
 * over the internet/Unterricht per Videokonferenz platform
 * (+ حصة وجها لوجه في السنتر/face to face lesson at the center/
 * Präsenzunterricht im Zentrum offline), today lesson was called
 * off/die heutige Stunde fällt aus status, حصة مجانية للطالبة/
 * complimentary lesson no fee/kostenfreie Probestunde exempt,
 * Greek/Hebrew/Arabic/Syriac/Samaritan/Devanagari/Kannada/
 * Malayalam/Balinese/Lepcha/OlChiki/Coptic/Phags-pa/Saurashtra/
 * Kayah/Rejang/Javanese/small-form numeric dates unparseable,
 * كل تمانية/تسعة وأربعين وألفين يوم وشهر frequencies advancing
 * monthly, finance categories (دخل الحصص الخاصة/private tutoring
 * revenue/إيرادات الاشتراكات الشهرية income, مصاريف الكهربا/
 * مصاريف الطباعة expense) signing 0, wallet address here please/
 * enter wallet address placeholders reaching parents, homework
 * كملت الواجب كله للآخر/finished every homework question/أنجزت كل
 * تمارين الواجب + الواجب فاضي ما اتكتبش فيه حاجة/homework page
 * left completely blank/ما كتبتش ولا كلمة في الواجب.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round67LessonsMoney20261221.test.ts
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
for (const s of ['تم سداد مبلغ الدرس بالكامل', 'وصل تحويل الحصة', 'lesson fee fully settled', 'Kursgebühr vollständig bezahlt']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['الفلوس لسه ما وصلتش لحسابي', 'fee still not paid', 'Gebühr noch nicht bezahlt']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفعت جزء من فلوس الحصة', 'part of the fee paid', 'einen Teil der Gebühr bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضرت الحصة كاملة', 'attended from start to finish', 'die ganze Stunde anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['did not show up for the lesson', 'heute nicht zum Unterricht gekommen']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس عبر مكالمة فيديو', 'remote lesson over the internet', 'Unterricht per Videokonferenz']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة وجها لوجه في السنتر', 'face to face lesson at the center', 'Präsenzunterricht im Zentrum']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['today lesson was called off', 'die heutige Stunde fällt aus']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['حصة مجانية للطالبة', 'complimentary lesson no fee', 'kostenfreie Probestunde']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Greek/Hebrew/Arabic/Syriac/Samaritan/Devanagari/Kannada/
// Malayalam/Balinese/Lepcha/OlChiki/Coptic/Phags-pa/Saurashtra/
// Kayah/Rejang/Javanese/small-form dates.
for (const sep of ['\u0387', '\u055C', '\u05F3', '\u05F4', '\u061E', '\u066A', '\u066B', '\u066C', '\u066D', '\u0700', '\u0703', '\u0704', '\u0705', '\u0706', '\u0707', '\u0708', '\u0709', '\u070A', '\u070B', '\u070C', '\u070D', '\u0830', '\u0831', '\u0832', '\u0833', '\u0834', '\u0835', '\u0836', '\u0837', '\u0838', '\u0839', '\u083A', '\u083B', '\u083C', '\u083D', '\u083E', '\u085E', '\u0970', '\u0C84', '\u0D4E', '\u1B4B', '\u1B4C', '\u1B74', '\u1B75', '\u1B76', '\u1B77', '\u1B78', '\u1B79', '\u1B7A', '\u1B7B', '\u1B7C', '\u1B7D', '\u1C3B', '\u1C3C', '\u1C3D', '\u1C3E', '\u1C3F', '\u1C7E', '\u1C7F', '\u2CF9', '\u2CFA', '\u2CFB', '\u2CFC', '\uA874', '\uA875', '\uA876', '\uA877', '\uA8CE', '\uA8CF', '\uA8F8', '\uA8F9', '\uA8FA', '\uA92E', '\uA92F', '\uA95F', '\uA9C1', '\uA9C2', '\uA9C3', '\uA9C4', '\uA9C5', '\uA9C6', '\uA9C7', '\uA9C8', '\uA9C9', '\uA9CA', '\uA9CB', '\uA9CC', '\uA9CD', '\uFE30', '\uFE31', '\uFE32', '\uFE4D', '\uFE4E', '\uFE4F', '\uFE54', '\uFE55', '\uFE56', '\uFE57', '\uFE5F', '\uFE60', '\uFE61', '\uFE68']) {
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${sep.codePointAt(0)!.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${sep.codePointAt(0)!.toString(16)}`);
}
eq(normalizeDateToISO('21\u038713\u03872026'), '', 'date Greek invalid month stays invalid');
eq(normalizeDateToISO('31\uA9C102\uA9C12026'), '', 'date Javanese invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تمانية وأربعين يوم', '2027-02-07', 62.5],
  ['every forty-eight days', '2027-02-07', 62.5],
  ['alle achtundvierzig Tage', '2027-02-07', 62.5],
  ['كل تمانية وأربعين شهر', '2030-12-21', 2.08],
  ['every forty-eight months', '2030-12-21', 2.08],
  ['alle achtundvierzig Monate', '2030-12-21', 2.08],
  ['كل تسعة وأربعين يوم', '2027-02-08', 61.22],
  ['every forty-nine days', '2027-02-08', 61.22],
  ['alle neunundvierzig Tage', '2027-02-08', 61.22],
  ['كل ألفين يوم', '2032-06-12', 1.5],
  ['every two thousand days', '2032-06-12', 1.5],
  ['alle zweitausend Tage', '2032-06-12', 1.5],
  ['كل ألفين شهر', '2193-08-21', 0.05],
  ['every two thousand months', '2193-08-21', 0.05],
  ['alle zweitausend Monate', '2193-08-21', 0.05],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل الحصص الخاصة', 'private tutoring revenue', 'إيرادات الاشتراكات الشهرية'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف الكهربا', 'مصاريف الطباعة'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['wallet address here please', 'enter wallet address']) {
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
for (const hw of ['كملت الواجب كله للآخر', 'finished every homework question', 'أنجزت كل تمارين الواجب']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['الواجب فاضي ما اتكتبش فيه حاجة', 'homework page left completely blank', 'ما كتبتش ولا كلمة في الواجب']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round67LessonsMoney: ${n} assertions passed`);
