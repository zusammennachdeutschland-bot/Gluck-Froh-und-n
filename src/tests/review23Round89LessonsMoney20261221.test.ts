/** Review23 round89 LESSONS/MONEY.
 * Fresh beyond R88: قبضت فلوس الحصة كاملة/collected
 * the lesson money in full/Unterrichtsgeld vollständig
 * kassiert re-billed, لسه تمن الحصة ما وصلنيش أبدا/
 * lesson price has still never reached me/Stundenpreis
 * ist bei mir noch nie angekommen owing, دفع عشرين
 * تمن الحصة بس/paid a twentieth of the lesson price/
 * nur ein Zwanzigstel des Stundenpreises bezahlt
 * partial, حضر من أول لحظة في الحصة/present from the
 * first moment of the lesson/ab dem ersten Moment im
 * Unterricht anwesend present, ما جاش درس النهاردة
 * خالص/never came to todays lesson at all absent
 * (kam heute überhaupt nicht zum Unterricht already
 * read — neighbour, kept), درس لايف عبر مايكروسوفت
 * تيمز variants (live lesson via microsoft teams and
 * Live-Stunde über Microsoft Teams already read online
 * — neighbours, kept; درس مباشر/درس لايف على
 * مايكروسوفت تيمز, online lesson via microsoft teams,
 * Online-Stunde über Microsoft Teams fresh) platform,
 * وجاهية/حضوري في مقر المدرسة الدولية/face to face
 * at the international school/Präsenz in der
 * internationalen Schule offline, اتشطب من الجدول
 * الزمني cancelled (was struck off the timetable/aus
 * dem Stundenplan gestrichen already read —
 * neighbours), تدريب مجاني تماما/wholly free
 * training/gänzlich kostenloses Training exempt,
 * uncovered numeral kin: enclosed multi-digit glyphs
 * (circled U+2469-2473, parenthesized U+247D-2487,
 * full-stop U+2491-249B = 10-20; negative circled
 * U+24EB-24F4 = 11-20; double/dingbat ten U+24FE/
 * U+277F/U+2789/U+2793; black-square tens
 * U+3248-324F = 10-80; circled U+3251-325F = 21-35,
 * U+32B1-32BF = 36-50) unparseable, and ideograph
 * ten U+3229/U+3289 THREW in normalizeDateToISO and
 * the label extractor (R87 range max 9 for a 1-10
 * set), كل تمانين شهر/تسعة وسبعين يوم/خمستاشر سنة
 * وست شهور frequencies advancing monthly, finance
 * categories (دخل بيع الملخصات الصوتية/audio summary
 * sales income/Einnahmen aus
 * Audiozusammenfassungsverkauf income, مصاريف شراء
 * الورق/paper purchase expenses/Ausgaben für
 * Papierkauf expense) signing 0, joined wepaycash/
 * we money placeholders reaching parents (spaced we
 * pay cash and ويبايكاش kin too), homework أتممت حل
 * تمارين الواجب كلها (already read — neighbour kin)
 * with got all the homework exercises finished
 * completely/alle Hausaufgabenübungen vollständig
 * fertig gelöst + ما أتممتش حل تمارين الواجب/did not
 * get the homework exercises finished/die
 * Hausaufgabenübungen nicht vollständig fertig gelöst.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round89LessonsMoney20261221.test.ts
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
for (const s of ['قبضت فلوس الحصة كاملة', 'collected the lesson money in full', 'Unterrichtsgeld vollständig kassiert']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه تمن الحصة ما وصلنيش أبدا', 'lesson price has still never reached me', 'Stundenpreis ist bei mir noch nie angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع عشرين تمن الحصة بس', 'paid a twentieth of the lesson price', 'nur ein Zwanzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من أول لحظة في الحصة', 'present from the first moment of the lesson', 'ab dem ersten Moment im Unterricht anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما جاش درس النهاردة خالص', 'never came to todays lesson at all', 'kam heute überhaupt nicht zum Unterricht']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر مايكروسوفت تيمز', 'حصة لايف عبر مايكروسوفت تيمز', 'درس مباشر عبر مايكروسوفت تيمز', 'درس لايف على مايكروسوفت تيمز', 'live lesson via microsoft teams', 'online lesson via microsoft teams', 'Live-Stunde über Microsoft Teams', 'Online-Stunde über Microsoft Teams']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الدولية', 'حضوري في مقر المدرسة الدولية', 'face to face at the international school', 'Präsenz in der internationalen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتشطب من الجدول الزمني', 'was struck off the timetable', 'aus dem Stundenplan gestrichen']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تدريب مجاني تماما', 'wholly free training', 'gänzlich kostenloses Training']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Enclosed multi-digit numerals + ideograph-ten crash.
const glyph = (cp: number) => String.fromCodePoint(cp);
const NUM_CASES: Array<[string, string, string]> = [
  ['circled 20/12', `${glyph(0x2473)}/${glyph(0x246B)}/2026`, '2026-12-20'],
  ['circled 10/11', `${glyph(0x2469)}/${glyph(0x246A)}/2026`, '2026-11-10'],
  ['parenthesized 20/12', `${glyph(0x2487)}/${glyph(0x247F)}/2026`, '2026-12-20'],
  ['full-stop 20/12', `${glyph(0x249B)}/${glyph(0x2493)}/2026`, '2026-12-20'],
  ['negative circled 20/12', `${glyph(0x24F4)}/${glyph(0x24EC)}/2026`, '2026-12-20'],
  ['double circled ten', `${glyph(0x24FE)}/12/2026`, '2026-12-10'],
  ['dingbat negative ten', `${glyph(0x277F)}/12/2026`, '2026-12-10'],
  ['dingbat sans ten', `${glyph(0x2789)}/12/2026`, '2026-12-10'],
  ['dingbat negative sans ten', `${glyph(0x2793)}/12/2026`, '2026-12-10'],
  ['parenthesized ideograph ten', `${glyph(0x3229)}/12/2026`, '2026-12-10'],
  ['circled ideograph ten', `${glyph(0x3289)}/12/2026`, '2026-12-10'],
  ['black-square 20/10', `${glyph(0x3249)}/${glyph(0x3248)}/2026`, '2026-10-20'],
  ['circled 21/12', `${glyph(0x3251)}/12/2026`, '2026-12-21'],
  ['circled 31/12', `${glyph(0x325B)}/12/2026`, '2026-12-31'],
  ['circled 35 year', `21/12/20${glyph(0x325F)}`, '2035-12-21'],
  ['circled 36 year', `21/12/20${glyph(0x32B1)}`, '2036-12-21'],
  ['circled 50 year', `21/12/20${glyph(0x32BF)}`, '2050-12-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${glyph(0x2473)}/${glyph(0x246C)}/2026`), '', 'date circled invalid month 13 stays invalid');
eq(normalizeDateToISO(`${glyph(0x324B)}/12/2026`), '', 'date black-square invalid day 40 stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تمانين شهر', '2033-08-21', 1.25],
  ['every eighty months', '2033-08-21', 1.25],
  ['alle achtzig Monate', '2033-08-21', 1.25],
  ['كل تسعة وسبعين يوم', '2027-03-10', 37.97],
  ['every seventy-nine days', '2027-03-10', 37.97],
  ['alle neunundsiebzig Tage', '2027-03-10', 37.97],
  ['كل خمستاشر سنة وست شهور', '2042-06-21', 0.54],
  ['every fifteen years and six months', '2042-06-21', 0.54],
  ['alle fünfzehn Jahre und sechs Monate', '2042-06-21', 0.54],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الملخصات الصوتية', 'audio summary sales income', 'Einnahmen aus Audiozusammenfassungsverkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء الورق', 'paper purchase expenses', 'Ausgaben für Papierkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your wepaycash number here', 'write your wepaycash number here', 'add your wepaycash number please', 'wepaycash nummer hier eintragen', 'سجل رقم وي باي كاش هنا', 'ضيف رقم وي باي كاش لو سمحت', 'سجل رقم ويبايكاش هنا', 'ضيف رقم ويبايكاش لو سمحت', 'wepaycash number goes here', 'type your we pay cash number here', 'write your we pay cash number here', 'add your we pay cash number please', 'we pay cash nummer hier eintragen', 'we pay cash number goes here', 'type your we money number here', 'write your we money number here', 'add your we money number please', 'we money nummer hier eintragen', 'سجل رقم وي موني هنا', 'ضيف رقم وي موني لو سمحت', 'we money number goes here']) {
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
for (const hw of ['أتممت حل تمارين الواجب كلها', 'got all the homework exercises finished completely', 'alle Hausaufgabenübungen vollständig fertig gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتممتش حل تمارين الواجب', 'did not get the homework exercises finished', 'die Hausaufgabenübungen nicht vollständig fertig gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R88/R87 phrases + already-working forms.
eq(normalizeRecordedToken('استلمت فلوس الحصة كاملة'), 'paid', 'neighbor R88 paid');
eq(normalizeRecordedToken('وصلتني فلوس الحصة كلها'), 'paid', 'neighbor R87 paid');
eq(normalizeRecordedToken('درس لايف عبر جوجل ميت'), 'online', 'neighbor R88 online');
eq(normalizeRecordedToken('درس لايف عبر زوم ميتينج'), 'online', 'neighbor R87 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تسعة وسبعين شهر'), '2033-07-21', 'neighbor R88 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تمانية وسبعين شهر'), '2033-06-21', 'neighbor R87 frequency');
const bamum = (s: string) => [...s].map((ch) => String.fromCodePoint(ch === '0' ? 0xA6EF : 0xA6E5 + Number(ch))).join('');
eq(normalizeDateToISO(`${bamum('21')}/${bamum('12')}/${bamum('2026')}`), '2026-12-21', 'neighbor R88 Bamum numerals');
const lek = (s: string) => [...s].map((ch) => String.fromCodePoint(0x17F0 + Number(ch))).join('');
eq(normalizeDateToISO(`${lek('21')}/${lek('12')}/${lek('2026')}`), '2026-12-21', 'neighbor R87 Khmer Lek numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your etisalatcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R88 etisalatcash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your vodafonecash number here', phone: '01001234567' } as any).length, 1, 'neighbor R87 vodafonecash placeholder suppressed');
eq(cardHw('أكملت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R88 homework');
eq(cardHw('أنهيت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R87 homework');
eq(cardHw('أتممت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor homework without حل');
eq(getSignedTransactionAmount({ type: 'دخل بيع المراجعات', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R88 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع التدريبات', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R87 finance');

console.log(`review23Round89LessonsMoney: ${n} assertions passed`);
