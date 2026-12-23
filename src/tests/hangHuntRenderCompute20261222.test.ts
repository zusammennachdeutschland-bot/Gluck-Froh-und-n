/**
 * Hang hunt 2026-12-22 (render + compute slice): identity caches for
 * projection / day resolution, group-scoped cycle-scope cache key,
 * due-cycle prepared-collection cache, indexed package-progress
 * enrichment. Behaviour must be identical; only repeated work drops.
 */
import assert from 'node:assert/strict';
import { getProjectedLessonsForRange } from '../utils/scheduleUtils';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
import { resolveLessonCycleNumber } from '../utils/lessonUtils';
import {
  calculateDuePaymentCycles,
  enrichStudentsWithPackageProgress,
  getStudentCyclePricing,
} from '../utils/paymentUtils';

const groups: any[] = [
  { id: 'g1', name: 'Group One', type: 'online', scheduleDays: ['Saturday'], scheduleTime: '17:00',
    schedules: [{ day: 'Saturday', time: '17:00' }], monthlyPackagePrice: 1600, pricePerSession: 200, sessionCount: 8 },
  { id: 'g2', name: 'Group Two', type: 'online', scheduleDays: ['Sunday'], scheduleTime: '18:00',
    schedules: [{ day: 'Sunday', time: '18:00' }], monthlyPackagePrice: 800, pricePerSession: 200, sessionCount: 4 },
];
const students: any[] = [
  { id: 's1', name: 'Amina', groupId: 'g1' },
  { id: 's2', name: 'Omar', groupId: 'g1' },
  { id: 's3', name: 'Laila', groupId: 'g2' },
  { id: 's4', name: 'Solo' },
];
const lessons: any[] = [];
for (let w = 0; w < 40; w++) {
  const d = new Date(2026, 0, 3 + w * 7); // Saturdays
  lessons.push({ id: 'l' + w, groupId: 'g1', groupName: 'Group One',
    date: `2026-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`, time: '17:00', status: 'completed', type: 'online',
    report: { attendanceStatus: 'present', studentAttendance: w === 0 ? { s2: 'absent' } : {} } });
}
lessons.push({ id: 'solo1', studentName: 'Solo', date: '2026-01-05', time: '10:00', status: 'completed' });
lessons.push({ id: 'solo2', studentId: 's4', studentName: 'Other', date: '2026-01-06', time: '10:00', status: 'completed' });
const payments: any[] = [
  { id: 'p1', studentId: 's1', groupId: 'g1', status: 'paid', amountDue: 1600, amountPaid: 1600,
    lessonIds: lessons.slice(0, 8).map((l) => l.id), bundleSize: 8 },
];

// --- enrichStudentsWithPackageProgress == original brute force ---
const brute = (sts: any[], grps: any[], ls: any[], ps: any[]) => {
  const paid = new Map<string, Set<string>>();
  ps.forEach((p) => {
    if (p.status === 'paid' && p.lessonIds?.length && p.studentId) {
      if (!paid.has(p.studentId)) paid.set(p.studentId, new Set());
      p.lessonIds.forEach((id: string) => paid.get(p.studentId)!.add(id));
    }
  });
  return sts.map((st) => {
    const grp = grps.find((g) => g.id === st.groupId);
    const { cycleLength } = getStudentCyclePricing(st, grp);
    const paidIds = paid.get(st.id) || new Set<string>();
    const count = ls.filter((l) => {
      if (l.status !== 'completed') return false;
      const mg = grp ? l.groupId === grp.id : false;
      const ms = l.studentId ? l.studentId === st.id : (!!l.studentName && l.studentName === st.name);
      if (!mg && !ms) return false;
      const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || 'present';
      return att !== 'absent' && !paidIds.has(l.id);
    }).length;
    return { ...st, packageProgress: count === 0 ? 0 : (count % cycleLength || cycleLength), totalLessonsCount: cycleLength };
  });
};
assert.deepEqual(
  enrichStudentsWithPackageProgress(students, groups, lessons, payments),
  brute(students, groups, lessons, payments),
  'indexed enrichment matches brute force (absent, paid, name-only, id-only)',
);

// --- projection cache: same inputs, alternating ranges, copy isolation ---
const rangeA1 = getProjectedLessonsForRange('2026-12-26', '2026-12-26', groups, lessons, undefined, undefined, lessons);
const rangeB = getProjectedLessonsForRange('2026-12-26', '2027-01-16', groups, lessons, undefined, undefined, lessons);
const rangeA2 = getProjectedLessonsForRange('2026-12-26', '2026-12-26', groups, lessons, undefined, undefined, lessons);
assert.deepEqual(rangeA2.map((l) => l.id), rangeA1.map((l) => l.id), 'alternating ranges keep their own cache entry');
assert.ok(rangeB.length >= rangeA1.length, 'wider range projects at least as much');
rangeA1.push({ id: 'pollution' } as any);
const rangeA3 = getProjectedLessonsForRange('2026-12-26', '2026-12-26', groups, lessons, undefined, undefined, lessons);
assert.ok(!rangeA3.some((l) => l.id === 'pollution'), 'caller push cannot pollute projection cache');
// Length change busts the cache (push/splice guard).
const lessonsPlus = [...lessons];
const before = getProjectedLessonsForRange('2026-12-26', '2026-12-26', groups, lessonsPlus, undefined, undefined, lessonsPlus);
lessonsPlus.push({ id: 'extra', groupId: 'g2', groupName: 'Group Two', date: '2026-12-26', time: '09:00', status: 'scheduled' });
const after = getProjectedLessonsForRange('2026-12-26', '2026-12-26', groups, lessonsPlus, undefined, undefined, lessonsPlus);
assert.equal(after.length, before.length + 1, 'length change recomputes projection');

// --- getLessonsForDate cache: copy isolation + options separation ---
const day1 = getLessonsForDate('2026-01-03', lessons, groups, undefined, { students });
day1.push({ id: 'pollution' } as any);
const day2 = getLessonsForDate('2026-01-03', lessons, groups, undefined, { students });
assert.ok(!day2.some((l) => l.id === 'pollution'), 'caller push cannot pollute day cache');
assert.ok(day2.some((l) => l.id === 'l0'), 'explicit lesson resolves for its day');

// --- cycle scope: same group, different students, same numbering ---
const bigLessons: any[] = [];
for (let w = 0; w < 300; w++) {
  const d = new Date(2025, 0, 4 + w * 7);
  bigLessons.push({ id: 'b' + w, groupId: 'g1', groupName: 'Group One',
    date: `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`, time: '17:00', status: 'completed' });
}
const target = bigLessons[100];
const r1 = resolveLessonCycleNumber(target, bigLessons, { group: groups[0], student: students[0] });
const r2 = resolveLessonCycleNumber(target, bigLessons, { group: groups[0], student: students[1] });
assert.deepEqual(r2, r1, 'group scope numbering identical across students');

// --- due cycles: per-student (portal shape) == filtered all-student ---
const all = calculateDuePaymentCycles(students, groups, lessons, payments);
for (const st of students) {
  const one = calculateDuePaymentCycles([st], groups, lessons, payments)
    .filter((c) => c.studentId === st.id);
  const fromAll = all.filter((c) => c.studentId === st.id);
  assert.deepEqual(
    one.map((c) => [c.id, c.amountDue]).sort(),
    fromAll.map((c) => [c.id, c.amountDue]).sort(),
    `per-student due cycles match all-student for ${st.id}`,
  );
}
// Repeated call with same identities returns the shared result.
assert.equal(
  calculateDuePaymentCycles(students, groups, lessons, payments),
  calculateDuePaymentCycles(students, groups, lessons, payments),
  'due-cycle wrapper cache still shared',
);

console.log('hangHuntRenderCompute20261222: ok');
