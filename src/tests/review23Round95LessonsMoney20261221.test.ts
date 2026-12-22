/** Review23 round95 LESSONS/MONEY.
 * Fresh beyond R94: قبضت فلوس الدرس بالكامل re-billed
 * (استلمت فلوس الدرس بالكامل/collected the lesson
 * money fully/Stundengeld vollständig kassiert fresh;
 * collected the lesson money in full already read —
 * neighbour), لسه فلوس الدرس ما وصلنيش خالص kin
 * owing (لسه فلوس الحصة ما وصلنيش خالص/lesson money
 * has still not reached me at all/Stundengeld ist
 * bei mir noch gar nicht angekommen fresh; lesson
 * amount kin already read — neighbours, kept), دفع
 * ستة وعشرين تمن الحصة بس/paid a twenty-sixth of
 * the lesson price/nur ein Sechsundzwanzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * الدرس/present from the moment the lesson started/
 * ab dem Moment des Stundenstarts anwesend present,
 * ما حضرش الدرس النهاردة خالص/did not attend the
 * lesson at all today/war überhaupt nicht in der
 * heutigen Stunde absent, درس لايف عبر دايالباد
 * variants (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * دايالباد, live/online lesson via dialpad,
 * Live-/Online-Stunde über Dialpad) platform,
 * وجاهية/حضوري في مقر المدرسة الألمانية/face to face
 * at the german school/Präsenz in der deutschen
 * Schule offline, اتلغى من جدول الحصص cancelled
 * (اتلغى من الجدول/was struck off the schedule/aus
 * dem Stundenplan entfernt worden fresh), ندوة
 * مجانية تماما/completely/wholly free seminar/
 * völlig/gänzlich kostenloses Seminar exempt,
 * uncovered numeral kin: Braille digits ⠁-⠚, die
 * faces ⚀-⚅ (dropped to a wrong day), keycap digit
 * sequences, CJK 十 ten (百 hundred and Roman Ⅹ stay
 * invalid — Roman/acrophonic non-positional ruled),
 * كل ستة وتمانين شهر/خمسة وتمانين يوم/واحد وعشرين
 * سنة وست شهور frequencies advancing monthly,
 * finance categories (دخل بيع التدريبات الصوتية/
 * audio drill sales income/Einnahmen aus Verkauf
 * von Audioübungen income, مصاريف شراء المحايات/
 * eraser purchase expenses/Ausgaben für
 * Radiergummikauf expense) signing 0, joined
 * fastcash/fast money placeholders reaching parents
 * (spaced fast cash and فاستكاش kin too), homework
 * ختمت تمارين الواجب كلها/wrapped up all the
 * homework exercises completely/alle
 * Hausaufgabenübungen gänzlich abgeschlossen + ما
 * ختمتش تمارين الواجب/have not wrapped up all the
 * homework exercises completely/die
 * Hausaufgabenübungen nicht gänzlich abgeschlossen.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round95LessonsMoney20261221.test.ts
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
for (const s of ['قبضت فلوس الدرس بالكامل', 'استلمت فلوس الدرس بالكامل', 'collected the lesson money fully', 'collected the lesson money in full', 'Stundengeld vollständig kassiert', 'Stundengeld vollständig eingezogen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الدرس ما وصلنيش خالص', 'لسه فلوس الحصة ما وصلنيش خالص', 'lesson money has still not reached me at all', 'lesson amount has still not reached me at all', 'Stundengeld ist bei mir noch gar nicht angekommen', 'Stundenbetrag ist bei mir noch gar nicht angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع ستة وعشرين تمن الحصة بس', 'paid a twenty-sixth of the lesson price', 'nur ein Sechsundzwanzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الدرس', 'present from the moment the lesson started', 'ab dem Moment des Stundenstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الدرس النهاردة خالص', 'did not attend the lesson at all today', 'war überhaupt nicht in der heutigen Stunde']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر دايالباد', 'حصة لايف عبر دايالباد', 'درس مباشر عبر دايالباد', 'درس لايف على دايالباد', 'live lesson via dialpad', 'online lesson via dialpad', 'Live-Stunde über Dialpad', 'Online-Stunde über Dialpad']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الألمانية', 'حضوري في مقر المدرسة الألمانية', 'face to face at the german school', 'Präsenz in der deutschen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتلغى من جدول الحصص', 'اتلغى من الجدول', 'was struck off the schedule', 'aus dem Stundenplan entfernt worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['ندوة مجانية تماما', 'completely free seminar', 'wholly free seminar', 'völlig kostenloses Seminar', 'gänzlich kostenloses Seminar']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Braille/die/keycap/CJK-ten numeral kin.
const glyph = (cp: number) => String.fromCodePoint(cp);
const NUM_CASES: Array<[string, string, string]> = [
  ['braille twenty-one day', '⠃⠁/12/2026', '2026-12-21'],
  ['braille ten month', '21/⠁⠚/2026', '2026-10-21'],
  ['braille twenty-nine day', '⠃⠊/12/2026', '2026-12-29'],
  ['die face two day', '⚁1/12/2026', '2026-12-21'],
  ['die face six day', '2⚅/12/2026', '2026-12-26'],
  ['die face one ten month', '21/⚀0/2026', '2026-10-21'],
  ['keycap twenty-one day', '2️⃣1️⃣/12/2026', '2026-12-21'],
  ['keycap ten month', '21/1️⃣0️⃣/2026', '2026-10-21'],
  ['keycap bare twenty-one day', '2⃣1⃣/12/2026', '2026-12-21'],
  ['cjk ten month', '21/十/2026', '2026-10-21'],
  ['cjk ten day', '十/12/2026', '2026-12-10'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅹ/2026'), '', 'date roman ten stays invalid');
eq(normalizeDateToISO(`${glyph(0x109D2)}/2/2026`), '', 'date meroitic hundred stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل ستة وتمانين شهر', '2034-02-21', 1.16],
  ['every eighty-six months', '2034-02-21', 1.16],
  ['alle sechsundachtzig Monate', '2034-02-21', 1.16],
  ['كل خمسة وتمانين يوم', '2027-03-16', 35.29],
  ['every eighty-five days', '2027-03-16', 35.29],
  ['alle fünfundachtzig Tage', '2027-03-16', 35.29],
  ['كل واحد وعشرين سنة وست شهور', '2048-06-21', 0.39],
  ['every twenty-one years and six months', '2048-06-21', 0.39],
  ['alle einundzwanzig Jahre und sechs Monate', '2048-06-21', 0.39],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع التدريبات الصوتية', 'audio drill sales income', 'Einnahmen aus Verkauf von Audioübungen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء المحايات', 'eraser purchase expenses', 'Ausgaben für Radiergummikauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your fastcash number here', 'write your fastcash number here', 'add your fastcash number please', 'fastcash nummer hier eintragen', 'سجل رقم فاست كاش هنا', 'ضيف رقم فاست كاش لو سمحت', 'سجل رقم فاستكاش هنا', 'ضيف رقم فاستكاش لو سمحت', 'fastcash number goes here', 'type your fast cash number here', 'write your fast cash number here', 'add your fast cash number please', 'fast cash nummer hier eintragen', 'fast cash number goes here', 'type your fast money number here', 'write your fast money number here', 'add your fast money number please', 'fast money nummer hier eintragen', 'سجل رقم فاست موني هنا', 'ضيف رقم فاست موني لو سمحت', 'fast money number goes here']) {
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
for (const hw of ['ختمت تمارين الواجب كلها', 'wrapped up all the homework exercises completely', 'alle Hausaufgabenübungen gänzlich abgeschlossen']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما ختمتش تمارين الواجب', 'have not wrapped up all the homework exercises completely', 'die Hausaufgabenübungen nicht gänzlich abgeschlossen']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R94/R93 phrases + already-working forms.
eq(normalizeRecordedToken('استلمت فلوس الدرس كاملة'), 'paid', 'neighbor R94 paid');
eq(normalizeRecordedToken('قبضت مبلغ الحصة كاملة'), 'paid', 'neighbor R93 paid');
eq(normalizeRecordedToken('درس لايف عبر رينجسنترال'), 'online', 'neighbor R94 online');
eq(normalizeRecordedToken('درس لايف عبر زوهو'), 'online', 'neighbor R93 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل خمسة وتمانين شهر'), '2034-01-21', 'neighbor R94 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل أربعة وتمانين شهر'), '2033-12-21', 'neighbor R93 frequency');
eq(normalizeDateToISO('念/12/2026'), '2026-12-20', 'neighbor R94 cjk numerals');
eq(normalizeDateToISO(`${glyph(0x10E6A)}/12/2026`), '2026-12-20', 'neighbor R93 rumi numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your swiftcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R94 swiftcash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your midpaycash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R93 midpaycash placeholder suppressed');
eq(cardHw('كملت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R94 homework');
eq(cardHw('خلصت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R93 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع المراجعات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R94 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الشروحات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R93 finance');

console.log(`review23Round95LessonsMoney: ${n} assertions passed`);
