import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dexieCacheDelete, dexieCacheGet, dexieCachePut } from '../services/dexieCacheDb';
import { fadeRise, springSnappy, springSoft, tapScale } from '../utils/motionPresets';

/**
 * Open-source batch 2026-12-20 (Abdo: «ماشي أعمل 123»):
 * 1 Dexie, 2 Motion, 3 AutoAnimate. Pins that all three are real
 * dependencies wired into real surfaces, and that Dexie degrades
 * gracefully where IndexedDB does not exist (this test env).
 */

const read = (path: string) => readFileSync(path, 'utf8');

async function main(): Promise<void> {
  // 1) Dexie: dependency + cache DB + Grain card cache wiring.
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.dependencies.dexie, 'dexie is a dependency');
  assert.ok(pkg.dependencies.motion, 'motion is a dependency');
  assert.ok(pkg.dependencies['@formkit/auto-animate'], 'auto-animate is a dependency');

  const dexieDb = read('src/services/dexieCacheDb.ts');
  assert.ok(dexieDb.includes("super('gluck-cache-db')"), 'separate disposable cache DB');
  assert.ok(!dexieDb.includes("super('Glück_DB')"), 'never opens the real dataset DB');

  const grainCache = read('src/services/grainCardCache.ts');
  assert.ok(grainCache.includes('dexieCachePut'), 'grain cache persists to Dexie');
  assert.ok(grainCache.includes('persistToLocalStorage'), 'localStorage fallback kept');
  assert.ok(grainCache.includes('dexieCacheDelete'), 'clear drops the Dexie copy too');
  // Review 2026-12-20 hydration races: writes chain after the async
  // Dexie merge, clears tombstone against it, newer Dexie wins.
  assert.ok(
    grainCache.includes('dexieHydrationPromise.then(() => persist())'),
    'persist waits for Dexie hydration merge'
  );
  assert.ok(grainCache.includes('isTombstoned(entry)'), 'clear during hydration not resurrected');
  assert.ok(
    grainCache.includes('entry.cachedAtMs > existing.cachedAtMs'),
    'newer Dexie entry beats stale localStorage copy'
  );
  assert.ok(dexieDb.includes('noteDexieError'), 'permanent IndexedDB errors disable Dexie');

  // No IndexedDB in this environment: best-effort, never throws.
  assert.equal(await dexieCacheGet('missing'), null);
  assert.equal(await dexieCachePut('k', { a: 1 }), false);
  assert.equal(await dexieCacheDelete('k'), false);

  // 2) Motion: shared presets + reduced-motion at the root + real use.
  assert.equal((springSnappy as any).type, 'spring');
  assert.ok((springSoft as any).stiffness < (springSnappy as any).stiffness);
  assert.ok((fadeRise as any).hidden && (fadeRise as any).visible);
  assert.equal(tapScale.scale, 0.97);
  const app = read('src/App.tsx');
  assert.ok(app.includes('<MotionConfig reducedMotion="user">'), 'reduced motion honoured app-wide');
  // Home-overlap hunt 2026-12-23: the tab wrapper must run ONE
  // entrance only — fadeRise (JS spring) stacked on .animate-tab-switch
  // (CSS) made the huge scroll layer repaint in pieces on first frame.
  assert.ok(!app.includes('variants={fadeRise}'), 'tab switch does not stack fadeRise on animate-tab-switch');
  assert.ok(app.includes('animate-tab-switch'), 'tab switch keeps the single CSS entrance');

  // 3) AutoAnimate: hook + real list wiring, reduced-motion respected.
  const hook = read('src/hooks/useAutoAnimateList.ts');
  assert.ok(hook.includes('@formkit/auto-animate/react'));
  assert.ok(!hook.includes('disrespectUserMotionPreference: true'), 'reduced motion respected');
  const todo = read('src/components/QuickTodoWidget.tsx');
  assert.ok(todo.includes('useAutoAnimateList'), 'todo list animates add/remove');

  console.log('openSourceBatch20261220: all assertions passed');
}

void main();
