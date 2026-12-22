/** Review23 round136 LESSONS/MONEY.
 * Fresh beyond R135 (checklist R134+R135 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * الترابطي بالكامل kin (collected/received the
 * connective gathering/meeting amount in full,
 * Verbindungstreffenbeitrag/Verbindungsbegegnungsbeitrag
 * komplett bekommen fresh; التبادلي already read —
 * neighbour), لسه فلوس الحصة ما اتبهجتليش/ما اتسرجتليش
 * خالص kin owing (اتوهجت/اتلألأت/اتسطعت/اتضيأت already
 * read — neighbours swapped; session/lesson money has
 * still not coruscated/effulged forth for me at all,
 * Sitzungsgeld/Stundengeld noch gar nicht
 * hervorgegleißt/hervorgeschienen worden fresh;
 * gleamed/shimmered forth + hervorgeleuchtet/
 * hervorgeschimmert already read — swapped), دفع سبعة
 * وستين تمن الحصة بس/paid a sixty-seventh of the lesson
 * price/nur ein Siebenundsechzigstel des Stundenpreises
 * bezahlt partial, حضر من لحظة بداية التجمع/اللقاء
 * الترابطي + حضر بداية التجمع الترابطي/present from the
 * moment the connective gathering/meeting started/ab dem
 * Moment des Verbindungstreffenstarts/
 * Verbindungsbegegnungsstarts anwesend present, ما حضرش
 * التجمع/اللقاء الترابطي النهاردة خالص + ما حضرش
 * التجمع الترابطي خالص/did not attend the connective
 * gathering/meeting at all today/war überhaupt nicht bei
 * dem heutigen Verbindungstreffen/bei der heutigen
 * Verbindungsbegegnung absent, درس لايف عبر يوناو/هاكونا
 * variants + تطبيق لايكي app variants (حصة لايف عبر/درس
 * مباشر عبر/درس لايف على, live/online lesson via
 * younow/hakuna/likee app, Live-/Online-Stunde über
 * YouNow/Hakuna/Likee App) platform (لايف مي/liveme and
 * bare لايكي/likee already read — neighbours, swapped),
 * وجاهية/حضوري في مقر المدرسة الكيتية/النيفيسية, face
 * to face at the kittitian/nevisian school, Präsenz in
 * der kittitianischen/nevisianischen Schule offline
 * (الأنتيغوية/البربودية already read — neighbour),
 * اتوارى/اتخبى من جدول الحصص cancelled (اتوارى/اتخبى من
 * الجدول/was hidden/concealed off the schedule/aus dem
 * Stundenplan versteckt/verborgen worden fresh;
 * اتفادى/اتنصل + sidestepped/circumvented already read —
 * swapped), تجمع/لقاء ترابطي مجاني بالكامل,
 * completely/wholly free connective gathering/meeting,
 * völlig kostenloses Verbindungstreffen/gänzlich
 * kostenlose Verbindungsbegegnung exempt (تجمع/لقاء
 * تبادلي مجاني بالكامل already read — neighbour),
 * uncovered numeral kin: Imperial Aramaic tens
 * (U+1085B/1085C = 10/20) + ones (U+10858-1085A = 1-3)
 * and Hatran tens (U+108FD/108FE = 10/20) + ones
 * (U+108FB = 1, U+108FC = 5) composites (date dropped
 * the tens to 01/03/05, label read ''; standalone
 * Aramaic/Hatran tens/ones already read — neighbour,
 * Palmyrene tens+ones already read), Greek acrophonic
 * one, Roman Ⅻ and fraction glyphs stay invalid —
 * Roman/acrophonic non-positional ruled, fraction
 * partial stays partial), كل مائة وسبعة وعشرين شهر/مائة
 * وستة وعشرين يوم/اتنين وستين سنة وست شهور frequencies
 * advancing monthly (كل مائة وستة وعشرين شهر already
 * read — neighbour), finance categories (عوائد بيع
 * روايات الميناء/harbour/harbor novel sales revenue/
 * Einnahmen aus Verkauf von Hafenromanen income, تكاليف
 * شراء صمغ/أصماغ الأقلام/pencil glue(s) purchase costs/
 * Ausgaben für Kleberanschaffung/Leimanschaffung
 * expense) signing 0 (عوائد بيع روايات الشاطئ + تكاليف
 * شراء أستيكة الأقلام already read — swapped), joined
 * tetracosacash/tetracosa-money placeholders reaching
 * parents (spaced tetracosa cash and تيتراكوسا كاش/
 * تيتراكوسا موني kin too; tricosacash kin already read —
 * neighbour), homework أتقنت ترجمة/أحسنت محادثة تمارين
 * الواجب كلها/mastered translation/perfected
 * conversation all the homework exercises completely/in
 * allen Hausaufgabenübungen gänzlich geschienen/
 * geflittert + ما أتقنتش ترجمة/ما أحسنتش محادثة تمارين
 * الواجب/have not mastered translation all the homework
 * exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich geschienen (أتقنت
 * استماع/mastered listening/gewabert/geflirrt already
 * read — swapped; geleuchtet/geschimmert positive
 * already read too).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round136LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع الترابطي بالكامل', 'استلمت مبلغ التجمع الترابطي بالكامل', 'قبضت مبلغ اللقاء الترابطي بالكامل', 'استلمت مبلغ اللقاء الترابطي بالكامل', 'collected the connective gathering amount in full', 'received the connective gathering amount in full', 'collected the connective meeting amount in full', 'received the connective meeting amount in full', 'Verbindungstreffenbeitrag komplett bekommen', 'Verbindungsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتبهجتليش خالص', 'لسه فلوس الدرس ما اتبهجتليش خالص', 'لسه فلوس الحصة ما اتسرجتليش خالص', 'لسه فلوس الدرس ما اتسرجتليش خالص', 'session money has still not coruscated forth for me at all', 'lesson money has still not coruscated forth for me at all', 'session money has still not effulged forth for me at all', 'lesson money has still not effulged forth for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgegleißt worden', 'Stundengeld ist bei mir noch gar nicht hervorgegleißt worden', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeschienen worden', 'Stundengeld ist bei mir noch gar nicht hervorgeschienen worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع سبعة وستين تمن الحصة بس', 'دفع سبعه وستين تمن الحصة بس', 'paid a sixty-seventh of the lesson price', 'nur ein Siebenundsechzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع الترابطي', 'حضر من لحظة بداية اللقاء الترابطي', 'حضر بداية التجمع الترابطي', 'present from the moment the connective gathering started', 'present from the moment the connective meeting started', 'ab dem Moment des Verbindungstreffenstarts anwesend', 'ab dem Moment des Verbindungsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع الترابطي النهاردة خالص', 'ما حضرش اللقاء الترابطي النهاردة خالص', 'ما حضرش التجمع الترابطي خالص', 'did not attend the connective gathering at all today', 'did not attend the connective meeting at all today', 'war überhaupt nicht bei dem heutigen Verbindungstreffen', 'war überhaupt nicht bei der heutigen Verbindungsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر يوناو', 'حصة لايف عبر يوناو', 'درس مباشر عبر يوناو', 'درس لايف على يوناو', 'live lesson via younow', 'online lesson via younow app', 'Live-Stunde über YouNow', 'Online-Stunde über YouNow App', 'درس لايف عبر هاكونا', 'حصة لايف عبر هاكونا', 'درس مباشر عبر هاكونا', 'درس لايف على هاكونا', 'live lesson via hakuna', 'online lesson via hakuna app', 'Live-Stunde über Hakuna', 'Online-Stunde über Hakuna App', 'درس لايف عبر تطبيق لايكي', 'حصة لايف عبر تطبيق لايكي', 'درس مباشر عبر تطبيق لايكي', 'درس لايف على تطبيق لايكي', 'live lesson via likee app', 'online lesson via the likee app', 'Live-Stunde über Likee App', 'Online-Stunde über die Likee App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الكيتية', 'حضوري في مقر المدرسة الكيتية', 'face to face at the kittitian school', 'Präsenz in der kittitianischen Schule', 'وجاهية في مقر المدرسة النيفيسية', 'حضوري في مقر المدرسة النيفيسية', 'face to face at the nevisian school', 'Präsenz in der nevisianischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتوارى من جدول الحصص', 'اتوارى من الجدول', 'was hidden off the schedule', 'aus dem Stundenplan versteckt worden', 'was concealed off the schedule', 'aus dem Stundenplan verborgen worden', 'اتخبي من جدول الحصص', 'اتخبى من جدول الحصص', 'اتخبى من الجدول', 'اتخبي من الجدول']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع ترابطي مجاني بالكامل', 'لقاء ترابطي مجاني بالكامل', 'completely free connective gathering', 'wholly free connective meeting', 'completely free connective meeting', 'wholly free connective gathering', 'völlig kostenloses Verbindungstreffen', 'gänzlich kostenlose Verbindungsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تبادلي مجاني بالكامل'), 'exempted', 'neighbor تجمع تبادلي مجاني بالكامل already read');
eq(normalizeRecordedToken('درس لايف عبر لايف مي'), 'online', 'neighbor لايف مي already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر لايكي'), 'online', 'neighbor bare لايكي already read (swapped)');
eq(normalizeRecordedToken('اتفادى من جدول الحصص'), 'cancelled', 'neighbor اتفادى already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتوهجتليش خالص'), 'not_paid', 'neighbor اتوهجت already read (swapped)');

// --- 4. Aramaic/Hatran tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const ATEN = (d: number) => cp(d === 10 ? 0x1085B : 0x1085C); // Aramaic 10/20
const AONE = (d: number) => cp(0x10857 + d); // Aramaic ones 1-3
const HTEN = (d: number) => cp(d === 10 ? 0x108FD : 0x108FE); // Hatran 10/20
const HONE = (d: number) => cp(d === 1 ? 0x108FB : 0x108FC); // Hatran ones 1/5
const NUM_CASES: Array<[string, string, string]> = [
  ['aramaic-ten one day', `${ATEN(10)}${AONE(1)}/12/2026`, '2026-12-11'],
  ['aramaic-ten three day', `${ATEN(10)}${AONE(3)}/12/2026`, '2026-12-13'],
  ['aramaic-twenty one day', `${ATEN(20)}${AONE(1)}/12/2026`, '2026-12-21'],
  ['aramaic-twenty three day', `${ATEN(20)}${AONE(3)}/12/2026`, '2026-12-23'],
  ['hatran-ten one day', `${HTEN(10)}${HONE(1)}/12/2026`, '2026-12-11'],
  ['hatran-ten five day', `${HTEN(10)}${HONE(5)}/12/2026`, '2026-12-15'],
  ['hatran-twenty one day', `${HTEN(20)}${HONE(1)}/12/2026`, '2026-12-21'],
  ['hatran-twenty five day', `${HTEN(20)}${HONE(5)}/12/2026`, '2026-12-25'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${ATEN(10)}/12/2026`), '2026-12-10', 'neighbor aramaic standalone ten already read');
eq(normalizeDateToISO(`${HTEN(10)}/12/2026`), '2026-12-10', 'neighbor hatran standalone ten already read');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وسبعة وعشرين شهر', '2037-07-21', 0.79],
  ['كل مائة وسبعه وعشرين شهر', '2037-07-21', 0.79],
  ['every one hundred twenty-seven months', '2037-07-21', 0.79],
  ['alle einhundertsiebenundzwanzig Monate', '2037-07-21', 0.79],
  ['كل مائة وستة وعشرين يوم', '2027-04-26', 23.81],
  ['كل مائة وسته وعشرين يوم', '2027-04-26', 23.81],
  ['every one hundred twenty-six days', '2027-04-26', 23.81],
  ['alle einhundertsechsundzwanzig Tage', '2027-04-26', 23.81],
  ['كل اتنين وستين سنة وست شهور', '2089-06-21', 0.13],
  ['كل اتنين وستين سنه وست شهور', '2089-06-21', 0.13],
  ['every sixty-two years and six months', '2089-06-21', 0.13],
  ['alle zweiundsechzig Jahre und sechs Monate', '2089-06-21', 0.13],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات الميناء', 'harbour novel sales revenue', 'harbor novel sales revenue', 'Einnahmen aus Verkauf von Hafenromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء صمغ الأقلام', 'تكاليف شراء أصماغ الأقلام', 'pencil glue purchase costs', 'pencil glues purchase costs', 'Ausgaben für Kleberanschaffung', 'Ausgaben für Leimanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الشاطئ', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات الشاطئ already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء أستيكة الأقلام', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor أستيكة already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your tetracosacash number here', 'write your tetracosacash number here', 'add your tetracosacash number please', 'tetracosacash nummer hier eintragen', 'سجل رقم تيتراكوسا كاش هنا', 'ضيف رقم تيتراكوسا كاش لو سمحت', 'سجل رقم تيتراكوساكاش هنا', 'ضيف رقم تيتراكوساكاش لو سمحت', 'tetracosacash number goes here', 'type your tetracosa cash number here', 'write your tetracosa cash number here', 'add your tetracosa cash number please', 'tetracosa cash nummer hier eintragen', 'tetracosa cash number goes here', 'type your tetracosa money number here', 'write your tetracosa money number here', 'add your tetracosa money number please', 'tetracosa money nummer hier eintragen', 'سجل رقم تيتراكوسا موني هنا', 'ضيف رقم تيتراكوسا موني لو سمحت', 'tetracosa money number goes here']) {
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
for (const hw of ['أتقنت ترجمة تمارين الواجب كلها', 'أحسنت ترجمة تمارين الواجب كلها', 'أتقنت محادثة تمارين الواجب كلها', 'أحسنت محادثة تمارين الواجب كلها', 'mastered translation all the homework exercises completely', 'perfected conversation all the homework exercises completely', 'mastered conversation all the homework exercises completely', 'perfected translation all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geschienen', 'in allen Hausaufgabenübungen gänzlich geflittert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش ترجمة تمارين الواجب', 'ما أحسنتش ترجمة تمارين الواجب', 'ما أتقنتش محادثة تمارين الواجب', 'ما أحسنتش محادثة تمارين الواجب', 'have not mastered translation all the homework exercises completely', 'have not mastered conversation all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geschienen', 'nicht in allen Hausaufgabenübungen gänzlich geflittert']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R135/R134 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التبادلي بالكامل'), 'paid', 'neighbor R135 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التكافلي بالكامل'), 'paid', 'neighbor R134 paid');
eq(normalizeRecordedToken('تجمع تبادلي مجاني بالكامل'), 'exempted', 'neighbor R135 exempt');
eq(normalizeRecordedToken('تجمع تكافلي مجاني بالكامل'), 'exempted', 'neighbor R134 exempt');
eq(normalizeRecordedToken('درس لايف عبر لايف مي'), 'online', 'neighbor R135 online');
eq(normalizeRecordedToken('درس لايف عبر كواي'), 'online', 'neighbor R134 online');
eq(normalizeRecordedToken('اتفادى من جدول الحصص'), 'cancelled', 'neighbor R135 cancelled');
eq(normalizeRecordedToken('اتزوغ من جدول الحصص'), 'cancelled', 'neighbor R134 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وستة وعشرين شهر'), '2037-06-21', 'neighbor R135 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وخمسة وعشرين شهر'), '2037-05-21', 'neighbor R134 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x1087E)}${cp2(0x1087B)}/12/2026`), '2026-12-13', 'neighbor R135 palmyrene numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x1087E)}${cp2(0x1087B)}/12/2026`), '2026-12-13', 'neighbor R135 palmyrene label');
eq(normalizeDateToISO(`${cp2(0x10A44)}${cp2(0x10A42)}/12/2026`), '2026-12-13', 'neighbor R134 kharoshthi numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10A44)}${cp2(0x10A42)}/12/2026`), '2026-12-13', 'neighbor R134 kharoshthi label');
eq(buildPaymentMethodLines({ instaPayId: 'type your tricosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R135 tricosacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your docosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R134 docosacash placeholder suppressed');
eq(cardHw('أتقنت استماع تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R135 homework');
eq(cardHw('أتقنت قراءة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R134 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geleuchtet').homeworkPctLabel, '100%', 'neighbor geleuchtet already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الشاطئ', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R135 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الوادي', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R134 finance');

console.log(`review23Round136LessonsMoney: ${n} assertions passed`);
