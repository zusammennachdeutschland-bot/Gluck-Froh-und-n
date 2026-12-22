/** Review23 round150 LESSONS/MONEY.
 * Fresh beyond R149 (checklist R148+R149 deduped; every
 * group probe-failed before the fix, already-working
 * kin swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * الإعدادي بالكامل kin (التوجيهي R149 + التأهيلي R148
 * already read — neighbours; collected/received the
 * preparatory gathering/meeting amount in full,
 * Vorbereitungstreffenbeitrag/
 * Vorbereitungsbegegnungsbeitrag komplett bekommen —
 * probe-failed fresh), لسه فلوس الحصة ما اترونقتليش/
 * ما اتزهزهتليش خالص kin owing (اتلهوجت/اتشوطت R149 +
 * اتبرقت/اتلمعت/اتشعشعت/اتلألأت/اتسطعت/اتألقت +
 * shimmered/gleamed/twinkled/sparkled/coruscated/
 * scintillated + hervorgefunkelt/hervorgeschimmert/
 * hervorgeblitzt/hervorgeleuchtet already read —
 * swapped; fulgurated/refulged +
 * hervoraufgestrahlt/hervoraufgeglänzt fresh), دفع
 * واحد وتمانين تمن الحصة بس/paid an eighty-first of
 * the lesson price/nur ein Einundachtzigstel des
 * Stundenpreises bezahlt partial, حضر بداية التجمع/
 * اللقاء الإعدادي + present from the moment the
 * preparatory gathering/meeting started + ab dem
 * Moment des Vorbereitungstreffenbeginns/
 * Vorbereitungsbegegnungsbeginns anwesend present
 * (حضر بداية التجمع التوجيهي + orientation EN already
 * read — neighbours), ما حضرش التجمع/اللقاء الإعدادي
 * خالص absent (التوجيهي already read — neighbour),
 * حصة لايف عبر تطبيق جيتسي/ديلي variants (live/online
 * lesson via jitsi/daily app, Live-/Online-Stunde
 * über Jitsi/Daily App — bare عبر جيتسي + bare via
 * jitsi already read, swapped; bare عبر ديلي + via
 * daily fresh) platform (ويرباي/جوتو ويبينار R149
 * already read — neighbours), وجاهية/حضوري في مقر
 * المدرسة النيجيرية/الإثيوبية, face to face at the
 * nigerian/ethiopian school, Präsenz in der
 * nigerianischen/äthiopischen Schule offline
 * (الكاميرونية/السنغالية R149 + الغانية/الكينية
 * already read — neighbours), اتحش/اتنتف من جدول
 * الحصص cancelled (اتجز/اتقصف R149 + اتفسخ/اتبتر +
 * sheared/clipped + geschoren/gemäht already read,
 * swapped; was mowed/plucked off the schedule, aus
 * dem Stundenplan gerupft/gesichelt worden fresh),
 * تجمع/لقاء إعدادي مجاني بالكامل, completely/wholly
 * free preparatory gathering/meeting, völlig
 * kostenlose Vorbereitungsveranstaltung/gänzlich
 * kostenloses Vorbereitungstreffen exempt (orientation
 * free + völlig kostenloses Orientierungstreffen
 * already read — neighbours/swapped), Samaritan and
 * Mandaic have no numeral codepoints at all (letters
 * only, probe '' — swapped Greek acrophonic tens
 * U+10160-10164 repeated additively + ones
 * U+10159/1015A composites, date and label read ''
 * incl. standalone ten/one and ten+one; Phoenician
 * repeated already read R149 — neighbour, Samaritan/
 * Mandaic letter, Attic drachma, Roman Ⅻ and fraction
 * glyphs stay invalid — fraction partial stays
 * partial), كل مائة وواحد وأربعين شهر/مائة وأربعين
 * يوم/ستة وسبعين سنة وست شهور frequencies advancing
 * monthly (140 شهر already read — neighbour), finance
 * categories (عوائد بيع روايات أسطورية/mythical novels
 * sales revenue/Mythenromane Verkaufserlöse +
 * Einnahmen aus Verkauf von Mythenromanen income —
 * all probe-signed 0 fresh; تكاليف شراء مبارد
 * معدنية/metal files purchase costs/Metallfeilen
 * Anschaffungskosten expense) signing 0 (روايات
 * مغامرات/أزاميل معدنية already read — neighbours),
 * joined octatriacontacash/octatriaconta-money
 * placeholders reaching parents (spaced octatriaconta
 * cash and أوكتاترياكونتا كاش/أوكتاترياكونتا موني kin
 * too; heptatriacontacash kin already read —
 * neighbour), homework أتقنت يوميات/أحسنت رسائل
 * تمارين الواجب كلها/mastered diaries/letters all the
 * homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich gewispert/geraunt +
 * ما أتقنتش يوميات/ما أحسنتش رسائل تمارين الواجب/have
 * not mastered diaries all the homework exercises
 * completely/nicht in allen Hausaufgabenübungen
 * gänzlich gewispert (أتقنت سيرة/مذكرات + gemurmelt/
 * gehaucht/geflüstert already read — neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round150LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع الإعدادي بالكامل', 'استلمت مبلغ التجمع الإعدادي بالكامل', 'قبضت مبلغ اللقاء الإعدادي بالكامل', 'استلمت مبلغ اللقاء الإعدادي بالكامل', 'collected the preparatory gathering amount in full', 'received the preparatory gathering amount in full', 'collected the preparatory meeting amount in full', 'received the preparatory meeting amount in full', 'Vorbereitungstreffenbeitrag komplett bekommen', 'Vorbereitungsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اترونقتليش خالص', 'لسه فلوس الدرس ما اترونقتليش خالص', 'لسه فلوس الحصة ما اتزهزهتليش خالص', 'لسه فلوس الدرس ما اتزهزهتليش خالص', 'session money has still not fulgurated for me at all', 'lesson money has still not fulgurated for me at all', 'session money has still not refulged for me at all', 'lesson money has still not refulged for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgestrahlt worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgestrahlt worden', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgeglänzt worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgeglänzt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع واحد وتمانين تمن الحصة بس', 'paid an eighty-first of the lesson price', 'nur ein Einundachtzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر بداية التجمع الإعدادي', 'حضر بداية اللقاء الإعدادي', 'حضر من لحظة بداية التجمع الإعدادي', 'حضر من لحظة بداية اللقاء الإعدادي', 'present from the moment the preparatory gathering started', 'present from the moment the preparatory meeting started', 'ab dem Moment des Vorbereitungstreffenbeginns anwesend', 'ab dem Moment des Vorbereitungsbegegnungsbeginns anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع الإعدادي خالص', 'ما حضرش اللقاء الإعدادي خالص', 'ما حضرش التجمع الإعدادي النهاردة خالص', 'ما حضرش اللقاء الإعدادي النهاردة خالص', 'did not attend the preparatory gathering at all today', 'did not attend the preparatory meeting at all today', 'war überhaupt nicht bei der heutigen Vorbereitungsveranstaltung', 'war überhaupt nicht beim heutigen Vorbereitungstreffen']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة لايف عبر تطبيق جيتسي', 'درس مباشر عبر تطبيق جيتسي', 'درس لايف على تطبيق جيتسي', 'حصة لايف على تطبيق جيتسي', 'حصة لايف عبر تطبيق ديلي', 'درس مباشر عبر تطبيق ديلي', 'درس لايف على تطبيق ديلي', 'حصة لايف على تطبيق ديلي', 'حصة لايف عبر ديلي', 'حصة لايف على ديلي', 'درس مباشر عبر ديلي', 'live lesson via jitsi app', 'online lesson via the jitsi app', 'online lesson via jitsi app', 'live lesson via the jitsi app', 'live lesson via daily app', 'online lesson via the daily app', 'online lesson via daily app', 'live lesson via the daily app', 'live lesson via daily', 'Live-Stunde über Jitsi App', 'Online-Stunde über die Jitsi App', 'Live-Stunde über die Jitsi App', 'Online-Stunde über Jitsi App', 'Live-Stunde über Daily App', 'Online-Stunde über die Daily App', 'Live-Stunde über die Daily App', 'Online-Stunde über Daily App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة النيجيرية', 'حضوري في مقر المدرسة النيجيرية', 'face to face at the nigerian school', 'Präsenz in der nigerianischen Schule', 'وجاهية في مقر المدرسة الإثيوبية', 'حضوري في مقر المدرسة الإثيوبية', 'face to face at the ethiopian school', 'Präsenz in der äthiopischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتحش من جدول الحصص', 'اتنتف من جدول الحصص', 'was mowed off the schedule', 'aus dem Stundenplan gerupft worden', 'was plucked off the schedule', 'aus dem Stundenplan gesichelt worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع إعدادي مجاني بالكامل', 'لقاء إعدادي مجاني بالكامل', 'completely free preparatory gathering', 'wholly free preparatory meeting', 'completely free preparatory meeting', 'wholly free preparatory gathering', 'völlig kostenlose Vorbereitungsveranstaltung', 'gänzlich kostenloses Vorbereitungstreffen', 'völlig kostenloses Vorbereitungstreffen']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع توجيهي مجاني بالكامل'), 'exempted', 'neighbor تجمع توجيهي مجاني بالكامل R149 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق ويرباي'), 'online', 'neighbor ويرباي R149 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف عبر جيتسي'), 'online', 'neighbor bare عبر جيتسي already read (swapped)');
eq(normalizeRecordedToken('live lesson via jitsi'), 'online', 'neighbor bare jitsi already read (swapped)');
eq(normalizeRecordedToken('اتجز من جدول الحصص'), 'cancelled', 'neighbor اتجز R149 already read (swapped)');
eq(normalizeRecordedToken('اتشال من جدول الحصص'), 'cancelled', 'neighbor اتشال already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتلهوجتليش خالص'), 'not_paid', 'neighbor اتلهوجت R149 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتبرقتليش خالص'), 'not_paid', 'neighbor اتبرقت already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتلمعتليش خالص'), 'not_paid', 'neighbor اتلمعت already read (swapped)');
eq(normalizeRecordedToken('session money has still not shimmered for me at all'), 'not_paid', 'neighbor shimmered already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التوجيهي بالكامل'), 'paid', 'neighbor التوجيهي R149 already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التأهيلي بالكامل'), 'paid', 'neighbor التأهيلي R148 already read (swapped)');
eq(normalizeRecordedToken('collected the orientation gathering amount in full'), 'paid', 'neighbor orientation already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الكاميرونية'), 'offline', 'neighbor الكاميرونية R149 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الغانية'), 'offline', 'neighbor الغانية already read (swapped)');
eq(normalizeRecordedToken('حضر بداية التجمع التوجيهي'), 'present', 'neighbor حضر بداية التجمع التوجيهي already read (swapped)');
eq(normalizeRecordedToken('ما حضرش التجمع التوجيهي خالص'), 'absent', 'neighbor absent التوجيهي already read (swapped)');
eq(normalizeRecordedToken('completely free orientation gathering'), 'exempted', 'neighbor orientation free already read (swapped)');
eq(normalizeRecordedToken('völlig kostenloses Orientierungstreffen'), 'exempted', 'neighbor völlig kostenloses Orientierungstreffen already read (swapped)');

// --- 4. Greek acrophonic repeated tens + ones composite numeral kin
// (Samaritan/Mandaic have no numeral codepoints — letters only).
const cp = (c: number) => String.fromCodePoint(c);
const GTEN = cp(0x10160); // Greek acrophonic Troezenian ten, repeated additively
const GONE = cp(0x10159); // Greek acrophonic Thespian one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['greek-two-tens one day', `${GTEN}${GTEN}${GONE}/12/2026`, '2026-12-21'],
  ['greek-two-tens two-ones day', `${GTEN}${GTEN}${GONE}${GONE}/12/2026`, '2026-12-22'],
  ['greek-three-tens one day', `${GTEN}${GTEN}${GTEN}${GONE}/12/2026`, '2026-12-31'],
  ['greek-two-tens three-ones day', `${GTEN}${GTEN}${GONE}${GONE}${GONE}/12/2026`, '2026-12-23'],
  ['greek-two-tens day', `${GTEN}${GTEN}/12/2026`, '2026-12-20'],
  ['greek-three-tens day', `${GTEN}${GTEN}${GTEN}/12/2026`, '2026-12-30'],
  ['greek-ten one day', `${GTEN}${GONE}/12/2026`, '2026-12-11'],
  ['greek-standalone ten day', `${GTEN}/12/2026`, '2026-12-10'],
  ['greek-standalone one day', `${GONE}/12/2026`, '2026-12-01'],
  ['greek-hermionian two-tens one day', `${cp(0x10162)}${cp(0x10162)}${cp(0x1015A)}/12/2026`, '2026-12-21'],
  ['greek-messenian two-tens day', `${cp(0x10163)}${cp(0x10163)}/12/2026`, '2026-12-20'],
  ['greek-thespian ten one day', `${cp(0x10164)}${GONE}/12/2026`, '2026-12-11'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x10917)}${cp(0x10917)}${cp(0x10916)}/12/2026`), '2026-12-21', 'neighbor phoenician repeated R149 already read (swapped)');
eq(normalizeDateToISO(`${cp(0x800)}/12/2026`), '', 'date samaritan letter stays invalid (no numerals)');
eq(normalizeDateToISO(`${cp(0x840)}/12/2026`), '', 'date mandaic letter stays invalid (no numerals)');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek attic drachma stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وواحد وأربعين شهر', '2038-09-21', 0.71],
  ['كل مائة وواحد واربعين شهر', '2038-09-21', 0.71],
  ['كل مائه وواحد وأربعين شهر', '2038-09-21', 0.71],
  ['every one hundred forty-one months', '2038-09-21', 0.71],
  ['alle einhunderteinundvierzig Monate', '2038-09-21', 0.71],
  ['كل مائة وأربعين يوم', '2027-05-10', 21.43],
  ['كل مائة واربعين يوم', '2027-05-10', 21.43],
  ['كل مائه وأربعين يوم', '2027-05-10', 21.43],
  ['every one hundred forty days', '2027-05-10', 21.43],
  ['alle einhundertvierzig Tage', '2027-05-10', 21.43],
  ['كل ستة وسبعين سنة وست شهور', '2103-06-21', 0.11],
  ['كل سته وسبعين سنه وست شهور', '2103-06-21', 0.11],
  ['every seventy-six years and six months', '2103-06-21', 0.11],
  ['alle sechsundsiebzig Jahre und sechs Monate', '2103-06-21', 0.11],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات أسطورية', 'mythical novels sales revenue', 'Mythenromane Verkaufserlöse', 'Einnahmen aus Verkauf von Mythenromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء مبارد معدنية', 'metal files purchase costs', 'Metallfeilen Anschaffungskosten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات مغامرات', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات مغامرات R149 already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء أزاميل معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor أزاميل معدنية already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your octatriacontacash number here', 'write your octatriacontacash number here', 'add your octatriacontacash number please', 'octatriacontacash nummer hier eintragen', 'سجل رقم أوكتاترياكونتا كاش هنا', 'ضيف رقم أوكتاترياكونتا كاش لو سمحت', 'سجل رقم أوكتاترياكونتاكاش هنا', 'ضيف رقم أوكتاترياكونتاكاش لو سمحت', 'octatriacontacash number goes here', 'type your octatriaconta cash number here', 'write your octatriaconta cash number here', 'add your octatriaconta cash number please', 'octatriaconta cash nummer hier eintragen', 'octatriaconta cash number goes here', 'type your octatriaconta money number here', 'write your octatriaconta money number here', 'add your octatriaconta money number please', 'octatriaconta money nummer hier eintragen', 'سجل رقم أوكتاترياكونتا موني هنا', 'ضيف رقم أوكتاترياكونتا موني لو سمحت', 'octatriaconta money number goes here']) {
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
for (const hw of ['أتقنت يوميات تمارين الواجب كلها', 'أحسنت يوميات تمارين الواجب كلها', 'أتقنت رسائل تمارين الواجب كلها', 'أحسنت رسائل تمارين الواجب كلها', 'mastered diaries all the homework exercises completely', 'perfected diaries all the homework exercises completely', 'mastered letters all the homework exercises completely', 'perfected letters all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich gewispert', 'in allen Hausaufgabenübungen gänzlich geraunt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش يوميات تمارين الواجب', 'ما أحسنتش يوميات تمارين الواجب', 'ما أتقنتش رسائل تمارين الواجب', 'ما أحسنتش رسائل تمارين الواجب', 'have not mastered diaries all the homework exercises completely', 'have not mastered letters all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich gewispert', 'nicht in allen Hausaufgabenübungen gänzlich geraunt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R149/R148 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التوجيهي بالكامل'), 'paid', 'neighbor R149 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التأهيلي بالكامل'), 'paid', 'neighbor R148 paid');
eq(normalizeRecordedToken('تجمع توجيهي مجاني بالكامل'), 'exempted', 'neighbor R149 exempt');
eq(normalizeRecordedToken('تجمع تأهيلي مجاني بالكامل'), 'exempted', 'neighbor R148 exempt');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق ويرباي'), 'online', 'neighbor R149 online');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق رينج سنترال'), 'online', 'neighbor R148 online');
eq(normalizeRecordedToken('اتجز من جدول الحصص'), 'cancelled', 'neighbor R149 cancelled');
eq(normalizeRecordedToken('اتفسخ من جدول الحصص'), 'cancelled', 'neighbor R148 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأربعين شهر'), '2038-08-21', 'neighbor R149 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتسعة وتلاتين شهر'), '2038-07-21', 'neighbor R148 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x10917)}${cp2(0x10917)}${cp2(0x10916)}/12/2026`), '2026-12-21', 'neighbor R149 phoenician numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10917)}${cp2(0x10917)}${cp2(0x10916)}/12/2026`), '2026-12-21', 'neighbor R149 phoenician label');
eq(normalizeDateToISO(`${cp2(0x108AD)}${cp2(0x108AD)}${cp2(0x108A7)}/12/2026`), '2026-12-21', 'neighbor R148 nabataean numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x108AD)}${cp2(0x108AD)}${cp2(0x108A7)}/12/2026`), '2026-12-21', 'neighbor R148 nabataean label');
eq(buildPaymentMethodLines({ instaPayId: 'type your heptatriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R149 heptatriacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your hexatriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R148 hexatriacontacash placeholder suppressed');
eq(cardHw('أتقنت سيرة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R149 homework');
eq(cardHw('أتقنت ديوان تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R148 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geflüstert').homeworkPctLabel, '100%', 'neighbor geflüstert already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات مغامرات', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R149 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات جريمة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R148 finance');

console.log(`review23Round150LessonsMoney: ${n} assertions passed`);
