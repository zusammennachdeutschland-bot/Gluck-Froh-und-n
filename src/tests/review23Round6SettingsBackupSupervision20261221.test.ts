import assert from 'node:assert/strict';
import {
  validateAndSanitizeBackupPayload,
  sanitizeSchoolSettings
} from '../utils/backupEngine';

/** Review23 round6 settings/backup/supervision+MCP/security.
 *  Run: npx tsx src/tests/review23Round6SettingsBackupSupervision20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Top-level hodComplaints: real Complaint fields typed (was legacy-only).
{
  const r = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: {
      hodComplaints: [{
        id: 'h1', direction: { x: 1 }, studentId: ['s'], studentNameAr: { y: 2 },
        studentNameEn: 42, gradeClass: { z: 3 }, reason: ['r'], actionTaken: { a: 1 },
        notes: { n: 1 }, timestamp: { t: 1 }, month: { m: 1 },
        weeklyReportSent: 'yes', weeklyReportDate: { d: 1 }
      }, {
        id: 'h2', direction: 'STUDENT_TO_TEACHER', studentId: 's9',
        studentNameAr: 'طالب', gradeClass: '10A', reason: 'سبب',
        actionTaken: 'إجراء', timestamp: '2026-10-05T10:00:00.000Z',
        month: 'October', weeklyReportSent: true,
        weeklyReportDate: '2026-10-06T10:00:00.000Z'
      }]
    }
  });
  assert.equal(r.isValid, true);
  const [bad, good] = r.data.hodComplaints as any[];
  assert.equal(bad.direction, 'TEACHER_TO_STUDENT');
  assert.equal(bad.studentId, '');
  assert.equal(bad.studentNameAr, '');
  assert.equal(bad.gradeClass, '');
  assert.equal(bad.reason, '');
  assert.equal(bad.actionTaken, '');
  assert.equal(bad.notes, undefined);
  assert.equal(typeof bad.timestamp, 'string');
  assert.equal(typeof bad.month, 'string');
  assert.equal(bad.weeklyReportSent, false);
  assert.equal(bad.weeklyReportDate, null);
  assert.equal(good.direction, 'STUDENT_TO_TEACHER');
  assert.equal(good.studentNameAr, 'طالب');
  assert.equal(good.reason, 'سبب');
  assert.equal(good.timestamp, '2026-10-05T10:00:00.000Z');
  assert.equal(good.month, 'October');
  assert.equal(good.weeklyReportSent, true);
  assert.equal(good.weeklyReportDate, '2026-10-06T10:00:00.000Z');
}

// 2) Visit ratings typed in both copies; legit ratings kept, out-of-range dropped.
{
  const r = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: {
      hodVisits: [{
        id: 'v1', teacherName: 'T', cm_organization: { x: 1 }, ts_objectives: '5',
        se_interaction: 99, bc_quality: 4, notes: { n: 1 },
        weeklyReportSent: 'yes', weeklyReportDate: { d: 1 }
      }]
    }
  });
  const v = r.data.hodVisits[0] as any;
  assert.equal(v.cm_organization, undefined);
  assert.equal(v.ts_objectives, undefined);
  assert.equal(v.se_interaction, undefined);
  assert.equal(v.bc_quality, 4);
  assert.equal(v.notes, undefined);
  assert.equal(v.weeklyReportSent, undefined);
  assert.equal(v.weeklyReportDate, undefined);

  const school = sanitizeSchoolSettings({
    visitRecords: [{ id: 'v2', cm_control: ['x'], ts_clarity: 3 }],
    complaints: [{ id: 'c2', studentId: { s: 1 }, className: ['10A'], weeklyReportSent: 1 }]
  }) as any;
  assert.equal(school.visitRecords[0].cm_control, undefined);
  assert.equal(school.visitRecords[0].ts_clarity, 3);
  assert.equal(school.complaints[0].studentId, '');
  assert.equal(school.complaints[0].className, undefined);
  assert.equal(school.complaints[0].weeklyReportSent, false);
}

// 3) germanStudents nested + hodStudents gpa/createdAt typed.
{
  const school = sanitizeSchoolSettings({
    germanStudents: [{
      id: 'g1', nameAr: 'أ', name: { x: 1 }, className: ['10A'], grade: { g: 1 },
      status: { s: 1 }, gpa: '3.5', createdAt: { c: 1 }
    }]
  }) as any;
  const g = school.germanStudents[0];
  assert.equal(g.name, 'أ');
  assert.equal(g.className, '');
  assert.equal(g.grade, undefined);
  assert.equal(g.status, 'active');
  assert.equal(g.gpa, undefined);
  assert.equal(g.createdAt, undefined);

  const r = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: { hodStudents: [{ id: 's1', nameAr: 'ب', gpa: { x: 1 }, createdAt: ['now'] }] }
  });
  assert.equal((r.data.hodStudents[0] as any).gpa, undefined);
  assert.equal((r.data.hodStudents[0] as any).createdAt, undefined);
}

// 4) Term-visit planner rows typed; legit rows survive.
{
  const school = sanitizeSchoolSettings({
    termVisitPlannerSettings: {
      term: 'Term 1', startDate: '2026-09-01', endDate: '2027-01-01',
      workingDays: ['1'], visitsPerTeacherPerClass: 1,
      plannedVisits: [{
        id: 'p1', teacherName: { x: 1 }, gradeClass: ['10A'], date: { d: 1 },
        dayKey: '9', periodNumber: '3', status: { s: 1 }, startTime: '25:99'
      }, {
        id: 'p2', teacherId: 't1', teacherName: 'Mona', gradeClass: '10A',
        date: '2026-10-05', dayKey: '1', periodNumber: 3, status: 'planned',
        startTime: '09:00', endTime: '09:45'
      }],
      requirements: [{
        id: 'q1', teacherName: { x: 1 }, requiredVisitsCount: '4',
        completedVisitsCount: 2, isSatisfied: 'yes'
      }]
    }
  }) as any;
  const [bad, good] = school.termVisitPlannerSettings.plannedVisits;
  assert.equal(bad.teacherName, '');
  assert.equal(bad.gradeClass, '');
  assert.equal(typeof bad.date, 'string');
  assert.equal(bad.dayKey, '0');
  assert.equal(bad.periodNumber, 0);
  assert.equal(bad.status, 'planned');
  assert.equal(bad.startTime, undefined);
  assert.equal(good.teacherName, 'Mona');
  assert.equal(good.periodNumber, 3);
  assert.equal(good.startTime, '09:00');
  const req = school.termVisitPlannerSettings.requirements[0];
  assert.equal(req.teacherName, '');
  assert.equal(req.requiredVisitsCount, 0);
  assert.equal(req.completedVisitsCount, 2);
  assert.equal(req.isSatisfied, false);
}

// 5) schoolLogoUrl scheme/size rule (javascript:/huge dropped, https kept).
{
  assert.equal(
    (sanitizeSchoolSettings({ schoolLogoUrl: 'javascript:alert(1)' }) as any).schoolLogoUrl,
    undefined);
  assert.equal(
    (sanitizeSchoolSettings({ schoolLogoUrl: 'https://example.com/logo.png' }) as any).schoolLogoUrl,
    'https://example.com/logo.png');
}

console.log('review23Round6SettingsBackupSupervision20261221: all assertions passed');
