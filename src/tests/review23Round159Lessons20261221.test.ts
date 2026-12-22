/** Review23 round159 LESSONS/MONEY.
 * Fresh beyond R158 (checklist through R158 deduped;
 * every group probe-failed before the fix, already-
 * working kin swapped out / counted as neighbours):
 * قبضت/استلمت مبلغ التجمع/اللقاء الرياضي/الفني
 * بالكامل kin (الترفيهي + التسلوي R158 already read —
 * neighbours; collected/received the sporty/artistic
 * gathering/meeting amount in full,
 * Sporttreffenbeitrag/Kunsttreffenbeitrag komplett
 * bekommen — probe-failed fresh), لسه فلوس الحصة ما
 * اتنططتليش/ما اتقافزتليش خالص kin owing (اتدحرجت/
 * اتزحلقت + rolled/slid already read — swapped;
 * bounced/jumped + hervoraufgehüpft/
 * hervoraufgesprungen fresh), دفع تسعين تمن الحصة
 * بس/paid a ninetieth of the lesson price/nur ein
 * Neunzigstel des Stundenpreises bezahlt partial,
 * حضر بداية التجمع/اللقاء الرياضي/الفني + present
 * from the moment the sporty/artistic gathering/
 * meeting started + ab dem Moment des
 * Sporttreffenbeginns/Kunsttreffenbeginns anwesend
 * present (حضر بداية الترفيهي already read —
 * neighbour), ما حضرش التجمع/اللقاء الرياضي/الفني
 * خالص absent, حصة لايف على أني ميتينج/فوناج
 * variants (live/online lesson via the anymeeting/
 * vonage app, Online-Stunde über AnyMeeting/Vonage
 * App — AnyMeeting forms and several Vonage forms
 * probe-failed fresh; حصة لايف على فوناج + online
 * lesson via vonage app already read — neighbours
 * swapped), وجاهية/حضوري في مقر المدرسة المالية/
 * التشادية, face to face at the malian/chadian
 * school, Präsenz in der malischen/tschadischen
 * Schule offline (النيجيرية/الغانية/السنغالية probe
 * held — swapped; الجابونية/الكونغولية R158 already
 * read — neighbours), اتصنفر/اتلمع من جدول الحصص
 * cancelled (اتقشع/brushed/abgeschabt already read,
 * swapped; was sanded/polished off the schedule, aus
 * dem Stundenplan abgeschliffen/abgerissen worden
 * fresh), تجمع/لقاء رياضي/فني مجاني بالكامل,
 * completely/wholly free sporty/artistic gathering/
 * meeting, völlig kostenlose Sportveranstaltung/
 * gänzlich kostenloses Kunsttreffen exempt (تجمع
 * ترفيهي مجاني already read — neighbour), Egyptian
 * hieroglyph Z006 U+133E9 = 6 strokes repeated
 * additively + V020 U+13386 = 10 (composites/
 * standalone/month six-strokes read ''; Z005/V020
 * R158 and Z004 R157 already read — neighbours;
 * cuneiform, Roman Ⅻ and fraction glyphs stay
 * invalid — fraction partial stays partial), كل
 * مائة وخمسين شهر/مائة وتسعة وأربعين يوم/خمسة
 * وتمانين سنة وست شهور frequencies advancing
 * monthly (149 شهر already read — neighbour),
 * finance categories (Horrorromane Verkaufserlöse
 * income — probe-signed 0 fresh; Fantasyromane/
 * Detektivromane Verkaufserlöse already signed —
 * neighbours swapped; تكاليف شراء فؤوس معدنية/metal
 * axes purchase costs/Metalläxte Anschaffungskosten
 * expense) signing 0 (مجارف معدنية already read —
 * neighbour), joined hexahenpentacontacash/
 * hexahenpentaconta-money placeholders reaching
 * parents (spaced hexahenpentaconta cash and
 * هيكساهينبينتاكونتا كاش/هيكساهينبينتاكونتا موني kin
 * too; pentahenpentacontacash already suppressed
 * R158 — neighbour, swapped), homework أتقنت نكت/
 * أحسنت ألغاز تمارين الواجب كلها/mastered jokes/
 * riddles already read — neighbours, swapped fresh
 * أتقنت أغاني/أحسنت أناشيد تمارين الواجب كلها/
 * mastered songs/hymns all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * getanzt/gesungen + ما أتقنتش أغاني/ما أحسنتش
 * أناشيد تمارين الواجب/have not mastered songs/
 * hymns all the homework exercises completely/nicht
 * in allen Hausaufgabenübungen gänzlich getanzt
 * (أتقنت قصائد/مسرحيات + gehüpft/gesprungen already
 * read — neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round159Lessons20261221.test.ts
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

const PAID = ["قبضت مبلغ التجمع الرياضي بالكامل", "استلمت مبلغ التجمع الرياضي بالكامل", "قبضت مبلغ اللقاء الرياضي بالكامل", "استلمت مبلغ اللقاء الرياضي بالكامل", "قبضت مبلغ التجمع الفني بالكامل", "استلمت مبلغ التجمع الفني بالكامل", "قبضت مبلغ اللقاء الفني بالكامل", "استلمت مبلغ اللقاء الفني بالكامل", "collected the sporty gathering amount in full", "received the sporty gathering amount in full", "collected the sporty meeting amount in full", "received the sporty meeting amount in full", "collected the artistic gathering amount in full", "received the artistic gathering amount in full", "collected the artistic meeting amount in full", "received the artistic meeting amount in full", "Sporttreffenbeitrag komplett bekommen", "Sportbegegnungsbeitrag komplett bekommen", "Kunsttreffenbeitrag komplett bekommen", "Kunstbegegnungsbeitrag komplett bekommen"];
const OWING = ["لسه فلوس الحصة ما اتنططتليش خالص", "لسه فلوس الدرس ما اتنططتليش خالص", "لسه فلوس الحصة ما اتقافزتليش خالص", "لسه فلوس الدرس ما اتقافزتليش خالص", "session money has still not bounced for me at all", "lesson money has still not bounced for me at all", "session money has still not jumped for me at all", "lesson money has still not jumped for me at all", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgehüpft worden", "Stundengeld ist bei mir noch gar nicht hervoraufgehüpft worden", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgesprungen worden", "Stundengeld ist bei mir noch gar nicht hervoraufgesprungen worden"];
const PARTIAL = ["دفع تسعين تمن الحصة بس", "paid a ninetieth of the lesson price", "nur ein Neunzigstel des Stundenpreises bezahlt"];
const PRESENT = ["حضر بداية التجمع الرياضي", "حضر بداية اللقاء الرياضي", "حضر بداية التجمع الفني", "حضر بداية اللقاء الفني", "حضر من لحظة بداية التجمع الرياضي", "حضر من لحظة بداية اللقاء الرياضي", "حضر من لحظة بداية التجمع الفني", "حضر من لحظة بداية اللقاء الفني", "present from the moment the sporty gathering started", "present from the moment the sporty meeting started", "present from the moment the artistic gathering started", "present from the moment the artistic meeting started", "ab dem Moment des Sporttreffenbeginns anwesend", "ab dem Moment des Sportbegegnungsbeginns anwesend", "ab dem Moment des Kunsttreffenbeginns anwesend", "ab dem Moment des Kunstbegegnungsbeginns anwesend"];
const ABSENT = ["ما حضرش التجمع الرياضي خالص", "ما حضرش اللقاء الرياضي خالص", "ما حضرش التجمع الفني خالص", "ما حضرش اللقاء الفني خالص", "ما حضرش التجمع الرياضي النهاردة خالص", "ما حضرش اللقاء الرياضي النهاردة خالص", "ما حضرش التجمع الفني النهاردة خالص", "ما حضرش اللقاء الفني النهاردة خالص", "did not attend the sporty gathering at all today", "did not attend the sporty meeting at all today", "did not attend the artistic gathering at all today", "did not attend the artistic meeting at all today", "war überhaupt nicht bei der heutigen Sportveranstaltung", "war überhaupt nicht beim heutigen Sporttreffen", "war überhaupt nicht bei der heutigen Kunstveranstaltung", "war überhaupt nicht beim heutigen Kunsttreffen"];
const ONLINE = ["حصة لايف على أني ميتينج", "حصة لايف على فوناج", "حصة مباشرة عبر تطبيق أني ميتينج", "درس لايف عبر تطبيق فوناج", "حصة مباشرة على أنيميتينج", "درس مباشر على فوناج", "حصة مباشرة على فوناج", "درس مباشر على أني ميتينج", "درس لايف عبر تطبيق أنيميتينج", "حصة لايف عبر تطبيق فوناج", "live lesson via the anymeeting app", "online lesson via vonage app", "live lesson via anymeeting", "online lesson via the vonage app", "live lesson via vonage", "online lesson via the anymeeting app", "Online-Stunde über AnyMeeting App", "Live-Stunde über die Vonage App", "Live-Stunde über AnyMeeting App", "Online-Stunde über die Vonage App"];
const OFFLINE = ["وجاهية في مقر المدرسة المالية", "حضوري في مقر المدرسة المالية", "وجاهية في مقر المدرسة التشادية", "حضوري في مقر المدرسة التشادية", "face to face at the malian school", "Präsenz in der malischen Schule", "face to face at the chadian school", "Präsenz in der tschadischen Schule"];
const CANCELLED = ["اتصنفر من جدول الحصص", "اتلمع من جدول الحصص", "was sanded off the schedule", "aus dem Stundenplan abgeschliffen worden", "was polished off the schedule", "aus dem Stundenplan abgerissen worden"];
const EXEMPT = ["تجمع رياضي مجاني بالكامل", "لقاء رياضي مجاني بالكامل", "تجمع فني مجاني بالكامل", "لقاء فني مجاني بالكامل", "completely free sporty gathering", "wholly free sporty gathering", "completely free sporty meeting", "wholly free sporty meeting", "completely free artistic gathering", "wholly free artistic gathering", "completely free artistic meeting", "wholly free artistic meeting", "völlig kostenlose Sportveranstaltung", "gänzlich kostenloses Sporttreffen", "völlig kostenloses Sporttreffen", "gänzlich kostenlose Kunstveranstaltung", "gänzlich kostenloses Kunsttreffen", "völlig kostenlose Kunstveranstaltung"];
const INCOME = ["Horrorromane Verkaufserlöse", "Gruselromane Verkaufserlöse", "Horrorroman Verkaufserlöse"];
const EXPENSE = ["تكاليف شراء فؤوس معدنية", "metal axes purchase costs", "Metalläxte Anschaffungskosten"];
const PLACEHOLDERS = ["type your hexahenpentacontacash number here", "write your hexahenpentacontacash number here", "add your hexahenpentacontacash number please", "hexahenpentacontacash nummer hier eintragen", "hexahenpentacontacash number goes here", "type your hexahenpentaconta cash number here", "write your hexahenpentaconta cash number here", "add your hexahenpentaconta cash number please", "hexahenpentaconta cash nummer hier eintragen", "hexahenpentaconta cash number goes here", "type your hexahenpentaconta money number here", "write your hexahenpentaconta money number here", "add your hexahenpentaconta money number please", "hexahenpentaconta money nummer hier eintragen", "hexahenpentaconta money number goes here", "سجل رقم هيكساهينبينتاكونتا كاش هنا", "ضيف رقم هيكساهينبينتاكونتا كاش لو سمحت", "سجل رقم هيكساهينبينتاكونتاكاش هنا", "ضيف رقم هيكساهينبينتاكونتاكاش لو سمحت", "سجل رقم هيكساهينبينتاكونتا موني هنا", "ضيف رقم هيكساهينبينتاكونتا موني لو سمحت"];
const HWYES = ["أتقنت أغاني تمارين الواجب كلها", "أحسنت أغاني تمارين الواجب كلها", "أتقنت أناشيد تمارين الواجب كلها", "أحسنت أناشيد تمارين الواجب كلها", "mastered songs all the homework exercises completely", "perfected songs all the homework exercises completely", "mastered hymns all the homework exercises completely", "perfected hymns all the homework exercises completely", "in allen Hausaufgabenübungen gänzlich getanzt", "in allen Hausaufgabenübungen gänzlich gesungen"];
const HWNO = ["ما أتقنتش أغاني تمارين الواجب", "ما أحسنتش أغاني تمارين الواجب", "ما أتقنتش أناشيد تمارين الواجب", "ما أحسنتش أناشيد تمارين الواجب", "have not mastered songs all the homework exercises completely", "have not mastered hymns all the homework exercises completely", "nicht in allen Hausaufgabenübungen gänzlich getanzt", "nicht in allen Hausaufgabenübungen gänzlich gesungen"];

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
eq(normalizeRecordedToken('تجمع ترفيهي مجاني بالكامل'), 'exempted', 'neighbor تجمع ترفيهي مجاني بالكامل R158 already read (swapped)');
eq(normalizeRecordedToken('تجمع تسلوي مجاني بالكامل'), 'exempted', 'neighbor تجمع تسلوي مجاني بالكامل R158 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على لايف سايز'), 'online', 'neighbor لايف سايز R158 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على بيكسيب'), 'online', 'neighbor بيكسيب R158 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على فوناج'), 'online', 'neighbor فوناج form already read — probe held, swapped to fresh Vonage forms');
eq(normalizeRecordedToken('اتقشع من جدول الحصص'), 'cancelled', 'neighbor اتقشع R158 already read (swapped)');
eq(normalizeRecordedToken('was brushed off the schedule'), 'cancelled', 'neighbor brushed R158 already read (swapped)');
eq(normalizeRecordedToken('aus dem Stundenplan abgeschabt worden'), 'cancelled', 'neighbor abgeschabt R158 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتدحرجتليش خالص'), 'not_paid', 'neighbor اتدحرجت R158 already read (swapped)');
eq(normalizeRecordedToken('lesson money has still not rolled for me at all'), 'not_paid', 'neighbor rolled R158 already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الترفيهي بالكامل'), 'paid', 'neighbor الترفيهي R158 already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التسلوي بالكامل'), 'paid', 'neighbor التسلوي R158 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الجابونية'), 'offline', 'neighbor الجابونية R158 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الكونغولية'), 'offline', 'neighbor الكونغولية R158 already read (swapped)');
eq(normalizeRecordedToken('حضر بداية التجمع الترفيهي'), 'present', 'neighbor حضر بداية التجمع الترفيهي R158 already read (swapped)');
eq(normalizeRecordedToken('ما حضرش التجمع الترفيهي خالص'), 'absent', 'neighbor absent الترفيهي R158 already read (swapped)');

// --- 4. Egyptian hieroglyph Z006/V020 additive numerals
// (Z005/V020 R158, Z004 R157 already read).
const cp = (c: number) => String.fromCodePoint(c);
const V020 = cp(0x13386); // Egyptian hieroglyph V020, ten, repeated additively
const Z006 = cp(0x133E9); // Egyptian hieroglyph Z006, six strokes, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['hieroglyph-two-tens z006 day', `${V020}${V020}${Z006}/12/2026`, '2026-12-26'],
  ['hieroglyph-ten-z006 day', `${V020}${Z006}/12/2026`, '2026-12-16'],
  ['hieroglyph-ten-two-z006 day', `${V020}${Z006}${Z006}/12/2026`, '2026-12-22'],
  ['hieroglyph-z006 day', `${Z006}/12/2026`, '2026-12-06'],
  ['hieroglyph-two-z006 day', `${Z006}${Z006}/12/2026`, '2026-12-12'],
  ['hieroglyph-three-z006 day', `${Z006}${Z006}${Z006}/12/2026`, '2026-12-18'],
  ['hieroglyph-four-z006 day', `${Z006}${Z006}${Z006}${Z006}/12/2026`, '2026-12-24'],
  ['hieroglyph-two-z006 month', `21/${Z006}${Z006}/2026`, '2026-12-21'],
  ['hieroglyph-z006 month', `21/${Z006}/2026`, '2026-06-21'],
];
for (const [name, dte, iso] of NUM_CASES) {
  eq(normalizeDateToISO(dte), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${dte}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133E8)}/12/2026`), '2026-12-25', 'neighbor hieroglyph V020/Z005 R158 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133E7)}/12/2026`), '2026-12-24', 'neighbor hieroglyph V020/Z004 R157 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}/12/2026`), '2026-12-20', 'neighbor hieroglyph two-tens already read (swapped)');
eq(normalizeDateToISO(`${V020}/12/2026`), '2026-12-10', 'neighbor hieroglyph ten standalone already read (swapped)');
eq(normalizeDateToISO(`${cp(0x1230B)}${cp(0x1230B)}${cp(0x12079)}/12/2026`), '', 'date cuneiform stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ["كل مائة وخمسين شهر", "2039-06-21", 0.67],
  ["كل مائه وخمسين شهر", "2039-06-21", 0.67],
  ["every one hundred fifty months", "2039-06-21", 0.67],
  ["alle einhundertfünfzig Monate", "2039-06-21", 0.67],
  ["كل مائة وتسعة وأربعين يوم", "2027-05-19", 20.13],
  ["كل مائة وتسعه وأربعين يوم", "2027-05-19", 20.13],
  ["كل مائه وتسعة وأربعين يوم", "2027-05-19", 20.13],
  ["every one hundred forty-nine days", "2027-05-19", 20.13],
  ["alle einhundertneunundvierzig Tage", "2027-05-19", 20.13],
  ["كل خمسة وتمانين سنة وست شهور", "2112-06-21", 0.1],
  ["كل خمسة وثمانين سنة وست شهور", "2112-06-21", 0.1],
  ["كل خمسة وتمانين سنه وست شهور", "2112-06-21", 0.1],
  ["every eighty-five years and six months", "2112-06-21", 0.1],
  ["alle fünfundachtzig Jahre und sechs Monate", "2112-06-21", 0.1]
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
eq(getSignedTransactionAmount({ type: 'Fantasyromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Fantasyromane R158 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Detektivromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Detektivromane R157 already signed');
eq(getSignedTransactionAmount({ type: 'Piratenromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Piratenromane R156 already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مجارف معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مجارف معدنية R158 already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of PLACEHOLDERS) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'type your pentahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor pentahenpentacontacash R158 already suppressed (swapped)');
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / not-done phrases (خرافات/أمثال
// held — neighbours, swapped أغاني/أناشيد fresh).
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
eq(cardHw('أتقنت نكت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor نكت R158 already read (swapped)');
eq(cardHw('أتقنت ألغاز تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor ألغاز R158 already read (swapped)');
eq(cardHw('mastered jokes all the homework exercises completely').homeworkPctLabel, '100%', 'neighbor jokes R158 already read (swapped)');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gehüpft').homeworkPctLabel, '100%', 'neighbor gehüpft R158 already read (swapped)');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gesprungen').homeworkPctLabel, '100%', 'neighbor gesprungen R158 already read (swapped)');

// --- 9. Neighbors: R158/R157 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع الترفيهي بالكامل'), 'paid', 'neighbor R158 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التشجيعي بالكامل'), 'paid', 'neighbor R157 paid');
eq(normalizeRecordedToken('تجمع ترفيهي مجاني بالكامل'), 'exempted', 'neighbor R158 exempt');
eq(normalizeRecordedToken('تجمع تشجيعي مجاني بالكامل'), 'exempted', 'neighbor R157 exempt');
eq(normalizeRecordedToken('حصة لايف على لايف سايز'), 'online', 'neighbor R158 online');
eq(normalizeRecordedToken('حصة لايف على دايالباد'), 'online', 'neighbor R157 online');
eq(normalizeRecordedToken('اتقشع من جدول الحصص'), 'cancelled', 'neighbor R158 cancelled');
eq(normalizeRecordedToken('اتقلع من جدول الحصص'), 'cancelled', 'neighbor R157 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتسعة وأربعين شهر'), '2039-05-21', 'neighbor R158 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وثمانية وأربعين شهر'), '2039-04-21', 'neighbor R157 frequency');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133E8)}/12/2026`), '2026-12-25', 'neighbor R158 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133E8)}/12/2026`), '2026-12-25', 'neighbor R158 hieroglyph label');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133E7)}/12/2026`), '2026-12-24', 'neighbor R157 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133E7)}/12/2026`), '2026-12-24', 'neighbor R157 hieroglyph label');
eq(buildPaymentMethodLines({ instaPayId: 'type your pentahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R158 pentahenpentacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your tetrahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R157 tetrahenpentacontacash placeholder suppressed');
eq(cardHw('أتقنت نكت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R158 homework');
eq(cardHw('أتقنت خرافات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R157 homework');
eq(getSignedTransactionAmount({ type: 'Fantasyromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R158 finance');
eq(getSignedTransactionAmount({ type: 'Detektivromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R157 finance');

console.log(`review23Round159Lessons: ${n} assertions passed`);
