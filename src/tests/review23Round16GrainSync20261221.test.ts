import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Review23 ROUND16 — Grain/Zoom/Sync/OTA/Storage.
 * NEW only (rounds 1-15 deduped): untouched modules
 * (recordingLinkUtils scheme/shape/punctuation, useSyncedHomeworkData
 * clock poison, useDlSyncState status whitelist, benchmarkSync grade,
 * make-ota-bundle non-file/case/quote refs, appVersion junk fields,
 * portalPublishEvents throwing window, contactsStandardizer phone
 * extension/junk rows).
 * Unwired on purpose: run directly with
 * `TZ=Africa/Cairo tsx src/tests/review23Round16GrainSync20261221.test.ts`.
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
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost' },
};
(globalThis as any).document = {
  addEventListener: () => {}, removeEventListener: () => {},
  hidden: false, visibilityState: 'visible',
};
(globalThis as any).CustomEvent = class { constructor(public type: string, public detail?: any) {} };

let passed = 0;
const check = async (name: string, fn: () => Promise<void> | void) => {
  await fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
};

async function main(): Promise<void> {
  await check('recording links: scheme gate, non-recording shapes skipped, punctuation/exclude normalized', async () => {
    const r = await import('../utils/recordingLinkUtils');
    assert.equal(r.isRecordingLinkUrl('javascript://youtube.com/watch?v=x'), false,
      'a javascript: URL on a recording host is not a recording link');
    assert.equal(r.isRecordingLinkUrl('ftp://grain.co/share/x'), false);
    assert.equal(r.isRecordingLinkUrl('https://youtube.com./watch?v=x'), true,
      'trailing-dot FQDN is still youtube');
    // Channel/homepage/pricing links in a report footer are not this lesson.
    const text = [
      'قناتي https://www.youtube.com/@HerrAbdo',
      'https://www.youtube.com/',
      'https://zoom.us/pricing',
      'https://www.loom.com/',
      'التسجيل https://grain.co/share/abc123',
    ].join('\n');
    assert.equal(r.pickRecordingLinkFromMessageText(text), 'https://grain.co/share/abc123');
    assert.equal(r.pickRecordingLinkFromMessageText('https://www.youtube.com/watch'), undefined,
      'watch with no video id is not a recording');
    // Arabic punctuation / angle brackets must not stick to the harvested URL.
    assert.equal(r.pickRecordingLinkFromMessageText('التسجيل https://youtu.be/abc123، شكرا'),
      'https://youtu.be/abc123');
    assert.equal(r.pickRecordingLinkFromMessageText('<https://grain.co/share/abc>'),
      'https://grain.co/share/abc');
    // Excluded part-2 link differing only by trailing slash stays excluded.
    assert.equal(
      r.pickRecordingLinkFromMessageText(
        'الجزء الثاني https://grain.co/share/part2 والجزء الأول https://grain.co/share/part1',
        ['https://grain.co/share/part2/'],
      ),
      'https://grain.co/share/part1',
    );
    // Legit shapes from earlier rounds still harvest.
    assert.equal(r.pickRecordingLinkFromMessageText('https://vimeo.com/123456'), 'https://vimeo.com/123456');
    assert.equal(r.pickRecordingLinkFromMessageText('https://www.youtube.com/shorts/abc123'),
      'https://www.youtube.com/shorts/abc123');
    assert.equal(r.pickRecordingLinkFromMessageText('https://us02web.zoom.us/rec/share/abc'),
      'https://us02web.zoom.us/rec/share/abc');
  });

  await check('homework cache clock: NaN/Infinity/far-future last-refresh cannot suppress refresh forever', async () => {
    const h = await import('../hooks/useSyncedHomeworkData');
    const now = 1_800_000_000_000;
    assert.equal(h.isHomeworkCacheStale(Number.NaN, now), true);
    assert.equal(h.isHomeworkCacheStale(Number.POSITIVE_INFINITY, now), true);
    assert.equal(h.isHomeworkCacheStale(now + 10 * 60_000, now), true,
      'a far-future stamp (clock skew / poisoned storage) is stale, not fresh for 10 minutes');
    assert.equal(h.isHomeworkCacheStale(now + 5_000, now), false, 'small clock skew stays fresh');
    assert.equal(h.isHomeworkCacheStale(now - 1_000, now), false);
    assert.equal(h.isHomeworkCacheStale(now - 61_000, now), true);
    assert.equal(h.shouldPollHomeworkNow(Number.NaN, now, false), true);
    assert.equal(h.shouldPollHomeworkNow(now + 10 * 60_000, now, false), true);
    assert.equal(h.shouldPollHomeworkNow(Number.NaN, now, true), false, 'hidden tab still never polls');
  });

  await check('dl sync status: junk persisted status never leaks into the header badge', async () => {
    const d = await import('../hooks/useDlSyncState');
    assert.equal(d.resolveDlSyncStatus(true, 'syncing'), 'syncing');
    assert.equal(d.resolveDlSyncStatus(true, 'error'), 'error');
    assert.equal(d.resolveDlSyncStatus(true, 'banana' as any), 'online');
    assert.equal(d.resolveDlSyncStatus(true, undefined), 'online');
    assert.equal(d.resolveDlSyncStatus(true, { status: 'error' } as any), 'online');
    assert.equal(d.resolveDlSyncStatus(false, 'syncing'), 'offline', 'offline wins over stored status');
  });

  await check('sync benchmark grade: merge/outbox time counts, NaN is degraded', async () => {
    const b = await import('../services/sync/benchmarkSync');
    await (await import('../services/sync/deltaBuilder')).preloadSyncDeltaModules(); // Bundle E
    assert.equal(b.gradeSyncBenchmark(10, 10, 10), 'OPTIMAL');
    assert.equal(b.gradeSyncBenchmark(10, 100, 10), 'ACCEPTABLE');
    assert.equal(b.gradeSyncBenchmark(10, 500, 10), 'DEGRADED',
      'a 500ms merge is not ACCEPTABLE just because delta build was fast');
    assert.equal(b.gradeSyncBenchmark(10, 10, 500), 'DEGRADED');
    assert.equal(b.gradeSyncBenchmark(Number.NaN, 10, 10), 'DEGRADED');
    const metrics = b.runSyncStressBenchmark();
    assert.equal(metrics.performanceGrade,
      b.gradeSyncBenchmark(metrics.deltaBuildTimeMs, metrics.mergeExecutionTimeMs, metrics.outboxCalculationTimeMs));
    assert.ok(metrics.totalEntities > 0 && metrics.serializedPayloadSizeBytes > 0);
  });

  await check('ota bundle script: Bundled case, non-file entry, .MAP skip, single-quote/query asset refs', async () => {
    const script = readFileSync(join(process.cwd(), 'scripts/make-ota-bundle.mjs'), 'utf8');
    const run = (setup: (root: string) => void, version: string) => {
      const root = mkdtempSync(join(tmpdir(), 'r16-ota-'));
      mkdirSync(join(root, 'scripts'), { recursive: true });
      mkdirSync(join(root, 'dist/assets'), { recursive: true });
      writeFileSync(join(root, 'scripts/make-ota-bundle.mjs'), script);
      writeFileSync(join(root, 'dist/assets/main-abc.js'), 'console.log(1)');
      setup(root);
      const res = spawnSync('node', [join(root, 'scripts/make-ota-bundle.mjs')], {
        env: { ...process.env, OTA_FORCE: '1', OTA_VERSION: version },
        encoding: 'utf8', timeout: 15_000,
      });
      return { res, root };
    };
    const index = (refs: string) =>
      `<html><body><div id="root"></div>${refs}</body></html>`;
    // 'Bundled' capitalised must be refused like 'bundled'.
    let { res } = run((root) => writeFileSync(join(root, 'dist/index.html'),
      index('<script src="/assets/main-abc.js"></script>')), 'Bundled');
    assert.notEqual(res.status, 0, `Bundled version refused, got: ${res.stdout} ${res.stderr}`);
    // Single-quoted ref with a cache-busting query still names the bundled asset;
    // an uppercase .MAP source map is skipped like .map.
    const second = run((root) => {
      writeFileSync(join(root, 'dist/index.html'),
        index("<script src='/assets/main-abc.js?v=2'></script>"));
      writeFileSync(join(root, 'dist/assets/main-abc.js.MAP'), '{"mappings":""}');
    }, 'abc1234');
    assert.equal(second.res.status, 0, `single-quote/query refs publish: ${second.res.stdout} ${second.res.stderr}`);
    const zipText = readFileSync(join(second.root, 'dist/ota/bundle.zip'), 'latin1');
    assert.ok(!zipText.includes('.MAP'), 'uppercase source map skipped from the bundle');
    // A FIFO (or any non-regular file) in dist must refuse fast, never block the build.
    res = run((root) => {
      writeFileSync(join(root, 'dist/index.html'),
        index('<script src="/assets/main-abc.js"></script>'));
      spawnSync('mkfifo', [join(root, 'dist/assets/pipe')]);
    }, 'abc1234').res;
    assert.notEqual(res.status, 0, 'non-regular file refused');
    assert.match(`${res.stdout}${res.stderr}`, /refusing|not a regular|non-regular/i);
  });

  await check('app version: junk native/language/timestamp fields never surface as [object Object]', async () => {
    const a = await import('../shared/appVersion');
    assert.equal(a.sanitizeAppBuildField('  697 ', '300'), '697');
    assert.equal(a.sanitizeAppBuildField(697, '300'), '697');
    assert.equal(a.sanitizeAppBuildField({}, '300'), '300');
    assert.equal(a.sanitizeAppBuildField('   ', '300'), '300');
    assert.equal(a.sanitizeAppBuildField(Number.NaN, '300'), '300');
    assert.equal(typeof a.formatAppBuildTimestamp(123 as any, 123 as any), 'string');
    assert.equal(a.formatAppBuildTimestamp('ar', null as any), '');
    assert.ok(a.formatAppBuildTimestamp('de', '2026-12-21T10:00:00Z').length > 0);
    const info = await a.getRuntimeAppInfo();
    assert.ok(info.version.length > 0 && info.build.length > 0 && !info.build.includes('[object'));
  });

  await check('portal republish: throwing window getter never breaks save/cancel', async () => {
    const p = await import('../shared/portalPublishEvents');
    const original = (globalThis as any).window;
    const evil: any = {};
    Object.defineProperty(evil, 'dispatchEvent', { get() { throw new Error('boom'); } });
    (globalThis as any).window = evil;
    try {
      p.requestPortalRepublish(); // must not throw
    } finally {
      (globalThis as any).window = original;
    }
    let seen = '';
    (globalThis as any).window = { dispatchEvent: (e: any) => { seen = e.type; return true; } };
    try {
      p.requestPortalRepublish();
    } finally {
      (globalThis as any).window = original;
    }
    assert.equal(seen, p.PORTAL_REPUBLISH_EVENT);
  });

  await check('contacts standardizer: phone extension/internal-plus never invents a number, junk rows safe', async () => {
    const c = await import('../utils/contactsStandardizer');
    assert.equal(c.normalizeEgyptianPhone('01012345678 ext. 99'), '',
      'extension digits must not be glued onto the mobile number');
    assert.equal(c.getPhoneMatchKey('01012345678 ext. 99'), '');
    assert.equal(c.normalizeEgyptianPhone('010+12345678'), '');
    assert.equal(c.normalizeEgyptianPhone('++201012345678'), '');
    assert.equal(c.normalizeEgyptianPhone('+20 101 234 5678'), '+201012345678');
    assert.equal(c.getPhoneMatchKey('01012345678'), '1012345678');
    assert.equal(c.getStudentEnglishName(null as any), null);
    assert.equal(c.getStudentEnglishName({ certificateName: 42, name: 42 } as any), null);
    const proposal = c.buildStandardizedContactProposal(
      [null, { id: 's1', name: 'Ahmed', certificateName: 'Ahmed', grade: 'Grade 4' }] as any,
      '01012345678',
    );
    assert.match(proposal.standardizedName, /Ahmed/);
    assert.equal(c.buildStudentContactProposal(null as any).standardizedName, '');
  });

  console.log(`\n${passed} checks passed`);
}

main().then(
  () => process.exit(0),
  (err) => { console.error(err); process.exit(1); },
);
