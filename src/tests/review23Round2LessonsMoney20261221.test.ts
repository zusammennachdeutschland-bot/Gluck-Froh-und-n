/** Review23 round2 lessons+money. Run: TZ=Africa/Cairo npx tsx src/tests/review23Round2LessonsMoney20261221.test.ts */
import assert from 'node:assert/strict';
import { buildProjectedSlotTombstones, findStandingConflictedSlots, getProjectedLessonsForRange, getUpcomingGroupSchedule, projectStandingGroupSlotsForDate, resolveReminderSchedule } from '../utils/scheduleUtils';
import { isDueCycleOverdue, selectUnpaidSingleLessons } from '../utils/moneyUi20261215';
import { appendPaymentHistory, computeStudentPaymentGains, reconcilePaymentHistoryEntries } from '../services/financeService';
let n = 0; const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const G = (o: any = {}) => ({ id: 'g1', name: 'A', type: 'online', scheduleDays: ['Monday'], scheduleTime: '17:00', sessionCount: 4, ...o });
const now = new Date('2026-12-21T09:00:00'); // Monday

// Invalid slot time is not midnight, not announced, not projected.
eq(findStandingConflictedSlots(G({ scheduleTime: 'abc' }), [G({ id: 'g2', scheduleTime: '00:30' })]).length, 0, 'invalid own slot no midnight conflict');
eq(findStandingConflictedSlots(G({ scheduleTime: '00:30' }), [G({ id: 'g2', scheduleTime: '17:99' })]).length, 0, 'invalid other slot no conflict');
eq(findStandingConflictedSlots(G({ lessonDurationMinutes: 'x' }), [G({ id: 'g2', scheduleTime: '17:30' })]).length, 1, 'NaN duration falls back to 60, conflict seen');
eq(findStandingConflictedSlots(G(), [G({ id: 'g2', scheduleTime: '17:30' })]).length, 1, 'real conflict still flagged');
eq(getUpcomingGroupSchedule(G({ scheduleTime: 'abc' }), now), null, 'invalid time never next slot');
eq(getUpcomingGroupSchedule(G({ scheduleTime: '17:99' }), now), null, '17:99 never next slot');
eq(getUpcomingGroupSchedule(G(), now)?.time, '17:00', 'valid upcoming unchanged');
eq(resolveReminderSchedule({ date: '2026-12-21', time: 'abc' } as any, G(), now)?.time, '17:00', 'reminder invalid lesson time falls back');
eq(projectStandingGroupSlotsForDate([G({ scheduleTime: '25:00' })] as any, '2026-12-21').length, 0, 'standing projection skips invalid');
eq(getProjectedLessonsForRange('2026-12-21', '2026-12-21', [G({ scheduleTime: 'abc' })] as any, []).length, 0, 'range projection skips invalid');
eq(getProjectedLessonsForRange('2026-12-21', '2026-12-21', [G()] as any, []).length, 1, 'range projection valid unchanged');

// Tombstone range formats / reversed / invalid.
eq(buildProjectedSlotTombstones(G(), '2026-12-21', '21.12.2026').length, 1, 'DD.MM end = one day, not 3811');
eq(buildProjectedSlotTombstones(G(), '21.12.2026', '28.12.2026').length, 2, 'DD.MM range Mondays');
eq(buildProjectedSlotTombstones(G(), '2026-12-28', '2026-12-21').length, 0, 'reversed range empty');
eq(buildProjectedSlotTombstones(G(), 'junk', '2026-12-21').length, 0, 'invalid range empty');
eq(buildProjectedSlotTombstones(G({ scheduleTime: 'abc' }), '2026-12-21', '2026-12-28').length, 0, 'invalid slot no tombstone');

// Money date-label formats.
eq(isDueCycleOverdue({ lessonDates: ['01.12.2026 (Session 1/4)'] } as any, '2026-12-21'), true, 'DD.MM label overdue');
eq(isDueCycleOverdue({ lessonDates: ['01/12/2026'] } as any, '21.12.2026'), true, 'variant today overdue');
eq(isDueCycleOverdue({ lessonDates: ['25.12.2026'] } as any, '2026-12-21'), false, 'future not overdue');
const student: any = { id: 's1', name: 'S', groupId: 'g1' };
const single: any = { id: 'x1', date: '2026-12-01', time: '10:00', status: 'completed', type: 'online', studentId: 's1', amountDue: 400, amountPaid: 0, paymentStatus: 'pending' };
const paidSig: any = { id: 'p1', studentId: 's1', status: 'paid', amountPaid: 400, lessonIds: [], lessonDates: ['01.12.2026 (Session 1/4)'] };
assert.deepEqual(selectUnpaidSingleLessons({ lessons: [single], payments: [paidSig], groups: [], students: [student], todayStr: '2026-12-21' }), [], 'DD.MM paid signature covers single'); n++;
assert.deepEqual(selectUnpaidSingleLessons({ lessons: [{ ...single, date: '25.12.2026' }], payments: [], groups: [], students: [student], todayStr: '21.12.2026' }), [], 'future single hidden with variant today'); n++;

// Zoned ISO collections bucket on Cairo day; history dates normalize.
const gains = computeStudentPaymentGains([{ id: 'p', status: 'paid', amountPaid: 400, paidDate: '2026-12-21T23:30:00.000Z' } as any], '2026-12-22');
eq(gains.dailyTotal, 400, 'zoned evening collection on Cairo day');
eq(computeStudentPaymentGains([{ id: 'p', status: 'paid', amountPaid: 400, paidDate: '21.12.2026' } as any], '21.12.2026').dailyTotal, 400, 'variant paidDate/today');
assert.deepEqual(reconcilePaymentHistoryEntries([{ date: '21.12.2026', amount: 400 }], 400), [{ date: '2026-12-21', amount: 400 }], 'history DD.MM normalized'); n++;
assert.deepEqual(appendPaymentHistory({ paidDate: '2026-12-21T23:30:00.000Z' } as any, 0, 400, '2026-12-21T23:30:00.000Z'),
  [{ date: '2026-12-22', amount: 400 }], 'append history zoned date normalized'); n++;

console.log(`review23Round2LessonsMoney: ${n} checks passed`);
