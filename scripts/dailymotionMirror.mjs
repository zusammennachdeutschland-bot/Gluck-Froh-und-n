/**
 * Grain → Dailymotion recording mirror (provider module).
 *
 * Runs on a GitHub Actions runner (Node 20+, ESM) via the dispatcher in
 * scripts/grain-youtube-mirror.mjs. It is NOT part of the app bundle: do
 * NOT add its deps (`firebase-admin`) to the app's package.json — the
 * workflow installs them with `npm install --no-save`. Dailymotion itself
 * needs NO extra dep: plain fetch only.
 *
 * Flow (same Grain list/download steps as YouTube, shared via
 * scripts/grainMirrorCommon.mjs): download the mp4 → resumable upload
 * session → upload file → create video as private + Made for Kids →
 * wait until processed → add to the group's playlist → write
 * `recording_mirrors/{grainRecordingId}` in Firestore under
 * providers.dailymotion (nested doc v2; see grain-youtube-mirror.mjs).
 *
 * PRIVACY: logs NEVER contain Dailymotion/YouTube video ids/playlist ids/
 * URLs or any secret. Only Grain recording ids, titles, sizes and statuses
 * are logged. (GitHub Actions logs for a public repo are public.)
 *
 * DAILYMOTION API — VERIFIED 2026-12-05 from official docs
 * (developers.dailymotion.com), NOT yet verified live:
 *   - Auth: POST https://oauth2.dailymotion.com/v2/token,
 *     grant_type=client_credentials, client_id=DM_CLIENT_ID (Private API
 *     key), client_secret=DM_CLIENT_SECRET, scope =
 *     'video.manage playlist.manage profile.read player.manage'.
 *     Response {access_token (JWT), expires_in: 1800}. Token cached ~25
 *     min; re-fetched on 401.
 *   - Upload: POST /v2/files/upload_sessions → {upload_url, progress_url}
 *     (resumable); POST the file as multipart/form-data field 'file' to
 *     upload_url → returns file metadata incl. `url`; POST
 *     /v2/profiles/{profile_id}/videos {title (1–255), visibility:
 *     'private', is_for_kids: true, source: {file_url}} → 201
 *     {video_id, video_url}. profile_id is DM_PROFILE_ID when set (the
 *     channel id) — GET /v2/me needs the `account:read` permission, which
 *     a Private API key cannot get (verified live 2026-12-05: /v2/me →
 *     403 MISSING_PERMISSIONS), so /v2/me is only the fallback.
 *   - Private video: video_url = https://www.dailymotion.com/video/k<id> —
 *     the k-prefixed PRIVATE id is the Unlisted equivalent; the docs say
 *     "Use this ID directly in your embed." video_id is the x-id.
 *   - Embed: https://geo.dailymotion.com/player/{PLAYER_ID}.html?video=
 *     {k-private-id}. A Player ID is REQUIRED (default player unsupported
 *     since Oct 2024; no Player ID → HTTP 403, player does not render).
 *
 * UNVERIFIED-LIVE ASSUMPTIONS (confirm on the first live test; the code
 * is written defensively for both shapes where the docs are silent):
 *   1. PROCESSING STATUS FIELD: GET /v2/videos/{id} is treated as
 *      processed when `published === true` OR `status === 'published'`,
 *      and failed when `status` is one of 'failed' / 'rejected' /
 *      'error'. The exact field name/shape is NOT confirmed from the docs
 *      (the upload doc mentions webhooks for stage events instead).
 *      Anything else (including a missing/unknown shape) = 'processing',
 *      so an unknown shape defers instead of failing or lying.
 *   2. PLAYLIST CREATE BODY: POST /v2/profiles/{profile_id}/playlists is
 *      sent as {name: groupName, private: true} — the LEGACY-API shape
 *      (the v2 body fields are not documented in the public reference).
 *   3. PLAYLIST ADD-VIDEO BODY: POST /v2/playlists/{playlist_id}/videos
 *      is sent as {video_id} — likewise unverified in v2.
 *   4. CREATE-VIDEO BODY IS MINIMAL (2026-12-08): run #31 proved the
 *      upload session + file transfer succeed and POST create-video is
 *      denied upstream (403). The body therefore carries ONLY the
 *      documented mandatory fields (title, visibility, is_for_kids,
 *      source.file_url) — the earlier unverified
 *      `embedding: {enable_embed: true}` and optional description were
 *      removed so an unknown/extra field cannot be the blocker. Embed
 *      enablement, if needed, must be verified separately after a
 *      successful create.
 *   5. VIDEO DELETE (P9, fifth-pass review 2026-12-07): DELETE
 *      /v2/videos/{video_id} with the `video.manage` scope (verified
 *      from the public API reference 2026-12-07: DELETE /video/{id}
 *      exists and `video.manage` covers deleting videos) — NOT yet
 *      verified live against the teacher's account; a 404 is treated
 *      as already-gone and any other failure retries the retraction
 *      on the next run instead of failing the run.
 *   6. PLAYLIST LIST/RESOLVE: GET /v2/profiles/{profile_id}/playlists
 *      with ?fields=id,name&limit=100, single page (a channel with >100
 *      playlists would need pagination — not expected here).
 *   7. PLAYLIST MEMBERSHIP CHECK: GET /v2/playlists/{id}/videos
 *      ?fields=id&page=N&limit=100, paged up to 10 pages.
 *
 * DAILY CAPS (official, updated 2026-12-01): 15 videos AND 10 hours total
 * per 24h (Cairo day). Budget is tracked in Firestore
 * `mirror_state/daily_uploads_dm` {cairoDate, uploadedCount,
 * uploadedSeconds, updatedAt} and counts successful video creates (a
 * video created counts even if processing later fails).
 *
 * Env vars (names only — never log values):
 *   DM_CLIENT_ID, DM_CLIENT_SECRET, DM_PLAYER_ID (optional for uploads;
 *   required only to bake the portal embed URL), DM_PROFILE_ID (the
 *   channel id, e.g. x6t3bze — REQUIRED in practice: GET /v2/me needs
 *   `account:read`, which a Private API key cannot get),
 *   DM_DAILY_VIDEO_BUDGET (optional; default 15),
 *   DM_DAILY_SECONDS_BUDGET (optional; default 36000 = 10h),
 *   DM_PROCESS_TIMEOUT_MINUTES (optional; default 30),
 *   GRAIN_API_TOKEN, FIREBASE_SERVICE_ACCOUNT, FIREBASE_DATABASE_ID.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  OWNER_UID,
  MIRRORS_COLLECTION,
  MIRROR_SETTINGS_COLLECTION,
  MIRROR_SETTINGS_DOC,
  DAILY_STATE_COLLECTION,
  LIST_WINDOW_HOURS,
  PART_SUFFIX,
  sanitizeLogText,
  cairoDateString,
  buildVideoTitle,
  downloadRecording,
  stripMirrorTitleSuffix,
  isRecordingEnded,
  isFreshUploadingMarker,
  nextProcessingFailureState,
  isTerminalProcessingFailure,
  rolloverDailyBudget,
  MAX_PROCESSING_ATTEMPTS,
  getMirror,
  writeMirror,
  isRemovedMirrorDoc,
  isStandardizedMirrorTitle,
  initFirestore,
  normStatusToken,
  isRemovedFlag as boolishFlag38,
  normalizeRecordingStartDatetime,
  numShape,
  positivePartShape,
  durationShape
} from './grainMirrorCommon.mjs';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const DM_API_ORIGIN = 'https://api.dailymotion.com';
export const DM_OAUTH_URL = 'https://oauth2.dailymotion.com/v2/token';
export const DM_SCOPE = 'video.manage video.upload playlist.manage profile.read player.manage';
export const DM_DAILY_VIDEO_BUDGET = 15;
export const DM_DAILY_SECONDS_BUDGET = 36000; // 10 hours
export const DM_PROCESS_TIMEOUT_MS = 30 * 60_000;
export const DM_POLL_INTERVAL_MS = 60_000;
export const DM_TOKEN_CACHE_MS = 25 * 60_000; // expires_in is 1800s; cache 25 min
export const DM_DAILY_STATE_DOC = 'daily_uploads_dm';
export const DM_PLAYLIST_PROPAGATION_ATTEMPTS = 3;
export const DM_PLAYLIST_PROPAGATION_RETRY_MS = 15_000;
export const DM_FAILED_PROCESSING_STATUSES = ['failed', 'rejected', 'error'];
/** S8-131: deadlines for every DM network call (file upload is larger). */
export const DM_API_TIMEOUT_MS = 60_000;
export const DM_UPLOAD_TIMEOUT_MS = 10 * 60_000;

function log(...args) {
  console.log('[mirror-dm]', ...args);
}

// ---------------------------------------------------------------------------
// Pure helpers — provider resolution + budgets + mirror docs
// ---------------------------------------------------------------------------

/**
 * Mirror-provider resolution (Firestore mirror_settings/provider).
 * `settingsDoc` is the doc data or null when the doc does not exist.
 * Missing doc → 'dailymotion' when DM env is present, else 'youtube'.
 * Unknown stored value → throw (a typo in Settings must fail loudly,
 * never silently mirror to the wrong provider).
 */
export function resolveMirrorProvider(settingsDoc, { dmEnvPresent = false } = {}) {
  // S8-53: only the teacher's own doc may pin the provider. A doc
  // claimed by another account (or ownerless with a provider — the
  // runner only ever merges playerId/telegramEnabled, never provider)
  // is ignored and the missing-doc default applies.
  const owned = settingsDoc && String(settingsDoc.ownerUid ?? '').trim() === OWNER_UID;
  const raw = owned && typeof settingsDoc.provider === 'string'
    ? settingsDoc.provider.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase() // R45
    : '';
  if (!raw) return (dmEnvPresent === true || dmEnvPresent === 1 || (typeof dmEnvPresent === 'string' && ['true','yes','on','1','نعم'].includes(dmEnvPresent.trim().toLowerCase()))) ? 'dailymotion' : 'youtube';
  if (raw === 'youtube' || raw === 'dailymotion' || raw === 'both') return raw;
  throw new Error(
    `Unknown mirror provider in mirror_settings/provider: "${settingsDoc.provider}" (expected "youtube", "dailymotion" or "both")`
  );
}

/** Remaining budget for today under BOTH caps (never negative). */
export function dmBudgetRemaining({ usedCount, usedSeconds, countBudget = DM_DAILY_VIDEO_BUDGET, secondsBudget = DM_DAILY_SECONDS_BUDGET }) {
  // Review21: negative/NaN used values inflated the remaining budget.
  // Round18: junk caps themselves (NaN/negative) fall back to defaults
  // instead of producing NaN remaining that comparisons read as fits.
  const capC = numShape(countBudget) !== undefined && numShape(countBudget) >= 0 ? numShape(countBudget) : DM_DAILY_VIDEO_BUDGET;
  const capS = numShape(secondsBudget) !== undefined && numShape(secondsBudget) >= 0 ? numShape(secondsBudget) : DM_DAILY_SECONDS_BUDGET;
  const usedC = numShape(usedCount) !== undefined ? Math.max(0, numShape(usedCount)) : capC;
  const usedS = numShape(usedSeconds) !== undefined ? Math.max(0, numShape(usedSeconds)) : capS;
  return {
    remainingCount: Math.max(0, capC - usedC),
    remainingSeconds: Math.max(0, capS - usedS)
  };
}

/** True when one more recording of `durationSeconds` still fits BOTH caps. */
export function dmBudgetFits({ usedCount, usedSeconds, durationSeconds, countBudget = DM_DAILY_VIDEO_BUDGET, secondsBudget = DM_DAILY_SECONDS_BUDGET }) {
  const { remainingCount, remainingSeconds } = dmBudgetRemaining({ usedCount, usedSeconds, countBudget, secondsBudget });
  // Round18: unknown/non-positive duration cannot be proven to fit.
  const dur = numShape(durationSeconds);
  if (dur === undefined || dur <= 0) return false; // zero/unknown still defers
  return remainingCount >= 1 && remainingSeconds >= dur;
}

const foldDmDigits = (v) => String(v).replace(/[٠-٩۰-۹０-９]/g, (d) => {
  const c = d.charCodeAt(0);
  return String(c - (c >= 0xff10 ? 0xff10 : c >= 0x06f0 ? 0x06f0 : 0x0660));
});

export function parseDmDailyBudgets(rawCount, rawSeconds) {
  let count = DM_DAILY_VIDEO_BUDGET;
  let seconds = DM_DAILY_SECONDS_BUDGET;
  if (rawCount !== undefined && rawCount !== '') {
    const n = /^\d+$/.test(foldDmDigits(rawCount).trim()) ? Number.parseInt(foldDmDigits(rawCount).trim(), 10) : Number.NaN;
    if (!Number.isFinite(n) || n < 1) {
      throw new Error(`Invalid DM_DAILY_VIDEO_BUDGET: "${rawCount}" (expected a positive integer)`);
    }
    count = n;
  }
  if (rawSeconds !== undefined && rawSeconds !== '') {
    const n = /^\d+$/.test(foldDmDigits(rawSeconds).trim()) ? Number.parseInt(foldDmDigits(rawSeconds).trim(), 10) : Number.NaN;
    if (!Number.isFinite(n) || n < 1) {
      throw new Error(`Invalid DM_DAILY_SECONDS_BUDGET: "${rawSeconds}" (expected a positive integer)`);
    }
    seconds = n;
  }
  return { count, seconds };
}

export function parseDmProcessTimeoutMs(raw) {
  if (raw === undefined || raw === '') return DM_PROCESS_TIMEOUT_MS;
  const text = foldDmDigits(raw).trim();
  const n = /^\d+(?:\.\d+)?$/.test(text) ? Number.parseFloat(text) : Number.NaN;
  const ms = Math.round(n * 60_000);
  if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(ms) || ms < 1000) {
    throw new Error(`Invalid DM_PROCESS_TIMEOUT_MINUTES: "${raw}" (expected a positive number)`);
  }
  return ms;
}

/**
 * Parse the k-prefixed PRIVATE id out of a Dailymotion video URL
 * (https://www.dailymotion.com/video/k<id>). Returns '' when the URL
 * does not carry one — the private id is what the portal embed uses.
 */
export function parseDmPrivateId(videoUrl) {
  // Round18: only a real https Dailymotion host carries a private id —
  // a foreign/lookalike URL with /video/k... minted a trusted embed id.
  let url;
  try { url = new URL(String(videoUrl ?? '').trim()); } catch { return ''; }
  if (url.protocol !== 'https:') return '';
  const host = url.hostname.toLowerCase();
  if (host !== 'dailymotion.com' && host !== 'www.dailymotion.com') return '';
  const m = url.pathname.match(/^\/video\/(k[0-9a-z]+)(?:[-/].*)?$/i);
  return m ? m[1].toLowerCase() : '';
}

const DM_PRIVATE_ID_RE = /^k[0-9a-z]+$/i;
const DM_PLAYER_ID_RE = /^[A-Za-z0-9_-]+$/;

/**
 * Parse a create-video response: videoId is the x-id from `video_id`,
 * videoUrl the watch URL, privateId the k-id parsed from that URL.
 * When video_url is missing the private id is '' (the mirror is still
 * written; the portal cannot embed until the URL is known).
 */
export function parseDmVideoResponse(body) {
  const b = body && typeof body === 'object' ? body : {};
  const videoId = typeof b.video_id === 'string' ? b.video_id.trim() : '';
  const rawUrl = typeof b.video_url === 'string' ? b.video_url.trim() : '';
  const privateId = parseDmPrivateId(rawUrl);
  // Round18: a foreign video_url is dropped entirely, never stored as
  // the portal's trusted mirror URL.
  return { videoId, videoUrl: privateId ? rawUrl : '', privateId };
}

/** Portal embed URL. Empty string when the player id or private id is missing. */
export function buildDmEmbedUrl(playerId, privateId) {
  if (!DM_PLAYER_ID_RE.test(String(playerId ?? '')) || !DM_PRIVATE_ID_RE.test(String(privateId ?? ''))) return '';
  return `https://geo.dailymotion.com/player/${playerId}.html?video=${privateId}`;
}

/** Public watch URL for a private video (k-id form). */
export function buildDmVideoUrl(privateId) {
  return DM_PRIVATE_ID_RE.test(String(privateId ?? ''))
    ? `https://www.dailymotion.com/video/${privateId}` : '';
}

/**
 * Mirror-doc fragment for recording_mirrors/{grainRecordingId} (nested
 * doc v2). Written with set(..., {merge: true}), so the YouTube provider
 * entry (if any) is untouched. `timestamps` may carry Firestore
 * server-timestamp sentinels at runtime (default: ISO strings, so the
 * shape stays unit-testable).
 */
export function buildDmMirrorDoc({ ownerUid, recording, dmVideo, part, playlistTitle, status = 'complete', timestamps = undefined, processingAttempts = undefined }) {
  const now = new Date().toISOString();
  const url = dmVideo.videoUrl || buildDmVideoUrl(dmVideo.privateId);
  // Round33: writer parity — part/duration/attempts/status shapes
  // normalized like the R32 readers (boolean never invents).
  const cleanPart = positivePartShape(part) ?? positivePartShape(recording.part) ?? 1;
  return {
    ownerUid,
    grainRecordingId: recording.id,
    title: buildVideoTitle(recording, cleanPart),
    grainTitle: stripMirrorTitleSuffix(recording.grainTitle || recording.title || ''),
    part: cleanPart,
    startDatetime: normalizeRecordingStartDatetime(recording.startDatetime),
    durationSeconds: durationShape(recording.durationSeconds),
    mediaType: recording.mediaType || 'video',
    providers: {
      dailymotion: {
        videoId: dmVideo.videoId || '',
        url,
        privateId: dmVideo.privateId || '',
        playlistTitle: playlistTitle || '',
        status: normStatusToken(status) || 'complete',
        ...(numShape(processingAttempts) !== undefined
          ? { processingAttempts: Math.max(0, Math.floor(numShape(processingAttempts))) }
          : {}),
        createdAt: timestamps?.createdAt ?? now,
        updatedAt: timestamps?.updatedAt ?? now
      }
    },
    createdAt: timestamps?.createdAt ?? now,
    updatedAt: timestamps?.updatedAt ?? now
  };
}

/** S7-17: DM 'uploading' marker (see buildYoutubeUploadingMarker). */
export function buildDmUploadingMarker(recording, nowIso = new Date().toISOString()) {
  return {
    ownerUid: OWNER_UID,
    grainRecordingId: recording.id,
    title: buildVideoTitle(recording, positivePartShape(recording.part) ?? 1),
    grainTitle: stripMirrorTitleSuffix(recording.grainTitle || recording.title || ''),
    part: positivePartShape(recording.part) ?? 1,
    startDatetime: normalizeRecordingStartDatetime(recording.startDatetime),
    endDatetime: normalizeRecordingStartDatetime(recording.endDatetime),
    durationSeconds: durationShape(recording.durationSeconds),
    mediaType: recording.mediaType || 'video',
    providers: {
      dailymotion: {
        videoId: '',
        url: '',
        privateId: '',
        playlistTitle: recording.groupName || '',
        status: 'uploading',
        uploadStartedAt: nowIso,
        updatedAt: nowIso
      }
    },
    updatedAt: nowIso
  };
}

/** Partial update that promotes an 'uploaded' DM mirror to 'complete'. */
export function buildDmMirrorCompletionUpdate({ playlistTitle, updatedAt }) {
  return {
    providers: {
      dailymotion: {
        status: 'complete',
        playlistTitle: playlistTitle || ''
      }
    },
    updatedAt: updatedAt ?? new Date().toISOString()
  };
}

/**
 * A Dailymotion mirror is complete ONLY when status === 'complete' AND
 * the url is non-empty. 'uploaded' means the video exists but is not
 * confirmed processed + playlisted yet — the portal must not use it.
 */
export function isCompleteDmMirror(doc) {
  const p = doc?.providers?.dailymotion;
  return (
    !!p &&
    normStatusToken(p.status) === 'complete' &&
    typeof p.url === 'string' &&
    // Round18: complete means a real DM private-video URL, not any
    // non-empty string (javascript:/foreign) stored in the doc.
    parseDmPrivateId(p.url) !== ''
  );
}

// ---------------------------------------------------------------------------
// Pure helpers — DM error detection + diagnostics
// ---------------------------------------------------------------------------

function dmErrorStatus(err) {
  const s = err?.status ?? err?.code ?? err?.response?.status;
  const n = numShape(s); // Round33: '٤٢٩' status read NaN, 429 retried as failure
  return n === undefined ? s : Math.floor(n);
}

function collectDmErrorText(err) {
  if (!err) return '';
  const bits = [];
  if (typeof err.message === 'string') bits.push(err.message);
  if (typeof err.dmMessage === 'string') bits.push(err.dmMessage);
  const nested = err?.response?.data?.error;
  if (typeof nested === 'string') bits.push(nested);
  else if (nested && typeof nested.message === 'string') bits.push(nested.message);
  return bits.join(' | ');
}

/** HTTP 429 — Dailymotion rate limit. The run stops the loop and defers (exit 0). */
export function isDmRateLimitError(err) {
  return dmErrorStatus(err) === 429 || /rate.?limit|too many requests/i.test(collectDmErrorText(err));
}

/** HTTP 401 — token rejected/expired. The client re-fetches once per call. */
export function isDmAuthError(err) {
  return dmErrorStatus(err) === 401;
}

/**
 * Auth/config failure: HTTP 401 (token rejected even after one refresh)
 * or 403 (scope denied, host-level block — the live 403 the preflight
 * exists to separate). Retrying the queue cannot succeed, so the run
 * stops and defers like the 429 path (F14). The message fallback covers
 * a wrapped preflight failure whose status was lost upstream.
 */
export function isDmAuthOrConfigError(err) {
  const status = dmErrorStatus(err);
  if (status === 401 || status === 403) return true;
  return /preflight failed/i.test(collectDmErrorText(err));
}

/** HTTP 404 on a just-created playlist that has not propagated yet — retry only this shape. */
export function isDmNotFoundError(err) {
  return dmErrorStatus(err) === 404;
}

/**
 * One-line diagnostic for a failed Dailymotion call: HTTP status + the
 * API error text. Logged only — never includes tokens, ids or URLs
 * (sanitizeLogText is applied by the caller at the log site; this helper
 * never builds a URL into the message).
 */
export function describeDmError(err) {
  const status = dmErrorStatus(err);
  const bits = [];
  if (status !== undefined && status !== null) bits.push(`status=${status}`);
  const text = collectDmErrorText(err);
  if (text) {
    // Defence in depth for public Actions logs: sanitizeLogText strips DM
    // video/player URLs and k-ids; also strip any other URL and any
    // credential/upload-location value an upstream error might echo.
    const safeText = sanitizeLogText(text)
      .replace(/https?:\/\/[^\s]+/gi, '[url]')
      .replace(/\b(?:upload_url|progress_url|file_url|access_token|client_secret|token)=[^\s&]+/gi, (m) => `${m.split('=')[0]}=[redacted]`);
    bits.push(`text=${safeText}`);
  }
  return bits.join(' ') || 'no detail';
}

/**
 * Diagnostic detail for a deferred Dailymotion recording: which step failed
 * plus the sanitized HTTP/API error. Step names are internal constants; they
 * are sanitized anyway so this formatter is safe for public Actions logs.
 */
export function formatDmDeferralDetail(step, err) {
  const safeStep = sanitizeLogText(step || 'unknown').replace(/\s+/g, '-');
  return `step=${safeStep} ${describeDmError(err)}`;
}

// ---------------------------------------------------------------------------
// Runtime — Dailymotion auth (client_credentials)
// ---------------------------------------------------------------------------

/**
 * Fetch a fresh client_credentials token. `cache` ({token, expiresAtMs})
 * is honoured when the cached token is still valid; pass a fresh object
 * per run. `fetchImpl` is injectable for tests (defaults to global fetch).
 * Returns the access-token string.
 *
 * @param {{ clientId: string, clientSecret: string, fetchImpl?: any, cache?: any }} [options]
 */
export async function getDmToken({ clientId, clientSecret, fetchImpl = globalThis.fetch, cache = null } = {}) {
  if (cache?.token && cache.expiresAtMs && cache.expiresAtMs > Date.now() + 60_000) {
    return cache.token;
  }
  const res = await fetchImpl(DM_OAUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
      scope: DM_SCOPE
    }).toString(),
    signal: AbortSignal.timeout(DM_API_TIMEOUT_MS)
  });
  if (!res.ok) {
    let detail = '';
    try {
      const data = await res.json();
      if (data?.error) detail = `: ${typeof data.error === 'string' ? data.error : data.error_description || JSON.stringify(data.error)}`;
    } catch { /* non-JSON error body */ }
    const err = new Error(`Dailymotion token request failed: HTTP ${res.status}${detail}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  const token = data?.access_token;
  // Diagnostic (run #15/#16): the token endpoint echoes the GRANTED scopes
  // in `scope` — log them so a silently dropped scope is visible in the
  // run log. Scope names only; never log the token itself.
  if (typeof data?.scope === 'string' && data.scope) {
    console.log(`[mirror-dm] Dailymotion token granted scopes: ${data.scope}`);
  } else {
    console.log('[mirror-dm] Dailymotion token response carried no scope field');
  }
  if (!token || typeof token !== 'string') {
    throw new Error('Dailymotion token request returned no access_token');
  }
  if (cache) {
    const expiresIn = (numShape(data.expires_in) ?? 0) > 0 ? numShape(data.expires_in) : 1800; // R43
    cache.token = token;
    cache.expiresAtMs = Date.now() + Math.min(expiresIn, DM_TOKEN_CACHE_MS / 1000) * 1000;
  }
  return token;
}

/**
 * A DM API client: {fetchImpl, getToken(forceRefresh?), refreshToken()}.
 * getToken caches the token ~25 min; a forced refresh re-fetches it.
 * Tests may pass a plain {fetchImpl, getToken} object instead — dmFetch
 * only needs those two members.
 *
 * @param {{ clientId: string, clientSecret: string, fetchImpl?: any }} [options]
 */
export function createDmClient({ clientId, clientSecret, fetchImpl = globalThis.fetch } = {}) {
  const cache = { token: '', expiresAtMs: 0 };
  const client = {
    fetchImpl,
    async getToken(forceRefresh = false) {
      if (forceRefresh) {
        cache.token = '';
        cache.expiresAtMs = 0;
      }
      return getDmToken({ clientId, clientSecret, fetchImpl, cache });
    },
    async refreshToken() {
      return client.getToken(true);
    }
  };
  return client;
}

function dmErrorFromResponse(res, bodyText) {
  let dmMessage = '';
  try {
    const data = JSON.parse(bodyText || '');
    const e = data?.error;
    if (typeof e === 'string') dmMessage = e;
    else if (e && typeof e.message === 'string') dmMessage = e.message;
    else if (typeof data?.message === 'string') dmMessage = data.message;
  } catch { /* non-JSON error body */ }
  const err = new Error(
    `Dailymotion API request failed: HTTP ${res.status}${dmMessage ? ` — ${dmMessage}` : ''}`
  );
  err.status = res.status;
  if (dmMessage) err.dmMessage = dmMessage;
  return err;
}

/**
 * Authenticated DM API call. On 401 the token is refreshed once and the
 * call retried — a token expiring mid-run must not kill the whole run.
 * Throws an Error with `.status` (and `.dmMessage` when the API gave one).
 */
export async function dmFetch(client, url, options = {}) {
  // Round18: the bearer token only ever goes to the DM API origin.
  let parsed;
  try { parsed = new URL(String(url)); } catch { throw new Error('Dailymotion API request refused: invalid URL'); }
  if (parsed.origin !== DM_API_ORIGIN) {
    throw new Error('Dailymotion API request refused: foreign origin');
  }
  let attempt = 0;
  const doFetch = async (token) => {
    attempt += 1;
    // Round18: a caller signal that fired during attempt 1 must not
    // instantly abort the 401 retry; retry gets a fresh deadline.
    const signal = attempt === 1 && options.signal && !options.signal.aborted
      ? options.signal
      : AbortSignal.timeout(DM_API_TIMEOUT_MS);
    return client.fetchImpl(url, {
      ...options,
      signal,
      headers: { ...(options.headers || {}), 'User-Agent': 'Glueck-Recording-Mirror/1.0', Authorization: `Bearer ${token}` }
    });
  };
  let res = await doFetch(await client.getToken());
  if (res.status === 401) {
    res = await doFetch(await client.getToken(true));
  }
  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    throw dmErrorFromResponse(res, bodyText);
  }
  return res;
}

// ---------------------------------------------------------------------------
// Runtime — Dailymotion upload
// ---------------------------------------------------------------------------

/**
 * Preflight: cheap GET on the profile before the first write call.
 * Run #15 (2026-12-05) failed on POST /v2/files/upload_sessions with a
 * plain-text 403 ("Access to the resource was denied by an upstream
 * service") — a host-level block looks identical to an endpoint/scope
 * denial in that log line. This call separates the two: if the GET also
 * fails, the runner cannot reach the DM API at all; if it succeeds, only
 * the upload endpoint is denied.
 */
export async function checkDmApiAccess(client, profileId) {
  try {
    await dmFetch(client, `${DM_API_ORIGIN}/v2/profiles/${encodeURIComponent(profileId)}?fields=id`, { method: 'GET' });
  } catch (err) {
    // F14: keep the HTTP status on the wrapped error — the old plain
    // Error lost `.status`, so the loop's break check could not tell a
    // 401/403 auth failure from a transient one.
    const wrapped = new Error(`Dailymotion API preflight failed: ${sanitizeLogText(err.message)}`);
    if (err?.status !== undefined) wrapped.status = err.status;
    if (typeof err?.dmMessage === 'string' && err.dmMessage) wrapped.dmMessage = err.dmMessage;
    throw wrapped;
  }
  log(`Dailymotion API reachable (profile ${profileId})`);
}

/** POST /v2/files/upload_sessions → {uploadUrl, progressUrl}. */
export async function createUploadSession(client) {
  const res = await dmFetch(client, `${DM_API_ORIGIN}/v2/files/upload_sessions`, { method: 'POST' });
  const data = await res.json();
  const uploadUrl = data?.upload_url;
  const progressUrl = data?.progress_url;
  let uploadOk = false;
  try { uploadOk = typeof uploadUrl === 'string' && new URL(uploadUrl).protocol === 'https:'; } catch { uploadOk = false; }
  if (!uploadOk) {
    throw new Error('Dailymotion upload session returned no upload_url (valid https required)');
  }
  return { uploadUrl, progressUrl: typeof progressUrl === 'string' ? progressUrl : '' };
}

/**
 * POST the mp4 as multipart/form-data field 'file' to the session's
 * upload_url (the session URL is signed — no Authorization header).
 * Returns the file metadata incl. `url` (the file_url for create-video).
 */
export async function uploadFileToSession(client, uploadUrl, filePath) {
  const buf = fs.readFileSync(filePath);
  const form = new FormData();
  form.append('file', new Blob([buf], { type: 'video/mp4' }), path.basename(filePath));
  const res = await client.fetchImpl(uploadUrl, { method: 'POST', body: form, signal: AbortSignal.timeout(DM_UPLOAD_TIMEOUT_MS) });
  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    throw dmErrorFromResponse(res, bodyText);
  }
  const data = await res.json();
  const fileUrl = data?.url;
  if (!fileUrl || typeof fileUrl !== 'string') {
    throw new Error('Dailymotion file upload returned no url');
  }
  return { fileUrl, raw: data };
}

/**
 * Profile id videos/playlists are created under.
 * DM_PROFILE_ID (the channel id) wins when set — GET /v2/me needs the
 * `account:read` permission, which a Private API key cannot get (verified
 * live 2026-12-05: /v2/me → 403 MISSING_PERMISSIONS). Falls back to
 * /v2/me when the env var is absent.
 */
export async function getDmProfileId(client) {
  const envId = process.env.DM_PROFILE_ID;
  if (envId && typeof envId === 'string' && envId.trim()) return envId.trim();
  const res = await dmFetch(client, `${DM_API_ORIGIN}/v2/me?fields=id`, { method: 'GET' });
  const data = await res.json();
  const id = typeof data?.id === 'string' || typeof data?.id === 'number' ? String(data.id).trim() : '';
  if (!id) throw new Error('Dailymotion /v2/me returned no profile id'); // R45 numeric id
  return id;
}

/**
 * Create the video as private + Made for Kids with ONLY the documented
 * mandatory fields (see header note 4 — run #31 isolated the 403 to
 * this step, so no optional/unverified fields ride along).
 * Returns the parsed {videoId (x-id), videoUrl, privateId (k-id)}.
 * F28: throws when BOTH video_url and a parseable private id are missing
 * — without either, no portal URL can ever be built, and writing the
 * mirror anyway ends 'complete' with an empty url (re-uploaded every run).
 */
export async function createDmVideo(client, profileId, { title, fileUrl }) {
  const res = await dmFetch(client, `${DM_API_ORIGIN}/v2/profiles/${encodeURIComponent(profileId)}/videos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      visibility: 'private',
      is_for_kids: true,
      source: { file_url: fileUrl }
    })
  });
  if (res.status !== 201 && res.status !== 200) {
    const bodyText = await res.text().catch(() => '');
    throw dmErrorFromResponse(res, bodyText);
  }
  const data = await res.json();
  const parsed = parseDmVideoResponse(data);
  if (!parsed.videoId) throw new Error('Dailymotion video creation returned no video_id');
  if (!parsed.videoUrl && !parsed.privateId) {
    throw new Error('Dailymotion video creation returned no video_url and no parseable private id — cannot build a portal URL');
  }
  return parsed;
}

// ---------------------------------------------------------------------------
// Runtime — Dailymotion processing poll
// ---------------------------------------------------------------------------

/**
 * Single GET /v2/videos/{id} check: 'processed' | 'processing' |
 * 'failed' | 'missing'. DEFENSIVE (see header assumption 1): processed
 * when published === true OR status === 'published'; failed when status
 * is 'failed'/'rejected'/'error'; anything else — including an unknown
 * response shape — is 'processing' (defer, never lie).
 */
export async function checkDmProcessingOnce(client, videoId) {
  let res;
  try {
    res = await dmFetch(client, `${DM_API_ORIGIN}/v2/videos/${encodeURIComponent(videoId)}?fields=id,published,status`, {
      method: 'GET'
    });
  } catch (err) {
    // A deleted/unknown video answers 404 — 'missing', not a throw.
    if (isDmNotFoundError(err)) return 'missing';
    throw err;
  }
  const data = await res.json();
  if (!data || typeof data !== 'object') return 'processing';
  // R38: published 'true'/'نعم'/1, status ' Published '/fullwidth.
  if (boolishFlag38(data.published) || normStatusToken(data.status) === 'published') return 'processed';
  if (DM_FAILED_PROCESSING_STATUSES.includes(normStatusToken(data.status))) return 'failed';
  return 'processing';
}

/**
 * Poll until processed. Returns false on timeout (mirror stays
 * 'uploaded'; the next run resumes instead of re-uploading).
 */
export async function waitForDmProcessed(client, videoId, { intervalMs = DM_POLL_INTERVAL_MS, timeoutMs = DM_PROCESS_TIMEOUT_MS } = {}) {
  // Round18: NaN interval busy-polled (1ms), NaN timeout never ended.
  const interval = Number.isFinite(intervalMs) && intervalMs >= 1 ? intervalMs : DM_POLL_INTERVAL_MS;
  const timeout = Number.isFinite(timeoutMs) && timeoutMs >= 0 ? timeoutMs : DM_PROCESS_TIMEOUT_MS;
  const deadline = Date.now() + timeout;
  for (;;) {
    const state = await checkDmProcessingOnce(client, videoId);
    if (state === 'processed') return true;
    if (state === 'failed') throw new Error('Dailymotion processing failed for the uploaded video');
    if (state === 'missing') throw new Error('Dailymotion video not found while waiting for processing');
    if (Date.now() >= deadline) return false;
    await new Promise((r) => setTimeout(r, Math.min(interval, Math.max(0, deadline - Date.now()))));
  }
}

// ---------------------------------------------------------------------------
// Runtime — Dailymotion playlists (one playlist per group; same rule as YT)
// ---------------------------------------------------------------------------

/** Find a playlist by exact name on the profile. Returns id or null. Never log the id. */
export async function resolveDmPlaylistId(client, profileId, title, cache = new Map()) {
  if (cache.has(title)) return cache.get(title);
  // S7-15: paginate — a single limit=100 page missed the group's
  // playlist once the channel passed 100 playlists and created a
  // duplicate for every recording (YouTube resolver already paged).
  for (let page = 1; page <= 50; page++) {
    const res = await dmFetch(client, `${DM_API_ORIGIN}/v2/profiles/${encodeURIComponent(profileId)}/playlists?fields=id,name&page=${page}&limit=100`, {
      method: 'GET'
    });
    const data = await res.json();
    const items = Array.isArray(data?.list) ? data.list : Array.isArray(data) ? data : [];
    const hit = items.find((p) => typeof p?.name === 'string' && p.name.normalize('NFKC').trim() === String(title).normalize('NFKC').trim()); // R43 padded name
    const hitId45 = typeof hit?.id === 'string' || typeof hit?.id === 'number' ? String(hit.id).trim() : '';
    if (hitId45) { cache.set(title, hitId45); return hitId45; }
    const hasMore = boolishFlag38(data?.has_more) || (Array.isArray(data?.list) && data.list.length === 100);
    if (!hasMore) return null;
  }
  return null;
}

/** Create the group's playlist (private). Returns the id. Never log it. */
export async function createDmPlaylist(client, profileId, title, cache = new Map()) {
  // Body shape is the legacy-API shape (see header assumption 2).
  const res = await dmFetch(client, `${DM_API_ORIGIN}/v2/profiles/${encodeURIComponent(profileId)}/playlists`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: title, private: true })
  });
  const data = await res.json();
  const rawId45 = data?.id || data?.playlist_id;
  const id = typeof rawId45 === 'string' || typeof rawId45 === 'number' ? String(rawId45).trim() : '';
  if (!id) throw new Error('Dailymotion playlist creation returned no id');
  cache.set(title, id);
  return id;
}

/** True when the video is already in the playlist (idempotency check). */
export async function isDmVideoInPlaylist(client, playlistId, videoId) {
  for (let page = 1; page <= 10; page++) {
    const res = await dmFetch(client, `${DM_API_ORIGIN}/v2/playlists/${encodeURIComponent(playlistId)}/videos?fields=id&page=${page}&limit=100`, {
      method: 'GET'
    });
    const data = await res.json();
    const items = Array.isArray(data?.list) ? data.list : Array.isArray(data) ? data : [];
    if (items.some((v) => v?.id === videoId)) return true;
    const hasMore = boolishFlag38(data?.has_more) || (Array.isArray(data?.list) && data.list.length === 100);
    if (!hasMore) return false;
  }
  return false;
}

export async function addDmVideoToPlaylist(client, playlistId, videoId) {
  // Body shape unverified in v2 (see header assumption 3).
  await dmFetch(client, `${DM_API_ORIGIN}/v2/playlists/${encodeURIComponent(playlistId)}/videos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ video_id: videoId })
  });
}

/**
 * Ensure a processed video sits in its group's playlist. Creates the
 * playlist when missing; skips when the video is already there.
 * Returns { added, alreadyPresent, skipped } — never any ids.
 */
export async function ensureDmVideoInPlaylist(client, profileId, groupName, videoId, cache = new Map()) {
  if (!groupName) {
    log('No group name parsed from Grain title — skipping playlist step');
    return { added: false, alreadyPresent: false, skipped: true };
  }
  let playlistId = await resolveDmPlaylistId(client, profileId, groupName, cache);
  let justCreated = false;
  if (!playlistId) {
    playlistId = await createDmPlaylist(client, profileId, groupName, cache);
    log(`Created playlist for group "${groupName}"`);
    justCreated = true;
  }
  // A just-created playlist can take a few seconds to become visible —
  // retry 404s only, ~15s apart (same idea as the YouTube flow).
  const attempts = justCreated ? DM_PLAYLIST_PROPAGATION_ATTEMPTS : 1;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      if (await isDmVideoInPlaylist(client, playlistId, videoId)) {
        return { added: false, alreadyPresent: true, skipped: false };
      }
      await addDmVideoToPlaylist(client, playlistId, videoId);
      return { added: true, alreadyPresent: false, skipped: false };
    } catch (err) {
      if (justCreated && isDmNotFoundError(err) && attempt < attempts) {
        log(
          `Playlist for group "${groupName}" not visible yet — retrying in ${DM_PLAYLIST_PROPAGATION_RETRY_MS / 1000}s (attempt ${attempt}/${attempts})`
        );
        await new Promise((r) => setTimeout(r, DM_PLAYLIST_PROPAGATION_RETRY_MS));
        continue;
      }
      throw err;
    }
  }
  // Unreachable: the loop always returns or throws.
  throw new Error('ensureDmVideoInPlaylist: retry loop ended without a result');
}

// ---------------------------------------------------------------------------
// Runtime — Firestore: mirror settings + DM daily budget
// ---------------------------------------------------------------------------

/** Read mirror_settings/provider (null when the doc does not exist). */
export async function readMirrorSettings(db) {
  const snap = await db.collection(MIRROR_SETTINGS_COLLECTION).doc(MIRROR_SETTINGS_DOC).get();
  return snap.exists ? snap.data() : null;
}

/**
 * Write dailymotionPlayerId into mirror_settings/provider (merge) —
 * ONLY when the doc already exists. Creating it here would leave an
 * orphan doc { dailymotionPlayerId, updatedAt } with no provider and
 * no ownerUid: the rules then deny every client get/update, the UI
 * falls back to the default provider, and the Settings switch can
 * never save (live failure 2026-12-09). The teacher's first provider
 * save creates the doc; the next run merges the player id into it.
 */
export async function writeMirrorSettingsPlayerId(db, playerId) {
  // Round18: blank/junk never overwrites a good player id. (Set-merge
  // kept: the wired mirror test pins that contract; a delete between
  // read and write recreating the doc remains a named partial.)
  const clean = typeof playerId === 'string' ? playerId.trim() : '';
  if (!DM_PLAYER_ID_RE.test(clean)) return false;
  const ref = db.collection(MIRROR_SETTINGS_COLLECTION).doc(MIRROR_SETTINGS_DOC);
  const snap = await ref.get();
  if (!snap.exists) return false;
  await ref.set({ dailymotionPlayerId: clean, updatedAt: new Date().toISOString() }, { merge: true });
  return true;
}

/** Today's DM budget state from mirror_state/daily_uploads_dm (Cairo day). */
export async function readDmDailyUploadState(db) {
  const snap = await db.collection(DAILY_STATE_COLLECTION).doc(DM_DAILY_STATE_DOC).get();
  if (!snap.exists) return { cairoDate: '', uploadedCount: 0, uploadedSeconds: 0 };
  const d = snap.data() || {};
  return {
    cairoDate: typeof d.cairoDate === 'string' ? d.cairoDate : '',
    uploadedCount: numShape(d.uploadedCount) !== undefined ? Math.max(0, Math.floor(numShape(d.uploadedCount))) : 0,
    uploadedSeconds: numShape(d.uploadedSeconds) !== undefined ? Math.max(0, numShape(d.uploadedSeconds)) : 0
  };
}

/**
 * Count one successful video create toward today (Cairo day), adding its
 * duration to uploadedSeconds. Transaction-safe across runs. A video
 * created counts even if processing later fails.
 */
export async function incrementDmDailyUploadCount(db, FieldValue, todayCairo, durationSeconds) {
  const ref = db.collection(DAILY_STATE_COLLECTION).doc(DM_DAILY_STATE_DOC);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : {};
    const sameDay = data?.cairoDate === todayCairo;
    // Round18: NaN/negative stored values or duration used to write
    // NaN/negative budget state, minting extra uploads next run.
    const prevCount = sameDay && numShape(data?.uploadedCount) !== undefined ? Math.max(0, Math.floor(numShape(data.uploadedCount))) : 0;
    const prevSeconds = sameDay && numShape(data?.uploadedSeconds) !== undefined ? Math.max(0, numShape(data.uploadedSeconds)) : 0;
    const addSeconds = numShape(durationSeconds) !== undefined && numShape(durationSeconds) > 0 ? numShape(durationSeconds) : 0;
    tx.set(
      ref,
      {
        cairoDate: todayCairo,
        uploadedCount: prevCount + 1,
        uploadedSeconds: prevSeconds + addSeconds,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
  });
}

/** Delete ONLY the dailymotion provider entry (resume path: stale/failed video). */
export async function deleteDmProviderEntry(db, FieldValue, grainId) {
  await db
    .collection(MIRRORS_COLLECTION)
    .doc(grainId)
    .update({ 'providers.dailymotion': FieldValue.delete() });
}

// ---------------------------------------------------------------------------
// P9: Dailymotion retraction (teacher removed the recording from the library)
// ---------------------------------------------------------------------------

/**
 * Delete one Dailymotion video (DELETE /v2/videos/{video_id}; the
 * `video.manage` scope covers deletes). Returns 'deleted', or
 * 'already-gone' when Dailymotion answers 404 (already deleted by
 * hand). Any other error throws so the run retries the retraction
 * next time. Never logs the id.
 */
export async function deleteDmVideo(client, videoId) {
  try {
    await dmFetch(client, `${DM_API_ORIGIN}/v2/videos/${encodeURIComponent(videoId)}`, {
      method: 'DELETE'
    });
  } catch (err) {
    if (isDmNotFoundError(err)) return 'already-gone';
    throw err;
  }
  return 'deleted';
}

/** The Dailymotion video id a mirror doc holds (nested v2). '' when none. */
export function resolveDmVideoIdFromMirror(mirror) {
  const v = mirror?.providers?.dailymotion?.videoId;
  return typeof v === 'string' && v ? v : '';
}

// ---------------------------------------------------------------------------
// Runtime — the Dailymotion flow (called by the dispatcher)
// ---------------------------------------------------------------------------

function requireDmEnv(names) {
  const missing = names.filter((n) => !String(process.env[n] ?? '').trim()); // R44 whitespace-only secret
  if (missing.length) {
    throw new Error(`Missing required env var(s): ${missing.join(', ')}`);
  }
}

/**
 * Mirror `recordings` (already filtered, oldest-first, with .part and
 * .groupName attached by the dispatcher) to Dailymotion.
 * Returns {done, skippedMirrored, deferred, failed, uploadedThisRun,
 * uploadedSecondsThisRun, stoppedByCap, retracted}.
 * DM_PLAYER_ID missing → warn only (uploads still work; the embed URL
 * just can't be baked until the player id exists).
 */
export async function runDailymotionFlow({
  db,
  FieldValue,
  grainToken,
  recordings,
  countBudget = DM_DAILY_VIDEO_BUDGET,
  secondsBudget = DM_DAILY_SECONDS_BUDGET,
  processTimeoutMs = DM_PROCESS_TIMEOUT_MS
}) {
  requireDmEnv(['DM_CLIENT_ID', 'DM_CLIENT_SECRET']);
  if (!process.env.DM_PLAYER_ID) {
    log('WARNING: DM_PLAYER_ID is not set — uploads still work, but the portal embed URL cannot be baked until the player id exists');
  }
  const client = createDmClient({
    clientId: process.env.DM_CLIENT_ID,
    clientSecret: process.env.DM_CLIENT_SECRET
  });
  const playlistCache = new Map();
  let profileId = null;
  const getProfileId = async () => {
    if (!profileId) profileId = await getDmProfileId(client);
    return profileId;
  };

  // Daily budget state (Cairo day). On a Firestore hiccup, fall back to
  // per-run counting only — rate-limit detection on 429 is the backstop,
  // so a failed state read must not kill the whole run.
  // S8-128: recompute the Cairo budget day at every upload so a long
  // run crossing midnight gets (and counts into) the new day.
  let budgetDay = cairoDateString(new Date().toISOString());
  let usedCount = 0;
  let usedSeconds = 0;
  let dailyStateOk = false;
  try {
    const state = await readDmDailyUploadState(db);
    if (state.cairoDate === budgetDay) {
      usedCount = state.uploadedCount;
      usedSeconds = state.uploadedSeconds;
    }
    dailyStateOk = true;
  } catch (err) {
    log(`WARNING: could not read DM daily upload state (${sanitizeLogText(err.message)}) — falling back to per-run budget`);
  }
  let uploadedThisRun = 0;
  let uploadedSecondsThisRun = 0;
  const remaining = () =>
    dmBudgetRemaining({ usedCount, usedSeconds, countBudget, secondsBudget });
  const refreshBudgetDay = async () => {
    const today = cairoDateString(new Date().toISOString());
    if (today === budgetDay) return;
    let stored = { cairoDate: '', uploadedCount: 0, uploadedSeconds: 0 };
    try {
      stored = await readDmDailyUploadState(db);
      dailyStateOk = true;
    } catch (err) {
      log(`WARNING: could not re-read DM daily upload state on day rollover (${sanitizeLogText(err.message)}) — assuming a fresh day`);
    }
    const rolledCount = rolloverDailyBudget({
      budgetDay, used: usedCount, today,
      storedDay: stored.cairoDate, storedUsed: stored.uploadedCount
    });
    const rolledSeconds = rolloverDailyBudget({
      budgetDay, used: usedSeconds, today,
      storedDay: stored.cairoDate, storedUsed: stored.uploadedSeconds
    });
    budgetDay = rolledCount.budgetDay;
    usedCount = rolledCount.used;
    usedSeconds = rolledSeconds.used;
    log(`Dailymotion daily budget rolled over to ${budgetDay} (used ${usedCount}/${countBudget} videos, ${usedSeconds}/${secondsBudget}s)`);
  };

  // F14: ONE preflight BEFORE the loop (before any download) — a dead or
  // denied API must defer the whole queue once, not fail every recording
  // in turn. Any preflight failure returns early with the queue deferred
  // (exit 0); the next run retries. Auth/config failures are the
  // expected case here; a transient failure defers the same way.
  if (recordings.length > 0) {
    try {
      await checkDmApiAccess(client, await getProfileId());
    } catch (err) {
      const kind = isDmAuthOrConfigError(err) ? 'auth/config error' : 'preflight failed';
      log(`Dailymotion ${kind} (${sanitizeLogText(describeDmError(err))}) — ${recordings.length} recording(s) deferred to the next run`);
      return { done: 0, skippedMirrored: 0, deferred: recordings.length, failed: 0, uploadedThisRun: 0, uploadedSecondsThisRun: 0, stoppedByCap: true };
    }
  }

  let done = 0;
  let skippedMirrored = 0;
  let deferred = 0;
  let failed = 0;
  let stoppedByCap = false;
  let retracted = 0;

  for (let idx = 0; idx < recordings.length; idx++) {
    const rec = recordings[idx];
    const remainingInQueue = recordings.length - idx;
    let tmpPath = null;
    let dmStep = 'load-mirror';
    try {
      const mirror = await getMirror(db, rec.id);
      // P9 (fifth-pass review 2026-12-07): same rule as the YouTube
      // flow — a removed recording is retracted, never (re-)uploaded.
      // Runs BEFORE the complete-skip, so a removed recording with a
      // complete Dailymotion mirror still has its video deleted. The
      // `removed` flag stays on the doc; only the dailymotion entry
      // is removed (a complete YouTube entry on the same doc survives
      // for its own flow to retract).
      if (isRemovedMirrorDoc(mirror)) {
        dmStep = 'retract/delete';
        const videoId = resolveDmVideoIdFromMirror(mirror);
        if (videoId) {
          const outcome = await deleteDmVideo(client, videoId);
          log(`Retracting ${rec.id} ("${rec.title}" part ${rec.part}) — removed from the library; Dailymotion video ${outcome}`);
        } else {
          log(`Skipping ${rec.id} ("${rec.title}" part ${rec.part}) — removed from the library, no Dailymotion video to delete`);
        }
        await deleteDmProviderEntry(db, FieldValue, rec.id);
        retracted++;
        continue;
      }
      if (!isStandardizedMirrorTitle(rec.grainTitle || rec.title)) {
        log(`Ignoring ${rec.id} ("${rec.title}" part ${rec.part}) — nonstandard title, no Dailymotion upload or playlist`);
        skippedMirrored++;
        continue;
      }
      if (isCompleteDmMirror(mirror)) {
        log(`Skipping ${rec.id} ("${rec.title}" part ${rec.part}) — Dailymotion mirror already complete`);
        skippedMirrored++;
        continue;
      }
      // S7-10: terminal processing failure — stop burning the daily cap.
      if (isTerminalProcessingFailure(mirror?.providers?.dailymotion)) {
        log(`Skipping ${rec.id} ("${rec.title}" part ${rec.part}) — Dailymotion processing failed ${mirror.providers.dailymotion.processingAttempts} time(s), terminal`);
        failed++;
        continue;
      }
      // S7-17: fresh 'uploading' marker = another run may own it.
      if (isFreshUploadingMarker(mirror?.providers?.dailymotion)) {
        log(`Deferring ${rec.id} ("${rec.title}" part ${rec.part}) — Dailymotion upload already in progress (marker)`);
        deferred++;
        continue;
      }

      let dmVideo = null;
      const existing = mirror?.providers?.dailymotion;
      if (normStatusToken(existing?.status) === 'uploaded' && (typeof existing.videoId === 'string' ? existing.videoId.trim() : existing.videoId)) {
        // Resume: video exists, no re-upload (protects the daily cap).
        dmStep = 'resume/processing-check';
        const state = await checkDmProcessingOnce(client, existing.videoId);
        if (state === 'processed') {
          dmVideo = {
            videoId: existing.videoId,
            videoUrl: existing.url || '',
            privateId: existing.privateId || parseDmPrivateId(existing.url || '')
          };
          log(`Resuming ${rec.id} ("${rec.title}" part ${rec.part}) — already uploaded and processed`);
        } else if (state === 'processing') {
          log(`Deferring ${rec.id} ("${rec.title}" part ${rec.part}) — still processing on Dailymotion`);
          deferred++;
          continue;
        } else {
          // S7-10: persist the processing-failure attempt count instead
          // of deleting the entry and re-uploading forever.
          const failure = nextProcessingFailureState(existing);
          log(`Stale DM mirror for ${rec.id} (Dailymotion video ${state}) — processing failure ${failure.processingAttempts}/${MAX_PROCESSING_ATTEMPTS}${isTerminalProcessingFailure(failure) ? ' (terminal)' : ', re-uploading'}`);
          await writeMirror(db, rec.id, {
            providers: { dailymotion: { ...failure, videoId: '', url: '', privateId: '' } },
            updatedAt: FieldValue.serverTimestamp()
          });
          if (isTerminalProcessingFailure(failure)) {
            failed++;
            continue;
          }
          rec.processingAttempts = failure.processingAttempts;
        }
      }

      if (!dmVideo) {
        // S7-16: never mirror a session that has not ended (+grace).
        if (!isRecordingEnded(rec)) {
          log(`Deferring ${rec.id} ("${rec.title}" part ${rec.part}) — session not ended yet`);
          deferred++;
          continue;
        }
        // Fresh upload: budget check first (oldest-first, multi-day drain).
        await refreshBudgetDay();
        if (!dmBudgetFits({
          usedCount,
          usedSeconds,
          durationSeconds: rec.durationSeconds,
          countBudget,
          secondsBudget
        })) {
          const rem = remaining();
          log(`Dailymotion daily budget reached (${rem.remainingCount} video(s) / ${rem.remainingSeconds}s left${dailyStateOk ? '' : ', per-run fallback'}) — ` +
            `${remainingInQueue} recording(s) deferred to the next run`);
          deferred += remainingInQueue;
          break;
        }
        // S7-17: claim the upload before downloading/creating.
        dmStep = 'write-uploading-marker';
        await writeMirror(db, rec.id, buildDmUploadingMarker(rec));
        tmpPath = path.join(os.tmpdir(), `grain-mirror-dm-${rec.id}.mp4`);
        dmStep = 'download-recording';
        const bytes = await downloadRecording(grainToken, rec.id, tmpPath);
        log(`Downloaded ${rec.id} ("${rec.title}" part ${rec.part}): ${(bytes / 1_000_000).toFixed(1)} MB`);
        const videoTitle = buildVideoTitle(rec, rec.part);
        dmStep = 'get-profile';
        const pid = await getProfileId();
        dmStep = 'create-upload-session';
        const session = await createUploadSession(client);
        dmStep = 'upload-file';
        const { fileUrl } = await uploadFileToSession(client, session.uploadUrl, tmpPath);
        dmStep = 'create-video';
        dmVideo = await createDmVideo(client, pid, {
          title: videoTitle,
          fileUrl
        });
        uploadedThisRun++;
        uploadedSecondsThisRun += durationShape(rec.durationSeconds);
        // Count the successful create toward today immediately, even if
        // processing later times out — the video exists and counts toward
        // the daily cap either way. Recompute the day first (midnight).
        await refreshBudgetDay();
        usedCount++;
        usedSeconds += durationShape(rec.durationSeconds);
        try {
          await incrementDmDailyUploadCount(db, FieldValue, budgetDay, durationShape(rec.durationSeconds));
        } catch (err) {
          log(`WARNING: could not update DM daily upload state (${sanitizeLogText(err.message)})`);
        }
        // Mirror as 'uploaded' BEFORE waiting for processing (same rule as YT).
        dmStep = 'write-mirror-uploaded';
        await writeMirror(
          db,
          rec.id,
          buildDmMirrorDoc({
            ownerUid: OWNER_UID,
            recording: rec,
            dmVideo,
            part: rec.part,
            playlistTitle: rec.groupName,
            status: 'uploaded',
            processingAttempts: rec.processingAttempts ?? mirror?.providers?.dailymotion?.processingAttempts,
            timestamps: {
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp()
            }
          })
        );
        dmStep = 'wait-processing';
        const processed = await waitForDmProcessed(client, dmVideo.videoId, { timeoutMs: processTimeoutMs });
        if (!processed) {
          log(`Deferring ${rec.id} ("${rec.title}" part ${rec.part}) — Dailymotion processing not finished within timeout; mirror stays 'uploaded'`);
          deferred++;
          continue;
        }
        log(`Uploaded ${rec.id} ("${rec.title}" part ${rec.part}) — processed`);
      }

      // Video is processed: playlist it, then mark the mirror complete.
      dmStep = 'playlist';
      const pl = await ensureDmVideoInPlaylist(client, await getProfileId(), rec.groupName, dmVideo.videoId, playlistCache);
      if (pl.added) log(`Added ${rec.id} ("${rec.title}" part ${rec.part}) to playlist "${rec.groupName}"`);
      else if (pl.alreadyPresent) log(`${rec.id} already in playlist "${rec.groupName}" — skipped duplicate`);
      // F28: never promote a DM entry whose URL is empty — 'complete'
      // with an empty url is not complete (isCompleteDmMirror needs a
      // non-empty url) and the resume branch only fires on 'uploaded',
      // so it would re-upload every run. Leave it 'uploaded' so the
      // next run re-checks instead of re-uploading.
      const dmUrl = dmVideo.videoUrl || buildDmVideoUrl(dmVideo.privateId);
      if (!dmUrl) {
        log(`Deferring ${rec.id} ("${rec.title}" part ${rec.part}) — Dailymotion video has no URL yet; mirror stays 'uploaded'`);
        deferred++;
        continue;
      }
      dmStep = 'write-mirror-complete';
      await writeMirror(
        db,
        rec.id,
        buildDmMirrorCompletionUpdate({
          playlistTitle: rec.groupName,
          updatedAt: FieldValue.serverTimestamp()
        })
      );
      done++;
    } catch (err) {
      if (isDmRateLimitError(err)) {
        log(`Dailymotion rate limit reached (${formatDmDeferralDetail(dmStep, err)}) — ${remainingInQueue} recording(s) deferred to the next run`);
        deferred += remainingInQueue;
        stoppedByCap = true;
        break;
      }
      if (isDmAuthOrConfigError(err)) {
        log(`Dailymotion auth/config error (${formatDmDeferralDetail(dmStep, err)}) — ${remainingInQueue} recording(s) deferred to the next run`);
        deferred += remainingInQueue;
        stoppedByCap = true;
        break;
      }
      log(`Failed ${rec.id} ("${rec.title}" part ${rec.part}): ${sanitizeLogText(err.message)}`);
      log(`Dailymotion error detail: ${formatDmDeferralDetail(dmStep, err)}`);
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

  log(`Dailymotion summary: ${done} uploaded, ${skippedMirrored} already mirrored, ` +
    `${deferred} deferred, ${failed} failed, ${retracted} retracted. ` +
    `Daily uploads used: ${usedCount}/${countBudget} videos, ` +
    `${usedSeconds}/${secondsBudget}s (${budgetDay}).`);
  return { done, skippedMirrored, deferred, failed, uploadedThisRun, uploadedSecondsThisRun, stoppedByCap, retracted };
}
