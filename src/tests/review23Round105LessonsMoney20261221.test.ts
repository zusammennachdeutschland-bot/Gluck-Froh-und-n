/** Review23 round105 LESSONS/MONEY.
 * Fresh beyond R104: قبضت مبلغ القمة كاملا kin
 * variants re-billed (قبضت/استلمت مبلغ المؤتمر
 * كاملا, collected the conference amount fully,
 * received the conference amount fully+completely,
 * Konferenzbetrag vollständig bekommen fresh),
 * لسه فلوس الحصة ما اتقيدتليش خالص kin owing
 * (لسه فلوس الحصة/الدرس ما اتحسبتليش خالص/
 * session+lesson money has still not been
 * counted for me at all/Sitzungs-+Stundengeld
 * ist bei mir noch gar nicht gezählt worden
 * fresh), دفع ستة وتلاتين تمن الحصة بس/paid
 * a thirty-sixth of the lesson price/nur ein
 * Sechsunddreißigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية اللقاء/present
 * from the moment the rendezvous started/ab dem
 * Moment des Treffensstarts anwesend present,
 * ما حضرش اللقاء النهاردة خالص/did not attend
 * the rendezvous at all today/war überhaupt
 * nicht bei der heutigen Zusammenkunft absent,
 * درس لايف عبر بيريسكوب variants (حصة لايف
 * عبر/درس مباشر عبر/درس لايف على بيريسكوب,
 * live/online lesson via periscope, Live-/Online-
 * Stunde über Periscope) platform (ويرباي/Whereby
 * already read — neighbour), وجاهية/حضوري في مقر
 * المدرسة السويدية/face to face at the swedish
 * school/Präsenz in der schwedischen Schule
 * offline, اتسحب من جدول الحصص cancelled
 * (اتسحب من الجدول/was withdrawn off the
 * schedule/aus dem Stundenplan herausgezogen
 * worden fresh; اتوقف/was stopped kin already
 * read — neighbours), لقاء مجاني تماما/completely/
 * wholly free gathering/völlig/gänzlich kostenloses
 * Treffen exempt, uncovered numeral kin: Suzhou
 * tens + Lepcha/Ol Chiki/Meetei/New Tai Lue/
 * Tai Tham hora+tham/dingbat-negative(-sans)/
 * Myanmar Tai Laing/Cham ones composites
 * 〸᱁/〸᱉/〹᱁/〺᱁/〸᱑/〸꯱/〸᧑/〸᪁/〸᪑/〸❶/〸➊/〸꧱/〸꩑
 * + 〸᱂/〸᱑ month (dates read right, labels
 * dropped to a wrong day; 〺᱉ thirty-nine
 * out-of-range, 百 hundred, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/
 * acrophonic non-positional ruled, fraction
 * partial stays partial; Buginese/Rejang/
 * Batak/Buhid/Hanunoo/Tagbanwa have no digit
 * chars at all — letters, not numerals, ruled
 * out, not fixed), كل ستة وتسعين شهر/خمسة
 * وتسعين يوم/واحد وتلاتين سنة وست شهور
 * frequencies advancing monthly, finance
 * categories (دخل بيع الاختبارات الصوتية/audio
 * test sales income/Einnahmen aus Verkauf von
 * Hörtests income, مصاريف شراء المثاقب/drill
 * purchase expenses/Ausgaben für Bohrerkauf
 * expense) signing 0, joined gigacash/giga
 * money placeholders reaching parents (spaced
 * giga cash and جيجاكاش kin too; ultracash kin
 * already read — neighbour), homework ذاكرت
 * تمارين الواجب كلها/studied all the homework
 * exercises completely/alle Hausaufgabenübungen
 * gänzlich gelernt + ما ذاكرتش تمارين الواجب/
 * have not studied all the homework exercises
 * completely/die Hausaufgabenübungen nicht
 * gänzlich gelernt.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round105LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ المؤتمر كاملا', 'استلمت مبلغ المؤتمر كاملا', 'collected the conference amount fully', 'received the conference amount fully', 'received the conference amount completely', 'Konferenzbetrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتحسبتليش خالص', 'لسه فلوس الدرس ما اتحسبتليش خالص', 'session money has still not been counted for me at all', 'lesson money has still not been counted for me at all', 'Sitzungsgeld ist bei mir noch gar nicht gezählt worden', 'Stundengeld ist bei mir noch gar nicht gezählt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع ستة وتلاتين تمن الحصة بس', 'paid a thirty-sixth of the lesson price', 'nur ein Sechsunddreißigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية اللقاء', 'present from the moment the rendezvous started', 'ab dem Moment des Treffensstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش اللقاء النهاردة خالص', 'did not attend the rendezvous at all today', 'war überhaupt nicht bei der heutigen Zusammenkunft']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر بيريسكوب', 'حصة لايف عبر بيريسكوب', 'درس مباشر عبر بيريسكوب', 'درس لايف على بيريسكوب', 'live lesson via periscope', 'online lesson via periscope', 'Live-Stunde über Periscope', 'Online-Stunde über Periscope']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة السويدية', 'حضوري في مقر المدرسة السويدية', 'face to face at the swedish school', 'Präsenz in der schwedischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتسحب من جدول الحصص', 'اتسحب من الجدول', 'was withdrawn off the schedule', 'aus dem Stundenplan herausgezogen worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['لقاء مجاني تماما', 'completely free gathering', 'wholly free gathering', 'völlig kostenloses Treffen', 'gänzlich kostenloses Treffen']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Suzhou tens + Lepcha/OlChiki/Meetei/TaiLue/TaiTham/dingbat-neg/TaiLaing/Cham ones composite numeral kin.
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten lepcha-eleven day', '〸᱁/12/2026', '2026-12-11'],
  ['suzhou-ten lepcha-nineteen day', '〸᱉/12/2026', '2026-12-19'],
  ['suzhou-twenty lepcha-one day', '〹᱁/12/2026', '2026-12-21'],
  ['suzhou-thirty lepcha-one day', '〺᱁/12/2026', '2026-12-31'],
  ['suzhou-ten olchiki-eleven day', '〸᱑/12/2026', '2026-12-11'],
  ['suzhou-ten meetei-eleven day', '〸꯱/12/2026', '2026-12-11'],
  ['suzhou-ten newtailue-eleven day', '〸᧑/12/2026', '2026-12-11'],
  ['suzhou-ten taitham-hora-eleven day', '〸᪁/12/2026', '2026-12-11'],
  ['suzhou-ten taitham-tham-eleven day', '〸᪑/12/2026', '2026-12-11'],
  ['suzhou-ten dingbatneg-eleven day', '〸❶/12/2026', '2026-12-11'],
  ['suzhou-ten dingbatnegsans-eleven day', '〸➊/12/2026', '2026-12-11'],
  ['suzhou-ten tailaing-eleven day', '〸꧱/12/2026', '2026-12-11'],
  ['suzhou-ten cham-eleven day', '〸꩑/12/2026', '2026-12-11'],
  ['suzhou-ten lepcha-twelve month', '21/〸᱂/2026', '2026-12-21'],
  ['suzhou-ten olchiki-eleven month', '21/〸᱑/2026', '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO('〺᱉/12/2026'), '', 'date suzhou-thirty lepcha-nine stays invalid');
eq(extractLessonLabelIsoDate('حصة 〺᱉/12/2026'), '', 'label suzhou-thirty lepcha-nine stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل ستة وتسعين شهر', '2034-12-21', 1.04],
  ['every ninety-six months', '2034-12-21', 1.04],
  ['alle sechsundneunzig Monate', '2034-12-21', 1.04],
  ['كل خمسة وتسعين يوم', '2027-03-26', 31.58],
  ['every ninety-five days', '2027-03-26', 31.58],
  ['alle fünfundneunzig Tage', '2027-03-26', 31.58],
  ['كل واحد وتلاتين سنة وست شهور', '2058-06-21', 0.26],
  ['every thirty-one years and six months', '2058-06-21', 0.26],
  ['alle einunddreißig Jahre und sechs Monate', '2058-06-21', 0.26],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الاختبارات الصوتية', 'audio test sales income', 'Einnahmen aus Verkauf von Hörtests'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء المثاقب', 'drill purchase expenses', 'Ausgaben für Bohrerkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your gigacash number here', 'write your gigacash number here', 'add your gigacash number please', 'gigacash nummer hier eintragen', 'سجل رقم جيجا كاش هنا', 'ضيف رقم جيجا كاش لو سمحت', 'سجل رقم جيجاكاش هنا', 'ضيف رقم جيجاكاش لو سمحت', 'gigacash number goes here', 'type your giga cash number here', 'write your giga cash number here', 'add your giga cash number please', 'giga cash nummer hier eintragen', 'giga cash number goes here', 'type your giga money number here', 'write your giga money number here', 'add your giga money number please', 'giga money nummer hier eintragen', 'سجل رقم جيجا موني هنا', 'ضيف رقم جيجا موني لو سمحت', 'giga money number goes here']) {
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
for (const hw of ['ذاكرت تمارين الواجب كلها', 'studied all the homework exercises completely', 'alle Hausaufgabenübungen gänzlich gelernt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما ذاكرتش تمارين الواجب', 'have not studied all the homework exercises completely', 'die Hausaufgabenübungen nicht gänzlich gelernt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R104/R103 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ القمة كاملا'), 'paid', 'neighbor R104 paid');
eq(normalizeRecordedToken('قبضت مبلغ الورشة كاملا'), 'paid', 'neighbor R103 paid');
eq(normalizeRecordedToken('درس لايف عبر ويرباي'), 'online', 'neighbor R104 online');
eq(normalizeRecordedToken('درس لايف عبر سلاك'), 'online', 'neighbor R103 online');
eq(normalizeRecordedToken('اتوقف من جدول الحصص'), 'cancelled', 'neighbor R104 cancelled');
eq(normalizeRecordedToken('اتكنسل من جدول الحصص'), 'cancelled', 'neighbor R103 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل خمسة وتسعين شهر'), '2034-11-21', 'neighbor R104 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل أربعة وتسعين شهر'), '2034-10-21', 'neighbor R103 frequency');
eq(normalizeDateToISO('〸߁/12/2026'), '2026-12-11', 'neighbor R104 suzhou nko numerals');
eq(extractLessonLabelIsoDate('حصة 〸߁/12/2026'), '2026-12-11', 'neighbor R104 suzhou nko label');
eq(normalizeDateToISO('〸੧/12/2026'), '2026-12-11', 'neighbor R103 suzhou gurmukhi numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your ultracash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R104 ultracash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your megacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R103 megacash placeholder suppressed');
eq(cardHw('راجعت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R104 homework');
eq(cardHw('تدربت على تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R103 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع المسرحيات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R104 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الروايات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R103 finance');

console.log(`review23Round105LessonsMoney: ${n} assertions passed`);
