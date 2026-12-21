/** Review23 round34 LESSONS/MONEY.
 * Fresh: raw .deleted/.archived + exact status reads left in
 * dashboardStats/groupSchedule/timeline/whatsapp-morning/cleanup/
 * persistence/notification/widget (deleted:'false' hid live lessons,
 * deleted:'نعم'/archived:'true'/status مؤرشف stayed live, Arabic
 * مكتملة/ملغاة/مدفوع/معلق missed), Arabic/grouped/boolean money in
 * dashboard totals + cleanup settled + persistence payment maps,
 * padded duplicate ids, future-stamp poison in dashboard dedupe +
 * persistence merge, stamp 'لا' in component gone predicates.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round34LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeOverviewPaymentTotals, computeDashboardPeriodStats, countUniqueStudentsForLessons, getDashboardLessonsForRange } from '../utils/dashboardStatsUtils';
import { filterGroupsByDayAndTime, getStudentsForGroup } from '../utils/groupScheduleUtils';
import { filterMorningLessons } from '../utils/whatsappQueueUtils';
import { isLessonFullySettled, isPrunableFutureBloatLesson, isTombstonedLessonStillPrunable } from '../services/lessonCleanupService';
import { mergeLessonRecordMonotonically, normalizeStudentPaymentsForLesson } from '../services/lessonPersistenceEngine';
import { isPhantomLesson, lessonCarriesTeacherData } from '../utils/scheduleUtils';
import { selectWidgetTodos, selectWidgetScheduleLessons, countActiveStudentsForWidget } from '../services/widgetService';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const inDec = (iso: string) => iso.startsWith('2026-12');

// --- 1. Dashboard money: مدفوع collected, معلق due, إعفاء never debt,
// Arabic/grouped money real, boolean 0, padded dup id once, gone rows out.
deep(computeOverviewPaymentTotals([
  { id: ' p1 ', status: 'مدفوع', amountPaid: '٤٠٠', paidDate: '2026-12-10' },
  { id: 'p1', status: 'paid', amountPaid: 400, paidDate: '2026-12-10' },
  { id: 'p2', status: 'معلق', amountDue: '1٬600', dueDate: '2026-12-11' },
  { id: 'p3', status: 'pending', paymentType: 'إعفاء', amountDue: 900, dueDate: '2026-12-11' },
  { id: 'p4', status: 'pending', amountDue: true, dueDate: '2026-12-11' },
  { id: 'p5', status: 'paid', amountPaid: 700, paidDate: '2026-12-10', deleted: 'نعم' },
  { id: 'p6', status: 'paid', amountPaid: 100, paidDate: '2026-12-10', deleted: 'false', archivedAt: 'لا' },
] as any, inDec), { collected: 500, uncollected: 1600 }, 'dashboard totals Arabic/dup/gone/boolean');

// --- 2. Dashboard period stats: Arabic statuses bucket, gone out,
// deleted:'false' live counts.
deep(computeDashboardPeriodStats([
  { status: 'مكتملة', deleted: 'false' },
  { status: 'ملغاة' },
  { status: 'مجدولة' },
  { status: 'completed', deleted: 'نعم' },
  { status: 'completed', archived: 'true' },
] as any), { completed: 1, cancelled: 1, remaining: 1, total: 3 }, 'dashboard stats Arabic/gone');

// --- 3. Dashboard range: deleted:'false' explicit lesson stays,
// deleted:'نعم' tombstone suppresses its slot, future-stamp twin
// does not beat the real correction.
const range = getDashboardLessonsForRange({
  startDateStr: '2026-12-21', endDateStr: '2026-12-21', todayStr: '2026-12-21',
  lessons: [
    { id: 'l1', date: '2026-12-21', time: '10:00', status: 'scheduled', deleted: 'false', studentId: 's1' },
    { id: 'l2', date: '2026-12-21', time: '12:00', status: 'scheduled', deleted: 'نعم', studentId: 's1' },
  ] as any, groups: [],
});
deep(range.map((l: any) => l.id), ['l1'], 'dashboard range deleted false live / نعم gone');
const now = Date.now();
const twin = getDashboardLessonsForRange({
  startDateStr: '2026-12-20', endDateStr: '2026-12-20', todayStr: '2026-12-21',
  lessons: [
    { id: 'l9', date: '2026-12-20', time: '10:00', status: 'completed', amountPaid: 400, updatedAt: '2999-01-01T00:00:00Z', studentId: 's1' },
    { id: 'l9', date: '2026-12-20', time: '10:00', status: 'مكتملة', amountPaid: 150, updatedAt: now - 1000, studentId: 's1' },
  ] as any, groups: [],
});
eq(twin.length, 1, 'dashboard twin deduped');
eq((twin[0] as any).amountPaid, 150, 'dashboard future stamp does not revert correction');

// --- 4. Unique students: padded ids match, archived-variant excluded,
// ملغاة lesson counts nobody, deleted:'false' student counts.
eq(countUniqueStudentsForLessons(
  [{ id: 'l1', studentId: ' s1 ', date: '2026-12-21', status: 'scheduled' },
   { id: 'l2', studentId: 's2', date: '2026-12-21', status: 'ملغاة' }] as any,
  [], [{ id: 's1', deleted: 'false' }, { id: 's2', status: 'مؤرشف' }] as any),
  1, 'unique students padded/Arabic/archived');

// --- 5. Group schedule: gone variants out, deleted:'false' in,
// padded groupId + dup padded student id once.
deep(filterGroupsByDayAndTime([
  { id: 'g1', deleted: 'false', scheduleDays: ['monday'], scheduleTime: '10:00' },
  { id: 'g2', archived: 'نعم', scheduleDays: ['monday'], scheduleTime: '10:00' },
  { id: 'g3', status: 'مؤرشف', scheduleDays: ['monday'], scheduleTime: '10:00' },
] as any, 'all', 'all').map((g: any) => g.id), ['g1'], 'group filter gone variants');
deep(getStudentsForGroup([
  { id: ' s1 ', groupId: ' g1 ', deleted: 'false' },
  { id: 's1', groupId: 'g1' },
  { id: 's2', groupId: 'g1', archivedAt: '2026-12-01' },
] as any, 'g1').map((s: any) => String(s.id).trim()), ['s1'], 'group students padded/dup/archived-stamp');

// --- 6. Morning queue: ملغاة/مكتملة out, deleted:'false' in, نعم out.
deep(filterMorningLessons([
  { id: 'a', status: 'مجدولة', deleted: 'false', date: '2026-12-21', time: '23:00' },
  { id: 'b', status: 'ملغاة', date: '2026-12-21', time: '23:00' },
  { id: 'c', status: 'مكتملة', date: '2026-12-21', time: '23:00' },
  { id: 'd', status: 'scheduled', deleted: 'نعم', date: '2026-12-21', time: '23:00' },
] as any, new Date('2026-12-21T08:00:00').getTime()).map((l: any) => l.id), ['a'], 'morning Arabic/gone');

// --- 7. Cleanup settled: مدفوع/معفي proof, معلق blocks, Arabic money
// due>paid blocks, boolean money invents nothing, deleted:'false'
// is NOT settled-by-tombstone, padded lessonId cover.
eq(isLessonFullySettled({ id: 'l1', paymentStatus: 'مدفوع', amountDue: 400, amountPaid: 400 } as any), true, 'settled مدفوع');
eq(isLessonFullySettled({ id: 'l1', paymentStatus: 'معلق', amountDue: 0, amountPaid: 0 } as any), false, 'settled معلق blocks');
eq(isLessonFullySettled({ id: 'l1', paymentStatus: 'paid', amountDue: '٤٠٠', amountPaid: '١٥٠' } as any), false, 'settled Arabic due>paid blocks');
eq(isLessonFullySettled({ id: 'l1', deleted: 'false' } as any), false, 'settled deleted:false not tombstone-settled');
eq(isLessonFullySettled({ id: 'l1', deleted: 'نعم' } as any), true, 'settled deleted:نعم tombstone');
eq(isLessonFullySettled({ id: 'l1', studentPayments: { s1: { status: 'مدفوع', amountDue: true, amountPaid: true } } } as any), true, 'settled entry مدفوع, boolean money 0');
eq(isLessonFullySettled({ id: 'l1', studentPayments: { s1: { status: 'pending', amountDue: true, amountPaid: true } } } as any), false, 'settled entry pending boolean never paid');
eq(isLessonFullySettled({ id: ' l1 ', studentId: 's1', groupId: 'g1' } as any,
  [{ id: 'g1', paymentCycle: 'package' }] as any,
  [{ id: 'p1', status: 'مدفوع', lessonIds: ['l1'], deleted: 'false' }] as any), true, 'settled padded id مدفوع cover');

// --- 8. Cleanup prunable: مجدولة pristine auto bloat prunable,
// isAutoGenerated:'false' / totalSessions '١' protected,
// deleted:'false' settled مكتملة old history still prunable test,
// live deleted:'false' recent lesson not tombstone-prunable.
eq(isPrunableFutureBloatLesson({ id: 'l_auto_g1_2027-01-10_1000', status: 'مجدولة', deleted: 'false' } as any), true, 'bloat مجدولة');
eq(isPrunableFutureBloatLesson({ id: 'l_auto_g1_2027-01-10_1000', status: 'scheduled', isAutoGenerated: 'false' } as any), false, 'bloat isAutoGenerated false-string protected');
eq(isPrunableFutureBloatLesson({ id: 'l_auto_g1_2027-01-10_1000', status: 'scheduled', totalSessionsInPackage: '١' } as any), false, 'bloat Arabic 1-session protected');
eq(isTombstonedLessonStillPrunable({ id: 'l1', date: '2026-12-20', status: 'scheduled', deleted: 'false' } as any, new Date('2026-12-21T12:00:00')), false, 'tombstone-prunable deleted:false live recent');
eq(isTombstonedLessonStillPrunable({ id: 'l1', date: '2026-10-01', status: 'مكتملة', deleted: 'false' } as any, new Date('2026-12-21T12:00:00')), true, 'tombstone-prunable old مكتملة settled history');

// --- 9. Persistence merge: مكتملة rank beats مجدولة at equal stamp,
// deleted:'نعم' tombstone not resurrected, مدفوع sticky, future
// stamp does not win, Arabic-digit numeric stamp read.
const t0 = now - 60000;
eq(mergeLessonRecordMonotonically(
  { id: 'l1', status: 'مكتملة', updatedAt: t0, report: { x: 1 } } as any,
  { id: 'l1', status: 'مجدولة', updatedAt: t0 } as any, 'cloud_sync').status, 'مكتملة', 'merge مكتملة rank');
eq((mergeLessonRecordMonotonically(
  { id: 'l1', status: 'scheduled', deleted: 'نعم', updatedAt: t0 } as any,
  { id: 'l1', status: 'scheduled', deleted: 'false', updatedAt: t0 } as any, 'cloud_sync') as any).deleted, 'نعم', 'merge tombstone نعم wins tie');
const paidMerge = mergeLessonRecordMonotonically(
  { id: 'l1', status: 'completed', paymentStatus: 'مدفوع', amountPaid: '٤٠٠', updatedAt: t0 } as any,
  { id: 'l1', status: 'completed', paymentStatus: 'pending', amountPaid: 0, updatedAt: t0 + 1000 } as any, 'cloud_sync');
eq((paidMerge as any).paymentStatus, 'paid', 'merge مدفوع sticky (canonicalised paid)');
eq(Number((paidMerge as any).amountPaid), 400, 'merge Arabic amountPaid preserved');
eq((mergeLessonRecordMonotonically(
  { id: 'l1', status: 'completed', amountPaid: 150, updatedAt: t0 + 1000 } as any,
  { id: 'l1', status: 'completed', amountPaid: 400, updatedAt: '2999-01-01T00:00:00Z' } as any, 'cloud_sync') as any).amountPaid,
  150, 'merge future stamp poison loses');
// --- 10. Persistence payment-map normalize: مدفوع kept, Arabic money
// read, boolean 0 never 1, padded key trimmed to student.
deep(normalizeStudentPaymentsForLesson(
  { ' s1 ': { status: 'مدفوع', amountPaid: '٤٠٠', amountDue: '1,600' },
    s2: { status: 'pending', amountPaid: true, amountDue: true } } as any,
  [{ id: 's1', name: 'Judy' }, { id: 's2', name: 'Omar' }] as any),
  { s1: { studentId: 's1', studentName: 'Judy', paymentStatus: 'paid', amountPaid: 400, amountDue: 1600 },
    s2: { studentId: 's2', studentName: 'Omar', paymentStatus: 'pending', amountPaid: 0, amountDue: 0 } },
  'normalize payments Arabic/boolean/padded');

// --- 11. Widget: todo completed:'false' open, deleted:'نعم' out,
// schedule ملغاة out + deleted:'false' in, active count variants.
deep(selectWidgetTodos([
  { id: 't1', text: 'a', completed: 'false', deleted: 'false' },
  { id: 't2', text: 'b', completed: 'نعم' },
  { id: 't3', text: 'c', deleted: 'نعم' },
] as any).map((t: any) => t.id), ['t1'], 'widget todos variants');
deep(selectWidgetScheduleLessons([
  { id: 'a', date: '2026-12-21', time: '10:00', status: 'مجدولة', deleted: 'false' },
  { id: 'b', date: '2026-12-21', time: '11:00', status: 'ملغاة' },
  { id: 'c', date: '2026-12-21', time: '12:00', status: 'scheduled', archived: 'true' },
] as any, '2026-12-21', '2026-12-21', '2026-12-21').map((l: any) => l.id), ['a'], 'widget schedule Arabic/gone');
eq(countActiveStudentsForWidget([
  { id: 's1', deleted: 'false', archivedAt: 'لا' },
  { id: 's2', status: 'مؤرشف' },
  { id: 's3', archived: 'نعم' },
] as any), 1, 'widget active variants');

// --- 11b. Phantom/teacher-data: مجدولة archived-student lesson is
// phantom, مدفوع/Arabic prepaid carries teacher data (never bloat).
eq(isPhantomLesson({ id: 'l1', studentId: 's1', status: 'مجدولة', date: '2026-12-22' } as any,
  [{ id: 's1', status: 'مؤرشف' }] as any, []), true, 'phantom مجدولة archived');
eq(lessonCarriesTeacherData({ paymentStatus: 'مدفوع', amountPaid: '٤٠٠' } as any), true, 'teacher data مدفوع Arabic');
eq(isPrunableFutureBloatLesson({ id: 'l_auto_g1_2027-01-10_1000', status: 'مجدولة', paymentStatus: 'مدفوع', amountPaid: '٤٠٠' } as any), false, 'bloat prepaid مدفوع protected');

// --- 12. Source pins: notification/widget/cleanup/persistence/
// timeline/QuickGender carry no raw deleted/archived/status exact
// reads in the fixed surfaces; stamp 'لا' everywhere in own area.
for (const f of ['services/notificationService.ts', 'services/widgetService.ts',
  'services/lessonCleanupService.ts', 'services/lessonPersistenceEngine.ts',
  'utils/timelineCardUtils.ts', 'components/QuickGenderAssignModal.tsx',
  'utils/dashboardStatsUtils.ts', 'utils/groupScheduleUtils.ts']) {
  const body = src(f).split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.ok(!/!?\w+(?:\?\.)?\.(?:deleted|archived)\b(?!\s*[:=])/.test(
    body.replace(/isGone\w*\([^)]*\)/g, '').replace(/flagTrue\([^)]*\)/g, '')
      .replace(/boolish\w*\([^)]*\)/g, '').replace(/deleted: true/g, '')),
    `${f}: no raw deleted/archived truthiness`); n++;
}
for (const f of ['components/finance/BankCard.tsx', 'components/AddLessonModal.tsx',
  'utils/moneyUi20261215.ts', 'services/financeService.ts']) {
  assert.ok(!src(f).includes("['0', 'false', 'null', 'no']"), `${f}: stamp لا is no stamp`); n++;
}

console.log(`review23Round34LessonsMoney: ${n} assertions passed`);
