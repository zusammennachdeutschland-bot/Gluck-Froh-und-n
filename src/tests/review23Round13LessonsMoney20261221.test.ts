/** Review23 round13 lessons+money. Run: TZ=Africa/Cairo npx tsx src/tests/review23Round13LessonsMoney20261221.test.ts */
import assert from 'node:assert/strict';
import {
  accountCurrencyOf, accountNumberLast4, canSaveFinanceTransactionForm,
  ensureLiveDefaultFinanceAccount, investmentCapitalBase,
  isCrossCurrencyTransfer, isValidFinanceTransactionInput,
  parseFinanceTransactionAmount, resolveInvestmentCapitalEdit,
  sanitizeFinanceAccountNumbers,
} from '../services/financeService';
import { filterGroupsByDayAndTime } from '../utils/groupScheduleUtils';
import {
  filterBillableReportPayments, findStudentsMissingGrades, isPendingStatus,
  resolveDefaultGrade, resolveReportHomework, resolveTaughtTodayTopic,
  stripAbsentStudentGradesFromReport, withDefaultSkillScores,
} from '../utils/lessonUtils';
import {
  buildPaymentReminderBody, filterMorningLessons, getLessonStartMs,
} from '../utils/whatsappQueueUtils';
import { getMonthDateRange, getWeekDateRangeFridayToThursday } from '../utils/dashboardStatsUtils';
import { formatLocalDate } from '../utils/timeUtils';

let n = 0; const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const ok = (a: any, m: string) => { assert.ok(a, m); n++; };

// --- Finance form amount: "1,000" saved as 1 (parseFloat), Arabic-digit
// amounts could not save at all, "100abc" saved as 100. One strict
// parser for the guard AND the booked amount. ---
eq(parseFinanceTransactionAmount('1,000'), 1000, 'comma thousands amount');
eq(parseFinanceTransactionAmount('١٠٠٠'), 1000, 'Arabic-digit amount');
eq(parseFinanceTransactionAmount('1 000.50'), 1000.5, 'space thousands amount');
eq(parseFinanceTransactionAmount('-500'), -500, 'signed adjustment amount');
ok(Number.isNaN(parseFinanceTransactionAmount('100abc')), 'trailing junk amount rejected');
ok(Number.isNaN(parseFinanceTransactionAmount('')), 'empty amount rejected');
eq(canSaveFinanceTransactionForm({ type: 'income', amount: '1,000', categoryId: 'c', accountId: 'a' }), true, 'comma amount can save');
eq(canSaveFinanceTransactionForm({ type: 'income', amount: '١٠٠٠', categoryId: 'c', accountId: 'a' }), true, 'Arabic amount can save');
eq(canSaveFinanceTransactionForm({ type: 'income', amount: '100abc', categoryId: 'c', accountId: 'a' }), false, 'junk amount cannot save');

// --- Account number / numeric sanitize: Arabic digits were stripped
// as non-digits (last4 lost, balance zeroed); boolean became 1. ---
eq(accountNumberLast4('١٢٣٤٥٦٧٨'), '5678', 'Arabic-digit account number last4');
eq(sanitizeFinanceAccountNumbers({ initialBalance: '١٠٠٠', currentBalance: '1,000' } as any).initialBalance, 1000, 'Arabic string balance kept');
eq(sanitizeFinanceAccountNumbers({ initialBalance: '١٠٠٠', currentBalance: '1,000' } as any).currentBalance, 1000, 'comma string balance kept');
eq(sanitizeFinanceAccountNumbers({ initialBalance: true } as any).initialBalance, undefined, 'boolean balance is no money');

// --- Whitespace currency read as '' (not EGP), so a same-currency
// transfer to the default was blocked as cross-currency and today's
// income dropped the account. ---
eq(accountCurrencyOf('a', [{ id: 'a', currency: '  ' }] as any), 'EGP', 'whitespace currency is EGP');
eq(isCrossCurrencyTransfer({ currency: '  ' }, { currency: 'EGP' }), false, 'whitespace vs EGP not cross-currency');

// --- The transaction-input guard let a self-transfer through (the
// modal blocks it separately; the guard is the shared contract). ---
eq(isValidFinanceTransactionInput({ type: 'transfer', accountId: 'a', toAccountId: 'a', date: '2026-12-21' }, ['a']), false, 'self-transfer invalid');
eq(isValidFinanceTransactionInput({ type: 'transfer', accountId: 'a', toAccountId: 'b', date: '2026-12-21' }, ['a', 'b']), true, 'real transfer valid');

// --- Duplicate default-account rows (sync echo) both resurrected live,
// double-counting the default balance in every total. ---
const ensured = ensureLiveDefaultFinanceAccount(
  [{ id: 'acc_main_cash', deleted: true }, { id: 'acc_main_cash', deleted: true, isActive: false }] as any,
  { id: 'acc_main_cash' } as any);
eq(ensured.filter((a: any) => a.id === 'acc_main_cash' && !a.deleted && a.isActive !== false).length, 1, 'exactly one live default account');

// --- Non-finite investment capital minted returns on Infinity. ---
eq(investmentCapitalBase({ initialCapital: Infinity, initialBalance: 5000 }), 5000, 'Infinity capital falls back to opening balance');
eq(resolveInvestmentCapitalEdit({ initialCapital: 100000, initialBalance: 100000 }, Infinity).initialCapital, 100000, 'Infinity capital edit keeps current capital');

// --- Group day/time filter: variant day keys matched nothing. ---
const grpMon: any = { id: 'g1', name: 'G', scheduleDays: ['Monday'], scheduleTime: '17:00' };
for (const day of ['Monday', 'Mo', 'Montag', 'الإثنين', 'monday']) {
  eq(filterGroupsByDayAndTime([grpMon], day, 'all').length, 1, `day filter variant ${day}`);
}
eq(filterGroupsByDayAndTime([grpMon], 'monday', 'Evening').length, 1, 'time filter case variant');
eq(filterGroupsByDayAndTime([grpMon], 'tuesday', 'all').length, 0, 'other day still out');

// --- Pending status: capitalised/padded completed/cancelled counted
// as remaining forever. Legacy missing status stays pending. ---
eq(isPendingStatus('Completed'), false, 'capitalised completed not pending');
eq(isPendingStatus(' cancelled '), false, 'padded cancelled not pending');
eq(isPendingStatus('Scheduled'), true, 'capitalised scheduled pending');
eq(isPendingStatus(undefined as any), true, 'missing status legacy pending');

// --- Skill defaults: NaN score / empty legacy value / capitalised
// level left the skill unrated or defaulted to the wrong band. ---
const perf = withDefaultSkillScores({ level: 'Developing', participationScore: NaN, understanding: '' } as any);
eq(perf.participationScore, 4, 'NaN skill score defaults to level band');
eq(perf.understandingScore, 4, 'empty legacy skill defaults to level band');
eq(perf.speakingScore, 4, 'capitalised level band honoured');

// --- Default grade came from archived/deleted groups (classes that no
// longer exist) over the teacher's live classes. ---
eq(resolveDefaultGrade([
  { grade: 'B2', status: 'archived' }, { grade: 'B2', deleted: true }, { grade: 'A1' },
] as any), 'A1', 'archived/deleted groups do not set default grade');
eq(resolveDefaultGrade([{ grade: 'A2' }] as any, '  '), 'A2', 'blank profile grade ignored');

// --- Morning queue: a null lesson row crashed the filter; a
// "5:00-6:00 PM" range read the start as 05:00, dropping the lesson
// from the morning queue hours before it starts. ---
eq(filterMorningLessons([null, { id: 'l1', status: 'scheduled', date: '2026-12-21', time: '17:00' }] as any, 0).length, 1, 'null morning row skipped');
eq(getLessonStartMs({ date: '2026-12-21', time: '5:00-6:00 PM' }), new Date(2026, 11, 21, 17).getTime(), 'PM range start is 17:00');

// --- Payment reminder printed "Infinity جنيه" to the parent. ---
const reminder = buildPaymentReminderBody(
  { studentName: 'S', groupName: 'G', amountDue: Infinity, cycleLength: 4, lessonIds: ['a', 'b', 'c', 'd'] } as any,
  { name: 'T' } as any);
ok(!reminder.includes('Infinity') && !reminder.includes('NaN'), 'reminder never prints non-finite amount');

// --- Report text resolvers crashed on junk-typed stored fields. ---
eq(resolveTaughtTodayTopic({ topic: { x: 1 } } as any).isMissing, true, 'object topic is missing, no crash');
eq(resolveReportHomework({ homeworkTitle: { x: 1 } } as any).isMissing, true, 'object homework is missing, no crash');

// --- Absent strip / grades gap: capitalised attendance kept an absent
// student's grades; null grade maps crashed the nudge. ---
eq(stripAbsentStudentGradesFromReport(
  { studentAttendance: { s1: 'Absent' }, studentDictationGrade: { s1: 9 } } as any,
).studentDictationGrade?.s1, undefined, 'capitalised absent grades stripped');
eq(findStudentsMissingGrades(
  [{ id: 's1', name: 'S' }, { id: 's1', name: 'S' }] as any,
  null as any, null as any, null as any, null as any).length, 1, 'null grade maps: one gap, no crash');

// --- Exemption payments (status paid, paymentType exemption) counted
// as billable report revenue. ---
eq(filterBillableReportPayments([
  { id: 'p1', status: 'paid', paymentType: 'exemption', amountPaid: 0 },
  { id: 'p2', status: 'paid', amountPaid: 400 },
] as any, []).map((p: any) => p.id).join(','), 'p2', 'exemption payment not billable');

// --- Dashboard ranges: a corrupt reference date produced an empty
// range, blanking Weekly/Monthly instead of showing the current one. ---
const today = formatLocalDate();
const week = getWeekDateRangeFridayToThursday('garbage');
ok(week.startDateStr <= today && today <= week.endDateStr, 'invalid week reference falls back to current week');
const month = getMonthDateRange('2026-13-40');
ok(month.startDateStr <= today && today <= month.endDateStr, 'invalid month reference falls back to current month');

console.log(`review23Round13LessonsMoney: ${n} assertions passed`);
