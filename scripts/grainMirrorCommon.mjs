/**
 * Shared Grain-mirror helpers (Grain → YouTube / Dailymotion).
 *
 * Split out of scripts/grain-youtube-mirror.mjs when the Dailymotion
 * provider was added (2026-12-05) so both provider scripts share ONE copy
 * of the Grain list/download logic, the title/part rules, the Firestore
 * mirror helpers and the log sanitizer — instead of drifting apart.
 *
 * This module is IMPORT-TIME dependency-free: firebase-admin is only
 * loaded dynamically inside loadFirebaseAdmin()/initFirestore(), so unit
 * tests and --help work without any runtime deps installed.
 *
 * Imported by:
 *   - scripts/grain-youtube-mirror.mjs (re-exports everything, so existing
 *     test imports from that path keep working)
 *   - scripts/dailymotionMirror.mjs
 *
 * PRIVACY: logs NEVER contain YouTube/Dailymotion video ids/playlist ids/
 * URLs or any secret. Only Grain recording ids, titles, sizes and statuses
 * are logged. (GitHub Actions logs for a public repo are public.)
 */

import fs from 'node:fs';
import path from 'node:path';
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
export const MIRROR_UPLOAD_REQUESTS_COLLECTION = 'mirror_upload_requests';
export const MIRROR_SETTINGS_COLLECTION = 'mirror_settings';
export const MIRROR_SETTINGS_DOC = 'provider';
export const DAILY_STATE_COLLECTION = 'mirror_state';
export const DAILY_STATE_DOC = 'daily_uploads';
/** Retained for compatibility (re-exported by the provider scripts and
 * pinned by tests); part detection no longer uses a duration threshold —
 * see detectPart. */
export const PART_1_MIN_SECONDS = 1800;
export const LIST_WINDOW_HOURS = 48;
export const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;
/**
 * P6 (fifth-pass review 2026-12-07): the mirror-doc seed window. Grain
 * keeps recordings 30 days, so a mirror doc whose recording never
 * completed stays retryable for 30 days — the same window the Telegram
 * runner's N43 seed uses (SEED_WINDOW_DAYS = 30 there). The seed lists
 * up to MIRROR_SEED_LIMIT docs and runs at most once an hour
 * (MIRROR_SEED_INTERVAL_MS, tracked in mirror_state/seed_state): the
 * YT/DM job polls every 15 min, so an unthrottled 1000-doc seed would
 * cost ~96k Firestore reads/day; throttled it costs the same ~24k/day
 * as Telegram's hourly 1000-doc seed, with full 30-day coverage.
 */
export const MIRROR_SEED_WINDOW_DAYS = 30;
export const MIRROR_SEED_LIMIT = 1000;
export const MIRROR_SEED_INTERVAL_MS = 60 * 60_000;
export const MIRROR_SEED_STATE_DOC = 'seed_state';

export const PART_SUFFIX = { 1: ' — الجزء الأول', 2: ' — الجزء الثاني', 3: ' — الجزء الثالث' };
/** S8-129: suffix for ANY positive part (4+ numeric — the old map
 * silently relabelled part 4 as part 1). Invalid part keeps part 1. */
export function partSuffix(part) {
  if (PART_SUFFIX[part]) return PART_SUFFIX[part];
  return Number.isInteger(part) && part > 3 ? ` — الجزء ${part}` : PART_SUFFIX[1];
}
/** S8-131: every Grain/DM API call gets a deadline (download has its own). */
export const GRAIN_API_TIMEOUT_MS = 60_000;
/** S7-16: a finished session must be this old before mirroring (Telegram parity). */
export const SESSION_GRACE_MINUTES = 5;
/** S7-10: processing-failure re-uploads cap; then status 'failed' is terminal. */
export const MAX_PROCESSING_ATTEMPTS = 3;
/** S7-8: explicit upload-request genuine-failure cap before terminal expiry. */
export const MAX_UPLOAD_REQUEST_ATTEMPTS = 5;
/** S7-17: an 'uploading' marker younger than this defers (another run may own it). */
export const UPLOADING_STALE_MS = 30 * 60_000;

// ---------------------------------------------------------------------------
// Logging (never log provider ids/URLs or secrets — see sanitizeLogText)
// ---------------------------------------------------------------------------

/**
 * Strip anything that looks like a YouTube or Dailymotion URL/video id
 * from logged text.
 * Dailymotion: strips dailymotion.com/video/<id> URLs, geo player embed
 * URLs (?video=<k-id>), and bare k-ids (a `k` followed by 5+ alphanumerics
 * containing at least one digit — the digit requirement keeps ordinary
 * words such as "kinder" intact).
 * YouTube: also strips bare playlist ids (PL… / UU… prefixes are
 * YouTube-only) and bare 11-char video ids. A bare video id is only
 * stripped when it looks like an id, not a word: 11 chars containing at
 * least one digit AND at least one uppercase letter, `_` or `-` — plain
 * 11-letter words such as "Dailymotion" survive, and the `[youtube-url]`
 * / `[playlist-id]` markers this function itself writes contain no digit
 * so a second pass never mangles them.
 */
export function sanitizeLogText(text) {
  return String(text ?? '')
    .replace(/https?:\/\/[^\s]*youtube\.com\/watch\?v=[\w-]+/gi, '[youtube-url]')
    // CrossC: nocookie embeds and /v/ /clip/ shapes leaked the id too.
    .replace(/https?:\/\/[^\s]*youtube(?:-nocookie)?\.com\/(?:shorts|live|embed|v|clip)\/[\w-]+/gi, '[youtube-url]')
    .replace(/https?:\/\/dai\.ly\/[\w-]+/gi, '[dailymotion-url]')
    .replace(/https?:\/\/youtu\.be\/[\w-]+/gi, '[youtube-url]')
    .replace(/([?&]v=)[\w-]{11}/g, '$1[video-id]')
    .replace(/https?:\/\/[^\s]*dailymotion\.com\/(?:video|embed\/video)\/[\w-]+/gi, '[dailymotion-url]')
    .replace(/https?:\/\/[^\s]*dailymotion\.com\/player\/[^\s]*/gi, '[dailymotion-url]')
    .replace(/([?&]video=)k[0-9a-z]+/gi, '$1[k-id]')
    .replace(/\bk(?=[0-9a-z]*\d)[0-9a-z]{5,}\b/gi, '[dm-video-id]')
    .replace(/\b(?:PL|UU)[A-Za-z0-9_-]{10,}\b/g, '[playlist-id]')
    .replace(/\b[A-Za-z0-9_-]{11}\b/g, (tok) =>
      /\d/.test(tok) && /[A-Z_-]/.test(tok) ? '[video-id]' : tok
    );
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

/**
 * S8-128: daily-budget day rollover for a long run crossing midnight.
 * Same day → keep the in-memory used count. New day → adopt the stored
 * count only when the stored state is already for the new day (another
 * run may have uploaded after midnight), else 0. Pure for tests; the
 * flows re-read Firestore state and pass it in on rollover.
 */
export function rolloverDailyBudget({ budgetDay, used, today, storedDay = '', storedUsed = 0 }) {
  // CrossC: the same-day branch returned `used` raw — a NaN/negative
  // in-memory count made every budget comparison pass all day.
  if (!today || today === budgetDay) {
    return {
      budgetDay,
      used: Number.isFinite(used) ? Math.max(0, Math.floor(used)) : 0,
      rolledOver: false
    };
  }
  return {
    budgetDay: today,
    // Review21: NaN/negative stored count made the budget check
    // pass forever (NaN comparisons) — sanitize to a real count.
    used: storedDay === today && Number.isFinite(storedUsed) ? Math.max(0, Math.floor(storedUsed)) : 0,
    rolledOver: true
  };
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
  // CrossC: a NaN/negative duration_ms used to shadow a valid
  // duration_seconds — take the first usable value in precedence order.
  const candidates = [
    typeof r.duration_ms === 'number' ? Math.round(r.duration_ms / 1000) : NaN,
    typeof r.duration_seconds === 'number' ? r.duration_seconds : NaN,
    typeof r.duration === 'number' ? r.duration : NaN
  ];
  // Review21: NaN/negative duration poisoned budget/part math.
  const durationSeconds = candidates.find((d) => Number.isFinite(d) && d > 0) || 0;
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

/** Max start-to-start gap between consecutive segments of one lesson. */
export const SIBLING_MAX_GAP_MINUTES = 120;

/**
 * Siblings: same (case-insensitive) title AND in the same time cluster
 * (Review20 army20 #4). The old same-Cairo-day rule numbered a makeup /
 * second lesson later the same day as "part 2" of the morning lesson,
 * and split a 23:30 lesson whose part 2 starts after midnight into two
 * "part 1"s. Segments of one lesson start within
 * SIBLING_MAX_GAP_MINUTES of the previous segment (the app library's
 * 15-120 min plausibility window); anything farther is a separate
 * lesson, judged by the lone-recording offset rule. The cluster may
 * cross Cairo midnight when the gap fits.
 */
export function clusterSiblings(recording, candidates) {
  const group = [recording, ...(candidates || [])].filter(Boolean);
  const sorted = sortOldestFirst(group);
  const idx = sorted.findIndex((r) => r.id === recording.id);
  if (idx < 0) return [];
  const maxGapMs = SIBLING_MAX_GAP_MINUTES * 60 * 1000;
  const linked = (a, b) => {
    const gap = startMs(b) - startMs(a);
    // Unparseable start (0): keep the legacy pairing, never split blind.
    return !startMs(a) || !startMs(b) || (gap >= 0 && gap <= maxGapMs);
  };
  let lo = idx;
  while (lo > 0 && linked(sorted[lo - 1], sorted[lo])) lo--;
  let hi = idx;
  while (hi < sorted.length - 1 && linked(sorted[hi], sorted[hi + 1])) hi++;
  return sorted.slice(lo, hi + 1).filter((r) => r.id !== recording.id);
}

export function findSiblings(recording, all) {
  const title = recording.title.trim().toLowerCase();
  const sameTitle = (all || []).filter(
    (r) => r.id !== recording.id && r.title.trim().toLowerCase() === title
  );
  return clusterSiblings(recording, sameTitle);
}

/**
 * Part detection (see grain-youtube-mirror.mjs header PART RULE).
 * Siblings present: earlier start = part 1, later = part 2.
 * No siblings: the SAME rule the app matcher uses (grainService.ts):
 * a recording starting more than PART_2_START_OFFSET_MINUTES after
 * its lesson's scheduled start is part 2, otherwise part 1. The
 * scheduled start comes from the Grain title
 * ("{Weekday} - {HH:mm} - {Group}"); a lone recording whose title
 * carries no usable time is part 1 — it is the only recording of its
 * lesson. The old duration fallback (>= 30 min = part 1, else part 2)
 * disagreed with the app: a lone short lesson that ended early is
 * part 1 in the app (recordingLink) but was titled "part 2" here, so
 * the portal and the mirror named the same video differently.
 */
export const PART_2_START_OFFSET_MINUTES = 25;

/** Cairo wall-clock minutes-of-day for an ISO datetime (-1 when unparseable). */
export function cairoMinutesOfDay(isoDatetime) {
  const d = new Date(isoDatetime);
  if (Number.isNaN(d.getTime())) return -1;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(d);
  const h = Number(parts.find((p) => p.type === 'hour')?.value);
  const m = Number(parts.find((p) => p.type === 'minute')?.value);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : -1;
}

/**
 * Part for a lone recording (no same-day, same-title siblings):
 * 2 when it started >25 min after the scheduled time parsed from its
 * title, else 1.
 */
export function loneRecordingPart(recording) {
  const title = String(recording?.title || '');
  const m = title.match(/ - (\d{1,2}):(\d{2}) - /);
  if (!m) return 1;
  const scheduled = Number(m[1]) * 60 + Number(m[2]);
  const actual = cairoMinutesOfDay(recording?.startDatetime || '');
  if (actual < 0 || !Number.isFinite(scheduled)) return 1;
  let offset = actual - scheduled;
  // Cross-midnight part 2 (23:30 lesson, segment starts 00:15): the
  // raw offset is negative; wrap it when the wrapped value is a
  // plausible segment offset.
  if (offset < 0 && offset + 1440 <= 180) offset += 1440;
  return offset > PART_2_START_OFFSET_MINUTES ? 2 : 1;
}

export function detectPart(recording, siblings = []) {
  // army20 #4: only the time-cluster around this recording numbers
  // together — a far same-title recording is another lesson.
  const clustered = clusterSiblings(recording, siblings);
  const group = [recording, ...clustered].filter(Boolean);
  if (group.length >= 2) {
    // N44 (third-pass review 2026-12-07): number siblings 1..n by start
    // order. The old code labelled every non-earliest sibling "part 2",
    // so a 3-segment lesson got two videos both titled "— الجزء الثاني".
    const sorted = sortOldestFirst(group);
    return sorted.findIndex((r) => r.id === recording.id) + 1;
  }
  return loneRecordingPart(recording);
}

/**
 * Group name from the standardized Grain title "{Weekday} - {HH:mm} -
 * {GroupName}": everything after the second " - ". Returns '' when the
 * title does not follow the pattern (playlist step is then skipped, never
 * guessed).
 */
/**
 * S7-7: strip the decorated mirror-title suffix buildVideoTitle adds
 * (" — YYYY-MM-DD — الجزء …", either dash variant, date and/or part).
 * Mirror docs store the DECORATED title in `title`, and the seed used
 * to re-parse it as a raw Grain title — the group name kept the suffix,
 * so a resumed upload created a playlist named with today's date and
 * doubled the suffix in the video title. The Telegram parser already
 * stripped this; now both do. A raw Grain title never carries it.
 */
export function stripMirrorTitleSuffix(title) {
  return String(title ?? '')
    .trim()
    .replace(/\s+[—–-]\s+\d{4}-\d{2}-\d{2}(\s+[—–-]\s+الجزء\s+\S+)?$/, '')
    .replace(/\s+[—–-]\s+الجزء\s+\S+$/, '')
    .trim();
}

const STANDARDIZED_WEEKDAYS = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
  // Historical app titles used German weekday names; they are still the
  // standardized weekday/time/group shape, unlike a bare student/class name.
  'Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'
];
const STANDARDIZED_TITLE_RE = new RegExp(
  `^(${STANDARDIZED_WEEKDAYS.join('|')})\\s*-\\s*(\\d{1,2}):(\\d{2})\\s*-\\s*(.+)$`,
  'i'
);

/**
 * Abdo's rule (2026-12-17): only the app's standardized Grain title
 * "{Weekday} - {HH:mm} - {GroupName}" may enter a mirror upload queue.
 * Bare names ("KLasse10", "Asser Samie") and every other nonstandard title
 * are terminally ignored: no upload, no playlist, no repeated hold/retry.
 * A decorated mirror-doc title is accepted only when stripping its
 * date/part suffix leaves that exact standardized base title.
 */
export function parseStandardizedMirrorTitle(title) {
  const clean = stripMirrorTitleSuffix(title);
  const match = STANDARDIZED_TITLE_RE.exec(clean);
  if (!match) return null;
  const hour = Number(match[2]);
  const minute = Number(match[3]);
  const groupName = match[4].trim();
  if (hour > 23 || minute > 59 || !groupName) return null;
  // A date/part fragment inside the group segment is a parser-shaped
  // nonstandard title, never a real app group name.
  if (/الجزء/.test(groupName) || /\(Part \d+\)\s*$/i.test(groupName) || /\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4}/.test(groupName)) {
    return null;
  }
  return {
    weekday: match[1],
    time: `${String(hour).padStart(2, '0')}:${match[3]}`,
    groupName
  };
}

export function isStandardizedMirrorTitle(title) {
  return parseStandardizedMirrorTitle(title) !== null;
}

export function parseGroupNameFromTitle(title) {
  return parseStandardizedMirrorTitle(title)?.groupName || '';
}

/** Split a queue without guessing: standardized titles stay, all else is ignored. */
export function partitionStandardizedMirrorQueue(recordings) {
  const eligible = [];
  const ignored = [];
  for (const rec of recordings || []) {
    const title = rec?.grainTitle || rec?.title || '';
    if (isStandardizedMirrorTitle(title)) eligible.push(rec);
    else ignored.push(rec);
  }
  return { eligible, ignored };
}

/** The playlist title IS the group name, exactly as in the Grain title. */
export function buildPlaylistTitle(groupName) {
  return String(groupName ?? '').trim();
}

// ---------------------------------------------------------------------------
// Pure helpers — video titles / descriptions (shared by both providers)
// ---------------------------------------------------------------------------

/** Video title = Grain title + Cairo date + part suffix, capped at 100 chars. */
export function buildVideoTitle(recording, part) {
  const date = cairoDateString(recording.startDatetime);
  const suffix = partSuffix(part);
  // S7-7: idempotent — a seeded decorated title must not gain a second
  // date/part suffix (and keeps its ORIGINAL date via startDatetime).
  const baseTitle = stripMirrorTitleSuffix(recording.grainTitle || recording.title || '') || 'Grain recording';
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
 * S7-16: session-ended guard shared by the YT/DM flows (Telegram's
 * session_ended parity). Evidence, in order: endDatetime + grace;
 * start + duration + grace; a start at least 2h ago with no duration
 * (seeded/requested recordings carry no endDatetime and a Zoom segment
 * never runs 2h — without this, duration-less old recordings would
 * defer forever). No parseable start = no evidence = not ended.
 */
export function isRecordingEnded(recording, nowMs = Date.now()) {
  const graceMs = SESSION_GRACE_MINUTES * 60_000;
  const endMs = Date.parse(String(recording?.endDatetime || ''));
  if (Number.isFinite(endMs)) return nowMs - endMs >= graceMs;
  const startMs = Date.parse(String(recording?.startDatetime || ''));
  if (!Number.isFinite(startMs)) return false;
  const dur = typeof recording?.durationSeconds === 'number' ? recording.durationSeconds : 0;
  if (dur > 0) return nowMs - (startMs + dur * 1000) >= graceMs;
  return nowMs - startMs >= 2 * 3600_000;
}

/** S7-17: fresh 'uploading' marker = another run may still own the upload. */
export function isFreshUploadingMarker(entry, nowMs = Date.now()) {
  if (!entry || entry.status !== 'uploading') return false;
  const startedMs = Date.parse(String(entry.uploadStartedAt || ''));
  if (!Number.isFinite(startedMs)) return false;
  const age = nowMs - startedMs;
  // Review21: a future-dated marker (clock skew) is still fresh —
  // treating it as stale let a concurrent run double-upload.
  // CrossC: but a marker dated far in the future (corrupt clock) stayed
  // "fresh" until that date, wedging the recording forever. Skew
  // tolerance is one stale window, not unbounded.
  return age < UPLOADING_STALE_MS && age > -UPLOADING_STALE_MS;
}

/**
 * S7-10: next processing-failure state for a provider entry. The old
 * resume path deleted the entry and re-uploaded forever, burning the
 * daily cap on a corrupt file. Attempts now persist on the entry;
 * at MAX_PROCESSING_ATTEMPTS the entry is status 'failed' (terminal,
 * visible in the doc) and the flows stop re-uploading it.
 */
export function nextProcessingFailureState(entry, nowIso = new Date().toISOString()) {
  // Review21: NaN attempts never reached the terminal cap.
  const prev = Number.isFinite(entry?.processingAttempts) ? Math.max(0, Math.floor(entry.processingAttempts)) : 0;
  return {
    status: 'failed',
    processingAttempts: prev + 1,
    lastProcessingFailureAt: nowIso
  };
}

export function isTerminalProcessingFailure(entry) {
  return (
    !!entry &&
    entry.status === 'failed' &&
    typeof entry.processingAttempts === 'number' &&
    entry.processingAttempts >= MAX_PROCESSING_ATTEMPTS
  );
}

/** Parse a Firestore Timestamp-like / ISO / epoch-ms value to ms (NaN if none). */
export function timestampToMs(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Date.parse(value);
  if (value && typeof value === 'object') {
    if (typeof value.toMillis === 'function') return value.toMillis();
    if (typeof value.toDate === 'function') return value.toDate().getTime();
    if (typeof value.seconds === 'number') return value.seconds * 1000;
    if (typeof value._seconds === 'number') return value._seconds * 1000;
  }
  return NaN;
}

// ---------------------------------------------------------------------------
// Runtime — lazy dep loader (pure functions above need NO deps)
// ---------------------------------------------------------------------------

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

async function grainFetchJson(url, { token, method = 'POST', body, fetchImpl = globalThis.fetch, timeoutMs = GRAIN_API_TIMEOUT_MS }) {
  const res = await fetchImpl(url, {
    method,
    headers: grainHeaders(token, method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
    body: body === undefined ? undefined : JSON.stringify(body),
    // S8-131: a hung Grain API call must not hang the whole run.
    signal: AbortSignal.timeout(timeoutMs)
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
export async function listGrainRecordings(token, { afterDatetime, fetchImpl, timeoutMs }) {
  const all = [];
  let cursor = '';
  for (let page = 0; page < 50; page++) {
    const body = { filter: { after_datetime: afterDatetime } };
    if (cursor) body.cursor = cursor;
    const data = await grainFetchJson(`${GRAIN_API_ORIGIN}/_/public-api/v2/recordings`, {
      token,
      method: 'POST',
      body,
      ...(fetchImpl ? { fetchImpl } : {}),
      ...(timeoutMs ? { timeoutMs } : {})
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
    console.log(`[mirror] Single-recording lookup: listed ${all.length} recording(s) from the last ${windowHours}h`);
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
export async function downloadRecording(token, recordingId, destPath, { timeoutMs = DOWNLOAD_TIMEOUT_MS, fetchImpl = globalThis.fetch } = {}) {
  let url = `${GRAIN_API_ORIGIN}/_/public-api/v2/recordings/${encodeURIComponent(recordingId)}/download`;
  let headers = grainHeaders(token);
  for (let hop = 0; hop <= 5; hop++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: controller.signal
      });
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
      // S7-11: the abort timer stays armed through the body pipeline —
      // clearing it after headers let a stalled body hang the run until
      // the workflow timeout, blocking the whole queue.
      const fileStream = fs.createWriteStream(destPath);
      await pipeline(Readable.fromWeb(res.body), fileStream);
      const bytes = fs.statSync(destPath).size;
      if (bytes <= 0) {
        // S7-11: never upload a zero-byte file (Telegram already refused).
        try { fs.rmSync(destPath, { force: true }); } catch { /* best effort */ }
        throw new Error(`Grain download returned an empty file (recording ${recordingId})`);
      }
      return bytes;
    } finally {
      clearTimeout(timeoutId);
    }
  }
  throw new Error(`Grain download: too many redirects (recording ${recordingId})`);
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
  console.log(`[mirror] Using Firestore database id: ${dbId}`);
  const db = getFirestore(getApp(), dbId);
  return { db, FieldValue };
}

export async function getMirror(db, grainId) {
  const snap = await db.collection(MIRRORS_COLLECTION).doc(grainId).get();
  return snap.exists ? snap.data() : null;
}

/**
 * P9 (fifth-pass review 2026-12-07): a mirror doc the teacher retracted
 * by deleting the recording from the Grain library (the app sets
 * `removed: true` via POST /api/teacher/recordings/:grainId/retract).
 * Runners must NEVER (re-)upload a removed recording and must delete
 * the provider artifacts it still holds — see isRemovedMirrorDoc /
 * hasMirrorProviderArtifact and the retraction branches in the flows.
 * The flag stays on the doc forever: deleting the doc would let the
 * next run re-upload the recording from the Grain list.
 */
export function isRemovedMirrorDoc(doc) {
  return !!doc && typeof doc === 'object' && doc.removed === true;
}

/** P9: does the doc still hold a provider artifact to retract — a
 * YouTube video id (nested v2 or legacy flat), a Dailymotion video id,
 * or a Telegram message id? A removed doc with no artifact needs no
 * retraction pass and never re-enters a seed. */
export function hasMirrorProviderArtifact(doc) {
  if (!doc || typeof doc !== 'object') return false;
  const providers = doc.providers && typeof doc.providers === 'object' ? doc.providers : {};
  const yt = providers.youtube;
  if (yt && typeof yt.videoId === 'string' && yt.videoId) return true;
  const dm = providers.dailymotion;
  if (dm && typeof dm.videoId === 'string' && dm.videoId) return true;
  const tg = providers.telegram;
  if (tg && typeof tg.messageId === 'number') return true;
  if (typeof doc.youtubeVideoId === 'string' && doc.youtubeVideoId) return true;
  return false;
}

/**
 * P6: mirror docs newest-first by startDatetime, for the seed. Docs
 * without startDatetime are excluded by the orderBy (every mirror doc
 * the runners write carries one; the retract endpoint writes it when
 * the app knows it). Returns [{ id, data }] — the caller filters.
 */
export async function listRecentMirrorDocs(db, limit = MIRROR_SEED_LIMIT) {
  const snap = await db
    .collection(MIRRORS_COLLECTION)
    .orderBy('startDatetime', 'desc')
    .limit(limit)
    .get();
  const docs = [];
  for (const d of snap.docs || []) {
    docs.push({ id: d.id, data: typeof d.data === 'function' ? d.data() : null });
  }
  return docs;
}

/** P6: when the seed last ran (mirror_state/seed_state). '' = never. */
export async function readSeedState(db) {
  const snap = await db.collection(DAILY_STATE_COLLECTION).doc(MIRROR_SEED_STATE_DOC).get();
  if (!snap.exists) return { lastSeedAt: '' };
  const d = snap.data() || {};
  return { lastSeedAt: typeof d.lastSeedAt === 'string' ? d.lastSeedAt : '' };
}

/** P6: record a seed pass (ISO strings — comparable and unit-testable). */
export async function writeSeedState(db, FieldValue, nowIso) {
  await db
    .collection(DAILY_STATE_COLLECTION)
    .doc(MIRROR_SEED_STATE_DOC)
    .set({ lastSeedAt: nowIso, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

/**
 * Explicit "upload to YouTube now" queue (2026-12-09): pending
 * mirror_upload_requests docs written by the recordings-library
 * button. Single-field where on status (no composite index needed);
 * provider/owner filtering happens in selectYoutubeUploadRequests.
 * Returns [{ id, data }] like listRecentMirrorDocs.
 */
export async function listPendingYoutubeUploadRequests(db, limit = 200, ownerUid = OWNER_UID) {
  // S7-8: no orderBy (that needs a composite index); the caller sorts
  // by requestedAt and terminally expires poison requests, so the
  // unordered window advances instead of refilling with the same dead
  // requests every run. 200 (was 50) widens the window meanwhile.
  // S7-65: filter by owner BEFORE the limit so other accounts' pending
  // docs cannot fill the window (two equality wheres, zigzag merge join).
  const snap = await db
    .collection(MIRROR_UPLOAD_REQUESTS_COLLECTION)
    .where('ownerUid', '==', ownerUid)
    .where('status', '==', 'pending')
    .limit(limit)
    .get();
  const docs = [];
  for (const d of snap.docs || []) {
    docs.push({ id: d.id, data: typeof d.data === 'function' ? d.data() : null });
  }
  return docs;
}

/** Mark one upload request consumed. Merge, so the teacher's request
 * fields stay as the audit trail; only the runner writes these. */
export async function markYoutubeUploadRequestDone(db, FieldValue, grainId, result) {
  await markYoutubeUploadRequestTerminal(db, FieldValue, grainId, 'done', result);
}

/** S7-8: terminal request state ('done' | 'expired') — never re-queued. */
export async function markYoutubeUploadRequestTerminal(db, FieldValue, grainId, status, result) {
  await db
    .collection(MIRROR_UPLOAD_REQUESTS_COLLECTION)
    .doc(grainId)
    .set(
      {
        status: String(status || 'done'),
        result: String(result || 'complete'),
        completedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
}

/** S7-8: record one genuine failure against a pending request (cap in
 * partitionYoutubeUploadRequests). Cap/auth deferrals never call this. */
export async function recordYoutubeUploadRequestAttempt(db, FieldValue, grainId, attempts) {
  await db
    .collection(MIRROR_UPLOAD_REQUESTS_COLLECTION)
    .doc(grainId)
    .set(
      {
        attempts: typeof attempts === 'number' ? attempts : 1,
        lastAttemptAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
}

export async function writeMirror(db, grainId, doc) {
  await db.collection(MIRRORS_COLLECTION).doc(grainId).set(doc, { merge: true });
}

export async function deleteMirror(db, grainId) {
  await db.collection(MIRRORS_COLLECTION).doc(grainId).delete();
}

/**
 * Surgical YouTube-only removal (H18, 2026-12-06): deletes ONLY the
 * YouTube provider entry — nested providers.youtube plus the legacy
 * flat youtubeVideoId / youtubeUrl / status fields — when a YouTube
 * video in status 'uploaded' turns out missing/failed. A complete
 * Dailymotion (or Telegram) entry on the same doc MUST survive: the
 * old whole-doc deleteMirror() destroyed it, so the next run
 * re-uploaded a duplicate to Dailymotion (burning DM budget) and the
 * portal lost its working Server 2 link until the re-mirror finished.
 * Mirrors deleteDmProviderEntry in dailymotionMirror.mjs. The top-level
 * `status` is the YouTube legacy-flat status only (DM completeness is
 * read from providers.dailymotion.status), so deleting it cannot
 * disturb another provider.
 */
export async function deleteYoutubeProviderEntry(db, FieldValue, grainId) {
  await db
    .collection(MIRRORS_COLLECTION)
    .doc(grainId)
    .update({
      'providers.youtube': FieldValue.delete(),
      youtubeVideoId: FieldValue.delete(),
      youtubeUrl: FieldValue.delete(),
      status: FieldValue.delete()
    });
}

/** Today's upload count from mirror_state/daily_uploads (PT calendar day). */
export async function readDailyUploadState(db) {
  const snap = await db.collection(DAILY_STATE_COLLECTION).doc(DAILY_STATE_DOC).get();
  if (!snap.exists) return { ptDate: '', uploadedCount: 0 };
  const d = snap.data() || {};
  return {
    ptDate: typeof d.ptDate === 'string' ? d.ptDate : '',
    uploadedCount: Number.isFinite(d.uploadedCount) ? Math.max(0, Math.floor(d.uploadedCount)) : 0
  };
}

/** Count one successful videos.insert toward today (PT day). Transaction-safe across runs. */
export async function incrementDailyUploadCount(db, FieldValue, todayPt) {
  const ref = db.collection(DAILY_STATE_COLLECTION).doc(DAILY_STATE_DOC);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : {};
    const count =
      data?.ptDate === todayPt && Number.isFinite(data?.uploadedCount)
        ? Math.max(0, Math.floor(data.uploadedCount)) + 1
        : 1;
    tx.set(ref, { ptDate: todayPt, uploadedCount: count, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
}
