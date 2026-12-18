/**
 * Device bug 2026-12-18 (screenshot 431332_0_5977): Stundenbericht bottom
 * action bar (Abbrechen / Änderungen speichern / Unterricht stornieren)
 * sat raised with a transparent strip and form content peeking below it.
 * Cause: sticky bar inside a scroll container carrying safe-area bottom
 * padding (+ shell bottom inset + gradient fade strip above the bar).
 * Fix: pinned in-flow footer below the scroll area, opaque theme surface,
 * flush bottom carrying the safe-area inset itself (shell flushBottom).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
const modal = read('src/components/LessonControlModal.tsx');
const shell = read('src/shared/components/DrillInPageShell.tsx');

// No sticky bar, no transparent gradient strip anywhere in the report.
assert.ok(!modal.includes('sticky bottom-0'), 'no sticky bottom bar');
assert.ok(!modal.includes('bg-gradient-to-t from-surface to-transparent'), 'no transparent fade strip');

// Footer: in-flow shrink-0, opaque, flush, own safe-area bottom padding.
const footerIdx = modal.indexOf('data-lesson-report-action-bar');
assert.ok(footerIdx > 0, 'action footer exists');
const footerTag = modal.slice(footerIdx, modal.indexOf('>', footerIdx));
assert.ok(footerTag.includes('shrink-0'), 'footer pinned in flow');
assert.ok(footerTag.includes('bg-surface'), 'footer opaque theme background');
assert.ok(!footerTag.includes('bg-transparent') && !footerTag.includes('/'), 'footer not translucent');
assert.ok(
  footerTag.includes('pb-[max(10px,env(safe-area-inset-bottom,10px))]'),
  'footer bottom padding carries the safe-area inset',
);
assert.ok(!footerTag.includes('-mb-') && !footerTag.includes('-mx-'), 'no negative-margin bleed hacks');

// Footer is AFTER the scroll container and the form, inside the page column:
// scroll viewport ends at its top border, content cannot peek below it.
const scrollIdx = modal.indexOf('overflow-y-auto overscroll-contain scroll-pb-4');
const formEndIdx = modal.indexOf('</form>');
assert.ok(scrollIdx > 0 && formEndIdx > scrollIdx, 'scroll area + form present');
assert.ok(footerIdx > formEndIdx, 'footer below/outside the form and scroll area');

// Shell must not add a second bottom inset under the flush footer;
// default (other pages) keeps the shell inset.
assert.ok(modal.includes('flushBottom'), 'lesson report opts into flush bottom');
assert.ok(shell.includes('flushBottom = false'), 'shell default unchanged for other pages');
assert.ok(
  shell.includes("flushBottom ? '' : 'pb-[env(safe-area-inset-bottom,0px)]'"),
  'shell inset only when not flushBottom',
);

// Scroll content: normal bottom padding with footer (last field clears it),
// safe-area padding only when no footer is shown.
assert.ok(modal.includes("showReportSection ? 'pb-4'"), 'scroll pb-4 above footer');
assert.ok(
  modal.includes("'pb-[max(16px,env(safe-area-inset-bottom,16px))]'"),
  'no-footer state still clears the gesture bar',
);

// Same visibility gate for form and footer; validity shared, not duplicated.
assert.equal((modal.match(/showReportSection/g) || []).length >= 3, true, 'shared showReportSection');
assert.equal((modal.match(/const isReportFormValid/g) || []).length, 1, 'single validity definition');

// All three actions + cancel prompt live in the footer, handlers unchanged.
const footer = modal.slice(footerIdx);
assert.ok(footer.includes("'Abbrechen'"), 'Abbrechen in footer');
assert.ok(footer.includes("'Änderungen speichern'"), 'Änderungen speichern in footer');
assert.ok(footer.includes("t('auto_cancel_session')"), 'Unterricht stornieren in footer');
assert.ok(footer.includes('onClick={() => handleSaveReport()}'), 'save handler unchanged');
assert.ok(footer.includes('setShowCancelPrompt(true)'), 'cancel prompt opens from footer');
assert.ok(footer.includes('showCancelPrompt &&'), 'cancel prompt renders inside footer');
assert.ok(footer.includes('min-h-[56px]'), 'large 56px save kept');

console.log('✅ review20DeviceStundenberichtBar: pinned opaque flush footer, no sticky/gradient/gap, safe-area owned by footer.');

// --- Audit expansion (screenshots 431333 + 431334, same day) -------------
// 431333: same Stundenbericht bar, grade numbers peeking — covered above.
// No sticky-bottom action bar remains anywhere in the app.
{
  const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name))
      : e.name.endsWith('.tsx') ? [path.join(dir, e.name)] : []);
  for (const f of walk(path.join(rootDir, 'src'))) {
    assert.ok(!fs.readFileSync(f, 'utf8').includes('sticky bottom-0'),
      `sticky bottom bar must not return: ${path.relative(rootDir, f)}`);
  }
}
// Every drill-in page whose pinned footer carries its own safe-area inset
// opts into flushBottom (no double inset / raised strip under the bar).
for (const rel of [
  'src/components/LessonControlModal.tsx',
  'src/components/ArabicParentReportModal.tsx',
  'src/components/GrainRecordingDetailsSheet.tsx',
  'src/components/GroupProfileModal.tsx',
]) {
  const src = read(rel);
  assert.ok(src.includes('flushBottom'), `${rel}: flushBottom`);
  assert.ok(src.includes('env(safe-area-inset-bottom'), `${rel}: footer carries inset`);
}
// Group profile footer is details-tab only: other tabs' scroll clears inset.
assert.ok(read('src/components/GroupProfileModal.tsx')
  .includes("activeTab === 'details' ? '' : 'pb-[max(14px,env(safe-area-inset-bottom,14px))]'"),
  'group scroll clears gesture bar when footer hidden');
// LessonReminder card+footer double pb-safe-bottom removed (footer carries).
{
  const src = read('src/components/LessonReminderModal.tsx');
  assert.equal((src.match(/pb-safe-bottom/g) || []).length, 1, 'single pb-safe-bottom');
}
// 431334: Unterrichtsbericht teilen row — all actions fit one mobile row.
{
  const src = read('src/components/ArabicParentReportModal.tsx');
  const footer = src.slice(src.indexOf('data-parent-report-action-bar'));
  assert.ok(footer.includes('flex flex-wrap items-center gap-2'), 'footer wraps on mobile');
  assert.equal((footer.match(/order-first basis-full sm:order-none sm:basis-auto flex-1 min-w-0 bg-primary/g) || []).length, 2, 'send full-width first row on mobile, single row sm+');
  assert.ok(footer.includes('min-w-[48px]'), 'back still 48px tappable');
  assert.ok(footer.includes('flex-1 sm:flex-none'), 'back shares second row, truncates if needed');
  assert.ok(!footer.includes('whitespace-nowrap'), 'no nowrap forcing overflow');
  assert.ok(footer.includes("aria-label={_t('العودة إلى التقرير'"), 'back aria-label');
  assert.ok((footer.match(/w-12 h-12 min-h-\[48px\]/g) || []).length >= 3,
    'student/cert/queue icon buttons stay 48px');
}
console.log('✅ audit: no sticky-bottom bars; flushBottom on all safe-area footers; send row fits mobile.');
