import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHumanNumber, advanceDueDateByFrequency } from '../utils/timeUtils';
import { getGroupScheduleSlots, formatGroupScheduleDisplay } from '../utils/scheduleUtils';
import { filterGroupsByDayAndTime } from '../utils/groupScheduleUtils';
import { calculateDuePaymentCycles } from '../utils/paymentUtils';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';
import { toEnglishGroupName } from '../utils/nameUtils';
import {
  calculateDelayMinutes, calculateLostMinutes, calculateTeacherDisciplineScore,
} from '../utils/staffAttendanceUtils';

// Round2-B 2026-12-21 — cross-review of teams 09-15 areas: new
// problems + named partials (Team12 P3/P4, Team15 reminder, Team14
// finance ingress). Probe-verified before fixing.
let checks = 0;
const eq = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); checks++; };
const ok = (v: any, m: string) => { assert.ok(v, m); checks++; };

// 1. Space-thousands amounts keep their value (was: '1 500' -> 1).
eq(parseHumanNumber('1 500'), 1500, 'space thousands');
eq(parseHumanNumber('12 000'), 12000, 'space thousands 12k');
eq(parseHumanNumber('1 200 000'), 1200000, 'space thousands millions');
eq(parseHumanNumber('1 500,50'), 1500.5, 'space thousands + decimal comma');
eq(parseHumanNumber('1 500.50'), 1500.5, 'space thousands + decimal dot');
eq(parseHumanNumber('500'), 500, 'plain unchanged');
eq(parseHumanNumber('1,500'), 1500, 'comma thousands unchanged');

// 2. Unknown frequency advances monthly, never same-date/daily.
// R40 stale-pin fix: biweekly/quarterly are KNOWN frequencies since
// R39 (+14d / +3mo) — the R2 pins read them as unknown-monthly.
eq(advanceDueDateByFrequency('2026-01-15', 'biweekly'), '2026-01-29', 'biweekly +14d (R39)');
eq(advanceDueDateByFrequency('2026-01-15', 'junk'), '2026-02-15', 'unknown freq monthly');
eq(advanceDueDateByFrequency('2026-01-31', 'junk', 31), '2026-02-28', 'unknown freq clamp');
eq(advanceDueDateByFrequency('2026-01-15', 'weekly'), '2026-01-22', 'weekly unchanged');
{
  const r = computeRecurringCatchUp('2026-12-01', '2026-12-21', 'quarterly' as any, 100);
  eq(r.skippedPeriods, [], 'quarterly mints no daily skipped debt');
  eq(r.nextDueDate, '2027-03-01', 'quarterly catch-up +3mo (R39)');
  const bad = computeRecurringCatchUp('2026-10-01', '2026-12-21', 'monthly', NaN);
  ok(bad.skippedPeriods.every(s => s.amount === 0), 'NaN skipped amount sanitized');
  const neg = computeRecurringCatchUp('2026-10-01', '2026-12-21', 'monthly', -100);
  ok(neg.skippedPeriods.every(s => s.amount === 0), 'negative skipped amount sanitized');
}

// 3. Unknown-day slots do not survive or block the fallback.
eq(getGroupScheduleSlots({ schedules: [{ day: 'Funday', time: '17:00' }], scheduleDays: ['Mo'], scheduleTime: '18:00' } as any),
  [{ day: 'Mo', time: '18:00' }], 'unknown day falls back to scheduleDays');
eq(getGroupScheduleSlots({ schedules: [{ day: 7, time: '17:00' }, { day: 2.5, time: '17:00' }, { day: 'Di', time: '17:00' }] } as any),
  [{ day: 'Di', time: '17:00' }], 'numeric unknown days dropped');
eq(getGroupScheduleSlots({ scheduleDays: ['Funday', 'Mo'], scheduleTime: '17:00' } as any),
  [{ day: 'Mo', time: '17:00' }], 'unknown scheduleDays dropped');
// Corrupt slot time falls back to a valid group time; display never raw.
eq(getGroupScheduleSlots({ schedules: [{ day: 'Mo', time: 'abc' }], scheduleTime: '17:00' } as any),
  [{ day: 'Mo', time: '17:00' }], 'corrupt slot time -> group time');
eq(formatGroupScheduleDisplay({ schedules: [{ day: 'Mo', time: 'abc' }] } as any, 'en'),
  'No schedule set', 'corrupt-only schedule displays as unset');
eq(formatGroupScheduleDisplay({ schedules: [{ day: 'Funday', time: '25:00' }] } as any, 'en'),
  'No schedule set', 'unknown day + corrupt time displays as unset');
eq(formatGroupScheduleDisplay({ schedules: [{ day: 'Mo', time: '17:00' }] } as any, 'en'),
  'Monday @ 17:00', 'valid display unchanged');
// Canonical mirror: unknown first entry must not shift the survivor.
eq(filterGroupsByDayAndTime([
  { id: 'g1', name: 'G', schedules: [{ day: 'Funday', time: '09:00' }, { day: 'Mo', time: '18:00' }] } as any,
], 'monday', 'evening').length, 1, 'surviving slot keeps its own evening time');

// 4. calculateDuePaymentCycles survives null entries / collections.
{
  const stu: any = { id: 's1', name: 'A', groupId: 'g1' };
  const grp: any = { id: 'g1', name: 'G', pricePerSession: 150, sessionCount: 4 };
  const les = [1, 2, 3, 4].map(i => ({
    id: 'l' + i, groupId: 'g1', date: '2026-12-0' + i, time: '17:00',
    status: 'completed', sessionNumber: i, totalSessionsInPackage: 4,
  }));
  const due = calculateDuePaymentCycles(
    [stu, null] as any, [grp, null] as any, [...les, null] as any, [null] as any);
  eq(due.map((c: any) => c.amountDue), [600], 'null entries ignored, cycle intact');
  eq(calculateDuePaymentCycles(null as any, null as any, null as any, null as any),
    [], 'null collections -> no cycles, no crash');
}

// 5. Weekday/stage group-name words convert instead of transliterating.
eq(toEnglishGroupName('حصة السبت'), 'Lesson Saturday', 'weekday converts');
eq(toEnglishGroupName('مجموعة الجمعة'), 'Group Friday', 'friday converts');
eq(toEnglishGroupName('الصف الثالث الإعدادي'), 'Grade 3 Prep', 'stage converts');
eq(toEnglishGroupName('أولى ثانوي'), '1 Secondary', 'feminine ordinal + stage');

// 6. Team12 partial: staff clock AM/PM + fractional, variant dates.
eq(calculateDelayMinutes('8:00', '8:30 AM'), 30, 'AM delay');
eq(calculateDelayMinutes('8:00', '12:30 PM'), 270, 'PM delay not 0');
eq(calculateDelayMinutes('8.5:30', '9:00'), 0, 'fractional clock rejected');
eq(calculateLostMinutes('2:00 PM', '1:30 PM'), 30, 'PM lost minutes');
eq(calculateLostMinutes('14:00', '13:30'), 30, '24h lost unchanged');
{
  // Variant-date absence in range counts; junk date does not.
  const rec = (date: string): any => ({
    id: 'r' + date, teacherId: 't1', date, type: 'absence',
    absenceStatus: 'unexcused', absenceScope: 'full_day',
  });
  const past = new Date(Date.now() - 86400000);
  const iso = `${past.getFullYear()}-${String(past.getMonth() + 1).padStart(2, '0')}-${String(past.getDate()).padStart(2, '0')}`;
  const variant = `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
  eq(calculateTeacherDisciplineScore([rec(variant)]), 85, 'variant-date absence counts');
  eq(calculateTeacherDisciplineScore([rec(iso)]), 85, 'ISO absence counts');
  eq(calculateTeacherDisciplineScore([rec('junk')]), 100, 'junk-date record excluded');
}

// 7. Source pins: Team15 reminder + Team14 ingress partials.
{
  const modal = readFileSync(new URL('../components/LessonControlModal.tsx', import.meta.url), 'utf8');
  ok(modal.includes('buildPaymentMethodLines(profile'), 'reminder uses shared methods builder');
  ok(!modal.includes("profile.phone || 'غير محدد'"), 'reminder prints no placeholder');
  ok(modal.includes('await navigator.clipboard.writeText(text)'), 'copied only after clipboard settles');
  const ctx = readFileSync(new URL('../context/AppContext.tsx', import.meta.url), 'utf8');
  ok(ctx.includes('R2-B 2026-12-21 (Team14 partial)'), 'update ingress guard present');
  ok(ctx.includes('merged.accountId = resolveFinanceTransactionAccountId('), 'update resolves account');
}

console.log(`round2LessonsFinance20261221: ${checks} checks passed`);
