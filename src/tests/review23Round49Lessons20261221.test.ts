/** Review23 round49 LESSONS/MONEY.
 * Fresh beyond R48: حولت الفلوس/دفعت كله/bezahlt worden/Geld erhalten/
 * all paid up re-billed, لسه مديونة/عليها فلوس/ما وصلش الدفع/
 * لم يتم الدفع بعد owing unknown, دفعت شوية/جزء من المبلغ/paid some
 * not partial, كانت موجودة النهاردة/anwesend gewesen/ما جاتش/
 * غابت النهاردة attendance + Präsenzunterricht platform + Stunde
 * gehalten status unknown, trailing-dot/parenthesised dates
 * unparseable, يوم ويوم لا/jeden zweiten Tag/every two days/
 * كل تلات أيام/نص سنوي frequencies advancing monthly, German finance
 * categories (Provision/Gewinn/Verkauf/Fahrtkosten/Kleidung/Abo…)
 * signing 0, رقمي هبعته/check later/weiß nicht/keine Nummer payment
 * placeholders reaching parents, عملت الواجب كله/الواجب خلص/
 * عملت نص الواجب/halb gemacht/الواجب ما اتعملش/homework not done/
 * لسه شغالة فيه homework blank.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round49Lessons20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { resolveReportGroupPayTargets } from '../components/ReportsView';
import { searchPaymentIsPaid, searchGroupIsOnline } from '../components/GlobalSearchModal';
import { resolveStudentReportAttendance, resolvePreviousHomeworkStatusText, isEffectivelyOnlineLesson, isEffectivelyOfflineLesson } from '../utils/lessonUtils';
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
for (const s of ['حولت الفلوس', 'دفعت كله', 'خلاص دفعت', 'bezahlt worden',
  'Geld erhalten', 'all paid up', 'أنهت الدفع']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه مديونة', 'عليها فلوس', 'المبلغ لسه ما وصلش',
  'ما وصلش الدفع', 'لسه عليها حساب', 'لم يتم الدفع بعد']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفعت شوية', 'جزء من المبلغ', 'paid some'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status phrases.
for (const a of ['كانت موجودة النهاردة', 'anwesend gewesen']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما جاتش', 'غابت النهاردة']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
eq(normalizeRecordedToken('Präsenzunterricht'), 'offline', 'token Präsenzunterricht offline');
eq(isEffectivelyOfflineLesson({ type: 'Präsenzunterricht' }, null), true, 'Präsenzunterricht offline');
eq(isEffectivelyOnlineLesson({ type: 'Präsenzunterricht' }, null), false, 'Präsenzunterricht not online');
eq(searchGroupIsOnline({ type: 'Präsenzunterricht' }), false, 'search Präsenzunterricht offline');
eq(normalizeRecordedToken('Stunde gehalten'), 'completed', 'token Stunde gehalten completed');
eq(resolveReportGroupPayTargets(lesson({ status: 'Stunde gehalten' }), [stu('s1')], 400, null, '2026-12-21').length, 1, 'Stunde gehalten bills');

// --- 4. Trailing-dot / parenthesised numeric dates.
for (const d of ['21.12.2026.', '(21/12/2026)', '[21-12-2026]', '21/12/2026،']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
eq(normalizeDateToISO('(21/13/2026)'), '', 'date paren invalid month stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['يوم ويوم لا', '2026-12-23', 1500],
  ['jeden zweiten Tag', '2026-12-23', 1500],
  ['every two days', '2026-12-23', 1500],
  ['كل تلات أيام', '2026-12-24', 1000],
  ['نص سنوي', '2027-06-21', 16.67],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['Provision', 'Gewinn', 'Mieteinnahme', 'Verkauf', 'Geschenk'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['Fahrtkosten', 'أكل', 'Essen', 'Kleidung',
  'موبايل', 'Handy', 'Bücher', 'Abo', 'Fitnessstudio'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholders never reach parents.
for (const ph of ['رقمي هبعته', 'check later', 'kommt noch', 'weiß nicht',
  'مش متأكد', 'هشوف', 'noch keine', 'keine Nummer', 'no number yet',
  'لسه ما عنديش', 'هجهزه', 'in Vorbereitung']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}

// --- 8. Homework done / partial / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['عملت الواجب كله', 'الواجب خلص']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['عملت نص الواجب', 'halb gemacht', 'لسه شغالة فيه', 'still working', 'noch dabei']) {
  eq(cardHw(hw).homeworkPctLabel, '50%', `card hw ${hw} 50%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('جزئي'), true, `prev hw ${hw} partial`);
}
for (const hw of ['الواجب ما اتعملش', 'homework not done', 'Hausaufgaben nicht gemacht']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round49Lessons: ${n} assertions passed`);
