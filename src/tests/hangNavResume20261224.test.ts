/**
 * Hang hunt team 4/5 (2026-12-24): hang WHILE navigating («وأنا
 * بتنقل») and on resume. Causes pinned here:
 *  1. Idle prefetch: requestIdleCallback timeout forced chunk
 *     parse+execute (0.5–1.5 MB) even mid-navigation; deadline
 *     ignored. Fix: interaction quiet window + deadline requeue.
 *  2. Boody mount idle timeout 3000 forced his ~1.25 MB chunk parse
 *     at ~3.7 s even while navigating. Fix: 30000 ceiling (shrink, stronger).
 *  3. SW withImmutableHeader materialised every cached chunk via
 *     clone().blob() before the page saw a byte; activate purged the
 *     previous build's cache while an old page still ran, so its
 *     next lazy chunk 404'd -> vite:preloadError -> full reload.
 *     Fix: stream body; keep previous cache as fallback.
 *  4. Dock morph read offsetHeight/Width (forced layout) + wrote 3
 *     <html> CSS vars every rAF frame and every re-render, across a
 *     DOM holding up to 5 kept-alive page trees. Fix: cached size,
 *     unchanged-var write skip.
 *  5. Keep-alive media silencing scanned all 5 kept trees on every
 *     switch. Fix: only the tab that hid + the tab that showed.
 *  6. Prayer countdown/card ticked once per resume signal
 *     (visibility+pageshow+focus+appStateChange burst). Fix: 300 ms
 *     dedupe, still ungated (frozen-countdown fix stands).
 *  7. Boody GSAP registry grew forever; visibilitychange iterated
 *     thousands of dead tweens on resume; pointer lean forced layout
 *     via getBoundingClientRect. Fix: prune + 1 s rect cache.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PREFETCH_QUIET_MS,
  __resetIdleTabPrefetchForTesting,
  isPrefetchQuiet,
  scheduleIdleTabPrefetch,
} from '../shared/idleTabPrefetch.js';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

// --- 1. Prefetch quiet window -----------------------------------------
assert.equal(isPrefetchQuiet(0, 1000), true, 'never interacted = quiet');
assert.equal(isPrefetchQuiet(1000, 1000 + PREFETCH_QUIET_MS - 1), false,
  'inside the quiet window after a tap: no chunk parse');
assert.equal(isPrefetchQuiet(1000, 1000 + PREFETCH_QUIET_MS), true,
  'quiet window elapsed: prefetch may start');

async function quietSchedulerTest(): Promise<void> {
  __resetIdleTabPrefetchForTesting();
  let now = 1000;
  let lastInteraction = 1000; // user just tapped / is navigating
  const loadedAt: number[] = [];
  scheduleIdleTabPrefetch({
    tabIds: ['payments'],
    loaders: { payments: async () => { loadedAt.push(now); } },
    initialDelayMs: 0,
    staggerMs: 0,
    gate: () => true,
    isRouteAllowed: () => true,
    isHidden: () => false,
    requestIdle: (cb) => cb(),
    sleep: async (ms) => { now += ms; },
    now: () => now,
    lastInteractionAt: () => lastInteraction,
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(loadedAt, [1000 + PREFETCH_QUIET_MS],
    'chunk load waited for the full quiet window after last interaction');

  // A tap DURING the wait extends it.
  __resetIdleTabPrefetchForTesting();
  now = 1000;
  lastInteraction = 1000;
  loadedAt.length = 0;
  let sleeps = 0;
  scheduleIdleTabPrefetch({
    tabIds: ['payments'],
    loaders: { payments: async () => { loadedAt.push(now); } },
    initialDelayMs: 0,
    staggerMs: 0,
    gate: () => true,
    isRouteAllowed: () => true,
    isHidden: () => false,
    requestIdle: (cb) => cb(),
    sleep: async (ms) => {
      now += ms;
      sleeps += 1;
      if (sleeps === 2) lastInteraction = now; // tap mid-wait
    },
    now: () => now,
    lastInteractionAt: () => lastInteraction,
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(loadedAt[0] >= 1000 + PREFETCH_QUIET_MS * 2 - 1,
    `tap during quiet wait extended it (loaded at ${loadedAt[0]})`);
}

// --- Source pins -------------------------------------------------------
const prefetchSrc = read('../shared/idleTabPrefetch.ts');
assert.ok(prefetchSrc.includes('deadline.timeRemaining() < 10'),
  'idle deadline honoured: near-empty slot requeues instead of parsing');
assert.ok(prefetchSrc.includes("'pointerdown'") && prefetchSrc.includes("'scroll'"),
  'interaction tracker covers taps and scrolls');
assert.ok(prefetchSrc.includes('await waitForQuiet()'),
  'every chunk waits for quiet before loading');

const sw = read('../../public/sw.js');
assert.ok(!sw.includes('.blob()'),
  'SW no longer materialises whole chunks via clone().blob()');
assert.ok(sw.includes('new Response(response.body'),
  'SW streams the chunk body with the immutable header');
assert.ok(sw.includes('keepPrevious'),
  'activate keeps the previous build cache for a still-running old page');
assert.ok(sw.includes('Previous-build fallback'),
  'fetch falls back to the previous build cache before network');

const app = read('../App.tsx');
assert.ok(app.includes('timeout: 30000'),
  'Boody mount not forced at 3.7s mid-navigation');
assert.ok(app.includes('prevMediaTabRef'),
  'media silencing only touches the tab that hid + the tab that showed');
assert.ok(!app.includes("querySelectorAll('[data-kept-alive-tab]').forEach"),
  'no full kept-alive forest scan on every switch');

const nav = read('../components/BottomNav.tsx');
assert.ok(nav.includes('dockSizeRef'),
  'dock geometry cached instead of forced-layout reads per frame');
assert.ok(nav.includes('dockVarsRef'),
  'unchanged dock CSS vars are not rewritten (style invalidation)');
assert.ok(!nav.includes('dock.offsetHeight *') && !nav.includes('dock.offsetWidth *'),
  'applyDockProgress reads no layout geometry');

const prayer = read('../components/PrayerHomeCard.tsx');
assert.equal((prayer.match(/nowMs - lastTickAt < 300/g) || []).length, 2,
  'countdown + card dedupe the resume-signal burst');
assert.ok(prayer.includes("document.addEventListener('visibilitychange', tick)"),
  'resume tick still ungated (frozen-countdown fix stands)');

const living = read('../components/boodyLiving.ts');
assert.ok(living.includes('const prune='),
  'GSAP registry prunes finished tweens (resume burst bounded)');
assert.ok(living.includes('cachedRect'),
  'pointer lean reuses a 1s rect instead of forcing layout');

void quietSchedulerTest().then(() => {
  console.log('hangNavResume20261224: all checks passed');
});
