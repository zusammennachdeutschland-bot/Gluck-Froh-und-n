/** Review23 round160 LESSONS/MONEY.
 * Fresh beyond R159 (checklist through R159 deduped;
 * every group probe-failed before the fix, already-
 * working kin swapped out / counted as neighbours):
 * قبضت/استلمت مبلغ التجمع/اللقاء الثقافي/الاجتماعي
 * بالكامل kin (الرياضي + الفني R159 already read —
 * neighbours; collected/received the cultural/social
 * gathering/meeting amount in full,
 * Kulturtreffenbeitrag/Sozialtreffenbeitrag komplett
 * bekommen — probe-failed fresh), لسه فلوس الحصة ما
 * اترفرفتليش/ما اتخبطتليش خالص kin owing (اتهزهزت/
 * trembled/gewackelt/gezittert already read — swapped;
 * fluttered/wiggled + hervoraufgeflattert/
 * hervoraufgeschüttelt fresh), دفع واحد وتسعين تمن
 * الحصة بس/paid a ninety-first of the lesson price/
 * nur ein Einundneunzigstel des Stundenpreises
 * bezahlt partial, حضر بداية التجمع/اللقاء
 * الثقافي/الاجتماعي + present from the moment the
 * cultural/social gathering/meeting started + ab dem
 * Moment des Kulturtreffenbeginns/
 * Sozialtreffenbeginns anwesend present (حضر بداية
 * الرياضي already read — neighbour), ما حضرش
 * التجمع/اللقاء الثقافي/الاجتماعي خالص absent, حصة
 * لايف على تروكونف/كليك ميتينج variants (live/online
 * lesson via the trueconf/clickmeeting app,
 * Online-Stunde über TrueConf/ClickMeeting App —
 * probe-failed fresh; أني ميتينج/فوناج R159 already
 * read — neighbours swapped), وجاهية/حضوري في مقر
 * المدرسة الإريترية/الصومالية, face to face at the
 * eritrean/somali school, Präsenz in der
 * eritreischen/somalischen Schule offline
 * (الإثيوبية/الأنجولية probe held — swapped;
 * المالية/التشادية R159 already read — neighbours),
 * اتبرد/اتخرط من جدول الحصص cancelled (اتنحت/carved
 * already read, swapped; was filed/lathed off the
 * schedule, aus dem Stundenplan abgefeilt/abgedreht
 * worden fresh), تجمع/لقاء ثقافي/اجتماعي مجاني
 * بالكامل, completely/wholly free cultural/social
 * gathering/meeting, völlig kostenlose
 * Kulturveranstaltung/gänzlich kostenloses
 * Sozialtreffen exempt (تجمع رياضي مجاني already
 * read — neighbour), Egyptian hieroglyph Z007
 * U+133EA = 7 strokes repeated additively + V020
 * U+13386 = 10 (composites/standalone/month
 * seven-strokes read ''; Z006/V020 R159 and Z005
 * R158 already read — neighbours; cuneiform, Roman
 * Ⅻ and fraction glyphs stay invalid — fraction
 * partial stays partial), كل مائة وواحد وخمسين
 * شهر/مائة وخمسين يوم/ستة وتمانين سنة وست شهور
 * frequencies advancing monthly (150 شهر already
 * read — neighbour), finance categories
 * (Kinderromane Verkaufserlöse income —
 * probe-signed 0 fresh; Liebesromane/Kriminalromane/
 * Historische Romane Verkaufserlöse already signed —
 * neighbours swapped; تكاليف شراء ملاقط معدنية/metal
 * tweezers purchase costs/Metallpinzetten
 * Anschaffungskosten expense) signing 0 (مناشير/
 * مطارق/مفكات/مقصات معدنية already read —
 * neighbours swapped), joined
 * heptahenpentacontacash/heptahenpentaconta-money
 * placeholders reaching parents (spaced
 * heptahenpentaconta cash and هيبتاهينبينتاكونتا
 * كاش/هيبتاهينبينتاكونتا موني kin too;
 * hexahenpentacontacash already suppressed R159 —
 * neighbour, swapped), homework أتقنت أغاني/أحسنت
 * أناشيد تمارين الواجب كلها/mastered songs/hymns
 * already read — neighbours, swapped fresh أتقنت
 * رسومات/أحسنت لوحات تمارين الواجب كلها/mastered
 * drawings/paintings all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * gemalt/gezeichnet + ما أتقنتش رسومات/ما أحسنتش
 * لوحات تمارين الواجب/have not mastered drawings/
 * paintings all the homework exercises
 * completely/nicht in allen Hausaufgabenübungen
 * gänzlich gemalt (أتقنت مقالات + getanzt/gesungen
 * already read — neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round160Lessons20261221.test.ts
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

const PAID = ["قبضت مبلغ التجمع الثقافي بالكامل", "استلمت مبلغ التجمع الثقافي بالكامل", "قبضت مبلغ اللقاء الثقافي بالكامل", "استلمت مبلغ اللقاء الثقافي بالكامل", "قبضت مبلغ التجمع الاجتماعي بالكامل", "استلمت مبلغ التجمع الاجتماعي بالكامل", "قبضت مبلغ اللقاء الاجتماعي بالكامل", "استلمت مبلغ اللقاء الاجتماعي بالكامل", "collected the cultural gathering amount in full", "received the cultural gathering amount in full", "collected the cultural meeting amount in full", "received the cultural meeting amount in full", "collected the social gathering amount in full", "received the social gathering amount in full", "collected the social meeting amount in full", "received the social meeting amount in full", "Kulturtreffenbeitrag komplett bekommen", "Kulturbegegnungsbeitrag komplett bekommen", "Sozialtreffenbeitrag komplett bekommen", "Sozialbegegnungsbeitrag komplett bekommen"];
const OWING = ["لسه فلوس الحصة ما اترفرفتليش خالص", "لسه فلوس الدرس ما اترفرفتليش خالص", "لسه فلوس الحصة ما اتخبطتليش خالص", "لسه فلوس الدرس ما اتخبطتليش خالص", "session money has still not fluttered for me at all", "lesson money has still not fluttered for me at all", "session money has still not wiggled for me at all", "lesson money has still not wiggled for me at all", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgeflattert worden", "Stundengeld ist bei mir noch gar nicht hervoraufgeflattert worden", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgeschüttelt worden", "Stundengeld ist bei mir noch gar nicht hervoraufgeschüttelt worden"];
const PARTIAL = ["دفع واحد وتسعين تمن الحصة بس", "paid a ninety-first of the lesson price", "nur ein Einundneunzigstel des Stundenpreises bezahlt"];
const PRESENT = ["حضر بداية التجمع الثقافي", "حضر بداية اللقاء الثقافي", "حضر بداية التجمع الاجتماعي", "حضر بداية اللقاء الاجتماعي", "حضر من لحظة بداية التجمع الثقافي", "حضر من لحظة بداية اللقاء الثقافي", "حضر من لحظة بداية التجمع الاجتماعي", "حضر من لحظة بداية اللقاء الاجتماعي", "present from the moment the cultural gathering started", "present from the moment the cultural meeting started", "present from the moment the social gathering started", "present from the moment the social meeting started", "ab dem Moment des Kulturtreffenbeginns anwesend", "ab dem Moment des Kulturbegegnungsbeginns anwesend", "ab dem Moment des Sozialtreffenbeginns anwesend", "ab dem Moment des Sozialbegegnungsbeginns anwesend"];
const ABSENT = ["ما حضرش التجمع الثقافي خالص", "ما حضرش اللقاء الثقافي خالص", "ما حضرش التجمع الاجتماعي خالص", "ما حضرش اللقاء الاجتماعي خالص", "ما حضرش التجمع الثقافي النهاردة خالص", "ما حضرش اللقاء الثقافي النهاردة خالص", "ما حضرش التجمع الاجتماعي النهاردة خالص", "ما حضرش اللقاء الاجتماعي النهاردة خالص", "did not attend the cultural gathering at all today", "did not attend the cultural meeting at all today", "did not attend the social gathering at all today", "did not attend the social meeting at all today", "war überhaupt nicht bei der heutigen Kulturveranstaltung", "war überhaupt nicht beim heutigen Kulturtreffen", "war überhaupt nicht bei der heutigen Sozialveranstaltung", "war überhaupt nicht beim heutigen Sozialtreffen"];
const ONLINE = ["حصة لايف على تروكونف", "حصة لايف على كليك ميتينج", "حصة مباشرة عبر تطبيق تروكونف", "درس لايف عبر تطبيق كليك ميتينج", "حصة مباشرة على ترو كونف", "درس مباشر على كليكميتينج", "حصة مباشرة على كليك ميتينج", "درس مباشر على تروكونف", "درس لايف عبر تطبيق ترو كونف", "حصة لايف عبر تطبيق كليكميتينج", "live lesson via the trueconf app", "online lesson via clickmeeting app", "live lesson via trueconf", "online lesson via the clickmeeting app", "live lesson via clickmeeting", "online lesson via the trueconf app", "Online-Stunde über TrueConf App", "Live-Stunde über die ClickMeeting App", "Live-Stunde über TrueConf App", "Online-Stunde über die ClickMeeting App"];
const OFFLINE = ["وجاهية في مقر المدرسة الإريترية", "حضوري في مقر المدرسة الإريترية", "وجاهية في مقر المدرسة الصومالية", "حضوري في مقر المدرسة الصومالية", "face to face at the eritrean school", "Präsenz in der eritreischen Schule", "face to face at the somali school", "Präsenz in der somalischen Schule"];
const CANCELLED = ["اتبرد من جدول الحصص", "اتخرط من جدول الحصص", "was filed off the schedule", "aus dem Stundenplan abgefeilt worden", "was lathed off the schedule", "aus dem Stundenplan abgedreht worden"];
const EXEMPT = ["تجمع ثقافي مجاني بالكامل", "لقاء ثقافي مجاني بالكامل", "تجمع اجتماعي مجاني بالكامل", "لقاء اجتماعي مجاني بالكامل", "completely free cultural gathering", "wholly free cultural gathering", "completely free cultural meeting", "wholly free cultural meeting", "completely free social gathering", "wholly free social gathering", "completely free social meeting", "wholly free social meeting", "völlig kostenlose Kulturveranstaltung", "gänzlich kostenloses Kulturtreffen", "völlig kostenloses Kulturtreffen", "gänzlich kostenlose Sozialveranstaltung", "gänzlich kostenloses Sozialtreffen", "völlig kostenlose Sozialveranstaltung"];
const INCOME = ["Kinderromane Verkaufserlöse", "Jugendromane Verkaufserlöse", "Kinderroman Verkaufserlöse"];
const EXPENSE = ["تكاليف شراء ملاقط معدنية", "metal tweezers purchase costs", "Metallpinzetten Anschaffungskosten"];
const PLACEHOLDERS = ["type your heptahenpentacontacash number here", "write your heptahenpentacontacash number here", "add your heptahenpentacontacash number please", "heptahenpentacontacash nummer hier eintragen", "heptahenpentacontacash number goes here", "type your heptahenpentaconta cash number here", "write your heptahenpentaconta cash number here", "add your heptahenpentaconta cash number please", "heptahenpentaconta cash nummer hier eintragen", "heptahenpentaconta cash number goes here", "type your heptahenpentaconta money number here", "write your heptahenpentaconta money number here", "add your heptahenpentaconta money number please", "heptahenpentaconta money nummer hier eintragen", "heptahenpentaconta money number goes here", "سجل رقم هيبتاهينبينتاكونتا كاش هنا", "ضيف رقم هيبتاهينبينتاكونتا كاش لو سمحت", "سجل رقم هيبتاهينبينتاكونتاكاش هنا", "ضيف رقم هيبتاهينبينتاكونتاكاش لو سمحت", "سجل رقم هيبتاهينبينتاكونتا موني هنا", "ضيف رقم هيبتاهينبينتاكونتا موني لو سمحت"];
const HWYES = ["أتقنت رسومات تمارين الواجب كلها", "أحسنت رسومات تمارين الواجب كلها", "أتقنت لوحات تمارين الواجب كلها", "أحسنت لوحات تمارين الواجب كلها", "mastered drawings all the homework exercises completely", "perfected drawings all the homework exercises completely", "mastered paintings all the homework exercises completely", "perfected paintings all the homework exercises completely", "in allen Hausaufgabenübungen gänzlich gemalt", "in allen Hausaufgabenübungen gänzlich gezeichnet"];
const HWNO = ["ما أتقنتش رسومات تمارين الواجب", "ما أحسنتش رسومات تمارين الواجب", "ما أتقنتش لوحات تمارين الواجب", "ما أحسنتش لوحات تمارين الواجب", "have not mastered drawings all the homework exercises completely", "have not mastered paintings all the homework exercises completely", "nicht in allen Hausaufgabenübungen gänzlich gemalt", "nicht in allen Hausaufgabenübungen gänzlich gezeichnet"];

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
eq(normalizeRecordedToken('تجمع رياضي مجاني بالكامل'), 'exempted', 'neighbor تجمع رياضي مجاني بالكامل R159 already read (swapped)');
eq(normalizeRecordedToken('تجمع فني مجاني بالكامل'), 'exempted', 'neighbor تجمع فني مجاني بالكامل R159 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على أني ميتينج'), 'online', 'neighbor أني ميتينج R159 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على فوناج'), 'online', 'neighbor فوناج R159 already read (swapped)');
eq(normalizeRecordedToken('اتصنفر من جدول الحصص'), 'cancelled', 'neighbor اتصنفر R159 already read (swapped)');
eq(normalizeRecordedToken('was sanded off the schedule'), 'cancelled', 'neighbor sanded R159 already read (swapped)');
eq(normalizeRecordedToken('aus dem Stundenplan abgeschliffen worden'), 'cancelled', 'neighbor abgeschliffen R159 already read (swapped)');
eq(normalizeRecordedToken('اتنحت من جدول الحصص'), 'cancelled', 'neighbor اتنحت already read — probe held, swapped to اتبرد/اتخرط');
eq(normalizeRecordedToken('was carved off the schedule'), 'cancelled', 'neighbor carved already read — probe held, swapped to filed/lathed');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتنططتليش خالص'), 'not_paid', 'neighbor اتنططت R159 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الدرس ما اتهزهزتليش خالص'), 'not_paid', 'neighbor اتهزهزت already read — probe held, swapped to اترفرفت/اتخبطت');
eq(normalizeRecordedToken('lesson money has still not bounced for me at all'), 'not_paid', 'neighbor bounced R159 already read (swapped)');
eq(normalizeRecordedToken('lesson money has still not trembled for me at all'), 'not_paid', 'neighbor trembled already read — probe held, swapped to fluttered/wiggled');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الرياضي بالكامل'), 'paid', 'neighbor الرياضي R159 already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الفني بالكامل'), 'paid', 'neighbor الفني R159 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة المالية'), 'offline', 'neighbor المالية R159 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة التشادية'), 'offline', 'neighbor التشادية R159 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الإثيوبية'), 'offline', 'neighbor الإثيوبية already read — probe held, swapped to الإريترية/الصومالية');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الأنجولية'), 'offline', 'neighbor الأنجولية already read — probe held, swapped');
eq(normalizeRecordedToken('حضر بداية التجمع الرياضي'), 'present', 'neighbor حضر بداية التجمع الرياضي R159 already read (swapped)');
eq(normalizeRecordedToken('ما حضرش التجمع الرياضي خالص'), 'absent', 'neighbor absent الرياضي R159 already read (swapped)');

// --- 4. Egyptian hieroglyph Z007/V020 additive numerals
// (Z006/V020 R159, Z005 R158 already read).
const cp = (c: number) => String.fromCodePoint(c);
const V020 = cp(0x13386); // Egyptian hieroglyph V020, ten, repeated additively
const Z007 = cp(0x133EA); // Egyptian hieroglyph Z007, seven strokes, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['hieroglyph-two-tens z007 day', `${V020}${V020}${Z007}/12/2026`, '2026-12-27'],
  ['hieroglyph-ten-z007 day', `${V020}${Z007}/12/2026`, '2026-12-17'],
  ['hieroglyph-ten-two-z007 day', `${V020}${Z007}${Z007}/12/2026`, '2026-12-24'],
  ['hieroglyph-z007 day', `${Z007}/12/2026`, '2026-12-07'],
  ['hieroglyph-two-z007 day', `${Z007}${Z007}/12/2026`, '2026-12-14'],
  ['hieroglyph-three-z007 day', `${Z007}${Z007}${Z007}/12/2026`, '2026-12-21'],
  ['hieroglyph-four-z007 day', `${Z007}${Z007}${Z007}${Z007}/12/2026`, '2026-12-28'],
  ['hieroglyph-ten-three-z007 day', `${V020}${Z007}${Z007}${Z007}/01/2026`, '2026-01-31'],
  ['hieroglyph-z007 month', `21/${Z007}/2026`, '2026-07-21'],
];
for (const [name, dte, iso] of NUM_CASES) {
  eq(normalizeDateToISO(dte), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${dte}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133E9)}/12/2026`), '2026-12-26', 'neighbor hieroglyph V020/Z006 R159 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133E8)}/12/2026`), '2026-12-25', 'neighbor hieroglyph V020/Z005 R158 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}/12/2026`), '2026-12-20', 'neighbor hieroglyph two-tens already read (swapped)');
eq(normalizeDateToISO(`${V020}/12/2026`), '2026-12-10', 'neighbor hieroglyph ten standalone already read (swapped)');
eq(normalizeDateToISO(`${cp(0x1230B)}${cp(0x1230B)}${cp(0x12079)}/12/2026`), '', 'date cuneiform stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [["كل مائة وواحد وخمسين شهر", "2039-07-21", 0.66], ["كل مائه وواحد وخمسين شهر", "2039-07-21", 0.66], ["every one hundred fifty-one months", "2039-07-21", 0.66], ["alle einhunderteinundfünfzig Monate", "2039-07-21", 0.66], ["كل مائة وخمسين يوم", "2027-05-20", 20], ["كل مائة وخمسون يوم", "2027-05-20", 20], ["كل مائه وخمسين يوم", "2027-05-20", 20], ["every one hundred fifty days", "2027-05-20", 20], ["alle einhundertfünfzig Tage", "2027-05-20", 20], ["كل ستة وتمانين سنة وست شهور", "2113-06-21", 0.1], ["كل ستة وثمانين سنة وست شهور", "2113-06-21", 0.1], ["كل ستة وتمانين سنه وست شهور", "2113-06-21", 0.1], ["every eighty-six years and six months", "2113-06-21", 0.1], ["alle sechsundachtzig Jahre und sechs Monate", "2113-06-21", 0.1]] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of INCOME)
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of EXPENSE)
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'Horrorromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Horrorromane R159 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Liebesromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Liebesromane already signed — probe held, swapped to Kinderromane');
eq(getSignedTransactionAmount({ type: 'Kriminalromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Kriminalromane already signed — probe held, swapped');
eq(getSignedTransactionAmount({ type: 'Fantasyromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Fantasyromane R158 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء فؤوس معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor فؤوس معدنية R159 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مناشير معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مناشير معدنية already signed — probe held, swapped to ملاقط');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مقصات معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مقصات معدنية already signed — probe held, swapped');

// --- 7. Placeholder destinations never reach parents.
for (const ph of PLACEHOLDERS) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'type your hexahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor hexahenpentacontacash R159 already suppressed (swapped)');
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / not-done phrases (أغاني/أناشيد
// held — neighbours, swapped رسومات/لوحات fresh).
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
eq(cardHw('أتقنت أغاني تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor أغاني R159 already read (swapped)');
eq(cardHw('أتقنت أناشيد تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor أناشيد R159 already read (swapped)');
eq(cardHw('mastered songs all the homework exercises completely').homeworkPctLabel, '100%', 'neighbor songs R159 already read (swapped)');
eq(cardHw('أحسنت مقالات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor مقالات already read — probe held, swapped to رسومات/لوحات');
eq(cardHw('in allen Hausaufgabenübungen gänzlich getanzt').homeworkPctLabel, '100%', 'neighbor getanzt R159 already read (swapped)');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gesungen').homeworkPctLabel, '100%', 'neighbor gesungen R159 already read (swapped)');

// --- 9. Neighbors: R159/R158 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع الرياضي بالكامل'), 'paid', 'neighbor R159 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الترفيهي بالكامل'), 'paid', 'neighbor R158 paid');
eq(normalizeRecordedToken('تجمع رياضي مجاني بالكامل'), 'exempted', 'neighbor R159 exempt');
eq(normalizeRecordedToken('تجمع ترفيهي مجاني بالكامل'), 'exempted', 'neighbor R158 exempt');
eq(normalizeRecordedToken('حصة لايف على أني ميتينج'), 'online', 'neighbor R159 online');
eq(normalizeRecordedToken('حصة لايف على لايف سايز'), 'online', 'neighbor R158 online');
eq(normalizeRecordedToken('اتصنفر من جدول الحصص'), 'cancelled', 'neighbor R159 cancelled');
eq(normalizeRecordedToken('اتقشع من جدول الحصص'), 'cancelled', 'neighbor R158 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وخمسين شهر'), '2039-06-21', 'neighbor R159 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتسعة وأربعين شهر'), '2039-05-21', 'neighbor R158 frequency');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133E9)}/12/2026`), '2026-12-26', 'neighbor R159 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133E9)}/12/2026`), '2026-12-26', 'neighbor R159 hieroglyph label');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133E8)}/12/2026`), '2026-12-25', 'neighbor R158 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133E8)}/12/2026`), '2026-12-25', 'neighbor R158 hieroglyph label');
eq(buildPaymentMethodLines({ instaPayId: 'type your hexahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R159 hexahenpentacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your pentahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R158 pentahenpentacontacash placeholder suppressed');
eq(cardHw('أتقنت أغاني تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R159 homework');
eq(cardHw('أتقنت نكت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R158 homework');
eq(getSignedTransactionAmount({ type: 'Horrorromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R159 finance');
eq(getSignedTransactionAmount({ type: 'Fantasyromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R158 finance');

console.log(`review23Round160Lessons: ${n} assertions passed`);
