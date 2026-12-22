/** Review23 round145 LESSONS/MONEY.
 * Fresh beyond R144 (checklist R143+R144 deduped; every
 * group probe-failed before the fix, already-working
 * kin swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التثقيفي بالكامل kin (التحفيزي already read — neighbour; collected/received the educational
 * gathering/meeting amount in full,
 * Bildungstreffenbeitrag/
 * Bildungsbegegnungsbeitrag komplett bekommen),
 * لسه فلوس الحصة ما اتقدتليش/ما اتجمرتليش خالص kin
 * owing (اتأججت/اتسعرت R141 + اتولعت/اتشببت R144 +
 * blazed forth/hervorentbrannt already read — swapped
 * out; glowed ablaze/flamed up +
 * hervoraufgeflammt/hervoraufgebrannt fresh),
 * دفع ستة وسبعين تمن الحصة بس/paid a seventy-sixth
 * of the lesson price/nur ein Sechsundsiebzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * التجمع/اللقاء التثقيفي + حضر بداية التجمع التثقيفي
 * present (التحفيزي + Bildungstreffenstarts already
 * read — neighbours, Bildungsbegegnungsstarts/
 * Bildungstreffenbeginns fresh), ما حضرش التجمع/اللقاء
 * التثقيفي النهاردة خالص absent (Bildungstreffen
 * already read — swapped), درس لايف عبر
 * ويبكس/تطبيق ويبكس variants (live/online
 * lesson via webex app, Live-/Online-
 * Stunde über Webex App — bare via Webex already
 * read, swapped) platform (فيس تايم
 * already read — neighbour), وجاهية/حضوري في مقر
 * المدرسة التشيلية/الأرجنتينية, face to face at the
 * chilean/argentinian school, Präsenz in der
 * chilenischen/argentinischen Schule offline
 * (الإكوادورية/البوليفية already read — neighbours),
 * اتخبط من جدول الحصص cancelled (اتجفل already read —
 * neighbour; was rattled/thumped off the schedule,
 * aus dem Stundenplan geprallt/
 * gerüttelt worden — bumped/knocked/jolted/gestoßen
 * already read, swapped), تجمع/لقاء تثقيفي مجاني
 * بالكامل, completely/wholly free educational
 * gathering/meeting, völlig kostenloses
 * Bildungstreffen/gänzlich kostenlose
 * Bildungsbegegnung exempt (تحفيزي مجاني بالكامل
 * already read — neighbour),
 * Ancient South Arabian has no tens (only ONE
 * U+10A7D/FIFTY U+10A7E, standalone already read) —
 * swapped fresh additive Old Hungarian tens
 * (U+10CFC = 10, repeated) + one (U+10CFA, repeated
 * additively) composites (date/label misread the
 * tens; standalone Old Hungarian ten/one/five
 * already read — neighbour,
 * Manichaean tens+one already read), Greek acrophonic
 * one, Roman Ⅻ and fraction glyphs stay invalid —
 * fraction partial stays partial), كل مائة وستة
 * وتلاتين شهر/مائة وخمسة وتلاتين يوم/واحد وسبعين سنة
 * وست شهور frequencies advancing monthly (135 شهر
 * already read — neighbour), finance categories
 * (عوائد بيع روايات خيال علمي/science fiction novels
 * sales revenue/Einnahmen aus Verkauf von
 * Sciencefictionromanen income — science fiction
 * novel singular + von Science-Fiction-Romanen
 * already signed, swapped; تكاليف
 * شراء مقصات معدنية/metal scissors purchase
 * costs/Metallscheren Anschaffungskosten expense)
 * signing 0 (روايات فانتازيا/برايات معدنية already
 * read — neighbours), joined
 * tritriacontacash/tritriaconta-money placeholders
 * reaching parents (spaced tritriaconta cash and
 * تريترياكونتا كاش/تريترياكونتا موني kin too;
 * dotriacontacash kin already read — neighbour),
 * homework أتقنت مقال/أحسنت قصة تمارين الواجب كلها/
 * mastered essay/story all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * gescheppert/geklirrt + ما أتقنتش مقال/ما أحسنتش قصة
 * تمارين الواجب/have not mastered essay all the
 * homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich gescheppert (أتقنت
 * نثر/خطابة + gerasselt already read —
 * neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round145LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التثقيفي بالكامل', 'استلمت مبلغ التجمع التثقيفي بالكامل', 'قبضت مبلغ اللقاء التثقيفي بالكامل', 'استلمت مبلغ اللقاء التثقيفي بالكامل', 'collected the educational gathering amount in full', 'received the educational gathering amount in full', 'collected the educational meeting amount in full', 'received the educational meeting amount in full', 'Bildungstreffenbeitrag komplett bekommen', 'Bildungsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتقدتليش خالص', 'لسه فلوس الدرس ما اتقدتليش خالص', 'لسه فلوس الحصة ما اتجمرتليش خالص', 'لسه فلوس الدرس ما اتجمرتليش خالص', 'session money has still not glowed ablaze for me at all', 'lesson money has still not glowed ablaze for me at all', 'session money has still not flamed up for me at all', 'lesson money has still not flamed up for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgeflammt worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgeflammt worden', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgebrannt worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgebrannt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع ستة وسبعين تمن الحصة بس', 'paid a seventy-sixth of the lesson price', 'nur ein Sechsundsiebzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التثقيفي', 'حضر من لحظة بداية اللقاء التثقيفي', 'حضر بداية التجمع التثقيفي', 'حضر بداية اللقاء التثقيفي', 'present from the moment the educational gathering started', 'present from the moment the educational meeting started', 'ab dem Moment des Bildungsbegegnungsstarts anwesend', 'ab dem Moment des Bildungstreffenbeginns anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التثقيفي النهاردة خالص', 'ما حضرش اللقاء التثقيفي النهاردة خالص', 'ما حضرش التجمع التثقيفي خالص', 'ما حضرش اللقاء التثقيفي خالص', 'did not attend the educational gathering at all today', 'did not attend the educational meeting at all today', 'war überhaupt nicht bei der heutigen Bildungsbegegnung', 'war überhaupt nicht bei der heutigen Bildungsveranstaltung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر ويبكس', 'حصة لايف عبر ويبكس', 'درس مباشر عبر ويبكس', 'درس لايف على ويبكس', 'live lesson via webex app', 'online lesson via webex app', 'Live-Stunde über Webex App', 'Online-Stunde über Webex App', 'درس لايف عبر تطبيق ويبكس', 'حصة لايف عبر تطبيق ويبكس', 'درس مباشر عبر تطبيق ويبكس', 'درس لايف على تطبيق ويبكس', 'live lesson via the webex app', 'online lesson via the webex app', 'Live-Stunde über die Webex App', 'Online-Stunde über die Webex App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة التشيلية', 'حضوري في مقر المدرسة التشيلية', 'face to face at the chilean school', 'Präsenz in der chilenischen Schule', 'وجاهية في مقر المدرسة الأرجنتينية', 'حضوري في مقر المدرسة الأرجنتينية', 'face to face at the argentinian school', 'Präsenz in der argentinischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتخبط من جدول الحصص', 'اتخبط من الجدول', 'was rattled off the schedule', 'aus dem Stundenplan geprallt worden', 'was thumped off the schedule', 'aus dem Stundenplan gerüttelt worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تثقيفي مجاني بالكامل', 'لقاء تثقيفي مجاني بالكامل', 'completely free educational gathering', 'wholly free educational meeting', 'completely free educational meeting', 'wholly free educational gathering', 'völlig kostenloses Bildungstreffen', 'gänzlich kostenlose Bildungsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تحفيزي مجاني بالكامل'), 'exempted', 'neighbor تجمع تحفيزي مجاني بالكامل already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر فيس تايم'), 'online', 'neighbor فيس تايم already read (swapped)');
eq(normalizeRecordedToken('live lesson via webex'), 'online', 'neighbor bare webex already read (swapped)');
eq(normalizeRecordedToken('اتجفل من جدول الحصص'), 'cancelled', 'neighbor اتجفل already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتأججتليش خالص'), 'not_paid', 'neighbor اتأججت R141 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتسعرتليش خالص'), 'not_paid', 'neighbor اتسعرت R141 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتولعتليش خالص'), 'not_paid', 'neighbor اتولعت already read (swapped)');
eq(normalizeRecordedToken('session money has still not blazed forth for me at all'), 'not_paid', 'neighbor blazed forth already read (swapped)');
eq(normalizeRecordedToken('Sitzungsgeld ist bei mir noch gar nicht hervorentbrannt worden'), 'not_paid', 'neighbor hervorentbrannt already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التحفيزي بالكامل'), 'paid', 'neighbor التحفيزي already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الإكوادورية'), 'offline', 'neighbor الإكوادورية already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة البوليفية'), 'offline', 'neighbor البوليفية already read (swapped)');
eq(normalizeRecordedToken('present from the moment the motivational gathering started'), 'present', 'neighbor motivational present already read (swapped)');
eq(normalizeRecordedToken('ab dem Moment des Bildungstreffenstarts anwesend'), 'present', 'neighbor Bildungstreffenstarts already read (swapped)');
eq(normalizeRecordedToken('completely free motivational gathering'), 'exempted', 'neighbor motivational free already read (swapped)');
eq(normalizeRecordedToken('was bumped off the schedule'), 'cancelled', 'neighbor bumped already read (swapped)');

// --- 4. Old Hungarian tens + one composite numeral kin
// (Ancient South Arabian has no tens — swapped).
const cp = (c: number) => String.fromCodePoint(c);
const OTEN = cp(0x10CFC); // Old Hungarian ten, repeated additively
const OONE = cp(0x10CFA); // Old Hungarian one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['oh-ten one day', `${OTEN}${OONE}/12/2026`, '2026-12-11'],
  ['oh-ten two-ones day', `${OTEN}${OONE}${OONE}/12/2026`, '2026-12-12'],
  ['oh-ten three-ones day', `${OTEN}${OONE}${OONE}${OONE}/12/2026`, '2026-12-13'],
  ['oh-ten four-ones day', `${OTEN}${OONE}${OONE}${OONE}${OONE}/12/2026`, '2026-12-14'],
  ['oh-two-tens one day', `${OTEN}${OTEN}${OONE}/12/2026`, '2026-12-21'],
  ['oh-two-tens two-ones day', `${OTEN}${OTEN}${OONE}${OONE}/12/2026`, '2026-12-22'],
  ['oh-two-tens three-ones day', `${OTEN}${OTEN}${OONE}${OONE}${OONE}/12/2026`, '2026-12-23'],
  ['oh-two-tens four-ones day', `${OTEN}${OTEN}${OONE}${OONE}${OONE}${OONE}/12/2026`, '2026-12-24'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${OTEN}/12/2026`), '2026-12-10', 'neighbor old hungarian standalone ten already read');
eq(normalizeDateToISO(`${OONE}/12/2026`), '2026-12-01', 'neighbor old hungarian standalone one already read');
eq(normalizeDateToISO(`${cp(0x10CFB)}/12/2026`), '2026-12-05', 'neighbor old hungarian standalone five already read');
eq(normalizeDateToISO(`${cp(0x10A7D)}/12/2026`), '2026-12-01', 'neighbor ancient south arabian standalone one already read');
eq(normalizeDateToISO(`${cp(0x10C80)}/12/2026`), '', 'date old hungarian letter stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وستة وتلاتين شهر', '2038-04-21', 0.74],
  ['كل مائة وستة وثلاثين شهر', '2038-04-21', 0.74],
  ['كل مائه وستة وتلاتين شهر', '2038-04-21', 0.74],
  ['every one hundred thirty-six months', '2038-04-21', 0.74],
  ['alle einhundertsechsunddreißig Monate', '2038-04-21', 0.74],
  ['كل مائة وخمسة وتلاتين يوم', '2027-05-05', 22.22],
  ['كل مائه وخمسة وتلاتين يوم', '2027-05-05', 22.22],
  ['every one hundred thirty-five days', '2027-05-05', 22.22],
  ['alle einhundertfünfunddreißig Tage', '2027-05-05', 22.22],
  ['كل واحد وسبعين سنة وست شهور', '2098-06-21', 0.12],
  ['كل واحد وسبعين سنه وست شهور', '2098-06-21', 0.12],
  ['every seventy-one years and six months', '2098-06-21', 0.12],
  ['alle einundsiebzig Jahre und sechs Monate', '2098-06-21', 0.12],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات خيال علمي', 'science fiction novels sales revenue', 'Einnahmen aus Verkauf von Sciencefictionromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء مقصات معدنية', 'metal scissors purchase costs', 'Metallscheren Anschaffungskosten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات فانتازيا', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات فانتازيا already read');
eq(getSignedTransactionAmount({ type: 'science fiction novel sales revenue', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor science fiction novel already read (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء برايات معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor برايات معدنية already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your tritriacontacash number here', 'write your tritriacontacash number here', 'add your tritriacontacash number please', 'tritriacontacash nummer hier eintragen', 'سجل رقم تريترياكونتا كاش هنا', 'ضيف رقم تريترياكونتا كاش لو سمحت', 'سجل رقم تريترياكونتاكاش هنا', 'ضيف رقم تريترياكونتاكاش لو سمحت', 'tritriacontacash number goes here', 'type your tritriaconta cash number here', 'write your tritriaconta cash number here', 'add your tritriaconta cash number please', 'tritriaconta cash nummer hier eintragen', 'tritriaconta cash number goes here', 'type your tritriaconta money number here', 'write your tritriaconta money number here', 'add your tritriaconta money number please', 'tritriaconta money nummer hier eintragen', 'سجل رقم تريترياكونتا موني هنا', 'ضيف رقم تريترياكونتا موني لو سمحت', 'tritriaconta money number goes here']) {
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
for (const hw of ['أتقنت مقال تمارين الواجب كلها', 'أحسنت مقال تمارين الواجب كلها', 'أتقنت قصة تمارين الواجب كلها', 'أحسنت قصة تمارين الواجب كلها', 'mastered essay all the homework exercises completely', 'perfected essay all the homework exercises completely', 'mastered story all the homework exercises completely', 'perfected story all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich gescheppert', 'in allen Hausaufgabenübungen gänzlich geklirrt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش مقال تمارين الواجب', 'ما أحسنتش مقال تمارين الواجب', 'ما أتقنتش قصة تمارين الواجب', 'ما أحسنتش قصة تمارين الواجب', 'have not mastered essay all the homework exercises completely', 'have not mastered story all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich gescheppert', 'nicht in allen Hausaufgabenübungen gänzlich geklirrt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}


// --- 9. Neighbors: R144/R143 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التحفيزي بالكامل'), 'paid', 'neighbor R144 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الإرشادي بالكامل'), 'paid', 'neighbor R143 paid');
eq(normalizeRecordedToken('تجمع تحفيزي مجاني بالكامل'), 'exempted', 'neighbor R144 exempt');
eq(normalizeRecordedToken('تجمع إرشادي مجاني بالكامل'), 'exempted', 'neighbor R143 exempt');
eq(normalizeRecordedToken('درس لايف عبر فيس تايم'), 'online', 'neighbor R144 online');
eq(normalizeRecordedToken('درس لايف عبر فينتريلو'), 'online', 'neighbor R143 online');
eq(normalizeRecordedToken('اتجفل من جدول الحصص'), 'cancelled', 'neighbor R144 cancelled');
eq(normalizeRecordedToken('اتخض من جدول الحصص'), 'cancelled', 'neighbor R143 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وخمسة وتلاتين شهر'), '2038-03-21', 'neighbor R144 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأربعة وتلاتين شهر'), '2038-02-21', 'neighbor R143 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x10AEE)}${cp2(0x10AEB)}/12/2026`), '2026-12-21', 'neighbor R144 manichaean numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10AEE)}${cp2(0x10AEB)}/12/2026`), '2026-12-21', 'neighbor R144 manichaean label');
eq(normalizeDateToISO(`${cp2(0x10A9E)}${cp2(0x10A9D)}/12/2026`), '2026-12-11', 'neighbor R143 old north arabian numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10A9E)}${cp2(0x10A9D)}/12/2026`), '2026-12-11', 'neighbor R143 old north arabian label');
eq(buildPaymentMethodLines({ instaPayId: 'type your dotriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R144 dotriacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your hentriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R143 hentriacontacash placeholder suppressed');
eq(cardHw('أتقنت نثر تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R144 homework');
eq(cardHw('أتقنت شعر تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R143 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gerasselt').homeworkPctLabel, '100%', 'neighbor gerasselt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات فانتازيا', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R144 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات بوليسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R143 finance');

console.log(`review23Round145LessonsMoney: ${n} assertions passed`);
