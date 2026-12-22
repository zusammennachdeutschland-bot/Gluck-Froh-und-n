/** Review23 round84 LESSONS/MONEY.
 * Fresh beyond R83: قبضت مبلغ الحصة كله/collected the whole
 * lesson fee/gesamte Unterrichtsgebühr einkassiert, تمن
 * الحصة وصل كامل/lesson fee arrived in full/
 * Unterrichtsgebühr ist vollständig angekommen re-billed,
 * لسه تمن الحصة ما وصلش خالص/lesson fee has still not
 * arrived at all/Unterrichtsgebühr noch gar nicht
 * angekommen owing, دفع خمستاشر تمن الحصة بس/paid a
 * fifteenth of the lesson price/nur ein Fünfzehntel des
 * Stundenpreises bezahlt partial, كان موجود من أول الدرس/
 * was there from the start of the lesson/war von Anfang
 * des Unterrichts an da present, تغيب عن درس النهاردة خالص/
 * was missing from todays lesson entirely/hat heute
 * komplett im Unterricht gefehlt absent (غاب عن درس
 * النهاردة خالص already read absent — neighbour), حصة لايف
 * عبر سيجنال/live lesson via signal/Live-Stunde über
 * Signal platform, وجاهية في مقر المركز الخاص/in person at
 * the private centre premises/Präsenz im privaten Zentrum
 * offline, اتشطبت من الجدول/was crossed off the schedule/
 * aus dem Stundenplan herausgestrichen cancelled (اتلغت من
 * الجدول already read — neighbour), منحة دراسية مجانية/
 * free study scholarship/kostenloses Stipendium exempt,
 * remaining positional digit systems dates unparseable
 * (every remaining Unicode Nd set: NKo U+07C0, Devanagari
 * U+0966, Bengali U+09E6, Gurmukhi U+0A66, Gujarati
 * U+0AE6, Oriya U+0B66, Tamil U+0BE6, Telugu U+0C66,
 * Kannada U+0CE6, Malayalam U+0D66, Sinhala Lith U+0DE6,
 * Thai U+0E50, Lao U+0ED0, Tibetan U+0F20, Myanmar U+1040,
 * Myanmar Shan U+1090, Khmer U+17E0, Mongolian U+1810;
 * Counting rod unit U+1D360-1D368 + tens U+1D369-1D371
 * = 1-9, no zero, so their probe date is 21/12/2111;
 * Vulgar fractions U+00BC and Number Forms U+2150 are
 * fractions, Rumi U+10E60 additive — not date digits;
 * Arabic-Indic/Extended, Osmanya, Mathematical,
 * Segmented, Superscript, Subscript already read —
 * neighbours), كل خمسة وسبعين شهر/أربعة وسبعين يوم/عشر
 * سنين وست شهور frequencies advancing monthly, finance
 * categories (دخل بيع الملخصات/summary sales income
 * income, مصاريف شراء اللوازم/supplies purchase expenses
 * expense) signing 0, masary-number placeholders reaching
 * parents (enter your masary number here/اكتب رقم مصاري
 * هنا already suppressed by the generic instruction rule),
 * homework فرغت من حل تمارين الواجب كلها/wrapped up
 * solving all the homework exercises/alle
 * Hausaufgabenübungen zu Ende gelöst + ما فرغتش من حل
 * تمارين الواجب/did not wrap up solving the homework
 * exercises/die Hausaufgabenübungen nicht zu Ende gelöst
 * (أنهيت حل تمارين الواجب كلها already read — neighbour).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round84LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الحصة كله', 'collected the whole lesson fee', 'gesamte Unterrichtsgebühr einkassiert', 'تمن الحصة وصل كامل', 'lesson fee arrived in full', 'Unterrichtsgebühr ist vollständig angekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه تمن الحصة ما وصلش خالص', 'lesson fee has still not arrived at all', 'Unterrichtsgebühr noch gar nicht angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع خمستاشر تمن الحصة بس', 'paid a fifteenth of the lesson price', 'nur ein Fünfzehntel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['كان موجود من أول الدرس', 'was there from the start of the lesson', 'war von Anfang des Unterrichts an da']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['تغيب عن درس النهاردة خالص', 'was missing from todays lesson entirely', 'hat heute komplett im Unterricht gefehlt']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة لايف عبر سيجنال', 'live lesson via signal', 'Live-Stunde über Signal']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المركز الخاص', 'in person at the private centre premises', 'Präsenz im privaten Zentrum']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتشطبت من الجدول', 'was crossed off the schedule', 'aus dem Stundenplan herausgestrichen']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['منحة دراسية مجانية', 'free study scholarship', 'kostenloses Stipendium']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Remaining positional digit systems.
const DIGIT_BASES: Array<[string, number]> = [
  ['NKo', 0x07C0], ['Devanagari', 0x0966], ['Bengali', 0x09E6],
  ['Gurmukhi', 0x0A66], ['Gujarati', 0x0AE6], ['Oriya', 0x0B66],
  ['Tamil', 0x0BE6], ['Telugu', 0x0C66], ['Kannada', 0x0CE6],
  ['Malayalam', 0x0D66], ['Sinhala Lith', 0x0DE6], ['Thai', 0x0E50],
  ['Lao', 0x0ED0], ['Tibetan', 0x0F20], ['Myanmar', 0x1040],
  ['Myanmar Shan', 0x1090], ['Khmer', 0x17E0], ['Mongolian', 0x1810],
];
for (const [name, base] of DIGIT_BASES) {
  const conv = (s: string) => [...s].map((ch) => String.fromCodePoint(base + Number(ch))).join('');
  const d = `${conv('21')}/${conv('12')}/${conv('2026')}`;
  eq(normalizeDateToISO(d), '2026-12-21', `date ${name} digits`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${name} digits`);
}
// Counting rod unit/tens are 1-9 only (no zero glyph).
for (const [name, base] of [['Counting rod unit', 0x1D360], ['Counting rod tens', 0x1D369]] as const) {
  const conv = (s: string) => [...s].map((ch) => String.fromCodePoint(base + Number(ch) - 1)).join('');
  const d = `${conv('21')}/${conv('12')}/${conv('2111')}`;
  eq(normalizeDateToISO(d), '2111-12-21', `date ${name} digits`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2111-12-21', `label ${name} digits`);
}
const deva = (s: string) => [...s].map((ch) => String.fromCodePoint(0x0966 + Number(ch))).join('');
eq(normalizeDateToISO(`${deva('31')}/${deva('02')}/${deva('2026')}`), '', 'date Devanagari invalid day stays invalid');
eq(normalizeDateToISO(`${deva('21')}/${deva('13')}/${deva('2026')}`), '', 'date Devanagari invalid month stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل خمسة وسبعين شهر', '2033-03-21', 1.33],
  ['every seventy-five months', '2033-03-21', 1.33],
  ['alle fünfundsiebzig Monate', '2033-03-21', 1.33],
  ['كل أربعة وسبعين يوم', '2027-03-05', 40.54],
  ['every seventy-four days', '2027-03-05', 40.54],
  ['alle vierundsiebzig Tage', '2027-03-05', 40.54],
  ['كل عشر سنين وست شهور', '2037-06-21', 0.79],
  ['every ten years and six months', '2037-06-21', 0.79],
  ['alle zehn Jahre und sechs Monate', '2037-06-21', 0.79],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الملخصات', 'summary sales income', 'Einnahmen aus Zusammenfassungen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء اللوازم', 'supplies purchase expenses', 'Ausgaben für Materialkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your masary number here', 'write your masary number here', 'add your masary number please', 'masary nummer hier eintragen', 'سجل رقم مصاري هنا', 'ضيف رقم مصاري لو سمحت', 'masary number goes here']) {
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
for (const hw of ['فرغت من حل تمارين الواجب كلها', 'wrapped up solving all the homework exercises', 'alle Hausaufgabenübungen zu Ende gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما فرغتش من حل تمارين الواجب', 'did not wrap up solving the homework exercises', 'die Hausaufgabenübungen nicht zu Ende gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R83/R82 phrases + already-working forms.
eq(normalizeRecordedToken('غاب عن درس النهاردة خالص'), 'absent', 'neighbor already-absent');
eq(normalizeRecordedToken('اتلغت من الجدول'), 'cancelled', 'neighbor already-cancelled');
eq(normalizeRecordedToken('استلمت مبلغ الحصة كاملا'), 'paid', 'neighbor R83 paid');
eq(normalizeRecordedToken('درس لايف عبر واتساب'), 'online', 'neighbor R83 online');
eq(normalizeRecordedToken('قبضت مبلغ الدرس كله'), 'paid', 'neighbor R82 paid');
eq(normalizeRecordedToken('حصة لايف عبر تيليجرام'), 'online', 'neighbor R82 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل أربعة وسبعين شهر'), '2033-02-21', 'neighbor R83 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تلاتة وسبعين شهر'), '2033-01-21', 'neighbor R82 frequency');
const circled = (s: string) => [...s].map((ch) => String.fromCodePoint(Number(ch) === 0 ? 0x24EA : 0x2460 + Number(ch) - 1)).join('');
eq(normalizeDateToISO(`${circled('21')}/${circled('12')}/${circled('2026')}`), '2026-12-21', 'neighbor R83 Circled digits');
const hanifi = (s: string) => [...s].map((ch) => String.fromCodePoint(0x10D30 + Number(ch))).join('');
eq(normalizeDateToISO(`${hanifi('21')}/${hanifi('12')}/${hanifi('2026')}`), '2026-12-21', 'neighbor R82 Hanifi digits');
eq(buildPaymentMethodLines({ instaPayId: 'enter your masary number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor masary placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'اكتب رقم مصاري هنا', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor Arabic masary placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your aman number here', phone: '01001234567' } as any).length, 1, 'neighbor R83 aman placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your fawry number here', phone: '01001234567' } as any).length, 1, 'neighbor R82 fawry placeholder suppressed');
eq(cardHw('أنهيت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor already-homework');
eq(cardHw('أتممت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R83 homework');
eq(cardHw('استكملت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R82 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع المحاضرات المسجلة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R83 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الدورات المسجلة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R82 finance');

console.log(`review23Round84LessonsMoney: ${n} assertions passed`);
