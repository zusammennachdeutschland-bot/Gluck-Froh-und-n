import assert from 'node:assert/strict';

/**
 * Review23 ROUND19 — Grain/Zoom/Sync/OTA/Storage.
 * NEW only (rounds 1-18 deduped): mirrorSettings WRAPPER vs core
 * normalization mismatch (round12 wrapper + round16 core), Grain/Zoom
 * bridge credential/id charset + silent native downgrades (round15
 * covered blank only), OTA error-marker position (substring anywhere
 * rolled back good bundles), syncEventQueue unserializable-payload
 * poisoning (round13 covered mutation aliasing only).
 * Unwired: TZ=Africa/Cairo tsx src/tests/review23Round19GrainSync20261221.test.ts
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
const dispatched: any[] = [];
(globalThis as any).window = {
  localStorage: lsStub,
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: (e: any) => { dispatched.push(e); return true; },
  location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost', search: '', pathname: '/' },
};
(globalThis as any).document = {
  addEventListener: () => {}, removeEventListener: () => {},
  hidden: false, visibilityState: 'visible',
};
(globalThis as any).CustomEvent = class {
  detail: any;
  constructor(public type: string, init?: any) { this.detail = init?.detail; }
};

let passed = 0;
const failures: string[] = [];
const check = async (name: string, fn: () => Promise<void> | void) => {
  try { await fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }
  catch (err) { failures.push(name); console.error(`FAIL - ${name}: ${(err as Error)?.message || err}`); }
};

async function main(): Promise<void> {
  // 1) Mirror wrapper: core normalizes ' Both ' (round16) but the
  // wrapper's raw isMirrorProvider check treated it as malformed and
  // let the stale local cache override the authoritative doc.
  await check('mirror load: case/space variant doc beats stale cache', async () => {
    const m = await import('../shared/mirrorSettings');
    mem.set(m.MIRROR_PROVIDER_LOCAL_CACHE_KEY, 'youtube');
    const loaded = await m.loadMirrorProvider(async () => ({ provider: ' Both ' }));
    assert.equal(loaded.provider, 'both', 'valid normalized doc is authoritative');
    const loaded2 = await m.loadMirrorProvider(async () => ({ provider: 'DAILYMOTION' }));
    assert.equal(loaded2.provider, 'dailymotion');
    // Genuinely malformed still falls back to cache (round12 behaviour).
    const bogus = await m.loadMirrorProvider(async () => ({ provider: 'vimeo' }));
    assert.equal(bogus.provider, 'youtube', 'malformed doc keeps cached choice');
  });

  // 2) Mirror save: payload normalized the provider, but cache + event
  // carried the raw value — cache silently skipped, listeners got junk.
  await check('mirror save: cache and event match the written provider', async () => {
    const m = await import('../shared/mirrorSettings');
    mem.set(m.MIRROR_PROVIDER_LOCAL_CACHE_KEY, 'youtube');
    dispatched.length = 0;
    let written: any = null;
    await m.saveMirrorProvider(' Both ' as any, {
      ownerUid: null, updatedAt: 1,
      writeDoc: async (p: any) => { written = p; },
    });
    assert.equal(written.provider, 'both');
    assert.equal(mem.get(m.MIRROR_PROVIDER_LOCAL_CACHE_KEY), 'both', 'cache updated');
    assert.equal(dispatched.at(-1)?.detail?.provider, 'both', 'event carries written provider');
    // Invalid provider writes the default — cache/event must say so too,
    // not advertise the junk value that never landed.
    await m.saveMirrorProvider('vimeo' as any, {
      ownerUid: null, updatedAt: 2,
      writeDoc: async (p: any) => { written = p; },
    });
    assert.equal(written.provider, 'youtube');
    assert.equal(mem.get(m.MIRROR_PROVIDER_LOCAL_CACHE_KEY), 'youtube');
    assert.equal(dispatched.at(-1)?.detail?.provider, 'youtube');
  });

  // 3) Grain bridge: internal whitespace/control in a token overwrote
  // the working token with an unusable one (round15: blank only);
  // path-shaped recording ids and non-object payloads reached native.
  await check('grain bridge: token/id/payload charset before native', async () => {
    const g = await import('../shared/grainSecureBridgePlugin');
    const calls: any[] = [];
    g.__setGrainNativeTestAdapter({
      saveToken: async (o: any) => { calls.push(['save', o]); return { saved: true, hasToken: true, maskedToken: 'x', secureStorageAvailable: true }; },
      executeGrainOperation: async (o: any) => { calls.push(['op', o]); return { httpStatus: 200, bodyText: '{}' }; },
    });
    try {
      for (const bad of ['abc def', 'abc\ndef', 'abc\tdef', 'abc\u0000def']) {
        await assert.rejects(() => g.invokeAndroidGrainSaveToken(bad), /token/i, JSON.stringify(bad));
      }
      await g.invokeAndroidGrainSaveToken('  grain_pat_x  ');
      for (const badId of ['../../token_info', 'abc/def', 'abc?x=1', 'ab', 'a b c d', 'abc#frag']) {
        await assert.rejects(
          () => g.invokeAndroidGrainOperation({ operation: 'recording_details', recordingId: badId }),
          /recording/i, badId);
      }
      for (const badPayload of ['[]', '123', '"x"', 'null', 'true']) {
        await assert.rejects(
          () => g.invokeAndroidGrainOperation({ operation: 'list_recordings', payloadJson: badPayload }),
          /payload/i, badPayload);
      }
      await g.invokeAndroidGrainOperation({ operation: 'recording_transcript', recordingId: ' rec_123-ABC ' });
      assert.equal(calls.length, 2, 'only the two valid calls reached native');
      assert.equal(calls[1][1].recordingId, 'rec_123-ABC');
    } finally { g.__setGrainNativeTestAdapter(null); }
  });

  // 4) Zoom bridge: same credential charset; letter-bearing meeting
  // ids were digit-stripped natively into a DIFFERENT meeting (delete
  // risk); repeatInterval/autoRecording junk silently downgraded
  // natively (biweekly->weekly, cloud recording->none, killing Grain).
  await check('zoom bridge: credentials, meeting id charset, no silent downgrade', async () => {
    const z = await import('../shared/zoomSecureBridgePlugin');
    const calls: any[] = [];
    const ok = async (o: any) => { calls.push(o); return { ok: true }; };
    z.__setZoomNativeTestAdapter({
      connect: ok, createMeeting: ok, updateMeeting: ok, getMeeting: ok, deleteMeeting: ok,
    });
    try {
      await assert.rejects(() => z.invokeAndroidZoomConnect({
        accountId: 'acc', clientId: 'cid', clientSecret: 'sec ret',
      }), /credential|secret/i);
      await assert.rejects(() => z.invokeAndroidZoomConnect({
        accountId: 'acc\nx', clientId: 'cid', clientSecret: 'secret',
      }), /credential|secret|account/i);
      for (const badId of ['abc12345678', '12345678/evil', '1234 5678x', 'no-digits']) {
        await assert.rejects(() => z.invokeAndroidZoomDeleteMeeting(badId), /meeting/i, badId);
        await assert.rejects(() => z.invokeAndroidZoomGetMeeting(badId), /meeting/i, badId);
      }
      // Display-formatted id canonicalizes to bare digits.
      await z.invokeAndroidZoomDeleteMeeting('123 4567-890');
      assert.equal(calls.at(-1).meetingId, '1234567890');
      const base = { topic: 'Lesson', startTime: '2026-12-22T19:00:00', duration: 60, weeklyDay: 3 };
      for (const bad of [{ repeatInterval: 3 }, { repeatInterval: 0 }, { repeatInterval: NaN },
        { repeatInterval: 1.5 }, { autoRecording: 'local' }, { autoRecording: 'CLOUD' },
        { waitingRoom: 'yes' as any }]) {
        await assert.rejects(() => z.invokeAndroidZoomCreateMeeting({ ...base, ...bad } as any),
          /repeat|recording|waiting/i, JSON.stringify(bad));
      }
      await assert.rejects(() => z.invokeAndroidZoomUpdateMeeting(
        { meetingId: '1234567890', autoRecording: 'local' }), /recording/i);
      await z.invokeAndroidZoomCreateMeeting({ ...base, repeatInterval: 2, autoRecording: 'cloud', waitingRoom: true });
      assert.equal(calls.at(-1).repeatInterval, 2);
    } finally { z.__setZoomNativeTestAdapter(null); }
  });

  // 5) OTA readiness: the error marker ANYWHERE in root text (a lesson
  // or note containing the phrase) terminally refused confirmation
  // and rolled back a good bundle. The fallback heading is the FIRST
  // text painted; anchored matching keeps crash detection.
  await check('ota ready: marker later in real content is not the fallback', async () => {
    const o = await import('../shared/otaReady');
    assert.equal(o.isOtaErrorFallbackText('Something went wrong'), true);
    assert.equal(o.isOtaErrorFallbackText('Something went wrong while loading your data Reload'), true);
    assert.equal(o.isOtaErrorFallbackText('حدث خطأ غير متوقع في معالجة البيانات'), true);
    assert.equal(o.isOtaErrorFallbackText('Herr Abdul-rahman — Something went wrong (lesson title)'), false);
    assert.equal(o.isOtaErrorFallbackText('Dashboard حدث خطأ غير متوقع'), false);
    assert.equal(o.isOtaErrorFallbackText(123 as any), false, 'non-string never throws');
    assert.equal(o.isOtaErrorFallbackText(null), false);
    const root = {
      childElementCount: 1,
      textContent: 'Home Lessons Something went wrong — vocabulary list',
      querySelector: () => null,
    };
    assert.equal(o.isOtaRootReady(root as any), true, 'real dashboard confirms ready');
  });

  // 6) Sync queue: one unserializable payload (circular/BigInt) was
  // retained and made EVERY later save fail — all subsequent cancel
  // events undurable forever. Junk type / non-string lessonId events
  // were queued, sent, then filtered on reload / never applied.
  await check('sync queue: unserializable or junk events never poison the queue', async () => {
    const { storage } = await import('../services/storageService');
    const q = await import('../services/sync/syncEventQueue');
    await storage.setItem('dl_sync_outgoing_events', []);
    q.__resetSyncEventQueueForTests();
    const circular: any = { lessonId: 'l1' };
    circular.self = circular;
    await assert.rejects(() => q.syncEventQueue.enqueue('session_cancelled', circular, 'dev'), /payload|serial/i);
    await assert.rejects(() => q.syncEventQueue.enqueue('session_cancelled',
      { lessonId: 'l1', n: 10n } as any, 'dev'), /payload|serial/i);
    await assert.rejects(() => q.syncEventQueue.enqueue('  ', { lessonId: 'l1' }, 'dev'), /type/i);
    await assert.rejects(() => q.syncEventQueue.enqueue('session_cancelled', null, 'dev'), /lesson|payload/i);
    // The queue still works and is durable after the rejected junk.
    const ev = await q.syncEventQueue.enqueue('session_cancelled', { lessonId: 'l2' }, 'dev');
    assert.equal(ev.durable, true, 'later event durable — queue not poisoned');
    const pending = await q.syncEventQueue.getPendingEvents();
    assert.deepEqual(pending.map((e: any) => e.payload.lessonId), ['l2']);
    // R46: numeric lessonId/deviceId coerce to string form (consistent
    // id handling) instead of rejecting / riding raw to the peer.
    const evNum = await q.syncEventQueue.enqueue('session_cancelled', { lessonId: 123 } as any, 'dev');
    assert.equal(evNum.payload.lessonId, '123');
    const ev2 = await q.syncEventQueue.enqueue('lesson_updated', { lessonId: 'l3' }, 42 as any);
    assert.equal(ev2.deviceId, '42');
    await q.syncEventQueue.clearEvents([ev.id, ev2.id, evNum.id]);
  });

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) process.exit(1);
}

main().catch((err) => { console.error(err); process.exit(1); });
