/** Review23 round3 lessons+money (NEW cross-review only; R1/R2 items not repeated).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round3LessonsMoney20261221.test.ts */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { advanceDueDateByFrequency, fmtDate, getBookableSlots, getBookedSlotsForDate, getFreePeriodsForDate, icsDateTimeRange, isValidTimeString, parseHumanNumber, parseTimeForSort } from '../utils/timeUtils';
import { compareLessonsChronologically, isHandledLessonForSlotTimes, isHistoricalOrLockedLesson, isLessonEffectivelyPaidForStudent, normalizeTime, pickAuthoritativeLesson, shouldRetainLessonInActiveWindow } from '../utils/lessonUtils';
import { addMonthsClamped, formatGroupScheduleDisplay, getDayNumber, pickUpcomingGroupLesson, projectStandingGroupSlotsForDate } from '../utils/scheduleUtils';
import { detectCurrentScheduledGroup, filterGroupsByDayAndTime } from '../utils/groupScheduleUtils';
import { getPendingPastLessons } from '../utils/dailyLessonUtils';
import { isDueCycleOverdue, selectUnpaidSingleLessons, summarizeDueCyclesForBanner } from '../utils/moneyUi20261215';
import { advanceCreditCapacity, buildMovedStudentRecord, calculateEstimatedPastDate, calculateMonthlyIncomeForecast, convertPaidOnZeroEntriesToPending, formatDateDisplay, getRealPricePerSession, getStudentCyclePricing, isPaymentRecordDueBy, resolveHistoricalLessonFeeForStudent, sanitizePaymentLessonDates } from '../utils/paymentUtils';
import { calculateAccountPerformance, calculateStudentDueBannerTotals, computeAccountBalance, cumulativeContributionsAsOf, investmentCapitalEventAffectsMintedReturns, investmentPeriodKeyFor, isInvestmentPeriodDue, monthlyCommitmentForInstallment, resolveInstallmentNextDueDateAfterEdit, sortTransactionsByDateDesc, splitPaymentAcrossLessons, sumAccountBalancesByCurrency } from '../services/financeService';
import { computeRecurringCatchUp, isRecurringDue, skippedPeriodsTotal } from '../components/finance/FinanceRecurring';
import { isInstallmentDueOnOrBefore } from '../components/finance/FinanceView';
import { reportCollectedEntries } from '../components/ReportsView';
import { isSweepableStaleAutoLesson } from '../utils/scheduleUtils';

let n = 0; const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };

// --- Corrupt clock times clamp nowhere that blocks/announces. ---
eq(isValidTimeString('25:00'), false, '25:00 invalid');
eq(isValidTimeString('17:99'), false, '17:99 invalid');
eq(isValidTimeString('13:00 PM'), false, '13 PM invalid');
eq(isValidTimeString('5 PM'), true, 'hour-only PM valid');
eq(isValidTimeString('٥:٠٠ م'), true, 'Arabic PM valid');
const L = (o: any = {}) => ({ id: 'l1', date: '2026-12-21', time: '25:00', status: 'scheduled', durationMinutes: 60, ...o });
deep(getBookedSlotsForDate('2026-12-21', [L()] as any, []), [], '25:00 blocks no free slot');
deep(getBookedSlotsForDate('2026-12-21', [L({ time: '17:99' })] as any, []), [], '17:99 blocks no free slot');
eq(getBookedSlotsForDate('2026-12-21', [L({ time: '5 PM' })] as any, [])[0]?.startMin, 1020, '5 PM blocks 17:00');
eq(parseTimeForSort('25:00'), 0, 'corrupt time sorts first, not 23:00');
const grpBad: any = { id: 'g', name: 'G', scheduleDays: ['Monday'], scheduleTime: '25:00' };
eq(filterGroupsByDayAndTime([grpBad], 'monday', 'evening').length, 0, '25:00 group not evening');
eq(detectCurrentScheduledGroup([grpBad], new Date(2026, 11, 21, 23, 30)).group, null, '25:00 group never current');
eq(detectCurrentScheduledGroup([{ ...grpBad, scheduleTime: '17:00', lessonDurationMinutes: 'x' }], new Date(2026, 11, 21, 17, 30)).isExactTime, true, 'NaN duration falls back to 60');
deep(getFreePeriodsForDate('2026-12-21', [], [], { 1: { startTime: '09:00', endTime: '17:99', isOff: false } } as any), [], 'corrupt working hours offer no free window');
deep(getBookableSlots([{ start: '09:00', end: '12:00', startMin: 540, endMin: 720 }], 0), [], 'zero slot duration does not hang');
deep(getBookableSlots([{ start: '09:00', end: '12:00', startMin: 540, endMin: 720 }], NaN), [], 'NaN slot duration does not hang');
eq(getBookableSlots([{ start: '09:00', end: '12:00', startMin: 540, endMin: 720 }], 60).length, 3, 'valid bookable slots unchanged');

// --- Hour-only times normalize like every other stored form. ---
eq(normalizeTime('5 PM'), '17:00', 'normalize 5 PM');
eq(normalizeTime('٥ م'), '17:00', 'normalize Arabic hour-only');
eq(normalizeTime('17'), '17:00', 'normalize bare hour');
eq(normalizeTime('9'), '09:00', 'normalize bare morning hour');
eq(normalizeTime('0:30 PM'), '', '0 PM is not a time');
eq(normalizeTime('0:30 AM'), '00:30', '0 AM is 00:30');
eq(compareLessonsChronologically({ date: '2026-12-21', time: '9', id: 'a' } as any, { date: '2026-12-21', time: '17:00', id: 'b' } as any) < 0, true, '9 sorts before 17:00');
eq(projectStandingGroupSlotsForDate([{ id: 'g1', name: 'A', scheduleDays: ['Monday'], scheduleTime: '5 PM' }] as any, '2026-12-21')[0]?.time, '17:00', 'standing slot 5 PM projects 17:00');
eq(projectStandingGroupSlotsForDate([{ id: 'g1', name: 'A', scheduleDays: ['Monday'], scheduleTime: '17:00' }, { id: 'g1', name: 'A', scheduleDays: ['Monday'], scheduleTime: '17:00' }] as any, '2026-12-21').length, 1, 'duplicate group row projects once');
eq(formatGroupScheduleDisplay({ scheduleDays: ['Monday', 'Monday'], scheduleTime: '5:00 PM' } as any, 'en'), 'Monday @ 17:00', 'display dedupes + normalizes');
eq(getDayNumber('Mon.'), 1, 'dotted Mon');
eq(getDayNumber('Di.'), 2, 'dotted Di');
eq(getDayNumber('يوم الاثنين'), 1, 'Arabic day prefix');

// --- Date normalization leftovers (variant today/base/cutoff/labels). ---
eq(advanceDueDateByFrequency('junk', 'monthly'), '', 'invalid base advances to empty, not NaN');
eq(advanceDueDateByFrequency('31.01.2026', 'monthly', 31), '2026-02-28', 'variant base monthly clamp');
eq(addMonthsClamped('junk', 1), '', 'addMonths invalid empty');
eq(addMonthsClamped('31.01.2026', 1), '2026-02-28', 'addMonths variant base');
eq(fmtDate('21.12.2026', 'en'), '21/12/2026', 'fmtDate DD.MM formats by language');
eq(isHistoricalOrLockedLesson({ status: 'scheduled', date: '2027-01-10', time: '17:00' }, '21.12.2026'), false, 'future lesson not historical under variant today');
eq(isHandledLessonForSlotTimes({ id: 'l_auto_g1_2026-12-21_1600', status: 'cancelled', time: '13:00' }, new Set(['16:00']), 'g1', '21.12.2026'), true, 'handled moved lesson under variant dateStr');
eq(pickUpcomingGroupLesson([
  { id: 'bad', groupId: 'g', status: 'scheduled', date: '2026-12-22', time: '25:00' },
  { id: 'good', groupId: 'g', status: 'scheduled', date: '2026-12-22', time: '09:00' },
  { id: 'junk', groupId: 'g', status: 'scheduled', date: 'junk', time: '08:00' },
] as any, 'g', '2026-12-21')?.id, 'good', 'upcoming pick skips corrupt time/date');
deep(getPendingPastLessons([{ id: 'x', status: 'scheduled', date: '2027-01-10', time: '17:00' }] as any, 'junk'), [], 'pending past under junk today empty');
deep(icsDateTimeRange('junk', '17:00', 60), { startDT: '', endDT: '' }, 'ics invalid date empty, not NaN');
eq(icsDateTimeRange('21.12.2026', '25:00', -30).startDT, '', 'ics corrupt time empty (round5: no invented 17:00)');
eq(icsDateTimeRange('2026-12-21', '17:00', -30).endDT, '20261221T180000', 'ics negative duration defaults 60');

// --- Money label/date extraction + display. ---
eq(formatDateDisplay('21-12-2026'), '21/12/2026', 'formatDateDisplay DD-MM');
eq(formatDateDisplay('2026-12-21T23:30:00.000Z'), '22/12/2026', 'formatDateDisplay zoned Cairo day');
eq(isDueCycleOverdue({ lessonDates: ['01-12-2026'] } as any, '2026-12-21'), true, 'DD-MM label overdue');
eq(isDueCycleOverdue({ lessonDates: ['٠١.١٢.٢٠٢٦'] } as any, '2026-12-21'), true, 'Arabic-digit label overdue');
const student: any = { id: 's1', name: 'S', groupId: 'g1' };
const single: any = { id: 'x1', date: '2026-12-01', time: '10:00', status: 'completed', type: 'online', studentId: 's1', amountDue: 400, amountPaid: 0, paymentStatus: 'pending' };
deep(selectUnpaidSingleLessons({ lessons: [single], payments: [{ id: 'p1', studentId: 's1', status: 'paid', amountPaid: 400, lessonIds: [], lessonDates: ['01-12-2026 (Session 1/1)'] } as any], groups: [], students: [student], todayStr: '2026-12-21' }), [], 'DD-MM paid signature covers single');
eq(selectUnpaidSingleLessons({ lessons: [{ ...single, amountPaid: NaN }], payments: [], groups: [], students: [student], todayStr: '2026-12-21' }).length, 1, 'NaN amountPaid does not hide unpaid single');
deep(sanitizePaymentLessonDates(['07.12.2026 (Session 3/4)'], '2026-12-21', 4, ['Monday']), ['07.12.2026 (Session 3/4)'], 'real DD.MM label not replaced by estimate');
deep(sanitizePaymentLessonDates(['2026-12-07 (Session 3/4)'], '2026-12-21', 4, ['Monday']), ['2026-12-07 (Session 3/4)'], 'real ISO label not replaced by estimate');
eq(calculateEstimatedPastDate('21.12.2025', 3, 4, ['Sunday']), '2025-12-14', 'estimated past from variant base, not today');
eq(calculateEstimatedPastDate('2026-12-21', 3, 4, ['Mo']), '2026-12-14', 'estimated past with short day name');
eq(calculateEstimatedPastDate('2026-12-21', 3, 4, ['الإثنين']), '2026-12-14', 'estimated past with Arabic day name');
eq(calculateMonthlyIncomeForecast([{ status: 'due', amountDue: 400, lessonDates: ['07.11.2026 (Session 4/4)'], studentId: 's1' }] as any, new Date(2026, 11, 21))[0]?.monthKey, '2026-11', 'forecast buckets DD.MM label in its month');
eq(isPaymentRecordDueBy({ status: 'pending', dueDate: '2026-12-28' } as any, '21.12.2026'), false, 'future record not due under variant today');
eq(isPaymentRecordDueBy({ status: 'pending', dueDate: '2026-12-21T23:30:00.000Z' } as any, '2026-12-21'), false, 'zoned dueDate buckets Cairo day');

// --- Paid-on-0 / pricing coherence. ---
eq(isLessonEffectivelyPaidForStudent({ status: 'completed', type: 'online', paymentStatus: 'paid', amountDue: 400, amountPaid: 0 }, 's1'), false, 'groupless paid-on-0 not effectively paid');
eq(isLessonEffectivelyPaidForStudent({ status: 'completed', type: 'online', groupId: 'g1', paymentStatus: 'paid', amountDue: 400, amountPaid: 0 }, 's1'), true, 'group paid stamp still settled');
eq(isLessonEffectivelyPaidForStudent({ status: 'completed', type: 'online', paymentStatus: 'paid', amountDue: 400, amountPaid: 400 }, 's1'), true, 'groupless paid with money settled');
eq(shouldRetainLessonInActiveWindow({ id: 'x', date: '2026-09-01', status: 'completed', paymentStatus: 'paid', amountDue: 400, amountPaid: 0, studentId: 's1' } as any, '2026-10-22', '2025-12-21', [{ id: 's1', name: 'S', pricePerLesson: 400 }] as any, []), true, 'paid-on-0 old lesson retained in RAM window');
const stu8: any = { id: 's1', name: 'S', groupId: 'g1', bundleSize: 8 };
const grp4: any = { id: 'g1', name: 'G', sessionCount: 4, monthlyPackagePrice: 800, paymentCycle: 'monthly' };
eq(getRealPricePerSession(stu8, grp4), getStudentCyclePricing(stu8, grp4).pricePerSession, 'real per-session price matches pricing (8-bundle)');
eq(getRealPricePerSession(stu8, grp4), 100, '8-bundle slice is 100');
eq(resolveHistoricalLessonFeeForStudent({ id: 'l', date: '2026-12-01', amountDue: 200, amountPaid: 200 } as any, { id: 's1', name: 'S' } as any, undefined).fee, 200, 'paid 200 fee is real, not invented');
const converted = convertPaidOnZeroEntriesToPending({ s1: { paymentStatus: 'paid', status: 'paid', amountPaid: 0, amountDue: 0 } }, false);
eq(converted.map?.s1.paymentStatus, 'pending', 'convert flips paymentStatus');
eq(converted.map?.s1.status, 'pending', 'convert flips status too');
eq(buildMovedStudentRecord({ id: 's1', name: 'S', groupId: 'g1', groupHistory: [{ groupId: 'g1', joinedDate: '2026-09-01' }] } as any, { id: 'g1', name: 'Old' } as any, { id: 'g2', name: 'New' } as any, '2026-12-21').groupHistory?.[0]?.joinedDate, '2026-09-01', 'move preserves recorded join date');
eq(advanceCreditCapacity({ bundleSize: 4.9 } as any), 4, 'fractional bundle floors');
eq(advanceCreditCapacity({ bundleSize: Infinity } as any, { amountDue: 800, cycleLength: 4 }), 0, 'Infinity bundle/cash heals nothing');

// --- Finance service date/amount guards. ---
eq(parseHumanNumber('.5'), 0.5, 'leading decimal .5');
eq(parseHumanNumber(',5'), 0.5, 'leading decimal ,5');
eq(Number.isNaN(parseHumanNumber('1e999')), true, 'overflow human number NaN');
eq(Number.isNaN(parseHumanNumber(Infinity)), true, 'Infinity human number NaN');
eq(cumulativeContributionsAsOf([{ date: '05.01.2027', amount: 500 }], '2026-12-21'), 0, 'future variant contribution not counted early');
eq(cumulativeContributionsAsOf([{ date: '01.12.2026', amount: 500 }], '21.12.2026'), 500, 'variant contribution/as-of counted');
eq(isInvestmentPeriodDue('2026-12-28', '21.12.2026'), false, 'investment period not due under variant today');
eq(investmentPeriodKeyFor('a', 'return', '21.12.2026'), 'a:return:2026-12-21', 'period key normalized');
eq(investmentCapitalEventAffectsMintedReturns({ type: 'investment', lastCompoundedDate: '2026-12-21' }, '01.12.2026'), true, 'backdated variant event warns');
deep(sortTransactionsByDateDesc([{ date: '01.12.2026' }, { date: '2026-11-15' }] as any).map((t: any) => t.date), ['01.12.2026', '2026-11-15'], 'tx sort variant date newest first');
eq(computeAccountBalance({ id: 'a', type: 'cash', initialBalance: Infinity } as any, [{ accountId: 'a', type: 'income', amount: Infinity, date: '2026-12-21' } as any]), 0, 'Infinity balance/amount guarded');
eq(monthlyCommitmentForInstallment('monthly', Infinity), 0, 'Infinity installment commitment 0');
deep(sumAccountBalancesByCurrency([{ id: 'a', currency: ' egp ', currentBalance: 100 }, { id: 'b', currency: 'EGP', currentBalance: Infinity }] as any, (a: any) => a.currentBalance), [{ currency: 'EGP', total: 100 }], 'currency trim + Infinity guarded');
eq(resolveInstallmentNextDueDateAfterEdit({ firstDueDate: '31.01.2026', frequency: 'monthly', nextDueDate: '', paidInstallments: 2, status: 'active' } as any, '31.03.2026', 'monthly'), '2026-05-31', 'installment edit variant first date keeps anchor');
eq(resolveInstallmentNextDueDateAfterEdit({ firstDueDate: '2026-01-31', frequency: 'monthly', nextDueDate: '', paidInstallments: 1e9, status: 'active' } as any, '2026-02-28', 'monthly').length, 10, 'corrupt paid count capped, returns a date');
deep(splitPaymentAcrossLessons(Infinity, 4), [0, 0, 0, 0], 'Infinity split shares zero');
eq(splitPaymentAcrossLessons(100, 1e9).length, 10000, 'huge split count capped');
eq(summarizeDueCyclesForBanner([{ studentId: 's1', amountDue: Infinity, lessonIds: [] }] as any).total, 0, 'banner Infinity cycle total 0');
eq(calculateStudentDueBannerTotals([{ id: 'c1', studentId: 's1', amountDue: Infinity, lessonIds: [] }], []).totalAmountDueFromStudents, 0, 'due banner Infinity total 0');
const todayIso = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const [ty, tm, td] = todayIso.split('-');
eq(calculateAccountPerformance('acc', [{ accountId: 'acc', type: 'income', amount: 100, date: `${td}.${tm}.${ty}` }] as any).todayChange, 100, 'account performance variant tx date counts today');

// --- Recurring bills variant dates. ---
eq(isRecurringDue({ isActive: true, nextDueDate: '28.11.2026' } as any, '2026-12-21'), true, 'overdue variant bill due');
eq(isRecurringDue({ isActive: true, nextDueDate: '05.01.2027' } as any, '2026-12-21'), false, 'future variant bill not due');
eq(skippedPeriodsTotal({ skippedPeriods: [{ dueDate: '2026-11-01', amount: -500 }, { dueDate: '2026-12-01', amount: 300 }] } as any), 300, 'skipped total ignores negative corrupt amount');
eq(computeRecurringCatchUp('28.11.2026', '2026-12-21', 'monthly', 300).lastDueDate, '2026-11-28', 'catch-up variant base');
eq(computeRecurringCatchUp('2020-01-01', '2026-01-01', 'daily', 10).nextDueDate, '2026-01-02', 'daily catch-up across DST stops after today, not on it');

// --- Component-local date helpers (source parity; components need hooks to import). ---
const fsp = readFileSync(new URL('../components/finance/FinanceStudentPayments.tsx', import.meta.url), 'utf8');
eq(fsp.includes('const iso = normalizeDateToISO(String(dateStr));'), true, 'FinanceStudentPayments formatDateDisplay normalizes');
eq(fsp.includes('if (extractLessonLabelIsoDate(dateStr))'), true, 'FinanceStudentPayments chip keeps real variant label'); // round4 shared extractor
const rv = readFileSync(new URL('../components/ReportsView.tsx', import.meta.url), 'utf8');
eq(rv.includes('const iso = normalizeDateToISO(String(dateStr));'), true, 'ReportsView formatDateDisplay normalizes');
const em = readFileSync(new URL('../components/ExportMonthlyCalendarModal.tsx', import.meta.url), 'utf8');
eq(em.includes("if (!normalizeDateToISO(l.date || '')) return;"), true, 'monthly ICS export skips dateless lesson');

eq(isInstallmentDueOnOrBefore('2026-12-21T23:30:00.000Z', '2026-12-21'), false, 'zoned installment due Cairo tomorrow, not today');
eq(isInstallmentDueOnOrBefore('21.12.2026', '2026-12-21'), true, 'variant installment due today');
deep(reportCollectedEntries({ status: 'paid', amountDue: 400, amountPaid: 400, paidDate: '07.12.2026' } as any), [{ date: '2026-12-07', amount: 400 }], 'variant paidDate buckets its week');
eq(isSweepableStaleAutoLesson({ id: 'l_auto_g1_2027-01-10_1700', groupId: 'g1', status: 'scheduled', isAutoGenerated: true, date: '2027-01-10', time: '17:00', updatedAt: 1 }, { id: 'g1', scheduleDays: ['Monday'], scheduleTime: '09:00', updatedAt: 9999999999999 }, ''), false, 'empty today never sweeps a future lesson');

// Duplicate-lesson merge: exempted / recorded due / report entries survive.
const survBase: any = { id: 'l1', status: 'completed', date: '2026-12-21', time: '17:00', paymentStatus: 'pending', amountDue: 0, amountPaid: 0, updatedAt: 100, report: { studentPayments: { s1: { paymentStatus: 'pending', amountDue: 0, amountPaid: 0 } } }, studentPayments: { s1: { paymentStatus: 'pending', amountDue: 0, amountPaid: 0 } } };
const dupeExempt: any = { id: 'l1', status: 'completed', date: '2026-12-21', time: '17:00', paymentStatus: 'exempted', amountDue: 400, amountPaid: 0, updatedAt: 100, report: { studentPayments: { s1: { paymentStatus: 'exempted', amountDue: 400, amountPaid: 0 }, s2: { paymentStatus: 'paid', amountDue: 400, amountPaid: 400 } } }, studentPayments: { s1: { paymentStatus: 'exempted', amountDue: 400, amountPaid: 0 } } };
const merged = pickAuthoritativeLesson(survBase, dupeExempt).survivor;
eq(merged.studentPayments.s1.paymentStatus, 'exempted', 'merge keeps exempted entry over stale pending');
eq(merged.studentPayments.s1.amountDue, 400, 'merge keeps recorded entry due over 0 sentinel');
eq(merged.amountDue, 400, 'merge keeps recorded lesson due over 0 sentinel');
eq(merged.report.studentPayments.s2.paymentStatus, 'paid', 'merge keeps duplicate report-only paid entry');
eq(merged.report.studentPayments.s1.paymentStatus, 'exempted', 'merge keeps report exempted entry');

console.log(`review23Round3LessonsMoney: ${n} checks passed`);
