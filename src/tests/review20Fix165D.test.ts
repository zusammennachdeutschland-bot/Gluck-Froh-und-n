// FIX165 team D (teams 06+28): school schedule/term plan + staff attendance.
// Run: TZ=Africa/Cairo npx tsx src/tests/review20Fix165D.test.ts
// NOTE for integrator: register in package.json test chain + coverage list
// (this team was told not to edit package.json).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSchoolScheduleExportModel } from '../services/schoolScheduleExportService';
import { generateRecurringSchoolScheduleIcs, teacherOwnCustomSessions } from '../utils/schoolScheduleIcsUtils';
import { generateTermVisitPlan } from '../services/termVisitPlannerService';
import {
  calculateStaffAttendanceMetrics,
  findStaffAttendanceConflict,
} from '../utils/staffAttendanceUtils';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const past = iso(new Date(Date.now() - 86400000));

// ---- 06-1 per-teacher export custom sessions ----
const exportSettings: any = {
  presence: { '0': { active: true, arrivalTime: '07:30', departureTime: '14:30' } },
  periodSettings: { periodsCount: 7, firstPeriodStart: '08:00', defaultDuration: 45, customDurations: {} },
  schedule: { '0': [] },
  teachers: [{ id: 'hod', name: 'HOD' }, { id: 't1', name: 'Staff One' }],
  hodName: 'HOD',
  customTimedSessions: [
    { id: 'a', teacherId: 'hod', dayKey: '0', startTime: '14:30', endTime: '15:15', className: 'HODCLASS', subjectName: 'Deutsch' },
    { id: 'c', teacherId: 't1', dayKey: '0', startTime: '14:30', endTime: '15:15', className: 'STAFFCLASS', subjectName: 'Deutsch' },
    { id: 'd', teacherId: 'profile-uuid', teacherName: 'Staff One', dayKey: '0', startTime: '16:30', endTime: '17:15', className: 'LEGACYHOD', subjectName: 'Deutsch' },
  ],
};
ok('06-1 colleague export model: own custom only, no HOD leak (incl. name-matched legacy)', () => {
  const model = buildSchoolScheduleExportModel(exportSettings,
    { id: 'profile-uuid', displayName: 'Staff One', language: 'en' } as any,
    { language: 'en', exportTeacherId: 't1' });
  const cells = Object.values(model.cellsByPeriod).flatMap(d => Object.values(d).map(c => c.className || '')).join(' ');
  assert.ok(cells.includes('STAFFCLASS'), 'colleague own session present');
  assert.ok(!cells.includes('HODCLASS'), 'HOD session must not leak');
  assert.ok(!cells.includes('LEGACYHOD'), 'legacy HOD session must not leak via displayName');
});
ok('06-1 HOD export unchanged; colleague ICS own custom only', () => {
  const hod = buildSchoolScheduleExportModel(exportSettings,
    { id: 'profile-uuid', displayName: 'HOD', language: 'en' } as any, { language: 'en' });
  const cells = Object.values(hod.cellsByPeriod).flatMap(d => Object.values(d).map(c => c.className || '')).join(' ');
  assert.ok(cells.includes('HODCLASS') && cells.includes('LEGACYHOD') && !cells.includes('STAFFCLASS'));
  assert.deepEqual(teacherOwnCustomSessions(exportSettings, null, 't1').map((c: any) => c.id), ['c']);
  const ics = generateRecurringSchoolScheduleIcs(exportSettings, { displayName: 'Staff One' } as any,
    { language: 'en', exportTeacherId: 't1' });
  assert.ok(ics.icsContent.includes('STAFFCLASS'));
  assert.ok(!ics.icsContent.includes('HODCLASS') && !ics.icsContent.includes('LEGACYHOD'));
  const modal = read('src/components/SchoolScheduleExportModal.tsx');
  assert.ok((modal.match(/exportTeacherId:/g) || []).length >= 4, 'preview+save+print+share pass scope');
});

// ---- 06-2 preserved visits outside term ----
const planSettings = (extra: any = {}) => ({
  presence: { '0': { active: true, arrivalTime: '07:30', departureTime: '14:30' } },
  periodSettings: { periodsCount: 7, firstPeriodStart: '08:00', defaultDuration: 45, customDurations: {} },
  schedule: { '0': [], '1': [], '2': [], '3': [], '4': [], '5': [], '6': [] },
  teachers: [{ id: 't1', name: 'Ahmed Samy', isActive: true }],
  teacherSchedules: { t1: { '0': [{ periodNumber: 1, className: '5A' }], '1': [{ periodNumber: 1, className: '5A' }] } },
  visitRecords: [], customTimedSessions: [], ...extra,
});
const plan = (settings: any) => generateTermVisitPlan(settings, [],
  { term: 'الفصل الدراسي الأول', startDate: '2026-09-15', endDate: '2027-01-25', workingDays: ['0', '1', '2', '3', '4'], visitsPerTeacherPerClass: 1 });
ok('06-2 out-of-term preserved manual visit neither emitted nor satisfies requirement', () => {
  const manual = { id: 'manual_out', term: 'الفصل الدراسي الأول', teacherId: 't1', teacherName: 'Ahmed Samy', gradeClass: '5A', date: '2027-03-01', dayKey: '1', periodNumber: 1, status: 'planned', isManualOverride: true };
  const r = plan(planSettings({ termVisitPlannerSettings: { plannedVisits: [manual] } }));
  assert.ok(!r.plannedVisits.some(v => v.id === 'manual_out'), 'not emitted');
  assert.ok(r.plannedVisits.some(v => v.teacherId === 't1' && v.status === 'planned' && v.date >= '2026-09-15' && v.date <= '2027-01-25'),
    'auto-plan covers the requirement inside the term');
  const before = { ...manual, id: 'manual_before', date: '2026-09-01' };
  const r2 = plan(planSettings({ termVisitPlannerSettings: { plannedVisits: [before] } }));
  assert.ok(!r2.plannedVisits.some(v => v.id === 'manual_before'));
});

// ---- 06-3 / 06-4 source wiring ----
ok('06-3 manual grid selected predicate + completed-slot block', () => {
  const view = read('src/components/TermVisitPlannerView.tsx');
  assert.ok(view.includes("v.gradeClass === slot.gradeClass &&\n                          v.status !== 'cancelled' && v.status !== 'completed'"), 'isSelected matches toggle');
  assert.ok(view.includes("matchesSlot(v) && v.status === 'completed'"), 'completed slot blocked');
});
ok('06-4 print KPI denominator = required visits, coverage clamped', () => {
  const src = read('src/utils/termVisitPrintUtils.ts');
  assert.ok(src.includes('requirements.reduce((sum, r) => sum + (r.requiredVisitsCount || 0), 0)'));
  assert.ok(src.includes('Math.min(100, Math.round((completed / totalReq) * 100))'));
});

// ---- 28-3 stage scope ----
ok('28-3 metrics teacherIds scope excludes other teachers from totals/rankings', () => {
  const teachers: any[] = [
    { id: 't1', name: 'Supervised', isActive: true, stage: 'Primary' },
    { id: 't2', name: 'Other Stage', isActive: true, stage: 'Secondary' },
  ];
  const settings: any = { presence: { '0': { active: true }, '1': { active: true }, '2': { active: true }, '3': { active: true }, '4': { active: true } } };
  const records: any[] = [
    { id: 'r1', teacherId: 't1', teacherName: 'Supervised', date: past, type: 'absence', absenceScope: 'full_day', absenceStatus: 'excused', stageName: 'Primary' },
    { id: 'r2', teacherId: 't2', teacherName: 'Other Stage', date: past, type: 'absence', absenceScope: 'full_day', absenceStatus: 'unexcused', stageName: 'Secondary' },
    { id: 'r3', teacherId: 't2', teacherName: 'Other Stage', date: past, type: 'late_arrival', delayMinutes: 30, stageName: 'Secondary' },
  ];
  const scoped = calculateStaffAttendanceMetrics(records, teachers, settings, 'all', 'all', { teacherIds: ['t1'] });
  assert.equal(scoped.totalAbsences, 1);
  assert.equal(scoped.totalLateArrivals, 0);
  assert.deepEqual(scoped.mostAbsentTeachers.map(t => t.name), ['Supervised']);
  const unscoped = calculateStaffAttendanceMetrics(records, teachers, settings, 'all', 'all');
  assert.equal(unscoped.totalAbsences, 2, 'HOD historical behaviour unchanged without scope');
  assert.ok(read('src/components/StageCommunicationView.tsx').includes('teacherIds: supervisedTeachers.map(t => t.id)'));
});

// ---- 28-8 duplicate guard ----
ok('28-8 duplicate/contradictory same-day guard rules', () => {
  const recs: any[] = [
    { id: 'a', teacherId: 't1', date: '2026-12-01', type: 'absence', absenceScope: 'full_day' },
    { id: 'b', teacherId: 't1', date: '2026-12-02', type: 'absence', absenceScope: 'lesson_based', periodNumber: 3 },
    { id: 'c', teacherId: 't1', date: '2026-12-03', type: 'late_arrival', delayMinutes: 10 },
    { id: 'd', teacherId: 't1', date: '2026-12-04', type: 'absence', absenceScope: 'full_day', deleted: true },
  ];
  const cand = (x: any) => findStaffAttendanceConflict(recs, { teacherId: 't1', ...x });
  assert.ok(cand({ date: '2026-12-01', type: 'absence', absenceScope: 'full_day' }), 'dup full-day');
  assert.ok(cand({ date: '2026-12-01', type: 'late_arrival' }), 'full-day + late');
  assert.ok(cand({ date: '2026-12-02', type: 'absence', absenceScope: 'lesson_based', periodNumber: 3 }), 'dup lesson period');
  assert.equal(cand({ date: '2026-12-02', type: 'absence', absenceScope: 'lesson_based', periodNumber: 4 }), null, 'distinct period ok');
  assert.ok(cand({ date: '2026-12-02', type: 'absence', absenceScope: 'full_day' }), 'full-day over lesson');
  assert.ok(cand({ date: '2026-12-03', type: 'late_arrival' }), 'dup late');
  assert.equal(cand({ date: '2026-12-03', type: 'early_leave' }), null, 'late+early ok');
  assert.equal(cand({ date: '2026-12-04', type: 'absence', absenceScope: 'full_day' }), null, 'deleted ignored');
  assert.equal(cand({ id: 'a', date: '2026-12-01', type: 'absence', absenceScope: 'full_day' }), null, 'unchanged edit grandfathered');
  assert.ok(cand({ id: 'b', date: '2026-12-01', type: 'absence', absenceScope: 'lesson_based', periodNumber: 3 }), 'moving onto full-day blocked');
});

// ---- 28 UI wiring (source assertions) ----
ok('28-1 lesson row syncs period/class; submit derives from row', () => {
  const modal = read('src/components/TeacherAttendanceModal.tsx');
  assert.ok(modal.includes('setPeriodNumber(Number(value))'));
  assert.ok(modal.includes('setLessonClass(value)'));
  assert.ok(modal.includes('const effectivePeriodNumber = lessonRow ? Number(lessonRow.periodNumber) : periodNumber;'));
  assert.ok(modal.includes('Number(a.periodNumber) === effectivePeriodNumber'));
});
ok('28-2 absent substitutes disabled in dropdown + blocked on submit', () => {
  const modal = read('src/components/TeacherAttendanceModal.tsx');
  assert.ok(modal.includes('absentList.push(t)'));
  assert.ok(modal.includes('<option key={t.id} value={t.id} disabled>'));
  assert.ok(modal.includes('const badAssignment = replacementAssignments.find'));
  assert.ok(!modal.includes('replacementOptions'), 'dead options removed');
});
ok('28-4 notified audit persisted + label only when notified + no fabricated edit time', () => {
  const hub = read('src/components/HodHubView.tsx');
  assert.ok(hub.includes('notifiedSecretary: recordData.notifiedSecretary,'));
  assert.ok(hub.includes('notifiedAt: recordData.notifiedAt,'));
  const detailed = read('src/components/DetailedStaffAttendanceModal.tsx');
  assert.ok((detailed.match(/r\.notifiedSecretary/g) || []).length >= 2, 'print + screen');
  const modal = read('src/components/TeacherAttendanceModal.tsx');
  assert.ok(modal.includes('notifiedAt: editingRecord\n        ? editingRecord.notifiedAt'));
});
ok('28-5 deleted teacher never becomes teachers[0]', () => {
  const modal = read('src/components/TeacherAttendanceModal.tsx');
  assert.ok(modal.includes('if (requestedId) return null;'));
  assert.ok(modal.includes('historical record'));
  const hub = read('src/components/HodHubView.tsx');
  assert.ok(hub.includes('const historical = !t && teacherId'));
});
ok('28-6 future records in upcoming section, excluded from logs/print', () => {
  const detailed = read('src/components/DetailedStaffAttendanceModal.tsx');
  assert.ok(detailed.includes('if (r.date && r.date > todayIso) return false;'));
  assert.ok(detailed.includes('upcomingRecords.length > 0'));
});
ok('28-7 scheduled times follow selected weekday presence', () => {
  const modal = read('src/components/TeacherAttendanceModal.tsx');
  assert.ok(modal.includes('schoolSettings?.presence?.[initialDayKey]'));
  assert.ok(modal.includes('schoolSettings?.presence?.[targetDayKey]'));
  assert.ok(modal.includes('scheduledArrivalManualRef.current = true'));
});
ok('28-9 profile card canonical score, id-only matching, future excluded', () => {
  const hub = read('src/components/HodHubView.tsx');
  assert.ok(hub.includes('const score = calculateTeacherDisciplineScore('));
  assert.ok(hub.includes('!r.teacherId && nameIsUnique && r.teacherName === t.name'));
  assert.ok(!hub.includes('score -= (isLesson ? 10 : 20)'), 'old formula gone');
});

console.log(`\nreview20Fix165D: ${n} passed`);
