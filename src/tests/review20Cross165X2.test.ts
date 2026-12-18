// CROSS165 X2 — neighbours of FIX165-B (report dispatch) and FIX165-D
// (staff attendance). Run: TZ=Africa/Cairo npx tsx src/tests/review20Cross165X2.test.ts
// NOTE for integrator: register in package.json test chain + coverage list
// (this team was told not to edit package.json).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

if (typeof (globalThis as any).localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; },
  };
}

const {
  recordStudentReportDispatched,
  isStudentReportDispatched,
  clearReportDispatchedForStudents,
  getSavedQueueProgress,
} = await import('../utils/whatsappQueueUtils.js');
const {
  calculateStaffAttendanceMetrics,
  calculateTeacherDisciplineScore,
  absentTeachersOnDate,
  findStaffAttendanceConflict,
} = await import('../utils/staffAttendanceUtils.js');

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
let n = 0;
const ok = (name: string) => { n++; console.log(`ok ${n} - ${name}`); };

// X2-1: persistent dispatch indexes are keyed student+lesson only, so a
// later send to another recipient overwrites the earlier record there.
// A target-only check (MCP dedup / enqueue guard) must still find the
// earlier parent send in its scoped queue progress — whatever template
// it used, not only the 'egyptian' default.
{
  const date = '2026-12-18';
  recordStudentReportDispatched('lx1', 'sx1', date, 'parent', 'queue', '10:00', 'streamlined');
  recordStudentReportDispatched('lx1', 'sx1', date, 'student', 'queue', '10:05', 'streamlined');
  const parentOnly = isStudentReportDispatched('sx1', { lessonId: 'lx1', dateStr: date, target: 'parent' });
  assert.equal(parentOnly.isSent, true, 'earlier parent/streamlined send survives student overwrite');
  assert.equal(parentOnly.target, 'parent');
  // Template-only check likewise scans recipients.
  recordStudentReportDispatched('lx2', 'sx2', date, 'student', 'queue', '11:00', 'standard');
  recordStudentReportDispatched('lx2', 'sx2', date, 'parent', 'queue', '11:05', 'egyptian');
  assert.equal(
    isStudentReportDispatched('sx2', { lessonId: 'lx2', dateStr: date, templateType: 'standard' }).isSent,
    true, 'earlier student/standard send survives parent overwrite');
  // No false positive: a scope never sent stays unsent.
  assert.equal(
    isStudentReportDispatched('sx1', { lessonId: 'lx1', dateStr: date, target: 'group' }).isSent,
    false, 'group scope never sent');
  assert.equal(
    isStudentReportDispatched('sx1', { lessonId: 'lx1', dateStr: date, target: 'parent', templateType: 'custom' }).isSent,
    false, 'parent/custom never sent');
  ok('X2-1 target/template-only dispatch check scans scoped queue progress');
}

// X2-1b: reset clears the 'group' recipient progress recordStudentReport-
// Dispatched can write (report-modal group send), not only parent/student.
{
  const date = '2026-12-18';
  recordStudentReportDispatched('lx3', 'sx3', date, 'group', 'session_modal', '12:00');
  assert.ok(getSavedQueueProgress('lx3_group_egyptian').sentStudentIds.includes('sx3'), 'group progress written');
  clearReportDispatchedForStudents([{ studentId: 'sx3', lessonId: 'lx3', dateStr: date }]);
  assert.ok(!getSavedQueueProgress('lx3_group_egyptian').sentStudentIds.includes('sx3'), 'reset clears group progress');
  assert.equal(
    isStudentReportDispatched('sx3', { lessonId: 'lx3', dateStr: date, target: 'group' }).isSent,
    false, 'group send gone after reset');
  ok('X2-1b reset clears group-recipient dispatch progress');
}

// X2-2: legacy upper-case staff-attendance values (ABSENCE / LESSON_BASED /
// UNEXCUSED via absenceReasonType) are honoured by the HodHub profile card
// (FIX165-D) but were invisible to metrics/discipline/absent/conflict —
// detailed report and profile disagreed, and an absent teacher could be
// suggested as substitute / double-booked.
{
  const past = (() => { const d = new Date(Date.now() - 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const teachers: any = [{ id: 't1', name: 'Teacher One', stage: 'Primary', isActive: true }];
  const settings: any = { presence: {}, teachers, staffAttendanceRecords: [] };
  const records: any = [
    { id: 'r1', teacherId: 't1', teacherName: 'Teacher One', date: past, type: 'ABSENCE', absenceScope: 'FULL_DAY', absenceReasonType: 'UNEXCUSED', stageName: 'Primary' },
    { id: 'r2', teacherId: 't1', teacherName: 'Teacher One', date: past, type: 'LATE_ARRIVAL', delayMinutes: 20, stageName: 'Primary' },
  ];
  const m = calculateStaffAttendanceMetrics(records, teachers, settings, 'all', 'all');
  assert.equal(m.totalAbsences, 1, 'uppercase ABSENCE counted');
  assert.equal(m.totalUnexcusedAbsences, 1, 'legacy UNEXCUSED counted unexcused');
  assert.equal(m.totalLateArrivals, 1, 'uppercase LATE_ARRIVAL counted');
  assert.equal(m.teacherStats[0].disciplineScore, calculateTeacherDisciplineScore(records), 'metrics score = canonical score');
  assert.ok(calculateTeacherDisciplineScore(records) < 100, 'uppercase records lower discipline score');
  // Absent-substitute guard sees the legacy full-day absence.
  settings.staffAttendanceRecords = records;
  assert.equal(absentTeachersOnDate(settings, past).get('t1'), null, 'legacy absence blocks whole day');
  // Duplicate guard conflicts with the legacy record.
  assert.ok(findStaffAttendanceConflict(records, { teacherId: 't1', date: past, type: 'late_arrival' }), 'conflict vs legacy full-day absence');
  assert.ok(findStaffAttendanceConflict(records, { id: 'r2', teacherId: 't1', date: past, type: 'late_arrival' }) === null, 'unchanged legacy edit grandfathered');
  // Detailed modal labels use the normalized type (source pin).
  const modal = src('../components/DetailedStaffAttendanceModal.tsx');
  assert.ok(modal.includes('normalizeStaffAttendanceType'), 'detailed modal normalizes legacy type for labels');
  ok('X2-2 legacy upper-case staff attendance normalized centrally');
}

console.log(`review20Cross165X2: ${n} groups passed`);
