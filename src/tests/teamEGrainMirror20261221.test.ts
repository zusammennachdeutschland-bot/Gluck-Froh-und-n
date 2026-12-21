import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  saveDiscoveredGrainRecordingsAsync,
  loadDiscoveredGrainRecordings,
  disconnectGrainAccount,
  syncGrainRecordingsIncrementally,
  __setGrainDiscoveredStoreForTesting,
  __resetGrainDiscoveredMemoryForTesting,
  __flushGrainDiscoveredPersistForTesting,
  __setGrainServiceTestAdapter
} from '../services/grainService';
import { buildGrainLibraryEntries } from '../services/grainRecordingStatus';
import {
  isYouTubeWatchUrl,
  parseRecordingMirrorDoc
} from '../shared/recordingMirrorCore';
import { requestYoutubeUpload } from '../shared/mirrorUploadRequests';
// @ts-ignore - plain .mjs runner modules, imported by other tests too
import { listGrainRecordings, sanitizeLogText } from '../../scripts/grainMirrorCommon.mjs';
// @ts-ignore
import {
  partitionYoutubeUploadRequests,
  selectSeededRecordings
} from '../../scripts/grain-youtube-mirror.mjs';

/**
 * Team E1 (2026-12-21) Grain + recordings-mirror substance sweep.
 * Each block pins a real bug found in the owned files:
 *  1. A "complete" YouTube mirror whose URL is a playlist/channel/home
 *     page counted as complete and swapped the Grain link for it.
 *  2. Library segments invented durations (unknown -> 1 min, part-2
 *     metadata without duration -> 20 min).
 *  3. Mirror log sanitizer leaked t.me invite/message links, Grain
 *     share URLs and Zoom join URLs (access tokens) into public logs.
 *  4. The upload-request writer itself did not enforce the
 *     standardized-title gate (only the button did).
 *  5. Grain list pagination in the mirror runner had no repeat-cursor
 *     or duplicate-id guard (app sync already had both).
 *  6. Seed/request queue entries carried negative/NaN durations and
 *     attempts into budget math; duplicate seed docs queued twice.
 *  7. Telegram normalize_recording: NaN duration_ms crashed, negative/
 *     bool shadowed a valid duration_seconds (JS common already fixed).
 *  8. App sync: negative/zero duration_ms shadowed duration_seconds,
 *     and a missing start_datetime was invented as "now", letting the
 *     matcher time-align a recording Grain never dated.
 *  9. Dexie recordings: a localStorage-fallback save newer than the
 *     Dexie copy was reverted on restart (Dexie won per-id ties and
 *     the newer legacy copy was freed/deleted).
 * 10. Disconnect tombstone was memory-only: if the Dexie delete failed
 *     (or the app was killed mid-disconnect), the whole discovered
 *     list resurrected on next launch while disconnected.
 */

const KEY = 'glueck_grain_discovered_recordings_v1';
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

function rec(id: string, title = `Friday - 07:30 - Group ${id}`): any {
  return {
    id,
    title,
    startDatetime: '2026-12-18T07:30:00',
    durationSeconds: 2400,
    durationMinutes: 40,
    recordingUrl: `https://grain.com/share/${id}`,
    matchStatus: 'needs_teacher_confirmation',
    removedFromLibrary: false,
    importedAt: '2026-12-18T08:00:00'
  };
}

async function main(): Promise<void> {
  // 1. YouTube watch URL must name a video.
  assert.equal(isYouTubeWatchUrl('https://www.youtube.com/watch?v=abc12345678'), true);
  assert.equal(isYouTubeWatchUrl('https://youtu.be/abc12345678'), true);
  assert.equal(isYouTubeWatchUrl('https://www.youtube.com/shorts/abc12345678'), true);
  assert.equal(isYouTubeWatchUrl('https://www.youtube.com/playlist?list=PLabc123456'), false);
  assert.equal(isYouTubeWatchUrl('https://www.youtube.com/@somechannel'), false);
  assert.equal(isYouTubeWatchUrl('https://www.youtube.com/'), false);
  assert.equal(isYouTubeWatchUrl('https://www.youtube.com/watch'), false);
  assert.equal(
    parseRecordingMirrorDoc('g1', {
      status: 'complete',
      youtubeUrl: 'https://www.youtube.com/playlist?list=PLabc123456'
    }),
    null,
    'playlist URL is not a complete video mirror'
  );

  // 2. Unknown duration stays 0, never invented.
  const unknownDur = buildGrainLibraryEntries({
    recordings: [{ ...rec('u1'), durationSeconds: 0, durationMinutes: 0, matchStatus: 'automatically_matched', confirmedLessonId: 'l1' }],
    lessons: [{
      id: 'l1', date: '2026-12-18', time: '07:30', groupId: 'g1',
      grainMeta: {
        recordingId: 'u1', recordingUrl: 'https://grain.com/share/u1',
        recordingIdPart2: 'u2', recordingUrlPart2: 'https://grain.com/share/u2'
      }
    } as any],
    groups: [{ id: 'g1', name: 'Group u1' } as any]
  });
  assert.equal(unknownDur[0].segments[0].durationMinutes, 0, 'unknown part-1 duration is 0');
  assert.equal(unknownDur[0].segments[1]?.durationMinutes, 0, 'unknown part-2 duration is 0, not 20');
  assert.equal(unknownDur[0].totalDurationMinutes, 0);

  // 3. Log sanitizer strips access-token links.
  const dirty =
    'invite https://t.me/+AbCdEfGhIjKlMnOp msg https://t.me/c/1234567890/42 ' +
    'grain https://grain.com/share/recording/abc123 zoom https://us02web.zoom.us/j/12345678901?pwd=secretpw';
  const clean = sanitizeLogText(dirty);
  assert.ok(!clean.includes('t.me'), `telegram link leaked: ${clean}`);
  assert.ok(!clean.includes('grain.com/share'), `grain share leaked: ${clean}`);
  assert.ok(!clean.includes('zoom.us/j/'), `zoom join leaked: ${clean}`);
  assert.ok(!clean.includes('secretpw'), `zoom pwd leaked: ${clean}`);

  // 4. Upload-request writer enforces standardized titles itself.
  let writes = 0;
  await assert.rejects(
    requestYoutubeUpload(
      { grainRecordingId: 'g1', title: 'Bare Name', startDatetime: '2026-12-18T07:30:00', durationSeconds: 2400 },
      { ownerUid: 'owner1', requestedAt: 't', writeDoc: async () => { writes++; } }
    ),
    /standardized/i
  );
  assert.equal(writes, 0, 'nonstandard title must never write a queue doc');
  await requestYoutubeUpload(
    { grainRecordingId: 'g1', title: 'Friday - 07:30 - Group A', startDatetime: '2026-12-18T07:30:00', durationSeconds: 2400 },
    { ownerUid: 'owner1', requestedAt: 't', writeDoc: async () => { writes++; } }
  );
  assert.equal(writes, 1);

  // 5. Mirror Grain list: repeat cursor stops, duplicate ids deduped.
  const pages: Record<string, any> = {
    '': { recordings: [
      { id: 'a', title: 'Friday - 07:30 - G', start_datetime: '2026-12-18T07:30:00Z' },
      { id: 'b', title: 'Friday - 07:30 - G', start_datetime: '2026-12-18T08:10:00Z' }
    ], cursor: 'c1' },
    c1: { recordings: [
      { id: 'b', title: 'Friday - 07:30 - G', start_datetime: '2026-12-18T08:10:00Z' },
      { id: 'c', title: 'Friday - 09:00 - H', start_datetime: '2026-12-18T09:00:00Z' }
    ], cursor: 'c1' }
  };
  let fetches = 0;
  const listed = await listGrainRecordings('tok', {
    afterDatetime: '2026-12-16T00:00:00Z',
    fetchImpl: async (_url: string, init: any) => {
      fetches++;
      const body = JSON.parse(init.body);
      return { status: 200, ok: true, json: async () => pages[body.cursor || ''] };
    }
  });
  assert.deepEqual(listed.map((r: any) => r.id), ['a', 'b', 'c']);
  assert.ok(fetches <= 2, `repeat cursor must stop paging, fetched ${fetches}`);

  // 6. Seed/request sanitization + seed dedupe.
  const seeded = selectSeededRecordings([
    { id: 's1', data: { title: 'Friday - 07:30 - G', startDatetime: new Date().toISOString(), durationSeconds: -900, providers: {} } },
    { id: 's1', data: { title: 'Friday - 07:30 - G', startDatetime: new Date().toISOString(), durationSeconds: 2400, providers: {} } }
  ], { nowMs: Date.now(), alreadyQueuedIds: new Set() });
  assert.equal(seeded.length, 1, 'duplicate seed doc queued once');
  assert.equal(seeded[0].durationSeconds, 0, 'negative seed duration sanitized to 0');
  const { live } = partitionYoutubeUploadRequests([
    { id: 'r1', data: { status: 'pending', provider: 'youtube', ownerUid: 'o1', grainRecordingId: 'r1', title: 'Friday - 07:30 - G', startDatetime: new Date().toISOString(), durationSeconds: -5, attempts: Number.NaN } }
  ], { ownerUid: 'o1', nowMs: Date.now() });
  assert.equal(live.length, 1);
  assert.equal(live[0].durationSeconds, 0);
  assert.equal(live[0].attempts, 0, 'NaN attempts sanitized to 0');

  // 7. Telegram normalize duration parity (python).
  const py = execFileSync('python3', ['-c', `
import importlib.util, sys
spec = importlib.util.spec_from_file_location("tm", "scripts/telegram-mirror.py")
tm = importlib.util.module_from_spec(spec); sys.modules["tm"] = tm; spec.loader.exec_module(tm)
print(tm.normalize_recording({"id":"x","duration_ms": float("nan"), "duration_seconds": 2400}).duration_seconds)
print(tm.normalize_recording({"id":"x","duration_ms": -5000, "duration_seconds": 2400}).duration_seconds)
print(tm.normalize_recording({"id":"x","duration_ms": True, "duration_seconds": 2400}).duration_seconds)
print(tm.normalize_recording({"id":"x","duration_ms": 0, "duration_seconds": 2400}).duration_seconds)
print(tm.normalize_recording({"id":"x"}).duration_seconds)
`], { encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(py, ['2400', '2400', '2400', '2400', '0']);

  // Fake Dexie for 8-10.
  const dexie = new Map<string, unknown>();
  let putFails = false;
  let deleteFails = false;
  __setGrainDiscoveredStoreForTesting({
    available: () => true,
    get: async (k) => (dexie.has(k) ? JSON.parse(JSON.stringify(dexie.get(k))) : null),
    put: async (k, v) => {
      if (putFails) return false;
      dexie.set(k, JSON.parse(JSON.stringify(v)));
      return true;
    },
    delete: async (k) => {
      if (deleteFails) return false;
      return dexie.delete(k);
    }
  });
  ls.clear();
  __resetGrainDiscoveredMemoryForTesting();

  // 8. Sync duration/start honesty.
  __setGrainServiceTestAdapter({
    runtime: 'electron',
    executeOperation: async ({ operation }: any) => {
      if (operation !== 'list_recordings') {
        return { httpStatus: 404, bodyText: JSON.stringify({ error: 'not_found' }) };
      }
      return {
        httpStatus: 200,
        bodyText: JSON.stringify({
          recordings: [
            { id: 'negdur', title: 'Friday - 07:30 - G', start_datetime: '2026-12-18T05:30:00.000Z', duration_ms: -5000, duration_seconds: 2400, url: 'https://grain.com/share/negdur' },
            { id: 'zerodur', title: 'Friday - 09:00 - H', start_datetime: '2026-12-18T07:00:00.000Z', duration_ms: 0, duration_seconds: 1800, url: 'https://grain.com/share/zerodur' },
            { id: 'nodate', title: 'Friday - 10:00 - I', duration_seconds: 1200, url: 'https://grain.com/share/nodate' }
          ],
          cursor: null
        })
      };
    }
  } as any);
  const syncResult = await syncGrainRecordingsIncrementally({
    lessons: [], groups: [], students: [],
    afterDatetime: '2026-12-16T00:00:00.000Z', autoExtractContent: false
  } as any);
  assert.equal(syncResult.success, true);
  const byId = new Map(syncResult.recordings.map((r: any) => [r.id, r]));
  assert.equal(byId.get('negdur')?.durationSeconds, 2400, 'negative duration_ms must not shadow duration_seconds');
  assert.equal(byId.get('zerodur')?.durationSeconds, 1800, 'zero duration_ms must not shadow duration_seconds');
  assert.equal(byId.get('nodate')?.startDatetime, '', 'missing start must not be invented as now');

  // 9. Newer localStorage fallback survives restart over stale Dexie.
  ls.clear();
  dexie.clear();
  __resetGrainDiscoveredMemoryForTesting();
  assert.equal(await saveDiscoveredGrainRecordingsAsync([rec('a', 'Friday - 07:30 - Old Name')]), true);
  putFails = true;
  assert.equal(
    await saveDiscoveredGrainRecordingsAsync([rec('a', 'Friday - 07:30 - New Name'), rec('b')]),
    true,
    'fallback save reports success via localStorage'
  );
  putFails = false;
  __resetGrainDiscoveredMemoryForTesting(); // restart
  loadDiscoveredGrainRecordings();
  await __flushGrainDiscoveredPersistForTesting();
  const afterRestart = loadDiscoveredGrainRecordings({ includeRemoved: true });
  assert.equal(afterRestart.length, 2);
  assert.equal(
    afterRestart.find((r) => r.id === 'a')?.title,
    'Friday - 07:30 - New Name',
    'newer fallback copy must not revert to stale Dexie version'
  );
  const envelope: any = dexie.get(KEY);
  assert.equal(envelope?.recordings?.find((r: any) => r.id === 'a')?.title, 'Friday - 07:30 - New Name',
    'restart migrates the newer fallback into Dexie');

  // 10. Disconnect tombstone persists across restart even when the
  // Dexie delete itself failed during disconnect.
  __setGrainServiceTestAdapter({ disconnect: async () => undefined } as any);
  deleteFails = true;
  const state = await disconnectGrainAccount();
  assert.equal(state.vaultCleared, true);
  assert.equal(loadDiscoveredGrainRecordings().length, 0);
  deleteFails = false;
  __resetGrainDiscoveredMemoryForTesting(); // restart, tombstone must survive
  loadDiscoveredGrainRecordings();
  await __flushGrainDiscoveredPersistForTesting();
  assert.equal(
    loadDiscoveredGrainRecordings({ includeRemoved: true }).length,
    0,
    'disconnected list must not resurrect on next launch'
  );
  assert.equal(dexie.has(KEY), false, 'hydration retries the failed delete');

  // A save after reconnect still persists normally.
  assert.equal(await saveDiscoveredGrainRecordingsAsync([rec('c')]), true);
  __resetGrainDiscoveredMemoryForTesting();
  loadDiscoveredGrainRecordings();
  await __flushGrainDiscoveredPersistForTesting();
  assert.equal(loadDiscoveredGrainRecordings().length, 1, 'post-reconnect save survives restart');

  __setGrainDiscoveredStoreForTesting(null);
  __setGrainServiceTestAdapter(null);
  console.log('teamEGrainMirror20261221: PASS');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
