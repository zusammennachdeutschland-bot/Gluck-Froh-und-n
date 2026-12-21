/** Review23 round20 LESSONS/MONEY.
 * Rounds 10/14-19 normalised legacy archived flags and capitalised/
 * padded tokens on due/report/daily surfaces, but morning/dispatch,
 * dashboard-range dedupe, group/student pickers, report pay-targets,
 * collected-money and auto-payment matching still compared raw stored
 * tokens; boolean/duplicate/corrupt money shapes also slipped those
 * same surfaces. Variant must equal canonical, inputs untouched.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round20LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { filterMorningLessons, isLessonUpcoming, getMorningRemainingCount, buildPaymentReminderBody, getVisiblePendingDispatchMessages } from '../utils/whatsappQueueUtils';
import { countUniqueStudentsForLessons, getDashboardLessonsForRange } from '../utils/dashboardStatsUtils';
import { filterGroupsByDayAndTime, getStudentsForGroup } from '../utils/groupScheduleUtils';
import { resolveReportGroupPayTargets, reportCollectedAmount, mergeReportRows } from '../components/ReportsView';
import { familyStudentsFor, suggestStudentForTransfer, findExactDueCycle, findCycleCoverage, splitAmountAcrossCycles, remainingTransferAllocations } from '../services/autoPaymentDetectionService';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const ok = (a: any, m: string) => { assert.ok(a, m); n++; };

const grp: any = { id: 'g1', name: 'G1', scheduleDays: ['Tuesday'], scheduleTime: '17:00', type: 'online', pricePerSession: 400, sessionCount: 4 };
const stu: any = { id: 's1', name: 'S', groupId: 'g1', parentPhone: '01000000000' };
const archVar: any = { ...stu, status: ' Archived ' };
const archGrpVar: any = { ...grp, status: 'ARCHIVED' };

// 1. Morning/dispatch: variant cancelled/completed still in queue;
// variant in_progress not upcoming; archived-variant parent counted.
const future = Date.parse('2026-12-22T10:00:00');
eq(filterMorningLessons([
  { id: 'a', status: ' Cancelled ', date: '2026-12-22', time: '17:00' },
  { id: 'b', status: 'COMPLETED', date: '2026-12-22', time: '18:00' },
  { id: 'c', status: 'scheduled', date: '2026-12-22', time: '19:00' },
] as any, future).map((l: any) => l.id).join(','), 'c', 'morning: variant cancelled/completed out');
eq(isLessonUpcoming({ id: 'x', status: ' In_Progress ', date: '2026-12-20', time: '10:00' } as any, future), true, 'morning: variant in_progress upcoming');
eq(getMorningRemainingCount([{ id: 'm1', groupId: 'quick_group', studentId: 's1', date: '2026-12-22', time: '17:00', status: 'scheduled' }] as any, [archVar], {}), 0, 'morning: archived-variant 1:1 excluded');
eq(getMorningRemainingCount([{ id: 'm2', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'scheduled' }] as any, [archVar], {}), 0, 'morning: archived-variant group member excluded');
eq(getMorningRemainingCount([{ id: 'm3', date: '2026-12-22', time: '17:00', status: 'scheduled', studentName: 'S' }] as any, [archVar], {}), 0, 'morning: archived-variant name-only excluded');

// Pending dispatch: variant status/kind/date dropped (message lost);
// future createdAt never expires; duplicate ids both sendable.
const pendBase: any = { id: 'pd1', kind: 'parent_report', studentId: 's1', studentName: 'S', dateStr: '2026-12-22', message: 'hi', createdAt: new Date().toISOString(), status: 'pending' };
eq(getVisiblePendingDispatchMessages([{ ...pendBase, status: ' Pending ', kind: ' Parent_Report ', dateStr: '22/12/2026' }], { dateStr: '2026-12-22' }).length, 1, 'pending dispatch: variant tokens/date visible');
eq(getVisiblePendingDispatchMessages([{ ...pendBase, createdAt: new Date(Date.now() + 365 * 864e5).toISOString() }], { dateStr: 'all' }).length, 0, 'pending dispatch: future createdAt does not immortalise stale message');
eq(getVisiblePendingDispatchMessages([pendBase, { ...pendBase }], { dateStr: 'all' }).length, 1, 'pending dispatch: duplicate id once');

// 2. Dashboard/group pickers: archived-variant counted/listed;
// range dedupe: live lesson loses to cancelled-variant twin (and
// completed-variant loses to scheduled twin).
eq(countUniqueStudentsForLessons([{ id: 'q5', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'scheduled' }] as any, [grp], [archVar]), 0, 'count: archived-variant group member not counted');
eq(countUniqueStudentsForLessons([{ id: 'q6', groupId: 'quick_group', studentId: 's1', date: '2026-12-22', time: '17:00', status: 'scheduled' }] as any, [grp], [archVar]), 0, 'count: archived-variant 1:1 not counted');
eq(countUniqueStudentsForLessons([{ id: 'q7', date: '2026-12-22', time: '17:00', status: 'scheduled', studentName: 'S' }] as any, [], [archVar]), 0, 'count: archived-variant name-only not counted');
eq(filterGroupsByDayAndTime([archGrpVar], 'all', 'all').length, 0, 'filterGroups: archived-variant out on all/all');
eq(getStudentsForGroup([archVar], 'g1').length, 0, 'getStudentsForGroup: archived-variant out');
const range = (lessons: any[]) => getDashboardLessonsForRange({
  startDateStr: '2026-12-21', endDateStr: '2026-12-27', todayStr: '2026-12-21', lessons, groups: [grp],
}).filter((l: any) => l.groupId === 'g1');
eq(range([
  { id: 'dead', groupId: 'g1', date: '2026-12-22', time: '17:00', status: ' Cancelled ' },
  { id: 'live', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'scheduled' },
])[0]?.id, 'live', 'range: live beats cancelled-variant twin');
eq(range([
  { id: 'live', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'scheduled' },
  { id: 'dead', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'CANCELLED' },
])[0]?.id, 'live', 'range: cancelled-variant does not resurrect over live');
eq(range([
  { id: 'sched', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'scheduled' },
  { id: 'done', groupId: 'g1', date: '2026-12-22', time: '17:00', status: ' Completed ' },
])[0]?.id, 'done', 'range: completed-variant beats scheduled twin');

// 3. Report pay-targets / collected: variant tokens re-billed;
// duplicate student row billed twice; boolean money invented 1 EGP.
const lesson: any = { id: 'l1', groupId: 'g1', date: '2026-12-20', time: '17:00', status: 'completed' };
deep(resolveReportGroupPayTargets({ ...lesson, status: ' Cancelled ' }, [stu], 400, grp, '2026-12-21'), [], 'pay targets: cancelled-variant bills nobody');
deep(resolveReportGroupPayTargets({ ...lesson, paymentStatus: ' Exempted ' }, [stu], 400, grp, '2026-12-21'), [], 'pay targets: exempted-variant bills nobody');
deep(resolveReportGroupPayTargets(lesson, [archVar], 400, grp, '2026-12-21'), [], 'pay targets: archived-variant not billed');
deep(resolveReportGroupPayTargets({ ...lesson, report: { studentAttendance: { s1: ' Absent ' } } }, [stu], 400, grp, '2026-12-21'), [], 'pay targets: absent-variant not billed');
deep(resolveReportGroupPayTargets({ ...lesson, studentPayments: { s1: { paymentStatus: ' Paid ', amountPaid: 100 } } }, [stu], 400, grp, '2026-12-21'), [], 'pay targets: paid-variant entry not re-billed');
deep(resolveReportGroupPayTargets({ ...lesson, studentPayments: { s1: { paymentStatus: ' Exempted ' } } }, [stu], 400, grp, '2026-12-21'), [], 'pay targets: exempted-variant entry not billed');
eq(resolveReportGroupPayTargets(lesson, [stu, { ...stu }], 400, grp, '2026-12-21').length, 1, 'pay targets: duplicate student row billed once');
eq(resolveReportGroupPayTargets({ ...lesson, studentPayments: { s1: { paymentStatus: 'pending', amountDue: true } } }, [{ ...stu }], 400, null, '2026-12-21')[0]?.amount, 400, 'pay targets: boolean amountDue is not 1 EGP');
deep(resolveReportGroupPayTargets({ ...lesson, studentPayments: { s1: { paymentStatus: ' Partial ', amountPaid: true } } }, [stu], 400, grp, '2026-12-21'),
  [{ studentId: 's1', amount: 400, remaining: 400 }], 'pay targets: partial-variant, boolean paid is not 1 EGP');
eq(reportCollectedAmount({ status: ' Exempted ', amountPaid: 400 } as any), 0, 'collected: exempted-variant is 0');
eq(reportCollectedAmount({ status: 'paid', paymentType: ' Exemption ', amountPaid: 400 } as any), 0, 'collected: exemption-variant is 0');
eq(reportCollectedAmount({ status: ' Paid ', amountDue: 400, discountAmount: 50 } as any), 350, 'collected: paid-variant legacy fallback');
eq(reportCollectedAmount({ status: 'paid', amountPaid: true } as any), 0, 'collected: boolean amountPaid is not 1 EGP');
deep(mergeReportRows([{ id: 'a', v: 1 }, { id: 'a', v: 1 }] as any, [{ id: 'a', v: 2 }, { id: 'a', v: 2 }, { id: 'b', v: 3 }] as any, new Set(['a'])).map((r: any) => r.id), ['a', 'b'], 'merge rows: duplicate ids once');

// 4. Payment reminder basis: corrupt cycleLength / duplicate lesson
// ids printed a false full-package / Infinity basis to the parent.
const remInf = buildPaymentReminderBody({ studentName: 'S', groupName: 'G', amountDue: 400, cycleLength: Infinity, lessonIds: ['a'] } as any, { name: 'T' } as any);
ok(!remInf.includes('Infinity') && !remInf.includes('NaN'), 'reminder: Infinity cycleLength never printed');
const remDup = buildPaymentReminderBody({ studentName: 'S', groupName: 'G', amountDue: 400, cycleLength: 4, lessonIds: ['a', 'a', 'a', 'a'] } as any, { name: 'T' } as any);
ok(!remDup.includes('باقة 4 حصص'), 'reminder: duplicate lesson ids are not a full package');
const remBool = buildPaymentReminderBody({ studentName: 'S', groupName: 'G', amountDue: true, cycleLength: 4, lessonIds: ['a', 'b', 'c', 'd'] } as any, { name: 'T' } as any);
ok(!remBool.includes('1 جنيه'), 'reminder: boolean amountDue is not 1 EGP');

// 5. Auto-payment matching: archived-variant suggested/family;
// boolean amountDue matched a 1 EGP transfer exactly.
eq(familyStudentsFor('s1', [archVar]).length, 0, 'family: archived-variant self alone is nobody');
eq(suggestStudentForTransfer({ senderNameNormalized: '', senderPhone: '01000000000' } as any, [archVar], []).studentId, undefined, 'suggest: archived-variant not suggested by phone');
eq(findExactDueCycle({ amount: 1 } as any, [{ id: 'c1', studentId: 's1', amountDue: true }] as any), undefined, 'exact: boolean amountDue never matches');
eq(findCycleCoverage(1, [{ id: 'c1', studentId: 's1', amountDue: true }] as any).kind, 'none', 'coverage: boolean amountDue is no due');

deep(splitAmountAcrossCycles(true as any, [{ id: 'c1', amountDue: 400 }] as any), [], 'split: boolean amount is no money');
deep(splitAmountAcrossCycles(400, [{ id: 'c1', amountDue: true }] as any), [], 'split: boolean due is no due');
eq(remainingTransferAllocations({ amount: 400, recordedAllocations: [{ cycleId: 'c1', amount: true }] } as any, []).amountLeft, 400, 'remaining: boolean recorded is not 1 EGP');

// Dispatch modal / payment alerts (component-local, source parity):
// archived-variant student kept a portal link + queue slot, a
// cancelled-variant lesson entered the queue, archived-variant
// group raised a pricing warning.
const dispatchSrc = readFileSync(new URL('../components/WhatsAppDispatchQueueModal.tsx', import.meta.url), 'utf8');
ok(!/\.status [!=]== '(archived|cancelled)'/.test(dispatchSrc), 'dispatch modal: no raw archived/cancelled token compares');
const alertsSrc = readFileSync(new URL('../components/PaymentAlertsCard.tsx', import.meta.url), 'utf8');
ok(!/\.status [!=]== 'archived'/.test(alertsSrc), 'payment alerts: no raw archived compare');

console.log(`review23Round20LessonsMoney20261221: ${n} assertions passed`);
