import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  assignSessionNumberForNewLesson,
  getLessonSessionNumber,
  resolveLessonCycleNumber,
} from '../utils/lessonUtils';
import { Group, Lesson } from '../types';

// Abdo 2026-12-19: "رقم الحصة بتاعت السايكل بيتغير" — the cycle session
// number kept changing. Two stored-number rewrite paths caused it:
//  1. AppContext.saveLessonReport fell back to the chronological
//     resolver (cycleRes.sessionNumber) when the caller passed no
//     explicit number, overwriting the stored number at save time
//     whenever the list had shifted (cancel/delete/restore/backdate/
//     prune before the lesson). It also re-anchored the group on
//     every save whose stored number differed from the recomputation.
//  2. generateGroupScheduleLessons numbered new lessons from the
//     LATEST lesson overall (up to 52 generated weeks out), so a
//     near gap-fill got a far-tail number that sticky resequence
//     then kept forever.

const group = {
  id: 'grp_stable',
  name: 'Stable Group',
  grade: 'Grade 9',
  type: 'online',
  sessionCount: 4,
  startingSessionNumber: 1,
  paymentCycle: 'monthly',
  paymentModel: 'package',
  monthlyPackagePrice: 1200,
  scheduleDays: ['Saturday'],
  scheduleTime: '17:00',
} as Group;

const makeLesson = (overrides: Partial<Lesson> & { id: string; date: string }): Lesson => ({
  groupId: 'grp_stable',
  groupName: 'Stable Group',
  title: 'Stable Group Lektion',
  time: '17:00',
  durationMinutes: 60,
  type: 'online',
  grade: 'Grade 9',
  sessionNumber: 1,
  totalSessionsInPackage: 4,
  status: 'scheduled',
  paymentStatus: 'pending',
  amountDue: 300,
  amountPaid: 0,
  ...overrides,
} as Lesson);

// 1. Stored number wins over the chronological recomputation — this is
//    the value saveLessonReport must write back unchanged.
{
  const lessons = [
    makeLesson({ id: 'l1', date: '2026-12-05', status: 'completed', sessionNumber: 1 }),
    makeLesson({ id: 'l2', date: '2026-12-12', status: 'cancelled', sessionNumber: 2 }),
    // Legacy un-compacted stored number: resolver says 2, stored is 3.
    makeLesson({ id: 'l3', date: '2026-12-19', status: 'scheduled', sessionNumber: 3 }),
  ];
  assert.equal(resolveLessonCycleNumber(lessons[2], lessons, { group }).sessionNumber, 2);
  assert.equal(
    getLessonSessionNumber(lessons[2], lessons, { group }),
    3,
    'stored session number must survive a report save unchanged',
  );
}

// 2. Gap-fill generation numbers at its own slot: a deleted #3 keeps
//    its number, so regenerating that slot takes 3 again — not a
//    number continuing after the far-future generated tail.
{
  const existing = [
    makeLesson({ id: 'g1', date: '2026-12-05', status: 'completed', sessionNumber: 1 }),
    makeLesson({ id: 'g2', date: '2026-12-12', status: 'completed', sessionNumber: 2 }),
    makeLesson({ id: 'g3', date: '2026-12-19', status: 'scheduled', sessionNumber: 3, deleted: true }),
    makeLesson({ id: 'g4', date: '2026-12-26', status: 'scheduled', sessionNumber: 4 }),
    makeLesson({ id: 'g5', date: '2027-01-02', status: 'scheduled', sessionNumber: 1 }),
    makeLesson({ id: 'g6', date: '2027-01-09', status: 'scheduled', sessionNumber: 2 }),
  ];
  const probe = makeLesson({ id: 'g3_new', date: '2026-12-19', status: 'scheduled', sessionNumber: 0 });
  assert.equal(
    assignSessionNumberForNewLesson(probe, existing, { group }),
    3,
    'gap-fill must take the freed slot number, not continue after the tail',
  );
}

// 3. Sequential generation still continues 3 -> 4 -> 1 -> 2.
{
  const existing = [
    makeLesson({ id: 's1', date: '2026-12-05', status: 'completed', sessionNumber: 2 }),
    makeLesson({ id: 's2', date: '2026-12-12', status: 'completed', sessionNumber: 3 }),
  ];
  const created: Lesson[] = [];
  for (const date of ['2026-12-19', '2026-12-26', '2027-01-02']) {
    const probe = makeLesson({ id: `new_${date}`, date, status: 'scheduled', sessionNumber: 0 });
    const n = assignSessionNumberForNewLesson(probe, [...existing, ...created], { group });
    created.push({ ...probe, sessionNumber: n });
  }
  assert.deepEqual(created.map((l) => l.sessionNumber), [4, 1, 2]);
}

// 4. Source pins: the two rewrite paths stay fixed.
{
  const appContext = readFileSync(new URL('../context/AppContext.tsx', import.meta.url), 'utf8');
  assert.ok(
    appContext.includes('const storedSessionNumber = getLessonSessionNumber(targetLesson, fullLessonsForCycle'),
    'saveLessonReport must resolve the stored number',
  );
  assert.ok(
    appContext.includes(': storedSessionNumber);'),
    'saveLessonReport fallback must be the stored number, not cycleRes',
  );
  assert.ok(
    !appContext.includes('sessionNumber !== cycleRes.sessionNumber'),
    'save must not re-anchor merely because stored differs from recomputation',
  );
  assert.ok(
    appContext.includes('sessionNumber !== storedSessionNumber'),
    're-anchor only on an explicit change from the stored number',
  );
  assert.ok(
    !appContext.includes('sessionSequenceAnchor'),
    'generator must not number from the latest far-future lesson',
  );
  assert.ok(
    appContext.includes('assignSessionNumberForNewLesson(\n                { id: `l_auto_${targetGroup.id}_${dateStr}_${sessionTime.replace'),
    'generator must number each lesson at its own slot',
  );
}

console.log('✅ cycleSessionNumberStable20261219: all checks passed');
