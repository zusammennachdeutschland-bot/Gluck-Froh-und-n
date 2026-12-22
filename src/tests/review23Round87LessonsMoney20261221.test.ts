/** Review23 round87 LESSONS/MONEY.
 * Fresh beyond R86: وصلتني فلوس الحصة كلها/all the
 * lesson money reached me/das ganze Unterrichtsgeld ist
 * bei mir angekommen re-billed, لسه فلوس الحصة ما
 * وصلتنيش خالص/lesson money still has not reached me
 * at all/Unterrichtsgeld ist bei mir noch gar nicht
 * angekommen owing, دفع تمنتاشر تمن الحصة بس/paid an
 * eighteenth of the lesson price/nur ein Achtzehntel
 * des Stundenpreises bezahlt partial, حضر من أول ثانية
 * في الدرس/was present from the first second of the
 * lesson/war ab der ersten Sekunde des Unterrichts
 * anwesend present, never turned up in todays lesson at
 * all/tauchte heute im Unterricht überhaupt nicht auf
 * absent (ما بانش في درس النهاردة خالص already read
 * absent — neighbour, kept), درس لايف عبر زوم ميتينج
 * variants (حصة لايف/درس مباشر/درس لايف على زوم ميتينج,
 * live/online lesson via zoom meeting, Live-/Online-
 * Stunde über Zoom Meeting) platform, وجاهية/حضوري في
 * مقر المعهد الخاص/face to face at the private
 * institute/Präsenz im privaten Institut offline,
 * اتلغى من الجدول الزمني/was struck off the timetable/
 * aus dem Stundenplan gestrichen cancelled (was
 * cancelled from the timetable already read —
 * neighbour), منحة مجانية تماما/totally free
 * scholarship/völlig kostenloses Stipendium exempt,
 * uncovered numeral-system dates unparseable (Khmer Lek
 * Attak U+17F0-17F9 = 0-9; ideographic annotation
 * U+3192-3195 = 1-4; parenthesized/circled ideograph
 * U+3220-3229/U+3280-3289 = 1-9; ideographic tally
 * U+1D372-1D376 = 1-5; Indic Siyaq U+1EC71-1EC79 +
 * prefixed U+1ECA3-1ECAB = 1-9, alternate
 * U+1ECB1-1ECB2 = 1-2; Ottoman Siyaq U+1ED01-1ED09
 * = 1-9 — probed 21/12/2111, Khmer Lek 21/12/2026;
 * Telugu fraction digits and Rumi stay non-positional
 * as ruled before; Hangzhou/Mayan already read —
 * neighbours), كل تمانية وسبعين شهر/سبعة وسبعين يوم/
 * تلتاشر سنة وست شهور frequencies advancing monthly,
 * finance categories (دخل بيع التدريبات/exercise sales
 * income income, مصاريف شراء الألوان/colour purchase
 * expenses expense) signing 0, joined vodafonecash /
 * vodafone money placeholders reaching parents (spaced
 * vodafone cash already suppressed — neighbour),
 * homework finished up solving all the homework
 * exercises/alle Hausaufgabenübungen abgeschlossen
 * gelöst + did not finish up solving the homework
 * exercises/die Hausaufgabenübungen nicht abgeschlossen
 * gelöst (أنهيت/ما أنهيتش حل تمارين الواجب already read
 * — neighbours, kept).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round87LessonsMoney20261221.test.ts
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
for (const s of ['وصلتني فلوس الحصة كلها', 'all the lesson money reached me', 'das ganze Unterrichtsgeld ist bei mir angekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما وصلتنيش خالص', 'lesson money still has not reached me at all', 'Unterrichtsgeld ist bei mir noch gar nicht angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تمنتاشر تمن الحصة بس', 'paid an eighteenth of the lesson price', 'nur ein Achtzehntel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من أول ثانية في الدرس', 'was present from the first second of the lesson', 'war ab der ersten Sekunde des Unterrichts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما بانش في درس النهاردة خالص', 'never turned up in todays lesson at all', 'tauchte heute im Unterricht überhaupt nicht auf']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر زوم ميتينج', 'حصة لايف عبر زوم ميتينج', 'درس مباشر عبر زوم ميتينج', 'درس لايف على زوم ميتينج', 'live lesson via zoom meeting', 'online lesson via zoom meeting', 'Live-Stunde über Zoom Meeting', 'Online-Stunde über Zoom Meeting']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المعهد الخاص', 'حضوري في مقر المعهد الخاص', 'face to face at the private institute', 'Präsenz im privaten Institut']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتلغى من الجدول الزمني', 'was struck off the timetable', 'aus dem Stundenplan gestrichen']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['منحة مجانية تماما', 'totally free scholarship', 'völlig kostenloses Stipendium']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Uncovered numeral systems.
const UNIT_BASES: Array<[string, number]> = [
  ['Ideographic annotation', 0x3192], ['Parenthesized ideograph', 0x3220],
  ['Circled ideograph', 0x3280], ['Ideographic tally', 0x1D372],
  ['Indic Siyaq', 0x1EC71], ['Indic Siyaq prefixed', 0x1ECA3],
  ['Indic Siyaq alternate', 0x1ECB1], ['Ottoman Siyaq', 0x1ED01],
];
for (const [name, base] of UNIT_BASES) {
  const conv = (s: string) => [...s].map((ch) => String.fromCodePoint(base + Number(ch) - 1)).join('');
  const d = `${conv('21')}/${conv('12')}/${conv('2111')}`;
  eq(normalizeDateToISO(d), '2111-12-21', `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2111-12-21', `label ${name} numerals`);
}
const lek = (s: string) => [...s].map((ch) => String.fromCodePoint(0x17F0 + Number(ch))).join('');
eq(normalizeDateToISO(`${lek('21')}/${lek('12')}/${lek('2026')}`), '2026-12-21', 'date Khmer Lek numerals');
eq(extractLessonLabelIsoDate(`حصة ${lek('21')}/${lek('12')}/${lek('2026')}`), '2026-12-21', 'label Khmer Lek numerals');
eq(normalizeDateToISO(`${lek('31')}/${lek('2')}/${lek('2026')}`), '', 'date Khmer Lek invalid day stays invalid');
eq(normalizeDateToISO(`${lek('21')}/${lek('13')}/${lek('2026')}`), '', 'date Khmer Lek invalid month stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تمانية وسبعين شهر', '2033-06-21', 1.28],
  ['every seventy-eight months', '2033-06-21', 1.28],
  ['alle achtundsiebzig Monate', '2033-06-21', 1.28],
  ['كل سبعة وسبعين يوم', '2027-03-08', 38.96],
  ['every seventy-seven days', '2027-03-08', 38.96],
  ['alle siebenundsiebzig Tage', '2027-03-08', 38.96],
  ['كل تلتاشر سنة وست شهور', '2040-06-21', 0.62],
  ['every thirteen years and six months', '2040-06-21', 0.62],
  ['alle dreizehn Jahre und sechs Monate', '2040-06-21', 0.62],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع التدريبات', 'exercise sales income', 'training sales income', 'Einnahmen aus Übungsverkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء الألوان', 'colour purchase expenses', 'color purchase expenses', 'Ausgaben für Farbenkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your vodafonecash number here', 'write your vodafonecash number here', 'add your vodafonecash number please', 'vodafonecash nummer hier eintragen', 'سجل رقم فودافونكاش هنا', 'ضيف رقم فودافونكاش لو سمحت', 'vodafonecash number goes here', 'type your vodafone money number here', 'write your vodafone money number here', 'add your vodafone money number please', 'vodafone money nummer hier eintragen', 'سجل رقم فودافون موني هنا', 'ضيف رقم فودافون موني لو سمحت', 'vodafone money number goes here']) {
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
for (const hw of ['أنهيت حل تمارين الواجب كلها', 'finished up solving all the homework exercises', 'alle Hausaufgabenübungen abgeschlossen gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أنهيتش حل تمارين الواجب', 'did not finish up solving the homework exercises', 'die Hausaufgabenübungen nicht abgeschlossen gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R86/R85 phrases + already-working forms.
eq(normalizeRecordedToken('was cancelled from the timetable'), 'cancelled', 'neighbor already-cancelled');
eq(normalizeRecordedToken('قبضت فلوس الحصة كلها'), 'paid', 'neighbor R86 paid');
eq(normalizeRecordedToken('درس لايف عبر ديسكورد'), 'online', 'neighbor R86 online');
eq(normalizeRecordedToken('استلمت فلوس الحصة كلها'), 'paid', 'neighbor R85 paid');
eq(normalizeRecordedToken('درس لايف عبر سكايب'), 'online', 'neighbor R85 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل سبعة وسبعين شهر'), '2033-05-21', 'neighbor R86 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل ستة وسبعين شهر'), '2033-04-21', 'neighbor R85 frequency');
const hangzhou = (s: string) => [...s].map((ch) => String.fromCodePoint(0x3021 + Number(ch) - 1)).join('');
eq(normalizeDateToISO(`${hangzhou('21')}/${hangzhou('12')}/${hangzhou('2111')}`), '2111-12-21', 'neighbor R86 Hangzhou numerals');
const aegean = (s: string) => [...s].map((ch) => String.fromCodePoint(0x10107 + Number(ch) - 1)).join('');
eq(normalizeDateToISO(`${aegean('21')}/${aegean('12')}/${aegean('2111')}`), '2111-12-21', 'neighbor R85 Aegean numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your vodafone cash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor vodafone cash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your orangecash number here', phone: '01001234567' } as any).length, 1, 'neighbor R86 orangecash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your opay number here', phone: '01001234567' } as any).length, 1, 'neighbor R85 opay placeholder suppressed');
eq(cardHw('أنجزت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R86 homework');
eq(cardHw('خلصت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R85 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الاختبارات', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R86 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الأسئلة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R85 finance');

console.log(`review23Round87LessonsMoney: ${n} assertions passed`);
