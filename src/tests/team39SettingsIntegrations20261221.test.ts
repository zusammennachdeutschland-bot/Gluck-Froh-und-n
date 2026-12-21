import assert from 'node:assert/strict';
import {
  sanitizeIntegrationSyncState,
  mergeIntegrationSyncState,
  collectIntegrationSyncState,
  applyIntegrationSyncState
} from '../services/integrationSyncState';

/**
 * Team39 2026-12-21 — settings integration sync (non-secret Google
 * Calendar / Zoom / Grain). Bugs fixed in integrationSyncState.ts:
 * 1. A never-connected device's bare connected:false (no tombstone)
 *    un-connected the peer in LWW.
 * 2. Whole-entry LWW: a sparse newer entry (auto-sync toggle / timezone
 *    change) wiped the peer's account/calendar/connected state, and
 *    apply forced calendar status to needs_verification.
 * 3. A disconnect tombstone applied on the peer retained identity
 *    (masked ids/host/account/calendar); the next collect re-stamped
 *    updatedAt and resurrected that identity back to the sender.
 */

// --- 1: bare false = unknown, tombstoned false = disconnect ---
const bare = sanitizeIntegrationSyncState({
  zoom: { connected: false, hasCredentials: false, defaultTimezone: 'Africa/Cairo', updatedAt: 500 },
  grain: { connected: false, hasToken: false, enabled: false, updatedAt: 500 },
  googleCalendar: { connected: false, autoCloudSyncEnabled: false, updatedAt: 500 }
})!;
assert.equal(bare.zoom?.connected, undefined, 'bare zoom false is unknown, not disconnect');
assert.equal(bare.zoom?.hasCredentials, undefined);
assert.equal(bare.zoom?.defaultTimezone, 'Africa/Cairo', 'preference still syncs');
assert.equal(bare.grain?.connected, undefined);
assert.equal(bare.grain?.enabled, false, 'enabled toggle still syncs');
assert.equal(bare.googleCalendar?.connected, undefined);
assert.equal(bare.googleCalendar?.autoCloudSyncEnabled, false);
const tomb = sanitizeIntegrationSyncState({
  zoom: { connected: false, hasCredentials: false, disconnectedAt: 400, updatedAt: 500 }
})!;
assert.equal(tomb.zoom?.connected, false, 'tombstoned false stays a disconnect');

// never-connected PC (newer) must not un-connect the phone
const m1 = mergeIntegrationSyncState(
  { zoom: { connected: true, hasCredentials: true, hostEmail: 'h@example.com', updatedAt: 100 } },
  { zoom: { connected: false, hasCredentials: false, defaultTimezone: 'Europe/Berlin', updatedAt: 200 } }
)!;
assert.equal(m1.zoom?.connected, true, 'bare false does not disconnect peer');
assert.equal(m1.zoom?.hostEmail, 'h@example.com');
assert.equal(m1.zoom?.defaultTimezone, 'Europe/Berlin', 'newer preference wins');

// --- 2: sparse newer entry keeps peer identity; tombstone clears it ---
const m2 = mergeIntegrationSyncState(
  {
    googleCalendar: {
      accountEmail: 't@example.com', calendarId: 'cal-1', connected: true,
      autoCloudSyncEnabled: true, updatedAt: 100
    }
  },
  { googleCalendar: { autoCloudSyncEnabled: false, updatedAt: 200 } }
)!;
assert.equal(m2.googleCalendar?.calendarId, 'cal-1', 'sparse entry keeps calendar choice');
assert.equal(m2.googleCalendar?.connected, true);
assert.equal(m2.googleCalendar?.autoCloudSyncEnabled, false, 'sparse field wins');

const m3 = mergeIntegrationSyncState(
  {
    zoom: {
      connected: true, hasCredentials: true, maskedAccountId: 'acc••••1234',
      hostEmail: 'h@example.com', planType: 'licensed', defaultTimezone: 'Africa/Cairo', updatedAt: 100
    }
  },
  { zoom: { connected: false, disconnectedAt: 200, updatedAt: 200 } }
)!;
assert.equal(m3.zoom?.connected, false, 'tombstone disconnects');
assert.equal(m3.zoom?.maskedAccountId, undefined, 'tombstone clears masked id');
assert.equal(m3.zoom?.hostEmail, undefined, 'tombstone clears host');
assert.equal(m3.zoom?.planType, undefined);
assert.equal(m3.zoom?.hasCredentials, false);
assert.equal(m3.zoom?.defaultTimezone, 'Africa/Cairo', 'preference survives disconnect');

// reconnect after tombstone drops the old disconnectedAt
const m4 = mergeIntegrationSyncState(
  { zoom: { connected: false, disconnectedAt: 100, updatedAt: 100 } },
  { zoom: { connected: true, hasCredentials: true, updatedAt: 200 } }
)!;
assert.equal(m4.zoom?.connected, true);
assert.equal(m4.zoom?.disconnectedAt, undefined, 'reconnect clears tombstone');

// --- 3: apply round-trip over fake localStorage ---
const store = new Map<string, string>();
(globalThis as any).window = {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); }
  },
  dispatchEvent: () => true
};
store.set('glueck_zoom_ui_meta_v1', JSON.stringify({
  connected: true, hasCredentials: true, maskedAccountId: 'acc••••1234',
  maskedClientId: 'cli••••5678', planType: 'licensed', isBasicPlan: false,
  maxMeetingMinutes: 1440, hostEmail: 'h@example.com', defaultTimezone: 'Africa/Cairo'
}));
store.set('glueck_grain_integration_meta_v1', JSON.stringify({
  enabled: true, connected: true, hasToken: true, maskedToken: 'grain_pat_••••••••wxyz',
  tokenScope: 'recordings', grainUserId: 'gu-1', tokenName: 'main'
}));
store.set('glueck_google_calendar_connection_meta_v1', JSON.stringify({
  status: 'connected', accountEmail: 't@example.com', calendarId: 'cal-1',
  calendarSummary: 'Lessons', calendarTimeZone: 'Africa/Cairo', scopeVerified: true
}));
const base = collectIntegrationSyncState(1000)!;
assert.equal(base.zoom?.connected, true);

const now = Date.now();
const applied = applyIntegrationSyncState({
  zoom: { connected: false, disconnectedAt: now, updatedAt: now },
  grain: { connected: false, disconnectedAt: now, updatedAt: now },
  googleCalendar: { connected: false, disconnectedAt: now, updatedAt: now }
});
assert.deepEqual(applied.sort(), ['googleCalendar', 'grain', 'zoom']);
const zoomMeta = JSON.parse(store.get('glueck_zoom_ui_meta_v1')!);
assert.equal(zoomMeta.connected, false);
assert.equal(zoomMeta.maskedAccountId, null, 'apply tombstone clears masked id');
assert.equal(zoomMeta.hostEmail, null);
assert.equal(zoomMeta.planType, 'unknown');
assert.equal(zoomMeta.maxMeetingMinutes, null);
const grainMeta = JSON.parse(store.get('glueck_grain_integration_meta_v1')!);
assert.equal(grainMeta.maskedToken, null, 'apply tombstone clears masked token');
assert.equal(grainMeta.grainUserId, null);
const calMeta = JSON.parse(store.get('glueck_google_calendar_connection_meta_v1')!);
assert.equal(calMeta.status, 'disconnected');
assert.equal(calMeta.accountEmail, undefined, 'apply tombstone clears account');
assert.equal(calMeta.calendarId, undefined);

// no resurrection / no re-stamp on the next collect
const after = collectIntegrationSyncState(now + 60_000)!;
assert.equal(after.zoom?.updatedAt, now, 'collect after tombstone apply does not re-stamp');
assert.equal(after.zoom?.hostEmail, undefined, 'identity does not resurrect');
assert.equal(after.grain?.grainUserId, undefined);
assert.equal(after.googleCalendar?.calendarId, undefined);

// sparse apply (auto-sync only) must not downgrade calendar status
store.set('glueck_google_calendar_connection_meta_v1', JSON.stringify({ status: 'disconnected' }));
const sparseAt = Date.now() + 120_000;
applyIntegrationSyncState({ googleCalendar: { autoCloudSyncEnabled: false, updatedAt: sparseAt } });
assert.equal(
  JSON.parse(store.get('glueck_google_calendar_connection_meta_v1')!).status,
  'disconnected',
  'sparse entry leaves local calendar status alone'
);
assert.equal(store.get('gluck_google_auto_sync_enabled'), 'false', 'auto-sync preference applied');

console.log('team39 settings integrations ok');
