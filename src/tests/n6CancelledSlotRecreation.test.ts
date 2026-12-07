import assert from 'node:assert/strict';
import { areDuplicateLessons, deduplicateLessonList } from '../utils/lessonUtils';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
import type { Group, Lesson } from '../types';

// N6 (third pass, HIGH): a lesson re-created at a slot occupied by a CANCELLED
// lesson must survive its own creation write — the cancelled record must never
// be the authoritative twin of a live lesson, so the write-time dedupe must
// not destroy the new lesson.

function mkLesson(overrides: Partial<Lesson>): Lesson {
  return {
    id: 'l_x',
    groupId: 'g1',
    date: '2026-12-07',
    time: '17:00',
    durationMinutes: 60,
    status: 'scheduled',
    sessionNumber: 1,
    totalSessionsInPackage: 4,
    ...overrides,
  } as Lesson;
}

function runN6Tests() {
  console.log('=== N6: cancelled slot re-creation survives dedupe ===');

  const cancelled = mkLesson({ id: 'l_cancelled', status: 'cancelled', updatedAt: 5000 });
  const recreated = mkLesson({ id: 'l_new', status: 'scheduled', updatedAt: 6000 });

  // 1. Exactly one side cancelled -> NOT duplicates (either order).
  assert.equal(areDuplicateLessons(cancelled, recreated), false, 'cancelled vs scheduled at same slot must not be duplicates');
  assert.equal(areDuplicateLessons(recreated, cancelled), false, 'scheduled vs cancelled at same slot must not be duplicates');

  // 2. The creation-write dedupe keeps BOTH records; the new lesson is not removed.
  const { deduplicated, removedIds } = deduplicateLessonList([cancelled, recreated]);
  assert.equal(deduplicated.length, 2, 'dedupe must keep both the cancelled record and the re-created lesson');
  assert.ok(deduplicated.some((l) => l.id === 'l_new' && l.status === 'scheduled'), 're-created lesson survives dedupe');
  assert.ok(deduplicated.some((l) => l.id === 'l_cancelled' && l.status === 'cancelled'), 'cancelled record survives dedupe');
  assert.equal(removedIds.has('l_new'), false, 'new lesson id must not be in removedIds');

  // 3. Two live lessons at the same slot still dedupe (guard changes nothing else).
  const liveA = mkLesson({ id: 'l_a', status: 'scheduled', updatedAt: 1000 });
  const liveB = mkLesson({ id: 'l_b', status: 'scheduled', updatedAt: 2000 });
  assert.equal(areDuplicateLessons(liveA, liveB), true, 'two scheduled lessons at same slot are still duplicates');
  assert.equal(deduplicateLessonList([liveA, liveB]).deduplicated.length, 1, 'two live same-slot lessons still collapse to one');

  // 4. Two cancelled lessons at the same slot still dedupe.
  const cancA = mkLesson({ id: 'l_ca', status: 'cancelled', updatedAt: 1000 });
  const cancB = mkLesson({ id: 'l_cb', status: 'cancelled', updatedAt: 2000 });
  assert.equal(areDuplicateLessons(cancA, cancB), true, 'two cancelled lessons at same slot are still duplicates');
  assert.equal(deduplicateLessonList([cancA, cancB]).deduplicated.length, 1, 'two cancelled same-slot lessons still collapse to one');

  // 5. Cancelled vs live with different (overlapping) times is also not a duplicate.
  const cancEarly = mkLesson({ id: 'l_ce', status: 'cancelled', time: '16:00', durationMinutes: 90, updatedAt: 1000 });
  const liveLate = mkLesson({ id: 'l_ll', status: 'scheduled', time: '17:00', durationMinutes: 60, updatedAt: 2000 });
  assert.equal(areDuplicateLessons(cancEarly, liveLate), false, 'cancelled lesson must not swallow an overlapping live lesson');

  // 6. Day surfaces show the re-created lesson (N6 residual, coordinator
  // addition): the cancelled record suppresses the slot for the projector,
  // but the explicit re-created lesson must stay visible in getLessonsForDate.
  const group = {
    id: 'g1',
    name: 'Test Group',
    type: 'offline',
    scheduleDays: ['Monday'],
    scheduleTime: '17:00',
  } as unknown as Group;
  const dayLessons = getLessonsForDate('2026-12-07', [cancelled, recreated], [group], []);
  assert.ok(dayLessons.some((l) => l.id === 'l_new' && l.status === 'scheduled'), 're-created lesson must be visible on its day');
  assert.ok(!dayLessons.some((l) => l.id === 'l_cancelled'), 'cancelled record itself stays hidden on the day');
  // And with no re-created lesson, the day stays empty (no resurrection).
  const dayLessonsEmpty = getLessonsForDate('2026-12-07', [cancelled], [group], []);
  assert.equal(dayLessonsEmpty.length, 0, 'cancelled slot with no re-created lesson projects nothing');

  console.log('ALL N6 TESTS PASSED!');
}

try {
  runN6Tests();
} catch (err) {
  console.error('N6 tests failed:', err);
  process.exit(1);
}
