import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeClassCode } from '../utils/classNormalizer';
import { sanitizeSchoolSettings, normalizeTermValue } from '../utils/backupEngine';
import { isTeacherBusyInPeriod, getTeacherStageName, calculateStaffAttendanceMetrics } from '../utils/staffAttendanceUtils';
import { generateTermVisitPlan, validateRescheduleSlot } from '../services/termVisitPlannerService';
import { mergeHodVisitMigration } from '../utils/hodVisitMigration';
import { mergeComplaintSources } from '../utils/complaintMerge';

/**
 * Team 35/40 supervision/school/visits/complaints (2026-12-21).
 * Run: npx tsx src/tests/team35Supervision20261221.test.ts
 */
const read = (p: string) => readFileSync(p, 'utf8');

// 1) Class normalizer: no invented 10A / section letters.
assert.equal(normalizeClassCode(''), '');
assert.equal(normalizeClassCode('  '), '');
assert.equal(normalizeClassCode('', '7'), '7A', 'explicit default still fills');
assert.equal(normalizeClassCode('10/2'), '10B');
assert.equal(normalizeClassCode('10/1'), '10A');
assert.equal(normalizeClassCode('First Secondary'), '10A');
assert.equal(normalizeClassCode('أولى ثانوي'), '10A');
assert.equal(normalizeClassCode('ثانية إعدادي'), '8A');
assert.equal(normalizeClassCode('1st Secondary B'), '10B');
assert.equal(normalizeClassCode('5C'), '5C');

// 2) Backup sanitize preserves real complaint shape + canonical term.
assert.equal(normalizeTermValue('term1'), 'Term 1');
assert.equal(normalizeTermValue('الترم التاني'), 'Term 2');
const sanitized: any = sanitizeSchoolSettings({
  currentTerm: 'Term 1',
  complaints: [{
    id: 'c1', direction: 'STUDENT_TO_TEACHER', teacherId: 't1',
    timestamp: '2026-10-05T10:00:00.000Z', term: 'Term 1', month: 'October',
    weeklyReportSent: true,
  }, {
    id: 'c2', direction: 'teacher_to_student', teacherId: 't1',
    timestamp: 1760000000000, term: 'term2', month: 11,
  }],
  actionPlans: [{ id: 'a1', status: 'in_progress' }, { id: 'a2', status: 'resolved' }],
  parentComplaints: [{ id: 'p1', status: 'pending' }, { id: 'p2', status: 'resolved' }],
  stageFollowUps: [{ id: 'f1', weekNumber: 'الأسبوع 4', timestamp: 123 }],
});
assert.equal(sanitized.currentTerm, 'Term 1');
assert.equal(sanitized.complaints[0].timestamp, '2026-10-05T10:00:00.000Z', 'ISO timestamp preserved');
assert.equal(sanitized.complaints[0].month, 'October', 'month name preserved');
assert.equal(sanitized.complaints[0].direction, 'STUDENT_TO_TEACHER');
assert.equal(sanitized.complaints[1].direction, 'TEACHER_TO_STUDENT');
assert.equal(sanitized.complaints[1].month, 'November');
assert.equal(sanitized.complaints[1].term, 'Term 2');
assert.deepEqual(sanitized.actionPlans.map((a: any) => a.status), ['ACTIVE', 'RESOLVED']);
assert.deepEqual(sanitized.parentComplaints.map((p: any) => p.status), ['new', 'resolved']);
assert.equal(sanitized.stageFollowUps[0].weekNumber, 'الأسبوع 4');

// 3) Staff attendance: custom session = busy; unknown stage/excuse honest.
const school: any = {
  presence: {}, schedule: {}, teacherSchedules: {},
  periodSettings: { periodsCount: 7, firstPeriodStart: '08:00', defaultDuration: 45, customDurations: {} },
  customTimedSessions: [{
    id: 'cs1', teacherId: 't1', dayKey: '0', subjectName: 'Deutsch',
    className: '5A', startTime: '08:10', endTime: '08:50',
  }],
};
assert.equal(isTeacherBusyInPeriod('t1', '0', 1, school).isBusy, true, 'custom session blocks substitute pick');
assert.equal(isTeacherBusyInPeriod('t1', '0', 3, school).isBusy, false);
assert.equal(getTeacherStageName({ id: 'x', name: 'A' } as any), '', 'unknown stage not Primary');
const metrics = calculateStaffAttendanceMetrics(
  [{ id: 'r1', teacherId: 't1', teacherName: 'T', date: '2020-01-05', type: 'absence', reason: '' } as any],
  [{ id: 't1', name: 'T', isActive: true } as any], school, 'all', 'all');
assert.equal(metrics.teacherStats[0].excusedAbsences, 0, 'no excuse flag != excused');
assert.equal(metrics.teacherStats[0].absences, 1);

// 4) Visit planner: mirrored visit counts once; reschedule validation.
const visit = {
  id: 'v1', teacherId: 't1', teacherName: 'Herr Mohamed', className: '5A',
  term: 'Term 1', visitedDate: '2026-09-20', periodNumber: '1', overallScore: 70,
};
const plannerSettings: any = {
  presence: {}, periodSettings: school.periodSettings, currentTerm: 'Term 1',
  schedule: { '0': [{ periodNumber: 2, className: '10A', subjectName: 'Deutsch' }] },
  teachers: [{ id: 't1', name: 'Herr Mohamed', isActive: true }],
  teacherSchedules: { t1: { '0': [{ periodNumber: 1, className: '5A', subjectName: 'Deutsch' }, { periodNumber: 2, className: '5A', subjectName: 'Deutsch' }] } },
  visitRecords: [visit],
  hodVisits: [{ ...visit, id: 'v1-mirror' }],
  customTimedSessions: [],
};
const plan = generateTermVisitPlan(plannerSettings, [], {
  term: 'Term 1', startDate: '2026-09-15', endDate: '2027-01-25',
  workingDays: ['0', '1', '2', '3', '4'], visitsPerTeacherPerClass: 2,
});
assert.equal(plan.requirements[0].completedVisitsCount, 1, 'mirrored visit counted once');
assert.equal(plan.plannedVisits.filter(v => v.status === 'completed').length, 1);
// 2026-09-20 is a Sunday (dayKey 0): t1 teaches 5A P1+P2, HOD busy P2.
assert.deepEqual(validateRescheduleSlot(plannerSettings, { teacherId: 't1', gradeClass: '5A' }, '2026-09-20', 1), { ok: true });
assert.equal(validateRescheduleSlot(plannerSettings, { teacherId: 't1', gradeClass: '5A' }, '2026-09-20', 2).reason, 'hod_busy');
assert.equal(validateRescheduleSlot(plannerSettings, { teacherId: 't1', gradeClass: '5A' }, '2026-09-20', 3).reason, 'teacher_not_teaching');
assert.equal(mergeHodVisitMigration([visit] as any, [{ ...visit, id: 'other' }] as any).length, 1);
assert.equal(mergeHodVisitMigration([{ ...visit, periodNumber: '' }] as any,
  [{ ...visit, id: 'other', periodNumber: '' }] as any).length, 2, 'period-less rows may differ');

// 5) Complaint merge: sent-ness monotonic across stores.
const merged = mergeComplaintSources(
  [{ id: 'c1', weeklyReportSent: false } as any, { id: 'c2', weeklyReportSent: false } as any],
  [{ id: 'c1', weeklyReportSent: true, weeklyReportDate: '2026-12-01T00:00:00.000Z' } as any]);
assert.equal(merged.length, 2);
assert.equal(merged.find(c => c.id === 'c1')?.weeklyReportSent, true, 'dispatched stays dispatched');

// 6) Wiring guards for view-level fixes.
const hod = read('src/components/HodHubView.tsx');
assert.ok(!hod.includes('overallScore || 70'), 'no invented 70 score');
assert.ok(hod.includes('setVisitRecords(initialMergedVisits)'), 'deleted visits not resurrected');
assert.ok(hod.includes('dashboardLatestRef.current?.schoolSettings'), 'persist over latest settings');
const stage = read('src/components/StageCommunicationView.tsx');
assert.ok(!stage.includes('visitsCount: 0'), 'stage draft real visit counts');
assert.ok(!stage.includes('totalSessions || 3'), 'no invented sessions');
assert.ok(stage.includes('stageComplaintIdsKey'), 'selection syncs by ids');
const complaintsView = read('src/components/ComplaintsSystemView.tsx');
assert.ok(complaintsView.includes('mergeComplaintSources('), 'complaints merge both stores');
assert.ok(complaintsView.includes('inRangeOrList'), 'stage range expansion in dispatch');
const plannerView = read('src/components/TermVisitPlannerView.tsx');
assert.ok(plannerView.includes('validateRescheduleSlot('), 'reschedule validated');
assert.ok(!plannerView.includes('existing.isManualOverride\n        ?'), 'manual deselect tombstones');
assert.ok(read('src/components/ActionPlansView.tsx').includes('reportedAsResolved: false'),
  'reopen clears reported flag');
assert.ok(read('src/services/sync/mergeEngine.ts').includes('parseTimestampMs((item as any).timestamp)'),
  'sync rescue reads supervision timestamp');

console.log('team35 supervision 2026-12-21 ok');
