/** Review23 round31 LESSONS/MONEY.
 * Lead: remaining raw .deleted reads in lessonUtils (cycle numbering,
 * overlap, scope) — deleted:'false' is LIVE, isDeleted/deletedAt/
 * archived-flag tombstones were invisible. Fresh: same raw reads in
 * daily/missing-standing/report-card, payment-dedupe tombstones/ids/
 * money, pickAuthoritative money/stamps, attendance/retain/billable
 * variants. Variant must equal canonical; boolean money is 0, never
 * paid; grouped/Arabic money is real; cancel frees its number.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round31LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import {
  resolveLessonCycleNumber, getGroupCycleInfo, assignSessionNumberForNewLesson,
  resequenceScheduledLessonsAfterChange, checkOverlap, isSelectableGroup,
  filterSelectableGroups, resolveDefaultGrade, isHistoricalOrLockedLesson,
  isSurvivingSameGroupLesson, isHandledLessonForSlotTimes, areDuplicateLessons,
  pickAuthoritativeLesson, deduplicatePaymentsList, calculateOverallAttendance,
  shouldRetainLessonInActiveWindow, buildLessonSlotSet, makeLessonSlotKey,
  findInvalidBiweeklyAutoLessons, filterBillableReportLessons,
  filterBillableReportPayments, doesLessonMatchScope, compareLessonsChronologically,
  stripAbsentStudentGradesFromReport, resolveStudentReportAttendance,
} from '../utils/lessonUtils';
import { isLessonCompatibleWithGroupSchedule, getLessonsForDate, getPendingPastLessons } from '../utils/dailyLessonUtils';
import { findMissingStandingLessons } from '../utils/missingStandingLessons';
import { buildLessonReportCardData } from '../utils/reportCardShare';
import { getProjectedLessonsForRange, isPhantomLesson, getUpcomingGroupSchedule } from '../utils/scheduleUtils';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const L = (over: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-21', time: '17:00', status: 'scheduled', ...over });
const grp4 = { id: 'g1', name: 'G', sessionCount: 4 } as any;

// --- 1. Cycle numbering: deleted:'false' live, variant tombstones gone.
const cyc = (lessons: any[], target: any) =>
  resolveLessonCycleNumber(target, lessons, { group: grp4 }).sessionNumber;
eq(cyc([L({ id: 'a', date: '2026-12-07', status: 'completed' }),
        L({ id: 'b', date: '2026-12-14', deleted: 'false' })],
       L({ id: 'b', date: '2026-12-14', deleted: 'false' })), 2,
  "cycle: deleted:'false' lesson keeps its number");
eq(resolveLessonCycleNumber(L({ isDeleted: true }), [L({ isDeleted: true })], { group: grp4 }).isExcluded,
  true, 'cycle: isDeleted target excluded');
eq(cyc([L({ id: 'a', date: '2026-12-07', status: 'completed', isDeleted: true }),
        L({ id: 'b', date: '2026-12-14', status: 'completed' }),
        L({ id: 'c', date: '2026-12-21' })],
       L({ id: 'c', date: '2026-12-21' })), 2,
  'cycle: isDeleted sibling consumes no number');
eq(cyc([L({ id: 'a', date: '2026-12-07', status: 'completed', deletedAt: 1766000000000 }),
        L({ id: 'b', date: '2026-12-14', status: 'completed', archived: 'true' }),
        L({ id: 'c', date: '2026-12-21' })],
       L({ id: 'c', date: '2026-12-21' })), 1,
  'cycle: deletedAt/archived siblings consume no number');
eq(getGroupCycleInfo({ id: 'g1', sessionCount: 1 } as any, [
  L({ id: 'a', status: 'completed', deleted: 'false' }),
  L({ id: 'b', status: 'completed', isDeleted: true }),
  L({ id: 'c', status: 'completed', deletedAt: '2026-12-20' }),
]).totalCompletedAllTime, 1, 'cycle info: only the live completed counts');
eq(assignSessionNumberForNewLesson(L({ id: 'new', date: '2026-12-28' }), [
  L({ id: 'a', date: '2026-12-14', status: 'completed', sessionNumber: 2, deleted: 'false' }),
  L({ id: 'b', date: '2026-12-21', status: 'completed', sessionNumber: 3, isDeleted: true }),
], { group: grp4 }), 3, 'assign: continues from live 2, tombstone 3 freed');
// Cancel compaction: deleted:'false' cancelled pivot still frees its
// number; an isDeleted cancelled pivot (canonical deleted) does not.
const tail = (pivotOver: any) => resequenceScheduledLessonsAfterChange([
  L({ id: 'a', date: '2026-12-07', status: 'completed', sessionNumber: 1, totalSessionsInPackage: 4 }),
  L({ id: 'b', date: '2026-12-14', status: 'cancelled', sessionNumber: 2, totalSessionsInPackage: 4, ...pivotOver }),
  L({ id: 'c', date: '2026-12-21', sessionNumber: 3, totalSessionsInPackage: 4 }),
  L({ id: 'd', date: '2026-12-28', sessionNumber: 4, totalSessionsInPackage: 4 }),
], L({ id: 'b', date: '2026-12-14', status: 'cancelled', sessionNumber: 2, ...pivotOver }),
  { group: grp4, todayStr: '2026-12-01' }).map((l: any) => l.sessionNumber);
deep(tail({ deleted: 'false' }), [1, 2, 2, 3], "cancel: deleted:'false' pivot frees number 2");
deep(tail({ isDeleted: true }), [1, 2, 3, 4], 'cancel: isDeleted pivot never compacts');

// --- 2. Overlap / selectable / grade / locked / handled / duplicate.
const other = L({ id: 'l2', groupId: 'g2' });
eq(checkOverlap(L({ deleted: 'false' }), other), true, "overlap: deleted:'false' still conflicts");
eq(checkOverlap(L({ isDeleted: true }), other), false, 'overlap: isDeleted never conflicts');
eq(checkOverlap(L({ deletedAt: 1766000000000 }), other), false, 'overlap: deletedAt never conflicts');
eq(checkOverlap(L({ archived: 'true' }), other), false, 'overlap: archived-flag never conflicts');
eq(checkOverlap(L({ durationMinutes: true }), L({ id: 'l2', groupId: 'g2', time: '17:30' })), true,
  'overlap: boolean duration is not 1 minute');
eq(checkOverlap(L({ durationMinutes: '٩٠' }), L({ id: 'l2', groupId: 'g2', time: '18:15' })), true,
  'overlap: Arabic-digit duration reads 90');
eq(isSelectableGroup({ deleted: 'false', archived: 'false' } as any), true, "selectable: deleted:'false' group");
eq(isSelectableGroup({ archived: 'true' } as any), false, "selectable: archived:'true' group hidden");
eq(isSelectableGroup({ isDeleted: true } as any), false, 'selectable: isDeleted group hidden');
eq(filterSelectableGroups([{ id: 'a', deleted: 'false' }, { id: 'b', archived: 1 }] as any).length, 1,
  'selectable list: variant flags');
eq(resolveDefaultGrade([
  { grade: 'Grade 9', archived: 'true' } as any,
  { grade: 'Grade 5', deleted: 'false' } as any,
]), 'Grade 5', 'default grade: archived-variant skipped, live kept');
eq(isHistoricalOrLockedLesson(L({ deleted: 'false', date: '2026-12-28' }), '2026-12-21'), false,
  "locked: future deleted:'false' scheduled is not locked");
eq(isHistoricalOrLockedLesson(L({ isDeleted: true, date: '2026-12-28' }), '2026-12-21'), true,
  'locked: isDeleted row stays locked');
eq(isSurvivingSameGroupLesson(L({ deleted: 'false' }), '2026-12-21', true), true, 'surviving: live row');
eq(isSurvivingSameGroupLesson(L({ deletedAt: '2026-12-20' }), '2026-12-21', true), false, 'surviving: tombstone');
eq(isHandledLessonForSlotTimes(L({ deleted: 'false', status: 'completed' }), new Set(['17:00']), 'g1', '2026-12-21'),
  true, 'handled: live completed on slot');
eq(isHandledLessonForSlotTimes(L({ isDeleted: true, status: 'completed' }), new Set(['17:00']), 'g1', '2026-12-21'),
  false, 'handled: tombstone completed resolves nothing');
eq(areDuplicateLessons(L({ deleted: 'false' }), L({ id: 'l2', deleted: 'false' })), true,
  "duplicate: deleted:'false' pair dedupes");
eq(areDuplicateLessons(L({ isDeleted: true }), L({ id: 'l2' })), false, 'duplicate: tombstone not a twin');

// --- 3. Scope / chronological compare: numeric+padded ids, stamp shapes.
eq(doesLessonMatchScope(L({ groupId: 123 } as any), L({ groupId: '123' } as any), {}), true,
  'scope: numeric groupId matches string');
eq(doesLessonMatchScope(L({ groupId: ' g1 ' }), L({ studentId: 's1', groupId: '' } as any),
  { students: [{ id: ' s1 ', name: 'A', groupId: 'g1' }] as any }), true,
  'scope: padded student/group ids match');
const cmp = (a: any, b: any) => Math.sign(compareLessonsChronologically(a, b));
eq(cmp(L({ id: 'b', createdAt: '1766000000000' }), L({ id: 'a', createdAt: 1766000001000 })), -1,
  'compare: numeric-string createdAt orders by time, not id');
eq(cmp(L({ id: 'b', createdAt: 1766000000 }), L({ id: 'a', createdAt: 1766000001000 })), -1,
  'compare: seconds-epoch createdAt is not 1970-vs-ms chaos');
eq(cmp(L({ id: 'b', createdAt: { seconds: 1766000000 } }), L({ id: 'a', createdAt: 1766000001000 })), -1,
  'compare: Firestore {seconds} createdAt');

// --- 4. pickAuthoritative: restored-live variants + money/stamp shapes.
const restored = L({ id: 'x', deleted: 'false', restoredAt: 1766000000000, status: 'scheduled' });
const tombTwin = L({ id: 'x', deleted: true, status: 'completed', report: { paymentStatus: 'paid' }, amountPaid: 400 });
eq(pickAuthoritativeLesson(restored, tombTwin).survivor.deleted, 'false',
  'authoritative: restored deleted:false beats deleted twin');
eq(pickAuthoritativeLesson(
  L({ id: 'x', restoredAt: 1766000000000, status: 'scheduled' }),
  L({ id: 'x', isDeleted: true, status: 'completed', report: {}, amountPaid: 400 }),
).survivor.isDeleted, undefined, 'authoritative: restored beats isDeleted twin');
eq(pickAuthoritativeLesson(
  L({ id: 'x', status: 'completed', amountPaid: '٤٠٠', updatedAt: 2000 }),
  L({ id: 'x', status: 'completed', amountPaid: 0, updatedAt: 1000 }),
).survivor.amountPaid, 400, 'authoritative: Arabic amountPaid merges as 400');
eq(pickAuthoritativeLesson(
  L({ id: 'x', status: 'completed', amountPaid: true, updatedAt: 2000 }),
  L({ id: 'x', status: 'completed', amountPaid: 0, updatedAt: 1000 }),
).survivor.amountPaid, 0, 'authoritative: boolean amountPaid invents no 1 EGP');
const entryMerge = pickAuthoritativeLesson(
  L({ id: 'x', status: 'completed', updatedAt: 2000, studentPayments: { s1: { status: 'paid', amountDue: '1,600', amountPaid: '١٦٠٠' } } }),
  L({ id: 'x', status: 'completed', updatedAt: 1000, studentPayments: { s1: { status: 'pending', amountDue: 0, amountPaid: 0 } } }),
).survivor.studentPayments.s1;
eq(entryMerge.amountDue, 1600, 'authoritative: grouped entry amountDue preserved');
eq(entryMerge.amountPaid, 1600, 'authoritative: Arabic entry amountPaid preserved');
eq(pickAuthoritativeLesson(
  L({ id: 'x', status: 'scheduled', updatedAt: '1766000002000' }),
  L({ id: 'x', status: 'scheduled', updatedAt: 1766000001000 }),
).survivor.updatedAt, 1766000002000, 'authoritative: numeric-string updatedAt is newer');

// --- 5. Payment dedupe: tombstone variants, padded ids, money winner.
const pay = (over: any = {}) => ({ id: 'p1', studentId: 's1', status: 'paid', amountPaid: 400, lessonIds: ['l1'], ...over });
eq(deduplicatePaymentsList([pay({ deleted: 'false' })]).deduplicated.length, 1,
  "pay dedupe: deleted:'false' paid record kept");
eq(deduplicatePaymentsList([pay(), pay({ isDeleted: true })]).deduplicated
  .filter((p: any) => !p.isDeleted).length, 0, 'pay dedupe: isDeleted tombstone kills live copy');
eq(deduplicatePaymentsList([pay(), pay({ deletedAt: 1766000000000 })]).deduplicated.length, 1,
  'pay dedupe: deletedAt tombstone kept once, live copy gone');
eq(deduplicatePaymentsList([pay({ id: ' p1 ' }), pay({ id: 'p1' })]).deduplicated.length, 1,
  'pay dedupe: padded duplicate id collapses');
eq(deduplicatePaymentsList([
  pay({ id: 'p1', studentId: ' s1 ', lessonIds: [' l1 '] }),
  pay({ id: 'p2', studentId: 's1', status: 'pending', amountPaid: 0, lessonIds: ['l1'] }),
]).deduplicated.length, 1, 'pay dedupe: padded ids still cover pending');
eq(deduplicatePaymentsList([
  pay({ id: 'p1', amountPaid: 300 }), pay({ id: 'p2', amountPaid: '٤٠٠' }),
]).deduplicated[0].id, 'p2', 'pay dedupe: Arabic amountPaid wins');
eq(deduplicatePaymentsList([
  pay({ id: 'p1', amountPaid: 0 }), pay({ id: 'p2', amountPaid: true }),
]).deduplicated[0].id, 'p1', 'pay dedupe: boolean amountPaid wins nothing');
eq(deduplicatePaymentsList([
  pay({ id: 'p1', paymentType: ' Advance_Payment ' }),
  pay({ id: 'p2', status: 'pending', amountPaid: 0 }),
]).deduplicated.length, 2, 'pay dedupe: variant advance never covers pending');
eq(deduplicatePaymentsList([
  pay({ id: 'p1', lessonIds: [], cycleId: 'c1', amountDue: '1,600' }),
  pay({ id: 'p2', lessonIds: [], cycleId: 'c1', amountDue: 1600 }),
]).deduplicated.length, 1, 'pay dedupe: grouped amountDue same invoice');

// --- 6. Attendance / retain / slots / biweekly / billable.
const att = calculateOverallAttendance([
  L({ id: 'a', status: 'completed', deleted: 'false', report: { studentAttendance: { s1: 'present' } } }),
  L({ id: 'b', date: '2026-12-14', status: 'completed', isDeleted: true, report: { studentAttendance: { s1: 'present' } } }),
  L({ id: ' a ', status: 'completed', report: { studentAttendance: { s1: 'present' } } }),
], [{ id: 's1', groupId: 'g1', archived: 'false' }]);
eq(att.presentCount, 1, 'attendance: live once, tombstone/padded dup never');
const att2 = calculateOverallAttendance([
  L({ id: 'a', status: 'completed', report: { studentAttendance: { ' s1 ': 'present', s2: 'present' } } }),
], [{ id: 's1', groupId: 'g1' }, { id: 's2', groupId: 'g1', archived: 'true' }]);
eq(att2.presentCount, 1, 'attendance: padded map key counts, archived-variant student does not');
const retain = (lesson: any, students: any[] = [], groups: any[] = []) =>
  shouldRetainLessonInActiveWindow(lesson, '2026-11-01', '2025-12-21', students, groups);
eq(retain(L({ date: '2026-12-20', deleted: 'false' })), true, "retain: recent deleted:'false' kept");
eq(retain(L({ date: '2026-12-20', isDeleted: true })), false, 'retain: recent tombstone evicted');
eq(retain(L({ groupId: '', studentId: 's1', date: '2026-06-01', status: 'completed',
  paymentStatus: 'paid', amountPaid: '٤٠٠' })), false, 'retain: Arabic paid money evicts settled');
eq(retain(L({ groupId: '', studentId: 's1', date: '2026-06-01', status: 'completed',
  paymentStatus: 'paid', amountPaid: true, amountDue: 400 })), true,
  'retain: boolean amountPaid is paid-on-0, lesson stays');
eq(retain(L({ groupId: '', date: '2026-06-01', status: 'completed', amountDue: '٤٠٠', amountPaid: 0 })),
  true, 'retain: Arabic amountDue fallback keeps unpaid');
eq(buildLessonSlotSet([L({ deleted: 'false' }), L({ id: 'b', time: '19:00', isDeleted: true })]).size, 1,
  'slot set: live in, tombstone out');
eq(makeLessonSlotKey(' g1 ', '2026-12-21', '17:00'), makeLessonSlotKey('g1', '2026-12-21', '17:00'),
  'slot key: padded groupId same slot');
const biweekly = (groupOver: any, lessonOver: any) => findInvalidBiweeklyAutoLessons(
  [L({ id: 'l_auto_g1_2026-12-28_1700', date: '2026-12-28', ...lessonOver })],
  [{ id: 'g1', scheduleRecurrence: 'biweekly_a', ...groupOver }] as any, '2026-12-21').length;
eq(biweekly({}, { deleted: 'false' }), 1, "biweekly: wrong-week deleted:'false' flagged");
eq(biweekly({ archived: 'true' }, {}), 0, 'biweekly: archived-variant group never cleanup fodder');
eq(biweekly({}, { isDeleted: true }), 0, 'biweekly: tombstone not flagged');
eq(filterBillableReportLessons([
  L({ id: 'a', deleted: 'false' }), L({ id: 'b', isDeleted: true }),
  L({ id: 'c', isExempted: 'false' }), L({ id: 'd', isExempted: 'true' }),
  L({ id: 'e', studentId: ' s1 ' }),
], [{ id: 's1', paymentStatus: 'exempted', deleted: 'false' }] as any).map((l: any) => l.id).join(','),
  'a,c', 'billable lessons: variant deleted/exempt/padded student');
eq(filterBillableReportPayments([
  pay({ id: 'a', studentId: 's9', deleted: 'false' }), pay({ id: 'b', studentId: 's9', deletedAt: 1766000000000 }),
  pay({ id: 'c', studentId: 's9', isExempted: 'true' }), pay({ id: 'd', studentId: ' s1 ' }),
], [{ id: 's1', isExempted: 'true', deleted: 'false' }] as any).map((p: any) => p.id).join(','),
  'a', 'billable payments: variant deleted/exempt/padded student');

// --- 7. Report attendance strip/resolve variants.
const stripped = stripAbsentStudentGradesFromReport({
  studentAttendance: { ' s1 ': 'غائب', s2: 'absent' },
  studentDictationGrade: { s1: 9, ' s2 ': 8, s3: 7 },
} as any);
deep(Object.keys(stripped.studentDictationGrade || {}), ['s3'],
  'strip: Arabic absent + padded keys strip grades');
eq(resolveStudentReportAttendance(' s1 ', L({ report: { studentAttendance: { s1: 'حاضر' } } }) as any),
  'present', 'attendance resolve: padded id + Arabic present');
eq(resolveStudentReportAttendance('s1', L({ report: { studentAttendance: { ' s1 ': 'متأخر' } } }) as any),
  'late', 'attendance resolve: padded key + Arabic late');

// --- 8. Daily lessons.
eq(isLessonCompatibleWithGroupSchedule(L({ deleted: 'false' }), grp4), true, 'daily compat: live lesson');
eq(isLessonCompatibleWithGroupSchedule(L({ isDeleted: true }), grp4), false, 'daily compat: tombstone');
eq(isLessonCompatibleWithGroupSchedule(L({}), { ...grp4, archived: 'true' }), false,
  'daily compat: archived-variant group');
const dayGroup = { id: 'g1', name: 'G', type: 'online', scheduleDays: ['Mo'], scheduleTime: '17:00',
  deleted: 'false', archived: 'false' } as any;
const day = (lessons: any[], opts: any = {}) =>
  getLessonsForDate('2026-12-21', lessons, [dayGroup], undefined, opts).map((l: any) => l.id);
deep(day([L({ id: 'live', deleted: 'false' })]), ['live'], "today: deleted:'false' lesson shows");
eq(day([L({ id: 'gone', isDeleted: true })]).includes('gone'), false, 'today: isDeleted lesson hidden');
eq(day([L({ id: 'cx', status: 'cancelled' })], { includeCancelled: 'false' }).includes('cx'), false,
  "today: includeCancelled:'false' hides cancelled");
const pending = (lessons: any[], dismissed: string[] = []) =>
  getPendingPastLessons(lessons, '2026-12-21', dismissed).map((l: any) => l.id);
deep(pending([L({ id: 'past', date: '2026-12-20', deleted: 'false' })]), ['past'],
  "pending past: deleted:'false' nags");
deep(pending([L({ id: 'past', date: '2026-12-20', isDeleted: true })]), [],
  'pending past: tombstone never nags');
deep(pending([L({ id: 'past', date: '2026-12-20' })], [' past ']), [],
  'pending past: padded dismissed id dismisses');

// --- 8b. Projector / phantom / upcoming (scheduleUtils raw reads).
const proj = (lessons: any[]) => getProjectedLessonsForRange(
  '2026-12-21', '2026-12-21', [dayGroup], lessons).map((l: any) => l.id);
eq(proj([L({ id: 'live', deleted: 'false' })]).includes('live'), true,
  "projector: deleted:'false' explicit lesson projects");
eq(proj([L({ id: 'gone', isDeleted: true })]).includes('gone'), false,
  'projector: isDeleted lesson never projects');
eq(isPhantomLesson(L({ studentId: 's1', groupId: 'quick_group' }),
  [{ id: 's1', archived: 'true' }] as any), true, 'phantom: archived-variant student');
eq(isPhantomLesson(L({ studentId: 's1', groupId: 'quick_group', deleted: 'false' }),
  [{ id: 's1', deleted: 'false', archived: 'false' }] as any), false,
  "phantom: live deleted:'false' student lesson is real");
eq(getUpcomingGroupSchedule({ ...dayGroup, deleted: 'false' }, new Date(2026, 11, 21, 12, 0))?.time,
  '17:00', "upcoming: deleted:'false' group announces slot");
eq(getUpcomingGroupSchedule({ ...dayGroup, archived: 'true' }, new Date(2026, 11, 21, 12, 0)),
  null, 'upcoming: archived-variant group silent');
eq(getProjectedLessonsForRange('2026-12-21', '2026-12-21',
  [{ ...dayGroup, sessionCount: '٨' }], [])[0]?.totalSessionsInPackage, 8,
  'projector: Arabic sessionCount is an 8-cycle, not 4');

// --- 9. Missing standing lessons heal.
const healGroup = { id: 'g', scheduleDays: ['Mo'], scheduleTime: '17:00' };
const heal = (group: any, lessons: any[], opts: any = {}) =>
  findMissingStandingLessons([group], lessons, { today: '2026-12-21', horizonDays: 0, ...opts });
eq(heal({ ...healGroup, deleted: 'false' }, [],
  { automaticDeletedIds: new Set(['l_auto_g_2026-12-21_1700']) }).length, 1,
  "heal: deleted:'false' group regenerates on evidence");
eq(heal({ ...healGroup, archived: 'true' }, [],
  { automaticDeletedIds: new Set(['l_auto_g_2026-12-21_1700']) }).length, 0,
  'heal: archived-variant group never heals');
eq(heal(healGroup, [{ id: 'x', groupId: 'g', date: '2026-12-21', time: '17:00', deleted: 'false', status: 'scheduled' }]).length,
  0, "heal: live deleted:'false' row blocks restore");
eq(heal(healGroup, [{ id: 'x', groupId: ' g ', date: '2026-12-21', time: '17:00', isDeleted: true, status: 'scheduled' }])[0]?.action,
  'restore', 'heal: isDeleted row at padded group slot restores');
eq(heal(healGroup, [], { horizonDays: '٧',
  automaticDeletedIds: new Set(['l_auto_g_2026-12-28_1700']) }).length, 1,
  'heal: Arabic-digit horizon reaches next week');

// --- 10. Report card data variants.
const card = buildLessonReportCardData({
  lesson: L({ type: ' Offline ', report: {
    studentAttendance: { s1: 'present', s2: 'present', s3: 'present' },
    studentHomeworkDone: { s1: ' Yes ' },
    studentPerformance: { s1: { participationScore: '٨', understandingScore: true } },
  } }) as any,
  group: grp4, mode: 'group',
  students: [
    { id: 's1', name: 'A', deleted: 'false' },
    { id: ' s1 ', name: 'A dup' },
    { id: 's2', name: 'B', archived: 'true' },
    { id: 's3', name: 'C', status: ' Archived ' },
  ] as any,
});
eq(card.attendanceLabel, '1 / 1', 'card: only live unique student in denominator');
eq((card as any).isOnline, false, "card: type ' Offline ' is offline");
const card1 = buildLessonReportCardData({
  lesson: L({ report: {
    studentAttendance: { s1: 'present' },
    studentHomeworkDone: { ' s1 ': ' Yes ' },
    studentPerformance: { ' s1 ': { participationScore: '٨', understandingScore: '٨', speakingScore: '٨', listeningScore: true } },
  } }) as any,
  group: grp4, mode: 'individual',
  student: { id: 's1', name: 'A' } as any, students: [{ id: 's1', name: 'A' }] as any,
});
eq(card1.homeworkPctLabel, '100%', "card: padded key + ' Yes ' homework counts");
eq(card1.stars, 4, 'card: Arabic scores count, boolean score invents nothing');

console.log(`review23Round31LessonsMoney: ${n} assertions passed`);
