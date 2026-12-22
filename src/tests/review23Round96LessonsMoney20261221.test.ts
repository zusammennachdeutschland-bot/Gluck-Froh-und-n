/** Review23 round96 LESSONS/MONEY.
 * Fresh beyond R95: استلمت فلوس الحصة بالكامل re-billed
 * (قبضت فلوس الحصة بالكامل/collected the session
 * money fully+in full/Sitzungsgeld vollständig
 * kassiert+eingezogen fresh), لسه فلوس الحصة ما
 * اتحولتليش خالص kin owing (لسه فلوس الدرس ما
 * اتحولتليش خالص/session+lesson money has still not
 * been transferred to me at all/Sitzungs-+
 * Stundengeld ist bei mir noch gar nicht überwiesen
 * worden fresh), دفع سبعة وعشرين تمن الحصة بس/paid
 * a twenty-seventh of the lesson price/nur ein
 * Siebenundzwanzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية الجلسة/present from
 * the moment the session started/ab dem Moment des
 * Sitzungsstarts anwesend present, ما حضرش الجلسة
 * النهاردة خالص/did not attend the session at all
 * today/war überhaupt nicht in der heutigen Sitzung
 * absent, درس لايف عبر فونيج variants (حصة لايف
 * عبر/درس مباشر عبر/درس لايف على فونيج, live/online
 * lesson via vonage, Live-/Online-Stunde über
 * Vonage) platform, وجاهية/حضوري في مقر المدرسة
 * الإسبانية/face to face at the spanish school/
 * Präsenz in der spanischen Schule offline, انحذف
 * من جدول الحصص cancelled (انحذف من الجدول/was
 * erased from the schedule/aus dem Stundenplan
 * gelöscht worden fresh; اتحذف/اتمسح kin already
 * read — neighbours), محاضرة مجانية تماما/
 * completely/wholly free lecture/völlig/gänzlich
 * kostenlose Vorlesung exempt, uncovered numeral
 * kin: CJK composites 十一/十九/二十/二十一/二十九
 * + 十二 month (read '' / dropped to a wrong day in
 * labels; 百 hundred and Roman Ⅹ stay invalid —
 * Roman/acrophonic non-positional ruled), keycap
 * 🔟 ten (fraction glyphs ½ stay invalid — not a
 * date component, partial stays partial), كل سبعة
 * وتمانين شهر/ستة وتمانين يوم/اتنين وعشرين سنة
 * وست شهور frequencies advancing monthly, finance
 * categories (دخل بيع المحادثات الصوتية/audio
 * conversation sales income/Einnahmen aus Verkauf
 * von Audiogesprächen income, مصاريف شراء المقالم/
 * pencil case purchase expenses/Ausgaben für
 * Federmäppchenkauf expense) signing 0, joined
 * quickcash/quick money placeholders reaching
 * parents (spaced quick cash and كويككاش kin too),
 * homework قفلت تمارين الواجب كلها/completed all
 * the homework exercises completely/alle
 * Hausaufgabenübungen gänzlich erledigt + ما قفلتش
 * تمارين الواجب/have not completed all the homework
 * exercises completely/die Hausaufgabenübungen
 * nicht gänzlich erledigt.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round96LessonsMoney20261221.test.ts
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
for (const s of ['استلمت فلوس الحصة بالكامل', 'قبضت فلوس الحصة بالكامل', 'collected the session money fully', 'collected the session money in full', 'Sitzungsgeld vollständig kassiert', 'Sitzungsgeld vollständig eingezogen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتحولتليش خالص', 'لسه فلوس الدرس ما اتحولتليش خالص', 'session money has still not been transferred to me at all', 'lesson money has still not been transferred to me at all', 'Sitzungsgeld ist bei mir noch gar nicht überwiesen worden', 'Stundengeld ist bei mir noch gar nicht überwiesen worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع سبعة وعشرين تمن الحصة بس', 'paid a twenty-seventh of the lesson price', 'nur ein Siebenundzwanzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الجلسة', 'present from the moment the session started', 'ab dem Moment des Sitzungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الجلسة النهاردة خالص', 'did not attend the session at all today', 'war überhaupt nicht in der heutigen Sitzung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر فونيج', 'حصة لايف عبر فونيج', 'درس مباشر عبر فونيج', 'درس لايف على فونيج', 'live lesson via vonage', 'online lesson via vonage', 'Live-Stunde über Vonage', 'Online-Stunde über Vonage']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الإسبانية', 'حضوري في مقر المدرسة الإسبانية', 'face to face at the spanish school', 'Präsenz in der spanischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['انحذف من جدول الحصص', 'انحذف من الجدول', 'was erased from the schedule', 'aus dem Stundenplan gelöscht worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['محاضرة مجانية تماما', 'completely free lecture', 'wholly free lecture', 'völlig kostenlose Vorlesung', 'gänzlich kostenlose Vorlesung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. CJK-composite / keycap-ten numeral kin.
const glyph = (cp: number) => String.fromCodePoint(cp);
const NUM_CASES: Array<[string, string, string]> = [
  ['cjk eleven day', '十一/12/2026', '2026-12-11'],
  ['cjk nineteen day', '十九/12/2026', '2026-12-19'],
  ['cjk twenty day', '二十/12/2026', '2026-12-20'],
  ['cjk twenty-one day', '二十一/12/2026', '2026-12-21'],
  ['cjk twenty-nine day', '二十九/12/2026', '2026-12-29'],
  ['cjk twelve month', '21/十二/2026', '2026-12-21'],
  ['cjk ten month', '21/十/2026', '2026-10-21'],
  ['keycap ten month', '21/🔟/2026', '2026-10-21'],
  ['keycap ten day', '🔟/12/2026', '2026-12-10'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅹ/2026'), '', 'date roman ten stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');
eq(normalizeDateToISO(`${glyph(0x109D2)}/2/2026`), '', 'date meroitic hundred stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل سبعة وتمانين شهر', '2034-03-21', 1.15],
  ['every eighty-seven months', '2034-03-21', 1.15],
  ['alle siebenundachtzig Monate', '2034-03-21', 1.15],
  ['كل ستة وتمانين يوم', '2027-03-17', 34.88],
  ['every eighty-six days', '2027-03-17', 34.88],
  ['alle sechsundachtzig Tage', '2027-03-17', 34.88],
  ['كل اتنين وعشرين سنة وست شهور', '2049-06-21', 0.37],
  ['every twenty-two years and six months', '2049-06-21', 0.37],
  ['alle zweiundzwanzig Jahre und sechs Monate', '2049-06-21', 0.37],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع المحادثات الصوتية', 'audio conversation sales income', 'Einnahmen aus Verkauf von Audiogesprächen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء المقالم', 'pencil case purchase expenses', 'Ausgaben für Federmäppchenkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your quickcash number here', 'write your quickcash number here', 'add your quickcash number please', 'quickcash nummer hier eintragen', 'سجل رقم كويك كاش هنا', 'ضيف رقم كويك كاش لو سمحت', 'سجل رقم كويككاش هنا', 'ضيف رقم كويككاش لو سمحت', 'quickcash number goes here', 'type your quick cash number here', 'write your quick cash number here', 'add your quick cash number please', 'quick cash nummer hier eintragen', 'quick cash number goes here', 'type your quick money number here', 'write your quick money number here', 'add your quick money number please', 'quick money nummer hier eintragen', 'سجل رقم كويك موني هنا', 'ضيف رقم كويك موني لو سمحت', 'quick money number goes here']) {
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
for (const hw of ['قفلت تمارين الواجب كلها', 'completed all the homework exercises completely', 'alle Hausaufgabenübungen gänzlich erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما قفلتش تمارين الواجب', 'have not completed all the homework exercises completely', 'die Hausaufgabenübungen nicht gänzlich erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R95/R94 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت فلوس الدرس بالكامل'), 'paid', 'neighbor R95 paid');
eq(normalizeRecordedToken('استلمت فلوس الدرس كاملة'), 'paid', 'neighbor R94 paid');
eq(normalizeRecordedToken('درس لايف عبر دايالباد'), 'online', 'neighbor R95 online');
eq(normalizeRecordedToken('درس لايف عبر رينجسنترال'), 'online', 'neighbor R94 online');
eq(normalizeRecordedToken('اتحذف من جدول الحصص'), 'cancelled', 'neighbor اتحذف cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل ستة وتمانين شهر'), '2034-02-21', 'neighbor R95 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل خمسة وتمانين شهر'), '2034-01-21', 'neighbor R94 frequency');
eq(normalizeDateToISO('⠃⠁/12/2026'), '2026-12-21', 'neighbor R95 braille numerals');
eq(normalizeDateToISO('念/12/2026'), '2026-12-20', 'neighbor R94 cjk numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your fastcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R95 fastcash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your swiftcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R94 swiftcash placeholder suppressed');
eq(cardHw('ختمت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R95 homework');
eq(cardHw('كملت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R94 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع التدريبات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R95 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع المراجعات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R94 finance');

console.log(`review23Round96LessonsMoney: ${n} assertions passed`);
