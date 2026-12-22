/** Review23 round137 LESSONS/MONEY.
 * Fresh beyond R136 (checklist R135+R136 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التواصلي بالكامل kin (collected/received the
 * communicative gathering/meeting amount in full,
 * Kommunikationstreffenbeitrag/
 * Kommunikationsbegegnungsbeitrag komplett bekommen
 * fresh; الترابطي already read — neighbour), لسه فلوس
 * الحصة ما اتلعلعتليش/ما اتبرقشتليش خالص kin owing
 * (اتبهجت/اتسرجت already read — neighbours swapped;
 * session/lesson money has still not fulgurated/
 * resplended forth for me at all, Sitzungsgeld/
 * Stundengeld noch gar nicht hervorgeprangt/
 * hervorgeflickert worden fresh; coruscated/effulged
 * forth + hervorgegleißt/hervorgeschienen already read
 * — swapped), دفع تمانية وستين تمن الحصة بس/paid a
 * sixty-eighth of the lesson price/nur ein
 * Achtundsechzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية التجمع/اللقاء التواصلي +
 * حضر بداية التجمع التواصلي/present from the moment
 * the communicative gathering/meeting started/ab dem
 * Moment des Kommunikationstreffenstarts/
 * Kommunikationsbegegnungsstarts anwesend present, ما
 * حضرش التجمع/اللقاء التواصلي النهاردة خالص + ما
 * حضرش التجمع التواصلي خالص/did not attend the
 * communicative gathering/meeting at all today/war
 * überhaupt nicht bei dem heutigen
 * Kommunikationstreffen/bei der heutigen
 * Kommunikationsbegegnung absent, درس لايف عبر نيمو/
 * تطبيق نيمو variants (حصة لايف عبر/درس مباشر عبر/درس
 * لايف على, live/online lesson via nimo/nimo app,
 * Live-/Online-Stunde über Nimo/Nimo App) platform
 * (يوناو/هاكونا/لايكي app already read — neighbours,
 * swapped), وجاهية/حضوري في مقر المدرسة البليزية/
 * الهندوراسية, face to face at the belizean/honduran
 * school, Präsenz in der belizischen/honduranischen
 * Schule offline (الكيتية/النيفيسية already read —
 * neighbour), اتجمد/اتعطل من جدول الحصص cancelled
 * (اتجمد/اتعطل من الجدول/was frozen/suspended off the
 * schedule/aus dem Stundenplan eingefroren/ausgesetzt
 * worden fresh; اتوارى/اتخبى + hidden/concealed already
 * read — swapped; براية الأقلام expense already read
 * R133 — swapped for دبابيس الورق), تجمع/لقاء تواصلي
 * مجاني بالكامل, completely/wholly free communicative
 * gathering/meeting, völlig kostenloses
 * Kommunikationstreffen/gänzlich kostenlose
 * Kommunikationsbegegnung exempt (تجمع/لقاء ترابطي
 * مجاني بالكامل already read — neighbour), uncovered
 * numeral kin: Nabataean tens (U+108AD/108AE = 10/20)
 * + ones (U+108A7-108AC = 1/2/3/3/4/5, duplicate
 * three) composites (date dropped the tens to
 * 01/03/05, label read ''; standalone Nabataean
 * tens/ones already read — neighbour, Aramaic/Hatran
 * tens+ones already read), Greek acrophonic one, Roman
 * Ⅻ and fraction glyphs stay invalid — Roman/
 * acrophonic non-positional ruled, fraction partial
 * stays partial), كل مائة وتمانية وعشرين شهر/مائة
 * وسبعة وعشرين يوم/تلاتة وستين سنة وست شهور
 * frequencies advancing monthly (كل مائة وسبعة وعشرين
 * شهر already read — neighbour), finance categories
 * (عوائد بيع روايات المنارة/lighthouse novel sales
 * revenue/Einnahmen aus Verkauf von
 * Leuchtturmromanen income, تكاليف شراء دبابيس
 * الورق/paper pin(s) purchase costs/Ausgaben für
 * Heftzweckenanschaffung/Reißzweckenanschaffung
 * expense) signing 0 (عوائد بيع روايات الميناء +
 * تكاليف شراء صمغ الأقلام already read — swapped),
 * joined pentacosacash/pentacosa-money placeholders
 * reaching parents (spaced pentacosa cash and
 * بينتاكوسا كاش/بينتاكوسا موني kin too; tetracosacash
 * kin already read — neighbour), homework أتقنت كلام/
 * أحسنت حوار تمارين الواجب كلها/mastered speech/
 * perfected dialogue all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * geflickert/erglänzt + ما أتقنتش كلام/ما أحسنتش حوار
 * تمارين الواجب/have not mastered speech all the
 * homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich geflickert (أتقنت
 * ترجمة/mastered translation/geschienen/geflittert
 * already read — swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round137LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التواصلي بالكامل', 'استلمت مبلغ التجمع التواصلي بالكامل', 'قبضت مبلغ اللقاء التواصلي بالكامل', 'استلمت مبلغ اللقاء التواصلي بالكامل', 'collected the communicative gathering amount in full', 'received the communicative gathering amount in full', 'collected the communicative meeting amount in full', 'received the communicative meeting amount in full', 'Kommunikationstreffenbeitrag komplett bekommen', 'Kommunikationsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتلعلعتليش خالص', 'لسه فلوس الدرس ما اتلعلعتليش خالص', 'لسه فلوس الحصة ما اتبرقشتليش خالص', 'لسه فلوس الدرس ما اتبرقشتليش خالص', 'session money has still not fulgurated forth for me at all', 'lesson money has still not fulgurated forth for me at all', 'session money has still not resplended forth for me at all', 'lesson money has still not resplended forth for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeprangt worden', 'Stundengeld ist bei mir noch gar nicht hervorgeprangt worden', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeflickert worden', 'Stundengeld ist bei mir noch gar nicht hervorgeflickert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تمانية وستين تمن الحصة بس', 'دفع تمانيه وستين تمن الحصة بس', 'paid a sixty-eighth of the lesson price', 'nur ein Achtundsechzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التواصلي', 'حضر من لحظة بداية اللقاء التواصلي', 'حضر بداية التجمع التواصلي', 'present from the moment the communicative gathering started', 'present from the moment the communicative meeting started', 'ab dem Moment des Kommunikationstreffenstarts anwesend', 'ab dem Moment des Kommunikationsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التواصلي النهاردة خالص', 'ما حضرش اللقاء التواصلي النهاردة خالص', 'ما حضرش التجمع التواصلي خالص', 'did not attend the communicative gathering at all today', 'did not attend the communicative meeting at all today', 'war überhaupt nicht bei dem heutigen Kommunikationstreffen', 'war überhaupt nicht bei der heutigen Kommunikationsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر نيمو', 'حصة لايف عبر نيمو', 'درس مباشر عبر نيمو', 'درس لايف على نيمو', 'live lesson via nimo', 'online lesson via nimo app', 'Live-Stunde über Nimo', 'Online-Stunde über Nimo App', 'درس لايف عبر تطبيق نيمو', 'حصة لايف عبر تطبيق نيمو', 'درس مباشر عبر تطبيق نيمو', 'درس لايف على تطبيق نيمو', 'live lesson via the nimo app', 'online lesson via the nimo app', 'Live-Stunde über die Nimo App', 'Online-Stunde über die Nimo App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة البليزية', 'حضوري في مقر المدرسة البليزية', 'face to face at the belizean school', 'Präsenz in der belizischen Schule', 'وجاهية في مقر المدرسة الهندوراسية', 'حضوري في مقر المدرسة الهندوراسية', 'face to face at the honduran school', 'Präsenz in der honduranischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتجمد من جدول الحصص', 'اتجمد من الجدول', 'was frozen off the schedule', 'aus dem Stundenplan eingefroren worden', 'was suspended off the schedule', 'aus dem Stundenplan ausgesetzt worden', 'اتعطل من جدول الحصص', 'اتعطل من الجدول']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تواصلي مجاني بالكامل', 'لقاء تواصلي مجاني بالكامل', 'completely free communicative gathering', 'wholly free communicative meeting', 'completely free communicative meeting', 'wholly free communicative gathering', 'völlig kostenloses Kommunikationstreffen', 'gänzlich kostenlose Kommunikationsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع ترابطي مجاني بالكامل'), 'exempted', 'neighbor تجمع ترابطي مجاني بالكامل already read');
eq(normalizeRecordedToken('درس لايف عبر يوناو'), 'online', 'neighbor يوناو already read (swapped)');
eq(normalizeRecordedToken('اتوارى من جدول الحصص'), 'cancelled', 'neighbor اتوارى already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتبهجتليش خالص'), 'not_paid', 'neighbor اتبهجت already read (swapped)');

// --- 4. Nabataean tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NTEN = (d: number) => cp(d === 10 ? 0x108AD : 0x108AE); // Nabataean 10/20
const NONE = (d: number) => cp({ 1: 0x108A7, 2: 0x108A8, 3: 0x108A9, 4: 0x108AB, 5: 0x108AC }[d]!); // Nabataean ones 1-5
const NUM_CASES: Array<[string, string, string]> = [
  ['nabataean-ten one day', `${NTEN(10)}${NONE(1)}/12/2026`, '2026-12-11'],
  ['nabataean-ten three day', `${NTEN(10)}${NONE(3)}/12/2026`, '2026-12-13'],
  ['nabataean-ten five day', `${NTEN(10)}${NONE(5)}/12/2026`, '2026-12-15'],
  ['nabataean-twenty one day', `${NTEN(20)}${NONE(1)}/12/2026`, '2026-12-21'],
  ['nabataean-twenty three day', `${NTEN(20)}${NONE(3)}/12/2026`, '2026-12-23'],
  ['nabataean-twenty five day', `${NTEN(20)}${NONE(5)}/12/2026`, '2026-12-25'],
  ['nabataean-ten dup-three day', `${NTEN(10)}${cp(0x108AA)}/12/2026`, '2026-12-13'],
  ['nabataean-twenty four day', `${NTEN(20)}${NONE(4)}/12/2026`, '2026-12-24'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${NTEN(10)}/12/2026`), '2026-12-10', 'neighbor nabataean standalone ten already read');
eq(normalizeDateToISO(`${NONE(5)}/12/2026`), '2026-12-05', 'neighbor nabataean standalone five already read');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وتمانية وعشرين شهر', '2037-08-21', 0.78],
  ['كل مائة وتمانيه وعشرين شهر', '2037-08-21', 0.78],
  ['every one hundred twenty-eight months', '2037-08-21', 0.78],
  ['alle einhundertachtundzwanzig Monate', '2037-08-21', 0.78],
  ['كل مائة وسبعة وعشرين يوم', '2027-04-27', 23.62],
  ['كل مائة وسبعه وعشرين يوم', '2027-04-27', 23.62],
  ['every one hundred twenty-seven days', '2027-04-27', 23.62],
  ['alle einhundertsiebenundzwanzig Tage', '2027-04-27', 23.62],
  ['كل تلاتة وستين سنة وست شهور', '2090-06-21', 0.13],
  ['كل تلاته وستين سنه وست شهور', '2090-06-21', 0.13],
  ['every sixty-three years and six months', '2090-06-21', 0.13],
  ['alle dreiundsechzig Jahre und sechs Monate', '2090-06-21', 0.13],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات المنارة', 'lighthouse novel sales revenue', 'Einnahmen aus Verkauf von Leuchtturmromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء دبابيس الورق', 'paper pin purchase costs', 'paper pins purchase costs', 'Ausgaben für Heftzweckenanschaffung', 'Ausgaben für Reißzweckenanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الميناء', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات الميناء already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء صمغ الأقلام', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor صمغ already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء برايات الأقلام', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor برايات already signed R133 (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your pentacosacash number here', 'write your pentacosacash number here', 'add your pentacosacash number please', 'pentacosacash nummer hier eintragen', 'سجل رقم بينتاكوسا كاش هنا', 'ضيف رقم بينتاكوسا كاش لو سمحت', 'سجل رقم بينتاكوساكاش هنا', 'ضيف رقم بينتاكوساكاش لو سمحت', 'pentacosacash number goes here', 'type your pentacosa cash number here', 'write your pentacosa cash number here', 'add your pentacosa cash number please', 'pentacosa cash nummer hier eintragen', 'pentacosa cash number goes here', 'type your pentacosa money number here', 'write your pentacosa money number here', 'add your pentacosa money number please', 'pentacosa money nummer hier eintragen', 'سجل رقم بينتاكوسا موني هنا', 'ضيف رقم بينتاكوسا موني لو سمحت', 'pentacosa money number goes here']) {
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
for (const hw of ['أتقنت كلام تمارين الواجب كلها', 'أحسنت كلام تمارين الواجب كلها', 'أتقنت حوار تمارين الواجب كلها', 'أحسنت حوار تمارين الواجب كلها', 'mastered speech all the homework exercises completely', 'perfected dialogue all the homework exercises completely', 'mastered dialogue all the homework exercises completely', 'perfected speech all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geflickert', 'in allen Hausaufgabenübungen gänzlich erglänzt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش كلام تمارين الواجب', 'ما أحسنتش كلام تمارين الواجب', 'ما أتقنتش حوار تمارين الواجب', 'ما أحسنتش حوار تمارين الواجب', 'have not mastered speech all the homework exercises completely', 'have not mastered dialogue all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geflickert', 'nicht in allen Hausaufgabenübungen gänzlich erglänzt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R136/R135 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع الترابطي بالكامل'), 'paid', 'neighbor R136 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التبادلي بالكامل'), 'paid', 'neighbor R135 paid');
eq(normalizeRecordedToken('تجمع ترابطي مجاني بالكامل'), 'exempted', 'neighbor R136 exempt');
eq(normalizeRecordedToken('تجمع تبادلي مجاني بالكامل'), 'exempted', 'neighbor R135 exempt');
eq(normalizeRecordedToken('درس لايف عبر يوناو'), 'online', 'neighbor R136 online');
eq(normalizeRecordedToken('درس لايف عبر لايف مي'), 'online', 'neighbor R135 online');
eq(normalizeRecordedToken('اتوارى من جدول الحصص'), 'cancelled', 'neighbor R136 cancelled');
eq(normalizeRecordedToken('اتفادى من جدول الحصص'), 'cancelled', 'neighbor R135 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وسبعة وعشرين شهر'), '2037-07-21', 'neighbor R136 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وستة وعشرين شهر'), '2037-06-21', 'neighbor R135 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x1085B)}${cp2(0x1085A)}/12/2026`), '2026-12-13', 'neighbor R136 aramaic numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x1085B)}${cp2(0x1085A)}/12/2026`), '2026-12-13', 'neighbor R136 aramaic label');
eq(normalizeDateToISO(`${cp2(0x1087E)}${cp2(0x1087B)}/12/2026`), '2026-12-13', 'neighbor R135 palmyrene numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x1087E)}${cp2(0x1087B)}/12/2026`), '2026-12-13', 'neighbor R135 palmyrene label');
eq(buildPaymentMethodLines({ instaPayId: 'type your tetracosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R136 tetracosacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your tricosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R135 tricosacash placeholder suppressed');
eq(cardHw('أتقنت ترجمة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R136 homework');
eq(cardHw('أتقنت استماع تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R135 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geschienen').homeworkPctLabel, '100%', 'neighbor geschienen already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الميناء', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R136 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الشاطئ', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R135 finance');

console.log(`review23Round137LessonsMoney: ${n} assertions passed`);
