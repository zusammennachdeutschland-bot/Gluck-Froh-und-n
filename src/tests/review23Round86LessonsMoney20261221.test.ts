/** Review23 round86 LESSONS/MONEY.
 * Fresh beyond R85: قبضت فلوس الحصة كلها/collected all
 * the lesson money/das ganze Unterrichtsgeld einkassiert,
 * فلوس الحصة وصلتني كلها/lesson money reached me in
 * full/Unterrichtsgeld ist bei mir vollständig
 * angekommen re-billed, لسه تمن الحصة ما وصلنيش خالص/
 * lesson price still has not reached me at all/
 * Stundenpreis ist bei mir noch gar nicht angekommen
 * owing, دفع سبعتاشر تمن الحصة بس/paid a seventeenth
 * of the lesson price/nur ein Siebzehntel des
 * Stundenpreises bezahlt partial, حضر من أول لحظة في
 * الدرس/was present from the first moment of the
 * lesson/war ab dem ersten Moment des Unterrichts
 * anwesend present, ما ظهرش في درس النهاردة خالص/never
 * showed up in todays lesson at all/kam heute überhaupt
 * nicht zum Unterricht absent (ist heute im Unterricht
 * gar nicht erschienen already read absent — neighbour),
 * درس لايف عبر ديسكورد/live lesson via discord/
 * Live-Stunde über Discord platform, وجاهية في مقر
 * الأكاديمية الخاصة/face to face at the private
 * academy/Präsenz in der privaten Akademie offline
 * (حضوري في مقر الأكاديمية الخاصة already read —
 * neighbour), اتمسح من الجدول الزمني/was erased from
 * the timetable/aus dem Stundenplan gelöscht cancelled
 * (اتشال من الجدول الزمني already read — neighbour),
 * دراسة مجانية تماما/totally free studying/völlig
 * kostenloses Lernen exempt, remaining additive/other
 * numeral-system dates unparseable (Hangzhou U+3021,
 * Meroitic Cursive U+109C0, Bhaiksuki number U+11C5A,
 * Mende Kikakui digit U+1E8C7 = 1-9; Nabataean
 * U+108A7-108AC incl. duplicate FOUR U+108AB and Old
 * Sogdian U+10F1D = 1-5; Chorasmian U+10FC5,
 * Inscriptional Parthian U+10B58, Inscriptional
 * Pahlavi U+10B78, Psalter Pahlavi U+10BA9 = 1-4;
 * Phoenician U+10916/U+1091A/U+1091B and Medefaidrin
 * alternate U+16E94 = 1-3; Old Persian U+103D1 = 1-2 —
 * all probed 21/12/2111; Old Italic U+10320/U+10321,
 * Manichaean U+10AEB/U+10AEC, Old Hungarian
 * U+10CFA/U+10CFB = 1/5 only, probed 15/11/1111; Old
 * South Arabian U+10A7D, Old North Arabian U+10A9D,
 * Sogdian U+10F51, New Tai Lue Tham U+19DA = 1 only,
 * probed 11/11/1111; Mayan U+1D2E0-1D2E9, CJK
 * 〇一二三四五六七八九 and digit-comma U+1F100-1F10A
 * with dingbat circled zero U+1F10B/U+1F10C = 0-9;
 * Roman/acrophonic/Rumi stay non-positional as ruled
 * R83-R85; Aegean/Devanagari already read —
 * neighbours), كل سبعة وسبعين شهر/ستة وسبعين يوم/اتناشر
 * سنة وست شهور frequencies advancing monthly, finance
 * categories (دخل بيع الاختبارات/test sales income
 * income, مصاريف شراء الكراسات/notebook purchase
 * expenses expense) signing 0, orangecash/orange-money
 * placeholders reaching parents (spaced orange cash
 * already suppressed R79 — neighbour), homework أنجزت
 * حل تمارين الواجب كلها/accomplished solving all the
 * homework exercises/alle Hausaufgabenübungen
 * erfolgreich gelöst + ما أنجزتش حل تمارين الواجب/did
 * not accomplish solving the homework exercises/die
 * Hausaufgabenübungen nicht erfolgreich gelöst (أنجزت
 * تمارين الواجب كلها already read — neighbour).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round86LessonsMoney20261221.test.ts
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
for (const s of ['قبضت فلوس الحصة كلها', 'collected all the lesson money', 'das ganze Unterrichtsgeld einkassiert', 'فلوس الحصة وصلتني كلها', 'lesson money reached me in full', 'Unterrichtsgeld ist bei mir vollständig angekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه تمن الحصة ما وصلنيش خالص', 'lesson price still has not reached me at all', 'Stundenpreis ist bei mir noch gar nicht angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع سبعتاشر تمن الحصة بس', 'paid a seventeenth of the lesson price', 'nur ein Siebzehntel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من أول لحظة في الدرس', 'was present from the first moment of the lesson', 'war ab dem ersten Moment des Unterrichts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما ظهرش في درس النهاردة خالص', 'never showed up in todays lesson at all', 'kam heute überhaupt nicht zum Unterricht']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر ديسكورد', 'live lesson via discord', 'Live-Stunde über Discord']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر الأكاديمية الخاصة', 'face to face at the private academy', 'Präsenz in der privaten Akademie']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتمسح من الجدول الزمني', 'was erased from the timetable', 'aus dem Stundenplan gelöscht']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['دراسة مجانية تماما', 'totally free studying', 'völlig kostenloses Lernen']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Remaining additive / other numeral systems.
const UNIT_BASES: Array<[string, number]> = [
  ['Hangzhou', 0x3021], ['Meroitic Cursive', 0x109C0], ['Bhaiksuki number', 0x11C5A],
  ['Mende Kikakui', 0x1E8C7], ['Nabataean', 0x108A7], ['Old Sogdian', 0x10F1D],
  ['Chorasmian', 0x10FC5], ['Inscriptional Parthian', 0x10B58],
  ['Inscriptional Pahlavi', 0x10B78], ['Psalter Pahlavi', 0x10BA9],
  ['Medefaidrin alternate', 0x16E94], ['Old Persian', 0x103D1],
];
for (const [name, base] of UNIT_BASES) {
  const conv = (s: string) => [...s].map((ch) => String.fromCodePoint(base + Number(ch) - 1)).join('');
  const d = `${conv('21')}/${conv('12')}/${conv('2111')}`;
  eq(normalizeDateToISO(d), '2111-12-21', `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2111-12-21', `label ${name} numerals`);
}
// Nabataean duplicate FOUR (U+108AB) and FIVE (U+108AC).
eq(normalizeDateToISO('\u{108A7}\u{108AB}/\u{108A7}\u{108A8}/\u{108A8}\u{108A7}\u{108A7}\u{108A7}'), '2111-12-14', 'date Nabataean duplicate four');
// Phoenician 1/2/3 are non-contiguous (U+10916/U+1091A/U+1091B).
const phoen = (s: string) => [...s].map((ch) => String.fromCodePoint([0, 0x10916, 0x1091A, 0x1091B][Number(ch)])).join('');
eq(normalizeDateToISO(`${phoen('21')}/${phoen('12')}/${phoen('2111')}`), '2111-12-21', 'date Phoenician numerals');
eq(extractLessonLabelIsoDate(`حصة ${phoen('21')}/${phoen('12')}/${phoen('2111')}`), '2111-12-21', 'label Phoenician numerals');
// 1/5-only sets.
for (const [name, one, five] of [['Old Italic', 0x10320, 0x10321], ['Manichaean', 0x10AEB, 0x10AEC], ['Old Hungarian', 0x10CFA, 0x10CFB]] as const) {
  const conv = (s: string) => [...s].map((ch) => String.fromCodePoint(ch === '1' ? one : five)).join('');
  const d = `${conv('15')}/${conv('11')}/${conv('1111')}`;
  eq(normalizeDateToISO(d), '1111-11-15', `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '1111-11-15', `label ${name} numerals`);
}
// 1-only sets.
for (const [name, one] of [['Old South Arabian', 0x10A7D], ['Old North Arabian', 0x10A9D], ['Sogdian', 0x10F51], ['New Tai Lue Tham', 0x19DA]] as const) {
  const g = String.fromCodePoint(one);
  const d = `${g}${g}/${g}${g}/${g}${g}${g}${g}`;
  eq(normalizeDateToISO(d), '1111-11-11', `date ${name} numeral`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '1111-11-11', `label ${name} numeral`);
}
// 0-9 sets: Mayan, CJK ideographic, digit-comma + dingbat zero.
const mayan = (s: string) => [...s].map((ch) => String.fromCodePoint(0x1D2E0 + Number(ch))).join('');
eq(normalizeDateToISO(`${mayan('21')}/${mayan('12')}/${mayan('2026')}`), '2026-12-21', 'date Mayan numerals');
eq(extractLessonLabelIsoDate(`حصة ${mayan('21')}/${mayan('12')}/${mayan('2026')}`), '2026-12-21', 'label Mayan numerals');
const cjk = (s: string) => [...s].map((ch) => '〇一二三四五六七八九'[Number(ch)]).join('');
eq(normalizeDateToISO(`${cjk('21')}/${cjk('12')}/${cjk('2026')}`), '2026-12-21', 'date CJK numerals');
eq(extractLessonLabelIsoDate(`حصة ${cjk('21')}/${cjk('12')}/${cjk('2026')}`), '2026-12-21', 'label CJK numerals');
const comma = (s: string) => [...s].map((ch) => String.fromCodePoint(Number(ch) === 0 ? 0x1F100 : 0x1F101 + Number(ch))).join('');
eq(normalizeDateToISO(`${comma('21')}/${comma('12')}/${comma('2026')}`), '2026-12-21', 'date digit-comma numerals');
eq(extractLessonLabelIsoDate(`حصة ${comma('21')}/${comma('12')}/${comma('2026')}`), '2026-12-21', 'label digit-comma numerals');
eq(normalizeDateToISO(`21/12/2\u{1F10B}26`), '2026-12-21', 'date dingbat circled zero');
eq(normalizeDateToISO(`21/12/2\u{1F10C}26`), '2026-12-21', 'date dingbat negative circled zero');
const hangzhou = (s: string) => [...s].map((ch) => String.fromCodePoint(0x3021 + Number(ch) - 1)).join('');
eq(normalizeDateToISO(`${hangzhou('31')}/${hangzhou('2')}/${hangzhou('2111')}`), '', 'date Hangzhou invalid day stays invalid');
eq(normalizeDateToISO(`${mayan('21')}/${mayan('13')}/${mayan('2026')}`), '', 'date Mayan invalid month stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل سبعة وسبعين شهر', '2033-05-21', 1.3],
  ['every seventy-seven months', '2033-05-21', 1.3],
  ['alle siebenundsiebzig Monate', '2033-05-21', 1.3],
  ['كل ستة وسبعين يوم', '2027-03-07', 39.47],
  ['every seventy-six days', '2027-03-07', 39.47],
  ['alle sechsundsiebzig Tage', '2027-03-07', 39.47],
  ['كل اتناشر سنة وست شهور', '2039-06-21', 0.67],
  ['every twelve years and six months', '2039-06-21', 0.67],
  ['alle zwölf Jahre und sechs Monate', '2039-06-21', 0.67],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الاختبارات', 'test sales income', 'Einnahmen aus Testverkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء الكراسات', 'notebook purchase expenses', 'Ausgaben für Heftekauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your orangecash number here', 'write your orangecash number here', 'add your orangecash number please', 'orangecash nummer hier eintragen', 'سجل رقم أورانجكاش هنا', 'ضيف رقم أورانجكاش لو سمحت', 'orangecash number goes here', 'type your orange money number here', 'write your orange money number here', 'add your orange money number please', 'orange money nummer hier eintragen', 'سجل رقم أورانج موني هنا', 'ضيف رقم أورانج موني لو سمحت', 'orange money number goes here']) {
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
for (const hw of ['أنجزت حل تمارين الواجب كلها', 'accomplished solving all the homework exercises', 'alle Hausaufgabenübungen erfolgreich gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أنجزتش حل تمارين الواجب', 'did not accomplish solving the homework exercises', 'die Hausaufgabenübungen nicht erfolgreich gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R85/R84 phrases + already-working forms.
eq(normalizeRecordedToken('ist heute im Unterricht gar nicht erschienen'), 'absent', 'neighbor already-absent');
eq(normalizeRecordedToken('حضوري في مقر الأكاديمية الخاصة'), 'offline', 'neighbor already-offline');
eq(normalizeRecordedToken('اتشال من الجدول الزمني'), 'cancelled', 'neighbor already-cancelled');
eq(normalizeRecordedToken('استلمت فلوس الحصة كلها'), 'paid', 'neighbor R85 paid');
eq(normalizeRecordedToken('درس لايف عبر سكايب'), 'online', 'neighbor R85 online');
eq(normalizeRecordedToken('قبضت مبلغ الحصة كله'), 'paid', 'neighbor R84 paid');
eq(normalizeRecordedToken('حصة لايف عبر سيجنال'), 'online', 'neighbor R84 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل ستة وسبعين شهر'), '2033-04-21', 'neighbor R85 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل خمسة وسبعين شهر'), '2033-03-21', 'neighbor R84 frequency');
const aegean = (s: string) => [...s].map((ch) => String.fromCodePoint(0x10107 + Number(ch) - 1)).join('');
eq(normalizeDateToISO(`${aegean('21')}/${aegean('12')}/${aegean('2111')}`), '2111-12-21', 'neighbor R85 Aegean numerals');
const deva = (s: string) => [...s].map((ch) => String.fromCodePoint(0x0966 + Number(ch))).join('');
eq(normalizeDateToISO(`${deva('21')}/${deva('12')}/${deva('2026')}`), '2026-12-21', 'neighbor R84 Devanagari digits');
eq(buildPaymentMethodLines({ instaPayId: 'type your orange cash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R79 orange cash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your opay number here', phone: '01001234567' } as any).length, 1, 'neighbor R85 opay placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your masary number here', phone: '01001234567' } as any).length, 1, 'neighbor R84 masary placeholder suppressed');
eq(cardHw('أنجزت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor already-homework');
eq(cardHw('خلصت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R85 homework');
eq(cardHw('فرغت من حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R84 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الأسئلة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R85 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الملخصات', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R84 finance');

console.log(`review23Round86LessonsMoney: ${n} assertions passed`);
