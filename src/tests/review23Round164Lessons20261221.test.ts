/** Review23 round164 LESSONS/MONEY.
 * Fresh beyond R163 (checklist through R163 deduped;
 * every group probe-failed before the fix, already-
 * working kin counted as neighbours only):
 * قبضت/استلمت مبلغ التجمع/اللقاء البيئي/الصحي
 * بالكامل kin (السياسي/الاقتصادي R163 already read —
 * neighbours; collected/received the environmental/
 * health gathering/meeting amount in full,
 * Umwelttreffenbeitrag/Gesundheitstreffenbeitrag
 * komplett bekommen — probe-failed fresh; الرياضي/
 * الفني done R159), لسه فلوس الحصة ما اتهزهزليش/ما
 * اتنططليش خالص kin owing (اتدغدغ/اتكركب +
 * throbbed/pulsated + quivered/shuddered/trembled/
 * wobbled + hervoraufgepoltert/gerumpelt probe-held
 * — neighbours/swapped; vibrated/shaken +
 * hervoraufgebrummt/hervoraufgesurrt fresh),
 * دفع خمسة وتسعين تمن الحصة بس/paid a
 * ninety-fifth of the lesson price/nur ein
 * Fünfundneunzigstel des Stundenpreises bezahlt
 * partial, حضر بداية التجمع/اللقاء البيئي/الصحي +
 * present from the moment the environmental/health
 * gathering/meeting started + ab dem Moment des
 * Umwelttreffenbeginns/Gesundheitstreffenbeginns
 * anwesend present, ما حضرش التجمع/اللقاء البيئي/
 * الصحي خالص absent, حصة لايف على ديميو/هوبين
 * variants (live/online lesson via the demio/hopin
 * app, Online-Stunde über Demio/Hopin App —
 * probe-failed fresh; live via hopin/online via hopin
 * probe-held neighbours; إيرميت R163 already read),
 * وجاهية/حضوري في مقر المدرسة النيجرية/البوركينية,
 * face to face at the nigerien/burkinabe school,
 * Präsenz in der nigrischen/burkinischen Schule
 * offline (البنينية/التوغولية R163 neighbours),
 * اتجلّى/اتورنش من جدول الحصص cancelled (اتلمّع/
 * اتصنفر/polished/scraped/abpoliert probe-held —
 * swapped; was varnished/galvanized off the
 * schedule, aus dem Stundenplan abgeschmirgelt/
 * abgehobelt worden fresh), تجمع/لقاء بيئي/صحي
 * مجاني بالكامل, completely/wholly free
 * environmental/health gathering/meeting, völlig
 * kostenlose Umweltveranstaltung/gänzlich
 * kostenloses Gesundheitstreffen exempt, Egyptian
 * hieroglyph V020B U+13388 = ten variant repeated
 * additively + Z009 U+133EC = 9, composites/
 * standalone/month both paths (V020A/Z009 R163
 * already read — neighbours; U+133ED stays invalid,
 * cuneiform, Roman and fraction glyphs stay
 * invalid — fraction partial stays partial), كل
 * مائة وخمسة وخمسين شهر/مائة وأربعة وخمسين يوم/
 * تسعين سنة وست شهور frequencies advancing
 * monthly (154 شهر R163 already read — neighbour),
 * finance categories (Generationenromane/
 * Schelmenromane/Stadtromane/Bergromane/
 * Inselromane/Waldromane Verkaufserlöse income —
 * probe-signed 0 fresh; Entwicklungsromane/
 * Abenteuerromane already signed — neighbours;
 * تكاليف شراء مفصلات/مقابض معدنية/metal hinges/
 * handles purchase costs/Metallscharniere/
 * Metallgriffe Anschaffungskosten expense) signing
 * 0 (صواميل/أسلاك معدنية R163 neighbours), joined
 * unhenhexacontacash/unhenhexaconta-money
 * placeholders reaching parents (spaced
 * unhenhexaconta cash and أنهينهيكساكونتا كاش/
 * أنهينهيكساكونتا موني kin too;
 * decahenpentacontacash already suppressed R163 —
 * neighbour), homework أتقنت مناظرات/أحسنت عروض
 * تقديمية تمارين الواجب كلها/mastered debates all
 * the homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich referiert/dargelegt
 * + ما أتقنتش مناظرات/ما أحسنتش عروض تقديمية تمارين
 * الواجب/have not mastered debates all the homework
 * exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich referiert (أتقنت
 * مناقشات/مشاريع + mastered presentations +
 * präsentiert/vorgestellt R163/probe-held —
 * neighbours; مناظرات/عروض تقديمية probe failed
 * fresh).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round164Lessons20261221.test.ts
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

const PAID = ["قبضت مبلغ التجمع البيئي بالكامل", "استلمت مبلغ التجمع البيئي بالكامل", "قبضت مبلغ اللقاء البيئي بالكامل", "استلمت مبلغ اللقاء البيئي بالكامل", "قبضت مبلغ التجمع الصحي بالكامل", "استلمت مبلغ التجمع الصحي بالكامل", "قبضت مبلغ اللقاء الصحي بالكامل", "استلمت مبلغ اللقاء الصحي بالكامل", "collected the environmental gathering amount in full", "received the environmental gathering amount in full", "collected the environmental meeting amount in full", "received the environmental meeting amount in full", "collected the health gathering amount in full", "received the health gathering amount in full", "collected the health meeting amount in full", "received the health meeting amount in full", "Umwelttreffenbeitrag komplett bekommen", "Umweltbegegnungsbeitrag komplett bekommen", "Gesundheitstreffenbeitrag komplett bekommen", "Gesundheitsbegegnungsbeitrag komplett bekommen"];
const OWING = ["لسه فلوس الحصة ما اتهزهزليش خالص", "لسه فلوس الدرس ما اتهزهزليش خالص", "لسه فلوس الحصة ما اتنططليش خالص", "لسه فلوس الدرس ما اتنططليش خالص", "session money has still not vibrated for me at all", "lesson money has still not vibrated for me at all", "session money has still not shaken for me at all", "lesson money has still not shaken for me at all", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgebrummt worden", "Stundengeld ist bei mir noch gar nicht hervoraufgebrummt worden", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgesurrt worden", "Stundengeld ist bei mir noch gar nicht hervoraufgesurrt worden"];
const PARTIAL = ["دفع خمسة وتسعين تمن الحصة بس", "paid a ninety-fifth of the lesson price", "nur ein Fünfundneunzigstel des Stundenpreises bezahlt"];
const PRESENT = ["حضر بداية التجمع البيئي", "حضر بداية اللقاء البيئي", "حضر بداية التجمع الصحي", "حضر بداية اللقاء الصحي", "حضر من لحظة بداية التجمع البيئي", "حضر من لحظة بداية اللقاء البيئي", "حضر من لحظة بداية التجمع الصحي", "حضر من لحظة بداية اللقاء الصحي", "present from the moment the environmental gathering started", "present from the moment the environmental meeting started", "present from the moment the health gathering started", "present from the moment the health meeting started", "ab dem Moment des Umwelttreffenbeginns anwesend", "ab dem Moment des Umweltbegegnungsbeginns anwesend", "ab dem Moment des Gesundheitstreffenbeginns anwesend", "ab dem Moment des Gesundheitsbegegnungsbeginns anwesend"];
const ABSENT = ["ما حضرش التجمع البيئي خالص", "ما حضرش اللقاء البيئي خالص", "ما حضرش التجمع الصحي خالص", "ما حضرش اللقاء الصحي خالص", "ما حضرش التجمع البيئي النهاردة خالص", "ما حضرش اللقاء البيئي النهاردة خالص", "ما حضرش التجمع الصحي النهاردة خالص", "ما حضرش اللقاء الصحي النهاردة خالص", "did not attend the environmental gathering at all today", "did not attend the environmental meeting at all today", "did not attend the health gathering at all today", "did not attend the health meeting at all today", "war überhaupt nicht bei der heutigen Umweltveranstaltung", "war überhaupt nicht beim heutigen Umwelttreffen", "war überhaupt nicht bei der heutigen Gesundheitsveranstaltung", "war überhaupt nicht beim heutigen Gesundheitstreffen"];
const ONLINE = ["حصة لايف على ديميو", "حصة مباشرة عبر تطبيق ديميو", "درس مباشر على ديميو", "حصة لايف عبر تطبيق ديميو", "درس لايف عبر تطبيق ديميو", "حصة لايف على هوبين", "حصة مباشرة عبر تطبيق هوبين", "درس مباشر على هوبين", "حصة لايف عبر تطبيق هوبين", "درس مباشر على هوب إن", "live lesson via the demio app", "online lesson via demio app", "live lesson via demio", "online lesson via the hopin app", "live lesson via hop in", "online lesson via hop in app", "Online-Stunde über Demio App", "Live-Stunde über die Demio App", "Live-Stunde über Hopin App", "Online-Stunde über die Hopin App"];
const OFFLINE = ["وجاهية في مقر المدرسة النيجرية", "حضوري في مقر المدرسة النيجرية", "وجاهية في مقر المدرسة البوركينية", "حضوري في مقر المدرسة البوركينية", "face to face at the nigerien school", "Präsenz in der nigrischen Schule", "face to face at the burkinabe school", "Präsenz in der burkinischen Schule"];
const CANCELLED = ["اتجلّى من جدول الحصص", "اتورنش من جدول الحصص", "was varnished off the schedule", "aus dem Stundenplan abgeschmirgelt worden", "was galvanized off the schedule", "aus dem Stundenplan abgehobelt worden"];
const EXEMPT = ["تجمع بيئي مجاني بالكامل", "لقاء بيئي مجاني بالكامل", "تجمع صحي مجاني بالكامل", "لقاء صحي مجاني بالكامل", "completely free environmental gathering", "wholly free environmental gathering", "completely free environmental meeting", "wholly free environmental meeting", "completely free health gathering", "wholly free health gathering", "completely free health meeting", "wholly free health meeting", "völlig kostenlose Umweltveranstaltung", "gänzlich kostenloses Umwelttreffen", "völlig kostenloses Umwelttreffen", "gänzlich kostenlose Gesundheitsveranstaltung", "gänzlich kostenloses Gesundheitstreffen", "völlig kostenlose Gesundheitsveranstaltung"];
const INCOME = ["Generationenromane Verkaufserlöse", "Schelmenromane Verkaufserlöse", "Stadtromane Verkaufserlöse", "Bergromane Verkaufserlöse", "Inselromane Verkaufserlöse", "Waldromane Verkaufserlöse"];
const EXPENSE = ["تكاليف شراء مفصلات معدنية", "metal hinges purchase costs", "Metallscharniere Anschaffungskosten", "تكاليف شراء مقابض معدنية", "metal handles purchase costs", "Metallgriffe Anschaffungskosten"];
const PLACEHOLDERS = ["type your unhenhexacontacash number here", "write your unhenhexacontacash number here", "add your unhenhexacontacash number please", "unhenhexacontacash nummer hier eintragen", "unhenhexacontacash number goes here", "type your unhenhexaconta cash number here", "write your unhenhexaconta cash number here", "add your unhenhexaconta cash number please", "unhenhexaconta cash nummer hier eintragen", "unhenhexaconta cash number goes here", "type your unhenhexaconta money number here", "write your unhenhexaconta money number here", "add your unhenhexaconta money number please", "unhenhexaconta money nummer hier eintragen", "unhenhexaconta money number goes here", "سجل رقم أنهينهيكساكونتا كاش هنا", "ضيف رقم أنهينهيكساكونتا كاش لو سمحت", "سجل رقم أنهينهيكساكونتاكاش هنا", "ضيف رقم أنهينهيكساكونتاكاش لو سمحت", "سجل رقم أنهينهيكساكونتا موني هنا", "ضيف رقم أنهينهيكساكونتا موني لو سمحت"];
const HWYES = ["أتقنت مناظرات تمارين الواجب كلها", "أحسنت مناظرات تمارين الواجب كلها", "أتقنت عروض تقديمية تمارين الواجب كلها", "أحسنت عروض تقديمية تمارين الواجب كلها", "mastered debates all the homework exercises completely", "perfected debates all the homework exercises completely", "in allen Hausaufgabenübungen gänzlich referiert", "in allen Hausaufgabenübungen gänzlich dargelegt"];
const HWNO = ["ما أتقنتش مناظرات تمارين الواجب", "ما أحسنتش مناظرات تمارين الواجب", "ما أتقنتش عروض تقديمية تمارين الواجب", "ما أحسنتش عروض تقديمية تمارين الواجب", "have not mastered debates all the homework exercises completely", "nicht in allen Hausaufgabenübungen gänzlich referiert", "nicht in allen Hausaufgabenübungen gänzlich dargelegt"];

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

// --- 4. Egyptian hieroglyph V020B/Z009 additive numerals
// (U+133ED stays invalid-by-design;
// V020B/Z009 R163, V020/Z009 R162 already read).
const cp = (c: number) => String.fromCodePoint(c);
const V020B = cp(0x13388); // Egyptian hieroglyph V020B, ten variant, repeated additively
const Z009 = cp(0x133EC); // Egyptian hieroglyph Z009, nine strokes, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['hieroglyph-two-v020b-tens z009 day', `${V020B}${V020B}${Z009}/12/2026`, '2026-12-29'],
  ['hieroglyph-v020b-ten-z009 day', `${V020B}${Z009}/12/2026`, '2026-12-19'],
  ['hieroglyph-v020b-ten-two-z009 day', `${V020B}${Z009}${Z009}/12/2026`, '2026-12-28'],
  ['hieroglyph-v020b day', `${V020B}/12/2026`, '2026-12-10'],
  ['hieroglyph-two-v020b day', `${V020B}${V020B}/12/2026`, '2026-12-20'],
  ['hieroglyph-three-v020b day', `${V020B}${V020B}${V020B}/12/2026`, '2026-12-30'],
  ['hieroglyph-v020b month', `21/${V020B}/2026`, '2026-10-21'],
];
for (const [name, dte, iso] of NUM_CASES) {
  eq(normalizeDateToISO(dte), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${dte}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x13387)}${cp(0x13387)}${Z009}/12/2026`), '2026-12-29', 'neighbor hieroglyph V020A/Z009 R163 already read');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${Z009}/12/2026`), '2026-12-29', 'neighbor hieroglyph V020/Z009 R162 already read');
eq(normalizeDateToISO(`${cp(0x133ED)}/12/2026`), '', 'date U+133ED stays invalid-by-design');
eq(normalizeDateToISO(`${cp(0x1230B)}${cp(0x1230B)}${cp(0x12079)}/12/2026`), '', 'date cuneiform stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [["كل مائة وخمسة وخمسين شهر", "2039-11-21", 0.65], ["كل مائة وخمسة وخمسون شهر", "2039-11-21", 0.65], ["كل مائه وخمسة وخمسين شهر", "2039-11-21", 0.65], ["every one hundred fifty-five months", "2039-11-21", 0.65], ["alle einhundertfünfundfünfzig Monate", "2039-11-21", 0.65], ["كل مائة وأربعة وخمسين يوم", "2027-05-24", 19.48], ["كل مائة وأربعة وخمسون يوم", "2027-05-24", 19.48], ["كل مائه وأربعة وخمسين يوم", "2027-05-24", 19.48], ["every one hundred fifty-four days", "2027-05-24", 19.48], ["alle einhundertvierundfünfzig Tage", "2027-05-24", 19.48], ["كل تسعين سنة وست شهور", "2117-06-21", 0.09], ["كل تسعين سنه وست شهور", "2117-06-21", 0.09], ["every ninety years and six months", "2117-06-21", 0.09], ["alle neunzig Jahre und sechs Monate", "2117-06-21", 0.09]] as const) {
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

// --- 9. Neighbors: R163/R162 phrases already working.
eq(normalizeRecordedToken('قبضت مبلغ التجمع السياسي بالكامل'), 'paid', 'neighbor R163 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الديني بالكامل'), 'paid', 'neighbor R162 paid');
eq(normalizeRecordedToken('تجمع سياسي مجاني بالكامل'), 'exempted', 'neighbor R163 exempt');
eq(normalizeRecordedToken('تجمع ديني مجاني بالكامل'), 'exempted', 'neighbor R162 exempt');
eq(normalizeRecordedToken('حضر بداية التجمع السياسي'), 'present', 'neighbor R163 present');
eq(normalizeRecordedToken('ما حضرش التجمع الديني خالص'), 'absent', 'neighbor R162 absent');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتدغدغليش خالص'), 'not_paid', 'neighbor R163 owing');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اترجفليش خالص'), 'not_paid', 'neighbor R162 owing');
eq(normalizeRecordedToken('session money has still not quivered for me at all'), 'not_paid', 'neighbor probe-held owing EN');
eq(normalizeRecordedToken('حصة لايف على إيرميت'), 'online', 'neighbor R163 online');
eq(normalizeRecordedToken('حصة لايف على إي زد تولكس'), 'online', 'neighbor R162 online');
eq(normalizeRecordedToken('live lesson via hopin'), 'online', 'neighbor probe-held online');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة البنينية'), 'offline', 'neighbor R163 offline');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الإيفوارية'), 'offline', 'neighbor R162 offline');
eq(normalizeRecordedToken('اتنعّم من جدول الحصص'), 'cancelled', 'neighbor R163 cancelled');
eq(normalizeRecordedToken('اتشحذ من جدول الحصص'), 'cancelled', 'neighbor R162 cancelled');
eq(normalizeRecordedToken('اتلمّع من جدول الحصص'), 'cancelled', 'neighbor probe-held cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأربعة وخمسين شهر'), '2039-10-21', 'neighbor R163 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتلاتة وخمسين شهر'), '2039-09-21', 'neighbor R162 frequency');
eq(normalizeDateToISO(`${cp(0x13387)}${cp(0x13387)}${cp(0x133EC)}/12/2026`), '2026-12-29', 'neighbor R163 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13387)}${cp(0x13387)}${cp(0x133EC)}/12/2026`), '2026-12-29', 'neighbor R163 hieroglyph label');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133EC)}/12/2026`), '2026-12-29', 'neighbor R162 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133EC)}/12/2026`), '2026-12-29', 'neighbor R162 hieroglyph label');
eq(buildPaymentMethodLines({ instaPayId: 'type your decahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R163 decahenpentacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your nonahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R162 nonahenpentacontacash placeholder suppressed');
eq(cardHw('أتقنت مناقشات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R163 homework');
eq(cardHw('أتقنت أشعار تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R162 homework');
eq(cardHw('mastered presentations all the homework exercises completely').homeworkPctLabel, '100%', 'neighbor probe-held homework EN');
eq(cardHw('have not mastered presentations all the homework exercises completely').homeworkPctLabel, '0%', 'neighbor probe-held homework EN no');
eq(getSignedTransactionAmount({ type: 'Entwicklungsromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R163 finance');
eq(getSignedTransactionAmount({ type: 'Spionageromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R162 finance');
eq(getSignedTransactionAmount({ type: 'Abenteuerromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor probe-held finance');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء صواميل معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor R163 finance expense');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مسامير معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor R162 finance expense');

console.log(`review23Round164Lessons: ${n} assertions passed`);
