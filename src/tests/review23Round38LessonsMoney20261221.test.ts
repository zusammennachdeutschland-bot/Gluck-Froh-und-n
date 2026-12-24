/** Review23 round38 LESSONS/MONEY.
 * Fresh: settled synonyms (مسددة/خالصة/settled re-billed, غير مسددة
 * read settled), free synonyms (مجاناً/مجاني/free billed as debt,
 * معفاة ة-form), excused absence (بعذر/معذور billed + unrecorded,
 * بدون عذر likewise), online type synonyms (مكالمة/فيديو/زوم/zoom
 * never online), ة-forms (حضورية/جزئية/مؤرشفة/محذوفة), remaining
 * raw maps: financeService had NO Arabic map (دخل read 0, أسبوعي
 * read monthly, مدفوع unsettled), tok34 services + timelineCardUtils
 * never got R37 tokens (مدفوعه cleanup/merge, ملغاه rank), and
 * reportCardShare raw hw نعم/لا + حضوري type read online.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round38LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveReportGroupPayTargets, reportCollectedAmount } from '../components/ReportsView';
import { searchPaymentIsPaid, searchGroupIsOnline } from '../components/GlobalSearchModal';
import { isEffectivelyOfflineLesson, isEffectivelyOnlineLesson, calculateOverallAttendance, resolveStudentReportAttendance } from '../utils/lessonUtils';
import { getSignedTransactionAmount, monthlyCommitmentForInstallment } from '../services/financeService';
import { isLessonFullySettled } from '../services/lessonCleanupService';
import { mergeLessonRecordMonotonically } from '../services/lessonPersistenceEngine';
import { buildLessonReportCardData } from '../utils/reportCardShare';
import { getPendingPastLessons, getLessonsForDate } from '../utils/dailyLessonUtils';
import { countScheduleBadgeLessons } from '../components/desktop/DesktopSidebar';
import { getBookedSlotsForDate } from '../utils/timeUtils';
import { deriveGroupLessonPaymentStatus, isAdvanceOrExemptionRecord } from '../context/AppContext';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const stu = (id: string) => ({ id, groupId: 'g1' } as any);
const lesson = (o: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed', ...o } as any);

// --- 1. Settled synonyms never re-billed; negated never settled.
for (const s of ['مسددة', 'مسدد', 'مسدده', 'المسددة', 'خالصة', 'خالص', 'خالصه', 'سدد', 'تم السداد', 'settled', 'cleared', 'paid in full'])
  deep(resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: s, amountPaid: 400 } } }), [stu('s1')], 400, null, '2026-12-21'), [], `payTargets ${s} settled`);
for (const s of ['غير مسددة', 'غير مسدد', 'مش مسدد', 'unsettled'])
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} not paid`);
eq(searchPaymentIsPaid({ status: 'مسددة' }), true, 'search مسددة paid');
eq(searchPaymentIsPaid({ status: 'خالصة' }), true, 'search خالصة paid');

// --- 2. Free/exempt synonyms never billed, never cash collected.
for (const s of ['مجاناً', 'مجانا', 'مجاني', 'مجانية', 'مجانيه', 'بدون مقابل', 'بلا مقابل', 'free', 'complimentary', 'معفاة']) {
  deep(resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: s, amountPaid: 0 } } }), [stu('s1')], 400, null, '2026-12-21'), [], `payTargets ${s} free`);
  eq(reportCollectedAmount({ status: s, amountPaid: 400 } as any), 0, `collected ${s} not cash`);
}

// --- 3. Excused/unexcused absence: absent, never billed.
for (const a of ['بعذر', 'معذور', 'معذورة', 'غياب بعذر', 'غائب بعذر', 'بدون عذر', 'غير معذور', 'excused', 'unexcused', 'اعتذر']) {
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a}`);
  deep(resolveReportGroupPayTargets(lesson({ report: { studentAttendance: { s1: a } } }), [stu('s1')], 400, null, '2026-12-21'), [], `${a} absent not billed`);
}
eq(calculateOverallAttendance([lesson({ report: { studentAttendance: { s1: 'معذور' } } })], [stu('s1')]).absentCount, 1, 'overall معذور absent');

// --- 4. Online type synonyms; ة-form offline/partial.
for (const t of ['مكالمة', 'مكالمه', 'فيديو', 'مكالمة فيديو', 'زوم', 'zoom', 'video', 'video call']) {
  eq(isEffectivelyOnlineLesson({ type: t }, null), true, `online ${t}`);
  eq(isEffectivelyOfflineLesson({ type: t }, null), false, `${t} not offline`);
}
eq(searchGroupIsOnline({ type: 'مكالمة' }), true, 'search group مكالمة online');
eq(isEffectivelyOfflineLesson({ type: 'حضورية' }, null), true, 'offline حضورية');
deep(resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: 'جزئية', amountPaid: 400 } } }), [stu('s1')], 400, null, '2026-12-21'), [], 'partial جزئية full paid no top-up');

// --- 5. financeService Arabic map: دخل/مصروف/تحويل signed, أسبوعي
// commitment, مسددة/مجاناً in its payment reads (source pin + behaviour).
eq(getSignedTransactionAmount({ type: 'دخل', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'finance دخل income');
eq(getSignedTransactionAmount({ type: 'إيراد', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'finance إيراد income');
eq(getSignedTransactionAmount({ type: 'مصروف', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'finance مصروف expense');
eq(getSignedTransactionAmount({ type: 'تحويل', amount: 100, accountId: 'a1', toAccountId: 'a2' } as any, 'a2'), 100, 'finance تحويل in');
eq(getSignedTransactionAmount({ type: 'دخل', amount: 100, accountId: 'a1' } as any, 'a1', 'ائتمان'), -100, 'finance ائتمان credit mirror');
eq(monthlyCommitmentForInstallment('أسبوعي', 100), 400, 'finance أسبوعي weekly');
eq(monthlyCommitmentForInstallment('سنوي', 1200), 100, 'finance سنوي yearly');
eq(monthlyCommitmentForInstallment('يومي', 10), 300, 'finance يومي daily');
eq(src('services/financeService.ts').includes('lookupFinanceRecordedToken'), true, 'financeService settled map (packed synonyms, bundle B)');

// --- 6. tok34 services + timeline missed R37 (and now R38) tokens.
eq(isLessonFullySettled({ id: 'l1', paymentStatus: 'مدفوعه', amountDue: 400, amountPaid: 400 } as any), true, 'cleanup مدفوعه settled');
eq(isLessonFullySettled({ id: 'l1', paymentStatus: 'مسددة', amountDue: 400, amountPaid: 400 } as any), true, 'cleanup مسددة settled');
eq(isLessonFullySettled({ id: 'l1', paymentStatus: 'مجاناً', amountDue: 400, amountPaid: 0 } as any), true, 'cleanup مجاناً settled');
eq(isLessonFullySettled({ id: 'l1', paymentStatus: 'غير مسددة', amountDue: 400, amountPaid: 0 } as any), false, 'cleanup غير مسددة blocks');
const merged: any = mergeLessonRecordMonotonically(
  { id: 'l1', status: 'ملغاه', updatedAt: 1000 } as any,
  { id: 'l1', status: 'مجدولة', updatedAt: 1000 } as any,
  'cloud_sync' as any,
);
eq(merged.status, 'ملغاه', 'merge ملغاه outranks scheduled on tie');
eq(src('utils/timelineCardUtils.ts').includes('lookupTimelineCardToken'), true, 'timeline settled map (packed synonyms, bundle D)');
eq(src('services/notificationService.ts').includes('lookupAr34RecordedToken'), true, 'notification ملغاه map (packed synonyms, bundle C)');
eq(src('services/widgetService.ts').includes('lookupWidgetToken'), true, 'widget ملغاه map (packed synonyms, bundle D)');

// --- 7. reportCardShare: hw نعم/لا counted, حضوري/مكالمة type.
const card = buildLessonReportCardData({
  lesson: lesson({ type: 'حضوري', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: 'نعم' } } }),
  group: { id: 'g1', name: 'G', type: 'حضوري' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
eq(card.isOnline, false, 'card حضوري offline');
eq(card.homeworkPctLabel.includes('100'), true, `card hw نعم 100% (${card.homeworkPctLabel})`);
const cardNo = buildLessonReportCardData({
  lesson: lesson({ type: 'حضورية', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: 'لا' } } }),
  group: { id: 'g1', name: 'G', type: 'حضورية' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
eq(cardNo.isOnline, false, 'card حضورية offline');
eq(cardNo.homeworkPctLabel.includes('0'), true, `card hw لا 0% (${cardNo.homeworkPctLabel})`);
const card2 = buildLessonReportCardData({
  lesson: lesson({ type: 'مكالمة', report: { studentAttendance: { s1: 'معذور' }, studentHomeworkDone: { s1: 'نعم' } } }),
  group: { id: 'g1', name: 'G', type: 'مكالمة' } as any,
  students: [stu('s1')], mode: 'group',
});
eq(card2.isOnline, true, 'card مكالمة online');
eq(card2.attendanceLabel, '0 / 1', 'card معذور not present');

// --- 8. Cancel/completed verb forms: إلغاء/ألغيت hidden, منجزة done.
for (const s of ['إلغاء', 'الغاء', 'ألغيت', 'الغيت']) {
  deep(getLessonsForDate('2026-12-20', [{ id: 'l1', groupId: 'g1', date: '2026-12-20', time: '10:00', status: s } as any], [{ id: 'g1', type: 'online', scheduleDays: ['Sunday'], scheduleTime: '10:00', schedules: [{ day: 'Sunday', time: '10:00' }] } as any]).map((l: any) => l.id), [], `daily ${s} hidden`);
  eq(countScheduleBadgeLessons([{ id: 'l1', date: '2026-12-20', status: s }], '2026-12-20'), 0, `badge ${s} hidden`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
eq(getBookedSlotsForDate('2026-12-20', [{ id: 'l1', groupId: 'g1', date: '2026-12-20', time: '10:00', durationMinutes: 60, status: 'إلغاء' } as any], [{ id: 'g1', type: 'online' } as any]).length, 0, 'booked إلغاء free');
eq(src('utils/missingStandingLessons.ts').includes("'ملغاه'"), true, 'missingStanding ملغاه handled slot');
for (const s of ['منجزة', 'منجزه', 'أنجزت', 'انجزت'])
  eq(getPendingPastLessons([{ id: 'l1', groupId: 'g1', date: '2026-12-19', time: '10:00', status: s } as any], '2026-12-20').length, 0, `pendingPast ${s} done`);

// --- 9. AppContext exported money helpers raw tokens: مسددة/مجاناً
// entries kept the group lesson partial/pending forever; إعفاء/مقدم
// records read as real billings (twin-record minting).
eq(deriveGroupLessonPaymentStatus({ s1: { status: 'مسددة' } as any, s2: { status: 'مجاناً' } as any }, ['s1', 's2']), 'paid', 'derive مسددة+مجاناً paid');
eq(deriveGroupLessonPaymentStatus({ s1: { status: 'خالصة' } as any, s2: { status: 'غير مسددة' } as any }, ['s1', 's2']), 'partial', 'derive خالصة partial');
eq(isAdvanceOrExemptionRecord({ paymentType: 'إعفاء' }), true, 'exemption إعفاء');
eq(isAdvanceOrExemptionRecord({ paymentType: 'مقدم' }), true, 'advance مقدم');
eq(isAdvanceOrExemptionRecord({ status: 'مجاناً' }), true, 'exemption مجاناً status');
eq(isAdvanceOrExemptionRecord({ status: 'مسددة' }), false, 'مسددة is a billing');

// --- 10. R38b verb/derived forms: دفعها/مدفوعاً settled, مستحقة/آجل
// owing, عربون/دفعة مقدمة advance, حضر/غاب/لم يحضر/تأخر attendance,
// اون لاين/إنترنت online, وجهاً لوجه offline, اكتملت/تم الإلغاء
// lesson states, قادمة/مقررة scheduled, نصف مدفوع partial.
for (const s of ['دفعها', 'دفعت', 'مدفوعاً', 'مدفوعا', 'سددت', 'paid up'])
  deep(resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: s, amountPaid: 400 } } }), [stu('s1')], 400, null, '2026-12-21'), [], `payTargets ${s} settled`);
for (const s of ['لم يتم الدفع', 'بانتظار الدفع', 'مستحقة', 'آجل'])
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
eq(isAdvanceOrExemptionRecord({ paymentType: 'عربون' }), true, 'advance عربون');
eq(isAdvanceOrExemptionRecord({ paymentType: 'دفعة مقدمة' }), true, 'advance دفعة مقدمة');
eq(deriveGroupLessonPaymentStatus({ s1: { status: 'دفعها' } as any, s2: { status: 'هدية' } as any }, ['s1', 's2']), 'partial', 'derive دفعها partial (هدية not settled)');
for (const [a, want] of [['حضر', 'present'], ['حضرت', 'present'], ['موجودة', 'present'], ['غاب', 'absent'], ['غابت', 'absent'], ['لم يحضر', 'absent'], ['غير حاضر', 'absent'], ['ما حضرش', 'absent'], ['no show', 'absent'], ['تأخر', 'late'], ['وصل متأخر', 'late']] as const)
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), want, `att ${a}`);
for (const t of ['اون لاين', 'أون لاين', 'إنترنت', 'بالزوم', 'google meet'])
  eq(isEffectivelyOnlineLesson({ type: t }, null), true, `online ${t}`);
for (const t of ['وجهاً لوجه', 'بالحضور', 'شخصياً'])
  eq(isEffectivelyOfflineLesson({ type: t }, null), true, `offline ${t}`);
eq(getPendingPastLessons([{ id: 'l1', groupId: 'g1', date: '2026-12-19', time: '10:00', status: 'اكتملت' } as any], '2026-12-20').length, 0, 'pendingPast اكتملت done');
deep(getLessonsForDate('2026-12-20', [{ id: 'l1', groupId: 'g1', date: '2026-12-20', time: '10:00', status: 'تم الإلغاء' } as any], [{ id: 'g1', type: 'online', scheduleDays: ['Sunday'], scheduleTime: '10:00', schedules: [{ day: 'Sunday', time: '10:00' }] } as any]).map((l: any) => l.id), [], 'daily تم الإلغاء hidden');
deep(resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: 'نصف مدفوع', amountPaid: 400 } } }), [stu('s1')], 400, null, '2026-12-21'), [], 'partial نصف مدفوع full paid no top-up');

// --- 11. Portal payment presentation raw snapshot status/amount:
// مسددة/مجاناً parents got amount + I-paid button; جزئية could go
// neutral; string amount '400' read fee-not-set.
const { resolvePortalPaymentPresentation } = await import('../shared/parentPortalPaymentPresentation');
for (const s of ['مسددة', 'خالصة', 'مجاناً', 'معفاة'])
  eq(resolvePortalPaymentPresentation({ status: s, amountDue: 400, cycle: { current: 2, total: 4 } }).showAmountDue, false, `portal ${s} settled`);
eq(resolvePortalPaymentPresentation({ status: 'جزئية', amountDue: 200, cycle: { current: 2, total: 4 } }).showAmountDue, true, 'portal جزئية remaining shown');
eq(resolvePortalPaymentPresentation({ status: 'pending', amountDue: '400' as any, cycle: null }).showAmountDue, true, 'portal string amount due');
eq(resolvePortalPaymentPresentation({ status: 'غير مسددة', amountDue: 400, cycle: null }).showAmountDue, true, 'portal غير مسددة owing');

// --- 12. Reminder hook + desktop urgent raw reads (source pins:
// hook is not unit-importable without React/App context).
eq(src('hooks/useLessonReminders.ts').includes('مجدولة'), true, 'reminders مجدولة scheduled');
eq(src('hooks/useLessonReminders.ts').includes('مكالمة'), true, 'reminders مكالمة online label');
eq(src('components/desktop/DesktopTopBar.tsx').includes('تم الإلغاء'), true, 'topbar تم الإلغاء hidden');
eq(src('components/desktop/DesktopTopBar.tsx').includes('اكتملت'), true, 'topbar اكتملت hidden');

console.log(`review23Round38LessonsMoney: ${n} assertions passed`);
