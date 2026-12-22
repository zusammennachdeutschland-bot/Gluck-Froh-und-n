/** Review23 round90 LESSONS/MONEY.
 * Fresh beyond R89: استلمت مبلغ الحصة كامل re-billed
 * (received the lesson amount in full/Stundenbetrag
 * vollständig erhalten already read — neighbours,
 * kept), لسه فلوس الحصة ما وصلتنيش أبدا/lesson
 * money has still never reached me/Stundengeld ist
 * bei mir noch nie angekommen owing, دفع واحد
 * وعشرين تمن الحصة بس/paid a twenty-first of the
 * lesson price/nur ein Einundzwanzigstel des
 * Stundenpreises bezahlt partial, حضر من أول ثانية
 * في الحصة/present from the first second of the
 * lesson/ab der ersten Sekunde im Unterricht
 * anwesend present, ما حضرش درس النهاردة خالص/
 * did not attend todays lesson at all/war heute
 * überhaupt nicht im Unterricht absent (already
 * read — neighbours, kept), درس لايف عبر ويبيكس
 * variants (درس مباشر عبر ويبيكس, live lesson via
 * webex and Live-Stunde über Webex already read
 * online — neighbours, kept; درس/حصة لايف عبر
 * ويبيكس, درس لايف على ويبيكس, online lesson via
 * webex, Online-Stunde über Webex fresh) platform,
 * وجاهية/حضوري في مقر المدرسة البريطانية/face to
 * face at the british school/Präsenz in der
 * britischen Schule offline, اتمسح من الجدول
 * cancelled (was erased from the timetable/aus dem
 * Stundenplan gelöscht already read — neighbours),
 * كورس مجاني تماما/wholly free course/gänzlich
 * kostenloser Kurs exempt, uncovered numeral kin:
 * Hangzhou tens U+3038-303A = 10/20/30, telegraph
 * months U+32C0-32CB = 1-12, telegraph days
 * U+33E0-33FE = 1-31, annotation ordinals
 * U+3199-319C = 1-4, circled zero with slash
 * U+1F10D = 0 unparseable, كل واحد وتمانين شهر/
 * ستاشر سنة وست شهور frequencies advancing monthly
 * (كل تمانين يوم/eighty days/achtzig Tage already
 * read — neighbours, kept), finance categories
 * (دخل بيع الحصص المسجلة/recorded lesson sales
 * income/Einnahmen aus Verkauf aufgezeichneter
 * Stunden income, مصاريف شراء الحبر/ink purchase
 * expenses/Ausgaben für Tintenkauf expense) signing
 * 0, joined instapaycash/insta money placeholders
 * reaching parents (spaced instapay cash and
 * انستابايكاش kin too), homework خلصت تمارين
 * الواجب كلها (already read — neighbour kin) with
 * finished all the homework exercises completely/
 * alle Hausaufgabenübungen vollständig erledigt +
 * ما خلصتش تمارين الواجب/did not finish the
 * homework exercises (already read — neighbours)/
 * die Hausaufgabenübungen nicht vollständig erledigt.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round90LessonsMoney20261221.test.ts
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
for (const s of ['استلمت مبلغ الحصة كامل', 'received the lesson amount in full', 'Stundenbetrag vollständig erhalten']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما وصلتنيش أبدا', 'lesson money has still never reached me', 'Stundengeld ist bei mir noch nie angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع واحد وعشرين تمن الحصة بس', 'paid a twenty-first of the lesson price', 'nur ein Einundzwanzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من أول ثانية في الحصة', 'present from the first second of the lesson', 'ab der ersten Sekunde im Unterricht anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش درس النهاردة خالص', 'did not attend todays lesson at all', 'war heute überhaupt nicht im Unterricht']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر ويبيكس', 'حصة لايف عبر ويبيكس', 'درس مباشر عبر ويبيكس', 'درس لايف على ويبيكس', 'live lesson via webex', 'online lesson via webex', 'Live-Stunde über Webex', 'Online-Stunde über Webex']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة البريطانية', 'حضوري في مقر المدرسة البريطانية', 'face to face at the british school', 'Präsenz in der britischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتمسح من الجدول', 'was erased from the timetable', 'aus dem Stundenplan gelöscht']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['كورس مجاني تماما', 'wholly free course', 'gänzlich kostenloser Kurs']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Hangzhou tens / telegraph month+day / annotation ordinals / circled zero slash.
const glyph = (cp: number) => String.fromCodePoint(cp);
const NUM_CASES: Array<[string, string, string]> = [
  ['hangzhou twenty', `${glyph(0x3039)}/12/2026`, '2026-12-20'],
  ['hangzhou ten', `${glyph(0x3038)}/12/2026`, '2026-12-10'],
  ['hangzhou thirty', `${glyph(0x303A)}/12/2026`, '2026-12-30'],
  ['telegraph december', `21/${glyph(0x32CB)}/2026`, '2026-12-21'],
  ['telegraph january', `21/${glyph(0x32C0)}/2026`, '2026-01-21'],
  ['telegraph day twenty-one', `${glyph(0x33F4)}/12/2026`, '2026-12-21'],
  ['telegraph day thirty-one', `${glyph(0x33FE)}/12/2026`, '2026-12-31'],
  ['telegraph day one', `${glyph(0x33E0)}/12/2026`, '2026-12-01'],
  ['annotation first', `${glyph(0x3199)}/12/2026`, '2026-12-01'],
  ['annotation fourth', `${glyph(0x319C)}/12/2026`, '2026-12-04'],
  ['circled zero slash year', `21/12/202${glyph(0x1F10D)}`, '2020-12-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${glyph(0x33FE)}/2/2026`), '', 'date telegraph day 31 in February stays invalid');
eq(normalizeDateToISO(`${glyph(0x303A)}/2/2026`), '', 'date hangzhou thirty in February stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل واحد وتمانين شهر', '2033-09-21', 1.23],
  ['every eighty-one months', '2033-09-21', 1.23],
  ['alle einundachtzig Monate', '2033-09-21', 1.23],
  ['كل تمانين يوم', '2027-03-11', 37.5],
  ['every eighty days', '2027-03-11', 37.5],
  ['alle achtzig Tage', '2027-03-11', 37.5],
  ['كل ستاشر سنة وست شهور', '2043-06-21', 0.51],
  ['every sixteen years and six months', '2043-06-21', 0.51],
  ['alle sechzehn Jahre und sechs Monate', '2043-06-21', 0.51],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الحصص المسجلة', 'recorded lesson sales income', 'Einnahmen aus Verkauf aufgezeichneter Stunden'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء الحبر', 'ink purchase expenses', 'Ausgaben für Tintenkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your instapaycash number here', 'write your instapaycash number here', 'add your instapaycash number please', 'instapaycash nummer hier eintragen', 'سجل رقم انستاباي كاش هنا', 'ضيف رقم انستاباي كاش لو سمحت', 'سجل رقم انستابايكاش هنا', 'ضيف رقم انستابايكاش لو سمحت', 'instapaycash number goes here', 'type your instapay cash number here', 'write your instapay cash number here', 'add your instapay cash number please', 'instapay cash nummer hier eintragen', 'instapay cash number goes here', 'type your insta money number here', 'write your insta money number here', 'add your insta money number please', 'insta money nummer hier eintragen', 'سجل رقم انستا موني هنا', 'ضيف رقم انستا موني لو سمحت', 'insta money number goes here']) {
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
for (const hw of ['خلصت تمارين الواجب كلها', 'finished all the homework exercises completely', 'alle Hausaufgabenübungen vollständig erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما خلصتش تمارين الواجب', 'did not finish the homework exercises', 'die Hausaufgabenübungen nicht vollständig erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R89/R88 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت فلوس الحصة كاملة'), 'paid', 'neighbor R89 paid');
eq(normalizeRecordedToken('استلمت فلوس الحصة كاملة'), 'paid', 'neighbor R88 paid');
eq(normalizeRecordedToken('درس لايف عبر مايكروسوفت تيمز'), 'online', 'neighbor R89 online');
eq(normalizeRecordedToken('درس لايف عبر جوجل ميت'), 'online', 'neighbor R88 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تمانين شهر'), '2033-08-21', 'neighbor R89 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تسعة وسبعين شهر'), '2033-07-21', 'neighbor R88 frequency');
eq(normalizeDateToISO(`${glyph(0x2473)}/${glyph(0x246B)}/2026`), '2026-12-20', 'neighbor R89 circled numerals');
const bamum = (s: string) => [...s].map((ch) => String.fromCodePoint(ch === '0' ? 0xA6EF : 0xA6E5 + Number(ch))).join('');
eq(normalizeDateToISO(`${bamum('21')}/${bamum('12')}/${bamum('2026')}`), '2026-12-21', 'neighbor R88 Bamum numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your wepaycash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R89 wepaycash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your etisalatcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R88 etisalatcash placeholder suppressed');
eq(cardHw('أتممت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R89 homework');
eq(cardHw('أكملت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R88 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الملخصات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R89 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع المراجعات', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R88 finance');

console.log(`review23Round90LessonsMoney: ${n} assertions passed`);
