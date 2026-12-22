/** Review23 round106 LESSONS/MONEY.
 * Fresh beyond R105: قبضت مبلغ المؤتمر كاملا kin
 * variants re-billed (قبضت/استلمت مبلغ الملتقى/
 * المنتدى كاملا, collected/received the forum
 * amount fully/completely, Forumsbetrag
 * vollständig bekommen fresh), لسه فلوس الحصة ما
 * اتحسبتليش خالص kin owing (لسه فلوس الحصة/الدرس
 * ما اترصدتليش/ما اتوثقتليش خالص, session+lesson
 * money has still not been documented for me at
 * all, Sitzungs-+Stundengeld ist bei mir noch
 * gar nicht erfasst/dokumentiert worden fresh;
 * EN recorded kin already read — neighbour),
 * دفع سبعة وتلاتين تمن الحصة بس/paid a
 * thirty-seventh of the lesson price/nur ein
 * Siebenunddreißigstel des Stundenpreises
 * bezahlt partial, حضر من لحظة بداية التجمع/
 * present from the moment the assembly started/
 * ab dem Moment des Versammlungsstarts anwesend
 * present (EN gathering kin already read),
 * ما حضرش التجمع النهاردة خالص/did not attend
 * the assembly at all today/war überhaupt nicht
 * bei der heutigen Versammlung absent, درس لايف
 * عبر كيك variants (حصة لايف عبر/درس مباشر عبر/
 * درس لايف على كيك, live/online lesson via
 * kick, Live-/Online-Stunde über Kick) platform
 * (ديسكورد/Discord already read — neighbour),
 * وجاهية/حضوري في مقر المدرسة النرويجية/
 * الدنماركية, face to face at the norwegian/
 * danish school, Präsenz in der norwegischen/
 * dänischen Schule offline, اتعزل من جدول
 * الحصص cancelled (اتعزل من الجدول/was isolated
 * off the schedule/aus dem Stundenplan
 * abgesondert worden fresh; اتسحب kin already
 * read — neighbour), تجمع مجاني تماما/
 * completely/wholly free assembly, völlig/
 * gänzlich kostenlose Versammlung exempt,
 * uncovered numeral kin: Suzhou tens + astral
 * Hanifi/Adlam/Mro/Tangsa/Pahawh/Nyiakeng/
 * Wancho/NagMundari/segmented/math-bold ones
 * composites (normalizeDateToISO read right,
 * labels dropped the tens to a wrong day;
 * 〺+Adlam-nine thirty-nine out-of-range, 百
 * hundred, Roman Ⅻ and fraction glyphs stay
 * invalid — Roman/acrophonic non-positional
 * ruled, fraction partial stays partial),
 * كل سبعة وتسعين شهر/ستة وتسعين يوم/اتنين
 * وتلاتين سنة وست شهور frequencies advancing
 * monthly, finance categories (دخل بيع الألغاز
 * الصوتية/audio puzzle sales income/Einnahmen
 * aus Verkauf von Hörpuzzles income, مصاريف
 * شراء المقصات/scissors purchase expenses/
 * Ausgaben für Scherenkauf expense) signing 0,
 * joined teracash/tera-money placeholders
 * reaching parents (spaced tera cash and
 * تيراكاش/تيرا كاش kin too; gigacash kin
 * already read — neighbour), homework حفظت
 * تمارين الواجب كلها/memorized all the homework
 * exercises completely/alle
 * Hausaufgabenübungen gänzlich auswendig
 * gelernt + ما حفظتش تمارين الواجب/have not
 * memorized all the homework exercises
 * completely/die Hausaufgabenübungen nicht
 * gänzlich auswendig gelernt.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round106LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الملتقى كاملا', 'استلمت مبلغ الملتقى كاملا', 'قبضت مبلغ المنتدى كاملا', 'استلمت مبلغ المنتدى كاملا', 'collected the forum amount fully', 'received the forum amount fully', 'received the forum amount completely', 'Forumsbetrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اترصدتليش خالص', 'لسه فلوس الدرس ما اترصدتليش خالص', 'لسه فلوس الحصة ما اتوثقتليش خالص', 'لسه فلوس الدرس ما اتوثقتليش خالص', 'session money has still not been documented for me at all', 'lesson money has still not been documented for me at all', 'Sitzungsgeld ist bei mir noch gar nicht erfasst worden', 'Stundengeld ist bei mir noch gar nicht dokumentiert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع سبعة وتلاتين تمن الحصة بس', 'paid a thirty-seventh of the lesson price', 'nur ein Siebenunddreißigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع', 'present from the moment the assembly started', 'ab dem Moment des Versammlungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع النهاردة خالص', 'did not attend the assembly at all today', 'war überhaupt nicht bei der heutigen Versammlung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر كيك', 'حصة لايف عبر كيك', 'درس مباشر عبر كيك', 'درس لايف على كيك', 'live lesson via kick', 'online lesson via kick', 'Live-Stunde über Kick', 'Online-Stunde über Kick']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة النرويجية', 'حضوري في مقر المدرسة النرويجية', 'face to face at the norwegian school', 'Präsenz in der norwegischen Schule', 'وجاهية في مقر المدرسة الدنماركية', 'حضوري في مقر المدرسة الدنماركية', 'face to face at the danish school', 'Präsenz in der dänischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتعزل من جدول الحصص', 'اتعزل من الجدول', 'was isolated off the schedule', 'aus dem Stundenplan abgesondert worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع مجاني تماما', 'completely free assembly', 'wholly free assembly', 'völlig kostenlose Versammlung', 'gänzlich kostenlose Versammlung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Suzhou tens + astral Hanifi/Adlam/Mro/Tangsa/Pahawh/Nyiakeng/Wancho/NagMundari/segmented/math ones composite numeral kin.
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten hanifi-eleven day', '〸𐴱/12/2026', '2026-12-11'],
  ['suzhou-ten adlam-eleven day', '〸𞥑/12/2026', '2026-12-11'],
  ['suzhou-ten adlam-nineteen day', '〸𞥙/12/2026', '2026-12-19'],
  ['suzhou-twenty adlam-one day', '〹𞥑/12/2026', '2026-12-21'],
  ['suzhou-thirty adlam-one day', '〺𞥑/12/2026', '2026-12-31'],
  ['suzhou-ten mro-eleven day', '〸𖩡/12/2026', '2026-12-11'],
  ['suzhou-ten tangsa-eleven day', '〸𖫁/12/2026', '2026-12-11'],
  ['suzhou-ten pahawh-eleven day', '〸𖭑/12/2026', '2026-12-11'],
  ['suzhou-ten nyiakeng-eleven day', '〸𞅁/12/2026', '2026-12-11'],
  ['suzhou-ten wancho-eleven day', '〸𞋱/12/2026', '2026-12-11'],
  ['suzhou-ten nagmundari-eleven day', '〸𞓱/12/2026', '2026-12-11'],
  ['suzhou-ten segmented-eleven day', '〸🯱/12/2026', '2026-12-11'],
  ['suzhou-ten mathbold-eleven day', '〸𝟏/12/2026', '2026-12-11'],
  ['suzhou-ten mathdouble-eleven day', '〸𝟙/12/2026', '2026-12-11'],
  ['suzhou-ten adlam-twelve month', '21/〸𞥒/2026', '2026-12-21'],
  ['suzhou-ten hanifi-eleven month', '21/〸𐴱/2026', '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO('〺𞥙/12/2026'), '', 'date suzhou-thirty adlam-nine stays invalid');
eq(extractLessonLabelIsoDate('حصة 〺𞥙/12/2026'), '', 'label suzhou-thirty adlam-nine stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل سبعة وتسعين شهر', '2035-01-21', 1.03],
  ['every ninety-seven months', '2035-01-21', 1.03],
  ['alle siebenundneunzig Monate', '2035-01-21', 1.03],
  ['كل ستة وتسعين يوم', '2027-03-27', 31.25],
  ['every ninety-six days', '2027-03-27', 31.25],
  ['alle sechsundneunzig Tage', '2027-03-27', 31.25],
  ['كل اتنين وتلاتين سنة وست شهور', '2059-06-21', 0.26],
  ['every thirty-two years and six months', '2059-06-21', 0.26],
  ['alle zweiunddreißig Jahre und sechs Monate', '2059-06-21', 0.26],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الألغاز الصوتية', 'audio puzzle sales income', 'Einnahmen aus Verkauf von Hörpuzzles'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء المقصات', 'scissors purchase expenses', 'Ausgaben für Scherenkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your teracash number here', 'write your teracash number here', 'add your teracash number please', 'teracash nummer hier eintragen', 'سجل رقم تيرا كاش هنا', 'ضيف رقم تيرا كاش لو سمحت', 'سجل رقم تيراكاش هنا', 'ضيف رقم تيراكاش لو سمحت', 'teracash number goes here', 'type your tera cash number here', 'write your tera cash number here', 'add your tera cash number please', 'tera cash nummer hier eintragen', 'tera cash number goes here', 'type your tera money number here', 'write your tera money number here', 'add your tera money number please', 'tera money nummer hier eintragen', 'سجل رقم تيرا موني هنا', 'ضيف رقم تيرا موني لو سمحت', 'tera money number goes here']) {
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
for (const hw of ['حفظت تمارين الواجب كلها', 'memorized all the homework exercises completely', 'alle Hausaufgabenübungen gänzlich auswendig gelernt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما حفظتش تمارين الواجب', 'have not memorized all the homework exercises completely', 'die Hausaufgabenübungen nicht gänzlich auswendig gelernt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R105/R104 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ المؤتمر كاملا'), 'paid', 'neighbor R105 paid');
eq(normalizeRecordedToken('قبضت مبلغ القمة كاملا'), 'paid', 'neighbor R104 paid');
eq(normalizeRecordedToken('درس لايف عبر بيريسكوب'), 'online', 'neighbor R105 online');
eq(normalizeRecordedToken('درس لايف عبر ديسكورد'), 'online', 'neighbor discord already read');
eq(normalizeRecordedToken('اتسحب من جدول الحصص'), 'cancelled', 'neighbor R105 cancelled');
eq(normalizeRecordedToken('اتوقف من جدول الحصص'), 'cancelled', 'neighbor R104 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل ستة وتسعين شهر'), '2034-12-21', 'neighbor R105 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل خمسة وتسعين شهر'), '2034-11-21', 'neighbor R104 frequency');
eq(normalizeDateToISO('〸᱁/12/2026'), '2026-12-11', 'neighbor R105 suzhou lepcha numerals');
eq(extractLessonLabelIsoDate('حصة 〸᱁/12/2026'), '2026-12-11', 'neighbor R105 suzhou lepcha label');
eq(normalizeDateToISO('〸߁/12/2026'), '2026-12-11', 'neighbor R104 suzhou nko numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your gigacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R105 gigacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your ultracash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R104 ultracash placeholder suppressed');
eq(cardHw('ذاكرت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R105 homework');
eq(cardHw('راجعت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R104 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الاختبارات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R105 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع المسرحيات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R104 finance');

console.log(`review23Round106LessonsMoney: ${n} assertions passed`);
