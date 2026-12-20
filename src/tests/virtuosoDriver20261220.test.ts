import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildPortalTourSteps,
  hasSeenPortalTour,
  markPortalTourSeen,
  PORTAL_TOUR_SEEN_KEY
} from '../utils/parentPortalTour';

/**
 * Virtuoso + Driver (2026-12-20, Abdo corrected his pick to items
 * 3 and 4 — NOT SortableJS): virtualize the notifications list and
 * give parents a first-visit Driver.js tour in the portal. Pins that
 * SortableJS is gone and both chosen libraries are really wired.
 */
const read = (path: string) => readFileSync(path, 'utf8');

const pkg = JSON.parse(read('package.json'));
assert.ok(pkg.dependencies['react-virtuoso'], 'react-virtuoso is a dependency');
assert.ok(pkg.dependencies['driver.js'], 'driver.js is a dependency');
assert.ok(!pkg.dependencies.sortablejs, 'sortablejs removed (not chosen)');
assert.ok(!pkg.devDependencies?.['@types/sortablejs'], '@types/sortablejs removed');

const reorder = read('src/components/ReorderBottomNavModal.tsx');
assert.ok(!reorder.includes('sortablejs'), 'no sortable wiring left in reorder modal');
assert.ok(reorder.includes('moveItem(index,'), 'arrow reorder kept');

// Virtuoso: notifications list virtualized, no full-list render.
const notif = read('src/components/NotificationsModal.tsx');
assert.ok(notif.includes("from 'react-virtuoso'"), 'virtuoso imported');
assert.ok(notif.includes('<Virtuoso'), 'notifications virtualized');
assert.ok(notif.includes('totalListHeightChanged'), 'auto-height capped sheet');
assert.ok(!notif.includes('notifications.map('), 'no full-list render left');
assert.ok(notif.includes('computeItemKey'), 'stable row keys when notifications prepend');
assert.ok(!notif.includes('last:pb-4'), 'no per-row last: padding inside Virtuoso wrappers');

// Driver tour: steps in all three portal languages, real targets.
for (const lang of ['ar', 'de', 'en'] as const) {
  const steps = buildPortalTourSteps(lang);
  assert.equal(steps.length, 3, `${lang} tour has 3 steps`);
  assert.deepEqual(
    steps.map((s) => s.element),
    ['.pp-childrow', '.pp-bar', '.pp-lswitch'],
    `${lang} tour targets`
  );
  for (const step of steps) {
    assert.ok(step.title.length > 0 && step.description.length > 0);
  }
}

// Seen flag: once per device, blocked storage counts as seen.
const store = new Map<string, string>();
const fakeStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v)
};
assert.equal(hasSeenPortalTour(fakeStorage), false);
markPortalTourSeen(fakeStorage);
assert.equal(store.get(PORTAL_TOUR_SEEN_KEY), '1');
assert.equal(hasSeenPortalTour(fakeStorage), true);
assert.equal(
  hasSeenPortalTour({
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {}
  }),
  true,
  'blocked storage never nags'
);
assert.equal(hasSeenPortalTour(null), true, 'missing storage never nags');
// Steps are copies: mutating a returned step must not poison the next call.
const mutated = buildPortalTourSteps('ar');
mutated[0].title = 'x';
assert.notEqual(buildPortalTourSteps('ar')[0].title, 'x');

// Wiring: lazy-loaded, first-visit only, from the ready home page.
const tour = read('src/utils/parentPortalTour.ts');
assert.ok(tour.includes("import('driver.js')"), 'driver lazy-loaded');
assert.ok(tour.includes('prefers-reduced-motion'), 'reduced motion respected');
// Seen flag only after the tour is on screen (a failed lazy chunk or
// missing targets must not burn the one chance), progress localized.
assert.ok(
  tour.indexOf('tour.drive()') < tour.indexOf('markPortalTourSeen();', tour.indexOf('tour.drive()')),
  'seen marked after drive, not before'
);
assert.ok(tour.includes('progressText: text.progress'), 'localized progress text');
assert.ok(tour.includes("'pp-tour-rtl'"), 'Arabic popover RTL class');
const portal = read('src/pages/ParentPortalPage.tsx');
assert.ok(portal.includes('maybeStartParentPortalTour(uiLang)'), 'tour wired in portal');
assert.ok(portal.includes("state.kind !== 'ready'"), 'tour only after data ready');

console.log('virtuosoDriver20261220 OK');
