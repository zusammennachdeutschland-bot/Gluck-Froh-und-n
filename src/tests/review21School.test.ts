import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeIcsText, escapeCsvCell } from '../utils/exportUtils';
import { icsEndAfterStart, sanitizeIcsUid, formatIcsEventBlock, generateMonthlySchoolScheduleIcsEvents } from '../utils/schoolScheduleIcsUtils';
import { sanitizeCertificateFilename, dataUrlToBlob } from '../utils/certificateExportUtils';
import { sanitizeModernCssColors } from '../utils/html2canvasColorSanitize';

// Review21 Team 9 SCHOOL/HOD/CERTIFICATES/EXPORTS
// Run: TZ=Africa/Cairo npx tsx src/tests/review21School.test.ts
console.log('--- Running Review21 School Tests ---');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
let passed = 0;
function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve().then(fn).then(() => {
    passed++;
    process.stdout.write(`✓ ${name}\n`);
  });
}

await check('ICS text: lone CR cannot inject property lines', () => {
  assert.equal(escapeIcsText('a\rb'), 'a\\nb');
  assert.equal(escapeIcsText('a\r\nb\nc'), 'a\\nb\\nc');
  assert.ok(!escapeIcsText('x\rDTSTART:evil').includes('\r'));
});

await check('CSV: pipe formula guard', () => {
  assert.ok(escapeCsvCell('|2+2').includes("'|2+2"));
  assert.ok(escapeCsvCell('=SUM(A1)').includes("'=SUM"));
});

await check('ICS overnight end rolls to next date, typo end keeps +45m', () => {
  assert.equal(icsEndAfterStart('20261219T233000', '20261219T001500'), '20261220T001500');
  assert.equal(icsEndAfterStart('20261231T233000', '20261231T000000'), '20270101T000000');
  assert.equal(icsEndAfterStart('20261219T100000', '20261219T090000'), '20261219T104500');
  assert.equal(icsEndAfterStart('20261219T100000', '20261219T104500'), '20261219T104500');
  // 23:50 + 45m fallback must also roll the date, not wrap same-day.
  assert.equal(icsEndAfterStart('20261219T235000', '20261219T235000'), '20261220T003500');
});

await check('ICS UID sanitized in event block', () => {
  assert.equal(sanitizeIcsUid('a\nDTSTART:x@y'), 'a_DTSTART:x@y'); // colon is legal inside the value
  const lines = formatIcsEventBlock({
    uid: 'bad\nUID:injected@x', summary: 's', description: '', location: '',
    startDT: '20261219T100000', endDT: '20261219T104500',
  } as any);
  assert.ok(lines.every(l => !l.includes('\n')));
  assert.equal(lines.filter(l => l.startsWith('UID:')).length, 1);
});

await check('certificate filename sanitizer', () => {
  assert.equal(sanitizeCertificateFilename('Ahmed/Mohamed: 5A', 'pdf'), 'Ahmed_Mohamed__5A.pdf');
  assert.equal(sanitizeCertificateFilename('..\\evil', 'png'), '_evil.png');
  assert.equal(sanitizeCertificateFilename('CON', 'pdf'), 'CON_cert.pdf');
  assert.equal(sanitizeCertificateFilename('name...   ', 'pdf'), 'name.pdf');
  const longArabic = sanitizeCertificateFilename('شهادة تقدير '.repeat(40), 'pdf');
  assert.ok(new TextEncoder().encode(longArabic).length <= 200, 'byte-capped');
  assert.ok(longArabic.endsWith('.pdf'));
});

await check('dataUrlToBlob: non-base64 decodes, invalid throws (no 0-byte success)', async () => {
  const blob = dataUrlToBlob('data:text/plain,hello%20world');
  assert.equal(await blob.text(), 'hello world');
  assert.throws(() => dataUrlToBlob('not-a-data-url'));
  assert.throws(() => dataUrlToBlob('data:image/png;base64,%%%invalid%%%'));
});

await check('modern colors in border-image/mask baked for html2canvas', () => {
  const out = sanitizeModernCssColors('linear-gradient(oklch(0.7 0.15 30), red)');
  assert.ok(!out.includes('oklch('), out);
  const src = read('src/utils/html2canvasColorSanitize.ts');
  for (const prop of ['border-image-source', 'mask-image', '-webkit-mask-image', 'text-decoration']) {
    assert.ok(src.includes(`'${prop}'`), prop);
  }
});

await check('school export: HOD scope normalizes to my_schedule', () => {
  const src = read('src/components/SchoolScheduleExportModal.tsx');
  assert.ok(src.includes("e.target.value === 'hod' ? 'my_schedule'"));
  const ics = read('src/utils/schoolScheduleIcsUtils.ts');
  assert.ok(ics.includes("exportTeacherId !== 'hod'"), 'legacy HOD identity kept for hod scope');
  assert.ok(ics.includes('seenCustomIds') && ics.includes('seenRecurringCustomIds'), 'duplicate custom UIDs deduped');
});

await check('teacher attendance: dynamic periods + double-cover guard', () => {
  const src = read('src/components/TeacherAttendanceModal.tsx');
  assert.ok(src.includes('maxPeriodNumber'));
  assert.ok(src.includes('{periodOptions.map(p => ('));
  assert.ok(!src.includes('{[1, 2, 3, 4, 5, 6, 7, 8].map'));
  assert.ok(src.includes('seenCover') && src.includes('doubleCover'));
  assert.ok(src.includes('originRevision: editingRecord?.originRevision || now'));
});

await check('HOD hub: originRevision bump, custom-session time, import guards, clipboard', () => {
  const src = read('src/components/HodHubView.tsx');
  assert.ok((src.match(/originRevision: nowTime/g) || []).length >= 2, 'edit + delete bump');
  assert.ok(src.includes('customEndTime <= customStartTime'));
  assert.ok(src.includes("importScope === 'single' && !selectedTeacherForImport"));
  assert.ok(!src.includes('navigator.clipboard.writeText'), 'no false-success clipboard');
  for (const f of ['HodStudentsView.tsx', 'HodFamiliesView.tsx']) {
    assert.ok(!read(`src/components/${f}`).includes('navigator.clipboard.writeText'), f);
  }
});

await check('stage: no substring grade leak, fresh manager, download success gate', () => {
  const src = read('src/components/StageCommunicationView.tsx');
  assert.ok(!src.includes('clsLower.includes(gradeNum.toString())'));
  assert.ok(src.includes('stageManagers.find(m => m.id === prev?.id)'));
  assert.ok(src.includes('if (result?.success)'));
});

await check('complaints visit selection keyed by ids; action plans guards', () => {
  const c = read('src/components/ComplaintsSystemView.tsx');
  assert.ok(c.includes('availableVisitsForReport.map(v => v.id).join'));
  const a = read('src/components/ActionPlansView.tsx');
  assert.ok(a.includes('(!selectedStudent && formStudentId !== editingPlan?.studentId)'), 'create+edit fabrication guard');
  assert.ok(a.includes('Math.max(0, ...(plan.weeklyLogs || [])'));
  assert.ok(a.includes('(plan.weaknessAreas || [])'));
});

await check('term visit planner guards', () => {
  const src = read('src/components/TermVisitPlannerView.tsx');
  assert.ok(src.includes("editingVisit.status === 'completed'"));
  assert.ok(src.includes('manualTargetDayDateStr < startDate'));
  assert.ok(src.includes('t.isActive !== false'));
});

await check('certificates: counts, deleted, latin name, instructor, bulk guard', () => {
  const center = read('src/components/certificates/CertificateCenter.tsx');
  assert.ok(center.includes('countableStudents'));
  assert.ok(center.includes('activeGroups'));
  const create = read('src/components/certificates/CreateCertificateModal.tsx');
  // Stale pin 2026-12-21: isCertificateRecordGone covers deleted/archived
  // flag+stamp+status variants, stronger than raw !s.deleted && s.status.
  assert.ok(create.includes('students.filter(s => !isCertificateRecordGone(s))'));
  assert.ok(create.includes("language === 'ar'\n          ? (selectedStudent.certificateName"));
  // Integrator: currentTeacherName joined the fallback chain.
  assert.ok(create.includes("instructorName.trim() || currentTeacherName || profile.displayName"));
  const bulk = read('src/components/certificates/BulkCertificateModal.tsx');
  assert.ok(bulk.includes('issuingRef'));
  const exp = read('src/utils/certificateExportUtils.ts');
  assert.ok(exp.includes("String(cert.id || '').slice(-4)"), 'missing id cannot abort batch');
  assert.ok(exp.includes('img.naturalWidth > 0'), 'waits for real logo pixels');
});

await check('school schedule copy-day mirrors + import guards; settings validation', () => {
  const src = read('src/components/SchoolScheduleView.tsx');
  assert.ok(src.includes('!r.customSessionId'), 'mirrors stripped from copy');
  assert.ok(src.includes('syncCustomSessionMirrors(updatedSchedule'));
  assert.ok(src.includes('customEndTime <= customStartTime'));
  assert.ok(src.includes('Array.isArray(parsed)'));
  const settings = read('src/components/SchoolSettingsSection.tsx');
  assert.ok(settings.includes('generalDeparture <= generalArrival'));
  assert.ok(settings.includes('stageManagers.some(m => m.id === newSecManagerId)'));
});

await check('detailed attendance print language + all-range title; today notes key', () => {
  const src = read('src/components/DetailedStaffAttendanceModal.tsx');
  assert.ok(src.includes('printLang'));
  assert.ok(src.includes("activeRange === 'this_month'"));
  const today = read('src/components/SchoolTodayCard.tsx');
  assert.ok(today.includes('periodNumber}|${item.period.startTime}'));
});

await check('crossC: cert filename ext cannot carry a path; emoji truncation is surrogate-safe', () => {
  assert.equal(sanitizeCertificateFilename('cert', 'x/y'), 'cert.xy');
  assert.equal(sanitizeCertificateFilename('cert', '../../evil'), 'cert.evil');
  const longEmoji = sanitizeCertificateFilename('🎓'.repeat(80), 'pdf');
  assert.ok(new TextEncoder().encode(longEmoji).length <= 200);
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(longEmoji), 'no lone surrogate');
});

await check('crossC: dataUrlToBlob empty payload throws; base64 with params decodes', async () => {
  assert.throws(() => dataUrlToBlob('data:image/png;base64,'));
  assert.throws(() => dataUrlToBlob('data:text/plain,'));
  const blob = dataUrlToBlob('data:text/plain;base64;charset=utf-8,aGVsbG8=');
  assert.equal(await blob.text(), 'hello');
});

await check('crossC: ICS UIDs unique after sanitization collision (a b vs a_b)', () => {
  const presence: any = {};
  for (let d = 0; d < 7; d++) presence[String(d)] = { active: true, arrivalTime: '07:30', departureTime: '14:30' };
  const settings: any = {
    presence,
    schedule: {},
    customTimedSessions: [
      { id: 'a b', teacherId: 'hod', dayKey: '5', subjectName: 'Deutsch', className: '5C', startTime: '15:00', endTime: '16:00' },
      { id: 'a_b', teacherId: 'hod', dayKey: '5', subjectName: 'Deutsch', className: '5D', startTime: '17:00', endTime: '18:00' },
    ],
  };
  const out = generateMonthlySchoolScheduleIcsEvents(settings, 2026, 11, {});
  const uids = out.icsLines.filter(l => l.startsWith('UID:'));
  assert.equal(new Set(uids).size, uids.length, `duplicate UIDs: ${uids.join(' | ')}`);
  assert.ok(uids.length >= 8);
});

await check('crossC: attendance cap/dup-blank, bulk guard reset, grade leaks, import/action guards', () => {
  const att = read('src/components/TeacherAttendanceModal.tsx');
  assert.ok(att.includes('Math.min(\n    32,'), 'period options capped');
  assert.ok(att.includes('const dupPeriod = replacementAssignments'), 'dup period checks blank-cover rows');
  const bulk = read('src/components/certificates/BulkCertificateModal.tsx');
  assert.ok(bulk.includes('handleGenerateBulkInner') && bulk.includes('issuingRef.current = false;\n      setValidationError('), 'bulk guard resets on throw');
  const stage = read('src/components/StageCommunicationView.tsx');
  assert.ok(stage.includes('(? !\\s*عشر)'.replace(' ', '')), 'grade 12 arabic does not add grade 2');
  const complaints = read('src/components/ComplaintsSystemView.tsx');
  assert.ok(complaints.includes('gradeNumbersOf'), 'complaints exact grade match');
  assert.ok(!complaints.includes("g.includes(num)"), 'no substring grade leak');
  const sched = read('src/components/SchoolScheduleView.tsx');
  assert.ok(sched.includes("typeof firstPeriodStart !== 'string'"), 'numeric firstPeriodStart guarded');
  const plans = read('src/components/ActionPlansView.tsx');
  assert.ok(plans.includes('formStudentId !== editingPlan?.studentId'), 'edit re-point guard');
  const svc = read('src/services/schoolScheduleExportService.ts');
  assert.ok(svc.includes('d + 1440 <= 720'), 'overnight export duration');
});

console.log(`--- Review21 School: ${passed} checks passed ---`);
