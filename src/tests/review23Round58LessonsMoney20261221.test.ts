/** Review23 round58 LESSONS/MONEY.
 * Fresh beyond R57: تم سداد المبلغ/المبلغ وصلني/settled the bill/
 * دفعت المبلغ كله re-billed, لسه عليها فلوس/amount still
 * outstanding/لم يتم السداد بعد owing unknown, دفعت خمسة في المية/
 * five percent paid/fünf Prozent bezahlt/دفعت مبلغ صغير partial,
 * حاضرة من البداية/was in class attendance, Microsoft Teams/
 * per Teams/حصة زووم platform (+ حصة وش لوش offline), اتلغت من
 * عندهم/session cancelled by them/الحصة مش هتتم/termin abgesagt
 * status, حصة مجانية بالكامل/free of charge lesson/حصة على حسابي
 * exempt, bracket-each-part/fullwidth-digit/double-underscore/
 * mixed double-single/same-side-guillemet/CJK-bracket numeric dates
 * unparseable, كل تسعتاشر/عشرين يوم وشهر وكل تمانين/تسعين يوم
 * frequencies advancing monthly, finance categories (مرتب المدرسة/
 * school salary/إيرادات الكورسات/course revenue/Kurserlöse income,
 * مصاريف مواصلات/transport costs/فاتورة الكهرباء/food expenses
 * expense) signing 0, رقم محفظتك/اسم المستخدم/deine Nummer hier/
 * اللينك بتاعك placeholders reaching parents, homework
 * homework finished completely/Hausaufgabe fertig gemacht/أنهت
 * الواجب كله + homework not done at all/لسه ما حلتش الواجب.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round58LessonsMoney20261221.test.ts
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
for (const s of ['تم سداد المبلغ', 'المبلغ وصلني', 'اتسددت الفاتورة', 'خلاص دفعت كل حاجة', 'الفلوس دخلت الحساب', 'settled the bill', 'دفعت المبلغ كله', 'الحساب اتقفل']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه عليها فلوس', 'amount still outstanding', 'الحساب لسه مفتوح', 'لم يتم السداد بعد']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفعت خمسة في المية', 'five percent paid', 'fünf Prozent bezahlt', 'دفعت مبلغ صغير', 'جزء بسيط اتدفع', 'paid a little', 'ein bisschen bezahlt', 'دفعت حاجة بسيطة'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حاضرة من البداية', 'was in class']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const p of ['Microsoft Teams lesson', 'per Teams', 'حصة زووم']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة وش لوش']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتلغت من عندهم', 'session cancelled by them', 'الحصة مش هتتم', 'termin abgesagt']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['حصة مجانية بالكامل', 'free of charge lesson', 'حصة على حسابي']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Bracket-each-part/fullwidth/double-underscore/mixed dates.
for (const d of ['[21][12][2026]', '(21)(12)(2026)', '{21}{12}{2026}', '<21><12><2026>', '２１/１２/２０２６', '21__12__2026', '21..12.2026', '21.12..2026', '21--12-2026', '21-12--2026', '21«12«2026', '21»12»2026', '21【12】2026', '21〔12〕2026']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
eq(normalizeDateToISO('[21][13][2026]'), '', 'date bracket invalid month stays invalid');
eq(normalizeDateToISO('31__02__2026'), '', 'date double-underscore invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تسعتاشر يوم', '2027-01-09', 157.89],
  ['every nineteen days', '2027-01-09', 157.89],
  ['alle neunzehn Tage', '2027-01-09', 157.89],
  ['كل تسعتاشر شهر', '2028-07-21', 5.26],
  ['every nineteen months', '2028-07-21', 5.26],
  ['alle neunzehn Monate', '2028-07-21', 5.26],
  ['كل عشرين يوم', '2027-01-10', 150],
  ['every twenty days', '2027-01-10', 150],
  ['alle zwanzig Tage', '2027-01-10', 150],
  ['كل عشرين شهر', '2028-08-21', 5],
  ['every twenty months', '2028-08-21', 5],
  ['alle zwanzig Monate', '2028-08-21', 5],
  ['كل تمانين يوم', '2027-03-11', 37.5],
  ['every eighty days', '2027-03-11', 37.5],
  ['alle achtzig Tage', '2027-03-11', 37.5],
  ['كل تسعين يوم', '2027-03-21', 33.33],
  ['every ninety days', '2027-03-21', 33.33],
  ['alle neunzig Tage', '2027-03-21', 33.33],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['مرتب المدرسة', 'school salary', 'إيرادات الكورسات', 'course revenue', 'Kurserlöse'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف مواصلات', 'transport costs', 'فاتورة الكهرباء', 'food expenses'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['حط رقم محفظتك هنا', 'اكتب اسم المستخدم', 'deine Nummer hier', 'حط اللينك بتاعك']) {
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
for (const hw of ['homework finished completely', 'Hausaufgabe fertig gemacht', 'أنهت الواجب كله']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['homework not done at all', 'لسه ما حلتش الواجب']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round58LessonsMoney: ${n} assertions passed`);
