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

// Small movements never toggle (no jitter).
let s = nextDockMorphState(initialDockMorphState, 30);
assert.equal(s.compact, false);
s = nextDockMorphState(s, 45);
assert.equal(s.compact, false);

// Scrolling down past the threshold shrinks the dock.
s = nextDockMorphState(s, 120);
assert.equal(s.compact, true);

// Continuing down keeps it compact.
s = nextDockMorphState(s, 400);
assert.equal(s.compact, true);

// Small upward wiggle does not expand it.
s = nextDockMorphState(s, 390);
assert.equal(s.compact, true);

// Scrolling up past the threshold expands it again.
s = nextDockMorphState(s, 300);
assert.equal(s.compact, false);

// Down again re-compacts; reaching the top always expands.
s = nextDockMorphState(s, 500);
assert.equal(s.compact, true);
s = nextDockMorphState(s, 10);
assert.equal(s.compact, false);

// Negative overscroll (iOS bounce) is treated as top.
s = nextDockMorphState({ compact: true, anchorY: 500 }, -20);
assert.equal(s.compact, false);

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

console.log('dockMorph20261212: all assertions passed');
