/** Review23 round108 LESSONS/MONEY.
 * Fresh beyond R107: قبضت مبلغ الحلقة/الدورة كاملا kin
 * variants re-billed (قبضت/استلمت مبلغ الحصة/
 * المحاضرة التدريبية كاملا, collected/received the
 * training session/lecture amount fully/completely,
 * Trainingsstunden-/Trainingsvortragsbetrag
 * vollständig bekommen fresh), لسه فلوس الحصة ما
 * اتأرشفتليش/ما اتصنفتليش خالص kin owing (لسه فلوس
 * الحصة/الدرس ما اتفهرستليش/ما اتبوبتليش خالص,
 * session+lesson money has still not been indexed/
 * sectioned for me at all, Sitzungs-+Stundengeld ist
 * bei mir noch gar nicht indexiert/gegliedert worden
 * fresh), دفع تسعة وتلاتين تمن الحصة بس/paid a
 * thirty-ninth of the lesson price/nur ein
 * Neununddreißigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية المجلس/present from
 * the moment the council started/ab dem Moment des
 * Ratsstarts anwesend present, ما حضرش المجلس
 * النهاردة خالص/did not attend the council at all
 * today/war überhaupt nicht beim heutigen Rat absent,
 * درس لايف عبر لايكي variants (حصة لايف عبر/درس
 * مباشر عبر/درس لايف على لايكي, live/online lesson
 * via likee, Live-/Online-Stunde über Likee) platform
 * (بيجو/Bigo already read — neighbour), وجاهية/حضوري
 * في مقر المدرسة الإستونية/اللاتفية, face to face at
 * the estonian/latvian school, Präsenz in der
 * estnischen/lettischen Schule offline, اتزاح/اتدفع
 * من جدول الحصص cancelled (اتزاح/اتدفع من الجدول/
 * was shifted/pushed off the schedule/aus dem
 * Stundenplan verschoben/gedrängt worden fresh;
 * اتنحى/اتبعد kin already read — neighbour), جلسة
 * مجانية تماما/completely/wholly free session,
 * völlig/gänzlich kostenlose Sitzung exempt (منتدى
 * مجاني تماما and EN/DE conference already read —
 * swapped), uncovered numeral kin: Suzhou tens +
 * Medefaidrin/new-Nd (U+10D40/U+116D0/U+116DA/
 * U+11BF0/U+11DE0/U+16130/U+16D70/U+1CCF0)/OlOnal/
 * OldSogdian/Chorasmian/Parthian/Pahlavi/Psalter/
 * Medefaidrin-alt/OldPersian/Phoenician/Sogdian/
 * OldHungarian/Manichaean/OldItalic/OldSouthArabian/
 * OldNorthArabian/TaiLueTham/Cuneiform ones
 * composites (normalizeDateToISO read right, labels
 * dropped the tens to a wrong day; 〺+medefaidrin-
 * nine thirty-nine out-of-range, 百 hundred, Roman
 * Ⅻ and fraction glyphs stay invalid — Roman/
 * acrophonic non-positional ruled, fraction partial
 * stays partial), كل تسعة وتسعين شهر/تمانية وتسعين
 * يوم/أربعة وتلاتين سنة وست شهور frequencies
 * advancing monthly, finance categories (دخل بيع
 * الأناشيد الصوتية/audio anthem sales income/
 * Einnahmen aus Verkauf von Hörgesängen income,
 * مصاريف شراء المبارد/files purchase expenses/
 * Ausgaben für Feilenkauf expense) signing 0, joined
 * exacash/exa-money placeholders reaching parents
 * (spaced exa cash and إكسا كاش/إكسا موني kin too;
 * petacash kin already read — neighbour), homework
 * أتقنت/أجدت تمارين الواجب كلها/mastered/perfected
 * all the homework exercises completely/alle
 * Hausaufgabenübungen gänzlich gemeistert/
 * perfektioniert + ما أتقنتش/ما أجدتش تمارين الواجب/
 * have not mastered all the homework exercises
 * completely/die Hausaufgabenübungen nicht gänzlich
 * gemeistert.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round108LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الحصة التدريبية كاملا', 'استلمت مبلغ الحصة التدريبية كاملا', 'قبضت مبلغ المحاضرة التدريبية كاملا', 'استلمت مبلغ المحاضرة التدريبية كاملا', 'collected the training session amount fully', 'received the training session amount completely', 'collected the training lecture amount fully', 'received the training lecture amount completely', 'Trainingsstundenbetrag vollständig bekommen', 'Trainingsvortragsbetrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتفهرستليش خالص', 'لسه فلوس الدرس ما اتفهرستليش خالص', 'لسه فلوس الحصة ما اتبوبتليش خالص', 'لسه فلوس الدرس ما اتبوبتليش خالص', 'session money has still not been indexed for me at all', 'lesson money has still not been sectioned for me at all', 'Sitzungsgeld ist bei mir noch gar nicht indexiert worden', 'Stundengeld ist bei mir noch gar nicht gegliedert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تسعة وتلاتين تمن الحصة بس', 'paid a thirty-ninth of the lesson price', 'nur ein Neununddreißigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية المجلس', 'present from the moment the council started', 'ab dem Moment des Ratsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش المجلس النهاردة خالص', 'did not attend the council at all today', 'war überhaupt nicht beim heutigen Rat']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر لايكي', 'حصة لايف عبر لايكي', 'درس مباشر عبر لايكي', 'درس لايف على لايكي', 'live lesson via likee', 'online lesson via likee', 'Live-Stunde über Likee', 'Online-Stunde über Likee']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الإستونية', 'حضوري في مقر المدرسة الإستونية', 'face to face at the estonian school', 'Präsenz in der estnischen Schule', 'وجاهية في مقر المدرسة اللاتفية', 'حضوري في مقر المدرسة اللاتفية', 'face to face at the latvian school', 'Präsenz in der lettischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتزاح من جدول الحصص', 'اتزاح من الجدول', 'was shifted off the schedule', 'aus dem Stundenplan verschoben worden', 'اتدفع من جدول الحصص', 'اتدفع من الجدول', 'was pushed off the schedule', 'aus dem Stundenplan gedrängt worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['جلسة مجانية تماما', 'completely free session', 'wholly free session', 'völlig kostenlose Sitzung', 'gänzlich kostenlose Sitzung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('منتدى مجاني تماما'), 'exempted', 'neighbor منتدى مجاني already read');

// --- 4. Suzhou tens + Medefaidrin/new-Nd/OlOnal/OldSogdian/Chorasmian/Parthian/Pahlavi/Psalter/Medefaidrin-alt/OldPersian/Phoenician/Sogdian/OldHungarian/Manichaean/OldItalic/OldSouthArabian/OldNorthArabian/TaiLueTham/Cuneiform ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten medefaidrin-eleven day', `〸${cp(0x16E81)}/12/2026`, '2026-12-11'],
  ['suzhou-ten nd-10d40-eleven day', `〸${cp(0x10D41)}/12/2026`, '2026-12-11'],
  ['suzhou-ten nd-116d0-eleven day', `〸${cp(0x116D1)}/12/2026`, '2026-12-11'],
  ['suzhou-ten nd-116da-eleven day', `〸${cp(0x116DB)}/12/2026`, '2026-12-11'],
  ['suzhou-ten nd-11bf0-eleven day', `〸${cp(0x11BF1)}/12/2026`, '2026-12-11'],
  ['suzhou-ten nd-11de0-eleven day', `〸${cp(0x11DE1)}/12/2026`, '2026-12-11'],
  ['suzhou-ten nd-16130-eleven day', `〸${cp(0x16131)}/12/2026`, '2026-12-11'],
  ['suzhou-ten nd-16d70-eleven day', `〸${cp(0x16D71)}/12/2026`, '2026-12-11'],
  ['suzhou-ten nd-1ccf0-eleven day', `〸${cp(0x1CCF1)}/12/2026`, '2026-12-11'],
  ['suzhou-ten ol-onal-eleven day', `〸${cp(0x1E5F1)}/12/2026`, '2026-12-11'],
  ['suzhou-ten old-sogdian-eleven day', `〸${cp(0x10F1D)}/12/2026`, '2026-12-11'],
  ['suzhou-ten chorasmian-eleven day', `〸${cp(0x10FC5)}/12/2026`, '2026-12-11'],
  ['suzhou-ten parthian-eleven day', `〸${cp(0x10B58)}/12/2026`, '2026-12-11'],
  ['suzhou-ten pahlavi-eleven day', `〸${cp(0x10B78)}/12/2026`, '2026-12-11'],
  ['suzhou-ten psalter-eleven day', `〸${cp(0x10BA9)}/12/2026`, '2026-12-11'],
  ['suzhou-ten medefaidrin-alt-eleven day', `〸${cp(0x16E94)}/12/2026`, '2026-12-11'],
  ['suzhou-ten old-persian-eleven day', `〸${cp(0x103D1)}/12/2026`, '2026-12-11'],
  ['suzhou-ten phoenician-eleven day', `〸${cp(0x10916)}/12/2026`, '2026-12-11'],
  ['suzhou-ten sogdian-eleven day', `〸${cp(0x10F51)}/12/2026`, '2026-12-11'],
  ['suzhou-ten old-hungarian-eleven day', `〸${cp(0x10CFA)}/12/2026`, '2026-12-11'],
  ['suzhou-ten manichaean-eleven day', `〸${cp(0x10AEB)}/12/2026`, '2026-12-11'],
  ['suzhou-ten old-italic-eleven day', `〸${cp(0x10320)}/12/2026`, '2026-12-11'],
  ['suzhou-ten old-south-arabian-eleven day', `〸${cp(0x10A7D)}/12/2026`, '2026-12-11'],
  ['suzhou-ten old-north-arabian-eleven day', `〸${cp(0x10A9D)}/12/2026`, '2026-12-11'],
  ['suzhou-ten tai-lue-tham-eleven day', `〸${cp(0x19DA)}/12/2026`, '2026-12-11'],
  ['suzhou-ten cuneiform-eleven day', `〸${cp(0x12415)}/12/2026`, '2026-12-11'],
  ['suzhou-twenty medefaidrin-one day', `〹${cp(0x16E81)}/12/2026`, '2026-12-21'],
  ['suzhou-thirty sogdian-one day', `〺${cp(0x10F51)}/12/2026`, '2026-12-31'],
  ['suzhou-ten medefaidrin-twelve month', `21/〸${cp(0x16E82)}/2026`, '2026-12-21'],
  ['suzhou-ten nd-10d40-eleven month', `21/〸${cp(0x10D41)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`〺${cp(0x16E89)}/12/2026`), '', 'date suzhou-thirty medefaidrin-nine stays invalid');
eq(extractLessonLabelIsoDate(`حصة 〺${cp(0x16E89)}/12/2026`), '', 'label suzhou-thirty medefaidrin-nine stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تسعة وتسعين شهر', '2035-03-21', 1.01],
  ['every ninety-nine months', '2035-03-21', 1.01],
  ['alle neunundneunzig Monate', '2035-03-21', 1.01],
  ['كل تمانية وتسعين يوم', '2027-03-29', 30.61],
  ['every ninety-eight days', '2027-03-29', 30.61],
  ['alle achtundneunzig Tage', '2027-03-29', 30.61],
  ['كل أربعة وتلاتين سنة وست شهور', '2061-06-21', 0.24],
  ['every thirty-four years and six months', '2061-06-21', 0.24],
  ['alle vierunddreißig Jahre und sechs Monate', '2061-06-21', 0.24],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الأناشيد الصوتية', 'audio anthem sales income', 'Einnahmen aus Verkauf von Hörgesängen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء المبارد', 'files purchase expenses', 'Ausgaben für Feilenkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your exacash number here', 'write your exacash number here', 'add your exacash number please', 'exacash nummer hier eintragen', 'سجل رقم إكسا كاش هنا', 'ضيف رقم إكسا كاش لو سمحت', 'سجل رقم إكساكاش هنا', 'ضيف رقم إكساكاش لو سمحت', 'exacash number goes here', 'type your exa cash number here', 'write your exa cash number here', 'add your exa cash number please', 'exa cash nummer hier eintragen', 'exa cash number goes here', 'type your exa money number here', 'write your exa money number here', 'add your exa money number please', 'exa money nummer hier eintragen', 'سجل رقم إكسا موني هنا', 'ضيف رقم إكسا موني لو سمحت', 'exa money number goes here']) {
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
for (const hw of ['أتقنت تمارين الواجب كلها', 'أجدت تمارين الواجب كلها', 'mastered all the homework exercises completely', 'perfected all the homework exercises completely', 'alle Hausaufgabenübungen gänzlich gemeistert', 'alle Hausaufgabenübungen gänzlich perfektioniert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش تمارين الواجب', 'ما أجدتش تمارين الواجب', 'have not mastered all the homework exercises completely', 'die Hausaufgabenübungen nicht gänzlich gemeistert']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R107/R106 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الحلقة كاملا'), 'paid', 'neighbor R107 paid');
eq(normalizeRecordedToken('قبضت مبلغ الملتقى كاملا'), 'paid', 'neighbor R106 paid');
eq(normalizeRecordedToken('مجلس مجاني تماما'), 'exempted', 'neighbor R107 exempt');
eq(normalizeRecordedToken('درس لايف عبر بيجو'), 'online', 'neighbor R107 online');
eq(normalizeRecordedToken('درس لايف عبر كيك'), 'online', 'neighbor R106 online');
eq(normalizeRecordedToken('اتنحى من جدول الحصص'), 'cancelled', 'neighbor R107 cancelled');
eq(normalizeRecordedToken('اتعزل من جدول الحصص'), 'cancelled', 'neighbor R106 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تمانية وتسعين شهر'), '2035-02-21', 'neighbor R107 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل سبعة وتسعين شهر'), '2035-01-21', 'neighbor R106 frequency');
eq(normalizeDateToISO('〸𐋡/12/2026'), '2026-12-11', 'neighbor R107 suzhou coptic numerals');
eq(extractLessonLabelIsoDate('حصة 〸𐋡/12/2026'), '2026-12-11', 'neighbor R107 suzhou coptic label');
eq(normalizeDateToISO('〸𞥑/12/2026'), '2026-12-11', 'neighbor R106 suzhou adlam numerals');
eq(extractLessonLabelIsoDate('حصة 〸𞥑/12/2026'), '2026-12-11', 'neighbor R106 suzhou adlam label');
eq(buildPaymentMethodLines({ instaPayId: 'type your petacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R107 petacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your teracash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R106 teracash placeholder suppressed');
eq(cardHw('استوعبت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R107 homework');
eq(cardHw('حفظت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R106 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الحكايات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R107 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الألغاز الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R106 finance');

console.log(`review23Round108LessonsMoney: ${n} assertions passed`);
