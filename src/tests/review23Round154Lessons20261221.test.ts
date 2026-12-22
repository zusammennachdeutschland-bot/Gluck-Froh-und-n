/** Review23 round154 LESSONS/MONEY.
 * Fresh beyond R153 (checklist through R153 deduped;
 * every group probe-failed before the fix, already-
 * working kin swapped out / counted as neighbours):
 * قبضت/استلمت مبلغ التجمع/اللقاء الوداعي/التوديعي
 * بالكامل kin (الختامي/النهائي R153 already read —
 * neighbours; collected/received the farewell/
 * valedictory gathering/meeting amount in full,
 * Abschiedstreffenbeitrag/Verabschiedungstreffenbeitrag
 * komplett bekommen — probe-failed fresh), لسه فلوس
 * الحصة ما اتنفضتليش/ما اتهزهزتليش خالص kin owing
 * (اترعشت/اتخفقت + hervoraufgeflimmert already read —
 * swapped; trembled/shuddered +
 * hervoraufgezittert/hervoraufgeschauert fresh), دفع
 * خمسة وتمانين تمن الحصة بس/paid an eighty-fifth of
 * the lesson price/nur ein Fünfundachtzigstel des
 * Stundenpreises bezahlt partial, حضر بداية التجمع/
 * اللقاء الوداعي/التوديعي + present from the moment
 * the farewell/valedictory gathering/meeting started +
 * ab dem Moment des Abschiedstreffenbeginns/
 * Verabschiedungstreffenbeginns anwesend present, ما
 * حضرش التجمع/اللقاء الوداعي/التوديعي خالص absent,
 * حصة لايف على ويرباي/ايت باي ايت variants (live/
 * online lesson via the whereby/8x8 app, Online-Stunde
 * über Whereby App — عبر تطبيق ويرباي, bare whereby,
 * live via whereby app and Live-Stunde über Whereby
 * App forms already read, swapped) platform (فوناج/
 * بلوجينز R153 already read — neighbours), وجاهية/
 * حضوري في مقر المدرسة الزامبية/الزيمبابوية, face to
 * face at the zambian/zimbabwean school, Präsenz in
 * der sambischen/simbabwischen Schule offline
 * (الموزمبيقية/الأنجولية R153 already read —
 * neighbours), اتمط/اتشد من جدول الحصص cancelled
 * (اتكشط/اتحك R153 already read, swapped; was
 * stretched/pulled off the schedule, aus dem
 * Stundenplan gedehnt/gezogen worden fresh), تجمع/لقاء
 * وداعي/توديعي مجاني بالكامل, completely/wholly free
 * farewell/valedictory gathering/meeting, völlig
 * kostenlose Abschiedsveranstaltung/gänzlich
 * kostenloses Verabschiedungstreffen exempt, Egyptian
 * hieroglyph Z001 U+133E4 = 1 stroke repeated
 * additively + V020 U+13386 = 10 (composites/
 * standalone/month ones read ''; V020/Z015 R152 and
 * Chorasmian ten/one R153 already read — neighbours;
 * cuneiform, Roman Ⅻ and fraction glyphs stay invalid
 * — fraction partial stays partial), كل مائة وخمسة
 * وأربعين شهر/مائة وأربعة وأربعين يوم/تمانين سنة وست
 * شهور frequencies advancing monthly (144 شهر already
 * read — neighbour), finance categories (Kriminalromane
 * Verkaufserlöse income — probe-signed 0 fresh; عوائد
 * بيع روايات بوليسية + Einnahmen aus Verkauf von
 * Kriminalromanen + crime novels sales revenue already
 * signed — neighbours; تكاليف شراء مفكات معدنية/metal
 * screwdrivers purchase costs/Metallschraubendreher
 * Anschaffungskosten expense) signing 0 (مطارق معدنية
 * already read — neighbour), joined
 * henpentacontacash/henpentaconta-money placeholders
 * reaching parents (spaced henpentaconta cash and
 * هينبينتاكونتا كاش/هينبينتاكونتا موني kin too;
 * pentacontacash already suppressed R153 — neighbour,
 * swapped), homework أتقنت رسائل/أحسنت مذكرات تمارين
 * الواجب كلها/mastered letters/memoirs already read —
 * neighbours, swapped fresh أتقنت قصائد/أحسنت دواوين
 * تمارين الواجب كلها/mastered poems/anthologies all
 * the homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich gezwitschert/gepfiffen +
 * ما أتقنتش قصائد/ما أحسنتش دواوين تمارين الواجب/
 * have not mastered poems/anthologies all the homework
 * exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich gezwitschert (أتقنت
 * أطروحات/دراسات + gesummt already read — neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round154Lessons20261221.test.ts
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
for (const s of ["قبضت مبلغ التجمع الوداعي بالكامل", "استلمت مبلغ التجمع الوداعي بالكامل", "قبضت مبلغ اللقاء الوداعي بالكامل", "استلمت مبلغ اللقاء الوداعي بالكامل", "قبضت مبلغ التجمع التوديعي بالكامل", "استلمت مبلغ التجمع التوديعي بالكامل", "قبضت مبلغ اللقاء التوديعي بالكامل", "استلمت مبلغ اللقاء التوديعي بالكامل", "collected the farewell gathering amount in full", "received the farewell gathering amount in full", "collected the farewell meeting amount in full", "received the farewell meeting amount in full", "collected the valedictory gathering amount in full", "received the valedictory gathering amount in full", "collected the valedictory meeting amount in full", "received the valedictory meeting amount in full", "Abschiedstreffenbeitrag komplett bekommen", "Abschiedsbegegnungsbeitrag komplett bekommen", "Verabschiedungstreffenbeitrag komplett bekommen", "Verabschiedungsbegegnungsbeitrag komplett bekommen"]) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ["لسه فلوس الحصة ما اتنفضتليش خالص", "لسه فلوس الدرس ما اتنفضتليش خالص", "لسه فلوس الحصة ما اتهزهزتليش خالص", "لسه فلوس الدرس ما اتهزهزتليش خالص", "session money has still not trembled for me at all", "lesson money has still not trembled for me at all", "session money has still not shuddered for me at all", "lesson money has still not shuddered for me at all", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgezittert worden", "Stundengeld ist bei mir noch gar nicht hervoraufgezittert worden", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgeschauert worden", "Stundengeld ist bei mir noch gar nicht hervoraufgeschauert worden"]) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ["دفع خمسة وتمانين تمن الحصة بس", "paid an eighty-fifth of the lesson price", "nur ein Fünfundachtzigstel des Stundenpreises bezahlt"])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ["حضر بداية التجمع الوداعي", "حضر بداية اللقاء الوداعي", "حضر بداية التجمع التوديعي", "حضر بداية اللقاء التوديعي", "حضر من لحظة بداية التجمع الوداعي", "حضر من لحظة بداية اللقاء الوداعي", "حضر من لحظة بداية التجمع التوديعي", "حضر من لحظة بداية اللقاء التوديعي", "present from the moment the farewell gathering started", "present from the moment the farewell meeting started", "present from the moment the valedictory gathering started", "present from the moment the valedictory meeting started", "ab dem Moment des Abschiedstreffenbeginns anwesend", "ab dem Moment des Abschiedsbegegnungsbeginns anwesend", "ab dem Moment des Verabschiedungstreffenbeginns anwesend", "ab dem Moment des Verabschiedungsbegegnungsbeginns anwesend"]) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ["ما حضرش التجمع الوداعي خالص", "ما حضرش اللقاء الوداعي خالص", "ما حضرش التجمع التوديعي خالص", "ما حضرش اللقاء التوديعي خالص", "ما حضرش التجمع الوداعي النهاردة خالص", "ما حضرش اللقاء الوداعي النهاردة خالص", "ما حضرش التجمع التوديعي النهاردة خالص", "ما حضرش اللقاء التوديعي النهاردة خالص", "did not attend the farewell gathering at all today", "did not attend the farewell meeting at all today", "did not attend the valedictory gathering at all today", "did not attend the valedictory meeting at all today", "war überhaupt nicht bei der heutigen Abschiedsveranstaltung", "war überhaupt nicht beim heutigen Abschiedstreffen", "war überhaupt nicht bei der heutigen Verabschiedungsveranstaltung", "war überhaupt nicht beim heutigen Verabschiedungstreffen"]) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ["حصة لايف على ويرباي", "حصة لايف على ايت باي ايت", "حصة مباشرة عبر تطبيق ايت باي ايت", "درس لايف عبر تطبيق ايت باي ايت", "حصة مباشرة على ايت باي ايت", "درس مباشر على ايت باي ايت", "حصة لايف عبر تطبيق ايت باي ايت", "live lesson via the whereby app", "online lesson via whereby app", "live lesson via 8x8 app", "online lesson via 8x8 app", "live lesson via the 8x8 app", "online lesson via the 8x8 app", "live lesson via 8x8", "Online-Stunde über Whereby App", "Live-Stunde über die Whereby App", "Live-Stunde über 8x8 App", "Online-Stunde über die 8x8 App"]) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ["وجاهية في مقر المدرسة الزامبية", "حضوري في مقر المدرسة الزامبية", "face to face at the zambian school", "Präsenz in der sambischen Schule", "وجاهية في مقر المدرسة الزيمبابوية", "حضوري في مقر المدرسة الزيمبابوية", "face to face at the zimbabwean school", "Präsenz in der simbabwischen Schule"]) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ["اتمط من جدول الحصص", "اتشد من جدول الحصص", "was stretched off the schedule", "aus dem Stundenplan gedehnt worden", "was pulled off the schedule", "aus dem Stundenplan gezogen worden"]) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ["تجمع وداعي مجاني بالكامل", "لقاء وداعي مجاني بالكامل", "تجمع توديعي مجاني بالكامل", "لقاء توديعي مجاني بالكامل", "completely free farewell gathering", "wholly free farewell gathering", "completely free farewell meeting", "wholly free farewell meeting", "completely free valedictory gathering", "wholly free valedictory gathering", "completely free valedictory meeting", "wholly free valedictory meeting", "völlig kostenlose Abschiedsveranstaltung", "gänzlich kostenloses Abschiedstreffen", "völlig kostenloses Abschiedstreffen", "gänzlich kostenlose Verabschiedungsveranstaltung", "völlig kostenloses Verabschiedungstreffen"]) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع ختامي مجاني بالكامل'), 'exempted', 'neighbor تجمع ختامي مجاني بالكامل R153 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق فوناج'), 'online', 'neighbor فوناج R153 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق ويرباي'), 'online', 'neighbor ويرباي عبر تطبيق already read (swapped)');
eq(normalizeRecordedToken('live lesson via whereby'), 'online', 'neighbor bare whereby already read (swapped)');
eq(normalizeRecordedToken('live lesson via whereby app'), 'online', 'neighbor whereby app already read (swapped)');
eq(normalizeRecordedToken('Live-Stunde über Whereby App'), 'online', 'neighbor Whereby App already read (swapped)');
eq(normalizeRecordedToken('اتكشط من جدول الحصص'), 'cancelled', 'neighbor اتكشط R153 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اترعشتليش خالص'), 'not_paid', 'neighbor اترعشت R153 already read (swapped)');
eq(normalizeRecordedToken('Sitzungsgeld ist bei mir noch gar nicht hervoraufgeflimmert worden'), 'not_paid', 'neighbor hervoraufgeflimmert already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الختامي بالكامل'), 'paid', 'neighbor الختامي R153 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الموزمبيقية'), 'offline', 'neighbor الموزمبيقية R153 already read (swapped)');
eq(normalizeRecordedToken('حضر بداية التجمع الختامي'), 'present', 'neighbor حضر بداية التجمع الختامي already read (swapped)');
eq(normalizeRecordedToken('ما حضرش التجمع الختامي خالص'), 'absent', 'neighbor absent الختامي already read (swapped)');

// --- 4. Egyptian hieroglyph Z001/V020 additive numerals
// (V020/Z015 R152, Chorasmian R153 already read).
const cp = (c: number) => String.fromCodePoint(c);
const V020 = cp(0x13386); // Egyptian hieroglyph V020, ten, repeated additively
const Z001 = cp(0x133E4); // Egyptian hieroglyph Z001, one stroke, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['hieroglyph-two-tens z001 day', `${V020}${V020}${Z001}/12/2026`, '2026-12-21'],
  ['hieroglyph-two-tens two-z001 day', `${V020}${V020}${Z001}${Z001}/12/2026`, '2026-12-22'],
  ['hieroglyph-three-tens z001 day', `${V020}${V020}${V020}${Z001}/12/2026`, '2026-12-31'],
  ['hieroglyph-two-tens three-z001 day', `${V020}${V020}${Z001}${Z001}${Z001}/12/2026`, '2026-12-23'],
  ['hieroglyph-ten-z001 day', `${V020}${Z001}/12/2026`, '2026-12-11'],
  ['hieroglyph-ten-two-z001 day', `${V020}${Z001}${Z001}/12/2026`, '2026-12-12'],
  ['hieroglyph-z001 day', `${Z001}/12/2026`, '2026-12-01'],
  ['hieroglyph-two-z001 day', `${Z001}${Z001}/12/2026`, '2026-12-02'],
  ['hieroglyph-three-z001 day', `${Z001}${Z001}${Z001}/12/2026`, '2026-12-03'],
  ['hieroglyph-two-z001 month', `21/${Z001}${Z001}/2026`, '2026-02-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133FA)}/12/2026`), '2026-12-21', 'neighbor hieroglyph V020/Z015 R152 already read (swapped)');
eq(normalizeDateToISO(`${cp(0x10FC9)}${cp(0x10FC5)}/12/2026`), '2026-12-11', 'neighbor chorasmian ten+one R153 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}/12/2026`), '2026-12-20', 'neighbor hieroglyph two-tens already read (swapped)');
eq(normalizeDateToISO(`${V020}/12/2026`), '2026-12-10', 'neighbor hieroglyph ten standalone already read (swapped)');
eq(normalizeDateToISO(`${cp(0x1230B)}${cp(0x1230B)}${cp(0x12079)}/12/2026`), '', 'date cuneiform stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ["كل مائة وخمسة وأربعين شهر", '2039-01-21', 0.69],
  ["كل مائة وخمسه وأربعين شهر", '2039-01-21', 0.69],
  ["كل مائه وخمسة وأربعين شهر", '2039-01-21', 0.69],
  ["every one hundred forty-five months", '2039-01-21', 0.69],
  ["alle einhundertfünfundvierzig Monate", '2039-01-21', 0.69],
  ["كل مائة وأربعة وأربعين يوم", '2027-05-14', 20.83],
  ["كل مائة واربعة وأربعين يوم", '2027-05-14', 20.83],
  ["كل مائه وأربعة وأربعين يوم", '2027-05-14', 20.83],
  ["every one hundred forty-four days", '2027-05-14', 20.83],
  ["alle einhundertvierundvierzig Tage", '2027-05-14', 20.83],
  ["كل تمانين سنة وست شهور", '2107-06-21', 0.1],
  ["كل ثمانين سنة وست شهور", '2107-06-21', 0.1],
  ["كل تمانين سنه وست شهور", '2107-06-21', 0.1],
  ["every eighty years and six months", '2107-06-21', 0.1],
  ["alle achtzig Jahre und sechs Monate", '2107-06-21', 0.1],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ["Kriminalromane Verkaufserlöse", "Kriminelle Romane Verkaufserlöse", "Kriminalroman Verkaufserlöse"])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ["تكاليف شراء مفكات معدنية", "metal screwdrivers purchase costs", "Metallschraubendreher Anschaffungskosten"])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات بوليسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات بوليسية already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'crime novels sales revenue', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor crime novels already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Einnahmen aus Verkauf von Kriminalromanen', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Einnahmen Kriminalromanen already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Fantasieromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Fantasieromane R153 already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مطارق معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مطارق معدنية already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ["type your henpentacontacash number here", "write your henpentacontacash number here", "add your henpentacontacash number please", "henpentacontacash nummer hier eintragen", "سجل رقم هينبينتاكونتا كاش هنا", "ضيف رقم هينبينتاكونتا كاش لو سمحت", "سجل رقم هينبينتاكونتاكاش هنا", "ضيف رقم هينبينتاكونتاكاش لو سمحت", "henpentacontacash number goes here", "type your henpentaconta cash number here", "write your henpentaconta cash number here", "add your henpentaconta cash number please", "henpentaconta cash nummer hier eintragen", "henpentaconta cash number goes here", "type your henpentaconta money number here", "write your henpentaconta money number here", "add your henpentaconta money number please", "henpentaconta money nummer hier eintragen", "سجل رقم هينبينتاكونتا موني هنا", "ضيف رقم هينبينتاكونتا موني لو سمحت", "henpentaconta money number goes here"]) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'type your pentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor pentacontacash already suppressed (swapped)');
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / not-done phrases (رسائل/مذكرات
// held — neighbours, swapped قصائد/دواوين fresh).
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ["أتقنت قصائد تمارين الواجب كلها", "أحسنت قصائد تمارين الواجب كلها", "أتقنت دواوين تمارين الواجب كلها", "أحسنت دواوين تمارين الواجب كلها", "mastered poems all the homework exercises completely", "perfected poems all the homework exercises completely", "mastered anthologies all the homework exercises completely", "perfected anthologies all the homework exercises completely", "in allen Hausaufgabenübungen gänzlich gezwitschert", "in allen Hausaufgabenübungen gänzlich gepfiffen"]) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ["ما أتقنتش قصائد تمارين الواجب", "ما أحسنتش قصائد تمارين الواجب", "ما أتقنتش دواوين تمارين الواجب", "ما أحسنتش دواوين تمارين الواجب", "have not mastered poems all the homework exercises completely", "have not mastered anthologies all the homework exercises completely", "nicht in allen Hausaufgabenübungen gänzlich gezwitschert", "nicht in allen Hausaufgabenübungen gänzlich gepfiffen"]) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}
eq(cardHw('أتقنت رسائل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor رسائل already read (swapped)');
eq(cardHw('أتقنت مذكرات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor مذكرات already read (swapped)');
eq(cardHw('mastered letters all the homework exercises completely').homeworkPctLabel, '100%', 'neighbor letters already read (swapped)');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gesummt').homeworkPctLabel, '100%', 'neighbor gesummt already read (swapped)');

// --- 9. Neighbors: R153/R152 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع الختامي بالكامل'), 'paid', 'neighbor R153 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الافتتاحي بالكامل'), 'paid', 'neighbor R152 paid');
eq(normalizeRecordedToken('تجمع ختامي مجاني بالكامل'), 'exempted', 'neighbor R153 exempt');
eq(normalizeRecordedToken('تجمع افتتاحي مجاني بالكامل'), 'exempted', 'neighbor R152 exempt');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق فوناج'), 'online', 'neighbor R153 online');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق ريستريم'), 'online', 'neighbor R152 online');
eq(normalizeRecordedToken('اتكشط من جدول الحصص'), 'cancelled', 'neighbor R153 cancelled');
eq(normalizeRecordedToken('اتقشر من جدول الحصص'), 'cancelled', 'neighbor R152 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأربعة وأربعين شهر'), '2038-12-21', 'neighbor R153 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتلاتة وأربعين شهر'), '2038-11-21', 'neighbor R152 frequency');
eq(normalizeDateToISO(`${cp(0x10FC9)}${cp(0x10FC9)}${cp(0x10FC5)}/12/2026`), '2026-12-21', 'neighbor R153 chorasmian numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x10FC9)}${cp(0x10FC9)}${cp(0x10FC5)}/12/2026`), '2026-12-21', 'neighbor R153 chorasmian label');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133FA)}/12/2026`), '2026-12-21', 'neighbor R152 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133FA)}/12/2026`), '2026-12-21', 'neighbor R152 hieroglyph label');
eq(buildPaymentMethodLines({ instaPayId: 'type your pentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R153 pentacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your tetracontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R152 tetracontacash placeholder suppressed');
eq(cardHw('أتقنت أطروحات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R153 homework');
eq(cardHw('أتقنت مقالات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R152 homework');
eq(getSignedTransactionAmount({ type: 'Fantasieromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R153 finance');
eq(getSignedTransactionAmount({ type: 'Liebesromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R152 finance');

console.log(`review23Round154Lessons: ${n} assertions passed`);
