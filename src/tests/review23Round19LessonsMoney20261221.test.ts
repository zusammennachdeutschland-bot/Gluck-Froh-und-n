/** Review23 round19 lessons+money (NEW; rounds1-18 not repeated).
 * Rounds14-18 normalised capitalised/padded stored tokens on the
 * dashboard, daily/projection, report-unpaid, due-cycle and singles
 * surfaces, but the RENUMBER / MERGE / UN-PAY / REPRICE surfaces
 * still compared raw tokens: a ' Cancelled ' pivot never compacted
 * the cycle tail (and a cancelled tail row was renumbered), a
 * ' Completed ' future lesson lost its historical package total, a
 * ' Completed '/' Paid ' duplicate lost dedupe to a stale scheduled/
 * pending twin (paid/exempted entries re-billed), a ' Paid ' entry
 * survived un-pay, and a ' Paid '/' Advance_Payment ' record was
 * repriced by a group price change. Stored tokens arrive
 * capitalised/padded from import/sync — variant must equal
 * canonical, inputs untouched.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round19LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import {
  areDuplicateLessons, assignSessionNumberForNewLesson, isGroupPerLesson,
  pickAuthoritativeLesson, resequenceScheduledLessonsAfterChange,
} from '../utils/lessonUtils';
import {
  recalculatePendingPaymentsForGroupPriceChange, removeStudentPaymentFromLessons,
} from '../utils/paymentUtils';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const norm = (v: any) => String(v ?? '').trim().toLowerCase();

const grp: any = { id: 'g1', name: 'G1', sessionCount: 4 };
const gl = (over: any = {}): any => ({
  id: 'a', groupId: 'g1', date: '2026-12-22', time: '17:00',
  status: 'scheduled', sessionNumber: 1, totalSessionsInPackage: 4, ...over,
});
const cycle = (pivotStatus: string) => [
  gl(),
  gl({ id: 'b', date: '2026-12-29', sessionNumber: 2, status: pivotStatus }),
  gl({ id: 'c', date: '2027-01-05', sessionNumber: 3 }),
  gl({ id: 'd', date: '2027-01-12', sessionNumber: 4 }),
];

// 1. Cancel compaction: variant pivot frees its number like canonical.
for (const st of ['cancelled', ' Cancelled ', 'CANCELLED']) {
  const rows = cycle(st);
  const out = resequenceScheduledLessonsAfterChange(rows, rows[1], { group: grp, todayStr: '2026-12-21' });
  eq(out.find((l: any) => l.id === 'c')?.sessionNumber, 2, `${st} pivot: tail takes freed number`);
  eq(out.find((l: any) => l.id === 'd')?.sessionNumber, 3, `${st} pivot: tail shifts down`);
  eq(rows[2].sessionNumber, 3, 'input tail untouched');
}
// Un-cancel inverse: variant scheduled pivot with flag shifts tail back up.
{
  const rows = [
    gl(), gl({ id: 'b', date: '2026-12-29', sessionNumber: 2, status: ' Scheduled ' }),
    gl({ id: 'c', date: '2027-01-05', sessionNumber: 2 }),
    gl({ id: 'd', date: '2027-01-12', sessionNumber: 3 }),
  ];
  const out = resequenceScheduledLessonsAfterChange(rows, rows[1],
    { group: grp, todayStr: '2026-12-21', uncancelShiftUp: true });
  eq(out.find((l: any) => l.id === 'c')?.sessionNumber, 3, 'un-cancel variant: tail back up');
  eq(out.find((l: any) => l.id === 'd')?.sessionNumber, 4, 'un-cancel variant: tail back up 2');
}
// Cancelled-variant tail row is out of scope: never renumbered/re-totalled.
{
  const rows = [gl(), gl({ id: 'b', date: '2026-12-29', sessionNumber: 2, status: ' Cancelled ', totalSessionsInPackage: 8 }),
    gl({ id: 'c', date: '2027-01-05', sessionNumber: 3 })];
  const out = resequenceScheduledLessonsAfterChange(rows, rows[0], { group: grp, todayStr: '2026-12-21' });
  const b = out.find((l: any) => l.id === 'b');
  eq(b?.totalSessionsInPackage, 8, "' Cancelled ' row keeps its total");
  eq(b?.sessionNumber, 2, "' Cancelled ' row keeps its number");
  eq(out.find((l: any) => l.id === 'c')?.sessionNumber, 3, 'live tail sticky (neighbour)');
}
// Completed-variant future lesson keeps historical package total.
{
  const rows = [gl({ status: ' Completed ', totalSessionsInPackage: 8 }),
    gl({ id: 'b', date: '2026-12-29', sessionNumber: 2 })];
  const out = resequenceScheduledLessonsAfterChange(rows, rows[1], { group: grp, todayStr: '2026-12-21' });
  eq(out[0].totalSessionsInPackage, 8, "' Completed ' keeps historical total");
}
// Assign: cancelled-variant predecessor consumed no number.
eq(assignSessionNumberForNewLesson(
  gl({ id: 'new', date: '2027-01-05', sessionNumber: undefined }),
  [gl(), gl({ id: 'b', date: '2026-12-29', sessionNumber: 2, status: ' Cancelled ' })],
  { group: grp }), 2, 'new lesson takes cancelled-variant freed number');
// Per-lesson plan / package cycle tokens padded.
eq(isGroupPerLesson({ name: 'G', paymentCycle: ' Monthly ', sessionCount: 1 } as any), false,
  "' Monthly ' package cycle beats sessionCount heuristic");
{
  const rows = [{ id: 'a', studentId: 's1', date: '2026-12-22', time: '17:00', status: 'scheduled', sessionNumber: 3, totalSessionsInPackage: 4 }];
  const out = resequenceScheduledLessonsAfterChange(rows as any, rows[0] as any,
    { student: { id: 's1', name: 'S', paymentPlan: ' Per_Lesson ' }, todayStr: '2026-12-21' });
  eq(out[0].sessionNumber, 1, "' Per_Lesson ' plan numbers 1");
  eq(out[0].totalSessionsInPackage, 1, "' Per_Lesson ' plan total 1");
}

// 2. Authoritative merge: variant completed/paid/exempted wins like canonical.
{
  const done = gl({ id: 'done', status: ' Completed ', updatedAt: 100 });
  const stale = gl({ id: 'stale', status: 'scheduled', updatedAt: 200 });
  const { survivor } = pickAuthoritativeLesson(stale, done);
  eq(survivor.id, 'done', "' Completed ' twin beats newer scheduled");
  eq(norm(survivor.status), 'completed', 'survivor completed');
}
{
  const surv = gl({ id: 'x', updatedAt: 200, paymentStatus: 'pending',
    studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 0, amountDue: 400 } } });
  const dupe = gl({ id: 'y', updatedAt: 100, paymentStatus: ' Paid ',
    studentPayments: { s1: { paymentStatus: ' Paid ', amountPaid: 400, amountDue: 400 } } });
  const { survivor } = pickAuthoritativeLesson(surv, dupe);
  eq(survivor.studentPayments.s1.paymentStatus, 'paid', "' Paid ' entry survives merge");
  eq(survivor.paymentStatus, 'paid', "' Paid ' top-level survives merge");
}
{
  const surv = gl({ id: 'x', updatedAt: 100, paymentStatus: 'pending',
    studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 0 } },
    report: { paymentStatus: 'pending', studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 0 } } } });
  const dupe = gl({ id: 'y', updatedAt: 100, paymentStatus: ' Exempted ',
    studentPayments: { s1: { status: ' Exempted ', amountPaid: 0 } },
    report: { paymentStatus: 'pending', studentPayments: { s1: { status: ' Paid ', amountPaid: 400 } } } });
  const { survivor } = pickAuthoritativeLesson(surv, dupe);
  eq(survivor.studentPayments.s1.paymentStatus, 'exempted', "' Exempted ' entry survives merge");
  eq(survivor.report.studentPayments.s1.paymentStatus, 'paid', "report ' Paid ' entry survives merge");
}
// Two completed-variant lessons, no time, different sessions: not duplicates.
eq(areDuplicateLessons(
  gl({ id: 'a', time: undefined, status: ' Completed ', sessionNumber: 1 }),
  gl({ id: 'b', time: undefined, status: ' Completed ', sessionNumber: 2 })),
  false, 'completed-variant distinct sessions never merge');

// 3. Un-pay clears variant paid/partial; exempted neighbour untouched.
{
  const lesson: any = gl({ studentPayments: {
    s1: { paymentStatus: ' Paid ', amountPaid: 400, amountDue: 400 },
    s2: { paymentStatus: ' Exempted ', amountPaid: 0, amountDue: 400 },
  } });
  const out = removeStudentPaymentFromLessons([lesson], { studentId: 's1', lessonIds: ['a'] })[0] as any;
  eq(out.studentPayments.s1.paymentStatus, 'pending', "' Paid ' entry cleared on un-pay");
  eq(out.studentPayments.s1.amountPaid, 0, 'un-pay zeroes amount');
  eq(out.paymentStatus, 'partial', "' Exempted ' neighbour still settled aggregate");
  eq(lesson.studentPayments.s1.paymentStatus, ' Paid ', 'input entry untouched');
}
{
  const lesson: any = gl({ studentPayments: { s1: { status: ' Partial ', amountPaid: 100, amountDue: 400 } } });
  const out = removeStudentPaymentFromLessons([lesson], { studentId: 's1', lessonIds: ['a'] })[0] as any;
  eq(out.studentPayments.s1.paymentStatus, 'pending', "' Partial ' entry cleared on un-pay");
  eq(out.paymentStatus, 'pending', 'aggregate pending after partial un-pay');
}
{
  const lesson: any = gl({ studentPayments: { s1: { paymentStatus: ' Exempted ', amountPaid: 0 } } });
  const out = removeStudentPaymentFromLessons([lesson], { studentId: 's1', lessonIds: ['a'] })[0] as any;
  eq(out, lesson, "' Exempted ' entry never cleared by un-pay (neighbour)");
}

// 4. Price-change reprice: settled/advance variant records never repriced.
const rec = (over: any = {}): any => ({
  id: 'p1', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 1200,
  amountPaid: 0, bundleSize: 4, lessonIds: ['l1', 'l2', 'l3', 'l4'], ...over,
});
const reprice = (p: any) => recalculatePendingPaymentsForGroupPriceChange(
  [p], 'g1', new Set(['s1']), 1600, 4);
for (const [label, over] of [
  ["' Paid '", { status: ' Paid ', amountPaid: 1200 }],
  ["' Exempted '", { status: ' Exempted ' }],
  ["' Exemption ' type", { paymentType: ' Exemption ' }],
  ["' Advance_Payment ' type", { paymentType: ' Advance_Payment ', amountPaid: 1200 }],
] as const) {
  const r = reprice(rec(over));
  eq(r.changed, false, `${label} record not repriced`);
  eq(r.updatedPayments[0].amountDue, 1200, `${label} amountDue kept`);
}
{
  const r = reprice(rec({ status: ' Pending ' }));
  eq(r.changed, true, "' Pending ' record repriced (neighbour)");
  eq(r.updatedPayments[0].amountDue, 1600, "' Pending ' new price");
  const part = reprice(rec({ status: ' Partial ', amountPaid: 400 }));
  eq(part.updatedPayments[0].amountDue, 1600, "' Partial ' repriced");
  eq(part.updatedPayments[0].status, 'partial', "' Partial ' stays partial");
  eq(part.updatedPayments[0].remainingBalance, 1200, "' Partial ' remaining");
}

console.log(`review23Round19LessonsMoney20261221: ${n} assertions passed`);
