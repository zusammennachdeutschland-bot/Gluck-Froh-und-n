import assert from 'node:assert/strict';
import {
  checkOverlap,
  deduplicateLessonList,
  findInvalidBiweeklyAutoLessons,
  resequenceScheduledLessonsAfterChange,
  shouldRetainLessonInActiveWindow,
} from '../utils/lessonUtils';
import {
  buildProjectedSlotTombstones,
  getAlternatingWeek,
  getProjectedLessonsForRange,
  getUpcomingGroupSchedule,
  pickUpcomingGroupLesson,
  projectStandingGroupSlotsForDate,
} from '../utils/scheduleUtils';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
import { findMissingStandingLessons } from '../utils/missingStandingLessons';

/** Lessons/calendar discovery 2026-12-21. Run: npx tsx src/tests/lessonsCalendarDiscovery20261221.test.ts */
let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log('ok -', name); };
const L = (o: any) => ({
  id: 'l_x', groupId: 'g1', date: '2026-12-21', time: '17:00', durationMinutes: 60,
  status: 'scheduled', sessionNumber: 1, totalSessionsInPackage: 4, ...o,
});
const G = (o: any = {}) => ({
  id: 'g1', name: 'Karma und Judy', type: 'online', scheduleDays: ['Monday'],
  scheduleTime: '17:00', sessionCount: 4, ...o,
});

check('dedupe: format-variant same day duplicates collapse', () => {
  const a = L({ id: 'a', date: '19.12.2026', time: '17:00' });
  const b = L({ id: 'b', date: '2026-12-19', time: '5:00 PM' });
  assert.equal(deduplicateLessonList([a, b]).deduplicated.length, 1);
  assert.equal(deduplicateLessonList([b, a]).deduplicated.length, 1);
});

check('overlap: corrupt duration / unparseable time never hide or invent conflicts', () => {
  assert.equal(checkOverlap(L({ id: 'a', groupId: 'g1', durationMinutes: -30 }),
    L({ id: 'b', groupId: 'g2', time: '17:15' })), true);
  assert.equal(checkOverlap(L({ id: 'a', groupId: 'g1', time: 'abc' }),
    L({ id: 'b', groupId: 'g2', time: '00:00' })), false);
  assert.equal(checkOverlap(L({ id: 'a', groupId: 'g1', time: '25:00' }),
    L({ id: 'b', groupId: 'g2', time: '23:30', durationMinutes: 120 })), false);
  // Back-to-back is still free; Arabic-digit PM still reads as evening.
  assert.equal(checkOverlap(L({ id: 'a', groupId: 'g1' }),
    L({ id: 'b', groupId: 'g2', time: '18:00' })), false);
  assert.equal(checkOverlap(L({ id: 'a', groupId: 'g1', time: '٥:٠٠ م' }),
    L({ id: 'b', groupId: 'g2', time: '17:30' })), true);
});

check('retain window: old paid DD.MM.YYYY lesson is evictable', () => {
  const old = L({ id: 'o', date: '31.12.2019', status: 'completed', paymentStatus: 'paid', amountDue: 100, amountPaid: 100 });
  assert.equal(shouldRetainLessonInActiveWindow(old as any, '2026-10-01', '2025-12-21', [], []), false);
});

check('upcoming: archived/deleted group has no next slot; Arabic time normalized', () => {
  const now = new Date('2026-12-21T09:00:00'); // Monday
  assert.equal(getUpcomingGroupSchedule(G({ status: 'archived' }) as any, now), null);
  assert.equal(getUpcomingGroupSchedule(G({ deleted: true }) as any, now), null);
  assert.equal(getUpcomingGroupSchedule(G({ scheduleTime: '٥:٠٠ م' }) as any, now)?.time, '17:00');
});

check('pickUpcoming: past DD.MM.YYYY lesson is not the next lesson', () => {
  const past = L({ id: 'p', date: '31.12.2019' });
  assert.equal(pickUpcomingGroupLesson([past] as any, 'g1', '2026-12-21'), null);
  const fut = L({ id: 'f', date: '25.12.2026' });
  assert.equal(pickUpcomingGroupLesson([past, fut] as any, 'g1', '2026-12-21')?.id, 'f');
});

check('getLessonsForDate includeCancelled: re-created lesson beats cancelled twin', () => {
  const canc = L({ id: 'c', status: 'cancelled', updatedAt: 1000 });
  const rec = L({ id: 'r', status: 'scheduled', updatedAt: 2000 });
  for (const input of [[canc, rec], [rec, canc]]) {
    const out = getLessonsForDate('2026-12-21', input as any, [G()] as any, [], { includeCancelled: true });
    assert.deepEqual(out.map(l => l.id), ['r']);
  }
  // Cancelled alone still shows when explicitly included, hides by default.
  assert.equal(getLessonsForDate('2026-12-21', [canc] as any, [G()] as any, [], { includeCancelled: true }).length, 1);
  assert.equal(getLessonsForDate('2026-12-21', [canc] as any, [G()] as any, []).length, 0);
});

check('projector: explicit lesson date/time normalized on the way out', () => {
  const explicit = L({ id: 'a', date: '19.12.2026', time: '5:00 PM' });
  const out = getProjectedLessonsForRange('2026-12-19', '2026-12-19', [G()] as any,
    [explicit] as any, undefined, [], [explicit] as any);
  const row = out.find(l => l.id === 'a');
  assert.equal(row?.date, '2026-12-19');
  assert.equal(row?.time, '17:00');
});

check('standing projection: duplicate slots once, Arabic time normalized', () => {
  const dup = G({ id: 'g9', schedules: [{ day: 'Monday', time: '17:00' }, { day: 'Monday', time: '٥:٠٠ م' }] });
  const rows = projectStandingGroupSlotsForDate([dup] as any, '2026-12-21');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].time, '17:00');
  assert.equal(buildProjectedSlotTombstones(dup as any, '2026-12-21', '2026-12-21').length, 1);
});

check('standing projection: stale tombstone does not suppress, deliberate delete does', () => {
  const grp = G({ id: 'g8', _fieldUpdatedAt: { schedules: 5000 } });
  const stale = L({ id: 'l_auto_g8_2026-12-21_1700', groupId: 'g8', deleted: true, isAutoGenerated: true, updatedAt: 1000 });
  assert.equal(projectStandingGroupSlotsForDate([grp] as any, '2026-12-21', { explicitLessons: [stale] as any }).length, 1);
  const deliberate = { ...stale, updatedAt: 9000 };
  assert.equal(projectStandingGroupSlotsForDate([grp] as any, '2026-12-21', { explicitLessons: [deliberate] as any }).length, 0);
});

check('biweekly cleanup: archived group lessons never flagged, active wrong-week still flagged', () => {
  const fri = '2026-12-18'; // Friday, week B
  const opp = getAlternatingWeek(fri) === 'A' ? 'biweekly_b' : 'biweekly_a';
  const grp = G({ scheduleDays: ['Friday'], scheduleTime: '10:00', scheduleRecurrence: opp });
  const lesson = L({ id: `l_auto_g1_${fri}_1200`, date: fri, time: '12:00', isAutoGenerated: true });
  assert.equal(findInvalidBiweeklyAutoLessons([lesson] as any, [grp] as any).length, 1);
  assert.equal(findInvalidBiweeklyAutoLessons([lesson] as any, [{ ...grp, status: 'archived' }] as any).length, 0);
});

check('rules: cancelled frees its number, tail compacts', () => {
  const lessons = [1, 2, 3, 4].map(n => L({
    id: `l${n}`, date: `2026-12-${20 + n}`, sessionNumber: n,
    status: n === 2 ? 'cancelled' : 'scheduled',
  }));
  const out = resequenceScheduledLessonsAfterChange(lessons as any, lessons[1] as any, { group: G() as any });
  assert.deepEqual(out.filter(l => l.status !== 'cancelled').map(l => l.sessionNumber), [1, 2, 3]);
});

check('rules: reschedule keeps the stored number (sticky resequence)', () => {
  const lessons = [1, 2, 3].map(n => L({ id: `l${n}`, date: `2026-12-${20 + n}`, sessionNumber: n }));
  const moved = { ...lessons[1], date: '2027-01-10', time: '19:00' };
  const out = resequenceScheduledLessonsAfterChange(
    [lessons[0], moved, lessons[2]] as any, moved as any, { group: G() as any });
  assert.equal(out.find(l => l.id === 'l2')?.sessionNumber, 2);
  assert.equal(out.find(l => l.id === 'l3')?.sessionNumber, 3);
});

check('rules: pull-refresh heal never resurrects deliberate delete / archived group; duplicate groups heal once', () => {
  const grp = G();
  const deletedRow = L({ id: 'l_auto_g1_2026-12-21_1700', deleted: true, isAutoGenerated: true });
  const teacher = findMissingStandingLessons([grp] as any, [deletedRow] as any,
    { today: '2026-12-21', horizonDays: 0, teacherDeletedIds: new Set([deletedRow.id]) });
  assert.equal(teacher.length, 0);
  const archived = findMissingStandingLessons([{ ...grp, status: 'archived' }] as any, [deletedRow] as any,
    { today: '2026-12-21', horizonDays: 0 });
  assert.equal(archived.length, 0);
  const dupGroups = findMissingStandingLessons([grp, { ...grp }] as any, [deletedRow] as any,
    { today: '2026-12-21', horizonDays: 0 });
  assert.equal(dupGroups.length, 1);
  assert.equal(dupGroups[0].action, 'restore');
});

console.log(`\n${passed} checks passed`);
