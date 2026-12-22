/** Review23 round44 LESSONS/MONEY.
 * Fresh beyond R43: تم الدفع بالكامل/beglichen/ausgeglichen re-billed,
 * unpaid balance/still owes/لسه مدفعش/noch offen read unknown,
 * paid half/دفع النصف not partial, fällt aus not cancelled,
 * fertig not completed, الجاية/bevorstehend not scheduled,
 * arrived on time/حضر في معاده not present, via/per Zoom + على زووم
 * not online, vor Ort not offline, '21st of December'/'the 21st…'/
 * 'December the 21st'/apostrophe-year dates unparseable (+ labels),
 * German halb/viertel/Uhr + Arabic word-hour + إلا خمسة/وخمسة +
 * English ten-past/quarter-after/eight-thirty + noon/midnight times
 * read as no time, alle zwei Monate/semi-monthly/once a year/
 * 4-times-a-month frequencies advancing monthly, finance categories
 * (interest/pension/mortgage/بنزين/صيانة…) signing 0, homework
 * عمل نصها/خلص الواجب/لم يحلها/teilweise erledigt blank on card +
 * previous text, AiImport halb/Uhr/word-hour schedule times rejected.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round44LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { resolveReportGroupPayTargets } from '../components/ReportsView';
import { searchPaymentIsPaid, searchGroupIsOnline } from '../components/GlobalSearchModal';
import { normalizeTime, resolveStudentReportAttendance, resolvePreviousHomeworkStatusText, isEffectivelyOnlineLesson, isEffectivelyOfflineLesson } from '../utils/lessonUtils';
import { normalizeRecordedToken, extractLessonLabelIsoDate } from '../utils/paymentUtils';
import { getSignedTransactionAmount, monthlyCommitmentForInstallment } from '../services/financeService';
import { advanceDueDateByFrequency, normalizeDateToISO, parseTime } from '../utils/timeUtils';
import { buildLessonReportCardData } from '../utils/reportCardShare';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';
import { parseAiImportText } from '../utils/aiImportParser';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const stu = (id: string) => ({ id, groupId: 'g1' } as any);
const lesson = (o: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed', ...o } as any);
const payT = (s: string, amt = 400) =>
  resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: s, amountPaid: amt } } }), [stu('s1')], 400, null, '2026-12-21');

// --- 1. Settled / owing / partial recorded phrases.
for (const s of ['تم الدفع بالكامل', 'beglichen', 'ausgeglichen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
for (const s of ['unpaid balance', 'still owes', 'لسه مدفعش', 'noch offen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['paid half', 'دفع النصف']) eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 2. Cancelled / completed / scheduled / attendance / platform.
for (const s of ['fällt aus', 'faellt aus']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
eq(normalizeRecordedToken('fertig'), 'completed', 'token fertig completed');
for (const s of ['الجاية', 'bevorstehend']) eq(normalizeRecordedToken(s), 'scheduled', `token ${s} scheduled`);
for (const a of ['arrived on time', 'حضر في معاده']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const t of ['via Zoom', 'per Zoom', 'على زووم']) {
  eq(normalizeRecordedToken(t), 'online', `token ${t} online`);
  eq(isEffectivelyOnlineLesson({ type: t }, null), true, `online ${t}`);
  eq(searchGroupIsOnline({ type: t }), true, `search group ${t} online`);
}
eq(normalizeRecordedToken('vor Ort'), 'offline', 'token vor Ort offline');
eq(isEffectivelyOfflineLesson({ type: 'vor Ort' }, null), true, 'offline vor Ort');
eq(searchGroupIsOnline({ type: 'vor Ort' }), false, 'search group vor Ort not online');

// --- 3. 'of/the' ordinal + apostrophe-year month-name dates.
for (const [d, want] of [
  ['21st of December 2026', '2026-12-21'], ['the 21st of December 2026', '2026-12-21'],
  ['December the 21st, 2026', '2026-12-21'], ['21st of Dec 2026', '2026-12-21'],
  ["Dec 21st '26", '2026-12-21'], ['1st of January 2027', '2027-01-01'],
] as const) eq(normalizeDateToISO(d), want, `date ${d}`);
for (const [l, want] of [
  ['حصة 21st of December 2026', '2026-12-21'], ['حصة December the 21st, 2026', '2026-12-21'],
  ["حصة Dec 21st '26", '2026-12-21'],
] as const) eq(extractLessonLabelIsoDate(l), want, `label ${l}`);

// --- 4. German / Arabic-word / English word + noon/midnight times.
for (const [t, want] of [
  ['halb neun abends', '20:30'], ['halb acht abends', '19:30'],
  ['viertel nach acht abends', '20:15'], ['viertel vor neun abends', '20:45'],
  ['8 Uhr 30', '08:30'], ['20 Uhr 30', '20:30'],
  ['acht Uhr dreißig abends', '20:30'], ['zwanzig Uhr dreißig', '20:30'],
  ['الساعة الثامنة والنصف مساء', '20:30'], ['ثمانية ونصف مساء', '20:30'],
  ['٩ إلا خمسة مساء', '20:55'], ['8 وخمسة مساء', '20:05'],
  ['8 وخمس دقايق مساء', '20:05'], ['9 إلا عشر دقايق مساء', '20:50'],
  ['8 وعشر دقايق مساء', '20:10'],
  ['quarter after eight pm', '20:15'], ['ten past eight pm', '20:10'],
  ['ten to nine pm', '20:50'], ['five to nine pm', '20:55'],
  ['eight thirty pm', '20:30'], ['eight pm', '20:00'],
  ['12 noon', '12:00'], ['12:00 noon', '12:00'], ['12 midnight', '00:00'],
  ['12:00 midnight', '00:00'], ['الساعة ١٢ الضهر', '12:00'], ['١٢ منتصف الليل', '00:00'],
] as const) eq(normalizeTime(t), want, `time ${t}`);
eq(parseTime('12:00 noon'), 720, 'parseTime noon');
eq(parseTime('12:00 midnight'), 0, 'parseTime midnight');

// --- 5. Frequencies: commitment + advance + catch-up agree.
eq(monthlyCommitmentForInstallment('alle zwei Monate', 100), 50, 'commitment alle zwei Monate');
eq(monthlyCommitmentForInstallment('semi-monthly', 100), 200, 'commitment semi-monthly');
eq(monthlyCommitmentForInstallment('once a year', 1200), 100, 'commitment once a year');
eq(monthlyCommitmentForInstallment('einmal pro Jahr', 1200), 100, 'commitment einmal pro Jahr');
eq(monthlyCommitmentForInstallment('4 times a month', 100), 400, 'commitment 4 times a month');
eq(monthlyCommitmentForInstallment('أربع مرات في الشهر', 100), 400, 'commitment أربع مرات في الشهر');
eq(advanceDueDateByFrequency('2026-01-15', 'alle zwei Monate'), '2026-03-15', 'advance alle zwei Monate');
eq(advanceDueDateByFrequency('2026-01-15', 'semi-monthly'), '2026-01-30', 'advance semi-monthly');
eq(advanceDueDateByFrequency('2026-01-15', 'once a year'), '2027-01-15', 'advance once a year');
eq(advanceDueDateByFrequency('2026-01-15', 'einmal pro Jahr'), '2027-01-15', 'advance einmal pro Jahr');
eq(advanceDueDateByFrequency('2026-01-15', '4 times a month'), '2026-01-22', 'advance 4 times a month');
eq(advanceDueDateByFrequency('2026-01-15', 'أربع مرات في الشهر'), '2026-01-22', 'advance أربع مرات في الشهر');
eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', 'alle zwei Monate' as any, 100).nextDueDate, '2026-03-15', 'catchUp alle zwei Monate');
eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', 'semi-monthly' as any, 100).nextDueDate, '2026-01-30', 'catchUp semi-monthly');
eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', 'once a year' as any, 1200).nextDueDate, '2027-01-15', 'catchUp once a year');
eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', '4 times a month' as any, 100).nextDueDate, '2026-01-22', 'catchUp 4 times a month');

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['interest', 'فوائد', 'dividend', 'pension', 'معاش'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['mortgage', 'بنزين', 'fuel', 'parking', 'صيانة', 'maintenance',
  'حضانة', 'childcare', 'فاتورة', 'bill', 'كهربا', 'مياه', 'غاز'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Homework partial / done / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['عمل نصها', 'teilweise erledigt', 'nearly done', 'mostly done', 'حل أغلبه']) {
  eq(cardHw(hw).homeworkPctLabel, '50%', `card hw ${hw} 50%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('جزئي'), true, `prev hw ${hw} partial`);
}
eq(cardHw('خلص الواجب').homeworkPctLabel, '100%', 'card hw خلص الواجب 100%');
eq(resolvePreviousHomeworkStatusText('خلص الواجب', 'ar').includes('تم الحل'), true, 'prev hw خلص الواجب done');
eq(cardHw('لم يحلها').homeworkPctLabel, '0%', 'card hw لم يحلها 0%');
eq(resolvePreviousHomeworkStatusText('لم يحلها', 'ar').includes('لم يتم'), true, 'prev hw لم يحلها not done');

// --- 8. AiImport German/word schedule times.
const imp = (sched: string) => parseAiImportText(
  `[GROUP]\nname=G\ngrade=Grade 5\ntype=online\nlesson_price=100\npayment_type=every_4_lessons\npayment_amount=400\nzoom_link=https://zoom.us/j/123\n\n[SCHEDULE]\n${sched}\n\n[STUDENTS]\nA B|A B|01001234567|`);
for (const [sched, want] of [['Thursday|halb neun abends', '20:30'], ['Thursday|20 Uhr 30', '20:30'],
  ['Thursday|eight thirty pm', '20:30'], ['Thursday|٩ إلا خمسة مساء', '20:55']] as const) {
  const r = imp(sched);
  eq(r.isValid, true, `import sched ${sched} valid (${r.errors.join(';')})`);
  eq(r.groups[0]?.group?.dayTimes?.Do, want, `import sched ${sched} ${want}`);
}

console.log(`review23Round44LessonsMoney: ${n} assertions passed`);
