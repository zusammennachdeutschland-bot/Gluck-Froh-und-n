/** Review23 round76 LESSONS/MONEY.
 * Fresh beyond R75: وصلني مبلغ الحصة كله/تمن الحصة وصلني كامل/
 * lesson amount received in full/Stundenbetrag vollständig
 * eingegangen re-billed, لسه فلوس الحصة ما وصلتنيش/lesson money
 * has not reached me yet/Stundengeld noch nicht bei mir
 * eingegangen owing, دفع سبع تمن الحصة بس/paid a seventh of the
 * lesson price/nur ein Siebtel des Stundenpreises bezahlt partial,
 * كان متابع الحصة من الأول/was following the lesson from the
 * start/hat die Stunde von Anfang an verfolgt attendance
 * (+ اختفى من حصة النهاردة تماما/disappeared from todays lesson
 * completely/ist aus der heutigen Stunde komplett verschwunden
 * absent), حصة مباشرة عبر زوم لايف/live lesson via zoom live/
 * Live-Stunde über Zoom live platform (+ وجاهية في مقر المركز/in
 * person at the centre premises/Präsenz im Zentrum offline),
 * اتشالت من الجدول الزمني/was taken off the timetable/wurde aus
 * dem Stundenplan entfernt status, مجانا بدون مقابل/free of
 * charge with no payment/kostenlos ohne Bezahlung exempt,
 * space/zero-width/general-punctuation/letterlike/CJK/small-form/
 * fullwidth numeric dates unparseable (incl. U+2060/U+FEFF/
 * U+FF5E/U+FF3F; U+060C/U+061B/U+066C/U+0701-070A/U+1802-1805/
 * U+A4F8-A4FD/U+FE4D-FE4F already parsed), كل سبعة وستين شهر/
 * خمسة/ستة وستين يوم/ستة وستين شهر/سنتين وست شهور frequencies
 * advancing monthly, finance categories (دخل تصوير المحاضرات/
 * lecture filming income income, مصاريف شراء الكتب الخارجية/
 * external book purchase expenses expense) signing 0,
 * wallet-username placeholders reaching parents, homework أنهيت
 * حل تمارين الواجب كلها/finished solving all the homework
 * exercises/alle Hausaufgabenübungen fertig gelöst + ما أنهيتش
 * حل تمارين الواجب/did not finish solving the homework
 * exercises/die Hausaufgabenübungen nicht fertig gelöst.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round76LessonsMoney20261221.test.ts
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
for (const s of ['وصلني مبلغ الحصة كله', 'تمن الحصة وصلني كامل', 'lesson amount received in full', 'Stundenbetrag vollständig eingegangen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما وصلتنيش', 'lesson money has not reached me yet', 'Stundengeld noch nicht bei mir eingegangen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع سبع تمن الحصة بس', 'paid a seventh of the lesson price', 'nur ein Siebtel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['كان متابع الحصة من الأول', 'was following the lesson from the start', 'hat die Stunde von Anfang an verfolgt']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['اختفى من حصة النهاردة تماما', 'disappeared from todays lesson completely', 'ist aus der heutigen Stunde komplett verschwunden']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة مباشرة عبر زوم لايف', 'live lesson via zoom live', 'Live-Stunde über Zoom live']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المركز', 'in person at the centre premises', 'Präsenz im Zentrum']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتشالت من الجدول الزمني', 'was taken off the timetable', 'wurde aus dem Stundenplan entfernt']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['مجانا بدون مقابل', 'free of charge with no payment', 'kostenlos ohne Bezahlung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Space/ZW/general/letterlike/CJK/small-form/fullwidth dates.
const sepRanges: [number, number][] = [
  [0x2000, 0x200F], [0x201B, 0x201B], [0x201F, 0x201F], [0x2028, 0x2029],
  [0x202F, 0x202F], [0x2037, 0x203A], [0x203D, 0x203D], [0x203F, 0x203F],
  [0x205F, 0x205F], [0x2060, 0x2060], [0xFEFF, 0xFEFF],
  [0x2104, 0x2104], [0x210B, 0x2115], [0x211E, 0x211E], [0x2124, 0x2124],
  [0x2126, 0x2126], [0x212B, 0x212B], [0x2134, 0x2134], [0x214B, 0x214B],
  [0x3001, 0x3006], [0x3008, 0x3011], [0x3014, 0x301F], [0x3030, 0x3030],
  [0x3036, 0x3037], [0x303B, 0x303F],
  [0xFE52, 0xFE53], [0xFE58, 0xFE5E], [0xFE62, 0xFE62], [0xFE64, 0xFE67],
  [0xFE69, 0xFE6F],
  [0xFF01, 0xFF0B], [0xFF1A, 0xFF20], [0xFF3B, 0xFF3B], [0xFF3D, 0xFF40],
  [0xFF5B, 0xFF60],
];
for (const [lo, hi] of sepRanges) for (let c = lo; c <= hi; c++) {
  const sep = String.fromCodePoint(c);
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${c.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${c.toString(16)}`);
}
eq(normalizeDateToISO('21\uFF5E13\uFF5E2026'), '', 'date fullwidth-tilde invalid month stays invalid');
eq(normalizeDateToISO('31\u206002\u20602026'), '', 'date word-joiner invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل سبعة وستين شهر', '2032-07-21', 1.49],
  ['every sixty-seven months', '2032-07-21', 1.49],
  ['alle siebenundsechzig Monate', '2032-07-21', 1.49],
  ['كل خمسة وستين يوم', '2027-02-24', 46.15],
  ['every sixty-five days', '2027-02-24', 46.15],
  ['alle fünfundsechzig Tage', '2027-02-24', 46.15],
  ['كل ستة وستين يوم', '2027-02-25', 45.45],
  ['every sixty-six days', '2027-02-25', 45.45],
  ['alle sechsundsechzig Tage', '2027-02-25', 45.45],
  ['كل ستة وستين شهر', '2032-06-21', 1.52],
  ['every sixty-six months', '2032-06-21', 1.52],
  ['alle sechsundsechzig Monate', '2032-06-21', 1.52],
  ['كل سنتين وست شهور', '2029-06-21', 3.33],
  ['every two years and six months', '2029-06-21', 3.33],
  ['alle zwei Jahre und sechs Monate', '2029-06-21', 3.33],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل تصوير المحاضرات', 'lecture filming income'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء الكتب الخارجية', 'external book purchase expenses'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['enter your wallet username here', 'wallet nutzername hier eingeben', 'اسم محفظتك هنا', 'يوزر محفظتك هنا', 'اكتب اسم محفظتك هنا']) {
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
for (const hw of ['أنهيت حل تمارين الواجب كلها', 'finished solving all the homework exercises', 'alle Hausaufgabenübungen fertig gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أنهيتش حل تمارين الواجب', 'did not finish solving the homework exercises', 'die Hausaufgabenübungen nicht fertig gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R75/R74 phrases + already-parsed separators.
eq(normalizeRecordedToken('قبضت تمن الحصة بالكامل'), 'paid', 'neighbor R75 paid');
eq(normalizeRecordedToken('حصة لايف عبر جوجل ميت'), 'online', 'neighbor R75 online');
eq(normalizeRecordedToken('قبضت أجرة الحصة كاملة'), 'paid', 'neighbor R74 paid');
eq(advanceDueDateByFrequency('2026-12-21', 'كل أربعة وستين يوم'), '2027-02-23', 'neighbor R75 frequency');
eq(normalizeDateToISO('21\u204012\u20402026'), '2026-12-21', 'neighbor R75 date separator');
eq(normalizeDateToISO('21\u060C12\u060C2026'), '2026-12-21', 'neighbor Arabic comma separator');
eq(normalizeDateToISO('21\u070112\u07012026'), '2026-12-21', 'neighbor Syriac separator');
eq(normalizeDateToISO('21\uFE4D12\uFE4D2026'), '2026-12-21', 'neighbor dashed low line separator');

console.log(`review23Round76LessonsMoney: ${n} assertions passed`);
