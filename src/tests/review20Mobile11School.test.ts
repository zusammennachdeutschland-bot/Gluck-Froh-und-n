/**
 * Review20 Mobile UI team 11 — SCHOOL / certificates (mobile width).
 * Defects pinned here:
 * - 8/9-column school tables (complaints, HOD students, staff
 *   attendance) had no horizontal scroll: columns crushed/clipped
 *   on a phone instead of scrolling.
 * - Certificate center actions/subtabs/search and the 24-28px
 *   icon-only export/share/delete buttons were far under 44px;
 *   long group names never truncated (flex + truncate parent).
 * - Certificate preview "large" zoom (min-w-[700px] inside a
 *   flex-centered overflow box) clipped one side unreachable.
 * - HOD tab bar icon tabs were 28x32px with title-only labels.
 * - Several school modal panels had no max-height, so the footer
 *   could sit off-screen on short screens / with the keyboard up.
 * - Filter selects sized to their longest option could overflow.
 * - School schedule custom/empty cells were 36-38px; the ends-at
 *   chip was nowrap inside a ~52px time column.
 * - Stage A4 preview header (title + 4 buttons) overflowed; body
 *   padding p-8 wasted phone width.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
const count = (s: string, re: RegExp) => (s.match(re) || []).length;

const complaints = read('src/components/ComplaintsSystemView.tsx');
const hodStudents = read('src/components/HodStudentsView.tsx');
const staffAttendance = read('src/components/DetailedStaffAttendanceModal.tsx');
const certCenter = read('src/components/certificates/CertificateCenter.tsx');
const certPreview = read('src/components/certificates/CertificatePreviewModal.tsx');
const hodHub = read('src/components/HodHubView.tsx');
const schoolSchedule = read('src/components/SchoolScheduleView.tsx');
const stage = read('src/components/StageCommunicationView.tsx');
const termVisit = read('src/components/TermVisitPlannerView.tsx');
const actionPlans = read('src/components/ActionPlansView.tsx');

// M1: wide tables scroll horizontally at a readable min width.
assert.ok(complaints.includes('max-h-[550px] overflow-auto scrollbar-thin'));
assert.ok(complaints.includes('<table className="w-full min-w-[760px] text-right'));
assert.ok(hodStudents.includes('max-h-[620px] overflow-auto scrollbar-thin'));
assert.ok(hodStudents.includes('<table className="w-full min-w-[680px] text-right'));
assert.ok(staffAttendance.includes('rounded-xl overflow-x-auto shadow-2xs'));
assert.ok(staffAttendance.includes('<table className="w-full min-w-[640px] text-xs'));
assert.equal(count(hodStudents, /min-w-\[44px\] min-h-\[44px\] p-1 hover:/g), 3,
  'HOD student row actions must be 44px targets');

// M2: certificate center targets, truncation, select width.
assert.equal(count(certCenter, /min-h-\[44px\]/g) >= 20, true,
  'certificate center primary/subtab/search/select/honor actions need 44px height');
assert.equal(count(certCenter, /inline-flex items-center justify-center min-w-\[44px\] min-h-\[44px\] p-1 /g), 6,
  'honored cert-row icon actions must be 44px');
assert.equal(count(certCenter, /inline-flex items-center justify-center min-w-\[44px\] min-h-\[44px\] p-1\.5 /g), 7,
  'archive icon actions must be 44px');
// FIX165 M11 P2: dir="auto" so LTR group names are not head-truncated in RTL.
assert.ok(certCenter.includes('<span dir="auto" className="truncate min-w-0 text-start">{grp?.name'));
assert.ok(certCenter.includes('flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-1.5'),
  'archive card footer must wrap instead of clipping the icon row');
assert.ok(!certCenter.includes('className="p-1 text-text-muted'),
  'bare 24px icon buttons remain in CertificateCenter');

// M3: preview zoom-large is scrollable, never flex-center clipped.
assert.ok(certPreview.includes("'w-[700px] max-w-none'"));
assert.ok(!certPreview.includes('min-w-[700px]'));
assert.ok(certPreview.includes('overflow-auto p-2 sm:p-4 md:p-6 flex flex-col'));
assert.ok(certPreview.includes('className={`m-auto shrink-0'));
assert.equal(count(certPreview, /min-h-\[44px\] px-3/g), 5,
  'preview action-bar buttons need 44px height');

// M4: HOD tab bar targets + accessible names.
// CrossF P3-4: tabs are full 44px targets now (was 32x40).
assert.ok(hodHub.includes('min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg'));
assert.ok(hodHub.includes('aria-label={tab.title}'));
assert.ok(hodHub.includes('aria-pressed={isActive}'));

// M5: modal panels cap height and scroll (footer reachable).
assert.ok(hodHub.includes('max-w-sm rounded-xl shadow-xl overflow-y-auto max-h-[90dvh]'));
assert.equal(count(schoolSchedule, /max-h-\[90dvh\] overflow-y-auto/g), 9, 'all 9 school modal panels capped (crossF)');
assert.equal(count(hodStudents, /max-h-\[90dvh\] overflow-y-auto/g), 3);
assert.equal(count(termVisit, /max-h-\[90dvh\] overflow-y-auto/g), 2);
assert.ok(complaints.includes('max-w-lg p-3 shadow-2xl space-y-2 max-h-[90dvh] overflow-y-auto'));
assert.ok(actionPlans.includes('max-w-lg p-3.5 shadow-2xl space-y-2.5 max-h-[90dvh] overflow-y-auto'));

// M6: filter selects cannot overflow their row.
assert.equal(count(termVisit, /min-h-\[44px\] max-w-full min-w-0 px-2 py-1 rounded-lg bg-surface-hover/g), 3);
assert.equal(count(actionPlans, /min-h-\[44px\] max-w-full min-w-0 px-2 py-1 bg-surface-hover/g), 2);
// FIX165 M11 P3-4: group filter gained flex-1 between the size classes.
assert.equal(count(certCenter, /min-h-\[44px\] (flex-1 )?max-w-full min-w-0 bg-surface/g), 3);

// M7: schedule grid cells 44px; ends-at chip stacks on mobile.
assert.ok(schoolSchedule.includes('min-h-[44px] transition-all group/card overflow-hidden'));
assert.ok(!schoolSchedule.includes('min-h-[36px] sm:min-h-[44px]'));
assert.ok(!schoolSchedule.includes('min-h-[38px]'));
assert.ok(schoolSchedule.includes('flex flex-col sm:flex-row items-center justify-center gap-0 sm:gap-0.5'));

// M8: stage preview header wraps; phone padding.
assert.ok(stage.includes('flex flex-wrap items-center justify-between gap-2 shrink-0 no-print'));
assert.ok(stage.includes('className="p-3 sm:p-8 overflow-y-auto flex-1 bg-white"'));
assert.equal(count(stage, /min-h-\[44px\] px-2/g), 4);

console.log('review20Mobile11School: all checks passed');
