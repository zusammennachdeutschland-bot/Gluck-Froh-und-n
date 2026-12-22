/** Review23 round74 LESSONS/MONEY.
 * Fresh beyond R73: قبضت أجرة الحصة كاملة/lesson charge collected
 * in full/Stundenbetrag vollständig erhalten re-billed, أجرة الحصة
 * لسه ما اتدفعتش/lesson charge still unpaid/Stundenbetrag noch
 * nicht bezahlt owing, دفع خمس أجرة الحصة بس/paid a fifth of the
 * lesson charge/nur ein Fünftel des Stundenbetrags bezahlt partial,
 * كان حاضر طول وقت الحصة/present for the whole lesson time/während
 * der gesamten Stunde anwesend attendance (+ ما حضرش حصة النهاردة
 * أبدا/never showed up for todays lesson/ist zur heutigen Stunde
 * nicht erschienen absent), حصة عن بعد عبر مايكروسوفت تيمز/remote
 * lesson over microsoft teams/Fernstunde über Microsoft Teams
 * platform (+ حصة حضورية في قاعة المدرسة/in person lesson in the
 * school hall/Präsenzstunde in der Schulhalle offline), حصة
 * النهاردة اتلغت نهائيا/todays lesson is cancelled for good/die
 * heutige Stunde ist endgültig abgesagt status, حصة من غير أي
 * مقابل خالص/lesson with no charge whatsoever/Stunde ganz ohne
 * Gebühr exempt, pilcrow/triangle/asterism/bracket/caret/letterlike/
 * ratio/supplemental-punctuation numeric dates unparseable, كل
 * اتنين/تلاتة وستين يوم وشهر frequencies advancing monthly, finance
 * categories (دخل حصص ليلة الامتحان/exam eve lesson income income,
 * مصاريف وسائل الشرح/teaching media expenses expense) signing 0,
 * instapay-username placeholders reaching parents, homework جاوبت
 * على كل أسئلة الواجب/answered every homework question/alle
 * Hausaufgabenfragen beantwortet + ما جاوبتش على أسئلة الواجب/did
 * not answer the homework questions/Hausaufgabenfragen nicht
 * beantwortet.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round74LessonsMoney20261221.test.ts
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
for (const s of ['قبضت أجرة الحصة كاملة', 'lesson charge collected in full', 'Stundenbetrag vollständig erhalten']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['أجرة الحصة لسه ما اتدفعتش', 'lesson charge still unpaid', 'Stundenbetrag noch nicht bezahlt']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع خمس أجرة الحصة بس', 'paid a fifth of the lesson charge', 'nur ein Fünftel des Stundenbetrags bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['كان حاضر طول وقت الحصة', 'present for the whole lesson time', 'während der gesamten Stunde anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش حصة النهاردة أبدا', 'never showed up for todays lesson', 'ist zur heutigen Stunde nicht erschienen']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة عن بعد عبر مايكروسوفت تيمز', 'remote lesson over microsoft teams', 'Fernstunde über Microsoft Teams']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة حضورية في قاعة المدرسة', 'in person lesson in the school hall', 'Präsenzstunde in der Schulhalle']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['حصة النهاردة اتلغت نهائيا', 'todays lesson is cancelled for good', 'die heutige Stunde ist endgültig abgesagt']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['حصة من غير أي مقابل خالص', 'lesson with no charge whatsoever', 'Stunde ganz ohne Gebühr']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Pilcrow/triangle/asterism/bracket/caret/letterlike/ratio dates.
for (const sep of ['\u00B6', '\u2023', '\u2042', '\u2045', '\u2046', '\u2050', '\u2051', '\u2052', '\u2054', '\u2058', '\u2059', '\u205B', '\u205C', '\u207A', '\u208A', '\u2100', '\u2116', '\u212E', '\u218A', '\u218B', '\u221A', '\u2236', '\u2237', '\u22A5', '\u23D0', '\u2E48', '\u2E49', '\u2E4A', '\u2E4B', '\u2E4C', '\u2E4D', '\u2E4E', '\u2E4F', '\u2E50', '\u2E51', '\u2E52']) {
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${sep.codePointAt(0)!.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${sep.codePointAt(0)!.toString(16)}`);
}
eq(normalizeDateToISO('21\u00B613\u00B62026'), '', 'date pilcrow invalid month stays invalid');
eq(normalizeDateToISO('31\u202302\u20232026'), '', 'date triangle invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل اتنين وستين يوم', '2027-02-21', 48.39],
  ['every sixty-two days', '2027-02-21', 48.39],
  ['alle zweiundsechzig Tage', '2027-02-21', 48.39],
  ['كل اتنين وستين شهر', '2032-02-21', 1.61],
  ['every sixty-two months', '2032-02-21', 1.61],
  ['alle zweiundsechzig Monate', '2032-02-21', 1.61],
  ['كل تلاتة وستين يوم', '2027-02-22', 47.62],
  ['every sixty-three days', '2027-02-22', 47.62],
  ['alle dreiundsechzig Tage', '2027-02-22', 47.62],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل حصص ليلة الامتحان', 'exam eve lesson income'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف وسائل الشرح', 'teaching media expenses'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['write your instapay username here', 'instapay nutzername hier eintragen', 'سجل يوزر انستاباي هنا']) {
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
for (const hw of ['جاوبت على كل أسئلة الواجب', 'answered every homework question', 'alle Hausaufgabenfragen beantwortet']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما جاوبتش على أسئلة الواجب', 'did not answer the homework questions', 'Hausaufgabenfragen nicht beantwortet']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R73 phrases still classify (no regression).
eq(normalizeRecordedToken('خلاص قبضت حساب الحصة'), 'paid', 'neighbor R73 paid');
eq(normalizeRecordedToken('حصة مباشرة على مايكروسوفت تيمز'), 'online', 'neighbor R73 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل واحد وستين يوم'), '2027-02-20', 'neighbor R73 frequency');
eq(normalizeDateToISO('21\u00A712\u00A72026'), '2026-12-21', 'neighbor R73 date separator');

console.log(`review23Round74LessonsMoney: ${n} assertions passed`);
