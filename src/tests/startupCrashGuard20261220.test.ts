import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  collectIntegrationSyncState,
  dispatchIntegrationSyncChanged,
  applyIntegrationSyncState,
  sanitizeIntegrationSyncState
} from '../services/integrationSyncState';
import { buildGrainCardCacheKey, getCachedGrainCard } from '../services/grainCardCache';

/**
 * Startup crash guard (2026-12-20 evening push): the device showed the
 * ErrorBoundary immediately on launch. In the startup/data-load area
 * the new synchronous render-path code was
 * collectIntegrationSyncState() inside AppContext's
 * teacherSettingsRecord useMemo. With his essentially-full
 * localStorage (~5 MB) the snapshot write fails on quota, so:
 *  (1) every collect re-stamped updatedAt=now — the settings record
 *      changed on every render memo;
 *  (2) every integration meta save re-dispatched the change event
 *      (settings-timestamp + sync-revision bump + rerender) even when
 *      nothing changed, because the change-gate compared against a
 *      persisted snapshot that never landed;
 *  (3) a throwing localStorage.getItem propagated straight out of
 *      collect() into render — ErrorBoundary on launch.
 * These checks pin the hardened behaviour. No user data is deleted:
 * the snapshot is a disposable sync cache, kept in memory when the
 * persisted copy cannot land.
 */

const store = new Map<string, string>();
let events = 0;
let quotaFull = true;
let getItemThrows = false;
(globalThis as any).window = {
  localStorage: {
    getItem: (k: string) => {
      if (getItemThrows) throw Object.assign(new Error('denied'), { name: 'SecurityError' });
      return store.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (quotaFull && k === 'glueck_integration_sync_state_v1') {
        throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
      }
      store.set(k, v);
    },
    removeItem: (k: string) => { store.delete(k); }
  },
  dispatchEvent: () => { events += 1; return true; }
};
(globalThis as any).localStorage = (globalThis as any).window.localStorage;

store.set('glueck_zoom_ui_meta_v1', JSON.stringify({
  connected: true, hasCredentials: true, maskedAccountId: 'acc••••1234', defaultTimezone: 'Africa/Cairo'
}));
store.set('glueck_grain_integration_meta_v1', JSON.stringify({
  enabled: true, connected: true, hasToken: true, maskedToken: 'grain_pat_••••••••'
}));
// Corrupt / old shapes in the other meta keys must not throw either.
store.set('glueck_google_calendar_connection_meta_v1', 'not-json{{{');
store.set('gluck_google_auto_sync_enabled', 'true');
store.set('gluck_vercel_public_domain', 'https://example.vercel.app/');

// (1) Quota-full: unchanged meta keeps its timestamp across collects.
const first = collectIntegrationSyncState(1000)!;
assert.equal(first.zoom?.updatedAt, 1000);
assert.equal(collectIntegrationSyncState(2000)?.zoom?.updatedAt, 1000,
  'quota-failed snapshot write must not re-stamp updatedAt every collect');
assert.equal(collectIntegrationSyncState(3000)?.grain?.updatedAt, 1000);

// (2) Unchanged meta: dispatch is change-gated even though the
// persisted snapshot never landed.
dispatchIntegrationSyncChanged();
dispatchIntegrationSyncChanged();
assert.equal(events, 0, 'unchanged meta must not re-dispatch on quota-full storage');

// A real meta change still dispatches exactly once.
store.set('glueck_zoom_ui_meta_v1', JSON.stringify({ connected: false, hasCredentials: false }));
dispatchIntegrationSyncChanged();
assert.equal(events, 1, 'real disconnect dispatches once');
dispatchIntegrationSyncChanged();
assert.equal(events, 1, 'and does not repeat');

// (3) Throwing getItem: collect/dispatch/apply never throw into render.
getItemThrows = true;
assert.doesNotThrow(() => collectIntegrationSyncState(4000));
assert.doesNotThrow(() => dispatchIntegrationSyncChanged());
assert.doesNotThrow(() => applyIntegrationSyncState({ zoom: { connected: true, updatedAt: 5000 } }));
getItemThrows = false;

// Hostile shapes: arrays / primitives where objects are expected.
store.set('glueck_zoom_ui_meta_v1', JSON.stringify([1, 2, 3]));
store.set('glueck_grain_integration_meta_v1', JSON.stringify('oops'));
store.set('glueck_integration_sync_state_v1', JSON.stringify({ zoom: 'oops', grain: [1] }));
assert.doesNotThrow(() => collectIntegrationSyncState(6000));
assert.equal(sanitizeIntegrationSyncState({ zoom: { updatedAt: 'x' } }), undefined);
assert.equal(sanitizeIntegrationSyncState([1, 2]), undefined);

// Grain card cache: non-array recordingIds must not throw.
// Integrator: Team27 JSON-encoded the key ('::'/'+' joins collided
// across lesson/id splits); R45: a single non-array id is treated as
// [id] (same key as the array form), never a throw.
assert.equal(buildGrainCardCacheKey('l1', 'rec1' as any), '["l1",["rec1"]]');
assert.equal(buildGrainCardCacheKey('l1', 'rec1' as any), buildGrainCardCacheKey('l1', ['rec1']));
assert.equal(getCachedGrainCard('l1', 'rec1' as any), null);
assert.equal(getCachedGrainCard('l1', null as any), null);

// Wiring: the render memo guards the collect call.
const appContext = readFileSync('src/context/AppContext.tsx', 'utf8');
assert.ok(appContext.includes('integrationSyncState: collectIntegrationSyncState()'),
  'teacherSettingsRecord memo collects integration state');
const integrationSrc = readFileSync('src/services/integrationSyncState.ts', 'utf8');
assert.ok(integrationSrc.includes('memorySnapshot'),
  'quota-failed snapshot writes fall back to the in-memory snapshot');

console.log('startup crash guard ok');
