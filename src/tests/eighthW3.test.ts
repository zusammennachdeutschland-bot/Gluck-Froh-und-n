/**
 * Eighth-review W3 (components B) fixes — regression pins.
 * Mostly SOURCE pins (React components are not renderable under tsx);
 * behaviour pins for the pure week-grouping + staff-attendance period
 * helpers. Run: ./node_modules/.bin/tsx src/tests/eighthW3.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractWeeksFromVisits } from '../utils/termVisitPrintUtils';
import { isDateInCurrentWeek, isDateInCurrentMonth } from '../utils/staffAttendanceUtils';
import { formatLocalDate } from '../utils/timeUtils';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const src = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log('--- Eighth W3 (S8-90..98, S8-158..163) ---');

check('S8-90 HOD schedule import: exact match only, ambiguous skipped', () => {
  const s = src('src/components/HodHubView.tsx');
  assert.ok(!s.includes('t.name.includes(teacherName)'), 'substring match removed');
  assert.ok(s.includes('exactMatches.length === 1'));
  assert.ok(s.includes('Ambiguous/duplicate teacher skipped'));
});

check('S8-91 HOD student import: dedupe + reject incomplete, no invented defaults', () => {
  const s = src('src/components/HodStudentsView.tsx');
  assert.ok(s.includes('skippedDuplicates') && s.includes('skippedIncomplete'));
  assert.ok(s.includes('seenKeys.has(key)'));
  const importBlock = s.slice(s.indexOf('handleParseAndImportPastedJson'));
  assert.ok(!importBlock.includes("|| 'طالب جديد'"), 'no invented name in import');
  assert.ok(!importBlock.includes(": '10A'"), 'no invented 10A in import');
});

check('S8-92 Arabic certificate does not overwrite Latin certificateName', () => {
  const s = src('src/components/certificates/CreateCertificateModal.tsx');
  assert.ok(s.includes("(language === 'en' || language === 'de') && trimmedCertName && trimmedCertName !== selectedStudent.certificateName"));
});

check('S8-93 bulk certs + gender assign exclude deleted; real issue count', () => {
  const bulk = src('src/components/certificates/BulkCertificateModal.tsx');
  // Pin updated: isCertificateRecordGone covers deleted/archived variants — stronger.
  assert.ok(bulk.includes('isCertificateRecordGone(s)'));
  assert.ok(bulk.includes('selectedInGroupCount'));
  assert.ok(bulk.includes('effectiveGroupId'));
  const qg = src('src/components/QuickGenderAssignModal.tsx');
  // Pin updated: isGoneEntityRow covers deleted/archived variants — stronger.
  assert.ok(qg.includes('!isGoneEntityRow(s)'));
});

check('S8-94 group analytics uses canonical fields, excludes deleted/archived', () => {
  const s = src('src/components/GroupAnalyticsModal.tsx');
  // Integrator finisher: canonical type/mode + isGone22 (deleted/archived) pins.
  assert.ok(s.includes('normTok22(g?.type) || normTok22(g?.mode)'));
  assert.ok(s.includes('lesson.report?.studentAttendance'));
  assert.ok(s.includes('lesson.report?.attendanceStatus'));
  assert.ok(s.includes('money22(pay.amountPaid)'));
  assert.ok(s.includes('!isGone22(g)'));
  assert.ok(!s.includes("return g?.mode === 'online'"));
});

check('S8-95 QR scan in-flight guard + stop at first code', () => {
  const s = src('src/components/sync/PairingWizard.tsx');
  assert.ok(s.includes('scanInFlight') && s.includes('scanHandled'));
});

check('S8-96 stage report approval does not mark sent; dispatch actions do', () => {
  const s = src('src/components/StageCommunicationView.tsx');
  const dispatch = s.slice(s.indexOf('const handleDispatchReport'), s.indexOf('const handleDownloadPdf'));
  assert.ok(!dispatch.includes('weeklyReportSent: true'), 'approval must not mark sent');
  assert.ok(!dispatch.includes('reportedAsResolved: true'));
  assert.ok(s.includes('markReportItemsSent(record)'));
  assert.ok(s.includes('اعتماد وأرشفة التقرير'));
});

check('S8-97 lesson-notes picker reads gradeClass with legacy fallback', () => {
  const s = src('src/components/SchoolLessonNotesModal.tsx');
  assert.ok(s.includes('h.gradeClass || h.className'));
});

check('S8-98 monthly calendar export excludes cancelled/deleted', () => {
  const s = src('src/components/ExportMonthlyCalendarModal.tsx');
  // Integrator finisher: boolish22/normTok22 form; cancelled/deleted still excluded.
  // Pin updated: isGone22 covers deleted/archived tombstone variants — stronger.
  assert.ok(s.includes("isGone22(l) || normTok22(l.status) === 'cancelled'"));
  assert.ok(s.includes('!isGone22(g)'));
});

check('S8-158 draft group does not override opening group', () => {
  const s = src('src/components/AddStudentModal.tsx');
  assert.ok(s.includes('!initialGroupId && draft.groupId'));
  assert.ok(s.includes('!initialGroupId && draft.grade'));
});

check('S8-159 Arabic edit preserves manual Latin correction', () => {
  const s = src('src/components/AddStudentModal.tsx');
  assert.ok(s.includes('lastAutoCertNameRef'));
  assert.ok(s.includes('certificateName === lastAutoCertNameRef.current'));
});

check('S8-160 batch contacts marked saved only on full success', () => {
  const s = src('src/components/ContactsUnificationModal.tsx');
  assert.ok(s.includes('res.failedCount === 0 && res.createdCount >= itemsToCreate.length'));
});

check('S8-161 visit planner week key includes start date; toggle matches gradeClass', () => {
  const s = src('src/components/TermVisitPlannerView.tsx');
  assert.ok(s.includes('(${firstDateStr})'));
  assert.ok(s.includes('v.gradeClass === slot.gradeClass'));
  const util = src('src/utils/termVisitPrintUtils.ts');
  assert.ok(util.includes('weekStart'));
  assert.ok(util.includes('targetWeekStart'));
});

check('S8-161 behaviour: same week number in different years stays separate', () => {
  // Sundays 2025-12-28 and 2026-12-27 are both "week 53"-ish by the
  // legacy numbering; date-keyed grouping must keep them apart.
  const weeks = extractWeeksFromVisits(
    [{ date: '2025-12-29' }, { date: '2026-12-28' }],
    false,
    '2025-12-28',
    '2026-12-31'
  );
  const keys = weeks.map(w => w.weekKey);
  assert.equal(new Set(keys).size, keys.length, 'week keys unique');
  assert.ok(keys.some(k => k.includes('(2025-12-28)')), `has 2025 week: ${keys.join(',')}`);
  assert.ok(keys.some(k => k.includes('(2026-12-27)')), `has 2026 week: ${keys.join(',')}`);
});

check('S8-162 trash individual permanent delete confirms first', () => {
  const s = src('src/components/RecentlyDeletedModal.tsx');
  assert.ok(s.includes('confirmPermanentDelete'));
  assert.ok(!s.includes("onClick={() => permanentlyDeleteItem("));
});

check('S8-163 staff attendance print document + period-filtered logs', () => {
  const s = src('src/components/DetailedStaffAttendanceModal.tsx');
  assert.ok(!s.includes('const handlePrint = () => {\n    window.print();'));
  assert.ok(s.includes("window.open('', '_blank')"));
  assert.ok(s.includes("activeRange === 'this_week' && !isDateInCurrentWeek(r.date)"));
  assert.ok(s.includes("activeRange === 'this_month' && !isDateInCurrentMonth(r.date)"));
});

check('S8-163 behaviour: period helpers classify today correctly', () => {
  const today = formatLocalDate(new Date());
  assert.equal(isDateInCurrentWeek(today), true);
  assert.equal(isDateInCurrentMonth(today), true);
  assert.equal(isDateInCurrentMonth('2000-01-15'), false);
});

console.log(`\n${passed} checks passed`);
