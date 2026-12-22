/** Review23 round45 LESSONS/MONEY.
 * Fresh beyond R44: transfer-received/cash-received/المبلغ وصل
 * re-billed, لم يتم السداد/payment outstanding/offener Betrag read
 * unknown, paid-part not partial, معفي من الدفع/gebührenfrei not
 * exempt, الحصة اتلغت/findet nicht statt not cancelled, انتهت
 * الحصة not completed, الحصة الجاية not scheduled, كان حاضر/
 * حضرت الحصة not present, kam zu spät not late, nicht erschienen
 * not absent, über Zoom/per Video not online, im Klassenzimmer/
 * في المدرسة not offline, slash/dot/dash month-name dates
 * (21/Dec/2026, 21.Dez.2026, ٢١/ديسمبر/٢٠٢٦, 2026/Dec/21)
 * unparseable in labels (+normalize), dreiviertel/o'clock/midday/
 * German nach-vor/Arabic word-hour+minutes times read as no time,
 * every-other-day/alle zwei Tage/3-times-a-month/every-half-year/
 * alle zwei Jahre/alle drei Wochen/dreimal pro Woche/every six
 * months frequencies advancing monthly, finance categories
 * (supermarket/مطعم/صيدلية/rental income…) signing 0, to-follow/
 * سيتم إرساله payment placeholders reaching parents, عملت نصها/
 * halfway done/عملت الواجب/ما عملش الواجب homework blank on
 * card + previous text, AiImport dreiviertel/o'clock schedule
 * times rejected.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round45LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { resolveReportGroupPayTargets } from '../components/ReportsView';
import { searchPaymentIsPaid, searchGroupIsOnline } from '../components/GlobalSearchModal';
import { normalizeTime, resolveStudentReportAttendance, resolvePreviousHomeworkStatusText, isEffectivelyOnlineLesson, isEffectivelyOfflineLesson } from '../utils/lessonUtils';
import { normalizeRecordedToken, extractLessonLabelIsoDate } from '../utils/paymentUtils';
import { getSignedTransactionAmount, monthlyCommitmentForInstallment } from '../services/financeService';
import { advanceDueDateByFrequency, normalizeDateToISO, parseTime } from '../utils/timeUtils';
import { buildLessonReportCardData } from '../utils/reportCardShare';
import { buildPaymentMethodLines } from '../utils/paymentMethodsUtils';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';
import { parseAiImportText } from '../utils/aiImportParser';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const stu = (id: string) => ({ id, groupId: 'g1' } as any);
const lesson = (o: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed', ...o } as any);
const payT = (s: string, amt = 400) =>
  resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: s, amountPaid: amt } } }), [stu('s1')], 400, null, '2026-12-21');

// --- 1. Transfer-received / owing / partial / exempt phrases.
for (const s of ['تم تحويل المبلغ', 'المبلغ وصل', 'استلمت المبلغ', 'cash received', 'transfer received']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
for (const s of ['لم يتم السداد', 'payment outstanding', 'still to pay', 'offener Betrag', 'noch zu zahlen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['partial payment made', 'paid part', 'دفع جزء وباقي جزء'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);
for (const s of ['معفي من الدفع', 'no fee', 'gebührenfrei']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} exempt`);
}

// --- 2. Cancelled / completed / scheduled / attendance / platform.
for (const s of ['الحصة اتلغت', 'lesson cancelled', 'findet nicht statt']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['انتهت الحصة', 'lesson finished']) eq(normalizeRecordedToken(s), 'completed', `token ${s} completed`);
for (const s of ['الحصة الجاية', 'lesson scheduled']) eq(normalizeRecordedToken(s), 'scheduled', `token ${s} scheduled`);
for (const a of ['كان حاضر', 'حضرت الحصة']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['kam zu spät', 'late arrival']) {
  eq(normalizeRecordedToken(a), 'late', `token ${a} late`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'late', `att ${a} late`);
}
for (const a of ['nicht erschienen', 'was absent']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const t of ['über Zoom', 'per Video', 'حصة أونلاين']) {
  eq(normalizeRecordedToken(t), 'online', `token ${t} online`);
  eq(isEffectivelyOnlineLesson({ type: t }, null), true, `online ${t}`);
  eq(searchGroupIsOnline({ type: t }), true, `search group ${t} online`);
}
for (const t of ['im Klassenzimmer', 'في المدرسة', 'حصة حضورية']) {
  eq(normalizeRecordedToken(t), 'offline', `token ${t} offline`);
  eq(isEffectivelyOfflineLesson({ type: t }, null), true, `offline ${t}`);
  eq(searchGroupIsOnline({ type: t }), false, `search group ${t} not online`);
}

// --- 3. Slash/dot/dash month-name dates (+ labels).
for (const d of ['21/Dec/2026', '21-Dec-2026', 'Dec-21-2026', '21.Dez.2026',
  '٢١/ديسمبر/٢٠٢٦', '21-ديسمبر-2026', '2026/Dec/21', 'December/21/2026']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}

// --- 4. Dreiviertel / o'clock / midday / nach-vor / word-hour times.
for (const [t, want] of [
  ['dreiviertel neun abends', '20:45'], ['dreiviertel acht abends', '19:45'],
  ['zwanzig nach acht abends', '20:20'], ['zehn vor neun abends', '20:50'],
  ['fünf nach acht abends', '20:05'], ['zwanzig vor neun abends', '20:40'],
  ['تسعة إلا عشرة مساء', '20:50'], ['ثمانية وعشرة مساء', '20:10'],
  ['تسعة إلا خمسة مساء', '20:55'], ['ثمانية وخمسة مساء', '20:05'],
  ["8 o'clock pm", '20:00'], ["eight o'clock pm", '20:00'],
  ['12 midday', '12:00'], ['12:00 midday', '12:00'], ['12:30 midday', '12:30'],
] as const) eq(normalizeTime(t), want, `time ${t}`);
eq(parseTime('12:00 midday'), 720, 'parseTime midday');

// --- 5. Frequencies: commitment + advance + catch-up agree.
for (const [f, commit, next] of [
  ['every other day', 1500, '2026-01-17'], ['alle zwei Tage', 1500, '2026-01-17'],
  ['every two months', 50, '2026-03-15'],
  ['3 times a month', 300, '2026-01-25'], ['three times a month', 300, '2026-01-25'],
  ['every half year', 16.67, '2026-07-15'], ['semi-annually', 16.67, '2026-07-15'],
  ['alle zwei Jahre', 4.17, '2028-01-15'], ['كل سنتين', 4.17, '2028-01-15'],
  ['once every two years', 4.17, '2028-01-15'],
  ['alle drei Wochen', 133.33, '2026-02-05'],
  ['dreimal pro Woche', 1200, '2026-01-17'],
  ['every six months', 16.67, '2026-07-15'],
] as const) {
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(advanceDueDateByFrequency('2026-01-15', f), next, `advance ${f}`);
  eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عائد', 'rental income', 'salary payment', 'مرتب شهري'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['supermarket', 'سوبر ماركت', 'restaurant', 'مطعم', 'coffee', 'قهوة',
  'taxi', 'تاكسي', 'pharmacy', 'صيدلية', 'hospital', 'مستشفى', 'internet bill',
  'شحن موبايل', 'books', 'كتب', 'printing', 'طباعة', 'car repair', 'rent payment', 'هدايا'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. To-follow placeholders never reach parents.
for (const ph of ['سأرسلها', 'هبعت الرقم', 'number to follow', 'details to follow',
  'to follow', 'لاحقا', 'غير متاح حاليا', 'سيتم إرساله', 'قيد الإرسال']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}

// --- 8. Homework partial / done / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['عملت نصها', 'حلت نصها', 'عمل نصف الواجب', 'halfway done', 'did half',
  'حل جزء منها', 'teilweise gemacht', 'halb erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '50%', `card hw ${hw} 50%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('جزئي'), true, `prev hw ${hw} partial`);
}
for (const hw of ['عملت الواجب', 'حل الواجب كله', 'finished homework', 'homework done',
  'completed it', 'تم حل الواجب', 'خلصته']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما عملش الواجب', 'معملش الواجب', 'did not do it', "didn't do it",
  'not done', 'لم يعمل الواجب', 'ما حلش']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. AiImport dreiviertel/o'clock/word-hour schedule times.
const imp = (sched: string) => parseAiImportText(
  `[GROUP]\nname=G\ngrade=Grade 5\ntype=online\nlesson_price=100\npayment_type=every_4_lessons\npayment_amount=400\nzoom_link=https://zoom.us/j/123\n\n[SCHEDULE]\n${sched}\n\n[STUDENTS]\nA B|A B|01001234567|`);
for (const [sched, want] of [['Thursday|dreiviertel neun abends', '20:45'],
  ["Thursday|eight o'clock pm", '20:00'], ['Thursday|تسعة إلا عشرة مساء', '20:50'],
  ['Thursday|12 midday', '12:00']] as const) {
  const r = imp(sched);
  eq(r.isValid, true, `import sched ${sched} valid (${r.errors.join(';')})`);
  eq(r.groups[0]?.group?.dayTimes?.Do, want, `import sched ${sched} ${want}`);
}

console.log(`review23Round45LessonsMoney: ${n} assertions passed`);
