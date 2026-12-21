/**
 * Review20 pass5 fix team A — worship/UI (4×P3).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review20Fix5Worship.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  cairoDateKey, mergeRacePrevNames, pushRaceBoard,
} from '../services/worship/raceTracker';
import { drillInPagesOpen } from '../shared/deferredTabSwitch';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const key = cairoDateKey();
const day = (q: number) => ({ p: [0, 0, 0, 0, 0], a: 0, q, t: 0, k: 0, f: 0 });

/** Fetch whose FIRST call blocks until released, then answers
 * `firstOk`; later calls answer ok immediately. Records bodies. */
function gatedFetch(firstOk = true) {
  const bodies: Array<Record<string, unknown>> = [];
  let release: (() => void) | null = null;
  let call = 0;
  const fetchFn = (async (_url: string, opts: { body: string }) => {
    call += 1;
    bodies.push(JSON.parse(opts.body));
    if (call === 1) {
      await new Promise<void>((r) => { release = r; });
      return { ok: firstOk };
    }
    return { ok: true };
  }) as unknown as typeof fetch;
  return { bodies, fetchFn, release: () => release?.() };
}
const tick = () => new Promise((r) => setTimeout(r, 10));

// P3-1: merge helper semantics.
await check('P3-1 mergeRacePrevNames: union, dedupe, drop current/empty', () => {
  assert.deepEqual(mergeRacePrevNames(['أ'], [''], 'ب'), ['أ']);
  assert.deepEqual(mergeRacePrevNames(['أ'], ['ب'], 'ج'), ['أ', 'ب']);
  assert.deepEqual(mergeRacePrevNames(['أ', 'ب'], ['ب'], 'ج'), ['أ', 'ب']);
  assert.deepEqual(mergeRacePrevNames(['أ'], ['ب'], 'أ'), ['ب'],
    'renamed back: never delete the current row');
  assert.deepEqual(mergeRacePrevNames([], [''], 'بودا'), []);
});

// P3-1 repro: rename in trailing slot, checklist tap replaces it.
await check('P3-1 trailing rename prev survives checklist replacement', async () => {
  const g = gatedFetch();
  const p1 = pushRaceBoard({ [key]: day(1) }, 'بودا5a', '', g.fetchFn);
  await tick();
  const p2 = pushRaceBoard({ [key]: day(1) }, 'بودا5b', 'بودا5a', g.fetchFn);
  const p3 = pushRaceBoard({ [key]: day(0) }, 'بودا5b', '', g.fetchFn);
  g.release();
  assert.deepEqual(await Promise.all([p1, p2, p3]), [true, true, true]);
  assert.equal(g.bodies.length, 2, 'running + one coalesced trailing');
  assert.equal(g.bodies[1].name, 'بودا', 'forced race name on the wire');
  assert.equal(g.bodies[1].prev, 'بودا5a',
    'old board row must still be deleted');
});

// P3-1 variant: rename push RUNNING and fails, prev-less trailing succeeds.
await check('P3-1 failed running rename prev carries into trailing', async () => {
  const g = gatedFetch(false);
  const p1 = pushRaceBoard({ [key]: day(1) }, 'بودا5d', 'بودا5c', g.fetchFn);
  await tick();
  const p2 = pushRaceBoard({ [key]: day(0) }, 'بودا5d', '', g.fetchFn);
  g.release();
  assert.deepEqual(await Promise.all([p1, p2]), [true, true]);
  assert.equal(g.bodies.length, 2);
  assert.equal(g.bodies[0].prev, 'بودا5c');
  assert.equal(g.bodies[1].prev, 'بودا5c',
    'trailing success must not let the caller forget the rename');
});

// P3-1: two coalesced renames owe both row deletions (one put each).
await check('P3-1 double rename A→B→C deletes both old rows', async () => {
  const g = gatedFetch();
  const p1 = pushRaceBoard({ [key]: day(1) }, 'بودا5e', '', g.fetchFn);
  await tick();
  const p2 = pushRaceBoard({ [key]: day(1) }, 'بودا5f', 'بودا5e', g.fetchFn);
  const p3 = pushRaceBoard({ [key]: day(0) }, 'بودا5g', 'بودا5f', g.fetchFn);
  g.release();
  assert.deepEqual(await Promise.all([p1, p2, p3]), [true, true, true]);
  const trailing = g.bodies.slice(1);
  assert.deepEqual(trailing.map((b) => b.name), ['بودا', 'بودا'], 'forced race name on the wire');
  assert.deepEqual(trailing.map((b) => b.prev).sort(), ['بودا5e', 'بودا5f']);
});

// P3-1: rename back B→A must not delete the (again current) A row.
// Under the forced «بودا» name both legacy names are owed prev
// deletions and the current row is never a prev.
await check('P3-1 rename back never prevs the current name', async () => {
  const g = gatedFetch();
  const p1 = pushRaceBoard({ [key]: day(1) }, 'بودا5h', '', g.fetchFn);
  await tick();
  const p2 = pushRaceBoard({ [key]: day(1) }, 'بودا5i', 'بودا5h', g.fetchFn);
  const p3 = pushRaceBoard({ [key]: day(0) }, 'بودا5h', 'بودا5i', g.fetchFn);
  g.release();
  assert.deepEqual(await Promise.all([p1, p2, p3]), [true, true, true]);
  const trailing = g.bodies.slice(1);
  assert.deepEqual(trailing.map((b) => b.prev).sort(), ['بودا5h', 'بودا5i']);
  assert.equal(trailing[0].name, 'بودا', 'forced race name on the wire');
});

// P3-2: banner hides under drill-in pages + deferred tab switch.
await check('P3-2 drillInPagesOpen reads the page marker', () => {
  const root = (n: number) => ({ querySelectorAll: () => ({ length: n }) });
  assert.equal(drillInPagesOpen(root(0)), false);
  assert.equal(drillInPagesOpen(root(1)), true);
  assert.equal(drillInPagesOpen(root(2)), true);
});

await check('P3-2 OTA banner hidden over pages, tap deferred', () => {
  const banner = read('src/components/OtaApprovalBanner.tsx');
  // Pass6: observer extracted to useDrillInPagesOpen (shared with
  // the floating network pill); banner consumes the hook.
  assert.ok(banner.includes('useDrillInPagesOpen()'),
    'banner must check for open drill-in pages');
  assert.ok(banner.includes('pageOpen) return null'),
    'banner must not render (inert, covering content) over a page');
  assert.ok(banner.includes('deferUntilPagesClosed(() => {'),
    'tap must route through the deferred switch');
  const deferredAt = banner.indexOf('deferUntilPagesClosed(() => {');
  const switchAt = banner.indexOf("setActiveTab('settings')");
  assert.ok(switchAt > deferredAt,
    'setActiveTab must live inside the deferred action, not direct');
  assert.equal((banner.match(/setActiveTab\(/g) || []).length, 1,
    'exactly one tab switch, the deferred one');
  assert.ok(banner.indexOf('requestOpenUpdater()') > deferredAt,
    'requestOpenUpdater rides the deferred action');
  const deferred = read('src/shared/deferredTabSwitch.ts');
  assert.ok(deferred.includes('export function drillInPagesOpen'));
  assert.ok(deferred.includes("querySelectorAll('[data-drill-in-page]')"));
  assert.ok(deferred.includes('export function useDrillInPagesOpen'),
    'shared hook must react to page open/close while mounted');
  assert.ok(deferred.includes('MutationObserver'),
    'hook must observe page mount/unmount');
});

// P3-3: gesture back stops the adhan (Java uncompiled — source pin).
await check('P3-3 AdhanActivity back: button + gesture + dispatcher', () => {
  const java = read('android/app/src/main/java/com/glueck/app/AdhanActivity.java');
  assert.ok(java.includes('public void onBackPressed()'),
    'onBackPressed override missing (gesture compat path)');
  const onBack = java.slice(java.indexOf('public void onBackPressed()'));
  assert.ok(onBack.slice(0, 120).includes('stopAdhan()'),
    'onBackPressed must stop the adhan, not just finish');
  assert.ok(java.includes('registerOnBackInvokedCallback'),
    'predictive-back dispatcher callback missing');
  assert.ok(java.includes('unregisterOnBackInvokedCallback'),
    'dispatcher callback must be unregistered in onDestroy');
  assert.ok(java.includes('Build.VERSION.SDK_INT >= 33'),
    'API 33+ guard for the dispatcher callback');
  assert.ok(java.includes('KEYCODE_BACK'),
    'button-back key path must stay');
  assert.ok(java.includes('KEYCODE_VOLUME_UP'),
    'volume-key stop must stay');
});

// P3-4: Hisn aria-disabled + Quran roving tabindex follows focus.
await check('P3-4 Hisn done button keeps focus (aria-disabled)', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.ok(!view.includes('disabled={done}'),
    'disabled-while-focused drops focus to <body>');
  assert.ok(view.includes('aria-disabled={done || undefined}'));
  assert.ok(view.includes('if (countOf(id) >= repeat) return;'),
    'done taps must be ignored in tap()');
  assert.ok(view.includes('— خلص'), 'done label stays reachable');
});

await check('P3-4 Quran roving tabindex follows arrow focus', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.ok(view.includes('const [focusedAyah, setFocusedAyah]'));
  assert.ok(view.includes('onFocus={() => setFocusedAyah(a.globalAyah)}'),
    'focus move must update the roving stop');
  assert.ok(view.includes('a.globalAyah === focusedAyah'),
    'tabIndex must key off the focused ayah');
  assert.ok(view.includes('setFocusedAyah(null)'),
    'surah change resets the stop to current/first');
  assert.ok(view.includes('currentInBrowsedSurah'),
    'current/first fallback must stay');
});

console.log(`\nreview20Fix5Worship: ${passed} checks passed`);
