import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getDashboardLessonsForRange } from '../utils/dashboardStatsUtils';
import { getReportUnpaidContributions } from '../utils/paymentUtils';
import { summarizeDueCyclesForBanner } from '../utils/moneyUi20261215';

let n = 0; const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };

// 1. Weekly/Monthly range: two id-less quick lessons for DIFFERENT
// students at the same date/time are two lessons (round6 fixed this
// collapse in getLessonsForDate; the dashboard range key was
// id:date_time with no student, so one vanished from week/month).
const range = (lessons: any[], groups: any[] = []) => getDashboardLessonsForRange({
  startDateStr: '2026-12-21', endDateStr: '2026-12-27', todayStr: '2026-12-21',
  lessons, groups,
});
eq(range([
  { groupId: 'quick_group', studentId: 's1', date: '2026-12-22', time: '17:00', status: 'scheduled' },
  { groupId: 'quick_group', studentId: 's2', date: '2026-12-22', time: '17:00', status: 'scheduled' },
]).length, 2, 'id-less quick lessons for two students both in range');
// Same student id-less twin still collapses to one slot.
eq(range([
  { groupId: 'quick_group', studentId: 's1', date: '2026-12-22', time: '17:00', status: 'scheduled' },
  { groupId: 'quick_group', studentId: 's1', date: '2026-12-22', time: '17:00', status: 'scheduled' },
]).length, 1, 'same-student id-less twin still one');

// 2. A corrupt-time group lesson must not collide with a real
// midnight lesson of the same group/day (canonical key fell back to
// '00:00', so one of the two dropped from week/month).
const grp: any = { id: 'g1', name: 'G', scheduleDays: ['Tuesday'], scheduleTime: '17:00' };
eq(range([
  { id: 'mid', groupId: 'g1', date: '2026-12-22', time: '00:00', status: 'completed' },
  { id: 'junk', groupId: 'g1', date: '2026-12-22', time: '25:00', status: 'completed' },
], [grp]).filter((l: any) => l.id === 'mid' || l.id === 'junk').length, 2,
  'corrupt time does not swallow midnight lesson');

// 3. Reports unpaid: duplicate pending rows (same id, no lesson ids
// to prorate by) count once — banner/forecast/FIFO dedupe by id
// (round8), getReportUnpaidContributions did not.
const pend: any = { id: 'p1', studentId: 's1', status: 'pending', amountDue: 400, amountPaid: 0, lessonIds: [], lessonDates: ['2026-12-20'], dueDate: '2026-12-20' };
const contrib = getReportUnpaidContributions([pend, { ...pend }], [{ id: 's1' }] as any, '2026-12-21');
eq(contrib.reduce((s, c) => s + c.amount, 0), 400, 'duplicate pending row counts once in reports unpaid');
eq(getReportUnpaidContributions([pend, { ...pend, id: 'p2' }], [{ id: 's1' }] as any, '2026-12-21')
  .reduce((s, c) => s + c.amount, 0), 800, 'distinct pending records both count in reports');

// 4. Widget due totals must use the banner summary (prorates
// overlapping cycles, dedupes by id) — the raw amountDue sum
// double-counted partially-overlapping pending cycles vs Finance.
eq(summarizeDueCyclesForBanner([
  { id: 'c1', studentId: 's1', amountDue: 800, lessonIds: ['l1', 'l2'] },
  { id: 'c2', studentId: 's1', amountDue: 800, lessonIds: ['l2', 'l3'] },
] as any).total, 1200, 'banner prorates overlap (widget must delegate)');
const widgetSrc = readFileSync(new URL('../services/widgetService.ts', import.meta.url), 'utf8');
eq(widgetSrc.includes('summarizeDueCyclesForBanner(dueCycles).total'), true,
  'widget due totals delegate to banner summary');
eq(/dueCycles\.reduce\(\(sum, item\)/.test(widgetSrc), false,
  'widget no raw dueCycles sum left');

// 5. Dock badge: a 0-amount cycle (unresolved price) is not
// collectable — DesktopSidebar/FinanceView filter amountDue > 0,
// BottomNav badged it forever.
const navSrc = readFileSync(new URL('../components/BottomNav.tsx', import.meta.url), 'utf8');
// Pin updated (R37): parseHumanNumber reads string/Arabic amounts,
// 0/boolean never counts; ids trimmed + deduped — stronger.
eq(navSrc.includes("dueCycles.filter((c) => parseHumanNumber(c.amountDue) > 0)"), true,
  'dock due badge ignores 0-amount cycles');
// Smart summary late-student count likewise.
const smartSrc = readFileSync(new URL('../components/SmartDailySummaryWidget.tsx', import.meta.url), 'utf8');
eq(smartSrc.includes('countLatePaymentStudents(dueCycles)'), true, // Round26: helper, boolean/0 never late
  'smart summary late count ignores 0-amount cycles');

console.log(`review23Round9LessonsMoney: ${n} checks passed`);
