/** Review23 round59 LESSONS/MONEY.
 * Fresh beyond R58: الفلوس وصلت خلاص/payment received in full/
 * خالص الحساب/المديونية اتسددت re-billed, المبلغ لسه مستحق/
 * payment still due/noch nicht bezahlt/عليها مبلغ متبقي owing
 * unknown, partially settled/سددت نصف المبلغ/die Hälfte bezahlt
 * partial, attended the whole lesson/موجودة من أول الحصة
 * attendance, جوجل ميت/per Google Meet platform (+ حصة في المقر/
 * in person at the center/vor Ort im Zentrum offline), الحصة
 * اتلغت خلاص/termin wurde abgesagt status, هدية مني/حصة هدية
 * exempt, fraction/division/box/fullwidth-slash + mixed
 * underscore-dash numeric dates unparseable, كل واحد وعشرين/
 * خمسة وعشرين/مية/ميتين يوم وشهر frequencies advancing monthly,
 * finance categories (additional income/عوائد الاستثمار/
 * investment returns/Kapitalerträge/أرباح الأسهم/dividend income
 * income, إيجار السنتر/Miete zahlen/اشتراك الإنترنت/مصاريف
 * طباعة/printing costs/تكاليف الإعلان/advertising costs/
 * Werbekosten/صيانة الأجهزة/equipment maintenance expense)
 * signing 0, deine Handynummer/حط عنوانك هنا/اسمك هنا/
 * dein Name hier/حط اسمك/اكتب عنوانك/deine Adresse hier/
 * deine Walletnummer placeholders reaching parents, homework
 * كملت الواجب/أنجزت الواجب/homework completed fully/واجبها خلص
 * + homework untouched/لسه الواجب ما خلصش/ما كملتش الواجب/
 * homework left undone/الواجب لسه ما اتحلش/forgot the homework.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round59LessonsMoney20261221.test.ts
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
for (const s of ['الفلوس وصلت خلاص', 'payment received in full', 'خالص الحساب', 'المديونية اتسددت', 'paid in full already']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['المبلغ لسه مستحق', 'payment still due', 'noch nicht bezahlt', 'عليها مبلغ متبقي', 'لسه الحساب ما اتدفعش']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['partially settled', 'سددت نصف المبلغ', 'die Hälfte bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['attended the whole lesson', 'موجودة من أول الحصة']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const p of ['حصة على جوجل ميت', 'per Google Meet']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة في المقر', 'in person at the center', 'vor Ort im Zentrum']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['الحصة اتلغت خلاص', 'termin wurde abgesagt']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['هدية مني', 'حصة هدية']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Fraction/division/box/fullwidth-slash + mixed dates.
for (const d of ['21⁄12⁄2026', '21∕12∕2026', '21╱12╱2026', '21／12／2026', '21＼12＼2026', '21ﹳ12ﹳ2026', '21⧸12⧸2026', '21⟋12⟋2026', '21⫽12⫽2026', '21‖12‖2026', '21¦12¦2026', '21❘12❘2026', '21_12-2026']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
eq(normalizeDateToISO('21⁄13⁄2026'), '', 'date fraction-slash invalid month stays invalid');
eq(normalizeDateToISO('31∕02∕2026'), '', 'date division-slash invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل واحد وعشرين يوم', '2027-01-11', 142.86],
  ['every twenty-one days', '2027-01-11', 142.86],
  ['alle einundzwanzig Tage', '2027-01-11', 142.86],
  ['كل واحد وعشرين شهر', '2028-09-21', 4.76],
  ['every twenty-one months', '2028-09-21', 4.76],
  ['كل خمسة وعشرين يوم', '2027-01-15', 120],
  ['every twenty-five days', '2027-01-15', 120],
  ['كل مية يوم', '2027-03-31', 30],
  ['every hundred days', '2027-03-31', 30],
  ['alle hundert Tage', '2027-03-31', 30],
  ['كل مية شهر', '2035-04-21', 1],
  ['كل ميتين يوم', '2027-07-09', 15],
  ['every two hundred days', '2027-07-09', 15],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['additional income', 'عوائد الاستثمار', 'investment returns', 'Kapitalerträge', 'أرباح الأسهم', 'dividend income'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['إيجار السنتر', 'Miete zahlen', 'اشتراك الإنترنت', 'مصاريف طباعة', 'printing costs', 'تكاليف الإعلان', 'advertising costs', 'Werbekosten', 'صيانة الأجهزة', 'equipment maintenance'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['deine Handynummer', 'حط عنوانك هنا', 'اسمك هنا', 'dein Name hier', 'حط اسمك', 'اكتب عنوانك', 'deine Adresse hier', 'deine Walletnummer']) {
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
for (const hw of ['كملت الواجب', 'أنجزت الواجب', 'homework completed fully', 'واجبها خلص', 'كملت كل الواجب']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['homework untouched', 'لسه الواجب ما خلصش', 'ما كملتش الواجب', 'homework left undone', 'الواجب لسه ما اتحلش', 'forgot the homework']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round59LessonsMoney: ${n} assertions passed`);
