/** Review23 round99 LESSONS/MONEY.
 * Fresh beyond R98: قبضت مبلغ الدرس بالكامل kin
 * variants re-billed (قبضت/استلمت مبلغ الدرس كاملا,
 * collected the lesson amount fully, received the
 * session amount fully+completely, Sitzungsbetrag
 * vollständig bekommen fresh; قبضت مبلغ الدرس
 * بالكامل/collected in full/Stundenbetrag kassiert
 * already read — neighbours), لسه فلوس الحصة ما
 * جاتليش خالص kin owing (لسه فلوس الدرس ما جاتليش
 * خالص/session money has still not come to me at
 * all/Sitzungs-+Stundengeld ist bei mir noch gar
 * nicht eingetroffen fresh; lesson EN kin already
 * read — neighbour), دفع تلاتين تمن الحصة بس/paid
 * a thirtieth of the lesson price/nur ein
 * Dreißigstel des Stundenpreises bezahlt partial,
 * حضر من لحظة بداية الورشة/present from the moment
 * the workshop started/ab dem Moment des
 * Workshopstarts anwesend present, ما حضرش الورشة
 * النهاردة خالص/did not attend the workshop at all
 * today/war überhaupt nicht im heutigen Workshop
 * absent, درس لايف عبر لايف ستورم variants (حصة
 * لايف عبر/درس مباشر عبر/درس لايف على لايف ستورم,
 * live/online lesson via livestorm, Live-/Online-
 * Stunde über Livestorm) platform, وجاهية/حضوري في
 * مقر المدرسة الصينية/face to face at the chinese
 * school/Präsenz in der chinesischen Schule
 * offline, انمسح من جدول الحصص cancelled (انمسح
 * من الجدول/was wiped off the schedule/aus dem
 * Stundenplan gewischt worden fresh; entfernt kin
 * already read — neighbour), حلقة مجانية تماما/
 * completely/wholly free circle/völlig/gänzlich
 * kostenloser Kreis exempt, uncovered numeral kin:
 * one+plain-ten composites 一十/一十一/一十九/
 * 壹十/壹十一/壹十壹/壹十二 + 壹十貳/一十二 month
 * (read '' / dropped to a wrong day in labels;
 * 肆十一 out-of-range, 百 hundred, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays
 * partial), كل تسعين شهر/تسعة وتمانين يوم/خمسة
 * وعشرين سنة وست شهور frequencies advancing
 * monthly, finance categories (دخل بيع التلخيصات
 * الصوتية/Einnahmen aus Verkauf von
 * Audiozusammenfassungen income — audio summary
 * EN already read, neighbour — مصاريف شراء
 * المثلثات/set square purchase expenses/Ausgaben
 * für Geodreieckkauf expense) signing 0, joined
 * speedycash/speedy money placeholders reaching
 * parents (spaced speedy cash and سبيديكاش kin
 * too), homework أديت تمارين الواجب كلها/performed
 * all the homework exercises completely/alle
 * Hausaufgabenübungen gänzlich ausgeführt + ما
 * أديتش تمارين الواجب/have not performed all the
 * homework exercises completely/die
 * Hausaufgabenübungen nicht gänzlich ausgeführt.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round99LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الدرس كاملا', 'استلمت مبلغ الدرس كاملا', 'collected the lesson amount fully', 'received the session amount fully', 'received the session amount completely', 'Sitzungsbetrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما جاتليش خالص', 'لسه فلوس الدرس ما جاتليش خالص', 'session money has still not come to me at all', 'Sitzungsgeld ist bei mir noch gar nicht eingetroffen', 'Stundengeld ist bei mir noch gar nicht eingetroffen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تلاتين تمن الحصة بس', 'paid a thirtieth of the lesson price', 'nur ein Dreißigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الورشة', 'present from the moment the workshop started', 'ab dem Moment des Workshopstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الورشة النهاردة خالص', 'did not attend the workshop at all today', 'war überhaupt nicht im heutigen Workshop']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر لايف ستورم', 'حصة لايف عبر لايف ستورم', 'درس مباشر عبر لايف ستورم', 'درس لايف على لايف ستورم', 'live lesson via livestorm', 'online lesson via livestorm', 'Live-Stunde über Livestorm', 'Online-Stunde über Livestorm']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الصينية', 'حضوري في مقر المدرسة الصينية', 'face to face at the chinese school', 'Präsenz in der chinesischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['انمسح من جدول الحصص', 'انمسح من الجدول', 'was wiped off the schedule', 'aus dem Stundenplan gewischt worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['حلقة مجانية تماما', 'completely free circle', 'wholly free circle', 'völlig kostenloser Kreis', 'gänzlich kostenloser Kreis']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. One+plain-ten composite numeral kin.
const NUM_CASES: Array<[string, string, string]> = [
  ['one-ten ten day', '一十/12/2026', '2026-12-10'],
  ['one-ten eleven day', '一十一/12/2026', '2026-12-11'],
  ['one-ten nineteen day', '一十九/12/2026', '2026-12-19'],
  ['formal-one-ten ten day', '壹十/12/2026', '2026-12-10'],
  ['formal-one-ten eleven day', '壹十一/12/2026', '2026-12-11'],
  ['formal-one-ten formal-eleven day', '壹十壹/12/2026', '2026-12-11'],
  ['formal-one-ten twelve day', '壹十二/12/2026', '2026-12-12'],
  ['formal-one-ten twelve month', '21/壹十貳/2026', '2026-12-21'],
  ['one-ten twelve month', '21/一十二/2026', '2026-12-21'],
  ['one-ten eleven month', '21/一十一/2026', '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO('肆十一/12/2026'), '', 'date formal forty-one stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تسعين شهر', '2034-06-21', 1.11],
  ['every ninety months', '2034-06-21', 1.11],
  ['alle neunzig Monate', '2034-06-21', 1.11],
  ['كل تسعة وتمانين يوم', '2027-03-20', 33.71],
  ['every eighty-nine days', '2027-03-20', 33.71],
  ['alle neunundachtzig Tage', '2027-03-20', 33.71],
  ['كل خمسة وعشرين سنة وست شهور', '2052-06-21', 0.33],
  ['every twenty-five years and six months', '2052-06-21', 0.33],
  ['alle fünfundzwanzig Jahre und sechs Monate', '2052-06-21', 0.33],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع التلخيصات الصوتية', 'Einnahmen aus Verkauf von Audiozusammenfassungen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء المثلثات', 'set square purchase expenses', 'Ausgaben für Geodreieckkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your speedycash number here', 'write your speedycash number here', 'add your speedycash number please', 'speedycash nummer hier eintragen', 'سجل رقم سبيدي كاش هنا', 'ضيف رقم سبيدي كاش لو سمحت', 'سجل رقم سبيديكاش هنا', 'ضيف رقم سبيديكاش لو سمحت', 'speedycash number goes here', 'type your speedy cash number here', 'write your speedy cash number here', 'add your speedy cash number please', 'speedy cash nummer hier eintragen', 'speedy cash number goes here', 'type your speedy money number here', 'write your speedy money number here', 'add your speedy money number please', 'speedy money nummer hier eintragen', 'سجل رقم سبيدي موني هنا', 'ضيف رقم سبيدي موني لو سمحت', 'speedy money number goes here']) {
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
for (const hw of ['أديت تمارين الواجب كلها', 'performed all the homework exercises completely', 'alle Hausaufgabenübungen gänzlich ausgeführt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أديتش تمارين الواجب', 'have not performed all the homework exercises completely', 'die Hausaufgabenübungen nicht gänzlich ausgeführt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R98/R97 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الدرس بالكامل'), 'paid', 'neighbor R98 paid');
eq(normalizeRecordedToken('collected the lesson amount in full'), 'paid', 'neighbor already-read paid');
eq(normalizeRecordedToken('قبضت مبلغ الحصة بالكامل'), 'paid', 'neighbor R97 paid');
eq(normalizeRecordedToken('lesson money has still not come to me at all'), 'not_paid', 'neighbor already-read owing');
eq(normalizeRecordedToken('درس لايف عبر تشايم'), 'online', 'neighbor R98 online');
eq(normalizeRecordedToken('درس لايف عبر جوتو'), 'online', 'neighbor R97 online');
eq(normalizeRecordedToken('aus dem Stundenplan entfernt worden'), 'cancelled', 'neighbor entfernt cancelled');
eq(normalizeRecordedToken('انلغى من جدول الحصص'), 'cancelled', 'neighbor R98 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تسعة وتمانين شهر'), '2034-05-21', 'neighbor R98 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تمانية وتمانين شهر'), '2034-04-21', 'neighbor R97 frequency');
eq(normalizeDateToISO('一拾一/12/2026'), '2026-12-11', 'neighbor R98 digit-formal-ten numerals');
eq(normalizeDateToISO('拾壹/12/2026'), '2026-12-11', 'neighbor R97 formal-ten numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your rapidcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R98 rapidcash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your instantcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R97 instantcash placeholder suppressed');
eq(cardHw('غطيت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R98 homework');
eq(cardHw('حليت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R97 homework');
eq(getSignedTransactionAmount({ type: 'audio summary sales income', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor already-read finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع المناقشات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R98 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الحوارات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R97 finance');

console.log(`review23Round99LessonsMoney: ${n} assertions passed`);
