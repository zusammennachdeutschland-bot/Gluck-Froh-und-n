import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findMissingStandingLessons } from '../utils/missingStandingLessons';
import { calculateDuePaymentCycles } from '../utils/paymentUtils';
import { isStudentMatchingLessonWeek } from '../utils/scheduleUtils';

// Slice C (2026-12-25) Muse1-3:
// 1. A standing lesson deleted on the OTHER device syncs here as a
//    stamped tombstone (deleted + deletedAt, D16) with NO local audit
//    entry — the pull-refresh heal must not read it as pre-audit
//    (Judy) and resurrect a deliberate delete.
// 2. Upfront student whose latest segment runs past one cycle without
//    a session-1 reset (next cycle started at session 2, session 1
//    absent): the incomplete current chunk was dropped, so the new
//    package never showed due upfront.
// 3. A biweekly student in a weekly group was billed for off-week
//    lessons: saveLessonReport's roster and calculateDuePaymentCycles
//    both counted every group lesson. Explicit recorded attendance
//    still counts (teacher recorded they came).

let checks = 0;
const eq = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); checks++; };
const here = path.dirname(fileURLToPath(import.meta.url));
const app = fs.readFileSync(path.join(here, '..', 'context/AppContext.tsx'), 'utf8');

// --- 1. Synced tombstone heal skip -------------------------------------
const healGroup: any = { id: 'g1', name: 'G1', status: 'active', sessionCount: 4, schedules: [{ day: 'Saturday', time: '17:00' }] };
const slotId = 'l_auto_g1_2026-12-19_1700';
const deletedRow: any = { id: slotId, groupId: 'g1', date: '2026-12-19', time: '17:00', status: 'scheduled', deleted: true };
const healOpts = { today: '2026-12-19', horizonDays: 0 };
// Legacy pre-audit row (no stamp): Judy restore still works.
eq(findMissingStandingLessons([healGroup], [deletedRow], healOpts).length, 1, 'legacy pre-audit row still restores');
// Synced stamped tombstone, no local audit: deliberate delete elsewhere.
eq(findMissingStandingLessons([healGroup], [{ ...deletedRow, deletedAt: 1766000000000 }], healOpts).length, 0,
  'synced stamped tombstone must not heal');
// ISO-string stamp counts too.
eq(findMissingStandingLessons([healGroup], [{ ...deletedRow, deletedAt: '2026-12-18T10:00:00.000Z' }], healOpts).length, 0,
  'ISO deletedAt tombstone must not heal');
// Local automatic sweep also stamps via wrapDeletion — its audit
// evidence still restores.
eq(findMissingStandingLessons([healGroup], [{ ...deletedRow, deletedAt: 1766000000000 }],
  { ...healOpts, automaticDeletedIds: new Set([slotId]) }).length, 1,
  'automatic evidence still restores a stamped row');
// A stamped tombstone at the slot blocks healing around it via an
// older unstamped duplicate row.
eq(findMissingStandingLessons([healGroup],
  [{ ...deletedRow, id: 'l_dup_old' }, { ...deletedRow, deletedAt: 1766000000000 }], healOpts).length, 0,
  'stamped tombstone blocks duplicate-row heal');

// --- 2/3. Dues fixtures -------------------------------------------------
const grp: any = { id: 'g1', name: 'G', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 600, pricePerSession: 150 };
const stu: any = { id: 's1', name: 'S', groupId: 'g1', bundleSize: 4, paymentDueTiming: 'on_completion' };
const lesson = (id: string, date: string, n: number, extra: any = {}): any => ({
  id, date, time: '17:00', groupId: 'g1', status: 'completed',
  sessionNumber: n, totalSessionsInPackage: 4,
  studentPayments: { s1: { paymentStatus: 'pending' } }, ...extra,
});

// --- 2. Upfront segment drop --------------------------------------------
// Sessions 1-4 done, next cycle started at session 2 (session 1 absent,
// never completed) in the SAME segment (no reset to 1 to split on).
{
  const lessons = [
    lesson('l1', '2026-11-02', 1), lesson('l2', '2026-11-09', 2),
    lesson('l3', '2026-11-16', 3), lesson('l4', '2026-11-23', 4),
    lesson('l5', '2026-12-07', 2), lesson('l6', '2026-12-14', 3),
  ];
  const upfront = { ...stu, paymentDueTiming: 'upfront' };
  const due = calculateDuePaymentCycles([upfront], [grp], lessons, []);
  eq(due.length, 2, `upfront: finished + started package both due, got ${JSON.stringify(due)}`);
  eq(due.map(d => d.amountDue), [600, 600], 'upfront current package due in full');
  eq(due[1].lessonIds, ['l5', 'l6'], 'upfront current chunk is the started lessons');
  // on_completion still waits for the current package to end.
  const dueOc = calculateDuePaymentCycles([stu], [grp], lessons, []);
  eq(dueOc.map(d => d.amountDue), [600], 'on_completion: only finished package due');
}

// --- 3. Biweekly student in a weekly group -------------------------------
// Mondays: 2026-11-09/23, 12-07/21 are week A; 11-02/16/30, 12-14 week B.
eq(isStudentMatchingLessonWeek('biweekly_a', '2026-11-09'), true, 'fixture: 11-09 is week A');
eq(isStudentMatchingLessonWeek('biweekly_a', '2026-11-16'), false, 'fixture: 11-16 is week B');
const biweekly = { ...stu, scheduleRecurrence: 'biweekly_a' };
{
  // 4 attended A lessons (one full cycle) interleaved with 4 off-week
  // B group lessons carrying no explicit attendance for her.
  const lessons = [
    lesson('b1', '2026-11-02', 1), lesson('a1', '2026-11-09', 1),
    lesson('b2', '2026-11-16', 2), lesson('a2', '2026-11-23', 2),
    lesson('b3', '2026-11-30', 3), lesson('a3', '2026-12-07', 3),
    lesson('b4', '2026-12-14', 4), lesson('a4', '2026-12-21', 4),
  ];
  const due = calculateDuePaymentCycles([biweekly], [grp], lessons, []);
  eq(due.length, 1, `biweekly dues: one cycle, got ${JSON.stringify(due)}`);
  eq(due[0].amountDue, 600, 'biweekly dues: off-week lessons not billed');
  eq(due[0].lessonIds, ['a1', 'a2', 'a3', 'a4'], 'biweekly dues: only her weeks count');
}
{
  // Explicit recorded attendance on an off-week lesson still counts:
  // 3 A lessons + 1 off-week lesson she actually attended = full cycle.
  const lessons = [
    lesson('a1', '2026-11-09', 1), lesson('a2', '2026-11-23', 2),
    lesson('a3', '2026-12-07', 3),
    lesson('b1', '2026-12-14', 4, { report: { studentAttendance: { s1: 'present' } } }),
  ];
  const due = calculateDuePaymentCycles([biweekly], [grp], lessons, []);
  eq(due.map(d => d.amountDue), [600], 'explicit off-week attendance still bills');
  // Same lessons without the explicit record: cycle not complete.
  const noExplicit = lessons.map(l => l.id === 'b1' ? { ...l, report: undefined } : l);
  eq(calculateDuePaymentCycles([biweekly], [grp], noExplicit, []).length, 0,
    'off-week lesson without explicit attendance does not complete the cycle');
}
// saveLessonReport roster wiring: groupSts filters off-week students
// (explicit attendance / named private student kept).
{
  const saveStart = app.indexOf('const saveLessonReport = useCallback');
  const saveSrc = app.slice(saveStart, app.indexOf('const cancelLesson', saveStart));
  assert.ok(saveSrc.includes('isLessonInStudentCycleWeek(s, targetLesson, report.studentAttendance)'),
    'saveLessonReport filters biweekly off-week students');
  checks++;
}

console.log(`sliceC20261225 ok (${checks} checks)`);
