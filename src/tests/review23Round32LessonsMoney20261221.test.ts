/** Review23 round32 LESSONS/MONEY.
 * Lead: raw .deleted/archived reads in lessons/money COMPONENTS —
 * deleted:'false' (truthy) hid live rows while isDeleted/deletedAt/
 * archivedAt/'1'/'yes'/Arabic-status tombstones stayed visible and
 * billable. Fresh: Arabic/grouped money in component money helpers,
 * padded duplicate ids, padded entity ids.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round32LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findArabicReportPreviousHomework } from '../components/ArabicParentReportModal';
import { detectPreviousHomework } from '../components/LessonControlModal';
import { computeGroupAnalyticsStats } from '../components/GroupAnalyticsModal';
import { mergeExportLessons, buildTutoringLessonIcsEvent } from '../components/ScheduleView';
import { lessonMatchesEntityFilter } from '../components/SessionHistoryView';
import { resolveAddLessonAmountDue } from '../components/AddLessonModal';
import { resolveExportLessonPrice } from '../components/ExportMonthlyCalendarModal';
import { resolveQuickLessonPayment } from '../components/AddQuickLessonModal';
import { resolveAbsentSafeStudentPayment } from '../components/LessonControlModal';
import { mergeReportRows, reportCollectedAmount } from '../components/ReportsView';
import { selectMissingPricingGroups } from '../components/PaymentAlertsCard';
import { isLiveActiveRecord } from '../utils/studentGroupGuards';
import { isDeletedFinanceRecord, ensureLiveDefaultFinanceAccount } from '../services/financeService';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const src = (p: string) => readFileSync(new URL(`../components/${p}`, import.meta.url), 'utf8');

// --- 1. Previous homework (Arabic report + lesson control): live
// deleted:'false' is the previous lesson; variant tombstones are not.
const cur = { id: 'cur', groupId: 'g1', studentId: 's1', date: '2026-12-21', time: '17:00', status: 'scheduled' } as any;
const prev = (over: any = {}) => ({ id: 'p1', groupId: 'g1', studentId: 's1', date: '2026-12-14', time: '17:00',
  status: 'completed', report: { arabicHomeworkRequired: 'واجب أ' }, ...over });
const older = prev({ id: 'p0', date: '2026-12-07', report: { arabicHomeworkRequired: 'واجب أقدم' } });
eq(findArabicReportPreviousHomework([prev({ deleted: 'false' })], cur, 'g1', 's1', undefined),
  'واجب أ', "arabic report: deleted:'false' previous lesson is live");
for (const gone of [{ isDeleted: true }, { deletedAt: 1766000000000 }, { deleted: '1' },
  { archived: 'yes' }, { archivedAt: '2026-12-15' }, { status: 'مؤرشف' }, { status: ' Deleted ' }]) {
  eq(findArabicReportPreviousHomework([prev(gone), older], cur, 'g1', 's1', undefined),
    'واجب أقدم', `arabic report: ${JSON.stringify(gone)} previous lesson is gone`);
}
eq(findArabicReportPreviousHomework([prev({ groupId: ' g1 ', studentId: ' s1 ' })], cur, 'g1', 's1', undefined),
  'واجب أ', 'arabic report: padded group/student ids still match');
eq(detectPreviousHomework([prev({ deleted: 'false' })], cur), 'واجب أ',
  "lesson control: deleted:'false' previous lesson is live");
for (const gone of [{ isDeleted: true }, { deletedAt: '2026-12-15' }, { archived: 'on' }, { status: 'محذوف' }]) {
  eq(detectPreviousHomework([prev(gone), older], cur), 'واجب أقدم',
    `lesson control: ${JSON.stringify(gone)} previous lesson is gone`);
}

// --- 2. Group analytics: gone variants out, Arabic money in,
// padded duplicate lesson/payment/student rows count once.
const stats = computeGroupAnalyticsStats(
  [{ id: 's1', groupId: 'g1' }, { id: ' s1 ', groupId: 'g1' },
   { id: 's2', groupId: 'g1', archived: 'yes' }, { id: 's3', groupId: 'g1', deleted: 'false' }],
  [{ id: 'g1', type: 'online' }, { id: ' g1 ', type: 'online' }, { id: 'g2', status: 'مؤرشف' }],
  [{ id: 'l1', groupId: 'g1', status: 'completed', report: { studentAttendance: { s1: 'present', ' s2 ': 'present' } } },
   { id: ' l1 ', groupId: 'g1', status: 'completed', report: { studentAttendance: { s1: 'present' } } },
   { id: 'l2', groupId: 'g1', status: 'completed', isDeleted: true, report: { studentAttendance: { s1: 'absent' } } },
   { id: 'l3', groupId: 'g1', status: 'completed', deletedAt: 1766000000000, report: { studentAttendance: { s1: 'absent' } } },
   { id: 'l4', groupId: 'g1', status: 'completed', deleted: 'false', report: { studentAttendance: { s3: 'present' } } }],
  [{ id: 'pay1', studentId: 's1', status: 'paid', amountPaid: '٤٠٠' },
   { id: ' pay1 ', studentId: 's1', status: 'paid', amountPaid: 400 },
   { id: 'pay2', studentId: 's1', status: 'paid', amountPaid: 999, isDeleted: true },
   { id: 'pay3', studentId: 's1', status: 'paid', amountPaid: true },
   { id: 'pay4', studentId: ' s3 ', status: 'paid', amountPaid: '1٬600' }]);
eq(stats.activeStudents.length, 2, 'analytics: dup/archived students out, deleted:false live');
eq(stats.activeGroups.length, 1, 'analytics: dup/Arabic-archived groups out');
eq(stats.groupStats[0].completedLessonsCount, 2, 'analytics: dup/gone lessons count once/out');
eq(stats.groupStats[0].attendanceRate, 100, 'analytics: archived student attendance ignored');
eq(stats.groupStats[0].totalPaidAmount, 2000, 'analytics: Arabic/grouped money real, boolean 0, gone/dup out');

// --- 3. ICS export merge: padded dup once, tombstone variants never
// export, deleted:'false' exports, tombstone suppresses projected twin.
const L = (over: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-21', time: '17:00', status: 'scheduled', ...over });
deep(mergeExportLessons([L({ deleted: 'false' })], [L({ id: ' l1 ' })]).map((l: any) => l.id),
  ['l1'], "export merge: deleted:'false' live, padded projected twin suppressed");
for (const gone of [{ isDeleted: true }, { deletedAt: 1766000000000 }, { deleted: '1' },
  { archived: 'yes' }, { archivedAt: '2026-12-15' }, { status: 'محذوف' }]) {
  eq(mergeExportLessons([L(gone)], [L({ id: ' l1 ' })]).length, 0,
    `export merge: ${JSON.stringify(gone)} tombstone suppresses twin, never exports`);
}
eq(buildTutoringLessonIcsEvent({ lesson: L({ archived: 'yes' }), groupName: 'G', grade: '5' } as any),
  null, 'ics: archived-flag lesson never exports');

// --- 4. Session history entity filter: padded ids match.
eq(lessonMatchesEntityFilter({ studentId: ' s1 ', groupId: ' g1 ' } as any, 'student_s1',
  [{ id: ' s1 ', groupId: 'g1' } as any]), true, 'history filter: padded student id matches');
eq(lessonMatchesEntityFilter({ groupId: ' g1 ' } as any, 'group_g1', []), true,
  'history filter: padded group id matches');
eq(lessonMatchesEntityFilter({ groupId: 'g1', report: { studentAttendance: { ' s1 ': 'present' } } } as any,
  'student_s1', []), true, 'history filter: padded attendance key matches');

// --- 5. Component money helpers: Arabic/grouped real, boolean never 1.
eq(resolveAddLessonAmountDue({ paymentCycle: 'per_lesson', pricePerSession: '٤٠٠' }), 400,
  'add lesson: Arabic per-lesson price');
eq(resolveAddLessonAmountDue({ paymentCycle: 'Per-Lesson', pricePerSession: '1٬600' }), 1600,
  'add lesson: variant cycle token + grouped Arabic price');
eq(resolveAddLessonAmountDue({ monthlyPackagePrice: '١٦٠٠', sessionCount: '٤' }), 400,
  'add lesson: Arabic package/count');
eq(resolveAddLessonAmountDue({ paymentCycle: 'per_lesson', pricePerSession: true }), 0,
  'add lesson: boolean price is 0, never invented');
eq(resolveExportLessonPrice({ amountDue: '٤٠٠' }, {}), 400, 'export price: Arabic amountDue');
eq(resolveExportLessonPrice({ amountDue: true }, { monthlyPackagePrice: '٨٠٠' }), 800,
  'export price: boolean amountDue falls back, never 1');
deep(resolveQuickLessonPayment('paid' as any, '٤٠٠' as any, 0), { amountPaid: 400, valid: true },
  'quick lesson: Arabic due paid in full');
deep(resolveQuickLessonPayment('partial' as any, 400, '١٥٠' as any), { amountPaid: 150, valid: true },
  'quick lesson: Arabic partial');
deep(resolveAbsentSafeStudentPayment(undefined, undefined, true, '٤٠٠' as any),
  { status: 'paid', amount: 400 }, 'offline auto-paid with Arabic fee');
deep(resolveAbsentSafeStudentPayment(undefined, undefined, true, true as any),
  { status: 'pending', amount: 0 }, 'offline boolean fee: 0 never paid');
deep(resolveAbsentSafeStudentPayment('absent' as any, { status: 'paid', amount: 400 } as any, true, 400),
  { status: 'pending', amount: 0 }, 'absent never funded paid');

// --- 6. Reports merge/collected + missing-pricing: padded dup ids,
// gone variants.
deep(mergeReportRows([{ id: ' a ' }, { id: 'a' }] as any, [{ id: 'a' }] as any, new Set([' a ']))
  .map((r: any) => r.id), ['a'], 'report merge: padded duplicate rows merge once');
eq(reportCollectedAmount({ id: 'p', status: 'paid', amountPaid: '٤٠٠', isDeleted: true } as any), 0,
  'report collected: isDeleted payment collects 0');
eq(reportCollectedAmount({ id: 'p', status: 'paid', amountPaid: '٤٠٠', deleted: 'false' } as any), 400,
  "report collected: deleted:'false' Arabic money collects");
eq(selectMissingPricingGroups([
  { id: 'g1', deleted: 'false' }, { id: ' g1 ' }, { id: 'g2', archived: 'on' },
  { id: 'g3', archivedAt: '2026-12-15' }, { id: 'g4', status: 'مؤرشف' }, { id: 'g5', deleted: '1' },
] as any).map((g: any) => g.id.trim()).join(','), 'g1',
  'missing pricing: live deleted:false warns once, gone variants do not');

// --- 7. Source pins: no raw truthiness .deleted reads remain on the
// lessons/money component surfaces fixed this round.
for (const f of ['ArabicParentReportModal.tsx', 'SessionHistoryView.tsx', 'GroupForm.tsx',
  'GroupWeeklySessionsPanel.tsx', 'AddQuickLessonModal.tsx', 'desktop/DesktopSidebar.tsx',
  'finance/FinanceStudentPayments.tsx', 'finance/FinanceRecurring.tsx', 'LessonControlModal.tsx']) {
  const body = src(f);
  assert.ok(!/(?<![\w.])!?\w+(?:\?\.)?\.deleted\b(?!\s*[:=])/.test(
    body.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')
      .replace(/(?:boolish2\d|flag\d+)\([^)]*\.deleted\)/g, '')
      .replace(/isGone\w*\([^)]*\)/g, '').replace(/studentDeleted: [^,]+/g, '')),
    `${f}: no raw .deleted truthiness read`); n++;
}

// --- 8. Canonical guard + finance tombstones: archivedAt/Arabic/'1'.
eq(isLiveActiveRecord({ deleted: 'false' }), true, "guard: deleted:'false' live");
for (const gone of [{ archivedAt: '2026-12-15' }, { status: 'مؤرشف' }, { status: 'محذوف' }, { deleted: 'نعم' }]) {
  eq(isLiveActiveRecord(gone), false, `guard: ${JSON.stringify(gone)} gone`);
  eq(isDeletedFinanceRecord(gone), true, `finance: ${JSON.stringify(gone)} gone`);
}
eq(isDeletedFinanceRecord({ deleted: 'false', archived: 'false' }), false, 'finance: false flags live');
const revived = ensureLiveDefaultFinanceAccount(
  [{ id: 'acc1', archivedAt: '2026-12-15', status: 'مؤرشف', isActive: true } as any],
  { id: 'acc1', isActive: true } as any);
eq(isDeletedFinanceRecord(revived[0]), false, 'finance: resurrect clears archived spellings');

console.log(`review23Round32LessonsMoney: ${n} assertions passed`);
