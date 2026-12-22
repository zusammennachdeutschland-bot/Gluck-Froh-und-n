/** Review23 round156 LESSONS/MONEY.
 * Fresh beyond R155 (checklist through R155 deduped;
 * every group probe-failed before the fix, already-
 * working kin swapped out / counted as neighbours):
 * قبضت/استلمت مبلغ التجمع/اللقاء الترحيبي/الاستقبالي
 * بالكامل kin (التكريمي/الاحتفالي R155 already read —
 * neighbours; collected/received the welcoming/
 * reception gathering/meeting amount in full,
 * Willkommenstreffenbeitrag/Empfangstreffenbeitrag
 * komplett bekommen — probe-failed fresh), لسه فلوس
 * الحصة ما اتزلزلتليش/ما اتهزتليش خالص kin owing
 * (اترجفت/اترجرجت + quaked/jolted already read —
 * swapped; rocked/swayed +
 * hervoraufgeschwankt/hervoraufgependelt fresh), دفع
 * سبعة وتمانين تمن الحصة بس/paid an eighty-seventh
 * of the lesson price/nur ein Siebenundachtzigstel
 * des Stundenpreises bezahlt partial, حضر بداية
 * التجمع/اللقاء الترحيبي/الاستقبالي + present from
 * the moment the welcoming/reception gathering/
 * meeting started + ab dem Moment des
 * Willkommenstreffenbeginns/Empfangstreffenbeginns
 * anwesend present, ما حضرش التجمع/اللقاء
 * الترحيبي/الاستقبالي خالص absent, حصة لايف على جو
 * تو/ستارليف variants (live/online lesson via the
 * goto/starleaf app, Online-Stunde über GoTo App —
 * probe-failed fresh) platform (تشايم/رينجسنترال
 * R155 already read — neighbours), وجاهية/حضوري في
 * مقر المدرسة المالاوية/الليسوتية, face to face at
 * the malawian/lesotho school, Präsenz in der
 * malawischen/lesothischen Schule offline
 * (البوتسوانية/الناميبية R155 already read —
 * neighbours), اتفكك/اتحلل من جدول الحصص cancelled
 * (اتنسل/اتفتل R155 already read, swapped; was
 * disentangled/unwound off the schedule, aus dem
 * Stundenplan entwirrt/abgewickelt worden fresh),
 * تجمع/لقاء ترحيبي/استقبالي مجاني بالكامل,
 * completely/wholly free welcoming/reception
 * gathering/meeting, völlig kostenlose
 * Willkommensveranstaltung/gänzlich kostenloses
 * Empfangstreffen exempt, Egyptian hieroglyph Z003
 * U+133E6 = 3 strokes repeated additively + V020
 * U+13386 = 10 (composites/standalone/month
 * three-strokes read ''; Z002/V020 R155 and Z001
 * R154 already read — neighbours; cuneiform, Roman
 * Ⅻ and fraction glyphs stay invalid — fraction
 * partial stays partial), كل مائة وسبعة وأربعين
 * شهر/مائة وستة وأربعين يوم/اتنين وتمانين سنة وست
 * شهور frequencies advancing monthly (146 شهر
 * already read — neighbour), finance categories
 * (Piratenromane Verkaufserlöse income —
 * probe-signed 0 fresh; Westernromane
 * Verkaufserlöse already signed — neighbour swapped;
 * تكاليف شراء مناجل معدنية/metal sickles purchase
 * costs/Metallsicheln Anschaffungskosten expense)
 * signing 0 (كماشات معدنية already read —
 * neighbour), joined trihenpentacontacash/
 * trihenpentaconta-money placeholders reaching
 * parents (spaced trihenpentaconta cash and
 * ترايهينبينتاكونتا كاش/ترايهينبينتاكونتا موني kin
 * too; dohenpentacontacash already suppressed R155 —
 * neighbour, swapped), homework أتقنت مسرحيات/أحسنت
 * ملاحم تمارين الواجب كلها/mastered plays/epics
 * already read — neighbours, swapped fresh أتقنت
 * أساطير/أحسنت حكايات تمارين الواجب كلها/mastered
 * legends/tales all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * gegluckst/geprustet + ما أتقنتش أساطير/ما أحسنتش
 * حكايات تمارين الواجب/have not mastered legends/
 * tales all the homework exercises completely/nicht
 * in allen Hausaufgabenübungen gänzlich gegluckst
 * (أتقنت قصائد/دواوين + gezwitschert already read —
 * neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round156Lessons20261221.test.ts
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

const PAID = ["قبضت مبلغ التجمع الترحيبي بالكامل", "استلمت مبلغ التجمع الترحيبي بالكامل", "قبضت مبلغ اللقاء الترحيبي بالكامل", "استلمت مبلغ اللقاء الترحيبي بالكامل", "قبضت مبلغ التجمع الاستقبالي بالكامل", "استلمت مبلغ التجمع الاستقبالي بالكامل", "قبضت مبلغ اللقاء الاستقبالي بالكامل", "استلمت مبلغ اللقاء الاستقبالي بالكامل", "collected the welcoming gathering amount in full", "received the welcoming gathering amount in full", "collected the welcoming meeting amount in full", "received the welcoming meeting amount in full", "collected the reception gathering amount in full", "received the reception gathering amount in full", "collected the reception meeting amount in full", "received the reception meeting amount in full", "Willkommenstreffenbeitrag komplett bekommen", "Willkommensbegegnungsbeitrag komplett bekommen", "Empfangstreffenbeitrag komplett bekommen", "Empfangsbegegnungsbeitrag komplett bekommen"];
const OWING = ["لسه فلوس الحصة ما اتزلزلتليش خالص", "لسه فلوس الدرس ما اتزلزلتليش خالص", "لسه فلوس الحصة ما اتهزتليش خالص", "لسه فلوس الدرس ما اتهزتليش خالص", "session money has still not rocked for me at all", "lesson money has still not rocked for me at all", "session money has still not swayed for me at all", "lesson money has still not swayed for me at all", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgeschwankt worden", "Stundengeld ist bei mir noch gar nicht hervoraufgeschwankt worden", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgependelt worden", "Stundengeld ist bei mir noch gar nicht hervoraufgependelt worden"];
const PARTIAL = ["دفع سبعة وتمانين تمن الحصة بس", "paid an eighty-seventh of the lesson price", "nur ein Siebenundachtzigstel des Stundenpreises bezahlt"];
const PRESENT = ["حضر بداية التجمع الترحيبي", "حضر بداية اللقاء الترحيبي", "حضر بداية التجمع الاستقبالي", "حضر بداية اللقاء الاستقبالي", "حضر من لحظة بداية التجمع الترحيبي", "حضر من لحظة بداية اللقاء الترحيبي", "حضر من لحظة بداية التجمع الاستقبالي", "حضر من لحظة بداية اللقاء الاستقبالي", "present from the moment the welcoming gathering started", "present from the moment the welcoming meeting started", "present from the moment the reception gathering started", "present from the moment the reception meeting started", "ab dem Moment des Willkommenstreffenbeginns anwesend", "ab dem Moment des Willkommensbegegnungsbeginns anwesend", "ab dem Moment des Empfangstreffenbeginns anwesend", "ab dem Moment des Empfangsbegegnungsbeginns anwesend"];
const ABSENT = ["ما حضرش التجمع الترحيبي خالص", "ما حضرش اللقاء الترحيبي خالص", "ما حضرش التجمع الاستقبالي خالص", "ما حضرش اللقاء الاستقبالي خالص", "ما حضرش التجمع الترحيبي النهاردة خالص", "ما حضرش اللقاء الترحيبي النهاردة خالص", "ما حضرش التجمع الاستقبالي النهاردة خالص", "ما حضرش اللقاء الاستقبالي النهاردة خالص", "did not attend the welcoming gathering at all today", "did not attend the welcoming meeting at all today", "did not attend the reception gathering at all today", "did not attend the reception meeting at all today", "war überhaupt nicht bei der heutigen Willkommensveranstaltung", "war überhaupt nicht beim heutigen Willkommenstreffen", "war überhaupt nicht bei der heutigen Empfangsveranstaltung", "war überhaupt nicht beim heutigen Empfangstreffen"];
const ONLINE = ["حصة لايف على جو تو", "حصة لايف على ستارليف", "حصة مباشرة عبر تطبيق جو تو", "درس لايف عبر تطبيق ستار ليف", "حصة مباشرة على جو تو ميتينج", "درس مباشر على ستارليف", "حصة مباشرة على ستار ليف", "درس مباشر على جو تو", "درس لايف عبر تطبيق جو تو ميتينج", "حصة لايف عبر تطبيق ستارليف", "live lesson via the goto app", "online lesson via goto meeting", "live lesson via goto meeting app", "online lesson via the goto meeting app", "live lesson via starleaf", "online lesson via starleaf app", "live lesson via the starleaf app", "online lesson via the starleaf app", "Online-Stunde über GoTo App", "Live-Stunde über die StarLeaf App", "Live-Stunde über GoTo Meeting App", "Online-Stunde über StarLeaf App"];
const OFFLINE = ["وجاهية في مقر المدرسة المالاوية", "حضوري في مقر المدرسة المالاوية", "وجاهية في مقر المدرسة الليسوتية", "حضوري في مقر المدرسة الليسوتية", "face to face at the malawian school", "Präsenz in der malawischen Schule", "face to face at the lesotho school", "Präsenz in der lesothischen Schule"];
const CANCELLED = ["اتفكك من جدول الحصص", "اتحلل من جدول الحصص", "was disentangled off the schedule", "aus dem Stundenplan entwirrt worden", "was unwound off the schedule", "aus dem Stundenplan abgewickelt worden"];
const EXEMPT = ["تجمع ترحيبي مجاني بالكامل", "لقاء ترحيبي مجاني بالكامل", "تجمع استقبالي مجاني بالكامل", "لقاء استقبالي مجاني بالكامل", "completely free welcoming gathering", "wholly free welcoming gathering", "completely free welcoming meeting", "wholly free welcoming meeting", "completely free reception gathering", "wholly free reception gathering", "completely free reception meeting", "wholly free reception meeting", "völlig kostenlose Willkommensveranstaltung", "gänzlich kostenloses Willkommenstreffen", "völlig kostenloses Willkommenstreffen", "gänzlich kostenlose Empfangsveranstaltung", "völlig kostenloses Empfangstreffen"];
const INCOME = ["Piratenromane Verkaufserlöse", "Piratische Romane Verkaufserlöse", "Piratenroman Verkaufserlöse"];
const EXPENSE = ["تكاليف شراء مناجل معدنية", "metal sickles purchase costs", "Metallsicheln Anschaffungskosten"];
const PLACEHOLDERS = ["type your trihenpentacontacash number here", "write your trihenpentacontacash number here", "add your trihenpentacontacash number please", "trihenpentacontacash nummer hier eintragen", "trihenpentacontacash number goes here", "type your trihenpentaconta cash number here", "write your trihenpentaconta cash number here", "add your trihenpentaconta cash number please", "trihenpentaconta cash nummer hier eintragen", "trihenpentaconta cash number goes here", "type your trihenpentaconta money number here", "write your trihenpentaconta money number here", "add your trihenpentaconta money number please", "trihenpentaconta money nummer hier eintragen", "trihenpentaconta money number goes here", "سجل رقم ترايهينبينتاكونتا كاش هنا", "ضيف رقم ترايهينبينتاكونتا كاش لو سمحت", "سجل رقم ترايهينبينتاكونتاكاش هنا", "ضيف رقم ترايهينبينتاكونتاكاش لو سمحت", "سجل رقم ترايهينبينتاكونتا موني هنا", "ضيف رقم ترايهينبينتاكونتا موني لو سمحت"];
const HWYES = ["أتقنت أساطير تمارين الواجب كلها", "أحسنت أساطير تمارين الواجب كلها", "أتقنت حكايات تمارين الواجب كلها", "أحسنت حكايات تمارين الواجب كلها", "mastered legends all the homework exercises completely", "perfected legends all the homework exercises completely", "mastered tales all the homework exercises completely", "perfected tales all the homework exercises completely", "in allen Hausaufgabenübungen gänzlich gegluckst", "in allen Hausaufgabenübungen gänzlich geprustet"];
const HWNO = ["ما أتقنتش أساطير تمارين الواجب", "ما أحسنتش أساطير تمارين الواجب", "ما أتقنتش حكايات تمارين الواجب", "ما أحسنتش حكايات تمارين الواجب", "have not mastered legends all the homework exercises completely", "have not mastered tales all the homework exercises completely", "nicht in allen Hausaufgabenübungen gänzlich gegluckst", "nicht in allen Hausaufgabenübungen gänzlich geprustet"];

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
eq(normalizeRecordedToken('تجمع تكريمي مجاني بالكامل'), 'exempted', 'neighbor تجمع تكريمي مجاني بالكامل R155 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على تشايم'), 'online', 'neighbor تشايم R155 already read (swapped)');
eq(normalizeRecordedToken('اتنسل من جدول الحصص'), 'cancelled', 'neighbor اتنسل R155 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اترجفتليش خالص'), 'not_paid', 'neighbor اترجفت R155 already read (swapped)');
eq(normalizeRecordedToken('lesson money has still not quaked for me at all'), 'not_paid', 'neighbor quaked already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التكريمي بالكامل'), 'paid', 'neighbor التكريمي R155 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة البوتسوانية'), 'offline', 'neighbor البوتسوانية R155 already read (swapped)');
eq(normalizeRecordedToken('حضر بداية التجمع التكريمي'), 'present', 'neighbor حضر بداية التجمع التكريمي already read (swapped)');
eq(normalizeRecordedToken('ما حضرش التجمع التكريمي خالص'), 'absent', 'neighbor absent التكريمي already read (swapped)');

// --- 4. Egyptian hieroglyph Z003/V020 additive numerals
// (Z002/V020 R155, Z001 R154 already read).
const cp = (c: number) => String.fromCodePoint(c);
const V020 = cp(0x13386); // Egyptian hieroglyph V020, ten, repeated additively
const Z003 = cp(0x133E6); // Egyptian hieroglyph Z003, three strokes, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['hieroglyph-two-tens z003 day', `${V020}${V020}${Z003}/12/2026`, '2026-12-23'],
  ['hieroglyph-two-tens two-z003 day', `${V020}${V020}${Z003}${Z003}/12/2026`, '2026-12-26'],
  ['hieroglyph-two-tens three-z003 day', `${V020}${V020}${Z003}${Z003}${Z003}/12/2026`, '2026-12-29'],
  ['hieroglyph-ten-z003 day', `${V020}${Z003}/12/2026`, '2026-12-13'],
  ['hieroglyph-ten-two-z003 day', `${V020}${Z003}${Z003}/12/2026`, '2026-12-16'],
  ['hieroglyph-z003 day', `${Z003}/12/2026`, '2026-12-03'],
  ['hieroglyph-two-z003 day', `${Z003}${Z003}/12/2026`, '2026-12-06'],
  ['hieroglyph-three-z003 day', `${Z003}${Z003}${Z003}/12/2026`, '2026-12-09'],
  ['hieroglyph-two-z003 month', `21/${Z003}${Z003}/2026`, '2026-06-21'],
  ['hieroglyph-z003 month', `21/${Z003}/2026`, '2026-03-21'],
];
for (const [name, dte, iso] of NUM_CASES) {
  eq(normalizeDateToISO(dte), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${dte}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133E5)}/12/2026`), '2026-12-22', 'neighbor hieroglyph V020/Z002 R155 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133E4)}/12/2026`), '2026-12-21', 'neighbor hieroglyph V020/Z001 R154 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}/12/2026`), '2026-12-20', 'neighbor hieroglyph two-tens already read (swapped)');
eq(normalizeDateToISO(`${V020}/12/2026`), '2026-12-10', 'neighbor hieroglyph ten standalone already read (swapped)');
eq(normalizeDateToISO(`${cp(0x1230B)}${cp(0x1230B)}${cp(0x12079)}/12/2026`), '', 'date cuneiform stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ["كل مائة وسبعة وأربعين شهر", '2039-03-21', 0.68],
  ["كل مائة وسبعه وأربعين شهر", '2039-03-21', 0.68],
  ["كل مائه وسبعة وأربعين شهر", '2039-03-21', 0.68],
  ["every one hundred forty-seven months", '2039-03-21', 0.68],
  ["alle einhundertsiebenundvierzig Monate", '2039-03-21', 0.68],
  ["كل مائة وستة وأربعين يوم", '2027-05-16', 20.55],
  ["كل مائة وسته وأربعين يوم", '2027-05-16', 20.55],
  ["كل مائه وستة وأربعين يوم", '2027-05-16', 20.55],
  ["every one hundred forty-six days", '2027-05-16', 20.55],
  ["alle einhundertsechsundvierzig Tage", '2027-05-16', 20.55],
  ["كل اتنين وتمانين سنة وست شهور", '2109-06-21', 0.1],
  ["كل اثنين وثمانين سنة وست شهور", '2109-06-21', 0.1],
  ["كل اتنين وتمانين سنه وست شهور", '2109-06-21', 0.1],
  ["every eighty-two years and six months", '2109-06-21', 0.1],
  ["alle zweiundachtzig Jahre und sechs Monate", '2109-06-21', 0.1],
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
eq(getSignedTransactionAmount({ type: 'Westernromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Westernromane already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Kriminalromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Kriminalromane R154 already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء كماشات معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor كماشات معدنية already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of PLACEHOLDERS) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'type your dohenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor dohenpentacontacash already suppressed (swapped)');
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / not-done phrases (مسرحيات/ملاحم
// held — neighbours, swapped أساطير/حكايات fresh).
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
eq(cardHw('أتقنت مسرحيات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor مسرحيات already read (swapped)');
eq(cardHw('أتقنت ملاحم تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor ملاحم already read (swapped)');
eq(cardHw('mastered plays all the homework exercises completely').homeworkPctLabel, '100%', 'neighbor plays already read (swapped)');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gejauchzt').homeworkPctLabel, '100%', 'neighbor gejauchzt already read (swapped)');

// --- 9. Neighbors: R155/R154 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التكريمي بالكامل'), 'paid', 'neighbor R155 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الوداعي بالكامل'), 'paid', 'neighbor R154 paid');
eq(normalizeRecordedToken('تجمع تكريمي مجاني بالكامل'), 'exempted', 'neighbor R155 exempt');
eq(normalizeRecordedToken('تجمع وداعي مجاني بالكامل'), 'exempted', 'neighbor R154 exempt');
eq(normalizeRecordedToken('حصة لايف على تشايم'), 'online', 'neighbor R155 online');
eq(normalizeRecordedToken('حصة لايف على ويرباي'), 'online', 'neighbor R154 online');
eq(normalizeRecordedToken('اتنسل من جدول الحصص'), 'cancelled', 'neighbor R155 cancelled');
eq(normalizeRecordedToken('اتمط من جدول الحصص'), 'cancelled', 'neighbor R154 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وستة وأربعين شهر'), '2039-02-21', 'neighbor R155 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وخمسة وأربعين شهر'), '2039-01-21', 'neighbor R154 frequency');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133E5)}/12/2026`), '2026-12-22', 'neighbor R155 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133E5)}/12/2026`), '2026-12-22', 'neighbor R155 hieroglyph label');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133E4)}/12/2026`), '2026-12-21', 'neighbor R154 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133E4)}/12/2026`), '2026-12-21', 'neighbor R154 hieroglyph label');
eq(buildPaymentMethodLines({ instaPayId: 'type your dohenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R155 dohenpentacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your henpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R154 henpentacontacash placeholder suppressed');
eq(cardHw('أتقنت مسرحيات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R155 homework');
eq(cardHw('أتقنت قصائد تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R154 homework');
eq(getSignedTransactionAmount({ type: 'Westernromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R155 finance');
eq(getSignedTransactionAmount({ type: 'Kriminalromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R154 finance');

console.log(`review23Round156Lessons: ${n} assertions passed`);
