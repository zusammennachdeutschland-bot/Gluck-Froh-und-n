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

  // Cards-to-pages (2026-12-17): the homework sheet is a full drill-in
  // page now — no top-anchored overlay card, no dock clearance padding
  // (the page covers the dock). The two small inner confirms stay
  // centred modal overlays.
  assert.ok(src.includes('pageId="lernstudio-homework"'), 'Homework must be a drill-in page');
  assert.ok(!src.includes('justify-center pt-8 sm:p-4 font-sans'), 'Homework page must not keep the sheet overlay');
  assert.ok(
    src.includes('className="p-4 pb-6 sm:p-6 overflow-y-auto flex-1 min-h-0 space-y-4"'),
    'Homework page scroll body must be flex-1 min-h-0 (page covers the dock, no pb-24)'
  );
  assert.equal(
    (src.match(/fixed inset-0 z-50 bg-slate-900\/60 backdrop-blur-xs flex items-center justify-center p-4/g) || []).length,
    2,
    'Homework page must keep exactly two centred small inner confirms (edit + delete)'
  );
}

function runGrainActionSheetAssertions(): void {
  // Grain ⋯ action sheets stay bottom sheets (STAY in the inventory);
  // the recording DETAILS sheet became a drill-in page (2026-12-17).
  const sheets = read('src/components/GrainRecordingActionSheets.tsx');
  const overlays = sheets.match(/fixed inset-0 z-\[\d+\] bg-black\/\d+ backdrop-blur-\[2px\] flex items-end md:items-center justify-center p-0 md:p-4/g) || [];
  assert.ok(overlays.length >= 1, 'GrainRecordingActionSheets must keep its bottom-sheet overlays (items-end on mobile)');
  const overlayLines = sheets.split('\n').filter((l) => l.includes('fixed inset-0'));
  assert.ok(overlayLines.every((l) => !l.includes('items-start')), 'GrainRecordingActionSheets overlays must not be converted to top-anchored sheets');
  assert.equal(
    (sheets.match(/flex items-end md:items-center justify-center p-0 md:p-4/g) || []).length,
    4,
    'GrainRecordingActionSheets must keep all four bottom-sheet overlays'
  );
  const details = read('src/components/GrainRecordingDetailsSheet.tsx');
  assert.ok(details.includes('pageId="recording-details"'), 'Recording details must be a drill-in page');
  assert.ok(!details.includes('backdrop-blur'), 'Recording details page must not keep a sheet backdrop');
}

runTabSwitchKeyframesAssertions();
runHomeworkSheetTopAnchorAssertions();
runGrainActionSheetAssertions();

console.log('✅ tabSwitchCentering: .animate-tab-switch has no forwards fill; homework + recording details are drill-in pages; grain action sheets stay bottom sheets.');
