/** Review23 round153 LESSONS/MONEY.
 * Fresh beyond R152 (checklist through R152 deduped;
 * every group probe-failed before the fix, already-
 * working kin swapped out / counted as neighbours):
 * قبضت/استلمت مبلغ التجمع/اللقاء الختامي/النهائي
 * بالكامل kin (الافتتاحي/الاستهلالي R152 already read
 * — neighbours; collected/received the closing/final
 * gathering/meeting amount in full,
 * Abschlusstreffenbeitrag/Endtreffenbeitrag komplett
 * bekommen — probe-failed fresh), لسه فلوس الحصة ما
 * اترعشتليش/ما اتخفقتليش خالص kin owing (اتوهجت/
 * اتشعشعت + incandesced/iridesced +
 * hervoraufgeglüht already read — swapped; quivered/
 * palpitated + hervoraufgeschimmert/hervoraufgeblinkt
 * fresh), دفع أربعة وتمانين تمن الحصة بس/paid an
 * eighty-fourth of the lesson price/nur ein
 * Vierundachtzigstel des Stundenpreises bezahlt
 * partial, حضر بداية التجمع/اللقاء الختامي/النهائي +
 * present from the moment the closing/final
 * gathering/meeting started + ab dem Moment des
 * Abschlusstreffenbeginns/Endtreffenbeginns anwesend
 * present, ما حضرش التجمع/اللقاء الختامي/النهائي
 * خالص absent, حصة لايف عبر تطبيق فوناج/بلوجينز
 * variants (live/online lesson via vonage/blue jeans
 * app, Live-/Online-Stunde über Vonage App — bare via
 * vonage, بلوجينز عبر/على تطبيق, bluejeans-app and
 * BlueJeans-App forms already read, swapped) platform
 * (ريستريم/ستريم لابز R152 already read — neighbours),
 * وجاهية/حضوري في مقر المدرسة الموزمبيقية/الأنجولية,
 * face to face at the mozambican/angolan school,
 * Präsenz in der mosambikanischen/angolanischen
 * Schule offline (الرواندية/البوروندية R152 already
 * read — neighbours), اتكشط/اتحك من جدول الحصص
 * cancelled (اتقشر/اتنحت R152 + was scraped already
 * read, swapped; was rubbed/grazed off the schedule,
 * aus dem Stundenplan gekratzt/gerieben worden
 * fresh), تجمع/لقاء ختامي/نهائي مجاني بالكامل,
 * completely/wholly free closing/final gathering/
 * meeting, völlig kostenlose Abschlussveranstaltung/
 * gänzlich kostenloses Endtreffen exempt, Egyptian
 * hieroglyph V011 U+13378/Z016 U+13404 probe: not
 * numeral signs, stay invalid-by-design (neighbour
 * guards; V020/Z015 R152 already read) — swapped
 * fresh Chorasmian number ten U+10FC9 repeated
 * additively + one U+10FC5 (composites/ten+one/
 * twenty+one read '' or misread the label, ones in
 * month concatenated; standalone ten/one/twenty
 * already read — neighbours; cuneiform, Roman Ⅻ and
 * fraction glyphs stay invalid — fraction partial
 * stays partial), كل مائة وأربعة وأربعين شهر/مائة
 * وتلاتة وأربعين يوم/تسعة وسبعين سنة وست شهور
 * frequencies advancing monthly (143 شهر already
 * read — neighbour), finance categories (عوائد بيع
 * روايات خيالية + Einnahmen aus Verkauf von
 * Fantasieromanen + Fantasieromane Verkaufserlöse
 * income — probe-signed 0 fresh; fantasy novels
 * sales revenue already signed — neighbour; تكاليف
 * شراء مطارق معدنية/metal hammers purchase costs/
 * Metallhämmer Anschaffungskosten expense) signing 0
 * (مثاقب معدنية already read — neighbour), joined
 * pentacontacash/pentaconta-money placeholders
 * reaching parents (spaced pentaconta cash and
 * بينتاكونتا كاش/بينتاكونتا موني kin too;
 * tetracontacash already suppressed R152 —
 * neighbour, swapped), homework أتقنت أطروحات/أحسنت
 * دراسات تمارين الواجب كلها/mastered theses/studies
 * all the homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich gejodelt/geträllert +
 * ما أتقنتش أطروحات/ما أحسنتش دراسات تمارين الواجب/
 * have not mastered theses/studies all the homework
 * exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich gejodelt (أتقنت
 * مقالات/أبحاث + gegurrt/gebrummelt already read —
 * neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round153Lessons20261221.test.ts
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
for (const s of ["قبضت مبلغ التجمع الختامي بالكامل", "استلمت مبلغ التجمع الختامي بالكامل", "قبضت مبلغ اللقاء الختامي بالكامل", "استلمت مبلغ اللقاء الختامي بالكامل", "قبضت مبلغ التجمع النهائي بالكامل", "استلمت مبلغ التجمع النهائي بالكامل", "قبضت مبلغ اللقاء النهائي بالكامل", "استلمت مبلغ اللقاء النهائي بالكامل", "collected the closing gathering amount in full", "received the closing gathering amount in full", "collected the closing meeting amount in full", "received the closing meeting amount in full", "collected the final gathering amount in full", "received the final gathering amount in full", "collected the final meeting amount in full", "received the final meeting amount in full", "Abschlusstreffenbeitrag komplett bekommen", "Abschlussbegegnungsbeitrag komplett bekommen", "Endtreffenbeitrag komplett bekommen", "Endbegegnungsbeitrag komplett bekommen"]) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ["لسه فلوس الحصة ما اترعشتليش خالص", "لسه فلوس الدرس ما اترعشتليش خالص", "لسه فلوس الحصة ما اتخفقتليش خالص", "لسه فلوس الدرس ما اتخفقتليش خالص", "session money has still not quivered for me at all", "lesson money has still not quivered for me at all", "session money has still not palpitated for me at all", "lesson money has still not palpitated for me at all", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgeschimmert worden", "Stundengeld ist bei mir noch gar nicht hervoraufgeschimmert worden", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgeblinkt worden", "Stundengeld ist bei mir noch gar nicht hervoraufgeblinkt worden"]) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ["دفع أربعة وتمانين تمن الحصة بس", "paid an eighty-fourth of the lesson price", "nur ein Vierundachtzigstel des Stundenpreises bezahlt"])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ["حضر بداية التجمع الختامي", "حضر بداية اللقاء الختامي", "حضر بداية التجمع النهائي", "حضر بداية اللقاء النهائي", "حضر من لحظة بداية التجمع الختامي", "حضر من لحظة بداية اللقاء الختامي", "حضر من لحظة بداية التجمع النهائي", "حضر من لحظة بداية اللقاء النهائي", "present from the moment the closing gathering started", "present from the moment the closing meeting started", "present from the moment the final gathering started", "present from the moment the final meeting started", "ab dem Moment des Abschlusstreffenbeginns anwesend", "ab dem Moment des Abschlussbegegnungsbeginns anwesend", "ab dem Moment des Endtreffenbeginns anwesend", "ab dem Moment des Endbegegnungsbeginns anwesend"]) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ["ما حضرش التجمع الختامي خالص", "ما حضرش اللقاء الختامي خالص", "ما حضرش التجمع النهائي خالص", "ما حضرش اللقاء النهائي خالص", "ما حضرش التجمع الختامي النهاردة خالص", "ما حضرش اللقاء الختامي النهاردة خالص", "ما حضرش التجمع النهائي النهاردة خالص", "ما حضرش اللقاء النهائي النهاردة خالص", "did not attend the closing gathering at all today", "did not attend the closing meeting at all today", "did not attend the final gathering at all today", "did not attend the final meeting at all today", "war überhaupt nicht bei der heutigen Abschlussveranstaltung", "war überhaupt nicht beim heutigen Abschlusstreffen", "war überhaupt nicht bei der heutigen Endveranstaltung", "war überhaupt nicht beim heutigen Endtreffen"]) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ["حصة لايف عبر تطبيق فوناج", "درس مباشر عبر تطبيق فوناج", "درس لايف على تطبيق فوناج", "حصة لايف على تطبيق فوناج", "حصة لايف على فوناج", "حصة لايف على بلوجينز", "حصة مباشرة عبر تطبيق بلوجينز", "درس لايف عبر تطبيق بلوجينز", "حصة مباشرة على بلوجينز", "درس مباشر على بلوجينز", "online lesson via the vonage app", "live lesson via the vonage app", "live lesson via vonage app", "online lesson via vonage app", "live lesson via blue jeans app", "online lesson via blue jeans app", "live lesson via the blue jeans app", "online lesson via the blue jeans app", "Live-Stunde über Vonage App", "Online-Stunde über Vonage App", "Live-Stunde über die Vonage App", "Online-Stunde über die Vonage App"]) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ["وجاهية في مقر المدرسة الموزمبيقية", "حضوري في مقر المدرسة الموزمبيقية", "face to face at the mozambican school", "Präsenz in der mosambikanischen Schule", "وجاهية في مقر المدرسة الأنجولية", "حضوري في مقر المدرسة الأنجولية", "face to face at the angolan school", "Präsenz in der angolanischen Schule"]) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ["اتكشط من جدول الحصص", "اتحك من جدول الحصص", "was rubbed off the schedule", "aus dem Stundenplan gekratzt worden", "was grazed off the schedule", "aus dem Stundenplan gerieben worden"]) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ["تجمع ختامي مجاني بالكامل", "لقاء ختامي مجاني بالكامل", "تجمع نهائي مجاني بالكامل", "لقاء نهائي مجاني بالكامل", "completely free closing gathering", "wholly free closing gathering", "completely free closing meeting", "wholly free closing meeting", "completely free final gathering", "wholly free final gathering", "completely free final meeting", "wholly free final meeting", "völlig kostenlose Abschlussveranstaltung", "gänzlich kostenloses Abschlusstreffen", "völlig kostenloses Abschlusstreffen", "gänzlich kostenlose Endveranstaltung", "völlig kostenloses Endtreffen"]) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع افتتاحي مجاني بالكامل'), 'exempted', 'neighbor تجمع افتتاحي مجاني بالكامل R152 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق ريستريم'), 'online', 'neighbor ريستريم R152 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق بلوجينز'), 'online', 'neighbor بلوجينز عبر تطبيق already read (swapped)');
eq(normalizeRecordedToken('live lesson via vonage'), 'online', 'neighbor bare vonage already read (swapped)');
eq(normalizeRecordedToken('online lesson via bluejeans app'), 'online', 'neighbor bluejeans app already read (swapped)');
eq(normalizeRecordedToken('Online-Stunde über die BlueJeans App'), 'online', 'neighbor BlueJeans App already read (swapped)');
eq(normalizeRecordedToken('اتقشر من جدول الحصص'), 'cancelled', 'neighbor اتقشر R152 already read (swapped)');
eq(normalizeRecordedToken('was scraped off the schedule'), 'cancelled', 'neighbor was scraped already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتبهرتليش خالص'), 'not_paid', 'neighbor اتبهرت R152 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتوهجتليش خالص'), 'not_paid', 'neighbor اتوهجت already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتشعشعتليش خالص'), 'not_paid', 'neighbor اتشعشعت already read (swapped)');
eq(normalizeRecordedToken('session money has still not incandesced for me at all'), 'not_paid', 'neighbor incandesced already read (swapped)');
eq(normalizeRecordedToken('Sitzungsgeld ist bei mir noch gar nicht hervoraufgeglüht worden'), 'not_paid', 'neighbor hervoraufgeglüht already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الافتتاحي بالكامل'), 'paid', 'neighbor الافتتاحي R152 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الرواندية'), 'offline', 'neighbor الرواندية R152 already read (swapped)');
eq(normalizeRecordedToken('حضر بداية التجمع الافتتاحي'), 'present', 'neighbor حضر بداية التجمع الافتتاحي already read (swapped)');
eq(normalizeRecordedToken('ما حضرش التجمع الافتتاحي خالص'), 'absent', 'neighbor absent الافتتاحي already read (swapped)');

// --- 4. Chorasmian additive numerals (hieroglyph
// V011/Z016 invalid-by-design guards; V020/Z015 R152).
const cp = (c: number) => String.fromCodePoint(c);
const CH10 = cp(0x10FC9); // Chorasmian number ten, repeated additively
const CH20 = cp(0x10FCA); // Chorasmian number twenty
const CH1 = cp(0x10FC5); // Chorasmian number one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['chorasmian-two-tens one day', `${CH10}${CH10}${CH1}/12/2026`, '2026-12-21'],
  ['chorasmian-two-tens two-ones day', `${CH10}${CH10}${CH1}${CH1}/12/2026`, '2026-12-22'],
  ['chorasmian-three-tens one day', `${CH10}${CH10}${CH10}${CH1}/12/2026`, '2026-12-31'],
  ['chorasmian-two-tens three-ones day', `${CH10}${CH10}${CH1}${CH1}${CH1}/12/2026`, '2026-12-23'],
  ['chorasmian-two-tens day', `${CH10}${CH10}/12/2026`, '2026-12-20'],
  ['chorasmian-three-tens day', `${CH10}${CH10}${CH10}/12/2026`, '2026-12-30'],
  ['chorasmian-ten-one day', `${CH10}${CH1}/12/2026`, '2026-12-11'],
  ['chorasmian-twenty-one day', `${CH20}${CH1}/12/2026`, '2026-12-21'],
  ['chorasmian-ten-two-ones day', `${CH10}${CH1}${CH1}/12/2026`, '2026-12-12'],
  ['chorasmian-two-ones month', `21/${CH1}${CH1}/2026`, '2026-02-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133FA)}/12/2026`), '2026-12-21', 'neighbor hieroglyph V020/Z015 R152 already read (swapped)');
eq(normalizeDateToISO(`${CH10}/12/2026`), '2026-12-10', 'neighbor chorasmian ten standalone already read (swapped)');
eq(normalizeDateToISO(`${CH1}/12/2026`), '2026-12-01', 'neighbor chorasmian one standalone already read (swapped)');
eq(normalizeDateToISO(`${CH20}/12/2026`), '2026-12-20', 'neighbor chorasmian twenty standalone already read (swapped)');
eq(normalizeDateToISO(`${cp(0x13378)}${cp(0x13378)}${cp(0x13404)}/12/2026`), '', 'date hieroglyph V011/Z016 invalid-by-design stays invalid');
eq(normalizeDateToISO(`${cp(0x1230B)}${cp(0x1230B)}${cp(0x12079)}/12/2026`), '', 'date cuneiform stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ["كل مائة وأربعة وأربعين شهر", '2038-12-21', 0.69],
  ["كل مائة واربعة وأربعين شهر", '2038-12-21', 0.69],
  ["كل مائه وأربعة وأربعين شهر", '2038-12-21', 0.69],
  ["every one hundred forty-four months", '2038-12-21', 0.69],
  ["alle einhundertvierundvierzig Monate", '2038-12-21', 0.69],
  ["كل مائة وتلاتة وأربعين يوم", '2027-05-13', 20.98],
  ["كل مائة وثلاثة وأربعين يوم", '2027-05-13', 20.98],
  ["كل مائه وتلاتة وأربعين يوم", '2027-05-13', 20.98],
  ["every one hundred forty-three days", '2027-05-13', 20.98],
  ["alle einhundertdreiundvierzig Tage", '2027-05-13', 20.98],
  ["كل تسعة وسبعين سنة وست شهور", '2106-06-21', 0.1],
  ["كل تسعه وسبعين سنه وست شهور", '2106-06-21', 0.1],
  ["كل تسعة وسبعين سنه وست شهور", '2106-06-21', 0.1],
  ["every seventy-nine years and six months", '2106-06-21', 0.1],
  ["alle neunundsiebzig Jahre und sechs Monate", '2106-06-21', 0.1],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ["Fantasieromane Verkaufserlöse", "Fantastische Romane Verkaufserlöse", "Fantasieroman Verkaufserlöse", "عوائد بيع روايات خيالية", "Einnahmen aus Verkauf von Fantasieromanen"])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ["تكاليف شراء مطارق معدنية", "metal hammers purchase costs", "Metallhämmer Anschaffungskosten"])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'fantasy novels sales revenue', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor fantasy novels already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Liebesromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Liebesromane R152 already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مثاقب معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مثاقب معدنية already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ["type your pentacontacash number here", "write your pentacontacash number here", "add your pentacontacash number please", "pentacontacash nummer hier eintragen", "سجل رقم بينتاكونتا كاش هنا", "ضيف رقم بينتاكونتا كاش لو سمحت", "سجل رقم بينتاكونتاكاش هنا", "ضيف رقم بينتاكونتاكاش لو سمحت", "pentacontacash number goes here", "type your pentaconta cash number here", "write your pentaconta cash number here", "add your pentaconta cash number please", "pentaconta cash nummer hier eintragen", "pentaconta cash number goes here", "type your pentaconta money number here", "write your pentaconta money number here", "add your pentaconta money number please", "pentaconta money nummer hier eintragen", "سجل رقم بينتاكونتا موني هنا", "ضيف رقم بينتاكونتا موني لو سمحت", "pentaconta money number goes here"]) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'type your tetracontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor tetracontacash already suppressed (swapped)');
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ["أتقنت أطروحات تمارين الواجب كلها", "أحسنت أطروحات تمارين الواجب كلها", "أتقنت دراسات تمارين الواجب كلها", "أحسنت دراسات تمارين الواجب كلها", "mastered theses all the homework exercises completely", "perfected theses all the homework exercises completely", "mastered studies all the homework exercises completely", "perfected studies all the homework exercises completely", "in allen Hausaufgabenübungen gänzlich gejodelt", "in allen Hausaufgabenübungen gänzlich geträllert"]) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ["ما أتقنتش أطروحات تمارين الواجب", "ما أحسنتش أطروحات تمارين الواجب", "ما أتقنتش دراسات تمارين الواجب", "ما أحسنتش دراسات تمارين الواجب", "have not mastered theses all the homework exercises completely", "have not mastered studies all the homework exercises completely", "nicht in allen Hausaufgabenübungen gänzlich gejodelt", "nicht in allen Hausaufgabenübungen gänzlich geträllert"]) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R152/R151 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع الافتتاحي بالكامل'), 'paid', 'neighbor R152 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التمهيدي بالكامل'), 'paid', 'neighbor R151 paid');
eq(normalizeRecordedToken('تجمع افتتاحي مجاني بالكامل'), 'exempted', 'neighbor R152 exempt');
eq(normalizeRecordedToken('تجمع تمهيدي مجاني بالكامل'), 'exempted', 'neighbor R151 exempt');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق ريستريم'), 'online', 'neighbor R152 online');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق لايف ستورم'), 'online', 'neighbor R151 online');
eq(normalizeRecordedToken('اتقشر من جدول الحصص'), 'cancelled', 'neighbor R152 cancelled');
eq(normalizeRecordedToken('اتكحت من جدول الحصص'), 'cancelled', 'neighbor R151 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتلاتة وأربعين شهر'), '2038-11-21', 'neighbor R152 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة واتنين وأربعين شهر'), '2038-10-21', 'neighbor R151 frequency');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133FA)}/12/2026`), '2026-12-21', 'neighbor R152 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133FA)}/12/2026`), '2026-12-21', 'neighbor R152 hieroglyph label');
eq(normalizeDateToISO(`${cp(0x10110)}${cp(0x10110)}${cp(0x10107)}/12/2026`), '2026-12-21', 'neighbor R151 aegean numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x10110)}${cp(0x10110)}${cp(0x10107)}/12/2026`), '2026-12-21', 'neighbor R151 aegean label');
eq(buildPaymentMethodLines({ instaPayId: 'type your tetracontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R152 tetracontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your nonatriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R151 nonatriacontacash placeholder suppressed');
eq(cardHw('أتقنت مقالات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R152 homework');
eq(cardHw('أتقنت خواطر تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R151 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gegurrt').homeworkPctLabel, '100%', 'neighbor gegurrt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'Liebesromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R152 finance');
eq(getSignedTransactionAmount({ type: 'Geschichtsromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R151 finance');

console.log(`review23Round153Lessons: ${n} assertions passed`);
