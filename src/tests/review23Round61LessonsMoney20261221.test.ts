/** Review23 round61 LESSONS/MONEY.
 * Fresh beyond R60: استلمت المبلغ كامل/المبلغ اتحول خلاص/المبلغ وصل
 * كامل re-billed, amount not yet paid/في فلوس لسه عليهم owing
 * unknown, دفعت مبلغ على الحساب/part payment made partial, present
 * throughout/كانت معانا في الحصة attendance (+ غابت النهاردة عن
 * الحصة/she missed the lesson absent), حصة عن بعد بالفيديو/remote
 * video lesson/per Videokonferenz platform (+ حصة في الفصل offline),
 * Stunde findet nicht statt status, حصة بدون رسوم exempt,
 * small-comma/modifier-colon/Armenian/Ethiopic/Arabic-full-stop/
 * reversed-comma numeric dates unparseable, كل سبعة وعشرين/تلاتين/
 * واحد وتلاتين/أربعمية/خمسمية يوم وشهر frequencies advancing
 * monthly (400/500 also truncated by the 366 generic cap), finance
 * categories (مبيعات المذكرات/worksheet sales/sponsorship income/
 * رعاية القناة income, cleaning costs/مصاريف النضافة/software
 * subscription/اشتراك البرامج expense) signing 0, اكتب رقم موبايلك
 * هنا/deine Telefonnummer hier/حط رقمك هنا placeholders reaching
 * parents, homework خلصت الواجب كله على الآخر/homework is all
 * complete/أنهت كل الواجبات + الواجب ما اتعملش منه حاجة/homework
 * not attempted.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round61LessonsMoney20261221.test.ts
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
for (const s of ['استلمت المبلغ كامل', 'المبلغ اتحول خلاص', 'المبلغ وصل كامل']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['amount not yet paid', 'في فلوس لسه عليهم']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفعت مبلغ على الحساب', 'part payment made'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['present throughout', 'كانت معانا في الحصة']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['غابت النهاردة عن الحصة', 'she missed the lesson']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة عن بعد بالفيديو', 'remote video lesson', 'per Videokonferenz']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
eq(normalizeRecordedToken('حصة في الفصل'), 'offline', 'token حصة في الفصل offline');
eq(isEffectivelyOnlineLesson({ type: 'حصة في الفصل' }, null), false, 'حصة في الفصل not online');
eq(searchGroupIsOnline({ type: 'حصة في الفصل' }), false, 'search حصة في الفصل offline');
eq(normalizeRecordedToken('Stunde findet nicht statt'), 'cancelled', 'token Stunde findet nicht statt cancelled');
deep(resolveReportGroupPayTargets(lesson({ status: 'Stunde findet nicht statt' }), [stu('s1')], 400, null, '2026-12-21'), [], 'Stunde findet nicht statt bills nobody');
eq(normalizeRecordedToken('حصة بدون رسوم'), 'exempted', 'token حصة بدون رسوم exempted');
deep(payT('حصة بدون رسوم', 0), [], 'payTargets حصة بدون رسوم never billed');

// --- 4. Small-comma/modifier-colon/full-stop-like dates.
for (const d of ['21﹐12﹐2026', '21﹑12﹑2026', '21︐12︐2026', '21꞉12꞉2026', '21։12։2026', '21።12።2026', '21۔12۔2026', '21⸾12⸾2026', '21⹁12⹁2026', '21⹂12⹂2026', '21⸴12⸴2026']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
eq(normalizeDateToISO('21﹐13﹐2026'), '', 'date small-comma invalid month stays invalid');
eq(normalizeDateToISO('31۔02۔2026'), '', 'date arabic-full-stop invalid day stays invalid');

// --- 5. Frequencies advancing monthly / truncated at 366.
for (const [f, next, commit] of [
  ['كل سبعة وعشرين يوم', '2027-01-17', 111.11],
  ['every twenty-seven days', '2027-01-17', 111.11],
  ['alle siebenundzwanzig Tage', '2027-01-17', 111.11],
  ['كل سبعة وعشرين شهر', '2029-03-21', 3.7],
  ['every twenty-seven months', '2029-03-21', 3.7],
  ['alle siebenundzwanzig Monate', '2029-03-21', 3.7],
  ['كل تلاتين يوم', '2027-01-20', 100],
  ['every thirty days', '2027-01-20', 100],
  ['كل واحد وتلاتين يوم', '2027-01-21', 96.77],
  ['every thirty-one days', '2027-01-21', 96.77],
  ['كل أربعمية يوم', '2028-01-25', 7.5],
  ['every four hundred days', '2028-01-25', 7.5],
  ['alle vierhundert Tage', '2028-01-25', 7.5],
  ['كل أربعمية شهر', '2060-04-21', 0.25],
  ['every four hundred months', '2060-04-21', 0.25],
  ['كل خمسمية يوم', '2028-05-04', 6],
  ['every five hundred days', '2028-05-04', 6],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['مبيعات المذكرات', 'worksheet sales', 'sponsorship income', 'رعاية القناة'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['cleaning costs', 'مصاريف النضافة', 'software subscription', 'اشتراك البرامج'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['اكتب رقم موبايلك هنا', 'deine Telefonnummer hier', 'حط رقمك هنا']) {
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
for (const hw of ['خلصت الواجب كله على الآخر', 'homework is all complete', 'أنهت كل الواجبات']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['الواجب ما اتعملش منه حاجة', 'homework not attempted']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round61LessonsMoney: ${n} assertions passed`);
