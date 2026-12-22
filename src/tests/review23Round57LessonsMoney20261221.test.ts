/** Review23 round57 LESSONS/MONEY.
 * Fresh beyond R56: تم استلام الكاش/money is in/transfer arrived/
 * Geld überwiesen/قبضت الفلوس re-billed, bill still open/ما دفعوش
 * لسه/payment overdue owing unknown, دفعت عشرة في المية/ten percent
 * paid/zehn Prozent bezahlt/دفعت حتة صغيرة/جزء صغير اتدفع partial,
 * كانت حاضرة في الحصة/attended the session/حضرت من أول الحصة +
 * ما حضرتش السيشن attendance, Webex/Facebook Live platform (+ حصة
 * في المدرسة/in der Schule/at school lesson offline), الحصة اتلغت
 * من عندي/lesson got cancelled/Stunde wurde abgesagt/الدرس اتكنسل
 * status, الحصة دي هدية/بدون مقابل مادي/ohne Bezahlung exempt,
 * middle-dot/bullet/triple-separator/guillemet numeric dates
 * unparseable, كل سبعتاشر يوم/شهر وكل تمنتاشر يوم وكل سبعين يوم
 * frequencies advancing monthly, finance categories (دروس خصوصية/
 * private lessons income/Nachhilfeeinnahmen income, مصاريف سفر/
 * travel expenses/Reisekosten/مصاريف علاج expense) signing 0,
 * معرفك/اليوزر بتاعك/enter username placeholders reaching parents,
 * homework الواجب محلول كله/homework fully done/Hausaufgabe
 * vollständig gemacht/خلصت الواجب بالكامل + الواجب لسه فاضي/
 * homework not started/Hausaufgabe nicht angefangen/ما بدأتش
 * الواجب not-done.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round57LessonsMoney20261221.test.ts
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
for (const s of ['تم استلام الكاش', 'money is in', 'transfer arrived', 'Geld überwiesen', 'قبضت الفلوس']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['bill still open', 'ما دفعوش لسه', 'payment overdue']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفعت عشرة في المية', 'ten percent paid', 'zehn Prozent bezahlt', 'دفعت حتة صغيرة', 'جزء صغير اتدفع'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['كانت حاضرة في الحصة', 'attended the session', 'حضرت من أول الحصة']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرتش السيشن']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة ويبكس', 'Webex lesson', 'per Webex', 'Facebook Live lesson']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة في المدرسة', 'in der Schule', 'at school lesson']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['الحصة اتلغت من عندي', 'lesson got cancelled', 'Stunde wurde abgesagt', 'الدرس اتكنسل']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['الحصة دي هدية', 'بدون مقابل مادي', 'ohne Bezahlung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Middle-dot/bullet/triple-separator/guillemet numeric dates.
for (const d of ['21·12·2026', '21•12•2026', '21...12...2026', '21///12///2026', '21---12---2026', '21«12»2026', '21‹12›2026', '21◦12◦2026', '٢١·١٢·٢٠٢٦', '21·12·26']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
eq(normalizeDateToISO('21·13·2026'), '', 'date middle-dot invalid month stays invalid');
eq(normalizeDateToISO('31...02...2026'), '', 'date triple-dot invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل سبعتاشر يوم', '2027-01-07', 176.47],
  ['every seventeen days', '2027-01-07', 176.47],
  ['alle siebzehn Tage', '2027-01-07', 176.47],
  ['كل سبعتاشر شهر', '2028-05-21', 5.88],
  ['every seventeen months', '2028-05-21', 5.88],
  ['alle siebzehn Monate', '2028-05-21', 5.88],
  ['كل تمنتاشر يوم', '2027-01-08', 166.67],
  ['every eighteen days', '2027-01-08', 166.67],
  ['alle achtzehn Tage', '2027-01-08', 166.67],
  ['كل سبعين يوم', '2027-03-01', 42.86],
  ['every seventy days', '2027-03-01', 42.86],
  ['alle siebzig Tage', '2027-03-01', 42.86],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دروس خصوصية', 'private lessons income', 'Nachhilfeeinnahmen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف سفر', 'travel expenses', 'Reisekosten', 'مصاريف علاج'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['حط معرفك هنا', 'اكتب اليوزر بتاعك', 'معرفك هنا', 'enter username here']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');
eq(buildPaymentMethodLines({ instaPayId: '0', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'zero destination suppressed');

// --- 8. Homework done / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['الواجب محلول كله', 'homework fully done', 'Hausaufgabe vollständig gemacht', 'خلصت الواجب بالكامل']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['الواجب لسه فاضي', 'homework not started', 'Hausaufgabe nicht angefangen', 'ما بدأتش الواجب']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round57LessonsMoney: ${n} assertions passed`);
