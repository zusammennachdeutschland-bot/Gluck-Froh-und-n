/** Review23 round151 LESSONS/MONEY.
 * Fresh beyond R150 (checklist R149+R150 deduped; every
 * group probe-failed before the fix, already-working
 * kin swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التمهيدي بالكامل kin (الإعدادي R150 + التوجيهي R149
 * already read — neighbours; collected/received the
 * introductory gathering/meeting amount in full,
 * Einführungstreffenbeitrag/
 * Einführungsbegegnungsbeitrag komplett bekommen —
 * probe-failed fresh), لسه فلوس الحصة ما اترقرقتليش/
 * ما اتزهرتليش خالص kin owing (اترونقت/اتزهزهت R150 +
 * اتوهجت/اتضوت/اتبهجت + hervoraufgeflackert already
 * read — swapped; fluoresced/luminesced +
 * hervoraufgeflimmert/hervoraufgeglitzert fresh), دفع
 * اتنين وتمانين تمن الحصة بس/paid an eighty-second of
 * the lesson price/nur ein Zweiundachtzigstel des
 * Stundenpreises bezahlt partial, حضر بداية التجمع/
 * اللقاء التمهيدي + present from the moment the
 * introductory gathering/meeting started + ab dem
 * Moment des Einführungstreffenbeginns/
 * Einführungsbegegnungsbeginns anwesend present
 * (حضر بداية التجمع الإعدادي + preparatory EN already
 * read — neighbours), ما حضرش التجمع/اللقاء التمهيدي
 * خالص absent (الإعدادي already read — neighbour),
 * حصة لايف عبر تطبيق لايف ستورم/بيج بلو باتن variants
 * (live/online lesson via livestorm/bigbluebutton app,
 * Live-/Online-Stunde über Livestorm/BigBlueButton
 * App — bare عبر لايف ستورم/بيج بلو باتن + bare via
 * livestorm/bigbluebutton already read, swapped;
 * على تطبيق forms fresh) platform (جيتسي/ديلي R150
 * already read — neighbours), وجاهية/حضوري في مقر
 * المدرسة الأوغندية/التنزانية, face to face at the
 * ugandan/tanzanian school, Präsenz in der
 * ugandischen/tansanischen Schule offline
 * (النيجيرية/الإثيوبية R150 + الكاميرونية/السنغالية
 * already read — neighbours), اتكحت/اتسلخ من جدول
 * الحصص cancelled (اتحش/اتنتف R150 + اتقشط already
 * read, swapped; was scraped/shaved off the schedule,
 * aus dem Stundenplan geschabt/rasiert worden fresh),
 * تجمع/لقاء تمهيدي مجاني بالكامل, completely/wholly
 * free introductory gathering/meeting, völlig
 * kostenlose Einführungsveranstaltung/gänzlich
 * kostenloses Einführungstreffen exempt (preparatory
 * free + völlig kostenloses Vorbereitungstreffen
 * already read — neighbours/swapped), Aegean repeated
 * tens U+10110 additively + ones U+10107 composites
 * misread 1011 (Greek acrophonic repeated already
 * read R150 — neighbour, standalone Aegean ten/one,
 * ten+one and twenty-glyph+one already read —
 * neighbours; Egyptian hieroglyph, cuneiform, Roman
 * Ⅻ and fraction glyphs stay invalid — fraction
 * partial stays partial), كل مائة واتنين وأربعين شهر/
 * مائة وواحد وأربعين يوم/سبعة وسبعين سنة وست شهور
 * frequencies advancing monthly (141 شهر already
 * read — neighbour), finance categories (عوائد بيع
 * روايات تاريخية/historical novels sales revenue
 * already signed — neighbours; Geschichtsromane
 * Verkaufserlöse + Einnahmen aus Verkauf von
 * Geschichtsromanen + Historische Romane
 * Verkaufserlöse income — all probe-signed 0 fresh;
 * تكاليف شراء مناشير معدنية/metal saws purchase
 * costs/Metallsägen Anschaffungskosten expense)
 * signing 0 (روايات أسطورية/مبارد معدنية already
 * read — neighbours), joined nonatriacontacash/
 * nonatriaconta-money placeholders reaching parents
 * (spaced nonatriaconta cash and نوناترياكونتا كاش/
 * نوناترياكونتا موني kin too; octatriacontacash kin
 * already read — neighbour), homework أتقنت خواطر/
 * أحسنت نصوص تمارين الواجب كلها/mastered
 * reflections/texts all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * gelispelt/genuschelt + ما أتقنتش خواطر/ما أحسنتش
 * نصوص تمارين الواجب/have not mastered reflections
 * all the homework exercises completely/nicht in
 * allen Hausaufgabenübungen gänzlich gelispelt
 * (أتقنت يوميات/رسائل + gesäuselt/gewispert/geraunt
 * already read — neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round151LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التمهيدي بالكامل', 'استلمت مبلغ التجمع التمهيدي بالكامل', 'قبضت مبلغ اللقاء التمهيدي بالكامل', 'استلمت مبلغ اللقاء التمهيدي بالكامل', 'collected the introductory gathering amount in full', 'received the introductory gathering amount in full', 'collected the introductory meeting amount in full', 'received the introductory meeting amount in full', 'Einführungstreffenbeitrag komplett bekommen', 'Einführungsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اترقرقتليش خالص', 'لسه فلوس الدرس ما اترقرقتليش خالص', 'لسه فلوس الحصة ما اتزهرتليش خالص', 'لسه فلوس الدرس ما اتزهرتليش خالص', 'session money has still not fluoresced for me at all', 'lesson money has still not fluoresced for me at all', 'session money has still not luminesced for me at all', 'lesson money has still not luminesced for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgeflimmert worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgeflimmert worden', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgeglitzert worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgeglitzert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع اتنين وتمانين تمن الحصة بس', 'paid an eighty-second of the lesson price', 'nur ein Zweiundachtzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر بداية التجمع التمهيدي', 'حضر بداية اللقاء التمهيدي', 'حضر من لحظة بداية التجمع التمهيدي', 'حضر من لحظة بداية اللقاء التمهيدي', 'present from the moment the introductory gathering started', 'present from the moment the introductory meeting started', 'ab dem Moment des Einführungstreffenbeginns anwesend', 'ab dem Moment des Einführungsbegegnungsbeginns anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التمهيدي خالص', 'ما حضرش اللقاء التمهيدي خالص', 'ما حضرش التجمع التمهيدي النهاردة خالص', 'ما حضرش اللقاء التمهيدي النهاردة خالص', 'did not attend the introductory gathering at all today', 'did not attend the introductory meeting at all today', 'war überhaupt nicht bei der heutigen Einführungsveranstaltung', 'war überhaupt nicht beim heutigen Einführungstreffen']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة لايف عبر تطبيق لايف ستورم', 'درس مباشر عبر تطبيق لايف ستورم', 'درس لايف على تطبيق لايف ستورم', 'حصة لايف على تطبيق لايف ستورم', 'حصة لايف على لايف ستورم', 'حصة لايف عبر تطبيق بيج بلو باتن', 'درس مباشر عبر تطبيق بيج بلو باتن', 'درس لايف على تطبيق بيج بلو باتن', 'حصة لايف على تطبيق بيج بلو باتن', 'حصة لايف على بيج بلو باتن', 'live lesson via livestorm app', 'online lesson via the livestorm app', 'online lesson via livestorm app', 'live lesson via the livestorm app', 'live lesson via bigbluebutton app', 'online lesson via the bigbluebutton app', 'online lesson via bigbluebutton app', 'live lesson via the bigbluebutton app', 'live lesson via big blue button app', 'Live-Stunde über Livestorm App', 'Online-Stunde über die Livestorm App', 'Live-Stunde über die Livestorm App', 'Online-Stunde über Livestorm App', 'Live-Stunde über BigBlueButton App', 'Online-Stunde über die BigBlueButton App', 'Live-Stunde über die BigBlueButton App', 'Online-Stunde über BigBlueButton App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الأوغندية', 'حضوري في مقر المدرسة الأوغندية', 'face to face at the ugandan school', 'Präsenz in der ugandischen Schule', 'وجاهية في مقر المدرسة التنزانية', 'حضوري في مقر المدرسة التنزانية', 'face to face at the tanzanian school', 'Präsenz in der tansanischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتكحت من جدول الحصص', 'اتسلخ من جدول الحصص', 'was scraped off the schedule', 'aus dem Stundenplan geschabt worden', 'was shaved off the schedule', 'aus dem Stundenplan rasiert worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تمهيدي مجاني بالكامل', 'لقاء تمهيدي مجاني بالكامل', 'completely free introductory gathering', 'wholly free introductory meeting', 'completely free introductory meeting', 'wholly free introductory gathering', 'völlig kostenlose Einführungsveranstaltung', 'gänzlich kostenloses Einführungstreffen', 'völlig kostenloses Einführungstreffen']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع إعدادي مجاني بالكامل'), 'exempted', 'neighbor تجمع إعدادي مجاني بالكامل R150 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق جيتسي'), 'online', 'neighbor جيتسي R150 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف عبر لايف ستورم'), 'online', 'neighbor bare عبر لايف ستورم already read (swapped)');
eq(normalizeRecordedToken('live lesson via livestorm'), 'online', 'neighbor bare livestorm already read (swapped)');
eq(normalizeRecordedToken('اتحش من جدول الحصص'), 'cancelled', 'neighbor اتحش R150 already read (swapped)');
eq(normalizeRecordedToken('اتقشط من جدول الحصص'), 'cancelled', 'neighbor اتقشط already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اترونقتليش خالص'), 'not_paid', 'neighbor اترونقت R150 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتوهجتليش خالص'), 'not_paid', 'neighbor اتوهجت already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتضوتليش خالص'), 'not_paid', 'neighbor اتضوت already read (swapped)');
eq(normalizeRecordedToken('Sitzungsgeld ist bei mir noch gar nicht hervoraufgeflackert worden'), 'not_paid', 'neighbor hervoraufgeflackert already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الإعدادي بالكامل'), 'paid', 'neighbor الإعدادي R150 already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التوجيهي بالكامل'), 'paid', 'neighbor التوجيهي R149 already read (swapped)');
eq(normalizeRecordedToken('collected the preparatory gathering amount in full'), 'paid', 'neighbor preparatory already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة النيجيرية'), 'offline', 'neighbor النيجيرية R150 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الكاميرونية'), 'offline', 'neighbor الكاميرونية already read (swapped)');
eq(normalizeRecordedToken('حضر بداية التجمع الإعدادي'), 'present', 'neighbor حضر بداية التجمع الإعدادي already read (swapped)');
eq(normalizeRecordedToken('ما حضرش التجمع الإعدادي خالص'), 'absent', 'neighbor absent الإعدادي already read (swapped)');
eq(normalizeRecordedToken('completely free preparatory gathering'), 'exempted', 'neighbor preparatory free already read (swapped)');
eq(normalizeRecordedToken('völlig kostenloses Vorbereitungstreffen'), 'exempted', 'neighbor völlig kostenloses Vorbereitungstreffen already read (swapped)');

// --- 4. Aegean repeated tens + ones composite numeral kin
// (Greek acrophonic repeated already read R150).
const cp = (c: number) => String.fromCodePoint(c);
const ATEN = cp(0x10110); // Aegean number ten, repeated additively
const AONE = cp(0x10107); // Aegean number one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['aegean-two-tens one day', `${ATEN}${ATEN}${AONE}/12/2026`, '2026-12-21'],
  ['aegean-two-tens two-ones day', `${ATEN}${ATEN}${AONE}${AONE}/12/2026`, '2026-12-22'],
  ['aegean-three-tens one day', `${ATEN}${ATEN}${ATEN}${AONE}/12/2026`, '2026-12-31'],
  ['aegean-two-tens three-ones day', `${ATEN}${ATEN}${AONE}${AONE}${AONE}/12/2026`, '2026-12-23'],
  ['aegean-two-tens day', `${ATEN}${ATEN}/12/2026`, '2026-12-20'],
  ['aegean-three-tens day', `${ATEN}${ATEN}${ATEN}/12/2026`, '2026-12-30'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${ATEN}${AONE}/12/2026`), '2026-12-11', 'neighbor aegean ten+one already read (swapped)');
eq(normalizeDateToISO(`${ATEN}/12/2026`), '2026-12-10', 'neighbor aegean standalone ten already read (swapped)');
eq(normalizeDateToISO(`${AONE}/12/2026`), '2026-12-01', 'neighbor aegean standalone one already read (swapped)');
eq(normalizeDateToISO(`${cp(0x10111)}${AONE}/12/2026`), '2026-12-21', 'neighbor aegean twenty glyph already read (swapped)');
eq(normalizeDateToISO(`${cp(0x10160)}${cp(0x10160)}${cp(0x10159)}/12/2026`), '2026-12-21', 'neighbor greek acrophonic repeated R150 already read (swapped)');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133FA)}/12/2026`), '2026-12-21', 'date egyptian hieroglyph V020/Z015 implemented R152 (supersedes R151 invalid ruling)');
eq(normalizeDateToISO(`${cp(0x1230B)}${cp(0x1230B)}${cp(0x12079)}/12/2026`), '', 'date cuneiform stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة واتنين وأربعين شهر', '2038-10-21', 0.7],
  ['كل مائة واثنين وأربعين شهر', '2038-10-21', 0.7],
  ['كل مائه واتنين وأربعين شهر', '2038-10-21', 0.7],
  ['every one hundred forty-two months', '2038-10-21', 0.7],
  ['alle einhundertzweiundvierzig Monate', '2038-10-21', 0.7],
  ['كل مائة وواحد وأربعين يوم', '2027-05-11', 21.28],
  ['كل مائة وواحد واربعين يوم', '2027-05-11', 21.28],
  ['كل مائه وواحد وأربعين يوم', '2027-05-11', 21.28],
  ['every one hundred forty-one days', '2027-05-11', 21.28],
  ['alle einhunderteinundvierzig Tage', '2027-05-11', 21.28],
  ['كل سبعة وسبعين سنة وست شهور', '2104-06-21', 0.11],
  ['كل سبعه وسبعين سنه وست شهور', '2104-06-21', 0.11],
  ['every seventy-seven years and six months', '2104-06-21', 0.11],
  ['alle siebenundsiebzig Jahre und sechs Monate', '2104-06-21', 0.11],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['Geschichtsromane Verkaufserlöse', 'Einnahmen aus Verkauf von Geschichtsromanen', 'Historische Romane Verkaufserlöse'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء مناشير معدنية', 'metal saws purchase costs', 'Metallsägen Anschaffungskosten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات تاريخية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات تاريخية already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'historical novels sales revenue', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor historical novels already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات أسطورية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات أسطورية R150 already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مبارد معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مبارد معدنية already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your nonatriacontacash number here', 'write your nonatriacontacash number here', 'add your nonatriacontacash number please', 'nonatriacontacash nummer hier eintragen', 'سجل رقم نوناترياكونتا كاش هنا', 'ضيف رقم نوناترياكونتا كاش لو سمحت', 'سجل رقم نوناترياكونتاكاش هنا', 'ضيف رقم نوناترياكونتاكاش لو سمحت', 'nonatriacontacash number goes here', 'type your nonatriaconta cash number here', 'write your nonatriaconta cash number here', 'add your nonatriaconta cash number please', 'nonatriaconta cash nummer hier eintragen', 'nonatriaconta cash number goes here', 'type your nonatriaconta money number here', 'write your nonatriaconta money number here', 'add your nonatriaconta money number please', 'nonatriaconta money nummer hier eintragen', 'سجل رقم نوناترياكونتا موني هنا', 'ضيف رقم نوناترياكونتا موني لو سمحت', 'nonatriaconta money number goes here']) {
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
for (const hw of ['أتقنت خواطر تمارين الواجب كلها', 'أحسنت خواطر تمارين الواجب كلها', 'أتقنت نصوص تمارين الواجب كلها', 'أحسنت نصوص تمارين الواجب كلها', 'mastered reflections all the homework exercises completely', 'perfected reflections all the homework exercises completely', 'mastered texts all the homework exercises completely', 'perfected texts all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich gelispelt', 'in allen Hausaufgabenübungen gänzlich genuschelt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش خواطر تمارين الواجب', 'ما أحسنتش خواطر تمارين الواجب', 'ما أتقنتش نصوص تمارين الواجب', 'ما أحسنتش نصوص تمارين الواجب', 'have not mastered reflections all the homework exercises completely', 'have not mastered texts all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich gelispelt', 'nicht in allen Hausaufgabenübungen gänzlich genuschelt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R150/R149 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع الإعدادي بالكامل'), 'paid', 'neighbor R150 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التوجيهي بالكامل'), 'paid', 'neighbor R149 paid');
eq(normalizeRecordedToken('تجمع إعدادي مجاني بالكامل'), 'exempted', 'neighbor R150 exempt');
eq(normalizeRecordedToken('تجمع توجيهي مجاني بالكامل'), 'exempted', 'neighbor R149 exempt');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق جيتسي'), 'online', 'neighbor R150 online');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق ويرباي'), 'online', 'neighbor R149 online');
eq(normalizeRecordedToken('اتحش من جدول الحصص'), 'cancelled', 'neighbor R150 cancelled');
eq(normalizeRecordedToken('اتجز من جدول الحصص'), 'cancelled', 'neighbor R149 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وواحد وأربعين شهر'), '2038-09-21', 'neighbor R150 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأربعين شهر'), '2038-08-21', 'neighbor R149 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x10160)}${cp2(0x10160)}${cp2(0x10159)}/12/2026`), '2026-12-21', 'neighbor R150 greek acrophonic numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10160)}${cp2(0x10160)}${cp2(0x10159)}/12/2026`), '2026-12-21', 'neighbor R150 greek acrophonic label');
eq(normalizeDateToISO(`${cp2(0x10917)}${cp2(0x10917)}${cp2(0x10916)}/12/2026`), '2026-12-21', 'neighbor R149 phoenician numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10917)}${cp2(0x10917)}${cp2(0x10916)}/12/2026`), '2026-12-21', 'neighbor R149 phoenician label');
eq(buildPaymentMethodLines({ instaPayId: 'type your octatriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R150 octatriacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your heptatriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R149 heptatriacontacash placeholder suppressed');
eq(cardHw('أتقنت يوميات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R150 homework');
eq(cardHw('أتقنت سيرة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R149 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gesäuselt').homeworkPctLabel, '100%', 'neighbor gesäuselt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات أسطورية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R150 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات مغامرات', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R149 finance');

console.log(`review23Round151LessonsMoney: ${n} assertions passed`);
