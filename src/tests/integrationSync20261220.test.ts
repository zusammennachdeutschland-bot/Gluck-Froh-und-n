import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  sanitizeIntegrationSyncState,
  mergeIntegrationSyncState,
  collectIntegrationSyncState,
  applyIntegrationSyncState
} from '../services/integrationSyncState';

/**
 * Integration config sync (Abdo 2026-12-20: «الـ API بتاع جوجل وزوم وكل
 * حاجة تخش جوا المزامنة»). Non-secret Google Calendar / Zoom / Grain
 * config + disconnect tombstones travel in the P2P settings record;
 * credentials/OAuth tokens never do (whitelist sanitizer).
 */
const read = (p: string) => readFileSync(p, 'utf8');

// --- sanitizer: whitelist + secret-shaped values dropped ---
const dirty = sanitizeIntegrationSyncState({
  googleCalendar: {
    accountEmail: 'teacher@example.com', calendarId: 'cal-1', connected: true,
    updatedAt: 100, accessToken: 'ya29.SECRET', refreshToken: 'SECRET'
  },
  zoom: {
    connected: true, hasCredentials: true, maskedAccountId: 'acc••••1234',
    maskedClientId: 'raw-unmasked-client-id', clientSecret: 'SECRET', updatedAt: 100
  },
  grain: { enabled: true, connected: true, maskedToken: 'grain_pat_••••••••', token: 'SECRET', updatedAt: 100 },
  evil: { updatedAt: 999 }
})!;
assert.equal(dirty.googleCalendar?.calendarId, 'cal-1');
assert.ok(!JSON.stringify(dirty).includes('SECRET'), 'no secret value survives sanitize');
assert.equal(dirty.zoom?.maskedAccountId, 'acc••••1234');
assert.equal(dirty.zoom?.maskedClientId, undefined, 'unmasked id dropped');
assert.equal((dirty as any).evil, undefined, 'unknown integration dropped');
assert.equal(sanitizeIntegrationSyncState({ zoom: { connected: true } }), undefined, 'no updatedAt = dropped');
assert.equal(sanitizeIntegrationSyncState(null), undefined);

// --- merge: per-integration LWW ---
const merged = mergeIntegrationSyncState(
  { zoom: { connected: true, updatedAt: 200 }, grain: { enabled: true, updatedAt: 100 } },
  { zoom: { connected: false, disconnectedAt: 150, updatedAt: 150 }, grain: { enabled: false, updatedAt: 300 } }
)!;
assert.equal(merged.zoom?.connected, true, 'newer local zoom wins');
assert.equal(merged.grain?.enabled, false, 'newer incoming grain wins');

// --- collect/apply round-trip over a fake localStorage ---
const store = new Map<string, string>();
(globalThis as any).window = {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); }
  },
  dispatchEvent: () => true
};
store.set('glueck_google_calendar_connection_meta_v1', JSON.stringify({
  status: 'connected', accountEmail: 'teacher@example.com', calendarId: 'cal-1', calendarTimeZone: 'Africa/Cairo'
}));
store.set('glueck_zoom_ui_meta_v1', JSON.stringify({
  connected: true, hasCredentials: true, maskedAccountId: 'acc••••1234', defaultTimezone: 'Africa/Cairo'
}));
store.set('glueck_grain_integration_meta_v1', JSON.stringify({
  enabled: true, connected: true, hasToken: true, maskedToken: 'grain_pat_••••••••'
}));

const collected = collectIntegrationSyncState(1000)!;
assert.equal(collected.googleCalendar?.calendarId, 'cal-1');
assert.equal(collected.googleCalendar?.connected, true);
assert.equal(collected.zoom?.updatedAt, 1000);
assert.equal(collected.grain?.enabled, true);
// unchanged meta keeps its timestamp — no ping-pong
assert.equal(collectIntegrationSyncState(2000)?.zoom?.updatedAt, 1000, 'stable updatedAt when unchanged');

// disconnect flip stamps the tombstone
store.set('glueck_zoom_ui_meta_v1', JSON.stringify({ connected: false, hasCredentials: false }));
const afterDisconnect = collectIntegrationSyncState(3000)!;
assert.equal(afterDisconnect.zoom?.connected, false);
assert.equal(afterDisconnect.zoom?.disconnectedAt, 3000, 'disconnect tombstone stamped');

// peer apply: newer disconnect lands, older state does not resurrect
store.set('glueck_zoom_ui_meta_v1', JSON.stringify({ connected: true, hasCredentials: true }));
const applied = applyIntegrationSyncState({ zoom: { connected: false, disconnectedAt: 9999999999000, updatedAt: 9999999999000 } });
assert.deepEqual(applied, ['zoom']);
assert.equal(JSON.parse(store.get('glueck_zoom_ui_meta_v1')!).connected, false, 'tombstone clears local connected');
assert.equal(JSON.parse(store.get('glueck_zoom_ui_meta_v1')!).hasCredentials, false);
assert.deepEqual(
  applyIntegrationSyncState({ zoom: { connected: true, updatedAt: 8000 } }),
  [],
  'stale peer state ignored'
);
// calendar apply never claims a live token
store.set('glueck_google_calendar_connection_meta_v1', JSON.stringify({ status: 'disconnected', calendarId: 'cal-1' }));
applyIntegrationSyncState({
  googleCalendar: { calendarId: 'cal-2', connected: true, updatedAt: 9999999999500 }
});
const calMeta = JSON.parse(store.get('glueck_google_calendar_connection_meta_v1')!);
assert.equal(calMeta.calendarId, 'cal-2', 'peer calendar choice applied');
assert.notEqual(calMeta.status, 'connected', 'peer state never fakes a live OAuth token');

// --- wiring present in the sync path ---
assert.ok(read('src/services/sync/mergeEngine.ts').includes('mergeIntegrationSyncState('), 'merge carries integration state');
assert.ok(read('src/context/AppContext.tsx').includes('integrationSyncState: collectIntegrationSyncState()'), 'settings record collects it');
assert.ok(read('src/context/AppContext.tsx').includes('applyIntegrationSyncState(incoming.integrationSyncState)'), 'receive applies it');
for (const f of ['src/services/zoomService.ts', 'src/services/grainService.ts', 'src/services/calendarSyncService.ts']) {
  assert.ok(read(f).includes('dispatchIntegrationSyncChanged()'), `${f} notifies on meta save`);
}
assert.ok(!/clientSecret|accessToken|refreshToken/.test(read('src/services/integrationSyncState.ts').replace(/\/\*[\s\S]*?\*\//g, '')), 'sync service holds no credential fields');

console.log('integration sync state ok');
