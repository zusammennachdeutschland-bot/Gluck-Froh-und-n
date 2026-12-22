/** Review23 round40 LESSONS/MONEY.
 * Fresh beyond R39: German recorded tokens (bezahlt re-billed,
 * abgesagt billed, anwesend read absent, Präsenz online, befreit/
 * kostenlos billed, Teilzahlung/Anzahlung, fällig/offen owing),
 * definite-article ال forms (المكتملة/الحاضر/الغائبة/المؤرشف…),
 * plural ين forms (مدفوعين/حاضرين/غائبين…), received-cash phrases
 * (استلمت/وصلني/تم الاستلام/دفع كامل), debt phrases (لسه ما دفعش/
 * باقي عليه), دفع النص partial, مجاملة exempt, finance-type parity
 * (دخل/مصروفات/مصاريف/تحويل/نقدي/كاش known to financeService but
 * not paymentUtils; أرباح/خسارة/Einnahmen/Ausgaben/Überweisung/bar),
 * frequencies (سنوي/يومي/كل شهر/كل أسبوع/كل يوم/كل سنة/نصف شهري/
 * fortnightly/every two weeks/täglich/wöchentlich/monatlich/
 * jährlich/vierteljährlich/halb­jährlich) in commitment + advance
 * + catch-up, homework verbs (كتبها/راجعها/ذاكرها/gemacht vs
 * ما كتبهاش/nicht gemacht), payment-method placeholders
 * (لسه/بعدين/مجهول/noch nicht/später), and AiImport parser
 * German/remote type + payment_type spellings rejected outright
 * (Präsenz/remote/عن بعد/monatlich/pro Stunde).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round40LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveReportGroupPayTargets, reportCollectedAmount } from '../components/ReportsView';
import { searchPaymentIsPaid, searchGroupIsOnline } from '../components/GlobalSearchModal';
import { isEffectivelyOfflineLesson, isEffectivelyOnlineLesson, resolveStudentReportAttendance, resolvePreviousHomeworkStatusText } from '../utils/lessonUtils';
import { normalizeRecordedToken } from '../utils/paymentUtils';
import { getSignedTransactionAmount, monthlyCommitmentForInstallment } from '../services/financeService';
import { advanceDueDateByFrequency } from '../utils/timeUtils';
import { buildLessonReportCardData } from '../utils/reportCardShare';
import { getPendingPastLessons } from '../utils/dailyLessonUtils';
import { countScheduleBadgeLessons } from '../components/desktop/DesktopSidebar';
import { findUrgentUpcomingLesson } from '../components/desktop/DesktopTopBar';
import { deriveGroupLessonPaymentStatus, isAdvanceOrExemptionRecord } from '../context/AppContext';
import { buildPaymentMethodLines } from '../utils/paymentMethodsUtils';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';
import { resolvePortalPaymentPresentation } from '../shared/parentPortalPaymentPresentation';
import { parseAiImportText } from '../utils/aiImportParser';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const stu = (id: string) => ({ id, groupId: 'g1' } as any);
const lesson = (o: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed', ...o } as any);
const payT = (s: string, amt = 400) =>
  resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: s, amountPaid: amt } } }), [stu('s1')], 400, null, '2026-12-21');

// --- 1. German payment tokens (de UI labels recorded back).
for (const s of ['bezahlt', 'Bezahlt', 'vorausbezahlt']) {
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
  eq(normalizeRecordedToken(s), 'paid', `token ${s}`);
}
eq(deriveGroupLessonPaymentStatus({ s1: { status: 'bezahlt' } as any }, ['s1']), 'paid', 'derive bezahlt paid');
eq(resolvePortalPaymentPresentation({ status: 'bezahlt', amountDue: 400, cycle: { current: 2, total: 4 } }).showAmountDue, false, 'portal bezahlt settled');
for (const s of ['unbezahlt', 'nicht bezahlt', 'offen', 'fällig', 'faellig']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
}
eq(resolvePortalPaymentPresentation({ status: 'fällig', amountDue: 400, cycle: null }).showAmountDue, true, 'portal fällig owing');
for (const s of ['befreit', 'kostenlos', 'gratis']) {
  deep(payT(s, 0), [], `payTargets ${s} exempt`);
  eq(reportCollectedAmount({ status: s, amountPaid: 400 } as any), 0, `collected ${s} not cash`);
  eq(normalizeRecordedToken(s), 'exempted', `token ${s}`);
}
for (const s of ['Teilzahlung', 'teilweise bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);
eq(isAdvanceOrExemptionRecord({ paymentType: 'Anzahlung' }), true, 'advance Anzahlung');
eq(isAdvanceOrExemptionRecord({ paymentType: 'befreit' }), true, 'exemption befreit');

// --- 2. German lesson/attendance/platform tokens.
for (const s of ['abgesagt', 'ausgefallen']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  eq(countScheduleBadgeLessons([{ id: 'l1', date: '2026-12-20', status: s }], '2026-12-20'), 0, `badge ${s} hidden`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
  eq(findUrgentUpcomingLesson([{ id: 'l1', date: '2026-12-20', time: '10:10', status: s }], '2026-12-20', 600), undefined, `topbar ${s} no alert`);
}
for (const s of ['stattgefunden', 'abgeschlossen'])
  eq(getPendingPastLessons([{ id: 'l1', groupId: 'g1', date: '2026-12-19', time: '10:00', status: s } as any], '2026-12-20').length, 0, `pendingPast ${s} done`);
eq(normalizeRecordedToken('geplant'), 'scheduled', 'token geplant scheduled');
eq(findUrgentUpcomingLesson([{ id: 'l1', date: '2026-12-20', time: '10:10', status: 'geplant' }], '2026-12-20', 600)?.id, 'l1', 'topbar geplant alerts');
eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: 'anwesend' } } }), {}, null, true), 'present', 'att anwesend present');
for (const a of ['abwesend', 'krank', 'entschuldigt']) {
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
  deep(resolveReportGroupPayTargets(lesson({ report: { studentAttendance: { s1: a } } }), [stu('s1')], 400, null, '2026-12-21'), [], `${a} absent not billed`);
}
eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: 'verspätet' } } }), {}, null, true), 'late', 'att verspätet late');
eq(isEffectivelyOfflineLesson({ type: 'Präsenz' }, null), true, 'offline Präsenz');
eq(isEffectivelyOnlineLesson({ type: 'Präsenz' }, null), false, 'Präsenz not online');
eq(searchGroupIsOnline({ type: 'Präsenz' }), false, 'search group Präsenz not online');

// --- 3. Definite-article ال forms are the same recorded state.
const definite: Array<[string, string]> = [
  ['المكتملة', 'completed'], ['الحاضر', 'present'], ['الحاضرة', 'present'],
  ['الغائبة', 'absent'], ['المتأخر', 'late'], ['المعلق', 'pending'],
  ['المؤرشف', 'archived'], ['المحذوف', 'deleted'], ['النشط', 'active'],
  ['المجدولة', 'scheduled'], ['الجارية', 'in_progress'], ['الجزئي', 'partial'],
];
for (const [s, want] of definite) eq(normalizeRecordedToken(s), want, `token ${s} ${want}`);
eq(getPendingPastLessons([{ id: 'l1', groupId: 'g1', date: '2026-12-19', time: '10:00', status: 'المكتملة' } as any], '2026-12-20').length, 0, 'pendingPast المكتملة done');
eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: 'الحاضر' } } }), {}, null, true), 'present', 'att الحاضر present');
eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: 'الغائبة' } } }), {}, null, true), 'absent', 'att الغائبة absent');

// --- 4. Plural ين forms.
const plural: Array<[string, string]> = [
  ['مدفوعين', 'paid'], ['مسددين', 'paid'], ['حاضرين', 'present'],
  ['غائبين', 'absent'], ['مكتملين', 'completed'], ['ملغيين', 'cancelled'],
  ['معفيين', 'exempted'], ['متأخرين', 'late'],
];
for (const [s, want] of plural) eq(normalizeRecordedToken(s), want, `token ${s} ${want}`);
deep(payT('مدفوعين'), [], 'payTargets مدفوعين settled');
eq(countScheduleBadgeLessons([{ id: 'l1', date: '2026-12-20', status: 'ملغيين' }], '2026-12-20'), 0, 'badge ملغيين hidden');

// --- 5. Received-cash / debt / half / courtesy phrases.
for (const s of ['استلمت', 'وصلني', 'تم الاستلام', 'وصل المبلغ', 'دفع كامل', 'سداد كامل', 'تم الدفع بنجاح', 'خدت الفلوس']) {
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
}
for (const s of ['لسه ما دفعش', 'لسا مدفعش', 'باقي عليه', 'عليه مبلغ']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
}
for (const s of ['دفع النص', 'دفعت النص', 'دفع نصف المبلغ'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);
deep(payT('مجاملة', 0), [], 'payTargets مجاملة exempt');
eq(reportCollectedAmount({ status: 'مجاملة', amountPaid: 400 } as any), 0, 'collected مجاملة not cash');

// --- 6. Finance-type parity + fresh types.
for (const t of ['دخل', 'إيراد', 'ايراد', 'أرباح', 'Einnahmen', 'Einnahme'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصروف', 'مصروفات', 'مصاريف', 'خسارة', 'Ausgaben', 'Ausgabe'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
for (const t of ['تحويل', 'Überweisung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1', toAccountId: 'a2' } as any, 'a2'), 100, `finance ${t} transfer in`);
eq(normalizeRecordedToken('دخل'), 'income', 'token دخل income parity');
eq(normalizeRecordedToken('مصروفات'), 'expense', 'token مصروفات expense parity');
eq(normalizeRecordedToken('تحويل'), 'transfer', 'token تحويل transfer parity');
eq(normalizeRecordedToken('نقدي'), 'cash', 'token نقدي cash parity');
eq(normalizeRecordedToken('كاش'), 'cash', 'token كاش cash parity');
eq(normalizeRecordedToken('bar'), 'cash', 'token bar cash');

// --- 7. Frequencies: commitment + advance + catch-up agree.
eq(monthlyCommitmentForInstallment('fortnightly', 100), 200, 'commitment fortnightly');
eq(monthlyCommitmentForInstallment('every two weeks', 100), 200, 'commitment every two weeks');
eq(monthlyCommitmentForInstallment('نصف شهري', 100), 200, 'commitment نصف شهري');
eq(monthlyCommitmentForInstallment('كل شهر', 100), 100, 'commitment كل شهر');
eq(monthlyCommitmentForInstallment('كل أسبوع', 100), 400, 'commitment كل أسبوع');
eq(monthlyCommitmentForInstallment('كل يوم', 10), 300, 'commitment كل يوم');
eq(monthlyCommitmentForInstallment('كل سنة', 1200), 100, 'commitment كل سنة');
eq(monthlyCommitmentForInstallment('سنوي', 1200), 100, 'commitment سنوي');
eq(monthlyCommitmentForInstallment('يومي', 10), 300, 'commitment يومي');
eq(monthlyCommitmentForInstallment('monatlich', 100), 100, 'commitment monatlich');
eq(monthlyCommitmentForInstallment('wöchentlich', 100), 400, 'commitment wöchentlich');
eq(monthlyCommitmentForInstallment('jährlich', 1200), 100, 'commitment jährlich');
eq(monthlyCommitmentForInstallment('vierteljährlich', 1200), 400, 'commitment vierteljährlich');
eq(monthlyCommitmentForInstallment('halbjährlich', 1200), 200, 'commitment halbjährlich');
eq(monthlyCommitmentForInstallment('täglich', 10), 300, 'commitment täglich');
eq(advanceDueDateByFrequency('2026-01-15', 'fortnightly'), '2026-01-29', 'advance fortnightly');
eq(advanceDueDateByFrequency('2026-01-15', 'every two weeks'), '2026-01-29', 'advance every two weeks');
eq(advanceDueDateByFrequency('2026-01-15', 'نصف شهري'), '2026-01-30', 'advance نصف شهري');
eq(advanceDueDateByFrequency('2026-01-15', 'كل شهر'), '2026-02-15', 'advance كل شهر');
eq(advanceDueDateByFrequency('2026-01-15', 'كل أسبوع'), '2026-01-22', 'advance كل أسبوع');
eq(advanceDueDateByFrequency('2026-01-15', 'كل يوم'), '2026-01-16', 'advance كل يوم');
eq(advanceDueDateByFrequency('2026-01-15', 'كل سنة'), '2027-01-15', 'advance كل سنة');
eq(advanceDueDateByFrequency('2026-01-15', 'monatlich'), '2026-02-15', 'advance monatlich');
eq(advanceDueDateByFrequency('2026-01-15', 'wöchentlich'), '2026-01-22', 'advance wöchentlich');
eq(advanceDueDateByFrequency('2026-01-15', 'jährlich'), '2027-01-15', 'advance jährlich');
eq(advanceDueDateByFrequency('2026-01-15', 'vierteljährlich'), '2026-04-15', 'advance vierteljährlich');
eq(advanceDueDateByFrequency('2026-01-15', 'halbjährlich'), '2026-07-15', 'advance halbjährlich');
eq(advanceDueDateByFrequency('2026-01-15', 'täglich'), '2026-01-16', 'advance täglich');
eq(computeRecurringCatchUp('2026-01-01', '2026-01-20', 'fortnightly' as any, 100).nextDueDate, '2026-01-29', 'catchUp fortnightly next');
eq(computeRecurringCatchUp('2026-01-15', '2026-01-20', 'vierteljährlich' as any, 100).nextDueDate, '2026-04-15', 'catchUp vierteljährlich next');
eq(computeRecurringCatchUp('2026-01-01', '2026-01-20', 'كل أسبوع' as any, 100).nextDueDate, '2026-01-22', 'catchUp كل أسبوع next');

// --- 8. Homework verbs + German hw.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['كتبها', 'راجعها', 'ذاكرها', 'حل الواجب', 'gemacht', 'erledigt']) {
  eq(cardHw(hw).homeworkPctLabel.includes('100'), true, `card hw ${hw} 100% (${cardHw(hw).homeworkPctLabel})`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما كتبهاش', 'ما راجعهاش', 'لم يكتب', 'nicht gemacht', 'nicht erledigt']) {
  eq(cardHw(hw).homeworkPctLabel.includes('0'), true, `card hw ${hw} 0% (${cardHw(hw).homeworkPctLabel})`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Payment-method placeholders never reach parents.
for (const ph of ['لسه', 'بعدين', 'مجهول', 'غير معلوم', 'مش عارف', 'noch nicht', 'später', 'pending', 'not yet'])
  deep(buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any).length, 1, `placeholder ${ph} suppressed, phone fallback`);

// --- 10. AiImport parser: German/remote type + payment_type
// spellings were rejected outright (whole import invalid).
const imp = (type: string, pay: string) => parseAiImportText(
  `[GROUP]\nname=G\ngrade=Grade 5\ntype=${type}\nlesson_price=100\npayment_type=${pay}\npayment_amount=400\naddress=Centre\nzoom_link=https://zoom.us/j/123\n\n[SCHEDULE]\nThursday|20:00\n\n[STUDENTS]\nA B|A B|01001234567|`);
for (const [type, want] of [['Präsenz', 'offline'], ['remote', 'online'], ['عن بعد', 'online'], ['في السنتر', 'offline']] as const) {
  const r = imp(type, 'every_4_lessons');
  eq(r.isValid, true, `import type ${type} valid (${r.errors.join(';')})`);
  eq(r.groups[0]?.group.type, want, `import type ${type} ${want}`);
}
for (const [pay, want] of [['monatlich', 'monthly'], ['pro Stunde', 'per_lesson'], ['Einzelstunde', 'per_lesson']] as const) {
  const r = imp('online', pay);
  eq(r.isValid, true, `import pay ${pay} valid (${r.errors.join(';')})`);
  eq(r.groups[0]?.group.payment_type, want, `import pay ${pay} ${want}`);
}

console.log(`review23Round40LessonsMoney: ${n} assertions passed`);
