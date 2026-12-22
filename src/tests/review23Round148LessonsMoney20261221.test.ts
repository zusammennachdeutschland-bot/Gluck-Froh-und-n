/** Review23 round148 LESSONS/MONEY.
 * Fresh beyond R147 (checklist R146+R147 deduped; every
 * group probe-failed before the fix, already-working
 * kin swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التأهيلي بالكامل kin (التنموي R147 + التوعوي R146
 * already read — neighbours; collected/received the
 * qualifying gathering/meeting amount in full,
 * Qualifizierungstreffenbeitrag/
 * Qualifizierungsbegegnungsbeitrag komplett bekommen —
 * probe-failed fresh, not held from R143 ندوة تأهيلية),
 * لسه فلوس الحصة ما اتحمستليش/ما اتنشطتليش خالص kin
 * owing (اتسخنت/اتدفت R147 + اتولعت/اتشببت/اتوهجت/
 * اتألقت/اتلمعت/اتبرقت/اتشعشعت + sparkled/shimmered/
 * flickered + hervorgeflackert/hervorgeschimmert already
 * read — swapped; blazed/smoldered +
 * hervoraufgeleuchtet/hervoraufgeglommen fresh), دفع
 * تسعة وسبعين تمن الحصة بس/paid a seventy-ninth of
 * the lesson price/nur ein Neunundsiebzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * التجمع/اللقاء التأهيلي + حضر بداية التجمع التأهيلي
 * present (التنموي already read — neighbour), ما حضرش
 * التجمع/اللقاء التأهيلي النهاردة خالص absent, حصة لايف
 * عبر تطبيق رينج سنترال/رينج سنترال variants (live/
 * online lesson via ringcentral app, Live-/Online-
 * Stunde über RingCentral App — bare درس لايف عبر
 * رينجسنترال + bare via ringcentral already read,
 * swapped) platform (بلوجينز already read — neighbour),
 * وجاهية/حضوري في مقر المدرسة الغانية/الكينية, face
 * to face at the ghanaian/kenyan school, Präsenz in
 * der ghanaischen/kenianischen Schule offline
 * (المكسيكية/السلفادورية R147 + الكوبية/الهندوراسية/
 * النيكاراغوية/الفيجية/الساموية already read —
 * neighbours/swapped), اتفسخ/اتبتر من جدول الحصص
 * cancelled (اترفس/اتقلب R147 + اتشال/اتنقل/اتزاح/
 * اتطرد/اتكنس/اتشطب + removed/shifted/struck/crossed/
 * swept/tossed/hurled + entfernt/verschoben/gestrichen
 * already read, swapped; was severed/axed off the
 * schedule, aus dem Stundenplan gefegt/geworfen worden
 * fresh), تجمع/لقاء تأهيلي مجاني بالكامل,
 * completely/wholly free qualifying gathering/meeting,
 * völlig kostenloses Qualifizierungstreffen/gänzlich
 * kostenlose Qualifizierungsbegegnung exempt (تنموي
 * مجاني بالكامل already read — neighbour), Nabataean
 * tens U+108AD = 10 + one U+108A7 repeated additively,
 * composites (date/label misread the repeated
 * tens/ones; standalone ten/one and ten+one already
 * read — neighbours, Palmyrene/Imperial Aramaic
 * repeated already read), Elymaic letter, Greek
 * acrophonic one, Roman Ⅻ and fraction glyphs stay
 * invalid — fraction partial stays partial), كل مائة
 * وتسعة وتلاتين شهر/مائة وتمانية وتلاتين يوم/أربعة
 * وسبعين سنة وست شهور frequencies advancing monthly
 * (138 شهر already read — neighbour), finance
 * categories (عوائد بيع روايات جريمة/crime novels
 * sales revenue/Einnahmen aus Verkauf von
 * Verbrechensromanen income — روايات بوليسية already
 * read R143, swapped; تكاليف شراء فراجير معدنية/
 * metal compasses purchase costs/Metallzirkel
 * Anschaffungskosten expense) signing 0 (روايات غموض/
 * مناقل معدنية already read — neighbours), joined
 * hexatriacontacash/hexatriaconta-money placeholders
 * reaching parents (spaced hexatriaconta cash and
 * هيكساترياكونتا كاش/هيكساترياكونتا موني kin too;
 * pentatriacontacash kin already read — neighbour),
 * homework أتقنت ديوان/أحسنت ملحمة تمارين الواجب
 * كلها/mastered anthology/epic all the homework
 * exercises completely/in allen Hausaufgabenübungen
 * gänzlich gebrummt/gesäuselt + ما أتقنتش ديوان/ما
 * أحسنتش ملحمة تمارين الواجب/have not mastered
 * anthology all the homework exercises completely/
 * nicht in allen Hausaufgabenübungen gänzlich gebrummt
 * (أتقنت مسرحية/رواية + geflüstert/gesummt already
 * read — neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round148LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التأهيلي بالكامل', 'استلمت مبلغ التجمع التأهيلي بالكامل', 'قبضت مبلغ اللقاء التأهيلي بالكامل', 'استلمت مبلغ اللقاء التأهيلي بالكامل', 'collected the qualifying gathering amount in full', 'received the qualifying gathering amount in full', 'collected the qualifying meeting amount in full', 'received the qualifying meeting amount in full', 'Qualifizierungstreffenbeitrag komplett bekommen', 'Qualifizierungsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتحمستليش خالص', 'لسه فلوس الدرس ما اتحمستليش خالص', 'لسه فلوس الحصة ما اتنشطتليش خالص', 'لسه فلوس الدرس ما اتنشطتليش خالص', 'session money has still not blazed for me at all', 'lesson money has still not blazed for me at all', 'session money has still not smoldered for me at all', 'lesson money has still not smoldered for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgeleuchtet worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgeleuchtet worden', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgeglommen worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgeglommen worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تسعة وسبعين تمن الحصة بس', 'paid a seventy-ninth of the lesson price', 'nur ein Neunundsiebzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التأهيلي', 'حضر من لحظة بداية اللقاء التأهيلي', 'حضر بداية التجمع التأهيلي', 'حضر بداية اللقاء التأهيلي', 'present from the moment the qualifying gathering started', 'present from the moment the qualifying meeting started', 'ab dem Moment des Qualifizierungsbegegnungsstarts anwesend', 'ab dem Moment des Qualifizierungstreffenbeginns anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التأهيلي النهاردة خالص', 'ما حضرش اللقاء التأهيلي النهاردة خالص', 'ما حضرش التجمع التأهيلي خالص', 'ما حضرش اللقاء التأهيلي خالص', 'did not attend the qualifying gathering at all today', 'did not attend the qualifying meeting at all today', 'war überhaupt nicht bei der heutigen Qualifizierungsbegegnung', 'war überhaupt nicht bei der heutigen Qualifizierungsveranstaltung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة لايف عبر تطبيق رينج سنترال', 'درس مباشر عبر تطبيق رينج سنترال', 'درس لايف على تطبيق رينج سنترال', 'حصة لايف على تطبيق رينج سنترال', 'حصة لايف عبر رينج سنترال', 'درس مباشر عبر رينج سنترال', 'درس لايف على رينج سنترال', 'حصة لايف على رينج سنترال', 'live lesson via ringcentral app', 'online lesson via ringcentral app', 'live lesson via the ringcentral app', 'online lesson via the ringcentral app', 'Live-Stunde über RingCentral App', 'Online-Stunde über RingCentral App', 'Live-Stunde über die RingCentral App', 'Online-Stunde über die RingCentral App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الغانية', 'حضوري في مقر المدرسة الغانية', 'face to face at the ghanaian school', 'Präsenz in der ghanaischen Schule', 'وجاهية في مقر المدرسة الكينية', 'حضوري في مقر المدرسة الكينية', 'face to face at the kenyan school', 'Präsenz in der kenianischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتفسخ من جدول الحصص', 'اتبتر من جدول الحصص', 'was severed off the schedule', 'aus dem Stundenplan gefegt worden', 'was axed off the schedule', 'aus dem Stundenplan geworfen worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تأهيلي مجاني بالكامل', 'لقاء تأهيلي مجاني بالكامل', 'completely free qualifying gathering', 'wholly free qualifying meeting', 'completely free qualifying meeting', 'wholly free qualifying gathering', 'völlig kostenloses Qualifizierungstreffen', 'gänzlich kostenlose Qualifizierungsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تنموي مجاني بالكامل'), 'exempted', 'neighbor تجمع تنموي مجاني بالكامل already read (swapped)');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق بلوجينز'), 'online', 'neighbor بلوجينز already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر رينجسنترال'), 'online', 'neighbor درس لايف عبر رينجسنترال already read (swapped)');
eq(normalizeRecordedToken('live lesson via ringcentral'), 'online', 'neighbor bare ringcentral already read (swapped)');
eq(normalizeRecordedToken('اترفس من جدول الحصص'), 'cancelled', 'neighbor اترفس R147 already read (swapped)');
eq(normalizeRecordedToken('اتشال من جدول الحصص'), 'cancelled', 'neighbor اتشال already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتسخنتليش خالص'), 'not_paid', 'neighbor اتسخنت R147 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتدفتليش خالص'), 'not_paid', 'neighbor اتدفت R147 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتولعتليش خالص'), 'not_paid', 'neighbor اتولعت already read (swapped)');
eq(normalizeRecordedToken('session money has still not sparkled for me at all'), 'not_paid', 'neighbor sparkled already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التنموي بالكامل'), 'paid', 'neighbor التنموي R147 already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التوعوي بالكامل'), 'paid', 'neighbor التوعوي R146 already read (swapped)');
eq(normalizeRecordedToken('collected the growth gathering amount in full'), 'paid', 'neighbor growth already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة المكسيكية'), 'offline', 'neighbor المكسيكية R147 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الكوبية'), 'offline', 'neighbor الكوبية already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الهندوراسية'), 'offline', 'neighbor الهندوراسية already read (swapped)');
eq(normalizeRecordedToken('present from the moment the growth gathering started'), 'present', 'neighbor growth present already read (swapped)');
eq(normalizeRecordedToken('completely free growth gathering'), 'exempted', 'neighbor growth free already read (swapped)');

// --- 4. Nabataean tens + one composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NTEN = cp(0x108AD); // Nabataean ten, repeated additively
const NONE = cp(0x108A7); // Nabataean one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['nabataean-ten two-ones day', `${NTEN}${NONE}${NONE}/12/2026`, '2026-12-12'],
  ['nabataean-ten three-ones day', `${NTEN}${NONE}${NONE}${NONE}/12/2026`, '2026-12-13'],
  ['nabataean-two-tens one day', `${NTEN}${NTEN}${NONE}/12/2026`, '2026-12-21'],
  ['nabataean-two-tens two-ones day', `${NTEN}${NTEN}${NONE}${NONE}/12/2026`, '2026-12-22'],
  ['nabataean-three-tens one day', `${NTEN}${NTEN}${NTEN}${NONE}/12/2026`, '2026-12-31'],
  ['nabataean-ten four-ones day', `${NTEN}${NONE}${NONE}${NONE}${NONE}/12/2026`, '2026-12-14'],
  ['nabataean-ten five-ones day', `${NTEN}${NONE}${NONE}${NONE}${NONE}${NONE}/12/2026`, '2026-12-15'],
  ['nabataean-two-tens three-ones day', `${NTEN}${NTEN}${NONE}${NONE}${NONE}/12/2026`, '2026-12-23'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${NTEN}${NONE}/12/2026`), '2026-12-11', 'neighbor nabataean ten+one already read (swapped)');
eq(normalizeDateToISO(`${NTEN}/12/2026`), '2026-12-10', 'neighbor nabataean standalone ten already read');
eq(normalizeDateToISO(`${NONE}/12/2026`), '2026-12-01', 'neighbor nabataean standalone one already read');
eq(normalizeDateToISO(`${cp(0x10FE0)}/12/2026`), '', 'date elymaic letter stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وتسعة وتلاتين شهر', '2038-07-21', 0.72],
  ['كل مائة وتسعة وثلاثين شهر', '2038-07-21', 0.72],
  ['كل مائه وتسعة وتلاتين شهر', '2038-07-21', 0.72],
  ['every one hundred thirty-nine months', '2038-07-21', 0.72],
  ['alle einhundertneununddreißig Monate', '2038-07-21', 0.72],
  ['كل مائة وتمانية وتلاتين يوم', '2027-05-08', 21.74],
  ['كل مائه وتمانية وتلاتين يوم', '2027-05-08', 21.74],
  ['every one hundred thirty-eight days', '2027-05-08', 21.74],
  ['alle einhundertachtunddreißig Tage', '2027-05-08', 21.74],
  ['كل أربعة وسبعين سنة وست شهور', '2101-06-21', 0.11],
  ['كل أربعة وسبعين سنه وست شهور', '2101-06-21', 0.11],
  ['every seventy-four years and six months', '2101-06-21', 0.11],
  ['alle vierundsiebzig Jahre und sechs Monate', '2101-06-21', 0.11],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات جريمة', 'crime novels sales revenue', 'Einnahmen aus Verkauf von Verbrechensromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء فراجير معدنية', 'metal compasses purchase costs', 'Metallzirkel Anschaffungskosten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات غموض', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات غموض already read');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات بوليسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات بوليسية already read R143 (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مناقل معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مناقل معدنية already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your hexatriacontacash number here', 'write your hexatriacontacash number here', 'add your hexatriacontacash number please', 'hexatriacontacash nummer hier eintragen', 'سجل رقم هيكساترياكونتا كاش هنا', 'ضيف رقم هيكساترياكونتا كاش لو سمحت', 'سجل رقم هيكساترياكونتاكاش هنا', 'ضيف رقم هيكساترياكونتاكاش لو سمحت', 'hexatriacontacash number goes here', 'type your hexatriaconta cash number here', 'write your hexatriaconta cash number here', 'add your hexatriaconta cash number please', 'hexatriaconta cash nummer hier eintragen', 'hexatriaconta cash number goes here', 'type your hexatriaconta money number here', 'write your hexatriaconta money number here', 'add your hexatriaconta money number please', 'hexatriaconta money nummer hier eintragen', 'سجل رقم هيكساترياكونتا موني هنا', 'ضيف رقم هيكساترياكونتا موني لو سمحت', 'hexatriaconta money number goes here']) {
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
for (const hw of ['أتقنت ديوان تمارين الواجب كلها', 'أحسنت ديوان تمارين الواجب كلها', 'أتقنت ملحمة تمارين الواجب كلها', 'أحسنت ملحمة تمارين الواجب كلها', 'mastered anthology all the homework exercises completely', 'perfected anthology all the homework exercises completely', 'mastered epic all the homework exercises completely', 'perfected epic all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich gebrummt', 'in allen Hausaufgabenübungen gänzlich gesäuselt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش ديوان تمارين الواجب', 'ما أحسنتش ديوان تمارين الواجب', 'ما أتقنتش ملحمة تمارين الواجب', 'ما أحسنتش ملحمة تمارين الواجب', 'have not mastered anthology all the homework exercises completely', 'have not mastered epic all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich gebrummt', 'nicht in allen Hausaufgabenübungen gänzlich gesäuselt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}


// --- 9. Neighbors: R147/R146 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التنموي بالكامل'), 'paid', 'neighbor R147 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التوعوي بالكامل'), 'paid', 'neighbor R146 paid');
eq(normalizeRecordedToken('تجمع تنموي مجاني بالكامل'), 'exempted', 'neighbor R147 exempt');
eq(normalizeRecordedToken('تجمع توعوي مجاني بالكامل'), 'exempted', 'neighbor R146 exempt');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق بلوجينز'), 'online', 'neighbor R147 online');
eq(normalizeRecordedToken('حصة لايف عبر جوتو ميتينج'), 'online', 'neighbor R146 online');
eq(normalizeRecordedToken('اترفس من جدول الحصص'), 'cancelled', 'neighbor R147 cancelled');
eq(normalizeRecordedToken('اتهز من جدول الحصص'), 'cancelled', 'neighbor R146 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتمانية وتلاتين شهر'), '2038-06-21', 'neighbor R147 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وسبعة وتلاتين شهر'), '2038-05-21', 'neighbor R146 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x1087E)}${cp2(0x10879)}${cp2(0x10879)}/12/2026`), '2026-12-12', 'neighbor R147 palmyrene numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x1087E)}${cp2(0x10879)}${cp2(0x10879)}/12/2026`), '2026-12-12', 'neighbor R147 palmyrene label');
eq(normalizeDateToISO(`${cp2(0x108FD)}${cp2(0x108FB)}${cp2(0x108FB)}/12/2026`), '2026-12-12', 'neighbor R146 hatran numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x108FD)}${cp2(0x108FB)}${cp2(0x108FB)}/12/2026`), '2026-12-12', 'neighbor R146 hatran label');
eq(buildPaymentMethodLines({ instaPayId: 'type your pentatriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R147 pentatriacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your tetratriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R146 tetratriacontacash placeholder suppressed');
eq(cardHw('أتقنت مسرحية تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R147 homework');
eq(cardHw('أتقنت قصيدة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R146 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geflüstert').homeworkPctLabel, '100%', 'neighbor geflüstert already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات غموض', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R147 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات رعب', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R146 finance');

console.log(`review23Round148LessonsMoney: ${n} assertions passed`);
