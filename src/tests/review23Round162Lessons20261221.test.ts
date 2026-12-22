/** Review23 round162 LESSONS/MONEY.
 * Fresh beyond R161 (checklist through R161 deduped;
 * every group probe-failed before the fix, already-
 * working kin swapped out / counted as neighbours):
 * قبضت/استلمت مبلغ التجمع/اللقاء الديني/الوطني
 * بالكامل kin (العلمي + الأدبي R161 already read —
 * neighbours; collected/received the religious/
 * national gathering/meeting amount in full,
 * Religionstreffenbeitrag/Nationaltreffenbeitrag
 * komplett bekommen — probe-failed fresh), لسه فلوس
 * الحصة ما اترجفليش/ما اتلجلجليش خالص kin owing
 * (اترعش/اتنفض + shivered/jiggled already read —
 * swapped; juddered/twitched + hervoraufgepoltert/
 * hervoraufgerumpelt fresh; shuddered/quaked +
 * hervoraufgezittert probe held — neighbours), دفع
 * تلاتة وتسعين تمن الحصة بس/paid a ninety-third of
 * the lesson price/nur ein Dreiundneunzigstel des
 * Stundenpreises bezahlt partial, حضر بداية التجمع/
 * اللقاء الديني/الوطني + present from the moment the
 * religious/national gathering/meeting started + ab
 * dem Moment des Religionstreffenbeginns/
 * Nationaltreffenbeginns anwesend present (حضر بداية
 * العلمي already read — neighbour), ما حضرش التجمع/
 * اللقاء الديني/الوطني خالص absent, حصة لايف على
 * إي زد تولكس/ازتولكس variants (live/online lesson
 * via the eztalks/ez talks app, Online-Stunde über
 * ezTalks App — probe-failed fresh; زوهو ميتينج/جو
 * تو ميتينج R161 already read — neighbours swapped),
 * وجاهية/حضوري في مقر المدرسة الإيفوارية/الليبيرية,
 * face to face at the ivorian/liberian school,
 * Präsenz in der ivorischen/liberianischen Schule
 * offline (الموزمبيقية/الزامبية probe held —
 * neighbours swapped; الجيبوتية/المدغشقرية R161
 * already read), اتشحذ/اتدعك من جدول الحصص
 * cancelled (اتجلخ/اتصقل + ground/burnished R161
 * already read, swapped; اتلمع/polished probe held —
 * neighbours; was honed/sharpened off the schedule,
 * aus dem Stundenplan abgeschärft/abgewetzt worden
 * fresh), تجمع/لقاء ديني/وطني مجاني بالكامل,
 * completely/wholly free religious/national
 * gathering/meeting, völlig kostenlose
 * Religionsveranstaltung/gänzlich kostenloses
 * Nationaltreffen exempt (تجمع علمي مجاني already
 * read — neighbour), Egyptian hieroglyph Z009
 * U+133EC = 9 strokes repeated additively + V020
 * U+13386 = 10 (composites/standalone/month
 * nine-strokes read ''; Z008/V020 R161 and Z007
 * R160 already read — neighbours; cuneiform, Roman
 * Ⅻ and fraction glyphs stay invalid — fraction
 * partial stays partial), كل مائة وتلاتة وخمسين
 * شهر/مائة واتنين وخمسين يوم/تمانية وتمانين سنة وست
 * شهور frequencies advancing monthly (152 شهر
 * already read — neighbour), finance categories
 * (Spionageromane/Kriegsromane/Heimatromane/
 * Schauerromane/Vampirromane/Märchenromane
 * Verkaufserlöse income — probe-signed 0 fresh;
 * Science-Fiction-Romane/Thrillerromane
 * Verkaufserlöse already signed — neighbours
 * swapped; Abenteuerromane/Detektivromane probe
 * held; تكاليف شراء مسامير/براغي معدنية/metal
 * screws/bolts purchase costs/Metallschrauben/
 * Metallbolzen Anschaffungskosten expense) signing
 * 0 (سلاسل/أقفال معدنية already read — neighbours
 * swapped), joined nonahenpentacontacash/
 * nonahenpentaconta-money placeholders reaching
 * parents (spaced nonahenpentaconta cash and
 * نوناهينبينتاكونتا كاش/نوناهينبينتاكونتا موني kin
 * too; octahenpentacontacash already suppressed
 * R161 — neighbour, swapped), homework أتقنت
 * قصص/أحسنت روايات تمارين الواجب كلها/mastered
 * stories/novels already read — neighbours, swapped
 * fresh أتقنت أشعار/أحسنت حوارات تمارين الواجب
 * كلها/mastered dialogues/discussions all the
 * homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich aufgesagt/vorgetragen
 * + ما أتقنتش أشعار/ما أحسنتش حوارات تمارين الواجب/
 * have not mastered dialogues/discussions all the
 * homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich aufgesagt (أتقنت
 * مسرحيات/عروض + poems/plays + erzählt/vorgelesen
 * already read — neighbours; أشعار/حوارات probe
 * failed fresh).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round162Lessons20261221.test.ts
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

const PAID = ["قبضت مبلغ التجمع الديني بالكامل", "استلمت مبلغ التجمع الديني بالكامل", "قبضت مبلغ اللقاء الديني بالكامل", "استلمت مبلغ اللقاء الديني بالكامل", "قبضت مبلغ التجمع الوطني بالكامل", "استلمت مبلغ التجمع الوطني بالكامل", "قبضت مبلغ اللقاء الوطني بالكامل", "استلمت مبلغ اللقاء الوطني بالكامل", "collected the religious gathering amount in full", "received the religious gathering amount in full", "collected the religious meeting amount in full", "received the religious meeting amount in full", "collected the national gathering amount in full", "received the national gathering amount in full", "collected the national meeting amount in full", "received the national meeting amount in full", "Religionstreffenbeitrag komplett bekommen", "Religionsbegegnungsbeitrag komplett bekommen", "Nationaltreffenbeitrag komplett bekommen", "Nationalbegegnungsbeitrag komplett bekommen"];
const OWING = ["لسه فلوس الحصة ما اترجفليش خالص", "لسه فلوس الدرس ما اترجفليش خالص", "لسه فلوس الحصة ما اتلجلجليش خالص", "لسه فلوس الدرس ما اتلجلجليش خالص", "session money has still not juddered for me at all", "lesson money has still not juddered for me at all", "session money has still not twitched for me at all", "lesson money has still not twitched for me at all", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgepoltert worden", "Stundengeld ist bei mir noch gar nicht hervoraufgepoltert worden", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgerumpelt worden", "Stundengeld ist bei mir noch gar nicht hervoraufgerumpelt worden"];
const PARTIAL = ["دفع تلاتة وتسعين تمن الحصة بس", "paid a ninety-third of the lesson price", "nur ein Dreiundneunzigstel des Stundenpreises bezahlt"];
const PRESENT = ["حضر بداية التجمع الديني", "حضر بداية اللقاء الديني", "حضر بداية التجمع الوطني", "حضر بداية اللقاء الوطني", "حضر من لحظة بداية التجمع الديني", "حضر من لحظة بداية اللقاء الديني", "حضر من لحظة بداية التجمع الوطني", "حضر من لحظة بداية اللقاء الوطني", "present from the moment the religious gathering started", "present from the moment the religious meeting started", "present from the moment the national gathering started", "present from the moment the national meeting started", "ab dem Moment des Religionstreffenbeginns anwesend", "ab dem Moment des Religionsbegegnungsbeginns anwesend", "ab dem Moment des Nationaltreffenbeginns anwesend", "ab dem Moment des Nationalbegegnungsbeginns anwesend"];
const ABSENT = ["ما حضرش التجمع الديني خالص", "ما حضرش اللقاء الديني خالص", "ما حضرش التجمع الوطني خالص", "ما حضرش اللقاء الوطني خالص", "ما حضرش التجمع الديني النهاردة خالص", "ما حضرش اللقاء الديني النهاردة خالص", "ما حضرش التجمع الوطني النهاردة خالص", "ما حضرش اللقاء الوطني النهاردة خالص", "did not attend the religious gathering at all today", "did not attend the religious meeting at all today", "did not attend the national gathering at all today", "did not attend the national meeting at all today", "war überhaupt nicht bei der heutigen Religionsveranstaltung", "war überhaupt nicht beim heutigen Religionstreffen", "war überhaupt nicht bei der heutigen Nationalveranstaltung", "war überhaupt nicht beim heutigen Nationaltreffen"];
const ONLINE = ["حصة لايف على إي زد تولكس", "حصة لايف على ازتولكس", "حصة مباشرة عبر تطبيق إي زد تولكس", "حصة لايف عبر تطبيق ازتولكس", "حصة مباشرة على إيزتولكس", "درس مباشر على إيزدتولكس", "درس مباشر على از تولكس", "درس مباشر على إي زد تولكس", "درس لايف عبر تطبيق إي زد تولكس", "حصة لايف عبر تطبيق إيزتولكس", "live lesson via the eztalks app", "online lesson via eztalks app", "live lesson via eztalks", "online lesson via the eztalks app", "live lesson via ez talks", "online lesson via ez talks app", "Online-Stunde über ezTalks App", "Live-Stunde über die ezTalks App", "Live-Stunde über ezTalks App", "Online-Stunde über die ezTalks App"];
const OFFLINE = ["وجاهية في مقر المدرسة الإيفوارية", "حضوري في مقر المدرسة الإيفوارية", "وجاهية في مقر المدرسة الليبيرية", "حضوري في مقر المدرسة الليبيرية", "face to face at the ivorian school", "Präsenz in der ivorischen Schule", "face to face at the liberian school", "Präsenz in der liberianischen Schule"];
const CANCELLED = ["اتشحذ من جدول الحصص", "اتدعك من جدول الحصص", "was honed off the schedule", "aus dem Stundenplan abgeschärft worden", "was sharpened off the schedule", "aus dem Stundenplan abgewetzt worden"];
const EXEMPT = ["تجمع ديني مجاني بالكامل", "لقاء ديني مجاني بالكامل", "تجمع وطني مجاني بالكامل", "لقاء وطني مجاني بالكامل", "completely free religious gathering", "wholly free religious gathering", "completely free religious meeting", "wholly free religious meeting", "completely free national gathering", "wholly free national gathering", "completely free national meeting", "wholly free national meeting", "völlig kostenlose Religionsveranstaltung", "gänzlich kostenloses Religionstreffen", "völlig kostenloses Religionstreffen", "gänzlich kostenlose Nationalveranstaltung", "gänzlich kostenloses Nationaltreffen", "völlig kostenlose Nationalveranstaltung"];
const INCOME = ["Spionageromane Verkaufserlöse", "Kriegsromane Verkaufserlöse", "Heimatromane Verkaufserlöse", "Schauerromane Verkaufserlöse", "Vampirromane Verkaufserlöse", "Märchenromane Verkaufserlöse"];
const EXPENSE = ["تكاليف شراء مسامير معدنية", "metal screws purchase costs", "Metallschrauben Anschaffungskosten", "تكاليف شراء براغي معدنية", "metal bolts purchase costs", "Metallbolzen Anschaffungskosten"];
const PLACEHOLDERS = ["type your nonahenpentacontacash number here", "write your nonahenpentacontacash number here", "add your nonahenpentacontacash number please", "nonahenpentacontacash nummer hier eintragen", "nonahenpentacontacash number goes here", "type your nonahenpentaconta cash number here", "write your nonahenpentaconta cash number here", "add your nonahenpentaconta cash number please", "nonahenpentaconta cash nummer hier eintragen", "nonahenpentaconta cash number goes here", "type your nonahenpentaconta money number here", "write your nonahenpentaconta money number here", "add your nonahenpentaconta money number please", "nonahenpentaconta money nummer hier eintragen", "nonahenpentaconta money number goes here", "سجل رقم نوناهينبينتاكونتا كاش هنا", "ضيف رقم نوناهينبينتاكونتا كاش لو سمحت", "سجل رقم نوناهينبينتاكونتاكاش هنا", "ضيف رقم نوناهينبينتاكونتاكاش لو سمحت", "سجل رقم نوناهينبينتاكونتا موني هنا", "ضيف رقم نوناهينبينتاكونتا موني لو سمحت"];
const HWYES = ["أتقنت أشعار تمارين الواجب كلها", "أحسنت أشعار تمارين الواجب كلها", "أتقنت حوارات تمارين الواجب كلها", "أحسنت حوارات تمارين الواجب كلها", "mastered dialogues all the homework exercises completely", "perfected dialogues all the homework exercises completely", "mastered discussions all the homework exercises completely", "perfected discussions all the homework exercises completely", "in allen Hausaufgabenübungen gänzlich aufgesagt", "in allen Hausaufgabenübungen gänzlich vorgetragen"];
const HWNO = ["ما أتقنتش أشعار تمارين الواجب", "ما أحسنتش أشعار تمارين الواجب", "ما أتقنتش حوارات تمارين الواجب", "ما أحسنتش حوارات تمارين الواجب", "have not mastered dialogues all the homework exercises completely", "have not mastered discussions all the homework exercises completely", "nicht in allen Hausaufgabenübungen gänzlich aufgesagt", "nicht in allen Hausaufgabenübungen gänzlich vorgetragen"];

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
eq(normalizeRecordedToken('تجمع علمي مجاني بالكامل'), 'exempted', 'neighbor تجمع علمي مجاني بالكامل R161 already read (swapped)');
eq(normalizeRecordedToken('تجمع أدبي مجاني بالكامل'), 'exempted', 'neighbor تجمع أدبي مجاني بالكامل R161 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على زوهو ميتينج'), 'online', 'neighbor زوهو ميتينج R161 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على جو تو ميتينج'), 'online', 'neighbor جو تو ميتينج R161 already read (swapped)');
eq(normalizeRecordedToken('اتجلخ من جدول الحصص'), 'cancelled', 'neighbor اتجلخ R161 already read (swapped)');
eq(normalizeRecordedToken('was ground off the schedule'), 'cancelled', 'neighbor ground R161 already read (swapped)');
eq(normalizeRecordedToken('aus dem Stundenplan abpoliert worden'), 'cancelled', 'neighbor abpoliert R161 already read (swapped)');
eq(normalizeRecordedToken('اتلمع من جدول الحصص'), 'cancelled', 'neighbor اتلمع already read — probe held, swapped to اتشحذ/اتدعك');
eq(normalizeRecordedToken('was polished off the schedule'), 'cancelled', 'neighbor polished already read — probe held, swapped to honed/sharpened');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اترعشليش خالص'), 'not_paid', 'neighbor اترعش R161 already read (swapped)');
eq(normalizeRecordedToken('lesson money has still not shuddered for me at all'), 'not_paid', 'neighbor shuddered already read — probe held, swapped to juddered/twitched');
eq(normalizeRecordedToken('lesson money has still not quaked for me at all'), 'not_paid', 'neighbor quaked already read — probe held, swapped');
eq(normalizeRecordedToken('Stundengeld ist bei mir noch gar nicht hervoraufgezittert worden'), 'not_paid', 'neighbor hervoraufgezittert already read — probe held, swapped to hervoraufgepoltert/gerumpelt');
eq(normalizeRecordedToken('قبضت مبلغ التجمع العلمي بالكامل'), 'paid', 'neighbor العلمي R161 already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الأدبي بالكامل'), 'paid', 'neighbor الأدبي R161 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الجيبوتية'), 'offline', 'neighbor الجيبوتية R161 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة المدغشقرية'), 'offline', 'neighbor المدغشقرية R161 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الموزمبيقية'), 'offline', 'neighbor الموزمبيقية already read — probe held, swapped to الإيفوارية/الليبيرية');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الزامبية'), 'offline', 'neighbor الزامبية already read — probe held, swapped');
eq(normalizeRecordedToken('حضر بداية التجمع العلمي'), 'present', 'neighbor حضر بداية التجمع العلمي R161 already read (swapped)');
eq(normalizeRecordedToken('ما حضرش التجمع العلمي خالص'), 'absent', 'neighbor absent العلمي R161 already read (swapped)');

// --- 4. Egyptian hieroglyph Z009/V020 additive numerals
// (Z008/V020 R161, Z007 R160 already read).
const cp = (c: number) => String.fromCodePoint(c);
const V020 = cp(0x13386); // Egyptian hieroglyph V020, ten, repeated additively
const Z009 = cp(0x133EC); // Egyptian hieroglyph Z009, nine strokes, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['hieroglyph-two-tens z009 day', `${V020}${V020}${Z009}/12/2026`, '2026-12-29'],
  ['hieroglyph-ten-z009 day', `${V020}${Z009}/12/2026`, '2026-12-19'],
  ['hieroglyph-ten-two-z009 day', `${V020}${Z009}${Z009}/12/2026`, '2026-12-28'],
  ['hieroglyph-z009 day', `${Z009}/12/2026`, '2026-12-09'],
  ['hieroglyph-two-z009 day', `${Z009}${Z009}/12/2026`, '2026-12-18'],
  ['hieroglyph-three-z009 day', `${Z009}${Z009}${Z009}/12/2026`, '2026-12-27'],
  ['hieroglyph-z009 month', `21/${Z009}/2026`, '2026-09-21'],
];
for (const [name, dte, iso] of NUM_CASES) {
  eq(normalizeDateToISO(dte), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${dte}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133EB)}/12/2026`), '2026-12-28', 'neighbor hieroglyph V020/Z008 R161 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133EA)}/12/2026`), '2026-12-27', 'neighbor hieroglyph V020/Z007 R160 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133E9)}/12/2026`), '2026-12-26', 'neighbor hieroglyph V020/Z006 R159 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}/12/2026`), '2026-12-20', 'neighbor hieroglyph two-tens already read (swapped)');
eq(normalizeDateToISO(`${V020}/12/2026`), '2026-12-10', 'neighbor hieroglyph ten standalone already read (swapped)');
eq(normalizeDateToISO(`${cp(0x1230B)}${cp(0x1230B)}${cp(0x12079)}/12/2026`), '', 'date cuneiform stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [["كل مائة وتلاتة وخمسين شهر", "2039-09-21", 0.65], ["كل مائة وثلاثة وخمسين شهر", "2039-09-21", 0.65], ["كل مائه وتلاتة وخمسين شهر", "2039-09-21", 0.65], ["every one hundred fifty-three months", "2039-09-21", 0.65], ["alle einhundertdreiundfünfzig Monate", "2039-09-21", 0.65], ["كل مائة واتنين وخمسين يوم", "2027-05-22", 19.74], ["كل مائة واتنين وخمسون يوم", "2027-05-22", 19.74], ["كل مائه واتنين وخمسين يوم", "2027-05-22", 19.74], ["every one hundred fifty-two days", "2027-05-22", 19.74], ["alle einhundertzweiundfünfzig Tage", "2027-05-22", 19.74], ["كل تمانية وتمانين سنة وست شهور", "2115-06-21", 0.09], ["كل ثمانية وثمانين سنة وست شهور", "2115-06-21", 0.09], ["كل تمانية وتمانين سنه وست شهور", "2115-06-21", 0.09], ["every eighty-eight years and six months", "2115-06-21", 0.09], ["alle achtundachtzig Jahre und sechs Monate", "2115-06-21", 0.09]] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of INCOME)
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of EXPENSE)
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'Science-Fiction-Romane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Science-Fiction-Romane R161 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Thrillerromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Thrillerromane R161 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Abenteuerromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Abenteuerromane already signed — probe held, swapped to Spionage/Kriegsromane');
eq(getSignedTransactionAmount({ type: 'Detektivromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Detektivromane already signed — probe held, swapped');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء سلاسل معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor سلاسل معدنية R161 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء أقفال معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor أقفال معدنية R161 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء ملاقط معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor ملاقط معدنية R160 already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of PLACEHOLDERS) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'type your octahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor octahenpentacontacash R161 already suppressed (swapped)');
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / not-done phrases (قصص/روايات
// held — neighbours, swapped أشعار/حوارات fresh).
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
eq(cardHw('أتقنت قصص تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor قصص R161 already read (swapped)');
eq(cardHw('أتقنت روايات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor روايات R161 already read (swapped)');
eq(cardHw('mastered stories all the homework exercises completely').homeworkPctLabel, '100%', 'neighbor stories R161 already read (swapped)');
eq(cardHw('أتقنت مسرحيات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor مسرحيات already read — probe held, swapped to أشعار/حوارات');
eq(cardHw('أتقنت عروض تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor عروض already read — probe held, swapped');
eq(cardHw('mastered poems all the homework exercises completely').homeworkPctLabel, '100%', 'neighbor poems already read — probe held, swapped to dialogues/discussions');
eq(cardHw('in allen Hausaufgabenübungen gänzlich erzählt').homeworkPctLabel, '100%', 'neighbor erzählt R161 already read (swapped)');
eq(cardHw('in allen Hausaufgabenübungen gänzlich vorgelesen').homeworkPctLabel, '100%', 'neighbor vorgelesen R161 already read (swapped)');

// --- 9. Neighbors: R161/R160 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع العلمي بالكامل'), 'paid', 'neighbor R161 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الثقافي بالكامل'), 'paid', 'neighbor R160 paid');
eq(normalizeRecordedToken('تجمع علمي مجاني بالكامل'), 'exempted', 'neighbor R161 exempt');
eq(normalizeRecordedToken('تجمع ثقافي مجاني بالكامل'), 'exempted', 'neighbor R160 exempt');
eq(normalizeRecordedToken('حصة لايف على زوهو ميتينج'), 'online', 'neighbor R161 online');
eq(normalizeRecordedToken('حصة لايف على تروكونف'), 'online', 'neighbor R160 online');
eq(normalizeRecordedToken('اتجلخ من جدول الحصص'), 'cancelled', 'neighbor R161 cancelled');
eq(normalizeRecordedToken('اتبرد من جدول الحصص'), 'cancelled', 'neighbor R160 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة واتنين وخمسين شهر'), '2039-08-21', 'neighbor R161 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وواحد وخمسين شهر'), '2039-07-21', 'neighbor R160 frequency');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133EB)}/12/2026`), '2026-12-28', 'neighbor R161 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133EB)}/12/2026`), '2026-12-28', 'neighbor R161 hieroglyph label');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133EA)}/12/2026`), '2026-12-27', 'neighbor R160 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133EA)}/12/2026`), '2026-12-27', 'neighbor R160 hieroglyph label');
eq(buildPaymentMethodLines({ instaPayId: 'type your octahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R161 octahenpentacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your heptahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R160 heptahenpentacontacash placeholder suppressed');
eq(cardHw('أتقنت قصص تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R161 homework');
eq(cardHw('أتقنت رسومات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R160 homework');
eq(getSignedTransactionAmount({ type: 'Science-Fiction-Romane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R161 finance');
eq(getSignedTransactionAmount({ type: 'Kinderromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R160 finance');

console.log(`review23Round162Lessons: ${n} assertions passed`);
