import assert from 'node:assert/strict';
import {
  resolveActiveZoomLinkForLesson, extractNumericZoomMeetingId,
  normalizeCanonicalZoomJoinUrl, formatStandardizedZoomTopic,
  computeNextSessionStartWallTime, computeSessionSeriesStartWallTime,
} from '../services/zoomSessionStandardizer';
import { detectMeetingLinkPlatform, getGroupMeetingLink } from '../utils/groupPlatformUtils';
import { generateSessionsIcsContent } from '../services/calendarSyncService';
import { buildGrainLibraryEntries, filterGrainLibraryEntries } from '../services/grainRecordingStatus';
import { isLocalBundleOrigin } from '../services/sync/connectivityEngine';
import { peerAuthProofMatches, verifyPeerAuthProof } from '../services/sync/peerAuth';
import { generateQrSvg } from '../services/sync/qrCodeService';
import * as card from '../services/grainCardCache';
import { __setDexieCacheTestStore, dexieCachePutVerified, dexieCacheGet } from '../services/dexieCacheDb';

async function main() {
  // 1) Approved-session link handed to parents/reminders must be the
  // canonical join URL — raw stored string carries zak host token.
  const session: any = {
    id: 's1', groupId: 'g1', weekday: 1, startTime: '19:00',
    meetingSource: 'zoom_api', syncState: 'synced', sessionMode: 'online',
    zoomMeetingId: '12345678901',
    zoomJoinUrl: 'https://zoom.us/j/12345678901?pwd=joinpw&zak=HOSTSECRET',
    updatedAt: 1,
  };
  const link = resolveActiveZoomLinkForLesson({
    group: { id: 'g1', type: 'online' } as any,
    groupWeeklySessions: [session], targetDay: 1, targetTime: '19:00',
  });
  assert.ok(!link.includes('HOSTSECRET'), `zak leaked via resolveActive: ${link}`);
  assert.ok(link.includes('pwd=joinpw'));
  const regional = resolveActiveZoomLinkForLesson({
    group: { id: 'g1', type: 'online' } as any,
    groupWeeklySessions: [{ ...session, zoomJoinUrl: 'https://us05web.zoom.us/j/12345678901?pwd=joinpw&zak=HOSTSECRET' }],
    targetDay: 1, targetTime: '19:00',
  });
  assert.ok(regional.startsWith('https://us05web.zoom.us/j/') && !regional.includes('HOSTSECRET'),
    `regional host preserved, zak stripped: ${regional}`);

  // 2) Non-http(s) schemes / userinfo / non-default port never mint a
  // strong Zoom ID, a canonical join URL, or a parent meeting link.
  assert.equal(extractNumericZoomMeetingId('ftp://zoom.us/j/12345678901'), null);
  assert.equal(extractNumericZoomMeetingId('https://user:pass@zoom.us/j/12345678901'), null);
  assert.equal(extractNumericZoomMeetingId('https://zoom.us:8443/j/12345678901'), null);
  assert.equal(normalizeCanonicalZoomJoinUrl('javascript://zoom.us/j/12345678901').valid, false);
  assert.equal(detectMeetingLinkPlatform('javascript://zoom.us/j/12345678901'), null);
  assert.equal(detectMeetingLinkPlatform('ftp://meet.google.com/abc-defg-hij'), null);
  assert.equal(getGroupMeetingLink({ type: 'online', zoomLink: 'javascript://zoom.us/j/12345678901' } as any), '');
  assert.equal(extractNumericZoomMeetingId('https://zoom.us/j/12345678901'), '12345678901');

  // 3) ICS export: only canonical Zoom join URL enters LOCATION/URL/
  // DESCRIPTION; a stored evil/zak URL is omitted, not exported.
  const ics = generateSessionsIcsContent([{
    id: 's1', groupId: 'g1', weekday: 1, startTime: '19:00', durationMinutes: 60,
    standardizedTitle: 'Monday - 19:00 - Group', timezone: 'Africa/Cairo',
    sessionMode: 'online', zoomJoinUrl: 'https://evil.example/j/1?zak=HOSTSECRET',
    zoomMeetingId: '12345678901', version: 1, updatedAt: 1,
  } as any]);
  assert.ok(!ics.includes('HOSTSECRET') && !ics.includes('evil.example'), 'ICS leaked raw join URL');
  const ics2 = generateSessionsIcsContent([{
    id: 's1', groupId: 'g1', weekday: 1, startTime: '19:00', durationMinutes: 60,
    standardizedTitle: 'Monday - 19:00 - Group', timezone: 'Africa/Cairo',
    sessionMode: 'online', zoomJoinUrl: 'https://zoom.us/j/12345678901?pwd=joinpw&zak=HOSTSECRET',
    version: 1, updatedAt: 1,
  } as any]);
  assert.ok(!ics2.includes('HOSTSECRET') && ics2.includes('pwd=joinpw'), 'ICS canonicalizes join URL');

  // 4) Grain part-2 pairing: a stale pairedRecordingId pointing at a
  // recording confirmed to a DIFFERENT lesson must not consume it.
  const rec = (id: string, start: string, extra: any = {}): any => ({
    id, title: 'Monday - 19:00 - Group', startDatetime: start,
    recordingUrl: `https://grain.com/share/${id}`, matchStatus: 'automatically_matched',
    matchReasons: [], ...extra,
  });
  const entries = buildGrainLibraryEntries({
    recordings: [
      rec('r1', '2026-12-21T17:00:00Z', { confirmedLessonId: 'lesson-a', pairedRecordingId: 'r2' }),
      rec('r2', '2026-12-21T17:45:00Z', { confirmedLessonId: 'lesson-b' }),
    ],
    lessons: [
      { id: 'lesson-a', groupId: 'g1', status: 'completed' } as any,
      { id: 'lesson-b', groupId: 'g2', status: 'completed' } as any,
    ],
    groups: [{ id: 'g1', name: 'A' } as any, { id: 'g2', name: 'B' } as any],
  });
  assert.equal(entries.length, 2, 'different-lesson recording not consumed as part 2');
  // Same-lesson part 2 still merges.
  const merged = buildGrainLibraryEntries({
    recordings: [
      rec('r1', '2026-12-21T17:00:00Z', { confirmedLessonId: 'lesson-a', pairedRecordingId: 'r2' }),
      rec('r2', '2026-12-21T17:45:00Z', { confirmedLessonId: 'lesson-a' }),
    ],
    lessons: [{ id: 'lesson-a', groupId: 'g1', status: 'completed' } as any],
    groups: [{ id: 'g1', name: 'A' } as any],
  });
  assert.equal(merged.length, 1, 'same-lesson part 2 still merges');

  // 5) Library filter must not mutate caller entries; corrupt
  // students list must not crash it.
  const corruptEntry: any = {
    id: 'e1', title: 'T', startDatetime: '2026-12-21T17:00:00Z', dateYmd: '2026-12-21',
    lifecycleStatus: 'completed', recognition: null, segments: [null, { title: 'x' }],
    participantNames: 'nope',
  };
  const filtered = filterGrainLibraryEntries([corruptEntry], {
    studentFilter: 'stu1', students: [null, undefined] as any,
  });
  assert.equal(filtered.length, 0);
  assert.equal(corruptEntry.recognition, null, 'filter mutated recognition');
  assert.equal(corruptEntry.segments.length, 2, 'filter mutated segments');
  assert.equal(corruptEntry.participantNames, 'nope', 'filter mutated participantNames');

  // 6) Local-bundle origin: 0.0.0.0 and *.localhost are local;
  // invalid 127 octets are not.
  assert.equal(isLocalBundleOrigin('https:', '0.0.0.0'), true);
  assert.equal(isLocalBundleOrigin('https:', 'app.localhost'), true);
  assert.equal(isLocalBundleOrigin('https:', 'localhost.evil.example'), false);
  assert.equal(isLocalBundleOrigin('https:', '127.999.0.1'), false);
  assert.equal(isLocalBundleOrigin('https:', '127.0.0.1'), true);

  // 7) Peer auth: empty proof never matches; non-string token refused.
  assert.equal(peerAuthProofMatches('', ''), false);
  assert.equal(peerAuthProofMatches('abc', 'abc'), true);
  assert.equal(await verifyPeerAuthProof({
    pairingToken: { toString: () => 'tok' } as any,
    nonce: 'a'.repeat(32), responderDeviceId: 'dev-1', initiatorDeviceId: 'dev-2',
    proof: 'x'.repeat(64),
  }), false);

  // 8) Invalid timezone falls back to Africa/Cairo, not device-local.
  // 2026-12-21T22:30Z is Mon 2026-12-22 00:30 in Cairo (UTC+2), still
  // Mon 22:30 UTC. Next Tuesday 19:00: Cairo -> 2026-12-22 (today,
  // time ahead); UTC/device -> also 22nd. Use Monday 19:00 instead:
  // Cairo already Tue 00:30 -> next Mon 2026-12-28; UTC Mon 22:30
  // past 19:00 -> also 28th. Sharper: 2026-12-21T20:30Z = Cairo
  // 22:30 Mon, UTC 20:30 Mon; next Mon 21:00 -> Cairo 28th, UTC today.
  const ref = new Date('2026-12-21T20:30:00Z');
  assert.equal(
    computeNextSessionStartWallTime(1, '21:00', 'Bogus/Zone', ref).dateYmd,
    computeNextSessionStartWallTime(1, '21:00', 'Africa/Cairo', ref).dateYmd,
    'invalid tz = Cairo fallback',
  );
  const seriesBogus = computeSessionSeriesStartWallTime({
    weekday: 1, startTime: '19:00', timezone: 'Bogus/Zone',
    createdAt: Date.UTC(2026, 11, 21, 22, 30), // Tue 00:30 Cairo
  });
  const seriesCairo = computeSessionSeriesStartWallTime({
    weekday: 1, startTime: '19:00', timezone: 'Africa/Cairo',
    createdAt: Date.UTC(2026, 11, 21, 22, 30),
  });
  assert.equal(seriesBogus.dateYmd, seriesCairo.dateYmd, 'series invalid tz = Cairo');

  // 9) Zoom topic truncation never splits a surrogate pair.
  const topic = formatStandardizedZoomTopic(1, '19:00', 'A'.repeat(178) + '😀' + 'B'.repeat(50));
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(topic),
    `lone surrogate in topic: ${JSON.stringify(topic.slice(-5))}`);
  assert.ok(topic.length <= 200);

  // 10) QR svg size: NaN/negative/huge size still yields a sane svg.
  for (const size of [NaN, -5, 0, Infinity, 1e9]) {
    const svg = generateQrSvg('glueck-test', size as any);
    assert.ok(svg.includes('<svg') && !svg.includes('NaN') && !svg.includes('Infinity'),
      `svg sane for size ${size}`);
  }

  // 11) Grain card clear: whitespace-only lesson id clears NOTHING
  // (only an omitted argument clears all).
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
  };
  card.__resetGrainCardCacheMemoryForTesting();
  const draft: any = {
    recordingId: 'rec1', source: 'grain_ai_summary',
    composedSummary: { title: 'Wohnen', explainedAr: 'شرح', titlesDe: ['Wohnen'], homeworkOptionsAr: [] },
  };
  assert.ok(card.putCachedGrainCard({ lessonId: 'lesson-1', recordingIds: ['rec1'], draft, complete: true }));
  card.clearGrainCardCache('   ');
  assert.ok(card.getCachedGrainCard('lesson-1', ['rec1']), 'whitespace clear must not wipe all');
  card.clearGrainCardCache();
  assert.equal(card.getCachedGrainCard('lesson-1', ['rec1']), null, 'omitted arg clears all');
  delete (globalThis as any).localStorage;

  // 12) Dexie verified put stores the JSON-normalized form: undefined
  // props dropped, sparse holes nulled — exactly the localStorage
  // fallback shape, so deleting the fallback after verify is safe.
  const dexieStore = new Map<string, unknown>();
  __setDexieCacheTestStore(dexieStore);
  assert.equal(await dexieCachePutVerified('k-undef', { a: undefined, b: 1 }), true);
  assert.deepEqual(await dexieCacheGet('k-undef'), { b: 1 });
  assert.equal(await dexieCachePutVerified('k-sparse', [1, , 3] as any), true);
  assert.deepEqual(await dexieCacheGet('k-sparse'), [1, null, 3]);
  assert.equal(await dexieCachePutVerified('k-ok', { a: [1, null, 'x'] }), true);
  __setDexieCacheTestStore(null);

  console.log('review23Round9GrainZoomSyncOtaStorage20261221: all assertions passed');
}

main().catch((err) => { console.error(err); process.exit(1); });
