/** Review23 round43 LESSONS/MONEY.
 * Fresh beyond R42: settled/owing/partial/exempt/cancelled/completed/
 * scheduled/attendance/platform recorded phrases re-billed or read
 * unknown (fully settled, awaiting payment, scholarship, called off,
 * came late…), ordinal/month-first-Arabic/German-abbrev/2-digit-year
 * month-name dates unparseable (+ labels), بالليل/ظهرا/الفجر/ونصف/
 * إلا تلت + English half/quarter-past times read as no time,
 * generic every-N-weeks/months/days + once/twice phrases advancing
 * monthly, finance categories (cashback/groceries/زكاة…) signing 0,
 * unicode/trailing minus + Swiss apostrophe + slash-fraction amounts,
 * will-be-sent/ask-teacher payment placeholders reaching parents,
 * almost/started/most homework blank on card + previous text,
 * AiImport بالليل/ونصف schedule times rejected.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round43LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { resolveReportGroupPayTargets, reportCollectedAmount } from '../components/ReportsView';
import { searchPaymentIsPaid } from '../components/GlobalSearchModal';
import { normalizeTime, resolveStudentReportAttendance, resolvePreviousHomeworkStatusText } from '../utils/lessonUtils';
import { normalizeRecordedToken, extractLessonLabelIsoDate } from '../utils/paymentUtils';
import { getSignedTransactionAmount, monthlyCommitmentForInstallment } from '../services/financeService';
import { advanceDueDateByFrequency, normalizeDateToISO, parseHumanNumber, parseTime } from '../utils/timeUtils';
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

// --- 1. Settled / owing / partial / exempt recorded phrases.
for (const s of ['fully settled', 'all paid', 'payment complete', 'payment completed', 'balance cleared',
  'zero balance', 'no balance due', 'nothing due', 'تمت التسوية', 'اتسددت', 'خلص اللي عليه',
  'مفيش عليه حاجة', 'overpaid', 'دفع زيادة']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
for (const s of ['awaiting payment', 'pending payment', 'due now', 'will pay', 'promised to pay',
  'وعد يدفع', 'لسه عليه', 'متبقي عليه', 'refunded to parent']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
eq(reportCollectedAmount({ status: 'refunded to parent', amountPaid: 400 } as any), 0, 'collected refunded-to-parent not cash');
for (const s of ['partly settled', 'دفع جزء من المبلغ', 'سدد نصها', 'partially refunded']) {
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);
}
for (const s of ['scholarship', 'منحة', 'on the house', 'ضيافة', 'courtesy']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} exempt`);
}

// --- 2. Cancelled / completed / scheduled / attendance / platform.
for (const s of ['called off', 'no lesson', 'مفيش حصة']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['lesson done', 'wrapped up']) eq(normalizeRecordedToken(s), 'completed', `token ${s} completed`);
for (const s of ['to be held', 'لسه هتتاخد']) eq(normalizeRecordedToken(s), 'scheduled', `token ${s} scheduled`);
for (const a of ['came late', 'وصلت متأخرة']) {
  eq(normalizeRecordedToken(a), 'late', `token ${a} late`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'late', `att ${a} late`);
}
for (const a of ['excused absence', 'غياب مبرر']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
eq(normalizeRecordedToken('من البيت'), 'online', 'token من البيت online');
eq(normalizeRecordedToken('in the classroom'), 'offline', 'token in the classroom offline');

// --- 3. Ordinal / month-first / abbrev / short-year month-name dates.
for (const [d, want] of [
  ['Dec. 21st, 2026', '2026-12-21'], ['21st December 2026', '2026-12-21'],
  ['December 21st 2026', '2026-12-21'], ['21st Dec 2026', '2026-12-21'],
  ['1st January 2027', '2027-01-01'], ['2nd March 2026', '2026-03-02'],
  ['3rd April 2026', '2026-04-03'], ['21 Dec 26', '2026-12-21'],
  ['ديسمبر 21، 2026', '2026-12-21'], ['21. Dez. 2026', '2026-12-21'],
  ['الأحد، 21 ديسمبر، 2026', '2026-12-21'], ['21 كانون الأول 2026', '2026-12-21'],
] as const) eq(normalizeDateToISO(d), want, `date ${d}`);
for (const [l, want] of [
  ['حصة Dec. 21st, 2026', '2026-12-21'], ['حصة 21st December 2026', '2026-12-21'],
  ['حصة ديسمبر 21، 2026', '2026-12-21'], ['حصة 21. Dez. 2026', '2026-12-21'],
  ['حصة 21 Dec 26', '2026-12-21'], ['حصة 21 كانون الأول 2026', '2026-12-21'],
] as const) eq(extractLessonLabelIsoDate(l), want, `label ${l}`);

// --- 4. Daypart / fraction / English word times.
for (const [t, want] of [
  ['٨:٣٠ بالليل', '20:30'], ['8:30 at night', '20:30'], ['8:30 in the evening', '20:30'],
  ['12:30 ظهرا', '12:30'], ['1:30 بعد الضهر', '13:30'], ['1:30 الفجر', '01:30'],
  ['٨ ونصف مساء', '20:30'], ['8 و نصف بالليل', '20:30'], ['الساعة ٨ ونص بالليل', '20:30'],
  ['٩ إلا تلت مساء', '20:40'], ['8 وتلت مساء', '20:20'],
  ['half past eight pm', '20:30'], ['quarter past eight pm', '20:15'],
  ['quarter to nine pm', '20:45'], ['half past twelve pm', '12:30'],
] as const) eq(normalizeTime(t), want, `time ${t}`);
eq(parseTime('٨:٣٠ بالليل'), 20 * 60 + 30, 'parseTime بالليل');
eq(parseTime('1:30 بعد الضهر'), 13 * 60 + 30, 'parseTime بعد الضهر');

// --- 5. Generic every-N + once/twice frequencies agree everywhere.
eq(monthlyCommitmentForInstallment('every 4 weeks', 100), 100, 'commitment every 4 weeks');
eq(monthlyCommitmentForInstallment('every 6 months', 600), 100, 'commitment every 6 months');
eq(monthlyCommitmentForInstallment('every 10 days', 100), 300, 'commitment every 10 days');
eq(monthlyCommitmentForInstallment('كل 4 أسابيع', 100), 100, 'commitment كل 4 أسابيع');
eq(monthlyCommitmentForInstallment('كل 3 شهور', 300), 100, 'commitment كل 3 شهور');
eq(monthlyCommitmentForInstallment('twice a month', 100), 200, 'commitment twice a month');
eq(monthlyCommitmentForInstallment('once a week', 100), 400, 'commitment once a week');
eq(monthlyCommitmentForInstallment('once a month', 100), 100, 'commitment once a month');
eq(monthlyCommitmentForInstallment('مرة في الأسبوع', 100), 400, 'commitment مرة في الأسبوع');
eq(monthlyCommitmentForInstallment('مرة في الشهر', 100), 100, 'commitment مرة في الشهر');
eq(monthlyCommitmentForInstallment('einmal pro Woche', 100), 400, 'commitment einmal pro Woche');
eq(monthlyCommitmentForInstallment('zweimal im Monat', 100), 200, 'commitment zweimal im Monat');
eq(monthlyCommitmentForInstallment('alle 3 Monate', 300), 100, 'commitment alle 3 Monate');
eq(monthlyCommitmentForInstallment('every quarter', 300), 100, 'commitment every quarter');
eq(monthlyCommitmentForInstallment('twice a year', 600), 100, 'commitment twice a year');
eq(monthlyCommitmentForInstallment('مرتين في السنة', 600), 100, 'commitment مرتين في السنة');
eq(advanceDueDateByFrequency('2026-01-15', 'every 4 weeks'), '2026-02-12', 'advance every 4 weeks');
eq(advanceDueDateByFrequency('2026-01-15', 'every 6 months'), '2026-07-15', 'advance every 6 months');
eq(advanceDueDateByFrequency('2026-01-15', 'every 10 days'), '2026-01-25', 'advance every 10 days');
eq(advanceDueDateByFrequency('2026-01-15', 'كل 4 أسابيع'), '2026-02-12', 'advance كل 4 أسابيع');
eq(advanceDueDateByFrequency('2026-01-15', 'كل 3 شهور'), '2026-04-15', 'advance كل 3 شهور');
eq(advanceDueDateByFrequency('2026-01-15', 'twice a month'), '2026-01-30', 'advance twice a month');
eq(advanceDueDateByFrequency('2026-01-15', 'once a week'), '2026-01-22', 'advance once a week');
eq(advanceDueDateByFrequency('2026-01-15', 'مرة في الأسبوع'), '2026-01-22', 'advance مرة في الأسبوع');
eq(advanceDueDateByFrequency('2026-01-15', 'einmal pro Woche'), '2026-01-22', 'advance einmal pro Woche');
eq(advanceDueDateByFrequency('2026-01-15', 'zweimal im Monat'), '2026-01-30', 'advance zweimal im Monat');
eq(advanceDueDateByFrequency('2026-01-15', 'alle 3 Monate'), '2026-04-15', 'advance alle 3 Monate');
eq(advanceDueDateByFrequency('2026-01-15', 'every quarter'), '2026-04-15', 'advance every quarter');
eq(advanceDueDateByFrequency('2026-01-15', 'twice a year'), '2026-07-15', 'advance twice a year');
eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', 'every 4 weeks' as any, 100).nextDueDate, '2026-02-12', 'catchUp every 4 weeks');
eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', 'every 6 months' as any, 600).nextDueDate, '2026-07-15', 'catchUp every 6 months');
eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', 'every 10 days' as any, 100).nextDueDate, '2026-01-25', 'catchUp every 10 days');
eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', 'twice a month' as any, 100).nextDueDate, '2026-01-30', 'catchUp twice a month');
eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', 'once a week' as any, 100).nextDueDate, '2026-01-22', 'catchUp once a week');

// --- 6. Finance categories sign instead of vanishing to 0.
eq(getSignedTransactionAmount({ type: 'cashback', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'finance cashback income');
for (const t of ['groceries', 'transportation', 'medical', 'education', 'clothing', 'entertainment',
  'charity', 'loan repayment', 'زكاة', 'صدقة', 'بقالة', 'أدوية', 'ملابس', 'ترفيه', 'قسط', 'مصاريف مدرسة'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Unicode/trailing minus, Swiss grouping, slash fractions.
eq(parseHumanNumber('−400'), -400, 'num unicode minus');
eq(parseHumanNumber('−1,600'), -1600, 'num unicode minus grouped');
eq(parseHumanNumber('400-'), -400, 'num trailing minus');
eq(parseHumanNumber('400.50-'), -400.5, 'num trailing minus decimal');
eq(parseHumanNumber("1'600"), 1600, 'num Swiss apostrophe');
eq(parseHumanNumber('1’600'), 1600, 'num Swiss curly apostrophe');
eq(parseHumanNumber('400 1/2'), 400.5, 'num 400 1/2');
eq(parseHumanNumber('1/2'), 0.5, 'num 1/2');

// --- 8. Will-be-sent / ask-teacher placeholders never reach parents.
for (const ph of ['سيتم الإرسال', 'يتم الإرسال لاحقا', 'هبعتها بعدين', 'to be announced', 'will be sent',
  'send later', 'auf Anfrage', 'bald', 'noch zu senden', 'wird nachgereicht', 'not available',
  'ask teacher', 'اسأل المدرس', 'تواصل معي', 'contact me', 'راسلني']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}

// --- 9. Almost/started/most homework partial; all-of-it done.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['almost done', 'nearly finished', 'started it', 'did most of it', 'خلص أغلبها', 'بدأ فيها', 'حل معظمها']) {
  eq(cardHw(hw).homeworkPctLabel, '50%', `card hw ${hw} 50%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('جزئي'), true, `prev hw ${hw} partial`);
}
for (const hw of ['حلها كلها', 'كملها']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}

// --- 10. AiImport daypart/fraction schedule times.
const imp = (sched: string) => parseAiImportText(
  `[GROUP]\nname=G\ngrade=Grade 5\ntype=online\nlesson_price=100\npayment_type=every_4_lessons\npayment_amount=400\nzoom_link=https://zoom.us/j/123\n\n[SCHEDULE]\n${sched}\n\n[STUDENTS]\nA B|A B|01001234567|`);
for (const [sched, want] of [['Thursday|٨:٣٠ بالليل', '20:30'], ['Thursday|8 ونصف مساء', '20:30'],
  ['Thursday|8:30 in the evening', '20:30'], ['Thursday|half past eight pm', '20:30']] as const) {
  const r = imp(sched);
  eq(r.isValid, true, `import sched ${sched} valid (${r.errors.join(';')})`);
  eq(r.groups[0]?.group?.dayTimes?.Do, want, `import sched ${sched} ${want}`);
}

console.log(`review23Round43LessonsMoney: ${n} assertions passed`);
