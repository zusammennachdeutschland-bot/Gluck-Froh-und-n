import assert from 'node:assert/strict';
import { Lesson } from '../types';
import {
  detectPreviousHomework,
  detectPreviousHomeworkWithSource,
  formatPreviousHomeworkSourceDate,
  resolveSavedPreviousHomework
} from '../components/LessonControlModal';

// Previous-homework regression tests — X-P2-15 / X-P2-16
// (REVIEW-2026-12-01-extra-ar.md).
// X-P2-15: clearing the "previous homework" field must save empty — the save
// must not fall back to the auto-detected value, or a wrong fill can never
// be cleared. X-P2-16: the detected value must never come from a lesson
// AFTER the current one (the candidate list is sorted newest-first, so an
// unguarded fallback returns the newest lesson's homework).
// The pure decisions live in detectPreviousHomework /
// resolveSavedPreviousHomework (LessonControlModal.tsx).
// Run with:
//   npx tsx src/tests/previousHomework.test.ts

console.log('--- Running Previous Homework Tests (X-P2-15 / X-P2-16) ---');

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

// ---------------------------------------------------------- X-P2-16: never from a later lesson
check('previous homework never comes from a later lesson', () => {
  const current = makeLesson({ id: 'current' });
  // Only a LATER lesson (same group) carries homework — nothing earlier does.
  const later = makeLesson({
    id: 'later',
    date: '2026-12-03',
    time: '16:00',
    report: { homeworkDescription: 'واجب الحصة اللاحقة' }
  });
  const otherGroup = makeLesson({
    id: 'other_group',
    groupId: 'grp_other',
    date: '2026-11-28',
    report: { homeworkDescription: 'واجب مجموعة أخرى' }
  });

  assert.equal(detectPreviousHomework([later, otherGroup], current), '');
});

check('previous homework comes from the closest EARLIER lesson, not the later one', () => {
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
  const muchEarlier = makeLesson({
    id: 'much_earlier',
    date: '2026-11-20',
    time: '16:00',
    report: { homeworkDescription: 'واجب أقدم' }
  });

  assert.equal(
    detectPreviousHomework([later, earlier, muchEarlier], current),
    'واجب الحصة السابقة'
  );
});

check('previous homework already noted on the current lesson wins', () => {
  const current = makeLesson({
    id: 'current',
    report: { arabicPreviousHomework: 'الواجب المثبت في التقرير' }
  });
  const later = makeLesson({
    id: 'later',
    date: '2026-12-03',
    report: { homeworkDescription: 'واجب الحصة اللاحقة' }
  });

  assert.equal(
    detectPreviousHomework([later], current),
    'الواجب المثبت في التقرير'
  );
});

// ---------------------------------------------------------- X-P2-15: clearing saves empty
check('clearing previous-homework saves empty', () => {
  // Field cleared by the teacher, auto-detected fill exists: save empty.
  assert.equal(resolveSavedPreviousHomework('', 'واجب قديم', true), undefined);
  assert.equal(resolveSavedPreviousHomework('   ', 'واجب قديم', true), undefined);
  // ... even when the field had held the detected value itself.
  assert.equal(resolveSavedPreviousHomework('', 'واجب قديم', true), undefined);
});

check('untouched previous-homework field still falls back to detected', () => {
  // Never touched: the detected value is still what gets saved.
  assert.equal(resolveSavedPreviousHomework('', 'واجب قديم', false), 'واجب قديم');
  // Teacher typed a replacement: the typed value wins over detected.
  assert.equal(resolveSavedPreviousHomework('واجب جديد', 'واجب قديم', false), 'واجب جديد');
  // Nothing anywhere: saves empty.
  assert.equal(resolveSavedPreviousHomework('', '', false), undefined);
});

// ---------------------------------------------------------- Idea 11: source of the auto-fill
check('auto-filled previous homework carries its source lesson', () => {
  const current = makeLesson({ id: 'current', date: '2026-12-01', time: '16:00' });
  const earlier = makeLesson({
    id: 'earlier',
    date: '2026-11-28',
    time: '16:00',
    sessionNumber: 3,
    report: { homeworkDescription: 'حفظ الكلمات الجديدة' }
  });
  const found = detectPreviousHomeworkWithSource([earlier], current);
  assert.equal(found.text, 'حفظ الكلمات الجديدة');
  assert.equal(found.sourceLesson?.id, 'earlier');
  assert.equal(found.sourceLesson?.sessionNumber, 3);
  assert.equal(found.sourceLesson?.date, '2026-11-28');
  assert.equal(formatPreviousHomeworkSourceDate(found.sourceLesson?.date), '28/11/2026');
});

check('previous homework from the current lesson itself has no source lesson', () => {
  const current = makeLesson({
    id: 'current',
    report: { arabicPreviousHomework: 'الواجب المثبت في التقرير' }
  });
  const found = detectPreviousHomeworkWithSource([], current);
  assert.equal(found.text, 'الواجب المثبت في التقرير');
  assert.equal(found.sourceLesson, null);
});

check('no previous homework means empty text and no source lesson', () => {
  const current = makeLesson({ id: 'current' });
  const found = detectPreviousHomeworkWithSource([], current);
  assert.equal(found.text, '');
  assert.equal(found.sourceLesson, null);
  assert.equal(formatPreviousHomeworkSourceDate(''), '');
  assert.equal(formatPreviousHomeworkSourceDate(undefined), '');
});

console.log('✅ All Previous Homework Tests PASSED!');
