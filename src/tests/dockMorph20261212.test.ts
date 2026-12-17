import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  initialDockMorphState,
  nextDockMorphState,
  DOCK_FULL_WIDTH,
  DOCK_COMPACT_WIDTH,
  DOCK_MORPH_MS,
  DOCK_COMPACT_DROP_PX,
  DOCK_BASE_BOTTOM_PX,
} from '../utils/dockMorph.js';

console.log('--- Dock morph (WhatsApp-style) tests ---');

// Starts expanded at the top.
assert.equal(initialDockMorphState.compact, false);

// Small movements never toggle — threshold 36px (Abdo: shrink sooner;
// cooldown still stops flicker).
let s = nextDockMorphState(initialDockMorphState, 20, 10_000);
assert.equal(s.compact, false);
s = nextDockMorphState(s, 30, 10_100);
assert.equal(s.compact, false);

// Scrolling down past the threshold shrinks the dock.
s = nextDockMorphState(s, 120, 10_200);
assert.equal(s.compact, true);

// Continuing down keeps it compact.
s = nextDockMorphState(s, 400, 11_000);
assert.equal(s.compact, true);

// Small upward wiggle does not expand it.
s = nextDockMorphState(s, 390, 11_100);
assert.equal(s.compact, true);

// Scrolling up past the threshold expands it again (after cooldown).
s = nextDockMorphState(s, 300, 12_000);
assert.equal(s.compact, false);

// Hysteresis: shrink fast (36px) but a 90px scroll up does NOT
// re-expand; only a sustained >96px scroll up does (CI #669 flip-flop).
let h = nextDockMorphState(initialDockMorphState, 500, 40_000);
assert.equal(h.compact, true, 'fast shrink at 36px threshold');
h = nextDockMorphState(h, 410, 42_000); // up 90px, past cooldown
assert.equal(h.compact, true, 'short reversal does not expand (hysteresis)');
h = nextDockMorphState(h, 400, 42_100); // up 100px total from peak
assert.equal(h.compact, false, 'sustained scroll up expands');

// Down again re-compacts; reaching the top always expands.
s = nextDockMorphState(s, 500, 13_500);
assert.equal(s.compact, true);
s = nextDockMorphState(s, 10, 13_600);
assert.equal(s.compact, false);

// Negative overscroll (iOS bounce) is treated as top.
s = nextDockMorphState({ compact: true, anchorY: 500, flippedAt: 0 }, -20, 20_000);
assert.equal(s.compact, false);

// Glitch regression: a reversal inside the 1100ms cooldown is swallowed,
// and must re-accumulate after it — no full<->compact flicker loop.
let g = nextDockMorphState(initialDockMorphState, 200, 30_000);
assert.equal(g.compact, true);
g = nextDockMorphState(g, 100, 30_200); // up 100px, 200ms after flip
assert.equal(g.compact, true, 'cooldown swallows quick reversal');
g = nextDockMorphState(g, 90, 30_800); // only 10px more after cooldown
assert.equal(g.compact, true, 'reversal must re-accumulate');
g = nextDockMorphState(g, 30, 31_100); // near top always expands
assert.equal(g.compact, false);

// Morph constants match the analysed WhatsApp bar (~74%, 300-400 ms).
assert.equal(DOCK_FULL_WIDTH, '92%');
assert.equal(DOCK_COMPACT_WIDTH, '70%');
assert.ok(DOCK_MORPH_MS >= 180 && DOCK_MORPH_MS <= 260);
// Approved preview numbers: full dock 12px from bottom, compact drops
// 6px more (6px gap) — never touching/clipping the bottom edge.
assert.equal(DOCK_BASE_BOTTOM_PX, 12);
assert.equal(DOCK_COMPACT_DROP_PX, 9);

// Wiring: BottomNav listens to the app scroll container, animates width,
// keeps a soft shadow behind the dock in both themes, and respects
// reduced motion.
const here = dirname(fileURLToPath(import.meta.url));
const nav = readFileSync(join(here, '../components/BottomNav.tsx'), 'utf8');
assert.ok(nav.includes('nextDockMorphState'), 'BottomNav uses the morph helper');
assert.ok(nav.includes('data-app-scroll-container'), 'listens to app scroll container');
assert.ok(nav.includes('DOCK_COMPACT_SCALE'), 'compact scale applied');
assert.ok(!/transition:[^}]*width/.test(nav), 'no width (layout) transition — transform only');
assert.ok(nav.includes('DOCK_ICON_COUNTER_SCALE'), 'icons counter-scaled, undistorted');
assert.ok(nav.includes('prefersReducedMotion'), 'reduced motion respected');
// Soft shadow behind the floating dock (light + dark).
assert.ok(/shadow-\[0_1[0-9]px_3[0-9]px/.test(nav), 'soft drop shadow present');
assert.ok(nav.includes('dark:shadow-'), 'dark-mode shadow present');
// Glitch fix: dock on its own layer; mostly-opaque surface so the
// width morph does not ghost the cards behind it.
assert.ok(nav.includes('translateZ(0)'), 'dock layer isolated');
// Slide-down while shrinking rides the same morph transition.
assert.ok(nav.includes('DOCK_COMPACT_DROP_PX'), 'compact drop applied');
assert.ok(nav.includes('bottom-[calc(12px+env(safe-area-inset-bottom,0px))]'), 'full dock 12px from bottom');
assert.ok(nav.includes('translateY(${dockCompact ? DOCK_COMPACT_DROP_PX : 0}px)'), 'drop only when compact');
assert.ok(/transform \$\{DOCK_MORPH_MS\}ms/.test(nav), 'transform transition matches morph');
assert.ok(nav.includes('bg-white/95'), 'dock surface mostly opaque (light)');
assert.ok(nav.includes('dark:bg-black/85'), 'dock surface mostly opaque (dark)');
assert.ok(!nav.includes('bg-white/[0.06]'), 'near-transparent glass gone');

// Lag fix 2026-12-17 (Abdo: dock "بيلاج اووي" on device): no
// backdrop-filter over scrolling content, due-cycle math memoized,
// scroll handler only setStates on a real flip.
assert.ok(!nav.includes('backdrop-blur'), 'no backdrop blur on dock');
assert.ok(!nav.includes('BackdropFilter'), 'no WebkitBackdropFilter on dock');
assert.ok(/useMemo\(\s*\(\) => calculateDuePaymentCycles/.test(nav), 'due cycles memoized');
assert.ok(nav.includes('if (flipped) setDockCompact'), 'scroll setState only on flip');

console.log('dockMorph20261212: all assertions passed');
