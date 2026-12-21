import assert from 'node:assert/strict';
import { allocateAdvancePaymentFifo } from '../utils/paymentUtils';
import { computeStudentPaymentGains } from '../services/financeService';
import { pickUpcomingGroupLesson } from '../utils/scheduleUtils';
import { getPendingPastLessons } from '../utils/dailyLessonUtils';

let n = 0;
const eq = (a: any, b: any, msg: string) => { assert.equal(a, b, msg); n++; };

const student: any = { id: 's1', name: 'A', groupId: 'g1', pricePerLesson: 400, paymentPlan: 'per_lesson' };
const group: any = { id: 'g1', name: 'G', pricePerSession: 400, paymentCycle: 'per_lesson', sessionCount: 1 };

// 1. FIFO cash partially settling an already-partial record is TODAY's
// collection: history must carry it on the collection day, not seed
// the shortfall on the record's old paidDate in gains.
const partial: any = {
  id: 'p1', studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G',
  amountDue: 1600, amountPaid: 800, status: 'partial', paidDate: '2026-12-01',
  dueDate: '2026-12-01', lessonIds: ['l1', 'l2', 'l3', 'l4'], lessonDates: [],
  paymentHistory: [{ date: '2026-12-01', amount: 800 }],
};
const alloc1 = allocateAdvancePaymentFifo(
  { studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G', numberOfLessons: 0, amount: 400, todayStr: '2026-12-21' },
  [partial], [student], [group], []);
const rec1 = alloc1.updatedPayments.find(p => p.id === 'p1')!;
eq(rec1.amountPaid, 1200, 'FIFO partial amountPaid');
eq(computeStudentPaymentGains(alloc1.updatedPayments, '2026-12-21').dailyTotal, 400, 'FIFO partial cash buckets today');
eq(computeStudentPaymentGains(alloc1.updatedPayments, '2026-12-01').dailyTotal, 800, 'earlier partial stays on its day');

// 2. Advance excess split: 1000 at 400/lesson = 800 advance record +
// 200 pending remainder. Both are cash collected today — gains must
// total the 1000 actually received, not just the advance record.
const alloc2 = allocateAdvancePaymentFifo(
  { studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G', numberOfLessons: 0, amount: 1000, todayStr: '2026-12-21' },
  [], [student], [group], []);
eq(computeStudentPaymentGains(alloc2.updatedPayments, '2026-12-21').dailyTotal, 1000, 'advance + remainder gains = cash received');

// 3. No recorded price: whole excess rides the pending remainder
// record — still cash collected today, gains must show it.
const noPriceStudent: any = { id: 's2', name: 'B', groupId: 'g2' };
const noPriceGroup: any = { id: 'g2', name: 'G2', sessionCount: 4 };
const alloc3 = allocateAdvancePaymentFifo(
  { studentId: 's2', studentName: 'B', groupId: 'g2', groupName: 'G2', numberOfLessons: 0, amount: 500, todayStr: '2026-12-21' },
  [], [noPriceStudent], [noPriceGroup], []);
eq(computeStudentPaymentGains(alloc3.updatedPayments, '2026-12-21').dailyTotal, 500, 'no-price advance cash buckets today');
// A plain pending debt record with carried amountPaid is NOT advance
// credit and stays out of gains (no double count with its origin).
eq(computeStudentPaymentGains(
  [{ id: 'pd', studentId: 's1', status: 'pending', amountDue: 1600, amountPaid: 800, paidDate: '2026-12-21', lessonIds: ['l1'] } as any],
  '2026-12-21').dailyTotal, 0, 'pending debt record stays out of gains');

// 4. Reminder pick: today's lesson whose slot already ended is not
// "next" — the following scheduled lesson is. A lesson still inside
// its slot stays pickable; no-now callers keep date-only behaviour.
const lessons: any[] = [
  { id: 'today-past', groupId: 'g1', date: '2026-12-21', time: '09:00', durationMinutes: 60, status: 'scheduled' },
  { id: 'next', groupId: 'g1', date: '2026-12-28', time: '09:00', durationMinutes: 60, status: 'scheduled' },
];
eq(pickUpcomingGroupLesson(lessons, 'g1', '2026-12-21', new Date(2026, 11, 21, 18, 0))?.id, 'next', 'ended today lesson not next');
eq(pickUpcomingGroupLesson(
  [{ id: 'live', groupId: 'g1', date: '2026-12-21', time: '17:00', durationMinutes: 60, status: 'scheduled' }, ...lessons.slice(1)],
  'g1', '2026-12-21', new Date(2026, 11, 21, 17, 30))?.id, 'live', 'lesson inside its slot still next');
eq(pickUpcomingGroupLesson(lessons, 'g1', '2026-12-21')?.id, 'today-past', 'no-now keeps date-only pick');

// 5. Pending past: two id-less quick lessons at different times are
// two lessons (round6 fixed this collapse in getLessonsForDate).
const pending = getPendingPastLessons([
  { groupId: 'quick_group', studentId: 's1', date: '2026-12-20', time: '09:00', status: 'scheduled' },
  { groupId: 'quick_group', studentId: 's1', date: '2026-12-20', time: '17:00', status: 'scheduled' },
] as any, '2026-12-21');
eq(pending.length, 2, 'id-less quick past lessons both listed');

console.log(`review23Round7LessonsMoney: ${n} checks passed`);
