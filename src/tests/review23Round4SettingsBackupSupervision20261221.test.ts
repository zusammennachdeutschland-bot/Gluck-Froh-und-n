// Review23 ROUND4 settings/backup/supervision+MCP/security — 2026-12-21.
// Unwired on purpose: run directly with
// `tsx src/tests/review23Round4SettingsBackupSupervision20261221.test.ts`.
import assert from 'node:assert/strict';
import {
  sanitizeActionPlanRecord,
  sanitizeSchoolSettings,
  validateAndSanitizeBackupPayload
} from '../utils/backupEngine';
import { generateStageFollowUpFirstPageContentHtml } from '../utils/printObservationUtils';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

const plan = {
  id: 'ap1', studentId: 's1', studentNameAr: 'طالب', studentNameEn: 'Student',
  gradeClass: '5A', teacherId: 't1', teacherName: 'Teacher',
  weaknessAreas: ['قراءة', { evil: 1 }, 42],
  actionSteps: ['تدريب يومي', 'متابعة أسبوعية'],
  startDate: '2026-12-01', term: 'Term 1', status: 'ACTIVE',
  weeklyLogs: [
    { weekNumber: 1, logDate: '2026-12-08', progress: 'تحسن تدريجي بسيط', notes: 'ok' },
    null,
    { weekNumber: 'x', progress: { evil: 1 } }
  ],
  updatedAt: 1765000000000
};

check('top-level hodActionPlans restore keeps actionSteps[] (was rewritten to "")', () => {
  const res = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: { hodActionPlans: [plan] }
  });
  assert.equal(res.isValid, true);
  const restored = (res.data as any).hodActionPlans[0];
  assert.deepEqual(restored.actionSteps, ['تدريب يومي', 'متابعة أسبوعية']);
  assert.deepEqual(restored.weaknessAreas, ['قراءة']);
  assert.equal(restored.status, 'ACTIVE');
  assert.equal(restored.studentNameAr, 'طالب');
  assert.equal(restored.weeklyLogs.length, 2);
  assert.equal(typeof restored.weeklyLogs[1].progress, 'string');
  assert.equal(typeof restored.weeklyLogs[1].weekNumber, 'number');
});

check('legacy singular/string plan forms migrate to arrays, resolved maps', () => {
  const legacy = sanitizeActionPlanRecord({
    id: 'ap2', weaknessArea: 'كتابة', actionSteps: 'خطوة واحدة',
    status: 'resolved', studentName: 'Legacy'
  }, 0);
  assert.deepEqual(legacy.weaknessAreas, ['كتابة']);
  assert.deepEqual(legacy.actionSteps, ['خطوة واحدة']);
  assert.equal(legacy.status, 'RESOLVED');
  assert.equal(legacy.studentNameAr, 'Legacy');
});

check('schoolSettings nested supervision shapes are typed', () => {
  const clean = sanitizeSchoolSettings({
    schoolName: 'School',
    actionPlans: [plan],
    weeklyPlanStatuses: [{
      id: 'wp1', gradeBand: 'Grades 4–6', status: 'sent',
      gradesContent: [null, { gradeName: 'Grade 5', s1: 'Lektion 1', s2: { evil: 1 } }]
    }],
    stageFollowUps: [{
      id: 'sf1', stageManagerId: 'm1', stageManagerName: 'Mgr', gradeBand: 'Grades 4–6',
      periodType: 'weekly', weekNumber: 3, date: '2026-12-15', timestamp: 1,
      teachersData: [
        null,
        {
          teacherId: 't1', teacherName: 'Teacher', assignedClasses: '5A',
          totalSessions: '<img src=x onerror=alert(1)>',
          visitsCount: '<script>alert(1)</script>', visitsAvgScore: '<b>70</b>',
          complaintsCount: 1, absencesCount: '2'
        }
      ],
      includedVisits: [null, { teacherName: 'T', overallScore: '<script>x</script>' }],
      includedComplaints: [null, { studentNameAr: 'S', reason: 42 }],
      includedActionPlans: [null, plan],
      attendanceSummary: {
        totalAbsences: '<script>x</script>', totalLateArrivals: 2,
        mostAbsentTeachers: [null, { name: 'T', count: '<script>x</script>' }]
      }
    }],
    visitRecords: [{ id: 'v1', teacherName: 'T', overallScore: '<script>x</script>', consolidatedNotes: 42 }],
    staffAttendanceRecords: [{
      id: 'a1', teacherName: 'T', date: '2026-12-15', type: 'bogus',
      delayMinutes: '<script>x</script>', notes: { evil: 1 },
      replacementAssignments: [null, { periodNumber: 'x', className: '5A' }]
    }]
  } as any)!;
  assert.deepEqual(clean.actionPlans![0].actionSteps, ['تدريب يومي', 'متابعة أسبوعية']);
  assert.equal(clean.weeklyPlanStatuses![0].gradesContent!.length, 1);
  assert.equal(clean.weeklyPlanStatuses![0].gradesContent![0].s2, undefined);
  const followUp = clean.stageFollowUps![0] as any;
  assert.equal(followUp.teachersData.length, 1);
  assert.equal(followUp.teachersData[0].visitsCount, 0);
  assert.equal(followUp.teachersData[0].totalSessions, 0);
  assert.deepEqual(followUp.teachersData[0].assignedClasses, ['5A']);
  assert.equal(followUp.includedVisits.length, 1);
  assert.equal(followUp.includedVisits[0].overallScore, undefined);
  assert.equal(followUp.includedComplaints[0].reason, '');
  assert.deepEqual(followUp.includedActionPlans[0].actionSteps, ['تدريب يومي', 'متابعة أسبوعية']);
  assert.equal(followUp.attendanceSummary.totalAbsences, 0);
  assert.equal(followUp.attendanceSummary.mostAbsentTeachers[0].count, 0);
  assert.equal((clean.visitRecords![0] as any).overallScore, undefined);
  assert.equal((clean.visitRecords![0] as any).consolidatedNotes, undefined);
  const att = clean.staffAttendanceRecords![0] as any;
  assert.equal(att.type, 'absence');
  assert.equal(att.delayMinutes, undefined);
  assert.equal(att.notes, undefined);
  assert.equal(att.replacementAssignments.length, 1);
  assert.equal(att.replacementAssignments[0].periodNumber, 0);
});

check('stage print escapes numeric-shaped payloads even from raw records', () => {
  const html = generateStageFollowUpFirstPageContentHtml({
    id: 'sf1', stageManagerId: 'm1', stageManagerName: 'Mgr', gradeBand: 'Grades 4–6',
    periodType: 'weekly', weekNumber: 3, date: '2026-12-15', timestamp: 1,
    teachersData: [{
      teacherId: 't1', teacherName: 'Teacher', assignedClasses: ['5A'],
      totalSessions: '<img src=x onerror=alert(1)>' as any,
      visitsCount: 2, visitsAvgScore: '<script>alert(1)</script>',
      complaintsCount: '<script>alert(2)</script>' as any,
      absencesCount: '<script>alert(3)</script>' as any,
      disciplineScore: '<script>alert(4)</script>' as any
    }],
    attendanceSummary: {
      totalAbsences: '<script>alert(5)</script>' as any, totalLateArrivals: 0,
      totalEarlyLeaves: 0, totalDelayMinutes: 0, totalLostHours: 0
    },
    includeAttendance: true
  } as any, { schoolName: 'School' } as any, true, 'ar');
  assert.ok(!html.includes('<script>alert'), 'raw script payload in print html');
  assert.ok(!html.includes('<img src=x onerror'), 'raw img payload in print html');
});

console.log(`\n${passed} checks passed`);
