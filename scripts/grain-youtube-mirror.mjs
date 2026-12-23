/**
 * Grain → YouTube recording mirror + provider DISPATCHER (standalone runner script).
 *
 * Runs on a GitHub Actions runner (Node 20+, ESM). It is NOT part of the app
 * bundle: do NOT add its deps (`googleapis`, `firebase-admin`) to the app's
 * package.json — the workflow installs them with `npm install --no-save`.
 *
 * Flow: list new Grain recordings → download the mp4 → upload to the
 * provider selected in Firestore `mirror_settings/provider` ('youtube' |
 * 'dailymotion' | 'both'; default 'dailymotion' when DM env is present,
 * else 'youtube') → wait until processed → add to the group's playlist →
 * write `recording_mirrors/{grainRecordingId}` in Firestore (nested doc
 * v2: providers.youtube / providers.dailymotion, plus the legacy flat
 * YouTube fields for existing readers). Explicit teacher requests
 * (mirror_upload_requests/{grainId}, written by the recordings-library
 * upload button) force provider=youtube for those recordings only and
 * are marked done once their mirror is complete.
 *
 * YouTube flow: upload as Unlisted (Made for Kids). Dailymotion flow
 * (scripts/dailymotionMirror.mjs): upload as private + Made for Kids;
 * the private k-id is the Unlisted equivalent. Shared Grain/Firestore
 * helpers live in scripts/grainMirrorCommon.mjs.
 *
 * PRIVACY: logs NEVER contain YouTube video ids/playlist ids/URLs or any
 * secret. Only Grain recording ids, titles, sizes and statuses are logged.
 * (GitHub Actions logs for a public repo are public.)
 *
 * PART RULE (see plan §11): Zoom free cuts each 60-min lesson at 40 min, so
 * a lesson has TWO Grain recordings. Each part becomes its OWN Unlisted
 * video — parts are NEVER merged into one video. Part detection:
 *   1. Same-day, same-title siblings: earlier start = part 1, later = part 2.
 *   2. Fallback (no siblings): the app's rule — a recording starting
 *      >25 min after the scheduled time in its title is part 2, else
 *      part 1 (see detectPart in grainMirrorCommon.mjs). A lone short
 *      recording is part 1: it is the only recording of its lesson.
 * Proven case: Judy Mahmoud part 1 = 40:02 (2,402 s) → part 1 under both
 * rules (see src/tests/grainYoutubeMirror.test.ts).
 *
 * UPLOAD-CAP QUEUING (confirmed 2026-12-05, error "Tägliches Upload-Limit
 * erreicht"): YouTube enforces a CHANNEL-level daily cap on the NUMBER of
 * videos/day, separate from the API quota (100 videos.insert/day). The cap
 * is unpublished and varies by channel standing/tier (reported ~10–15/day
 * non-advanced, ~50–100 advanced). Friday AND Saturday are both full lesson
 * days (~20 videos each), so a deferred Friday upload CANNOT spill into
 * Saturday — the queue drains over the following lighter days (Sun–Thu).
 * Design:
 *   - Uploads run OLDEST recording first, so the earliest lessons go first.
 *   - YT_DAILY_UPLOAD_BUDGET (default 10/run-day) caps uploads per day.
 *     Default assumes the cap could be as low as ~10–15/day; raise it only
 *     after the channel tier is confirmed in YouTube Studio. The budget is
 *     enforced ACROSS runs via Firestore `mirror_state/daily_uploads`
 *     (PT calendar day — quota resets midnight PT), because the runner polls
 *     frequently and a per-run budget alone would not protect a daily cap.
 *   - On uploadLimitExceeded (HTTP 400) or quotaExceeded (HTTP 403) the run
 *     STOPS the upload loop immediately and exits 0 — deferral is not a
 *     failure. Unmirrored recordings are picked up by later runs (state-
 *     based retry); Grain keeps recordings 30 days, so a multi-day drain
 *     (Fri+Sat ≈ 40 videos at ~10/day ≈ 4 days) loses nothing.
 *     P6 (fifth-pass review 2026-12-07): the retry is the MIRROR-DOC
 *     SEED (selectSeededRecordings / maybeLoadSeededRecordings) — after
 *     the 48h Grain list, mirror docs lacking a complete provider entry
 *     whose startDatetime is within Grain's 30-day retention re-enter
 *     the queue (same seed Telegram has since N43). Without it a Friday
 *     recording whose upload failed left the 48h window on Sunday and
 *     was never retried. The seed runs at most once an hour
 *     (mirror_state/seed_state) so the 15-min cadence costs the same
 *     ~24k Firestore reads/day as Telegram's hourly 1000-doc seed.
 *   - START-DATE FLOOR (Abdo's rule, 2026-12-12): the automatic
 *     YouTube queue only uploads lessons dated on/after
 *     MIRROR_START_DATE (2026-12-11, Africa/Cairo lesson date;
 *     YT_MIRROR_START_DATE overrides). Older backlog is skipped
 *     every run — never uploaded, never marked, so moving the date
 *     re-admits it. Explicit per-recording upload requests and
 *     single-recording dispatch are exempt (deliberate teacher
 *     actions). Dailymotion is not floored.
 *   - Every run logs the queue depth (how many recordings are still waiting).
 *   - P9: a recording the teacher deleted from the Grain library carries
 *     `removed: true` on its mirror doc (set via POST
 *     /api/teacher/recordings/:grainId/retract). The flows NEVER upload
 *     it and instead DELETE the provider video (YouTube videos.delete /
 *     Dailymotion DELETE /v2/videos/{id} / Telegram message delete)
 *     and drop that provider's entry; the `removed` flag stays so the
 *     recording never re-queues.
 *
 * PLAYLISTS (Abdo's decision, final 2026-12-05: ONE playlist per GROUP):
 *   - Playlist name = the group name exactly as in the Grain title
 *     "{Weekday} - {HH:mm} - {GroupName}" (part after the second " - "),
 *     e.g. "Jungen 5C", "Freitag um 9"; 1:1 groups use the student name
 *     (e.g. "Judy Mahmoud"). One playlist per group, forever — never one
 *     per lesson or per day. Every recording of the group goes in (both
 *     parts of every lesson, accumulating over time).
 *   - Resolve by listing the channel's playlists and matching the exact
 *     title; create via playlists.insert only when missing.
 *   - Idempotent: playlistItems.list filtered by videoId first; skip when
 *     the video is already in the playlist. A re-run never duplicates.
 *   - YT_PLAYLIST_MODE exists but is finalized to "group". "student"/"both"
 *     fail loudly: the script has NO lesson/student data — it can only
 *     derive the group from the Grain title. Per-student playlists would
 *     need a student mapping from somewhere else (e.g. the app writing it
 *     into the mirror doc later); group names must never be invented into
 *     student names for group lessons.
 *   - SCOPE (verified 2026-12-05 from developers.google.com): playlistItems
 *     .insert and playlists.insert require the BROADER `youtube` scope
 *     (https://www.googleapis.com/auth/youtube) — `youtube.upload` alone
 *     is NOT enough. The one-time consent MUST request the `youtube`
 *     scope (it is a superset, so it also covers videos.insert). A refresh
 *     token minted with only `youtube.upload` will fail playlist calls.
 *   - QUOTA (YouTube Quota Calculator, verified 2026-12-05): playlistItems
 *     .insert = 50 units, playlists.insert = 50 units, playlistItems.list
 *     and playlists.list = 1 unit each — all from the general 10,000
 *     units/day pool (NOT the 100/day videos.insert bucket). Friday's
 *     ~20 videos ≈ 20 × 50 = 1,000 units/day for inserts — well within.
 *
 * MIRROR-DOC TIMING (deliberate deviation from plan §2 step 4, documented):
 * the mirror doc is written as status 'uploaded' IMMEDIATELY after a
 * successful videos.insert, and only upgraded to status 'complete' after
 * uploadStatus=processed is confirmed (and the video is playlisted).
 * Rationale: if the runner crashes or processing times out after the
 * upload, a later run must NOT re-upload the same video (that would burn
 * the daily cap and create a duplicate). Readers (portal/app) must only
 * ever use mirrors with status 'complete'.
 *
 * Env vars (names only — never log values):
 *   GRAIN_API_TOKEN, YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN,
 *   DM_CLIENT_ID, DM_CLIENT_SECRET, DM_PLAYER_ID (optional for uploads;
 *   required only for the portal embed URL),
 *   FIREBASE_SERVICE_ACCOUNT (full JSON string),
 *   FIREBASE_DATABASE_ID (optional; default = the non-default DB id below),
 *   YT_DAILY_UPLOAD_BUDGET (optional; default 10 uploads/day),
 *   YT_MIRROR_START_DATE (optional; default MIRROR_START_DATE 2026-12-11),
 *   YT_PLAYLIST_MODE (optional; default "group"; only "group" supported),
 *   YT_PROCESS_TIMEOUT_MINUTES (optional; default 30),
 *   DM_DAILY_VIDEO_BUDGET (optional; default 15 videos/Cairo day),
 *   DM_DAILY_SECONDS_BUDGET (optional; default 36000 = 10h/Cairo day),
 *   DM_PROCESS_TIMEOUT_MINUTES (optional; default 30).
 * Provider selection: Firestore mirror_settings/provider ('youtube' |
 * 'dailymotion' | 'both'); missing doc → 'dailymotion' when DM env is
 * present, else 'youtube'.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

// Shared Grain/Firestore helpers (moved here 2026-12-05 when the
// Dailymotion provider was added — re-exported below so existing test
// imports from this path keep working).
import {
  GRAIN_API_ORIGIN,
  DEFAULT_FIREBASE_DATABASE_ID,
  OWNER_UID,
  MIRRORS_COLLECTION,
  MIRROR_UPLOAD_REQUESTS_COLLECTION,
  DAILY_STATE_COLLECTION,
  DAILY_STATE_DOC,
  PART_1_MIN_SECONDS,
  PART_SUFFIX,
  partSuffix,
  GRAIN_API_TIMEOUT_MS,
  rolloverDailyBudget,
  LIST_WINDOW_HOURS,
  MIRROR_SEED_WINDOW_DAYS,
  MIRROR_SEED_LIMIT,
  MIRROR_SEED_INTERVAL_MS,
  DOWNLOAD_TIMEOUT_MS,
  sanitizeLogText,
  cairoDateString,
  ptDateString,
  normalizeRecording,
  sortOldestFirst,
  findSiblings,
  detectPart,
  parseGroupNameFromTitle,
  parseStandardizedMirrorTitle,
  isStandardizedMirrorTitle,
  partitionStandardizedMirrorQueue,
  buildPlaylistTitle,
  buildVideoTitle,
  buildVideoDescription,
  loadFirebaseAdmin,
  listGrainRecordings,
  fetchGrainRecordingDetails,
  downloadRecording,
  initFirestore,
  getMirror,
  writeMirror,
  deleteMirror,
  deleteYoutubeProviderEntry,
  isRemovedMirrorDoc,
  numShape,
  positivePartShape,
  durationShape,
  hasMirrorProviderArtifact,
  listRecentMirrorDocs,
  listPendingYoutubeUploadRequests,
  markYoutubeUploadRequestDone,
  readSeedState,
  writeSeedState,
  readDailyUploadState,
  incrementDailyUploadCount,
  stripMirrorTitleSuffix,
  isRecordingEnded,
  isFreshUploadingMarker,
  nextProcessingFailureState,
  isTerminalProcessingFailure,
  timestampToMs,
  parseRecordingStartMs,
  normalizeRecordingStartDatetime,
  SESSION_GRACE_MINUTES,
  MAX_PROCESSING_ATTEMPTS,
  MAX_UPLOAD_REQUEST_ATTEMPTS,
  UPLOADING_STALE_MS,
  markYoutubeUploadRequestTerminal,
  recordYoutubeUploadRequestAttempt,
  normStatusToken,
  boolishFlag
} from './grainMirrorCommon.mjs';

// Dailymotion provider (plain fetch; no heavy deps at import time).
import {
  resolveMirrorProvider,
  readMirrorSettings,
  writeMirrorSettingsPlayerId,
  runDailymotionFlow,
  createDmClient,
  deleteDmVideo,
  deleteDmProviderEntry,
  resolveDmVideoIdFromMirror,
  isCompleteDmMirror,
  parseDmDailyBudgets,
  parseDmProcessTimeoutMs,
  DM_DAILY_VIDEO_BUDGET,
  DM_DAILY_SECONDS_BUDGET,
  DM_PROCESS_TIMEOUT_MS
} from './dailymotionMirror.mjs';

export {
  GRAIN_API_ORIGIN,
  DEFAULT_FIREBASE_DATABASE_ID,
  OWNER_UID,
  MIRRORS_COLLECTION,
  MIRROR_UPLOAD_REQUESTS_COLLECTION,
  DAILY_STATE_COLLECTION,
  DAILY_STATE_DOC,
  PART_1_MIN_SECONDS,
  PART_SUFFIX,
  partSuffix,
  GRAIN_API_TIMEOUT_MS,
  rolloverDailyBudget,
  LIST_WINDOW_HOURS,
  MIRROR_SEED_WINDOW_DAYS,
  MIRROR_SEED_LIMIT,
  MIRROR_SEED_INTERVAL_MS,
  DOWNLOAD_TIMEOUT_MS,
  sanitizeLogText,
  cairoDateString,
  ptDateString,
  normalizeRecording,
  sortOldestFirst,
  findSiblings,
  detectPart,
  parseGroupNameFromTitle,
  parseStandardizedMirrorTitle,
  isStandardizedMirrorTitle,
  partitionStandardizedMirrorQueue,
  buildPlaylistTitle,
  buildVideoTitle,
  buildVideoDescription,
  loadFirebaseAdmin,
  listGrainRecordings,
  fetchGrainRecordingDetails,
  downloadRecording,
  initFirestore,
  getMirror,
  writeMirror,
  deleteMirror,
  deleteYoutubeProviderEntry,
  isRemovedMirrorDoc,
  numShape,
  hasMirrorProviderArtifact,
  listRecentMirrorDocs,
  listPendingYoutubeUploadRequests,
  markYoutubeUploadRequestDone,
  readSeedState,
  writeSeedState,
  readDailyUploadState,
  incrementDailyUploadCount,
  stripMirrorTitleSuffix,
  isRecordingEnded,
  isFreshUploadingMarker,
  nextProcessingFailureState,
  isTerminalProcessingFailure,
  timestampToMs,
  SESSION_GRACE_MINUTES,
  MAX_PROCESSING_ATTEMPTS,
  MAX_UPLOAD_REQUEST_ATTEMPTS,
  UPLOADING_STALE_MS,
  markYoutubeUploadRequestTerminal,
  recordYoutubeUploadRequestAttempt,
  resolveMirrorProvider
};

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const YOUTUBE_CATEGORY_EDUCATION = '27';
export const DEFAULT_DAILY_UPLOAD_BUDGET = 10;
/**
 * Start-date floor (Abdo's rule, 2026-12-12: "يبدأ يرفع من تاريخ
 * إمبارح" — start uploading from yesterday). The automatic YouTube
 * queue only uploads recordings whose LESSON date (Africa/Cairo
 * calendar day of startDatetime) is on/after this date; anything
 * older is skipped every run, so the runner stops spending the daily
 * budget working through the pre-floor backlog. Skipped recordings
 * are NOT marked or written anywhere — the floor is re-applied to
 * the queue each run, which is cheap and keeps the rule reversible
 * by moving this date. Two deliberate exemptions, both explicit
 * teacher actions: a per-recording "upload to YouTube now" request
 * (explicitYoutubeRequest) and single-recording dispatch mode.
 * Dailymotion is NOT floored — Abdo asked for a YouTube rule.
 * Override per run with YT_MIRROR_START_DATE (YYYY-MM-DD).
 */
export const MIRROR_START_DATE = '2026-12-11';
export const PROCESS_POLL_INTERVAL_MS = 60_000;
export const DEFAULT_PROCESS_TIMEOUT_MS = 30 * 60_000;
/** A just-created playlist can take seconds to reach the playlistItems endpoints — retry 404 playlistNotFound, 3 attempts ~15s apart. */
export const PLAYLIST_PROPAGATION_ATTEMPTS = 3;
export const PLAYLIST_PROPAGATION_RETRY_MS = 15_000;
/** Broader scope required for playlist writes (videos.insert alone needs only youtube.upload). */
export const YOUTUBE_OAUTH_SCOPE = 'https://www.googleapis.com/auth/youtube';
export const YOUTUBE_UPLOAD_ONLY_SCOPE = 'https://www.googleapis.com/auth/youtube.upload';

// ---------------------------------------------------------------------------
// Logging (never log YouTube ids/URLs or secrets — see sanitizeLogText)
// ---------------------------------------------------------------------------

function log(...args) {
  console.log('[mirror]', ...args);
}

// ---------------------------------------------------------------------------
// Pure helpers — YouTube mirror docs (nested doc v2)
// buildVideoTitle / buildVideoDescription live in grainMirrorCommon.mjs.
// ---------------------------------------------------------------------------

/**
 * Mirror doc for recording_mirrors/{grainRecordingId} (nested doc v2).
 * The provider entry lives under providers.youtube; the flat
 * youtubeVideoId / youtubeUrl / playlistTitle / status fields are kept
 * for existing readers (portal, parent reports) that still read them.
 * `timestamps` may carry Firestore server-timestamp sentinels at runtime
 * (default: ISO strings, so the shape stays unit-testable).
 */
export function buildMirrorDoc({ ownerUid, recording, youtubeVideoId, part, playlistTitle, playlistId = undefined, status = 'complete', timestamps = undefined, processingAttempts = undefined }) {
  const now = new Date().toISOString();
  const url = `https://www.youtube.com/watch?v=${youtubeVideoId}`;
  const cleanPart = positivePartShape(part) ?? positivePartShape(recording.part) ?? 1;
  const cleanStatus = normStatusToken(status) || 'complete';
  return {
    ownerUid,
    grainRecordingId: recording.id,
    youtubeVideoId,
    youtubeUrl: url,
    title: buildVideoTitle(recording, cleanPart),
    // S7-7: raw Grain title stored separately so the seed never has to
    // re-parse the decorated title above.
    grainTitle: stripMirrorTitleSuffix(recording.grainTitle || recording.title || ''),
    part: cleanPart,
    playlistTitle: playlistTitle || '',
    ...(playlistId ? { playlistId } : {}),
    startDatetime: normalizeRecordingStartDatetime(recording.startDatetime),
    durationSeconds: durationShape(recording.durationSeconds),
    mediaType: recording.mediaType || 'video',
    status: cleanStatus,
    providers: {
      youtube: {
        videoId: youtubeVideoId,
        url,
        playlistTitle: playlistTitle || '',
        ...(playlistId ? { playlistId } : {}),
        status: cleanStatus,
        ...(numShape(processingAttempts) !== undefined ? { processingAttempts: Math.max(0, Math.floor(numShape(processingAttempts))) } : {}),
        createdAt: timestamps?.createdAt ?? now,
        updatedAt: timestamps?.updatedAt ?? now
      }
    },
    createdAt: timestamps?.createdAt ?? now,
    updatedAt: timestamps?.updatedAt ?? now
  };
}

/** Partial update that promotes an 'uploaded' mirror to 'complete' (nested + legacy flat). */
export function buildMirrorCompletionUpdate({ playlistTitle, playlistId = undefined, updatedAt }) {
  return {
    status: 'complete',
    playlistTitle: playlistTitle || '',
    ...(playlistId ? { playlistId } : {}),
    providers: {
      youtube: {
        status: 'complete',
        playlistTitle: playlistTitle || '',
        ...(playlistId ? { playlistId } : {})
      }
    },
    updatedAt: updatedAt ?? new Date().toISOString()
  };
}

/**
 * S7-17: 'uploading' marker written BEFORE a fresh upload starts, so a
 * crash between videos.insert and the 'uploaded' write is visible and
 * a concurrent run defers instead of double-uploading. Stale provider
 * ids are blanked (merge would otherwise keep the old videoId). A
 * stale marker (>UPLOADING_STALE_MS) is retried by the flow — the
 * video id of a crashed insert is unknowable, so that retry can still
 * duplicate; the marker bounds it to a logged, visible event.
 */
export function buildYoutubeUploadingMarker(recording, nowIso = new Date().toISOString()) {
  return {
    ownerUid: OWNER_UID,
    grainRecordingId: recording.id,
    youtubeVideoId: '',
    youtubeUrl: '',
    title: buildVideoTitle(recording, positivePartShape(recording.part) ?? 1),
    grainTitle: stripMirrorTitleSuffix(recording.grainTitle || recording.title || ''),
    part: positivePartShape(recording.part) ?? 1,
    startDatetime: normalizeRecordingStartDatetime(recording.startDatetime),
    endDatetime: normalizeRecordingStartDatetime(recording.endDatetime),
    durationSeconds: durationShape(recording.durationSeconds),
    mediaType: recording.mediaType || 'video',
    status: 'uploading',
    providers: {
      youtube: {
        videoId: '',
        url: '',
        playlistTitle: recording.groupName || '',
        status: 'uploading',
        uploadStartedAt: nowIso,
        updatedAt: nowIso
      }
    },
    updatedAt: nowIso
  };
}

/**
 * A mirror counts as done only when status is 'complete' with a video id —
 * in the nested providers.youtube shape OR the legacy flat shape (docs
 * written before the nested shape existed).
 */
const artifactId45 = (v) => (typeof v === 'string' ? v.trim()
  : typeof v === 'number' && Number.isFinite(v) && v !== 0 ? String(v) : ''); // R45 numeric id
export function isCompleteMirror(doc) {
  if (!doc) return false;
  const nested = doc.providers?.youtube;
  if (normStatusToken(nested?.status) === 'complete'
    && (artifactId45(nested.videoId) || artifactId45(nested.url))) return true;
  return normStatusToken(doc.status) === 'complete' && Boolean(artifactId45(doc.youtubeVideoId));
}

export function isIgnoredMirrorProvider(entry) {
  return normStatusToken(entry?.status) === 'ignored';
}

function mirrorProviderHasArtifact(provider, entry, doc) {
  if (!entry || typeof entry !== 'object') {
    return provider === 'youtube' && Boolean(artifactId45(doc?.youtubeVideoId));
  }
  if (provider === 'telegram') return (numShape(entry.messageId) ?? 0) > 0;
  return Boolean(artifactId45(entry.videoId) || artifactId45(entry.url)
    || (provider === 'youtube' && artifactId45(doc?.youtubeVideoId))); // R45 whitespace/numeric
}

/**
 * Terminal state for a bare/nonstandard title. Existing provider artifacts
 * are preserved exactly (an already-uploaded Klasse 10 video is neither
 * deleted nor playlisted); every provider without an artifact becomes
 * status:'ignored', so seeds and later runs drop it instead of holding it.
 */
export function buildNonstandardIgnoredMirrorUpdate({ recording, existing = null, updatedAt }) {
  const providers = {};
  for (const provider of ['youtube', 'dailymotion', 'telegram']) {
    const entry = existing?.providers?.[provider];
    if (mirrorProviderHasArtifact(provider, entry, existing)) {
      providers[provider] = entry;
    } else {
      providers[provider] = {
        ...(provider === 'telegram' && entry?.summaryPosted !== undefined
          ? { summaryPosted: entry.summaryPosted }
          : {}),
        ...(provider === 'telegram' && entry?.summaryMessageId !== undefined
          ? { summaryMessageId: entry.summaryMessageId }
          : {}),
        status: 'ignored',
        reason: 'nonstandard-title',
        updatedAt: updatedAt ?? new Date().toISOString()
      };
    }
  }
  const youtubeHasArtifact = mirrorProviderHasArtifact(
    'youtube', existing?.providers?.youtube, existing
  );
  return {
    ownerUid: OWNER_UID,
    grainRecordingId: recording.id,
    title: existing?.title || recording.title || '',
    grainTitle: stripMirrorTitleSuffix(recording.grainTitle || recording.title || ''),
    ...(positivePartShape(recording.part) !== undefined
      ? { part: positivePartShape(recording.part) }
      : positivePartShape(existing?.part) !== undefined
        ? { part: positivePartShape(existing.part) }
        : {}),
    startDatetime: normalizeRecordingStartDatetime(recording.startDatetime) || normalizeRecordingStartDatetime(existing?.startDatetime),
    durationSeconds: durationShape(recording.durationSeconds) || durationShape(existing?.durationSeconds),
    mediaType: recording.mediaType || existing?.mediaType || 'video',
    ...(youtubeHasArtifact
      ? {}
      : { status: 'ignored', youtubeVideoId: '', youtubeUrl: '', playlistTitle: '' }),
    providers,
    updatedAt: updatedAt ?? new Date().toISOString()
  };
}

function nonstandardIgnoredAlreadyRecorded(existing) {
  if (!existing || typeof existing !== 'object') return false;
  for (const provider of ['youtube', 'dailymotion', 'telegram']) {
    const entry = existing.providers?.[provider];
    if (mirrorProviderHasArtifact(provider, entry, existing)) continue;
    if (!isIgnoredMirrorProvider(entry) || normStatusToken(entry.reason) !== 'nonstandard_title') return false; // R45 reason variant
  }
  return mirrorProviderHasArtifact('youtube', existing.providers?.youtube, existing) ||
    normStatusToken(existing.status) === 'ignored';
}

/**
 * The title gate runs before YouTube/Dailymotion dispatch. Nonstandard
 * titles never consume upload budget or enter either flow. The only
 * exception is a removed recording that still has an artifact: it stays
 * queued solely so the existing retraction branch can delete that artifact.
 * A Firestore mark failure still excludes the recording from this run and
 * never blocks the standardized recordings behind it.
 */
export async function applyStandardizedTitleGate({ db, FieldValue, recordings }) {
  const { eligible, ignored } = partitionStandardizedMirrorQueue(recordings);
  const keepIds = new Set(eligible.map((rec) => rec.id));
  const ignoredIds = [];
  const unmarkedIds = [];
  for (const rec of ignored) {
    try {
      const mirror = await getMirror(db, rec.id);
      if (isRemovedMirrorDoc(mirror) && hasMirrorProviderArtifact(mirror)) {
        keepIds.add(rec.id);
        continue;
      }
      if (!nonstandardIgnoredAlreadyRecorded(mirror)) {
        await writeMirror(db, rec.id, buildNonstandardIgnoredMirrorUpdate({
          recording: rec,
          existing: mirror,
          updatedAt: FieldValue.serverTimestamp()
        }));
      }
      ignoredIds.push(rec.id);
    } catch (err) {
      unmarkedIds.push(rec.id);
      log(`WARNING: could not mark nonstandard-title recording ${rec.id} ignored (${sanitizeLogText(err?.message || String(err))}) — excluded from this run, queue continues`);
    }
  }
  return {
    queue: (recordings || []).filter((rec) => keepIds.has(rec.id)),
    ignoredIds,
    unmarkedIds
  };
}

// ---------------------------------------------------------------------------
// Start-date floor (Abdo's rule, 2026-12-12)
// ---------------------------------------------------------------------------

/**
 * Resolve the floor date: YT_MIRROR_START_DATE when it is a real
 * YYYY-MM-DD calendar date, else the MIRROR_START_DATE constant. A
 * malformed override falls back to the constant — never to "no
 * floor", which would silently resurrect the whole backlog.
 */
export function resolveMirrorStartDate(envValue) {
  // R40: Arabic/fullwidth date fell back to constant floor.
  const v = String(envValue || '').trim().normalize('NFKC')
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)));
  if (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))) {
    return v;
  }
  return MIRROR_START_DATE;
}

/**
 * True when the recording's lesson date (Africa/Cairo day of
 * startDatetime) is before the floor. An unparseable startDatetime
 * is NOT before the floor — it cannot be proven old, and the
 * existing flows already handle undated recordings.
 */
export function isBeforeMirrorStart(recording, startDate = MIRROR_START_DATE) {
  const lessonDate = cairoDateString(recording?.startDatetime || '');
  return lessonDate !== '' && lessonDate < startDate;
}

/**
 * Split a YouTube queue at the start-date floor. Recordings before
 * the floor are skipped (never uploaded by the automatic queue, not
 * retried — the floor drops them again next run at no cost).
 * Explicit teacher upload requests are exempt: the tap on that
 * recording is a deliberate choice that outranks the backlog rule.
 * Order is preserved in both lists.
 */
export function applyMirrorStartFloor(recordings, { startDate = MIRROR_START_DATE } = {}) {
  const kept = [];
  const skipped = [];
  for (const rec of recordings || []) {
    if (boolishFlag(rec?.explicitYoutubeRequest) || !isBeforeMirrorStart(rec, startDate)) { // R40 'false' bypassed floor
      kept.push(rec);
    } else {
      skipped.push(rec);
    }
  }
  return { kept, skipped };
}

// ---------------------------------------------------------------------------
// Mirror-doc seed (P6, fifth-pass review 2026-12-07)
// ---------------------------------------------------------------------------

/**
 * P6: pick the mirror docs that re-enter this run's queue. A doc is
 * seeded when its recording started within Grain's 30-day retention
 * and it still lacks a complete mirror on YouTube OR Dailymotion —
 * the exact hole the old 48h-only Grain list had: a Friday recording
 * whose upload failed (or whose video sat 'uploaded' but unprocessed)
 * aged out of the list on Sunday and was never retried, even though
 * the design drains the Friday backlog over the following lighter days.
 * Docs complete on BOTH providers are done and never re-enter. A
 * removed (P9) doc re-enters ONLY while it still holds a provider
 * artifact to retract — the flows' retraction branch deletes the
 * artifact, so the next seed drops it. Docs without a parseable
 * startDatetime cannot be aged and are skipped (they can still be
 * mirrored through the 48h Grain list or --recording-id).
 * Returns recording-like objects (oldest first) with the stored part
 * when the doc has one — the part was computed at write time with
 * sibling context that may no longer be in the 48h list.
 */
export function selectSeededRecordings(
  mirrorDocs,
  { nowMs = Date.now(), alreadyQueuedIds = new Set() } = {}
) {
  const cutoffMs = nowMs - MIRROR_SEED_WINDOW_DAYS * 24 * 3600_000;
  const out = [];
  const seenSeedIds = new Set();
  for (const entry of mirrorDocs || []) {
    const id = String(entry?.id || '').trim();
    // Team E1 2026-12-21: duplicate docs for one id queued twice.
    if (!id || alreadyQueuedIds.has(id) || seenSeedIds.has(id)) continue;
    const data = entry?.data && typeof entry.data === 'object' ? entry.data : null;
    if (!data) continue;
    const startMs = parseRecordingStartMs(data.startDatetime, nowMs);
    // A removed doc with a YouTube/Dailymotion artifact re-enters
    // regardless of age: retraction deletes the provider video and
    // needs nothing from Grain, so the 30-day retention cutoff must
    // not strand the artifact on the non-selected provider forever.
    const removedWithYtDmArtifact =
      isRemovedMirrorDoc(data) &&
      Boolean(resolveYoutubeVideoIdFromMirror(data) || resolveDmVideoIdFromMirror(data));
    if (!removedWithYtDmArtifact && (!startMs || startMs < cutoffMs)) continue;
    if (isRemovedMirrorDoc(data)) {
      if (!hasMirrorProviderArtifact(data)) continue;
    } else if (
      (isCompleteMirror(data) || isTerminalProcessingFailure(data.providers?.youtube) ||
        isIgnoredMirrorProvider(data.providers?.youtube)) &&
      (isCompleteDmMirror(data) || isTerminalProcessingFailure(data.providers?.dailymotion) ||
        isIgnoredMirrorProvider(data.providers?.dailymotion)) &&
      // Team6: an ignored doc whose stored title is NOW standardized
      // (renamed in Grain, doc updated by app/other provider) must
      // re-seed — the dispatcher gate re-validates the title anyway.
      // Complete/terminal-failure docs stay out regardless.
      !(isIgnoredMirrorProvider(data.providers?.youtube) &&
        !isCompleteMirror(data) &&
        !isTerminalProcessingFailure(data.providers?.youtube) &&
        isStandardizedMirrorTitle(
          stripMirrorTitleSuffix(String(data.grainTitle || data.title || ''))))
    ) {
      // Done, terminally failed, or terminally ignored (nonstandard
      // title) on both providers — never re-seed or clog the queue.
      continue;
    }
    const part = positivePartShape(data.part); // Round33 string/Arabic part
    seenSeedIds.add(id);
    out.push({
      id,
      // S7-7: prefer the stored raw Grain title; strip the decorated
      // suffix from legacy docs that only carry the decorated title.
      title: stripMirrorTitleSuffix(String(data.grainTitle || data.title || '')),
      grainTitle: stripMirrorTitleSuffix(String(data.grainTitle || data.title || '')),
      endDatetime: normalizeRecordingStartDatetime(data.endDatetime, nowMs),
      startDatetime: normalizeRecordingStartDatetime(data.startDatetime, nowMs),
      durationSeconds: durationShape(data.durationSeconds), // Round33: string duration was 0 = defer forever
      mediaType:
        typeof data.mediaType === 'string' && data.mediaType ? data.mediaType : 'video',
      ...(part !== undefined ? { part } : {}),
      groupName: parseGroupNameFromTitle(String(data.grainTitle || data.title || ''))
    });
  }
  return sortOldestFirst(out);
}

/**
 * P6: run the seed at most once an hour (mirror_state/seed_state).
 * A failed state read fails OPEN (seed anyway — a Firestore hiccup
 * must not block retries); a failed state write only warns, so the
 * next run seeds again. Returns { seeded, throttled }.
 */
export async function maybeLoadSeededRecordings(
  db,
  FieldValue,
  { nowMs = Date.now(), alreadyQueuedIds = new Set() } = {}
) {
  let lastSeedMs = NaN;
  try {
    const state = await readSeedState(db);
    lastSeedMs = timestampToMs(state.lastSeedAt); // R40 epoch/Arabic/{seconds}
  } catch (err) {
    log(`WARNING: could not read mirror seed state (${sanitizeLogText(err?.message || String(err))}) — seeding anyway`);
  }
  if (Number.isFinite(lastSeedMs)) {
    const elapsed = nowMs - lastSeedMs;
    if (elapsed >= 0 && elapsed < MIRROR_SEED_INTERVAL_MS) {
      return { seeded: [], throttled: true };
    }
  }
  const mirrorDocs = await listRecentMirrorDocs(db, MIRROR_SEED_LIMIT);
  const seeded = selectSeededRecordings(mirrorDocs, { nowMs, alreadyQueuedIds });
  try {
    await writeSeedState(db, FieldValue, new Date(nowMs).toISOString());
  } catch (err) {
    log(`WARNING: could not write mirror seed state (${sanitizeLogText(err?.message || String(err))}) — the next run will seed again`);
  }
  return { seeded, throttled: false };
}

// ---------------------------------------------------------------------------
// Explicit "upload to YouTube now" requests (2026-12-09)
// ---------------------------------------------------------------------------

/**
 * Pick this owner's pending YouTube upload requests out of the raw
 * mirror_upload_requests docs (the recordings-library button writes
 * one doc per recording). Anything else — done, another provider,
 * another owner, malformed — is ignored, never guessed at. Returns
 * recording-like objects built from the request metadata (the app
 * copied title/start/duration from the Grain segment it showed), so
 * honouring a request needs no extra Grain list call; the download
 * itself still goes through Grain by id.
 */
export function partitionYoutubeUploadRequests(requestDocs, { ownerUid = OWNER_UID, nowMs = Date.now() } = {}) {
  const live = [];
  const expired = [];
  const seen = new Set();
  for (const entry of requestDocs || []) {
    const id = String(entry?.id || '').trim();
    if (!id || seen.has(id)) continue;
    const data = entry?.data && typeof entry.data === 'object' ? entry.data : null;
    if (!data) continue;
    if (normStatusToken(data.status) !== 'pending' || normStatusToken(data.provider) !== 'youtube') continue;
    if (data.ownerUid !== ownerUid) continue;
    if (String(data.grainRecordingId || '').trim() !== id) continue;
    seen.add(id);
    const startMs = parseRecordingStartMs(data.startDatetime, nowMs);
    // S8-52: a re-tap after a recorded failure refreshes requestedAt
    // past lastAttemptAt — that is a NEW request generation, so the
    // old attempt count must not instantly expire it. (The client
    // cannot write attempts itself; the rules diff guard forbids it.)
    const requestedMs = timestampToMs(data.requestedAt);
    const lastAttemptMs = timestampToMs(data.lastAttemptAt);
    const attempts =
      numShape(data.attempts) !== undefined &&
      numShape(data.attempts) > 0 &&
      !(Number.isFinite(requestedMs) && Number.isFinite(lastAttemptMs) && requestedMs > lastAttemptMs)
        ? Math.floor(numShape(data.attempts))
        : 0; // Round33: string/Arabic attempts reset = retry forever
    // S7-8: a request whose recording aged past Grain's 30-day
    // retention, or that genuinely failed MAX times, is terminal —
    // the runner marks it 'expired' so it stops poisoning every run.
    if (startMs && nowMs - startMs > MIRROR_SEED_WINDOW_DAYS * 24 * 3600_000) {
      expired.push({ id, reason: 'grain-retention-expired' });
      continue;
    }
    if (attempts >= MAX_UPLOAD_REQUEST_ATTEMPTS) {
      expired.push({ id, reason: 'attempts-exhausted' });
      continue;
    }
    live.push({
      id,
      title: stripMirrorTitleSuffix(String(data.grainTitle || data.title || '')),
      grainTitle: stripMirrorTitleSuffix(String(data.grainTitle || data.title || '')),
      endDatetime: normalizeRecordingStartDatetime(data.endDatetime, nowMs),
      startDatetime: normalizeRecordingStartDatetime(data.startDatetime, nowMs),
      durationSeconds: durationShape(data.durationSeconds), // Round33: string duration was 0 = defer forever
      mediaType: 'video',
      attempts,
      requestedAtMs: timestampToMs(data.requestedAt)
    });
  }
  // S7-8: oldest request first (requestedAt), start time as tiebreak —
  // the unordered Firestore window no longer decides priority.
  live.sort((a, b) => {
    const ra = Number.isFinite(a.requestedAtMs) ? a.requestedAtMs : Number.MAX_SAFE_INTEGER;
    const rb = Number.isFinite(b.requestedAtMs) ? b.requestedAtMs : Number.MAX_SAFE_INTEGER;
    if (ra !== rb) return ra - rb;
    return parseRecordingStartMs(a.startDatetime) - parseRecordingStartMs(b.startDatetime);
  });
  return { live, expired };
}

export function selectYoutubeUploadRequests(requestDocs, options = {}) {
  return partitionYoutubeUploadRequests(requestDocs, options).live;
}

/**
 * Merge explicit requests into the run queue. A requested recording
 * joins even when the 48h list and the mirror-doc seed both missed it
 * (aged out, never mirrored, held as schedule-unconfirmed elsewhere):
 * the teacher's tap IS the confirmation, for that recording only.
 * Already-queued recordings are flagged in place, never duplicated.
 * `explicitYoutubeOnly` marks recordings whose ONLY reason to be in
 * this run is the request, so a Dailymotion-provider run does not
 * also upload them to Dailymotion unasked.
 * S7-14: explicit requests go FIRST (in requestedAt order), ahead of
 * the oldest-first backlog, so "upload now" is honoured inside the
 * daily budget instead of waiting days behind a Fri/Sat backlog.
 * The dispatcher re-sorts the Dailymotion queue oldest-first.
 */
export function applyYoutubeUploadRequests(withParts, requestedRecordings) {
  const requestedIds = new Set((requestedRecordings || []).map((r) => r.id));
  if (requestedIds.size === 0) return withParts;
  const queuedById = new Map(withParts.map((rec) => [rec.id, rec]));
  const explicit = [];
  for (const rec of requestedRecordings || []) {
    const queued = queuedById.get(rec.id);
    explicit.push(
      queued
        ? { ...queued, explicitYoutubeRequest: true, attempts: rec.attempts }
        : { ...rec, explicitYoutubeRequest: true, explicitYoutubeOnly: true }
    );
  }
  const rest = sortOldestFirst(withParts.filter((rec) => !requestedIds.has(rec.id)));
  const merged = [...explicit, ...rest];
  return merged.map((rec) => ({
    ...rec,
    part: positivePartShape(rec.part) ?? detectPart(rec, findSiblings(rec, merged)),
    groupName: rec.groupName || parseGroupNameFromTitle(rec.title)
  }));
}

/**
 * Which requests this run consumed. Done only when the mirror ended
 * complete, was already complete (never re-uploaded), or the
 * recording was removed from the library (retraction wins over the
 * request). Deferred/failed/unseen stay pending for the next run —
 * the mirror doc makes the retry idempotent.
 */
export function youtubeRequestCompletion(outcomes, requestIds) {
  const done = [];
  const keepPending = [];
  for (const id of requestIds || []) {
    const outcome = outcomes?.[id];
    if (outcome === 'complete' || outcome === 'already-complete' || outcome === 'removed') {
      done.push(id);
    } else {
      keepPending.push(id);
    }
  }
  return { done, keepPending };
}

// ---------------------------------------------------------------------------
// P9: YouTube retraction (teacher removed the recording from the library)
// ---------------------------------------------------------------------------

/** HTTP 404 on a YouTube call — the video is already gone, not an error. */
export function isYouTubeNotFoundError(err) {
  return errorStatus(err) === 404;
}

/**
 * Delete one YouTube video. Returns 'deleted', or 'already-gone' when
 * YouTube answers 404 (already deleted by hand). Any other error
 * throws so the run retries the retraction next time. Never logs the id.
 */
export async function deleteYouTubeVideo(youtube, videoId) {
  try {
    await youtube.videos.delete({ id: videoId });
  } catch (err) {
    if (isYouTubeNotFoundError(err)) return 'already-gone';
    throw err;
  }
  return 'deleted';
}

/** The YouTube video id a mirror doc holds (nested v2, else legacy flat). '' when none. */
export function resolveYoutubeVideoIdFromMirror(mirror) {
  const nested = mirror?.providers?.youtube?.videoId;
  if (typeof nested === 'string' && nested) return nested;
  const flat = mirror?.youtubeVideoId;
  if (typeof flat === 'string' && flat) return flat;
  return '';
}

/**
 * Provider-independent retraction pass. A removed recording's artifact
 * on the NON-selected provider was never retracted: the selected
 * provider's flow deleted only its own entry (or skipped the queue
 * entirely via the start-date floor / explicit-request filtering),
 * and the other flow never ran. This pass runs before provider
 * dispatch, over the whole queue (48h list + seed + explicit
 * requests, title-gate survivors included — removed-with-artifact
 * nonstandard titles stay queued for exactly this), and retracts
 * EVERY YouTube/Dailymotion artifact a removed doc holds whenever
 * that provider's creds exist, regardless of the selected provider.
 * Missing creds defer that artifact (seed re-queues it next run);
 * a delete failure counts failed and keeps the entry for retry.
 * Returns { retracted, deferred, failed, outcomes, handledIds } —
 * handledIds are removed recordings the flows must not reprocess.
 * Deps are injectable for tests; defaults are the real clients.
 */
export async function runRemovedMirrorRetractionPass({
  db,
  FieldValue,
  recordings,
  youtubeCredsPresent = false,
  dmCredsPresent = false,
  getMirrorImpl = getMirror,
  createYoutubeClientImpl = createYouTubeClient,
  deleteYoutubeVideoImpl = deleteYouTubeVideo,
  deleteYoutubeEntryImpl = deleteYoutubeProviderEntry,
  createDmClientImpl = () =>
    createDmClient({
      clientId: process.env.DM_CLIENT_ID,
      clientSecret: process.env.DM_CLIENT_SECRET
    }),
  deleteDmVideoImpl = deleteDmVideo,
  deleteDmEntryImpl = deleteDmProviderEntry
} = {}) {
  let retracted = 0;
  let deferred = 0;
  let failed = 0;
  const outcomes = {};
  const handledIds = [];
  let youtube = null;
  let dmClient = null;

  for (const rec of recordings || []) {
    let mirror;
    try {
      mirror = await getMirrorImpl(db, rec.id);
    } catch (err) {
      // A mirror-read failure must not kill the run; the selected
      // flow re-reads and surfaces it per recording as before.
      log(`WARNING: retraction pass could not read mirror for ${rec.id} (${sanitizeLogText(err?.message || String(err))}) — leaving it to the provider flow`);
      continue;
    }
    if (!isRemovedMirrorDoc(mirror)) continue;
    handledIds.push(rec.id);

    const ytVideoId = resolveYoutubeVideoIdFromMirror(mirror);
    const dmVideoId = resolveDmVideoIdFromMirror(mirror);
    const ytUrlOnly =
      !ytVideoId && typeof mirror?.providers?.youtube?.url === 'string' && !!mirror.providers.youtube.url;
    const dmUrlOnly =
      !dmVideoId && typeof mirror?.providers?.dailymotion?.url === 'string' && !!mirror.providers.dailymotion.url;
    let recFailed = false;
    let recDeferred = false;

    if (ytVideoId || ytUrlOnly) {
      if (!youtubeCredsPresent) {
        recDeferred = true;
        log(`Deferring retraction of ${rec.id} — removed, YouTube artifact present but YouTube creds missing`);
      } else if (ytUrlOnly) {
        recDeferred = true;
        log(`Deferring retraction of ${rec.id} — removed, YouTube entry has a URL but no video id to delete`);
      } else {
        try {
          if (!youtube) youtube = await createYoutubeClientImpl();
          const outcome = await deleteYoutubeVideoImpl(youtube, ytVideoId);
          await deleteYoutubeEntryImpl(db, FieldValue, rec.id);
          log(`Retracting ${rec.id} ("${rec.title}" part ${rec.part}) — removed from the library; YouTube video ${outcome}`);
        } catch (err) {
          recFailed = true;
          log(`Failed retracting YouTube artifact for ${rec.id}: ${sanitizeLogText(err?.message || String(err))} — entry kept, next run retries`);
        }
      }
    }
    if (dmVideoId || dmUrlOnly) {
      if (!dmCredsPresent) {
        recDeferred = true;
        log(`Deferring retraction of ${rec.id} — removed, Dailymotion artifact present but Dailymotion creds missing`);
      } else if (dmUrlOnly) {
        recDeferred = true;
        log(`Deferring retraction of ${rec.id} — removed, Dailymotion entry has a URL but no video id to delete`);
      } else {
        try {
          if (!dmClient) dmClient = createDmClientImpl();
          const outcome = await deleteDmVideoImpl(dmClient, dmVideoId);
          await deleteDmEntryImpl(db, FieldValue, rec.id);
          log(`Retracting ${rec.id} ("${rec.title}" part ${rec.part}) — removed from the library; Dailymotion video ${outcome}`);
        } catch (err) {
          recFailed = true;
          log(`Failed retracting Dailymotion artifact for ${rec.id}: ${sanitizeLogText(err?.message || String(err))} — entry kept, next run retries`);
        }
      }
    }

    if (recFailed) {
      failed++;
      outcomes[rec.id] = 'failed';
    } else if (recDeferred) {
      deferred++;
      outcomes[rec.id] = 'deferred';
    } else {
      // Fully retracted (or no YT/DM artifact at all — Telegram, if
      // any, is the Telegram runner's own retraction).
      retracted++;
      outcomes[rec.id] = 'removed';
    }
  }
  return { retracted, deferred, failed, outcomes, handledIds };
}

// ---------------------------------------------------------------------------
// Pure helpers — playlist mode + consent URL
// ---------------------------------------------------------------------------

/**
 * YT_PLAYLIST_MODE resolution. Finalized decision (Abdo 2026-12-05): "group".
 * "student"/"both" fail loudly — per-student playlists need a student
 * mapping source the script does not have; group names must never be
 * invented into student names for group lessons.
 */
export function resolvePlaylistMode(raw) {
  const mode = String(raw ?? '').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase() || 'group'; // R45 fullwidth
  if (mode === 'group') return 'group';
  if (mode === 'student' || mode === 'both') {
    throw new Error(
      `YT_PLAYLIST_MODE=${mode} is not supported yet: per-student playlists need a student mapping source (the script has no lesson/student data). Finalized mode is "group" (one playlist per group).`
    );
  }
  throw new Error(`Unknown YT_PLAYLIST_MODE: "${mode}" (expected "group")`);
}

/** One-time OAuth consent URL (offline access, broad youtube scope). */
export function buildConsentUrl({ clientId, redirectUri = 'http://localhost', scope = YOUTUBE_OAUTH_SCOPE }) {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.searchParams.set('client_id', clientId);
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', scope);
  u.searchParams.set('access_type', 'offline');
  u.searchParams.set('prompt', 'consent');
  return u.toString();
}

// ---------------------------------------------------------------------------
// Pure helpers — cap / quota error detection + daily budget
// ---------------------------------------------------------------------------

function collectErrorText(err) {
  if (!err) return '';
  const bits = [];
  if (typeof err.message === 'string') bits.push(err.message);
  const nestedErrors =
    err.errors ||
    err.response?.data?.error?.errors ||
    err.response?.data?.error?.error?.errors;
  if (Array.isArray(nestedErrors)) {
    for (const e of nestedErrors) {
      if (e?.reason) bits.push(e.reason);
      if (e?.message) bits.push(e.message);
    }
  }
  const nestedMessage = err.response?.data?.error?.message;
  if (typeof nestedMessage === 'string') bits.push(nestedMessage);
  return bits.join(' | ');
}

function errorStatus(err) {
  const s = err?.code ?? err?.response?.status ?? err?.status;
  return numShape(s); // R41 Arabic/fullwidth status read NaN
}

/**
 * One-line diagnostic for a failed YouTube call (auth errors especially):
 * HTTP status + the OAuth/API error code. Logged only — never includes
 * tokens, ids or URLs. Examples: "status=400 oauth=invalid_grant",
 * "status=401 reason=unauthorized". The assembled text is sanitized
 * here as well as at the log call site: collectErrorText appends raw
 * API error text, which can carry a bare video/playlist id.
 */
export function describeYouTubeError(err) {
  const status = errorStatus(err);
  const data = err?.response?.data;
  const oauth = typeof data?.error === 'string' ? data.error : data?.error?.error;
  const apiReason = data?.error?.errors?.[0]?.reason;
  const bits = [];
  if (status !== undefined && status !== null) bits.push(`status=${status}`);
  if (typeof oauth === 'string' && oauth) bits.push(`oauth=${oauth}`);
  if (typeof apiReason === 'string' && apiReason) bits.push(`reason=${apiReason}`);
  const text = collectErrorText(err);
  if (text) bits.push(`text=${text}`);
  return sanitizeLogText(bits.join(' ') || 'no detail');
}

/**
 * Channel-level daily upload cap: HTTP 400, reason uploadLimitExceeded
 * (Studio shows "Daily upload limit reached. You can upload more videos
 * in 24 hours" / "Tägliches Upload-Limit erreicht").
 */
export function isUploadLimitError(err) {
  const text = collectErrorText(err);
  return (
    /uploadlimitexceeded/i.test(text) ||
    /daily upload limit/i.test(text) ||
    /Tägliches Upload-Limit/i.test(text) ||
    (errorStatus(err) === 400 && /upload.?limit/i.test(text))
  );
}

/** API project quota: HTTP 403, reason quotaExceeded (separate from the channel cap). */
export function isQuotaExceededError(err) {
  return errorStatus(err) === 403 && /quotaexceeded/i.test(collectErrorText(err));
}

/**
 * Auth/config failure: HTTP 401, or 403 that is NOT quota (revoked or
 * expired OAuth token, invalid_grant, missing scope). Retrying the rest
 * of the queue cannot succeed, so the run stops and defers like the cap
 * paths (F14). The quota branch above runs first — this helper must
 * never claim a quotaExceeded error.
 */
export function isYouTubeAuthError(err) {
  const text = collectErrorText(err);
  if (/invalid_grant/i.test(text)) return true;
  const status = errorStatus(err);
  if (status === 401) return true;
  if (status === 403 && !/quotaexceeded/i.test(text)) return true;
  return false;
}

/**
 * A playlist created seconds ago is not yet visible to the playlistItems
 * endpoints — YouTube answers 404 playlistNotFound until it propagates
 * (proven by test #10: "Created playlist" then 404 on the very next call).
 * Retry only this shape, never other errors.
 */
export function isPlaylistNotFoundError(err) {
  return errorStatus(err) === 404 && /playlistnotfound/i.test(collectErrorText(err));
}

/** Remaining uploads for today under the daily budget (never negative). */
export function dailyBudgetRemaining({ usedToday, budget } = {}) {
  const used45 = numShape(usedToday); const budget45 = numShape(budget); // R45 Arabic/string
  if (budget45 === undefined) return 0;
  return Math.max(0, Math.floor(budget45) - Math.max(0, Math.floor(used45 ?? 0)));
}

// ---------------------------------------------------------------------------
// Pure helpers — CLI args
// ---------------------------------------------------------------------------

export function parseArgs(argv) {
  const out = { recordingId: null, dryRun: false, help: false };
  for (let i = 0; i < (Array.isArray(argv) ? argv.length : 0); i++) {
    const a = String(argv[i] ?? '').normalize('NFKC').trim(); // R45
    if (a === '--help' || a === '-h') {
      out.help = true;
    } else if (a === '--dry-run' || a === '--dry-run=true' || a === '--dry-run=1') {
      out.dryRun = true;
    } else if (a === '--dry-run=false' || a === '--dry-run=0') {
      out.dryRun = false;
    } else if (a === '--recording-id') {
      if (out.recordingId !== null) throw new Error('duplicate --recording-id');
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error('--recording-id requires a value');
      // The workflow builds ARGS with the id in single quotes and expands it
      // unquoted, so bash passes the quotes through literally ('<id>').
      // Strip surrounding quotes/whitespace — a Grain id never contains them.
      out.recordingId = v.replace(/^['"]+|['"]+$/g, '').trim();
    } else if (a.startsWith('--recording-id=')) {
      if (out.recordingId !== null) throw new Error('duplicate --recording-id');
      const v = a.slice('--recording-id='.length);
      if (!v) throw new Error('--recording-id requires a value');
      out.recordingId = v.replace(/^['"]+|['"]+$/g, '').trim();
    } else {
      throw new Error(`Unknown flag: ${a}`);
    }
  }
  return out;
}

export function printUsage() {
  console.log(`Usage: node scripts/grain-youtube-mirror.mjs [options]

Mirror new Grain recordings to YouTube (Unlisted) and/or Dailymotion
(private) and record the mapping in Firestore
recording_mirrors/{grainRecordingId}. The provider comes from
Firestore mirror_settings/provider ('youtube' | 'dailymotion' | 'both').

Options:
  --recording-id <id>   Mirror a single Grain recording (first live test:
                        Judy part 1, Grain id 5bc3cccf-6673-436d-b4a4-e97ddc657e49)
  --dry-run             Print the plan; make NO writes to YouTube or Firestore.
                        Lists Grain read-only only when GRAIN_API_TOKEN is set.
  --help, -h            Show this help.

Env vars:
  GRAIN_API_TOKEN, YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN,
  DM_CLIENT_ID, DM_CLIENT_SECRET, DM_PLAYER_ID (optional for uploads),
  FIREBASE_SERVICE_ACCOUNT (full JSON string),
  FIREBASE_DATABASE_ID (optional, default ${DEFAULT_FIREBASE_DATABASE_ID}),
  YT_DAILY_UPLOAD_BUDGET (optional, default ${DEFAULT_DAILY_UPLOAD_BUDGET} uploads/day),
  YT_PLAYLIST_MODE (optional, default "group"; only "group" is supported),
  YT_PROCESS_TIMEOUT_MINUTES (optional, default 30),
  DM_DAILY_VIDEO_BUDGET (optional, default ${DM_DAILY_VIDEO_BUDGET} videos/Cairo day),
  DM_DAILY_SECONDS_BUDGET (optional, default ${DM_DAILY_SECONDS_BUDGET}s/Cairo day),
  DM_PROCESS_TIMEOUT_MINUTES (optional, default 30).

Notes:
  - Provider: Firestore mirror_settings/provider ('youtube' |
    'dailymotion' | 'both'); missing doc defaults to 'dailymotion' when
    DM env is present, else 'youtube'.
  - Uploads run oldest-first. On the YouTube daily upload cap
    (uploadLimitExceeded, HTTP 400) or API quota (quotaExceeded, HTTP 403)
    the run stops and exits 0; unmirrored recordings are picked up by
    later runs (Grain keeps them 30 days).
  - Recordings older than 48h that never completed re-enter through a
    mirror-doc seed (up to 30 days, at most once an hour); a dry run
    does not seed (no Firestore in dry-run mode).
  - Playlist: one playlist per group, named exactly like the group
    in the Grain title. Requires the broad "youtube" OAuth scope, not just
    "youtube.upload" (see YOUTUBE_OAUTH_SCOPE in the script).
  - Logs never contain YouTube/Dailymotion video/playlist ids or URLs.`);
}

export function parseDailyBudget(raw) {
  if (raw === undefined || raw === '') return DEFAULT_DAILY_UPLOAD_BUDGET;
  const n = Math.floor(numShape(raw) ?? NaN); // R41 Arabic/fullwidth env threw
  if (!Number.isFinite(n) || n < 1) {
    throw new Error(`Invalid YT_DAILY_UPLOAD_BUDGET: "${raw}" (expected a positive integer)`);
  }
  return n;
}

export function parseProcessTimeoutMs(raw) {
  if (raw === undefined || raw === '') return DEFAULT_PROCESS_TIMEOUT_MS;
  const n = numShape(raw) ?? NaN; // R41
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`Invalid YT_PROCESS_TIMEOUT_MINUTES: "${raw}" (expected a positive number)`);
  }
  return Math.round(n * 60_000);
}

// ---------------------------------------------------------------------------
// Runtime — lazy dep loaders (pure functions above need NO deps, so
// --help / --dry-run / unit tests work without googleapis + firebase-admin)
// ---------------------------------------------------------------------------

/** Dynamic import so the script loads without deps until a real run needs them. */
export async function loadGoogleApis() {
  const mod = await import('googleapis');
  return mod.google;
}

// loadFirebaseAdmin lives in grainMirrorCommon.mjs (re-exported above).

// ---------------------------------------------------------------------------
// Runtime — YouTube (googleapis; OAuth2 refresh-token flow)
// ---------------------------------------------------------------------------

export async function createYouTubeClient() {
  const google = await loadGoogleApis();
  const oauth2 = new google.auth.OAuth2(process.env.YT_CLIENT_ID, process.env.YT_CLIENT_SECRET);
  oauth2.setCredentials({ refresh_token: process.env.YT_REFRESH_TOKEN });
  return google.youtube({ version: 'v3', auth: oauth2 });
}

/**
 * Upload one file as Unlisted + Made for Kids. Returns the video id.
 * NEVER log the returned id (Unlisted links must stay out of public logs).
 * `notifySubscribers` is a top-level videos.insert parameter, not a status field.
 */
export async function uploadToYouTube(youtube, filePath, { title, description, recordingDate }) {
  const res = await youtube.videos.insert({
    part: ['snippet', 'status', 'recordingDetails', 'paidProductPlacementDetails'],
    notifySubscribers: false,
    requestBody: {
      snippet: { title, description, categoryId: YOUTUBE_CATEGORY_EDUCATION },
      status: {
        privacyStatus: 'unlisted',
        selfDeclaredMadeForKids: true,
        embeddable: true,
        publicStatsViewable: false
      },
      recordingDetails: { recordingDate },
      paidProductPlacementDetails: { hasPaidProductPlacement: false }
    },
    media: { body: fs.createReadStream(filePath) }
  });
  const videoId = res?.data?.id;
  if (!videoId || typeof videoId !== 'string') {
    throw new Error('YouTube upload returned no video id');
  }
  return videoId;
}

/** Single videos.list status check: 'processed' | 'processing' | 'failed' | 'missing'. */
export async function checkVideoProcessingOnce(youtube, videoId) {
  const res = await youtube.videos.list({ part: ['status'], id: [videoId] });
  const item = res?.data?.items?.[0];
  if (!item) return 'missing';
  const s = item.status?.uploadStatus;
  if (s === 'processed') return 'processed';
  if (s === 'failed' || s === 'rejected') return 'failed';
  return 'processing';
}

/**
 * Poll videos.list until uploadStatus=processed. Returns false on timeout
 * (mirror stays 'uploaded'; the next run resumes instead of re-uploading).
 */
export async function waitForProcessed(youtube, videoId, { intervalMs = PROCESS_POLL_INTERVAL_MS, timeoutMs = DEFAULT_PROCESS_TIMEOUT_MS } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const state = await checkVideoProcessingOnce(youtube, videoId);
    if (state === 'processed') return true;
    if (state === 'failed') throw new Error('YouTube processing failed for the uploaded video');
    if (state === 'missing') throw new Error('YouTube video not found while waiting for processing');
    if (Date.now() >= deadline) return false;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

// ---------------------------------------------------------------------------
// Runtime — YouTube playlists (one playlist per group; see header)
// ---------------------------------------------------------------------------

/** Find a playlist by exact title on the channel (mine=true). Returns id or null. Never log the id. */
export async function resolvePlaylistId(youtube, title, cache = new Map()) {
  if (cache.has(title)) return cache.get(title);
  let pageToken;
  do {
    const res = await youtube.playlists.list({
      part: ['snippet'],
      mine: true,
      maxResults: 50,
      ...(pageToken ? { pageToken } : {})
    });
    const items = res?.data?.items ?? [];
    const hit = items.find((p) => p?.snippet?.title === title);
    if (hit?.id) {
      cache.set(title, hit.id);
      return hit.id;
    }
    pageToken = res?.data?.nextPageToken;
  } while (pageToken);
  return null;
}

/** Create the group's playlist (Unlisted, like the videos). Returns the id. Never log it. */
export async function createPlaylist(youtube, title, cache = new Map()) {
  const res = await youtube.playlists.insert({
    part: ['snippet', 'status'],
    requestBody: {
      snippet: { title, description: `Lesson recordings — ${title}` },
      status: { privacyStatus: 'unlisted' }
    }
  });
  const id = res?.data?.id;
  if (!id || typeof id !== 'string') throw new Error('YouTube playlist creation returned no id');
  cache.set(title, id);
  return id;
}

/** True when the video is already in the playlist (idempotency check, 1 quota unit). */
export async function isVideoInPlaylist(youtube, playlistId, videoId) {
  const res = await youtube.playlistItems.list({
    part: ['contentDetails'],
    playlistId,
    videoId,
    maxResults: 1
  });
  return Array.isArray(res?.data?.items) && res.data.items.length > 0;
}

export async function addVideoToPlaylist(youtube, playlistId, videoId) {
  await youtube.playlistItems.insert({
    part: ['snippet'],
    requestBody: {
      snippet: {
        playlistId,
        resourceId: { kind: 'youtube#video', videoId }
      }
    }
  });
}

/**
 * Ensure a processed video sits in its group's playlist. Creates the
 * playlist when missing; skips when the video is already there.
 * Returns { added, alreadyPresent, skipped, playlistId } — the
 * playlistId is stored on the mirror doc so the parent report can
 * link the group's YouTube playlist (2026-12-10); never logged.
 */
export async function ensureVideoInPlaylist(youtube, groupName, videoId, cache = new Map()) {
  if (!groupName) {
    log('No group name parsed from Grain title — skipping playlist step');
    return { added: false, alreadyPresent: false, skipped: true, playlistId: '' };
  }
  let playlistId = await resolvePlaylistId(youtube, groupName, cache);
  let justCreated = false;
  if (!playlistId) {
    playlistId = await createPlaylist(youtube, groupName, cache);
    log(`Created playlist for group "${groupName}"`);
    justCreated = true;
  }
  // A just-created playlist can take a few seconds to become visible to
  // playlistItems — retry 404 playlistNotFound only, ~15s apart.
  const attempts = justCreated ? PLAYLIST_PROPAGATION_ATTEMPTS : 1;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      if (await isVideoInPlaylist(youtube, playlistId, videoId)) {
        return { added: false, alreadyPresent: true, skipped: false, playlistId };
      }
      await addVideoToPlaylist(youtube, playlistId, videoId);
      return { added: true, alreadyPresent: false, skipped: false, playlistId };
    } catch (err) {
      if (justCreated && isPlaylistNotFoundError(err) && attempt < attempts) {
        log(
          `Playlist for group "${groupName}" not visible yet — retrying in ${PLAYLIST_PROPAGATION_RETRY_MS / 1000}s (attempt ${attempt}/${attempts})`
        );
        await new Promise((r) => setTimeout(r, PLAYLIST_PROPAGATION_RETRY_MS));
        continue;
      }
      throw err;
    }
  }
  // Unreachable: the loop always returns or throws.
  throw new Error('ensureVideoInPlaylist: retry loop ended without a result');
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function requireEnv(names) {
  const missing = names.filter((n) => !String(process.env[n] ?? '').trim()); // R44 whitespace-only secret
  if (missing.length) {
    throw new Error(`Missing required env var(s): ${missing.join(', ')}`);
  }
}

/**
 * The YouTube flow, extracted unchanged from the old main() (2026-12-05):
 * resume-or-upload each recording, playlist it, mark the mirror complete.
 * Returns {done, skippedMirrored, deferred, failed, uploadedThisRun,
 * stoppedByCap, retracted}.
 */
async function runYoutubeFlow({ db, FieldValue, token, withParts, budget, processTimeoutMs }) {
  const youtube = await createYouTubeClient();
  const playlistCache = new Map();

  // Daily budget state (PT day). On a Firestore hiccup, fall back to
  // per-run counting only — error detection on uploadLimitExceeded is the
  // backstop, so a failed state read must not kill the whole run.
  // S8-128: the budget day is recomputed at every upload, so a long
  // run crossing PT midnight gets the new day's budget (and counts
  // into the new day) instead of staying capped by yesterday.
  let budgetDay = ptDateString(new Date());
  let usedToday = 0;
  let dailyStateOk = false;
  try {
    const state = await readDailyUploadState(db);
    usedToday = state.ptDate === budgetDay ? state.uploadedCount : 0;
    dailyStateOk = true;
  } catch (err) {
    log(`WARNING: could not read daily upload state (${sanitizeLogText(err.message)}) — falling back to per-run budget`);
  }
  let uploadedThisRun = 0;
  const remainingToday = () => dailyBudgetRemaining({ usedToday, budget });
  const refreshBudgetDay = async () => {
    const today = ptDateString(new Date());
    if (today === budgetDay) return;
    let stored = { ptDate: '', uploadedCount: 0 };
    try {
      stored = await readDailyUploadState(db);
      dailyStateOk = true;
    } catch (err) {
      log(`WARNING: could not re-read daily upload state on day rollover (${sanitizeLogText(err.message)}) — assuming a fresh day`);
    }
    const rolled = rolloverDailyBudget({
      budgetDay, used: usedToday, today,
      storedDay: stored.ptDate, storedUsed: stored.uploadedCount
    });
    budgetDay = rolled.budgetDay;
    usedToday = rolled.used;
    log(`Daily upload budget rolled over to ${budgetDay} (used ${usedToday}/${budget})`);
  };

  let done = 0;
  let skippedMirrored = 0;
  let deferred = 0;
  let failed = 0;
  let stoppedByCap = false;
  let retracted = 0;
  // Per-recording outcome for explicit upload requests (2026-12-09):
  // 'complete' | 'already-complete' | 'removed' | 'deferred' | 'failed'.
  const outcomes = {};
  const deferRemaining = (fromIdx) => {
    for (let i = fromIdx; i < withParts.length; i++) {
      if (!outcomes[withParts[i].id]) outcomes[withParts[i].id] = 'deferred';
    }
  };

  for (let idx = 0; idx < withParts.length; idx++) {
    const rec = withParts[idx];
    const remainingInQueue = withParts.length - idx;
    let tmpPath = null;
    try {
      const mirror = await getMirror(db, rec.id);
      // P9 (fifth-pass review 2026-12-07): the teacher removed this
      // recording from the Grain library — retract the YouTube video
      // instead of (re-)uploading it. This check runs BEFORE the
      // complete-skip: a removed recording with a complete mirror must
      // still be deleted from YouTube. The `removed` flag stays on the
      // doc so the recording never re-queues; only the YouTube entry
      // is removed (a complete Dailymotion entry on the same doc
      // survives for its own flow to retract).
      if (isRemovedMirrorDoc(mirror)) {
        const videoId = resolveYoutubeVideoIdFromMirror(mirror);
        if (videoId) {
          const outcome = await deleteYouTubeVideo(youtube, videoId);
          log(`Retracting ${rec.id} ("${rec.title}" part ${rec.part}) — removed from the library; YouTube video ${outcome}`);
        } else {
          log(`Skipping ${rec.id} ("${rec.title}" part ${rec.part}) — removed from the library, no YouTube video to delete`);
        }
        await deleteYoutubeProviderEntry(db, FieldValue, rec.id);
        retracted++;
        outcomes[rec.id] = 'removed';
        continue;
      }
      if (!isStandardizedMirrorTitle(rec.grainTitle || rec.title)) {
        // Defense in depth behind the dispatcher gate: an already-uploaded
        // nonstandard video is left alone — no playlist backfill, no retry.
        log(`Ignoring ${rec.id} ("${rec.title}" part ${rec.part}) — nonstandard title, no YouTube upload or playlist`);
        skippedMirrored++;
        outcomes[rec.id] = 'ignored';
        continue;
      }
      if (isCompleteMirror(mirror)) {
        // Backfill playlistId (2026-12-10) so the parent report can
        // link the group's YouTube playlist for older mirrors too.
        if (!mirror?.providers?.youtube?.playlistId && !mirror?.playlistId && rec.groupName) {
          try {
            const pid = await resolvePlaylistId(youtube, rec.groupName, playlistCache);
            if (pid) {
              await writeMirror(db, rec.id, buildMirrorCompletionUpdate({
                playlistTitle: rec.groupName,
                playlistId: pid,
                updatedAt: FieldValue.serverTimestamp()
              }));
            }
          } catch (err) {
            log(`WARNING: playlistId backfill failed for ${rec.id}: ${sanitizeLogText(err.message)}`);
          }
        }
        log(`Skipping ${rec.id} ("${rec.title}" part ${rec.part}) — mirror already complete`);
        skippedMirrored++;
        outcomes[rec.id] = 'already-complete';
        continue;
      }
      // S7-10: terminal processing failure — stop burning the daily cap.
      if (isTerminalProcessingFailure(mirror?.providers?.youtube)) {
        log(`Skipping ${rec.id} ("${rec.title}" part ${rec.part}) — YouTube processing failed ${mirror.providers.youtube.processingAttempts} time(s), terminal`);
        failed++;
        outcomes[rec.id] = 'failed';
        continue;
      }
      // S7-17: a fresh 'uploading' marker means another run may own it.
      if (isFreshUploadingMarker(mirror?.providers?.youtube)) {
        log(`Deferring ${rec.id} ("${rec.title}" part ${rec.part}) — upload already in progress (marker)`);
        deferred++;
        outcomes[rec.id] = 'deferred';
        continue;
      }

      let videoId = null;
      if (normStatusToken(mirror?.status) === 'uploaded' && typeof mirror.youtubeVideoId === 'string' && mirror.youtubeVideoId) {
        // Resume: video exists, no re-upload (protects the daily cap).
        const state = await checkVideoProcessingOnce(youtube, mirror.youtubeVideoId);
        if (state === 'processed') {
          videoId = mirror.youtubeVideoId;
          log(`Resuming ${rec.id} ("${rec.title}" part ${rec.part}) — already uploaded and processed`);
        } else if (state === 'processing') {
          log(`Deferring ${rec.id} ("${rec.title}" part ${rec.part}) — still processing on YouTube`);
          deferred++;
          outcomes[rec.id] = 'deferred';
          continue;
        } else {
          // S7-10: record the processing failure on the entry (attempts
          // persist; terminal at the cap) instead of deleting it and
          // re-uploading forever. Other providers' entries survive —
          // merge write, YouTube fields only (H18).
          const failure = nextProcessingFailureState(mirror?.providers?.youtube);
          log(`Stale mirror for ${rec.id} (YouTube video ${state}) — processing failure ${failure.processingAttempts}/${MAX_PROCESSING_ATTEMPTS}${isTerminalProcessingFailure(failure) ? ' (terminal)' : ', re-uploading'}`);
          await writeMirror(db, rec.id, {
            status: 'failed',
            youtubeVideoId: '',
            youtubeUrl: '',
            providers: { youtube: { ...failure, videoId: '', url: '' } },
            updatedAt: FieldValue.serverTimestamp()
          });
          if (isTerminalProcessingFailure(failure)) {
            failed++;
            outcomes[rec.id] = 'failed';
            continue;
          }
          rec.processingAttempts = failure.processingAttempts;
        }
      } else if (normStatusToken(mirror?.providers?.youtube?.status) === 'uploaded' && typeof mirror.providers.youtube.videoId === 'string' && mirror.providers.youtube.videoId) {
        // Resume (nested doc v2 shape): same rule as the legacy flat shape.
        const state = await checkVideoProcessingOnce(youtube, mirror.providers.youtube.videoId);
        if (state === 'processed') {
          videoId = mirror.providers.youtube.videoId;
          log(`Resuming ${rec.id} ("${rec.title}" part ${rec.part}) — already uploaded and processed`);
        } else if (state === 'processing') {
          log(`Deferring ${rec.id} ("${rec.title}" part ${rec.part}) — still processing on YouTube`);
          deferred++;
          outcomes[rec.id] = 'deferred';
          continue;
        } else {
          // S7-10: record the processing failure on the entry (attempts
          // persist; terminal at the cap) instead of deleting it and
          // re-uploading forever. Other providers' entries survive —
          // merge write, YouTube fields only (H18).
          const failure = nextProcessingFailureState(mirror?.providers?.youtube);
          log(`Stale mirror for ${rec.id} (YouTube video ${state}) — processing failure ${failure.processingAttempts}/${MAX_PROCESSING_ATTEMPTS}${isTerminalProcessingFailure(failure) ? ' (terminal)' : ', re-uploading'}`);
          await writeMirror(db, rec.id, {
            status: 'failed',
            youtubeVideoId: '',
            youtubeUrl: '',
            providers: { youtube: { ...failure, videoId: '', url: '' } },
            updatedAt: FieldValue.serverTimestamp()
          });
          if (isTerminalProcessingFailure(failure)) {
            failed++;
            outcomes[rec.id] = 'failed';
            continue;
          }
          rec.processingAttempts = failure.processingAttempts;
        }
      }

      if (!videoId) {
        // S7-16: never mirror a session that has not ended (+grace) —
        // a partial file marked complete would never be re-uploaded.
        if (!isRecordingEnded(rec)) {
          log(`Deferring ${rec.id} ("${rec.title}" part ${rec.part}) — session not ended yet`);
          deferred++;
          outcomes[rec.id] = 'deferred';
          continue;
        }
        // Fresh upload: budget check first (oldest-first, multi-day drain).
        await refreshBudgetDay();
        if (remainingToday() <= 0) {
          log(`Daily upload budget reached (${budget}/day${dailyStateOk ? '' : ', per-run fallback'}) — ` +
            `${remainingInQueue} recording(s) deferred to the next run`);
          deferred += remainingInQueue;
          deferRemaining(idx);
          break;
        }
        // S7-17: claim the upload before downloading/inserting.
        await writeMirror(db, rec.id, buildYoutubeUploadingMarker(rec));
        tmpPath = path.join(os.tmpdir(), `grain-mirror-${rec.id}.mp4`);
        const bytes = await downloadRecording(token, rec.id, tmpPath);
        log(`Downloaded ${rec.id} ("${rec.title}" part ${rec.part}): ${(bytes / 1_000_000).toFixed(1)} MB`);
        const videoTitle = buildVideoTitle(rec, rec.part);
        const videoDesc = buildVideoDescription(videoTitle, cairoDateString(rec.startDatetime));
        videoId = await uploadToYouTube(youtube, tmpPath, {
          title: videoTitle,
          description: videoDesc,
          recordingDate: cairoDateString(rec.startDatetime)
        });
        uploadedThisRun++;
        // Count the successful insert toward today immediately, even if
        // processing later times out — the video exists and counts toward
        // the channel cap either way. Recompute the day first: an upload
        // that crossed midnight counts into the new day.
        await refreshBudgetDay();
        usedToday++;
        try {
          await incrementDailyUploadCount(db, FieldValue, budgetDay);
        } catch (err) {
          log(`WARNING: could not update daily upload state (${sanitizeLogText(err.message)})`);
        }
        // Mirror as 'uploaded' BEFORE waiting for processing (see header).
        await writeMirror(
          db,
          rec.id,
          buildMirrorDoc({
            ownerUid: OWNER_UID,
            recording: rec,
            youtubeVideoId: videoId,
            part: rec.part,
            playlistTitle: rec.groupName,
            status: 'uploaded',
            processingAttempts: rec.processingAttempts ?? mirror?.providers?.youtube?.processingAttempts,
            timestamps: {
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp()
            }
          })
        );
        const processed = await waitForProcessed(youtube, videoId, { timeoutMs: processTimeoutMs });
        if (!processed) {
          log(`Deferring ${rec.id} ("${rec.title}" part ${rec.part}) — YouTube processing not finished within timeout; mirror stays 'uploaded'`);
          deferred++;
          outcomes[rec.id] = 'deferred';
          continue;
        }
        log(`Uploaded ${rec.id} ("${rec.title}" part ${rec.part}) — processed`);
      }

      // Video is processed: playlist it, then mark the mirror complete.
      const pl = await ensureVideoInPlaylist(youtube, rec.groupName, videoId, playlistCache);
      if (pl.added) log(`Added ${rec.id} ("${rec.title}" part ${rec.part}) to playlist "${rec.groupName}"`);
      else if (pl.alreadyPresent) log(`${rec.id} already in playlist "${rec.groupName}" — skipped duplicate`);
      await writeMirror(
        db,
        rec.id,
        buildMirrorCompletionUpdate({
          playlistTitle: rec.groupName,
          playlistId: pl.playlistId,
          updatedAt: FieldValue.serverTimestamp()
        })
      );
      done++;
      outcomes[rec.id] = 'complete';
    } catch (err) {
      if (isUploadLimitError(err)) {
        log(`YouTube daily upload limit reached — ${remainingInQueue} recording(s) deferred to the next run`);
        deferred += remainingInQueue;
        deferRemaining(idx);
        stoppedByCap = true;
        break;
      }
      if (isQuotaExceededError(err)) {
        log(`YouTube API quota exceeded (quotaExceeded) — ${remainingInQueue} recording(s) deferred to the next run`);
        deferred += remainingInQueue;
        deferRemaining(idx);
        stoppedByCap = true;
        break;
      }
      if (isYouTubeAuthError(err)) {
        log(`YouTube auth/config error (${describeYouTubeError(err)}) — ${remainingInQueue} recording(s) deferred to the next run`);
        deferred += remainingInQueue;
        deferRemaining(idx);
        stoppedByCap = true;
        break;
      }
      log(`Failed ${rec.id} ("${rec.title}" part ${rec.part}): ${sanitizeLogText(err.message)}`);
      log(`YouTube error detail: ${sanitizeLogText(describeYouTubeError(err))}`);
      failed++;
      outcomes[rec.id] = 'failed';
    } finally {
      if (tmpPath) {
        try {
          fs.rmSync(tmpPath, { force: true });
        } catch {
          // Temp cleanup is best-effort; the runner disk is ephemeral.
        }
      }
    }
    if (stoppedByCap) break;
  }

  const waiting = withParts.length - done - skippedMirrored;
  log(`YouTube summary: ${done} uploaded, ${skippedMirrored} already mirrored, ` +
    `${deferred} deferred, ${failed} failed, ${retracted} retracted. Queue depth: ${waiting} recording(s) still waiting. ` +
    `Daily uploads used: ${usedToday}/${budget} (${budgetDay}).`);
  return { done, skippedMirrored, deferred, failed, uploadedThisRun, stoppedByCap, retracted, outcomes };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return 0;
  }

  // Playlist mode is finalized to "group" — anything else fails loudly here.
  const playlistMode = resolvePlaylistMode(process.env.YT_PLAYLIST_MODE);
  log(`Playlist mode: ${playlistMode} (one playlist per group)`);
  const budget = parseDailyBudget(process.env.YT_DAILY_UPLOAD_BUDGET);
  const mirrorStartDate = resolveMirrorStartDate(process.env.YT_MIRROR_START_DATE);
  const processTimeoutMs = parseProcessTimeoutMs(process.env.YT_PROCESS_TIMEOUT_MINUTES);
  const dmBudgets = parseDmDailyBudgets(process.env.DM_DAILY_VIDEO_BUDGET, process.env.DM_DAILY_SECONDS_BUDGET);
  const dmProcessTimeoutMs = parseDmProcessTimeoutMs(process.env.DM_PROCESS_TIMEOUT_MINUTES);
  const dbId = process.env.FIREBASE_DATABASE_ID?.trim() || DEFAULT_FIREBASE_DATABASE_ID;
  log(`Using Firestore database id: ${dbId}`);
  log(`Daily upload budget: ${budget} video(s)/day (YT_DAILY_UPLOAD_BUDGET)`);
  log(`YouTube start-date floor: lessons on/after ${mirrorStartDate} (Africa/Cairo) only; older backlog is skipped (YT_MIRROR_START_DATE)`);
  log(`Dailymotion daily budget: ${dmBudgets.count} video(s) / ${dmBudgets.seconds}s per Cairo day`);

  const token = process.env.GRAIN_API_TOKEN || '';
  const dryRun = args.dryRun;

  if (!token) {
    if (!dryRun) throw new Error('Missing required env var(s): GRAIN_API_TOKEN');
    log('Dry run without GRAIN_API_TOKEN: cannot list Grain; printing the plan skeleton only.');
    log(`Plan: would list Grain recordings from the last ${LIST_WINDOW_HOURS}h, oldest first, ` +
      `keep video only, skip complete mirrors, upload up to ${budget}/day to YouTube ` +
      `and up to ${dmBudgets.count} video(s) / ${dmBudgets.seconds}s per Cairo day to Dailymotion, playlist per group.`);
    return 0;
  }
  if (!dryRun) {
    requireEnv(['FIREBASE_SERVICE_ACCOUNT']);
  }

  // ---- Fetch recordings -------------------------------------------------
  let recordings;
  if (args.recordingId) {
    log(`Single-recording mode: ${args.recordingId}`);
    const rec = await fetchGrainRecordingDetails(token, args.recordingId);
    recordings = [rec];
  } else {
    const after = new Date(Date.now() - LIST_WINDOW_HOURS * 3600_000).toISOString();
    recordings = await listGrainRecordings(token, { afterDatetime: after });
    log(`Listed ${recordings.length} Grain recording(s) from the last ${LIST_WINDOW_HOURS}h`);
  }

  // ---- Filter + order + parts -------------------------------------------
  const nonVideo = recordings.filter((r) => { const m45 = String(r.mediaType || '').normalize('NFKC').trim().toLowerCase(); return m45 !== '' && m45 !== 'video'; });
  for (const r of nonVideo) {
    log(`Skipping non-video recording ${r.id} (media_type=${r.mediaType || 'unknown'})`);
  }
  const eligible = sortOldestFirst(
    recordings.filter((r) => { const m45 = String(r.mediaType || '').normalize('NFKC').trim().toLowerCase(); return m45 === '' || m45 === 'video'; })
  );
  // `let`: the live path extends this queue with the P6 mirror-doc seed
  // (recordings older than 48h) after Firestore is up.
  let withParts = eligible.map((rec) => ({
    ...rec,
    part: detectPart(rec, findSiblings(rec, eligible)),
    groupName: parseGroupNameFromTitle(rec.title)
  }));
  log(`Queue: ${withParts.length} recording(s) waiting (oldest first), ` +
    `${nonVideo.length} non-video skipped`);

  if (dryRun) {
    const { eligible: standardized, ignored: nonstandard } =
      partitionStandardizedMirrorQueue(withParts);
    for (const rec of nonstandard) {
      log(`IGNORE ${rec.id} | "${rec.title}" | nonstandard title — no upload, no playlist, no retry`);
    }
    for (const rec of standardized) {
      log(`PLAN ${rec.id} | "${rec.title}" | part ${rec.part} | ` +
        `${rec.durationSeconds}s | playlist: "${rec.groupName}"`);
    }
    log(`Dry run: no writes to YouTube, Dailymotion or Firestore. ` +
      `${standardized.length} standardized recording(s) would be processed; ` +
      `${nonstandard.length} nonstandard recording(s) ignored. ` +
      `YouTube plan: up to ${budget}/day. ` +
      `Dailymotion plan: up to ${dmBudgets.count} video(s) / ${dmBudgets.seconds}s per Cairo day. ` +
      `The live provider comes from mirror_settings/provider at run time.`);
    return 0;
  }

  // ---- Live run: Firestore + provider dispatch --------------------------
  const { db, FieldValue } = await initFirestore();

  // The provider is read fresh every run; a read failure is fatal — the
  // run cannot check mirrors without Firestore anyway.
  let settingsDoc;
  try {
    settingsDoc = await readMirrorSettings(db);
  } catch (err) {
    throw new Error(`Could not read mirror_settings/provider: ${sanitizeLogText(err.message)}`);
  }
  const dmEnvPresent = !!(String(process.env.DM_CLIENT_ID || '').trim() && String(process.env.DM_CLIENT_SECRET || '').trim()); // R45
  const provider = resolveMirrorProvider(settingsDoc, { dmEnvPresent });
  log(`Mirror provider: ${provider} (mirror_settings/provider${settingsDoc ? '' : ' — doc missing, using default'})`);

  // P6 (fifth-pass review 2026-12-07): mirror-doc seed — recordings
  // that aged out of the 48h Grain list before their mirror completed
  // (failed upload, quota, channel cap, processing timeout) re-enter
  // the queue from their mirror docs, up to Grain's 30-day retention
  // (same seed the Telegram runner has since N43). Throttled to once
  // an hour via mirror_state/seed_state — the job polls every 15 min,
  // so an unthrottled seed would cost ~96k Firestore reads/day. A
  // failed seed never kills the run: the 48h list still processes.
  // S8-54: single-recording mode must process ONLY that recording —
  // the seed backlog (and its seed-state write) is skipped entirely.
  try {
    const { seeded, throttled } = args.recordingId
      ? { seeded: [], throttled: true }
      : await maybeLoadSeededRecordings(db, FieldValue, {
          nowMs: Date.now(),
          alreadyQueuedIds: new Set(withParts.map((r) => r.id))
        });
    if (seeded.length > 0) {
      const merged = [...withParts, ...seeded];
      withParts = sortOldestFirst(merged).map((rec) => ({
        ...rec,
        // A seeded recording keeps the part stored on its mirror doc
        // (computed at write time with sibling context); only a doc
        // without a stored part is re-detected against the merged queue.
        part: positivePartShape(rec.part) ?? detectPart(rec, findSiblings(rec, merged)),
        groupName: rec.groupName || parseGroupNameFromTitle(rec.title)
      }));
      log(`Mirror-doc seed: ${seeded.length} recording(s) re-queued from mirror docs (older than 48h, incomplete or retracted-with-artifact)`);
    } else if (!throttled) {
      log('Mirror-doc seed: no incomplete recordings older than 48h');
    }
  } catch (err) {
    log(`WARNING: mirror-doc seed failed (${sanitizeLogText(err?.message || String(err))}) — continuing with the 48h Grain list only`);
  }

  // Explicit "upload to YouTube now" requests (2026-12-09): the
  // recordings-library button queues mirror_upload_requests docs; the
  // teacher's tap is the confirmation for that recording only, so it
  // joins the YouTube queue even when it aged out of the 48h list /
  // seed or would sit held as schedule-unconfirmed, and provider is
  // forced to youtube for requested recordings even when Settings
  // says Dailymotion. A failed queue read never kills the run — the
  // requests simply stay pending for the next one. Single-recording
  // mode honours only a request for the dispatched recording.
  let youtubeRequestIds = [];
  let requestedRecordings = [];
  try {
    const requestDocs = await listPendingYoutubeUploadRequests(db);
    const partitioned = partitionYoutubeUploadRequests(requestDocs, { ownerUid: OWNER_UID });
    // S7-8: terminally expire poison requests (past Grain retention /
    // attempts exhausted) so they stop filling the pending window.
    for (const exp of partitioned.expired) {
      try {
        await markYoutubeUploadRequestTerminal(db, FieldValue, exp.id, 'expired', exp.reason);
        log(`Explicit YouTube upload request expired for ${exp.id} (${exp.reason})`);
      } catch (err) {
        log(`WARNING: could not expire YouTube upload request for ${exp.id} (${sanitizeLogText(err?.message || String(err))})`);
      }
    }
    let requested = partitioned.live;
    requestedRecordings = requested;
    if (args.recordingId) {
      requested = requested.filter((r) => r.id === args.recordingId);
    }
    if (requested.length > 0) {
      withParts = applyYoutubeUploadRequests(withParts, requested);
      youtubeRequestIds = requested.map((r) => r.id);
      log(`Explicit YouTube upload request(s): ${youtubeRequestIds.length} recording(s) queued by the teacher`);
    }
  } catch (err) {
    log(`WARNING: could not read YouTube upload requests (${sanitizeLogText(err?.message || String(err))}) — continuing without them`);
  }

  // Standardized-title gate (Abdo, 2026-12-17): bare/nonstandard titles
  // do not enter YouTube/Dailymotion upload at all. Mark them terminally
  // ignored once; standardized recordings behind them continue normally.
  // This also ends an explicit request for such a recording instead of
  // leaving it pending forever. Removed-with-artifact recordings remain
  // queued only for retraction (see applyStandardizedTitleGate).
  const titleGate = await applyStandardizedTitleGate({
    db, FieldValue, recordings: withParts
  });
  withParts = titleGate.queue;
  if (titleGate.ignoredIds.length > 0 || titleGate.unmarkedIds.length > 0) {
    log(`Nonstandard-title gate: ${titleGate.ignoredIds.length} recording(s) terminally ignored` +
      (titleGate.unmarkedIds.length
        ? `, ${titleGate.unmarkedIds.length} excluded but not marked (Firestore write failed)`
        : '') +
      ' — no upload, no playlist, no queue block');
  }
  const ignoredRequestIds = youtubeRequestIds.filter((id) =>
    titleGate.ignoredIds.includes(id));
  for (const id of ignoredRequestIds) {
    try {
      await markYoutubeUploadRequestTerminal(
        db, FieldValue, id, 'expired', 'nonstandard-title'
      );
    } catch (err) {
      log(`WARNING: could not expire nonstandard-title upload request for ${id} (${sanitizeLogText(err?.message || String(err))})`);
    }
  }
  if (ignoredRequestIds.length > 0) {
    youtubeRequestIds = youtubeRequestIds.filter((id) => !ignoredRequestIds.includes(id));
    requestedRecordings = requestedRecordings.filter((rec) => !ignoredRequestIds.includes(rec.id));
  }

  // Keep the portal embed working: record the Dailymotion player id in the
  // settings doc whenever the env var is present (merge; warn, don't fail).
  if (process.env.DM_PLAYER_ID) {
    try {
      await writeMirrorSettingsPlayerId(db, process.env.DM_PLAYER_ID);
    } catch (err) {
      log(`WARNING: could not write dailymotionPlayerId to mirror_settings (${sanitizeLogText(err.message)})`);
    }
  }

  const ytCredsPresent = !!(String(process.env.YT_CLIENT_ID || '').trim() && String(process.env.YT_CLIENT_SECRET || '').trim() && String(process.env.YT_REFRESH_TOKEN || '').trim());
  const dmCredsPresent = dmEnvPresent;

  const totals = { done: 0, skippedMirrored: 0, deferred: 0, failed: 0, retracted: 0 };
  const mergeTotals = (s) => {
    totals.done += s.done;
    totals.skippedMirrored += s.skippedMirrored;
    totals.deferred += s.deferred;
    totals.failed += s.failed;
    totals.retracted += s.retracted || 0;
  };

  // Provider-independent retraction: removed docs' YouTube AND
  // Dailymotion artifacts are deleted whenever creds exist, even
  // when that provider is not selected (and before the YouTube
  // start-date floor can skip them). Handled recordings leave the
  // queue so neither flow reprocesses or double-counts them.
  const retraction = await runRemovedMirrorRetractionPass({
    db,
    FieldValue,
    recordings: withParts,
    youtubeCredsPresent: ytCredsPresent,
    dmCredsPresent
  });
  if (retraction.handledIds.length > 0) {
    const handled = new Set(retraction.handledIds);
    withParts = withParts.filter((rec) => !handled.has(rec.id));
    totals.retracted += retraction.retracted;
    totals.deferred += retraction.deferred;
    totals.failed += retraction.failed;
    log(`Retraction pass: ${retraction.retracted} removed recording(s) retracted, ` +
      `${retraction.deferred} deferred (missing creds), ${retraction.failed} failed`);
    // An explicit upload request for a removed recording is settled
    // by the retraction outcome, whichever provider is selected.
    for (const id of youtubeRequestIds.filter((rid) => handled.has(rid))) {
      const outcome = retraction.outcomes[id];
      try {
        if (outcome === 'removed') {
          await markYoutubeUploadRequestDone(db, FieldValue, id, outcome);
        } else if (outcome === 'failed') {
          const reqRec = requestedRecordings.find((r) => r.id === id);
          await recordYoutubeUploadRequestAttempt(db, FieldValue, id, (reqRec?.attempts || 0) + 1);
        }
      } catch (err) {
        log(`WARNING: could not settle YouTube upload request for removed ${id} (${sanitizeLogText(err?.message || String(err))}) — next run will re-check`);
      }
    }
    youtubeRequestIds = youtubeRequestIds.filter((id) => !handled.has(id));
    requestedRecordings = requestedRecordings.filter((rec) => !handled.has(rec.id));
  }

  // Explicit requests force the YouTube flow for the requested
  // recordings only; the rest of the queue follows the Settings
  // provider as before.
  const hasYoutubeRequests = youtubeRequestIds.length > 0;
  if (provider === 'youtube' || provider === 'both' || hasYoutubeRequests) {
    if (!ytCredsPresent) {
      if (provider === 'youtube') {
        throw new Error('Missing required env var(s): YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN');
      }
      log('WARNING: YouTube creds missing (YT_CLIENT_ID / YT_CLIENT_SECRET / YT_REFRESH_TOKEN) — skipping the YouTube side; explicit requests stay pending');
    } else {
      const ytQueueAll =
        provider === 'youtube' || provider === 'both'
          ? withParts
          : withParts.filter((r) => boolishFlag(r.explicitYoutubeRequest)); // R40
      // Start-date floor (Abdo, 2026-12-12): the automatic YouTube
      // queue starts from MIRROR_START_DATE; older backlog is skipped
      // so the daily budget goes to current lessons. Explicit teacher
      // requests are exempt (applyMirrorStartFloor keeps them), and
      // single-recording dispatch mode is a manual action, unfloored.
      const { kept: ytQueue, skipped: flooredOut } = args.recordingId
        ? { kept: ytQueueAll, skipped: [] }
        : applyMirrorStartFloor(ytQueueAll, { startDate: mirrorStartDate });
      if (flooredOut.length > 0) {
        log(`Start-date floor ${mirrorStartDate}: skipped ${flooredOut.length} pre-floor recording(s) ` +
          `(oldest ${cairoDateString(flooredOut[0].startDatetime)}, newest ${cairoDateString(flooredOut[flooredOut.length - 1].startDatetime)}) — not uploaded, not retried`);
      }
      const ytResult = await runYoutubeFlow({
        db,
        FieldValue,
        token,
        withParts: ytQueue,
        budget,
        processTimeoutMs
      });
      mergeTotals(ytResult);
      // Consume the requests this run settled; deferred/failed stay
      // pending and retry next run (mirror doc keeps it idempotent).
      if (hasYoutubeRequests) {
        const { done: consumed, keepPending } = youtubeRequestCompletion(
          ytResult.outcomes,
          youtubeRequestIds
        );
        for (const id of consumed) {
          try {
            await markYoutubeUploadRequestDone(db, FieldValue, id, ytResult.outcomes[id]);
          } catch (err) {
            log(`WARNING: could not mark YouTube upload request done for ${id} (${sanitizeLogText(err?.message || String(err))}) — next run will re-check`);
          }
        }
        if (consumed.length > 0) {
          log(`Explicit YouTube upload request(s) done: ${consumed.length}`);
        }
        // S7-8: count genuine failures toward the attempt cap;
        // cap/auth deferrals stay free.
        for (const id of keepPending) {
          if (ytResult.outcomes[id] !== 'failed') continue;
          const reqRec = requestedRecordings.find((r) => r.id === id);
          try {
            await recordYoutubeUploadRequestAttempt(db, FieldValue, id, (reqRec?.attempts || 0) + 1);
          } catch (err) {
            log(`WARNING: could not record upload-request attempt for ${id} (${sanitizeLogText(err?.message || String(err))})`);
          }
        }
        if (keepPending.length > 0) {
          log(`Explicit YouTube upload request(s) still pending: ${keepPending.length} (deferred/failed — retry next run)`);
        }
      }
    }
  }
  if (provider === 'dailymotion' || provider === 'both') {
    if (!dmCredsPresent) {
      if (provider === 'dailymotion') {
        throw new Error('Missing required env var(s): DM_CLIENT_ID, DM_CLIENT_SECRET');
      }
      log('WARNING: Dailymotion creds missing (DM_CLIENT_ID / DM_CLIENT_SECRET) — skipping the Dailymotion side');
    } else {
      mergeTotals(await runDailymotionFlow({
        db,
        FieldValue,
        grainToken: token,
        // Recordings queued ONLY by an explicit YouTube request are
        // not uploaded to Dailymotion unasked.
        // S7-14: explicit-first ordering is a YouTube priority; the
        // Dailymotion queue stays oldest-first.
        recordings: sortOldestFirst(
          provider === 'both'
            ? withParts
            : withParts.filter((r) => !r.explicitYoutubeOnly)
        ),
        countBudget: dmBudgets.count,
        secondsBudget: dmBudgets.seconds,
        processTimeoutMs: dmProcessTimeoutMs
      }));
    }
  }
  if (provider === 'both' && !ytCredsPresent && !dmCredsPresent) {
    throw new Error('Missing required env var(s): neither YouTube nor Dailymotion creds are present (need YT_CLIENT_ID/YT_CLIENT_SECRET/YT_REFRESH_TOKEN or DM_CLIENT_ID/DM_CLIENT_SECRET)');
  }

  log(`Summary (provider ${provider}): ${totals.done} uploaded, ${totals.skippedMirrored} already mirrored, ` +
    `${totals.deferred} deferred, ${totals.failed} failed, ${totals.retracted} retracted.`);
  if (totals.failed > 0) return 1;
  return 0;
}

const __filename = fileURLToPath(import.meta.url);
const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error('[mirror] FATAL:', sanitizeLogText(err?.message || String(err)));
      process.exitCode = 1;
    });
}
