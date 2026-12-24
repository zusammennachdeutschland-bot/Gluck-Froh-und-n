/**
 * Hang fix 2026-12-24: presence must not notify (re-rendering every
 * useApp consumer via the provider value) on every 12s pulse when
 * nothing visible changed. Only a new entry or an online/offline
 * flip notifies; latency/heartbeat update silently.
 */
import assert from 'node:assert/strict';
import { PresenceService } from '../services/sync/presenceService';

const svc = new PresenceService();
let notifies = 0;
svc.subscribe(() => { notifies++; });
assert.equal(notifies, 1, 'subscribe delivers the initial map once');

// New entry notifies; steady same-state probes stay silent.
svc.updatePresenceManually('dev-1', true, 40);
assert.equal(notifies, 2, 'new online entry notifies');
svc.updatePresenceManually('dev-1', true, 55);
svc.updatePresenceManually('dev-1', true, 61);
assert.equal(notifies, 2, 'steady online probes do not notify');
assert.equal(svc.getDevicePresence('dev-1')?.latencyMs, 61,
  'latency still updates silently');

// A flip notifies exactly once; repeating it stays silent.
svc.updatePresenceManually('dev-1', false);
assert.equal(notifies, 3, 'online->offline flip notifies');
svc.updatePresenceManually('dev-1', false);
assert.equal(notifies, 3, 'repeated offline does not notify');
svc.updatePresenceManually('dev-1', true, 30);
assert.equal(notifies, 4, 'offline->online flip notifies');

// Legacy peer pulses: first sighting notifies, steady pulses don't.
const legacyPeer: any = {
  deviceId: 'dev-legacy', deviceName: 'Old PC', lastKnownIp: '', port: 0,
  protocolVersion: 1, capabilities: ['sync'],
};
svc.start(() => [legacyPeer]);
await new Promise((r) => setTimeout(r, 50));
const afterFirstPulse = notifies;
assert.ok(afterFirstPulse > 4, 'first legacy sighting notifies');
svc.pulseHeartbeats();
await new Promise((r) => setTimeout(r, 50));
svc.pulseHeartbeats();
await new Promise((r) => setTimeout(r, 50));
assert.equal(notifies, afterFirstPulse,
  'steady legacy pulses do not notify every 12s');
svc.stop();

console.log('hangPresenceNotify20261224: all assertions passed');
