/** Review23 round155 LESSONS/MONEY.
 * Fresh beyond R154 (checklist through R154 deduped;
 * every group probe-failed before the fix, already-
 * working kin swapped out / counted as neighbours):
 * قبضت/استلمت مبلغ التجمع/اللقاء التكريمي/الاحتفالي
 * بالكامل kin (الوداعي/التوديعي R154 already read —
 * neighbours; collected/received the honorary/
 * celebratory gathering/meeting amount in full,
 * Ehrungstreffenbeitrag/Feiertreffenbeitrag komplett
 * bekommen — probe-failed fresh), لسه فلوس الحصة ما
 * اترجفتليش/ما اترجرجتليش خالص kin owing (اتنفضت/
 * اتهزهزت + quivered already read — swapped; quaked/
 * jolted + hervoraufgebebt/hervoraufgewackelt fresh),
 * دفع ستة وتمانين تمن الحصة بس/paid an eighty-sixth
 * of the lesson price/nur ein Sechsundachtzigstel des
 * Stundenpreises bezahlt partial, حضر بداية التجمع/
 * اللقاء التكريمي/الاحتفالي + present from the moment
 * the honorary/celebratory gathering/meeting started +
 * ab dem Moment des Ehrungstreffenbeginns/
 * Feiertreffenbeginns anwesend present, ما حضرش
 * التجمع/اللقاء التكريمي/الاحتفالي خالص absent, حصة
 * لايف على تشايم/رينجسنترال variants (live/online
 * lesson via the chime/amazon chime app, Online-Stunde
 * über Chime App — على رينج سنترال, bare chime,
 * ringcentral app and Live-Stunde über RingCentral App
 * forms already read, swapped) platform (ويرباي/ايت
 * باي ايت R154 already read — neighbours), وجاهية/
 * حضوري في مقر المدرسة البوتسوانية/الناميبية, face to
 * face at the botswanan/namibian school, Präsenz in
 * der botsuanischen/namibischen Schule offline
 * (الزامبية/الزيمبابوية R154 already read —
 * neighbours), اتنسل/اتفتل من جدول الحصص cancelled
 * (اتمط/اتشد R154 already read, swapped; was
 * unraveled/untwisted off the schedule, aus dem
 * Stundenplan aufgefasert/aufgedreht worden fresh),
 * تجمع/لقاء تكريمي/احتفالي مجاني بالكامل,
 * completely/wholly free honorary/celebratory
 * gathering/meeting, völlig kostenlose
 * Ehrungsveranstaltung/gänzlich kostenloses
 * Feiertreffen exempt, Egyptian hieroglyph Z002
 * U+133E5 = 2 strokes repeated additively + V020
 * U+13386 = 10 (composites/standalone/month
 * two-strokes read ''; Z001/V020 R154 and Chorasmian
 * ten/one R153 already read — neighbours; cuneiform,
 * Roman Ⅻ and fraction glyphs stay invalid — fraction
 * partial stays partial), كل مائة وستة وأربعين
 * شهر/مائة وخمسة وأربعين يوم/واحد وتمانين سنة وست
 * شهور frequencies advancing monthly (145 شهر already
 * read — neighbour), finance categories (Westernromane
 * Verkaufserlöse income — probe-signed 0 fresh;
 * Abenteuerromane Verkaufserlöse already signed —
 * neighbour swapped; تكاليف شراء كماشات معدنية/metal
 * pliers purchase costs/Metallzangen
 * Anschaffungskosten expense) signing 0 (مفكات معدنية
 * already read — neighbour), joined
 * dohenpentacontacash/dohenpentaconta-money
 * placeholders reaching parents (spaced dohenpentaconta
 * cash and دوهينبينتاكونتا كاش/دوهينبينتاكونتا موني kin
 * too; henpentacontacash already suppressed R154 —
 * neighbour, swapped), homework أتقنت قصائد/أحسنت
 * دواوين تمارين الواجب كلها/mastered poems/anthologies
 * already read — neighbours, swapped fresh أتقنت
 * مسرحيات/أحسنت ملاحم تمارين الواجب كلها/mastered
 * plays/epics all the homework exercises completely/in
 * allen Hausaufgabenübungen gänzlich gejauchzt/
 * gekichert + ما أتقنتش مسرحيات/ما أحسنتش ملاحم تمارين
 * الواجب/have not mastered plays/epics all the
 * homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich gejauchzt (أتقنت
 * أطروحات/دراسات + gesummt already read — neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round155Lessons20261221.test.ts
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

const PAID = ["قبضت مبلغ التجمع التكريمي بالكامل", "استلمت مبلغ التجمع التكريمي بالكامل", "قبضت مبلغ اللقاء التكريمي بالكامل", "استلمت مبلغ اللقاء التكريمي بالكامل", "قبضت مبلغ التجمع الاحتفالي بالكامل", "استلمت مبلغ التجمع الاحتفالي بالكامل", "قبضت مبلغ اللقاء الاحتفالي بالكامل", "استلمت مبلغ اللقاء الاحتفالي بالكامل", "collected the honorary gathering amount in full", "received the honorary gathering amount in full", "collected the honorary meeting amount in full", "received the honorary meeting amount in full", "collected the celebratory gathering amount in full", "received the celebratory gathering amount in full", "collected the celebratory meeting amount in full", "received the celebratory meeting amount in full", "Ehrungstreffenbeitrag komplett bekommen", "Ehrungsbegegnungsbeitrag komplett bekommen", "Feiertreffenbeitrag komplett bekommen", "Feierbegegnungsbeitrag komplett bekommen"];
const OWING = ["لسه فلوس الحصة ما اترجفتليش خالص", "لسه فلوس الدرس ما اترجفتليش خالص", "لسه فلوس الحصة ما اترجرجتليش خالص", "لسه فلوس الدرس ما اترجرجتليش خالص", "session money has still not quaked for me at all", "lesson money has still not quaked for me at all", "session money has still not jolted for me at all", "lesson money has still not jolted for me at all", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgebebt worden", "Stundengeld ist bei mir noch gar nicht hervoraufgebebt worden", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgewackelt worden", "Stundengeld ist bei mir noch gar nicht hervoraufgewackelt worden"];
const PARTIAL = ["دفع ستة وتمانين تمن الحصة بس", "paid an eighty-sixth of the lesson price", "nur ein Sechsundachtzigstel des Stundenpreises bezahlt"];
const PRESENT = ["حضر بداية التجمع التكريمي", "حضر بداية اللقاء التكريمي", "حضر بداية التجمع الاحتفالي", "حضر بداية اللقاء الاحتفالي", "حضر من لحظة بداية التجمع التكريمي", "حضر من لحظة بداية اللقاء التكريمي", "حضر من لحظة بداية التجمع الاحتفالي", "حضر من لحظة بداية اللقاء الاحتفالي", "present from the moment the honorary gathering started", "present from the moment the honorary meeting started", "present from the moment the celebratory gathering started", "present from the moment the celebratory meeting started", "ab dem Moment des Ehrungstreffenbeginns anwesend", "ab dem Moment des Ehrungsbegegnungsbeginns anwesend", "ab dem Moment des Feiertreffenbeginns anwesend", "ab dem Moment des Feierbegegnungsbeginns anwesend"];
const ABSENT = ["ما حضرش التجمع التكريمي خالص", "ما حضرش اللقاء التكريمي خالص", "ما حضرش التجمع الاحتفالي خالص", "ما حضرش اللقاء الاحتفالي خالص", "ما حضرش التجمع التكريمي النهاردة خالص", "ما حضرش اللقاء التكريمي النهاردة خالص", "ما حضرش التجمع الاحتفالي النهاردة خالص", "ما حضرش اللقاء الاحتفالي النهاردة خالص", "did not attend the honorary gathering at all today", "did not attend the honorary meeting at all today", "did not attend the celebratory gathering at all today", "did not attend the celebratory meeting at all today", "war überhaupt nicht bei der heutigen Ehrungsveranstaltung", "war überhaupt nicht beim heutigen Ehrungstreffen", "war überhaupt nicht bei der heutigen Feierveranstaltung", "war überhaupt nicht beim heutigen Feiertreffen"];
const ONLINE = ["حصة لايف على تشايم", "حصة لايف على رينجسنترال", "حصة مباشرة عبر تطبيق تشايم", "درس لايف عبر تطبيق تشايم", "حصة مباشرة على تشايم", "درس مباشر على تشايم", "درس لايف عبر تطبيق رينج سنترال", "حصة مباشرة على رينج سنترال", "درس مباشر على رينج سنترال", "حصة لايف عبر تطبيق رينجسنترال", "live lesson via the chime app", "online lesson via chime app", "live lesson via chime app", "online lesson via the chime app", "live lesson via amazon chime", "online lesson via amazon chime", "live lesson via the amazon chime app", "online lesson via the amazon chime app", "Online-Stunde über Chime App", "Live-Stunde über die Chime App", "Live-Stunde über Chime App", "Online-Stunde über die Chime App"];
const OFFLINE = ["وجاهية في مقر المدرسة البوتسوانية", "حضوري في مقر المدرسة البوتسوانية", "وجاهية في مقر المدرسة الناميبية", "حضوري في مقر المدرسة الناميبية", "face to face at the botswanan school", "Präsenz in der botsuanischen Schule", "face to face at the namibian school", "Präsenz in der namibischen Schule"];
const CANCELLED = ["اتنسل من جدول الحصص", "اتفتل من جدول الحصص", "was unraveled off the schedule", "aus dem Stundenplan aufgefasert worden", "was untwisted off the schedule", "aus dem Stundenplan aufgedreht worden"];
const EXEMPT = ["تجمع تكريمي مجاني بالكامل", "لقاء تكريمي مجاني بالكامل", "تجمع احتفالي مجاني بالكامل", "لقاء احتفالي مجاني بالكامل", "completely free honorary gathering", "wholly free honorary gathering", "completely free honorary meeting", "wholly free honorary meeting", "completely free celebratory gathering", "wholly free celebratory gathering", "completely free celebratory meeting", "wholly free celebratory meeting", "völlig kostenlose Ehrungsveranstaltung", "gänzlich kostenloses Ehrungstreffen", "völlig kostenloses Ehrungstreffen", "gänzlich kostenlose Feierveranstaltung", "völlig kostenloses Feiertreffen"];
const INCOME = ["Westernromane Verkaufserlöse", "Westliche Romane Verkaufserlöse", "Westernroman Verkaufserlöse"];
const EXPENSE = ["تكاليف شراء كماشات معدنية", "metal pliers purchase costs", "Metallzangen Anschaffungskosten"];
const PLACEHOLDERS = ["type your dohenpentacontacash number here", "write your dohenpentacontacash number here", "add your dohenpentacontacash number please", "dohenpentacontacash nummer hier eintragen", "dohenpentacontacash number goes here", "type your dohenpentaconta cash number here", "write your dohenpentaconta cash number here", "add your dohenpentaconta cash number please", "dohenpentaconta cash nummer hier eintragen", "dohenpentaconta cash number goes here", "type your dohenpentaconta money number here", "write your dohenpentaconta money number here", "add your dohenpentaconta money number please", "dohenpentaconta money nummer hier eintragen", "dohenpentaconta money number goes here", "سجل رقم دوهينبينتاكونتا كاش هنا", "ضيف رقم دوهينبينتاكونتا كاش لو سمحت", "سجل رقم دوهينبينتاكونتاكاش هنا", "ضيف رقم دوهينبينتاكونتاكاش لو سمحت", "سجل رقم دوهينبينتاكونتا موني هنا", "ضيف رقم دوهينبينتاكونتا موني لو سمحت"];
const HWYES = ["أتقنت مسرحيات تمارين الواجب كلها", "أحسنت مسرحيات تمارين الواجب كلها", "أتقنت ملاحم تمارين الواجب كلها", "أحسنت ملاحم تمارين الواجب كلها", "mastered plays all the homework exercises completely", "perfected plays all the homework exercises completely", "mastered epics all the homework exercises completely", "perfected epics all the homework exercises completely", "in allen Hausaufgabenübungen gänzlich gejauchzt", "in allen Hausaufgabenübungen gänzlich gekichert"];
const HWNO = ["ما أتقنتش مسرحيات تمارين الواجب", "ما أحسنتش مسرحيات تمارين الواجب", "ما أتقنتش ملاحم تمارين الواجب", "ما أحسنتش ملاحم تمارين الواجب", "have not mastered plays all the homework exercises completely", "have not mastered epics all the homework exercises completely", "nicht in allen Hausaufgabenübungen gänzlich gejauchzt", "nicht in allen Hausaufgabenübungen gänzlich gekichert"];

// --- 1. Paid phrases re-billed.
for (const s of PAID) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of OWING) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of PARTIAL)
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of PRESENT) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ABSENT) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ONLINE) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of OFFLINE) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of CANCELLED) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of EXEMPT) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع وداعي مجاني بالكامل'), 'exempted', 'neighbor تجمع وداعي مجاني بالكامل R154 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على ويرباي'), 'online', 'neighbor ويرباي R154 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على رينج سنترال'), 'online', 'neighbor رينج سنترال على already read (swapped)');
eq(normalizeRecordedToken('live lesson via chime'), 'online', 'neighbor bare chime already read (swapped)');
eq(normalizeRecordedToken('live lesson via ringcentral app'), 'online', 'neighbor ringcentral app already read (swapped)');
eq(normalizeRecordedToken('Live-Stunde über RingCentral App'), 'online', 'neighbor RingCentral App already read (swapped)');
eq(normalizeRecordedToken('اتمط من جدول الحصص'), 'cancelled', 'neighbor اتمط R154 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتنفضتليش خالص'), 'not_paid', 'neighbor اتنفضت R154 already read (swapped)');
eq(normalizeRecordedToken('lesson money has still not quivered for me at all'), 'not_paid', 'neighbor quivered already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الوداعي بالكامل'), 'paid', 'neighbor الوداعي R154 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الزامبية'), 'offline', 'neighbor الزامبية R154 already read (swapped)');
eq(normalizeRecordedToken('حضر بداية التجمع الوداعي'), 'present', 'neighbor حضر بداية التجمع الوداعي already read (swapped)');
eq(normalizeRecordedToken('ما حضرش التجمع الوداعي خالص'), 'absent', 'neighbor absent الوداعي already read (swapped)');

// --- 4. Egyptian hieroglyph Z002/V020 additive numerals
// (Z001/V020 R154, Chorasmian R153 already read).
const cp = (c: number) => String.fromCodePoint(c);
const V020 = cp(0x13386); // Egyptian hieroglyph V020, ten, repeated additively
const Z002 = cp(0x133E5); // Egyptian hieroglyph Z002, two strokes, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['hieroglyph-two-tens z002 day', `${V020}${V020}${Z002}/12/2026`, '2026-12-22'],
  ['hieroglyph-two-tens two-z002 day', `${V020}${V020}${Z002}${Z002}/12/2026`, '2026-12-24'],
  ['hieroglyph-two-tens three-z002 day', `${V020}${V020}${Z002}${Z002}${Z002}/12/2026`, '2026-12-26'],
  ['hieroglyph-ten-z002 day', `${V020}${Z002}/12/2026`, '2026-12-12'],
  ['hieroglyph-ten-two-z002 day', `${V020}${Z002}${Z002}/12/2026`, '2026-12-14'],
  ['hieroglyph-z002 day', `${Z002}/12/2026`, '2026-12-02'],
  ['hieroglyph-two-z002 day', `${Z002}${Z002}/12/2026`, '2026-12-04'],
  ['hieroglyph-three-z002 day', `${Z002}${Z002}${Z002}/12/2026`, '2026-12-06'],
  ['hieroglyph-two-z002 month', `21/${Z002}${Z002}/2026`, '2026-04-21'],
  ['hieroglyph-z002 month', `21/${Z002}/2026`, '2026-02-21'],
];
for (const [name, dte, iso] of NUM_CASES) {
  eq(normalizeDateToISO(dte), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${dte}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133E4)}/12/2026`), '2026-12-21', 'neighbor hieroglyph V020/Z001 R154 already read (swapped)');
eq(normalizeDateToISO(`${cp(0x10FC9)}${cp(0x10FC5)}/12/2026`), '2026-12-11', 'neighbor chorasmian ten+one R153 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}/12/2026`), '2026-12-20', 'neighbor hieroglyph two-tens already read (swapped)');
eq(normalizeDateToISO(`${V020}/12/2026`), '2026-12-10', 'neighbor hieroglyph ten standalone already read (swapped)');
eq(normalizeDateToISO(`${cp(0x1230B)}${cp(0x1230B)}${cp(0x12079)}/12/2026`), '', 'date cuneiform stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ["كل مائة وستة وأربعين شهر", '2039-02-21', 0.68],
  ["كل مائة وسته وأربعين شهر", '2039-02-21', 0.68],
  ["كل مائه وستة وأربعين شهر", '2039-02-21', 0.68],
  ["every one hundred forty-six months", '2039-02-21', 0.68],
  ["alle einhundertsechsundvierzig Monate", '2039-02-21', 0.68],
  ["كل مائة وخمسة وأربعين يوم", '2027-05-15', 20.69],
  ["كل مائة وخمسه وأربعين يوم", '2027-05-15', 20.69],
  ["كل مائه وخمسة وأربعين يوم", '2027-05-15', 20.69],
  ["every one hundred forty-five days", '2027-05-15', 20.69],
  ["alle einhundertfünfundvierzig Tage", '2027-05-15', 20.69],
  ["كل واحد وتمانين سنة وست شهور", '2108-06-21', 0.1],
  ["كل واحد وثمانين سنة وست شهور", '2108-06-21', 0.1],
  ["كل واحد وتمانين سنه وست شهور", '2108-06-21', 0.1],
  ["every eighty-one years and six months", '2108-06-21', 0.1],
  ["alle einundachtzig Jahre und sechs Monate", '2108-06-21', 0.1],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of INCOME)
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of EXPENSE)
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'Abenteuerromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Abenteuerromane already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Kriminalromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Kriminalromane R154 already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مفكات معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مفكات معدنية already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of PLACEHOLDERS) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'type your henpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor henpentacontacash already suppressed (swapped)');
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / not-done phrases (قصائد/دواوين
// held — neighbours, swapped مسرحيات/ملاحم fresh).
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of HWYES) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of HWNO) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}
eq(cardHw('أتقنت قصائد تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor قصائد already read (swapped)');
eq(cardHw('أتقنت دواوين تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor دواوين already read (swapped)');
eq(cardHw('mastered poems all the homework exercises completely').homeworkPctLabel, '100%', 'neighbor poems already read (swapped)');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gezwitschert').homeworkPctLabel, '100%', 'neighbor gezwitschert already read (swapped)');

// --- 9. Neighbors: R154/R153 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع الوداعي بالكامل'), 'paid', 'neighbor R154 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الختامي بالكامل'), 'paid', 'neighbor R153 paid');
eq(normalizeRecordedToken('تجمع وداعي مجاني بالكامل'), 'exempted', 'neighbor R154 exempt');
eq(normalizeRecordedToken('تجمع ختامي مجاني بالكامل'), 'exempted', 'neighbor R153 exempt');
eq(normalizeRecordedToken('حصة لايف على ويرباي'), 'online', 'neighbor R154 online');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق فوناج'), 'online', 'neighbor R153 online');
eq(normalizeRecordedToken('اتمط من جدول الحصص'), 'cancelled', 'neighbor R154 cancelled');
eq(normalizeRecordedToken('اتكشط من جدول الحصص'), 'cancelled', 'neighbor R153 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وخمسة وأربعين شهر'), '2039-01-21', 'neighbor R154 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأربعة وأربعين شهر'), '2038-12-21', 'neighbor R153 frequency');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133E4)}/12/2026`), '2026-12-21', 'neighbor R154 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133E4)}/12/2026`), '2026-12-21', 'neighbor R154 hieroglyph label');
eq(normalizeDateToISO(`${cp(0x10FC9)}${cp(0x10FC9)}${cp(0x10FC5)}/12/2026`), '2026-12-21', 'neighbor R153 chorasmian numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x10FC9)}${cp(0x10FC9)}${cp(0x10FC5)}/12/2026`), '2026-12-21', 'neighbor R153 chorasmian label');
eq(buildPaymentMethodLines({ instaPayId: 'type your henpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R154 henpentacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your pentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R153 pentacontacash placeholder suppressed');
eq(cardHw('أتقنت قصائد تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R154 homework');
eq(cardHw('أتقنت أطروحات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R153 homework');
eq(getSignedTransactionAmount({ type: 'Kriminalromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R154 finance');
eq(getSignedTransactionAmount({ type: 'Fantasieromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R153 finance');

console.log(`review23Round155Lessons: ${n} assertions passed`);
