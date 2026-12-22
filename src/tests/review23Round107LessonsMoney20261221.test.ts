/** Review23 round107 LESSONS/MONEY.
 * Fresh beyond R106: قبضت مبلغ الملتقى/المنتدى كاملا kin
 * variants re-billed (قبضت/استلمت مبلغ الحلقة/
 * الدورة كاملا, collected/received the circle/
 * course amount fully/completely, Kreis-/
 * Kursbetrag vollständig bekommen fresh), لسه
 * فلوس الحصة ما اترصدتليش/ما اتوثقتليش خالص kin
 * owing (لسه فلوس الحصة/الدرس ما اتأرشفتليش/
 * ما اتصنفتليش خالص, session+lesson money has
 * still not been archived/classified for me at
 * all, Sitzungs-+Stundengeld ist bei mir noch
 * gar nicht archiviert/klassifiziert worden
 * fresh), دفع تمانية وتلاتين تمن الحصة بس/paid a
 * thirty-eighth of the lesson price/nur ein
 * Achtunddreißigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية الحلقة/present from
 * the moment the circle started/ab dem Moment
 * des Kreisstarts anwesend present, ما حضرش
 * الحلقة النهاردة خالص/did not attend the circle
 * at all today/war überhaupt nicht bei der
 * heutigen Runde absent, درس لايف عبر بيجو
 * variants (حصة لايف عبر/درس مباشر عبر/درس لايف
 * على بيجو, live/online lesson via bigo, Live-/
 * Online-Stunde über Bigo) platform (كيك/Kick
 * already read — neighbour), وجاهية/حضوري في مقر
 * المدرسة الفنلندية/الآيسلندية, face to face at
 * the finnish/icelandic school, Präsenz in der
 * finnischen/isländischen Schule offline, اتنحى/
 * اتبعد من جدول الحصص cancelled (اتنحى/اتبعد من
 * الجدول/was stepped aside/distanced off the
 * schedule/aus dem Stundenplan zurückgetreten/
 * entfernt worden fresh; اتعزل kin already read
 * — neighbour), مجلس مجاني تماما/completely/
 * wholly free council, völlig/gänzlich
 * kostenloser Rat exempt (حلقة مجانية تماما
 * already read R99 — swapped), uncovered numeral
 * kin: Suzhou tens + Coptic-epact/counting-rod/
 * Aegean/Ethiopic/Brahmi-number/Kharoshthi/
 * Aramaic/Palmyrene/Hatran/Meroitic/Bhaiksuki-
 * number/Mende/Nabataean/Mayan/digit-comma/
 * annotation/ideograph/tally/Siyaq/Bamum ones
 * composites (normalizeDateToISO read right,
 * labels dropped the tens to a wrong day;
 * 〺+epact-nine thirty-nine out-of-range, 百
 * hundred, Roman Ⅻ and fraction glyphs stay
 * invalid — Roman/acrophonic non-positional
 * ruled, fraction partial stays partial),
 * كل تمانية وتسعين شهر/سبعة وتسعين يوم/تلاتة
 * وتلاتين سنة وست شهور frequencies advancing
 * monthly, finance categories (دخل بيع الحكايات
 * الصوتية/audio tale sales income/Einnahmen aus
 * Verkauf von Hörmärchen income, مصاريف شراء
 * الشواكيش/hammers purchase expenses/Ausgaben
 * für Hammerkauf expense) signing 0, joined
 * petacash/peta-money placeholders reaching
 * parents (spaced peta cash and بيتاكاش/بيتا كاش
 * kin too; teracash kin already read —
 * neighbour), homework استوعبت/فهمت تمارين
 * الواجب كلها/understood/comprehended all the
 * homework exercises completely/alle
 * Hausaufgabenübungen gänzlich verstanden/
 * begriffen + ما استوعبتش/ما فهمتش تمارين الواجب/
 * have not understood all the homework exercises
 * completely/die Hausaufgabenübungen nicht
 * gänzlich verstanden.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round107LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الحلقة كاملا', 'استلمت مبلغ الحلقة كاملا', 'قبضت مبلغ الدورة كاملا', 'استلمت مبلغ الدورة كاملا', 'collected the circle amount fully', 'received the circle amount completely', 'collected the course amount fully', 'received the course amount completely', 'Kreisbetrag vollständig bekommen', 'Kursbetrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتأرشفتليش خالص', 'لسه فلوس الدرس ما اتأرشفتليش خالص', 'لسه فلوس الحصة ما اتصنفتليش خالص', 'لسه فلوس الدرس ما اتصنفتليش خالص', 'session money has still not been archived for me at all', 'lesson money has still not been classified for me at all', 'Sitzungsgeld ist bei mir noch gar nicht archiviert worden', 'Stundengeld ist bei mir noch gar nicht klassifiziert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تمانية وتلاتين تمن الحصة بس', 'paid a thirty-eighth of the lesson price', 'nur ein Achtunddreißigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الحلقة', 'present from the moment the circle started', 'ab dem Moment des Kreisstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الحلقة النهاردة خالص', 'did not attend the circle at all today', 'war überhaupt nicht bei der heutigen Runde']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر بيجو', 'حصة لايف عبر بيجو', 'درس مباشر عبر بيجو', 'درس لايف على بيجو', 'live lesson via bigo', 'online lesson via bigo', 'Live-Stunde über Bigo', 'Online-Stunde über Bigo']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الفنلندية', 'حضوري في مقر المدرسة الفنلندية', 'face to face at the finnish school', 'Präsenz in der finnischen Schule', 'وجاهية في مقر المدرسة الآيسلندية', 'حضوري في مقر المدرسة الآيسلندية', 'face to face at the icelandic school', 'Präsenz in der isländischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتنحى من جدول الحصص', 'اتنحى من الجدول', 'was stepped aside off the schedule', 'aus dem Stundenplan zurückgetreten worden', 'اتبعد من جدول الحصص', 'اتبعد من الجدول', 'was distanced off the schedule']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['مجلس مجاني تماما', 'completely free council', 'wholly free council', 'völlig kostenloser Rat', 'gänzlich kostenloser Rat']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Suzhou tens + Coptic/counting-rod/Aegean/Ethiopic/Brahmi-number/Kharoshthi/Aramaic/Palmyrene/Hatran/Meroitic/Bhaiksuki/Mende/Nabataean/Mayan/digit-comma/annotation/ideograph/tally/Siyaq/Bamum ones composite numeral kin.
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten coptic-epact-eleven day', '〸𐋡/12/2026', '2026-12-11'],
  ['suzhou-ten counting-rod-eleven day', '〸𝍠/12/2026', '2026-12-11'],
  ['suzhou-ten counting-rod-tens-eleven day', '〸𝍩/12/2026', '2026-12-11'],
  ['suzhou-twenty aegean-one day', '〹𐄇/12/2026', '2026-12-21'],
  ['suzhou-thirty ethiopic-one day', '〺፩/12/2026', '2026-12-31'],
  ['suzhou-ten brahmi-number-eleven day', '〸𑁒/12/2026', '2026-12-11'],
  ['suzhou-ten kharoshthi-eleven day', '〸𐩀/12/2026', '2026-12-11'],
  ['suzhou-ten aramaic-eleven day', '〸𐡘/12/2026', '2026-12-11'],
  ['suzhou-ten palmyrene-eleven day', '〸𐡹/12/2026', '2026-12-11'],
  ['suzhou-ten hatran-eleven day', '〸𐣻/12/2026', '2026-12-11'],
  ['suzhou-ten meroitic-eleven day', '〸𐧀/12/2026', '2026-12-11'],
  ['suzhou-ten bhaiksuki-number-eleven day', '〸𑱚/12/2026', '2026-12-11'],
  ['suzhou-ten mende-eleven day', '〸𞣇/12/2026', '2026-12-11'],
  ['suzhou-ten nabataean-eleven day', '〸𐢧/12/2026', '2026-12-11'],
  ['suzhou-ten mayan-eleven day', '〸𝋡/12/2026', '2026-12-11'],
  ['suzhou-ten digit-comma-eleven day', '〸🄂/12/2026', '2026-12-11'],
  ['suzhou-ten annotation-eleven day', '〸㆒/12/2026', '2026-12-11'],
  ['suzhou-ten paren-ideograph-eleven day', '〸㈠/12/2026', '2026-12-11'],
  ['suzhou-ten circled-ideograph-eleven day', '〸㊀/12/2026', '2026-12-11'],
  ['suzhou-ten tally-eleven day', '〸𝍲/12/2026', '2026-12-11'],
  ['suzhou-ten siyaq-eleven day', '〸𞱱/12/2026', '2026-12-11'],
  ['suzhou-ten bamum-eleven day', '〸ꛦ/12/2026', '2026-12-11'],
  ['suzhou-ten coptic-epact-twelve month', '21/〸𐋢/2026', '2026-12-21'],
  ['suzhou-ten aegean-eleven month', '21/〸𐄇/2026', '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO('〺𐋩/12/2026'), '', 'date suzhou-thirty coptic-epact-nine stays invalid');
eq(extractLessonLabelIsoDate('حصة 〺𐋩/12/2026'), '', 'label suzhou-thirty coptic-epact-nine stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تمانية وتسعين شهر', '2035-02-21', 1.02],
  ['every ninety-eight months', '2035-02-21', 1.02],
  ['alle achtundneunzig Monate', '2035-02-21', 1.02],
  ['كل سبعة وتسعين يوم', '2027-03-28', 30.93],
  ['every ninety-seven days', '2027-03-28', 30.93],
  ['alle siebenundneunzig Tage', '2027-03-28', 30.93],
  ['كل تلاتة وتلاتين سنة وست شهور', '2060-06-21', 0.25],
  ['every thirty-three years and six months', '2060-06-21', 0.25],
  ['alle dreiunddreißig Jahre und sechs Monate', '2060-06-21', 0.25],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الحكايات الصوتية', 'audio tale sales income', 'Einnahmen aus Verkauf von Hörmärchen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء الشواكيش', 'hammers purchase expenses', 'Ausgaben für Hammerkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your petacash number here', 'write your petacash number here', 'add your petacash number please', 'petacash nummer hier eintragen', 'سجل رقم بيتا كاش هنا', 'ضيف رقم بيتا كاش لو سمحت', 'سجل رقم بيتاكاش هنا', 'ضيف رقم بيتاكاش لو سمحت', 'petacash number goes here', 'type your peta cash number here', 'write your peta cash number here', 'add your peta cash number please', 'peta cash nummer hier eintragen', 'peta cash number goes here', 'type your peta money number here', 'write your peta money number here', 'add your peta money number please', 'peta money nummer hier eintragen', 'سجل رقم بيتا موني هنا', 'ضيف رقم بيتا موني لو سمحت', 'peta money number goes here']) {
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
for (const hw of ['استوعبت تمارين الواجب كلها', 'فهمت تمارين الواجب كلها', 'understood all the homework exercises completely', 'comprehended all the homework exercises completely', 'alle Hausaufgabenübungen gänzlich verstanden', 'alle Hausaufgabenübungen gänzlich begriffen']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما استوعبتش تمارين الواجب', 'ما فهمتش تمارين الواجب', 'have not understood all the homework exercises completely', 'die Hausaufgabenübungen nicht gänzlich verstanden']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R106/R105 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الملتقى كاملا'), 'paid', 'neighbor R106 paid');
eq(normalizeRecordedToken('قبضت مبلغ المؤتمر كاملا'), 'paid', 'neighbor R105 paid');
eq(normalizeRecordedToken('حلقة مجانية تماما'), 'exempted', 'neighbor R99 exempt already read');
eq(normalizeRecordedToken('درس لايف عبر كيك'), 'online', 'neighbor R106 online');
eq(normalizeRecordedToken('درس لايف عبر بيريسكوب'), 'online', 'neighbor R105 online');
eq(normalizeRecordedToken('اتعزل من جدول الحصص'), 'cancelled', 'neighbor R106 cancelled');
eq(normalizeRecordedToken('اتسحب من جدول الحصص'), 'cancelled', 'neighbor R105 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل سبعة وتسعين شهر'), '2035-01-21', 'neighbor R106 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل ستة وتسعين شهر'), '2034-12-21', 'neighbor R105 frequency');
eq(normalizeDateToISO('〸𞥑/12/2026'), '2026-12-11', 'neighbor R106 suzhou adlam numerals');
eq(extractLessonLabelIsoDate('حصة 〸𞥑/12/2026'), '2026-12-11', 'neighbor R106 suzhou adlam label');
eq(normalizeDateToISO('〸᱁/12/2026'), '2026-12-11', 'neighbor R105 suzhou lepcha numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your teracash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R106 teracash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your gigacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R105 gigacash placeholder suppressed');
eq(cardHw('حفظت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R106 homework');
eq(cardHw('ذاكرت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R105 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الألغاز الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R106 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الاختبارات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R105 finance');

console.log(`review23Round107LessonsMoney: ${n} assertions passed`);
