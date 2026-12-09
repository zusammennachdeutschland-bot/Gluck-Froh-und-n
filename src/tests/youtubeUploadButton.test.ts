import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MIRROR_UPLOAD_REQUESTS_COLLECTION,
  buildYoutubeUploadRequestPayload,
  isPendingYoutubeUploadRequest,
  requestYoutubeUpload
} from '../shared/mirrorUploadRequests.js';
import {
  selectYoutubeUploadRequests,
  applyYoutubeUploadRequests,
  youtubeRequestCompletion
} from '../../scripts/grain-youtube-mirror.mjs';

// In-app "upload to YouTube now" button (2026-12-09): Abdo asked for a
// button in the app that orders a recording uploaded to YouTube. The tap
// writes a Firestore queue doc (mirror_upload_requests/{grainId}); the
// existing grain-youtube-mirror runner picks it up on its next run,
// forces provider=youtube for that recording only (even when the
// Settings provider is Dailymotion, and even when the recording aged
// out of the 48h list / would sit held as schedule-unconfirmed), and
// marks the request done. Idempotent: one doc per recording, a complete
// mirror is never re-uploaded.

console.log('--- Running YouTube Upload Button Tests ---');

const GRAIN_ID = 'da89a7db-c0f9-47a7-b6f9-f0d94e0acc63';
const OWNER = 'teacher-uid-1';

// --- client payload builder ---
assert.equal(MIRROR_UPLOAD_REQUESTS_COLLECTION, 'mirror_upload_requests');
const payload = buildYoutubeUploadRequestPayload({
  grainRecordingId: GRAIN_ID,
  ownerUid: OWNER,
  title: 'Saturday - 21:00 - Adam Ramy und Mohamed Osama',
  startDatetime: '2026-12-05T19:03:00.000Z',
  durationSeconds: 2400,
  requestedAt: '2026-12-09T10:44:00.000Z'
});
assert.deepEqual(payload, {
  ownerUid: OWNER,
  grainRecordingId: GRAIN_ID,
  provider: 'youtube',
  status: 'pending',
  title: 'Saturday - 21:00 - Adam Ramy und Mohamed Osama',
  startDatetime: '2026-12-05T19:03:00.000Z',
  durationSeconds: 2400,
  requestedAt: '2026-12-09T10:44:00.000Z',
  updatedAt: '2026-12-09T10:44:00.000Z'
});
assert.equal(isPendingYoutubeUploadRequest(payload), true);
assert.equal(isPendingYoutubeUploadRequest({ ...payload, status: 'done' }), false);
assert.equal(isPendingYoutubeUploadRequest({ ...payload, provider: 'dailymotion' }), false);
assert.equal(isPendingYoutubeUploadRequest(null), false);

// --- client writer: injected writeDoc, owner required ---
const written: any[] = [];
await requestYoutubeUpload(
  {
    grainRecordingId: GRAIN_ID,
    title: 'Saturday - 21:00 - Adam Ramy und Mohamed Osama',
    startDatetime: '2026-12-05T19:03:00.000Z',
    durationSeconds: 2400
  },
  {
    ownerUid: OWNER,
    requestedAt: '2026-12-09T10:44:00.000Z',
    writeDoc: async (id: string, doc: unknown) => {
      written.push({ id, doc });
    }
  }
);
assert.equal(written.length, 1);
assert.equal(written[0].id, GRAIN_ID);
assert.equal(written[0].doc.status, 'pending');
await assert.rejects(
  () =>
    requestYoutubeUpload(
      { grainRecordingId: GRAIN_ID, title: 'x', startDatetime: '', durationSeconds: 0 },
      { ownerUid: null, requestedAt: 't', writeDoc: async () => undefined }
    ),
  /signed in/i,
  'no owner uid -> no request write (rules would deny it anyway)'
);

// --- runner: select only this owner's pending youtube requests ---
const selected = selectYoutubeUploadRequests(
  [
    { id: GRAIN_ID, data: payload },
    { id: GRAIN_ID, data: payload }, // duplicate doc read -> deduped
    { id: 'other-1', data: { ...payload, grainRecordingId: 'other-1', status: 'done' } },
    { id: 'other-2', data: { ...payload, grainRecordingId: 'other-2', ownerUid: 'someone-else' } },
    { id: 'other-3', data: { ...payload, grainRecordingId: 'other-3', provider: 'dailymotion' } },
    { id: 'other-4', data: null }
  ],
  { ownerUid: OWNER }
);
assert.equal(selected.length, 1);
assert.equal(selected[0].id, GRAIN_ID);
assert.equal(selected[0].title, 'Saturday - 21:00 - Adam Ramy und Mohamed Osama');
assert.equal(selected[0].startDatetime, '2026-12-05T19:03:00.000Z');

// --- runner: explicit request joins the queue even when absent (aged
// out of the 48h list / held), and flags an already-queued recording ---
const queued = [
  {
    id: 'recent-1',
    title: 'Wednesday - 20:00 - Taleen Ahmed',
    startDatetime: '2026-12-09T18:00:00.000Z',
    durationSeconds: 2400,
    mediaType: 'video',
    part: 1,
    groupName: 'Taleen Ahmed'
  }
];
const merged = applyYoutubeUploadRequests(queued, selected);
assert.equal(merged.length, 2);
const adam = merged.find((r: any) => r.id === GRAIN_ID);
assert.ok(adam, 'requested recording added to the queue');
assert.equal(adam.explicitYoutubeRequest, true);
assert.equal(adam.explicitYoutubeOnly, true, 'added only by the request');
assert.equal(adam.groupName, 'Adam Ramy und Mohamed Osama');
assert.equal(adam.part, 1);
assert.equal(merged[0].id, GRAIN_ID, 'oldest first');

const mergedExisting = applyYoutubeUploadRequests(
  [{ ...queued[0], id: GRAIN_ID, title: payload.title, startDatetime: payload.startDatetime }],
  selected
);
assert.equal(mergedExisting.length, 1, 'already queued -> no duplicate');
assert.equal(mergedExisting[0].explicitYoutubeRequest, true);
assert.notEqual(mergedExisting[0].explicitYoutubeOnly, true);

// --- runner: completion marking (done vs keep pending) ---
const completion = youtubeRequestCompletion(
  {
    [GRAIN_ID]: 'complete',
    'a-1': 'already-complete',
    'a-2': 'removed',
    'a-3': 'deferred',
    'a-4': 'failed'
  },
  [GRAIN_ID, 'a-1', 'a-2', 'a-3', 'a-4', 'a-5']
);
assert.deepEqual(completion.done.sort(), [GRAIN_ID, 'a-1', 'a-2'].sort());
assert.deepEqual(
  completion.keepPending.sort(),
  ['a-3', 'a-4', 'a-5'].sort(),
  'deferred/failed/unseen requests stay pending for the next run'
);

// --- UI + rules wiring pins ---
const viewSrc = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/GrainRecordingsLibraryView.tsx'),
  'utf8'
);
assert.ok(viewSrc.includes('requestYoutubeUpload'), 'button writes the queue request');
assert.ok(viewSrc.includes('onRequestYoutubeUpload'), 'chips receive the request handler');
assert.ok(
  /min-h-\[44px\] min-w-\[44px\]/.test(viewSrc),
  'icon-only 44px touch target'
);

const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
const reqBlock = rules.slice(rules.indexOf('match /mirror_upload_requests/{grainId}'));
assert.ok(reqBlock.length > 0, 'rules cover mirror_upload_requests');
assert.ok(reqBlock.includes("incoming().provider == 'youtube'"), 'client may only request youtube');
assert.ok(reqBlock.includes("incoming().status == 'pending'"), 'client may only create pending requests');
assert.ok(
  reqBlock.includes('existing().ownerUid == request.auth.uid'),
  'owner-only read/update'
);

const runnerSrc = fs.readFileSync(
  path.resolve(process.cwd(), 'scripts/grain-youtube-mirror.mjs'),
  'utf8'
);
assert.ok(runnerSrc.includes('listPendingYoutubeUploadRequests'), 'runner reads the queue');
assert.ok(runnerSrc.includes('markYoutubeUploadRequestDone'), 'runner marks requests done');

console.log('✅ ALL YOUTUBE UPLOAD BUTTON TESTS PASSED');
