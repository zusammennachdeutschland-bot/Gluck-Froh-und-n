import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBootPersistSkipper } from '../shared/bootPersistSkip';
import { getLessonCycleDisplay, assignSessionNumberForNewLesson } from '../utils/lessonUtils';
import { isLessonInStudentCycleWeek, excludeSweepableStaleAutoLessons } from '../utils/scheduleUtils';
import { computePackageProgress } from '../utils/paymentUtils';

// Single-source batch (2026-12-25, Abdo: «صلحوها وخلوا موسى يعملها بوش»):
// 1. Boot-save skip compared nothing: an edit inside the 150ms settle
//    window on the state+effect path was swallowed as "boot wave".
// 2. Biweekly package-progress DISPLAY counted off-week lessons while
//    finance dues/report filtered them (4/4 shown, 2/4 real).
// 3. Lesson cycle number: raw `sessionNumber || 1` /
//    `totalSessionsInPackage || 8` readers diverged from report/portal.
// 4. Generators numbered new lessons against stale old-time autos
//    still in the list before the sweep (17:00 -> 18:00 gave 1,3,1).

let checks = 0;
const eq = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); checks++; };
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => fs.readFileSync(path.join(here, '..', rel), 'utf8');
const app = read('context/AppContext.tsx');

// --- 1. Boot skip is value-compared -------------------------------------
{
  const boot = [{ id: 'a' }];
  const edited = [{ id: 'a' }, { id: 'b' }];
  const skip = createBootPersistSkipper();
  skip.noteBootValue('dl_lessons', boot);
  eq(skip.shouldSkipBootSave('dl_lessons', edited), false,
    'edit inside settle window is NOT skipped');
  eq(skip.shouldSkipBootSave('dl_lessons', edited), false, 'later saves persist');

  const skip2 = createBootPersistSkipper();
  skip2.noteBootValue('dl_lessons', boot);
  eq(skip2.shouldSkipBootSave('dl_lessons', boot), true, 'unchanged boot wave still skipped once');
  eq(skip2.shouldSkipBootSave('dl_lessons', edited), false, 'first real change after boot persists');

  // First note wins: an effect re-run with the edited value before
  // settle must not move the baseline.
  const skip3 = createBootPersistSkipper();
  skip3.noteBootValue('dl_groups', boot);
  skip3.noteBootValue('dl_groups', edited);
  eq(skip3.shouldSkipBootSave('dl_groups', edited), false, 'baseline never moves to edited value');

  // Legacy call shape (no value) keeps old behaviour; light keys never skip.
  eq(createBootPersistSkipper().shouldSkipBootSave('dl_lessons'), true, 'legacy no-value call skips once');
  const skip4 = createBootPersistSkipper();
  skip4.noteBootValue('dl_theme', boot);
  eq(skip4.shouldSkipBootSave('dl_theme', boot), false, 'light key never skips');

  // Wiring: every heavy effect notes its boot value and passes the
  // value to the skip.
  for (const key of ['dl_lessons', 'dl_payments', 'dl_students', 'dl_groups',
    'dl_notifications', 'dl_certificates', 'dl_recently_deleted',
    'dl_finance_transactions', 'glueck_group_weekly_sessions_v1',
    'glueck_zoom_meeting_records_v1', 'glueck_zoom_meeting_history_v1',
    'glueck_grain_recording_matches_v1']) {
    assert.ok(app.includes(`noteBootValue('${key}',`), `${key} notes boot value`);
    checks++;
  }
  assert.ok(app.includes('shouldSkipBootSave(key, value)'), 'persistUnlessCorrupt passes value');
  checks++;
}

// --- 2. Biweekly package progress ---------------------------------------
const grp: any = { id: 'g1', name: 'G', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 600, pricePerSession: 150 };
const biweekly: any = { id: 's1', name: 'S', groupId: 'g1', bundleSize: 4, scheduleRecurrence: 'biweekly_a' };
const mk = (id: string, date: string, n: number, extra: any = {}): any => ({
  id, date, time: '17:00', groupId: 'g1', status: 'completed',
  sessionNumber: n, totalSessionsInPackage: 4, ...extra,
});
{
  // Mondays: A = 11-09/23, 12-07/21 (hers); B = 11-02/16/30, 12-14.
  const lessons = [
    mk('b1', '2026-11-02', 1), mk('a1', '2026-11-09', 2),
    mk('b2', '2026-11-16', 3), mk('a2', '2026-11-23', 4),
    mk('b3', '2026-11-30', 1), mk('a3', '2026-12-07', 2),
    mk('b4', '2026-12-14', 3), mk('a4', '2026-12-21', 4),
  ];
  // After a2 she attended 2/4 — display used to say 4/4 (notification fired).
  eq(computePackageProgress(biweekly, grp, lessons.slice(0, 4), new Set(), 4), 2,
    'biweekly progress after 2 attended = 2, not 4');
  // After a3: 3/4 — display used to go backwards to 2/4.
  eq(computePackageProgress(biweekly, grp, lessons.slice(0, 6), new Set(), 4), 3,
    'biweekly progress after 3 attended = 3');
  eq(computePackageProgress(biweekly, grp, lessons, new Set(), 4), 4,
    'biweekly progress full cycle = 4');
  // Weekly student unchanged: counts every group lesson.
  eq(computePackageProgress({ ...biweekly, scheduleRecurrence: 'weekly' }, grp, lessons.slice(0, 4), new Set(), 4), 4,
    'weekly progress counts all');
  // Explicit off-week attendance counts; absent does not; paid excluded.
  const explicit = [...lessons.slice(0, 4),
    mk('b3x', '2026-11-30', 1, { report: { studentAttendance: { s1: 'present' } } })];
  eq(computePackageProgress(biweekly, grp, explicit, new Set(), 4), 3,
    'explicit off-week attendance counts in progress');
  eq(computePackageProgress(biweekly, grp, lessons.slice(0, 4), new Set(['a1']), 4), 1,
    'paid lessons excluded from progress');

  // Predicate semantics shared by dues/report/display/portal.
  eq(isLessonInStudentCycleWeek(biweekly, mk('x', '2026-11-16', 1)), false, 'off-week group lesson out');
  eq(isLessonInStudentCycleWeek(biweekly, mk('x', '2026-11-23', 1)), true, 'her week in');
  eq(isLessonInStudentCycleWeek(biweekly, { ...mk('x', '2026-11-16', 1), studentId: 's1' }), true,
    'named private student always in');
  eq(isLessonInStudentCycleWeek(biweekly, mk('x', '2026-11-16', 1), { s1: 'absent' }), true,
    'incoming report attendance keeps her (absent-marking reverses)');
  eq(isLessonInStudentCycleWeek(biweekly, { id: 'x', date: '2026-11-16' }), true, 'groupless never filtered');

  // Display sites migrated onto the one predicate/counter.
  assert.ok(app.includes('computePackageProgress(st, grp, lessons, paidIds, cycleLength)'),
    'enriched students use computePackageProgress'); checks++;
  assert.ok(read('components/finance/FinanceStudentPayments.tsx').includes('isLessonInStudentCycleWeek(st, l)'),
    'finance in-progress filters off-week'); checks++;
  assert.ok(read('components/StudentProfileModal.tsx').includes('isBiweeklyInWeeklyGroup'),
    'student profile progress count-based for biweekly-in-weekly'); checks++;
  assert.ok(read('services/parentPortalSnapshotPublisher.ts').includes('isLessonInStudentCycleWeek(student, l)'),
    'portal anchor/billing filter off-week'); checks++;
}

// --- 3. One cycle display source -----------------------------------------
{
  // Missing total must NOT invent 8 (old `|| 8` in history/calendar).
  eq(getLessonCycleDisplay({ sessionNumber: 3 } as any), { sessionNumber: 3, totalSessions: 4, isPerLesson: false },
    'no total -> canonical 4, never 8');
  // Stored number out of range after cycle-size change clamps like report.
  eq(getLessonCycleDisplay({ sessionNumber: 7, totalSessionsInPackage: 4 } as any).sessionNumber, 3,
    'stored 7 in cycle 4 displays 3 everywhere');
  eq(getLessonCycleDisplay({ sessionNumber: 2 } as any, { group: { sessionCount: 8 } as any }),
    { sessionNumber: 2, totalSessions: 8, isPerLesson: false }, 'group sessionCount wins');
  eq(getLessonCycleDisplay({ sessionNumber: 5 } as any, { student: { bundleSize: 8 } as any }).totalSessions, 8,
    'student bundle wins without group');
  eq(getLessonCycleDisplay({ sessionNumber: 1, totalSessionsInPackage: 1 } as any).isPerLesson, true,
    'per-lesson total 1');
  eq(getLessonCycleDisplay(null).sessionNumber, 1, 'null lesson -> 1');

  // Raw display readers migrated (no `|| 8` left outside tests).
  for (const rel of ['components/ScheduleView.tsx', 'components/SessionHistoryView.tsx',
    'components/ReportsView.tsx', 'components/TodaysProgressTimeline.tsx',
    'utils/whatsappQueueUtils.ts', 'utils/aiAssistant.ts', 'utils/aiAssistantCore.ts']) {
    const src = read(rel);
    assert.ok(src.includes('getLessonCycleDisplay'), `${rel} uses one display source`);
    assert.ok(!src.includes('totalSessionsInPackage || 8'), `${rel} has no invented 8`);
    checks += 2;
  }
}

// --- 4. Generators number against a stale-free basis ----------------------
{
  // Group moved 17:00 -> 18:00 (schedule fields stamped after the old
  // autos were written). Old autos carry numbers 1..3; the completed
  // history ends at stored 4, so the first 18:00 lesson must be 1
  // (next cycle) — numbering against the doomed 17:00 rows gave 3/5.
  const movedGroup: any = {
    id: 'g1', name: 'G', sessionCount: 4, status: 'active',
    schedules: [{ day: 'Monday', time: '18:00' }],
    updatedAt: 2000,
  };
  const history: any[] = [
    { id: 'h1', groupId: 'g1', date: '2026-12-07', time: '17:00', status: 'completed', sessionNumber: 3, totalSessionsInPackage: 4 },
    { id: 'h2', groupId: 'g1', date: '2026-12-14', time: '17:00', status: 'completed', sessionNumber: 4, totalSessionsInPackage: 4 },
  ];
  const staleDates = ['2026-12-21', '2026-12-28', '2027-01-04'];
  const staleAutos: any[] = [1, 2, 3].map((n, i) => ({
    id: `l_auto_g1_${staleDates[i]}_1700`, groupId: 'g1',
    date: staleDates[i], time: '17:00', status: 'scheduled',
    isAutoGenerated: true, sessionNumber: n, totalSessionsInPackage: 4,
    updatedAt: 1000,
  }));
  const basis = excludeSweepableStaleAutoLessons([...history, ...staleAutos], [movedGroup], '2026-12-20');
  eq(basis.map(l => l.id), ['h1', 'h2'], 'stale old-time autos excluded from numbering basis');
  const firstNew = assignSessionNumberForNewLesson(
    { id: 'l_auto_g1_2026-12-21_1800', groupId: 'g1', date: '2026-12-21', time: '18:00', status: 'scheduled' } as any,
    basis, { group: movedGroup });
  eq(firstNew, 1, 'first lesson at new time continues 4 -> 1, not skewed by stale rows');

  // Manual makeup at a non-slot time is never excluded.
  const makeup: any = { id: 'l_manual1', groupId: 'g1', date: '2026-12-22', time: '19:00', status: 'scheduled', sessionNumber: 2, totalSessionsInPackage: 4, updatedAt: 1000 };
  eq(excludeSweepableStaleAutoLessons([makeup], [movedGroup], '2026-12-20').length, 1,
    'manual makeup stays in basis');
  // No schedule-move evidence -> nothing excluded.
  const unmoved: any = { ...movedGroup, updatedAt: 500 };
  eq(excludeSweepableStaleAutoLessons(staleAutos, [unmoved], '2026-12-20').length, 3,
    'no move evidence, no exclusion');

  // All five generator sites pass a filtered basis.
  eq((app.match(/excludeSweepableStaleAutoLessons\(/g) || []).length >= 5, true,
    'all generator sites filter the numbering basis');
}

console.log(`singleSource20261225 ok (${checks} checks)`);
