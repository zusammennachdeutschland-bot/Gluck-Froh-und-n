/** Review23 round60 LESSONS/MONEY.
 * Fresh beyond R59: تم استلام الفلوس/alles beglichen re-billed,
 * المبلغ ما اتحولش/balance remaining/في مبلغ باقي عليهم owing
 * unknown, حوّلت جزء من المبلغ/paid part of it partial, كانت
 * موجودة طول الحصة/stayed for the lesson/she was there attendance
 * (+ غيبت عن الحصة absent), حصة مكالمة فيديو/video call lesson/
 * per Videocall platform (+ حصة حضورية في السنتر/face to face at
 * school offline), اتلغت الحصة النهاردة/session was called off
 * status, complimentary lesson/مجانية من عندي exempt, two-dot/
 * ellipsis/low-quote/prime/figure-dash/hyphen/minus/one-dot-leader
 * numeric dates unparseable, كل اتنين/تلاتة/أربعة/ستة/تمانية/
 * تسعة وعشرين + تلتمية يوم وشهر frequencies advancing monthly,
 * finance categories (مبيعات الكتب/YouTube income/عائد الإعلانات/
 * ad revenue/Werbeeinnahmen/دخل اليوتيوب/إيراد الإعلانات income,
 * أجرة القاعة/hall rental/Saalmiete/office supplies/تأمين صحي/
 * health insurance/مصاريف التأمين/insurance premium expense)
 * signing 0, deine IBAN hier/اكتب رقم حسابك/enter your wallet/
 * deine Kontonummer/رقم حسابك هنا placeholders reaching parents,
 * homework خلصت حل الواجب/all homework done/أنهت حل الواجب/
 * homework all finished + لسه الواجب زي ما هو/did none of the
 * homework.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round60LessonsMoney20261221.test.ts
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
for (const s of ['تم استلام الفلوس', 'alles beglichen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['المبلغ ما اتحولش', 'balance remaining', 'في مبلغ باقي عليهم']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['حوّلت جزء من المبلغ', 'paid part of it'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['كانت موجودة طول الحصة', 'stayed for the lesson', 'she was there']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
eq(normalizeRecordedToken('غيبت عن الحصة'), 'absent', 'token غيبت عن الحصة absent');
eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: 'غيبت عن الحصة' } } }), {}, null, true), 'absent', 'att غيبت عن الحصة absent');
for (const p of ['حصة مكالمة فيديو', 'video call lesson', 'per Videocall']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة حضورية في السنتر', 'face to face at school']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتلغت الحصة النهاردة', 'session was called off']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['complimentary lesson', 'مجانية من عندي']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Two-dot/ellipsis/low-quote/prime/dash-like dates.
for (const d of ['21‥12‥2026', '21…12…2026', '21‚12‚2026', '21„12„2026', '21′12′2026', '21″12″2026', '21‴12‴2026', '21⁃12⁃2026', '21‒12‒2026', '21―12―2026', '21‐12‐2026', '21‑12‑2026', '21−12−2026', '21﹣12﹣2026', '21－12－2026', '21․12․2026', '21‵12‵2026', '21‶12‶2026', '21⸺12⸺2026', '21⸻12⸻2026']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
eq(normalizeDateToISO('21…13…2026'), '', 'date ellipsis invalid month stays invalid');
eq(normalizeDateToISO('31−02−2026'), '', 'date minus invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل اتنين وعشرين يوم', '2027-01-12', 136.36],
  ['every twenty-two days', '2027-01-12', 136.36],
  ['alle zweiundzwanzig Tage', '2027-01-12', 136.36],
  ['كل اتنين وعشرين شهر', '2028-10-21', 4.55],
  ['every twenty-two months', '2028-10-21', 4.55],
  ['alle zweiundzwanzig Monate', '2028-10-21', 4.55],
  ['كل تلاتة وعشرين يوم', '2027-01-13', 130.43],
  ['every twenty-three days', '2027-01-13', 130.43],
  ['alle dreiundzwanzig Tage', '2027-01-13', 130.43],
  ['كل أربعة وعشرين يوم', '2027-01-14', 125],
  ['every twenty-four days', '2027-01-14', 125],
  ['كل أربعة وعشرين شهر', '2028-12-21', 4.17],
  ['every twenty-four months', '2028-12-21', 4.17],
  ['كل ستة وعشرين يوم', '2027-01-16', 115.38],
  ['every twenty-six days', '2027-01-16', 115.38],
  ['كل تمانية وعشرين يوم', '2027-01-18', 107.14],
  ['every twenty-eight days', '2027-01-18', 107.14],
  ['كل تسعة وعشرين يوم', '2027-01-19', 103.45],
  ['every twenty-nine days', '2027-01-19', 103.45],
  ['كل تلتمية يوم', '2027-10-17', 10],
  ['every three hundred days', '2027-10-17', 10],
  ['alle dreihundert Tage', '2027-10-17', 10],
  ['كل تلتمية شهر', '2051-12-21', 0.33],
  ['every three hundred months', '2051-12-21', 0.33],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['مبيعات الكتب', 'YouTube income', 'عائد الإعلانات', 'ad revenue', 'Werbeeinnahmen', 'دخل اليوتيوب', 'إيراد الإعلانات'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['أجرة القاعة', 'hall rental', 'Saalmiete', 'office supplies', 'تأمين صحي', 'health insurance', 'مصاريف التأمين', 'insurance premium'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['deine IBAN hier', 'اكتب رقم حسابك', 'enter your wallet', 'deine Kontonummer', 'رقم حسابك هنا']) {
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
for (const hw of ['خلصت حل الواجب', 'all homework done', 'أنهت حل الواجب', 'homework all finished']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['لسه الواجب زي ما هو', 'did none of the homework']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round60LessonsMoney: ${n} assertions passed`);
