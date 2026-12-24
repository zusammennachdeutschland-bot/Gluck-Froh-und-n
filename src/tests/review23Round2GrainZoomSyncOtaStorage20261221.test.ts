import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeIntegrationSyncState } from '../services/integrationSyncState';
import { parsePairingPayload } from '../services/sync/qrCodeService';
import { isRecordSendableToPeer, preloadSyncDeltaModules } from '../services/sync/deltaBuilder';
await preloadSyncDeltaModules(); // Bundle E: grain/merge chunks on demand
import { mergeTeacherSettings } from '../services/sync/mergeEngine';
import { patchZoomMeetingForLessonReschedule } from '../services/zoomService';
import {
  saveDiscoveredGrainRecordingsAsync,
  loadDiscoveredGrainRecordings,
  __setGrainDiscoveredStoreForTesting,
  __resetGrainDiscoveredMemoryForTesting,
  __flushGrainDiscoveredPersistForTesting,
} from '../services/grainService';
import {
  __setDexieCacheTestStore,
  dexieCacheClearAll,
} from '../services/dexieCacheDb';
import { isOtaManifestShapeValid, isValidOtaBundleUrl } from '../shared/otaUpdate';
import { isYouTubeWatchUrl } from '../shared/recordingMirrorCore';
// @ts-ignore - plain .mjs runner module
import { sanitizeLogText } from '../../scripts/grainMirrorCommon.mjs';

/**
 * Review23 ROUND2 cross-review: Grain/Zoom + Sync/OTA/Storage.
 * Verifies round-1 fixes (Team E/E1 grain+mirror, Team7 sync/zoom,
 * Team6 storage/integration, Team23 OTA, Team2 storage) and pins the
 * NEW holes found in them. Unwired on purpose (own targeted test).
 */
const read = (p: string) => readFileSync(p, 'utf8');
const ls = new Map<string, string>();
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = {
  getItem: (k: string) => (ls.has(k) ? ls.get(k)! : null),
  setItem: (k: string, v: string) => void ls.set(k, String(v)),
  removeItem: (k: string) => void ls.delete(k),
  clear: () => ls.clear(),
};
(globalThis as any).window.dispatchEvent = () => true;
(globalThis as any).CustomEvent = class { constructor(public type: string) {} };

function rec(id: string): any {
  return {
    id, title: `Friday - 07:30 - Group ${id}`,
    startDatetime: '2026-12-18T07:30:00', durationSeconds: 2400,
    recordingUrl: `https://grain.com/share/${id}`,
    matchStatus: 'needs_teacher_confirmation', removedFromLibrary: false,
    importedAt: '2026-12-18T08:00:00',
  };
}

async function main(): Promise<void> {
  // 1) Synced vercelDomain: *.vercel.app is deployable by anyone, so
  // only this app's own project origin may carry the ID token.
  const base = { connected: true, updatedAt: 100 };
  for (const evil of ['https://evil.vercel.app', 'https://vercel.app',
    'https://gluck-froh-und-n-br5l.vercel.app.evil.com']) {
    const out = sanitizeIntegrationSyncState({ googleCalendar: { ...base, vercelDomain: evil } })!;
    assert.equal(out.googleCalendar?.vercelDomain, undefined, `must drop ${evil}`);
  }
  assert.equal(
    sanitizeIntegrationSyncState({ googleCalendar: { ...base, vercelDomain: 'https://gluck-froh-und-n-br5l.vercel.app/x?y=1' } })!
      .googleCalendar?.vercelDomain,
    'https://gluck-froh-und-n-br5l.vercel.app');

  // 2) Pairing QR URL fallback: no strip/truncate, no foreign pin= URLs.
  const now = Date.now();
  assert.equal(parsePairingPayload(`glueck://pair?pin=1234567&ts=${now}`).valid, false, '7-digit pin must not truncate');
  assert.equal(parsePairingPayload(`glueck://pair?pin=abc123456&ts=${now}`).valid, false, 'letters must not strip');
  assert.equal(parsePairingPayload(`https://evil.example/x?pin=123456&ts=${now}`).valid, false, 'foreign pin= URL');
  const goodQr = parsePairingPayload(`glueck://pair?pin=123456&ts=${now}&id=dev1`);
  assert.equal(goodQr.valid, true);
  assert.equal(goodQr.payload?.pin, '123456');

  // 3) Delta: future peerLastSynced must not suppress re-send forever.
  const oldRecord = { id: 'r1', originDeviceId: 'devA', originRevision: 3, updatedAt: Date.now() - 86400000 };
  const wm = { peer1: { devA: 3 } };
  assert.equal(isRecordSendableToPeer(oldRecord, {
    watermarkTable: wm, targetPeerId: 'peer1', peerLastSynced: Date.now() + 365 * 86400000,
  }), true, 'future lastSynced = full transfer, not permanent suppression');
  assert.equal(isRecordSendableToPeer(oldRecord, {
    watermarkTable: wm, targetPeerId: 'peer1', peerLastSynced: Date.now(),
  }), false, 'genuinely synced record stays unsent');

  // 4) Settings merge: Infinity revision/version never carried.
  const mergedSettings: any = mergeTeacherSettings(
    { id: 'singleton_teacher_settings', updatedAt: 1000, originRevision: 5, version: 2 } as any,
    { id: 'singleton_teacher_settings', updatedAt: 2000, originRevision: Infinity, version: NaN } as any);
  assert.equal(mergedSettings.originRevision, 5);
  assert.equal(mergedSettings.version, 2);

  // 5) Zoom reschedule validator matches normalize24HourTime and
  // rejects impossible seconds before any network call.
  const session: any = {
    zoomMeetingId: '12345678901', zoomJoinUrl: 'https://zoom.us/j/12345678901',
    meetingSource: 'zoom_api', startTime: '10:00', weekday: 5, durationMinutes: 60,
  };
  const badSec = await patchZoomMeetingForLessonReschedule({
    session, newDate: '2026-12-25', newTime: '10:00:99', durationMinutes: 60,
  });
  assert.equal(badSec.ok, false);
  assert.match(badSec.error || '', /Invalid lesson date\/time/);
  const zoomSrc = read('src/services/zoomService.ts');
  assert.ok(!zoomSrc.includes('timeMatch[3] ? +timeMatch[1] >= 1'),
    'redundant-meridiem times (13:00 PM / 0:30 PM) must not fail closed here');

  // 6) Grain hydration: a recording deleted in the newer fallback
  // save must not resurrect from the older Dexie copy (union bug).
  const KEY = 'glueck_grain_discovered_recordings_v1';
  const dexie = new Map<string, unknown>();
  let putFails = false;
  __setGrainDiscoveredStoreForTesting({
    available: () => true,
    get: async (k) => (dexie.has(k) ? JSON.parse(JSON.stringify(dexie.get(k))) : null),
    put: async (k, v) => {
      if (putFails) return false;
      dexie.set(k, JSON.parse(JSON.stringify(v)));
      return true;
    },
    delete: async (k) => dexie.delete(k),
  });
  ls.clear(); dexie.clear();
  __resetGrainDiscoveredMemoryForTesting();
  assert.equal(await saveDiscoveredGrainRecordingsAsync([rec('a'), rec('b')]), true);
  putFails = true; // Dexie put fails -> localStorage fallback is newer
  assert.equal(await saveDiscoveredGrainRecordingsAsync([rec('a')]), true, 'fallback save (b deleted)');
  putFails = false;
  __resetGrainDiscoveredMemoryForTesting(); // restart
  loadDiscoveredGrainRecordings();
  await __flushGrainDiscoveredPersistForTesting();
  assert.deepEqual(
    loadDiscoveredGrainRecordings({ includeRemoved: true }).map((r: any) => r.id),
    ['a'], 'deleted recording b must not resurrect on restart');
  assert.deepEqual(
    ((dexie.get(KEY) as any)?.recordings || []).map((r: any) => r.id),
    ['a'], 'restart migrates the newer wholesale list into Dexie');
  __setGrainDiscoveredStoreForTesting(null);

  // 7) Storage: Dexie clear actually clears; wipe knows our DB names;
  // a failed verified put removes the stale row it would shadow with.
  const idb = new Map<string, unknown>([['k', { v: 1 }]]);
  __setDexieCacheTestStore(idb);
  assert.equal(await dexieCacheClearAll(), 'cleared');
  assert.equal(idb.size, 0);
  __setDexieCacheTestStore(null);
  const cloudSrc = read('src/shared/firebaseCloudSync.ts');
  assert.ok(cloudSrc.includes("'gluck-cache-db'") && cloudSrc.includes("'Glück_DB'"),
    'device wipe known-DB fallback includes cache + localforage DBs');
  const dexieSrc = read('src/services/dexieCacheDb.ts');
  assert.match(dexieSrc, /typeof indexedDB === 'undefined' \? 'unavailable' : 'failed'/,
    'broken-but-present IndexedDB is a failed wipe, not unavailable');
  assert.match(dexieSrc, /await dexieCacheDelete\(key\)\.catch/,
    'failed verified put drops the stale Dexie row');

  // 8) OTA: version length cap + percent-encoded bundle names rejected.
  const sum = 'a'.repeat(64);
  assert.equal(isOtaManifestShapeValid({ version: 'a'.repeat(129), checksum: sum }), false);
  assert.equal(isOtaManifestShapeValid({ version: 'a'.repeat(40), checksum: sum }), true);
  const prefix = 'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/ota-latest/';
  assert.equal(isValidOtaBundleUrl(`${prefix}bundle%2f..%2fevil.zip`), false);
  assert.equal(isValidOtaBundleUrl(`${prefix}bundle-abc.zip`), true);

  // 9) Mirror: youtu.be reserved segments are not videos; scheme-less
  // access links do not leak into logs.
  assert.equal(isYouTubeWatchUrl('https://youtu.be/playlist?list=PLabc123456'), false);
  assert.equal(isYouTubeWatchUrl('https://youtu.be/watch?v=abc12345678'), false);
  assert.equal(isYouTubeWatchUrl('https://youtu.be/abc12345678'), true);
  const dirty = 'grain.com/share/recording/abc123 us02web.zoom.us/j/12345678901?pwd=secretpw telegram.me/+InviteHash123';
  const clean = sanitizeLogText(dirty);
  assert.ok(!clean.includes('grain.com/share'), `scheme-less grain leaked: ${clean}`);
  assert.ok(!clean.includes('zoom.us/j/') && !clean.includes('secretpw'), `scheme-less zoom leaked: ${clean}`);
  assert.ok(!clean.includes('telegram.me'), `telegram.me leaked: ${clean}`);

  console.log('review23Round2GrainZoomSyncOtaStorage20261221: PASS');
}

main().catch((err) => { console.error(err); process.exit(1); });
