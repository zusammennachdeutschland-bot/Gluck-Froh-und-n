import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOCK_LONG_PRESS_MS,
  dockShortcutTabs,
  isSwipeBack,
} from '../utils/dockGestures.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(here, rel), 'utf8');

// Swipe back from anywhere: deliberate, horizontal, quick.
assert.equal(isSwipeBack({ dx: 120, dy: 10, durationMs: 300, rtl: false }), true);
assert.equal(isSwipeBack({ dx: -120, dy: 10, durationMs: 300, rtl: true }), true);
assert.equal(isSwipeBack({ dx: 120, dy: 10, durationMs: 300, rtl: true }), false, 'RTL back is leftward');
assert.equal(isSwipeBack({ dx: 40, dy: 0, durationMs: 200, rtl: false }), false, 'too short');
assert.equal(isSwipeBack({ dx: 120, dy: 110, durationMs: 300, rtl: false }), false, 'vertical scroll');
assert.equal(isSwipeBack({ dx: 120, dy: 0, durationMs: 1500, rtl: false }), false, 'slow drag');
assert.equal(DOCK_LONG_PRESS_MS, 450);
assert.ok(dockShortcutTabs('students').includes('parentPortal'));
assert.ok(dockShortcutTabs('unknown-tab').length > 0);

const nav = read('../components/BottomNav.tsx');
assert.ok(nav.includes('startLongPress'), 'long-press shortcuts wired');
assert.ok(nav.includes('dockExpanded'), 'dock expands into full menu');
assert.ok(nav.includes('ICON_KEYFRAMES'), 'per-tab animated icons');
assert.ok(nav.includes('nextDockMorphState'), 'shrink-on-scroll kept');
assert.ok(!/search/i.test(nav.split('allTabDefs')[1]?.split('};')[0] || ''), 'no search tab');

const header = read('../components/Header.tsx');
assert.ok(header.includes('drawer-push-open'), 'drawer pushes the screen');
assert.ok(header.includes('createPortal'), 'drawer portalled out of the pushed shell');

const app = read('../App.tsx');
assert.ok(app.includes('isSwipeBack'), 'swipe-back wired in App');
assert.ok(app.includes('data-app-shell'), 'shell marker for push/drag');
assert.ok(app.includes('performBack(false)'), 'swipe never exits the app');

const css = read('../index.css');
assert.ok(css.includes('html.drawer-push-open [data-app-shell]'), 'push transform in CSS');
assert.ok(css.includes("html[dir='rtl'].drawer-push-open"), 'RTL push direction');

// Icons only (Abdo's standing rule): expanded menu + long-press
// shortcuts show no visible text labels, only aria-label/title.
assert.ok(!nav.includes('>{def.label}'), 'no visible tab label text in dock panels');
assert.ok(!nav.includes(">{_t('طالب جديد'"), 'shortcut buttons are icon-only');
assert.ok(nav.includes('aria-label={def.label}'), 'labels kept for accessibility');

// Boot skeleton must not wait on storage migration (2026-12-16):
// dynamic sent markers copy in parallel, boot load is non-blocking.
const migration = read('../services/migrationService.ts');
assert.ok(migration.includes('Promise.all(dynamicSentKeys.map'), 'sent markers migrate in parallel');
assert.ok(app.includes('void migrateFromLocalStorageToIndexedDB()'), 'boot does not await migration');
assert.ok(!app.includes('await migrateFromLocalStorageToIndexedDB()'), 'skeleton not held by migration');

console.log('dockGestures20261216: all assertions passed');
