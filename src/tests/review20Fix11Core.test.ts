import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { todayLocalDateStr } from '../services/teacherCommandExecutors';
import { findStandingConflictedSlots } from '../utils/scheduleUtils';
import {
  isHistoricalOrLockedLesson,
  resequenceScheduledLessonsAfterChange,
} from '../utils/lessonUtils';
import { reconcileGroupWeeklySessions } from '../services/zoomSessionStandardizer';
import type { Group, Lesson } from '../types';

// Review20 pass11 core fixes (5 P3, neighbours of Fix10 core):
// #1 Zoom reconcile main loop: two-phase claim (exact for all free
//    slots first, then guarded same-weekday fallback) — an
//    earlier-listed free slot no longer steals/moves a later free
//    slot's synced session and duplicates its series.
// #2 pending-only studentPayments entries (lesson + report) are
//    defaults, not a lock; paid/partial/exempted/positive still lock.
// #3 resequence preserves explicit manual lessons' totals by
//    default at every caller (no opt-in flag needed).
// #4 archiveGroup sweeps only explicit-auto unlocked lessons;
//    locked/manual/past scheduled lessons survive.
// #5 a group's own overlapping standing slots defer the
//    later-listed slot (occupant = own earlier slot).

console.log('--- Running Review20 Fix11 Core Tests ---');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  process.stdout.write(`✓ ${name}\n`);
}
const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return todayLocalDateStr(d);
}
function makeGroup(partial: Partial<Group> & { id: string }): Group {
  return {
    name: 'Gruppe Eins',
    grade: 'Grade 6',
    type: 'online',
    monthlyPackagePrice: 1600,
    sessionCount: 4,
    scheduleDays: ['Monday'],
    schedules: [{ day: 'Monday', time: '15:00' }],
    scheduleTime: '15:00',
    scheduleDayTimes: { Monday: '15:00' },
    lessonDurationMinutes: 60,
    color: '#3366cc',
    ...partial,
  } as Group;
}
function makeLesson(partial: Partial<Lesson> & { id: string }): Lesson {
  return {
    groupId: 'g1',
    groupName: 'Gruppe Eins',
    title: 'حصة',
    date: todayLocalDateStr(),
    time: '15:00',
    durationMinutes: 60,
    type: 'online',
    grade: 'Grade 6',
    sessionNumber: 1,
    totalSessionsInPackage: 4,
    status: 'scheduled',
    paymentStatus: 'pending',
    amountDue: 400,
    amountPaid: 0,
    ...partial,
  } as Lesson;
}
const satGroup = (times: string[], partial: Partial<Group> = {}) => makeGroup({
  id: 'g1', name: 'Mine',
  schedules: times.map((time) => ({ day: 'Saturday', time })),
  scheduleDays: ['Saturday'],
  ...partial,
});

/* ---------------------------------------------------------- #1 zoom main loop */
await check('pass11 #1: main loop exact claims first; earlier free slot cannot steal later slot session', () => {
  // Existing synced Sat 19:00 only; add Sat 17:00 listed FIRST.
  const before = reconcileGroupWeeklySessions({ group: satGroup(['19:00']), existingSessions: [] }).sessions;
  const sat19 = before.find((s) => !s.deleted && s.weekday === 6)!;
  const rec = reconcileGroupWeeklySessions({
    group: satGroup(['17:00', '19:00']),
    existingSessions: before,
  });
  const active = rec.sessions.filter((s) => !s.deleted && s.groupId === 'g1');
  assert.equal(active.length, 2, 'one session per slot, no duplicate');
  const kept19 = active.find((s) => s.startTime === '19:00')!;
  assert.equal(kept19.id, sat19.id, '19:00 slot keeps its own synced session');
  assert.equal(rec.updatedSessions.length, 0, '19:00 session not moved to 17:00');
  assert.equal(rec.addedSessions.length, 1, 'only the new 17:00 session is created');
  assert.equal(rec.addedSessions[0].startTime, '17:00');
  assert.equal(rec.archivedSessions.length, 0);

  // Moved slot, reversed pool order: sessions Sat 15:00 + Sat 19:00,
  // group now [17:00, 19:00] — the 17:00 fallback must take the
  // 15:00 series, never the free 19:00 one, whichever is first.
  const before2 = reconcileGroupWeeklySessions({ group: satGroup(['15:00', '19:00']), existingSessions: [] }).sessions;
  const sat15 = before2.find((s) => !s.deleted && s.startTime === '15:00')!;
  const sat19b = before2.find((s) => !s.deleted && s.startTime === '19:00')!;
  for (const poolOrder of [before2, [...before2].reverse()]) {
    const rec2 = reconcileGroupWeeklySessions({
      group: satGroup(['17:00', '19:00']),
      existingSessions: poolOrder,
    });
    const active2 = rec2.sessions.filter((s) => !s.deleted && s.groupId === 'g1');
    assert.equal(active2.length, 2);
    assert.equal(active2.find((s) => s.id === sat15.id)!.startTime, '17:00', 'moved series follows to 17:00');
    assert.equal(active2.find((s) => s.id === sat19b.id)!.startTime, '19:00', 'free series untouched');
    assert.equal(rec2.addedSessions.length, 0, 'no duplicate series');
    assert.equal(rec2.archivedSessions.length, 0);
  }

  // Single-to-single fallback (weekday+time changed) still works.
  const before3 = reconcileGroupWeeklySessions({ group: satGroup(['15:00']), existingSessions: [] }).sessions;
  const only = before3.find((s) => !s.deleted)!;
  const rec3 = reconcileGroupWeeklySessions({
    group: makeGroup({
      id: 'g1', name: 'Mine',
      schedules: [{ day: 'Monday', time: '17:00' }], scheduleDays: ['Monday'],
    }),
    existingSessions: before3,
  });
  const active3 = rec3.sessions.filter((s) => !s.deleted && s.groupId === 'g1');
  assert.equal(active3.length, 1);
  assert.equal(active3[0].id, only.id, 'single session moved, not duplicated');
  assert.equal(active3[0].weekday, 1);
  assert.equal(active3[0].startTime, '17:00');
});

/* ---------------------------------------------------------- #2 pending entries */
await check('pass11 #2: pending-only studentPayments do not lock; real payment data still locks', () => {
  const today = todayLocalDateStr();
  const base = makeLesson({ id: 'x', date: addDays(today, 7), isAutoGenerated: true });
  assert.equal(isHistoricalOrLockedLesson(base, today), false, 'plain future auto sweepable');

  const defaultShapes: Array<[string, Partial<Lesson>]> = [
    ['lesson pending/0', { studentPayments: { s1: { status: 'pending', amount: 0 } } as any }],
    ['lesson un-pay stamp', {
      studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 0, amountDue: 400 } } as any,
      paymentStatus: 'pending', amountPaid: 0,
    }],
    ['lesson not_paid/0', { studentPayments: { s1: { status: 'not_paid', amount: 0 } } as any }],
    ['lesson due/0', { studentPayments: { s1: { status: 'due', amount: 0 } } as any }],
    ['lesson two pending', {
      studentPayments: { s1: { status: 'pending', amount: 0 }, s2: { status: 'pending', amount: 0 } } as any,
    }],
    ['report pending/0', { report: { studentPayments: { s1: { status: 'pending', amount: 0 } } } as any }],
    ['report pending + default skeleton', {
      report: {
        paymentStatus: 'pending', homeworkStatus: 'assigned', amountPaid: 0,
        studentPayments: { s1: { status: 'pending', amount: 0 } },
      } as any,
    }],
  ];
  for (const [name, shape] of defaultShapes) {
    assert.equal(isHistoricalOrLockedLesson({ ...base, ...shape }, today), false, `${name} does not lock`);
  }

  const lockedShapes: Array<[string, Partial<Lesson>]> = [
    ['lesson paid', { studentPayments: { s1: { status: 'paid', amount: 400 } } as any }],
    ['lesson paid/0', { studentPayments: { s1: { status: 'paid', amount: 0 } } as any }],
    ['lesson partial', { studentPayments: { s1: { status: 'partial', amount: 100 } } as any }],
    ['lesson exempted', { studentPayments: { s1: { status: 'exempted', amount: 0 } } as any }],
    ['lesson pending but amount>0', { studentPayments: { s1: { status: 'pending', amount: 50 } } as any }],
    ['lesson pending + paidAt', { studentPayments: { s1: { status: 'pending', amount: 0, paidAt: today } } as any }],
    ['lesson one pending one paid', {
      studentPayments: { s1: { status: 'pending', amount: 0 }, s2: { status: 'paid', amount: 400 } } as any,
    }],
    ['report paid', { report: { studentPayments: { s1: { status: 'paid', amount: 400 } } } as any }],
    ['report pending but amountPaid>0', {
      report: { studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 10 } } } as any,
    }],
  ];
  for (const [name, shape] of lockedShapes) {
    assert.equal(isHistoricalOrLockedLesson({ ...base, ...shape }, today), true, `${name} locks`);
  }
});

/* ---------------------------------------------------------- #3 resequence default */
await check('pass11 #3: resequence preserves manual totals by default (8-cycle + per-lesson)', () => {
  const today = todayLocalDateStr();
  // Cancel-a-neighbour in an 8-cycle, NO preserve flag (the ~15
  // callers that omitted it): makeup keeps its 1-session package;
  // the auto tail still compacts.
  const group8 = makeGroup({ id: 'g1', sessionCount: 8 });
  const lessons = [
    makeLesson({ id: 'a1', date: addDays(today, 1), isAutoGenerated: true, sessionNumber: 1, totalSessionsInPackage: 8 }),
    makeLesson({ id: 'a2', date: addDays(today, 2), isAutoGenerated: true, sessionNumber: 2, totalSessionsInPackage: 8, status: 'cancelled' }),
    makeLesson({ id: 'mk', date: addDays(today, 3), isAutoGenerated: false, sessionNumber: 3, totalSessionsInPackage: 1 }),
    makeLesson({ id: 'a4', date: addDays(today, 4), isAutoGenerated: true, sessionNumber: 4, totalSessionsInPackage: 8 }),
  ];
  const out = resequenceScheduledLessonsAfterChange(lessons, lessons[1], { group: group8, students: [] });
  assert.equal(out.find((l) => l.id === 'mk')!.totalSessionsInPackage, 1, 'makeup package size kept without flag');
  assert.equal(out.find((l) => l.id === 'a4')!.sessionNumber, 2, 'auto tail compacts; makeup 3/1 not counted (Review22)');
  assert.equal(out.find((l) => l.id === 'a4')!.totalSessionsInPackage, 8);

  // Plain resequence (delete/move/complete shape): manual number
  // AND total kept; auto total normalized.
  const plain = resequenceScheduledLessonsAfterChange(
    [
      makeLesson({ id: 'mk2', date: addDays(today, 3), isAutoGenerated: false, sessionNumber: 3, totalSessionsInPackage: 1 }),
      makeLesson({ id: 'au2', date: addDays(today, 4), isAutoGenerated: true, sessionNumber: 2, totalSessionsInPackage: 1 }),
    ],
    { groupId: 'g1' },
    { group: group8, students: [] },
  );
  assert.equal(plain.find((l) => l.id === 'mk2')!.sessionNumber, 3, 'manual number kept');
  assert.equal(plain.find((l) => l.id === 'mk2')!.totalSessionsInPackage, 1, 'manual total kept');
  assert.equal(plain.find((l) => l.id === 'au2')!.totalSessionsInPackage, 8, 'auto total normalized');

  // Per-lesson group: manual lesson is not forced to 1/1.
  const perLesson = makeGroup({ id: 'g1', sessionCount: 1, paymentCycle: 'per_lesson' as any });
  const outPl = resequenceScheduledLessonsAfterChange(
    [
      makeLesson({ id: 'mk3', date: addDays(today, 3), isAutoGenerated: false, sessionNumber: 3, totalSessionsInPackage: 1 }),
      makeLesson({ id: 'au3', date: addDays(today, 4), isAutoGenerated: true, sessionNumber: 5, totalSessionsInPackage: 8 }),
    ],
    { groupId: 'g1' },
    { group: perLesson, students: [] },
  );
  assert.equal(outPl.find((l) => l.id === 'mk3')!.sessionNumber, 3, 'per-lesson manual number kept');
  assert.equal(outPl.find((l) => l.id === 'mk3')!.totalSessionsInPackage, 1);
  assert.equal(outPl.find((l) => l.id === 'au3')!.sessionNumber, 1, 'per-lesson auto forced 1');
  assert.equal(outPl.find((l) => l.id === 'au3')!.totalSessionsInPackage, 1);

  // Legacy undefined flag: old behaviour without the opt-in flag,
  // preserved with it (Fix10 partial, unchanged).
  const legacy = [makeLesson({ id: 'lg', date: addDays(today, 3), sessionNumber: 3, totalSessionsInPackage: 1 })];
  delete (legacy[0] as any).isAutoGenerated;
  const outLegacy = resequenceScheduledLessonsAfterChange(legacy, { groupId: 'g1' }, { group: group8, students: [] });
  assert.equal(outLegacy[0].totalSessionsInPackage, 8, 'legacy undefined normalized without flag');
  const outLegacyFlag = resequenceScheduledLessonsAfterChange(legacy, { groupId: 'g1' }, {
    group: group8, students: [], preserveNonAutoTotals: true,
  });
  assert.equal(outLegacyFlag[0].totalSessionsInPackage, 1, 'legacy undefined preserved with flag');
});

/* ---------------------------------------------------------- #4 archiveGroup */
await check('pass11 #4: archiveGroup sweeps only explicit-auto unlocked lessons', () => {
  const app = read('src/context/AppContext.tsx');
  const archive = app.slice(app.indexOf('const archiveGroup = useCallback'), app.indexOf('const cascadeDeleteGroup'));
  assert.ok(
    archive.includes('l.isAutoGenerated && !(l as any).restoredAt && !isHistoricalOrLockedLesson(l, archiveTodayStr)'),
    'archive sweep exempts manual + locked (incl. past) lessons',
  );
  assert.ok(!archive.includes("l.status === 'scheduled' && !l.deleted) {"),
    'unguarded archive sweep gone');
  // The helper half: past / paid / report-bearing scheduled lock.
  const today = todayLocalDateStr();
  const base = makeLesson({ id: 'x', date: addDays(today, 7), isAutoGenerated: true });
  assert.equal(isHistoricalOrLockedLesson(base, today), false, 'future plain auto sweepable on archive');
  assert.equal(isHistoricalOrLockedLesson({ ...base, date: addDays(today, -1) }, today), true, 'past scheduled kept');
  assert.equal(isHistoricalOrLockedLesson({ ...base, paymentStatus: 'paid', amountPaid: 400 }, today), true, 'prepaid kept');
  assert.equal(isHistoricalOrLockedLesson({ ...base, report: { quizScore: 8 } as any }, today), true, 'report-bearing kept');
});

/* ---------------------------------------------------------- #5 own-group slots */
await check('pass11 #5: own overlapping standing slots defer the later slot; no duplicate series', () => {
  const mine = satGroup(['17:00', '17:30']);
  const conflicted = findStandingConflictedSlots(mine, [mine]);
  assert.equal(conflicted.length, 1, 'later own slot deferred');
  assert.equal(conflicted[0].time, '17:30');
  assert.equal(conflicted[0].weekday, 6);
  assert.equal(conflicted[0].occupantGroupId, 'g1', 'occupant is the own group');
  assert.equal(conflicted[0].occupantName, 'Mine');
  assert.equal(conflicted[0].occupantTime, '17:00');

  // Back-to-back and exact duplicates are not conflicts.
  assert.equal(findStandingConflictedSlots(satGroup(['17:00', '18:00']), []).length, 0, 'back-to-back free');
  assert.equal(findStandingConflictedSlots(satGroup(['17:00', '17:00']), []).length, 0, 'exact duplicate is one slot');
  // Three mutually overlapping: both later slots defer to the first.
  const triple = findStandingConflictedSlots(satGroup(['17:00', '17:30', '17:45']), []);
  assert.deepEqual(triple.map((s) => s.time), ['17:30', '17:45']);
  assert.ok(triple.every((s) => s.occupantTime === '17:00'));

  // Cross-group deferral unchanged.
  const other = makeGroup({
    id: 'g2', name: 'Other',
    schedules: [{ day: 'Saturday', time: '17:30' }], scheduleDays: ['Saturday'],
  });
  const cross = findStandingConflictedSlots(satGroup(['17:00']), [other]);
  assert.equal(cross.length, 1);
  assert.equal(cross[0].occupantGroupId, 'g2');

  // End to end: reconcile with the own-slot deferral creates ONE
  // series (17:00), none for the slot that can never hold lessons.
  const rec = reconcileGroupWeeklySessions({
    group: mine,
    existingSessions: [],
    deferredSlots: conflicted.map((s) => ({ weekday: s.weekday, startTime: s.time })),
  });
  const active = rec.sessions.filter((s) => !s.deleted && s.groupId === 'g1');
  assert.equal(active.length, 1, 'only the first own slot gets a series');
  assert.equal(active[0].startTime, '17:00');
  assert.equal(rec.addedSessions.length, 1);
});

console.log(`\nReview20 Fix11 Core: ${passed} checks passed.`);
