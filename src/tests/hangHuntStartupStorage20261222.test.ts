import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Hang hunt 2026-12-22 (startup + storage slice): Abdo's app hangs
 * and queued taps execute later. Pins:
 *  1. Oversize core collection (dl_lessons-like, >512 KB mirror cap)
 *     is serialized once, then skipped while its count stays put —
 *     no stringify/encode/sync-write per save flush.
 *  2. A mirror quota failure into the full localStorage suppresses
 *     mirror retries for the key (primary copy is authoritative);
 *     the sole-copy path (primary failed) is never suppressed.
 *  3. getPrimaryItem reads the primary DB in one call, no mirror.
 *  4. Startup: Boody chunk mounts on idle, GlobalSearch/trash/
 *     network-monitor mount only when needed, migration + daily
 *     auto-backup defer to idle, prayer scene pauses offscreen.
 */

const lsStore = new Map<string, string>();
let quotaFull = false;
let setAttempts = 0;
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = {
  getItem: (k: string) => (lsStore.has(k) ? lsStore.get(k)! : null),
  setItem: (k: string, v: string) => {
    setAttempts++;
    if (quotaFull) {
      const err: any = new Error('quota');
      err.name = 'QuotaExceededError';
      throw err;
    }
    lsStore.set(k, String(v));
  },
  removeItem: (k: string) => { lsStore.delete(k); },
  clear: () => lsStore.clear(),
  key: (i: number) => [...lsStore.keys()][i] ?? null,
  get length() { return lsStore.size; },
};
(globalThis as any).window.dispatchEvent = () => true;
(globalThis as any).CustomEvent = class {
  constructor(public type: string, public detail?: unknown) {}
};

async function main(): Promise<void> {
  const svc = await import('../services/storageService');
  svc.__resetMirrorSkipForTests();

  // 1. Oversize collection: serialize once, then skip.
  let toJsonCalls = 0;
  const bigLessons = Array.from({ length: 1800 }, (_, i) => ({
    id: 'ls' + i,
    notes: 'x'.repeat(400),
    toJSON() { toJsonCalls++; return { id: 'ls' + i, notes: 'x'.repeat(400) }; },
  }));
  assert.equal(svc.safeLocalStorageSetItem('dl_lessons', bigLessons as any, true), true);
  const afterFirst = toJsonCalls;
  assert.ok(afterFirst > 0, 'first oversize write serializes to learn size');
  assert.equal(lsStore.has('dl_lessons'), false, 'oversize mirror dropped');
  assert.equal(svc.safeLocalStorageSetItem('dl_lessons', bigLessons as any, true), true);
  assert.equal(toJsonCalls, afterFirst, 'second flush skips stringify entirely');
  // Material shrink re-checks (mirror can come back under the cap).
  const small = [{ id: 'only', notes: 'y' }];
  assert.equal(svc.safeLocalStorageSetItem('dl_lessons', small as any, true), true);
  assert.equal(lsStore.get('dl_lessons'), JSON.stringify(small), 'shrunk collection mirrors again');

  // 2. Quota suppression (primary saved) vs sole-copy (never).
  svc.__resetMirrorSkipForTests();
  quotaFull = true;
  setAttempts = 0;
  assert.equal(svc.safeLocalStorageSetItem('dl_payments', [{ id: 'p1' }] as any, true), false,
    'first mirror attempt reports quota failure');
  const attemptsAfterFirst = setAttempts;
  assert.ok(attemptsAfterFirst >= 2, 'first failure still evicts + retries once');
  assert.equal(svc.safeLocalStorageSetItem('dl_payments', [{ id: 'p2' }] as any, true), true,
    'suppressed mirror returns primary-is-durable');
  assert.equal(setAttempts, attemptsAfterFirst, 'no sync LS write attempt while suppressed');
  // Sole copy: primary did NOT save — must keep trying every time.
  const beforeSole = setAttempts;
  assert.equal(svc.safeLocalStorageSetItem('dl_payments', [{ id: 'p3' }] as any, false), false);
  assert.ok(setAttempts > beforeSole, 'sole-copy write is never suppressed');
  quotaFull = false;
  svc.__resetMirrorSkipForTests();
  assert.equal(svc.safeLocalStorageSetItem('dl_payments', [{ id: 'p4' }] as any, true), true);
  assert.equal(lsStore.get('dl_payments'), JSON.stringify([{ id: 'p4' }]),
    'mirror resumes after reset/space');

  // 3. getPrimaryItem: one primary read, mirror never consulted.
  svc.__setSimulatePrimaryDbForTests(true);
  await svc.storage.setItem('dl_probe', { from: 'primary' });
  await svc.storage.flushPendingWrites();
  lsStore.set('dl_probe', JSON.stringify({ from: 'mirror' }));
  assert.deepEqual(await svc.storage.getPrimaryItem('dl_probe'), { from: 'primary' });
  lsStore.set('dl_mirror_only', JSON.stringify({ from: 'mirror' }));
  assert.equal(await svc.storage.getPrimaryItem('dl_mirror_only'), null,
    'absent in primary = null even with a mirror present');
  svc.__setSimulatePrimaryDbForTests(false);

  // 4. Startup structure pins.
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes('boodyMounted &&'), 'Boody mounts after idle, not first commit');
  assert.ok(app.includes('requestIdleCallback'), 'idle scheduling used at startup');
  assert.ok(app.includes('{isGlobalSearchOpen && <GlobalSearchModal />}'),
    'search chunk loads on first open, not boot');
  assert.ok(app.includes('{isRecentlyDeletedModalOpen && <RecentlyDeletedModal />}'),
    'trash chunk loads on first open, not boot');
  assert.ok(app.includes('{activeLessonSession && <FloatingNetworkMonitor />}'),
    'network monitor only during a session');
  assert.ok(app.includes("void import('./services/migrationService')"),
    'migration still runs (idle), skeleton never held');
  const backup = readFileSync(
    new URL('../hooks/useAutomatedDailyBackup.ts', import.meta.url), 'utf8');
  assert.ok(backup.includes('requestIdleCallback'), 'daily backup defers to idle');
  const prayer = readFileSync(
    new URL('../components/PrayerHomeCard.tsx', import.meta.url), 'utf8');
  assert.ok(prayer.includes('IntersectionObserver'), 'prayer scene pauses offscreen');
  assert.ok(prayer.includes('settings.weatherAnimationEnabled && sceneInView'),
    'offscreen freeze uses existing wx-static path');
  const migration = readFileSync(
    new URL('../services/migrationService.ts', import.meta.url), 'utf8');
  assert.ok(migration.includes('storage.getPrimaryItem(key)'),
    'dynamic markers: one IDB read each');

  console.log('hangHuntStartupStorage20261222: all assertions passed');
}

void main();
