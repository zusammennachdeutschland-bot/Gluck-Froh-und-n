/** Review23 round47 LESSONS/MONEY.
 * Fresh beyond R46: سدد المبلغ بالكامل/خلص الحساب/alles bezahlt/
 * Betrag beglichen/الفلوس وصلت re-billed, لسه عليه فلوس/في ذمته/
 * Betrag offen/الفلوس ما وصلتش read unknown, سدد نصف المبلغ/
 * paid partly not partial, دفع العربون not advance, مجاني تماما/
 * completely free not exempt, lesson cancelled today/Stunde
 * abgesagt not cancelled, اتأجلت الحصة/lesson postponed not
 * scheduled, Stunde vorbei not completed, حصة مجدولة/lesson
 * booked/gebucht not scheduled, present today/تأخر عن الحصة/
 * zu spät/غاب عن الحصة/مش موجود attendance unknown, remote
 * lesson/virtuell/على زوم not online, US-swap (12/21/2026,
 * 12/21/26, 12.21.2026) + compact 20261221 + pipe/comma numeric
 * dates unparseable in labels (+normalize), الصبح/in the
 * morning/in the afternoon + bare noon/midnight/منتصف الليل +
 * 12 بالليل (read 12:00 noon!) + zwölf Uhr mittags/mitternachts
 * times read as no time / wrong half-day, semiannually/annually/
 * twice yearly/ثلاث مرات شهريا/dreimal im Monat frequencies
 * advancing monthly, finance categories (rent income/إيجار وارد/
 * refund received/transport/uber/medicine/دواء/طبيب/clothes/
 * shoes/حذاء/فاتورة النت/phone bill/stationery/zakat/سداد قرض/
 * tuition…) signing 0, call-me/كلمني/اتصل بيا/ruf mich an/
 * هقولك الرقم/TBA payment placeholders reaching parents,
 * خلصت الواجب كله/حليت كل الأسئلة/alles erledigt done blank,
 * عملت معظمه/most of it done/fast fertig/لسه شغال عليه partial
 * blank, ما عملتش الواجب/نسيت الواجب/forgot homework/vergessen
 * not-done blank on card + previous text, AiImport الصبح/
 * in-the-morning/noon/midnight/12 بالليل schedule times rejected
 * or read as noon.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round47LessonsMoney20261221.test.ts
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

// --- 1. Paid-in-full / still-owing / partial / advance / exempt phrases.
for (const s of ['سدد المبلغ بالكامل', 'خلص الحساب', 'حسابه خالص', 'paid the full amount',
  'fully paid up', 'alles bezahlt', 'Betrag beglichen', 'الفلوس وصلت',
  'استلمت الفلوس', 'سدد اللي عليه', 'دفع اللي عليه كله', 'ما عليهوش حاجة',
  'رصيده صفر', 'تمت المحاسبة']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
for (const s of ['لسه عليه فلوس', 'لسه مديون', 'في ذمته', 'outstanding amount',
  'Betrag offen', 'لم يسدد بعد', 'ما دفعش لسه', 'الفلوس ما وصلتش',
  'التحويل ما وصلش', 'waiting for payment', 'في انتظار التحويل']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['سدد نصف المبلغ', 'paid half the amount', 'paid partly', 'جزء من المبلغ اتدفع'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);
for (const s of ['دفع العربون', 'deposit paid', 'Anzahlung geleistet'])
  eq(normalizeRecordedToken(s), 'advance_payment', `token ${s} advance`);
for (const s of ['مجاني تماما', 'completely free']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} exempt`);
}

// --- 2. Cancelled / postponed / completed / scheduled / attendance / platform.
for (const s of ['lesson cancelled today', 'Stunde abgesagt']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['اتأجلت الحصة', 'تأجيل الحصة', 'lesson postponed', 'الحصة اتأجلت لبكرة'])
  eq(normalizeRecordedToken(s), 'scheduled', `token ${s} scheduled (postponed)`);
eq(normalizeRecordedToken('Stunde vorbei'), 'completed', 'token Stunde vorbei completed');
for (const s of ['حصة مجدولة', 'معاد الحصة الجاية', 'lesson booked', 'terminiert', 'gebucht', 'حصة محجوزة'])
  eq(normalizeRecordedToken(s), 'scheduled', `token ${s} scheduled`);
eq(normalizeRecordedToken('present today'), 'present', 'token present today present');
eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: 'present today' } } }), {}, null, true), 'present', 'att present today present');
for (const a of ['تأخر عن الحصة', 'zu spät']) {
  eq(normalizeRecordedToken(a), 'late', `token ${a} late`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'late', `att ${a} late`);
}
for (const a of ['غاب عن الحصة', 'absent today', 'مش موجود']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const t of ['remote lesson', 'virtuell', 'على زوم']) {
  eq(normalizeRecordedToken(t), 'online', `token ${t} online`);
  eq(isEffectivelyOnlineLesson({ type: t }, null), true, `online ${t}`);
  eq(searchGroupIsOnline({ type: t }), true, `search group ${t} online`);
}
eq(isEffectivelyOfflineLesson({ type: 'remote lesson' }, null), false, 'remote lesson not offline');

// --- 3. US-swap / compact / pipe / comma numeric dates (+ labels).
for (const d of ['12/21/2026', '12/21/26', '12.21.2026', '20261221',
  '21|12|2026', '21,12,2026', '2026|12|21']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
// Ambiguous / invalid stay honest: 21/21 never swaps into a date.
eq(normalizeDateToISO('21/21/2026'), '', 'date 21/21/2026 invalid');
eq(normalizeDateToISO('20261321'), '', 'date 20261321 invalid month');

// --- 4. الصبح / in-the-morning / bare noon-midnight / 12 بالليل times.
for (const [t, want] of [
  ['تسعة الصبح', '09:00'], ['9 الصبح', '09:00'], ['تسعة ونص الصبح', '09:30'],
  ['nine in the morning', '09:00'], ['9 in the morning', '09:00'],
  ['three in the afternoon', '15:00'], ['3 in the afternoon', '15:00'],
  ['noon', '12:00'], ['midday', '12:00'], ['الضهر', '12:00'],
  ['midnight', '00:00'], ['منتصف الليل', '00:00'],
  ['12 بالليل', '00:00'], ['12 at night', '00:00'], ['اتناشر بالليل', '00:00'],
  ['zwölf Uhr mittags', '12:00'], ['zwölf Uhr mitternachts', '00:00'],
] as const) eq(normalizeTime(t), want, `time ${t}`);

// --- 5. Semiannual / annual / three-times-monthly frequencies agree.
for (const [f, commit, next] of [
  ['semiannually', 16.67, '2026-07-15'], ['twice yearly', 16.67, '2026-07-15'],
  ['annually', 8.33, '2027-01-15'],
  ['ثلاث مرات شهريا', 300, '2026-01-25'], ['ثلاث مرات في الشهر', 300, '2026-01-25'],
  ['dreimal im Monat', 300, '2026-01-25'],
] as const) {
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(advanceDueDateByFrequency('2026-01-15', f), next, `advance ${f}`);
  eq(computeRecurringCatchUp('2026-01-15', '2026-01-16', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['rent income', 'إيجار وارد', 'refund received', 'هدية واردة'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['transport', 'uber', 'أوبر', 'medicine', 'دواء', 'طبيب',
  'clothes', 'shoes', 'حذاء', 'فاتورة النت', 'phone bill', 'فاتورة الموبايل',
  'stationery', 'أدوات مكتبية', 'zakat', 'سداد قرض', 'tuition', 'مصروفات دراسية'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Call-me / will-tell-you-the-number placeholders never reach parents.
for (const ph of ['كلمني', 'اتصل بيا', 'call me', 'ring me', 'ruf mich an',
  'frag nach', 'الرقم عندي', 'هقولك الرقم', 'سأخبرك بالرقم', 'TBA', 'مش دلوقتي']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}

// --- 8. Homework done / partial / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['خلصت الواجب كله', 'حليت كل الأسئلة', 'finished all homework',
  'done everything', 'alles erledigt', 'Hausaufgaben gemacht']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['عملت معظمه', 'أغلب الواجب اتعمل', 'most of it done',
  'fast fertig', 'لسه شغال عليه', 'بدأت بس ما خلصتش',
  'started but not finished', 'angefangen']) {
  eq(cardHw(hw).homeworkPctLabel, '50%', `card hw ${hw} 50%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('جزئي'), true, `prev hw ${hw} partial`);
}
for (const hw of ['ما عملتش الواجب', 'نسيت الواجب', 'forgot homework', 'vergessen']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. AiImport الصبح / in-the-morning / noon / midnight schedule times.
const imp = (sched: string) => parseAiImportText(
  `[GROUP]\nname=G\ngrade=Grade 5\ntype=online\nlesson_price=100\npayment_type=every_4_lessons\npayment_amount=400\nzoom_link=https://zoom.us/j/123\n\n[SCHEDULE]\n${sched}\n\n[STUDENTS]\nA B|A B|01001234567|`);
for (const [sched, want] of [['Thursday|تسعة الصبح', '09:00'],
  ['Thursday|9 الصبح', '09:00'], ['Thursday|nine in the morning', '09:00'],
  ['Thursday|noon', '12:00'], ['Thursday|midnight', '00:00'],
  ['Thursday|12 بالليل', '00:00']] as const) {
  const r = imp(sched);
  eq(r.isValid, true, `import sched ${sched} valid (${r.errors.join(';')})`);
  eq(r.groups[0]?.group?.dayTimes?.Do, want, `import sched ${sched} ${want}`);
}

console.log(`review23Round47LessonsMoney: ${n} assertions passed`);
