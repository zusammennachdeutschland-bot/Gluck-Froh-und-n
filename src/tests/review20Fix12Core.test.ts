import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { todayLocalDateStr } from '../services/teacherCommandExecutors';
import { findStandingConflictedSlots } from '../utils/scheduleUtils';
import {
  checkOverlapIncludingSameGroup,
  isSurvivingSameGroupLesson,
  resequenceScheduledLessonsAfterChange,
} from '../utils/lessonUtils';
import { reconcileGroupWeeklySessions } from '../services/zoomSessionStandardizer';
import type { Group, Lesson } from '../types';

// Review20 pass12 core fixes (5 P3, neighbours of Fix11 core):
// #1 own-slot deferral does not chain through already-deferred
//    slots — a materializable slot keeps its Zoom/Calendar series.
// #2 boot healing exempts explicit manual / completed / cancelled /
//    past lessons, and resequence preserves history totals, so
//    Fix11 #3 survives restart and cycle-size changes.
// #3 archiveGroup soft-deletes the group's weekly sessions like
//    deleteGroup, so the remote series is cleaned up while archived.
// #4 exact/fallback session claims prefer remote-bearing/synced
//    sessions over pool order — a pending duplicate twin can no
//    longer archive the live series.
// #5 materialized-collision deferral counts own-group surviving
//    occupants (2+-date threshold kept).

console.log('--- Running Review20 Fix12 Core Tests ---');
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

/* ---------------------------------------------------------- #1 deferral chain */
await check('pass12 #1: own-slot deferral does not chain through deferred slots', () => {
  // Sat 17:00 + 17:30 + 18:00 (60 min): generation creates 17:00
  // and the back-to-back 18:00; only 17:30 defers.
  const mine = satGroup(['17:00', '17:30', '18:00']);
  const conflicted = findStandingConflictedSlots(mine, [mine]);
  assert.deepEqual(conflicted.map((s) => s.time), ['17:30'], '18:00 is materializable, not deferred');
  assert.equal(conflicted[0].occupantTime, '17:00');

  // End to end: reconcile creates series for BOTH free slots.
  const rec = reconcileGroupWeeklySessions({
    group: mine,
    existingSessions: [],
    deferredSlots: conflicted.map((s) => ({ weekday: s.weekday, startTime: s.time })),
  });
  const active = rec.sessions.filter((s) => !s.deleted && s.groupId === 'g1');
  assert.deepEqual(active.map((s) => s.startTime).sort(), ['17:00', '18:00'], 'both materializable slots get a series');

  // Cross-deferred earlier slot: other group Sat 16:30 (to 17:30),
  // own 17:00 deferred cross-group, own 17:30 back-to-back with
  // the occupant is free — not deferred as "own" against 17:00.
  const other = makeGroup({
    id: 'g2', name: 'Other',
    schedules: [{ day: 'Saturday', time: '16:30' }], scheduleDays: ['Saturday'],
  });
  const cross = findStandingConflictedSlots(satGroup(['17:00', '17:30']), [other]);
  assert.deepEqual(cross.map((s) => s.time), ['17:00'], 'only the cross-blocked slot defers');
  assert.equal(cross[0].occupantGroupId, 'g2');

  // Still deferred when a NON-deferred earlier slot truly blocks:
  // 17:00 + 17:30 + 17:45 all overlap the free 17:00.
  const triple = findStandingConflictedSlots(satGroup(['17:00', '17:30', '17:45']), []);
  assert.deepEqual(triple.map((s) => s.time), ['17:30', '17:45']);
  assert.ok(triple.every((s) => s.occupantTime === '17:00'));

  // Exact duplicate of a cross-deferred slot still defers (same
  // collision), duplicate of a free slot stays free.
  const dupDeferred = findStandingConflictedSlots(satGroup(['17:00', '17:00']), [other]);
  // Integrator: exact duplicate slots dedupe to one slot upstream, so
  // the single remaining slot is the one that hits the cross occupant.
  assert.equal(dupDeferred.length, 1, 'deduped duplicate hits the cross occupant');
  assert.equal(findStandingConflictedSlots(satGroup(['17:00', '17:00']), []).length, 0);
});

/* ---------------------------------------------------------- #2 boot healing */
await check('pass12 #2: boot heal exempts manual/history; resequence preserves their totals', () => {
  const app = read('src/context/AppContext.tsx');
  const heal = app.slice(app.indexOf('One-time startup healing'), app.indexOf('Authoritative full-history lessons snapshot'));
  assert.ok(heal.includes('if (l.isAutoGenerated === false) return l;'), 'explicit manual exempt from heal map');
  assert.ok(
    heal.includes("if (l.status === 'completed' || l.status === 'cancelled') return l;"),
    'completed/cancelled exempt from heal map',
  );
  assert.ok(heal.includes('< bootHealTodayStr) return l;'), 'past lessons exempt from heal map');
  assert.ok(heal.includes('todayStr: bootHealTodayStr'), 'boot resequence preserves past totals');

  const today = todayLocalDateStr();
  const group8 = makeGroup({ id: 'g1', sessionCount: 8 });
  // Cycle changed 4 -> 8: completed 3-of-4 history, past scheduled
  // 4-of-4, manual makeup 3-of-1 and a future auto lesson (stale
  // total 4, must normalize to 8) through the boot resequence shape.
  const lessons = [
    makeLesson({ id: 'hist', date: addDays(today, -14), status: 'completed', isAutoGenerated: true, sessionNumber: 3, totalSessionsInPackage: 4 }),
    makeLesson({ id: 'past', date: addDays(today, -7), status: 'scheduled', isAutoGenerated: true, sessionNumber: 4, totalSessionsInPackage: 4 }),
    makeLesson({ id: 'mk', date: addDays(today, 3), isAutoGenerated: false, sessionNumber: 3, totalSessionsInPackage: 1 }),
    makeLesson({ id: 'au', date: addDays(today, 4), isAutoGenerated: true, sessionNumber: 5, totalSessionsInPackage: 4 }),
  ];
  const out = resequenceScheduledLessonsAfterChange(lessons, { groupId: 'g1' }, {
    group: group8, students: [], todayStr: today,
  });
  assert.equal(out.find((l) => l.id === 'hist')!.totalSessionsInPackage, 4, 'completed history keeps 3-of-4');
  assert.equal(out.find((l) => l.id === 'hist')!.sessionNumber, 3);
  assert.equal(out.find((l) => l.id === 'past')!.totalSessionsInPackage, 4, 'past lesson keeps taught-under total');
  assert.equal(out.find((l) => l.id === 'mk')!.totalSessionsInPackage, 1, 'makeup keeps 3-of-1 across restart');
  assert.equal(out.find((l) => l.id === 'mk')!.sessionNumber, 3);
  assert.equal(out.find((l) => l.id === 'au')!.totalSessionsInPackage, 8, 'future auto still normalized');

  // Completed preservation holds at every caller (no todayStr).
  const outNoToday = resequenceScheduledLessonsAfterChange(lessons, { groupId: 'g1' }, {
    group: group8, students: [],
  });
  assert.equal(outNoToday.find((l) => l.id === 'hist')!.totalSessionsInPackage, 4, 'completed total preserved without todayStr');

  // Per-lesson group: completed/manual numbers are not forced 1/1;
  // future auto still is.
  const perLesson = makeGroup({ id: 'g1', sessionCount: 1, paymentCycle: 'per_lesson' as any });
  const outPl = resequenceScheduledLessonsAfterChange(
    [
      makeLesson({ id: 'plHist', date: addDays(today, -7), status: 'completed', isAutoGenerated: true, sessionNumber: 3, totalSessionsInPackage: 4 }),
      makeLesson({ id: 'plMk', date: addDays(today, 3), isAutoGenerated: false, sessionNumber: 3, totalSessionsInPackage: 1 }),
      makeLesson({ id: 'plAu', date: addDays(today, 4), isAutoGenerated: true, sessionNumber: 5, totalSessionsInPackage: 8 }),
    ],
    { groupId: 'g1' },
    { group: perLesson, students: [], todayStr: today },
  );
  assert.equal(outPl.find((l) => l.id === 'plHist')!.sessionNumber, 3, 'per-lesson history number kept');
  assert.equal(outPl.find((l) => l.id === 'plHist')!.totalSessionsInPackage, 4, 'per-lesson history total kept');
  assert.equal(outPl.find((l) => l.id === 'plMk')!.sessionNumber, 3, 'per-lesson manual number kept');
  assert.equal(outPl.find((l) => l.id === 'plAu')!.sessionNumber, 1, 'per-lesson future auto forced 1');
  assert.equal(outPl.find((l) => l.id === 'plAu')!.totalSessionsInPackage, 1);
});

/* ---------------------------------------------------------- #3 archive sessions */
await check('pass12 #3: archiveGroup soft-deletes weekly sessions; restore recreates', () => {
  const app = read('src/context/AppContext.tsx');
  const archive = app.slice(app.indexOf('const archiveGroup = useCallback'), app.indexOf('const cascadeDeleteGroup'));
  assert.ok(
    archive.includes('groupWeeklySessionsRef.current.some((s) => s.groupId === id && !s.deleted)'),
    'archive checks for live weekly sessions',
  );
  assert.ok(
    archive.includes('s.groupId === id ? sanitizeZoomRecordForStorage(wrapDeletion(s as any) as GroupWeeklySession) : s'),
    'archive soft-deletes sessions exactly like deleteGroup',
  );
  assert.ok(archive.includes("autoSyncEngine.notifyMutation('groupWeeklySessions', id)"), 'archive notifies sync');

  // Reconcile's archived branch (the shape archive now mirrors)
  // soft-archives every active session; un-archiving recreates a
  // fresh pending session instead of resurrecting the deleted one.
  const before = reconcileGroupWeeklySessions({ group: satGroup(['17:00']), existingSessions: [] }).sessions;
  const live = before.find((s) => !s.deleted)!;
  const syncedLive = { ...live, syncState: 'synced' as const, meetingSource: 'zoom_api' as const, zoomMeetingId: '123456', googleCalendarEventId: 'evt1' };
  const archivedRec = reconcileGroupWeeklySessions({
    group: satGroup(['17:00'], { status: 'archived' } as any),
    existingSessions: [syncedLive],
  });
  assert.equal(archivedRec.archivedSessions.length, 1, 'archived group sessions soft-archived');
  assert.equal(archivedRec.sessions.filter((s) => !s.deleted && s.groupId === 'g1').length, 0, 'no live series while archived');

  const restored = reconcileGroupWeeklySessions({
    group: satGroup(['17:00']),
    existingSessions: archivedRec.sessions,
  });
  const restoredActive = restored.sessions.filter((s) => !s.deleted && s.groupId === 'g1');
  assert.equal(restoredActive.length, 1, 'restore recreates one session');
  assert.equal(restored.addedSessions.length, 1, 'recreated as a new pending session');
});

/* ---------------------------------------------------------- #4 duplicate claim */
await check('pass12 #4: duplicate claims prefer remote-bearing/synced over pool order', () => {
  const base = reconcileGroupWeeklySessions({ group: satGroup(['17:00']), existingSessions: [] })
    .sessions.find((s) => !s.deleted)!;
  const pending = {
    ...base, id: 'pending_twin', syncState: 'pending' as const, meetingSource: 'manual' as const,
    zoomMeetingId: undefined, zoomJoinUrl: undefined, googleCalendarEventId: undefined,
  };
  const synced = {
    ...base, id: 'synced_twin', syncState: 'synced' as const, meetingSource: 'zoom_api' as const,
    zoomMeetingId: '987654', zoomJoinUrl: 'https://zoom.us/j/987654', googleCalendarEventId: 'evt9',
  };
  for (const poolOrder of [[pending, synced], [synced, pending]]) {
    const rec = reconcileGroupWeeklySessions({ group: satGroup(['17:00']), existingSessions: poolOrder as any });
    const active = rec.sessions.filter((s) => !s.deleted && s.groupId === 'g1');
    assert.equal(active.length, 1, 'one session survives the duplicate');
    assert.equal(active[0].id, 'synced_twin', 'live series kept regardless of pool order');
    assert.equal((active[0] as any).zoomMeetingId, '987654');
    assert.deepEqual(rec.archivedSessions.map((s) => s.id), ['pending_twin'], 'pending twin archived');
    assert.equal(rec.addedSessions.length, 0, 'no replacement series minted');
  }

  // Remote-bearing beats merely-synced; calendar-only counts remote.
  const syncedNoRemote = { ...pending, id: 'synced_no_remote', syncState: 'synced' as const };
  const calendarOnly = {
    ...pending, id: 'calendar_only', syncState: 'needs_update' as const, googleCalendarEventId: 'evtOnly',
  };
  const recCal = reconcileGroupWeeklySessions({
    group: satGroup(['17:00']), existingSessions: [syncedNoRemote, calendarOnly] as any,
  });
  assert.equal(
    recCal.sessions.find((s) => !s.deleted && s.groupId === 'g1')!.id,
    'calendar_only',
    'remote-bearing session preferred over synced-without-remote',
  );

  // Fallback (moved slot) duplicates: slot now Sat 19:00, both
  // twins sit at Sat 17:00 — the synced one moves, pending archives.
  const recMoved = reconcileGroupWeeklySessions({
    group: satGroup(['19:00']), existingSessions: [pending, synced] as any,
  });
  const movedActive = recMoved.sessions.filter((s) => !s.deleted && s.groupId === 'g1');
  assert.equal(movedActive.length, 1);
  assert.equal(movedActive[0].id, 'synced_twin', 'fallback claims the live series');
  assert.equal(movedActive[0].startTime, '19:00');
  assert.deepEqual(recMoved.archivedSessions.map((s) => s.id), ['pending_twin']);

  // Deferred-slot exact duplicates: the synced session is the one
  // preserved byte-for-byte, the pending twin is archived.
  const recDeferred = reconcileGroupWeeklySessions({
    group: satGroup(['17:00']),
    existingSessions: [pending, synced] as any,
    deferredSlots: [{ weekday: 6, startTime: '17:00' }],
  });
  const deferredActive = recDeferred.sessions.filter((s) => !s.deleted && s.groupId === 'g1');
  assert.equal(deferredActive.length, 1);
  assert.equal(deferredActive[0].id, 'synced_twin', 'deferred pre-claim keeps the live series');
  assert.equal(recDeferred.addedSessions.length, 0);
});

/* ---------------------------------------------------------- #5 materialized own */
await check('pass12 #5: materialized deferral counts own surviving occupants, threshold kept', () => {
  const app = read('src/context/AppContext.tsx');
  const compute = app.slice(
    app.indexOf('const computeDeferredExternalSlots'),
    app.indexOf('const reconcileGroupSessionsState'),
  );
  assert.ok(!compute.includes('l.groupId !== group.id\n          && l.status'), 'own-group exclusion gone');
  assert.ok(compute.includes('isSurvivingSameGroupLesson(l, formatLocalDate(todayForProbe)'), 'own occupants must be surviving');
  assert.ok(compute.includes('checkOverlapIncludingSameGroup(probe, l)'), 'same-group overlap probe used');
  assert.ok(compute.includes('collisionDates.size >= 2'), '2+-date threshold kept (one-off makeup never defers)');

  // Helper semantics the probe relies on: a recurring manual
  // series at Sat 17:30 blocks a new Sat 18:00 slot on each date;
  // a stale unlocked auto lesson does not; a locked auto does.
  const today = todayLocalDateStr();
  const probeFor = (date: string) => ({
    id: 'deferred_slot_probe', groupId: 'g1', date, time: '18:00',
    durationMinutes: 60, status: 'scheduled' as const,
  });
  const manualSeries = [7, 14].map((offset) => makeLesson({
    id: `mk${offset}`, date: addDays(today, offset), time: '17:30', isAutoGenerated: false,
  }));
  for (const mk of manualSeries) {
    assert.equal(isSurvivingSameGroupLesson(mk, today, false), true, 'manual series survives');
    assert.equal(checkOverlapIncludingSameGroup(probeFor(mk.date), mk), true, 'manual 17:30 overlaps 18:00 slot');
  }
  const staleAuto = makeLesson({
    id: 'stale', date: addDays(today, 7), time: '17:30', isAutoGenerated: true,
  });
  assert.equal(isSurvivingSameGroupLesson(staleAuto, today, false), false, 'stale auto does not defer');
  const lockedAuto = { ...staleAuto, id: 'locked', paymentStatus: 'paid' as const, amountPaid: 400 };
  assert.equal(isSurvivingSameGroupLesson(lockedAuto, today, false), true, 'locked auto occupant counts');
  // Exact same slot is the slot's own lesson, never an occupant.
  const ownSlotLesson = makeLesson({
    id: 'own', date: addDays(today, 7), time: '18:00', isAutoGenerated: false,
  });
  assert.equal(checkOverlapIncludingSameGroup(probeFor(ownSlotLesson.date), ownSlotLesson), false);
});

console.log(`\nReview20 Fix12 Core: ${passed} checks passed.`);
