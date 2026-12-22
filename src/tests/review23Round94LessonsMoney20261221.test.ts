/** Review23 round94 LESSONS/MONEY.
 * Fresh beyond R93: استلمت فلوس الدرس كاملة re-billed
 * (collected the lesson money completely/Stundengeld
 * vollständig/komplett erhalten fresh; received the
 * lesson money in full already read — neighbour),
 * لسه فلوس الدرس ما جاليش خالص kin owing (لسه فلوس
 * الحصة ما جاليش خالص/lesson money has still not
 * come to me at all/Stundengeld ist bei mir immer
 * noch gar nicht eingetroffen fresh), دفع خمسة
 * وعشرين تمن الحصة بس/paid a twenty-fifth of the
 * lesson price/nur ein Fünfundzwanzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * الحصة/present from the moment the lesson began/
 * ab dem Moment des Stundenbeginns anwesend present,
 * ما حضرش الحصة النهاردة خالص/did not attend the
 * lesson today at all/war heute überhaupt nicht in
 * der Stunde absent, درس لايف عبر رينجسنترال variants
 * (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * رينجسنترال, live/online lesson via ringcentral,
 * Live-/Online-Stunde über RingCentral) platform,
 * وجاهية/حضوري في مقر المدرسة الإيطالية/face to face
 * at the italian school/Präsenz in der italienischen
 * Schule offline, اتشطب من جدول الحصص cancelled
 * (was struck off the timetable/aus dem Stundenplan
 * herausgestrichen already read — neighbours, kept;
 * was struck off the lesson timetable/aus dem
 * Stundenplan durchgestrichen fresh), ورشة مجانية
 * تماما/completely/wholly free workshop/völlig/
 * gänzlich kostenloser Workshop exempt, uncovered
 * numeral kin: CJK formal digits 壹-玖 + 念/卄 twenty
 * + 丗 thirty (皕 two hundred stays invalid),
 * combining Devanagari digits U+A8E0-A8E9, combining
 * Grantha digits U+11366-1136C, tag digits
 * U+E0030-E0039 (Roman/Greek acrophonic stay ruled
 * non-positional), كل خمسة وتمانين شهر/أربعة وتمانين
 * يوم/عشرين سنة وست شهور frequencies advancing
 * monthly, finance categories (دخل بيع المراجعات
 * الصوتية/audio revision sales income/Einnahmen aus
 * Verkauf von Audiowiederholungen income, مصاريف
 * شراء البرايات/sharpener purchase expenses/Ausgaben
 * für Anspitzerkauf expense) signing 0, joined
 * swiftcash/swift money placeholders reaching parents
 * (spaced swift cash and سويفتكاش kin too), homework
 * كملت تمارين الواجب كلها/done all the homework
 * exercises completely/alle Hausaufgabenübungen
 * komplett abgeschlossen + ما كملتش تمارين الواجب/
 * have not done all the homework exercises
 * completely/die Hausaufgabenübungen nicht komplett
 * abgeschlossen.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round94LessonsMoney20261221.test.ts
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
for (const s of ['استلمت فلوس الدرس كاملة', 'قبضت فلوس الدرس كاملة', 'collected the lesson money completely', 'received the lesson money in full', 'Stundengeld vollständig erhalten', 'Stundengeld komplett erhalten']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الدرس ما جاليش خالص', 'لسه فلوس الحصة ما جاليش خالص', 'lesson money has still not come to me at all', 'lesson amount has still not come to me at all', 'Stundengeld ist bei mir immer noch gar nicht eingetroffen', 'Stundenbetrag ist bei mir immer noch gar nicht eingetroffen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع خمسة وعشرين تمن الحصة بس', 'paid a twenty-fifth of the lesson price', 'nur ein Fünfundzwanzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الحصة', 'present from the moment the lesson began', 'ab dem Moment des Stundenbeginns anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الحصة النهاردة خالص', 'did not attend the lesson today at all', 'war heute überhaupt nicht in der Stunde']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر رينجسنترال', 'حصة لايف عبر رينجسنترال', 'درس مباشر عبر رينجسنترال', 'درس لايف على رينجسنترال', 'live lesson via ringcentral', 'online lesson via ringcentral', 'Live-Stunde über RingCentral', 'Online-Stunde über RingCentral']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الإيطالية', 'حضوري في مقر المدرسة الإيطالية', 'face to face at the italian school', 'Präsenz in der italienischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتشطب من جدول الحصص', 'اتشطب من الجدول', 'was struck off the lesson timetable', 'was struck off the timetable', 'aus dem Stundenplan durchgestrichen', 'aus dem Stundenplan herausgestrichen']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['ورشة مجانية تماما', 'completely free workshop', 'wholly free workshop', 'völlig kostenloser Workshop', 'gänzlich kostenloser Workshop']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. CJK-formal/combining/tag numeral kin.
const glyph = (cp: number) => String.fromCodePoint(cp);
const NUM_CASES: Array<[string, string, string]> = [
  ['cjk formal digit two day', '貳1/12/2026', '2026-12-21'],
  ['cjk formal digit one ten month', '21/壹0/2026', '2026-10-21'],
  ['cjk formal digit three thirty', '參0/12/2026', '2026-12-30'],
  ['cjk formal digit nine day', '2玖/12/2026', '2026-12-29'],
  ['cjk nian twenty', '念/12/2026', '2026-12-20'],
  ['cjk nian-alt twenty', '卄/12/2026', '2026-12-20'],
  ['cjk se thirty', '丗/12/2026', '2026-12-30'],
  ['combining devanagari two day', `${glyph(0xA8E2)}1/12/2026`, '2026-12-21'],
  ['combining devanagari ten month', `21/${glyph(0xA8E1)}${glyph(0xA8E0)}/2026`, '2026-10-21'],
  ['combining grantha two day', `${glyph(0x11368)}1/12/2026`, '2026-12-21'],
  ['combining grantha ten month', `21/${glyph(0x11367)}${glyph(0x11366)}/2026`, '2026-10-21'],
  ['tag digit two day', `${glyph(0xE0032)}1/12/2026`, '2026-12-21'],
  ['tag digit ten month', `21/${glyph(0xE0031)}${glyph(0xE0030)}/2026`, '2026-10-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO('皕/2/2026'), '', 'date cjk two hundred stays invalid');
eq(normalizeDateToISO(`${glyph(0x109D2)}/2/2026`), '', 'date meroitic hundred stays invalid');
eq(normalizeDateToISO(`${glyph(0x10119)}/2/2026`), '', 'date aegean hundred stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل خمسة وتمانين شهر', '2034-01-21', 1.18],
  ['every eighty-five months', '2034-01-21', 1.18],
  ['alle fünfundachtzig Monate', '2034-01-21', 1.18],
  ['كل أربعة وتمانين يوم', '2027-03-15', 35.71],
  ['every eighty-four days', '2027-03-15', 35.71],
  ['alle vierundachtzig Tage', '2027-03-15', 35.71],
  ['كل عشرين سنة وست شهور', '2047-06-21', 0.41],
  ['every twenty years and six months', '2047-06-21', 0.41],
  ['alle zwanzig Jahre und sechs Monate', '2047-06-21', 0.41],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع المراجعات الصوتية', 'audio revision sales income', 'Einnahmen aus Verkauf von Audiowiederholungen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء البرايات', 'sharpener purchase expenses', 'Ausgaben für Anspitzerkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your swiftcash number here', 'write your swiftcash number here', 'add your swiftcash number please', 'swiftcash nummer hier eintragen', 'سجل رقم سويفت كاش هنا', 'ضيف رقم سويفت كاش لو سمحت', 'سجل رقم سويفتكاش هنا', 'ضيف رقم سويفتكاش لو سمحت', 'swiftcash number goes here', 'type your swift cash number here', 'write your swift cash number here', 'add your swift cash number please', 'swift cash nummer hier eintragen', 'swift cash number goes here', 'type your swift money number here', 'write your swift money number here', 'add your swift money number please', 'swift money nummer hier eintragen', 'سجل رقم سويفت موني هنا', 'ضيف رقم سويفت موني لو سمحت', 'swift money number goes here']) {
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
for (const hw of ['كملت تمارين الواجب كلها', 'done all the homework exercises completely', 'alle Hausaufgabenübungen komplett abgeschlossen']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما كملتش تمارين الواجب', 'have not done all the homework exercises completely', 'die Hausaufgabenübungen nicht komplett abgeschlossen']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R93/R92 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الحصة كاملة'), 'paid', 'neighbor R93 paid');
eq(normalizeRecordedToken('استلمت مبلغ الحصة كاملة'), 'paid', 'neighbor R92 paid');
eq(normalizeRecordedToken('درس لايف عبر زوهو'), 'online', 'neighbor R93 online');
eq(normalizeRecordedToken('درس لايف عبر جوتوميتينج'), 'online', 'neighbor R92 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل أربعة وتمانين شهر'), '2033-12-21', 'neighbor R93 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تلاتة وتمانين شهر'), '2033-11-21', 'neighbor R92 frequency');
eq(normalizeDateToISO(`${glyph(0x10E6A)}/12/2026`), '2026-12-20', 'neighbor R93 rumi numerals');
eq(normalizeDateToISO(`${glyph(0x1085C)}/12/2026`), '2026-12-20', 'neighbor R92 aramaic numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your midpaycash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R93 midpaycash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your luckycash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R92 luckycash placeholder suppressed');
eq(cardHw('خلصت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R93 homework');
eq(cardHw('أتممت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R92 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الشروحات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R93 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الدروس الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R92 finance');

console.log(`review23Round94LessonsMoney: ${n} assertions passed`);
