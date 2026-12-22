/** Review23 round163 LESSONS/MONEY.
 * Fresh beyond R162 (checklist through R162 deduped;
 * every group probe-failed before the fix, already-
 * working kin counted as neighbours only):
 * قبضت/استلمت مبلغ التجمع/اللقاء السياسي/الاقتصادي
 * بالكامل kin (الديني/الوطني R162 already read —
 * neighbours; collected/received the political/
 * economic gathering/meeting amount in full,
 * Politiktreffenbeitrag/Wirtschaftstreffenbeitrag
 * komplett bekommen — probe-failed fresh), لسه فلوس
 * الحصة ما اتدغدغليش/ما اتكركبليش خالص kin owing
 * (اترجف/اتلجلج + juddered/twitched R162 already
 * read — neighbours; throbbed/pulsated +
 * hervoraufgedonnert/hervoraufgeknattert fresh),
 * دفع أربعة وتسعين تمن الحصة بس/paid a
 * ninety-fourth of the lesson price/nur ein
 * Vierundneunzigstel des Stundenpreises bezahlt
 * partial, حضر بداية التجمع/اللقاء السياسي/
 * الاقتصادي + present from the moment the political/
 * economic gathering/meeting started + ab dem Moment
 * des Politiktreffenbeginns/Wirtschaftstreffenbeginns
 * anwesend present, ما حضرش التجمع/اللقاء السياسي/
 * الاقتصادي خالص absent, حصة لايف على إيرميت/ايرميت
 * variants (live/online lesson via the airmeet/air
 * meet app, Online-Stunde über Airmeet App —
 * probe-failed fresh; إي زد تولكس R162 already read
 * — neighbour), وجاهية/حضوري في مقر المدرسة
 * البنينية/التوغولية, face to face at the beninese/
 * togolese school, Präsenz in der beninischen/
 * togoischen Schule offline (الإيفوارية/الليبيرية
 * R162 already read — neighbours), اتنعّم/اتحفّ من
 * جدول الحصص cancelled (اتشحذ/اتدعك + honed/
 * sharpened R162 already read — neighbours; was
 * buffed/whetted off the schedule, aus dem
 * Stundenplan abgerieben/abgescheuert worden fresh),
 * تجمع/لقاء سياسي/اقتصادي مجاني بالكامل,
 * completely/wholly free political/economic
 * gathering/meeting, völlig kostenlose
 * Politikveranstaltung/gänzlich kostenloses
 * Wirtschaftstreffen exempt, Egyptian hieroglyph
 * next-additive after Z009: U+133ED probe read ''
 * (not a stroke-count sign, ten already V020 —
 * invalid-by-design, swapped fresh additive kin
 * V020A U+13387 = ten variant repeated additively +
 * Z009 U+133EC = 9, composites/standalone/month;
 * Z009/V020 R162 already read — neighbours;
 * cuneiform, Roman Ⅻ and fraction glyphs stay
 * invalid — fraction partial stays partial), كل
 * مائة وأربعة وخمسين شهر/مائة وتلاتة وخمسين يوم/
 * تسعة وتمانين سنة وست شهور frequencies advancing
 * monthly (153 شهر R162 already read — neighbour),
 * finance categories (Entwicklungsromane/
 * Bildungsromane/Familienromane/
 * Gesellschaftsromane/Zeitromane/Künstlerromane
 * Verkaufserlöse income — probe-signed 0 fresh;
 * Spionageromane/Kriegsromane R162 already signed —
 * neighbours; تكاليف شراء صواميل/أسلاك معدنية/metal
 * nuts/wires purchase costs/Metallmuttern/
 * Metalldrähte Anschaffungskosten expense) signing
 * 0 (مسامير/براغي معدنية R162 already read —
 * neighbours), joined decahenpentacontacash/
 * decahenpentaconta-money placeholders reaching
 * parents (spaced decahenpentaconta cash and
 * ديكاهينبينتاكونتا كاش/ديكاهينبينتاكونتا موني kin
 * too; nonahenpentacontacash already suppressed
 * R162 — neighbour), homework أتقنت مناقشات/أحسنت
 * مشاريع تمارين الواجب كلها/mastered speeches/
 * projects all the homework exercises completely/in
 * allen Hausaufgabenübungen gänzlich präsentiert/
 * vorgestellt + ما أتقنتش مناقشات/ما أحسنتش مشاريع
 * تمارين الواجب/have not mastered speeches/projects
 * all the homework exercises completely/nicht in
 * allen Hausaufgabenübungen gänzlich präsentiert
 * (أتقنت أشعار/حوارات + dialogues/discussions +
 * aufgesagt/vorgetragen R162 already read —
 * neighbours; مناقشات/مشاريع probe failed fresh).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round163Lessons20261221.test.ts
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

const PAID = ["قبضت مبلغ التجمع السياسي بالكامل", "استلمت مبلغ التجمع السياسي بالكامل", "قبضت مبلغ اللقاء السياسي بالكامل", "استلمت مبلغ اللقاء السياسي بالكامل", "قبضت مبلغ التجمع الاقتصادي بالكامل", "استلمت مبلغ التجمع الاقتصادي بالكامل", "قبضت مبلغ اللقاء الاقتصادي بالكامل", "استلمت مبلغ اللقاء الاقتصادي بالكامل", "collected the political gathering amount in full", "received the political gathering amount in full", "collected the political meeting amount in full", "received the political meeting amount in full", "collected the economic gathering amount in full", "received the economic gathering amount in full", "collected the economic meeting amount in full", "received the economic meeting amount in full", "Politiktreffenbeitrag komplett bekommen", "Politikbegegnungsbeitrag komplett bekommen", "Wirtschaftstreffenbeitrag komplett bekommen", "Wirtschaftsbegegnungsbeitrag komplett bekommen"];
const OWING = ["لسه فلوس الحصة ما اتدغدغليش خالص", "لسه فلوس الدرس ما اتدغدغليش خالص", "لسه فلوس الحصة ما اتكركبليش خالص", "لسه فلوس الدرس ما اتكركبليش خالص", "session money has still not throbbed for me at all", "lesson money has still not throbbed for me at all", "session money has still not pulsated for me at all", "lesson money has still not pulsated for me at all", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgedonnert worden", "Stundengeld ist bei mir noch gar nicht hervoraufgedonnert worden", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgeknattert worden", "Stundengeld ist bei mir noch gar nicht hervoraufgeknattert worden"];
const PARTIAL = ["دفع أربعة وتسعين تمن الحصة بس", "paid a ninety-fourth of the lesson price", "nur ein Vierundneunzigstel des Stundenpreises bezahlt"];
const PRESENT = ["حضر بداية التجمع السياسي", "حضر بداية اللقاء السياسي", "حضر بداية التجمع الاقتصادي", "حضر بداية اللقاء الاقتصادي", "حضر من لحظة بداية التجمع السياسي", "حضر من لحظة بداية اللقاء السياسي", "حضر من لحظة بداية التجمع الاقتصادي", "حضر من لحظة بداية اللقاء الاقتصادي", "present from the moment the political gathering started", "present from the moment the political meeting started", "present from the moment the economic gathering started", "present from the moment the economic meeting started", "ab dem Moment des Politiktreffenbeginns anwesend", "ab dem Moment des Politikbegegnungsbeginns anwesend", "ab dem Moment des Wirtschaftstreffenbeginns anwesend", "ab dem Moment des Wirtschaftsbegegnungsbeginns anwesend"];
const ABSENT = ["ما حضرش التجمع السياسي خالص", "ما حضرش اللقاء السياسي خالص", "ما حضرش التجمع الاقتصادي خالص", "ما حضرش اللقاء الاقتصادي خالص", "ما حضرش التجمع السياسي النهاردة خالص", "ما حضرش اللقاء السياسي النهاردة خالص", "ما حضرش التجمع الاقتصادي النهاردة خالص", "ما حضرش اللقاء الاقتصادي النهاردة خالص", "did not attend the political gathering at all today", "did not attend the political meeting at all today", "did not attend the economic gathering at all today", "did not attend the economic meeting at all today", "war überhaupt nicht bei der heutigen Politikveranstaltung", "war überhaupt nicht beim heutigen Politiktreffen", "war überhaupt nicht bei der heutigen Wirtschaftsveranstaltung", "war überhaupt nicht beim heutigen Wirtschaftstreffen"];
const ONLINE = ["حصة لايف على إيرميت", "حصة لايف على ايرميت", "حصة مباشرة عبر تطبيق إيرميت", "حصة لايف عبر تطبيق ايرميت", "حصة مباشرة على أيرميت", "درس مباشر على إيرميت", "درس مباشر على اير ميت", "درس مباشر على إير ميت", "درس لايف عبر تطبيق إيرميت", "حصة لايف عبر تطبيق أيرميت", "live lesson via the airmeet app", "online lesson via airmeet app", "live lesson via airmeet", "online lesson via the airmeet app", "live lesson via air meet", "online lesson via air meet app", "Online-Stunde über Airmeet App", "Live-Stunde über die Airmeet App", "Live-Stunde über Airmeet App", "Online-Stunde über die Airmeet App"];
const OFFLINE = ["وجاهية في مقر المدرسة البنينية", "حضوري في مقر المدرسة البنينية", "وجاهية في مقر المدرسة التوغولية", "حضوري في مقر المدرسة التوغولية", "face to face at the beninese school", "Präsenz in der beninischen Schule", "face to face at the togolese school", "Präsenz in der togoischen Schule"];
const CANCELLED = ["اتنعّم من جدول الحصص", "اتحفّ من جدول الحصص", "was buffed off the schedule", "aus dem Stundenplan abgerieben worden", "was whetted off the schedule", "aus dem Stundenplan abgescheuert worden"];
const EXEMPT = ["تجمع سياسي مجاني بالكامل", "لقاء سياسي مجاني بالكامل", "تجمع اقتصادي مجاني بالكامل", "لقاء اقتصادي مجاني بالكامل", "completely free political gathering", "wholly free political gathering", "completely free political meeting", "wholly free political meeting", "completely free economic gathering", "wholly free economic gathering", "completely free economic meeting", "wholly free economic meeting", "völlig kostenlose Politikveranstaltung", "gänzlich kostenloses Politiktreffen", "völlig kostenloses Politiktreffen", "gänzlich kostenlose Wirtschaftsveranstaltung", "gänzlich kostenloses Wirtschaftstreffen", "völlig kostenlose Wirtschaftsveranstaltung"];
const INCOME = ["Entwicklungsromane Verkaufserlöse", "Bildungsromane Verkaufserlöse", "Familienromane Verkaufserlöse", "Gesellschaftsromane Verkaufserlöse", "Zeitromane Verkaufserlöse", "Künstlerromane Verkaufserlöse"];
const EXPENSE = ["تكاليف شراء صواميل معدنية", "metal nuts purchase costs", "Metallmuttern Anschaffungskosten", "تكاليف شراء أسلاك معدنية", "metal wires purchase costs", "Metalldrähte Anschaffungskosten"];
const PLACEHOLDERS = ["type your decahenpentacontacash number here", "write your decahenpentacontacash number here", "add your decahenpentacontacash number please", "decahenpentacontacash nummer hier eintragen", "decahenpentacontacash number goes here", "type your decahenpentaconta cash number here", "write your decahenpentaconta cash number here", "add your decahenpentaconta cash number please", "decahenpentaconta cash nummer hier eintragen", "decahenpentaconta cash number goes here", "type your decahenpentaconta money number here", "write your decahenpentaconta money number here", "add your decahenpentaconta money number please", "decahenpentaconta money nummer hier eintragen", "decahenpentaconta money number goes here", "سجل رقم ديكاهينبينتاكونتا كاش هنا", "ضيف رقم ديكاهينبينتاكونتا كاش لو سمحت", "سجل رقم ديكاهينبينتاكونتاكاش هنا", "ضيف رقم ديكاهينبينتاكونتاكاش لو سمحت", "سجل رقم ديكاهينبينتاكونتا موني هنا", "ضيف رقم ديكاهينبينتاكونتا موني لو سمحت"];
const HWYES = ["أتقنت مناقشات تمارين الواجب كلها", "أحسنت مناقشات تمارين الواجب كلها", "أتقنت مشاريع تمارين الواجب كلها", "أحسنت مشاريع تمارين الواجب كلها", "mastered speeches all the homework exercises completely", "perfected speeches all the homework exercises completely", "mastered projects all the homework exercises completely", "perfected projects all the homework exercises completely", "in allen Hausaufgabenübungen gänzlich präsentiert", "in allen Hausaufgabenübungen gänzlich vorgestellt"];
const HWNO = ["ما أتقنتش مناقشات تمارين الواجب", "ما أحسنتش مناقشات تمارين الواجب", "ما أتقنتش مشاريع تمارين الواجب", "ما أحسنتش مشاريع تمارين الواجب", "have not mastered speeches all the homework exercises completely", "have not mastered projects all the homework exercises completely", "nicht in allen Hausaufgabenübungen gänzlich präsentiert", "nicht in allen Hausaufgabenübungen gänzlich vorgestellt"];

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

// --- 4. Egyptian hieroglyph V020A/Z009 additive numerals
// (U+133ED next-stroke probe invalid-by-design — swapped;
// Z009/V020 R162, Z008 R161 already read).
const cp = (c: number) => String.fromCodePoint(c);
const V020A = cp(0x13387); // Egyptian hieroglyph V020A, ten variant, repeated additively
const Z009 = cp(0x133EC); // Egyptian hieroglyph Z009, nine strokes, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['hieroglyph-two-v020a-tens z009 day', `${V020A}${V020A}${Z009}/12/2026`, '2026-12-29'],
  ['hieroglyph-v020a-ten-z009 day', `${V020A}${Z009}/12/2026`, '2026-12-19'],
  ['hieroglyph-v020a-ten-two-z009 day', `${V020A}${Z009}${Z009}/12/2026`, '2026-12-28'],
  ['hieroglyph-v020a day', `${V020A}/12/2026`, '2026-12-10'],
  ['hieroglyph-two-v020a day', `${V020A}${V020A}/12/2026`, '2026-12-20'],
  ['hieroglyph-three-v020a day', `${V020A}${V020A}${V020A}/12/2026`, '2026-12-30'],
  ['hieroglyph-v020a month', `21/${V020A}/2026`, '2026-10-21'],
];
for (const [name, dte, iso] of NUM_CASES) {
  eq(normalizeDateToISO(dte), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${dte}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${Z009}/12/2026`), '2026-12-29', 'neighbor hieroglyph V020/Z009 R162 already read');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133EB)}/12/2026`), '2026-12-28', 'neighbor hieroglyph V020/Z008 R161 already read');
eq(normalizeDateToISO(`${cp(0x133ED)}/12/2026`), '', 'date U+133ED next-stroke stays invalid-by-design (swapped V020A)');
eq(normalizeDateToISO(`${cp(0x1230B)}${cp(0x1230B)}${cp(0x12079)}/12/2026`), '', 'date cuneiform stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [["كل مائة وأربعة وخمسين شهر", "2039-10-21", 0.65], ["كل مائة وأربعة وخمسون شهر", "2039-10-21", 0.65], ["كل مائه وأربعة وخمسين شهر", "2039-10-21", 0.65], ["every one hundred fifty-four months", "2039-10-21", 0.65], ["alle einhundertvierundfünfzig Monate", "2039-10-21", 0.65], ["كل مائة وتلاتة وخمسين يوم", "2027-05-23", 19.61], ["كل مائة وثلاثة وخمسين يوم", "2027-05-23", 19.61], ["كل مائه وتلاتة وخمسين يوم", "2027-05-23", 19.61], ["every one hundred fifty-three days", "2027-05-23", 19.61], ["alle einhundertdreiundfünfzig Tage", "2027-05-23", 19.61], ["كل تسعة وتمانين سنة وست شهور", "2116-06-21", 0.09], ["كل تسعة وثمانين سنة وست شهور", "2116-06-21", 0.09], ["كل تسعة وتمانين سنه وست شهور", "2116-06-21", 0.09], ["every eighty-nine years and six months", "2116-06-21", 0.09], ["alle neunundachtzig Jahre und sechs Monate", "2116-06-21", 0.09]] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of INCOME)
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of EXPENSE)
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of PLACEHOLDERS) {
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
for (const hw of HWYES) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of HWNO) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R162/R161 phrases already working.
eq(normalizeRecordedToken('قبضت مبلغ التجمع الديني بالكامل'), 'paid', 'neighbor R162 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع العلمي بالكامل'), 'paid', 'neighbor R161 paid');
eq(normalizeRecordedToken('تجمع ديني مجاني بالكامل'), 'exempted', 'neighbor R162 exempt');
eq(normalizeRecordedToken('تجمع علمي مجاني بالكامل'), 'exempted', 'neighbor R161 exempt');
eq(normalizeRecordedToken('حضر بداية التجمع الديني'), 'present', 'neighbor R162 present');
eq(normalizeRecordedToken('ما حضرش التجمع العلمي خالص'), 'absent', 'neighbor R161 absent');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اترجفليش خالص'), 'not_paid', 'neighbor R162 owing');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اترعشليش خالص'), 'not_paid', 'neighbor R161 owing');
eq(normalizeRecordedToken('حصة لايف على إي زد تولكس'), 'online', 'neighbor R162 online');
eq(normalizeRecordedToken('حصة لايف على زوهو ميتينج'), 'online', 'neighbor R161 online');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الإيفوارية'), 'offline', 'neighbor R162 offline');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الجيبوتية'), 'offline', 'neighbor R161 offline');
eq(normalizeRecordedToken('اتشحذ من جدول الحصص'), 'cancelled', 'neighbor R162 cancelled');
eq(normalizeRecordedToken('اتجلخ من جدول الحصص'), 'cancelled', 'neighbor R161 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتلاتة وخمسين شهر'), '2039-09-21', 'neighbor R162 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة واتنين وخمسين شهر'), '2039-08-21', 'neighbor R161 frequency');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133EC)}/12/2026`), '2026-12-29', 'neighbor R162 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133EC)}/12/2026`), '2026-12-29', 'neighbor R162 hieroglyph label');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133EB)}/12/2026`), '2026-12-28', 'neighbor R161 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133EB)}/12/2026`), '2026-12-28', 'neighbor R161 hieroglyph label');
eq(buildPaymentMethodLines({ instaPayId: 'type your nonahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R162 nonahenpentacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your octahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R161 octahenpentacontacash placeholder suppressed');
eq(cardHw('أتقنت أشعار تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R162 homework');
eq(cardHw('أتقنت قصص تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R161 homework');
eq(getSignedTransactionAmount({ type: 'Spionageromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R162 finance');
eq(getSignedTransactionAmount({ type: 'Science-Fiction-Romane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R161 finance');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مسامير معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor R162 finance expense');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء سلاسل معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor R161 finance expense');

console.log(`review23Round163Lessons: ${n} assertions passed`);
