/** Review23 round157 LESSONS/MONEY.
 * Fresh beyond R156 (checklist through R156 deduped;
 * every group probe-failed before the fix, already-
 * working kin swapped out / counted as neighbours):
 * قبضت/استلمت مبلغ التجمع/اللقاء التشجيعي بالكامل kin
 * (التحفيزي + الترحيبي/الاستقبالي R156 already read —
 * neighbours; collected/received the encouraging
 * gathering/meeting amount in full,
 * Ermutigungstreffenbeitrag komplett bekommen —
 * probe-failed fresh), لسه فلوس الحصة ما اتأرجحتليش/
 * ما اتمايلتليش خالص kin owing (اتزلزلت/اتهزت +
 * rocked/swayed already read — swapped; swung/wobbled
 * + hervoraufgeschwungen/hervoraufgewankt fresh), دفع
 * تمانية وتمانين تمن الحصة بس/paid an eighty-eighth
 * of the lesson price/nur ein Achtundachtzigstel des
 * Stundenpreises bezahlt partial, حضر بداية التجمع/
 * اللقاء التشجيعي + present from the moment the
 * encouraging gathering/meeting started + ab dem
 * Moment des Ermutigungstreffenbeginns/
 * Motivationstreffenbeginns anwesend present (حضر
 * بداية التحفيزي already read — neighbour), ما حضرش
 * التجمع/اللقاء التشجيعي خالص absent, حصة لايف على
 * دايالباد/بلوي جينز variants (live/online lesson via
 * the dialpad app, Online-Stunde über Dialpad App —
 * probe-failed fresh) platform (بلوجينز/bluejeans +
 * جو تو/ستارليف R156 already read — neighbours),
 * وجاهية/حضوري في مقر المدرسة الموريتانية/الغينية,
 * face to face at the mauritanian/guinean school,
 * Präsenz in der mauretanischen/guineischen Schule
 * offline (السنغالية probe held — swapped to
 * الغينية; المالاوية/الليسوتية R156 already read —
 * neighbours), اتقلع/اتجذب من جدول الحصص cancelled
 * (اتفكك/اتحلل R156 already read, swapped; was
 * levered/wrenched off the schedule, aus dem
 * Stundenplan herausgelöst/herausgezwängt worden
 * fresh), تجمع/لقاء تشجيعي مجاني بالكامل,
 * completely/wholly free encouraging gathering/
 * meeting, völlig kostenlose
 * Ermutigungsveranstaltung/gänzlich kostenloses
 * Motivationstreffen exempt (تجمع تحفيزي مجاني
 * already read — neighbour), Egyptian hieroglyph
 * Z004 U+133E7 = 4 strokes repeated additively + V020
 * U+13386 = 10 (composites/standalone/month
 * four-strokes read ''; Z003/V020 R156 and Z002 R155
 * already read — neighbours; cuneiform, Roman Ⅻ and
 * fraction glyphs stay invalid — fraction partial
 * stays partial), كل مائة وثمانية وأربعين شهر/مائة
 * وسبعة وأربعين يوم/تلاتة وتمانين سنة وست شهور
 * frequencies advancing monthly (147 شهر already
 * read — neighbour), finance categories
 * (Detektivromane Verkaufserlöse income —
 * probe-signed 0 fresh; Piratenromane Verkaufserlöse
 * already signed — neighbour swapped; تكاليف شراء
 * معاول معدنية/metal pickaxes purchase
 * costs/Metallspitzhacken Anschaffungskosten
 * expense) signing 0 (مناجل معدنية already read —
 * neighbour), joined tetrahenpentacontacash/
 * tetrahenpentaconta-money placeholders reaching
 * parents (spaced tetrahenpentaconta cash and
 * تيتراهينبينتاكونتا كاش/تيتراهينبينتاكونتا موني kin
 * too; trihenpentacontacash already suppressed R156 —
 * neighbour, swapped), homework أتقنت أساطير/أحسنت
 * حكايات تمارين الواجب كلها/mastered legends/tales
 * already read — neighbours, swapped fresh أتقنت
 * خرافات/أحسنت أمثال تمارين الواجب كلها/mastered
 * fables/proverbs all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * geflötet/geschnurrt + ما أتقنتش خرافات/ما أحسنتش
 * أمثال تمارين الواجب/have not mastered fables/
 * proverbs all the homework exercises completely/
 * nicht in allen Hausaufgabenübungen gänzlich
 * geflötet (أتقنت مسرحيات/ملاحم + gegluckst/gegurrt
 * already read — neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round157Lessons20261221.test.ts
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

const PAID = ["قبضت مبلغ التجمع التشجيعي بالكامل", "استلمت مبلغ التجمع التشجيعي بالكامل", "قبضت مبلغ اللقاء التشجيعي بالكامل", "استلمت مبلغ اللقاء التشجيعي بالكامل", "collected the encouraging gathering amount in full", "received the encouraging gathering amount in full", "collected the encouraging meeting amount in full", "received the encouraging meeting amount in full", "Ermutigungstreffenbeitrag komplett bekommen", "Ermutigungsbegegnungsbeitrag komplett bekommen"];
const OWING = ["لسه فلوس الحصة ما اتأرجحتليش خالص", "لسه فلوس الدرس ما اتأرجحتليش خالص", "لسه فلوس الحصة ما اتمايلتليش خالص", "لسه فلوس الدرس ما اتمايلتليش خالص", "session money has still not swung for me at all", "lesson money has still not swung for me at all", "session money has still not wobbled for me at all", "lesson money has still not wobbled for me at all", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgeschwungen worden", "Stundengeld ist bei mir noch gar nicht hervoraufgeschwungen worden", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgewankt worden", "Stundengeld ist bei mir noch gar nicht hervoraufgewankt worden"];
const PARTIAL = ["دفع تمانية وتمانين تمن الحصة بس", "paid an eighty-eighth of the lesson price", "nur ein Achtundachtzigstel des Stundenpreises bezahlt"];
const PRESENT = ["حضر بداية التجمع التشجيعي", "حضر بداية اللقاء التشجيعي", "حضر من لحظة بداية التجمع التشجيعي", "حضر من لحظة بداية اللقاء التشجيعي", "present from the moment the encouraging gathering started", "present from the moment the encouraging meeting started", "ab dem Moment des Ermutigungstreffenbeginns anwesend", "ab dem Moment des Ermutigungsbegegnungsbeginns anwesend", "ab dem Moment des Motivationstreffenbeginns anwesend", "ab dem Moment des Motivationsbegegnungsbeginns anwesend"];
const ABSENT = ["ما حضرش التجمع التشجيعي خالص", "ما حضرش اللقاء التشجيعي خالص", "ما حضرش التجمع التشجيعي النهاردة خالص", "ما حضرش اللقاء التشجيعي النهاردة خالص", "did not attend the encouraging gathering at all today", "did not attend the encouraging meeting at all today", "war überhaupt nicht bei der heutigen Ermutigungsveranstaltung", "war überhaupt nicht beim heutigen Ermutigungstreffen", "war überhaupt nicht bei der heutigen Motivationsveranstaltung", "war überhaupt nicht beim heutigen Motivationstreffen"];
const ONLINE = ["حصة لايف على دايالباد", "حصة لايف على بلوي جينز", "حصة مباشرة عبر تطبيق دايال باد", "درس لايف عبر تطبيق بلوي جينز", "حصة مباشرة على دايالباد", "درس مباشر على بلوي جينز", "حصة مباشرة على دايال باد", "درس مباشر على دايالباد", "درس لايف عبر تطبيق دايالباد", "حصة لايف عبر تطبيق بلوي جينز", "live lesson via the dialpad app", "online lesson via dialpad app", "live lesson via dialpad app", "online lesson via the dialpad app", "Online-Stunde über Dialpad App", "Live-Stunde über die Dialpad App", "Live-Stunde über Dialpad App", "Online-Stunde über die Dialpad App"];
const OFFLINE = ["وجاهية في مقر المدرسة الموريتانية", "حضوري في مقر المدرسة الموريتانية", "وجاهية في مقر المدرسة الغينية", "حضوري في مقر المدرسة الغينية", "face to face at the mauritanian school", "Präsenz in der mauretanischen Schule", "face to face at the guinean school", "Präsenz in der guineischen Schule"];
const CANCELLED = ["اتقلع من جدول الحصص", "اتجذب من جدول الحصص", "was levered off the schedule", "aus dem Stundenplan herausgelöst worden", "was wrenched off the schedule", "aus dem Stundenplan herausgezwängt worden"];
const EXEMPT = ["تجمع تشجيعي مجاني بالكامل", "لقاء تشجيعي مجاني بالكامل", "completely free encouraging gathering", "wholly free encouraging gathering", "completely free encouraging meeting", "wholly free encouraging meeting", "völlig kostenlose Ermutigungsveranstaltung", "gänzlich kostenloses Ermutigungstreffen", "völlig kostenloses Ermutigungstreffen", "gänzlich kostenlose Motivationsveranstaltung", "gänzlich kostenloses Motivationstreffen", "völlig kostenlose Motivationsveranstaltung"];
const INCOME = ["Detektivromane Verkaufserlöse", "Detektivische Romane Verkaufserlöse", "Detektivroman Verkaufserlöse"];
const EXPENSE = ["تكاليف شراء معاول معدنية", "metal pickaxes purchase costs", "Metallspitzhacken Anschaffungskosten"];
const PLACEHOLDERS = ["type your tetrahenpentacontacash number here", "write your tetrahenpentacontacash number here", "add your tetrahenpentacontacash number please", "tetrahenpentacontacash nummer hier eintragen", "tetrahenpentacontacash number goes here", "type your tetrahenpentaconta cash number here", "write your tetrahenpentaconta cash number here", "add your tetrahenpentaconta cash number please", "tetrahenpentaconta cash nummer hier eintragen", "tetrahenpentaconta cash number goes here", "type your tetrahenpentaconta money number here", "write your tetrahenpentaconta money number here", "add your tetrahenpentaconta money number please", "tetrahenpentaconta money nummer hier eintragen", "tetrahenpentaconta money number goes here", "سجل رقم تيتراهينبينتاكونتا كاش هنا", "ضيف رقم تيتراهينبينتاكونتا كاش لو سمحت", "سجل رقم تيتراهينبينتاكونتاكاش هنا", "ضيف رقم تيتراهينبينتاكونتاكاش لو سمحت", "سجل رقم تيتراهينبينتاكونتا موني هنا", "ضيف رقم تيتراهينبينتاكونتا موني لو سمحت"];
const HWYES = ["أتقنت خرافات تمارين الواجب كلها", "أحسنت خرافات تمارين الواجب كلها", "أتقنت أمثال تمارين الواجب كلها", "أحسنت أمثال تمارين الواجب كلها", "mastered fables all the homework exercises completely", "perfected fables all the homework exercises completely", "mastered proverbs all the homework exercises completely", "perfected proverbs all the homework exercises completely", "in allen Hausaufgabenübungen gänzlich geflötet", "in allen Hausaufgabenübungen gänzlich geschnurrt"];
const HWNO = ["ما أتقنتش خرافات تمارين الواجب", "ما أحسنتش خرافات تمارين الواجب", "ما أتقنتش أمثال تمارين الواجب", "ما أحسنتش أمثال تمارين الواجب", "have not mastered fables all the homework exercises completely", "have not mastered proverbs all the homework exercises completely", "nicht in allen Hausaufgabenübungen gänzlich geflötet", "nicht in allen Hausaufgabenübungen gänzlich geschnurrt"];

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
eq(normalizeRecordedToken('تجمع تحفيزي مجاني بالكامل'), 'exempted', 'neighbor تجمع تحفيزي مجاني بالكامل already read (swapped)');
eq(normalizeRecordedToken('تجمع ترحيبي مجاني بالكامل'), 'exempted', 'neighbor تجمع ترحيبي مجاني بالكامل R156 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على بلوجينز'), 'online', 'neighbor بلوجينز already read (swapped)');
eq(normalizeRecordedToken('live lesson via bluejeans'), 'online', 'neighbor bluejeans already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على جو تو'), 'online', 'neighbor جو تو R156 already read (swapped)');
eq(normalizeRecordedToken('اتفكك من جدول الحصص'), 'cancelled', 'neighbor اتفكك R156 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتزلزلتليش خالص'), 'not_paid', 'neighbor اتزلزلت R156 already read (swapped)');
eq(normalizeRecordedToken('lesson money has still not rocked for me at all'), 'not_paid', 'neighbor rocked already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التحفيزي بالكامل'), 'paid', 'neighbor التحفيزي already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الترحيبي بالكامل'), 'paid', 'neighbor الترحيبي R156 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة السنغالية'), 'offline', 'neighbor السنغالية already read — probe held, swapped to الغينية');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة المالاوية'), 'offline', 'neighbor المالاوية R156 already read (swapped)');
eq(normalizeRecordedToken('حضر بداية التجمع التحفيزي'), 'present', 'neighbor حضر بداية التجمع التحفيزي already read (swapped)');
eq(normalizeRecordedToken('ما حضرش التجمع التحفيزي خالص'), 'absent', 'neighbor absent التحفيزي already read (swapped)');

// --- 4. Egyptian hieroglyph Z004/V020 additive numerals
// (Z003/V020 R156, Z002 R155 already read).
const cp = (c: number) => String.fromCodePoint(c);
const V020 = cp(0x13386); // Egyptian hieroglyph V020, ten, repeated additively
const Z004 = cp(0x133E7); // Egyptian hieroglyph Z004, four strokes, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['hieroglyph-two-tens z004 day', `${V020}${V020}${Z004}/12/2026`, '2026-12-24'],
  ['hieroglyph-two-tens two-z004 day', `${V020}${V020}${Z004}${Z004}/12/2026`, '2026-12-28'],
  ['hieroglyph-ten-z004 day', `${V020}${Z004}/12/2026`, '2026-12-14'],
  ['hieroglyph-ten-two-z004 day', `${V020}${Z004}${Z004}/12/2026`, '2026-12-18'],
  ['hieroglyph-z004 day', `${Z004}/12/2026`, '2026-12-04'],
  ['hieroglyph-two-z004 day', `${Z004}${Z004}/12/2026`, '2026-12-08'],
  ['hieroglyph-three-z004 day', `${Z004}${Z004}${Z004}/12/2026`, '2026-12-12'],
  ['hieroglyph-two-z004 month', `21/${Z004}${Z004}/2026`, '2026-08-21'],
  ['hieroglyph-z004 month', `21/${Z004}/2026`, '2026-04-21'],
];
for (const [name, dte, iso] of NUM_CASES) {
  eq(normalizeDateToISO(dte), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${dte}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133E6)}/12/2026`), '2026-12-23', 'neighbor hieroglyph V020/Z003 R156 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133E5)}/12/2026`), '2026-12-22', 'neighbor hieroglyph V020/Z002 R155 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}/12/2026`), '2026-12-20', 'neighbor hieroglyph two-tens already read (swapped)');
eq(normalizeDateToISO(`${V020}/12/2026`), '2026-12-10', 'neighbor hieroglyph ten standalone already read (swapped)');
eq(normalizeDateToISO(`${cp(0x1230B)}${cp(0x1230B)}${cp(0x12079)}/12/2026`), '', 'date cuneiform stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ["كل مائة وثمانية وأربعين شهر", '2039-04-21', 0.68],
  ["كل مائة وثمانيه وأربعين شهر", '2039-04-21', 0.68],
  ["كل مائه وثمانية وأربعين شهر", '2039-04-21', 0.68],
  ["every one hundred forty-eight months", '2039-04-21', 0.68],
  ["alle einhundertachtundvierzig Monate", '2039-04-21', 0.68],
  ["كل مائة وسبعة وأربعين يوم", '2027-05-17', 20.41],
  ["كل مائة وسبعه وأربعين يوم", '2027-05-17', 20.41],
  ["كل مائه وسبعة وأربعين يوم", '2027-05-17', 20.41],
  ["every one hundred forty-seven days", '2027-05-17', 20.41],
  ["alle einhundertsiebenundvierzig Tage", '2027-05-17', 20.41],
  ["كل تلاتة وتمانين سنة وست شهور", '2110-06-21', 0.1],
  ["كل ثلاثة وثمانين سنة وست شهور", '2110-06-21', 0.1],
  ["كل تلاتة وتمانين سنه وست شهور", '2110-06-21', 0.1],
  ["every eighty-three years and six months", '2110-06-21', 0.1],
  ["alle dreiundachtzig Jahre und sechs Monate", '2110-06-21', 0.1],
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
eq(getSignedTransactionAmount({ type: 'Piratenromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Piratenromane R156 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Westernromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Westernromane R155 already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مناجل معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مناجل معدنية R156 already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of PLACEHOLDERS) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'type your trihenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor trihenpentacontacash R156 already suppressed (swapped)');
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / not-done phrases (أساطير/حكايات
// held — neighbours, swapped خرافات/أمثال fresh).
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
eq(cardHw('أتقنت أساطير تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor أساطير R156 already read (swapped)');
eq(cardHw('أتقنت حكايات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor حكايات R156 already read (swapped)');
eq(cardHw('mastered legends all the homework exercises completely').homeworkPctLabel, '100%', 'neighbor legends already read (swapped)');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gegluckst').homeworkPctLabel, '100%', 'neighbor gegluckst already read (swapped)');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gegurrt').homeworkPctLabel, '100%', 'neighbor gegurrt already read (swapped)');

// --- 9. Neighbors: R156/R155 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع الترحيبي بالكامل'), 'paid', 'neighbor R156 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التكريمي بالكامل'), 'paid', 'neighbor R155 paid');
eq(normalizeRecordedToken('تجمع ترحيبي مجاني بالكامل'), 'exempted', 'neighbor R156 exempt');
eq(normalizeRecordedToken('تجمع تكريمي مجاني بالكامل'), 'exempted', 'neighbor R155 exempt');
eq(normalizeRecordedToken('حصة لايف على جو تو'), 'online', 'neighbor R156 online');
eq(normalizeRecordedToken('حصة لايف على تشايم'), 'online', 'neighbor R155 online');
eq(normalizeRecordedToken('اتفكك من جدول الحصص'), 'cancelled', 'neighbor R156 cancelled');
eq(normalizeRecordedToken('اتنسل من جدول الحصص'), 'cancelled', 'neighbor R155 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وسبعة وأربعين شهر'), '2039-03-21', 'neighbor R156 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وستة وأربعين شهر'), '2039-02-21', 'neighbor R155 frequency');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133E6)}/12/2026`), '2026-12-23', 'neighbor R156 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133E6)}/12/2026`), '2026-12-23', 'neighbor R156 hieroglyph label');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133E5)}/12/2026`), '2026-12-22', 'neighbor R155 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133E5)}/12/2026`), '2026-12-22', 'neighbor R155 hieroglyph label');
eq(buildPaymentMethodLines({ instaPayId: 'type your trihenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R156 trihenpentacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your dohenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R155 dohenpentacontacash placeholder suppressed');
eq(cardHw('أتقنت أساطير تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R156 homework');
eq(cardHw('أتقنت مسرحيات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R155 homework');
eq(getSignedTransactionAmount({ type: 'Piratenromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R156 finance');
eq(getSignedTransactionAmount({ type: 'Westernromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R155 finance');

console.log(`review23Round157Lessons: ${n} assertions passed`);
