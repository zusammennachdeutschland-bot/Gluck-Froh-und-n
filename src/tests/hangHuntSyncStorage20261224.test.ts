/**
 * Hang hunt team 2/5 (2026-12-24) SYNC+STORAGE, incl. resume burst.
 * Pins:
 * 1. Revision coalescer max-wait: bulk bumps spaced past the fixed
 *    window publish once (trailing, capped), flush/cancel intact.
 * 2. diagFlipMergeDecisions aggregates: no per-completed-lesson
 *    console.log flood; downgrades still logged individually.
 * 3. Storage: repeat setItem of the identical queued value joins
 *    the pending flush (no debounce reset); many keys flush all.
 * 4. sendHeartbeat coalesces concurrent probes per device+token.
 * 5. Source pins: lessons/payments effect identity skip,
 *    localDataRef sanitize memo, getLocalData homework cache,
 *    resume throttles (presence/discovery/autoSync), dl_sync_state
 *    event detail + 15s poll.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRevisionCounterCoalescer } from '../services/sync/revisionCounterCoalescer';
import {
  diagFlipMergeDecisions, diagFlipClear, diagFlipGetLines,
} from '../utils/diagFlipLog';

// 1. Coalescer max-wait with fake timers.
{
  let now = 0;
  const realNow = Date.now;
  Date.now = () => now;
  try {
    const timers = new Map<number, { fn: () => void; at: number }>();
    let seq = 0;
    const fake = {
      setTimeout: (fn: () => void, ms: number) => {
        const id = ++seq; timers.set(id, { fn, at: now + ms }); return id;
      },
      clearTimeout: (h: unknown) => { timers.delete(h as number); },
    };
    const advance = (ms: number) => {
      now += ms;
      for (const [id, t] of [...timers]) {
        if (t.at <= now) { timers.delete(id); t.fn(); }
      }
    };
    let publishes = 0;
    const c = createRevisionCounterCoalescer(() => { publishes++; }, 1000, fake, 3000);
    // Bulk op: bump every 600ms (past a 250ms fixed window each time).
    for (let i = 0; i < 5; i++) { c.bump(); advance(600); }
    assert.equal(publishes, 1, `bulk burst published ${publishes}x, expected 1 (max-wait cap)`);
    // A longer burst publishes once per max-wait window, not per record.
    for (let i = 0; i < 10; i++) { c.bump(); advance(600); }
    assert.ok(publishes <= 3, `long burst published ${publishes}x for 15 bumps`);
    advance(5000);
    const beforeFlush = publishes;
    c.bump(); c.flush();
    assert.equal(publishes, beforeFlush + 1, 'flush publishes immediately');
    c.bump(); c.cancel(); advance(5000);
    assert.equal(publishes, beforeFlush + 1, 'cancel drops pending publish');
    assert.equal(c.isPending(), false);
  } finally {
    Date.now = realNow;
  }
}

// 2. diagFlip aggregate.
{
  diagFlipClear();
  const lessons = Array.from({ length: 450 }, (_, i) => ({
    id: 'l' + i, status: i % 3 ? 'completed' : 'scheduled', updatedAt: 1000 + i,
    date: '2026-12-24', groupName: 'G' + (i % 20),
  }));
  let logs = 0;
  const orig = console.log;
  console.log = () => { logs++; };
  try {
    diagFlipMergeDecisions(lessons, lessons, lessons, 'react_sync');
  } finally { console.log = orig; }
  assert.ok(logs <= 2, `merge decisions logged ${logs} lines for 450 lessons (was ~300)`);
  const lines = diagFlipGetLines();
  assert.ok(lines.some((l) => l.includes('MERGE react_sync summary interesting=300')),
    'summary line carries the interesting count');

  // Downgrade still individually visible.
  diagFlipClear();
  const ex = [{ id: 'x1', status: 'completed', updatedAt: 2000 }];
  const inc = [{ id: 'x1', status: 'scheduled', updatedAt: 1000 }];
  const mg = [{ id: 'x1', status: 'scheduled', updatedAt: 1000 }];
  console.log = () => {};
  try { diagFlipMergeDecisions(ex, inc, mg, 'react_sync'); } finally { console.log = orig; }
  assert.ok(diagFlipGetLines().some((l) => l.includes('DOWNGRADE->scheduled')),
    'downgrade line preserved');
}

// 3+4 need browser-ish globals; set up minimal localStorage/window.
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); },
};
(globalThis as any).window = globalThis;
(globalThis as any).addEventListener = () => {};
(globalThis as any).removeEventListener = () => {};
(globalThis as any).document = {
  hidden: false, visibilityState: 'visible',
  addEventListener: () => {}, removeEventListener: () => {},
};

const { storage } = await import('../services/storageService');
{
  const value = [{ id: 'a' }];
  const t0 = Date.now();
  const p1 = storage.setItem('hang_test_key', value);
  await new Promise((r) => setTimeout(r, 200));
  const p2 = storage.setItem('hang_test_key', value); // joins, no timer reset
  await Promise.all([p1, p2]);
  assert.ok(Date.now() - t0 < 420,
    `identical re-set reset the debounce (took ${Date.now() - t0}ms)`);
  assert.deepEqual(await storage.getItem('hang_test_key'), value);

  // Boot-storm shape: many keys queued together all land.
  const keys = Array.from({ length: 29 }, (_, i) => `hang_boot_${i}`);
  await Promise.all(keys.map((k, i) => storage.setItem(k, [{ id: i }])));
  for (let i = 0; i < keys.length; i++) {
    assert.deepEqual(await storage.getItem(keys[i]), [{ id: i }], `${keys[i]} landed`);
  }
  // Changed value still writes.
  await storage.setItem('hang_test_key', [{ id: 'b' }]);
  assert.deepEqual(await storage.getItem('hang_test_key'), [{ id: 'b' }]);
}

// 4. Heartbeat coalesce: legacy peer short-circuits without network,
// but concurrent calls for a real peer share one in-flight promise.
// (No broker in tests: the shared probe fails once, both callers
// get the same result object.)
{
  const { sendHeartbeat } = await import('../services/sync/syncClient');
  const peer: any = { deviceId: 'peer-hang-test', pairingToken: 'tok', deviceName: 'PC' };
  const a = sendHeartbeat(peer);
  const b = sendHeartbeat(peer);
  assert.equal(a, b, 'concurrent heartbeats share one in-flight probe');
  const res = await a;
  assert.equal(typeof res.ok, 'boolean');
}

// 5. Source pins for AppContext/resume wiring (no React render here).
const app = readFileSync(new URL('../context/AppContext.tsx', import.meta.url), 'utf8');
assert.ok(app.includes('lessons === lastFullLessonsActiveRef.current'),
  'lessons effect skips updateFull identity');
assert.ok(app.includes('payments === lastFullPaymentsActiveRef.current'),
  'payments effect skips updateFull identity');
assert.ok(app.includes('sanitizeCollectionMemo'),
  'localDataRef sanitizes zoom collections by identity memo');
assert.ok(app.includes('hwFingerprint'),
  'getLocalData caches homework on raw storage strings');
assert.ok(app.includes("createRevisionCounterCoalescer(() => {") && app.includes('}, 1000, undefined, 3000);'),
  'revision publish coalesced 1s trailing / 3s cap');
assert.ok(!app.includes('dedupedById.unshift') && !app.includes('deduped.unshift'),
  'no O(n^2) unshift dedup in payment save paths');

const presence = readFileSync(new URL('../services/sync/presenceService.ts', import.meta.url), 'utf8');
assert.ok(presence.includes('lastPulseStartedAt'), 'presence pulse resume throttle');
const discovery = readFileSync(new URL('../services/sync/discoveryService.ts', import.meta.url), 'utf8');
assert.ok(discovery.includes('lastProbeStartedAt'), 'rediscovery resume throttle');
const auto = readFileSync(new URL('../services/sync/autoSyncEngine.ts', import.meta.url), 'utf8');
assert.ok(auto.includes('resumeDeferTimer'), 'background sync deferred after resume');
const dl = readFileSync(new URL('../hooks/useDlSyncState.ts', import.meta.url), 'utf8');
assert.ok(dl.includes('DL_SYNC_STATE_POLL_MS = 15000'), 'dl_sync_state poll is a 15s safety net');
assert.ok(dl.includes('detail'), 'dl_sync_state_changed detail applied without IDB re-read');

console.log('hangHuntSyncStorage20261224: all assertions passed');
