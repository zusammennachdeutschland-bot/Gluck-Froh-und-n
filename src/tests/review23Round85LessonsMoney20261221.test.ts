/** Review23 round85 LESSONS/MONEY.
 * Fresh beyond R84: استلمت فلوس الحصة كلها/received all
 * the lesson money/gesamtes Unterrichtsgeld erhalten,
 * مبلغ الحصة وصلني كامل/lesson amount reached me in
 * full/Unterrichtsbetrag ist bei mir vollständig
 * angekommen re-billed, لسه مبلغ الحصة ما وصلش خالص/
 * lesson amount still has not reached me at all/
 * Unterrichtsbetrag ist bei mir noch gar nicht
 * angekommen owing, دفع ستاشر تمن الحصة بس/paid a
 * sixteenth of the lesson price/nur ein Sechzehntel des
 * Stundenpreises bezahlt partial, حضر من أول دقيقة في
 * الدرس/was present from the first minute of the
 * lesson/war ab der ersten Minute des Unterrichts
 * anwesend present, never appeared in todays lesson at
 * all/tauchte heute im Unterricht gar nicht auf absent
 * (ما بانش في درس النهاردة خالص already read absent —
 * neighbour), درس لايف عبر سكايب/live lesson via skype/
 * Live-Stunde über Skype platform, حضوري في مقر المدرسة
 * الخاصة/face to face at the private school/Präsenz in
 * der privaten Schule offline (in person at the private
 * school premises already read — neighbour), اتحذف من
 * الجدول الزمني/removed from the timetable entirely/
 * aus dem Stundenplan entfernt cancelled (was deleted
 * from the timetable already read — neighbour), تعليم
 * مجاني تماما/totally free schooling/völlig kostenlose
 * Bildung exempt (completely free education already
 * read — neighbour), remaining additive numeral unit
 * signs dates unparseable (Aegean U+10107-1010F=1-9,
 * Ethiopic U+1369-1371=1-9, Brahmi number signs
 * U+11052-1105A=1-9 — Brahmi digits U+11066 already
 * read R80, Kharoshthi U+10A40-10A43=1-4, Imperial
 * Aramaic U+10858-1085A=1-3, Palmyrene
 * U+10879-1087D=1-5, Hatran U+108FB=1/U+108FC=5 only,
 * so their probe dates use only the glyphs that exist:
 * 21/12/2111, Hatran 15/11/1111; Ancient Greek
 * acrophonic U+10140 is currency/talent fractions with
 * duplicate values and Nabataean has no Unicode number
 * signs at all — not date digits, as R83 already ruled
 * for acrophonic; Coptic/NKo already read — neighbours),
 * كل ستة وسبعين شهر/خمسة وسبعين يوم/حداشر سنة وست شهور
 * frequencies advancing monthly, finance categories
 * (دخل بيع الأسئلة/question sales income income,
 * مصاريف شراء الأقلام/pen purchase expenses expense)
 * signing 0, opay-number placeholders reaching parents
 * (enter your opay number here/اكتب رقم أوباي هنا
 * already suppressed by the generic instruction rule),
 * homework خلصت حل تمارين الواجب كلها/finished solving
 * all the homework exercises/alle Hausaufgabenübungen
 * fertig gelöst + ما خلصتش حل تمارين الواجب/did not
 * finish solving the homework exercises/die
 * Hausaufgabenübungen nicht fertig gelöst (فرغت من حل
 * تمارين الواجب كلها already read — neighbour).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round85LessonsMoney20261221.test.ts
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
for (const s of ['استلمت فلوس الحصة كلها', 'received all the lesson money', 'gesamtes Unterrichtsgeld erhalten', 'مبلغ الحصة وصلني كامل', 'lesson amount reached me in full', 'Unterrichtsbetrag ist bei mir vollständig angekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه مبلغ الحصة ما وصلش خالص', 'lesson amount still has not reached me at all', 'Unterrichtsbetrag ist bei mir noch gar nicht angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع ستاشر تمن الحصة بس', 'paid a sixteenth of the lesson price', 'nur ein Sechzehntel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من أول دقيقة في الدرس', 'was present from the first minute of the lesson', 'war ab der ersten Minute des Unterrichts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['never appeared in todays lesson at all', 'tauchte heute im Unterricht gar nicht auf']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر سكايب', 'live lesson via skype', 'Live-Stunde über Skype']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حضوري في مقر المدرسة الخاصة', 'face to face at the private school', 'Präsenz in der privaten Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتحذف من الجدول الزمني', 'removed from the timetable entirely', 'aus dem Stundenplan entfernt']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تعليم مجاني تماما', 'totally free schooling', 'völlig kostenlose Bildung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Remaining additive numeral unit signs (no zero glyph).
const UNIT_BASES: Array<[string, number]> = [
  ['Aegean', 0x10107], ['Ethiopic', 0x1369], ['Brahmi number', 0x11052],
  ['Kharoshthi', 0x10A40], ['Imperial Aramaic', 0x10858], ['Palmyrene', 0x10879],
];
for (const [name, base] of UNIT_BASES) {
  const conv = (s: string) => [...s].map((ch) => String.fromCodePoint(base + Number(ch) - 1)).join('');
  const d = `${conv('21')}/${conv('12')}/${conv('2111')}`;
  eq(normalizeDateToISO(d), '2111-12-21', `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2111-12-21', `label ${name} numerals`);
}
// Hatran has only ONE (U+108FB) and FIVE (U+108FC) signs.
const hatran = (s: string) => [...s].map((ch) => (ch === '1' ? '\u{108FB}' : '\u{108FC}')).join('');
const hatranDate = `${hatran('15')}/${hatran('11')}/${hatran('1111')}`;
eq(normalizeDateToISO(hatranDate), '1111-11-15', 'date Hatran numerals');
eq(extractLessonLabelIsoDate(`حصة ${hatranDate}`), '1111-11-15', 'label Hatran numerals');
const aegean = (s: string) => [...s].map((ch) => String.fromCodePoint(0x10107 + Number(ch) - 1)).join('');
eq(normalizeDateToISO(`${aegean('31')}/${aegean('2')}/${aegean('2111')}`), '', 'date Aegean invalid day stays invalid');
eq(normalizeDateToISO(`${aegean('21')}/${aegean('13')}/${aegean('2111')}`), '', 'date Aegean invalid month stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل ستة وسبعين شهر', '2033-04-21', 1.32],
  ['every seventy-six months', '2033-04-21', 1.32],
  ['alle sechsundsiebzig Monate', '2033-04-21', 1.32],
  ['كل خمسة وسبعين يوم', '2027-03-06', 40],
  ['every seventy-five days', '2027-03-06', 40],
  ['alle fünfundsiebzig Tage', '2027-03-06', 40],
  ['كل حداشر سنة وست شهور', '2038-06-21', 0.72],
  ['every eleven years and six months', '2038-06-21', 0.72],
  ['alle elf Jahre und sechs Monate', '2038-06-21', 0.72],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الأسئلة', 'question sales income', 'Einnahmen aus Fragenverkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء الأقلام', 'pen purchase expenses', 'Ausgaben für Stiftekauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your opay number here', 'write your opay number here', 'add your opay number please', 'opay nummer hier eintragen', 'سجل رقم أوباي هنا', 'ضيف رقم أوباي لو سمحت', 'opay number goes here']) {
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
for (const hw of ['خلصت حل تمارين الواجب كلها', 'finished solving all the homework exercises', 'alle Hausaufgabenübungen fertig gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما خلصتش حل تمارين الواجب', 'did not finish solving the homework exercises', 'die Hausaufgabenübungen nicht fertig gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R84/R83 phrases + already-working forms.
eq(normalizeRecordedToken('ما بانش في درس النهاردة خالص'), 'absent', 'neighbor already-absent');
eq(normalizeRecordedToken('in person at the private school premises'), 'offline', 'neighbor already-offline');
eq(normalizeRecordedToken('was deleted from the timetable'), 'cancelled', 'neighbor already-cancelled');
eq(normalizeRecordedToken('completely free education'), 'exempted', 'neighbor already-exempt');
eq(normalizeRecordedToken('قبضت مبلغ الحصة كله'), 'paid', 'neighbor R84 paid');
eq(normalizeRecordedToken('حصة لايف عبر سيجنال'), 'online', 'neighbor R84 online');
eq(normalizeRecordedToken('استلمت مبلغ الحصة كاملا'), 'paid', 'neighbor R83 paid');
eq(normalizeRecordedToken('درس لايف عبر واتساب'), 'online', 'neighbor R83 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل خمسة وسبعين شهر'), '2033-03-21', 'neighbor R84 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل أربعة وسبعين شهر'), '2033-02-21', 'neighbor R83 frequency');
const deva = (s: string) => [...s].map((ch) => String.fromCodePoint(0x0966 + Number(ch))).join('');
eq(normalizeDateToISO(`${deva('21')}/${deva('12')}/${deva('2026')}`), '2026-12-21', 'neighbor R84 Devanagari digits');
const circled = (s: string) => [...s].map((ch) => String.fromCodePoint(Number(ch) === 0 ? 0x24EA : 0x2460 + Number(ch) - 1)).join('');
eq(normalizeDateToISO(`${circled('21')}/${circled('12')}/${circled('2026')}`), '2026-12-21', 'neighbor R83 Circled digits');
eq(buildPaymentMethodLines({ instaPayId: 'enter your opay number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor opay placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'اكتب رقم أوباي هنا', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor Arabic opay placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your masary number here', phone: '01001234567' } as any).length, 1, 'neighbor R84 masary placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your aman number here', phone: '01001234567' } as any).length, 1, 'neighbor R83 aman placeholder suppressed');
eq(cardHw('فرغت من حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R84 homework');
eq(cardHw('أتممت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R83 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الملخصات', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R84 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع المحاضرات المسجلة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R83 finance');

console.log(`review23Round85LessonsMoney: ${n} assertions passed`);
