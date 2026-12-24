import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Home initial overlap (2026-12-23, Abdo's video): first frame showed
 * the stats/monthly cards painted over the prayer-card area, then the
 * layout settled and scrolling repainted it clean.
 *
 * Root causes pinned here (all in App.tsx / Skeleton.tsx; the prayer
 * card itself is in-flow, no absolute/negative-margin widget exists
 * on home — DailyStats/MonthlyOverview are plain in-flow cards):
 * 1. The tab wrapper ran TWO transform+opacity entrances at once on
 *    the whole scroll content: motion fadeRise (JS spring, inline
 *    transform) + .animate-tab-switch (CSS keyframes). CSS animations
 *    override the inline transform while running, then hand the layer
 *    back to the spring mid-flight at 250 ms; during a main-thread
 *    hang the spring stalls at `hidden` while the compositor finishes
 *    the CSS pass, so the huge transformed layer repaints in pieces.
 *    Fix: ONE entrance — the CSS one.
 * 2. The fixed OtaApprovalBanner sat inside the space-y tab wrapper:
 *    mounting async as first child gave the prayer card a space-y
 *    margin-top (10 px shift), and inside a transformed ancestor its
 *    fixed box was relative to the tall tab page during the entrance.
 * 3. Boody's idle mount could fire in the first gap after the home
 *    commit (mid-entrance) and stall the layer repaint parsing its
 *    ~1.6 MB chunk. Fix: 700 ms floor before idle scheduling.
 * 4. HomeSkeleton's first card (~76 px) was shorter than the collapsed
 *    prayer card (~104 px), so cards below jumped up on the swap.
 */

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

const app = read('src/App.tsx');

// 1) Single entrance animation on the tab wrapper.
assert.ok(!app.includes('variants={fadeRise}'), 'tab wrapper must not run motion fadeRise AND animate-tab-switch');
assert.ok(!app.includes('<motion.div'), 'tab wrapper is a plain div (CSS entrance only)');
assert.ok(app.includes('animate-tab-switch'), 'CSS tab-switch entrance kept');
// Tab keep-alive (2026-12-23) superseded the remount wrapper: the
// entrance now replays by applying the class only to the tab becoming
// active, without remounting (and recomputing) the page.
assert.ok(!app.includes('key={activeTab}'), 'no remount-per-tab wrapper');
assert.ok(app.includes("? 'space-y-2.5 sm:space-y-3 animate-tab-switch'"), 'entrance class only on the active kept tab');

// 2) Fixed OTA banner outside the animated space-y wrapper: it must
// appear after </PullToRefresh>, not before the prayer card.
const otaIdx = app.indexOf("{activeTab === 'home' && <React.Suspense fallback={null}><OtaApprovalBanner /></React.Suspense>}");
const pullCloseIdx = app.indexOf('</PullToRefresh>');
const prayerIdx = app.indexOf('<PrayerHomeCard />');
assert.ok(otaIdx > pullCloseIdx && pullCloseIdx > 0, 'OtaApprovalBanner mounted outside PullToRefresh/tab wrapper');
assert.ok(prayerIdx > 0 && prayerIdx < pullCloseIdx, 'prayer card still first home widget inside the wrapper');

// Widget order unchanged: prayer first, DailyStats (weekly+monthly) after.
assert.ok(app.indexOf('<DailyStats />') > prayerIdx, 'DailyStats stays below the prayer card in flow');

// 3) Boody idle mount has a floor past first paint/entrance.
assert.ok(app.includes('boodyMounted &&'), 'Boody still mounts deferred, not first commit');
assert.ok(/setTimeout\(\(\) => \{\s*\n\s*if \(cancelled\) return;\s*\n\s*if \(typeof ric === 'function'\) idleId = ric\(mount/.test(app),
  'Boody idle scheduling starts only after the floor timer');
assert.ok(app.includes('}, 700);'), '700 ms floor before Boody chunk request');

// 4) Skeleton reserves the prayer-card slot height.
const skeleton = read('src/components/Skeleton.tsx');
assert.ok(skeleton.includes('min-h-[104px]'), 'HomeSkeleton first card reserves prayer-card height');

console.log('✅ homeInitialOverlap20261223: single CSS entrance, OTA banner outside space-y wrapper, Boody mount floored, skeleton prayer slot reserved.');
