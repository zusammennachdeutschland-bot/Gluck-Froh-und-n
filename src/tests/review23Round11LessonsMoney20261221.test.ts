/** Review23 round11 lessons+money. Run: TZ=Africa/Cairo npx tsx src/tests/review23Round11LessonsMoney20261221.test.ts */
import assert from 'node:assert/strict';
import {
  buildMovedStudentRecord, calculateMonthlyIncomeForecast, cleanInvented200FeesForLesson,
  corroboratedPerLessonFee, extractLessonLabelIsoDate, getDuePaymentReminders,
  getPaymentRecordNetRemaining, getReportUnpaidContributions, isGroupMissingPricing,
  isQuickPayableRecord, resolveHistoricalLessonFeeForStudent,
} from '../utils/paymentUtils';
import { calculateOverallAttendance } from '../utils/lessonUtils';
import { normalizeDateToISO } from '../utils/timeUtils';
import { buildLessonReportCardData } from '../utils/reportCardShare';
import { englishizeGroupNames, findDuplicateStudentByName } from '../utils/nameUtils';

let n = 0; const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };

const stu: any = { id: 's1', name: 'S', groupId: 'g1' };
// --- String-recorded money: pricing (Number) accepted it, typeof guards
// elsewhere called the same recorded price "missing" / 0. ---
const grpStr: any = { id: 'g1', name: 'G', type: 'online', scheduleDays: ['Monday'], scheduleTime: '17:00', sessionCount: 4, paymentCycle: 'per_lesson', pricePerSession: '400' };
eq(isGroupMissingPricing(grpStr), false, 'string price is a recorded price');
eq(isGroupMissingPricing({ ...grpStr, pricePerSession: '0' }), true, 'string 0 still missing');
eq(isGroupMissingPricing({ ...grpStr, pricePerSession: true }), true, 'boolean is not a price');
const lessons4 = [1, 2, 3, 4].map(i => ({ id: 'l' + i, groupId: 'g1', date: `2026-12-0${i}`, time: '17:00', status: 'completed' }));
eq(getDuePaymentReminders([stu], [grpStr], lessons4 as any, []).length, 4, 'reminders not dropped for string price');
eq(getPaymentRecordNetRemaining({ id: 'p1', status: 'pending', amountDue: '400', amountPaid: 100 } as any), 300, 'net remaining string gross');
eq(getReportUnpaidContributions(
  [{ id: 'p1', studentId: 's1', status: 'pending', amountDue: '400', amountPaid: 0, lessonIds: [], lessonDates: ['2026-12-20'], dueDate: '2026-12-20' }] as any,
  [stu], '2026-12-21').reduce((s, c) => s + c.amount, 0), 400, 'reports unpaid string gross (banner already counted it)');
eq(isQuickPayableRecord({ id: 'p1', status: 'pending', amountDue: '400', amountPaid: 0 } as any), true, 'quick-pay string gross');
// Historical fee: recorded 350 (string) must not re-price to today's 400.
eq(resolveHistoricalLessonFeeForStudent(
  { id: 'l1', groupId: 'g1', date: '2026-12-01', status: 'completed', amountDue: '350' } as any,
  stu, { ...grpStr, pricePerSession: 400 }).fee, 350, 'historical string lesson fee kept');
eq(resolveHistoricalLessonFeeForStudent(
  { id: 'l1', groupId: 'g1', date: '2026-12-01', status: 'completed', studentPayments: { s1: { amountDue: '350', amountPaid: '50' } } } as any,
  stu, { ...grpStr, pricePerSession: 400 }).fee, 300, 'historical string entry fee minus string paid');
eq(corroboratedPerLessonFee({ id: 'l1', groupId: 'g1' } as any, stu, grpStr), 400, 'string group price corroborates');
// Move snapshot: string old price must land in groupHistory, not vanish.
const moved = buildMovedStudentRecord(stu, grpStr, { id: 'g2', name: 'H' } as any, '2026-12-21');
eq((moved.groupHistory || []).find((h: any) => h.groupId === 'g1')?.amountDue, 400, 'move captures string-priced history');
// Invented-200 cleanup: a string '200' with no price anywhere is the
// same invented fee; a string-paid 200 is real money and stays.
const cleaned = cleanInvented200FeesForLesson(
  { id: 'l1', date: '2026-12-01', status: 'completed', studentPayments: { s1: { paymentStatus: 'pending', amountDue: '200', amountPaid: 0 } } } as any,
  [stu], []);
eq(cleaned.cleanedEntries, 1, 'string invented 200 cleaned');
eq((cleaned.lesson.studentPayments as any).s1.amountDue, 0, 'string invented 200 zeroed');
eq(cleanInvented200FeesForLesson(
  { id: 'l1', date: '2026-12-01', status: 'completed', amountDue: 200, studentPayments: { s1: { paymentStatus: 'paid', amountDue: 200, amountPaid: '200' } } } as any,
  [stu], []).cleanedEntries, 0, 'string-paid 200 is real, kept');

eq(cleanInvented200FeesForLesson(
  { id: 'l1', date: '2026-12-01', status: 'completed', studentPayments: { s1: { paymentStatus: 'pending', amountDue: 0, amount: 200 } } } as any,
  [stu], []).cleanedEntries, 0, 'explicit 0 amountDue does not fall back to amount');

// --- Year-first slash/dot labels: normalizeDateToISO reads them, the
// label extractor did not (forecast bucketed them into this month). ---
eq(extractLessonLabelIsoDate('2026/12/21'), '2026-12-21', 'YYYY/MM/DD label extracts');
eq(extractLessonLabelIsoDate('2026.12.21 (Session 1/4)'), '2026-12-21', 'YYYY.MM.DD label extracts');
eq(normalizeDateToISO('2026.12.21'), '2026-12-21', 'normalize YYYY.MM.DD explicit');
eq(normalizeDateToISO('2026/13/21'), '', 'invalid year-first month rejected');
eq(calculateMonthlyIncomeForecast(
  [{ id: 'c1', studentId: 's1', status: 'due', amountDue: 400, lessonIds: ['l1'], lessonDates: ['2026/11/21'] }] as any,
  new Date(2026, 11, 21))[0].monthKey, '2026-11', 'forecast buckets YYYY/MM/DD label in its month');

// --- Attendance: id-less duplicate completed row counted twice
// (seen-set keyed by id only; rounds 6-9 fixed this collapse elsewhere). ---
const att = (o: any = {}) => ({ groupId: 'g1', date: '2026-12-20', time: '17:00', status: 'completed', report: { studentAttendance: { s1: 'present' } }, ...o });
eq(calculateOverallAttendance([att(), att()], [stu]).presentCount, 1, 'id-less duplicate attendance once');
eq(calculateOverallAttendance([att(), att({ time: '19:00' })], [stu]).presentCount, 2, 'id-less different-time lessons both count');
eq(calculateOverallAttendance([att({ date: '20.12.2026' }), att()], [stu]).presentCount, 1, 'id-less variant-date duplicate once');

// --- Legacy archived:true leftovers (round10 theme, new surfaces). ---
const card = buildLessonReportCardData({
  lesson: { id: 'l1', groupId: 'g1', date: '2026-12-20', time: '17:00', status: 'completed', report: { studentAttendance: { s1: 'present', s2: 'present' } } } as any,
  group: { id: 'g1', name: 'G' } as any,
  students: [stu, { id: 's2', name: 'T', groupId: 'g1', archived: true }] as any,
  mode: 'group',
});
eq(card.attendanceLabel, '1 / 1', 'report card present/total excludes legacy-archived');
eq(findDuplicateStudentByName([{ id: 's9', name: 'S', archived: true }] as any, 'S'), undefined, 'legacy-archived namesake is not a duplicate');
eq(findDuplicateStudentByName([{ id: 's9', name: 'S' }] as any, 'S')?.id, 's9', 'active namesake still duplicate');
const eng = englishizeGroupNames([
  { id: 'a1', name: 'جودي حسام الدين' },
  { id: 'a2', name: 'Judy Hossam El-Din', archived: true },
] as any);
eq(eng.groups[0].name, 'Judy Hossam El-Din', 'legacy-archived group reserves no name');

console.log(`review23Round11LessonsMoney: ${n} checks passed`);
