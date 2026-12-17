import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dockPillGeometry, visibleBottomNavIds } from '../utils/bottomNavTabs.js';
import {
  initialDockMorphState,
  nextDockMorphState,
  resetDockMorphState,
} from '../utils/dockMorph.js';

console.log('--- Dock all-cases matrix (counts x positions x states) ---');

// Every tab count 4-8, every selected position (first/middle/last):
// pill visible, centred on its tab, width capped, edge gap >= 5px at
// both dock widths (full ~512px max, shrunk 74%).
for (const count of [4, 5, 6, 7, 8]) {
  for (let index = 0; index < count; index++) {
    const g = dockPillGeometry(count, index);
    assert.equal(g.visible, true, `count ${count} index ${index} visible`);
    assert.ok(Math.abs(g.leftPercent - ((index + 0.5) / count) * 100) < 1e-9);
    assert.equal(g.widthCss, `min(52px, calc(${100 / count}% - 10px))`);
    for (const dockWidth of [360, 512, 360 * 0.74, 512 * 0.74]) {
      const tabWidth = dockWidth / count;
      const pillWidth = Math.min(52, tabWidth - 10);
      const centre = (g.leftPercent / 100) * dockWidth;
      assert.ok(centre - pillWidth / 2 >= 4.9, `left gap count ${count} idx ${index} w ${dockWidth}`);
      assert.ok(dockWidth - (centre + pillWidth / 2) >= 4.9, `right gap count ${count} idx ${index} w ${dockWidth}`);
      assert.ok(pillWidth <= 52 && pillWidth > 20, 'pill never oversized oval');
    }
  }
  // Current page outside the dock: pill hidden, every count.
  assert.equal(dockPillGeometry(count, -1).visible, false);
  assert.equal(dockPillGeometry(count, count).visible, false);
  // Visible ids honour the count.
  const order = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
  assert.equal(visibleBottomNavIds(order, count).length, count);
}

// Rapid scroll direction changes: no full<->compact flip-flop. Simulate
// aggressive alternating scroll for 3 seconds. Hysteresis: shrink is
// fast (36px, Abdo's request) but expand needs 96px sustained up, so
// these +-90px reversals shrink once and can never re-expand it.
let s = initialDockMorphState;
let flips = 0;
let y = 500;
for (let t = 0; t <= 3000; t += 50) {
  y += (t / 50) % 2 === 0 ? 90 : -90;
  const next = nextDockMorphState(s, y, 100_000 + t);
  if (next.compact !== s.compact) flips++;
  s = next;
}
assert.ok(flips <= 2, `rapid reversals bounded, got ${flips} flips in 3s`);

// Sustained directions still morph both ways.
s = nextDockMorphState(initialDockMorphState, 300, 200_000);
assert.equal(s.compact, true, 'scroll down shrinks');
s = nextDockMorphState(s, 100, 202_000);
assert.equal(s.compact, false, 'scroll up expands');

// Page switch reset: expanded, and the settling scroll position of the
// new page cannot immediately shrink it (cooldown from reset time).
const r = resetDockMorphState(300_000);
assert.equal(r.compact, false);
assert.equal(nextDockMorphState({ ...r, anchorY: 600 }, 800, 300_200).compact, false,
  'no shrink during page-switch settle');

// Wiring: single equal row, dir pinned, page-switch ignore window,
// container-identity guard, badges, light+dark surfaces.
const here = dirname(fileURLToPath(import.meta.url));
const nav = readFileSync(join(here, '../components/BottomNav.tsx'), 'utf8');
assert.ok(nav.includes('dockTabs.map'), 'single tab row');
assert.ok(nav.includes('dir="ltr"'), 'dock direction pinned for geometry');
assert.ok(nav.includes('ignoreScrollUntilRef'), 'page-switch scroll ignore');
assert.ok(nav.includes('scrollElRef'), 'scroll container identity guard');
assert.ok(nav.includes('bg-white/95') && nav.includes('dark:bg-black/85'), 'light+dark dock surface');
assert.ok(nav.includes("'bg-primary-fg text-primary'"), 'badge inverts on selected');
assert.ok(nav.includes('shadow-[0_14px_36px'), 'shadow kept');
assert.ok(nav.includes('DOCK_COMPACT_SCALE'), 'WhatsApp shrink kept (transform scaleX)');

// Lernstudio flicker: no transition-all repaint storm, off-screen set
// cards skip rendering, page wrapper has no permanent transform layer.
const lern = readFileSync(join(here, '../shared/components/LernstudioView.tsx'), 'utf8');
assert.ok(!lern.includes('transition-all'), 'no transition-all in Lernstudio');
assert.ok(lern.includes('[content-visibility:auto]'), 'set cards content-visibility');
const pull = readFileSync(join(here, '../components/PullToRefresh.tsx'), 'utf8');
assert.ok(pull.includes("overflowAnchor: 'none'"), 'scroll anchoring off');
assert.ok(!pull.includes('className="transition-transform'), 'no permanent transform layer');

console.log('dockAllCases20261212: all assertions passed');
