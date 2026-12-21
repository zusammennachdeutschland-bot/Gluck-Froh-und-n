/** Review23 round14 lessons+money. Run: TZ=Africa/Cairo npx tsx src/tests/review23Round14LessonsMoney20261221.test.ts */
import assert from 'node:assert/strict';
import {
  areDuplicateLessons, detectLostLessonSave, filterBillableReportLessons,
  filterBillableReportPayments, isEffectivelyOfflineLesson,
  isEffectivelyOnlineLesson, isLessonEffectivelyPaidForStudent,
  isLessonTopicLeakedFromTeacherNotes, resolveEffectiveLessonPaid,
  resolveLessonCycleNumber, resolvePreviousHomeworkStatusText,
  resolveStudentReportAttendance,
} from '../utils/lessonUtils';
import { computeDashboardPeriodStats } from '../utils/dashboardStatsUtils';
import {
  getGroupScheduleSlots, getRecurrenceLabel, isDateMatchingGroupRecurrence,
  isStudentMatchingLessonWeek, syncStudentRecurrenceOnGroupFlip,
} from '../utils/scheduleUtils';
import { findMissingStandingLessons } from '../utils/missingStandingLessons';
import {
  canDeleteFinanceAccount, financeRecurringType, getSignedTransactionAmount,
  resolveFinanceAccountId, resolveTransactionDisplayAmount,
} from '../services/financeService';
import {
  computeProratedFirstCycleAmountDue, getStudentGroupJoinedIso,
  resolveCycleBundleSize, selectDueCycleForQuickPay,
  whatsappNoticeLessonCount, whatsappNoticeLessonDates,
} from '../utils/paymentUtils';

let n = 0; const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };

// --- Report attendance/homework: capitalised stored values read as
// unrecorded/blank in the parent report (strip + grades-gap already
// normalise the same values). ---
eq(resolveStudentReportAttendance('s1', { report: { studentAttendance: { s1: 'Absent' } } } as any), 'absent', 'capitalised absent attendance');
eq(resolveStudentReportAttendance('s1', { report: { studentAttendance: { s1: ' Late ' } } } as any), 'late', 'padded late attendance');
eq(resolvePreviousHomeworkStatusText('Yes' as any, 'en'), 'Completed fully 👍', 'capitalised homework yes');
eq(resolvePreviousHomeworkStatusText(' NO ' as any, 'en'), 'Not completed 👎', 'padded homework no');

// --- Topic-leak privacy check crashed on junk-typed stored fields
// (round13 fixed the sibling topic resolver, not this guard). ---
eq(isLessonTopicLeakedFromTeacherNotes({ topic: { x: 1 }, report: { teacherNotes: 'private notes' } } as any), false, 'object topic no crash');
eq(isLessonTopicLeakedFromTeacherNotes({ topic: 'Verben', report: { teacherNotes: { x: 1 } } } as any), false, 'object notes no crash');

// --- Online/offline type variants: an "Online" lesson showed no
// Zoom UI; an "Offline" lesson never got the offline paid rule. ---
eq(isEffectivelyOnlineLesson({ type: 'Online', groupId: 'g' }, { type: 'Online' }), true, 'capitalised online lesson+group');
eq(isEffectivelyOnlineLesson({ type: 'online', groupId: 'g' }, { type: ' Offline ' }), false, 'offline group variant still gates Zoom');
eq(isEffectivelyOfflineLesson({ type: ' Offline ' }), true, 'capitalised offline lesson');
eq(isEffectivelyOfflineLesson({ type: 'online', groupId: 'g' }, { type: 'Offline' }), true, 'offline group variant is effectively offline');

// --- Effective-paid: capitalised paid stamps read unpaid (re-billed),
// a capitalised cancelled offline lesson read paid. ---
eq(isLessonEffectivelyPaidForStudent({ groupId: 'g', studentPayments: { s: { status: 'Paid' } } } as any, 's'), true, 'capitalised paid entry settled');
eq(isLessonEffectivelyPaidForStudent({ groupId: 'g', paymentStatus: ' Paid ' } as any, 's'), true, 'capitalised paid stamp settled');
eq(isLessonEffectivelyPaidForStudent({ type: 'offline', status: 'Cancelled', amountDue: 400 } as any, 's'), false, 'capitalised cancelled never auto-paid');
eq(resolveEffectiveLessonPaid({ groupId: 'g', paymentStatus: 'Paid' } as any, ['s']), true, 'aggregate capitalised paid settled');

// --- Cycle numbering: a "Cancelled" lesson stayed in the sequence
// and shifted every later session number; a fractional recorded
// starting number produced session 2.5. ---
const cycleLessons: any[] = [
  { id: 'a', groupId: 'g', date: '2026-12-01', time: '17:00', status: 'completed' },
  { id: 'b', groupId: 'g', date: '2026-12-08', time: '17:00', status: 'Cancelled' },
  { id: 'c', groupId: 'g', date: '2026-12-15', time: '17:00', status: 'scheduled' },
];
eq(resolveLessonCycleNumber(cycleLessons[2], cycleLessons, { group: { id: 'g', sessionCount: 4 } } as any).sessionNumber, 2, 'capitalised cancelled frees its number');
eq(resolveLessonCycleNumber(cycleLessons[1], cycleLessons, { group: { id: 'g', sessionCount: 4 } } as any).isExcluded, true, 'capitalised cancelled target excluded');
eq(resolveLessonCycleNumber(cycleLessons[2], [cycleLessons[2]], { group: { id: 'g', sessionCount: 4, startingSessionNumber: 2.5 } } as any).sessionNumber, 2, 'fractional starting number floors');

// --- Duplicate detection: a recreated lesson was a "duplicate" of its
// capitalised-cancelled twin (creation dedupe destroyed the new
// lesson); a capitalised completed save read as lost. ---
eq(areDuplicateLessons(
  { id: '1', groupId: 'g', date: '2026-12-21', time: '17:00', status: 'Cancelled' },
  { id: '2', groupId: 'g', date: '2026-12-21', time: '17:00', status: 'scheduled' }), false, 'recreated lesson is not cancelled twin duplicate');
deep(detectLostLessonSave([{ id: 'l', status: 'Completed', report: {} }], 'l'), [], 'capitalised completed save intact');

// --- Billable report filters: capitalised exempted lesson/payment/
// student counted as billable revenue (round13 fixed the exemption
// paymentType shape only). ---
eq(filterBillableReportLessons([{ id: 'l1', paymentStatus: 'Exempted' }] as any, []).length, 0, 'capitalised exempted lesson not billable');
eq(filterBillableReportLessons([{ id: 'l1', studentId: 's1' }] as any, [{ id: 's1', paymentStatus: 'Exempted' }] as any).length, 0, 'capitalised exempted student not billable');
eq(filterBillableReportPayments([{ id: 'p1', status: 'Exempted' }] as any, []).length, 0, 'capitalised exempted payment not billable');

// --- Dashboard period stats: capitalised completed/cancelled
// counted in total but in no bucket (isPendingStatus parity). ---
deep(computeDashboardPeriodStats([{ status: 'Completed' }, { status: 'Cancelled' }, { status: 'Scheduled' }] as any),
  { completed: 1, cancelled: 1, remaining: 1, total: 3 }, 'capitalised statuses bucketed');

// --- Recurrence variants: "Biweekly_A" matched EVERY week, labelled
// blank, and never followed a group flip. 2026-12-28 is a B week. ---
eq(isDateMatchingGroupRecurrence('Biweekly_A' as any, '2026-12-28'), false, 'capitalised biweekly_a off on B week');
eq(isStudentMatchingLessonWeek(' biweekly_b ' as any, '2026-12-28'), true, 'padded biweekly_b on B week');
eq(getRecurrenceLabel('Biweekly_A' as any, 'en'), 'Bi-weekly (A)', 'capitalised recurrence label');
deep(syncStudentRecurrenceOnGroupFlip('Biweekly_A' as any, 'biweekly_a', 'biweekly_b'),
  { recurrence: 'biweekly_b', followed: true, stranded: false }, 'capitalised student recurrence follows flip');

// --- Group slots: a dayTimes entry keyed by full day name was missed
// when scheduleDays carried the short key (slot fell back to the
// group time); the same slot listed in two time formats duplicated. ---
deep(getGroupScheduleSlots({ scheduleDays: ['Mo'], scheduleDayTimes: { Monday: '18:30' }, scheduleTime: '17:00' } as any),
  [{ day: 'Mo', time: '18:30' }], 'dayTimes full-name key honoured');
eq(getGroupScheduleSlots({ schedules: [{ day: 'Mo', time: '17:00' }, { day: 'Monday', time: '5:00 PM' }] } as any).length, 1, 'same slot two formats once');

// --- Standing-lesson heal resurrected an archived-variant group's
// lesson and a capitalised-cancelled deleted row. ---
eq(findMissingStandingLessons(
  [{ id: 'g', status: 'Archived', scheduleDays: ['Mo'], scheduleTime: '17:00' }],
  [{ id: 'l_auto_g_2026-12-21_1700', groupId: 'g', date: '2026-12-21', time: '17:00', deleted: true, status: 'scheduled' }],
  { today: '2026-12-21', horizonDays: 0 }).length, 0, 'archived-variant group never heals');
eq(findMissingStandingLessons(
  [{ id: 'g', scheduleDays: ['Mo'], scheduleTime: '17:00' }],
  [{ id: 'x', groupId: 'g', date: '2026-12-21', time: '17:00', deleted: true, status: 'Cancelled' }],
  { today: '2026-12-21', horizonDays: 0 }).length, 0, 'capitalised cancelled row never restores');

// --- Finance account guards: a padded default id was deletable; a
// capitalised recurring type flipped income to expense; fallback
// account resolution read "Credit" as an ordinary account. ---
eq(canDeleteFinanceAccount(' acc_main_cash '), false, 'padded default account undeletable');
eq(financeRecurringType({ type: 'Income' }), 'income', 'capitalised recurring income');
eq(resolveFinanceAccountId(null, [
  { id: 'cred', type: 'Credit', createdAt: '2020-01-01' },
  { id: 'cash1', type: 'Cash', createdAt: '2021-01-01' },
] as any), 'cash1', 'capitalised cash wins fallback over credit');

// --- Ledger signed amount: capitalised type read 0, capitalised
// credit type never mirrored, a "1,000"/Arabic-digit stored amount
// read 0, a boolean amount booked 1. ---
eq(getSignedTransactionAmount({ type: 'Income', amount: 100, accountId: 'a' } as any, 'a'), 100, 'capitalised income type');
eq(getSignedTransactionAmount({ type: 'expense', amount: 100, accountId: 'a' } as any, 'a', 'Credit'), 100, 'capitalised credit mirrors expense to debt');
eq(getSignedTransactionAmount({ type: 'income', amount: '1,000', accountId: 'a' } as any, 'a'), 1000, 'comma stored amount');
eq(getSignedTransactionAmount({ type: 'income', amount: '١٠٠٠', accountId: 'a' } as any, 'a'), 1000, 'Arabic-digit stored amount');
eq(getSignedTransactionAmount({ type: 'income', amount: true, accountId: 'a' } as any, 'a'), 0, 'boolean amount is no money');
eq(resolveTransactionDisplayAmount({ type: 'Expense', amount: '1,000', accountId: 'a' } as any), -1000, 'display amount variant type+comma');

// --- Prorated first cycle / bundle size: Infinity minted an
// infinite due / infinite bundle; duplicate lesson ids inflated the
// covered count; an Arabic-digit Session label read as bundle 1. ---
eq(computeProratedFirstCycleAmountDue(Infinity, 4, 2, 2), null, 'Infinity bundle price prorates nothing');
eq(computeProratedFirstCycleAmountDue(true as any, 4, 2, 2), null, 'boolean bundle price prorates nothing');
eq(resolveCycleBundleSize({ bundleSize: Infinity, lessonIds: ['a', 'b'] }), 2, 'Infinity bundle falls back to covered lessons');
eq(resolveCycleBundleSize({ lessonIds: ['a', 'a', 'a'] }), 1, 'duplicate lesson ids cover one lesson');
eq(resolveCycleBundleSize({ lessonDates: ['01/12/2026 - Session ٣/٤'] }), 4, 'Arabic-digit session label denominator');

// --- WhatsApp notice: completed dates were returned with duplicates
// and estimated placeholders the parent must never see; duplicate /
// numeric lesson ids inflated the count or crashed it. ---
deep(whatsappNoticeLessonDates({ lessonDates: [], completedLessonDates: ['01/12/2026', '01/12/2026', '02/12/2026 (حصة سابقة)'] } as any),
  ['01/12/2026'], 'notice dates deduped, placeholders dropped');
eq(whatsappNoticeLessonCount({ lessonDates: [], lessonIds: ['a', 'a', 'b'], cycleLength: 4 } as any), 2, 'notice count dedupes lesson ids');
eq(whatsappNoticeLessonCount({ lessonDates: [], lessonIds: [123 as any], cycleLength: 4 } as any), 1, 'numeric lesson id no crash');

// --- Quick-pay selection: an Infinity due cycle was one-tap
// payable; a capitalised "Due" cycle lost to a not-yet cycle. ---
eq(selectDueCycleForQuickPay([
  { id: 'x', groupId: 'g', amountDue: Infinity, lessonIds: ['l1'], status: 'due' },
  { id: 'y', groupId: 'g', amountDue: 400, lessonIds: ['l2'], status: 'due' },
] as any, 'g')?.id, 'y', 'Infinity cycle not quick-payable');
eq(selectDueCycleForQuickPay([
  { id: 'n', groupId: 'g', amountDue: 400, lessonIds: ['l1'], status: 'not_yet' },
  { id: 'd', groupId: 'g', amountDue: 400, lessonIds: ['l2'], status: 'Due' },
] as any, 'g')?.id, 'd', 'capitalised due wins quick-pay');

// --- Join date: a corrupt stored joinedDate hid the valid
// groupHistory join date, so pre-join lessons billed the student. ---
eq(getStudentGroupJoinedIso(
  { id: 's', groupId: 'g1', joinedDate: 'garbage', groupHistory: [{ groupId: 'g1', joinedDate: '2026-09-01' }] } as any, 'g1'),
  '2026-09-01', 'corrupt joinedDate falls back to history');

console.log(`review23Round14LessonsMoney20261221: ${n} assertions passed`);
