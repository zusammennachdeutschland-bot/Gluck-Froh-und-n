import assert from 'node:assert/strict';
import { buildTutoringLessonIcsEvent, SCHEDULE_ICS_TIMEZONE } from '../components/ScheduleView';
import { Lesson } from '../types';

function makeLesson(overrides: Partial<Lesson> = {}): Lesson {
  return {
    id: 'lesson_1',
    groupId: 'grp_1',
    groupName: 'Freitag Group',
    title: 'German Lesson',
    date: '2026-12-05',
    time: '17:00',
    durationMinutes: 60,
    type: 'online',
    status: 'scheduled',
    sessionNumber: 2,
    totalSessionsInPackage: 4,
    ...overrides
  } as Lesson;
}

function uidLine(lines: string[]): string {
  const line = lines.find((l) => l.startsWith('UID:'));
  assert.ok(line, 'VEVENT must carry a UID line');
  return line!;
}

async function runTests() {
  let passed = 0;

  // ==========================================================================
  // TEST 1 (X-P2-5a): DTSTART/DTEND carry TZID=Africa/Cairo (no floating times)
  // ==========================================================================
  {
    assert.equal(SCHEDULE_ICS_TIMEZONE, 'Africa/Cairo', 'Export timezone must be Africa/Cairo');
    const lines = buildTutoringLessonIcsEvent({
      lesson: makeLesson(),
      groupName: 'Freitag Group',
      grade: 'A1',
      location: 'https://zoom.us/j/12345678901'
    });
    assert.ok(lines, 'An active lesson must produce an event');
    assert.ok(
      lines!.includes('DTSTART;TZID=Africa/Cairo:20261205T170000'),
      `DTSTART must carry TZID Africa/Cairo, got: ${lines!.filter((l) => l.startsWith('DTSTART')).join(',')}`
    );
    assert.ok(
      lines!.includes('DTEND;TZID=Africa/Cairo:20261205T180000'),
      `DTEND must carry TZID Africa/Cairo, got: ${lines!.filter((l) => l.startsWith('DTEND')).join(',')}`
    );
    assert.equal(
      lines!.some((l) => l.startsWith('DTSTART:') || l.startsWith('DTEND:')),
      false,
      'No floating DTSTART/DTEND without TZID may remain'
    );
    passed++;
    console.log('✓ Test 1 (X-P2-5a): DTSTART/DTEND use TZID=Africa/Cairo');
  }

  // ==========================================================================
  // TEST 2 (X-P2-5b): Cancelled lessons are never exported
  // ==========================================================================
  {
    const lines = buildTutoringLessonIcsEvent({
      lesson: makeLesson({ status: 'cancelled' as Lesson['status'] }),
      groupName: 'Freitag Group',
      grade: 'A1',
      location: ''
    });
    assert.equal(lines, null, 'A cancelled lesson must produce no VEVENT at all');
    passed++;
    console.log('✓ Test 2 (X-P2-5b): Cancelled lessons are skipped');
  }

  // ==========================================================================
  // TEST 3 (X-P2-5c): UID is stable across reschedule (same lesson, new date)
  // ==========================================================================
  {
    const before = buildTutoringLessonIcsEvent({
      lesson: makeLesson({ date: '2026-12-05', time: '17:00' }),
      groupName: 'Freitag Group',
      grade: 'A1',
      location: ''
    });
    const after = buildTutoringLessonIcsEvent({
      lesson: makeLesson({ date: '2026-12-09', time: '19:30' }),
      groupName: 'Freitag Group',
      grade: 'A1',
      location: ''
    });
    assert.ok(before && after, 'Both exports must produce an event');
    assert.equal(uidLine(after!), uidLine(before!), 'UID must not change after reschedule');
    assert.equal(uidLine(before!), 'UID:lesson_lesson_1@teacherassistant', 'UID is built from the stable lesson id only, never the date');
    assert.ok(
      after!.includes('DTSTART;TZID=Africa/Cairo:20261209T193000'),
      'The rescheduled event still carries the NEW start time under the SAME UID'
    );
    passed++;
    console.log('✓ Test 3 (X-P2-5c): UID stays stable after reschedule (no duplicate event)');
  }

  // ==========================================================================
  // TEST 4 (X-P2-5, duration): DTEND honours the real lesson duration
  // ==========================================================================
  {
    const lines = buildTutoringLessonIcsEvent({
      lesson: makeLesson({ time: '17:00', durationMinutes: 90 }),
      groupName: 'Freitag Group',
      grade: 'A1',
      location: ''
    });
    assert.ok(lines!.includes('DTEND;TZID=Africa/Cairo:20261205T183000'), 'A 90-minute lesson starting 17:00 ends 18:30');
    passed++;
    console.log('✓ Test 4 (X-P2-5): DTEND honours the real duration');
  }

  console.log(`\nALL ${passed} SCHEDULE ICS EXPORT TESTS PASSED!`);
}

runTests().catch((err) => {
  console.error('SCHEDULE ICS EXPORT TEST FAILED:', err);
  process.exit(1);
});
