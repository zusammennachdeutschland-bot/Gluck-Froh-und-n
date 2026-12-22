/** Review23 round70 LESSONS/MONEY.
 * Fresh beyond R69: استلمت تمن الحصة كامل/course fee paid in full/
 * Kursgebühr komplett erhalten re-billed, لسه تمن الحصة ما وصلش/
 * lesson payment has not arrived yet/Stundenbetrag noch nicht
 * eingegangen owing unknown, دفع جزء من تمن الحصة/paid part of the
 * lesson fee/Teil der Stundengebühr bezahlt partial, حضر الحصة من
 * أولها/attended class from start to finish/war die ganze Stunde
 * anwesend attendance (+ ما حضرش حصة النهاردة/was absent from
 * todays lesson/fehlte in der heutigen Stunde absent), حصة لايف على
 * جوجل ميت/live class on google meet/Live-Stunde über Google Meet
 * platform (+ حصة حضورية في قاعة المحاضرات/face to face lesson at
 * the centre/Präsenzstunde im Zentrum offline), حصة النهاردة اتشالت
 * من الجدول/todays lesson has been called off/die heutige Stunde
 * wurde gestrichen status, حصة مجانية تماما/lesson completely free
 * of charge/Stunde völlig kostenlos exempt, Canadian/Balinese/
 * Batak/Sundanese/Vai/Bamum/Meetei/TaiViet/Tibetan numeric dates
 * unparseable, كل أربعة وخمسين/خمسة وخمسين يوم وشهر frequencies
 * advancing monthly, finance categories (دخل الحصص الفردية/private
 * lesson revenue income, مصاريف الطباعة والتصوير/printing and
 * photocopying expenses expense) signing 0, vodafone-cash
 * placeholders reaching parents, homework أنهيت كل واجباتي/
 * completed all my homework/alle Hausaufgaben fertig gemacht +
 * لسه ما خلصتش الواجب/homework is still unfinished/Hausaufgaben
 * noch nicht fertig.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round70LessonsMoney20261221.test.ts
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
for (const s of ['استلمت تمن الحصة كامل', 'course fee paid in full', 'Kursgebühr komplett erhalten']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه تمن الحصة ما وصلش', 'lesson payment has not arrived yet', 'Stundenbetrag noch nicht eingegangen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع جزء من تمن الحصة', 'paid part of the lesson fee', 'Teil der Stundengebühr bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر الحصة من أولها', 'attended class from start to finish', 'war die ganze Stunde anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش حصة النهاردة', 'was absent from todays lesson', 'fehlte in der heutigen Stunde']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة لايف على جوجل ميت', 'live class on google meet', 'Live-Stunde über Google Meet']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة حضورية في قاعة المحاضرات', 'face to face lesson at the centre', 'Präsenzstunde im Zentrum']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['حصة النهاردة اتشالت من الجدول', 'todays lesson has been called off', 'die heutige Stunde wurde gestrichen']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['حصة مجانية تماما', 'lesson completely free of charge', 'Stunde völlig kostenlos']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Canadian/Balinese/Batak/Sundanese/Vai/Bamum/Meetei/TaiViet/Tibetan dates.
for (const sep of ['\u1427', '\u1428', '\u1429', '\u166E', '\u1400', '\u1B5A', '\u1B5B', '\u1B5C', '\u1B60', '\u1B7E', '\u1BFC', '\u1BFD', '\u1BFE', '\u1BFF', '\u1CC0', '\u1CC1', '\u1CC2', '\u1CC3', '\u1CC4', '\u1CC5', '\u1CC6', '\u1CC7', '\uA60D', '\uA6F4', '\uA6F5', '\uA6F6', '\uA6F7', '\uABEB', '\uAADF', '\u0F09', '\u0F0A', '\u0F0F', '\u0F10', '\u0F85', '\u0FD0', '\u0FD1', '\u0FD2', '\u0FD3', '\u0FD4', '\u0FD9', '\u0FDA']) {
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${sep.codePointAt(0)!.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${sep.codePointAt(0)!.toString(16)}`);
}
eq(normalizeDateToISO('21\u142713\u14272026'), '', 'date Canadian invalid month stays invalid');
eq(normalizeDateToISO('31\u1CC002\u1CC02026'), '', 'date Sundanese invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل أربعة وخمسين يوم', '2027-02-13', 55.56],
  ['every fifty-four days', '2027-02-13', 55.56],
  ['alle vierundfünfzig Tage', '2027-02-13', 55.56],
  ['كل أربعة وخمسين شهر', '2031-06-21', 1.85],
  ['every fifty-four months', '2031-06-21', 1.85],
  ['alle vierundfünfzig Monate', '2031-06-21', 1.85],
  ['كل خمسة وخمسين يوم', '2027-02-14', 54.55],
  ['every fifty-five days', '2027-02-14', 54.55],
  ['alle fünfundfünfzig Tage', '2027-02-14', 54.55],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل الحصص الفردية', 'private lesson revenue'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف الطباعة والتصوير', 'printing and photocopying expenses'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['put your vodafone cash number here', 'vodafone cash nummer hier eingeben', 'vodafone-cash nummer hier eintragen']) {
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
for (const hw of ['أنهيت كل واجباتي', 'completed all my homework', 'alle Hausaufgaben fertig gemacht']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['لسه ما خلصتش الواجب', 'homework is still unfinished', 'Hausaufgaben noch nicht fertig']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round70LessonsMoney: ${n} assertions passed`);
