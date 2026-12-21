/** Review23 round17 lessons+money (NEW; rounds1-16 not repeated).
 * Rounds15-16 normalised status tokens on neighbouring surfaces
 * (quick-pay, dedupe, due-by, reports-unpaid, advance-credit), but
 * the CORE calculateDuePaymentCycles still compared raw stored
 * tokens: ' Completed ' lessons never billed, a ' Paid ' record
 * re-billed its cycle, ' Cancelled ' lessons on a record were not
 * prorated out. Stored tokens arrive capitalised/padded from
 * import/sync — variant must equal canonical, inputs untouched.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round17LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { calculateDuePaymentCycles, expandPaidLessonIdsToCycles, isGrouplessPaidOnZeroLesson } from '../utils/paymentUtils';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };

const grp: any = { id: 'g1', name: 'G1', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 1600, pricePerSession: 400, scheduleDays: ['Tuesday'], scheduleTime: '17:00', type: 'online' };
const stu: any = { id: 's1', name: 'S', groupId: 'g1', bundleSize: 4, paymentDueTiming: 'on_completion', parentPhone: '01000000000' };
const lessons4 = (over: any = {}) => [1, 2, 3, 4].map((i) => ({
  id: `l${i}`, date: `2026-11-0${i}`, time: '10:00', groupId: 'g1', status: 'completed', sessionNumber: i,
  totalSessionsInPackage: 4, studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 0 } },
  ...over,
}));
const total = (cycles: any[]) => cycles.reduce((s, c) => s + c.amountDue, 0);
const ids = (cycles: any[]) => cycles.flatMap((c) => c.lessonIds || []).slice().sort();
const due = (s: any, g: any, l: any, p: any) => calculateDuePaymentCycles(s, g, l, p);

// 1. Completed variant bills exactly like canonical completed.
{
  const canon = due([stu], [grp], lessons4(), []);
  const variant = due([stu], [grp],
    lessons4({ status: ' Completed ', studentPayments: { s1: { paymentStatus: ' Pending ', amountPaid: 0 } } }), []);
  eq(total(canon), 1600, 'canonical completed cycle due 1600');
  eq(total(variant), total(canon), "' Completed ' lessons bill like completed");
  deep(ids(variant), ids(canon), "' Completed ' lesson ids match canonical");
}

// 2. Paid record variant settles its cycle (no re-bill).
for (const rec of [
  { status: ' Paid ' },
  { status: 'PAID' },
  { status: ' Exempted ' },
  { status: 'pending', paymentType: ' Exemption ' },
]) {
  const pay: any = { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 1600, amountPaid: 1600, bundleSize: 4, lessonIds: ['l1', 'l2', 'l3', 'l4'], ...rec };
  eq(total(due([stu], [grp], lessons4(), [pay])), 0,
    `record ${JSON.stringify(rec)} settles the cycle`);
}

// 3. Paid entry / report variants settle; explicit pending still wins.
eq(total(due([stu], [grp],
  lessons4({ studentPayments: { s1: { paymentStatus: ' PAID ', amountPaid: 400 } } }), [])), 0,
  "' PAID ' per-student entry settles");
eq(total(due([stu], [grp],
  lessons4({ status: 'Completed', paymentStatus: ' Paid ' }), [])), 1600,
  "explicit ' Pending ' entry beats stale ' Paid ' stamp (still bills)");

// 4. Cancelled variant on a record prorates out like canonical:
// 2 completed + 2 cancelled of a 1600 record owes only the real half.
{
  const mk = (cancelledStatus: string) => {
    const ls = lessons4().map((l, i) => i >= 2 ? { ...l, status: cancelledStatus } : l);
    const pay: any = {
      id: 'p1', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 1600, amountPaid: 0,
      bundleSize: 4, lessonIds: ['l1', 'l2', 'l3', 'l4'],
      lessonDates: ['2026-11-01 (Session 1/4)', '2026-11-02 (Session 2/4)', '2026-11-03 (Session 3/4)', '2026-11-04 (Session 4/4)'],
    };
    return due([stu], [grp], ls, [pay]);
  };
  eq(total(mk('cancelled')), 800, 'canonical cancelled half prorated out');
  eq(total(mk(' Cancelled ')), 800, "' Cancelled ' half prorated out");
  eq(total(mk('CANCELLED')), 800, "'CANCELLED' half prorated out");
}

// 5. Archived / absent variants: archived student owes nothing,
// absent lessons never bill.
eq(total(due([{ ...stu, status: ' Archived ' }], [grp], lessons4(), [])), 0,
  "' Archived ' student owes nothing");
eq(total(due([stu], [grp],
  lessons4({ report: { attendanceStatus: ' Absent ' } }), [])), 0,
  "' Absent ' lessons never bill");
eq(total(due([stu], [grp],
  lessons4({ report: { studentAttendance: { s1: ' ABSENT ' } } }), [])), 0,
  "per-student ' ABSENT ' never bills");

// 6. Paid-on-0 guard survives normalisation: a groupless ' Paid '
// stamp with no money behind it still bills (0 is never paid).
{
  const solo: any = { ...stu, groupId: undefined, bundleSize: 1, pricePerLesson: 400 };
  const lesson: any = {
    id: 'x1', date: '2026-11-01', time: '10:00', status: ' Completed ', studentId: 's1',
    amountDue: 400, amountPaid: 0, paymentStatus: ' Paid ', sessionNumber: 1, totalSessionsInPackage: 1,
  };
  eq(total(due([solo], [], [lesson], [])), 400, "groupless ' Paid ' on 0 still bills");
  eq(total(due([solo], [], [{ ...lesson, amountPaid: 400 }], [])), 0,
    "groupless ' Paid ' with money settles");
}

// 7. Advance-credit variant covers its lessons in the core too.
{
  const pay: any = {
    id: 'adv1', studentId: 's1', groupId: 'g1', status: ' Paid ', paymentType: ' Advance_Payment ',
    amountDue: 1600, amountPaid: 1600, advanceAmount: 1600, bundleSize: 4,
    paidDate: '2026-10-01', createdAt: '2026-10-01', lessonIds: [],
  };
  eq(total(due([stu], [grp], lessons4(), [pay])), 0, "' Advance_Payment ' credit covers cycle");
}

// 8. Upfront timing variant surfaces a started cycle like canonical.
{
  const one = lessons4().slice(0, 1);
  const canon = due([{ ...stu, paymentDueTiming: 'upfront' }], [grp], one, []);
  const variant = due([{ ...stu, paymentDueTiming: ' Upfront ' }], [grp], one, []);
  eq(total(variant), total(canon), "' Upfront ' timing = upfront");
  eq(total(canon) > 0, true, 'upfront started cycle is due');
}

// 8b. Paid-bundle expansion variant: a ' Paid ' whole-cycle record
// listing one lesson settles the rest of its cycle too
// (expandPaidLessonIdsToCycles compared raw status/paymentType).
{
  const pay: any = {
    id: 'p1', studentId: 's1', groupId: 'g1', status: ' Paid ', paymentType: ' Cycle ',
    amountDue: 1600, amountPaid: 1600, bundleSize: 4, lessonIds: ['l1'],
  };
  eq(total(due([stu], [grp], lessons4(), [pay])), 0, "' Paid ' bundle expands to whole cycle");
  // Group type variant: online bills, offline auto-paid settles.
  const noEntry = lessons4({ status: ' Completed ', studentPayments: undefined });
  eq(total(due([stu], [{ ...grp, type: ' Online ' }], noEntry, [])), 1600, "' Online ' group bills");
  eq(total(due([stu], [{ ...grp, type: ' Offline ' }], noEntry, [])), 0, "' Offline ' group auto-paid");
}

// 8c. Direct helper callers get the same variant parity (not only
// via calculateDuePaymentCycles' entry normalisation).
{
  const pay: any = {
    id: 'p1', studentId: 's1', groupId: 'g1', status: ' Paid ', paymentType: ' Cycle ',
    amountDue: 1600, amountPaid: 1600, bundleSize: 4, lessonIds: ['l1'],
  };
  const expanded = expandPaidLessonIdsToCycles({
    student: stu, group: grp, lessons: lessons4() as any, payments: [pay],
    paidLessonIds: new Set(['l1']),
  });
  deep([...expanded].sort(), ['l1', 'l2', 'l3', 'l4'], "direct expand: ' Paid ' bundle settles cycle");
  eq(isGrouplessPaidOnZeroLesson(
    { id: 'x1', status: ' Completed ', studentId: 's1', paymentStatus: ' Paid ', amountPaid: 0 } as any, 's1'),
    true, "direct groupless: ' Paid ' on 0 recognised");
  eq(isGrouplessPaidOnZeroLesson(
    { id: 'x1', status: 'completed', studentId: 's1', paymentStatus: ' Paid ', amountPaid: 400 } as any, 's1'),
    false, "direct groupless: ' Paid ' with money not paid-on-0");
}

// 9. Inputs are not mutated by normalisation.
{
  const ls = lessons4({ status: ' Completed ', studentPayments: { s1: { paymentStatus: ' Pending ' } } });
  const pay: any = { id: 'p1', studentId: 's1', status: ' Paid ', amountDue: 1600, amountPaid: 1600, lessonIds: ['l1'] };
  const s = { ...stu, status: ' Active ' };
  due([s], [grp], ls, [pay]);
  eq(ls[0].status, ' Completed ', 'lesson status untouched');
  eq(ls[0].studentPayments.s1.paymentStatus, ' Pending ', 'entry status untouched');
  eq(pay.status, ' Paid ', 'record status untouched');
  eq(s.status, ' Active ', 'student status untouched');
}

console.log(`review23Round17LessonsMoney: ${n} checks passed`);
