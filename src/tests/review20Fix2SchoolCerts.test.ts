// Review20 FIX2 school/certs: crossF (3 P2 + 7 P3) + army25/26 items
// the first fix teams missed (they worked without the army reports).
// NOTE for integrator: register in package.json test chain + coverage.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateTermVisitPlan, getDefaultTermDates } from '../services/termVisitPlannerService';
import { syncCustomSessionMirrors, sanitizeImportedTeacherSchedules } from '../utils/schoolUtils';
import {
  getTeacherStageName, getStageSecretary, calculateTeacherDisciplineScore,
  calculateStaffAttendanceMetrics, autoSuggestReplacements,
} from '../utils/staffAttendanceUtils';
import { findSiblingGroups } from '../components/HodFamiliesView';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

// army25 #4: year digits must not break term matching
ok('default dates: "Term 1 2026" is Term 1, not Term 2', () => {
  const d = getDefaultTermDates('Term 1 2026', new Date(2026, 11, 18));
  assert.equal(d.startDate, '2026-09-15');
  assert.equal(d.endDate, '2027-01-25');
});
ok('completed visit term with years counts toward Term 1', () => {
  const settings: any = {
    presence: {}, periodSettings: { periodsCount: 7, firstPeriodStart: '08:00', defaultDuration: 45, customDurations: {} },
    schedule: {}, teachers: [{ id: 't1', name: 'Ahmed', isActive: true }],
    teacherSchedules: { t1: { '0': [{ periodNumber: 1, className: '5A' }] } },
    customTimedSessions: [],
    visitRecords: [{
      id: 'v1', teacherId: 't1', teacherName: 'Ahmed', className: '5A',
      term: 'الفصل الأول 2026/2027', status: 'completed',
    }],
  };
  const res = generateTermVisitPlan(settings, [], {
    term: 'الفصل الدراسي الأول', startDate: '2026-09-15', endDate: '2027-01-25',
    workingDays: ['0'], visitsPerTeacherPerClass: 1,
  } as any);
  assert.equal(res.requirements[0].completedVisitsCount, 1);
});

// army25 #6: mirror sync strips every location, writes fresh mirror
ok('syncCustomSessionMirrors removes stale mirror everywhere', () => {
  const session: any = {
    id: 'cs1', teacherId: 't2', teacherName: 'Mona', dayKey: '2',
    className: '6B', subjectName: 'Deutsch', startTime: '14:30', endTime: '15:30',
  };
  const stale: any = { id: 'cs1', periodNumber: 0, className: '5A' };
  const out = syncCustomSessionMirrors(
    { '0': [stale] },
    { t1: { '0': [stale] }, hod: { '1': [stale] } },
    session, 'cs1'
  );
  assert.equal(out.schedule['0'].length, 0);
  assert.equal(out.teacherSchedules.t1['0'].length, 0);
  assert.equal(out.teacherSchedules.hod['1'].length, 0);
  assert.equal(out.teacherSchedules.t2['2'][0].className, '6B');
  const del = syncCustomSessionMirrors(out.schedule, out.teacherSchedules, null, 'cs1');
  assert.equal(del.teacherSchedules.t2['2'].length, 0);
});

// army25 #13: AI import sanitize
ok('sanitizeImportedTeacherSchedules coerces/dedupes/drops', () => {
  const { schedules, dropped } = sanitizeImportedTeacherSchedules({
    t1: {
      '0': [
        { periodNumber: '1', className: '5A' },
        { periodNumber: 1, className: '5B' },
        { periodNumber: 99, className: '5C' },
        { periodNumber: 0, className: '5D' },
        'garbage',
      ],
      '9': [{ periodNumber: 1, className: '5A' }],
      '1': 'not-array',
    },
  }, 7);
  assert.equal(schedules.t1['0'].length, 1);
  assert.strictEqual(schedules.t1['0'][0].periodNumber, 1);
  assert.ok(dropped >= 5);
});

// army25 #12: stage/secretary resolution
ok('bare class codes resolve stage; hyphen band finds secretary', () => {
  assert.equal(getTeacherStageName({ id: 'x', name: 'A', assignedClasses: ['7A'] } as any), 'Prep');
  assert.equal(getTeacherStageName({ id: 'x', name: 'A', assignedClasses: ['10B'] } as any), 'Secondary');
  assert.equal(getTeacherStageName({ id: 'x', name: 'A', assignedClasses: ['3C'] } as any), 'Primary');
  const settings: any = {
    stageManagers: [{ id: 'm1', name: 'Mgr', gradeBand: 'Grades 1-3' }],
    stageSecretaries: [{ id: 's1', name: 'Sec', phone: '0100', stageManagerId: 'm1' }],
  };
  assert.equal(getStageSecretary('Primary', settings)?.id, 's1');
});

// army25 #14: future records + substitute fairness
ok('future attendance does not count today', () => {
  const future = new Date(Date.now() + 86400000 * 30);
  const iso = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`;
  const rec: any = { id: 'r1', teacherId: 't1', teacherName: 'A', date: iso, type: 'absence', absenceStatus: 'unexcused' };
  assert.equal(calculateTeacherDisciplineScore([rec]), 100);
  const metrics = calculateStaffAttendanceMetrics([rec], [{ id: 't1', name: 'A', isActive: true } as any], {} as any, 'all');
  assert.equal(metrics.totalAbsences, 0);
});
ok('substitute fairness seeds from recent assignments', () => {
  const teachers: any[] = [
    { id: 'absent', name: 'Absent', isActive: true },
    { id: 'a', name: 'Alpha', isActive: true },
    { id: 'b', name: 'Beta', isActive: true },
  ];
  const settings: any = {
    teacherSchedules: {}, schedule: {},
    staffAttendanceRecords: [{
      id: 'old', teacherId: 'x', date: '2026-12-10', type: 'absence',
      replacementAssignments: [{ periodNumber: 1, className: '5A', replacementTeacherId: 'a' }],
    }],
  };
  const out = autoSuggestReplacements('absent', '0', [{ periodNumber: 1, className: '5A' }], teachers, settings, { date: '2026-12-18' });
  assert.equal(out[0].replacementTeacherId, 'b');
});

// army25 #14: families union-find + dedupe
ok('siblings group across Arabic/English-only names; dup rows deduped', () => {
  const students: any[] = [
    { id: '1', nameAr: 'أحمد محمد علي حسن', nameEn: 'Ahmed Mohamed Ali Hassan', gradeClass: '5A', secondLanguage: 'German' },
    { id: '2', nameAr: '', nameEn: 'Sara Mohamed Ali Hassan', gradeClass: '7A', secondLanguage: 'German' },
    { id: '1', nameAr: 'أحمد محمد علي حسن', nameEn: 'Ahmed Mohamed Ali Hassan', gradeClass: '5A', secondLanguage: 'German' },
  ];
  const groups = findSiblingGroups(students);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].students.length, 2);
});

// Source pins for component-level fixes
ok('crossF P2-1 honored row wraps; P2-2 master print; P2-3 modal dvh', () => {
  const center = src('src/components/certificates/CertificateCenter.tsx');
  assert.ok(center.includes('flex flex-wrap items-center justify-between'));
  assert.ok(center.includes('runCertExport'));
  const modal = src('src/components/SchoolScheduleExportModal.tsx');
  assert.ok(modal.includes('printMasterSchedule'));
  assert.ok(modal.includes("exportScope === 'master' && selectedFormat === 'ics'"));
  const hub = src('src/components/HodHubView.tsx');
  assert.ok(hub.includes('max-h-[90dvh] overflow-y-auto my-auto'));
  assert.ok(!hub.includes('autoFocus'));
});
ok('army25 #5/#7/#8/#9 component fixes present', () => {
  const hub = src('src/components/HodHubView.tsx');
  assert.ok(hub.includes('customTimedSessions: []'));
  assert.ok(hub.includes('syncCustomSessionMirrors'));
  assert.ok(hub.includes('sanitizeImportedTeacherSchedules'));
  const att = src('src/components/TeacherAttendanceModal.tsx');
  assert.ok(att.includes("absenceScope === 'lesson_based'\n      ? [{"));
  assert.ok(att.includes('!editingRecord && secretaryPhone'));
  const comp = src('src/components/ComplaintsSystemView.tsx');
  assert.ok(comp.includes('profileRef'));
  assert.ok(comp.includes('لا توجد شكاوى في هذا الفصل'));
  assert.ok(!comp.includes("gradeClass: formGradeClass || '5A'"));
});
ok('army26 P3-3 pdf share + crossF P3-7 list-style-image', () => {
  const svc = src('src/services/schoolScheduleExportService.ts');
  assert.ok(svc.includes("exportSchoolScheduleAsPdf(settings, profile, options, 'share')"));
  const sanitize = src('src/utils/html2canvasColorSanitize.ts');
  assert.ok(sanitize.includes("'list-style-image'"));
});

console.log(`\n${n} passed`);
