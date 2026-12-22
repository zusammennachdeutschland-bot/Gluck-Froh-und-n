/** Review23 round103 LESSONS/MONEY.
 * Fresh beyond R102: قبضت مبلغ الندوة كاملا kin
 * variants re-billed (قبضت/استلمت مبلغ الورشة
 * كاملا, collected the workshop amount fully,
 * received the workshop amount fully+completely,
 * Workshopbetrag vollständig bekommen fresh),
 * لسه فلوس الحصة ما بانتليش خالص kin owing
 * (لسه فلوس الحصة/الدرس ما اتسجلتليش خالص/
 * session+lesson money has still not been
 * recorded for me at all/Sitzungs-+Stundengeld
 * ist bei mir noch gar nicht verbucht worden
 * fresh), دفع أربعة وتلاتين تمن الحصة بس/paid
 * a thirty-fourth of the lesson price/nur ein
 * Vierunddreißigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية القمة/present from
 * the moment the summit started/ab dem Moment
 * des Gipfelstarts anwesend present, ما حضرش
 * القمة النهاردة خالص/did not attend the summit
 * at all today/war überhaupt nicht im heutigen
 * Gipfel absent, درس لايف عبر سلاك variants
 * (حصة لايف عبر/درس مباشر عبر/درس لايف على سلاك,
 * live/online lesson via slack, Live-/Online-
 * Stunde über Slack) platform (بيج بلو باتن/
 * BigBlueButton already read — neighbour),
 * وجاهية/حضوري في مقر المدرسة الأسترالية/face
 * to face at the australian school/Präsenz in
 * der australischen Schule offline, اتكنسل من
 * جدول الحصص cancelled (اتكنسل من الجدول/was
 * cancelled off the schedule/aus dem Stundenplan
 * gecancelt worden fresh; اترفع/was lifted kin
 * already read — neighbours), قمة مجانية تماما/
 * completely/wholly free summit/völlig/gänzlich
 * kostenloser Gipfel exempt, uncovered numeral
 * kin: Suzhou tens + Gurmukhi/Gujarati/Oriya/
 * Tamil/Telugu/Kannada/Malayalam/Lao/Tibetan/
 * Myanmar/Khmer/Mongolian/subscript/
 * parenthesized ones composites 〸੧/〸੯/〹੧/〹੯/
 * 〺੧/〸૧/〸୧/〸௧/〸౧/〸೧/〸൧/〸໑/〸༡/〸၁/〸១/〸᠑/
 * 〸₁/〸⑴ + 〸੨/〸૧ month (dates read right,
 * labels dropped to a wrong day / empty month;
 * 〺੯ thirty-nine out-of-range, 百 hundred,
 * Roman Ⅻ and fraction glyphs stay invalid —
 * Roman/acrophonic non-positional ruled,
 * fraction partial stays partial), كل أربعة
 * وتسعين شهر/تلاتة وتسعين يوم/تسعة وعشرين سنة
 * وست شهور frequencies advancing monthly,
 * finance categories (دخل بيع الروايات الصوتية/
 * audio novel sales income/Einnahmen aus Verkauf
 * von Audioromanen income, مصاريف شراء الكماشات/
 * pliers purchase expenses/Ausgaben für
 * Zangenkauf expense) signing 0, joined
 * megacash/mega money placeholders reaching
 * parents (spaced mega cash and ميجاكاش kin
 * too; hypercash kin already read — neighbour),
 * homework تدربت على تمارين الواجب كلها/trained
 * on all the homework exercises completely/alle
 * Hausaufgabenübungen gänzlich trainiert + ما
 * تدربتش على تمارين الواجب/have not trained on
 * all the homework exercises completely/die
 * Hausaufgabenübungen nicht gänzlich trainiert.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round103LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الورشة كاملا', 'استلمت مبلغ الورشة كاملا', 'collected the workshop amount fully', 'received the workshop amount fully', 'received the workshop amount completely', 'Workshopbetrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتسجلتليش خالص', 'لسه فلوس الدرس ما اتسجلتليش خالص', 'session money has still not been recorded for me at all', 'lesson money has still not been recorded for me at all', 'Sitzungsgeld ist bei mir noch gar nicht verbucht worden', 'Stundengeld ist bei mir noch gar nicht verbucht worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع أربعة وتلاتين تمن الحصة بس', 'paid a thirty-fourth of the lesson price', 'nur ein Vierunddreißigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية القمة', 'present from the moment the summit started', 'ab dem Moment des Gipfelstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش القمة النهاردة خالص', 'did not attend the summit at all today', 'war überhaupt nicht im heutigen Gipfel']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر سلاك', 'حصة لايف عبر سلاك', 'درس مباشر عبر سلاك', 'درس لايف على سلاك', 'live lesson via slack', 'online lesson via slack', 'Live-Stunde über Slack', 'Online-Stunde über Slack']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الأسترالية', 'حضوري في مقر المدرسة الأسترالية', 'face to face at the australian school', 'Präsenz in der australischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتكنسل من جدول الحصص', 'اتكنسل من الجدول', 'was cancelled off the schedule', 'aus dem Stundenplan gecancelt worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['قمة مجانية تماما', 'completely free summit', 'wholly free summit', 'völlig kostenloser Gipfel', 'gänzlich kostenloser Gipfel']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Suzhou tens + Indic/Thai/enclosed ones composite numeral kin.
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten gurmukhi-eleven day', '〸੧/12/2026', '2026-12-11'],
  ['suzhou-ten gurmukhi-nineteen day', '〸੯/12/2026', '2026-12-19'],
  ['suzhou-twenty gurmukhi-one day', '〹੧/12/2026', '2026-12-21'],
  ['suzhou-twenty gurmukhi-nine day', '〹੯/12/2026', '2026-12-29'],
  ['suzhou-thirty gurmukhi-one day', '〺੧/12/2026', '2026-12-31'],
  ['suzhou-ten gujarati-eleven day', '〸૧/12/2026', '2026-12-11'],
  ['suzhou-ten oriya-eleven day', '〸୧/12/2026', '2026-12-11'],
  ['suzhou-ten tamil-eleven day', '〸௧/12/2026', '2026-12-11'],
  ['suzhou-ten telugu-eleven day', '〸౧/12/2026', '2026-12-11'],
  ['suzhou-ten kannada-eleven day', '〸೧/12/2026', '2026-12-11'],
  ['suzhou-ten malayalam-eleven day', '〸൧/12/2026', '2026-12-11'],
  ['suzhou-ten lao-eleven day', '〸໑/12/2026', '2026-12-11'],
  ['suzhou-ten tibetan-eleven day', '〸༡/12/2026', '2026-12-11'],
  ['suzhou-ten myanmar-eleven day', '〸၁/12/2026', '2026-12-11'],
  ['suzhou-ten khmer-eleven day', '〸១/12/2026', '2026-12-11'],
  ['suzhou-ten mongolian-eleven day', '〸᠑/12/2026', '2026-12-11'],
  ['suzhou-ten subscript-eleven day', '〸₁/12/2026', '2026-12-11'],
  ['suzhou-ten parenthesized-eleven day', '〸⑴/12/2026', '2026-12-11'],
  ['suzhou-ten gurmukhi-twelve month', '21/〸੨/2026', '2026-12-21'],
  ['suzhou-ten gujarati-eleven month', '21/〸૧/2026', '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO('〺੯/12/2026'), '', 'date suzhou-thirty gurmukhi-nine stays invalid');
eq(extractLessonLabelIsoDate('حصة 〺੯/12/2026'), '', 'label suzhou-thirty gurmukhi-nine stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل أربعة وتسعين شهر', '2034-10-21', 1.06],
  ['every ninety-four months', '2034-10-21', 1.06],
  ['alle vierundneunzig Monate', '2034-10-21', 1.06],
  ['كل تلاتة وتسعين يوم', '2027-03-24', 32.26],
  ['every ninety-three days', '2027-03-24', 32.26],
  ['alle dreiundneunzig Tage', '2027-03-24', 32.26],
  ['كل تسعة وعشرين سنة وست شهور', '2056-06-21', 0.28],
  ['every twenty-nine years and six months', '2056-06-21', 0.28],
  ['alle neunundzwanzig Jahre und sechs Monate', '2056-06-21', 0.28],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الروايات الصوتية', 'audio novel sales income', 'Einnahmen aus Verkauf von Audioromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء الكماشات', 'pliers purchase expenses', 'Ausgaben für Zangenkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your megacash number here', 'write your megacash number here', 'add your megacash number please', 'megacash nummer hier eintragen', 'سجل رقم ميجا كاش هنا', 'ضيف رقم ميجا كاش لو سمحت', 'سجل رقم ميجاكاش هنا', 'ضيف رقم ميجاكاش لو سمحت', 'megacash number goes here', 'type your mega cash number here', 'write your mega cash number here', 'add your mega cash number please', 'mega cash nummer hier eintragen', 'mega cash number goes here', 'type your mega money number here', 'write your mega money number here', 'add your mega money number please', 'mega money nummer hier eintragen', 'سجل رقم ميجا موني هنا', 'ضيف رقم ميجا موني لو سمحت', 'mega money number goes here']) {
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
for (const hw of ['تدربت على تمارين الواجب كلها', 'trained on all the homework exercises completely', 'alle Hausaufgabenübungen gänzlich trainiert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما تدربتش على تمارين الواجب', 'have not trained on all the homework exercises completely', 'die Hausaufgabenübungen nicht gänzlich trainiert']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R102/R101 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الندوة كاملا'), 'paid', 'neighbor R102 paid');
eq(normalizeRecordedToken('قبضت مبلغ المحاضرة كاملا'), 'paid', 'neighbor R101 paid');
eq(normalizeRecordedToken('درس لايف عبر بيج بلو باتن'), 'online', 'neighbor R102 online');
eq(normalizeRecordedToken('درس لايف عبر جيتسي'), 'online', 'neighbor R101 online');
eq(normalizeRecordedToken('اترفع من جدول الحصص'), 'cancelled', 'neighbor R102 cancelled');
eq(normalizeRecordedToken('انسحب من جدول الحصص'), 'cancelled', 'neighbor R101 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تلاتة وتسعين شهر'), '2034-09-21', 'neighbor R102 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل اتنين وتسعين شهر'), '2034-08-21', 'neighbor R101 frequency');
eq(normalizeDateToISO('〸१/12/2026'), '2026-12-11', 'neighbor R102 suzhou devanagari numerals');
eq(extractLessonLabelIsoDate('حصة 〸१/12/2026'), '2026-12-11', 'neighbor R102 suzhou devanagari label');
eq(normalizeDateToISO('〸一/12/2026'), '2026-12-11', 'neighbor R101 suzhou cjk numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your hypercash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R102 hypercash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your turbocash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R101 turbocash placeholder suppressed');
eq(cardHw('مارست تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R102 homework');
eq(cardHw('طبقت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R101 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع القصص الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R102 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الألعاب الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R101 finance');

console.log(`review23Round103LessonsMoney: ${n} assertions passed`);
