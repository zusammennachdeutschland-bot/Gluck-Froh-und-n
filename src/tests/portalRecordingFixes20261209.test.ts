import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isRecordingHostUrl } from '../shared/recordingMirrorCore.js';
import { parseRecordingMirrorDoc } from '../shared/recordingMirrors.js';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher.js';
import { resolveRecordingServerButtons } from '../pages/ParentPortalPage.js';
import {
  recordFirestoreRead,
  getMirrorPortalFreshness,
  FIRESTORE_READ_RECORDED_EVENT
} from '../shared/firestoreReadFreshness.js';

// Portal recording fixes (2026-12-09):
// 1. Jungen 5C Nov 13 card: Watch opened an old homework link. A legacy
//    polluted recordingLink (homework/material URL harvested before P19)
//    must never publish as a recording; with a complete mirror the entry
//    resolves to the provider URL, YouTube first.
// 2. YouTube is the portal primary/default server when complete.
// 3. Staleness warning must clear after Sync: recording a read notifies
//    listeners immediately, and the recordings-page Sync refreshes
//    mirror + portal freshness.

console.log('--- Running Portal Recording Fixes 2026-12-09 Tests ---');

const HW_LINK = 'https://gluck.example/Herr-Abdul-rahman/AbC123xYz';
const GRAIN = 'https://grain.com/share/jungen5c_nov13';
const YT = 'https://www.youtube.com/watch?v=AAAAAAAAAAA';
const DM = 'https://www.dailymotion.com/video/k8testid';

assert.equal(isRecordingHostUrl(HW_LINK), false);
assert.equal(isRecordingHostUrl('https://learningapps.org/watch?v=1'), false);
assert.equal(isRecordingHostUrl(GRAIN), true);
assert.equal(isRecordingHostUrl(YT), true);
assert.equal(isRecordingHostUrl(DM), true);
assert.equal(isRecordingHostUrl('https://t.me/c/123/45'), true);
assert.equal(isRecordingHostUrl(''), false);

const student: any = { id: 'stu_5c', name: 'Anas Test', groupId: 'grp_5c', status: 'active' };
const group: any = {
  id: 'grp_5c',
  name: 'Jungen 5C',
  grade: 'Grade 5',
  type: 'online',
  sessionCount: 4,
  startingSessionNumber: 1,
  paymentCycle: 'monthly',
  paymentModel: 'package'
};
const lesson = (over: any): any => ({
  id: 'l-5c-nov13',
  groupId: 'grp_5c',
  groupName: 'Jungen 5C',
  title: 'Jungen 5C Lektion',
  date: '2026-11-13',
  time: '10:00',
  durationMinutes: 60,
  type: 'online',
  status: 'completed',
  ...over
});

// Polluted field, no grainMeta, no mirror -> no recording entry at all.
{
  const snap = buildParentPortalSnapshotForStudent(
    student,
    group,
    [lesson({ report: { recordingLink: HW_LINK } })],
    [group],
    []
  );
  assert.equal(snap.recordings?.length, 0, 'homework link never publishes as a recording');
}

// Polluted field but grainMeta knows the real recording -> Grain entry
// (verified-public), never the homework URL.
{
  const snap = buildParentPortalSnapshotForStudent(
    student,
    group,
    [
      lesson({
        report: { recordingLink: HW_LINK },
        grainMeta: {
          recordingId: 'rec_5c',
          recordingUrl: GRAIN,
          shareAccessClassification: 'public_access_verified',
          matchingStatus: 'confirmed'
        }
      })
    ],
    [group],
    []
  );
  assert.equal(snap.recordings?.length, 1);
  assert.equal(snap.recordings?.[0].url, GRAIN);
  assert.equal(snap.recordings?.[0].grainUrl, GRAIN);
}

// Complete YouTube + Dailymotion mirrors, polluted field, DM passed as
// primary: portal default url is STILL YouTube (Server 1 primary).
{
  const mirror = parseRecordingMirrorDoc('rec_5c', {
    providers: {
      youtube: { url: YT, status: 'complete' },
      dailymotion: { url: DM, status: 'complete' }
    }
  })!;
  const snap = buildParentPortalSnapshotForStudent(
    student,
    group,
    [
      lesson({
        report: { recordingLink: HW_LINK },
        grainMeta: { recordingId: 'rec_5c', recordingUrl: GRAIN, matchingStatus: 'confirmed' }
      })
    ],
    [group],
    [],
    undefined,
    new Map([['rec_5c', mirror]]),
    'dailymotion'
  );
  assert.equal(snap.recordings?.length, 1);
  assert.equal(snap.recordings?.[0].url, YT, 'YouTube is the portal default');
  assert.equal(snap.recordings?.[0].youtubeUrl, YT);
  assert.equal(snap.recordings?.[0].dailymotionUrl, DM, 'other servers remain options');
}

// Portal buttons: homework-only entry shows no Watch; YT complete shows
// Server 1 (and no Watch fallback to the polluted url).
{
  const hwOnly = resolveRecordingServerButtons(
    { date: '2026-11-13', title: 'Jungen 5C Lektion', url: HW_LINK } as any,
    Date.parse('2026-12-09T10:00:00Z')
  );
  assert.equal(hwOnly.showWatch, false, 'Watch never opens a homework link');

  const withYt = resolveRecordingServerButtons(
    {
      date: '2026-11-13',
      title: 'Jungen 5C Lektion',
      url: HW_LINK,
      youtubeUrl: YT,
      dailymotionUrl: DM,
      grainUrl: GRAIN
    } as any,
    Date.parse('2026-12-09T10:00:00Z')
  );
  assert.equal(withYt.showYoutube, true);
  assert.equal(withYt.youtubeUrl, YT);
  assert.equal(withYt.showWatch, false);
  assert.equal(withYt.showGrain, false, 'Grain hidden once a mirror is complete');
}

// Freshness: recording a read notifies listeners so the note re-renders
// and clears without waiting for the 60s tick.
{
  const events: string[] = [];
  const g = globalThis as any;
  const prevWindow = g.window;
  g.window = {
    dispatchEvent: (e: any) => {
      events.push(e.type);
      return true;
    }
  };
  try {
    recordFirestoreRead('portal');
    recordFirestoreRead('mirror');
  } finally {
    g.window = prevWindow;
  }
  assert.deepEqual(events, [FIRESTORE_READ_RECORDED_EVENT, FIRESTORE_READ_RECORDED_EVENT]);
  const fresh = getMirrorPortalFreshness();
  assert.equal(fresh.mirror.isStale, false);
  assert.equal(fresh.portal.isStale, false);
}

// Wiring pins: Sync refreshes freshness; note listens for the event;
// DTO drops/repairs polluted recording urls and defaults to YouTube.
const viewSrc = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/GrainRecordingsLibraryView.tsx'),
  'utf8'
);
assert.ok(viewSrc.includes('refreshMirrorPortalFreshness'), 'Sync refreshes mirror+portal freshness');
assert.ok(viewSrc.includes('listParentPortalTokens'), 'Sync performs a portal-token read');

const noteSrc = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/MirrorPortalStalenessNote.tsx'),
  'utf8'
);
assert.ok(noteSrc.includes('FIRESTORE_READ_RECORDED_EVENT'), 'note re-renders when a read is recorded');

const dtoSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/api/expressApp.ts'), 'utf8');
assert.ok(dtoSrc.includes('isRecordingHostUrl'), 'DTO filters non-recording urls');

console.log('✅ ALL PORTAL RECORDING FIXES 2026-12-09 TESTS PASSED');
