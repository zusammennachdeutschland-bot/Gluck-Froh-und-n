import assert from 'node:assert/strict';
import { sanitizeIntegrationSyncState } from '../services/integrationSyncState';
import { mergeTeacherSettings } from '../services/sync/mergeEngine';
import {
  sanitizeEntityForGrainPrivacy,
  saveDiscoveredGrainRecordingsAsync,
  loadDiscoveredGrainRecordings,
  __setGrainDiscoveredStoreForTesting,
  __resetGrainDiscoveredMemoryForTesting,
  __flushGrainDiscoveredPersistForTesting,
} from '../services/grainService';
import { normalizeCanonicalZoomJoinUrl } from '../services/zoomSessionStandardizer';
import { buildYoutubeEmbedUrl, isYouTubeWatchUrl } from '../shared/recordingMirrorCore';
// @ts-ignore - plain .mjs runner module
import { sanitizeLogText } from '../../scripts/grainMirrorCommon.mjs';

/**
 * Review23 ROUND3 cross-review: Grain/Zoom + Sync/OTA/Storage.
 * NEW holes only (round1/round2 groups re-verified separately).
 * Unwired on purpose (own targeted test, no package.json edit).
 */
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
  const now = Date.now();

  // 1) Masked-id check: a full secret with one bullet/star appended
  // is NOT masked. Only the real producer shapes survive
  // (zoom: abc••••••••wxyz / ••••••, grain: grain_pat_••••••••wxyz).
  const poisoned = sanitizeIntegrationSyncState({
    zoom: {
      updatedAt: now, connected: true,
      maskedAccountId: 'FULLACCOUNTSECRET123456•',
      maskedClientId: '*FULLCLIENTSECRET123456',
    },
    grain: { updatedAt: now, connected: true, maskedToken: 'FULLGRAINSECRET123456•' },
  })!;
  assert.equal(poisoned.zoom?.maskedAccountId, undefined, 'secret+bullet must drop');
  assert.equal(poisoned.zoom?.maskedClientId, undefined, 'star+secret must drop');
  assert.equal(poisoned.grain?.maskedToken, undefined, 'grain secret+bullet must drop');
  const legit = sanitizeIntegrationSyncState({
    zoom: { updatedAt: now, maskedAccountId: 'abc••••••••wxyz', maskedClientId: '••••••' },
    grain: { updatedAt: now, maskedToken: 'grain_pat_••••••••wxyz' },
  })!;
  assert.equal(legit.zoom?.maskedAccountId, 'abc••••••••wxyz');
  assert.equal(legit.zoom?.maskedClientId, '••••••');
  assert.equal(legit.grain?.maskedToken, 'grain_pat_••••••••wxyz');

  // 2) Integration updatedAt/disconnectedAt from the far future won
  // LWW forever (a real disconnect could never land). Clamp to now.
  const future = sanitizeIntegrationSyncState({
    zoom: { updatedAt: now + 365 * 86400000, connected: true, disconnectedAt: now + 365 * 86400000 },
  })!;
  assert.ok((future.zoom?.updatedAt || 0) <= now + 5 * 60 * 1000 + 1000, 'future updatedAt clamped to skew allowance');
  assert.ok((future.zoom?.disconnectedAt || 0) <= now + 5 * 60 * 1000 + 1000, 'future disconnectedAt clamped');

  // 3) Delta sanitizer: a poisoned local integrationSyncState must
  // be whitelist-sanitized before it leaves the device, not copied
  // verbatim into the peer payload.
  const deltaOut: any = sanitizeEntityForGrainPrivacy({
    id: 'singleton_teacher_settings',
    integrationSyncState: {
      zoom: { updatedAt: now, maskedAccountId: 'FULLACCOUNTSECRET123456•', clientSecret: 'nope' },
      grain: { updatedAt: now, maskedToken: 'grain_pat_••••••••wxyz' },
    },
  });
  assert.equal(deltaOut.integrationSyncState.zoom.maskedAccountId, undefined);
  assert.equal(deltaOut.integrationSyncState.zoom.clientSecret, undefined);
  assert.equal(deltaOut.integrationSyncState.grain.maskedToken, 'grain_pat_••••••••wxyz');

  // 4) Settings merge: grain-removed `at: Infinity`/far-future won
  // per-id LWW forever (restore never landed); non-string ids in
  // the union lists persisted as objects.
  const merged: any = mergeTeacherSettings(
    {
      id: 'singleton_teacher_settings', updatedAt: now,
      grainRemovedLibraryState: { rec1: { removed: false, at: now } },
      prunedLessonIds: ['keep-me'],
    } as any,
    {
      id: 'singleton_teacher_settings', updatedAt: now - 1000,
      grainRemovedLibraryState: { rec1: { removed: true, at: Infinity } },
      prunedLessonIds: [{ evil: 1 }, 42, 'also-keep'],
      pickerNames: ['Alice', { evil: 1 }],
    } as any);
  assert.ok(Number.isFinite(merged.grainRemovedLibraryState.rec1.at), 'Infinity at clamped finite');
  assert.ok(merged.grainRemovedLibraryState.rec1.at <= now + 1000, 'at not future-poisoned');
  assert.deepEqual([...merged.prunedLessonIds].sort(), ['also-keep', 'keep-me']);
  assert.ok(merged.pickerNames.every((n: unknown) => typeof n === 'string'));

  // 5) YouTube: reserved segments are not video ids in ANY shape
  // (round2 fixed youtu.be/playlist only; embed builder + shorts/
  // embed/clip shapes still counted them complete / embedded them).
  assert.equal(buildYoutubeEmbedUrl('https://youtu.be/playlist?list=PLabc123456'), '');
  assert.equal(buildYoutubeEmbedUrl('https://www.youtube.com/embed/playlist'), '');
  assert.equal(isYouTubeWatchUrl('https://www.youtube.com/shorts/playlist'), false);
  assert.equal(isYouTubeWatchUrl('https://www.youtube.com/clip/abc12345678'), true);
  assert.equal(buildYoutubeEmbedUrl('https://youtu.be/abc12345678'),
    'https://www.youtube-nocookie.com/embed/abc12345678?rel=0&autoplay=1');

  // 6) Mirror logs: scheme-less YouTube/Dailymotion links and Zoom
  // host-start (/s/?zak=) / recording (/rec/) links leaked.
  const dirty = [
    'youtu.be/abc12345678', 'www.youtube.com/shorts/abc12345678',
    'dai.ly/k7xabc123', 'dailymotion.com/video/k7xabc123',
    'https://zoom.us/s/12345678901?zak=HOSTSECRET',
    'us02web.zoom.us/rec/share/abcDEF123?pwd=recpw',
    'note zak=BAREZAKSECRET pwd=BAREPWDSECRET',
  ].join(' ');
  const clean = sanitizeLogText(dirty);
  for (const leak of ['abc12345678', 'k7xabc123', 'HOSTSECRET', 'recpw', 'BAREZAKSECRET', 'BAREPWDSECRET']) {
    assert.ok(!clean.includes(leak), `leaked ${leak}: ${clean}`);
  }

  // 7) Zoom canonical join URL: non-meeting paths kept their full
  // query (zak= host token on /my/…?zak=, recording share links)
  // and were stored/shared as the join link.
  const personal = normalizeCanonicalZoomJoinUrl('https://zoom.us/my/herr.abdo?zak=HOSTSECRET&pwd=joinpw');
  assert.equal(personal.valid, true);
  assert.ok(!personal.canonicalUrl?.includes('HOSTSECRET'), `zak leaked: ${personal.canonicalUrl}`);
  assert.ok(personal.canonicalUrl?.includes('pwd=joinpw'));
  assert.equal(normalizeCanonicalZoomJoinUrl('https://zoom.us/rec/share/abcDEF?pwd=x').valid, false);
  assert.equal(normalizeCanonicalZoomJoinUrl('https://zoom.us/signin').valid, false);
  assert.equal(
    normalizeCanonicalZoomJoinUrl('https://us02web.zoom.us/j/12345678901?pwd=abc&zak=HOSTSECRET').canonicalUrl,
    'https://zoom.us/j/12345678901?pwd=abc');

  // 8) Grain discovered store: a far-future Dexie envelope stamp
  // (clock skew / corrupt) beat every newer localStorage fallback
  // wholesale on restart, reverting deletions, and never healed.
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
  dexie.set(KEY, { version: 1, savedAtMs: now + 365 * 86400000, recordings: [rec('a'), rec('b')] });
  putFails = true; // fallback save (b deleted) is the newer truth
  assert.equal(await saveDiscoveredGrainRecordingsAsync([rec('a')]), true);
  putFails = false;
  __resetGrainDiscoveredMemoryForTesting(); // restart
  loadDiscoveredGrainRecordings();
  await __flushGrainDiscoveredPersistForTesting();
  assert.deepEqual(
    loadDiscoveredGrainRecordings({ includeRemoved: true }).map((r: any) => r.id),
    ['a'], 'future envelope must not resurrect deleted b');
  const healed = dexie.get(KEY) as any;
  assert.deepEqual((healed?.recordings || []).map((r: any) => r.id), ['a']);
  assert.ok(healed.savedAtMs <= Date.now() + 5 * 60 * 1000, 'envelope stamp healed to sane time');
  __setGrainDiscoveredStoreForTesting(null);

  console.log('review23Round3GrainZoomSyncOtaStorage20261221: PASS');
}

main().catch((err) => { console.error(err); process.exit(1); });
