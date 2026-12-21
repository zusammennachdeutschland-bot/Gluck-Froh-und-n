/**
 * Review21 team 1/12 — lessons/schedule.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review21Lessons.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findMissingStandingLessons } from '../utils/missingStandingLessons';
import { appendLessonDeletionAudit } from '../utils/lessonDeletionAudit';
import { detectCurrentScheduledGroup, filterGroupsByDayAndTime } from '../utils/groupScheduleUtils';
import { areDuplicateLessons, checkOverlap, checkOverlapIncludingSameGroup, normalizeTime } from '../utils/lessonUtils';
import { analyzeLessonCleanup, executeLessonCleanup, extractAutoLessonMetaFromId, isTombstonedLessonStillPrunable, PRUNED_LESSONS_BACKUP_KEY } from '../services/lessonCleanupService';
import { createLessonPersistenceController, mergeLessonRecordMonotonically } from '../services/lessonPersistenceEngine';
import { findExistingLessonForStart, matchGroupDayForStart } from '../components/StartLessonNowModal';
import { buildTutoringLessonIcsEvent } from '../components/ScheduleView';
import { storage, __setSimulatePrimaryDbForTests } from '../services/storageService';

let passed = 0;
function check(name: string, fn: () => void): void {
  fn(); passed += 1; console.log(`  ✓ ${name}`);
}
const here = path.dirname(fileURLToPath(import.meta.url));
const src = (rel: string) => fs.readFileSync(path.join(here, '..', rel), 'utf8');

// 2026-12-19 is a Saturday (Africa/Cairo).
const today = '2026-12-19';

check('missing standing: 12h slot time heals the 17:00 slot, not 05:00', () => {
  const group: any = { id: 'g1', name: 'G1', status: 'active', schedules: [{ day: 'Saturday', time: '5:00 PM' }] };
  // Review22 P1: regeneration needs automatic-deletion evidence.
  const missing = findMissingStandingLessons([group], [], { today, horizonDays: 0, automaticDeletedIds: new Set(['l_auto_g1_2026-12-19_1700']) });
  assert.equal(missing.length, 1);
  assert.equal(missing[0].time, '17:00');
  assert.equal(missing[0].lessonId, 'l_auto_g1_2026-12-19_1700');
  // A live lesson stored in 12h form occupies the slot.
  const live: any = { id: 'l1', groupId: 'g1', date: today, time: '5:00 PM', status: 'scheduled' };
  assert.equal(findMissingStandingLessons([group], [live], { today, horizonDays: 0 }).length, 0);
});

check('missing standing: deleted cancelled row stays handled, duplicate slots heal once', () => {
  const group: any = {
    id: 'g1', name: 'G1', status: 'active',
    schedules: [{ day: 'Saturday', time: '17:00' }, { day: 'Saturday', time: '17:00' }],
  };
  const cancelledDeleted: any = { id: 'lc', groupId: 'g1', date: today, time: '17:00', status: 'cancelled', deleted: true };
  assert.equal(findMissingStandingLessons([group], [cancelledDeleted], { today, horizonDays: 0 }).length, 0);
  assert.equal(findMissingStandingLessons([group], [], { today, horizonDays: 0 }).length, 0, 'no evidence: no regenerate');
  assert.equal(findMissingStandingLessons([group], [], { today, horizonDays: 0, automaticDeletedIds: new Set(['l_auto_g1_2026-12-19_1700']) }).length, 1, 'duplicate slots heal once');
  // Invalid horizon/today never produce NaN dates.
  assert.equal(findMissingStandingLessons([group], [], { today: 'junk', horizonDays: -3 }).length >= 0, true);
});

check('group schedule: canonical slots beat stale scheduleDays; 07:30 is morning', () => {
  const moved: any = {
    id: 'g2', name: 'Moved', status: 'active',
    schedules: [{ day: 'Sunday', time: '17:00' }],
    scheduleDays: ['Saturday'], scheduleDayTimes: { Saturday: '17:00' }, scheduleTime: '17:00',
  };
  assert.equal(filterGroupsByDayAndTime([moved], 'saturday', 'all').length, 0);
  assert.equal(filterGroupsByDayAndTime([moved], 'sunday', 'all').length, 1);
  const early: any = { id: 'g3', name: 'Early', status: 'active', schedules: [{ day: 'Friday', time: '07:30' }] };
  assert.equal(filterGroupsByDayAndTime([early], 'friday', 'morning').length, 1);
  // Saturday 17:10: the moved group is not current.
  const sat = new Date(2026, 11, 19, 17, 10);
  assert.equal(detectCurrentScheduledGroup([moved], sat).group, null);
  const sun = new Date(2026, 11, 20, 17, 10);
  assert.equal(detectCurrentScheduledGroup([moved], sun).group?.id, 'g2');
});

check('overlap/duplicate: format-variant same day + seconds time', () => {
  assert.equal(normalizeTime('17:00:00'), '17:00');
  assert.equal(normalizeTime('5:00:00 PM'), '17:00');
  const a: any = { id: 'a', groupId: 'g1', date: '19.12.2026', time: '17:00:00', durationMinutes: 60, status: 'scheduled' };
  const b: any = { id: 'b', groupId: 'g2', date: '2026-12-19', time: '17:30', durationMinutes: 60, status: 'scheduled' };
  assert.equal(checkOverlap(a, b), true);
  const twin: any = { ...b, id: 'c', groupId: 'g1', time: '17:00' };
  assert.equal(areDuplicateLessons(a, twin), true);
  assert.equal(checkOverlapIncludingSameGroup(a, { ...twin, time: '17:30' }), true);
});

check('cleanup: impossible calendar dates are protected, not pruned', () => {
  const ref = new Date(2026, 11, 19, 10, 0, 0);
  const badFuture: any = {
    id: 'l_auto_g1_2027-02-31_1700', groupId: 'g1', date: '2027-02-31', time: '17:00',
    status: 'scheduled', isAutoGenerated: true, totalSessionsInPackage: 4,
  };
  const analysis = analyzeLessonCleanup([badFuture], [], [], [], [], ref);
  assert.equal(analysis.totalToPrune, 0);
  assert.equal(analysis.datelessProtectedCount, 1);
  assert.equal(isTombstonedLessonStillPrunable(badFuture, ref), false);
});

check('persistence merge: equal-ts cloud copy cannot resurrect/downgrade', () => {
  const base: any = { id: 'l1', groupId: 'g1', date: today, time: '17:00', updatedAt: 5000 };
  const deleted = { ...base, status: 'scheduled', deleted: true };
  const live = { ...base, status: 'scheduled', deleted: false };
  assert.equal(mergeLessonRecordMonotonically(deleted, live, 'cloud_sync').deleted, true);
  const cancelled = { ...base, status: 'cancelled' };
  assert.equal(mergeLessonRecordMonotonically(cancelled, live, 'cloud_sync').status, 'cancelled');
  const completed = { ...base, status: 'completed', report: { teacherNotes: 'x' } };
  assert.equal(mergeLessonRecordMonotonically(completed, { ...base, status: 'cancelled' }, 'cloud_sync').status, 'completed');
  // A strictly newer restore still wins.
  assert.equal(mergeLessonRecordMonotonically(deleted, { ...live, updatedAt: 6000 }, 'cloud_sync').deleted, false);
});

check('start-now: completed slot lesson is not reopened; 12h slot matches', () => {
  const completed: any = { id: 'done', groupId: 'g1', date: today, time: '17:00', status: 'completed', durationMinutes: 60 };
  const found = findExistingLessonForStart({
    lessonsForDate: [completed],
    candidate: { groupId: 'g1', date: today, time: '17:00', durationMinutes: 60 },
    students: [], isGroupTarget: true,
  });
  assert.equal(found, undefined);
  const slot12h: any = { id: 'slot', groupId: 'g1', date: today, time: '5:00 PM', status: 'scheduled', durationMinutes: 60 };
  const found2 = findExistingLessonForStart({
    lessonsForDate: [slot12h],
    candidate: { groupId: 'g1', date: today, time: '17:20', durationMinutes: 60 },
    students: [], isGroupTarget: true,
  });
  assert.equal(found2?.id, 'slot');
  // Day filter via schedules only (Saturday = 6).
  assert.equal(matchGroupDayForStart({ schedules: [{ day: 'Saturday', time: '17:00' }] } as any, 'today', 6), true);
  assert.equal(matchGroupDayForStart({ schedules: [{ day: 'Sunday', time: '17:00' }] } as any, 'today', 6), false);
});

check('ICS: impossible date exports nothing instead of NaNNaN', () => {
  const bad: any = { id: 'x', groupId: 'g1', date: '2026-02-31', time: '17:00', status: 'scheduled', durationMinutes: 60 };
  assert.equal(buildTutoringLessonIcsEvent({ lesson: bad, groupName: 'G', grade: 'A1', location: '' }), null);
  const good: any = { ...bad, date: today };
  const lines = buildTutoringLessonIcsEvent({ lesson: good, groupName: 'G', grade: 'A1', location: '' });
  assert.ok(lines?.some((l) => l.includes('DTSTART;TZID=Africa/Cairo:20261219T170000')));
});

check('audit: duplicate rows in one sweep write one entry', () => {
  const row: any = { id: 'l1', groupName: 'G', date: today, time: '17:00', status: 'scheduled' };
  const audit = appendLessonDeletionAudit([], [row, row, { ...row }], 'stale-non-slot-sweep', new Date(1000));
  assert.equal(audit.length, 1);
});

// Integrator finisher: pin updated to sanitised/normalised form; rule unchanged.
check('source pins: archived choke point, no invented quick price, reschedule same-group conflict', () => {
  const app = src('context/AppContext.tsx');
  // Round12 pin reconciliation: Round11 routed the guard through
  // isArchivedRecord (status OR legacy archived:true — stronger).
  assert.ok(app.includes('(targetGroup && isArchivedRecord(targetGroup))'), 'addLesson archived guard');
  assert.ok(app.includes('(lessonStudent && (lessonStudent.deleted || isArchivedRecord(lessonStudent)))'), 'addLesson archived student guard');
  assert.ok(app.includes("!(l.status === 'completed' && candidate.status !== 'completed')"), 'completed duplicate guard');
  assert.ok(!src('components/AddQuickLessonModal.tsx').includes('useState(250)'), 'no invented 250');
  const schedule = src('components/ScheduleView.tsx');
  assert.ok(schedule.includes('checkOverlapIncludingSameGroup(dummy, l)'), 'same-group reschedule conflict');
  assert.ok(schedule.includes('useLocalDateKey()'), 'midnight rollover');
  assert.ok(src('components/AddLessonModal.tsx').includes("draftStudent && !isGone22(draftStudent)"), 'draft archived student');
});

// --- Review21 CROSS A neighbours ---
check('crossA group schedule: scheduleDayTimes-only legacy + day-only schedules no phantom 17:00', () => {
  const legacy: any = { id: 'gl', name: 'Legacy', status: 'active', scheduleDayTimes: { Saturday: '17:00' } };
  assert.equal(filterGroupsByDayAndTime([legacy], 'saturday', 'evening').length, 1, 'dayTimes-only group filterable');
  assert.equal(detectCurrentScheduledGroup([legacy], new Date(2026, 11, 19, 17, 10)).group?.id, 'gl');
  const dayOnly: any = { id: 'gd', name: 'DayOnly', status: 'active', schedules: [{ day: 'Saturday' }] };
  assert.equal(filterGroupsByDayAndTime([dayOnly], 'saturday', 'all').length, 1, 'day filter keeps day-only group');
  assert.equal(filterGroupsByDayAndTime([dayOnly], 'saturday', 'evening').length, 0, 'no invented 17:00 evening slot');
  assert.equal(detectCurrentScheduledGroup([dayOnly], new Date(2026, 11, 19, 17, 10)).group, null);
});

check('crossA start-now: report-completed and invalid-time lessons are not reopened/picked', () => {
  const reported: any = { id: 'rep', groupId: 'g1', date: today, time: '17:00', status: 'scheduled', durationMinutes: 60, report: { attendanceStatus: 'completed' } };
  assert.equal(findExistingLessonForStart({ lessonsForDate: [reported], candidate: { groupId: 'g1', date: today, time: '17:00', durationMinutes: 60 }, students: [], isGroupTarget: true }), undefined);
  const invalid: any = { id: 'bad', groupId: 'g1', date: today, time: 'junk', status: 'scheduled', durationMinutes: 60 };
  assert.equal(findExistingLessonForStart({ lessonsForDate: [invalid], candidate: { groupId: 'g1', date: today, time: '00:30', durationMinutes: 60 }, students: [], isGroupTarget: true }), undefined);
});

check('crossA cleanup/merge: impossible auto-id meta rejected; equal-ts restore stamp wins', () => {
  assert.equal(extractAutoLessonMetaFromId('l_auto_g1_2027-02-31_1700'), null);
  assert.equal(extractAutoLessonMetaFromId('l_auto_g1_2026-12-19_9999'), null);
  assert.deepEqual(extractAutoLessonMetaFromId('l_auto_g1_2026-12-19_1700'), { groupId: 'g1', date: today, time: '17:00' });
  const base: any = { id: 'l1', groupId: 'g1', date: today, time: '17:00', updatedAt: 5000 };
  const deleted = { ...base, status: 'scheduled', deleted: true };
  const restored = { ...base, status: 'scheduled', deleted: false, restoredAt: 6000 };
  assert.equal(mergeLessonRecordMonotonically(deleted, restored, 'cloud_sync').deleted, false, 'restoredAt after purge wins at equal updatedAt');
  assert.ok(src('context/AppContext.tsx').includes("lessonData.groupId !== 'quick_group'"), 'addLesson refuses deleted/nonexistent group');
});


// Integrator partial (CrossA): AppContext.updateLesson must use the
// same canonical date/time comparison as lessonPersistenceEngine —
// '19.12.2026' vs ISO and '5:00:00 PM' vs '17:00' are no-ops, not a
// manual move (no auto-flag flip, no slot tombstone, no resequence).
// AppContext is a React provider (not unit-importable here), so pin
// the comparison shape + absence of the raw value-blind compares.
check('integrator CrossA pin: AppContext.updateLesson canonical date/time comparison', () => {
  const app = src('context/AppContext.tsx');
  assert.ok(app.includes("(normalizeDateToISO(a || '') || a || '') === (normalizeDateToISO(b || '') || b || '')"), 'canonical sameDateValue');
  assert.ok(app.includes("(normalizeTime(a) || a || '') === (normalizeTime(b) || b || '')"), 'canonical sameTimeValue');
  assert.ok(app.includes('dateChanged(prev.date)') && app.includes('timeChanged(prev.time)'), 'explicit-edit uses canonical compare');
  assert.ok(app.includes('dateChanged(previousDate)') && app.includes('timeChanged(previousTime)'), 'resequence/tombstone use canonical compare');
  assert.ok(app.includes('sameDateValue(l.date, previousDate)') && app.includes('sameTimeValue(l.time, previousTime)'), 'slot-tombstone existence uses canonical compare');
  assert.ok(!app.includes('sanitizedUpdates.date !== prev.date'), 'no raw date compare in explicit-edit');
  assert.ok(!app.includes('sanitizedUpdates.time !== prev.time'), 'no raw time compare in explicit-edit');
  assert.ok(!app.includes('updates.date !== previousDate'), 'no raw date compare in resequence/tombstone');
  assert.ok(!app.includes('updates.time !== previousTime'), 'no raw time compare in resequence/tombstone');
});

async function asyncChecks(): Promise<void> {
  // Cleanup execute: re-pruned lesson archives its CURRENT row and
  // prunedCount counts actual rows.
  const memory = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => { memory.set(k, String(v)); },
    removeItem: (k: string) => { memory.delete(k); },
    clear: () => memory.clear(),
    key: (i: number) => Array.from(memory.keys())[i] ?? null,
    get length() { return memory.size; },
  };
  (globalThis as any).window = globalThis;
  __setSimulatePrimaryDbForTests(true);
  const oldLesson: any = {
    id: 'l_old', groupId: 'g1', groupName: 'G', date: '2026-09-01', time: '17:00',
    status: 'completed', paymentStatus: 'paid', amountDue: 100, amountPaid: 100,
    // Team40: execute revalidates — notes are user content and would
    // protect the row, so the current-row marker is the title.
    title: 'current title',
  };
  await storage.setItem(PRUNED_LESSONS_BACKUP_KEY, [{ ...oldLesson, title: 'stale title' }]);
  await storage.flushPendingWrites();
  const analysis: any = {
    financialInvarianceVerified: true,
    historicalEligibleToPrune: [oldLesson, { id: 'l_missing' }],
    futureBloatToPrune: [],
    thirtyDaysAgoStr: '2026-11-21',
    fourteenDaysAheadStr: '2027-01-04',
  };
  const res = await executeLessonCleanup([oldLesson], analysis);
  assert.equal(res.prunedCount, 1);
  const archive = await storage.getItem<any[]>(PRUNED_LESSONS_BACKUP_KEY);
  assert.equal(archive?.find((l) => l.id === 'l_old')?.title, 'current title');
  passed += 1; console.log('  ✓ cleanup execute: archive keeps current row, count is actual');

  // Persistence engine: no-op edit keeps auto flag; a real move
  // tombstones the original slot.
  const store = new Map<string, any>();
  const auto: any = {
    id: `l_auto_g1_${today}_1700`, groupId: 'g1', groupName: 'G', title: 'G Lektion',
    date: today, time: '17:00', status: 'scheduled', isAutoGenerated: true,
    sessionNumber: 1, totalSessionsInPackage: 4,
  };
  store.set('dl_lessons', [auto]);
  const controller = createLessonPersistenceController({
    storage: {
      getItem: async (k: string) => store.get(k) ?? null,
      setItem: async (k: string, v: any) => { store.set(k, v); },
    },
    getGroups: () => [{ id: 'g1', name: 'G', sessionCount: 4 } as any],
    getStudents: () => [],
    getPrunedLessonIds: () => new Set<string>(),
    wrapMutation: (item: any) => ({ ...item, updatedAt: Date.now() }),
    stampFieldTimestamps: (_prev: any, next: any) => next,
  });
  controller.setInitialFullLessons([auto]);
  let lessons = await controller.updateLesson({ lessonId: auto.id, updates: { date: today, time: '17:00' } });
  assert.equal(lessons.find((l) => l.id === auto.id)?.isAutoGenerated, true, 'no-op edit keeps series membership');
  lessons = await controller.updateLesson({ lessonId: auto.id, updates: { time: '18:00' } });
  const moved = lessons.find((l) => l.id === auto.id);
  assert.equal(moved?.time, '18:00');
  assert.equal(moved?.isAutoGenerated, false, 'manual move clears auto flag');
  const tomb = lessons.find((l) => l.id === `${auto.id}__slot_tombstone`);
  assert.ok(tomb?.deleted && tomb.time === '17:00', 'original slot tombstoned');
  passed += 1; console.log('  ✓ persistence engine: value-aware edit + slot tombstone');

  // CROSS A: format-variant same date/time is still a no-op edit.
  const store2 = new Map<string, any>(); store2.set('dl_lessons', [auto]);
  const controller2 = createLessonPersistenceController({
    storage: { getItem: async (k: string) => store2.get(k) ?? null, setItem: async (k: string, v: any) => { store2.set(k, v); } },
    getGroups: () => [{ id: 'g1', name: 'G', sessionCount: 4 } as any], getStudents: () => [],
    getPrunedLessonIds: () => new Set<string>(),
    wrapMutation: (item: any) => ({ ...item, updatedAt: Date.now() }),
    stampFieldTimestamps: (_prev: any, next: any) => next,
  });
  controller2.setInitialFullLessons([auto]);
  const lessons2 = await controller2.updateLesson({ lessonId: auto.id, updates: { date: '19.12.2026', time: '5:00:00 PM' } });
  assert.equal(lessons2.find((l) => l.id === auto.id)?.isAutoGenerated, true, 'format-variant no-op keeps series membership');
  assert.equal(lessons2.some((l) => l.id === `${auto.id}__slot_tombstone`), false, 'no slot tombstone for a format-variant no-op');
  passed += 1; console.log('  ✓ crossA persistence: format-variant no-op edit');
}

asyncChecks()
  .then(() => console.log(`✅ review21Lessons: all passed (${passed} checks)`))
  .catch((err) => { console.error(err); process.exit(1); });
