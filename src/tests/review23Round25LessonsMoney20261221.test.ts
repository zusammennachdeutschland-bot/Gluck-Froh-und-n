/** Review23 round25 LESSONS/MONEY.
 * Fresh surfaces: group platform toggle, delete-session paid guard,
 * global search, cascade-delete counts, desktop urgent-lesson pill.
 * Variant stored tokens must equal canonical; boolean/missing money
 * is 0 (never paid); archived/deleted = doesn't exist,
 * deleted:'false' is live; duplicate sync rows count once.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round25LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getGroupOnlinePlatform, isMeetGroup, getGroupMeetingLink } from '../utils/groupPlatformUtils';
import { isPaidOrCompletedLesson } from '../components/DeleteSessionConfirmModal';
import {
  selectGlobalSearchMatches, searchPaymentIsPaid, searchGroupIsOnline, searchPaymentAmount,
  sortSearchPaymentsNewestFirst,
} from '../components/GlobalSearchModal';
import { computeCascadeDeleteCounts } from '../components/CascadeDeleteGroupModal';
import { findUrgentUpcomingLesson } from '../components/desktop/DesktopTopBar';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const ok = (a: any, m: string) => { assert.ok(a, m); n++; };
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// 1. Group platform: onlinePlatform ' Meet '/'MEET' read as Zoom, so
// reminders/Zoom auto-create used the wrong platform and the Meet
// link was dropped; a non-string stored link crashed .trim().
eq(getGroupOnlinePlatform({ onlinePlatform: ' Meet ' } as any), 'meet', 'platform: padded meet');
eq(getGroupOnlinePlatform({ onlinePlatform: 'MEET' } as any), 'meet', 'platform: upper meet');
eq(getGroupOnlinePlatform({ onlinePlatform: ' Zoom ' } as any), 'zoom', 'platform: padded zoom');
eq(isMeetGroup({ onlinePlatform: ' Meet ', meetLink: 'https://meet.google.com/abc-defg-hij' } as any), true,
  'platform: meet group recognised');
eq(getGroupMeetingLink({ onlinePlatform: ' Meet ', meetLink: 'https://meet.google.com/abc-defg-hij', zoomLink: 'https://zoom.us/j/123' } as any),
  'https://meet.google.com/abc-defg-hij', 'platform: meet link sent, not stale zoom');
eq(getGroupOnlinePlatform({ onlinePlatform: true } as any), 'zoom', 'platform: boolean toggle is no toggle');
eq(getGroupMeetingLink({ onlinePlatform: 'meet', meetLink: 12345, zoomLink: null } as any), '',
  'platform: non-string link does not crash, no link');
eq(getGroupOnlinePlatform({ meetLink: 12345 } as any), 'zoom', 'platform: non-string meetLink does not crash');

// 2. Delete-session guard: ' Completed ' / variant paid entry with
// grouped or Arabic-digit money was deletable alone (payment record
// orphaned); boolean amountPaid invented 1 EGP and blocked deletion
// of a lesson that was never paid.
eq(isPaidOrCompletedLesson({ status: ' Completed ' }), true, 'delete guard: variant completed');
eq(isPaidOrCompletedLesson({ status: 'scheduled', amountPaid: '1,000' }), true, 'delete guard: grouped money paid');
eq(isPaidOrCompletedLesson({ status: 'scheduled', amountPaid: '٥٠٠' }), true, 'delete guard: Arabic-digit money paid');
eq(isPaidOrCompletedLesson({ status: 'scheduled', studentPayments: { s1: { paymentStatus: ' Paid ', amountPaid: '250' } } }), true,
  'delete guard: variant paid entry');
eq(isPaidOrCompletedLesson({ status: 'scheduled', studentPayments: { s1: { status: 'PAID', amount: '1,500' } } }), true,
  'delete guard: legacy paid entry grouped amount');
eq(isPaidOrCompletedLesson({ status: 'scheduled', amountPaid: true }), false, 'delete guard: boolean money is 0, never paid');
eq(isPaidOrCompletedLesson({ status: 'scheduled', studentPayments: { s1: { paymentStatus: 'paid', amountPaid: true } } }), false,
  'delete guard: boolean entry amount is 0');
eq(isPaidOrCompletedLesson({ status: 'scheduled', amountPaid: 0, studentPayments: {} }), false, 'delete guard: unpaid scheduled deletable');
eq(isPaidOrCompletedLesson({ status: ' Cancelled ', amountPaid: 0 }), false, 'delete guard: cancelled unpaid deletable');
eq(isPaidOrCompletedLesson(null), false, 'delete guard: missing lesson');
ok(src('../components/DeleteSessionConfirmModal.tsx').includes('isPaidOrCompletedLesson(lesson)'),
  'delete guard: component wired to helper');

// 3. Global search: archived-variant students/groups still found
// (archived = doesn't exist), isDeleted lessons/payments found,
// deleted:'false' live rows hidden, duplicate sync rows took the
// five slots; variant paid/type labels and boolean amounts wrong.
const found = selectGlobalSearchMatches({
  students: [
    { id: 's1', name: 'Judy Alpha', status: ' Archived ' },
    { id: 's2', name: 'Judy Beta', archived: 'true' },
    { id: 's3', name: 'Judy Gamma', deleted: 'false' },
    { id: 's3', name: 'Judy Gamma', deleted: 'false' },
    { id: 's4', name: 'Judy Delta', isDeleted: true },
  ],
  groups: [
    { id: 'g1', name: 'Judy Group', status: 'ARCHIVED' },
    { id: 'g2', name: 'Judy Live', deleted: 'false' },
    { id: 'g2', name: 'Judy Live', deleted: 'false' },
  ],
  lessons: [
    { id: 'l1', title: 'Judy lesson', date: '2026-12-20', time: '10:00', isDeleted: true },
    { id: 'l2', title: 'Judy lesson', date: '2026-12-21', time: '10:00', deleted: 'false' },
    { id: 'l2', title: 'Judy lesson', date: '2026-12-21', time: '10:00', deleted: 'false' },
    { id: 'l3', title: 'Judy lesson', date: '2026-12-19', time: '10:00', status: 'deleted' },
  ],
  payments: [
    { id: 'p1', studentName: 'Judy', status: ' Paid ', amountPaid: '1,000', paidDate: '2026-12-21', deleted: 'false' },
    { id: 'p1', studentName: 'Judy', status: ' Paid ', amountPaid: '1,000', paidDate: '2026-12-21', deleted: 'false' },
    { id: 'p2', studentName: 'Judy', status: 'pending', isDeleted: true },
  ],
} as any, 'Judy');
deep(found.students.map((s: any) => s.id), ['s3'], 'search: only live student, once');
deep(found.groups.map((g: any) => g.id), ['g2'], 'search: only live group, once');
deep(found.lessons.map((l: any) => l.id), ['l2'], 'search: only live lesson, once');
deep(found.payments.map((p: any) => p.id), ['p1'], 'search: only live payment, once');
eq(searchPaymentIsPaid({ status: ' Paid ' }), true, 'search: variant paid label');
eq(searchPaymentIsPaid({ status: 'pending' }), false, 'search: pending is open');
eq(searchGroupIsOnline({ type: ' Online ' }), true, 'search: variant online label');
eq(searchGroupIsOnline({ type: 'offline' }), false, 'search: offline label');
eq(searchPaymentAmount(true), 0, 'search: boolean amount is 0, never 1 EGP');
eq(searchPaymentAmount('1,500'), 1500, 'search: grouped amount reads');
eq(searchPaymentAmount(undefined), 0, 'search: missing amount is 0');
const sortedPays = sortSearchPaymentsNewestFirst([
  { id: 'old', createdAt: Date.parse('2026-12-01T10:00:00') },
  { id: 'new', paidDate: '21/12/2026' },
  { id: 'mid', dueDate: '2026-12-10' },
] as any);
deep(sortedPays.map((p: any) => p.id), ['new', 'mid', 'old'], 'search: payment sort reads variant/numeric dates');
const searchSrc = src('../components/GlobalSearchModal.tsx');
ok(searchSrc.includes('selectGlobalSearchMatches(') && !searchSrc.includes("status !== 'archived'"),
  'search: component wired, no raw archived compare');
ok(!searchSrc.includes("payment.status === 'paid'") && !searchSrc.includes("group.type === 'online'"),
  'search: labels use normalised helpers');

// 4. Cascade-delete counts (the warning before a destructive wipe):
// archived-variant member + their payments counted as wiped,
// deleted:'false' live rows omitted, isDeleted rows counted,
// duplicate sync rows double-counted.
const counts = computeCascadeDeleteCounts(
  [
    { id: 's1', groupId: 'g1', status: 'active' },
    { id: 's1', groupId: 'g1', status: 'active' },
    { id: 's2', groupId: 'g1', status: ' Archived ' },
    { id: 's3', groupId: 'g1', deleted: 'false' },
    { id: 's4', groupId: 'g1', isDeleted: true },
    { id: 's5', groupId: 'other', status: 'active' },
  ] as any,
  [
    { id: 'l1', groupId: 'g1', report: { attendanceStatus: 'present', homeworkStatus: 'done', examScore: 9 } },
    { id: 'l1', groupId: 'g1', report: { attendanceStatus: 'present', homeworkStatus: 'done', examScore: 9 } },
    { id: 'l2', groupId: 'g1', deleted: 'false' },
    { id: 'l3', groupId: 'g1', isDeleted: true },
  ] as any,
  [
    { id: 'p1', studentId: 's1', groupId: 'g1' },
    { id: 'p1', studentId: 's1', groupId: 'g1' },
    { id: 'p2', studentId: 's2', groupId: 'g1' },
    { id: 'p3', groupId: 'g1', deleted: 'false' },
    { id: 'p4', studentId: 's3', groupId: 'g1', isDeleted: true },
  ] as any,
  'g1',
);
eq(counts.studentsCount, 2, 'cascade: live members once, archived absent');
eq(counts.lessonsCount, 2, 'cascade: live lessons once');
eq(counts.paymentsCount, 2, 'cascade: member + unattributed payments once, archived member payment kept out');
eq(counts.attendanceCount, 1, 'cascade: attendance not double-counted by duplicate row');
eq(counts.homeworkCount, 1, 'cascade: homework not double-counted');
eq(counts.examCount, 1, 'cascade: exam not double-counted');
ok(src('../components/CascadeDeleteGroupModal.tsx').includes('computeCascadeDeleteCounts('),
  'cascade: component wired to helper');

// 5. Desktop urgent-lesson pill: variant cancelled/completed and
// deleted lessons alerted as starting soon; a real lesson with
// variant date/time ('21/12/2026', '9:30 PM', Arabic digits) never
// alerted.
const urgent = findUrgentUpcomingLesson([
  { id: 'cancelled', date: '2026-12-21', time: '21:10', status: ' Cancelled ' },
  { id: 'completed', date: '2026-12-21', time: '21:05', status: 'COMPLETED' },
  { id: 'deleted', date: '2026-12-21', time: '21:08', isDeleted: true },
  { id: 'real', date: '21/12/2026', time: '9:30 PM', status: ' Scheduled ', deleted: 'false' },
  { id: 'later', date: '2026-12-21', time: '23:00', status: 'scheduled' },
] as any, '2026-12-21', 21 * 60);
eq(urgent?.id, 'real', 'urgent pill: real variant lesson alerts, cancelled/completed/deleted do not');
eq(findUrgentUpcomingLesson([
  { id: 'arabic', date: '٢٠٢٦-١٢-٢١', time: '٩:٣٠ م', status: 'scheduled' },
] as any, '2026-12-21', 21 * 60 + 10)?.id, 'arabic', 'urgent pill: Arabic date/time alerts');
eq(findUrgentUpcomingLesson([
  { id: 'past', date: '2026-12-21', time: '20:00', status: 'scheduled' },
] as any, '2026-12-21', 21 * 60), undefined, 'urgent pill: past lesson does not alert');
ok(src('../components/desktop/DesktopTopBar.tsx').includes('findUrgentUpcomingLesson('),
  'urgent pill: component wired to helper');

console.log(`review23Round25LessonsMoney: ${n} assertions passed`);
