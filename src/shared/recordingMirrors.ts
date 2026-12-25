/**
 * Client wrapper around ./recordingMirrorCore (split 2026-12-06).
 *
 * Re-exports every pure helper from the browser-free core and adds the
 * browser default Firestore reader, so all existing client callers keep
 * importing from here with unchanged signatures. The server MUST import
 * the core directly (src/api/expressApp.ts) — importing this wrapper
 * would pull the browser firebaseCloudSync into the Vercel serverless
 * NodeNext compile (TS2835 + the bundle-isolation guard in
 * vercelServerlessApiSmoke.test.ts).
 */
import {
  hasAnyRecordingMirror as hasAnyRecordingMirrorCore,
  loadRecordingMirrors as loadRecordingMirrorsCore,
  loadRecordingMirrorsDetailed as loadRecordingMirrorsDetailedCore,
  loadRecordingMirrorsForLessons as loadRecordingMirrorsForLessonsCore
} from './recordingMirrorCore.js';
import type {
  LessonRecordingLinkSource,
  MirrorDocReader,
  RecordingMirror
} from './recordingMirrorCore.js';

export {
  buildDailymotionEmbedUrl,
  buildYoutubeEmbedUrl,
  collectLessonGrainRecordingIds,
  getCompleteProviderUrls,
  getLessonSnapshotRecordingGrainId,
  getProviderMirror,
  getRecordingDailymotionStatus,
  getRecordingProviderStatus,
  getRecordingTelegramStatus,
  getRecordingYoutubeStatus,
  hasAnyCompleteMirror,
  isCompleteProviderMirror,
  isCompleteRecordingMirror,
  isDailymotionVideoUrl,
  isGrainHostUrl,
  isRecordingHostUrl,
  isStandardizedMirrorTitle,
  isTelegramMessageLink,
  isYouTubeWatchUrl,
  parseRecordingMirrorDoc,
  resolveMirrorPrimaryProvider,
  resolveRecordingUrlWithMirror,
  isZoomJoinUrl,
  resolveYoutubePlaylistUrl,
  formatReportChannelLinks
} from './recordingMirrorCore.js';

export type {
  LessonRecordingLinkSource,
  MirrorDocReader,
  ProviderMirror,
  RecordingMirror,
  RecordingMirrorsDetailed,
  TelegramMirrorStatus
} from './recordingMirrorCore.js';

/** Default reader: one-shot getDoc per id (no listener, no query). */
async function readMirrorDocFromFirestore(grainRecordingId: string): Promise<unknown | null> {
  const [{ doc, getDoc }, { db }] = await Promise.all([
    import('firebase/firestore'),
    import('./firebaseCloudSync')
  ]);
  const snap = await getDoc(doc(db, 'recording_mirrors', grainRecordingId));
  return snap.exists() ? snap.data() : null;
}

/**
 * One-shot mirror lookup for a list of Grain recording ids. Same
 * contract as the core version, with the browser Firestore reader as
 * the default — client callers (recordings library, parent report,
 * snapshot publisher) call it with one argument.
 */
export async function loadRecordingMirrors(
  grainRecordingIds: readonly string[],
  readDoc: MirrorDocReader = readMirrorDocFromFirestore
): Promise<Map<string, RecordingMirror>> {
  return loadRecordingMirrorsCore(grainRecordingIds, readDoc);
}

/** Detailed variant (Cue5): failed reads are reported separately
 * from known misses so pass caches never cache a failure as null. */
export async function loadRecordingMirrorsDetailed(
  grainRecordingIds: readonly string[],
  readDoc: MirrorDocReader = readMirrorDocFromFirestore
) {
  return loadRecordingMirrorsDetailedCore(grainRecordingIds, readDoc);
}

/**
 * Mirror lookup for whole lessons — see core. Browser reader by default.
 */
export async function loadRecordingMirrorsForLessons(
  lessons: readonly (LessonRecordingLinkSource | null | undefined)[],
  maxReads = 60,
  readDoc: MirrorDocReader = readMirrorDocFromFirestore
): Promise<Map<string, RecordingMirror>> {
  return loadRecordingMirrorsForLessonsCore(lessons, maxReads, readDoc);
}

/**
 * True when at least one of the ids already has a complete mirror on
 * ANY provider — see core. Browser reader by default.
 */
export async function hasAnyRecordingMirror(
  grainRecordingIds: readonly string[],
  readDoc: MirrorDocReader = readMirrorDocFromFirestore
): Promise<boolean> {
  return hasAnyRecordingMirrorCore(grainRecordingIds, readDoc);
}
