/**
 * Grain → YouTube recording mirror (standalone runner script).
 *
 * Runs on a GitHub Actions runner (Node 20+, ESM). It is NOT part of the app
 * bundle: do NOT add its deps (`googleapis`, `firebase-admin`) to the app's
 * package.json — the workflow installs them with `npm install --no-save`.
 *
 * Flow: list new Grain recordings → download the mp4 → upload to YouTube as
 * Unlisted (Made for Kids) → wait until processed → add to the group's
 * playlist → write `recording_mirrors/{grainRecordingId}` in Firestore.
 *
 * PRIVACY: logs NEVER contain YouTube video ids/playlist ids/URLs or any
 * secret. Only Grain recording ids, titles, sizes and statuses are logged.
 * (GitHub Actions logs for a public repo are public.)
 *
 * PART RULE (see plan §11): Zoom free cuts each 60-min lesson at 40 min, so
 * a lesson has TWO Grain recordings. Each part becomes its OWN Unlisted
 * video — parts are NEVER merged into one video. Part detection:
 *   1. Same-day, same-title siblings: earlier start = part 1, later = part 2.
 *   2. Fallback (no siblings): duration >= 30 min = part 1, < 30 min = part 2.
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
 *   - Every run logs the queue depth (how many recordings are still waiting).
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
 *   FIREBASE_SERVICE_ACCOUNT (full JSON string),
 *   FIREBASE_DATABASE_ID (optional; default = the non-default DB id below),
 *   YT_DAILY_UPLOAD_BUDGET (optional; default 10 uploads/day),
 *   YT_PLAYLIST_MODE (optional; default "group"; only "group" supported),
 *   YT_PROCESS_TIMEOUT_MINUTES (optional; default 30).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const GRAIN_API_ORIGIN = 'https://api.grain.com';
export const GRAIN_API_VERSION = '2026-10-01';
export const DEFAULT_FIREBASE_DATABASE_ID =
  'ai-studio-remixgluckgerman-fc71e704-09a9-492f-82ad-623b4e7b445e';
export const OWNER_UID = 'oGDnAuh9HMYRklNcfTmlGpkyT3r1';
export const MIRRORS_COLLECTION = 'recording_mirrors';
export const DAILY_STATE_COLLECTION = 'mirror_state';
export const DAILY_STATE_DOC = 'daily_uploads';
export const YOUTUBE_CATEGORY_EDUCATION = '27';
/** Fallback part threshold: a lone recording >= 30 min is part 1, else part 2. */
export const PART_1_MIN_SECONDS = 1800;
export const DEFAULT_DAILY_UPLOAD_BUDGET = 10;
export const LIST_WINDOW_HOURS = 48;
export const PROCESS_POLL_INTERVAL_MS = 60_000;
export const DEFAULT_PROCESS_TIMEOUT_MS = 30 * 60_000;
export const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;
/** A just-created playlist can take seconds to reach the playlistItems endpoints — retry 404 playlistNotFound, 3 attempts ~15s apart. */
export const PLAYLIST_PROPAGATION_ATTEMPTS = 3;
export const PLAYLIST_PROPAGATION_RETRY_MS = 15_000;
/** Broader scope required for playlist writes (videos.insert alone needs only youtube.upload). */
export const YOUTUBE_OAUTH_SCOPE = 'https://www.googleapis.com/auth/youtube';
export const YOUTUBE_UPLOAD_ONLY_SCOPE = 'https://www.googleapis.com/auth/youtube.upload';

const PART_SUFFIX = { 1: ' — الجزء الأول', 2: ' — الجزء الثاني' };

// ---------------------------------------------------------------------------
// Logging (never log YouTube ids/URLs or secrets — see sanitizeLogText)
// ---------------------------------------------------------------------------

function log(...args) {
  console.log('[mirror]', ...args);
}

/** Strip anything that looks like a YouTube URL/video id from logged text. */
export function sanitizeLogText(text) {
  return String(text ?? '')
    .replace(/https?:\/\/[^\s]*youtube\.com\/watch\?v=[\w-]+/gi, '[youtube-url]')
    .replace(/https?:\/\/youtu\.be\/[\w-]+/gi, '[youtube-url]')
    .replace(/([?&]v=)[\w-]{11}/g, '$1[video-id]');
}

// ---------------------------------------------------------------------------
// Pure helpers — dates
// ---------------------------------------------------------------------------

/** YYYY-MM-DD in Africa/Cairo for an ISO datetime (lessons run on Cairo time). */
export function cairoDateString(isoDatetime) {
  const d = new Date(isoDatetime);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

/** YYYY-MM-DD in America/Los_Angeles (YouTube quota resets midnight PT). */
export function ptDateString(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

// ---------------------------------------------------------------------------
// Pure helpers — Grain recordings
// ---------------------------------------------------------------------------

/**
 * Normalize one raw Grain recording. Duration precedence mirrors the app
 * (src/services/grainService.ts): duration_ms → duration_seconds →
 * duration → 0. A missing duration is NEVER invented (0, per X-P2-3).
 */
export function normalizeRecording(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const durationSeconds =
    typeof r.duration_ms === 'number'
      ? Math.round(r.duration_ms / 1000)
      : typeof r.duration_seconds === 'number'
        ? r.duration_seconds
        : typeof r.duration === 'number'
          ? r.duration
          : 0;
  return {
    id: String(r.id ?? '').trim(),
    title: String(r.title ?? '').trim(),
    startDatetime: String(r.start_datetime ?? r.startDatetime ?? r.created_at ?? '').trim(),
    endDatetime: String(r.end_datetime ?? r.endDatetime ?? '').trim(),
    durationSeconds,
    mediaType: String(r.media_type ?? r.mediaType ?? '').trim().toLowerCase(),
    shareUrl: String(r.share_url ?? r.public_url ?? r.url ?? '').trim()
  };
}

function startMs(rec) {
  const t = Date.parse(rec.startDatetime || '');
  return Number.isNaN(t) ? 0 : t;
}

/** Oldest recording first — the earliest lessons upload first on a capped day. */
export function sortOldestFirst(recordings) {
  return [...recordings].sort((a, b) => startMs(a) - startMs(b));
}

/** Siblings: same Cairo calendar day + same (case-insensitive) title. */
export function findSiblings(recording, all) {
  const day = cairoDateString(recording.startDatetime);
  const title = recording.title.trim().toLowerCase();
  return (all || []).filter(
    (r) =>
      r.id !== recording.id &&
      cairoDateString(r.startDatetime) === day &&
      r.title.trim().toLowerCase() === title
  );
}

/**
 * Part detection (see header PART RULE).
 * Siblings present: earlier start = part 1, later = part 2.
 * No siblings: duration >= 30 min = part 1, < 30 min = part 2.
 * NOTE: a lone short recording is labelled part 2 by the specified fallback
 * even though it could in theory be a lesson that ended early — the
 * sibling rule is authoritative whenever both parts exist.
 */
export function detectPart(recording, siblings = []) {
  const group = [recording, ...siblings].filter(Boolean);
  if (group.length >= 2) {
    const sorted = sortOldestFirst(group);
    return sorted[0].id === recording.id ? 1 : 2;
  }
  return (recording.durationSeconds || 0) >= PART_1_MIN_SECONDS ? 1 : 2;
}

/**
 * Group name from the standardized Grain title "{Weekday} - {HH:mm} -
 * {GroupName}": everything after the second " - ". Returns '' when the
 * title does not follow the pattern (playlist step is then skipped, never
 * guessed).
 */
export function parseGroupNameFromTitle(title) {
  const parts = String(title ?? '').split(' - ');
  if (parts.length < 3) return '';
  return parts.slice(2).join(' - ').trim();
}

/** The playlist title IS the group name, exactly as in the Grain title. */
export function buildPlaylistTitle(groupName) {
  return String(groupName ?? '').trim();
}

// ---------------------------------------------------------------------------
// Pure helpers — YouTube titles / descriptions / mirror docs
// ---------------------------------------------------------------------------

/** Video title = Grain title + Cairo date + part suffix, capped at 100 chars. */
export function buildVideoTitle(recording, part) {
  const date = cairoDateString(recording.startDatetime);
  const suffix = PART_SUFFIX[part] || PART_SUFFIX[1];
  const baseTitle = recording.title || 'Grain recording';
  const base = date ? `${baseTitle} — ${date}` : baseTitle;
  const maxBase = 100 - [...suffix].length;
  const truncated = [...base].slice(0, Math.max(0, maxBase)).join('');
  return truncated + suffix;
}

/** Description = video title + date ONLY. Never any student name beyond what
 *  the Grain title itself already contains. */
export function buildVideoDescription(videoTitle, dateStr) {
  return dateStr ? `${videoTitle}\n${dateStr}` : videoTitle;
}

/**
 * Mirror doc for recording_mirrors/{grainRecordingId}.
 * `timestamps` may carry Firestore server-timestamp sentinels at runtime
 * (default: ISO strings, so the shape stays unit-testable).
 */
export function buildMirrorDoc({ ownerUid, recording, youtubeVideoId, part, playlistTitle, status = 'complete', timestamps = undefined }) {
  const now = new Date().toISOString();
  return {
    ownerUid,
    grainRecordingId: recording.id,
    youtubeVideoId,
    youtubeUrl: `https://www.youtube.com/watch?v=${youtubeVideoId}`,
    title: buildVideoTitle(recording, part),
    part,
    playlistTitle: playlistTitle || '',
    startDatetime: recording.startDatetime || '',
    durationSeconds: recording.durationSeconds || 0,
    mediaType: recording.mediaType || 'video',
    status,
    createdAt: timestamps?.createdAt ?? now,
    updatedAt: timestamps?.updatedAt ?? now
  };
}

/** Partial update that promotes an 'uploaded' mirror to 'complete'. */
export function buildMirrorCompletionUpdate({ playlistTitle, updatedAt }) {
  return {
    status: 'complete',
    playlistTitle: playlistTitle || '',
    updatedAt: updatedAt ?? new Date().toISOString()
  };
}

/** A mirror counts as done only when status is 'complete' with a video id. */
export function isCompleteMirror(doc) {
  return (
    !!doc &&
    doc.status === 'complete' &&
    typeof doc.youtubeVideoId === 'string' &&
    doc.youtubeVideoId.length > 0
  );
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
  const mode = String(raw ?? '').trim().toLowerCase() || 'group';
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
  return typeof s === 'string' ? Number.parseInt(s, 10) : s;
}

/**
 * One-line diagnostic for a failed YouTube call (auth errors especially):
 * HTTP status + the OAuth/API error code. Logged only — never includes
 * tokens, ids or URLs. Examples: "status=400 oauth=invalid_grant",
 * "status=401 reason=unauthorized".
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
  return bits.join(' ') || 'no detail';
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
 * A playlist created seconds ago is not yet visible to the playlistItems
 * endpoints — YouTube answers 404 playlistNotFound until it propagates
 * (proven by test #10: "Created playlist" then 404 on the very next call).
 * Retry only this shape, never other errors.
 */
export function isPlaylistNotFoundError(err) {
  return errorStatus(err) === 404 && /playlistnotfound/i.test(collectErrorText(err));
}

/** Remaining uploads for today under the daily budget (never negative). */
export function dailyBudgetRemaining({ usedToday, budget }) {
  return Math.max(0, budget - usedToday);
}

// ---------------------------------------------------------------------------
// Pure helpers — CLI args
// ---------------------------------------------------------------------------

export function parseArgs(argv) {
  const out = { recordingId: null, dryRun: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') {
      out.help = true;
    } else if (a === '--dry-run') {
      out.dryRun = true;
    } else if (a === '--recording-id') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error('--recording-id requires a value');
      // The workflow builds ARGS with the id in single quotes and expands it
      // unquoted, so bash passes the quotes through literally ('<id>').
      // Strip surrounding quotes/whitespace — a Grain id never contains them.
      out.recordingId = v.replace(/^['"]+|['"]+$/g, '').trim();
    } else if (a.startsWith('--recording-id=')) {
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

Mirror new Grain recordings to YouTube (Unlisted) and record the mapping
in Firestore recording_mirrors/{grainRecordingId}.

Options:
  --recording-id <id>   Mirror a single Grain recording (first live test:
                        Judy part 1, Grain id 5bc3cccf-6673-436d-b4a4-e97ddc657e49)
  --dry-run             Print the plan; make NO writes to YouTube or Firestore.
                        Lists Grain read-only only when GRAIN_API_TOKEN is set.
  --help, -h            Show this help.

Env vars:
  GRAIN_API_TOKEN, YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN,
  FIREBASE_SERVICE_ACCOUNT (full JSON string),
  FIREBASE_DATABASE_ID (optional, default ${DEFAULT_FIREBASE_DATABASE_ID}),
  YT_DAILY_UPLOAD_BUDGET (optional, default ${DEFAULT_DAILY_UPLOAD_BUDGET} uploads/day),
  YT_PLAYLIST_MODE (optional, default "group"; only "group" is supported),
  YT_PROCESS_TIMEOUT_MINUTES (optional, default 30).

Notes:
  - Uploads run oldest-first. On the YouTube daily upload cap
    (uploadLimitExceeded, HTTP 400) or API quota (quotaExceeded, HTTP 403)
    the run stops and exits 0; unmirrored recordings are picked up by
    later runs (Grain keeps them 30 days).
  - Playlist: one YouTube playlist per group, named exactly like the group
    in the Grain title. Requires the broad "youtube" OAuth scope, not just
    "youtube.upload" (see YOUTUBE_OAUTH_SCOPE in the script).
  - Logs never contain YouTube video/playlist ids or URLs.`);
}

export function parseDailyBudget(raw) {
  if (raw === undefined || raw === '') return DEFAULT_DAILY_UPLOAD_BUDGET;
  const n = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(n) || n < 1) {
    throw new Error(`Invalid YT_DAILY_UPLOAD_BUDGET: "${raw}" (expected a positive integer)`);
  }
  return n;
}

export function parseProcessTimeoutMs(raw) {
  if (raw === undefined || raw === '') return DEFAULT_PROCESS_TIMEOUT_MS;
  const n = Number.parseFloat(String(raw));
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

/** Dynamic import so the script loads without deps until a real run needs them. */
export async function loadFirebaseAdmin() {
  const adminMod = await import('firebase-admin');
  const firestoreMod = await import('firebase-admin/firestore');
  // NOTE: firebase-admin v13 removed `admin.apps` — use the modular
  // getApps()/getApp() (also present since v11), never `admin.apps`.
  return {
    admin: adminMod.default,
    getApps: adminMod.getApps,
    getApp: adminMod.getApp,
    initializeApp: adminMod.initializeApp,
    cert: adminMod.cert,
    getFirestore: firestoreMod.getFirestore,
    FieldValue: firestoreMod.FieldValue
  };
}

// ---------------------------------------------------------------------------
// Runtime — Grain API (patterns from src/server/grainServerProxy.ts)
// ---------------------------------------------------------------------------

function grainHeaders(token, extra = {}) {
  return {
    Authorization: `Bearer ${token}`,
    'Public-Api-Version': GRAIN_API_VERSION,
    Accept: 'application/json',
    ...extra
  };
}

async function grainFetchJson(url, { token, method = 'POST', body }) {
  const res = await fetch(url, {
    method,
    headers: grainHeaders(token, method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (res.status === 401) {
    throw new Error('Grain API token rejected (HTTP 401) — check GRAIN_API_TOKEN');
  }
  if (!res.ok) {
    throw new Error(`Grain API request failed: HTTP ${res.status} (${method} ${new URL(url).pathname})`);
  }
  return res.json();
}

/**
 * List recordings from the last ~48h, oldest first, cursor-paginated.
 * Response shape (as the app reads it): data.recordings (fallback data.data),
 * next page in data.cursor (fallback data.next_cursor).
 */
export async function listGrainRecordings(token, { afterDatetime }) {
  const all = [];
  let cursor = '';
  for (let page = 0; page < 50; page++) {
    const body = { filter: { after_datetime: afterDatetime } };
    if (cursor) body.cursor = cursor;
    const data = await grainFetchJson(`${GRAIN_API_ORIGIN}/_/public-api/v2/recordings`, {
      token,
      method: 'POST',
      body
    });
    const items = Array.isArray(data.recordings)
      ? data.recordings
      : Array.isArray(data.data)
        ? data.data
        : [];
    for (const raw of items) {
      const rec = normalizeRecording(raw);
      if (rec.id) all.push(rec);
    }
    const next =
      typeof data.cursor === 'string' && data.cursor.trim()
        ? data.cursor.trim()
        : typeof data.next_cursor === 'string' && data.next_cursor.trim()
          ? data.next_cursor.trim()
          : '';
    if (!next) break;
    cursor = next;
  }
  return sortOldestFirst(all);
}

/**
 * Details for one recording (single-recording mode).
 * Grain has no working single-recording endpoint for this token (POST and GET
 * /recordings/{id} both 404, live runs #1/#3, 2026-12-05), so resolve the id
 * through the list endpoint, which is proven to work: 48h window first,
 * then 30 days (Grain free-plan history). Logs the counts so a miss is
 * diagnosable from the run log.
 */
export async function fetchGrainRecordingDetails(token, recordingId) {
  for (const windowHours of [LIST_WINDOW_HOURS, 30 * 24]) {
    const after = new Date(Date.now() - windowHours * 3600_000).toISOString();
    const all = await listGrainRecordings(token, { afterDatetime: after });
    log(`Single-recording lookup: listed ${all.length} recording(s) from the last ${windowHours}h`);
    const found = all.find((r) => r.id === recordingId);
    if (found) return found;
  }
  throw new Error(`Grain recording not found: ${recordingId}`);
}

/**
 * Download via GET /_/public-api/v2/recordings/:id/download.
 * The endpoint redirects to a signed file URL (like curl -L), so redirects
 * are followed MANUALLY and the Authorization header is NEVER forwarded to
 * the redirect target (same rule as the app's proxy).
 */
export async function downloadRecording(token, recordingId, destPath) {
  let url = `${GRAIN_API_ORIGIN}/_/public-api/v2/recordings/${encodeURIComponent(recordingId)}/download`;
  let headers = grainHeaders(token);
  for (let hop = 0; hop <= 5; hop++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
    let res;
    try {
      res = await fetch(url, {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeoutId);
    }
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get('location');
      if (!location) throw new Error(`Grain download redirect without Location (recording ${recordingId})`);
      url = new URL(location, url).toString();
      headers = {}; // never forward Authorization to the signed-URL host
      continue;
    }
    if (res.status === 401) {
      throw new Error('Grain API token rejected (HTTP 401) — check GRAIN_API_TOKEN');
    }
    if (res.status !== 200 && res.status !== 206) {
      throw new Error(`Grain download failed: HTTP ${res.status} (recording ${recordingId})`);
    }
    if (!res.body) throw new Error(`Grain download returned an empty body (recording ${recordingId})`);
    const fileStream = fs.createWriteStream(destPath);
    await pipeline(Readable.fromWeb(res.body), fileStream);
    return fs.statSync(destPath).size;
  }
  throw new Error(`Grain download: too many redirects (recording ${recordingId})`);
}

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
 * Returns { added, alreadyPresent, skipped } — never any ids.
 */
export async function ensureVideoInPlaylist(youtube, groupName, videoId, cache = new Map()) {
  if (!groupName) {
    log('No group name parsed from Grain title — skipping playlist step');
    return { added: false, alreadyPresent: false, skipped: true };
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
        return { added: false, alreadyPresent: true, skipped: false };
      }
      await addVideoToPlaylist(youtube, playlistId, videoId);
      return { added: true, alreadyPresent: false, skipped: false };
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
// Runtime — Firestore (firebase-admin; non-default DB id like the app)
// ---------------------------------------------------------------------------

export async function initFirestore() {
  const { getApps, getApp, initializeApp, cert, getFirestore, FieldValue } = await loadFirebaseAdmin();
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '');
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON');
  }
  if (!getApps().length) {
    initializeApp({ credential: cert(serviceAccount) });
  }
  const dbId = process.env.FIREBASE_DATABASE_ID?.trim() || DEFAULT_FIREBASE_DATABASE_ID;
  log(`Using Firestore database id: ${dbId}`);
  const db = getFirestore(getApp(), dbId);
  return { db, FieldValue };
}

export async function getMirror(db, grainId) {
  const snap = await db.collection(MIRRORS_COLLECTION).doc(grainId).get();
  return snap.exists ? snap.data() : null;
}

export async function writeMirror(db, grainId, doc) {
  await db.collection(MIRRORS_COLLECTION).doc(grainId).set(doc, { merge: true });
}

export async function deleteMirror(db, grainId) {
  await db.collection(MIRRORS_COLLECTION).doc(grainId).delete();
}

/** Today's upload count from mirror_state/daily_uploads (PT calendar day). */
export async function readDailyUploadState(db) {
  const snap = await db.collection(DAILY_STATE_COLLECTION).doc(DAILY_STATE_DOC).get();
  if (!snap.exists) return { ptDate: '', uploadedCount: 0 };
  const d = snap.data() || {};
  return {
    ptDate: typeof d.ptDate === 'string' ? d.ptDate : '',
    uploadedCount: typeof d.uploadedCount === 'number' ? d.uploadedCount : 0
  };
}

/** Count one successful videos.insert toward today (PT day). Transaction-safe across runs. */
export async function incrementDailyUploadCount(db, FieldValue, todayPt) {
  const ref = db.collection(DAILY_STATE_COLLECTION).doc(DAILY_STATE_DOC);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : {};
    const count =
      data?.ptDate === todayPt && typeof data?.uploadedCount === 'number'
        ? data.uploadedCount + 1
        : 1;
    tx.set(ref, { ptDate: todayPt, uploadedCount: count, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function requireEnv(names) {
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length) {
    throw new Error(`Missing required env var(s): ${missing.join(', ')}`);
  }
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
  const processTimeoutMs = parseProcessTimeoutMs(process.env.YT_PROCESS_TIMEOUT_MINUTES);
  const dbId = process.env.FIREBASE_DATABASE_ID?.trim() || DEFAULT_FIREBASE_DATABASE_ID;
  log(`Using Firestore database id: ${dbId}`);
  log(`Daily upload budget: ${budget} video(s)/day (YT_DAILY_UPLOAD_BUDGET)`);

  const token = process.env.GRAIN_API_TOKEN || '';
  const dryRun = args.dryRun;

  if (!token) {
    if (!dryRun) throw new Error('Missing required env var(s): GRAIN_API_TOKEN');
    log('Dry run without GRAIN_API_TOKEN: cannot list Grain; printing the plan skeleton only.');
    log(`Plan: would list Grain recordings from the last ${LIST_WINDOW_HOURS}h, oldest first, ` +
      `keep video only, skip complete mirrors, upload up to ${budget}/day, playlist per group.`);
    return 0;
  }
  if (!dryRun) {
    requireEnv(['YT_CLIENT_ID', 'YT_CLIENT_SECRET', 'YT_REFRESH_TOKEN', 'FIREBASE_SERVICE_ACCOUNT']);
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
  const nonVideo = recordings.filter((r) => r.mediaType !== '' && r.mediaType !== 'video');
  for (const r of nonVideo) {
    log(`Skipping non-video recording ${r.id} (media_type=${r.mediaType || 'unknown'})`);
  }
  const eligible = sortOldestFirst(
    recordings.filter((r) => r.mediaType === '' || r.mediaType === 'video')
  );
  const withParts = eligible.map((rec) => ({
    ...rec,
    part: detectPart(rec, findSiblings(rec, eligible)),
    groupName: parseGroupNameFromTitle(rec.title)
  }));
  log(`Queue: ${withParts.length} recording(s) waiting (oldest first), ` +
    `${nonVideo.length} non-video skipped`);

  if (dryRun) {
    for (const rec of withParts) {
      log(`PLAN ${rec.id} | "${rec.title}" | part ${rec.part} | ` +
        `${rec.durationSeconds}s | playlist: "${rec.groupName || '(none — title has no group)'}"`);
    }
    log(`Dry run: no writes to YouTube or Firestore. ` +
      `${withParts.length} recording(s) would be processed (budget ${budget}/day).`);
    return 0;
  }

  // ---- Live run: Firestore + YouTube ------------------------------------
  const { db, FieldValue } = await initFirestore();
  const youtube = await createYouTubeClient();
  const playlistCache = new Map();

  // Daily budget state (PT day). On a Firestore hiccup, fall back to
  // per-run counting only — error detection on uploadLimitExceeded is the
  // backstop, so a failed state read must not kill the whole run.
  const todayPt = ptDateString(new Date());
  let usedToday = 0;
  let dailyStateOk = false;
  try {
    const state = await readDailyUploadState(db);
    usedToday = state.ptDate === todayPt ? state.uploadedCount : 0;
    dailyStateOk = true;
  } catch (err) {
    log(`WARNING: could not read daily upload state (${sanitizeLogText(err.message)}) — falling back to per-run budget`);
  }
  let uploadedThisRun = 0;
  const remainingToday = () => dailyBudgetRemaining({ usedToday: usedToday + uploadedThisRun, budget });

  let done = 0;
  let skippedMirrored = 0;
  let deferred = 0;
  let failed = 0;
  let stoppedByCap = false;

  for (let idx = 0; idx < withParts.length; idx++) {
    const rec = withParts[idx];
    const remainingInQueue = withParts.length - idx;
    let tmpPath = null;
    try {
      const mirror = await getMirror(db, rec.id);
      if (isCompleteMirror(mirror)) {
        log(`Skipping ${rec.id} ("${rec.title}" part ${rec.part}) — mirror already complete`);
        skippedMirrored++;
        continue;
      }

      let videoId = null;
      if (mirror?.status === 'uploaded' && typeof mirror.youtubeVideoId === 'string' && mirror.youtubeVideoId) {
        // Resume: video exists, no re-upload (protects the daily cap).
        const state = await checkVideoProcessingOnce(youtube, mirror.youtubeVideoId);
        if (state === 'processed') {
          videoId = mirror.youtubeVideoId;
          log(`Resuming ${rec.id} ("${rec.title}" part ${rec.part}) — already uploaded and processed`);
        } else if (state === 'processing') {
          log(`Deferring ${rec.id} ("${rec.title}" part ${rec.part}) — still processing on YouTube`);
          deferred++;
          continue;
        } else {
          log(`Stale mirror for ${rec.id} (YouTube video ${state}) — removing mirror and re-uploading`);
          await deleteMirror(db, rec.id);
        }
      }

      if (!videoId) {
        // Fresh upload: budget check first (oldest-first, multi-day drain).
        if (remainingToday() <= 0) {
          log(`Daily upload budget reached (${budget}/day${dailyStateOk ? '' : ', per-run fallback'}) — ` +
            `${remainingInQueue} recording(s) deferred to the next run`);
          deferred += remainingInQueue;
          break;
        }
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
        // the channel cap either way.
        try {
          await incrementDailyUploadCount(db, FieldValue, todayPt);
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
          updatedAt: FieldValue.serverTimestamp()
        })
      );
      done++;
    } catch (err) {
      if (isUploadLimitError(err)) {
        log(`YouTube daily upload limit reached — ${remainingInQueue} recording(s) deferred to the next run`);
        deferred += remainingInQueue;
        stoppedByCap = true;
        break;
      }
      if (isQuotaExceededError(err)) {
        log(`YouTube API quota exceeded (quotaExceeded) — ${remainingInQueue} recording(s) deferred to the next run`);
        deferred += remainingInQueue;
        stoppedByCap = true;
        break;
      }
      log(`Failed ${rec.id} ("${rec.title}" part ${rec.part}): ${sanitizeLogText(err.message)}`);
      log(`YouTube error detail: ${sanitizeLogText(describeYouTubeError(err))}`);
      failed++;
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
  log(`Summary: ${done} uploaded, ${skippedMirrored} already mirrored, ` +
    `${deferred} deferred, ${failed} failed. Queue depth: ${waiting} recording(s) still waiting. ` +
    `Daily uploads used: ${usedToday + uploadedThisRun}/${budget}.`);
  if (failed > 0) return 1;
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
