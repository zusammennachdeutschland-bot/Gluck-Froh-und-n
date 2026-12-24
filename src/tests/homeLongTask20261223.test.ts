import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PREFETCH_IDLE_TIMEOUT_MS,
  PREFETCH_INTERACTION_QUIET_MS,
  scheduleIdleTabPrefetch,
  __resetIdleTabPrefetchForTesting,
} from '../shared/idleTabPrefetch';

// Home long-task fixes 2026-12-23 (priorities 1, 2, 5):
// 1) portal publish dues once per pass over the full roster,
// 2) no-op bailouts (orchestrator / updateFull* / refresh identity),
// 5) prefetch + Boody idle timeouts raised, prefetch pauses after
//    user interaction.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

// --- 5: timeouts raised, interaction pause wired ---
assert.ok(PREFETCH_IDLE_TIMEOUT_MS >= 30000, 'prefetch idle timeout raised from 4s');
assert.ok(PREFETCH_INTERACTION_QUIET_MS >= 2000, 'interaction quiet window exists');
const app = read('src/App.tsx');
assert.ok(app.includes('ric(mount, { timeout: 30000 })'), 'Boody mount idle cap raised from 3s');
assert.ok(!app.includes('ric(mount, { timeout: 3000 })'), 'old Boody 3s cap gone');
const prefetchSrc = read('src/shared/idleTabPrefetch.ts');
assert.ok(prefetchSrc.includes('waitForInteractionQuiet'), 'prefetch waits for interaction quiet');
assert.ok(prefetchSrc.includes("'pointerdown'"), 'prefetch tracks interaction');

// Behaviour: a recent interaction delays the first chunk load until
// the quiet window passes.
{
  __resetIdleTabPrefetchForTesting();
  let now = 100000;
  const loaded: string[] = [];
  const sleeps: number[] = [];
  scheduleIdleTabPrefetch({
    tabIds: ['schedule'],
    loaders: { schedule: async () => { loaded.push('schedule'); } },
    initialDelayMs: 0,
    staggerMs: 0,
    gate: () => true,
    isRouteAllowed: () => true,
    isHidden: () => false,
    requestIdle: (cb) => cb(),
    sleep: async (ms) => { sleeps.push(ms); now += ms; },
    now: () => now,
    lastInteractionAt: () => 100000, // interacted "just now"
    onLoaded: (id) => loaded.push(`done:${id}`),
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepStrictEqual(loaded, ['schedule', 'done:schedule'], 'chunk loads after quiet window');
  assert.ok(
    sleeps.some((ms) => ms >= PREFETCH_INTERACTION_QUIET_MS - 1),
    `waited out the quiet window (sleeps=${sleeps.join(',')})`,
  );
  __resetIdleTabPrefetchForTesting();
}

// --- 1: dues once per pass ---
// Hang hunt 2026-12-24 superseded the exact shapes pinned here:
// dues now ride the PortalSnapshotPrecomputed object (with the
// discovered-recordings list) built once by getPrecomputed, and the
// pass yields a frame after >12ms of work instead of an 8ms timer.
// Same semantics: once over the full roster, builder fallback only.
const hook = read('src/hooks/useParentPortalSnapshotPublisher.ts');
assert.ok(
  /calculateDuePaymentCycles\(\s*s \|\| \[\],\s*g \|\| \[\],\s*fullLessons \|\| \[\],\s*p \|\| \[\]\s*\)/.test(hook),
  'hook computes dues once over the full roster',
);
assert.equal(
  (hook.match(/calculateDuePaymentCycles\(/g) || []).length,
  1,
  'hook has exactly one dues compute site (getPrecomputed, cached per pass)',
);
assert.ok(hook.includes('await getPrecomputed()'), 'hook passes precomputed facts to the builder');
assert.ok(
  hook.includes('performance.now() - lastYieldAt > 12') && hook.includes('await yieldToFrame()'),
  'publish pass yields a frame in ~12ms slices',
);
const publisher = read('src/services/parentPortalSnapshotPublisher.ts');
assert.ok(publisher.includes('precomputed?: PortalSnapshotPrecomputed'), 'builder accepts precomputed facts');
assert.ok(
  publisher.includes('precomputed?.dueCycles') && publisher.includes('?? calculateDuePaymentCycles('),
  'builder falls back to per-student compute only when not precomputed',
);

// --- 2: no-op bailouts ---
const orchestrator = read('src/services/sync/syncOrchestrator.ts');
assert.strictEqual(
  (orchestrator.match(/mergeResult\.diff\.created === 0/g) || []).length,
  2,
  'both merge loops bail out on a no-op merge',
);
const ctx = read('src/context/AppContext.tsx');
assert.ok(ctx.includes('const isIdentityNoOp'), 'identity no-op helper exists');
assert.ok(
  (ctx.match(/isIdentityNoOp\(/g) || []).length >= 4,
  'updateFull lessons/payments/students + refresh use the bailout',
);
assert.ok(
  ctx.includes('return isIdentityNoOp(nextLessons, prev) ? prev : nextLessons;'),
  'refresh keeps lessons identity when nothing changed',
);

console.log('homeLongTask20261223: all assertions passed');
