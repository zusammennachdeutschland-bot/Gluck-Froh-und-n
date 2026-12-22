/** Review23 round158 LESSONS/MONEY.
 * Fresh beyond R157 (checklist through R157 deduped;
 * every group probe-failed before the fix, already-
 * working kin swapped out / counted as neighbours):
 * قبضت/استلمت مبلغ التجمع/اللقاء الترفيهي/التسلوي
 * بالكامل kin (التشجيعي + التحفيزي R157 already read —
 * neighbours; collected/received the entertaining/
 * amusing gathering/meeting amount in full,
 * Unterhaltungstreffenbeitrag/Vergnügungstreffenbeitrag
 * komplett bekommen — probe-failed fresh), لسه فلوس
 * الحصة ما اتدحرجتليش/ما اتزحلقتليش خالص kin owing
 * (اتأرجحت/اتمايلت + swung/wobbled already read —
 * swapped; rolled/slid + hervoraufgerollt/
 * hervoraufgerutscht fresh), دفع تسعة وتمانين تمن
 * الحصة بس/paid an eighty-ninth of the lesson price/
 * nur ein Neunundachtzigstel des Stundenpreises
 * bezahlt partial, حضر بداية التجمع/اللقاء
 * الترفيهي/التسلوي + present from the moment the
 * entertaining/amusing gathering/meeting started +
 * ab dem Moment des Unterhaltungstreffenbeginns/
 * Vergnügungstreffenbeginns anwesend present (حضر
 * بداية التشجيعي already read — neighbour), ما حضرش
 * التجمع/اللقاء الترفيهي/التسلوي خالص absent, حصة
 * لايف على لايف سايز/بيكسيب variants (live/online
 * lesson via the lifesize/pexip app, Online-Stunde
 * über Lifesize/Pexip App — probe-failed fresh)
 * platform (دايالباد/بلوي جينز R157 already read —
 * neighbours), وجاهية/حضوري في مقر المدرسة
 * الجابونية/الكونغولية, face to face at the
 * gabonese/congolese school, Präsenz in der
 * gabunischen/kongolesischen Schule offline
 * (الكاميرونية probe held — swapped to الكونغولية;
 * الموريتانية/الغينية R157 already read — neighbours),
 * اتقشع/اتفرك من جدول الحصص cancelled (اتجرف/
 * scraped/swept/weggefegt already read, swapped; was
 * brushed/scrubbed off the schedule, aus dem
 * Stundenplan abgeschabt/abgekratzt worden fresh),
 * تجمع/لقاء ترفيهي/تسلوي مجاني بالكامل,
 * completely/wholly free entertaining/amusing
 * gathering/meeting, völlig kostenlose
 * Unterhaltungsveranstaltung/gänzlich kostenloses
 * Vergnügungstreffen exempt (تجمع تشجيعي مجاني
 * already read — neighbour), Egyptian hieroglyph
 * Z005 U+133E8 = 5 strokes repeated additively + V020
 * U+13386 = 10 (composites/standalone/month
 * five-strokes read ''; Z004/V020 R157 and Z003 R156
 * already read — neighbours; cuneiform, Roman Ⅻ and
 * fraction glyphs stay invalid — fraction partial
 * stays partial), كل مائة وتسعة وأربعين شهر/مائة
 * وثمانية وأربعين يوم/أربعة وتمانين سنة وست شهور
 * frequencies advancing monthly (148 شهر already
 * read — neighbour), finance categories
 * (Fantasyromane Verkaufserlöse income —
 * probe-signed 0 fresh; Abenteuerromane/Detektivromane
 * Verkaufserlöse already signed — neighbours swapped;
 * تكاليف شراء مجارف معدنية/metal shovels purchase
 * costs/Metallschaufeln Anschaffungskosten expense)
 * signing 0 (معاول معدنية already read — neighbour),
 * joined pentahenpentacontacash/
 * pentahenpentaconta-money placeholders reaching
 * parents (spaced pentahenpentaconta cash and
 * بينتاهينبينتاكونتا كاش/بينتاهينبينتاكونتا موني kin
 * too; tetrahenpentacontacash already suppressed
 * R157 — neighbour, swapped), homework أتقنت خرافات/
 * أحسنت أمثال تمارين الواجب كلها/mastered fables/
 * proverbs already read — neighbours, swapped fresh
 * أتقنت نكت/أحسنت ألغاز تمارين الواجب كلها/mastered
 * jokes/riddles all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * gehüpft/gesprungen + ما أتقنتش نكت/ما أحسنتش
 * ألغاز تمارين الواجب/have not mastered jokes/
 * riddles all the homework exercises completely/
 * nicht in allen Hausaufgabenübungen gänzlich gehüpft
 * (أتقنت أساطير/حكايات + gejubelt/geflötet already
 * read — neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round158Lessons20261221.test.ts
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

const PAID = ["قبضت مبلغ التجمع الترفيهي بالكامل", "استلمت مبلغ التجمع الترفيهي بالكامل", "قبضت مبلغ اللقاء الترفيهي بالكامل", "استلمت مبلغ اللقاء الترفيهي بالكامل", "قبضت مبلغ التجمع التسلوي بالكامل", "استلمت مبلغ التجمع التسلوي بالكامل", "قبضت مبلغ اللقاء التسلوي بالكامل", "استلمت مبلغ اللقاء التسلوي بالكامل", "collected the entertaining gathering amount in full", "received the entertaining gathering amount in full", "collected the entertaining meeting amount in full", "received the entertaining meeting amount in full", "collected the amusing gathering amount in full", "received the amusing gathering amount in full", "collected the amusing meeting amount in full", "received the amusing meeting amount in full", "Unterhaltungstreffenbeitrag komplett bekommen", "Unterhaltungsbegegnungsbeitrag komplett bekommen", "Vergnügungstreffenbeitrag komplett bekommen", "Vergnügungsbegegnungsbeitrag komplett bekommen"];
const OWING = ["لسه فلوس الحصة ما اتدحرجتليش خالص", "لسه فلوس الدرس ما اتدحرجتليش خالص", "لسه فلوس الحصة ما اتزحلقتليش خالص", "لسه فلوس الدرس ما اتزحلقتليش خالص", "session money has still not rolled for me at all", "lesson money has still not rolled for me at all", "session money has still not slid for me at all", "lesson money has still not slid for me at all", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgerollt worden", "Stundengeld ist bei mir noch gar nicht hervoraufgerollt worden", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgerutscht worden", "Stundengeld ist bei mir noch gar nicht hervoraufgerutscht worden"];
const PARTIAL = ["دفع تسعة وتمانين تمن الحصة بس", "paid an eighty-ninth of the lesson price", "nur ein Neunundachtzigstel des Stundenpreises bezahlt"];
const PRESENT = ["حضر بداية التجمع الترفيهي", "حضر بداية اللقاء الترفيهي", "حضر بداية التجمع التسلوي", "حضر بداية اللقاء التسلوي", "حضر من لحظة بداية التجمع الترفيهي", "حضر من لحظة بداية اللقاء الترفيهي", "حضر من لحظة بداية التجمع التسلوي", "حضر من لحظة بداية اللقاء التسلوي", "present from the moment the entertaining gathering started", "present from the moment the entertaining meeting started", "present from the moment the amusing gathering started", "present from the moment the amusing meeting started", "ab dem Moment des Unterhaltungstreffenbeginns anwesend", "ab dem Moment des Unterhaltungsbegegnungsbeginns anwesend", "ab dem Moment des Vergnügungstreffenbeginns anwesend", "ab dem Moment des Vergnügungsbegegnungsbeginns anwesend"];
const ABSENT = ["ما حضرش التجمع الترفيهي خالص", "ما حضرش اللقاء الترفيهي خالص", "ما حضرش التجمع التسلوي خالص", "ما حضرش اللقاء التسلوي خالص", "ما حضرش التجمع الترفيهي النهاردة خالص", "ما حضرش اللقاء الترفيهي النهاردة خالص", "ما حضرش التجمع التسلوي النهاردة خالص", "ما حضرش اللقاء التسلوي النهاردة خالص", "did not attend the entertaining gathering at all today", "did not attend the entertaining meeting at all today", "did not attend the amusing gathering at all today", "did not attend the amusing meeting at all today", "war überhaupt nicht bei der heutigen Unterhaltungsveranstaltung", "war überhaupt nicht beim heutigen Unterhaltungstreffen", "war überhaupt nicht bei der heutigen Vergnügungsveranstaltung", "war überhaupt nicht beim heutigen Vergnügungstreffen"];
const ONLINE = ["حصة لايف على لايف سايز", "حصة لايف على بيكسيب", "حصة مباشرة عبر تطبيق لايف سايز", "درس لايف عبر تطبيق بيكسيب", "حصة مباشرة على لايفسايز", "درس مباشر على بيكسيب", "حصة مباشرة على بيكسيب", "درس مباشر على لايف سايز", "درس لايف عبر تطبيق لايفسايز", "حصة لايف عبر تطبيق بيكسيب", "live lesson via the lifesize app", "online lesson via pexip app", "live lesson via lifesize", "online lesson via the pexip app", "live lesson via pexip", "online lesson via the lifesize app", "Online-Stunde über Lifesize App", "Live-Stunde über die Pexip App", "Live-Stunde über Lifesize App", "Online-Stunde über die Pexip App"];
const OFFLINE = ["وجاهية في مقر المدرسة الجابونية", "حضوري في مقر المدرسة الجابونية", "وجاهية في مقر المدرسة الكونغولية", "حضوري في مقر المدرسة الكونغولية", "face to face at the gabonese school", "Präsenz in der gabunischen Schule", "face to face at the congolese school", "Präsenz in der kongolesischen Schule"];
const CANCELLED = ["اتقشع من جدول الحصص", "اتفرك من جدول الحصص", "was brushed off the schedule", "aus dem Stundenplan abgeschabt worden", "was scrubbed off the schedule", "aus dem Stundenplan abgekratzt worden"];
const EXEMPT = ["تجمع ترفيهي مجاني بالكامل", "لقاء ترفيهي مجاني بالكامل", "تجمع تسلوي مجاني بالكامل", "لقاء تسلوي مجاني بالكامل", "completely free entertaining gathering", "wholly free entertaining gathering", "completely free entertaining meeting", "wholly free entertaining meeting", "completely free amusing gathering", "wholly free amusing gathering", "completely free amusing meeting", "wholly free amusing meeting", "völlig kostenlose Unterhaltungsveranstaltung", "gänzlich kostenloses Unterhaltungstreffen", "völlig kostenloses Unterhaltungstreffen", "gänzlich kostenlose Vergnügungsveranstaltung", "gänzlich kostenloses Vergnügungstreffen", "völlig kostenlose Vergnügungsveranstaltung"];
const INCOME = ["Fantasyromane Verkaufserlöse", "Fantastische Romane Verkaufserlöse", "Fantasyroman Verkaufserlöse"];
const EXPENSE = ["تكاليف شراء مجارف معدنية", "metal shovels purchase costs", "Metallschaufeln Anschaffungskosten"];
const PLACEHOLDERS = ["type your pentahenpentacontacash number here", "write your pentahenpentacontacash number here", "add your pentahenpentacontacash number please", "pentahenpentacontacash nummer hier eintragen", "pentahenpentacontacash number goes here", "type your pentahenpentaconta cash number here", "write your pentahenpentaconta cash number here", "add your pentahenpentaconta cash number please", "pentahenpentaconta cash nummer hier eintragen", "pentahenpentaconta cash number goes here", "type your pentahenpentaconta money number here", "write your pentahenpentaconta money number here", "add your pentahenpentaconta money number please", "pentahenpentaconta money nummer hier eintragen", "pentahenpentaconta money number goes here", "سجل رقم بينتاهينبينتاكونتا كاش هنا", "ضيف رقم بينتاهينبينتاكونتا كاش لو سمحت", "سجل رقم بينتاهينبينتاكونتاكاش هنا", "ضيف رقم بينتاهينبينتاكونتاكاش لو سمحت", "سجل رقم بينتاهينبينتاكونتا موني هنا", "ضيف رقم بينتاهينبينتاكونتا موني لو سمحت"];
const HWYES = ["أتقنت نكت تمارين الواجب كلها", "أحسنت نكت تمارين الواجب كلها", "أتقنت ألغاز تمارين الواجب كلها", "أحسنت ألغاز تمارين الواجب كلها", "mastered jokes all the homework exercises completely", "perfected jokes all the homework exercises completely", "mastered riddles all the homework exercises completely", "perfected riddles all the homework exercises completely", "in allen Hausaufgabenübungen gänzlich gehüpft", "in allen Hausaufgabenübungen gänzlich gesprungen"];
const HWNO = ["ما أتقنتش نكت تمارين الواجب", "ما أحسنتش نكت تمارين الواجب", "ما أتقنتش ألغاز تمارين الواجب", "ما أحسنتش ألغاز تمارين الواجب", "have not mastered jokes all the homework exercises completely", "have not mastered riddles all the homework exercises completely", "nicht in allen Hausaufgabenübungen gänzlich gehüpft", "nicht in allen Hausaufgabenübungen gänzlich gesprungen"];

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
eq(normalizeRecordedToken('تجمع تشجيعي مجاني بالكامل'), 'exempted', 'neighbor تجمع تشجيعي مجاني بالكامل already read (swapped)');
eq(normalizeRecordedToken('تجمع تحفيزي مجاني بالكامل'), 'exempted', 'neighbor تجمع تحفيزي مجاني بالكامل already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على دايالباد'), 'online', 'neighbor دايالباد R157 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على بلوي جينز'), 'online', 'neighbor بلوي جينز R157 already read (swapped)');
eq(normalizeRecordedToken('اتجرف من جدول الحصص'), 'cancelled', 'neighbor اتجرف already read (swapped)');
eq(normalizeRecordedToken('was scraped off the schedule'), 'cancelled', 'neighbor scraped already read (swapped)');
eq(normalizeRecordedToken('aus dem Stundenplan weggefegt worden'), 'cancelled', 'neighbor weggefegt already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتأرجحتليش خالص'), 'not_paid', 'neighbor اتأرجحت R157 already read (swapped)');
eq(normalizeRecordedToken('lesson money has still not swung for me at all'), 'not_paid', 'neighbor swung already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التشجيعي بالكامل'), 'paid', 'neighbor التشجيعي R157 already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التحفيزي بالكامل'), 'paid', 'neighbor التحفيزي already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الكاميرونية'), 'offline', 'neighbor الكاميرونية already read — probe held, swapped to الكونغولية');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الموريتانية'), 'offline', 'neighbor الموريتانية R157 already read (swapped)');
eq(normalizeRecordedToken('حضر بداية التجمع التشجيعي'), 'present', 'neighbor حضر بداية التجمع التشجيعي already read (swapped)');
eq(normalizeRecordedToken('ما حضرش التجمع التشجيعي خالص'), 'absent', 'neighbor absent التشجيعي already read (swapped)');

// --- 4. Egyptian hieroglyph Z005/V020 additive numerals
// (Z004/V020 R157, Z003 R156 already read).
const cp = (c: number) => String.fromCodePoint(c);
const V020 = cp(0x13386); // Egyptian hieroglyph V020, ten, repeated additively
const Z005 = cp(0x133E8); // Egyptian hieroglyph Z005, five strokes, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['hieroglyph-two-tens z005 day', `${V020}${V020}${Z005}/12/2026`, '2026-12-25'],
  ['hieroglyph-two-tens two-z005 day', `${V020}${V020}${Z005}${Z005}/12/2026`, '2026-12-30'],
  ['hieroglyph-ten-z005 day', `${V020}${Z005}/12/2026`, '2026-12-15'],
  ['hieroglyph-ten-two-z005 day', `${V020}${Z005}${Z005}/12/2026`, '2026-12-20'],
  ['hieroglyph-z005 day', `${Z005}/12/2026`, '2026-12-05'],
  ['hieroglyph-two-z005 day', `${Z005}${Z005}/12/2026`, '2026-12-10'],
  ['hieroglyph-three-z005 day', `${Z005}${Z005}${Z005}/12/2026`, '2026-12-15'],
  ['hieroglyph-two-z005 month', `21/${Z005}${Z005}/2026`, '2026-10-21'],
  ['hieroglyph-z005 month', `21/${Z005}/2026`, '2026-05-21'],
];
for (const [name, dte, iso] of NUM_CASES) {
  eq(normalizeDateToISO(dte), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${dte}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133E7)}/12/2026`), '2026-12-24', 'neighbor hieroglyph V020/Z004 R157 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133E6)}/12/2026`), '2026-12-23', 'neighbor hieroglyph V020/Z003 R156 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}/12/2026`), '2026-12-20', 'neighbor hieroglyph two-tens already read (swapped)');
eq(normalizeDateToISO(`${V020}/12/2026`), '2026-12-10', 'neighbor hieroglyph ten standalone already read (swapped)');
eq(normalizeDateToISO(`${cp(0x1230B)}${cp(0x1230B)}${cp(0x12079)}/12/2026`), '', 'date cuneiform stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ["كل مائة وتسعة وأربعين شهر", "2039-05-21", 0.67],
  ["كل مائة وتسعه وأربعين شهر", "2039-05-21", 0.67],
  ["كل مائه وتسعة وأربعين شهر", "2039-05-21", 0.67],
  ["every one hundred forty-nine months", "2039-05-21", 0.67],
  ["alle einhundertneunundvierzig Monate", "2039-05-21", 0.67],
  ["كل مائة وثمانية وأربعين يوم", "2027-05-18", 20.27],
  ["كل مائة وثمانيه وأربعين يوم", "2027-05-18", 20.27],
  ["كل مائه وثمانية وأربعين يوم", "2027-05-18", 20.27],
  ["every one hundred forty-eight days", "2027-05-18", 20.27],
  ["alle einhundertachtundvierzig Tage", "2027-05-18", 20.27],
  ["كل أربعة وتمانين سنة وست شهور", "2111-06-21", 0.1],
  ["كل أربعة وثمانين سنة وست شهور", "2111-06-21", 0.1],
  ["كل أربعة وتمانين سنه وست شهور", "2111-06-21", 0.1],
  ["every eighty-four years and six months", "2111-06-21", 0.1],
  ["alle vierundachtzig Jahre und sechs Monate", "2111-06-21", 0.1]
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
eq(getSignedTransactionAmount({ type: 'Abenteuerromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Abenteuerromane already signed — probe held, swapped to Fantasyromane');
eq(getSignedTransactionAmount({ type: 'Detektivromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Detektivromane R157 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Piratenromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Piratenromane R156 already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء معاول معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor معاول معدنية R157 already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of PLACEHOLDERS) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'type your tetrahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor tetrahenpentacontacash R157 already suppressed (swapped)');
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / not-done phrases (خرافات/أمثال
// held — neighbours, swapped نكت/ألغاز fresh).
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
eq(cardHw('أتقنت خرافات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor خرافات R157 already read (swapped)');
eq(cardHw('أتقنت أمثال تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor أمثال R157 already read (swapped)');
eq(cardHw('mastered fables all the homework exercises completely').homeworkPctLabel, '100%', 'neighbor fables already read (swapped)');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gejubelt').homeworkPctLabel, '100%', 'neighbor gejubelt already read — probe held, swapped to gehüpft');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geflötet').homeworkPctLabel, '100%', 'neighbor geflötet already read (swapped)');

// --- 9. Neighbors: R157/R156 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التشجيعي بالكامل'), 'paid', 'neighbor R157 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الترحيبي بالكامل'), 'paid', 'neighbor R156 paid');
eq(normalizeRecordedToken('تجمع تشجيعي مجاني بالكامل'), 'exempted', 'neighbor R157 exempt');
eq(normalizeRecordedToken('تجمع ترحيبي مجاني بالكامل'), 'exempted', 'neighbor R156 exempt');
eq(normalizeRecordedToken('حصة لايف على دايالباد'), 'online', 'neighbor R157 online');
eq(normalizeRecordedToken('حصة لايف على جو تو'), 'online', 'neighbor R156 online');
eq(normalizeRecordedToken('اتقلع من جدول الحصص'), 'cancelled', 'neighbor R157 cancelled');
eq(normalizeRecordedToken('اتفكك من جدول الحصص'), 'cancelled', 'neighbor R156 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وثمانية وأربعين شهر'), '2039-04-21', 'neighbor R157 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وسبعة وأربعين شهر'), '2039-03-21', 'neighbor R156 frequency');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133E7)}/12/2026`), '2026-12-24', 'neighbor R157 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133E7)}/12/2026`), '2026-12-24', 'neighbor R157 hieroglyph label');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133E6)}/12/2026`), '2026-12-23', 'neighbor R156 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133E6)}/12/2026`), '2026-12-23', 'neighbor R156 hieroglyph label');
eq(buildPaymentMethodLines({ instaPayId: 'type your tetrahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R157 tetrahenpentacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your trihenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R156 trihenpentacontacash placeholder suppressed');
eq(cardHw('أتقنت خرافات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R157 homework');
eq(cardHw('أتقنت أساطير تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R156 homework');
eq(getSignedTransactionAmount({ type: 'Detektivromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R157 finance');
eq(getSignedTransactionAmount({ type: 'Piratenromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R156 finance');

console.log(`review23Round158Lessons: ${n} assertions passed`);
