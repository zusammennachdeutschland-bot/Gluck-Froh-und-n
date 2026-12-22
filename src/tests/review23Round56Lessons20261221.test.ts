/** Review23 round56 LESSONS/MONEY.
 * Fresh beyond R55: money arrived/payment went through/تمت عملية
 * الدفع/transfer completed/التحويل تم/استلمت كاش/Geld ist da/
 * الفلوس جت re-billed, payment still outstanding/لسه ما دفعوش/
 * awaiting transfer/في انتظار التحويل/invoice unpaid/الفاتورة غير
 * مدفوعة/no payment yet/لسه مفيش دفع owing unknown, paid a fifth/
 * دفعت الخمس/twenty percent paid/zwanzig Prozent bezahlt/دفعت حتة
 * منها/دفع جزئي من المبلغ partial, was in the session/كانت في
 * السيشن/حضرت السيشن/joined the session/war in der Stunde/دخلت
 * الحصة + ما ظهرتش/غابت عن السيشن/ما دخلتش الحصة attendance,
 * Signal lesson/حصة سيجنال/per Signal/حصة سكايب/per Skype/حصة
 * أونلاين على زووم platform (+ حصة في السنتر/vor Ort Stunde/
 * حضوري في السنتر/im Zentrum/حصة في المركز offline), الدرس اتلغى
 * النهاردة/session was cancelled/اتكنسلت الحصة/Unterricht fällt
 * aus status, no charge for this lesson/الحصة دي من غير حساب/
 * without payment/بدون دفع/gratis Stunde exempt, quote/backtick/
 * double-colon/double-dot/double-dash/double-slash numeric dates
 * unparseable, كل أربعتاشر يوم/شهر وكل ستاشر يوم وكل ستين يوم
 * frequencies advancing monthly, finance categories (بيع مذكرات/
 * notes sales/Skriptverkauf/side income/دخل جانبي income, صيانة
 * لابتوب/laptop repair/Laptopreparatur/مصاريف أكل expense)
 * signing 0, put-user/your-username/account placeholders reaching
 * parents, homework all done/Hausaufgabe komplett gemacht/الواجب
 * خلص كله/الواجب اتعمل بالكامل/homework completely done + الواجب
 * فاضي/homework left blank/Hausaufgabe leer gelassen/ما عملتش أي
 * واجب homework blank.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round56Lessons20261221.test.ts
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
for (const s of ['money arrived', 'payment went through', 'تمت عملية الدفع', 'transfer completed', 'التحويل تم', 'استلمت كاش', 'Geld ist da', 'الفلوس جت']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['payment still outstanding', 'لسه ما دفعوش', 'awaiting transfer', 'في انتظار التحويل', 'invoice unpaid', 'الفاتورة غير مدفوعة', 'no payment yet', 'لسه مفيش دفع']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['paid a fifth', 'دفعت الخمس', 'twenty percent paid', 'zwanzig Prozent bezahlt', 'دفعت حتة منها', 'دفع جزئي من المبلغ'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['was in the session', 'كانت في السيشن', 'حضرت السيشن', 'joined the session', 'war in der Stunde', 'دخلت الحصة']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما ظهرتش', 'غابت عن السيشن', 'ما دخلتش الحصة']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['Signal lesson', 'حصة سيجنال', 'per Signal', 'حصة سكايب', 'per Skype', 'حصة أونلاين على زووم']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة في السنتر', 'vor Ort Stunde', 'حضوري في السنتر', 'im Zentrum', 'حصة في المركز']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['الدرس اتلغى النهاردة', 'session was cancelled', 'اتكنسلت الحصة', 'Unterricht fällt aus']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['no charge for this lesson', 'الحصة دي من غير حساب', 'without payment', 'بدون دفع', 'gratis Stunde']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Quote/backtick/double-separator numeric dates.
for (const d of ['21"12"2026', "21'12'2026", '21`12`2026', '21::12::2026', '21..12..2026', '21--12--2026', '21//12//2026', '٢١"١٢"٢٠٢٦', '21"12"26']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
eq(normalizeDateToISO('21"13"2026'), '', 'date quote invalid month stays invalid');
eq(normalizeDateToISO('31::02::2026'), '', 'date :: invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل أربعتاشر يوم', '2027-01-04', 214.29],
  ['every fourteen days', '2027-01-04', 214.29],
  ['alle vierzehn Tage', '2027-01-04', 214.29],
  ['كل أربعتاشر شهر', '2028-02-21', 7.14],
  ['every fourteen months', '2028-02-21', 7.14],
  ['alle vierzehn Monate', '2028-02-21', 7.14],
  ['كل ستاشر يوم', '2027-01-06', 187.5],
  ['every sixteen days', '2027-01-06', 187.5],
  ['alle sechzehn Tage', '2027-01-06', 187.5],
  ['كل ستين يوم', '2027-02-19', 50],
  ['every sixty days', '2027-02-19', 50],
  ['alle sechzig Tage', '2027-02-19', 50],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['بيع مذكرات', 'notes sales', 'Skriptverkauf', 'side income', 'دخل جانبي'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['صيانة لابتوب', 'laptop repair', 'Laptopreparatur', 'مصاريف أكل'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['حط اليوزر هنا', 'اسم المستخدم بتاعك', 'حسابك هنا', 'اكتب حسابك', 'enter your handle']) {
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
for (const hw of ['homework all done', 'Hausaufgabe komplett gemacht', 'الواجب خلص كله', 'الواجب اتعمل بالكامل', 'homework completely done']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['الواجب فاضي', 'homework left blank', 'Hausaufgabe leer gelassen', 'ما عملتش أي واجب']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round56Lessons: ${n} assertions passed`);
