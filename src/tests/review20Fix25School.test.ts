// Review20 fix25 (school/HOD): term-visit planner P1s + grouped logic.
// NOTE for integrator: register in package.json test chain + coverage list.
import assert from 'node:assert';
import { generateTermVisitPlan, getDefaultTermDates, normalizeTermDateRange } from '../services/termVisitPlannerService';
import { getSchoolSettings, parseTimeToMinutes, formatMinutesToTime, calculatePeriodsTimings, getMergedDayScheduleItems } from '../utils/schoolUtils';
import { generateMonthlySchoolScheduleIcsEvents, generateRecurringSchoolScheduleIcs, icsEndAfterStart, getUpcomingDateForDayKey } from '../utils/schoolScheduleIcsUtils';
import { mergeHodVisitMigration } from '../utils/hodVisitMigration';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`ok ${n} - ${name}`); };

const baseSettings = (extra: any = {}) => ({
  presence: { '0': { active: true, arrivalTime: '07:30', departureTime: '14:30' } },
  periodSettings: { periodsCount: 7, firstPeriodStart: '08:00', defaultDuration: 45, customDurations: {} },
  schedule: { '0': [], '1': [], '2': [], '3': [], '4': [], '5': [], '6': [] },
  teachers: [
    { id: 't1', name: 'Ahmed Samy', isActive: true },
    { id: 't2', name: 'Mona', isActive: true },
  ],
  teacherSchedules: {
    t1: { '0': [{ periodNumber: 1, className: '5A' }, { periodNumber: 2, className: 'Grade 5 - 5A' }], '1': [{ periodNumber: 1, className: '5A' }] },
    t2: { '0': [{ periodNumber: 1, className: '6B' }], '2': [{ periodNumber: 3, className: '6B' }] },
  },
  visitRecords: [],
  customTimedSessions: [],
  ...extra,
});
const plan = (settings: any, custom: any = {}) =>
  generateTermVisitPlan(settings, [], { term: 'الفصل الدراسي الأول', startDate: '2026-09-15', endDate: '2027-01-25', workingDays: ['0', '1', '2', '3', '4'], visitsPerTeacherPerClass: 1, ...custom });

// P1-1: default term dates never inverted
ok('Sep-Dec default term ends Jan next year', () => {
  const d = getDefaultTermDates(undefined, new Date(2026, 11, 18));
  assert.equal(d.startDate, '2026-09-15'); assert.equal(d.endDate, '2027-01-25');
});
ok('Jan default term started previous Sep', () => {
  const d = getDefaultTermDates(undefined, new Date(2027, 0, 10));
  assert.equal(d.startDate, '2026-09-15'); assert.equal(d.endDate, '2027-01-25');
});
ok('summer defaults to upcoming Term 1, explicit Term 2 from Sep is next Feb', () => {
  assert.equal(getDefaultTermDates(undefined, new Date(2026, 6, 1)).startDate, '2026-09-15');
  const t2 = getDefaultTermDates('الفصل الدراسي الثاني', new Date(2026, 10, 1));
  assert.equal(t2.startDate, '2027-02-01'); assert.equal(t2.endDate, '2027-05-31');
});
ok('persisted inverted Sep->Jan range repaired; empty -> defaults', () => {
  assert.deepEqual(normalizeTermDateRange('2026-09-15', '2026-01-25'), { startDate: '2026-09-15', endDate: '2027-01-25' });
  const e = normalizeTermDateRange('', ''); assert.ok(e.startDate < e.endDate);
});

// P1-2: manual / rescheduled / cancelled survive regeneration
ok('manual visit preserved and not duplicated by auto-plan', () => {
  const manual = { id: 'manual_t1_2026-09-20_1_5A', term: 'الفصل الدراسي الأول', teacherId: 't1', teacherName: 'Ahmed Samy', gradeClass: '5A', date: '2026-09-20', dayKey: '0', periodNumber: 1, status: 'planned', isManualOverride: true };
  const r = plan(baseSettings({ termVisitPlannerSettings: { plannedVisits: [manual] } }));
  const t1 = r.plannedVisits.filter(v => v.teacherId === 't1' && v.status !== 'cancelled');
  assert.equal(t1.length, 1); assert.equal(t1[0].id, manual.id);
});
ok('rescheduled visit preserved at new slot, old slot not recreated', () => {
  const rs = { id: 'plan_x', term: 'الفصل الدراسي الأول', teacherId: 't1', teacherName: 'Ahmed Samy', gradeClass: '5A', date: '2026-09-21', dayKey: '1', periodNumber: 1, status: 'rescheduled', isManualOverride: true, rescheduledFromDate: '2026-09-20', rescheduledFromPeriod: 1 };
  const r = plan(baseSettings({ termVisitPlannerSettings: { plannedVisits: [rs] } }));
  assert.ok(r.plannedVisits.some(v => v.id === 'plan_x' && v.date === '2026-09-21'));
  assert.equal(r.plannedVisits.filter(v => v.teacherId === 't1' && v.status !== 'cancelled').length, 1);
  assert.equal(r.summary.rescheduledCount, 1);
});
ok('cancelled tombstone kept, counted, slot not auto-recreated for that class', () => {
  const cx = { id: 'plan_y', term: 'الفصل الدراسي الأول', teacherId: 't2', teacherName: 'Mona', gradeClass: '6B', date: '2026-09-20', dayKey: '0', periodNumber: 1, status: 'cancelled', isManualOverride: true };
  const r = plan(baseSettings({ termVisitPlannerSettings: { plannedVisits: [cx] } }));
  assert.equal(r.summary.cancelledCount, 1);
  assert.ok(!r.plannedVisits.some(v => v.teacherId === 't2' && v.date === '2026-09-20' && v.periodNumber === 1 && v.status === 'planned'));
});
ok('manual visit from another term does not leak in', () => {
  const old = { id: 'manual_old', term: 'الفصل الدراسي الثاني', teacherId: 't1', teacherName: 'Ahmed Samy', gradeClass: '5A', date: '2026-09-20', dayKey: '0', periodNumber: 1, status: 'planned', isManualOverride: true };
  const r = plan(baseSettings({ termVisitPlannerSettings: { plannedVisits: [old] } }));
  assert.ok(!r.plannedVisits.some(v => v.id === 'manual_old'));
});

// P2 grouped
ok('class variants dedupe to one requirement per teacher-class', () => {
  const r = plan(baseSettings());
  assert.equal(r.requirements.filter(q => q.teacherId === 't1').length, 1);
});
ok('visitsPerTeacherPerClass=2 plans two distinct dates', () => {
  const r = plan(baseSettings(), { visitsPerTeacherPerClass: 2 });
  const t1 = r.plannedVisits.filter(v => v.teacherId === 't1' && v.status === 'planned');
  assert.equal(t1.length, 2); assert.notEqual(t1[0].date, t1[1].date);
});
ok('completed alias fields (date/gradeClass) produce dated row and satisfy', () => {
  const r = plan(baseSettings({ hodVisits: [{ id: 'h1', teacherId: 't1', teacherName: 'Ahmed Samy', gradeClass: '5A', date: '2026-09-20', periodNumber: 1 }] }));
  const done = r.plannedVisits.find(v => v.status === 'completed');
  assert.equal(done?.date, '2026-09-20'); assert.equal(done?.gradeClass, '5A');
  assert.ok(!r.plannedVisits.some(v => v.teacherId === 't1' && v.status === 'planned'));
});
ok('substring teacher name does not credit wrong teacher; id is authoritative', () => {
  const r = plan(baseSettings({ visitRecords: [{ id: 'v1', teacherName: 'Ahmed', className: '5A', visitedDate: '2026-09-20', periodNumber: 1 }] }));
  assert.equal(r.requirements.find(q => q.teacherId === 't1')?.completedVisitsCount, 0);
});
ok('completed visit blocks HOD slot for auto-plan', () => {
  const r = plan(baseSettings({ visitRecords: [{ id: 'v2', teacherId: 't2', teacherName: 'Mona', className: '6B', visitedDate: '2026-09-20', periodNumber: 1 }] }));
  assert.ok(!r.plannedVisits.some(v => v.date === '2026-09-20' && v.periodNumber === 1 && v.status === 'planned'));
});
ok('invalid workingDays/visits clamp instead of empty plan', () => {
  const r = plan(baseSettings(), { workingDays: ['9', 'x'], visitsPerTeacherPerClass: 99 });
  assert.ok(r.plannedVisits.length > 0);
  assert.ok(r.requirements.every(q => q.requiredVisitsCount <= 5));
});
ok('inverted configured range still plans (saved-bug repair)', () => {
  const r = generateTermVisitPlan(baseSettings(), [], { term: 'الفصل الدراسي الأول', startDate: '2026-09-15', endDate: '2026-01-25', workingDays: ['0', '1'], visitsPerTeacherPerClass: 1 });
  assert.equal(r.settings.endDate, '2027-01-25'); assert.ok(r.plannedVisits.length > 0);
});

// schoolUtils grouped small
ok('getSchoolSettings default is a copy; time parse clamps; duration clamps', () => {
  const a = getSchoolSettings(null); (a.schedule as any)['0'] = [{ periodNumber: 1 }];
  assert.deepEqual(getSchoolSettings(null).schedule['0'], []);
  assert.equal(parseTimeToMinutes('25:99'), 23 * 60 + 59);
  assert.equal(formatMinutesToTime(NaN), '00:00');
  assert.ok(calculatePeriodsTimings({ periodsCount: 2, firstPeriodStart: '08:00', defaultDuration: 45, customDurations: { 1: 9999 } } as any)[0].duration <= 240);
});
ok('merged custom session end<=start renders forward', () => {
  const periods = calculatePeriodsTimings({ periodsCount: 7, firstPeriodStart: '08:00', defaultDuration: 45, customDurations: {} } as any);
  const items = getMergedDayScheduleItems([], [{ id: 'c1', dayKey: '0', startTime: '14:30', endTime: '13:00', className: '5A' } as any], '0', periods);
  assert.ok(items[0].endTime > items[0].startTime);
});
ok('hod visit migration dedupes id-less legacy rows', () => {
  const legacy = [{ teacherId: 't1', className: '5A', visitedDate: '2026-09-20', periodNumber: 1 }];
  const once = mergeHodVisitMigration([], legacy as any);
  assert.equal(mergeHodVisitMigration(once, legacy as any).length, 1);
});

// ICS grouped small
ok('ics end-after-start, invalid dayKey, duplicate period UID, missing presence', () => {
  assert.ok(icsEndAfterStart('20260920T143000', '20260920T130000') > '20260920T143000');
  assert.match(getUpcomingDateForDayKey('x', new Date(2026, 8, 20)), /^2026-09-20$/);
  const settings: any = baseSettings();
  settings.schedule = { '0': [{ periodNumber: 1, className: '5A', subjectName: 'Deutsch' }, { periodNumber: 1, className: '5A', subjectName: 'Deutsch' }] };
  delete settings.presence;
  const m = generateMonthlySchoolScheduleIcsEvents(settings, 2026, 8);
  const uids = m.events.map(e => e.uid);
  assert.equal(new Set(uids).size, uids.length);
  const rec = generateRecurringSchoolScheduleIcs(settings, null);
  assert.ok(rec.icsContent.includes('BEGIN:VCALENDAR'));
});

console.log(`\nreview20Fix25School: ${n} passed`);
