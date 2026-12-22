/** Review23 round77 LESSONS/MONEY.
 * Fresh beyond R76: استلمت مبلغ الحصة بالكامل/فلوس الحصة وصلت
 * كلها/received the lesson amount in full/all the lesson money
 * arrived/Stundenbetrag komplett erhalten re-billed, لسه مبلغ
 * الحصة ما وصلش/the lesson amount has not arrived yet/der
 * Stundenbetrag ist noch nicht angekommen owing, دفع تمن تمن
 * الحصة بس/paid an eighth of the lesson price/nur ein Achtel
 * des Stundenpreises bezahlt partial, حضر الحصة من بدايتها/
 * attended the lesson from its start/war von Anfang der Stunde
 * anwesend attendance (+ غاب عن حصة النهاردة تماما/was absent
 * from todays lesson completely/fehlte heute komplett in der
 * Stunde absent), حصة لايف على مايكروسوفت تيمز/live lesson via
 * microsoft teams/Live-Stunde über Microsoft Teams platform
 * (+ حضورية في مقر المعهد/in person at the institute premises/
 * Präsenz im Institut offline), اتلغت من الجدول/was cancelled
 * from the schedule/wurde aus dem Stundenplan gestrichen status,
 * هدية مجانية تماما/completely free gift/komplett kostenloses
 * Geschenk exempt, NEL/NBSP/soft-hyphen/CGJ/ALM/ogham-space/
 * Khmer-inherent/Mongolian-vowel/bidi/isolate/ideographic-space/
 * variation-selector/specials numeric dates unparseable (incl.
 * U+0085/U+00A0/U+1680/U+180E/U+202A-202E/U+2066-2069/U+3000;
 * U+2028/2029/U+2000-200A/U+205F/U+200B-200F already parsed),
 * كل تمانية وستين شهر/سبعة وستين يوم/تلات سنين وست شهور
 * frequencies advancing monthly (66 already done R76), finance
 * categories (دخل بيع المذكرات/handout sales income income,
 * مصاريف إيجار القاعة/hall rental expenses expense) signing 0,
 * instapay-handle placeholders reaching parents, homework خلصت
 * تمارين الواجب كلها/finished all the homework exercises/alle
 * Hausaufgabenübungen fertig gemacht + ما خلصتش تمارين الواجب/
 * did not finish the homework exercises/die
 * Hausaufgabenübungen nicht fertig gemacht.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round77LessonsMoney20261221.test.ts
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
for (const s of ['استلمت مبلغ الحصة بالكامل', 'فلوس الحصة وصلت كلها', 'received the lesson amount in full', 'all the lesson money arrived', 'Stundenbetrag komplett erhalten']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه مبلغ الحصة ما وصلش', 'the lesson amount has not arrived yet', 'der Stundenbetrag ist noch nicht angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تمن تمن الحصة بس', 'paid an eighth of the lesson price', 'nur ein Achtel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر الحصة من بدايتها', 'attended the lesson from its start', 'war von Anfang der Stunde anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['غاب عن حصة النهاردة تماما', 'was absent from todays lesson completely', 'fehlte heute komplett in der Stunde']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة لايف على مايكروسوفت تيمز', 'live lesson via microsoft teams', 'Live-Stunde über Microsoft Teams']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حضورية في مقر المعهد', 'in person at the institute premises', 'Präsenz im Institut']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتلغت من الجدول', 'was cancelled from the schedule', 'wurde aus dem Stundenplan gestrichen']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['هدية مجانية تماما', 'completely free gift', 'komplett kostenloses Geschenk']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. NEL/NBSP/bidi/isolate/ideographic/variation/specials dates.
const sepRanges: [number, number][] = [
  [0x0085, 0x0085], [0x00A0, 0x00A0], [0x00AD, 0x00AD], [0x034F, 0x034F],
  [0x061C, 0x061C], [0x1680, 0x1680], [0x17B4, 0x17B5], [0x180B, 0x180E],
  [0x202A, 0x202E], [0x2066, 0x206F], [0x3000, 0x3000], [0xFE00, 0xFE0F],
  [0xFFF0, 0xFFF8], [0xFFFC, 0xFFFD],
];
for (const [lo, hi] of sepRanges) for (let c = lo; c <= hi; c++) {
  const sep = String.fromCodePoint(c);
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${c.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${c.toString(16)}`);
}
eq(normalizeDateToISO('21\u00A013\u00A02026'), '', 'date NBSP invalid month stays invalid');
eq(normalizeDateToISO('31\u202A02\u202A2026'), '', 'date bidi-embed invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تمانية وستين شهر', '2032-08-21', 1.47],
  ['every sixty-eight months', '2032-08-21', 1.47],
  ['alle achtundsechzig Monate', '2032-08-21', 1.47],
  ['كل سبعة وستين يوم', '2027-02-26', 44.78],
  ['every sixty-seven days', '2027-02-26', 44.78],
  ['alle siebenundsechzig Tage', '2027-02-26', 44.78],
  ['كل تلات سنين وست شهور', '2030-06-21', 2.38],
  ['every three years and six months', '2030-06-21', 2.38],
  ['alle drei Jahre und sechs Monate', '2030-06-21', 2.38],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع المذكرات', 'handout sales income'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف إيجار القاعة', 'hall rental expenses'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your instapay handle here', 'اكتب هاندل انستاباي هنا', 'instapay handle hier eingeben', 'هاندل انستاباي هنا']) {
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
for (const hw of ['خلصت تمارين الواجب كلها', 'finished all the homework exercises', 'alle Hausaufgabenübungen fertig gemacht']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما خلصتش تمارين الواجب', 'did not finish the homework exercises', 'die Hausaufgabenübungen nicht fertig gemacht']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R76/R75 phrases + already-parsed separators.
eq(normalizeRecordedToken('وصلني مبلغ الحصة كله'), 'paid', 'neighbor R76 paid');
eq(normalizeRecordedToken('حصة مباشرة عبر زوم لايف'), 'online', 'neighbor R76 online');
eq(normalizeRecordedToken('قبضت تمن الحصة بالكامل'), 'paid', 'neighbor R75 paid');
eq(advanceDueDateByFrequency('2026-12-21', 'كل ستة وستين يوم'), '2027-02-25', 'neighbor R76 frequency');
eq(normalizeDateToISO('21\u202812\u20282026'), '2026-12-21', 'neighbor R76 line-sep date');
eq(normalizeDateToISO('21\u200312\u20032026'), '2026-12-21', 'neighbor R76 em-space date');
eq(normalizeDateToISO('21\u205F12\u205F2026'), '2026-12-21', 'neighbor R76 math-space date');
eq(normalizeDateToISO('21\u200B12\u200B2026'), '2026-12-21', 'neighbor R76 ZWSP date');

console.log(`review23Round77LessonsMoney: ${n} assertions passed`);
