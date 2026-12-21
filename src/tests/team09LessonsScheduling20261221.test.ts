import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  findStandingConflictedSlots, getDayNumber, getGroupScheduleSlots,
  getProjectedLessonsForRange, getUpcomingGroupSchedule,
  isDateMatchingGroupRecurrence, isStudentMatchingLessonWeek,
  projectStandingGroupSlotsForDate,
} from '../utils/scheduleUtils';
import { checkOverlap } from '../utils/lessonUtils';
import { findMissingStandingLessons } from '../utils/missingStandingLessons';
import { detectCurrentScheduledGroup, filterGroupsByDayAndTime } from '../utils/groupScheduleUtils';
import { getBookedSlotsForDate } from '../utils/timeUtils';

/** Team09 lessons scheduling/recurrence 2026-12-21. Run: npx tsx src/tests/team09LessonsScheduling20261221.test.ts */
let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log('ok -', name); };
const G = (o: any = {}) => ({
  id: 'g1', name: 'G', type: 'online', scheduleDays: ['Monday'],
  scheduleTime: '17:00', sessionCount: 4, ...o,
});

check('corrupt schedule shapes never crash slot resolution', () => {
  assert.deepEqual(getGroupScheduleSlots(G({ schedules: [null] })), [{ day: 'Mo', time: '17:00' }]);
  assert.deepEqual(getGroupScheduleSlots(G({ schedules: [{ time: '09:00' }] })), [{ day: 'Mo', time: '17:00' }]);
  assert.deepEqual(getGroupScheduleSlots(G({ schedules: 'Monday' })), [{ day: 'Mo', time: '17:00' }]);
  assert.deepEqual(getGroupScheduleSlots(G({ scheduleDays: [null, 1, 'Tuesday'] })),
    [{ day: 'Mo', time: '17:00' }, { day: 'Di', time: '17:00' }]);
  assert.deepEqual(getGroupScheduleSlots(G({ schedules: [{ day: 3, time: '09:00' }] })),
    [{ day: 'Mi', time: '09:00' }]);
  assert.equal(getDayNumber(null as any), -1);
  assert.equal(getDayNumber(5 as any), 5);
  // surviving slot keeps its own time when a corrupt entry precedes it
  const grp = G({ schedules: [null, { day: 'Monday', time: '09:00' }], scheduleTime: undefined });
  assert.equal(filterGroupsByDayAndTime([grp], 'monday', 'morning').length, 1);
  assert.equal(filterGroupsByDayAndTime([grp], 'monday', 'evening').length, 0);
  assert.equal(detectCurrentScheduledGroup([G({ schedules: [null] })], new Date(2026, 11, 21, 17)).group?.id, 'g1');
});

check('day aliases: Egyptian Arabic + tues/thurs', () => {
  assert.equal(getDayNumber('الاتنين'), 1);
  assert.equal(getDayNumber('الجمعه'), 5);
  assert.equal(getDayNumber('tues'), 2);
  assert.equal(getDayNumber('thurs'), 4);
});

check('invalid date is in neither alternating week', () => {
  assert.equal(isDateMatchingGroupRecurrence('biweekly_a', 'garbage'), false);
  assert.equal(isDateMatchingGroupRecurrence('biweekly_b', 'garbage'), false);
  assert.equal(isStudentMatchingLessonWeek('biweekly_b', 'garbage'), false);
  assert.equal(isDateMatchingGroupRecurrence('weekly', 'garbage'), true);
});

check('out-of-range slot times project/announce nothing', () => {
  for (const time of ['25:00', '17:99', '13:00 PM', '0:30 PM', 'abc']) {
    const grp = G({ scheduleTime: time });
    assert.deepEqual(projectStandingGroupSlotsForDate([grp], '2026-12-21'), [], time);
    assert.equal(getUpcomingGroupSchedule(grp, new Date(2026, 11, 21, 10)), null, time);
    assert.deepEqual(getProjectedLessonsForRange('2026-12-21', '2026-12-21', [grp], []), [], time);
  }
  // valid 12h still works
  assert.equal(getUpcomingGroupSchedule(G({ scheduleTime: '5:00 PM' }), new Date(2026, 11, 21, 10))?.time, '17:00');
});

check('cross-midnight overlap (materialized)', () => {
  const late = { id: 'a', groupId: 'g1', date: '2026-12-21', time: '23:30', durationMinutes: 60, status: 'scheduled' };
  const early = { id: 'b', groupId: 'g2', date: '2026-12-22', time: '00:15', durationMinutes: 60, status: 'scheduled' };
  assert.equal(checkOverlap(late, early), true);
  assert.equal(checkOverlap(early, late), true);
  assert.equal(checkOverlap(late, { ...early, time: '00:30' }), false, 'back-to-back at spill end');
  assert.equal(checkOverlap(late, { ...early, date: '2026-12-23' }), false, 'two days apart');
});

check('cross-midnight standing conflicts incl. week-boundary parity', () => {
  const tueEarly = G({ id: 'g2', scheduleDays: ['Tuesday'], scheduleTime: '00:15' });
  const monLate = G({ scheduleDays: ['Monday'], scheduleTime: '23:30' });
  assert.equal(findStandingConflictedSlots(tueEarly, [monLate]).length, 1);
  // own two slots spilling into each other
  assert.equal(findStandingConflictedSlots(
    G({ schedules: [{ day: 'Monday', time: '23:30' }, { day: 'Tuesday', time: '00:15' }] }), []).length, 1);
  // Sun 23:30 week A spills into Mon week B: conflicts Mon biweekly_b, not biweekly_a
  const sunA = G({ scheduleDays: ['Sunday'], scheduleTime: '23:30', scheduleRecurrence: 'biweekly_a' });
  const monB = G({ id: 'g2', scheduleDays: ['Monday'], scheduleTime: '00:15', scheduleRecurrence: 'biweekly_b' });
  const monA = G({ id: 'g2', scheduleDays: ['Monday'], scheduleTime: '00:15', scheduleRecurrence: 'biweekly_a' });
  assert.equal(findStandingConflictedSlots(monB, [sunA]).length, 1);
  assert.equal(findStandingConflictedSlots(monA, [sunA]).length, 0);
  // opposite parities same weekday still never meet
  assert.equal(findStandingConflictedSlots(
    G({ id: 'g2', scheduleRecurrence: 'biweekly_b' }),
    [G({ scheduleRecurrence: 'biweekly_a' })]).length, 0);
});

check('missing-standing heal: corrupt time + bounded horizon', () => {
  assert.deepEqual(findMissingStandingLessons([G({ scheduleTime: '25:00' })], [],
    { today: '2026-12-21', automaticDeletedIds: new Set(['l_auto_g1_2026-12-21_']) }), []);
  const out = findMissingStandingLessons([G()], [], {
    today: '2026-12-21', horizonDays: 1e9,
    automaticDeletedIds: new Set(['l_auto_g1_2027-12-20_1700']),
  });
  assert.ok(out.length <= 54, `horizon capped, got ${out.length}`);
});

check('projected range is bounded', () => {
  const out = getProjectedLessonsForRange('2026-12-21', '2126-12-21', [G()], []);
  assert.ok(out.length > 200 && out.length < 300, `5y cap, got ${out.length}`);
});

check('booked slots: prev-day spill blocks, corrupt time does not', () => {
  const spill = getBookedSlotsForDate('2026-12-22',
    [{ id: 'a', groupId: 'g1', date: '2026-12-21', time: '23:30', durationMinutes: 60, status: 'scheduled' } as any], [G()]);
  assert.equal(spill.length, 1);
  assert.equal(spill[0].endMin, 30);
  assert.deepEqual(getBookedSlotsForDate('2026-12-22',
    [{ id: 'a', groupId: 'g1', date: '2026-12-22', time: 'abc', durationMinutes: 60, status: 'scheduled' } as any], [G()]), []);
  assert.deepEqual(getBookedSlotsForDate('2026-12-22',
    [{ id: 'a', groupId: 'g1', date: '2026-12-21', time: '17:00', durationMinutes: 60, status: 'scheduled' } as any], [G()]), [],
    'yesterday non-spill does not block');
});

check('generators guard corrupt slot times + cap weeks (structural)', () => {
  const ctx = readFileSync(new URL('../context/AppContext.tsx', import.meta.url), 'utf8');
  const guards = ctx.match(/Team09: corrupt slot time|Team09: a corrupt slot time/g) || [];
  assert.equal(guards.length, 3, 'rolling + updateGroup + generateGroupScheduleLessons');
  assert.ok(ctx.includes('cappedNumWeeks = Math.min(104'), 'numWeeks capped');
});

console.log(`\nteam09 lessons scheduling: ${passed} passed`);
