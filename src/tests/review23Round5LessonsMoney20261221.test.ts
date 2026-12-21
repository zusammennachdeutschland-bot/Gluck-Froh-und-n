/** Review23 round5 lessons+money (NEW cross-review only; R1-R4 not repeated).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round5LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clipFreePeriodsFrom, formatLocalDate, formatTimeDisplay, getBookedSlotsForDate, getCairoDateStr, getFreePeriodsForDate, getNearestHourTime, icsDateTimeRange } from '../utils/timeUtils';
import { formatArabicDateDisplay, formatArabicDayMonth, formatArabicTimeDisplay, buildMorningReminderMessage } from '../utils/whatsappQueueUtils';
import { buildPaymentMethodLines } from '../utils/paymentMethodsUtils';
import { computeStudentPaymentGains } from '../services/financeService';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';
import { financeNotificationExistsForPeriod } from '../components/finance/FinanceView';
import { selectWidgetScheduleLessons } from '../services/widgetService';

let n = 0; const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };

// --- Corrupt time displays as no time, never an invented clock time. ---
eq(formatTimeDisplay('25:00', 'en'), '', '25:00 displays blank, not 11 PM');
eq(formatTimeDisplay('abc', 'en'), '', 'junk displays blank, not midnight');
eq(formatTimeDisplay('17:99', 'ar'), '', '17:99 displays blank');
eq(formatTimeDisplay('5 PM', 'en'), '5:00 PM', 'valid 12h unchanged');
eq(formatTimeDisplay('١٧:٠٠', 'en'), '5:00 PM', 'valid Arabic digits unchanged');
eq(formatArabicTimeDisplay('٢٥:٠٠ م'), '', 'corrupt Arabic PM not printed to parents');
eq(formatArabicTimeDisplay('٥:٠٠ م'), '٥:٠٠ م', 'valid Arabic PM passthrough');
eq(formatArabicTimeDisplay('25:00'), '', 'corrupt 24h blank in Arabic display');

// --- ICS: corrupt/missing time exports nothing, not invented 17:00. ---
deep(icsDateTimeRange('2026-12-21', '25:00', 60), { startDT: '', endDT: '' }, 'ICS corrupt time empty');
deep(icsDateTimeRange('2026-12-21', undefined, 60), { startDT: '', endDT: '' }, 'ICS missing time empty');
eq(icsDateTimeRange('2026-12-21', '5 PM', 60).startDT, '20261221T170000', 'ICS valid 5 PM unchanged');
const sched = readFileSync(new URL('../components/ScheduleView.tsx', import.meta.url), 'utf8');
eq(sched.includes('if (!startDT || !endDT) return null;'), true, 'ScheduleView skips empty ICS');
const exp = readFileSync(new URL('../components/ExportMonthlyCalendarModal.tsx', import.meta.url), 'utf8');
eq(exp.includes('if (!startDT || !endDT) return;'), true, 'monthly export skips empty ICS');

// --- Booked slots: corrupt duration blocks the standard hour (overlap rule). ---
const L = (o: any = {}) => ({ id: 'a', date: '2026-12-21', time: '17:00', status: 'scheduled', durationMinutes: 60, ...o });
eq(getBookedSlotsForDate('2026-12-21', [L({ durationMinutes: Infinity })] as any, [])[0]?.endMin, 1080, 'Infinity duration blocks 17-18, not nothing');
eq(getBookedSlotsForDate('2026-12-21', [L({ durationMinutes: -30 })] as any, [])[0]?.endMin, 1080, 'negative duration blocks standard hour');
eq(getBookedSlotsForDate('2026-12-21', [L({ durationMinutes: 100000 })] as any, [])[0]?.endMin, 1740, 'huge duration capped 720 (17:00+12h)');
eq(getBookedSlotsForDate('2026-12-21', [L({ time: '5 PM' })] as any, [])[0]?.start, '17:00', 'booked start label normalized');
eq(getFreePeriodsForDate('2026-12-21', [L({ durationMinutes: Infinity })] as any, [], { 1: { startTime: '09:00', endTime: '21:00', isOff: false } } as any).length, 2, 'Infinity-duration lesson still splits free time');

// --- clipFreePeriodsFrom: non-finite fromMin is truly unclipped. ---
deep(clipFreePeriodsFrom([{ start: '09:00', end: '12:00', startMin: 540, endMin: 720 }], NaN),
  [{ start: '09:00', end: '12:00', startMin: 540, endMin: 720 }], 'clip NaN unclipped, not startMin NaN');
deep(clipFreePeriodsFrom([{ start: '09:00', end: '12:00', startMin: 540, endMin: 720 }], Infinity),
  [{ start: '09:00', end: '12:00', startMin: 540, endMin: 720 }], 'clip Infinity unclipped');
eq(clipFreePeriodsFrom([{ start: '09:00', end: '12:00', startMin: 540, endMin: 720 }], 600)[0]?.startMin, 600, 'clip finite unchanged');

// --- Invalid Date never stamps NaN. ---
eq(formatLocalDate(new Date('junk')), '', 'invalid date formats empty');
eq(/^\d{2}:00$/.test(getNearestHourTime(new Date('junk'))), true, 'nearest hour invalid falls back to now');
eq(getCairoDateStr(new Date('2026-12-21T23:30:00Z')), '2026-12-22', 'Cairo day rolls at Cairo midnight');

// --- Arabic parent date display: variant stored dates. ---
eq(formatArabicDateDisplay('21-12-2026'), '21/12/2026', 'DD-MM-YYYY not printed YYYY/MM/DD');
eq(formatArabicDateDisplay('21.12.2026'), '21/12/2026', 'DD.MM.YYYY normalized');
eq(formatArabicDateDisplay('٢١.١٢.٢٠٢٦'), '21/12/2026', 'Arabic-digit date normalized');
eq(formatArabicDateDisplay('2026-12-21'), '21/12/2026', 'ISO unchanged');
eq(formatArabicDayMonth('21-12-2026'), 'الإثنين 21 ديسمبر', 'day-month not "2026 ديسمبر"');
eq(formatArabicDayMonth('21.12.2026'), 'الإثنين 21 ديسمبر', 'variant day-month complete');

// --- Morning day-word: variant date + Cairo today. ---
const cairoToday = getCairoDateStr();
const [cy, cm, cd] = cairoToday.split('-');
const variantToday = `${cd}.${cm}.${cy}`;
const stu: any = { id: 's1', name: 'S', parentName: 'P' };
const msg = buildMorningReminderMessage(
  [{ student: stu, lesson: { id: 'l1', date: variantToday, time: '17:00', status: 'scheduled', groupId: 'g1' } as any }],
  {} as any);
eq(msg.includes('النهاردة'), true, 'variant-dated today lesson says النهاردة');

// --- Payment methods: placeholder punctuation never a destination. ---
deep(buildPaymentMethodLines({ instaPayId: 'غير محدد.', phone: '+201012345678' } as any, 'ar'),
  ['📱 رقم الهاتف: +201012345678'], 'placeholder. dropped, phone fallback restored');
deep(buildPaymentMethodLines({ instaPayId: 'غير محدد', phone: '+201012345678' } as any, 'ar'),
  ['📱 رقم الهاتف: +201012345678'], 'bare placeholder still dropped');

// --- Gains: duplicate payment rows count once. ---
const pay = { id: 'p1', status: 'paid', amountPaid: 400, paidDate: '2026-12-21' } as any;
eq(computeStudentPaymentGains([pay, { ...pay }], '2026-12-21').dailyTotal, 400, 'duplicate row not double-counted');
eq(computeStudentPaymentGains([pay, { ...pay, id: 'p2' }], '2026-12-21').dailyTotal, 800, 'distinct rows both count');

// --- Recurring catch-up: junk base never persists. ---
deep(computeRecurringCatchUp('junk', '2026-12-21', 'monthly', 1000),
  { nextDueDate: '', lastDueDate: '', skippedPeriods: [] }, 'junk base becomes no-date');
eq(computeRecurringCatchUp('01.10.2026', 'junk', 'monthly', 1000).nextDueDate, '2026-10-01', 'junk today keeps normalized base');
const fr = readFileSync(new URL('../components/finance/FinanceRecurring.tsx', import.meta.url), 'utf8');
eq(fr.includes('if (!(amount > 0) || !Number.isFinite(amount)) return;'), true, 'skipped-period pay refuses Infinity');

// --- Finance notification dedupe: variant stored dueDate matches. ---
eq(financeNotificationExistsForPeriod([{ relatedId: 'b1', dueDate: '01.12.2026' }], 'b1', '2026-12-01'), true, 'variant stored period dedupes');
eq(financeNotificationExistsForPeriod([{ relatedId: 'b1', dueDate: '2026-12-01' }], 'b1', '01.12.2026'), true, 'variant period arg dedupes');
eq(financeNotificationExistsForPeriod([{ relatedId: 'b1', dueDate: '2026-11-01' }], 'b1', '2026-12-01'), false, 'different period still notifies');

// --- Widget schedule window: variant dates in, chronological. ---
const wl = (id: string, date: string, time = '17:00') => ({ id, date, time, status: 'scheduled' }) as any;
deep(selectWidgetScheduleLessons([wl('b', '22.12.2026'), wl('a', '2026-12-21'), wl('c', 'junk')], '2026-12-21', '2026-12-28', '2026-12-21').map((l: any) => l.id),
  ['a', 'b'], 'variant date in window, junk out, chronological');
const ws = readFileSync(new URL('../services/widgetService.ts', import.meta.url), 'utf8');
eq(ws.includes('computeStudentPaymentGains(payments || [], formatLocalDate()).dailyTotal'), true, 'widget today revenue delegates to gains');
eq(ws.includes('computeStudentPaymentGains(payments || [], thuStr).weeklyTotal'), true, 'widget Fri-Thu revenue delegates to gains');
eq(ws.includes('computeStudentPaymentGains(payments || [], formatLocalDate()).monthlyTotal'), true, 'widget month revenue delegates to gains');

console.log(`review23Round5LessonsMoney: ${n} checks passed`);
