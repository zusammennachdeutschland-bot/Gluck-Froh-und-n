/** Review23 round101 LESSONS/MONEY.
 * Fresh beyond R100: قبضت مبلغ الجلسة كاملا kin
 * variants re-billed (قبضت/استلمت مبلغ المحاضرة
 * كاملا, collected the seminar amount fully,
 * received the seminar amount fully+completely,
 * Seminarbetrag vollständig bekommen fresh),
 * لسه فلوس الحصة ما ظهرتليش خالص kin owing
 * (لسه فلوس الدرس ما ظهرتليش خالص/session+lesson
 * money has still not shown up for me at all/
 * Sitzungs-+Stundengeld ist bei mir noch gar
 * nicht aufgetaucht fresh), دفع اتنين وتلاتين تمن
 * الحصة بس/paid a thirty-second of the lesson
 * price/nur ein Zweiunddreißigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة
 * بداية الملتقى/present from the moment the
 * gathering started/ab dem Moment des
 * Treffenstarts anwesend present, ما حضرش الملتقى
 * النهاردة خالص/did not attend the gathering at
 * all today/war überhaupt nicht im heutigen
 * Treffen absent, درس لايف عبر جيتسي variants
 * (حصة لايف عبر/درس مباشر عبر/درس لايف على جيتسي,
 * live/online lesson via jitsi, Live-/Online-
 * Stunde über Jitsi) platform (ويبيكس/Webex
 * already read — neighbour), وجاهية/حضوري في مقر
 * المدرسة البلجيكية/face to face at the belgian
 * school/Präsenz in der belgischen Schule
 * offline, انسحب من جدول الحصص cancelled
 * (انسحب من الجدول/was withdrawn from the
 * schedule/aus dem Stundenplan zurückgezogen
 * worden fresh; انحذف/was deleted kin already
 * read — neighbours), نشاط مجاني تماما/completely/
 * wholly free activity/völlig/gänzlich kostenlose
 * Aktivität exempt, uncovered numeral kin: Suzhou
 * tens + CJK/formal/Arabic-Indic/ASCII ones
 * composites 〸一/〸九/〹一/〹九/〺一/〸壹/〸١ +
 * 〸二/〸一 month (read '' / dropped to a wrong
 * day in labels; 〺九 thirty-nine out-of-range,
 * 百 hundred, Roman Ⅻ and fraction glyphs stay
 * invalid — Roman/acrophonic non-positional
 * ruled, fraction partial stays partial), كل
 * اتنين وتسعين شهر/واحد وتسعين يوم/سبعة وعشرين
 * سنة وست شهور frequencies advancing monthly,
 * finance categories (دخل بيع الألعاب الصوتية/
 * audio game sales income/Einnahmen aus Verkauf
 * von Audiospielen income, مصاريف شراء المطارق/
 * hammer purchase expenses/Ausgaben für
 * Hammerkauf expense) signing 0, joined
 * turbocash/turbo money placeholders reaching
 * parents (spaced turbo cash and تيربوكاش kin
 * too; swiftcash kin already read — neighbour),
 * homework طبقت تمارين الواجب كلها/applied all
 * the homework exercises completely/alle
 * Hausaufgabenübungen gänzlich angewendet + ما
 * طبقتتش تمارين الواجب/have not applied all the
 * homework exercises completely/die
 * Hausaufgabenübungen nicht gänzlich angewendet.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round101LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ المحاضرة كاملا', 'استلمت مبلغ المحاضرة كاملا', 'collected the seminar amount fully', 'received the seminar amount fully', 'received the seminar amount completely', 'Seminarbetrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما ظهرتليش خالص', 'لسه فلوس الدرس ما ظهرتليش خالص', 'session money has still not shown up for me at all', 'lesson money has still not shown up for me at all', 'Sitzungsgeld ist bei mir noch gar nicht aufgetaucht', 'Stundengeld ist bei mir noch gar nicht aufgetaucht']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع اتنين وتلاتين تمن الحصة بس', 'paid a thirty-second of the lesson price', 'nur ein Zweiunddreißigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الملتقى', 'present from the moment the gathering started', 'ab dem Moment des Treffenstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الملتقى النهاردة خالص', 'did not attend the gathering at all today', 'war überhaupt nicht im heutigen Treffen']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر جيتسي', 'حصة لايف عبر جيتسي', 'درس مباشر عبر جيتسي', 'درس لايف على جيتسي', 'live lesson via jitsi', 'online lesson via jitsi', 'Live-Stunde über Jitsi', 'Online-Stunde über Jitsi']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة البلجيكية', 'حضوري في مقر المدرسة البلجيكية', 'face to face at the belgian school', 'Präsenz in der belgischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['انسحب من جدول الحصص', 'انسحب من الجدول', 'was withdrawn from the schedule', 'aus dem Stundenplan zurückgezogen worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['نشاط مجاني تماما', 'completely free activity', 'wholly free activity', 'völlig kostenlose Aktivität', 'gänzlich kostenlose Aktivität']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Suzhou tens + CJK/Arabic-Indic ones composite numeral kin.
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten cjk-eleven day', '〸一/12/2026', '2026-12-11'],
  ['suzhou-ten cjk-nineteen day', '〸九/12/2026', '2026-12-19'],
  ['suzhou-twenty cjk-one day', '〹一/12/2026', '2026-12-21'],
  ['suzhou-twenty cjk-nine day', '〹九/12/2026', '2026-12-29'],
  ['suzhou-thirty cjk-one day', '〺一/12/2026', '2026-12-31'],
  ['suzhou-ten formal-eleven day', '〸壹/12/2026', '2026-12-11'],
  ['suzhou-ten arabic-indic-eleven day', '〸١/12/2026', '2026-12-11'],
  ['suzhou-ten cjk-twelve month', '21/〸二/2026', '2026-12-21'],
  ['suzhou-ten cjk-eleven month', '21/〸一/2026', '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO('〺九/12/2026'), '', 'date suzhou-thirty cjk-nine stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل اتنين وتسعين شهر', '2034-08-21', 1.09],
  ['every ninety-two months', '2034-08-21', 1.09],
  ['alle zweiundneunzig Monate', '2034-08-21', 1.09],
  ['كل واحد وتسعين يوم', '2027-03-22', 32.97],
  ['every ninety-one days', '2027-03-22', 32.97],
  ['alle einundneunzig Tage', '2027-03-22', 32.97],
  ['كل سبعة وعشرين سنة وست شهور', '2054-06-21', 0.3],
  ['every twenty-seven years and six months', '2054-06-21', 0.3],
  ['alle siebenundzwanzig Jahre und sechs Monate', '2054-06-21', 0.3],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الألعاب الصوتية', 'audio game sales income', 'Einnahmen aus Verkauf von Audiospielen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء المطارق', 'hammer purchase expenses', 'Ausgaben für Hammerkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your turbocash number here', 'write your turbocash number here', 'add your turbocash number please', 'turbocash nummer hier eintragen', 'سجل رقم تيربو كاش هنا', 'ضيف رقم تيربو كاش لو سمحت', 'سجل رقم تيربوكاش هنا', 'ضيف رقم تيربوكاش لو سمحت', 'turbocash number goes here', 'type your turbo cash number here', 'write your turbo cash number here', 'add your turbo cash number please', 'turbo cash nummer hier eintragen', 'turbo cash number goes here', 'type your turbo money number here', 'write your turbo money number here', 'add your turbo money number please', 'turbo money nummer hier eintragen', 'سجل رقم تيربو موني هنا', 'ضيف رقم تيربو موني لو سمحت', 'turbo money number goes here']) {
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
for (const hw of ['طبقت تمارين الواجب كلها', 'applied all the homework exercises completely', 'alle Hausaufgabenübungen gänzlich angewendet']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما طبقتتش تمارين الواجب', 'have not applied all the homework exercises completely', 'die Hausaufgabenübungen nicht gänzlich angewendet']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R100/R99 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الجلسة كاملا'), 'paid', 'neighbor R100 paid');
eq(normalizeRecordedToken('قبضت مبلغ الدرس كاملا'), 'paid', 'neighbor R99 paid');
eq(normalizeRecordedToken('درس لايف عبر ويبيكس'), 'online', 'neighbor already-read online');
eq(normalizeRecordedToken('درس لايف عبر هوبين'), 'online', 'neighbor R100 online');
eq(normalizeRecordedToken('درس لايف عبر لايف ستورم'), 'online', 'neighbor R99 online');
eq(normalizeRecordedToken('انحذف من جدول الحصص'), 'cancelled', 'neighbor already-read cancelled');
eq(normalizeRecordedToken('انشطب من جدول الحصص'), 'cancelled', 'neighbor R100 cancelled');
eq(normalizeRecordedToken('انمسح من جدول الحصص'), 'cancelled', 'neighbor R99 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل واحد وتسعين شهر'), '2034-07-21', 'neighbor R100 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تسعين شهر'), '2034-06-21', 'neighbor R99 frequency');
eq(normalizeDateToISO('〸〡/12/2026'), '2026-12-11', 'neighbor R100 suzhou tens numerals');
eq(normalizeDateToISO('一十一/12/2026'), '2026-12-11', 'neighbor R99 one-ten numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your swiftcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor already-read swiftcash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your flashcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R100 flashcash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your speedycash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R99 speedycash placeholder suppressed');
eq(cardHw('نفذت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R100 homework');
eq(cardHw('أديت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R99 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الإملاءات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R100 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع التلخيصات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R99 finance');

console.log(`review23Round101LessonsMoney: ${n} assertions passed`);
