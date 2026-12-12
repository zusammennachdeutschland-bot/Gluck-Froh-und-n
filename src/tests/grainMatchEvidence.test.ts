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
  isPlaceholderGrainRecordingUrl,
  resolveExtractedRecordingEvidence,
  applyExtractedLessonContentToLesson,
  saveTeacherEditedGrainLessonContent,
  sanitizeGrainLessonMetadata,
  syncGrainRecordingsIncrementally,
  saveGrainPersonalToken,
  disconnectGrainAccount,
  __setGrainServiceTestAdapter
} from '../services/grainService';
import type { Lesson, GrainExtractedLessonContent } from '../types';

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

  // 2. GrainTitlePicker (2026-12-11 rebuild): the title-pick path is gone
  //    entirely — the picker never writes grainMeta or a lesson title from
  //    Grain any more, so there is no meta at all to mis-mark as confirmed
  //    or unconfirmed, and no fabricated start time anywhere.
  const pickerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/GrainTitlePicker.tsx'),
    'utf8'
  );
  assert.ok(
    !pickerSrc.includes("'https://grain.com'"),
    "GrainTitlePicker must not contain a 'https://grain.com' fallback URL anywhere"
  );
  assert.ok(
    !pickerSrc.includes('startTimestamp: new Date().toISOString()'),
    'GrainTitlePicker must never fabricate a recording start time'
  );
  assert.ok(
    !pickerSrc.includes('approvedSummary: opt'),
    'GrainTitlePicker never writes an approved summary from a title pick'
  );
  assert.ok(
    pickerSrc.includes('onApplyLectureTitle'),
    'GrainTitlePicker only applies a chosen German title into the report field, on tap'
  );

  // 3. GrainLessonMatcherPanel (2026-12-11 rebuild): the summary/homework
  //    approve paths into the lesson report are gone — the panel never
  //    writes an approved summary or a recording URL from a draft approval
  //    any more, so the no-evidence fabrication risk in that path is gone
  //    with it. It still validates recording links where it stores them.
  const panelSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/GrainLessonMatcherPanel.tsx'),
    'utf8'
  );
  assert.ok(
    !panelSrc.includes("|| 'https://grain.com'"),
    "GrainLessonMatcherPanel must not fall back to 'https://grain.com' for recordingUrl"
  );
  assert.ok(
    !panelSrc.includes('onApplyApprovedEducationalSummary'),
    'GrainLessonMatcherPanel no longer approves summaries into the report'
  );
  assert.ok(
    !panelSrc.includes('onApplyApprovedHomework'),
    'GrainLessonMatcherPanel no longer approves homework into the report'
  );
  assert.ok(
    panelSrc.includes('isGrainRecordingUrl(lessonZoomMeetingLink)'),
    'GrainLessonMatcherPanel must validate the meeting link before displaying it as a Zoom link (P2-16 guard)'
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

  // 7. P2-15: placeholder Grain URLs must never be stamped 'confirmed'.
  //    The extraction fallback meta (applyExtractedLessonContentToLesson,
  //    all three branches + the teacher-edit path) used to stamp
  //    'https://grain.com/app/recordings/unlinked' ('/manual') with
  //    matchingStatus 'confirmed' whenever the lesson had no grainMeta.
  assert.equal(
    isPlaceholderGrainRecordingUrl('https://grain.com/app/recordings/unlinked'),
    true,
    'the /unlinked placeholder must be detected as a placeholder'
  );
  assert.equal(
    isPlaceholderGrainRecordingUrl('https://grain.com/app/recordings/manual'),
    true,
    'the /manual placeholder must be detected as a placeholder'
  );
  assert.equal(
    isPlaceholderGrainRecordingUrl('https://grain.com'),
    true,
    'the bare Grain homepage must be detected as a placeholder'
  );
  assert.equal(
    isPlaceholderGrainRecordingUrl('https://grain.com/share/recording/rec_abc123'),
    false,
    'a real Grain recording page URL must NOT be detected as a placeholder'
  );
  assert.equal(
    isPlaceholderGrainRecordingUrl('https://zoom.us/j/81122334455'),
    false,
    'a Zoom URL must NOT be detected as a placeholder'
  );
  assert.deepEqual(
    resolveExtractedRecordingEvidence(
      { recordingLink: 'https://grain.com/app/recordings/unlinked' } as unknown as Lesson,
      []
    ),
    { realRecordingUrl: '', hasRealRecording: false },
    'a stored placeholder link is not recording evidence'
  );

  const p215Lesson = {
    id: 'lesson_p215',
    title: 'P2-15 Test Lesson',
    type: 'online',
    groupId: 'group_p215',
    date: '2026-12-01',
    time: '16:00'
  } as unknown as Lesson;
  const p215Unavailable: GrainExtractedLessonContent = {
    themaDerStunde: '',
    behandelteInhalte: [],
    neueWoerterUndRedemittel: [],
    grammatik: [],
    beispiele: [],
    uebungenUndAktivitaeten: [],
    offenePunkte: [],
    formattedLessonSummaryDe: '',
    sourceRecordingIds: [],
    sourceContentFingerprint: 'fp_p215_unavailable',
    extractedAt: new Date().toISOString(),
    origin: 'grain_transcript_and_notes',
    transcriptStatus: 'transcript_unavailable',
    partCount: 1,
    teacherEdited: false
  };
  // 7a. No evidence at all (no source id, no recording link): the fallback
  //     meta must stay unconfirmed with an empty URL — never the placeholder.
  const noEvidence = applyExtractedLessonContentToLesson(p215Lesson, p215Unavailable);
  assert.equal(noEvidence.updated, true);
  assert.equal(noEvidence.lessonPatch.grainMeta?.matchingStatus, 'unconfirmed');
  assert.equal(noEvidence.lessonPatch.grainMeta?.recordingUrl, '');
  assert.equal(noEvidence.lessonPatch.grainMeta?.recordingId, 'unlinked');
  // 7b. A real source recording id is evidence even with no stored link:
  //     confirmed — but the URL stays empty (never fabricated from the id).
  const withSourceId: GrainExtractedLessonContent = { ...p215Unavailable, sourceRecordingIds: ['rec_abc123'] };
  const withId = applyExtractedLessonContentToLesson(p215Lesson, withSourceId);
  assert.equal(withId.lessonPatch.grainMeta?.matchingStatus, 'confirmed');
  assert.equal(withId.lessonPatch.grainMeta?.recordingUrl, '');
  assert.equal(withId.lessonPatch.grainMeta?.recordingId, 'rec_abc123');
  // 7c. A real stored recording link is evidence: confirmed with that URL.
  const withLinkLesson = { ...p215Lesson, recordingLink: 'https://grain.com/share/recording/rec_abc123' } as unknown as Lesson;
  const withLink = applyExtractedLessonContentToLesson(withLinkLesson, p215Unavailable);
  assert.equal(withLink.lessonPatch.grainMeta?.matchingStatus, 'confirmed');
  assert.equal(withLink.lessonPatch.grainMeta?.recordingUrl, 'https://grain.com/share/recording/rec_abc123');
  // 7d. A stored PLACEHOLDER as recordingLink is not evidence: unconfirmed + empty.
  const placeholderLesson = { ...p215Lesson, recordingLink: 'https://grain.com/app/recordings/unlinked' } as unknown as Lesson;
  const placeholderCase = applyExtractedLessonContentToLesson(placeholderLesson, p215Unavailable);
  assert.equal(placeholderCase.lessonPatch.grainMeta?.matchingStatus, 'unconfirmed');
  assert.equal(placeholderCase.lessonPatch.grainMeta?.recordingUrl, '');
  // 7e. Complete extraction, teacher hand-wrote whatWasTaught (site 2,
  //     preserved branch), no evidence: unconfirmed + empty.
  const completeExt: GrainExtractedLessonContent = {
    ...p215Unavailable,
    themaDerStunde: 'Perfekt',
    formattedLessonSummaryDe: 'Heute haben wir das Perfekt gelernt.',
    transcriptStatus: 'complete',
    sourceContentFingerprint: 'fp_p215_complete'
  };
  const handWrittenLesson = { ...p215Lesson, whatWasTaught: 'شرح المعلم بنفسه' } as unknown as Lesson;
  const preserved = applyExtractedLessonContentToLesson(handWrittenLesson, completeExt);
  assert.equal(preserved.lessonPatch.grainMeta?.matchingStatus, 'unconfirmed');
  assert.equal(preserved.lessonPatch.grainMeta?.recordingUrl, '');
  assert.equal(preserved.preservedTeacherEdits, true);
  // 7f. Teacher-edit path (site 4) with no evidence: unconfirmed + empty.
  const teacherEditPatch = saveTeacherEditedGrainLessonContent(p215Lesson, { themaDerStunde: 'Perfekt — ملاحظات المعلم' });
  assert.equal(teacherEditPatch.grainMeta?.matchingStatus, 'unconfirmed');
  assert.equal(teacherEditPatch.grainMeta?.recordingUrl, '');

  // 7g. The sanitizer must keep a meta with a real recording id even when
  //     the URL is empty (P2-15: no placeholder fabrication any more) —
  //     its extracted content must still sync — while still dropping
  //     no-evidence metas and stripping stale placeholder URLs.
  const realIdNoUrl = sanitizeGrainLessonMetadata({
    recordingId: 'rec_p1_m',
    recordingUrl: '',
    matchingStatus: 'confirmed',
    extractedLessonContent: { themaDerStunde: 'Akkusativ' }
  });
  assert.ok(realIdNoUrl, 'a meta with a real recording id must survive even with an empty URL');
  assert.equal(realIdNoUrl?.recordingUrl, '');
  assert.equal(realIdNoUrl?.matchingStatus, 'confirmed');
  assert.equal(realIdNoUrl?.extractedLessonContent?.themaDerStunde, 'Akkusativ');
  const stalePlaceholder = sanitizeGrainLessonMetadata({
    recordingId: 'unlinked',
    recordingUrl: 'https://grain.com/app/recordings/unlinked',
    matchingStatus: 'confirmed'
  });
  assert.equal(stalePlaceholder, undefined, 'a stale placeholder meta (no real id, placeholder URL) must be dropped');
  const stalePlaceholderRealId = sanitizeGrainLessonMetadata({
    recordingId: 'rec_real',
    recordingUrl: 'https://grain.com/app/recordings/unlinked',
    matchingStatus: 'confirmed'
  });
  assert.ok(stalePlaceholderRealId, 'a meta with a real id survives even if its stored URL was a placeholder');
  assert.equal(stalePlaceholderRealId?.recordingUrl, '', 'the placeholder URL must be stripped, never persisted');

  // 7h. P1-3 (review round 3): a teacher-edited meta with NO recording
  //     evidence must SURVIVE sanitization. The manual-edit path builds
  //     fallback meta with recordingId 'teacher_edited' + empty URL, which
  //     matches the no-evidence deletion rule exactly — before this fix the
  //     structured edit (topic/words/grammar/exercises) was wiped at the
  //     first sync/backup, leaving only the plain report text.
  const teacherEditNoEvidence = saveTeacherEditedGrainLessonContent(p215Lesson, {
    themaDerStunde: 'Perfekt — ملاحظات المعلم',
    behandelteInhalte: ['Perfekt mit haben/sein'],
    grammatik: [{ topic: 'Partizip II', explanationDe: 'Partizip II' }]
  });
  assert.equal(teacherEditNoEvidence.grainMeta?.recordingId, 'teacher_edited');
  assert.equal(teacherEditNoEvidence.grainMeta?.recordingUrl, '');
  assert.equal(teacherEditNoEvidence.grainMeta?.extractedLessonContent?.teacherEdited, true);
  const sanitizedTeacherEdit = sanitizeGrainLessonMetadata(teacherEditNoEvidence.grainMeta);
  assert.ok(sanitizedTeacherEdit, 'P1-3: a teacher-edited meta with no recording evidence must survive sanitization');
  assert.equal(sanitizedTeacherEdit?.recordingUrl, '', 'P1-3: the kept meta must carry an empty URL, never a fabricated one');
  assert.equal(
    sanitizedTeacherEdit?.matchingStatus,
    'unconfirmed',
    'P1-3: a teacher-edited meta with no evidence must stay unconfirmed, never confirmed'
  );
  assert.equal(sanitizedTeacherEdit?.extractedLessonContent?.themaDerStunde, 'Perfekt — ملاحظات المعلم');
  assert.deepEqual(sanitizedTeacherEdit?.extractedLessonContent?.behandelteInhalte, ['Perfekt mit haben/sein']);
  assert.equal(sanitizedTeacherEdit?.extractedLessonContent?.grammatik?.[0]?.topic, 'Partizip II');
  assert.equal(
    sanitizedTeacherEdit?.extractedLessonContent?.teacherEdited,
    true,
    'P1-3: the teacherEdited flag must survive so repeated sanitizations keep protecting the edit'
  );
  assert.equal(sanitizedTeacherEdit?.extractedLessonContent?.origin, 'teacher_edited');
  // Idempotence: a second sanitization must keep it too.
  const sanitizedTwice = sanitizeGrainLessonMetadata(sanitizedTeacherEdit);
  assert.ok(sanitizedTwice, 'P1-3: the teacher-edited meta must survive a second sanitization as well');
  assert.equal(sanitizedTwice?.extractedLessonContent?.themaDerStunde, 'Perfekt — ملاحظات المعلم');
  // Negative control: the same fallback shape WITHOUT a teacher edit is
  // still dropped (section 5 pin — the no-evidence rule still works).
  const noEditNoEvidence = sanitizeGrainLessonMetadata({
    recordingId: 'teacher_edited',
    recordingTitle: 'P2-15 Test Lesson',
    startTimestamp: new Date().toISOString(),
    durationMinutes: 60,
    recordingUrl: '',
    source: 'zoom',
    matchingStatus: 'unconfirmed',
    confirmedLessonId: 'lesson_p215',
    lastSyncedAt: new Date().toISOString()
  });
  assert.equal(noEditNoEvidence, undefined, 'P1-3: a no-evidence meta WITHOUT a teacher edit must still be dropped');
  // Bare-homepage URL on a teacher-edited meta: the edit survives, the
  // bare URL is stripped to empty (never persisted as a recording URL).
  const bareUrlTeacherEdit = sanitizeGrainLessonMetadata({
    ...(teacherEditNoEvidence.grainMeta as object),
    recordingUrl: 'https://grain.com'
  });
  assert.ok(bareUrlTeacherEdit, 'P1-3: a teacher-edited meta with a bare homepage URL must survive sanitization');
  assert.equal(bareUrlTeacherEdit?.recordingUrl, '', 'P1-3: the bare homepage URL must be stripped, never persisted');
  assert.equal(bareUrlTeacherEdit?.extractedLessonContent?.themaDerStunde, 'Perfekt — ملاحظات المعلم');

  // 8. P2-16: a stored Grain URL must never be loaded as the Zoom link.
  //    (The repo has no component renderer, so the modal/panel wiring is
  //    pinned by source — same pattern as sections 2–3 above.)
  // Since the Grain split (2026-12-11), the implementation lives in
  // src/services/grain/*.ts with grainService.ts as a facade; check the
  // split code as one combined source.
  const grainSrc = ['src/services/grainService.ts', 'src/services/grain/types.ts', 'src/services/grain/storage.ts', 'src/services/grain/api.ts', 'src/services/grain/library.ts', 'src/services/grain/matching.ts', 'src/services/grain/aiNotes.ts'].map((f) => fs.readFileSync(path.resolve(process.cwd(), f), 'utf8')).join('\n');
  assert.ok(
    !grainSrc.includes("|| 'https://grain.com/app/recordings/unlinked'"),
    'grainService must not fall back to the /unlinked placeholder URL anywhere'
  );
  assert.ok(
    !grainSrc.includes("|| 'https://grain.com/app/recordings/manual'"),
    'grainService must not fall back to the /manual placeholder URL anywhere'
  );
  assert.ok(
    grainSrc.includes('resolveExtractedRecordingEvidence'),
    'grainService must route the extraction fallback meta through the evidence check'
  );
  const modalSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/LessonControlModal.tsx'), 'utf8');
  assert.ok(
    modalSrc.includes('sanitizeStoredZoomMeetingLink('),
    'LessonControlModal must sanitize the stored Zoom link on load'
  );
  assert.ok(
    modalSrc.includes('setLessonZoomMeetingLink(sanitizedStoredLinks.zoomLink)'),
    'LessonControlModal must load the Zoom-link state only from the sanitized value'
  );
  assert.ok(
    modalSrc.includes('setLessonRecordingLink(sanitizedStoredLinks.recordingLink)'),
    'LessonControlModal must route a legacy Grain URL into the recording-link field, never the Zoom field'
  );
  const panelSrc2 = fs.readFileSync(path.resolve(process.cwd(), 'src/components/GrainLessonMatcherPanel.tsx'), 'utf8');
  assert.ok(
    panelSrc2.includes('zoomLinkIsGrainUrl'),
    'GrainLessonMatcherPanel must guard the Zoom row against Grain URLs'
  );
  assert.ok(
    panelSrc2.includes('هذا رابط تسجيل Grain وليس رابط اجتماع Zoom'),
    'GrainLessonMatcherPanel must show the Grain-URL warning instead of the Zoom link row'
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
