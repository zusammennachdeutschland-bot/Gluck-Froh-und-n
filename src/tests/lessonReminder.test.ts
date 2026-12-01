import assert from 'node:assert/strict';
import { Lesson } from '../types';
import {
  formatTimeTo12Hour,
  findReminderPreviousHomework
} from '../components/LessonReminderModal';

// Lesson-reminder regression tests — X-P2-20 / X-P2-16
// (REVIEW-2026-12-01-extra-ar.md).
// X-P2-20: the reminder message time must carry its AM/PM marker (ص/م in
// Arabic) — "6:00" alone is ambiguous (6 AM or 6 PM). The modal header
// already shows the period; the sent message text did not.
// X-P2-16: the reminder's detected previous homework must never come from a
// lesson AFTER the current one (same unguarded-fallback bug as the lesson
// report form).
// Run with:
//   npx tsx src/tests/lessonReminder.test.ts

console.log('--- Running Lesson Reminder Tests (X-P2-20 / X-P2-16) ---');

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

function makeLesson(overrides: Partial<Lesson> = {}): Lesson {
  return {
    id: 'lesson_1',
    date: '2026-12-01',
    time: '16:00',
    groupId: 'grp_a1',
    status: 'completed',
    ...overrides
  } as unknown as Lesson;
}

// ---------------------------------------------------------- X-P2-20: AM/PM marker
check('reminder message time includes AM/PM marker', () => {
  // English (default): 18:00 is evening, 09:00 is morning.
  assert.equal(formatTimeTo12Hour('18:00'), '6:00 PM');
  assert.equal(formatTimeTo12Hour('09:00'), '9:00 AM');
  assert.equal(formatTimeTo12Hour('12:00'), '12:00 PM');
  assert.equal(formatTimeTo12Hour('00:30'), '12:30 AM');
  // Arabic: ص/م markers.
  assert.equal(formatTimeTo12Hour('18:00', 'ar'), '6:00 م');
  assert.equal(formatTimeTo12Hour('09:00', 'ar'), '9:00 ص');
  assert.equal(formatTimeTo12Hour('12:00', 'ar'), '12:00 م');
  assert.equal(formatTimeTo12Hour('00:30', 'ar'), '12:30 ص');
  // No bare "6:00" anywhere: every formatted time carries its marker.
  assert.ok(!/^6:00$/.test(formatTimeTo12Hour('18:00')));
  assert.ok(!/^6:00$/.test(formatTimeTo12Hour('18:00', 'ar')));
  // Empty / garbage input stays as before (no crash, no invented marker).
  assert.equal(formatTimeTo12Hour(''), '');
  assert.equal(formatTimeTo12Hour(undefined), '');
});

// ---------------------------------------------------------- X-P2-16: never from a later lesson
check('reminder previous homework never comes from a later lesson', () => {
  const current = makeLesson({ id: 'current' });
  const later = makeLesson({
    id: 'later',
    date: '2026-12-03',
    time: '16:00',
    report: { homeworkDescription: 'واجب الحصة اللاحقة' }
  });

  assert.equal(findReminderPreviousHomework([later], current, 'grp_a1', undefined), '');
});

check('reminder previous homework comes from the closest EARLIER lesson', () => {
  const current = makeLesson({ id: 'current' });
  const later = makeLesson({
    id: 'later',
    date: '2026-12-03',
    time: '16:00',
    report: { homeworkDescription: 'واجب الحصة اللاحقة' }
  });
  const earlier = makeLesson({
    id: 'earlier',
    date: '2026-11-28',
    time: '16:00',
    report: { homeworkDescription: 'واجب الحصة السابقة' }
  });

  assert.equal(
    findReminderPreviousHomework([later, earlier], current, 'grp_a1', undefined),
    'واجب الحصة السابقة'
  );
});

console.log('✅ All Lesson Reminder Tests PASSED!');
