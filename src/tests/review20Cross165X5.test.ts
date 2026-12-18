import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// CROSS165 X5 — neighbours of FIX165-K (worship tracker/race/Quran/native)
// and FIX165-O (mobile shell/settings/school layout). NEW items only:
// (1) LTR head-truncation + no-op `ltr`/`dir-ltr` classes O's M11 fix
//     missed in adjacent school/cert files (neither class is defined in
//     index.css or Tailwind — direction never applied);
// (2) uncapped centered dialogs adjacent to O's M10/M12 sheet caps —
//     flex items-center + no max-h clips title/buttons unreachable in
//     landscape / large font;
// (3) prayer home-screen widget text unclamped at its 90dp min height.
// Adhan bell partial untouched. No package.json wiring (integrator).
const here = dirname(fileURLToPath(import.meta.url));
const src = (rel: string) => readFileSync(join(here, '..', rel), 'utf8');
const root = (rel: string) => readFileSync(join(here, '..', '..', rel), 'utf8');
const count = (s: string, re: RegExp) => (s.match(re) || []).length;
console.log('--- review20 cross165 X5 (K/O neighbours) tests ---');

// The no-op classes really are undefined (why dir attr is required).
const css = src('index.css');
assert.ok(!/\.dir-ltr|\.ltr\s*\{/.test(css), 'no .ltr/.dir-ltr rule in index.css');

// (1a) HodStudentsView: EN-name column/delete/prompt/input real dir=ltr.
const hodStudents = src('components/HodStudentsView.tsx');
assert.ok(hodStudents.includes('<td dir="ltr" className="py-1.5 px-3 font-semibold'),
  'nameEn cell dir=ltr (truncate ellipsizes tail, first name survives)');
assert.ok(hodStudents.includes('<div dir="ltr" className="text-text-muted text-left font-semibold">'),
  'delete-dialog nameEn dir=ltr');
assert.equal(count(hodStudents, /dir="ltr"/g), 4, 'cell+delete+prompt+input dir=ltr');
assert.ok(!/[^:]ltr text-left/.test(hodStudents), 'no-op ltr class gone from HodStudentsView');

// (1b) Certificate neighbours: student/bg/course/school names dir=auto.
const bulk = src('components/certificates/BulkCertificateModal.tsx');
assert.ok(bulk.includes('<span dir="auto" className="font-bold text-xs text-text-main truncate text-start min-w-0">{student.name}</span>'),
  'bulk student name dir=auto');
assert.ok(bulk.includes('<span dir="auto" className="block font-bold text-[10px] text-text-main truncate text-start">'),
  'bulk background name dir=auto');
const aiNames = src('components/certificates/AINameTransliterationModal.tsx');
assert.ok(aiNames.includes('<span dir="auto" className="block font-black text-xs text-text-main truncate text-start">{student.name}</span>'),
  'AI-names student name dir=auto');
assert.ok(aiNames.includes('<span dir="auto" className="block text-[10px] text-text-muted truncate text-start">'),
  'AI-names group name dir=auto');
const create = src('components/certificates/CreateCertificateModal.tsx');
assert.ok(create.includes('<span dir="auto" className="block font-black text-[11px] text-text-main truncate text-start">'),
  'create-cert background name dir=auto');
const cert = src('components/certificates/CertificateCenter.tsx');
assert.ok(cert.includes('<span dir="auto" className="block font-black text-xs text-text-main truncate text-start">{cert.courseOrLevelTitle}</span>'),
  'per-student cert course title dir=auto (second course-title site)');
assert.ok(cert.includes('<span dir="auto" className="text-[10px] text-text-muted font-bold truncate min-w-0 flex-1 text-start">'),
  'center/school/instructor name dir=auto');

// (1c) School neighbours: picker name, secretary phone, time ranges.
const notes = src('components/SchoolLessonNotesModal.tsx');
assert.ok(notes.includes('<span dir="auto" className="truncate text-start min-w-0">{st.name}</span>'),
  'lesson-notes student picker name dir=auto');
const hodHub = src('components/HodHubView.tsx');
assert.ok(hodHub.includes('<span dir="ltr">{plan.secretaryPhone}</span>'),
  'secretary phone dir=ltr (icon order preserved)');
assert.ok(hodHub.includes('dir="ltr" className="w-full px-2 py-1 bg-surface border border-surface-border rounded-xl text-[11px]'),
  'secretary phone input dir=ltr');
for (const f of ['components/SchoolScheduleView.tsx', 'components/SchoolSettingsSection.tsx']) {
  const s = src(f);
  assert.ok(s.includes('<span dir="ltr" className="text-xs font-mono font-black text-primary">'),
    `${f} timing range dir=ltr (start-end not bidi-reversed)`);
  assert.ok(!s.includes('dir-ltr'), `${f} no-op dir-ltr gone`);
}

// (2) Uncapped centered dialogs capped + scrollable (92dvh, as O's
// DeleteConfirmModal cap).
assert.equal(count(cert, /max-h-\[92dvh\] overflow-y-auto overscroll-contain/g), 2,
  'cert folder + delete dialogs capped');
const preview = src('components/certificates/CertificatePreviewModal.tsx');
assert.equal(count(preview, /max-h-\[92dvh\] overflow-y-auto overscroll-contain/g), 1,
  'cert preview delete dialog capped');
const attendance = src('components/TeacherAttendanceModal.tsx');
assert.ok(attendance.includes('animate-scale-up max-h-[92dvh] overflow-y-auto overscroll-contain'),
  'teacher-attendance success dialog capped');
assert.equal(count(hodStudents, /my-auto max-h-\[92dvh\] overflow-y-auto overscroll-contain/g), 2,
  'student delete + add/edit sheets capped');

// (3) Prayer widget: every line single-line ellipsized, width-constrained.
const widget = root('android/app/src/main/res/layout/widget_prayer_times.xml');
assert.equal(count(widget, /android:maxLines="1"/g), 4, 'widget 4 lines maxLines=1');
assert.equal(count(widget, /android:ellipsize="end"/g), 4, 'widget 4 lines ellipsize=end');
assert.equal(count(widget, /android:gravity="center"/g), 5, 'widget container+lines centered');

console.log('review20Cross165X5: all checks passed');
