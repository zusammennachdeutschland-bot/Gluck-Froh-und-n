/** Review23 round46 LESSONS/MONEY.
 * Fresh beyond R45: تم دفع المبلغ/überwiesen/Zahlung erhalten
 * re-billed, المبلغ لم يصل/Rechnung offen read unknown, جزء اتدفع
 * not partial, kostenfrei/ohne Gebühr not exempt, تم إلغاء الحصة/
 * Stunde fällt aus not cancelled, الحصة تمت/Stunde beendet not
 * completed, الحصة القادمة/nächste Stunde not scheduled, حضر في
 * الوقت/war da not present, جاء متأخر not late, ما حضرش الحصة/
 * fehlte not absent, عن طريق الإنترنت/online lesson not online,
 * face to face lesson/حضور في المدرسة not offline, underscore/
 * space numeric + Roman-month (21/XII/2026) + Arabic من month-name
 * dates unparseable in labels (+normalize), Arabic compound-minute
 * (ثمانية وخمسة وعشرين/تسعة إلا خمسة وعشرين) + English minutes-past/
 * to + sharp/punkt/genau/بالضبط + digit-Uhr-evening times read as
 * no time, word-number frequencies (every ten days/alle fünf
 * Wochen/once every three months/four times a week/alle sechs
 * Monate) advancing monthly, finance categories (freelance income/
 * بيع/bus fare/حلاقة/gym/petrol/school fees/water bill…) signing 0,
 * will-send-the-number/DM-me/message-me payment placeholders
 * reaching parents, عملت أغلبه/خلصت نصه/solved half partial,
 * حلتها كلها/كملته done, لسه ما عملتهاش/ما بدأتش homework blank
 * on card + previous text, AiImport compound/sharp/minutes-past
 * schedule times rejected.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round46LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { resolveReportGroupPayTargets } from '../components/ReportsView';
import { searchPaymentIsPaid, searchGroupIsOnline } from '../components/GlobalSearchModal';
import { normalizeTime, resolveStudentReportAttendance, resolvePreviousHomeworkStatusText, isEffectivelyOnlineLesson, isEffectivelyOfflineLesson } from '../utils/lessonUtils';
import { normalizeRecordedToken, extractLessonLabelIsoDate } from '../utils/paymentUtils';
import { getSignedTransactionAmount, monthlyCommitmentForInstallment } from '../services/financeService';
import { advanceDueDateByFrequency, normalizeDateToISO } from '../utils/timeUtils';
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

// --- 1. Paid-in-full / not-received / partial / exempt phrases.
for (const s of ['تم دفع المبلغ', 'دفع المبلغ كامل', 'paid the amount', 'payment done',
  'تم تحويل الفلوس', 'وصل التحويل', 'überwiesen', 'Zahlung erhalten']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
for (const s of ['المبلغ لم يصل', 'لسه ما وصلش', 'not received yet', 'Zahlung ausstehend', 'Rechnung offen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع جزء من الفلوس', 'جزء اتدفع', 'half payment', 'Teilbetrag bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);
for (const s of ['من غير ما يدفع', 'kostenfrei', 'ohne Gebühr', 'fee-free']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} exempt`);
}

// --- 2. Cancelled / completed / scheduled / attendance / platform.
for (const s of ['تم إلغاء الحصة', 'lesson was cancelled', 'Stunde fällt aus']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['الحصة تمت', 'lesson over', 'Stunde beendet']) eq(normalizeRecordedToken(s), 'completed', `token ${s} completed`);
for (const s of ['الحصة القادمة', 'upcoming lesson', 'nächste Stunde']) eq(normalizeRecordedToken(s), 'scheduled', `token ${s} scheduled`);
for (const a of ['حضر في الوقت', 'was there', 'war da']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['جاء متأخر', 'verspätet gekommen']) {
  eq(normalizeRecordedToken(a), 'late', `token ${a} late`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'late', `att ${a} late`);
}
for (const a of ['ما حضرش الحصة', 'did not attend', 'nicht da', 'fehlte']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const t of ['عن طريق الإنترنت', 'via internet', 'online lesson', 'im Online-Unterricht']) {
  eq(normalizeRecordedToken(t), 'online', `token ${t} online`);
  eq(isEffectivelyOnlineLesson({ type: t }, null), true, `online ${t}`);
  eq(searchGroupIsOnline({ type: t }), true, `search group ${t} online`);
}
for (const t of ['face to face lesson', 'حضور في المدرسة']) {
  eq(normalizeRecordedToken(t), 'offline', `token ${t} offline`);
  eq(isEffectivelyOfflineLesson({ type: t }, null), true, `offline ${t}`);
  eq(searchGroupIsOnline({ type: t }), false, `search group ${t} not online`);
}

// --- 3. Underscore/space numeric, Roman-month, Arabic من dates (+ labels).
for (const d of ['21_12_2026', '21 12 2026', '2026_12_21', '2026 12 21',
  '21/XII/2026', 'XII/21/2026', '21. XII. 2026', '2026/XII/21',
  '٢١ من ديسمبر ٢٠٢٦', '21 من ديسمبر 2026']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}

// --- 4. Arabic compound-minute / minutes-past / sharp times.
for (const [t, want] of [
  ['ثمانية وخمسة وعشرين مساء', '20:25'], ['تسعة إلا خمسة وعشرين مساء', '20:35'],
  ['ثمانية وخمسة وتلاتين مساء', '20:35'], ['تسعة إلا عشرة دقايق مساء', '20:50'],
  ['ثمانية وعشرين دقيقة مساء', '20:20'], ['8 وخمسة وعشرين مساء', '20:25'],
  ['twenty five minutes past eight pm', '20:25'], ['fifteen minutes to nine pm', '20:45'],
  ['ten minutes past eight pm', '20:10'], ['fifteen past eight pm', '20:15'],
  ['8 pm sharp', '20:00'], ['eight sharp pm', '20:00'],
  ['punkt acht abends', '20:00'], ['genau acht abends', '20:00'],
  ['ثمانية بالضبط مساء', '20:00'], ['8:15 Uhr abends', '20:15'],
] as const) eq(normalizeTime(t), want, `time ${t}`);

// --- 5. Word-number frequencies: commitment + advance + catch-up agree.
for (const [f, commit, next] of [
  ['every ten days', 300, '2026-01-25'], ['alle zehn Tage', 300, '2026-01-25'],
  ['كل عشرة أيام', 300, '2026-01-25'],
  ['alle fünf Wochen', 80, '2026-02-19'],
  ['once every three months', 33.33, '2026-04-15'], ['كل ثلاثة شهور', 33.33, '2026-04-15'],
  ['four times a week', 1600, '2026-01-17'], ['أربع مرات أسبوعيا', 1600, '2026-01-17'],
  ['viermal pro Woche', 1600, '2026-01-17'],
  ['every eighteen months', 5.56, '2027-07-15'],
  ['alle sechs Monate', 16.67, '2026-07-15'],
] as const) {
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(advanceDueDateByFrequency('2026-01-15', f), next, `advance ${f}`);
  eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['freelance income', 'دخل إضافي', 'بيع', 'sales'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['bus fare', 'haircut', 'حلاقة', 'gym', 'جيم', 'petrol',
  'school fees', 'مصاريف المدرسة', 'water bill', 'فاتورة المياه', 'electricity'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Will-send-the-number / message-me placeholders never reach parents.
for (const ph of ['سأرسل الرقم', 'هبعتلك الرقم', 'رقمي هيوصلك', 'DM me',
  'ابعت رسالة', 'send me a message', 'schreib mir', 'frag mich']) {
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
for (const hw of ['عملت أغلبه', 'خلصت نصه', 'solved half', 'finished half', 'بدأت وحليت نصه']) {
  eq(cardHw(hw).homeworkPctLabel, '50%', `card hw ${hw} 50%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('جزئي'), true, `prev hw ${hw} partial`);
}
for (const hw of ['حلتها كلها', 'عملته كله', 'كملته']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['لسه ما عملتهاش', 'ما بدأتش', 'لم أبدأ']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. AiImport compound/sharp/minutes-past schedule times.
const imp = (sched: string) => parseAiImportText(
  `[GROUP]\nname=G\ngrade=Grade 5\ntype=online\nlesson_price=100\npayment_type=every_4_lessons\npayment_amount=400\nzoom_link=https://zoom.us/j/123\n\n[SCHEDULE]\n${sched}\n\n[STUDENTS]\nA B|A B|01001234567|`);
for (const [sched, want] of [['Thursday|ثمانية وخمسة وعشرين مساء', '20:25'],
  ['Thursday|8 pm sharp', '20:00'], ['Thursday|punkt acht abends', '20:00'],
  ['Thursday|twenty five minutes past eight pm', '20:25'],
  ['Thursday|8:15 Uhr abends', '20:15']] as const) {
  const r = imp(sched);
  eq(r.isValid, true, `import sched ${sched} valid (${r.errors.join(';')})`);
  eq(r.groups[0]?.group?.dayTimes?.Do, want, `import sched ${sched} ${want}`);
}

console.log(`review23Round46LessonsMoney: ${n} assertions passed`);
