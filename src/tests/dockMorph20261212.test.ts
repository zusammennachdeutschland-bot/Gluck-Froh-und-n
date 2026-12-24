import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  initialDockMorphState,
  nextDockMorphState,
  anchorDockMorphState,
  resetDockMorphState,
  dockScaleForProgress,
  DOCK_FULL_WIDTH,
  DOCK_COMPACT_WIDTH,
  DOCK_COMPACT_SCALE,
  DOCK_MORPH_SCROLL_PX,
  DOCK_COMPACT_DROP_PX,
  DOCK_BASE_BOTTOM_PX,
} from '../utils/dockMorph.js';

console.log('--- Dock morph (WhatsApp scroll-linked) tests ---');

// Starts expanded, unanchored: first event only anchors, never jumps
// (preserved scrollTop on a new page must not shrink the dock).
assert.equal(initialDockMorphState.progress, 0);
let s = nextDockMorphState(initialDockMorphState, 600);
assert.equal(s.progress, 0, 'first event anchors only');
assert.equal(s.lastY, 600);

// Gradual from the first movement (Abdo video 2026-12-17: old dock
// waited, then jumped once; WhatsApp passes every intermediate width).
s = nextDockMorphState(resetDockMorphState(), 0);
s = nextDockMorphState(s, 30);
assert.ok(Math.abs(s.progress - 0.25) < 1e-9, `30px scroll = quarter shrink, got ${s.progress}`);
s = nextDockMorphState(s, 60);
assert.ok(Math.abs(s.progress - 0.5) < 1e-9, '60px = half shrink (intermediate width held)');
s = nextDockMorphState(s, 90);
assert.ok(Math.abs(s.progress - 0.75) < 1e-9, '90px = three-quarter shrink');
s = nextDockMorphState(s, 120);
assert.equal(s.progress, 1, '120px = fully compact');
s = nextDockMorphState(s, 900);
assert.equal(s.progress, 1, 'stays compact scrolling further');

// Scrolling up expands gradually too — no threshold/cooldown wait.
s = nextDockMorphState(s, 870);
assert.ok(Math.abs(s.progress - 0.75) < 1e-9, '30px up immediately expands a quarter');
s = nextDockMorphState(s, 780);
assert.equal(s.progress, 0, '120px up fully expands');
s = nextDockMorphState(s, 500);
assert.equal(s.progress, 0, 'never below full');

// Reversal mid-morph reverses from the intermediate width, smoothly.
let r = nextDockMorphState(resetDockMorphState(), 0);
r = nextDockMorphState(r, 60);
r = nextDockMorphState(r, 30);
assert.ok(Math.abs(r.progress - 0.25) < 1e-9, 'reversal unwinds progress, no flip');
r = nextDockMorphState(r, 0);
assert.equal(r.progress, 0, 'top is always fully expanded');

// Negative overscroll = top.
assert.equal(nextDockMorphState({ progress: 1, lastY: 500 }, -20).progress, 0);

// Anchor (page/container switch) moves nothing.
const a = anchorDockMorphState({ progress: 0.5, lastY: 100 }, 800);
assert.equal(a.progress, 0.5);
assert.equal(nextDockMorphState(a, 830).progress, 0.75);

// Scale interpolation: full -> compact, ONE factor for both axes
// (device bug 2026-12-18: scaleX-only shrank width, height stayed
// full and the bar looked distorted; icons must shrink with it).
assert.equal(dockScaleForProgress(0), 1);
assert.ok(Math.abs(dockScaleForProgress(1) - DOCK_COMPACT_SCALE) < 1e-12);
assert.ok(Math.abs(dockScaleForProgress(0.5) - (1 + DOCK_COMPACT_SCALE) / 2) < 1e-12);
// Aspect ratio preserved at every progress: width and height both
// multiply by the same factor, so w/h never changes while morphing.
for (const p of [0, 0.25, 0.5, 0.75, 1]) {
  const f = dockScaleForProgress(p);
  assert.ok(Math.abs((372 * f) / (56 * f) - 372 / 56) < 1e-12,
    `aspect preserved at progress ${p}`);
}

assert.equal(DOCK_FULL_WIDTH, '92%');
assert.equal(DOCK_COMPACT_WIDTH, '70%');
assert.equal(DOCK_MORPH_SCROLL_PX, 120);
assert.equal(DOCK_BASE_BOTTOM_PX, 12);
assert.equal(DOCK_COMPACT_DROP_PX, 9);

// Wiring: scroll-linked, direct-DOM rAF, no binary state, no CSS
// transition on the dock transform (that lagged behind the finger).
const here = dirname(fileURLToPath(import.meta.url));
const nav = readFileSync(join(here, '../components/BottomNav.tsx'), 'utf8');
assert.ok(nav.includes('nextDockMorphState'), 'BottomNav uses the morph helper');
assert.ok(nav.includes('data-app-scroll-container'), 'listens to app scroll container');
assert.ok(nav.includes('applyDockProgress'), 'writes transform directly per frame');
assert.ok(nav.includes('dockScaleForProgress'), 'interpolated dock scale');
assert.ok(nav.includes('scale(${dockScaleForProgress(progress)'), 'uniform scale: width+height shrink together');
assert.ok(!nav.includes('scaleX('), 'no scaleX-only shrink (height distortion)');
assert.ok(!nav.includes('dockIconScaleForProgress'), 'no icon counter-scale: icons shrink proportionally');
assert.ok(nav.includes("transformOrigin: 'center bottom'"), 'shrink anchored to bottom edge');
assert.ok(!nav.includes('dockCompact'), 'no binary compact state (the jump)');
assert.ok(!/transition:[^}]*transform/.test(nav), 'no CSS transform transition lagging scroll');
assert.ok(!/transition:[^}]*width/.test(nav), 'no width (layout) transition');
assert.ok(nav.includes('width: DOCK_FULL_WIDTH'), 'dock width never animates');
assert.ok(nav.includes('prefersReducedMotion'), 'reduced motion respected');
assert.ok(/shadow-\[0_1[0-9]px_3[0-9]px/.test(nav), 'soft drop shadow present');
assert.ok(nav.includes('dark:shadow-'), 'dark-mode shadow present');
assert.ok(nav.includes('translateZ(0)'), 'dock layer isolated');
assert.ok(nav.includes('DOCK_COMPACT_DROP_PX'), 'compact drop interpolated');
assert.ok(nav.includes('bottom-[calc(12px+env(safe-area-inset-bottom,0px))]'), 'full dock 12px from bottom');
assert.ok(nav.includes('bg-white dark:bg-black border'), 'dock surface fully opaque both themes (device dock fix)');
assert.ok(nav.includes('dark:bg-black') && !nav.includes('dark:bg-black/85'), 'R20-visual12: dark dock fully opaque, no ghosting');
assert.ok(!nav.includes('backdrop-blur'), 'no backdrop blur on dock');
assert.ok(!nav.includes('BackdropFilter'), 'no WebkitBackdropFilter on dock');
// Hang hunt 2026-12-24: due cycles via useDuePaymentCycles —
// identity-cached (peek) + deferred to idle on a miss, so the
// derivation never runs inside the tab-tap commit.
assert.ok(nav.includes('const dueCycles = useDuePaymentCycles(students, groups, lessons, payments);'), 'due cycles memoized+deferred via hook');
assert.ok(!nav.includes('calculateDuePaymentCycles('), 'dock never derives due cycles synchronously');
const dueHook = readFileSync(join(here, '../hooks/useDuePaymentCycles.ts'), 'utf8');
assert.ok(dueHook.includes('peekCachedDuePaymentCycles'), 'hook paints from identity cache');
assert.ok(dueHook.includes('requestIdleCallback'), 'hook defers derivation to idle');
assert.ok(!nav.includes('setDockCompact'), 'scroll never re-renders the dock');

console.log('dockMorph20261212: all assertions passed');
