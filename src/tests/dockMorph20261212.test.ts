import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  initialDockMorphState,
  nextDockMorphState,
  DOCK_COMPACT_WIDTH,
  DOCK_MORPH_MS,
} from '../utils/dockMorph.js';

console.log('--- Dock morph (WhatsApp-style) tests ---');

// Starts expanded at the top.
assert.equal(initialDockMorphState.compact, false);

// Small movements never toggle (no jitter) — threshold is 72px now
// (glitch fix: 24px flipped constantly during normal scrolling).
let s = nextDockMorphState(initialDockMorphState, 30, 10_000);
assert.equal(s.compact, false);
s = nextDockMorphState(s, 45, 10_100);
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
g = nextDockMorphState(g, 90, 31_000); // only 10px more after cooldown
assert.equal(g.compact, true, 'reversal must re-accumulate');
g = nextDockMorphState(g, 30, 31_100); // near top always expands
assert.equal(g.compact, false);

// Morph constants match the analysed WhatsApp bar (~74%, 300-400 ms).
assert.equal(DOCK_COMPACT_WIDTH, '74%');
assert.ok(DOCK_MORPH_MS >= 300 && DOCK_MORPH_MS <= 400);

// Wiring: BottomNav listens to the app scroll container, animates width,
// keeps a soft shadow behind the dock in both themes, and respects
// reduced motion.
const here = dirname(fileURLToPath(import.meta.url));
const nav = readFileSync(join(here, '../components/BottomNav.tsx'), 'utf8');
assert.ok(nav.includes('nextDockMorphState'), 'BottomNav uses the morph helper');
assert.ok(nav.includes('data-app-scroll-container'), 'listens to app scroll container');
assert.ok(nav.includes('DOCK_COMPACT_WIDTH'), 'compact width applied');
assert.ok(nav.includes('transition'), 'width transition present');
assert.ok(nav.includes('prefersReducedMotion'), 'reduced motion respected');
// Soft shadow behind the floating dock (light + dark).
assert.ok(/shadow-\[0_1[0-9]px_3[0-9]px/.test(nav), 'soft drop shadow present');
assert.ok(nav.includes('dark:shadow-'), 'dark-mode shadow present');
// Glitch fix: dock on its own layer; mostly-opaque surface so the
// width morph does not ghost the cards behind it.
assert.ok(nav.includes("transform: 'translateZ(0)'"), 'dock layer isolated');
assert.ok(nav.includes('bg-white/85'), 'dock surface mostly opaque (light)');
assert.ok(nav.includes('dark:bg-black/70'), 'dock surface mostly opaque (dark)');
assert.ok(!nav.includes('bg-white/[0.06]'), 'near-transparent glass gone');

console.log('dockMorph20261212: all assertions passed');
