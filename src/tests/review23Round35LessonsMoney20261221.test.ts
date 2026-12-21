/** Review23 round35 LESSONS/MONEY.
 * Fresh: component normTok* helpers only trim/lowercase — Arabic/
 * synonym stored tokens (ملغاة/مكتملة/مجدولة/جارية/مدفوع/معلق/جزئي/
 * معفي/إعفاء/حاضر/غائب/متأخر/أونلاين/حضوري, canceled) missed every
 * compare in Reports/SessionHistory/GroupAnalytics/Timeline/Search/
 * GroupProfile/Schedule-ICS/Desktop, so cancelled lessons billed and
 * exported, absent read present, paid re-billed, exempted counted as
 * cash. Plus archived lessons/payments found/counted/alerted
 * (isDeletedRecord only), padded duplicate ids, padded payment-map
 * keys, future-stamp ICS SEQUENCE poison.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round35LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveReportGroupPayTargets, reportCollectedAmount } from '../components/ReportsView';
import { resolveHistoryAttendance } from '../components/SessionHistoryView';
import { computeGroupAnalyticsStats } from '../components/GroupAnalyticsModal';
import { summarizeTimelineLessons, summarizeQuickCompletePayments } from '../components/TodaysProgressTimeline';
import { searchPaymentIsPaid, searchGroupIsOnline, selectGlobalSearchMatches } from '../components/GlobalSearchModal';
import { selectGroupProfileLessons, selectGroupUpcomingLessons, isGroupProfileOnline } from '../components/GroupProfileModal';
import { buildTutoringLessonIcsEvent, mergeExportLessons } from '../components/ScheduleView';
import { findUrgentUpcomingLesson } from '../components/desktop/DesktopTopBar';
import { computeCascadeDeleteCounts } from '../components/CascadeDeleteGroupModal';
import { countScheduleBadgeLessons } from '../components/desktop/DesktopSidebar';
import { resolveAddLessonAmountDue } from '../components/AddLessonModal';
import { resolveQuickLessonPayment } from '../components/AddQuickLessonModal';
import { resolveAbsentSafeStudentPayment } from '../components/LessonControlModal';
import { computeStudentListStats } from '../components/StudentsView';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// --- 1. Reports pay targets: ملغاة/معفي bill nobody; مدفوع entry not
// re-billed; جزئي tops up remainder only; غائب not billed; padded
// duplicate student billed once; padded payment-map key honoured.
const lesson = (over: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed', ...over });
const stu = (id: string) => ({ id, groupId: 'g1' });
deep(resolveReportGroupPayTargets(lesson({ status: 'ملغاة' }) as any, [stu('s1')] as any, 400, null, '2026-12-21'), [], 'reports ملغاة bills nobody');
deep(resolveReportGroupPayTargets(lesson({ paymentStatus: 'معفي' }) as any, [stu('s1')] as any, 400, null, '2026-12-21'), [], 'reports معفي lesson bills nobody');
deep(resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: 'مدفوع', amountPaid: 400 } } }) as any, [stu('s1')] as any, 400, null, '2026-12-21'), [], 'reports مدفوع entry not re-billed');
deep(resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: 'معفي' } } }) as any, [stu('s1')] as any, 400, null, '2026-12-21'), [], 'reports معفي entry not billed');
deep(resolveReportGroupPayTargets(lesson({ report: { studentAttendance: { s1: 'غائب' } } }) as any, [stu('s1')] as any, 400, null, '2026-12-21'), [], 'reports غائب not billed');
const partial = resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: 'جزئي', amountDue: 400, amountPaid: 150 } } }) as any, [stu('s1')] as any, 400, null, '2026-12-21');
eq(partial[0]?.remaining, 250, 'reports جزئي remainder only');
eq(resolveReportGroupPayTargets(lesson() as any, [stu(' s1 '), stu('s1')] as any, 400, null, '2026-12-21').length, 1, 'reports padded dup student once');
deep(resolveReportGroupPayTargets(lesson({ studentPayments: { ' s1 ': { status: 'paid', amountPaid: 400 } } }) as any, [stu('s1')] as any, 400, null, '2026-12-21'), [], 'reports padded payment key honoured');
// Collected: مدفوع legacy fallback real; معفي/إعفاء never cash.
eq(reportCollectedAmount({ status: 'مدفوع', amountDue: 400, discountAmount: 50 } as any), 350, 'collected مدفوع fallback');
eq(reportCollectedAmount({ status: 'معفي', amountPaid: 400 } as any), 0, 'collected معفي not cash');
eq(reportCollectedAmount({ status: 'pending', paymentType: 'إعفاء', amountPaid: 400 } as any), 0, 'collected إعفاء not cash');
eq(reportCollectedAmount({ status: 'معلق', amountPaid: true } as any), 0, 'collected boolean never 1 EGP');

// --- 2. Session history attendance: Arabic tokens canonical.
eq(resolveHistoryAttendance({ status: 'ملغاة' } as any), 'cancelled', 'history ملغاة');
eq(resolveHistoryAttendance({ status: 'مكتملة', report: { attendanceStatus: 'غائب' } } as any), 'absent', 'history غائب not present');
eq(resolveHistoryAttendance({ status: 'مكتملة', report: { attendanceStatus: 'حاضر' } } as any), 'present', 'history حاضر');
eq(resolveHistoryAttendance({ status: 'مكتملة', report: { attendanceStatus: 'متأخر' } } as any), 'late', 'history متأخر');
eq(resolveHistoryAttendance({ status: 'مكتملة' } as any), 'unrecorded', 'history مكتملة no report unrecorded');

// --- 3. Group analytics: مكتملة lessons + حاضر/متأخر/غائب attendance,
// معفي payment not revenue, أونلاين/حضوري mode counts.
const ga = computeGroupAnalyticsStats(
  [{ id: 's1', groupId: 'g1' }, { id: 's2', groupId: 'g2' }] as any,
  [{ id: 'g1', type: 'أونلاين' }, { id: 'g2', type: 'حضوري' }] as any,
  [{ id: 'l1', groupId: 'g1', status: 'مكتملة', report: { studentAttendance: { s1: 'حاضر' } } },
   { id: 'l2', groupId: 'g1', status: 'مكتملة', report: { studentAttendance: { s1: 'غائب' } } }] as any,
  [{ id: 'p1', studentId: 's1', status: 'مدفوع', amountPaid: 400 },
   { id: 'p2', studentId: 's1', status: 'معفي', amountPaid: 900 }] as any);
eq(ga.onlineCount, 1, 'analytics أونلاين counted');
eq(ga.offlineCount, 1, 'analytics حضوري counted');
const g1 = ga.groupStats.find((g: any) => g.group.id === 'g1');
eq(g1.attendanceRate, 50, 'analytics حاضر/غائب rate');
eq(g1.totalPaidAmount, 400, 'analytics معفي not revenue');

// --- 4. Timeline: مكتملة/ملغاة/جارية states; مدفوع quick-complete
// paid with real money; معفي entry does not block paid; all-معفي is
// never paid (0 never paid).
const tl = summarizeTimelineLessons([
  { id: 'a', status: 'مكتملة', time: '10:00' },
  { id: 'b', status: 'ملغاة', time: '11:00' },
  { id: 'c', status: 'جارية', time: '12:00' },
  { id: 'd', status: 'مجدولة', time: '23:00' },
] as any, 600);
eq(tl.completedCount, 1, 'timeline مكتملة');
eq(tl.cancelledCount, 1, 'timeline ملغاة');
eq(tl.activeCount, 1, 'timeline جارية');
deep(summarizeQuickCompletePayments({ s1: { status: 'مدفوع', amount: 400 } }), { paymentStatus: 'paid', amountPaid: 400 }, 'quick مدفوع paid');
deep(summarizeQuickCompletePayments({ s1: { status: 'مدفوع', amount: 400 }, s2: { status: 'معفي', amount: 0 } }), { paymentStatus: 'paid', amountPaid: 400 }, 'quick معفي does not block paid');
eq(summarizeQuickCompletePayments({ s1: { status: 'معفي', amount: 0 } }).paymentStatus, 'pending', 'quick all-معفي never paid');
eq(summarizeQuickCompletePayments({ s1: { status: 'مدفوع', amount: true } }).paymentStatus, 'pending', 'quick boolean money never paid');

// --- 5. Global search: مدفوع/أونلاين labels; archived lesson/payment
// not found; padded duplicate rows once.
eq(searchPaymentIsPaid({ status: 'مدفوع' }), true, 'search مدفوع paid');
eq(searchGroupIsOnline({ type: 'أونلاين' }), true, 'search أونلاين online');
const gs = selectGlobalSearchMatches({
  lessons: [
    { id: ' l1 ', title: 'Judy lesson', date: '2026-12-20' },
    { id: 'l1', title: 'Judy lesson', date: '2026-12-20' },
    { id: 'l2', title: 'Judy archived', date: '2026-12-20', archived: true },
    { id: 'l3', title: 'Judy deleted', date: '2026-12-20', deleted: 'نعم' },
  ],
  payments: [
    { id: 'p1', studentName: 'Judy', status: 'مدفوع' },
    { id: 'p2', studentName: 'Judy', archivedAt: '2026-12-01' },
  ],
} as any, 'Judy');
deep(gs.lessons.map((l: any) => String(l.id).trim()), ['l1'], 'search archived/deleted/padded-dup lessons');
deep(gs.payments.map((p: any) => p.id), ['p1'], 'search archived payment not found');

// --- 6. Group profile: ملغاة not listed, مجدولة upcoming, أونلاين.
deep(selectGroupProfileLessons([
  { id: 'l1', groupId: 'g1', status: 'مكتملة' },
  { id: 'l2', groupId: 'g1', status: 'ملغاة' },
] as any, 'g1').map((l: any) => l.id), ['l1'], 'profile ملغاة not listed');
deep(selectGroupUpcomingLessons([
  { id: 'l1', groupId: 'g1', status: 'مجدولة', date: '2026-12-22', time: '10:00' },
  { id: 'l2', groupId: 'g1', status: 'مكتملة', date: '2026-12-22', time: '10:00' },
] as any, 'g1').map((l: any) => l.id), ['l1'], 'profile مجدولة upcoming');
eq(isGroupProfileOnline({ type: 'أونلاين' }), true, 'profile أونلاين online');
eq(isGroupProfileOnline({ type: 'حضوري' }), false, 'profile حضوري offline');

// --- 7. Schedule ICS: ملغاة never exports; future updatedAt cannot
// poison SEQUENCE; padded id UID trimmed; merge drops ملغاة twin.
eq(buildTutoringLessonIcsEvent({ lesson: { id: 'l1', date: '2026-12-22', time: '10:00', status: 'ملغاة' } as any, groupName: 'G', grade: '5', location: '' }), null, 'ics ملغاة not exported');
const ics = buildTutoringLessonIcsEvent({ lesson: { id: ' l9 ', date: '2026-12-22', time: '10:00', status: 'مجدولة', updatedAt: Date.parse('2999-01-01T00:00:00Z') } as any, groupName: 'G', grade: '5', location: '' }) || [];
eq(ics.some((l) => l.startsWith('UID:lesson_l9@')), true, 'ics padded UID trimmed');
const seq = Number((ics.find((l) => l.startsWith('SEQUENCE:')) || 'SEQUENCE:99999999999').slice(9));
eq(seq <= Math.floor(Date.now() / 1000) + 60, true, 'ics future stamp SEQUENCE clamped');
deep(mergeExportLessons([{ id: 'l1', status: 'ملغاة' }] as any, [{ id: 'l1', status: 'scheduled' }, { id: 'l2', status: 'مجدولة' }] as any).map((l: any) => l.id), ['l2'], 'merge ملغاة twin suppresses projected');

// --- 8. Desktop urgent: ملغاة/مكتملة/archived never alert; real
// مجدولة alerts.
const urgent = findUrgentUpcomingLesson([
  { id: 'a', date: '2026-12-21', time: '10:10', status: 'ملغاة' },
  { id: 'b', date: '2026-12-21', time: '10:15', status: 'مكتملة' },
  { id: 'c', date: '2026-12-21', time: '10:20', status: 'scheduled', archived: true },
  { id: 'd', date: '2026-12-21', time: '10:25', status: 'مجدولة' },
] as any, '2026-12-21', 600);
eq(urgent?.id, 'd', 'urgent Arabic/archived skipped, مجدولة alerts');
// Sidebar badge source pin: no raw cancelled/date compare left.
eq(/l\.status !== 'cancelled'/.test(src('components/desktop/DesktopSidebar.tsx')), false, 'sidebar badge raw compare gone');

// --- 9. Cascade counts: padded ids/groupId once, archived
// lesson/payment not counted as wiped.
const cc = computeCascadeDeleteCounts(
  [{ id: ' s1 ', groupId: ' g1 ' }, { id: 's1', groupId: 'g1' }] as any,
  [{ id: ' l1 ', groupId: 'g1' }, { id: 'l1', groupId: 'g1' }, { id: 'l2', groupId: 'g1', archived: true }] as any,
  [{ id: 'p1', studentId: ' s1 ' }, { id: 'p2', studentId: 's1', archivedAt: '2026-12-01' }] as any,
  'g1');
deep(cc, { studentsCount: 1, lessonsCount: 1, paymentsCount: 1, attendanceCount: 0, homeworkCount: 0, examCount: 0 }, 'cascade padded/archived counts');

// --- 10. Sidebar badge + lesson modals + student stats Arabic tokens.
eq(countScheduleBadgeLessons([
  { id: ' l1 ', date: '21/12/2026', status: 'مجدولة' },
  { id: 'l1', date: '2026-12-21', status: 'scheduled' },
  { id: 'l2', date: '2026-12-21', status: 'ملغاة' },
  { id: 'l3', date: '2026-12-21', status: 'scheduled', archived: true },
] as any, '2026-12-21'), 1, 'sidebar badge Arabic/archived/dup/variant-date');
eq(resolveAddLessonAmountDue({ paymentCycle: 'بالحصة', pricePerSession: 250, monthlyPackagePrice: 1600, sessionCount: 4 }), 250, 'add-lesson بالحصة per-lesson price');
eq(resolveAddLessonAmountDue({ paymentCycle: 'باقة', monthlyPackagePrice: 1600, sessionCount: 4 }), 400, 'add-lesson باقة division');
deep(resolveQuickLessonPayment('مدفوع' as any, 400, 0), { amountPaid: 400, valid: true }, 'quick-lesson مدفوع collects due');
deep(resolveQuickLessonPayment('جزئي' as any, 400, 150), { amountPaid: 150, valid: true }, 'quick-lesson جزئي');
deep(resolveAbsentSafeStudentPayment('غائب' as any, { status: 'مدفوع' as any, amount: 400 }, true, 400), { status: 'pending', amount: 0 }, 'lesson-control غائب never funded paid');
deep(resolveAbsentSafeStudentPayment('حاضر' as any, { status: 'مدفوع' as any, amount: 400 }, false, 400), { status: 'paid', amount: 400 }, 'lesson-control مدفوع kept');
const stats35 = computeStudentListStats([{ id: 's1' }] as any, [
  { id: 'l1', studentId: 's1', status: 'مكتملة', report: { attendanceStatus: 'حاضر', homeworkStatus: 'done' } },
  { id: 'l2', studentId: 's1', status: 'مكتملة', report: { attendanceStatus: 'غائب' } },
] as any);
eq(stats35.get('s1')?.attendanceRate, 50, 'student stats حاضر/غائب مكتملة');
// Finance sweep pin: no bare trim/lower normTok left in lessons/money components.
eq(/const normTok[0-9]+ = \(v: unknown\): string => \(?typeof v === 'string' \? v\.trim\(\)\.toLowerCase\(\) : ''\)?;/.test(
  ['components/finance/FinanceDashboard.tsx', 'components/finance/FinanceStudentPayments.tsx', 'components/StudentProfileModal.tsx', 'utils/timelineCardUtils.ts'].map(src).join('\n')), false, 'finance/profile/timeline normTok Arabic-backed');

console.log(`review23Round35LessonsMoney: ${n} assertions passed`);
