/** Review23 round18 lessons+money (NEW; rounds1-17 not repeated).
 * Rounds14-17 normalised capitalised/padded stored tokens on the
 * dashboard, booked-slot/overlap, report-unpaid and core due-cycle
 * surfaces, but the DAILY / PHANTOM / PROJECTION / UPCOMING and
 * UNPAID-SINGLES surfaces still compared raw tokens: a ' Cancelled '
 * lesson showed on Today (and its slot resurrected), an ' Archived '
 * group projected and announced its next slot, a ' Scheduled '
 * phantom of an archived student nagged, a ' Completed ' twin never
 * resolved pending-past, and the finance singles list offered a
 * ' Cancelled ' lesson for one-tap Pay while a ' Paid ' record
 * failed to cover its single. Stored tokens arrive capitalised/
 * padded from import/sync — variant must equal canonical, inputs
 * untouched.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round18LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { getLessonsForDate, getPendingPastLessons, isLessonCompatibleWithGroupSchedule } from '../utils/dailyLessonUtils';
import { getProjectedLessonsForRange, getUpcomingGroupSchedule, isPhantomLesson, pickUpcomingGroupLesson } from '../utils/scheduleUtils';
import { selectUnpaidSingleLessons } from '../utils/moneyUi20261215';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };

// 2026-12-22 is a Tuesday.
const grp: any = { id: 'g1', name: 'G1', type: 'online', scheduleDays: ['Tuesday'], scheduleTime: '17:00', sessionCount: 4, pricePerSession: 400 };
const stu: any = { id: 's1', name: 'S', groupId: 'g1' };
const gl = (over: any = {}): any => ({ id: 'l1', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'scheduled', ...over });

// 1. Daily: cancelled variant hidden like canonical, slot not resurrected.
eq(getLessonsForDate('2026-12-22', [gl({ status: 'cancelled' })], [grp]).length, 0, 'canonical cancelled hidden');
eq(getLessonsForDate('2026-12-22', [gl({ status: ' Cancelled ' })], [grp]).length, 0, "' Cancelled ' hidden, no resurrection");
eq(getLessonsForDate('2026-12-22', [gl({ status: 'CANCELLED' })], [grp]).length, 0, "'CANCELLED' hidden");
// includeCancelled: live re-creation beats cancelled-variant twin either order.
for (const rows of [
  [gl({ id: 'old', status: ' Cancelled ' }), gl({ id: 'new', status: 'scheduled' })],
  [gl({ id: 'new', status: 'scheduled' }), gl({ id: 'old', status: ' Cancelled ' })],
]) {
  const day = getLessonsForDate('2026-12-22', rows, [grp], undefined, { includeCancelled: true });
  eq(day.length, 1, 'includeCancelled one row per slot');
  eq(day[0].id, 'new', 'live row beats cancelled-variant twin');
}

// 2. Archived-variant group: no projection, no daily row, no next slot, incompatible.
const archGrp: any = { ...grp, status: ' Archived ' };
eq(getProjectedLessonsForRange('2026-12-22', '2026-12-22', [grp], []).length, 1, 'active group projects');
eq(getProjectedLessonsForRange('2026-12-22', '2026-12-22', [{ ...grp, status: 'archived' }], []).length, 0, 'canonical archived projects nothing');
eq(getProjectedLessonsForRange('2026-12-22', '2026-12-22', [archGrp], []).length, 0, "' Archived ' group projects nothing");
eq(getLessonsForDate('2026-12-22', [], [archGrp]).length, 0, "' Archived ' group: empty day");
eq(getUpcomingGroupSchedule(archGrp, new Date(2026, 11, 21, 9, 0)), null, "' Archived ' group announces no next slot");
eq(isLessonCompatibleWithGroupSchedule(gl(), archGrp), false, "' Archived ' group incompatible");
eq(isLessonCompatibleWithGroupSchedule(gl(), grp), true, 'active group compatible (neighbour)');

// 3. Phantom: scheduled/archived variants in either position.
const archStu: any = { ...stu, status: ' Archived ' };
eq(isPhantomLesson(gl({ groupId: 'quick_group', studentId: 's1' }), [archStu], [grp]), true, "' Archived ' student phantom");
eq(isPhantomLesson(gl({ groupId: 'quick_group', studentId: 's1', status: ' Scheduled ' }), [{ ...stu, status: 'archived' }], [grp]), true, "' Scheduled ' phantom of archived student");
eq(isPhantomLesson(gl(), [stu], [archGrp]), true, "' Archived ' group phantom");
eq(isPhantomLesson(gl({ status: ' Completed ' }), [stu], [archGrp]), false, 'completed history never phantom (neighbour)');
eq(isPhantomLesson(gl(), [stu], [grp]), false, 'active lesson not phantom (neighbour)');

// 4. Pending-past: completed-variant twin resolves; phantom variant does not nag.
const past = (over: any = {}): any => ({ id: 'p1', groupId: 'g1', date: '2026-12-15', time: '17:00', status: 'scheduled', ...over });
eq(getPendingPastLessons([past()], '2026-12-21').length, 1, 'past scheduled nags (neighbour)');
eq(getPendingPastLessons([past(), past({ id: 'p2', status: 'completed' })], '2026-12-21').length, 0, 'canonical completed twin resolves');
eq(getPendingPastLessons([past(), past({ id: 'p2', status: ' Completed ' })], '2026-12-21').length, 0, "' Completed ' twin resolves");
eq(getPendingPastLessons([past({ groupId: 'quick_group', studentId: 's1' })], '2026-12-21', [], [archStu], [grp]).length, 0, "' Archived ' student pending-past does not nag");

// 5. Upcoming pick: scheduled variant is next; cancelled variant never is.
eq(pickUpcomingGroupLesson([gl({ id: 'a', status: ' Scheduled ' })], 'g1', '2026-12-21')?.id, 'a', "' Scheduled ' is upcoming");
eq(pickUpcomingGroupLesson([gl({ id: 'a', status: ' Cancelled ' }), gl({ id: 'b', date: '2026-12-29' })], 'g1', '2026-12-21')?.id, 'b', "' Cancelled ' never upcoming");

// 6. Unpaid singles (money): variant = canonical in both directions.
const single = (over: any = {}): any => ({
  id: 'x1', studentId: 's1', date: '2026-12-15', time: '17:00', status: 'completed',
  amountDue: 400, amountPaid: 0, paymentStatus: 'pending', ...over,
});
const singles = (lessons: any[], payments: any[] = [], students: any[] = [stu]) =>
  selectUnpaidSingleLessons({ lessons, payments, groups: [], students, todayStr: '2026-12-21' }).length;
eq(singles([single()]), 1, 'canonical unpaid single listed');
eq(singles([single({ status: ' Cancelled ' })]), 0, "' Cancelled ' single never payable");
eq(singles([single({ status: ' Completed ', paymentStatus: undefined })]), 1, "' Completed ' single listed");
eq(singles([single({ status: 'scheduled', paymentStatus: ' Pending ' })]), 1, "' Pending ' single listed");
eq(singles([single()], [{ id: 'pay1', studentId: 's1', status: ' Paid ', amountPaid: 400, lessonIds: ['x1'] }]), 0, "' Paid ' record covers its single");
eq(singles([single()], [{ id: 'pay1', studentId: 's1', status: 'pending', paymentType: ' Exemption ', amountPaid: 0, lessonIds: ['x1'] }]), 0, "' Exemption ' record covers its single");
eq(singles([single()], [], [archStu]), 0, "' Archived ' student single not payable");
eq(singles([single({ studentId: undefined, studentName: 'Ghost', paymentStatus: ' Paid ', amountPaid: 400 })], [], []), 0, "nameless ' Paid ' stamp with money settles");
eq(singles([single({ studentId: undefined, studentName: 'Ghost', paymentStatus: ' Paid ', amountPaid: 0 })], [], []), 1, "nameless ' Paid ' on 0 still listed (paid-on-0 guard)");

// 7. Inputs untouched.
const frozen = gl({ status: ' Cancelled ' });
getLessonsForDate('2026-12-22', [frozen], [archGrp]);
eq(frozen.status, ' Cancelled ', 'lesson status untouched');
eq(archGrp.status, ' Archived ', 'group status untouched');

console.log(`review23Round18LessonsMoney20261221: ${n} assertions passed`);
