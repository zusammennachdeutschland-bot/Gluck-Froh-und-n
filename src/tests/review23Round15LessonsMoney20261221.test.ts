/** Review23 round15 lessons+money. Run: TZ=Africa/Cairo npx tsx src/tests/review23Round15LessonsMoney20261221.test.ts */
import assert from 'node:assert/strict';
import { advanceDueDateByFrequency, formatTimeDisplay, getBookedSlotsForDate, parseTime, parseTimeForSort } from '../utils/timeUtils';
import { dayValueMatchesDayKey, detectCurrentScheduledGroup } from '../utils/groupScheduleUtils';
import {
  calculateOverallAttendance, checkOverlap, deduplicatePaymentsList,
  isHandledLessonForSlotTimes, isSelectableGroup,
} from '../utils/lessonUtils';
import { freshShareBundleSize, isQuickPayableRecord, resolveMarkCycleRecordScope } from '../utils/paymentUtils';
import {
  financeCategoryParentBlockReason, investmentReturnPeriodFraction,
  isDuplicateFinanceCategoryName, monthlyCommitmentForInstallment,
  investmentPeriodReturnBase, resolveRecurringCategoryId, shouldSettlePendingCycleRecord,
} from '../services/financeService';

let n = 0; const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };

// --- Fullwidth-colon time: isValidTimeString/normalizeTime honour
// "17：30" but parseTime dropped the minutes (17:00), so displays,
// sorts, reminders and ICS all fired half an hour early. ---
eq(parseTime('17：30'), 1050, 'fullwidth colon minutes kept');
eq(parseTimeForSort('9：45'), 585, 'fullwidth colon sorts by real time');
eq(formatTimeDisplay('17：30', 'en'), '5:30 PM', 'fullwidth colon displays 5:30 PM');

// --- Booked slots: a capitalised cancelled lesson / archived group
// still blocked free time (round14 normalised these tokens on the
// cycle/report surfaces, not here). ---
const booked = (over: any = {}) => ({ id: 'l', date: '2026-12-21', time: '17:00', status: 'scheduled', durationMinutes: 60, ...over });
deep(getBookedSlotsForDate('2026-12-21', [booked({ status: ' Cancelled ' })] as any, []), [], 'capitalised cancelled blocks nothing');
deep(getBookedSlotsForDate('2026-12-21', [booked({ groupId: 'g1' })] as any, [{ id: 'g1', status: 'Archived' }] as any), [], 'capitalised archived group blocks nothing');

// --- Day aliases: scheduleUtils knows الاثنين/الاربعاء/الاحد/الجمعه
// and Tues/Thurs, the group day matcher did not — those groups never
// matched their weekday filter / current pick. ---
eq(dayValueMatchesDayKey('الاثنين', 'monday'), true, 'الاثنين is Monday');
eq(dayValueMatchesDayKey('الاربعاء', 'wednesday'), true, 'الاربعاء is Wednesday');
eq(dayValueMatchesDayKey('الاحد', 'sunday'), true, 'الاحد is Sunday');
eq(dayValueMatchesDayKey('الجمعه', 'friday'), true, 'الجمعه is Friday');
eq(dayValueMatchesDayKey('Tues', 'tuesday'), true, 'Tues is Tuesday');
eq(dayValueMatchesDayKey('Thurs', 'thursday'), true, 'Thurs is Thursday');
eq(dayValueMatchesDayKey('Tuesday', 'saturday'), false, 'Tuesday still not Saturday');

// --- Overlap: capitalised completed/cancelled lessons raised a
// phantom double-booking conflict. ---
const slot = (over: any = {}) => ({ id: 'a', date: '2026-12-21', time: '17:00', status: 'scheduled', groupId: 'g1', durationMinutes: 60, ...over });
eq(checkOverlap(slot(), slot({ id: 'b', time: '17:30', groupId: 'g2', status: 'Cancelled' })), false, 'capitalised cancelled never conflicts');
eq(checkOverlap(slot(), slot({ id: 'b', time: '17:30', groupId: 'g2', status: ' Completed ' })), false, 'capitalised completed never conflicts');
eq(checkOverlap(slot(), slot({ id: 'b', time: '17:30', groupId: 'g2' })), true, 'real overlap still conflicts');

// --- Selectable / handled / current: capitalised archived group was
// selectable and "current"; capitalised completed lesson was not
// handled, so the generator could re-create its slot. ---
eq(isSelectableGroup({ status: ' Archived ' } as any), false, 'capitalised archived group not selectable');
eq(isHandledLessonForSlotTimes({ id: 'l1', status: 'Completed', time: '17:00' } as any, new Set(['17:00']), 'g1', '2026-12-21'), true, 'capitalised completed is handled');
const monday1700 = new Date(2026, 11, 21, 17, 10); // Monday
eq(detectCurrentScheduledGroup([{ id: 'g1', name: 'G', status: 'Archived', schedules: [{ day: 'Mo', time: '17:00' }] }] as any, monday1700).group, null, 'capitalised archived group never current');

// --- Overall attendance: capitalised completed/present/late/absent
// counted nobody; a capitalised archived student still counted. ---
const att = (status: string, attStatus: string) => ({ id: `l-${attStatus}`, groupId: 'g1', status, report: { studentAttendance: { s1: attStatus } } });
const roster = [{ id: 's1', groupId: 'g1' }] as any;
deep(calculateOverallAttendance([att('Completed', 'Present'), att('completed', ' Late '), att('completed', 'Absent')] as any, roster),
  { presentCount: 1, lateCount: 1, absentCount: 1 }, 'capitalised attendance counted');
eq(calculateOverallAttendance([att('completed', 'present')] as any, [{ id: 's1', groupId: 'g1', status: 'Archived' }] as any).presentCount,
  0, 'capitalised archived student not counted');

// --- Quick-pay: a capitalised Paid/Exempted record (or capitalised
// exemption/advance type) was payable again — double collection. ---
const rec = (over: any = {}) => ({ id: 'p', studentId: 's1', status: 'pending', amountDue: 400, amountPaid: 0, ...over });
eq(isQuickPayableRecord(rec({ status: ' Paid ', amountPaid: 400 }) as any), false, 'capitalised paid not quick-payable');
eq(isQuickPayableRecord(rec({ status: 'Exempted' }) as any), false, 'capitalised exempted not quick-payable');
eq(isQuickPayableRecord(rec({ paymentType: 'Exemption' }) as any), false, 'capitalised exemption type not quick-payable');
eq(isQuickPayableRecord(rec({ paymentType: ' Advance_Payment ' }) as any), false, 'capitalised advance type not quick-payable');
eq(isQuickPayableRecord(rec() as any), true, 'real pending still quick-payable');

// --- Payment dedupe: capitalised Paid duplicates both survived as
// "pending", so the same cycle billed twice. ---
const paidRec = (id: string) => ({ id, studentId: 's1', status: 'Paid', paymentType: 'cycle', amountDue: 400, amountPaid: 400, lessonIds: ['l1', 'l2'] });
eq(deduplicatePaymentsList([paidRec('p1'), paidRec('p2')] as any).deduplicated.length, 1, 'capitalised paid duplicates dedupe');
const exemptRec = (id: string) => ({ id, studentId: 's1', status: 'pending', paymentType: 'Exemption', amountDue: 400, amountPaid: 0, lessonIds: ['l1'] });
eq(deduplicatePaymentsList([exemptRec('p1'), exemptRec('p2')] as any).deduplicated.length, 1, 'capitalised exemption duplicates dedupe');

// --- Pending-cycle settle: capitalised Pending never settled. ---
eq(shouldSettlePendingCycleRecord(
  { id: 'p', studentId: 's1', status: ' Pending ', lessonIds: ['l1'] } as any,
  { studentId: 's1', lessonIds: ['l1', 'l2'] }), true, 'capitalised pending settles with its cycle');

// --- Mark-cycle scope: a capitalised Paid record's amountPaid was
// counted as prevPaid, inflating the implied gross on re-scope. ---
deep(resolveMarkCycleRecordScope(
  { status: 'Paid', amountDue: 400, amountPaid: 400, discountAmount: 0, lessonIds: ['l1', 'l2'], bundleSize: 2 } as any,
  { amountDue: 200, lessonIds: ['l1'] }),
  { effectiveAmountDue: 200, bundleSize: 1, scopeChanged: true, shrink: true }, 'capitalised paid prevPaid ignored');

// --- Fresh-share bundle: duplicate lesson ids inflated the shrink
// bundle size (one fresh lesson became a 2-lesson bundle). ---
eq(freshShareBundleSize({ amountDue: 100, originalAmountDue: 400, lessonIds: ['l1', 'l1'] }), 1, 'duplicate fresh ids count once');

// --- Finance frequencies: capitalised Weekly/Yearly/Daily read as
// monthly; capitalised Monthly minted a full-period return. ---
eq(monthlyCommitmentForInstallment('Weekly', 100), 400, 'capitalised weekly commitment x4');
eq(monthlyCommitmentForInstallment(' Yearly ', 1200), 100, 'capitalised yearly commitment /12');
eq(monthlyCommitmentForInstallment('Daily', 10), 300, 'capitalised daily commitment x30');
eq(investmentReturnPeriodFraction('Monthly', '2027-01-01', '2026-12-31') < 0.2, true, 'capitalised monthly fraction prorated');
eq(advanceDueDateByFrequency('2026-12-21', ' Weekly '), '2026-12-28', 'capitalised weekly due advances 7 days');
eq(advanceDueDateByFrequency('2026-12-21', 'Yearly'), '2027-12-21', 'capitalised yearly due advances a year');
eq(investmentPeriodReturnBase({ frequency: 'Monthly', triggerDateStr: '2027-01-01', capitalBase: 31000, events: [], accrualStartStr: '2026-12-31' }) < 2000,
  true, 'capitalised monthly return base prorated');

// --- Finance categories: capitalised type hid the category from the
// recurring picker, read as a parent type mismatch, and let a
// duplicate name (double-spaced) through. ---
eq(resolveRecurringCategoryId([{ id: 'c1', type: 'Expense' }] as any, 'expense'), 'c1', 'capitalised category type resolves');
eq(financeCategoryParentBlockReason([{ id: 'c1', type: 'Expense' }] as any, null, 'c1', 'expense'), null, 'capitalised parent type matches');
eq(isDuplicateFinanceCategoryName(
  [{ id: 'c1', name: 'Food  Court', type: 'Expense' }] as any,
  { name: 'food court', type: 'expense' }), true, 'duplicate category name despite type case/spacing');

console.log(`review23Round15LessonsMoney: ${n} assertions passed`);
