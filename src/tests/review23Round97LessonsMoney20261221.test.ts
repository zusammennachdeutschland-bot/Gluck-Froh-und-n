/** Review23 round97 LESSONS/MONEY.
 * Fresh beyond R96: قبضت مبلغ الحصة بالكامل re-billed
 * (collected the session amount fully+in full/
 * Sitzungsbetrag vollständig kassiert+eingezogen
 * fresh; استلمت مبلغ الحصة بالكامل already read —
 * neighbour), لسه فلوس الحصة ما اتبعتليش خالص kin
 * owing (لسه فلوس الدرس ما اتبعتليش خالص/session+
 * lesson money has still not been sent to me at all/
 * Sitzungs-+Stundengeld ist bei mir noch gar nicht
 * gesendet worden fresh), دفع تمانية وعشرين تمن
 * الحصة بس/paid a twenty-eighth of the lesson
 * price/nur ein Achtundzwanzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * المحاضرة/present from the moment the lecture
 * started/ab dem Moment des Vorlesungsstarts
 * anwesend present, ما حضرش المحاضرة النهاردة
 * خالص/did not attend the lecture at all today/war
 * überhaupt nicht in der heutigen Vorlesung absent,
 * درس لايف عبر جوتو variants (حصة لايف عبر/درس
 * مباشر عبر/درس لايف على جوتو, live/online lesson
 * via goto, Live-/Online-Stunde über GoTo) platform,
 * وجاهية/حضوري في مقر المدرسة اليابانية/face to
 * face at the japanese school/Präsenz in der
 * japanischen Schule offline, انشال من جدول الحصص
 * cancelled (انشال من الجدول/was taken off the
 * schedule/aus dem Stundenplan gestrichen worden
 * fresh; اتشال kin already read — neighbour),
 * معسكر مجاني تماما/completely/wholly free camp/
 * völlig/gänzlich kostenloses Camp exempt, uncovered
 * numeral kin: CJK formal-ten composites 拾壹/拾玖/
 * 卄一/念一/廿一/卄九/卅一/丗一 + 拾貳 month (read ''
 * / dropped to a wrong day in labels; 百 hundred,
 * Roman Ⅻ and fraction glyphs stay invalid —
 * Roman/acrophonic non-positional ruled, fraction
 * partial stays partial), كل تمانية وتمانين شهر/
 * سبعة وتمانين يوم/تلاتة وعشرين سنة وست شهور
 * frequencies advancing monthly, finance categories
 * (دخل بيع الحوارات الصوتية/audio dialogue sales
 * income/Einnahmen aus Verkauf von Audiodialogen
 * income, مصاريف شراء البراجل/compass purchase
 * expenses/Ausgaben für Zirkelkauf expense) signing
 * 0, joined instantcash/instant money placeholders
 * reaching parents (spaced instant cash and
 * انستانتكاش kin too), homework حليت تمارين الواجب
 * كلها/solved all the homework exercises
 * completely/alle Hausaufgabenübungen gänzlich
 * gelöst + ما حليتش تمارين الواجب/have not solved
 * all the homework exercises completely/die
 * Hausaufgabenübungen nicht gänzlich gelöst.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round97LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الحصة بالكامل', 'collected the session amount fully', 'collected the session amount in full', 'Sitzungsbetrag vollständig kassiert', 'Sitzungsbetrag vollständig eingezogen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتبعتليش خالص', 'لسه فلوس الدرس ما اتبعتليش خالص', 'session money has still not been sent to me at all', 'lesson money has still not been sent to me at all', 'Sitzungsgeld ist bei mir noch gar nicht gesendet worden', 'Stundengeld ist bei mir noch gar nicht gesendet worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تمانية وعشرين تمن الحصة بس', 'paid a twenty-eighth of the lesson price', 'nur ein Achtundzwanzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية المحاضرة', 'present from the moment the lecture started', 'ab dem Moment des Vorlesungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش المحاضرة النهاردة خالص', 'did not attend the lecture at all today', 'war überhaupt nicht in der heutigen Vorlesung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر جوتو', 'حصة لايف عبر جوتو', 'درس مباشر عبر جوتو', 'درس لايف على جوتو', 'live lesson via goto', 'online lesson via goto', 'Live-Stunde über GoTo', 'Online-Stunde über GoTo']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة اليابانية', 'حضوري في مقر المدرسة اليابانية', 'face to face at the japanese school', 'Präsenz in der japanischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['انشال من جدول الحصص', 'انشال من الجدول', 'was taken off the schedule', 'aus dem Stundenplan gestrichen worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['معسكر مجاني تماما', 'completely free camp', 'wholly free camp', 'völlig kostenloses Camp', 'gänzlich kostenloses Camp']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. CJK formal-ten composite numeral kin.
const glyph = (cp: number) => String.fromCodePoint(cp);
const NUM_CASES: Array<[string, string, string]> = [
  ['formal eleven day', '拾壹/12/2026', '2026-12-11'],
  ['formal nineteen day', '拾玖/12/2026', '2026-12-19'],
  ['formal twenty-one day', '卄一/12/2026', '2026-12-21'],
  ['formal twenty-one alt day', '念一/12/2026', '2026-12-21'],
  ['formal twenty-one alt2 day', '廿一/12/2026', '2026-12-21'],
  ['formal twenty-nine day', '卄九/12/2026', '2026-12-29'],
  ['formal thirty-one day', '卅一/12/2026', '2026-12-31'],
  ['formal thirty-one alt day', '丗一/12/2026', '2026-12-31'],
  ['formal twelve month', '21/拾貳/2026', '2026-12-21'],
  ['formal eleven month', '21/拾壹/2026', '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');
eq(normalizeDateToISO(`${glyph(0x109D2)}/2/2026`), '', 'date meroitic hundred stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تمانية وتمانين شهر', '2034-04-21', 1.14],
  ['every eighty-eight months', '2034-04-21', 1.14],
  ['alle achtundachtzig Monate', '2034-04-21', 1.14],
  ['كل سبعة وتمانين يوم', '2027-03-18', 34.48],
  ['every eighty-seven days', '2027-03-18', 34.48],
  ['alle siebenundachtzig Tage', '2027-03-18', 34.48],
  ['كل تلاتة وعشرين سنة وست شهور', '2050-06-21', 0.35],
  ['every twenty-three years and six months', '2050-06-21', 0.35],
  ['alle dreiundzwanzig Jahre und sechs Monate', '2050-06-21', 0.35],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الحوارات الصوتية', 'audio dialogue sales income', 'Einnahmen aus Verkauf von Audiodialogen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء البراجل', 'compass purchase expenses', 'Ausgaben für Zirkelkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your instantcash number here', 'write your instantcash number here', 'add your instantcash number please', 'instantcash nummer hier eintragen', 'سجل رقم انستانت كاش هنا', 'ضيف رقم انستانت كاش لو سمحت', 'سجل رقم انستانتكاش هنا', 'ضيف رقم انستانتكاش لو سمحت', 'instantcash number goes here', 'type your instant cash number here', 'write your instant cash number here', 'add your instant cash number please', 'instant cash nummer hier eintragen', 'instant cash number goes here', 'type your instant money number here', 'write your instant money number here', 'add your instant money number please', 'instant money nummer hier eintragen', 'سجل رقم انستانت موني هنا', 'ضيف رقم انستانت موني لو سمحت', 'instant money number goes here']) {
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
for (const hw of ['حليت تمارين الواجب كلها', 'solved all the homework exercises completely', 'alle Hausaufgabenübungen gänzlich gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما حليتش تمارين الواجب', 'have not solved all the homework exercises completely', 'die Hausaufgabenübungen nicht gänzlich gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R96/R95 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت فلوس الحصة بالكامل'), 'paid', 'neighbor R96 paid');
eq(normalizeRecordedToken('استلمت مبلغ الحصة بالكامل'), 'paid', 'neighbor already-read paid');
eq(normalizeRecordedToken('قبضت فلوس الدرس بالكامل'), 'paid', 'neighbor R95 paid');
eq(normalizeRecordedToken('درس لايف عبر فونيج'), 'online', 'neighbor R96 online');
eq(normalizeRecordedToken('درس لايف عبر دايالباد'), 'online', 'neighbor R95 online');
eq(normalizeRecordedToken('اتشال من جدول الحصص'), 'cancelled', 'neighbor اتشال cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل سبعة وتمانين شهر'), '2034-03-21', 'neighbor R96 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل ستة وتمانين شهر'), '2034-02-21', 'neighbor R95 frequency');
eq(normalizeDateToISO('二十一/12/2026'), '2026-12-21', 'neighbor R96 cjk composite numerals');
eq(normalizeDateToISO('⠃⠁/12/2026'), '2026-12-21', 'neighbor R95 braille numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your quickcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R96 quickcash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your fastcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R95 fastcash placeholder suppressed');
eq(cardHw('قفلت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R96 homework');
eq(cardHw('ختمت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R95 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع المحادثات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R96 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع التدريبات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R95 finance');

console.log(`review23Round97LessonsMoney: ${n} assertions passed`);
