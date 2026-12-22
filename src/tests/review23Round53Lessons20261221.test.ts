/** Review23 round53 LESSONS/MONEY.
 * Fresh beyond R52: Geld eingegangen/Rechnung beglichen/دفعت كاش
 * النهاردة/paid via instapay/حولت انستاباي re-billed, الرصيد لسه
 * مفتوح/في ذمتها مبلغ owing unknown, دفعت جزء بسيط/small part
 * paid/einen Teil bezahlt partial, joined the lesson + ما وصلتش/
 * did not show attendance, Skype lesson/حصة فيس تايم platform,
 * مفيش حصة النهاردة status, حصة تجريبية مجانية/trial lesson free/
 * Schnupperstunde kostenlos exempt, @/&/%/!/، numeric dates
 * unparseable, كل تسع أيام/شهور وكل عشر شهور frequencies advancing
 * monthly, finance categories (اشتراك نت/internet subscription/
 * Handyvertrag/اشتراك موبايل expense, فوايد/bank interest income)
 * signing 0, insert-number placeholders reaching parents,
 * Hausaufgabe unvollständig/homework not touched/ما لمستش الواجب/
 * الواجب خلصان homework blank.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round53Lessons20261221.test.ts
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
for (const s of ['Geld eingegangen', 'Rechnung beglichen', 'دفعت كاش النهاردة', 'paid via instapay', 'حولت انستاباي']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['الرصيد لسه مفتوح', 'في ذمتها مبلغ', 'في ذمته مبلغ']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفعت جزء بسيط', 'small part paid', 'einen Teil bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['joined the lesson']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما وصلتش', 'did not show']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['Skype lesson', 'حصة فيس تايم']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
eq(normalizeRecordedToken('مفيش حصة النهاردة'), 'cancelled', 'token مفيش حصة النهاردة cancelled');
deep(resolveReportGroupPayTargets(lesson({ status: 'مفيش حصة النهاردة' }), [stu('s1')], 400, null, '2026-12-21'), [], 'مفيش حصة النهاردة bills nobody');
for (const s of ['حصة تجريبية مجانية', 'trial lesson free', 'Schnupperstunde kostenlos']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. @/&/%/!/Arabic-comma numeric dates.
for (const d of ['21@12@2026', '21&12&2026', '2026@12@21', '21%12%2026', '21!12!2026', '٢١،١٢،٢٠٢٦', '21@12@26']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
eq(normalizeDateToISO('21@13@2026'), '', 'date @ invalid month stays invalid');
eq(normalizeDateToISO('31&02&2026'), '', 'date & invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تسع أيام', '2026-12-30', 333.33],
  ['every nine days', '2026-12-30', 333.33],
  ['alle neun Tage', '2026-12-30', 333.33],
  ['كل تسع شهور', '2027-09-21', 11.11],
  ['every nine months', '2027-09-21', 11.11],
  ['alle neun Monate', '2027-09-21', 11.11],
  ['كل عشر شهور', '2027-10-21', 10],
  ['every ten months', '2027-10-21', 10],
  ['alle zehn Monate', '2027-10-21', 10],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['فوايد', 'bank interest'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['اشتراك نت', 'internet subscription', 'Handyvertrag', 'اشتراك موبايل'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['insert number here', 'enter your number', 'اكتب رقمك هنا']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');
eq(buildPaymentMethodLines({ instaPayId: '0', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'zero destination suppressed');

// --- 8. Homework done / partial / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['الواجب خلصان']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['Hausaufgabe unvollständig']) {
  eq(cardHw(hw).homeworkPctLabel, '50%', `card hw ${hw} 50%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('جزئي'), true, `prev hw ${hw} partial`);
}
for (const hw of ['homework not touched', 'ما لمستش الواجب']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round53Lessons: ${n} assertions passed`);
