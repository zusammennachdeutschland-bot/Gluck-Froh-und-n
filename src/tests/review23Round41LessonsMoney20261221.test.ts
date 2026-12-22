/** Review23 round41 LESSONS/MONEY.
 * Fresh beyond R40: postponed/rescheduled lessons (مؤجلة/اتأجلت/
 * postponed/verschoben read as unknown state), held/conducted
 * (gehalten/durchgeführt) not completed, English/German payment
 * phrases (partially paid, paid in cash, received/collected,
 * erhalten/eingegangen re-billed; comped billed; in arrears/
 * balance due/überfällig owing; payment pending), attendance
 * (tardy/pünktlich/on time/absentee/unentschuldigt/fehlend),
 * platform types (distance learning/e-learning/webinar online;
 * on campus/at center/classroom/في الفصل/بالمدرسة offline),
 * finance types (salary/bonus/refund/مكافأة/استرداد income;
 * rent/إيجار/فواتير/مواصلات expense), frequencies (every month/
 * week/day/year, alle zwei Wochen, zweimal monatlich, 14-tägig,
 * كل يومين, مرتين في الأسبوع) in commitment + advance + catch-up,
 * homework submission verbs (سلمها/بعتها/submitted vs نسي الواجب/
 * ما سلمهاش/not submitted), payment-method placeholders
 * (هيتبعت/اسألني/عند الطلب/on request/ask me), and AiImport
 * hour-only/seconds schedule times (8pm/20/٨ مساء/20:00:00)
 * rejected outright though normalizeTime reads them.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round41LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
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
import { buildPaymentMethodLines } from '../utils/paymentMethodsUtils';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';
import { resolvePortalPaymentPresentation } from '../shared/parentPortalPaymentPresentation';
import { parseAiImportText } from '../utils/aiImportParser';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const stu = (id: string) => ({ id, groupId: 'g1' } as any);
const lesson = (o: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed', ...o } as any);
const payT = (s: string, amt = 400) =>
  resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: s, amountPaid: amt } } }), [stu('s1')], 400, null, '2026-12-21');

// --- 1. Postponed/rescheduled = scheduled (not unknown, not billed
// as taught, still alerts at its new slot); held = completed.
for (const s of ['مؤجلة', 'مؤجل', 'المؤجلة', 'اتأجلت', 'تأجيل', 'postponed', 'rescheduled', 'deferred', 'verschoben', 'verlegt']) {
  eq(normalizeRecordedToken(s), 'scheduled', `token ${s} scheduled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
  eq(countScheduleBadgeLessons([{ id: 'l1', date: '2026-12-20', status: s }], '2026-12-20'), 1, `badge ${s} counts`);
  eq(findUrgentUpcomingLesson([{ id: 'l1', date: '2026-12-20', time: '10:10', status: s }], '2026-12-20', 600)?.id, 'l1', `topbar ${s} alerts`);
}
for (const s of ['held', 'conducted', 'delivered', 'gehalten', 'durchgeführt']) {
  eq(normalizeRecordedToken(s), 'completed', `token ${s} completed`);
  eq(getPendingPastLessons([{ id: 'l1', groupId: 'g1', date: '2026-12-19', time: '10:00', status: s } as any], '2026-12-20').length, 0, `pendingPast ${s} done`);
}

// --- 2. English/German payment phrases.
for (const s of ['paid in cash', 'cash paid', 'received', 'collected', 'settled up', 'erhalten', 'eingegangen']) {
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
}
eq(normalizeRecordedToken('partially paid'), 'partial', 'token partially paid partial');
deep(payT('comped', 0), [], 'payTargets comped exempt');
eq(reportCollectedAmount({ status: 'comped', amountPaid: 400 } as any), 0, 'collected comped not cash');
for (const s of ['in arrears', 'balance due', 'amount due', 'überfällig', 'ueberfaellig', 'ausstehend']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
}
eq(resolvePortalPaymentPresentation({ status: 'in arrears', amountDue: 400, cycle: null }).showAmountDue, true, 'portal in arrears owing');
eq(normalizeRecordedToken('payment pending'), 'pending', 'token payment pending pending');

// --- 3. Attendance: tardy late, on-time present, absentee absent.
eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: 'tardy' } } }), {}, null, true), 'late', 'att tardy late');
for (const a of ['on time', 'pünktlich', 'puenktlich'])
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
for (const a of ['absentee', 'unentschuldigt', 'fehlend']) {
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
  deep(resolveReportGroupPayTargets(lesson({ report: { studentAttendance: { s1: a } } }), [stu('s1')], 400, null, '2026-12-21'), [], `${a} absent not billed`);
}

// --- 4. Platform/place types.
for (const t of ['distance learning', 'e-learning', 'webinar']) {
  eq(isEffectivelyOnlineLesson({ type: t }, null), true, `online ${t}`);
  eq(isEffectivelyOfflineLesson({ type: t }, null), false, `${t} not offline`);
  eq(searchGroupIsOnline({ type: t }), true, `search group ${t} online`);
}
for (const t of ['on campus', 'at center', 'at centre', 'classroom', 'في الفصل', 'بالمدرسة']) {
  eq(isEffectivelyOfflineLesson({ type: t }, null), true, `offline ${t}`);
  eq(isEffectivelyOnlineLesson({ type: t }, null), false, `${t} not online`);
  eq(searchGroupIsOnline({ type: t }), false, `search group ${t} not online`);
}

// --- 5. Finance transaction types.
for (const t of ['salary', 'bonus', 'refund', 'مكافأة', 'استرداد'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['rent', 'إيجار', 'ايجار', 'فواتير', 'مواصلات'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 6. Frequencies: commitment + advance + catch-up agree.
eq(monthlyCommitmentForInstallment('every month', 100), 100, 'commitment every month');
eq(monthlyCommitmentForInstallment('every week', 100), 400, 'commitment every week');
eq(monthlyCommitmentForInstallment('every day', 10), 300, 'commitment every day');
eq(monthlyCommitmentForInstallment('every year', 1200), 100, 'commitment every year');
eq(monthlyCommitmentForInstallment('alle zwei Wochen', 100), 200, 'commitment alle zwei Wochen');
eq(monthlyCommitmentForInstallment('zweimal monatlich', 100), 200, 'commitment zweimal monatlich');
eq(monthlyCommitmentForInstallment('14-tägig', 100), 200, 'commitment 14-tägig');
eq(monthlyCommitmentForInstallment('كل يومين', 10), 150, 'commitment كل يومين');
eq(monthlyCommitmentForInstallment('مرتين في الأسبوع', 100), 800, 'commitment مرتين في الأسبوع');
eq(monthlyCommitmentForInstallment('مرتين أسبوعيا', 100), 800, 'commitment مرتين أسبوعيا');
eq(monthlyCommitmentForInstallment('twice a week', 100), 800, 'commitment twice a week');
eq(advanceDueDateByFrequency('2026-01-15', 'every month'), '2026-02-15', 'advance every month');
eq(advanceDueDateByFrequency('2026-01-15', 'every week'), '2026-01-22', 'advance every week');
eq(advanceDueDateByFrequency('2026-01-15', 'every day'), '2026-01-16', 'advance every day');
eq(advanceDueDateByFrequency('2026-01-15', 'every year'), '2027-01-15', 'advance every year');
eq(advanceDueDateByFrequency('2026-01-15', 'alle zwei Wochen'), '2026-01-29', 'advance alle zwei Wochen');
eq(advanceDueDateByFrequency('2026-01-15', 'zweimal monatlich'), '2026-01-30', 'advance zweimal monatlich');
eq(advanceDueDateByFrequency('2026-01-15', '14-tägig'), '2026-01-29', 'advance 14-tägig');
eq(advanceDueDateByFrequency('2026-01-15', 'كل يومين'), '2026-01-17', 'advance كل يومين');
eq(advanceDueDateByFrequency('2026-01-15', 'مرتين في الأسبوع'), '2026-01-18', 'advance مرتين في الأسبوع');
eq(advanceDueDateByFrequency('2026-01-15', 'twice a week'), '2026-01-18', 'advance twice a week');
eq(computeRecurringCatchUp('2026-01-01', '2026-01-20', 'alle zwei Wochen' as any, 100).nextDueDate, '2026-01-29', 'catchUp alle zwei Wochen next');
eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', 'كل يومين' as any, 10).nextDueDate, '2026-01-17', 'catchUp كل يومين next');

// --- 7. Homework submission verbs.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['سلمها', 'سلمه', 'بعتها', 'أرسلها', 'submitted', 'handed in', 'turned in']) {
  eq(cardHw(hw).homeworkPctLabel.includes('100'), true, `card hw ${hw} 100% (${cardHw(hw).homeworkPctLabel})`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['نسي الواجب', 'نساها', 'ما سلمهاش', 'not submitted', 'forgot']) {
  eq(cardHw(hw).homeworkPctLabel.includes('0'), true, `card hw ${hw} 0% (${cardHw(hw).homeworkPctLabel})`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 8. Payment-method placeholders never reach parents.
for (const ph of ['هيتبعت', 'هبعتها', 'لسه هبعت', 'اسألني', 'عند الطلب', 'on request', 'ask me', 'قيد التجهيز', 'هيوصل'])
  deep(buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any).length, 1, `placeholder ${ph} suppressed, phone fallback`);

// --- 9. AiImport schedule times: hour-only / Arabic period /
// seconds forms the rest of the app reads were rejected outright.
const imp = (sched: string) => parseAiImportText(
  `[GROUP]\nname=G\ngrade=Grade 5\ntype=online\nlesson_price=100\npayment_type=every_4_lessons\npayment_amount=400\nzoom_link=https://zoom.us/j/123\n\n[SCHEDULE]\n${sched}\n\n[STUDENTS]\nA B|A B|01001234567|`);
for (const [sched, want] of [['Thursday|8pm', '20:00'], ['Thursday|8:30pm', '20:30'], ['Thursday|20', '20:00'], ['Thursday|٨ مساء', '20:00'], ['Thursday|20:00:00', '20:00'], ['Thursday|9am', '09:00']] as const) {
  const r = imp(sched);
  eq(r.isValid, true, `import sched ${sched} valid (${r.errors.join(';')})`);
  eq(r.groups[0]?.group?.dayTimes?.Do, want, `import sched ${sched} ${want}`);
}

console.log(`review23Round41LessonsMoney: ${n} assertions passed`);
