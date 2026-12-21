import assert from 'node:assert/strict';

/**
 * Review23 ROUND13 — Grain/Zoom/Sync/OTA/Storage.
 * NEW only (rounds 1-12 deduped): networkMonitor stop/start
 * generation, migration hasPrimaryItem read-failure clobber,
 * discovery probe coalescing + junk peer ids, Grain share-state
 * spelling variants / candidate masking / encoded placeholders,
 * Zoom history pwd + expiring-series junk, OTA prerelease APK /
 * cache-bust fragment / ready-check fail-open, syncClient PIN
 * truncation + whitespace pairing token, syncEventQueue mutation
 * isolation, appUpdate invalid build number.
 * Unwired on purpose: run directly with
 * `TZ=Africa/Cairo tsx src/tests/review23Round13GrainSync20261221.test.ts`.
 */
const mem = new Map<string, string>();
const lsStub = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
(globalThis as any).localStorage = lsStub;
const winListeners = new Map<string, Array<() => void>>();
(globalThis as any).window = {
  localStorage: lsStub,
  addEventListener: (t: string, fn: () => void) => {
    winListeners.set(t, [...(winListeners.get(t) || []), fn]);
  },
  removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost' },
};
(globalThis as any).document = {
  addEventListener: () => {}, removeEventListener: () => {},
  hidden: false, visibilityState: 'visible',
};
try {
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: true }, configurable: true, writable: true,
  });
} catch { /* Node's built-in navigator (onLine true) is fine */ }
(globalThis as any).CustomEvent = class { constructor(public type: string, public detail?: any) {} };

let passed = 0;
const check = async (name: string, fn: () => Promise<void> | void) => {
  await fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
};
const tick = () => new Promise((r) => setTimeout(r, 0));

async function main(): Promise<void> {
  await check('network monitor: stop/start generation + throwing subscriber', async () => {
    const { networkMonitorService } = await import('../services/networkMonitorService');
    const deferred: Array<(v: any) => void> = [];
    (globalThis as any).fetch = () => new Promise((resolve) => { deferred.push(resolve); });
    networkMonitorService.start();
    await tick();
    assert.equal(deferred.length, 1, 'first ping in flight');
    networkMonitorService.stop();
    networkMonitorService.start();
    await tick();
    assert.equal(deferred.length, 2, 'restart ping in flight');
    // The pre-stop ping finally succeeds: it must not count toward
    // (or overwrite) the restarted session's metrics.
    deferred[0]({ type: 'opaque', status: 0, ok: false });
    await tick(); await tick();
    assert.equal(networkMonitorService.getMetrics().successfulChecks, 0,
      'stale ping from before stop() does not pollute restarted metrics');
    assert.equal(networkMonitorService.getMetrics().totalChecks, 0);
    deferred[1]({ type: 'opaque', status: 0, ok: false });
    await tick(); await tick();
    assert.equal(networkMonitorService.getMetrics().successfulChecks, 1,
      'restarted session ping counts exactly once');
    networkMonitorService.stop();
    // A subscriber that throws on the initial snapshot must not leak
    // into the listener set (caller never receives an unsubscribe).
    let calls = 0;
    const unsub = networkMonitorService.subscribe(() => { calls += 1; throw new Error('boom'); });
    assert.equal(typeof unsub, 'function', 'subscribe survives throwing listener');
    unsub();
    networkMonitorService.start();
    await tick();
    assert.equal(calls, 1, 'unsubscribed throwing listener never called again');
    if (deferred[2]) deferred[2]({ type: 'opaque', status: 0, ok: false });
    await tick();
    networkMonitorService.stop();
  });

  await check('migration: primary read failure never clobbers newer IndexedDB', async () => {
    const storageMod = await import('../services/storageService');
    const { storage } = storageMod;
    storageMod.__setSimulatePrimaryDbForTests(true);
    try {
      await storage.setItem('dl_groups', [{ id: 'newer-idb' }]);
      await storage.flushPendingWrites();
      // Stale localStorage mirror (quota-failed mirror write scenario).
      mem.set('dl_groups', JSON.stringify([{ id: 'stale-ls' }]));
      mem.delete('dl_migrated_keys_v3');
      // Primary presence read fails transiently.
      storageMod.__setStorageFailureHookForTests((op, key) => {
        if (op === 'get' && key === 'dl_groups') throw new Error('idb read outage');
      });
      const { migrateFromLocalStorageToIndexedDB, getMigrationFailedKeys } =
        await import('../services/migrationService');
      try {
        await migrateFromLocalStorageToIndexedDB();
      } finally {
        storageMod.__setStorageFailureHookForTests(null);
      }
      assert.deepEqual(
        storageMod.__getSimulatedPrimaryDbValueForTests('dl_groups'),
        [{ id: 'newer-idb' }],
        'unreadable primary is not "absent": stale mirror must not overwrite it',
      );
      const failed = await getMigrationFailedKeys();
      assert.ok(failed.includes('dl_groups'), 'key recorded for retry, not silently done');
    } finally {
      storageMod.__setStorageFailureHookForTests(null);
    }
  });

  await check('discovery: concurrent probes coalesce, junk peer ids rejected', async () => {
    const disc = await import('../services/sync/discoveryService');
    const { presenceService } = await import('../services/sync/presenceService');
    let presenceUpdates = 0;
    const orig = presenceService.updatePresenceManually.bind(presenceService);
    (presenceService as any).updatePresenceManually = (...a: any[]) => {
      presenceUpdates += 1;
      return (orig as any)(...a);
    };
    try {
      const peer: any = { deviceId: 'dev-r13', deviceName: 'Phone', lastKnownIp: 'P2P (WebRTC)', port: 0 };
      const [a, b, c] = await Promise.all([
        disc.rediscoverPairedPeers([peer]),
        disc.rediscoverPairedPeers([peer]),
        disc.rediscoverPairedPeers([peer]),
      ]);
      assert.equal(presenceUpdates, 1, 'three concurrent probes of one peer = one heartbeat');
      assert.deepEqual([a.checkedCount, b.checkedCount, c.checkedCount], [1, 1, 1]);
      // After settling, a fresh probe really probes again.
      await disc.rediscoverPairedPeers([peer]);
      assert.equal(presenceUpdates, 2, 'settled probe is not cached forever');
    } finally {
      (presenceService as any).updatePresenceManually = orig;
    }
    assert.equal(disc.resolvePeerP2pTarget({ deviceId: '   ', port: 0 } as any), null,
      'whitespace device id is not a target');
    assert.equal(disc.resolvePeerP2pTarget({ deviceId: 12345, port: 0 } as any), null,
      'non-string device id does not crash / is not a target');
    // Loop: a throwing getPeers must not crash startup or the interval.
    const stop = disc.startRediscoveryLoop(() => { throw new Error('peers gone'); });
    stop();
  });

  await check('grain: share-state variants, candidate masking, placeholders, token', async () => {
    const g = await import('../services/grainService');
    const url = 'https://grain.com/app/recordings/rec123';
    // Restrictive spellings must fail closed even with is_public:true.
    for (const state of ['workspace-only', 'Workspace Members', 'private_link', 'org_only', 'team-only']) {
      const r = g.classifyGrainRecordingShareAccess({ url, share_state: state, is_public: true });
      assert.notEqual(r.classification, 'public_access_verified', `${state} must not go to parents`);
    }
    // Public spelling variants are recognised.
    assert.equal(
      g.classifyGrainRecordingShareAccess({ url, share_state: 'Anyone with the link' }).classification,
      'public_access_verified');
    // A junk first candidate must not mask a valid Grain URL behind it.
    const masked = g.classifyGrainRecordingShareAccess({
      recordingUrl: 'https://zoom.us/j/123456789',
      public_url: url,
      share_state: 'public',
    });
    assert.equal(masked.classification, 'public_access_verified');
    assert.equal(masked.validGrainPageUrl, url);
    // Encoded / credentialed placeholder shapes are not recordings.
    assert.equal(g.isPlaceholderGrainRecordingUrl('https://grain.com/app/recordings/%75nlinked'), true);
    assert.equal(g.isPlaceholderGrainRecordingUrl('https://grain.com/app/recordings/manual/'), true);
    assert.equal(g.isGrainRecordingUrl('https://user:pass@grain.com/app/recordings/rec123'), false,
      'credentialed URL is not a shareable recording link');
    assert.equal(g.isGrainRecordingUrl('https://grain.com:8443/app/recordings/rec123'), false,
      'non-default port is not Grain');
    assert.equal(g.isGrainRecordingUrl(url), true, 'legit link still valid');
    // Token pasted at the end of a sentence: trailing period is not token.
    assert.equal(
      g.normalizeGrainPersonalTokenInput('my token is grain_pat_abc123.'),
      'grain_pat_abc123');
    assert.equal(g.normalizeGrainPersonalTokenInput('grain_pat_abc123'), 'grain_pat_abc123');
  });

  await check('zoom: history pwd stripped, expiring series junk, credential label', async () => {
    const z = await import('../services/zoomService');
    const session: any = { id: 's1', groupId: 'g1' };
    const hist = z.appendZoomHistoryEntry([], {
      session,
      action: 'replaced' as any,
      previousJoinUrl: 'https://zoom.us/j/111?pwd=SECRET1&zak=SECRET2',
      newJoinUrl: 'https://zoom.us/j/222?pwd=SECRET3',
      nowMs: Number.NaN,
    });
    assert.ok(!JSON.stringify(hist).includes('SECRET'), 'history audit copy carries no pwd/zak');
    assert.ok(Number.isFinite(Date.parse(hist[0].recordedAt)), 'NaN nowMs does not throw / poison');
    // Stored join URLs keep pwd (parents need it) — sanitize must not strip.
    const stored = z.sanitizeZoomRecordForStorage({ joinUrl: 'https://zoom.us/j/222?pwd=KEEPME' });
    assert.ok(stored.joinUrl.includes('pwd=KEEPME'), 'live join url keeps passcode');

    const now = Date.parse('2026-12-21T12:00:00Z');
    const exp = '2026-12-28T12:00:00.000Z';
    const rows = z.findExpiringZoomSeries([
      { id: 'a', zoomMeetingId: '111', zoomSeriesExpiresAt: exp, sessionMode: 'online' },
      { id: 'a', zoomMeetingId: '111', zoomSeriesExpiresAt: exp, sessionMode: 'online' },
      { id: 'b', zoomMeetingId: '222', zoomSeriesExpiresAt: exp, sessionMode: 'offline' },
      { id: 'c', zoomMeetingId: '   ', zoomSeriesExpiresAt: exp, sessionMode: 'online' },
      { id: 'd', zoomMeetingId: '333', zoomSeriesExpiresAt: 'Dec 28 2026', sessionMode: 'online' },
    ] as any, now, 28);
    assert.deepEqual(rows.map((r) => r.session.id), ['a'],
      'duplicates/offline/blank-id/non-ISO expiry do not warn');
    assert.equal(z.findExpiringZoomSeries(
      [{ id: 'a', zoomMeetingId: '111', zoomSeriesExpiresAt: exp }] as any,
      Number.NaN, 28).length, 1, 'NaN now falls back instead of silencing warnings');

    assert.equal(z.normalizeZoomCredentialInput('Client Secret: abc123'), 'abc123');
    assert.equal(z.normalizeZoomCredentialInput('account_id = xyz789'), 'xyz789');
    assert.equal(z.normalizeZoomCredentialInput('  abc123  '), 'abc123');
  });

  await check('ota: prerelease APK skipped, cache-bust, ready fail-closed', async () => {
    const app = await import('../shared/appUpdate');
    const mk = (tag: string, extra: any = {}) => ({
      tag_name: tag,
      published_at: '2026-12-21T00:00:00Z',
      assets: [{
        name: 'app-release.apk',
        browser_download_url:
          `https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/${tag}/app-release.apk`,
        size: 1000,
      }],
      ...extra,
    });
    // Integrator: build-apk.yml publishes every apk-N release with
    // prerelease:true, so prerelease MUST stay eligible (skipping it
    // finds no update ever); only drafts are never offered.
    const latest = app.findLatestApkRelease([
      mk('apk-999', { prerelease: true }),
      mk('apk-998', { draft: true }),
      mk('apk-700'),
    ]);
    assert.equal(latest?.runNumber, 999, 'prerelease apk-N offered, draft never');
    // Duplicate asset rows: a bad first row must not hide a good second.
    const dup = mk('apk-701');
    dup.assets = [
      { name: 'app-release.apk', browser_download_url: 'https://evil.example/app-release.apk', size: 1 },
      ...dup.assets,
    ];
    assert.equal(app.findLatestApkRelease([dup])?.runNumber, 701);

    const ota = await import('../shared/otaUpdate');
    assert.equal(
      ota.otaManifestCacheBustUrl('https://x.example/manifest.json#frag', 123),
      'https://x.example/manifest.json?t=123#frag',
      'cache-bust goes before the fragment or it never reaches the server');
    assert.ok(!ota.otaManifestCacheBustUrl('https://x.example/m.json', Number.NaN).includes('NaN'),
      'NaN stamp is not a constant cache key');

    const ready = await import('../shared/otaReady');
    assert.equal(ready.isOtaRootReady({
      childElementCount: 1,
      textContent: 'Glück',
      querySelector: () => { throw new Error('dom broken'); },
    }), false, 'unknown loading state fails closed, never confirms ready');
    assert.equal(ready.isOtaRootReady({
      childElementCount: 1, textContent: 'Glück', querySelector: () => null,
    }), true, 'healthy root still ready');
  });

  await check('syncClient: PIN truncation, whitespace token, null peer', async () => {
    const client = await import('../services/sync/syncClient');
    const local = { deviceId: 'phone-r13', deviceName: 'Phone' };
    // 7 digits must not silently become a different valid PIN.
    const seven = await client.pairWithPeer('', '1234567', local);
    assert.equal(seven.ok, false);
    assert.equal(seven.errorCode, 'PIN_INVALID');
    const letters = await client.pairWithPeer('', '12a3456', local);
    assert.equal(letters.errorCode, 'PIN_INVALID');

    const { peerNetwork } = await import('../services/sync/peerNetwork');
    const origFetch = (peerNetwork as any).fetch;
    try {
      (peerNetwork as any).fetch = async () => ({
        ok: true, deviceId: 'tablet-r13', deviceName: 'Tablet',
        authToken: '   ', protocolVersion: 3, capabilities: [],
      });
      const ws = await client.pairWithPeer('', '123456', local);
      assert.equal(ws.ok, false, 'whitespace auth token is not a pairing');
      (peerNetwork as any).fetch = async () => ({
        ok: true, deviceId: ' tablet-r13 ', deviceName: '  Tablet\u0007 ',
        authToken: ' tok-1 ', protocolVersion: -4,
        capabilities: ['core_entities', 42, 'core_entities', 'x'.repeat(500)],
      });
      const good = await client.pairWithPeer('', '123 456', local);
      assert.equal(good.ok, true, 'grouped PIN + padded fields pair cleanly');
      assert.equal(good.peer?.deviceId, 'tablet-r13');
      assert.equal(good.peer?.pairingToken, 'tok-1');
      assert.ok((good.peer?.protocolVersion || 0) > 0, 'negative protocol version normalised');
      assert.ok((good.peer?.capabilities || []).every(
        (c: any) => typeof c === 'string' && c.length <= 64), 'capabilities sanitised');
    } finally {
      (peerNetwork as any).fetch = origFetch;
    }
    const hb = await client.sendHeartbeat(null as any);
    assert.equal(hb.ok, false, 'null peer heartbeat reports, never throws');
    const ex = await client.exchangeDeltas(null as any, { records: {} } as any);
    assert.equal(ex.ok, false, 'null peer exchange reports, never throws');
  });

  await check('syncEventQueue: caller mutation cannot rewrite queued events', async () => {
    const { syncEventQueue, __resetSyncEventQueueForTests } =
      await import('../services/sync/syncEventQueue');
    __resetSyncEventQueueForTests();
    const payload = { lessonId: 'lesson-r13', notes: 'orig' };
    const ev = await syncEventQueue.enqueue('session_cancelled', payload, 'dev-r13');
    payload.lessonId = 'mutated-after-enqueue';
    const pending1 = await syncEventQueue.getPendingEvents();
    const mine = pending1.find((e) => e.id === ev.id);
    assert.ok(mine, 'event queued');
    assert.equal(mine!.payload.lessonId, 'lesson-r13',
      'mutating the caller payload does not rewrite the queued event');
    mine!.payload.lessonId = 'mutated-via-pending';
    (mine as any).type = 'hacked';
    const pending2 = await syncEventQueue.getPendingEvents();
    const again = pending2.find((e) => e.id === ev.id);
    assert.equal(again!.payload.lessonId, 'lesson-r13',
      'mutating a pending snapshot does not rewrite the queue');
    assert.equal(again!.type, 'session_cancelled');
    await syncEventQueue.clearEvents([ev.id]);
  });

  await check('appUpdate: invalid build number never claims up-to-date', async () => {
    const app = await import('../shared/appUpdate');
    let fetches = 0;
    const fetchImpl = async () => {
      fetches += 1;
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => [] };
    };
    const r = await app.checkForAppUpdate(Number.NaN, fetchImpl as any, Number.NaN);
    assert.equal(r.status, 'error', 'NaN build number is an error, not up-to-date');
    assert.equal(fetches, 0, 'no rate-limit budget burned on a junk build number');
  });

  console.log(`review23Round13GrainSync20261221: PASS (${passed} checks)`);
}

main().then(
  () => process.exit(0),
  (err) => { console.error(err); process.exit(1); },
);
