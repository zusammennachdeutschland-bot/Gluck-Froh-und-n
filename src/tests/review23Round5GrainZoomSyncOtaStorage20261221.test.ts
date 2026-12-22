import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { negotiateProtocol, adaptOutboundPayloadForPeer } from '../services/sync/protocolNegotiator';
import { runForceFullSyncForPeers } from '../services/sync/autoSyncEngine';
import { isStrictLoopbackRequest } from '../server/grainServerProxy';
import { parseZoomTokenExpiresInSec } from '../server/zoomServerProxy';

/**
 * Review23 ROUND5 cross-review: Grain/Zoom + Sync/OTA/Storage.
 * NEW holes only (round1-4 groups re-verified separately).
 * Unwired on purpose (own targeted test, no package.json edit).
 */
const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
(globalThis as any).window = {
  localStorage: (globalThis as any).localStorage,
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => true,
};
(globalThis as any).document = { addEventListener: () => {}, hidden: false, visibilityState: 'visible' };
(globalThis as any).CustomEvent = class { constructor(public type: string) {} };

async function main(): Promise<void> {
  // 1) Protocol negotiation: NaN/Infinity/fractional versions (PeerJS
  // structured-clone carries them) passed every boundary comparison
  // and negotiated "compatible" — NaN at version NaN. A present but
  // invalid version is incompatible, never legacy-compatible.
  for (const bad of [NaN, Infinity, -Infinity, 2.5, -1, 1e21]) {
    const neg = negotiateProtocol({ protocolVersion: bad } as any);
    assert.equal(neg.status, 'incompatible', `protocolVersion ${bad} must be refused`);
    assert.equal(neg.negotiatedVersion, 0);
  }
  for (const badMin of [NaN, Infinity, 1.5, -2]) {
    const neg = negotiateProtocol({ protocolVersion: 2, minSupportedVersion: badMin } as any);
    assert.equal(neg.status, 'incompatible', `minSupportedVersion ${badMin} must be refused`);
  }
  // Genuine headers still negotiate; missing header stays legacy v1.
  assert.equal(negotiateProtocol({ protocolVersion: 2, minSupportedVersion: 1 } as any).status, 'compatible');
  // R42: numeric-string shapes are parsed, then boundary-enforced —
  // '2' negotiates, '99' still demands an upgrade (not ignored).
  assert.equal(negotiateProtocol({ protocolVersion: 2, minSupportedVersion: '2' } as any).status, 'compatible');
  assert.equal(negotiateProtocol({ protocolVersion: 2, minSupportedVersion: '99' } as any).status, 'upgrade_required');
  assert.equal(negotiateProtocol(undefined).isLegacy, true);
  assert.equal(negotiateProtocol({ protocolVersion: 0 } as any).status, 'upgrade_required');
  // Adapt must not crash on a missing records map or count a string
  // bucket's characters as entities.
  const adapted: any = adaptOutboundPayloadForPeer(
    { senderDeviceId: 'd1', records: { lessons: 'abc', students: [{ id: 's1' }] } } as any, 2, []);
  assert.equal(adapted.metadata.totalEntitiesCount, 1);
  const adaptedEmpty: any = adaptOutboundPayloadForPeer({ senderDeviceId: 'd1' } as any, 2, []);
  assert.equal(adaptedEmpty.metadata.totalEntitiesCount, 0);

  // 2) Outgoing event queue: a far-future stored timestamp never aged
  // out (negative age until that date + 30 days) and rode every delta
  // effectively forever. It is clamped to now — still delivered, then
  // expires on the normal schedule.
  const Q = await import('../services/sync/syncEventQueue');
  const { storage } = await import('../services/storageService');
  const future = Date.now() + 10 * 365 * 24 * 3600 * 1000;
  await storage.setItem('dl_sync_outgoing_events', [
    { id: 'evt_future', type: 'session_cancelled', payload: { lessonId: 'l9' }, timestamp: future, deviceId: 'd1' },
  ] as any);
  Q.__resetSyncEventQueueForTests();
  const pending = await Q.syncEventQueue.getPendingEvents();
  assert.equal(pending.length, 1, 'future event is kept for delivery, not dropped');
  assert.ok(pending[0].timestamp <= Date.now() + 5 * 60 * 1000,
    'future timestamp clamped so the 30-day expiry can ever fire');

  // 3) Force-full sync: duplicate peer rows ran (and reported) the
  // same peer twice; whitespace ids were dialed as peers.
  const ran: string[] = [];
  const force = await runForceFullSyncForPeers(['peer-a', 'peer-a', '  ', 'peer-b'], async (peerId) => {
    ran.push(peerId);
    return { success: true };
  });
  assert.deepEqual(ran, ['peer-a', 'peer-b']);
  assert.deepEqual(force.syncedPeerIds, ['peer-a', 'peer-b']);
  // Disabling auto-sync mid-flush/background-pass must stop the loop
  // (only the pending debounce was cancelled before). Source pin: the
  // loops need a live data source + peer to exercise behaviourally.
  const engine = readFileSync('src/services/sync/autoSyncEngine.ts', 'utf8');
  assert.ok((engine.match(/if \(!this\.isAutoSyncEnabled\)/g) || []).length >= 4,
    'flush entry + per-peer + background per-peer all honour toggle-off');

  // 4) Loopback gate: only the first X-Forwarded-For hop was checked
  // and X-Real-IP was ignored when XFF was present — behind a loopback
  // reverse proxy a remote client spoofing XFF 127.0.0.1 read as
  // loopback and could mint a local teacher session.
  const loopReq = (headers: Record<string, string>) =>
    ({ socket: { remoteAddress: '127.0.0.1' }, headers } as any);
  assert.equal(isStrictLoopbackRequest(loopReq({ 'x-forwarded-for': '127.0.0.1, 203.0.113.5' })), false,
    'spoofed first hop with real remote hop after it must refuse');
  assert.equal(isStrictLoopbackRequest(loopReq({
    'x-forwarded-for': '127.0.0.1', 'x-real-ip': '203.0.113.5',
  })), false, 'conflicting X-Real-IP must refuse');
  assert.equal(isStrictLoopbackRequest(loopReq({ 'x-forwarded-for': '127.0.0.1, ::1' })), true,
    'all-loopback chain still passes');
  assert.equal(isStrictLoopbackRequest(loopReq({ 'x-real-ip': '127.0.0.2' })), true);
  assert.equal(isStrictLoopbackRequest(loopReq({ origin: 'ftp://localhost' })), false,
    'non-http(s) origin scheme must refuse');
  assert.equal(isStrictLoopbackRequest(loopReq({ origin: 'http://127.0.0.2:3000' })), true,
    'rest of 127/8 origin is loopback');

  // 5) Zoom token cache: expires_in Infinity/huge cached the access
  // token effectively forever. Clamped to [120s, 2h], default 1h.
  assert.equal(parseZoomTokenExpiresInSec(Infinity), 3600);
  assert.equal(parseZoomTokenExpiresInSec(1e12), 7200);
  assert.equal(parseZoomTokenExpiresInSec(3600), 3600);
  assert.equal(parseZoomTokenExpiresInSec(30), 120);
  assert.equal(parseZoomTokenExpiresInSec(undefined), 3600);
  assert.equal(parseZoomTokenExpiresInSec(-5), 3600);
  assert.equal(parseZoomTokenExpiresInSec('1800'), 1800);

  console.log('review23Round5GrainZoomSyncOtaStorage: all checks passed');
}

main().catch((err) => { console.error(err); process.exit(1); });
