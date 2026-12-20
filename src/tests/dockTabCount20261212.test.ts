import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  clampBottomNavTabCount,
  visibleBottomNavIds,
  splitBottomNavIds,
  BOTTOM_NAV_TAB_COUNT_OPTIONS,
  BOTTOM_NAV_TAB_COUNT_DEFAULT,
} from '../utils/bottomNavTabs.js';

console.log('--- Optional dock tab count tests ---');

assert.equal(BOTTOM_NAV_TAB_COUNT_DEFAULT, 8);
assert.deepEqual([...BOTTOM_NAV_TAB_COUNT_OPTIONS], [4, 5, 6, 7, 8]);

// Clamping: garbage -> default, out of range -> bounds, strings parsed.
assert.equal(clampBottomNavTabCount(undefined), 8);
assert.equal(clampBottomNavTabCount('x'), 8);
assert.equal(clampBottomNavTabCount(2), 4);
assert.equal(clampBottomNavTabCount(99), 8);
assert.equal(clampBottomNavTabCount('6'), 6);
assert.equal(clampBottomNavTabCount(5.6), 6);

const order = ['home', 'schedule', 'students', 'grainRecordings', 'lernstudio', 'parentPortal', 'payments', 'hod', 'history'];
assert.deepEqual(visibleBottomNavIds(order, 8), order.slice(0, 8));
assert.deepEqual(visibleBottomNavIds(order, 4), order.slice(0, 4));
assert.deepEqual(visibleBottomNavIds(order, 5), order.slice(0, 5));

// Split: halves, odd count extra on the left, order preserved.
assert.deepEqual(splitBottomNavIds(order.slice(0, 8)), {
  left: order.slice(0, 4),
  right: order.slice(4, 8),
});
assert.deepEqual(splitBottomNavIds(order.slice(0, 5)), {
  left: order.slice(0, 3),
  right: order.slice(3, 5),
});

// Wiring: dock renders the chosen count, picker in reorder modal,
// persisted dual-write in context, pill hides off-dock.
const here = dirname(fileURLToPath(import.meta.url));
const nav = readFileSync(join(here, '../components/BottomNav.tsx'), 'utf8');
assert.ok(nav.includes("visibleBottomNavIds((bottomNavOrder || []).filter(id => id !== 'freeTime'"), 'dock uses chosen count');
assert.ok(nav.includes('dockPillGeometry(dockTabs.length, dockTabIds.indexOf(activeTab))'), 'pill hides when active page off-dock');
assert.ok(!nav.includes('splitBottomNavIds('), 'no two-halves split (odd counts uneven)');
const modal = readFileSync(join(here, '../components/ReorderBottomNavModal.tsx'), 'utf8');
assert.ok(modal.includes('BOTTOM_NAV_TAB_COUNT_OPTIONS'), 'count picker present');
assert.ok(modal.includes('setBottomNavTabCount(n)'), 'picker sets count');
assert.ok(!modal.includes('index < 8'), 'no hardcoded 8 in modal');
const ctx = readFileSync(join(here, '../context/AppContext.tsx'), 'utf8');
assert.ok(ctx.includes('BOTTOM_NAV_TAB_COUNT_KEY'), 'count persisted');
assert.ok(ctx.includes('storage.setItem(BOTTOM_NAV_TAB_COUNT_KEY'), 'count dual-written to IndexedDB');

console.log('dockTabCount20261212: all assertions passed');
