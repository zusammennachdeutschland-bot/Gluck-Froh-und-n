/** Review23 round50 LESSONS/MONEY.
 * Fresh beyond R49: Zahlung eingegangen/Betrag erhalten/paid
 * completely/اتحصل المبلغ re-billed, لسه ما دفعتش/offene Rechnung/
 * الدفع متأخر owing unknown, دفعت جزء/partial payment not partial,
 * جات النهاردة/war anwesend/showed up + غايبة النهاردة/war nicht da
 * attendance, Fernunterricht/Online-Unterricht platform + Stunde
 * stattgefunden/lesson held/الحصة اتعملت status unknown,
 * backslash/semicolon/colon/spaced/quoted dates unparseable (colon
 * date even read 2026-01-01), كل أربع أيام/alle drei Tage/every
 * five days/zweimal pro Woche/كل تلات شهور/كل نص شهر frequencies
 * advancing monthly, finance categories (Zuschuss/Honorar/
 * Fahrkarte/Gasrechnung/Werbung…) signing 0, masked/example
 * payment placeholders reaching parents, حلت كل الواجب/Hausaufgaben
 * erledigt/حلت جزء/لم تحل الواجب homework blank.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round50Lessons20261221.test.ts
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
for (const s of ['Zahlung eingegangen', 'Betrag erhalten', 'paid completely',
  'vollständig bezahlt', 'اتحصل المبلغ', 'حولت المبلغ كامل', 'دفعت الحساب كله']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه ما دفعتش', 'ما سددتش', 'لم تسدد بعد',
  'offene Rechnung', 'owes money', 'الدفع متأخر', 'لسه الحساب مفتوح']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفعت جزء', 'سددت جزء', 'partial payment', 'سداد جزئي', 'دفعت شوية من الحساب'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status phrases.
for (const a of ['جات النهاردة', 'كانت حاضرة', 'war anwesend', 'attended today', 'showed up']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['غايبة النهاردة', 'مش موجودة النهاردة', 'war nicht da', 'failed to attend']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['Fernunterricht', 'Online-Unterricht']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
eq(normalizeRecordedToken('في المركز'), 'offline', 'token في المركز offline');
eq(isEffectivelyOfflineLesson({ type: 'في المركز' }, null), true, 'في المركز offline');
eq(isEffectivelyOnlineLesson({ type: 'في المركز' }, null), false, 'في المركز not online');
for (const st of ['Stunde stattgefunden', 'Unterricht gehalten', 'lesson held',
  'الحصة اتعملت', 'تم عقد الحصة']) {
  eq(normalizeRecordedToken(st), 'completed', `token ${st} completed`);
  eq(resolveReportGroupPayTargets(lesson({ status: st }), [stu('s1')], 400, null, '2026-12-21').length, 1, `${st} bills`);
}
eq(normalizeRecordedToken('lesson called off'), 'cancelled', 'token lesson called off cancelled');

// --- 4. Backslash/semicolon/colon/spaced/quoted numeric dates.
for (const d of ['21\\12\\2026', '21;12;2026', '21:12:2026', '2026:12:21',
  '21 / 12 / 2026', '21. 12. 2026', '"21/12/2026"', '21/12/2026م']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
eq(normalizeDateToISO('21:13:2026'), '', 'date colon invalid month stays invalid, not Jan 1');
eq(normalizeDateToISO('31:02:2026'), '', 'date colon invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل أربع أيام', '2026-12-25', 750],
  ['alle drei Tage', '2026-12-24', 1000],
  ['every three days', '2026-12-24', 1000],
  ['كل خمس أيام', '2026-12-26', 600],
  ['alle fünf Tage', '2026-12-26', 600],
  ['every five days', '2026-12-26', 600],
  ['zweimal pro Woche', '2026-12-24', 800],
  ['كل تلات شهور', '2027-03-21', 33.33],
  ['كل نص شهر', '2027-01-05', 200],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['Zuschuss', 'دعم', 'Rückerstattung', 'Dividende',
  'أرباح أسهم', 'Nebeneinkommen', 'Honorar', 'أتعاب'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['Fahrkarte', 'Kaffee', 'Gasrechnung', 'فاتورة الغاز',
  'Wartung', 'Büromaterial', 'Druckkosten', 'Werbung', 'إعلانات',
  'تسويق', 'Marketing', 'وقود', 'Reise', 'فندق', 'Hotel'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Masked/example placeholders never reach parents.
for (const ph of ['0100xxxxxxx', '0100*******', '01xxxxxxxxx', 'your-number',
  'example@instapay', 'user@example.com', '0100 000 0000',
  'yourname@instapay', '0100-XXX-XXXX', '+20xxxxxxxxxx', 'example', 'placeholder']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
// A real-looking handle is NOT a placeholder.
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / partial / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['حلت كل الواجب', 'أنهت الواجب', 'الواجب اتحل',
  'homework completed', 'Hausaufgaben erledigt', 'fertig mit den Hausaufgaben']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['حلت جزء', 'عملت جزء منه', 'partly done', 'لسه مخلصتش',
  'not finished yet', 'الواجب ناقص', 'homework incomplete']) {
  eq(cardHw(hw).homeworkPctLabel, '50%', `card hw ${hw} 50%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('جزئي'), true, `prev hw ${hw} partial`);
}
for (const hw of ['لم تحل الواجب', 'الواجب لسه ما اتعملش', 'homework missing',
  'Hausaufgaben fehlen', 'keine Hausaufgaben gemacht']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round50Lessons: ${n} assertions passed`);
