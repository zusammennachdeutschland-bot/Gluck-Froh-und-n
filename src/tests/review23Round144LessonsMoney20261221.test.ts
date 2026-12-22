/** Review23 round144 LESSONS/MONEY.
 * Fresh beyond R143 (checklist R142+R143 deduped; every
 * group probe-failed before the fix, already-working
 * kin swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التحفيزي بالكامل kin (الإرشادي already read — neighbour; collected/received the motivational
 * gathering/meeting amount in full,
 * Motivationstreffenbeitrag/
 * Motivationsbegegnungsbeitrag komplett bekommen),
 * لسه فلوس الحصة ما اتولعتليش/ما اتشببتليش خالص kin
 * owing (اتوقدت/اتضرمت + kindled forth +
 * hervorgeflammt already read — swapped out;
 * flared ablaze/lit up +
 * hervorentlodert/hervoraufgelodert fresh),
 * دفع خمسة وسبعين تمن الحصة بس/paid a seventy-fifth
 * of the lesson price/nur ein Fünfundsiebzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * التجمع/اللقاء التحفيزي + حضر بداية التجمع التحفيزي
 * present (الإرشادي already read — neighbour), ما حضرش التجمع/اللقاء
 * التحفيزي النهاردة خالص absent, درس لايف عبر
 * فيس تايم/تطبيق فيس تايم variants (live/online
 * lesson via facetime/facetime app, Live-/Online-
 * Stunde über FaceTime/FaceTime App) platform (فينتريلو
 * already read — neighbour), وجاهية/حضوري في مقر
 * المدرسة الإكوادورية/البوليفية, face to face at the
 * ecuadorian/bolivian school, Präsenz in der
 * ecuadorianischen/bolivianischen Schule offline
 * (الكولومبية/البيروفية already read — neighbours),
 * اتجفل من جدول الحصص cancelled (اتخض already read —
 * neighbour; was flinched/recoiled off the schedule,
 * aus dem Stundenplan aufgefahren/
 * zurückgewichen worden — startled/aufgeschreckt
 * already read, swapped), تجمع/لقاء تحفيزي مجاني
 * بالكامل, completely/wholly free motivational
 * gathering/meeting, völlig kostenloses
 * Motivationstreffen/gänzlich kostenlose
 * Motivationsbegegnung exempt (إرشادي مجاني بالكامل
 * already read — neighbour),
 * Manichaean tens (U+10AED/10AEE = 10/20) +
 * one (U+10AEB, repeated additively) composites (date
 * read '', label dropped the tens; standalone
 * Manichaean tens/one/five already read — neighbour,
 * Old North Arabian tens+one already read), Greek acrophonic
 * one, Roman Ⅻ and fraction glyphs stay invalid —
 * fraction partial stays partial), كل مائة وخمسة
 * وتلاتين شهر/مائة وأربعة وتلاتين يوم/سبعين سنة
 * وست شهور frequencies advancing monthly (134 شهر
 * already read — neighbour), finance categories
 * (عوائد بيع روايات فانتازيا/fantasy novels sales
 * revenue/Einnahmen aus Verkauf fantastischer
 * Romane income — fantasy novel singular already
 * signed, swapped; تكاليف
 * شراء برايات معدنية/metal pencil sharpeners purchase
 * costs/Metallspitzer Anschaffungskosten expense)
 * signing 0 (روايات بوليسية/مساطر خشبية already
 * read — neighbours), joined
 * dotriacontacash/dotriaconta-money placeholders
 * reaching parents (spaced dotriaconta cash and
 * دوترياكونتا كاش/دوترياكونتا موني kin too;
 * hentriacontacash kin already read — neighbour),
 * homework أتقنت نثر/أحسنت خطابة تمارين الواجب كلها/
 * mastered prose/oratory all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * geklappert/gepoltert + ما أتقنتش نثر/ما أحسنتش خطابة
 * تمارين الواجب/have not mastered prose all the
 * homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich geklappert (أتقنت
 * شعر/مسرح + geknackt/geknattert already read —
 * neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round144LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التحفيزي بالكامل', 'استلمت مبلغ التجمع التحفيزي بالكامل', 'قبضت مبلغ اللقاء التحفيزي بالكامل', 'استلمت مبلغ اللقاء التحفيزي بالكامل', 'collected the motivational gathering amount in full', 'received the motivational gathering amount in full', 'collected the motivational meeting amount in full', 'received the motivational meeting amount in full', 'Motivationstreffenbeitrag komplett bekommen', 'Motivationsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتولعتليش خالص', 'لسه فلوس الدرس ما اتولعتليش خالص', 'لسه فلوس الحصة ما اتشببتليش خالص', 'لسه فلوس الدرس ما اتشببتليش خالص', 'session money has still not flared ablaze for me at all', 'lesson money has still not flared ablaze for me at all', 'session money has still not lit up for me at all', 'lesson money has still not lit up for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorentlodert worden', 'Stundengeld ist bei mir noch gar nicht hervorentlodert worden', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgelodert worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgelodert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع خمسة وسبعين تمن الحصة بس', 'paid a seventy-fifth of the lesson price', 'nur ein Fünfundsiebzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التحفيزي', 'حضر من لحظة بداية اللقاء التحفيزي', 'حضر بداية التجمع التحفيزي', 'حضر بداية اللقاء التحفيزي', 'present from the moment the motivational gathering started', 'present from the moment the motivational meeting started', 'ab dem Moment des Motivationstreffenstarts anwesend', 'ab dem Moment des Motivationsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التحفيزي النهاردة خالص', 'ما حضرش اللقاء التحفيزي النهاردة خالص', 'ما حضرش التجمع التحفيزي خالص', 'ما حضرش اللقاء التحفيزي خالص', 'did not attend the motivational gathering at all today', 'did not attend the motivational meeting at all today', 'war überhaupt nicht bei dem heutigen Motivationstreffen', 'war überhaupt nicht bei der heutigen Motivationsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر فيس تايم', 'حصة لايف عبر فيس تايم', 'درس مباشر عبر فيس تايم', 'درس لايف على فيس تايم', 'live lesson via facetime', 'online lesson via facetime app', 'Live-Stunde über FaceTime', 'Online-Stunde über FaceTime App', 'درس لايف عبر تطبيق فيس تايم', 'حصة لايف عبر تطبيق فيس تايم', 'درس مباشر عبر تطبيق فيس تايم', 'درس لايف على تطبيق فيس تايم', 'live lesson via the facetime app', 'online lesson via the facetime app', 'Live-Stunde über die FaceTime App', 'Online-Stunde über die FaceTime App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الإكوادورية', 'حضوري في مقر المدرسة الإكوادورية', 'face to face at the ecuadorian school', 'Präsenz in der ecuadorianischen Schule', 'وجاهية في مقر المدرسة البوليفية', 'حضوري في مقر المدرسة البوليفية', 'face to face at the bolivian school', 'Präsenz in der bolivianischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتجفل من جدول الحصص', 'اتجفل من الجدول', 'was flinched off the schedule', 'aus dem Stundenplan aufgefahren worden', 'was recoiled off the schedule', 'aus dem Stundenplan zurückgewichen worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تحفيزي مجاني بالكامل', 'لقاء تحفيزي مجاني بالكامل', 'completely free motivational gathering', 'wholly free motivational meeting', 'completely free motivational meeting', 'wholly free motivational gathering', 'völlig kostenloses Motivationstreffen', 'gänzlich kostenlose Motivationsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع إرشادي مجاني بالكامل'), 'exempted', 'neighbor تجمع إرشادي مجاني بالكامل already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر فينتريلو'), 'online', 'neighbor فينتريلو already read (swapped)');
eq(normalizeRecordedToken('اتخض من جدول الحصص'), 'cancelled', 'neighbor اتخض already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتوقدتليش خالص'), 'not_paid', 'neighbor اتوقدت already read (swapped)');
eq(normalizeRecordedToken('lesson money has still not kindled forth for me at all'), 'not_paid', 'neighbor kindled forth already read (swapped)');
eq(normalizeRecordedToken('Sitzungsgeld ist bei mir noch gar nicht hervorgeflammt worden'), 'not_paid', 'neighbor hervorgeflammt already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الإرشادي بالكامل'), 'paid', 'neighbor الإرشادي already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الكولومبية'), 'offline', 'neighbor الكولومبية already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة البيروفية'), 'offline', 'neighbor البيروفية already read (swapped)');
eq(normalizeRecordedToken('present from the moment the advisory gathering started'), 'present', 'neighbor advisory present already read (swapped)');
eq(normalizeRecordedToken('completely free advisory gathering'), 'exempted', 'neighbor advisory free already read (swapped)');
eq(normalizeRecordedToken('was startled off the schedule'), 'cancelled', 'neighbor startled already read (swapped)');

// --- 4. Manichaean tens + one composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const OTEN = (d: number) => cp(d === 10 ? 0x10AED : 0x10AEE); // Manichaean 10/20
const OONE = cp(0x10AEB); // Manichaean one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['mani-ten one day', `${OTEN(10)}${OONE}/12/2026`, '2026-12-11'],
  ['mani-ten two-ones day', `${OTEN(10)}${OONE}${OONE}/12/2026`, '2026-12-12'],
  ['mani-ten three-ones day', `${OTEN(10)}${OONE}${OONE}${OONE}/12/2026`, '2026-12-13'],
  ['mani-ten four-ones day', `${OTEN(10)}${OONE}${OONE}${OONE}${OONE}/12/2026`, '2026-12-14'],
  ['mani-twenty one day', `${OTEN(20)}${OONE}/12/2026`, '2026-12-21'],
  ['mani-twenty two-ones day', `${OTEN(20)}${OONE}${OONE}/12/2026`, '2026-12-22'],
  ['mani-twenty three-ones day', `${OTEN(20)}${OONE}${OONE}${OONE}/12/2026`, '2026-12-23'],
  ['mani-twenty four-ones day', `${OTEN(20)}${OONE}${OONE}${OONE}${OONE}/12/2026`, '2026-12-24'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${OTEN(10)}/12/2026`), '2026-12-10', 'neighbor manichaean standalone ten already read');
eq(normalizeDateToISO(`${OONE}/12/2026`), '2026-12-01', 'neighbor manichaean standalone one already read');
eq(normalizeDateToISO(`${cp(0x10AEC)}/12/2026`), '2026-12-05', 'neighbor manichaean standalone five already read');
eq(normalizeDateToISO(`${cp(0x10AEF)}/12/2026`), '', 'date manichaean letter stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وخمسة وتلاتين شهر', '2038-03-21', 0.74],
  ['كل مائة وخمسة وثلاثين شهر', '2038-03-21', 0.74],
  ['كل مائه وخمسة وتلاتين شهر', '2038-03-21', 0.74],
  ['every one hundred thirty-five months', '2038-03-21', 0.74],
  ['alle einhundertfünfunddreißig Monate', '2038-03-21', 0.74],
  ['كل مائة وأربعة وتلاتين يوم', '2027-05-04', 22.39],
  ['كل مائه وأربعة وتلاتين يوم', '2027-05-04', 22.39],
  ['every one hundred thirty-four days', '2027-05-04', 22.39],
  ['alle einhundertvierunddreißig Tage', '2027-05-04', 22.39],
  ['كل سبعين سنة وست شهور', '2097-06-21', 0.12],
  ['كل سبعين سنه وست شهور', '2097-06-21', 0.12],
  ['every seventy years and six months', '2097-06-21', 0.12],
  ['alle siebzig Jahre und sechs Monate', '2097-06-21', 0.12],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات فانتازيا', 'fantasy novels sales revenue', 'Einnahmen aus Verkauf fantastischer Romane'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء برايات معدنية', 'metal pencil sharpeners purchase costs', 'Metallspitzer Anschaffungskosten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات بوليسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات بوليسية already read');
eq(getSignedTransactionAmount({ type: 'fantasy novel sales revenue', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor fantasy novel already read (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مساطر خشبية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مساطر خشبية already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your dotriacontacash number here', 'write your dotriacontacash number here', 'add your dotriacontacash number please', 'dotriacontacash nummer hier eintragen', 'سجل رقم دوترياكونتا كاش هنا', 'ضيف رقم دوترياكونتا كاش لو سمحت', 'سجل رقم دوترياكونتاكاش هنا', 'ضيف رقم دوترياكونتاكاش لو سمحت', 'dotriacontacash number goes here', 'type your dotriaconta cash number here', 'write your dotriaconta cash number here', 'add your dotriaconta cash number please', 'dotriaconta cash nummer hier eintragen', 'dotriaconta cash number goes here', 'type your dotriaconta money number here', 'write your dotriaconta money number here', 'add your dotriaconta money number please', 'dotriaconta money nummer hier eintragen', 'سجل رقم دوترياكونتا موني هنا', 'ضيف رقم دوترياكونتا موني لو سمحت', 'dotriaconta money number goes here']) {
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
for (const hw of ['أتقنت نثر تمارين الواجب كلها', 'أحسنت نثر تمارين الواجب كلها', 'أتقنت خطابة تمارين الواجب كلها', 'أحسنت خطابة تمارين الواجب كلها', 'mastered prose all the homework exercises completely', 'perfected prose all the homework exercises completely', 'mastered oratory all the homework exercises completely', 'perfected oratory all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geklappert', 'in allen Hausaufgabenübungen gänzlich gepoltert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش نثر تمارين الواجب', 'ما أحسنتش نثر تمارين الواجب', 'ما أتقنتش خطابة تمارين الواجب', 'ما أحسنتش خطابة تمارين الواجب', 'have not mastered prose all the homework exercises completely', 'have not mastered oratory all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geklappert', 'nicht in allen Hausaufgabenübungen gänzlich gepoltert']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}


// --- 9. Neighbors: R143/R142 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع الإرشادي بالكامل'), 'paid', 'neighbor R143 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التأسيسي بالكامل'), 'paid', 'neighbor R142 paid');
eq(normalizeRecordedToken('تجمع إرشادي مجاني بالكامل'), 'exempted', 'neighbor R143 exempt');
eq(normalizeRecordedToken('تجمع تأسيسي مجاني بالكامل'), 'exempted', 'neighbor R142 exempt');
eq(normalizeRecordedToken('درس لايف عبر فينتريلو'), 'online', 'neighbor R143 online');
eq(normalizeRecordedToken('درس لايف عبر مامبل'), 'online', 'neighbor R142 online');
eq(normalizeRecordedToken('اتخض من جدول الحصص'), 'cancelled', 'neighbor R143 cancelled');
eq(normalizeRecordedToken('اترعب من جدول الحصص'), 'cancelled', 'neighbor R142 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأربعة وتلاتين شهر'), '2038-02-21', 'neighbor R143 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتلاتة وتلاتين شهر'), '2038-01-21', 'neighbor R142 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x10A9E)}${cp2(0x10A9D)}/12/2026`), '2026-12-11', 'neighbor R143 old north arabian numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10A9E)}${cp2(0x10A9D)}/12/2026`), '2026-12-11', 'neighbor R143 old north arabian label');
eq(normalizeDateToISO(`${cp2(0x10BAD)}${cp2(0x10BA9)}/12/2026`), '2026-12-11', 'neighbor R142 psalter numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10BAD)}${cp2(0x10BA9)}/12/2026`), '2026-12-11', 'neighbor R142 psalter label');
eq(buildPaymentMethodLines({ instaPayId: 'type your hentriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R143 hentriacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your triacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R142 triacontacash placeholder suppressed');
eq(cardHw('أتقنت شعر تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R143 homework');
eq(cardHw('أتقنت عروض تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R142 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geknackt').homeworkPctLabel, '100%', 'neighbor geknackt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات بوليسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R143 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات رومانسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R142 finance');

console.log(`review23Round144LessonsMoney: ${n} assertions passed`);
