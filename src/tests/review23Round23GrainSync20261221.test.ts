import assert from 'node:assert/strict';

/**
 * Review23 ROUND23 — Grain/Zoom/Sync/OTA/Storage.
 * NEW only (rounds 1-22 deduped via grep): zoom.com parity in the
 * recording-link guards (join/host links on zoom.com were not
 * recognised as Zoom joins, zoom.com/rec recordings not recognised
 * as recordings — every other Zoom surface accepts zoom.com);
 * part-2 detection config min>expected invariant break at small
 * expected gaps; client Grain canonical body missing the server
 * proxy's cursor/title/section caps (native bridge bypass);
 * dismissed-lesson merge + sync-event lessonId whitespace ids;
 * Zoom "IANA" timezone validator accepting raw UTC offsets;
 * storage-failure diagnostics leaking api_key/password/token
 * values and log-line forgery; mirror findSiblings crashing on a
 * missing/non-string seeded title.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round23GrainSync20261221.test.ts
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
(globalThis as any).window = {
  localStorage: lsStub,
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => true,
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
  await check('zoom.com: join/host links recognised, rec links are recordings', async () => {
    const core = await import('../shared/recordingMirrorCore');
    assert.equal(core.isZoomJoinUrl('https://zoom.com/s/12345678901?zak=HOSTSECRET'), true, 'host-start link');
    assert.equal(core.isZoomJoinUrl('https://us02web.zoom.com/j/12345678901'), true);
    assert.equal(core.isZoomJoinUrl('https://a.b.zoom.us/wc/12345678901/join'), true, 'multi-label subdomain');
    assert.equal(core.isZoomJoinUrl('https://zoom.com/rec/share/abc'), false, 'recording is not a join');
    assert.equal(core.isZoomJoinUrl('https://zoom.com.evil.example.com/j/123'), false, 'lookalike host');
    assert.equal(core.isRecordingHostUrl('https://zoom.com/rec/share/abc'), true);
    // A zoom.com join sitting in the recording field must yield to the
    // stored Grain recording, never reach parents as "the recording".
    assert.equal(
      core.resolveRecordingUrlWithMirror({
        currentUrl: 'https://zoom.com/s/12345678901?zak=HOSTSECRET',
        grainRecordingUrl: 'https://grain.com/share/recording/abc',
      }),
      'https://grain.com/share/recording/abc'
    );
    const links = await import('../utils/recordingLinkUtils');
    assert.equal(links.isZoomJoinLinkUrl('https://zoom.com/j/12345678901'), true);
    assert.equal(links.isRecordingLinkUrl('https://zoom.com/rec/share/abc'), true);
    assert.equal(
      links.pickRecordingLinkFromMessageText('join https://zoom.com/j/12345678901 rec https://zoom.com/rec/share/abc'),
      'https://zoom.com/rec/share/abc',
      'harvest skips the join, keeps the recording'
    );
  });

  await check('part2 config: min <= expected <= max at every expected gap', async () => {
    const grain = await import('../services/grainService');
    for (const expected of [15, 18, 20, 28, 40, 85, 90]) {
      const cfg = grain.normalizePart2DetectionConfig({ expectedGapMinutes: expected });
      assert.ok(cfg.minGapMinutes <= cfg.expectedGapMinutes,
        `expected ${expected}: min ${cfg.minGapMinutes} must not exceed expected`);
      assert.ok(cfg.maxGapMinutes >= cfg.expectedGapMinutes,
        `expected ${expected}: max ${cfg.maxGapMinutes} must not precede expected`);
    }
    assert.deepEqual(grain.normalizePart2DetectionConfig(undefined),
      { expectedGapMinutes: 40, minGapMinutes: 32, maxGapMinutes: 52 }, 'defaults unchanged');
    assert.deepEqual(
      grain.normalizePart2DetectionConfig({ expectedGapMinutes: 15, minGapMinutes: 12, maxGapMinutes: 20 }),
      { expectedGapMinutes: 15, minGapMinutes: 12, maxGapMinutes: 20 }, 'explicit valid values kept');
  });

  await check('grain canonical body: server caps apply on the client/native path too', async () => {
    const grain = await import('../services/grainService');
    const longCursor = grain.buildCanonicalGrainRequestBody('list_recordings', { cursor: 'x'.repeat(513) });
    assert.equal(longCursor.valid, false, 'cursor over 512 rejected like the proxy');
    const ok = grain.buildCanonicalGrainRequestBody('list_recordings', {
      cursor: 'x'.repeat(512),
      filter: { title_search: 't'.repeat(500) },
      include: { ai_template_sections: { allowed_sections: Array.from({ length: 30 }, (_, i) => `section-${i}-` + 's'.repeat(200)) } }, // distinct sections: R44 dedupes identical ones first
    });
    assert.equal(ok.valid, true);
    assert.equal(ok.bodyObject?.filter?.title_search?.length, 200, 'title_search capped at 200');
    const sections = ok.bodyObject?.include?.ai_template_sections?.allowed_sections;
    assert.equal(sections?.length, 20, 'allowed_sections count capped at 20');
    assert.ok(sections?.every((s: string) => s.length <= 100), 'section length capped at 100');
  });

  await check('sync ids: whitespace variants merge/dedupe as one id', async () => {
    const merge = await import('../services/sync/mergeEngine');
    assert.deepEqual(
      merge.mergeDismissedDashboardLessons([' lesson-1 ', 'lesson-2'], ['lesson-1', ' lesson-2 ', '  ']),
      ['lesson-1', 'lesson-2']
    );
    const q = await import('../services/sync/syncEventQueue');
    q.__resetSyncEventQueueForTests();
    await q.syncEventQueue.enqueue('session_cancelled', { lessonId: ' lesson-9 ' }, 'dev');
    await q.syncEventQueue.enqueue('session_cancelled', { lessonId: 'lesson-9' }, 'dev');
    const pending = await q.syncEventQueue.getPendingEvents();
    const cancels = pending.filter((e: any) => e.type === 'session_cancelled');
    assert.equal(cancels.length, 1, 'same lesson, one pending cancel');
    assert.equal(cancels[0].payload.lessonId, 'lesson-9', 'stored id is trimmed for the peer match');
    await q.syncEventQueue.clearEvents(cancels.map((e: any) => e.id));
  });

  await check('zoom timezone: raw UTC offsets are not IANA names', async () => {
    const svc = await import('../services/zoomService');
    const proxy = await import('../server/zoomServerProxy');
    for (const bad of ['+02:00', '-05:00', '+02', 'GMT+2x', 'Not/AZone']) {
      assert.equal(svc.isValidIanaTimezone(bad), false, `client rejects ${bad}`);
      assert.equal(proxy.isValidIanaTimezone(bad), false, `server rejects ${bad}`);
    }
    for (const good of ['Africa/Cairo', 'Europe/Berlin', 'UTC']) {
      assert.equal(svc.isValidIanaTimezone(good), true, `client accepts ${good}`);
      assert.equal(proxy.isValidIanaTimezone(good), true, `server accepts ${good}`);
    }
  });

  await check('storage diagnostics: secrets redacted, no log-line forgery', async () => {
    const storage = await import('../services/storageService');
    storage.__resetStoragePersistenceDiagnosticsForTesting();
    const warn = console.warn;
    const lines: string[] = [];
    console.warn = (...args: any[]) => { lines.push(args.map(String).join(' ')); };
    try {
      storage.recordStoragePersistenceFailure(
        'dl_key\nFORGED',
        new Error('quota api_key=SECRETVALUE1 password: SECRETVALUE2 token=SECRETVALUE3\nFORGED-LINE'),
        'ctx\nFORGED'
      );
    } finally {
      console.warn = warn;
    }
    const [entry] = storage.getStoragePersistenceDiagnostics();
    const blob = JSON.stringify(entry) + lines.join('\n');
    for (const secret of ['SECRETVALUE1', 'SECRETVALUE2', 'SECRETVALUE3']) {
      assert.ok(!blob.includes(secret), `${secret} must never reach diagnostics/logs`);
    }
    assert.ok(!/[\r\n]/.test(entry.key), 'key is one line');
    assert.ok(!/[\r\n]/.test(entry.message), 'message is one line');
    assert.ok(!/[\r\n]/.test(String(entry.context || '')), 'context is one line');
    assert.ok(lines.every((l) => !/[\r\n]/.test(l)), 'console line cannot be forged');
  });

  await check('mirror siblings: missing/non-string seeded title never crashes', async () => {
    // @ts-ignore - plain .mjs runner module
    const common = await import('../../scripts/grainMirrorCommon.mjs');
    assert.deepEqual(
      common.findSiblings({ id: 'a' }, [{ id: 'b', title: 42 }, { id: 'c', title: 'Saturday - 21:00 - Group' }, null]),
      []
    );
    const title = 'Saturday - 21:00 - Group';
    const p1 = { id: 'p1', title, startDatetime: '2026-12-19T19:00:00Z' };
    const p2 = { id: 'p2', title, startDatetime: '2026-12-19T19:40:00Z' };
    assert.deepEqual(common.findSiblings(p1, [p1, p2]).map((r: any) => r.id), ['p2'], 'real siblings still found');
  });

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) process.exit(1);
}

main().catch((err) => { console.error(err); process.exit(1); });
