/**
 * X-P2-3 (sync level) + X-P2-4 — Grain match-evidence tests.
 *
 * X-P2-3: a recording that arrives from Grain with NO duration fields must
 * never be given an invented duration (the old code assumed 3600s = 60m).
 * The matcher-level half of this lives in grainIntegration.test.ts (Cases
 * C2/C3 — zero duration points); this file covers the sync half: a synced
 * duration-less recording must carry durationSeconds/durationMinutes 0.
 *
 * X-P2-4: a bare `https://grain.com` link must NEVER be stored as a lesson's
 * recordingUrl and must NEVER count as a confirmed match. When there is no
 * real recording evidence, the match stays unconfirmed and recordingUrl
 * stays empty.
 *
 * This repo has no component renderer (tests run as plain `tsx` scripts),
 * so the picker/panel behaviour is asserted the same way the existing
 * grainIntegration suite asserts component behaviour: by reading the
 * component source for the forbidden fallback — plus behavioural checks of
 * the guards that back it up (`isGrainRecordingUrl` rejection of the bare
 * URL, and the `sanitizeGrainLessonMetadata` round-trip preserving
 * 'unconfirmed' instead of silently upgrading it to 'confirmed').
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isGrainRecordingUrl,
  sanitizeGrainLessonMetadata,
  syncGrainRecordingsIncrementally,
  saveGrainPersonalToken,
  disconnectGrainAccount,
  __setGrainServiceTestAdapter
} from '../services/grainService';

async function runGrainMatchEvidenceTests(): Promise<void> {
  console.log('=== X-P2-4: Grain Match Evidence Tests ===');

  // 1. The bare-URL rejection itself is intact (grainService.ts:1781 area):
  //    'https://grain.com' has no recording path, so it is not a valid
  //    Grain recording URL and must never be treated as one for parents.
  assert.equal(
    isGrainRecordingUrl('https://grain.com'),
    false,
    'bare https://grain.com must be rejected as a recording URL'
  );
  assert.equal(
    isGrainRecordingUrl('https://grain.com/'),
    false,
    'bare https://grain.com/ must be rejected as a recording URL'
  );
  assert.equal(
    isGrainRecordingUrl('https://grain.com/share/recording/rec_abc123'),
    true,
    'a real Grain recording page URL must still be accepted'
  );

  // 2. GrainTitlePicker: picking a title with undefined grainMeta must never
  //    store 'https://grain.com' as recordingUrl — the fallback meta must
  //    leave the URL empty and the match unconfirmed.
  const pickerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/GrainTitlePicker.tsx'),
    'utf8'
  );
  assert.ok(
    !pickerSrc.includes("'https://grain.com'"),
    "GrainTitlePicker must not contain a 'https://grain.com' fallback URL anywhere"
  );
  assert.ok(
    pickerSrc.includes("matchingStatus: 'unconfirmed'"),
    'GrainTitlePicker fallback meta must mark the match unconfirmed when there is no recording evidence'
  );

  // 3. GrainLessonMatcherPanel: approving a summary with no real recording
  //    link must never store 'https://grain.com' either — only a validated
  //    Grain recording URL may be stored, and only then as confirmed.
  const panelSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/GrainLessonMatcherPanel.tsx'),
    'utf8'
  );
  assert.ok(
    !panelSrc.includes("|| 'https://grain.com'"),
    "GrainLessonMatcherPanel must not fall back to 'https://grain.com' for recordingUrl"
  );
  assert.ok(
    panelSrc.includes("matchingStatus: realRecordingUrl ? 'confirmed' : 'unconfirmed'"),
    'GrainLessonMatcherPanel must confirm only when a real recording URL exists'
  );
  assert.ok(
    panelSrc.includes('isGrainRecordingUrl(lessonRecordingLink)'),
    'GrainLessonMatcherPanel must validate the recording link before storing it'
  );

  // 4. Sanitizer round-trip: an unconfirmed meta with a real recording URL
  //    must keep 'unconfirmed' (never be silently upgraded to 'confirmed'
  //    on persist / sync / backup).
  const unconfirmedMeta = sanitizeGrainLessonMetadata({
    recordingId: 'rec_abc123',
    recordingTitle: 'Klasse 4 Gruppe A',
    startTimestamp: '2026-11-18T16:00:00.000Z',
    durationMinutes: 60,
    recordingUrl: 'https://grain.com/share/recording/rec_abc123',
    source: 'zoom',
    matchingStatus: 'unconfirmed',
    confirmedLessonId: 'lesson_exact_1',
    lastSyncedAt: new Date().toISOString()
  });
  assert.ok(unconfirmedMeta, 'sanitizer must keep a meta with real recording evidence');
  assert.equal(
    unconfirmedMeta?.matchingStatus,
    'unconfirmed',
    "sanitizer must preserve 'unconfirmed' instead of upgrading it to 'confirmed'"
  );

  // 5. Sanitizer round-trip: a meta with NO recording URL (the X-P2-4
  //    no-evidence case) must be dropped entirely, never persisted with a
  //    fabricated URL.
  const noEvidenceMeta = sanitizeGrainLessonMetadata({
    recordingId: '',
    recordingTitle: 'Grain Recording',
    startTimestamp: new Date().toISOString(),
    durationMinutes: 60,
    recordingUrl: '',
    source: 'zoom',
    matchingStatus: 'unconfirmed',
    confirmedLessonId: 'lesson_exact_1',
    lastSyncedAt: new Date().toISOString()
  });
  assert.equal(
    noEvidenceMeta,
    undefined,
    'a meta with no recording URL must be dropped, never persisted'
  );

  // 5b. Sanitizer round-trip: a meta whose recordingUrl IS the bare
  // 'https://grain.com' homepage must be dropped too — a bare URL is never
  // a recording and must never be stored (persist-boundary guard for
  // X-P2-4, covering stale data stamped before the picker/panel fixes).
  const bareUrlMeta = sanitizeGrainLessonMetadata({
    recordingId: 'rec_abc123',
    recordingTitle: 'Klasse 4 Gruppe A',
    startTimestamp: '2026-11-18T16:00:00.000Z',
    durationMinutes: 60,
    recordingUrl: 'https://grain.com',
    source: 'zoom',
    matchingStatus: 'confirmed',
    confirmedLessonId: 'lesson_exact_1',
    lastSyncedAt: new Date().toISOString()
  });
  assert.equal(
    bareUrlMeta,
    undefined,
    "a meta with bare 'https://grain.com' as recordingUrl must be dropped, never persisted"
  );

  // 6. X-P2-3 (sync level): a recording fetched from Grain with NO duration
  //    fields at all must sync with durationSeconds/durationMinutes 0 —
  //    never the old invented 3600s / 60m.
  const fakePat = 'grain_pat_SecretTokenValue1234567890ABCDEF';
  let storedEncryptedSecret: string | null = null;
  __setGrainServiceTestAdapter({
    runtime: 'electron',
    secureStorageAvailable: true,
    getStatus: async () => ({
      supported: true,
      secureStorageAvailable: true,
      hasToken: Boolean(storedEncryptedSecret),
      maskedToken: storedEncryptedSecret ? 'grain_pat_••••••••CDEF' : null
    }),
    saveToken: async (token) => {
      storedEncryptedSecret = `ENC(${token})`;
      return {
        saved: true,
        hasToken: true,
        maskedToken: 'grain_pat_••••••••CDEF',
        secureStorageAvailable: true
      };
    },
    disconnect: async () => {
      storedEncryptedSecret = null;
      return { disconnected: true, hasToken: false };
    },
    executeOperation: async ({ operation }) => {
      if (!storedEncryptedSecret) {
        return { httpStatus: 401, bodyText: JSON.stringify({ error: 'Not connected' }) };
      }
      if (operation === 'token_info') {
        return {
          httpStatus: 200,
          bodyText: JSON.stringify({ valid: true, scope: 'personal', user_id: 'usr_grain_1' })
        };
      }
      if (operation === 'list_recordings') {
        return {
          httpStatus: 200,
          bodyText: JSON.stringify({
            recordings: [
              {
                id: 'rec_nodur_sync',
                title: 'Unrelated Staff Meeting',
                start_datetime: '2026-10-05T09:00:00.000Z',
                // NOTE: deliberately NO duration_ms / duration_seconds /
                // duration field — Grain did not report one.
                public_url: 'https://grain.com/share/recording/rec_nodur_sync',
                participants: []
              }
            ]
          })
        };
      }
      return { httpStatus: 404, bodyText: JSON.stringify({ error: 'Not found' }) };
    }
  });
  const saveRes = await saveGrainPersonalToken(fakePat);
  assert.equal(saveRes.success, true);
  const syncRes = await syncGrainRecordingsIncrementally({
    lessons: [],
    groups: [],
    students: []
  });
  assert.equal(syncRes.success, true, 'sync of a duration-less recording must succeed');
  assert.equal(syncRes.recordings.length, 1);
  const syncedNoDur = syncRes.recordings[0];
  assert.equal(syncedNoDur.id, 'rec_nodur_sync');
  assert.equal(
    syncedNoDur.durationSeconds,
    0,
    'synced recording without duration fields must carry durationSeconds 0, never an invented 3600'
  );
  assert.equal(
    syncedNoDur.durationMinutes,
    0,
    'synced recording without duration fields must carry durationMinutes 0, never an invented 60'
  );
  assert.ok(
    !(syncedNoDur.matchReasons || []).some((r) => r.toLowerCase().includes('duration')),
    'synced duration-less recording must not gain any duration match reason'
  );

  // Clean up ephemeral tests
  await disconnectGrainAccount();
  __setGrainServiceTestAdapter(null);

  console.log('=== All X-P2-4 Grain Match Evidence Tests Passed Successfully! ===');
}

runGrainMatchEvidenceTests().catch((err) => {
  console.error('Grain Match Evidence Test Failed:', err);
  process.exit(1);
});
