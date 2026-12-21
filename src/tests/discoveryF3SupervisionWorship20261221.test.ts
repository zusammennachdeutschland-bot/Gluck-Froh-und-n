/**
 * Discovery F3 retry (2026-12-21): supervision + worship substance
 * logic only (no PrayerHomeCard visual/design).
 * Run: npx tsx src/tests/discoveryF3SupervisionWorship20261221.test.ts
 * (unwired — integrator adds to package.json)
 */
import assert from 'node:assert/strict';
import {
  canMarkRacePrayer, mergeRaceBoardIntoStore, raceDayScore,
} from '../services/worship/raceTracker';
import { markAyahRead } from '../services/worship/quranService';
import { parseWeather, weatherIsStale } from '../services/worship/weather';
import { mergeComplaintSources } from '../utils/complaintMerge';
import { calculateStaffAttendanceMetrics } from '../utils/staffAttendanceUtils';
import { validateRescheduleSlot } from '../services/termVisitPlannerService';
import { mergeHodVisitMigration } from '../utils/hodVisitMigration';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn(); passed += 1; console.log(`  ✓ ${name}`);
};

// --- worship: race merge must never lower today's board score ---
check('race merge: mask present but today score higher (Kahf) is kept', () => {
  // 2026-12-18 is a Friday; Kahf scores but is not in the 9-bit mask.
  const merged = mergeRaceBoardIntoStore({}, {
    players: [{ pid: 'p1', name: 'بودا', today: 1, week: 1, total: 1, seen: 0, mask: 0 }],
    show: true,
  }, 'بودا', '2026-12-18');
  assert.equal(raceDayScore(merged['2026-12-18'], '2026-12-18'), 1);
});

check('race merge: own pid row wins over a same-name stranger row', () => {
  const merged = mergeRaceBoardIntoStore({}, {
    players: [
      { pid: 'stranger', name: 'بودا', today: 9, week: 9, total: 9, seen: 0, mask: 0b111111111 },
      { pid: 'mine', name: 'بودا', today: 1, week: 1, total: 1, seen: 0, mask: 1 },
    ],
    show: true, me: 'mine',
  }, 'بودا', '2026-12-18');
  assert.equal(raceDayScore(merged['2026-12-18'], '2026-12-18'), 1);
});

check('race merge: board days outside last 8 days are not imported', () => {
  const merged = mergeRaceBoardIntoStore({}, {
    players: [{
      pid: 'p1', name: 'بودا', today: 0, week: 0, total: 0, seen: 0,
      days: { '2020-01-01': 9, '2026-12-11': 3, '2026-12-10': 3 },
    }],
    show: true,
  }, 'بودا', '2026-12-18');
  assert.equal(merged['2020-01-01'], undefined);
  assert.equal(merged['2026-12-10'], undefined, '9th day back is outside the 8-day window');
  assert.equal(raceDayScore(merged['2026-12-11'], '2026-12-11'), 3);
});

check('canMarkRacePrayer: sunrise/invalid index and impossible date rejected even in past', () => {
  const now = new Date('2026-12-21T12:00:00+02:00');
  assert.equal(canMarkRacePrayer('2026-12-20', 5, now), false, 'index 5 = sunrise slot, never markable');
  assert.equal(canMarkRacePrayer('2026-12-20', 1.5, now), false);
  assert.equal(canMarkRacePrayer('2026-02-31', 0, now), false, 'impossible date');
  assert.equal(canMarkRacePrayer('2026-12-20', 4, now), true, 'real past prayer still backfillable');
  assert.equal(canMarkRacePrayer('2026-12-22', 0, now), false, 'future day still blocked');
});

check('quran markAyahRead: corrupt/negative state normalized before advancing', () => {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const next = markAyahRead({
    version: 1, lastReadGlobal: -5, khatmas: -2,
    daily: { date: today, count: -3 }, updatedAt: null,
  } as never);
  assert.equal(next.lastReadGlobal, 1);
  assert.equal(next.khatmas, 0);
  assert.equal(next.daily.count, 1);
});

check('weather: inverted today range dropped; future fetchedAt is stale', () => {
  const parsed = parseWeather({
    current: {
      temperature_2m: 20, apparent_temperature: 20, relative_humidity_2m: 50,
      wind_speed_10m: 10, weather_code: 0, is_day: 1,
    },
    daily: { temperature_2m_max: [15], temperature_2m_min: [25] },
  }, 'cairo');
  assert.equal(parsed?.todayMax, null);
  assert.equal(parsed?.todayMin, null);
  const now = Date.now();
  assert.equal(weatherIsStale({ fetchedAt: now + 60 * 60 * 1000 } as never, now), true);
  assert.equal(weatherIsStale({ fetchedAt: now } as never, now), false);
});

// --- supervision ---
check('complaint merge: deletion is monotonic across both stores', () => {
  const a = mergeComplaintSources(
    [{ id: 'c1', deleted: false } as never],
    [{ id: 'c1', deleted: true } as never]);
  assert.equal(a.length, 0, 'profile tombstone not resurrected by stored copy');
  const b = mergeComplaintSources(
    [{ id: 'c1', deleted: true } as never],
    [{ id: 'c1', deleted: false } as never]);
  assert.equal(b.length, 0);
  const c = mergeComplaintSources(
    [{ id: 'c2', weeklyReportSent: false, weeklyReportDate: '2026-12-01' } as never], []);
  assert.equal(c[0].weeklyReportDate, null, 'unsent complaint carries no sent date');
});

check('staff metrics: teacherIds scope limits stats rows; negative minutes clamp to 0', () => {
  const school: any = {
    presence: {}, schedule: {}, teacherSchedules: {},
    periodSettings: { periodsCount: 7, firstPeriodStart: '08:00', defaultDuration: 45, customDurations: {} },
  };
  const metrics = calculateStaffAttendanceMetrics(
    [
      { id: 'r1', teacherId: 't1', teacherName: 'A', date: '2020-01-05', type: 'late_arrival', delayMinutes: -30 } as any,
      { id: 'r2', teacherId: 't2', teacherName: 'B', date: '2020-01-05', type: 'absence' } as any,
    ],
    [
      { id: 't1', name: 'A', isActive: true } as any,
      { id: 't2', name: 'B', isActive: true } as any,
    ],
    school, 'all', 'all', { teacherIds: ['t1'] });
  assert.deepEqual(metrics.teacherStats.map(t => t.teacherId), ['t1']);
  assert.equal(metrics.totalDelayMinutes, 0);
  assert.equal(metrics.teacherStats[0].delayMinutes, 0);
});

check('visit reschedule: HOD custom session blocks; spanning teacher session teaches', () => {
  // 2026-09-20 is a Sunday (dayKey 0). Periods: P1 08:00-08:45, P2 08:45-09:30.
  const base: any = {
    presence: {}, schedule: {}, currentTerm: 'Term 1',
    periodSettings: { periodsCount: 7, firstPeriodStart: '08:00', defaultDuration: 45, customDurations: {} },
    teachers: [{ id: 't1', name: 'Herr Mohamed', isActive: true }],
    teacherSchedules: { t1: { '0': [{ periodNumber: 1, className: '5A' }, { periodNumber: 2, className: '5A' }] } },
    customTimedSessions: [{
      id: 'hod1', teacherId: 'hod', dayKey: '0', className: '9A',
      startTime: '08:10', endTime: '09:40',
    }],
  };
  assert.equal(
    validateRescheduleSlot(base, { teacherId: 't1', gradeClass: '5A' }, '2026-09-20', 1).reason,
    'hod_busy', 'HOD custom session in P1');
  assert.equal(
    validateRescheduleSlot(base, { teacherId: 't1', gradeClass: '5A' }, '2026-09-20', 2).reason,
    'hod_busy', 'HOD custom session spanning into P2');

  const spanning: any = {
    ...base,
    teacherSchedules: { t1: {} },
    customTimedSessions: [{
      id: 'cs1', teacherId: 't1', dayKey: '0', className: '5A',
      startTime: '08:10', endTime: '09:40',
    }],
  };
  assert.deepEqual(
    validateRescheduleSlot(spanning, { teacherId: 't1', gradeClass: '5A' }, '2026-09-20', 2),
    { ok: true }, 'teacher custom session spanning into P2 counts as teaching');
});

check('hod visit migration: period 01 / ISO datetime mirror dedupes', () => {
  const existing = [{
    id: 'v1', teacherId: 't1', className: '5A',
    visitedDate: '2026-09-20', periodNumber: '1',
  }] as any[];
  const legacy = [{
    id: 'v1-mirror', teacherId: 't1', className: ' 5a ',
    visitedDate: '2026-09-20T08:00:00.000Z', periodNumber: '01',
  }] as any[];
  assert.equal(mergeHodVisitMigration(existing, legacy).length, 1);
});

console.log(`discoveryF3SupervisionWorship: ${passed} passed`);
