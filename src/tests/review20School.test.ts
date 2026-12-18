import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pdfImageSliceOffsets, customSessionBelongsToTeacher, getCustomSessionsForPeriod, calculatePeriodsTimings, getActiveSchoolDayKeys } from '../utils/schoolUtils';
import { calculateStaffAttendanceMetrics, calculateTeacherDisciplineScore } from '../utils/staffAttendanceUtils';
import { getCurrentComplaintMonth, complaintTermForMonth } from '../components/ComplaintsSystemView';
import { complaintMonthLabelAr } from '../utils/printComplaintUtils';
import { generateActionPlansReportHtml } from '../utils/printObservationUtils';
import { getMasterScheduleDays } from '../services/masterScheduleExportService';
import { buildSchoolScheduleExportModel } from '../services/schoolScheduleExportService';
import { buildCertificateDownloadFilename } from '../utils/certificateExportUtils';

// Review20 Pass1 SCHOOL/Print — 15 fixes. Run: npx tsx src/tests/review20School.test.ts
console.log('--- Running Review20 School/Print Tests ---');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// #3/#4/#5/#13 pagination offsets: tall image slices, never squashes/clips
check('pdfImageSliceOffsets paginates tall canvases', () => {
  assert.deepEqual(pdfImageSliceOffsets(297, 297), [0]);
  assert.deepEqual(pdfImageSliceOffsets(200, 297), [0]);
  assert.deepEqual(pdfImageSliceOffsets(600, 297), [0, -297, -594]);
  assert.deepEqual(pdfImageSliceOffsets(0, 297), [0]);
});
check('stage/action/master/school/term PDFs use slice pagination', () => {
  const obs = read('src/utils/printObservationUtils.ts');
  assert.ok(obs.includes('pdfImageSliceOffsets(imgHeight, pdfHeight)'), 'stage follow-up paginates');
  assert.ok(obs.includes('pdfImageSliceOffsets(imgHeight, pageHeight)'), 'action plans paginate');
  assert.ok(!obs.includes("container.style.maxHeight = '1123px'"), 'no fixed-height clip on stage PDF');
  assert.ok(!obs.includes("container.style.overflow = 'hidden'"), 'no overflow-hidden clip on stage PDF');
  const master = read('src/services/masterScheduleExportService.ts');
  assert.ok(master.includes('pdfImageSliceOffsets(imgHeight, pageHeight)'), 'master paginates');
  assert.ok(!master.includes('addImage(imgData, \'JPEG\', 0, 0, pageWidth, pageHeight'), 'master no squash');
  const school = read('src/services/schoolScheduleExportService.ts');
  assert.ok(school.includes('pdfImageSliceOffsets(imgHeight, pageHeight)'), 'school schedule paginates');
  const term = read('src/utils/termVisitPrintUtils.ts');
  assert.ok(term.includes('addSheetContainer'), 'term sheets share natural-height renderer');
  assert.ok(term.includes('Math.max(1485, sheetContainer.scrollHeight'), 'term sheet natural height');
  assert.ok(!term.includes('height: 1485 }'), 'no fixed 1485 capture');
});

// #1/#14 complaints month/term
check('new complaint month defaults to current month', () => {
  assert.equal(getCurrentComplaintMonth(new Date(2026, 11, 17)), 'December');
  assert.equal(getCurrentComplaintMonth(new Date(2026, 9, 1)), 'October');
  assert.equal(getCurrentComplaintMonth(new Date(2026, 0, 15)), 'January');
  const src = read('src/components/ComplaintsSystemView.tsx');
  assert.ok(!src.includes("setFormMonth('October')"), 'no hardcoded October on add');
  assert.ok(src.includes('const effectiveMonth = monthFilter'), 'monthly dispatch is one month');
  assert.ok(src.includes("c.month === effectiveMonth"), 'monthly filters to that month');
  assert.ok(src.includes('complaintTermForMonth'), 'pass2: monthly term derived from month/data');
  assert.ok(!src.includes("month: monthFilter !== 'all' ? monthFilter : 'أكتوبر'"), 'no hardcoded October title');
  assert.equal(complaintMonthLabelAr('December'), 'ديسمبر');
  assert.equal(complaintMonthLabelAr('October'), 'أكتوبر');
});

// #2 attendance rate follows selected period; #11 zero-minute score
check('attendance rate reflects month/all, not only current week', () => {
  const teachers: any[] = [{ id: 't1', name: 'Teacher One', isActive: true, stage: 'Primary' }];
  const settings: any = { presence: { '0': { active: true }, '1': { active: true }, '2': { active: true }, '3': { active: true }, '4': { active: true }, '5': { active: false }, '6': { active: false } } };
  // Find a school day 35-45 days ago (always a previous month).
  let absenceDate = '';
  for (let back = 35; back <= 45; back++) {
    const d = new Date(); d.setDate(d.getDate() - back);
    if (d.getDay() <= 4) { absenceDate = iso(d); break; }
  }
  assert.ok(absenceDate);
  const records: any[] = [{ id: 'r1', teacherId: 't1', teacherName: 'Teacher One', date: absenceDate, type: 'absence', absenceScope: 'full_day', absenceStatus: 'unexcused', reason: 'x', stageName: 'Primary' }];
  const week = calculateStaffAttendanceMetrics(records, teachers, settings, 'this_week', 'all');
  const month = calculateStaffAttendanceMetrics(records, teachers, settings, 'this_month', 'all');
  const all = calculateStaffAttendanceMetrics(records, teachers, settings, 'all', 'all');
  assert.equal(week.averageAttendanceRate, 100, 'no absence this week');
  assert.equal(month.averageAttendanceRate, 100, 'no absence this month');
  assert.ok(all.averageAttendanceRate < 100, `all-time rate must drop (got ${all.averageAttendanceRate})`);
  assert.equal(all.totalAbsences, 1);
});
check('zero-minute late/early records do not cut discipline score', () => {
  const recs: any[] = [
    { id: 'a', teacherId: 't1', date: '2026-12-01', type: 'late_arrival', delayMinutes: 0 },
    { id: 'b', teacherId: 't1', date: '2026-12-02', type: 'early_leave', lostMinutes: 0 },
  ];
  assert.equal(calculateTeacherDisciplineScore(recs), 100);
  assert.ok(calculateTeacherDisciplineScore([{ ...recs[0], delayMinutes: 10 }]) < 100);
  const modal = read('src/components/TeacherAttendanceModal.tsx');
  assert.ok(modal.includes("attendanceType === 'late_arrival' && calculatedDelay <= 0"), 'late zero blocked');
  assert.ok(modal.includes("attendanceType === 'early_leave' && calculatedLost <= 0"), 'early zero blocked');
});

// #6 master days from presence
check('master schedule days follow presence settings', () => {
  const settings: any = { presence: { '0': { active: true }, '1': { active: true }, '2': { active: false }, '3': { active: true }, '4': { active: true }, '5': { active: false }, '6': { active: true } } };
  assert.deepEqual(getMasterScheduleDays(settings, false).map(d => d.key), ['0', '1', '3', '4', '6'], 'Sat in, disabled Tue out');
  assert.deepEqual(getMasterScheduleDays({} as any, false).map(d => d.key), ['0', '1', '2', '3', '4'], 'default Sun-Thu');
});

// #7 HOD custom session ownership (legacy profile.id + creation + consumers)
check('legacy profile.id custom sessions belong to hod, staff sessions do not', () => {
  const legacy: any = { id: 'c1', teacherId: 'profile-uuid', dayKey: '0', startTime: '08:00', endTime: '08:45', className: '5A' };
  const staff: any = { ...legacy, id: 'c2', teacherId: 't1' };
  // Pass2 #4: legacy counts as hod ONLY when positively identified.
  assert.equal(customSessionBelongsToTeacher(legacy, 'hod', ['hod', 't1'], { legacyIds: ['profile-uuid'] }), true);
  assert.equal(customSessionBelongsToTeacher(legacy, 'hod', ['hod', 't1']), false, 'unknown id is not hod');
  assert.equal(customSessionBelongsToTeacher({ ...legacy, teacherName: 'HOD Name' }, 'hod', ['hod', 't1'], { names: ['hod name'] }), true);
  assert.equal(customSessionBelongsToTeacher(staff, 'hod', ['hod', 't1'], { legacyIds: ['profile-uuid'] }), false);
  assert.equal(customSessionBelongsToTeacher(staff, 't1', ['hod', 't1']), true);
  const periods = calculatePeriodsTimings({ periodsCount: 7, firstPeriodStart: '08:00', defaultDuration: 45, customDurations: {} } as any);
  assert.equal(getCustomSessionsForPeriod([legacy, staff], '0', 1, periods, 'hod', ['hod', 't1'], { legacyIds: ['profile-uuid'] }).length, 1);
  assert.equal(getCustomSessionsForPeriod([legacy, staff], '0', 1, periods, 'hod', ['hod', 't1']).length, 0, 'deleted-teacher session not in hod column');
  const view = read('src/components/SchoolScheduleView.tsx');
  assert.ok(view.includes("const teacherId = 'hod';"), 'new sessions saved as hod');
  assert.ok(!view.includes("const teacherId = profile?.id || 'hod';"), 'no profile.id sessions');
  const hub = read('src/components/HodHubView.tsx');
  assert.ok((hub.match(/customSessionBelongsToTeacher\(s, teacherId/g) || []).length >= 3, 'HOD panels use ownership helper');
});

// #7 leak + #12 unmatched duplicates in personal export model
check('personal export: no other-teacher leak, no unmatched duplication/double-count', () => {
  const settings: any = {
    presence: { '0': { active: true, arrivalTime: '07:30', departureTime: '14:30' } },
    periodSettings: { periodsCount: 7, firstPeriodStart: '08:00', defaultDuration: 45, customDurations: {} },
    schedule: { '0': [] },
    teachers: [{ id: 'hod', name: 'HOD' }, { id: 't1', name: 'Staff' }],
    customTimedSessions: [
      { id: 'a', teacherId: 'hod', dayKey: '0', startTime: '14:30', endTime: '15:15', className: '5A', subjectName: 'Deutsch' },
      { id: 'b', teacherId: 'hod', dayKey: '0', startTime: '14:30', endTime: '16:00', className: '6B', subjectName: 'Deutsch' },
      { id: 'c', teacherId: 't1', dayKey: '0', startTime: '14:30', endTime: '15:15', className: 'OTHER', subjectName: 'Deutsch' },
      { id: 'd', teacherId: 'profile-uuid', dayKey: '0', startTime: '16:30', endTime: '17:15', className: '7C', subjectName: 'Deutsch' },
    ],
  };
  const model = buildSchoolScheduleExportModel(settings, { id: 'profile-uuid', displayName: 'HOD', language: 'en' } as any, { language: 'en' });
  assert.equal(model.stats.totalWeeklyLessons, 3, '2 hod unmatched + 1 legacy, staff excluded, no double count');
  const allCells = Object.values(model.cellsByPeriod).flatMap(dayCells => Object.values(dayCells).map(c => c.className || ''));
  assert.ok(!allCells.some(c => c.includes('OTHER')), 'other teacher custom must not leak');
  const slotA = allCells.find(c => c.includes('5A')) || '';
  assert.ok(!slotA.includes('6B'), 'same-start different-end sessions stay in separate rows');
});

// #8 stage manager name printed (complaints + action plans), escaped
check('stage manager name prints in complaints and action plans', () => {
  const complaint = read('src/utils/printComplaintUtils.ts');
  assert.ok(complaint.includes("escapeHtml(stageManagerName || '..................................')"), 'complaint header name');
  assert.ok(complaint.includes('أ/ ${escapeHtml(stageManagerName)}'), 'complaint signature name');
  const html = generateActionPlansReportHtml([], { hodName: 'HOD', departmentName: 'German', currentTerm: 'Term 1' } as any,
    { stageManagerName: 'Mgr <b>X</b>', stageName: 'Primary' });
  assert.ok(html.includes('Mgr &lt;b&gt;X&lt;/b&gt;'), 'action plans manager name, escaped');
  assert.ok(!html.includes('Mgr <b>X</b>'), 'no raw HTML injection');
});

// #9 detailed attendance print detail
check('detailed attendance print includes reason/details/localized type', () => {
  const src = read('src/components/DetailedStaffAttendanceModal.tsx');
  assert.ok(src.includes('escapeHtml(r.reason'), 'reason printed');
  assert.ok(src.includes('escapeHtml(details.join'), 'details printed');
  assert.ok(src.includes('escapeHtml(typeLabel)'), 'localized type printed');
  assert.ok(!src.includes('<td>${escapeHtml(r.type)}</td>'), 'no raw enum');
  assert.ok(src.includes('replacementAssignments'), 'substitutes in print');
});

// #10 roster copy gender counts filtered
check('roster copy counts genders from filtered students', () => {
  const src = read('src/components/HodStudentsView.tsx');
  assert.ok(src.includes('filteredStudents.filter(s => s.gender'), 'filtered gender counts');
  assert.ok(src.includes('${filteredBoys} Boys'), 'copy text uses filtered boys');
});

// #15 certificate filename uniqueness
check('certificate download filename carries id suffix + timestamp', () => {
  const name = buildCertificateDownloadFilename({ recipientName: 'A B', title: 'German A1', id: 'cert-xyz1234' } as any);
  assert.match(name, /^A_B_German_A1_1234_\d{8}_\d{9}$/);
  assert.notEqual(name, 'A_B_German_A1');
  const src = read('src/utils/certificateExportUtils.ts');
  assert.ok((src.match(/buildCertificateDownloadFilename\(cert\)/g) || []).length >= 2, 'PDF + image use it');
});

// Pass2 #8 HOD grids days = presence days (incl Sat), same helper as Master
check('pass2: active school days include enabled Fri/Sat', () => {
  const settings: any = { presence: { '0': { active: true }, '1': { active: true }, '2': { active: true }, '3': { active: true }, '4': { active: true }, '5': { active: true }, '6': { active: true } } };
  assert.deepEqual(getActiveSchoolDayKeys(settings), ['0','1','2','3','4','5','6']);
  assert.deepEqual(getActiveSchoolDayKeys({} as any), ['0','1','2','3','4']);
  const hub = read('src/components/HodHubView.tsx');
  assert.ok(hub.includes('activeDayKeys.filter'), 'matrix/timeline use presence days');
  assert.ok(!hub.includes("['0','1','2','3','4']"), 'no hard-coded Sun-Thu grid');
  assert.ok(hub.includes('hodIdentity'), 'hub passes positive hod identity');
});

// Pass2 #9 complaints term for month + empty monthly guard
check('pass2: complaint term matches month', () => {
  assert.equal(complaintTermForMonth('December'), 'Term 1');
  assert.equal(complaintTermForMonth('February'), 'Term 2');
  assert.equal(complaintTermForMonth('July'), 'Term 3');
  const src = read('src/components/ComplaintsSystemView.tsx');
  assert.ok(src.includes('لا توجد شكاوى في هذا الشهر'), 'empty monthly report blocked');
});

// Pass2 #10 attendance rate: ancient record cannot hang/dilute
check('pass2: all-time attendance rate capped, ancient record ignored for window', () => {
  const teachers: any[] = [{ id: 't1', name: 'Teacher One', isActive: true, stage: 'Primary' }];
  const settings: any = { presence: { '0': { active: true }, '1': { active: true }, '2': { active: true }, '3': { active: true }, '4': { active: true }, '5': { active: false }, '6': { active: false } } };
  const recent = new Date(); recent.setDate(recent.getDate() - 3);
  while (recent.getDay() > 4) recent.setDate(recent.getDate() - 1);
  const records: any[] = [
    { id: 'old', teacherId: 't1', teacherName: 'Teacher One', date: '1026-01-05', type: 'absence', absenceScope: 'full_day', stageName: 'Primary' },
    { id: 'bad', teacherId: 't1', teacherName: 'Teacher One', date: '2020-02-31', type: 'absence', absenceScope: 'full_day', stageName: 'Primary' },
    { id: 'r1', teacherId: 't1', teacherName: 'Teacher One', date: iso(recent), type: 'absence', absenceScope: 'full_day', stageName: 'Primary' },
  ];
  const started = Date.now();
  const all = calculateStaffAttendanceMetrics(records, teachers, settings, 'all', 'all');
  assert.ok(Date.now() - started < 2000, 'no millennia loop');
  assert.ok(all.averageAttendanceRate < 100, 'recent absence still moves the rate');
});

console.log('All Review20 School/Print tests passed.');
