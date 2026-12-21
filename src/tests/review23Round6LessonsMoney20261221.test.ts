/** Review23 round6 lessons+money (NEW cross-review only; R1-R5 not repeated).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round6LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { parseAmountText, isKnownInstaPaySender, parseInstaPaySmsBody } from '../utils/instapaySmsParser';
import { parseVodafoneCashSms } from '../utils/vodafoneCashSmsParser';
import { findCycleCoverage, splitAmountAcrossCycles, cycleHasLessonOnDay, suggestTransferAccountId, remainingTransferAllocations, purgeOldDetected } from '../services/autoPaymentDetectionService';
import { computeAccountBalance, reconcilePaymentHistoryEntries, appendPaymentHistory } from '../services/financeService';
import { selectUnpaidSingleLessons } from '../utils/moneyUi20261215';
import { checkOverlap, calculateOverallAttendance } from '../utils/lessonUtils';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
import { getStudentsForGroup, filterGroupsByDayAndTime, getDayKeyFromDate } from '../utils/groupScheduleUtils';

let n = 0; const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };

// --- Amount text: EU decimal comma, malformed groups never guessed. ---
eq(parseAmountText('1.200,50'), 1200.5, 'EU 1.200,50 not 1.2');
eq(parseAmountText('1,200.00'), 1200, 'US unchanged');
eq(parseAmountText('12,34,56'), null, 'malformed comma groups null, not 123456');
eq(parseAmountText('1,200,000'), 1200_000, 'thousands groups unchanged');
eq(parseAmountText('1.2.3'), null, 'multi-dot null');

// --- Sender whitelist: substring spoof rejected, real variants kept. ---
eq(isKnownInstaPaySender('NotInstaPayPromo'), false, 'substring spoof rejected');
eq(isKnownInstaPaySender('InstaPay'), true, 'exact kept');
eq(isKnownInstaPaySender('insta-pay'), true, 'separator variant kept');
eq(isKnownInstaPaySender('IPay'), true, 'ipay kept');

// --- Corrupt receive time never stamps NaN paidDate. ---
const ip = parseInstaPaySmsBody('يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ 100.00 جم إلى حسابك المنتهي بـ ********7788 من أحمد محمد برقم مرجعي ab12cd34', NaN);
eq(ip.ok && /^\d{4}-\d{2}-\d{2}T/.test(ip.transfer.transferDateIso), true, 'instapay NaN receive -> real date');
const vfBody = 'تم استلام مبلغ 400 جنيه من رقم 01012345678 المسجل بإسم أحمد محمد على رقم محفظتك 01098765432 رقم العملية: 123456';
const vf = parseVodafoneCashSms('VodafoneCash', vfBody, Infinity);
eq(vf.ok && /^\d{4}-\d{2}-\d{2}T/.test(vf.transfer.transferDateIso), true, 'vodafone Infinity receive -> real date');

// --- Coverage/split: Infinity never becomes money. ---
eq(findCycleCoverage(Infinity, [{ id: 'c1', studentId: 's1', amountDue: 400 }] as any).kind, 'none', 'Infinity amount no coverage');
eq(findCycleCoverage(400, [{ id: 'c1', studentId: 's1', amountDue: Infinity }] as any).kind, 'none', 'Infinity due excluded');
eq(splitAmountAcrossCycles(Infinity, [{ id: 'c1', amountDue: 400 }] as any).length, 0, 'Infinity split empty');
eq(splitAmountAcrossCycles(500, [null, { id: 'c1', amountDue: 400 }] as any)[0]?.amountPaid, 500, 'null cycle skipped, overpay rides last');
eq(splitAmountAcrossCycles(500, [{ id: 'c1', amountDue: Infinity }] as any).length, 0, 'Infinity due not split');

// --- Day filter: variant labels and variant day argument match. ---
eq(cycleHasLessonOnDay({ lessonDates: ['21.12.2026 (Session 1/4)'] } as any, '2026-12-21'), true, 'DD.MM label matches');
eq(cycleHasLessonOnDay({ lessonDates: ['21-12-2026'] } as any, '2026-12-21'), true, 'DD-MM label matches');
eq(cycleHasLessonOnDay({ lessonDates: ['٢١/١٢/٢٠٢٦'] } as any, '2026-12-21'), true, 'Arabic-digit label matches');
eq(cycleHasLessonOnDay({ lessonDates: ['2026-12-21'] } as any, '21.12.2026'), true, 'variant day arg matches');
eq(cycleHasLessonOnDay({ lessonDates: ['2026-12-20'] } as any, '2026-12-21'), false, 'other day still no');

// --- Account suggestion: stored variants resolve. ---
eq(suggestTransferAccountId({ source: 'instapay', accountLast4: '7788' } as any,
  [{ id: 'a1', type: 'Bank', accountNumber: '١٢٣٤٧٧٨٨', currency: ' egp ' }] as any), 'a1', 'Arabic digits + currency/type variants');
eq(suggestTransferAccountId({ source: 'vodafonecash' } as any,
  [{ id: 'w1', type: ' Wallet ' }] as any), 'w1', 'wallet type variant');

// --- Remainder: corrupt recorded amounts cannot inflate past transfer. ---
eq(remainingTransferAllocations({ amount: 1000, recordedAllocations: [{ cycleId: 'c0', studentId: 's1', amount: -500 }] } as any, [{ id: 'c1' }] as any).amountLeft, 1000, 'negative recorded capped at transfer');
eq(remainingTransferAllocations({ amount: Infinity, recordedAllocations: [] } as any, [{ id: 'c1' }] as any).amountLeft, 0, 'Infinity transfer left 0');
eq(remainingTransferAllocations({ amount: 1000, recordedAllocations: [{ cycleId: 'c0', studentId: 's1', amount: 400 }] } as any, [{ id: 'c1' }] as any).amountLeft, 600, 'normal remainder unchanged');

// --- Purge: NaN now keeps pending, null rows safe. ---
eq(purgeOldDetected([{ id: 'x', detectedAtMs: Date.now() }, null] as any, NaN).kept.length, 1, 'NaN now does not purge all');

// --- Ledger: duplicate tx rows count once. ---
const tx = { id: 't1', accountId: 'a1', type: 'income', amount: 500, date: '2026-12-21' };
eq(computeAccountBalance({ id: 'a1', initialBalance: 0 } as any, [tx, { ...tx }] as any), 500, 'duplicate tx id once in balance');
eq(computeAccountBalance({ id: 'a1', initialBalance: 0 } as any, [tx, { ...tx, id: 't2' }] as any), 1000, 'distinct tx both count');

// --- History: Infinity never persisted. ---
eq(reconcilePaymentHistoryEntries([], Infinity, '2026-12-21').length, 0, 'Infinity total empty history');
eq(appendPaymentHistory({ paymentHistory: [] } as any, 0, Infinity, '2026-12-21').length, 0, 'Infinity delta no entry');
eq(appendPaymentHistory({ paymentHistory: [] } as any, 0, 400, '2026-12-21')[0]?.amount, 400, 'normal delta unchanged');

// --- Unpaid singles: duplicate payment signature / string amountDue. ---
const lesson = (o: any = {}) => ({ id: 'l1', studentId: 's1', studentName: 'A', date: '2026-12-20', time: '17:00', status: 'completed', amountDue: 400, paymentStatus: 'pending', ...o });
const pay = (o: any = {}) => ({ id: 'p1', studentId: 's1', status: 'paid', amountPaid: 400, lessonDates: ['20/12/2026'], ...o });
eq(selectUnpaidSingleLessons({ lessons: [lesson(), lesson({ id: 'l2', time: '19:00' })], payments: [pay(), pay()], groups: [], students: [{ id: 's1', name: 'A' }], todayStr: '2026-12-21' } as any).length, 1, 'duplicate payment covers one lesson only');
eq(selectUnpaidSingleLessons({ lessons: [lesson({ amountDue: '400' })], payments: [], groups: [], students: [{ id: 's1', name: 'A' }], todayStr: '2026-12-21' } as any).length, 1, 'string amountDue listed');

// --- Lessons: id-less overlap, archived/duplicate attendance, quick collapse. ---
eq(checkOverlap({ date: '2026-12-21', time: '17:00', status: 'scheduled', groupId: 'g1' }, { date: '2026-12-21', time: '17:30', status: 'scheduled', groupId: 'g2' }), true, 'id-less distinct lessons conflict');
eq(checkOverlap({ id: 'x', date: '2026-12-21', time: '17:00', status: 'scheduled', groupId: 'g1' }, { id: 'x', date: '2026-12-21', time: '17:00', status: 'scheduled', groupId: 'g1' }), false, 'same id still exempt');
eq(calculateOverallAttendance([{ id: 'l1', studentId: 's1', status: 'completed', report: { studentAttendance: { s1: 'present' } } }], [{ id: 's1', status: 'archived' }]).presentCount, 0, 'archived 1:1 not counted');
eq(calculateOverallAttendance([{ id: 'l1', groupId: 'g1', status: 'completed', report: { studentAttendance: { s1: 'present' } } }], [{ id: 's1', groupId: 'g1' }, { id: 's1', groupId: 'g1' }]).presentCount, 1, 'duplicate student row once');
eq(getLessonsForDate('2026-12-21', [lesson({ id: undefined, status: 'scheduled', date: '2026-12-21' }), lesson({ id: undefined, status: 'scheduled', date: '2026-12-21', time: '19:00' })] as any, []).length, 2, 'id-less quick lessons both show');

// --- Group schedule helpers: null/dup/invalid safe. ---
eq(getStudentsForGroup([{ id: 's1', groupId: 'g1' }, { id: 's1', groupId: 'g1' }, null] as any, 'g1').length, 1, 'students deduped, null safe');
eq(filterGroupsByDayAndTime([null] as any).length, 0, 'null group filtered, no crash');
eq(typeof getDayKeyFromDate(new Date('junk')), 'string', 'invalid date day key falls back');

console.log(`review23Round6LessonsMoney: ${n} assertions passed`);
