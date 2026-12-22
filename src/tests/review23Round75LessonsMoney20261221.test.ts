/** Review23 round75 LESSONS/MONEY.
 * Fresh beyond R74: قبضت تمن الحصة بالكامل/lesson price received
 * in full/Stundenpreis vollständig eingegangen re-billed, تمن الحصة
 * لسه ما وصلش/lesson price has not arrived yet/Stundenpreis noch
 * nicht eingegangen owing, دفع سدس تمن الحصة بس/paid a sixth of
 * the lesson price/nur ein Sechstel des Stundenpreises bezahlt
 * partial, كان موجود من أول دقيقة في الحصة/was there from the
 * first minute of the lesson/war ab der ersten Minute der Stunde
 * da attendance (+ ما بانش في حصة النهاردة خالص/did not appear in
 * todays lesson at all/ist in der heutigen Stunde gar nicht
 * aufgetaucht absent), حصة لايف عبر جوجل ميت/live lesson over
 * google meet/Online-Stunde per Google Meet platform (+ حصة
 * حضورية في فصل المدرسة/in person lesson in the school classroom/
 * Präsenzstunde im Klassenzimmer der Schule offline), حصة النهاردة
 * اتحذفت من الجدول/todays lesson was removed from the schedule/die
 * heutige Stunde wurde aus dem Plan gestrichen status, حصة هدية من
 * غير تمن/gift lesson with no price/Geschenkstunde ohne Preis
 * exempt, tie/caret/question/bullet/low-asterisk/reversed-semicolon/
 * letterlike/math/supplemental-punctuation numeric dates
 * unparseable, كل تلاتة وستين شهر/أربعة وستين يوم frequencies
 * advancing monthly, finance categories (دخل مراجعات ليلة
 * الامتحان/exam eve revision income income, مصاريف طباعة
 * المذكرات/booklet printing expenses expense) signing 0,
 * instapay-username placeholders reaching parents, homework خلصت
 * حل كل الواجب/finished solving all the homework/die gesamte
 * Hausaufgabe fertig gelöst + ما خلصتش حل الواجب/did not finish
 * solving the homework/die Hausaufgabe nicht fertig gelöst.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round75LessonsMoney20261221.test.ts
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
for (const s of ['قبضت تمن الحصة بالكامل', 'lesson price received in full', 'Stundenpreis vollständig eingegangen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['تمن الحصة لسه ما وصلش', 'lesson price has not arrived yet', 'Stundenpreis noch nicht eingegangen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع سدس تمن الحصة بس', 'paid a sixth of the lesson price', 'nur ein Sechstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['كان موجود من أول دقيقة في الحصة', 'was there from the first minute of the lesson', 'war ab der ersten Minute der Stunde da']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما بانش في حصة النهاردة خالص', 'did not appear in todays lesson at all', 'ist in der heutigen Stunde gar nicht aufgetaucht']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة لايف عبر جوجل ميت', 'live lesson over google meet', 'Online-Stunde per Google Meet']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة حضورية في فصل المدرسة', 'in person lesson in the school classroom', 'Präsenzstunde im Klassenzimmer der Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['حصة النهاردة اتحذفت من الجدول', 'todays lesson was removed from the schedule', 'die heutige Stunde wurde aus dem Plan gestrichen']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['حصة هدية من غير تمن', 'gift lesson with no price', 'Geschenkstunde ohne Preis']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Tie/caret/question/bullet/letterlike/math/supplemental dates.
for (const sep of ['\u2040', '\u2041', '\u2047', '\u2048', '\u2049', '\u204A', '\u204B', '\u204C', '\u204D', '\u204E', '\u204F', '\u2101', '\u2102', '\u2103', '\u2105', '\u2106', '\u2107', '\u2108', '\u2109', '\u210A', '\u2117', '\u2118', '\u2119', '\u211A', '\u211B', '\u211C', '\u211D', '\u211F', '\u2120', '\u2121', '\u2122', '\u2123', '\u2125', '\u2127', '\u2128', '\u2129', '\u212A', '\u212C', '\u212D', '\u212F', '\u2130', '\u2131', '\u2132', '\u2133', '\u2135', '\u2136', '\u2137', '\u2138', '\u2139', '\u213A', '\u213B', '\u213C', '\u213D', '\u213E', '\u213F', '\u2140', '\u2141', '\u2142', '\u2143', '\u2144', '\u2145', '\u2146', '\u2147', '\u2148', '\u2149', '\u214A', '\u214C', '\u214D', '\u214E', '\u214F', '\u2189', '\u2190', '\u21D2', '\u2200', '\u2201', '\u2202', '\u2203', '\u2204', '\u2205', '\u2206', '\u2207', '\u2208', '\u2209', '\u220A', '\u220B', '\u220C', '\u220D', '\u220F', '\u2210', '\u2211', '\u2213', '\u2214', '\u2216', '\u2217', '\u2218', '\u221B', '\u221C', '\u221D', '\u221E', '\u221F', '\u2220', '\u2221', '\u2222', '\u2223', '\u2224', '\u2225', '\u2E53', '\u2E54', '\u2E55', '\u2E56', '\u2E57', '\u2E58', '\u2E59', '\u2E5A', '\u2E5B', '\u2E5C', '\u2E5D']) {
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${sep.codePointAt(0)!.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${sep.codePointAt(0)!.toString(16)}`);
}
eq(normalizeDateToISO('21\u204013\u20402026'), '', 'date tie invalid month stays invalid');
eq(normalizeDateToISO('31\u204C02\u204C2026'), '', 'date bullet invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تلاتة وستين شهر', '2032-03-21', 1.59],
  ['every sixty-three months', '2032-03-21', 1.59],
  ['alle dreiundsechzig Monate', '2032-03-21', 1.59],
  ['كل أربعة وستين يوم', '2027-02-23', 46.88],
  ['every sixty-four days', '2027-02-23', 46.88],
  ['alle vierundsechzig Tage', '2027-02-23', 46.88],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل مراجعات ليلة الامتحان', 'exam eve revision income'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف طباعة المذكرات', 'booklet printing expenses'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['add your instapay username please', 'instapay nutzername bitte hinzufügen', 'ضيف يوزر انستاباي لو سمحت']) {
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
for (const hw of ['خلصت حل كل الواجب', 'finished solving all the homework', 'die gesamte Hausaufgabe fertig gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما خلصتش حل الواجب', 'did not finish solving the homework', 'die Hausaufgabe nicht fertig gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R74 phrases still classify (no regression).
eq(normalizeRecordedToken('قبضت أجرة الحصة كاملة'), 'paid', 'neighbor R74 paid');
eq(normalizeRecordedToken('حصة عن بعد عبر مايكروسوفت تيمز'), 'online', 'neighbor R74 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل اتنين وستين يوم'), '2027-02-21', 'neighbor R74 frequency');
eq(normalizeDateToISO('21\u00B612\u00B62026'), '2026-12-21', 'neighbor R74 date separator');

console.log(`review23Round75LessonsMoney: ${n} assertions passed`);
