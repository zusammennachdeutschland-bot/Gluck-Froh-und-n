// Center-fix regression (2026-12-03, user screenshots):
// Sheets all over the app sat in the centre of the WHOLE (tall, scrollable)
// tab page instead of the centre of the visible area, and their bottom rows
// were cut off behind the floating dock.
// Root cause: `.animate-tab-switch` (src/App.tsx, the mobile tab wrapper)
// runs `tabSwitchIn` with a `forwards` fill, and its `to` keyframe kept
// `transform: translateY(0)` — any non-none transform retained forever
// turns the wrapper into a permanent containing block + stacking context
// for `position: fixed` descendants (CSS Transforms §3), so every
// `fixed inset-0` modal inside a tab was positioned relative to the whole
// page and its z-50 lost to the dock's z-40 (root context).
// Fix: the `forwards` fill was removed from `.animate-tab-switch`, so the
// wrapper returns to its natural styles (opacity 1, transform none) after
// the 0.25s slide-in and fixed modals are viewport-relative again. (Note:
// changing the `to` keyframe to `transform: none` does NOT fix it —
// Chromium computes a filled `none` as an identity matrix, which still
// counts as a transform for containing-block purposes. Verified in a
// Playwright replica, 2026-12-03.) This test pins that invariant on the
// stylesheet text, plus the top-anchored Lernstudio homework sheet (the
// sheet from the user's screenshots).

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return fs.readFileSync(path.join(rootDir, rel), 'utf8');
}

function runTabSwitchKeyframesAssertions(): void {
  const css = read('src/index.css');

  // The wrapper class must still exist and still animate on tab switch.
  assert.ok(css.includes('.animate-tab-switch'), 'index.css must keep .animate-tab-switch');
  const rule = [...css.matchAll(/\.animate-tab-switch\s*\{([^}]*)\}/g)].map(m => m[1]).find(r => r.includes('tabSwitchIn')) || ''; // S7-74 reduced-motion override also matches
  assert.ok(rule.length > 0, '.animate-tab-switch must have a rule');
  assert.match(rule, /animation:\s*tabSwitchIn/, '.animate-tab-switch must run the tabSwitchIn animation');

  // THE invariant: the animation must NOT use a `forwards` fill. A retained
  // fill keeps the `to` keyframe's transform applied forever — and Chromium
  // computes even a filled `transform: none` as an identity matrix, which
  // still counts as a transform for containing-block purposes (CSS
  // Transforms §3). With `forwards` the wrapper permanently contains every
  // `fixed inset-0` modal opened from a mobile tab. Without it the element
  // returns to its natural styles (opacity 1, transform none) after the
  // 0.25s slide-in, and fixed modals are viewport-relative again.
  assert.ok(!/forwards/.test(rule), '.animate-tab-switch must not use a `forwards` fill (it would permanently contain fixed modals)');

  // The slide-in look itself is preserved: from translateY(10px) -> to
  // translateY(0), opacity 0 -> 1.
  const start = css.indexOf('@keyframes tabSwitchIn');
  assert.ok(start >= 0, 'index.css must define @keyframes tabSwitchIn');
  const keyframes = css.slice(start, start + 800);
  assert.ok(/from\s*\{[^}]*transform:\s*translateY\(10px\)/.test(keyframes), 'tabSwitchIn `from` must keep the translateY(10px) slide-in');
  assert.ok(/to\s*\{[^}]*opacity:\s*1/.test(keyframes), 'tabSwitchIn `to` must end at opacity 1');

  // No OTHER `forwards` animation in the stylesheet may retain a transform
  // on an element that could ancestor a fixed modal. (scaleUp's `to` keeps
  // scale(1) but it only ever applies to modal panels themselves — leaves,
  // never ancestors of a fixed overlay — so it is allow-listed here.)
  const forwardsAnims = [...css.matchAll(/\.([\w-]+)\s*\{[^}]*animation:\s*([\w-]+)[^;]*forwards/g)];
  for (const [, cls, anim] of forwardsAnims) {
    if (cls === 'animate-scale-up') continue;
    const kStart = css.indexOf(`@keyframes ${anim}`);
    assert.ok(kStart >= 0, `animation ${anim} (used by .${cls}) must have keyframes`);
    const kBlock = css.slice(kStart, kStart + 800);
    const kTo = (kBlock.match(/to\s*\{([^}]*)\}/) || [])[1] || '';
    assert.ok(!/transform:\s*(translate|scale|rotate|matrix|skew|perspective)/.test(kTo), `.${cls} (${anim}) must not retain a transform in its \`to\` keyframe`);
  }
}

function runHomeworkSheetTopAnchorAssertions(): void {
  const src = read('src/shared/components/LernstudioHomeworkModal.tsx');

  // Main sheet: top-anchored (was viewport-centred inside the trapped
  // wrapper), 32px top gap + all corners rounded on mobile (top-spacing
  // fix 2026-12-04: the sheet was flush against the top edge, cramped top
  // bar — overlay pt-8, card max-h 88vh, rounded-2xl), dock clearance.
  assert.ok(
    src.includes('fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-8 sm:p-4 font-sans'),
    'Homework sheet overlay must be top-anchored (items-start, pt-8 top gap on mobile)'
  );
  assert.ok(
    src.includes('rounded-2xl max-w-3xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[88vh] sm:max-h-[92vh]'),
    'Homework sheet panel must be top-anchored (rounded-2xl, max-h 88vh mobile)'
  );
  assert.ok(
    src.includes('className="p-4 pb-24 sm:p-6 sm:pb-6 overflow-y-auto flex-1 space-y-4"'),
    'Homework sheet scroll body must keep pb-24 dock clearance on mobile'
  );

  // Top-spacing fix (2026-12-04, user-approved, preview-verified): the
  // sheet was flush against the top edge on mobile — the cramped top bar.
  // The overlay now leaves a 32px top gap (pt-8) on mobile, the card is
  // shorter (88vh) so it never crowds the top, and all four corners are
  // rounded (a floating card with a top gap needs rounded-2xl, not just
  // rounded bottom corners). Desktop (sm:p-4 / sm:max-h-[92vh]) unchanged.
  // Pin the new tokens AND the absence of the old ones, so a revert of
  // any one of the three class changes fails here.
  assert.ok(
    src.includes('justify-center pt-8 sm:p-4 font-sans'),
    'Homework sheet overlay must leave a pt-8 top gap on mobile'
  );
  assert.ok(
    !src.includes('justify-center p-0 sm:p-4 font-sans'),
    'Homework sheet overlay must not be flush to the top on mobile (no p-0)'
  );
  assert.ok(
    src.includes('rounded-2xl max-w-3xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[88vh] sm:max-h-[92vh]'),
    'Homework sheet panel must be rounded-2xl with max-h 88vh on mobile'
  );
  assert.ok(
    !src.includes('rounded-b-2xl'),
    'Homework sheet panel must not use rounded-b-2xl (all corners rounded now)'
  );
  assert.ok(
    !src.includes('max-h-[96vh]'),
    'Homework sheet panel must not use max-h 96vh on mobile'
  );

  // The two small inner confirms (edit / delete, max-w-md) stay centred —
  // centring is correct for small dialogs once the wrapper no longer traps.
  assert.equal(
    (src.match(/fixed inset-0 z-50 bg-slate-900\/60 backdrop-blur-xs flex items-center justify-center p-4/g) || []).length,
    2,
    'Homework modal must keep exactly two centred small inner confirms (edit + delete)'
  );
}

function runGrainActionSheetAssertions(): void {
  // Grain ⋯ action sheet (user video 2026-12-03): the "Adam" options sheet
  // hung in the middle of the screen with the list blurred behind it — it
  // is a bottom sheet (`items-end` on mobile) rendered inside the
  // grainRecordings tab, so the trapped wrapper anchored it to the bottom
  // of the WHOLE page instead of the viewport bottom. The root-cause CSS
  // fix covers it; the sheets themselves stay bottom-anchored, unchanged.
  for (const rel of [
    'src/components/GrainRecordingActionSheets.tsx',
    'src/components/GrainRecordingDetailsSheet.tsx',
  ]) {
    const src = read(rel);
    const overlays = src.match(/fixed inset-0 z-\[\d+\] bg-black\/\d+ backdrop-blur-\[2px\] flex items-end md:items-center justify-center p-0 md:p-4/g) || [];
    assert.ok(overlays.length >= 1, `${rel} must keep its bottom-sheet overlays (items-end on mobile)`);
    // No overlay line may be top-anchored (inner header/alert rows use
    // items-start legitimately — only `fixed inset-0` lines count here).
    const overlayLines = src.split('\n').filter((l) => l.includes('fixed inset-0'));
    assert.ok(overlayLines.every((l) => !l.includes('items-start')), `${rel} overlays must not be converted to top-anchored sheets`);
  }
  const sheets = read('src/components/GrainRecordingActionSheets.tsx');
  assert.equal(
    (sheets.match(/flex items-end md:items-center justify-center p-0 md:p-4/g) || []).length,
    4,
    'GrainRecordingActionSheets must keep all four bottom-sheet overlays'
  );
}

runTabSwitchKeyframesAssertions();
runHomeworkSheetTopAnchorAssertions();
runGrainActionSheetAssertions();

console.log('✅ tabSwitchCentering: .animate-tab-switch has no forwards fill; homework sheet is top-anchored with a 32px top gap (pt-8, max-h 88vh, rounded-2xl) and dock clearance.');
