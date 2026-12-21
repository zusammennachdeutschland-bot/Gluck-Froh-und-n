/** Review23 round26 LESSONS/MONEY.
 * Fresh surfaces: home timeline state/quick-complete, student profile
 * lists/cycle/attendance/payment history, group profile members/
 * recordings/upcoming, dispatch day lessons + reminder previous
 * homework, home money alerts (missing pricing + late count).
 * Variant stored tokens must equal canonical; boolean/missing money
 * is 0 (never paid/notice); archived/deleted = doesn't exist,
 * deleted:'false' is live; duplicate sync rows count once.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round26LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  getEffectiveStudentsForLesson, getLessonEndTime, summarizeTimelineLessons,
  summarizeQuickCompletePayments,
} from '../components/TodaysProgressTimeline';
import {
  isStudentProfileArchived, isStudentProfilePortalArchived,
  selectStudentProfileLessons, selectStudentProfilePayments,
  computeStudentProfileCycleInputs, studentProfilePaymentDisplay,
  selectStudentProfileCertificates,
} from '../components/StudentProfileModal';
import {
  selectGroupProfileMembers, selectGroupProfileLessons,
  selectGroupUpcomingLessons, isGroupProfileArchivedOrDeleted,
  isGroupProfileOnline, groupHasLiveStudentNamed,
  selectAvailableExistingStudents, computeGroupProfileRecordsSummary,
  groupProfileRecordedPrice,
} from '../components/GroupProfileModal';
import {
  selectDispatchDayLessons, isDispatchQueueStudentLive,
  sumDispatchDueReminderAmount,
} from '../components/WhatsAppDispatchQueueModal';
import { findReminderPreviousHomework } from '../components/LessonReminderModal';
import { selectMissingPricingGroups } from '../components/PaymentAlertsCard';
import { countLatePaymentStudents } from '../components/SmartDailySummaryWidget';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const ok = (a: any, m: string) => { assert.ok(a, m); n++; };
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// 1. Home timeline: archived-variant/deleted members were offered for
// call/WhatsApp/quick-complete (archived = doesn't exist),
// deleted:'false' members vanished, duplicates double-counted, a
// padded groupId found nobody; variant completed/cancelled lessons
// stayed visible as upcoming and out of the counts; PM/Arabic times
// never read active; quick-complete summed variant-paid string money
// by concatenation and boolean money as 1 EGP paid.
const eff = getEffectiveStudentsForLesson(
  { groupId: ' g1 ' } as any,
  [{ id: 'g1', name: 'Group One' }] as any,
  [
    { id: 's1', name: 'Live', groupId: 'g1', deleted: 'false' },
    { id: 's1', name: 'Live', groupId: 'g1', deleted: 'false' },
    { id: 's2', name: 'Arch', groupId: 'g1', status: ' Archived ' },
    { id: 's3', name: 'ArchFlag', groupId: ' g1 ', archived: 'true' },
    { id: 's4', name: 'Gone', groupId: 'g1', isDeleted: true },
    { id: 's5', name: 'GoneAt', groupId: 'g1', deletedAt: '2026-12-01' },
    { id: 's6', name: 'Other', groupId: 'g2' },
  ] as any,
);
deep(eff.map((s: any) => s.id), ['s1'], 'timeline members: only live, once, padded groupId');
const effSolo = getEffectiveStudentsForLesson(
  { studentId: ' s9 ', studentName: 'Solo' } as any, [] as any,
  [{ id: 's9', name: 'Solo', status: 'ARCHIVED' }] as any,
);
deep(effSolo, [], 'timeline members: archived 1:1 student does not exist');
eq(getLessonEndTime('9:30 PM', 60), '22:30', 'timeline end: PM time');
eq(getLessonEndTime('٩:٣٠ م', '٩٠' as any), '23:00', 'timeline end: Arabic time/duration');
eq(getLessonEndTime('17:00', true as any), '18:00', 'timeline end: boolean duration is default, not 1 minute');
eq(getLessonEndTime('25:00', 60), '', 'timeline end: corrupt time no invented end');
const tl = summarizeTimelineLessons([
  { id: 'done', status: ' Completed ', time: '17:00' },
  { id: 'axed', status: 'CANCELLED', time: '18:00' },
  { id: 'live', status: ' Scheduled ', time: '9:30 PM', durationMinutes: '60' },
  { id: 'next', status: 'scheduled', time: '23:00' },
] as any, 21 * 60 + 45);
eq(tl.completedCount, 1, 'timeline counts: variant completed');
eq(tl.cancelledCount, 1, 'timeline counts: variant cancelled');
eq(tl.activeCount, 1, 'timeline counts: PM lesson active now');
eq(tl.upcomingCount, 1, 'timeline counts: only the later lesson upcoming');
eq(tl.hiddenFinishedCount, 1, 'timeline hide: finished variant lessons hide but last');
deep(tl.visibleLessons.map((p: any) => p.lesson.id), ['axed', 'live', 'next'],
  'timeline hide: last finished kept, earlier finished hidden');
const qc = summarizeQuickCompletePayments({
  s1: { status: ' Paid ', amount: '1,000' },
  s2: { status: 'paid', amount: '٥٠٠' },
} as any);
eq(qc.paymentStatus, 'paid', 'quick-complete: variant paid entries are paid');
eq(qc.amountPaid, 1500, 'quick-complete: grouped/Arabic money sums numerically');
const qcBool = summarizeQuickCompletePayments({
  s1: { status: 'paid', amount: true },
  s2: { status: 'pending', amount: 0 },
} as any);
eq(qcBool.amountPaid, 0, 'quick-complete: boolean money is 0, never 1 EGP');
eq(qcBool.paymentStatus, 'pending', 'quick-complete: 0 amount is never paid');
const tlSrc = src('../components/TodaysProgressTimeline.tsx');
ok(tlSrc.includes('summarizeTimelineLessons(') && tlSrc.includes('summarizeQuickCompletePayments('),
  'timeline: component wired to helpers');
ok(!tlSrc.includes("s.status !== 'archived'"), 'timeline: no raw archived compare left');
ok(!tlSrc.includes("studentAttendanceMap[st.id] !== 'absent'"),
  'timeline: offline auto-paid reads absent variants (absent never stamped paid)');

// 2. Student profile: variant-archived student could mint a portal
// link; variant cancelled lessons listed/shared, deleted:'false'
// history hidden, isDeleted payments shown; variant paid/open
// records missed so cycle progress and paid-lesson exclusion broke;
// variant attendance counted nowhere; payment history showed a
// variant-paid record as red net-owed and boolean money as 1 EGP.
eq(isStudentProfileArchived({ status: ' Archived ' } as any), true, 'profile archived: variant status');
eq(isStudentProfileArchived({ status: 'active', archived: 'true' } as any), true, 'profile archived: string flag');
eq(isStudentProfileArchived({ status: 'active', deleted: 'false' } as any), false, 'profile archived: deleted:false live');
eq(isStudentProfilePortalArchived({ status: 'active', isDeleted: true } as any), true, 'profile portal: isDeleted revoked');
eq(isStudentProfilePortalArchived({ status: 'active', deletedAt: '2026-12-01' } as any), true, 'profile portal: deletedAt revoked');
const profStudent = { id: 's1', name: 'Judy Alpha', groupId: 'g1' } as any;
const profLessons = selectStudentProfileLessons([
  { id: 'l1', groupId: ' g1 ', status: ' Completed ', deleted: 'false' },
  { id: 'l1', groupId: 'g1', status: 'completed' },
  { id: 'l2', groupId: 'g1', status: ' Cancelled ' },
  { id: 'l3', groupId: 'g1', studentId: 's2', status: 'completed' },
  { id: 'l4', studentId: ' s1 ', status: 'completed', isDeleted: true },
  { id: 'l5', studentName: 'Judy Alpha', status: 'scheduled' },
  { id: 'l6', studentId: 's2', studentName: 'Judy Alpha', status: 'completed' },
] as any, profStudent);
deep(profLessons.map((l: any) => l.id), ['l1', 'l5'],
  'profile lessons: live own/group once, cancelled/deleted/classmate out');
const profPays = selectStudentProfilePayments([
  { id: 'p1', studentId: ' s1 ', status: ' Paid ', deleted: 'false', lessonIds: [' l1 '] },
  { id: 'p1', studentId: 's1', status: 'paid', lessonIds: ['l1'] },
  { id: 'p2', studentId: 's1', status: ' Pending ', isDeleted: true },
  { id: 'p3', studentName: 'Judy Alpha', status: ' Partial ' },
  { id: 'p4', studentId: 's2', studentName: 'Judy Alpha', status: 'paid' },
] as any, profStudent);
deep(profPays.map((p: any) => p.id), ['p1', 'p3'], 'profile payments: live own once');
const cycleInputs = computeStudentProfileCycleInputs({
  lessons: [
    { id: 'l1', groupId: 'g1', status: ' Completed ', sessionNumber: '٣',
      report: { studentAttendance: { ' s1 ': ' Present ' } } },
    { id: 'l7', groupId: 'g1', status: 'completed', sessionNumber: true,
      report: { studentAttendance: { s1: ' Late ' } } },
    { id: 'l8', studentId: 's1', status: ' Completed ',
      report: { attendanceStatus: ' Absent ' } },
    { id: 'l9', groupId: 'g1', status: 'completed', deleted: 'false',
      report: { studentAttendance: { s1: 'present' } } },
  ] as any,
  studentLessons: [
    { id: 'l1', groupId: 'g1', status: ' Completed ',
      report: { studentAttendance: { ' s1 ': ' Present ' } } },
    { id: 'l7', groupId: 'g1', status: 'completed',
      report: { studentAttendance: { s1: ' Late ' } } },
    { id: 'l8', studentId: 's1', status: ' Completed ',
      report: { attendanceStatus: ' Absent ' } },
  ] as any,
  studentPayments: profPays,
  student: profStudent,
  assignedGroupId: 'g1',
  isEffectivelyPaid: () => false,
});
deep([...cycleInputs.paidLessonIds], ['l1'], 'profile cycle: variant paid record covers padded lesson id');
eq(cycleInputs.openPaymentRecord?.id, 'p3', 'profile cycle: variant partial is the open record');
deep(cycleInputs.unbilledCompletedLessons.map((l: any) => l.id), ['l7', 'l9'],
  'profile cycle: attended variant completed unbilled, paid/absent out');
eq(cycleInputs.maxCompletedSessionNum, 0, 'profile cycle: boolean session number invents nothing');
eq(cycleInputs.presentCount, 1, 'profile attendance: present variant, padded key');
eq(cycleInputs.lateCount, 1, 'profile attendance: late variant');
eq(cycleInputs.absentCount, 1, 'profile attendance: absent variant');
const payDisp = studentProfilePaymentDisplay(
  { status: ' Paid ', amountPaid: '1,000', amountDue: '1,500', discountAmount: '١٠٠' } as any);
eq(payDisp.isPaid, true, 'profile pay display: variant paid is paid');
eq(payDisp.amount, 1000, 'profile pay display: grouped collected amount');
const payBool = studentProfilePaymentDisplay(
  { status: 'paid', amountPaid: true, amountDue: 0 } as any);
eq(payBool.amount, 0, 'profile pay display: boolean money is 0');
eq(payBool.isPaid, false, 'profile pay display: 0 is never paid');
const openDisp = studentProfilePaymentDisplay(
  { status: ' Partial ', amountDue: '1,500', amountPaid: '٥٠٠', discountAmount: true } as any);
eq(openDisp.amount, 1000, 'profile pay display: net owed reads grouped/Arabic, boolean discount 0');
deep(selectStudentProfileCertificates([
  { id: 'c1', studentId: ' s1 ', deleted: 'false' },
  { id: 'c1', studentId: 's1' },
  { id: 'c2', studentId: 's1', isDeleted: true },
] as any, profStudent).map((c: any) => c.id), ['c1'],
  'profile certificates: live own once');
const profSrc = src('../components/StudentProfileModal.tsx');
ok(profSrc.includes('selectStudentProfileLessons(') && profSrc.includes('computeStudentProfileCycleInputs(')
  && profSrc.includes('studentProfilePaymentDisplay(') && profSrc.includes('isStudentProfileArchived('),
  'profile: component wired to helpers');
ok(!profSrc.includes("p.status === 'paid'"), 'profile: no raw paid compare left');

// 3. Group profile: archived-variant members listed and blocked
// duplicate names, deleted:'false' members hidden, variant
// cancelled recordings shared, variant scheduled lesson never the
// next lesson (cycle anchor edited the wrong/no lesson), variant
// archived group editable/enrollable, ' Online ' group labelled
// in-person.
const members = selectGroupProfileMembers([
  { id: 's1', name: 'Live', groupId: ' g1 ', deleted: 'false' },
  { id: 's1', name: 'Live', groupId: 'g1' },
  { id: 's2', name: 'Arch', groupId: 'g1', status: ' Archived ' },
  { id: 's3', name: 'Gone', groupId: 'g1', isDeleted: 1 },
] as any, 'g1');
deep(members.map((s: any) => s.id), ['s1'], 'group members: live once');
deep(selectAvailableExistingStudents([
  { id: 's1', groupId: 'g1' }, { id: 's2', groupId: ' g2 ', deleted: 'false' },
  { id: 's3', groupId: 'g2', archived: 'yes' },
] as any, 'g1').map((s: any) => s.id), ['s2'], 'group picker: live outsiders once');
eq(groupHasLiveStudentNamed([
  { id: 's2', name: 'Judy', groupId: 'g1', status: 'ARCHIVED' },
] as any, 'g1', ' judy '), false, 'group duplicate: archived namesake never blocks');
eq(groupHasLiveStudentNamed([
  { id: 's1', name: ' Judy ', groupId: ' g1 ', deleted: 'false' },
] as any, 'g1', 'Judy'), true, 'group duplicate: live namesake blocks');
const gLessons = selectGroupProfileLessons([
  { id: 'l1', groupId: ' g1 ', status: ' Completed ', deleted: 'false', date: '2026-12-20', time: '17:00' },
  { id: 'l1', groupId: 'g1', status: 'completed', date: '2026-12-20', time: '17:00' },
  { id: 'l2', groupId: 'g1', status: ' Cancelled ', date: '2026-12-21', time: '17:00' },
  { id: 'l3', groupId: 'g1', studentId: 's1', status: 'completed', date: '2026-12-21', time: '18:00' },
  { id: 'l4', groupId: 'g1', studentId: '  ', status: 'completed', date: '2026-12-19', time: '17:00', isDeleted: true },
] as any, 'g1');
deep(gLessons.map((l: any) => l.id), ['l1'], 'group lessons: live group lesson once, cancelled/private/deleted out');
const upcoming = selectGroupUpcomingLessons([
  { id: 'u2', groupId: 'g1', status: ' Scheduled ', date: '28/12/2026', time: '5:00 PM' },
  { id: 'u1', groupId: ' g1 ', status: 'SCHEDULED', deleted: 'false', date: '2026-12-21', time: '١٧:٠٠' },
  { id: 'u3', groupId: 'g1', status: 'scheduled', isDeleted: true, date: '2026-12-20', time: '17:00' },
] as any, 'g1');
deep(upcoming.map((l: any) => l.id), ['u1', 'u2'],
  'group upcoming: variant scheduled in chronological order, deleted out');
eq(isGroupProfileArchivedOrDeleted({ status: ' Archived ' } as any), true, 'group guard: variant archived');
eq(isGroupProfileArchivedOrDeleted({ status: 'active', archived: 'true' } as any), true, 'group guard: string flag');
eq(isGroupProfileArchivedOrDeleted({ status: 'active', deleted: 'false' } as any), false, 'group guard: deleted:false live');
eq(isGroupProfileArchivedOrDeleted({ status: 'active', isDeleted: true } as any), true, 'group guard: isDeleted');
eq(isGroupProfileOnline({ type: ' Online ' } as any), true, 'group label: variant online');
eq(isGroupProfileOnline({ type: 'offline' } as any), false, 'group label: offline');
deep(computeGroupProfileRecordsSummary([
  { id: 'l1', groupId: ' g1 ', deleted: 'false', report: { attendanceStatus: ' Present ' } },
  { id: 'l1', groupId: 'g1', report: { attendanceStatus: 'present' } },
  { id: 'l2', groupId: 'g1', isDeleted: true, report: { attendanceStatus: 'present' } },
] as any, [
  { id: 'p1', groupId: 'g1', deleted: 'false' },
  { id: 'p1', groupId: ' g1 ' },
  { id: 'p2', groupId: 'g1', status: ' Deleted ' },
] as any, 'g1', 3),
{ studentsCount: 3, lessonsCount: 1, paymentsCount: 1, attendanceCount: 1 },
'group records summary: live rows once, tombstones out');
eq(groupProfileRecordedPrice('1,500'), 1500, 'group price: grouped reads');
eq(groupProfileRecordedPrice(true), 0, 'group price: boolean is no price, never shown');
const grpSrc = src('../components/GroupProfileModal.tsx');
ok(grpSrc.includes('selectGroupProfileMembers(') && grpSrc.includes('selectGroupUpcomingLessons(')
  && grpSrc.includes('isGroupProfileArchivedOrDeleted(') && grpSrc.includes('isGroupProfileOnline('),
  'group: component wired to helpers');
ok(!grpSrc.includes("s.status !== 'archived'") && !grpSrc.includes("group.type === 'online'"),
  'group: no raw archived/type compares left');

// 4. Dispatch: variant-archived/deleted students and groups entered
// the send queue (messages to parents who don't exist), deleted:
// 'false' lessons/groups dropped, duplicate explicit rows queued
// twice, an ' Offline ' projected lesson carried a pending payment
// status on a 0 amount; reminder previous-homework came from a
// variant-cancelled lesson and non-string homework crashed .trim().
eq(isDispatchQueueStudentLive({ status: ' Archived ' } as any), false, 'dispatch student: variant archived out');
eq(isDispatchQueueStudentLive({ archived: 'true' } as any), false, 'dispatch student: string flag out');
eq(isDispatchQueueStudentLive({ deleted: 'false', status: 'active' } as any), true, 'dispatch student: deleted:false live');
eq(isDispatchQueueStudentLive({ isDeleted: true } as any), false, 'dispatch student: isDeleted out');
// 2026-12-21 is a Monday (day 1).
const dayLessons = selectDispatchDayLessons([
  { id: 'l1', groupId: 'g1', date: '21/12/2026', time: '17:00', status: ' Scheduled ', deleted: 'false' },
  { id: 'l1', groupId: 'g1', date: '2026-12-21', time: '17:00', status: 'scheduled' },
  { id: 'l2', groupId: 'g1', date: '2026-12-21', time: '18:00', status: ' Cancelled ' },
  { id: 'l3', groupId: 'g2', date: '2026-12-21', time: '19:00', status: 'scheduled', isDeleted: true },
] as any, [
  { id: 'g1', name: 'One', type: ' Offline ', scheduleDays: [1], scheduleTime: '17:00', sessionCount: '٤' },
  { id: 'g2', name: 'Two', type: 'online', scheduleDays: [1], scheduleTime: '20:00', status: ' Archived ' },
  { id: 'g3', name: 'Three', type: ' Offline ', scheduleDays: [1], scheduleTime: '21:00', deleted: 'false', sessionCount: true, lessonDurationMinutes: '٩٠' },
] as any, '2026-12-21');
deep(dayLessons.map((l: any) => l.id), ['l1', 'proj_g3_2026-12-21_2100'],
  'dispatch day: explicit once, archived group never projects, deleted:false group projects');
const proj = dayLessons.find((l: any) => String(l.id).startsWith('proj_')) as any;
eq(proj.paymentStatus, undefined, 'dispatch day: offline variant carries no pending-on-0');
eq(proj.totalSessionsInPackage, 4, 'dispatch day: boolean session count invents no cycle');
eq(proj.durationMinutes, 90, 'dispatch day: Arabic-digit duration reads');
eq(sumDispatchDueReminderAmount([
  { amountDue: '1,000' }, { amountDue: '٥٠٠' }, { amountDue: true }, { amountDue: 0 },
] as any), 1500, 'dispatch due total: grouped/Arabic sum, boolean 0 never a notice amount');
const prevHw = findReminderPreviousHomework([
  { id: 'c1', groupId: 'g1', date: '2026-12-20', time: '17:00', status: ' Cancelled ',
    report: { homeworkTitle: 'Cancelled HW' } },
  { id: 'd1', groupId: 'g1', date: '2026-12-19', time: '17:00', isDeleted: true,
    report: { homeworkTitle: 'Deleted HW' } },
  { id: 'ok1', groupId: ' g1 ', date: '2026-12-18', time: '17:00', deleted: 'false',
    report: { homeworkTitle: 12345 } },
  { id: 'ok2', groupId: 'g1', date: '2026-12-17', time: '17:00', status: ' Completed ',
    report: { homeworkTitle: 'Real HW' } },
] as any, { id: 'cur', groupId: 'g1', date: '2026-12-21', time: '17:00' } as any, ' g1 ', undefined);
eq(prevHw, 'Real HW', 'reminder hw: cancelled/deleted/non-string skipped, live prior wins');
const dispSrc = src('../components/WhatsAppDispatchQueueModal.tsx');
ok(dispSrc.includes('selectDispatchDayLessons(') && dispSrc.includes('isDispatchQueueStudentLive('),
  'dispatch: component wired to helpers');
ok(!dispSrc.includes("archived !== true"), 'dispatch: no raw archived-flag compare left');

// 5. Home money alerts: a deleted:'false' unpriced group never
// warned, an isDeleted/archived-variant unpriced group warned
// forever, duplicates warned twice; late-student count read
// boolean amountDue as 1 EGP late and grouped/Arabic dues as 0,
// padded student ids counted twice.
const pricing = selectMissingPricingGroups([
  { id: 'g1', name: 'Unpriced Live', deleted: 'false' },
  { id: 'g1', name: 'Unpriced Live' },
  { id: 'g2', name: 'Unpriced Archived', status: ' Archived ' },
  { id: 'g3', name: 'Unpriced Deleted', isDeleted: true },
  { id: 'g4', name: 'Priced', monthlyPackagePrice: '1,000' },
  { id: 'g5', name: 'Boolean Price', pricePerSession: true },
] as any);
deep(pricing.map((g: any) => g.id), ['g1', 'g5'],
  'pricing warning: live unpriced once, boolean price is no price');
eq(countLatePaymentStudents([
  { studentId: ' s1 ', amountDue: '1,000' },
  { studentId: 's1', amountDue: 500 },
  { studentId: 's2', amountDue: '٥٠٠' },
  { studentId: 's3', amountDue: true },
  { studentId: 's4', amountDue: 0 },
  { studentId: '', amountDue: 900 },
] as any), 2, 'late count: grouped/Arabic due late, boolean/0 never late, padded id once');
ok(src('../components/PaymentAlertsCard.tsx').includes('selectMissingPricingGroups('),
  'pricing: card wired to selector');
ok(src('../components/SmartDailySummaryWidget.tsx').includes('countLatePaymentStudents('),
  'late count: widget wired to helper');

console.log(`review23Round26LessonsMoney: ${n} assertions passed`);
