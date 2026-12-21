import assert from 'node:assert/strict';
import {
  loadGrainIntegrationMeta,
  saveGrainIntegrationMeta,
  applyGrainRemovedLibraryState,
  loadGrainRemovedLibraryState,
  loadDiscoveredGrainRecordings,
  saveDiscoveredGrainRecordingsAsync,
  syncGrainRecordingsIncrementally,
  resolveGrainSyncMaxPages,
  redactGrainSecrets,
  __setGrainDiscoveredStoreForTesting,
  __resetGrainDiscoveredMemoryForTesting,
  __setGrainServiceTestAdapter
} from '../services/grainService';
import {
  parseRecordingMirrorDoc,
  isStandardizedMirrorTitle,
  isZoomJoinUrl,
  formatReportChannelLinks,
  collectLessonGrainRecordingIds,
  resolveYoutubePlaylistUrl
} from '../shared/recordingMirrorCore';
import { requestYoutubeUpload } from '../shared/mirrorUploadRequests';
import { buildGrainCardCacheKey } from '../services/grainCardCache';
import {
  __setDexieCacheTestStore,
  dexieCacheTombstoneAtMs,
  dexieCachePut,
  migrateLocalStorageJsonToDexie
} from '../services/dexieCacheDb';
import { formatStandardizedZoomTopic, parseStandardizedZoomTopic } from '../services/zoomSessionStandardizer';
// @ts-ignore - plain .mjs runner module
import {
  sanitizeLogText,
  normalizeRecording,
  cairoDateString,
  ptDateString,
  isStandardizedMirrorTitle as mirrorIsStandardized,
  loneRecordingPart,
  detectPart,
  isRecordingEnded,
  timestampToMs,
  listGrainRecordings,
  buildVideoTitle
} from '../../scripts/grainMirrorCommon.mjs';

/**
 * Team 27/40 (2026-12-21) Grain sync/storage/mirror standardized titles.
 * Pins: token leaks in mirror logs, numeric/invalid cursors advancing
 * the sync watermark, poisoned meta/removed-state, duplicate/empty
 * discovered rows, punctuation-group standardized titles, part 3+
 * mirror docs, Zoom host-start links, card-cache key collisions.
 */

const ls = new Map<string, string>();
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = {
  getItem: (k: string) => (ls.has(k) ? ls.get(k)! : null),
  setItem: (k: string, v: string) => void ls.set(k, String(v)),
  removeItem: (k: string) => void ls.delete(k),
  clear: () => ls.clear()
};
(globalThis as any).window.dispatchEvent = () => true;
(globalThis as any).CustomEvent = class {
  constructor(public type: string) {}
};

async function main(): Promise<void> {
  // Mirror log sanitizer: token itself, bearer, labelled secrets.
  const clean = sanitizeLogText(
    'grain_pat_abcSECRET Bearer xyzSECRET access_token=tokSECRET api_key=keySECRET'
  );
  for (const leak of ['abcSECRET', 'xyzSECRET', 'tokSECRET', 'keySECRET']) {
    assert.ok(!clean.includes(leak), `sanitize leaked ${leak}: ${clean}`);
  }
  assert.ok(!redactGrainSecrets('access_token=tokSECRET').includes('tokSECRET'));

  // Standardized titles: punctuation/control group is junk everywhere;
  // producer never mints it.
  for (const bad of ['Friday - 07:30 - -', 'Friday - 07:30 - ...', 'Friday - 07:30 - Group\nJunk']) {
    assert.equal(isStandardizedMirrorTitle(bad), false, bad);
    assert.equal(mirrorIsStandardized(bad), false, bad);
    assert.equal(parseStandardizedZoomTopic(bad), null, bad);
  }
  assert.equal(isStandardizedMirrorTitle('Friday - 07:30 - Group A'), true);
  assert.equal(formatStandardizedZoomTopic('Friday', '07:30', '-'), 'Friday - 07:30 - Online Group');
  assert.equal(
    buildVideoTitle({ title: 'Friday - 07:30 - Group\nA', startDatetime: '2026-12-18T05:30:00Z' }, 1).includes('\n'),
    false
  );

  // Mirror common normalization/dates/part.
  const norm = normalizeRecording({ id: { x: 1 }, title: { y: 2 }, duration_seconds: 1e12, start_datetime: null });
  assert.equal(norm.id, '');
  assert.equal(norm.title, '');
  assert.equal(norm.durationSeconds, 48 * 3600);
  assert.equal(cairoDateString(null), '');
  assert.equal(cairoDateString(''), '');
  assert.equal(ptDateString(new Date('garbage')), '');
  assert.equal(
    loneRecordingPart({ title: 'Friday - 24:99 - G', startDatetime: '2026-12-18T00:15:00Z' }),
    1,
    'invalid slot time never labels part 2'
  );
  const a = { id: 'a', title: 'Friday - 07:30 - G', startDatetime: '2026-12-18T05:30:00Z' };
  const b = { id: 'b', title: 'Friday - 07:30 - G', startDatetime: '2026-12-18T06:15:00Z' };
  assert.equal(detectPart(b, [a, a, b]), 2, 'duplicate ids are not extra segments');
  assert.equal(
    isRecordingEnded({ startDatetime: '2026-12-18T05:30:00Z', durationSeconds: Infinity }, Date.parse('2026-12-21T00:00:00Z')),
    true
  );
  assert.ok(Number.isNaN(timestampToMs(Infinity)));
  assert.ok(Number.isNaN(timestampToMs({ toMillis: () => { throw new Error('x'); } })));

  // Mirror list: numeric cursor pages on; bad shape/cursor throws.
  const pages: Record<string, any> = {
    '': { recordings: [{ id: 'r1', title: 'Friday - 07:30 - G', start_datetime: '2026-12-18T05:30:00Z' }], cursor: 42 },
    '42': { recordings: [{ id: 'r2', title: 'Friday - 07:30 - G', start_datetime: '2026-12-18T06:15:00Z' }] }
  };
  const listed = await listGrainRecordings('tok', {
    afterDatetime: '2026-12-17T00:00:00Z',
    fetchImpl: async (_url: string, init: any) => {
      const body = JSON.parse(init.body);
      return { status: 200, ok: true, json: async () => pages[body.cursor || ''] };
    }
  });
  assert.deepEqual(listed.map((r: any) => r.id), ['r1', 'r2']);
  await assert.rejects(
    listGrainRecordings('tok', {
      afterDatetime: '2026-12-17T00:00:00Z',
      fetchImpl: async () => ({ status: 200, ok: true, json: async () => null })
    }),
    /unexpected shape/
  );
  await assert.rejects(
    listGrainRecordings('tok', {
      afterDatetime: '2026-12-17T00:00:00Z',
      fetchImpl: async () => ({ status: 200, ok: true, json: async () => ({ recordings: [], cursor: { x: 1 } }) })
    }),
    /unusable cursor/
  );

  // Mirror doc parse: part 3 preserved, poisoned numbers dropped.
  const parsed = parseRecordingMirrorDoc('g1', {
    part: 3,
    durationSeconds: NaN,
    providers: {
      youtube: { status: 'complete', url: 'https://www.youtube.com/watch?v=abc12345678', playlistId: 'PL' + 'x'.repeat(40) },
      telegram: { status: 'complete', url: 'https://t.me/c/123/45', messageId: 4.5, channelId: NaN }
    }
  });
  assert.equal(parsed?.part, 3);
  assert.equal(parsed?.durationSeconds, undefined);
  assert.equal(parsed?.providers?.telegram?.messageId, undefined);
  assert.equal(parsed?.providers?.telegram?.channelId, undefined);
  assert.equal(isZoomJoinUrl('https://zoom.us/s/123?zak=HOST'), true);
  assert.equal(isZoomJoinUrl('http://us02web.zoom.us/wc/123/join'), true);
  assert.equal(isZoomJoinUrl('https://zoom.us/rec/share/abc'), false);
  assert.equal(formatReportChannelLinks({ telegramUrl: 'https://t.me/x\nFAKE', lang: 'en' }), '');
  assert.equal(
    collectLessonGrainRecordingIds(
      [{ grainMeta: { recordingId: 'a' } }, { grainMeta: { recordingId: 'b' } }] as any,
      NaN
    ).length,
    2,
    'NaN cap falls back to default, not unlimited-by-accident semantics'
  );
  assert.equal(
    resolveYoutubePlaylistUrl(new Map([['g', { providers: { youtube: { url: 'x', playlistId: 'P'.repeat(200) } } } as any]]), ['g']),
    ''
  );

  // Upload request id must be a valid doc id.
  await assert.rejects(
    requestYoutubeUpload(
      { grainRecordingId: 'a/b', title: 'Friday - 07:30 - G', startDatetime: '', durationSeconds: 0 },
      { ownerUid: 'u1', requestedAt: 'now', writeDoc: async () => {} }
    ),
    /Invalid Grain recording id/
  );

  // Card cache key collision + Dexie tombstone/migration guards.
  assert.notEqual(buildGrainCardCacheKey('x', ['a+b']), buildGrainCardCacheKey('x', ['a', 'b']));
  const dexie = new Map<string, unknown>();
  __setDexieCacheTestStore(dexie);
  await dexieCachePut('__tombstone__:k', { deletedAtMs: Infinity });
  assert.equal(await dexieCacheTombstoneAtMs('k'), 0);
  ls.set('migkey', JSON.stringify({ v: 1 }));
  const mig = await migrateLocalStorageJsonToDexie('migkey', () => undefined);
  assert.equal(mig.result, 'kept-legacy');
  assert.ok(ls.has('migkey'), 'legacy copy kept when transform yields undefined');
  const mig2 = await migrateLocalStorageJsonToDexie('migkey', () => { throw new Error('boom'); });
  assert.equal(mig2.result, 'kept-legacy');
  __setDexieCacheTestStore(null);

  // Meta: secret+bullets never stored; future watermark dropped.
  ls.clear();
  const savedMeta = saveGrainIntegrationMeta({ maskedToken: 'grain_pat_SECRETVALUE••••' } as any);
  assert.ok(!JSON.stringify(savedMeta).includes('SECRETVALUE'));
  assert.ok(!(ls.get('glueck_grain_integration_meta_v1') || '').includes('SECRETVALUE'));
  ls.set(
    'glueck_grain_integration_meta_v1',
    JSON.stringify({ lastSuccessfulSyncAt: '2999-01-01T00:00:00Z', lastProbeRecordingsCount: -3 })
  );
  assert.equal(loadGrainIntegrationMeta().lastSuccessfulSyncAt, null);
  assert.equal(loadGrainIntegrationMeta().lastProbeRecordingsCount, null);

  // Removed state: future peer removal clamped so restore can win.
  ls.clear();
  applyGrainRemovedLibraryState({ r1: { removed: true, at: Infinity } } as any);
  assert.ok(loadGrainRemovedLibraryState().r1.at <= Date.now() + 5 * 60_000);

  // Discovered store: duplicates/empty ids deduped, save verifies.
  const store = new Map<string, unknown>();
  __setGrainDiscoveredStoreForTesting({
    available: () => true,
    get: async (k) => (store.has(k) ? structuredClone(store.get(k)) : null),
    put: async (k, v) => { store.set(k, structuredClone(v)); return true; },
    delete: async (k) => { store.delete(k); return true; }
  });
  __resetGrainDiscoveredMemoryForTesting();
  const rec = (id: string): any => ({
    id, title: 'Friday - 07:30 - G', startDatetime: '2026-12-18T05:30:00Z',
    durationSeconds: 2400, durationMinutes: 40, recordingUrl: `https://grain.com/share/${id}`,
    matchStatus: 'needs_teacher_confirmation', candidates: [], matchReasons: [], confidenceScore: 0,
    aiSummaryExcerpt: 42
  });
  assert.equal(await saveDiscoveredGrainRecordingsAsync([rec('a'), rec('a'), rec(''), rec('b')]), true);
  assert.deepEqual(loadDiscoveredGrainRecordings().map((r) => r.id).sort(), ['a', 'b']);

  // Sync: numeric cursor fetches page 2; whitespace/object ids skipped;
  // participants capped.
  assert.equal(resolveGrainSyncMaxPages(false, 2.5), 2);
  assert.equal(resolveGrainSyncMaxPages(false, NaN), 20);
  saveGrainIntegrationMeta({ enabled: true, lastSuccessfulSyncAt: null } as any);
  const syncPages: Record<string, any> = {
    '': {
      recordings: [
        { id: '  ', title: 'Friday - 07:30 - G', url: 'https://grain.com/share/x' },
        { id: { x: 1 }, title: 'Friday - 07:30 - G', url: 'https://grain.com/share/y' },
        {
          id: 123, title: 'Friday - 07:30 - G', start_datetime: '2026-12-18T05:30:00Z',
          duration_seconds: 2400, url: 'https://grain.com/share/123',
          participants: Array.from({ length: 100 }, (_, i) => ({ name: `P${i}` }))
        }
      ],
      cursor: 7
    },
    '7': {
      recordings: [
        { id: 'r2', title: 'Friday - 09:00 - H', start_datetime: '2026-12-18T07:00:00Z', duration_seconds: 1800, url: 'https://grain.com/share/r2' }
      ]
    }
  };
  __setGrainServiceTestAdapter({
    runtime: 'electron',
    executeOperation: async ({ operation, payload }: any) => {
      if (operation !== 'list_recordings') return { httpStatus: 404, bodyText: '{}' };
      return { httpStatus: 200, bodyText: JSON.stringify(syncPages[payload?.cursor || '']) };
    }
  } as any);
  const syncResult = await syncGrainRecordingsIncrementally({
    lessons: [], groups: [], students: [], autoExtractContent: false
  } as any);
  assert.equal(syncResult.success, true);
  const ids = syncResult.recordings.map((r) => r.id);
  assert.ok(ids.includes('123') && ids.includes('r2'), `page2 + numeric id present: ${ids}`);
  assert.ok(!ids.includes('') && !ids.includes('[object Object]'));
  assert.ok((syncResult.recordings.find((r) => r.id === '123')?.participantNames || []).length <= 32);
  __setGrainServiceTestAdapter(null);
  __setGrainDiscoveredStoreForTesting(null);

  console.log('team27GrainSyncMirror20261221: all assertions passed');
}

void main();
