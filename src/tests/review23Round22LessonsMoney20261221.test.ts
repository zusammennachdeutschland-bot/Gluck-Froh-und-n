/** Review23 round22 LESSONS/MONEY.
 * Fresh surfaces: home Monthly/Weekly overview widgets, LessonControl
 * payment recording, AddLesson/AddQuick lesson creation, GroupAnalytics,
 * monthly calendar export, finance category manager, group form seeding.
 * Variant stored tokens must equal canonical; boolean/missing money is
 * 0, never paid/notice; exempted is never uncollected debt; archived =
 * doesn't exist; duplicate sync rows count once.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round22LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeOverviewPaymentTotals, resolveIncomeGoal } from '../utils/dashboardStatsUtils';
import {
  resolveAbsentSafeStudentPayment, detectPreviousHomework, hasReportDraftContent,
} from '../components/LessonControlModal';
import { resolveQuickLessonPayment } from '../components/AddQuickLessonModal';
import { resolveAddLessonAmountDue } from '../components/AddLessonModal';
import { computeGroupAnalyticsStats } from '../components/GroupAnalyticsModal';
import { resolveExportLessonPrice } from '../components/ExportMonthlyCalendarModal';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const ok = (a: any, m: string) => { assert.ok(a, m); n++; };

// 1. Home overview widgets: variant paid collected, exempted never
// uncollected, boolean money 0, grouped-string money reads, duplicate
// payment row once, deleted-flag variants, goal boolean is no goal.
const inDec = (iso: string) => iso.startsWith('2026-12');
deep(computeOverviewPaymentTotals([
  { id: 'p1', status: ' Paid ', amountPaid: '1,000', paidDate: '2026-12-05' },
  { id: 'p1', status: 'paid', amountPaid: 1000, paidDate: '2026-12-05' },
  { id: 'p2', status: 'paid', amountPaid: true, paidDate: '2026-12-06' },
  { id: 'p3', status: ' Exempted ', amountDue: 800, dueDate: '2026-12-07' },
  { id: 'p4', status: 'pending', paymentType: ' Exemption ', amountDue: 800, dueDate: '2026-12-07' },
  { id: 'p5', status: ' Due ', amountDue: '400', dueDate: '07.12.2026' },
  { id: 'p6', status: 'pending', amountDue: true, dueDate: '2026-12-08' },
  { id: 'p7', status: 'paid', amountPaid: 500, paidDate: '2026-12-09', deleted: 'true' },
  { id: 'p8', status: 'paid', amountPaid: 250, paidDate: '2026-12-09', deleted: 'false' },
  { id: 'p9', status: 'mystery', amountDue: 999, dueDate: '2026-12-10' },
  { id: 'p10', status: 'paid', amountPaid: 700, paidDate: '2026-11-30' },
] as any, inDec), { collected: 1250, uncollected: 400 }, 'overview: variant/exempted/boolean/dedupe/deleted/unknown');
eq(resolveIncomeGoal(true as any), 0, 'goal: boolean goal is no goal, not 1 EGP target');
eq(resolveIncomeGoal('5,000' as any), 5000, 'goal: grouped string goal reads');
eq(resolveIncomeGoal(-100 as any), 0, 'goal: negative goal is no goal');

// 2. LessonControl payment recording: absent variant never paid,
// variant paid/partial entries canonical, boolean fee/amount is 0.
deep(resolveAbsentSafeStudentPayment(' Absent ' as any, { status: 'paid', amount: 400 } as any, false, 400),
  { status: 'pending', amount: 0 }, 'absent variant: never paid');
deep(resolveAbsentSafeStudentPayment('present', { status: ' Paid ', amount: '400' } as any, false, 400),
  { status: 'paid', amount: 400 }, 'paid variant + string amount canonical');
deep(resolveAbsentSafeStudentPayment('present', { status: 'paid', amount: true } as any, false, true as any),
  { status: 'pending', amount: 0 }, 'boolean amount+fee: paid-on-nothing returns pending');
deep(resolveAbsentSafeStudentPayment('present', undefined, true, true as any),
  { status: 'pending', amount: 0 }, 'offline default: boolean fee is no price, never paid');
deep(resolveAbsentSafeStudentPayment('present', { status: ' Partial ', amount: '150' } as any, false, 400),
  { status: 'partial', amount: 150 }, 'partial variant keeps collected amount');
deep(resolveAbsentSafeStudentPayment('present', { status: ' Exempted ', amount: 0 } as any, false, 0),
  { status: 'exempted', amount: 0 }, 'exempted variant stays exempted at 0');
eq(detectPreviousHomework([
  { id: 'a', groupId: 'g', date: '2026-12-15', time: '17:00', status: ' Cancelled ', report: { arabicHomeworkRequired: 'HW-C' } },
  { id: 'b', groupId: 'g', date: '2026-12-08', time: '17:00', status: 'completed', deleted: 'true', report: { arabicHomeworkRequired: 'HW-D' } },
  { id: 'c', groupId: 'g', date: '2026-12-01', time: '17:00', status: 'completed', report: { arabicHomeworkRequired: 'HW-R' } },
] as any, { id: 'cur', groupId: 'g', date: '2026-12-22', time: '17:00' } as any),
  'HW-R', 'previous homework: cancelled/deleted variants skipped');
eq(hasReportDraftContent({ attendance: ' Present ' as any, homeworkStatus: ' Assigned ' as any }),
  false, 'draft: variant defaults are not content');
eq(hasReportDraftContent({ attendance: ' Absent ' as any }), true, 'draft: absent variant is content');
eq(hasReportDraftContent({ quizScore: true as any }), false, 'draft: boolean score is not content');

// 3. Quick lesson payment: variant status, boolean/string money.
deep(resolveQuickLessonPayment(' Paid ' as any, 400, 0), { amountPaid: 400, valid: true }, 'quick: paid variant collects due');
deep(resolveQuickLessonPayment('paid', true as any, 0), { amountPaid: 0, valid: true }, 'quick: boolean due is 0, not 1 EGP');
deep(resolveQuickLessonPayment(' Partial ' as any, '1,000' as any, '250' as any),
  { amountPaid: 250, valid: true }, 'quick: partial variant + grouped strings');
deep(resolveQuickLessonPayment('partial', 400, true as any), { amountPaid: 0, valid: false }, 'quick: boolean partial amount invalid');
deep(resolveQuickLessonPayment(' Pending ' as any, 400, 400), { amountPaid: 0, valid: true }, 'quick: pending variant collects nothing');

// 4. AddLesson amount due: variant cycle/model, boolean/string price,
// boolean/string session count (never full package per lesson).
eq(resolveAddLessonAmountDue({ paymentCycle: ' Per_Lesson ', pricePerSession: '400' } as any), 400, 'add lesson: per-lesson variant + string price');
eq(resolveAddLessonAmountDue({ paymentModel: ' Per_Session ', pricePerSession: true } as any), 0, 'add lesson: boolean price is 0');
eq(resolveAddLessonAmountDue({ paymentCycle: 'monthly', monthlyPackagePrice: '1,600', sessionCount: '8' } as any), 200, 'add lesson: package string price/count');
eq(resolveAddLessonAmountDue({ paymentCycle: 'monthly', monthlyPackagePrice: 1600, sessionCount: true } as any), 400, 'add lesson: boolean count is default cycle, not 1');
eq(resolveAddLessonAmountDue({ paymentCycle: 'monthly', monthlyPackagePrice: true, sessionCount: 4 } as any), 0, 'add lesson: boolean package price is 0');
eq(resolveAddLessonAmountDue(null as any), 0, 'add lesson: no group, no invented price');

// 5. Group analytics: archived variants absent, completed/attendance/
// mode variants count, revenue dedupe + boolean/string + exempted out.
const ga = computeGroupAnalyticsStats(
  [
    { id: 's1', name: 'A', groupId: 'g1', gender: ' Female ' },
    { id: 's2', name: 'B', groupId: 'g1', status: ' Archived ' },
    { id: 's3', name: 'C', groupId: 'g1', archived: 'true' },
    { id: 's4', name: 'D', groupId: 'g2' },
  ] as any,
  [
    { id: 'g1', name: 'G1', type: ' Online ' },
    { id: 'g2', name: 'G2', status: ' Archived ', type: 'offline' },
    { id: 'g3', name: 'G3', archived: true, type: 'offline' },
  ] as any,
  [
    { id: 'l1', groupId: 'g1', status: ' Completed ', report: { studentAttendance: { s1: ' Present ', s2: 'present' } } },
    { id: 'l1', groupId: 'g1', status: 'completed', report: { studentAttendance: { s1: 'present' } } },
    { id: 'l2', groupId: 'g1', status: 'cancelled', report: { attendanceStatus: 'present' } },
  ] as any,
  [
    { id: 'p1', studentId: 's1', status: ' Paid ', amountPaid: '400' },
    { id: 'p1', studentId: 's1', status: 'paid', amountPaid: 400 },
    { id: 'p2', studentId: 's1', status: 'exempted', amountPaid: 400 },
    { id: 'p3', studentId: 's1', status: 'partial', amountPaid: true, amount: 999 },
    { id: 'p4', studentId: 's2', status: 'paid', amountPaid: 400 },
    { id: 'p5', studentId: 's1', status: 'paid', amountPaid: 100, deleted: 'true' },
  ] as any,
);
eq(ga.activeStudents.length, 2, 'analytics: archived variants excluded (s1 + s4 of archived group)');
eq(ga.activeGroups.length, 1, 'analytics: archived group variants excluded');
eq(ga.onlineCount, 1, 'analytics: online variant counts');
eq(ga.groupStats[0].completedLessonsCount, 1, 'analytics: completed variant once, duplicate lesson once');
eq(ga.groupStats[0].attendanceRate, 100, 'analytics: present variant, archived student entry excluded');
eq(ga.groupStats[0].totalPaidAmount, 400, 'analytics: revenue dedupe/boolean/exempted/deleted/archived out');

// 6. Calendar export price: boolean is not 1 EGP, string reads,
// lesson price wins, package price fallback only when lesson has none.
eq(resolveExportLessonPrice({ amountDue: true } as any, { monthlyPackagePrice: 1600 } as any), 1600, 'export: boolean lesson price falls to recorded package');
eq(resolveExportLessonPrice({ amountDue: '400' } as any, { monthlyPackagePrice: 1600 } as any), 400, 'export: string lesson price reads');
eq(resolveExportLessonPrice({} as any, { monthlyPackagePrice: true } as any), 0, 'export: boolean package price is 0');
eq(resolveExportLessonPrice({ amountDue: 0 } as any, { monthlyPackagePrice: 1600 } as any), 1600, 'export: zero lesson price keeps package fallback');

// 7. Component-internal raw stored-token compares (source parity).
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const checks: Array<[string, RegExp, string]> = [
  ['../components/MonthlyOverviewWidget.tsx', /p\.status [!=]== 'paid'|amountPaid \|\| 0|sum \+ p\.amountDue|monthlyIncomeGoal \|\| 0/, 'monthly widget raw payment/goal'],
  ['../components/WeeklyOverviewWidget.tsx', /p\.status [!=]== 'paid'|amountPaid \|\| 0|sum \+ p\.amountDue|weeklyIncomeGoal \|\| 0/, 'weekly widget raw payment/goal'],
  ['../components/LessonControlModal.tsx', /selectedLesson\?\.paymentStatus === '(paid|exempted)'|selectedLesson\.paymentStatus === 'paid'|report\?\.paymentStatus === 'exempted'|status !== 'archived'|archived !== true|studentAttendance\[[^\]]+\] [!=]== 'absent'|p\.paymentType !== '(advance_payment|exemption)'|p\.status !== 'exempted'/, 'lesson control raw stored tokens'],
  ['../components/AddLessonModal.tsx', /status !== 'archived'|archived !== true|l\.status !== 'cancelled'|paymentCycle === 'per_lesson'|pricePerSession \|\| 0|monthlyPackagePrice \|\| 0/, 'add lesson raw tokens/price'],
  ['../components/AddQuickLessonModal.tsx', /l\.status !== 'cancelled'|status === '(paid|partial)'/, 'quick lesson raw tokens'],
  ['../components/GroupAnalyticsModal.tsx', /status !== 'archived'|l\.status === 'completed'|\(group\.type \|\| group\.mode\) ===|s\.gender ===|g\?\.type \|\| g\?\.mode\) ===/, 'group analytics raw tokens'],
  ['../components/ExportMonthlyCalendarModal.tsx', /status !== 'archived'|archived !== true|l\.status === 'cancelled'|l\.amountDue \|\|/, 'export raw tokens/price'],
  ['../components/finance/modals/FinanceCategoryManagerModal.tsx', /c\.type === activeTab/, 'category manager raw type'],
  ['../components/GroupForm.tsx', /initialData\?\.type \|\| 'online'|initialData\?\.scheduleRecurrence \|\| 'weekly'|initialData\?\.monthlyPackagePrice \|\| 0|initialData\?\.pricePerSession \|\|/, 'group form raw seeding'],
];
for (const [f, re, label] of checks) ok(!re.test(src(f)), `${label}: no raw compares in ${f.split('/').pop()}`);

console.log(`review23Round22LessonsMoney20261221: ${n} assertions passed`);
