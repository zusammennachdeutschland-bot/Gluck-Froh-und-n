import assert from 'node:assert/strict';
import { getPendingPastLessons } from '../utils/dailyLessonUtils';
import { allocateAdvancePaymentFifo, applyAdvanceCreditCoverage, calculateMonthlyIncomeForecast, getStudentAdvanceLessonCredits, linkPaidLessonsToAdvanceCredit } from '../utils/paymentUtils';
import { calculateStudentDueBannerTotals } from '../services/financeService';
import { selectUnpaidSingleLessons, summarizeDueCyclesForBanner } from '../utils/moneyUi20261215';

let n = 0;
const eq = (a: any, b: any, msg: string) => { assert.equal(a, b, msg); n++; };

// 1. Pending past: a completed quick lesson resolves its scheduled
// twin at the same student/date/time (group slots already do this;
// quick lessons keyed by id, so the twin nagged forever). A different
// time is a different lesson and still nags.
const quickTwin = getPendingPastLessons([
  { id: 'q-done', groupId: 'quick_group', studentId: 's1', date: '2026-12-20', time: '09:00', status: 'completed' },
  { id: 'q-open', groupId: 'quick_group', studentId: 's1', date: '2026-12-20', time: '09:00', status: 'scheduled' },
  { id: 'q-later', groupId: 'quick_group', studentId: 's1', date: '2026-12-20', time: '17:00', status: 'scheduled' },
] as any, '2026-12-21');
eq(quickTwin.length, 1, 'completed quick twin resolves scheduled twin');
eq(quickTwin[0].id, 'q-later', 'different-time quick lesson still pending');
// Id-less completed quick twin resolves too; another student does not.
eq(getPendingPastLessons([
  { groupId: 'quick_group', studentId: 's1', date: '2026-12-20', time: '09:00', status: 'completed' },
  { id: 'q-open2', groupId: 'quick_group', studentId: 's1', date: '2026-12-20', time: '09:00', status: 'scheduled' },
  { id: 'q-other', groupId: 'quick_group', studentId: 's2', date: '2026-12-20', time: '09:00', status: 'scheduled' },
] as any, '2026-12-21').length, 1, 'id-less completed twin resolves only its own student');

// 2. Advance coverage: one credit covers ONE id-less candidate, not
// every id-less candidate (covered set keyed by undefined id).
const advance: any = {
  id: 'adv1', studentId: 's1', status: 'paid', paymentType: 'advance_payment',
  bundleSize: 1, amountPaid: 400, paidDate: '2026-12-01', lessonIds: [],
};
const idlessCandidates: any[] = [
  { studentId: 's1', date: '2026-12-10', time: '09:00', status: 'completed', amountDue: 400 },
  { studentId: 's1', date: '2026-12-17', time: '09:00', status: 'completed', amountDue: 400 },
];
const billable = applyAdvanceCreditCoverage('s1', [advance], idlessCandidates, idlessCandidates);
eq(billable.length, 1, 'one advance credit leaves one id-less lesson billable');
eq(billable[0].date, '2026-12-17', 'earliest id-less lesson is the covered one');

// 3. Duplicate advance rows (same id, sync echo) are one credit in
// both the badge totals and coverage capacity.
eq(getStudentAdvanceLessonCredits('s1', [advance, { ...advance }], []).totalAdvanceLessons, 1,
  'duplicate advance row counts once in credits');
eq(applyAdvanceCreditCoverage('s1', [advance, { ...advance }], idlessCandidates, idlessCandidates).length, 1,
  'duplicate advance row does not double coverage capacity');

// 4. Unpaid singles list: the advance-covered id-less single drops,
// the uncovered one stays (covered set keyed by undefined id kept both).
const singles = selectUnpaidSingleLessons({
  lessons: idlessCandidates.map(l => ({ ...l, paymentStatus: 'pending' })),
  payments: [advance], groups: [], students: [{ id: 's1', name: 'A' } as any],
  todayStr: '2026-12-21',
});
eq(singles.length, 1, 'unpaid singles: covered id-less drops, uncovered stays');
eq(singles[0].date, '2026-12-17', 'unpaid singles keeps the uncovered lesson');

// 5. Due banner: duplicate payment rows (same id, no lesson ids to
// prorate by) count once; duplicate due-cycle rows count once.
const pendingRec: any = {
  id: 'p1', studentId: 's1', status: 'pending', amountDue: 400, amountPaid: 0,
  lessonIds: ['l1'], lessonDates: ['2026-12-10'],
};
const noLessonRec: any = { ...pendingRec, id: 'p2', lessonIds: [], lessonDates: ['2026-12-10'] };
eq(calculateStudentDueBannerTotals([], [noLessonRec, { ...noLessonRec }]).totalAmountDueFromStudents, 400,
  'duplicate standalone pending row counts once in banner');
const cycle: any = { id: 'c1', studentId: 's1', amountDue: 400, lessonIds: [] };
eq(calculateStudentDueBannerTotals([cycle, { ...cycle }], []).totalAmountDueFromStudents, 400,
  'duplicate due-cycle row counts once in banner');
eq(summarizeDueCyclesForBanner([cycle, { ...cycle }]).total, 400,
  'duplicate due-cycle row counts once in banner summary');
eq(summarizeDueCyclesForBanner([cycle, { ...cycle }]).count, 1,
  'duplicate due-cycle row is one banner cycle');
// Distinct records/cycles still both count.
eq(calculateStudentDueBannerTotals([], [noLessonRec, { ...noLessonRec, id: 'p3' }]).totalAmountDueFromStudents, 800,
  'distinct pending records both count');

// 6. Duplicate advance row in linkPaidLessonsToAdvanceCredit: one
// credit links ONE paid lesson; the echo must not take a second and
// overwrite the first link in the updates map.
const paidLessons: any[] = [
  { id: 'l1', studentId: 's1', date: '2026-12-10', time: '09:00', status: 'completed' },
  { id: 'l2', studentId: 's1', date: '2026-12-17', time: '09:00', status: 'completed' },
];
const linked = linkPaidLessonsToAdvanceCredit([advance, { ...advance }], 's1', ['l1', 'l2'], paidLessons);
eq(linked[0].lessonIds.join(','), 'l1', 'duplicate advance links only one lesson');

// 7. Monthly forecast: duplicate due-cycle rows count once.
const fcCycle: any = { id: 'fc1', studentId: 's1', status: 'due', amountDue: 400, lessonDates: ['10/12/2026'] };
eq(calculateMonthlyIncomeForecast([fcCycle, { ...fcCycle }], new Date(2026, 11, 21))[0].totalAmount, 400,
  'duplicate cycle row counts once in forecast');

// 8. FIFO allocation: duplicate debt rows (same id, no lesson ids)
// are one debt — cash settles it once, the rest stays advance excess.
const debtRec: any = {
  id: 'd1', studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G',
  amountDue: 400, amountPaid: 0, status: 'pending', dueDate: '2026-12-10',
  lessonIds: [], lessonDates: ['10/12/2026'],
};
const fifo = allocateAdvancePaymentFifo(
  { studentId: 's1', studentName: 'A', groupId: 'g1', groupName: 'G', numberOfLessons: 0, amount: 800, todayStr: '2026-12-21' },
  [debtRec, { ...debtRec }],
  [{ id: 's1', name: 'A', groupId: 'g1', pricePerLesson: 400, paymentPlan: 'per_lesson' } as any],
  [{ id: 'g1', name: 'G', pricePerSession: 400, paymentCycle: 'per_lesson', sessionCount: 1 } as any],
  []);
eq(fifo.allocatedToDebtAmount, 400, 'duplicate debt row settles once in FIFO');
eq(fifo.excessAdvanceAmount, 400, 'remaining cash stays advance excess');

console.log(`review23Round8LessonsMoney: ${n} checks passed`);
