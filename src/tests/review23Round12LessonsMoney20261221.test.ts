/** Review23 round12 lessons+money. Run: TZ=Africa/Cairo npx tsx src/tests/review23Round12LessonsMoney20261221.test.ts */
import assert from 'node:assert/strict';
import {
  getDuePaymentReminders, getStudentCyclePricing, hasExplicitStudentPrice,
} from '../utils/paymentUtils';
import {
  assignSessionNumberForNewLesson, getLessonSessionNumber, lessonCarriesTeacherData,
  resequenceScheduledLessonsAfterChange,
} from '../utils/lessonUtils';

let n = 0; const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };

// --- String-recorded student price: pricing honours it (Number), the
// explicit-price guard did not, so a due cycle priced only from the
// student's recorded custom price lost its payment reminder when the
// group itself was unpriced (round11 fixed group/record string money). ---
eq(hasExplicitStudentPrice({ paymentPlan: 'custom_bundle', customBundlePrice: '1600' } as any), true, 'string custom bundle price is explicit');
eq(hasExplicitStudentPrice({ pricePerLesson: '400' } as any), true, 'string per-lesson price is explicit');
eq(hasExplicitStudentPrice({ paymentPlan: 'custom_bundle', customBundlePrice: true } as any), false, 'boolean is not a price');
eq(hasExplicitStudentPrice({ pricePerLesson: '0' } as any), false, 'string 0 is no price');
const stu: any = { id: 's1', name: 'S', groupId: 'g1', paymentPlan: 'custom_bundle', customBundlePrice: '1600', bundleSize: 4 };
const grpUnpriced: any = { id: 'g1', name: 'G', type: 'online', scheduleDays: ['Monday'], scheduleTime: '17:00', sessionCount: 4, paymentCycle: 'monthly' };
const lessons4 = [1, 2, 3, 4].map(i => ({ id: 'l' + i, groupId: 'g1', date: `2026-12-0${i}`, time: '17:00', status: 'completed' }));
eq(getStudentCyclePricing(stu, grpUnpriced).amountDue, 1600, 'pricing honours string custom price');
eq(getDuePaymentReminders([stu], [grpUnpriced], lessons4 as any, []).length, 1, 'reminder kept for string custom price');

// --- Boolean is not money in cycle pricing either: sanePrice used
// Number(v), so pricePerSession:true priced a cycle at 1/session and
// customBundlePrice:true at 1 total — an invented price (round11:
// boolean is not a recorded price). ---
eq(getStudentCyclePricing({ id: 's1' } as any, { ...grpUnpriced, pricePerSession: true }).amountDue, 0, 'boolean group price is no price');
eq(getStudentCyclePricing({ id: 's1', paymentPlan: 'custom_bundle', customBundlePrice: true, bundleSize: 4 } as any, grpUnpriced).amountDue, 0, 'boolean custom price is no price');
eq(getStudentCyclePricing({ id: 's1', pricePerLesson: true } as any, { ...grpUnpriced, paymentCycle: 'per_lesson', sessionCount: 1 }).amountDue, 0, 'boolean per-lesson price is no price');
// String lengths/prices still pass through pricing exact.
eq(getStudentCyclePricing({ id: 's1' } as any, { ...grpUnpriced, pricePerSession: '400', sessionCount: '4' }).amountDue, 1600, 'string group price+count price the cycle');

// --- String-recorded session numbers: paymentUtils reads them via
// Number(l.sessionNumber), numbering guards required typeof number,
// so a stored "3" displayed as session 1 and the next new lesson
// duplicated 1 instead of continuing at 4. ---
const grp: any = { id: 'g1', name: 'G', sessionCount: 4 };
eq(getLessonSessionNumber({ id: 'l3', groupId: 'g1', date: '2026-12-20', time: '17:00', status: 'completed', sessionNumber: '3' } as any, undefined, { group: grp }), 3, 'string stored session number kept');
eq(getLessonSessionNumber({ id: 'l3', groupId: 'g1', date: '2026-12-20', time: '17:00', status: 'completed', sessionNumber: true } as any, undefined, { group: grp }), 1, 'boolean session number is none');
const prev = [1, 2, 3].map(i => ({ id: 'l' + i, groupId: 'g1', date: `2026-12-0${i}`, time: '17:00', status: 'completed', sessionNumber: String(i) }));
eq(assignSessionNumberForNewLesson(
  { id: 'l4', groupId: 'g1', date: '2026-12-04', time: '17:00', status: 'scheduled' } as any,
  prev as any, { group: grp }), 4, 'new lesson continues after string-numbered 3');

// A one-off makeup recorded with totalSessionsInPackage "1" (sweep
// protection already reads it via Number) must keep its 1/1 package
// and stay out of cancel compaction, not be rewritten to x/4 while
// its neighbours renumber around it.
const mkL = (i: number, o: any = {}) => ({ id: 'l' + i, groupId: 'g1', date: `2026-12-0${i}`, time: '17:00', status: 'scheduled', sessionNumber: i, totalSessionsInPackage: 4, ...o });
const withMakeup = [
  mkL(1),
  { id: 'm', groupId: 'g1', date: '2026-12-02', time: '19:00', status: 'scheduled', sessionNumber: 1, totalSessionsInPackage: '1' },
  mkL(2, { date: '2026-12-03' }),
  mkL(3, { date: '2026-12-04', status: 'cancelled' }),
  mkL(4, { date: '2026-12-05' }),
];
const reseq = resequenceScheduledLessonsAfterChange(withMakeup as any, withMakeup[3] as any, { group: grp });
eq(reseq.find((l: any) => l.id === 'm')?.totalSessionsInPackage, 1, 'string-total makeup keeps 1/1 package');
eq(reseq.find((l: any) => l.id === 'l1')?.sessionNumber, 1, 'makeup does not renumber first lesson');
eq(reseq.find((l: any) => l.id === 'l4')?.sessionNumber, 3, 'cancelled 3 frees number for 4');

// String group sessionCount must not be written back as a string
// package total, perpetuating the corrupt form into every lesson.
const future = [{ id: 'f1', groupId: 'g1', date: '2027-01-01', time: '17:00', status: 'scheduled' }];
eq(resequenceScheduledLessonsAfterChange(future as any, future[0] as any,
  { group: { ...grp, sessionCount: '4' } })[0].totalSessionsInPackage, 4, 'string sessionCount writes numeric total');

// --- Sweep protection: a report whose amountPaid / participationScore
// was recorded as a string is teacher data; typeof guards let the
// stale-auto sweep delete a paid/scored lesson (studentPayments
// entries in the same function already read via Number). ---
eq(lessonCarriesTeacherData({ report: { amountPaid: '200' } }), true, 'string report amountPaid protects');
eq(lessonCarriesTeacherData({ report: { participationScore: '5' } }), true, 'string participation score protects');
eq(lessonCarriesTeacherData({ report: { amountPaid: '0', participationScore: '0' } }), false, 'string zeros stay default/sweepable');
eq(lessonCarriesTeacherData({ report: { amountPaid: true } }), false, 'boolean amountPaid is no money');

console.log(`review23Round12LessonsMoney: ${n} assertions passed`);
