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
  // Round33: string/Arabic part ('٢') fell through to the part-1 suffix.
  const n = positivePartShape(part);
  if (n && PART_SUFFIX[n]) return PART_SUFFIX[n];
  return n && n > 3 ? ` — الجزء ${n}` : PART_SUFFIX[1];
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
// Round26: stored mirror-status spellings (' Uploaded ', ' Ignored ')
// classify canonically so an uploaded/ignored mirror never re-uploads.
export function normStatusToken(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

// Round32: mirror numeric fields round-trip as numeric/Arabic-digit
// strings in seeded/imported docs; typeof-number dropped them
// (duration 0 = ended-check deferred, attempts reset = re-upload
// forever). Boolean is never a number. Parity: recordingMirrorCore.
export function numShape(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const t = value.trim().replace(/[٠-٩۰-۹０-９]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c - (c >= 0xff10 ? 0xff10 : c >= 0x06f0 ? 0x06f0 : 0x0660));
  });
  if (!/^-?\d+(\.\d+)?$/.test(t)) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

// Round33: writer-side parity for the R32 reader shapes — builders
// wrote part/duration raw ('٢', true, -50, 999999) into mirror docs.
export function positivePartShape(value) {
  const n = numShape(value);
  return n !== undefined && Number.isInteger(n) && n >= 1 && n <= 99 ? n : undefined;
}
export function durationShape(value) {
  const n = numShape(value);
  return n === undefined ? 0 : Math.min(Math.max(0, n), 48 * 3600);
}

// Round32: `removed` tombstone variants ('true'/1/'yes' retracted,
// 'false'/0 live) — ===true re-uploaded retracted recordings.
export function isRemovedFlag(value) {
  return value === true || value === 1 ||
    (typeof value === 'string' && ['true', 'yes', '1'].includes(value.trim().toLowerCase()));
}

export function sanitizeLogText(text) {
  return String(text ?? '')
    // Review23 round20: newlines/control chars survived, so a crafted
    // error/title/id could forge extra log lines in public Actions
    // logs. One sanitize call = one physical line.
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    // Team27: the Grain token itself / bearer / labelled secrets leaked
    // into public Actions logs (only access LINKS were stripped).
    .replace(/grain_pat_[A-Za-z0-9._~+/=-]+/gi, 'grain_pat_[REDACTED]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/\b(access_token|api[_-]?key|client_secret|refresh_token)=[^\s&"']+/gi, '$1=[redacted]')
    // Team E1 2026-12-21: access-token links beyond YT/DM leaked into
    // public Actions logs — Telegram invite/message links (the invite
    // IS the channel key), Grain share URLs, Zoom join URLs (pwd=).
    .replace(/https?:\/\/(?:t\.me|telegram\.me|telegram\.dog)\/[^\s"']+/gi, '[telegram-link]')
    .replace(/\b(?:t\.me|telegram\.me|telegram\.dog)\/[^\s"']+/gi, '[telegram-link]')
    .replace(/https?:\/\/[^\s]*grain\.(?:com|co)\/[^\s"']*/gi, '[grain-url]')
    // Review23 round2: scheme-less copies of the same access links
    // (error text often drops https://) leaked share/join tokens.
    .replace(/\b[^\s"']*grain\.(?:com|co)\/[^\s"']*/gi, '[grain-url]')
    // Review23 round3: /s/ is the HOST start link (zak= is the host
    // token) and /rec/ is a recording share link — both leaked, as
    // did scheme-less YouTube/Dailymotion copies and bare zak=/pwd=
    // params left behind when a URL was already partly stripped.
    // Round24: zoom.com is a real Zoom host (round23) — its join/rec
    // links leaked meeting ids + share tokens; Meet codes are the
    // lesson join identifier and leaked the same way.
    .replace(/https?:\/\/[^\s]*zoom(?:gov)?\.(?:us|com)\/(?:j|my|w|s|rec|wc)\/[^\s"']*/gi, '[zoom-url]')
    .replace(/\b[^\s"']*zoom(?:gov)?\.(?:us|com)\/(?:j|my|w|s|rec|wc)\/[^\s"']*/gi, '[zoom-url]')
    .replace(/https?:\/\/meet\.google\.com\/[^\s"']*/gi, '[meet-url]')
    .replace(/\bmeet\.google\.com\/[^\s"']*/gi, '[meet-url]')
    .replace(/\b(zak|pwd)=[^\s&"']+/gi, '$1=[redacted]')
    .replace(/https?:\/\/[^\s]*youtube\.com\/watch\?v=[\w-]+/gi, '[youtube-url]')
    // CrossC: nocookie embeds and /v/ /clip/ shapes leaked the id too.
    .replace(/https?:\/\/[^\s]*youtube(?:-nocookie)?\.com\/(?:shorts|live|embed|v|clip)\/[\w-]+/gi, '[youtube-url]')
    .replace(/\b[^\s"']*youtube(?:-nocookie)?\.com\/(?:watch\?v=|shorts\/|live\/|embed\/|v\/|clip\/)[\w-]+/gi, '[youtube-url]')
    .replace(/https?:\/\/dai\.ly\/[\w-]+/gi, '[dailymotion-url]')
    .replace(/\bdai\.ly\/[\w-]+/gi, '[dailymotion-url]')
    .replace(/https?:\/\/youtu\.be\/[\w-]+/gi, '[youtube-url]')
    .replace(/\byoutu\.be\/[\w-]+/gi, '[youtube-url]')
    .replace(/([?&]v=)[\w-]{11}/g, '$1[video-id]')
    .replace(/https?:\/\/[^\s]*dailymotion\.com\/(?:video|embed\/video)\/[\w-]+/gi, '[dailymotion-url]')
    .replace(/\b[^\s"']*dailymotion\.com\/(?:video|embed\/video)\/[\w-]+/gi, '[dailymotion-url]')
    .replace(/https?:\/\/[^\s]*dailymotion\.com\/player\/[^\s]*/gi, '[dailymotion-url]')
    .replace(/\b[^\s"']*dailymotion\.com\/player\/[^\s]*/gi, '[dailymotion-url]')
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


// Round31: ONE recording-start parser, parity with
// src/shared/recordingStartTime.ts. Raw Date.parse read epoch s/ms,
// numeric/Arabic strings and Firestore shapes as NaN (pairing/sort/
// floor/ended all broke), rolled impossible dates over, and let
// far-future poison sort newest / fill the seed window. 0 = unknown.
const MIN_START_MS = Date.UTC(2000, 0, 1);
const MAX_FUTURE_MS = 30 * 24 * 3600_000;
function foldStartDigits(str) {
  return str.replace(/[٠-٩۰-۹０-９]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c - (c >= 0xff10 ? 0xff10 : c >= 0x06f0 ? 0x06f0 : 0x0660));
  });
}
function epochStartMs(n, now) {
  if (!Number.isFinite(n) || n <= 0) return 0;
  const ms = n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
  return ms < MIN_START_MS || ms > now + MAX_FUTURE_MS ? 0 : ms;
}
function startNumericValue(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim()) {
    const t = foldStartDigits(v.trim());
    if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  }
  return null;
}
const START_ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?\s*(Z|z|[+-]\d{2}(?::?\d{2})?)?)?$/;
export function parseRecordingStartMs(raw, nowMs = Date.now()) {
  const now = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : Date.now();
  if (typeof raw === 'number') return epochStartMs(raw, now);
  if (raw instanceof Date) return epochStartMs(raw.getTime(), now);
  if (raw && typeof raw === 'object') {
    const seconds = startNumericValue(raw.seconds) ?? startNumericValue(raw._seconds);
    if (seconds !== null && seconds > 0) {
      const nanos = startNumericValue(raw.nanoseconds) ?? startNumericValue(raw._nanoseconds) ?? 0;
      return epochStartMs(seconds * 1000 + (Number.isFinite(nanos) ? nanos / 1e6 : 0), now);
    }
    try {
      if (typeof raw.toMillis === 'function') return epochStartMs(raw.toMillis(), now);
      if (typeof raw.toDate === 'function') return epochStartMs(raw.toDate()?.getTime(), now);
    } catch { return 0; }
    return 0;
  }
  if (typeof raw !== 'string' || !raw.trim()) return 0;
  const trimmed = foldStartDigits(raw.trim());
  if (/^\d+(\.\d+)?$/.test(trimmed)) return epochStartMs(Number(trimmed), now);
  const m = START_ISO_RE.exec(trimmed);
  if (!m) return 0;
  const [, y, mo, d, hh, mm, ss, frac, zone] = m;
  const year = Number(y), month = Number(mo), day = Number(d);
  const hour = hh === undefined ? 0 : Number(hh);
  const minute = mm === undefined ? 0 : Number(mm);
  const second = ss === undefined ? 0 : Number(ss);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return 0;
  const wall = new Date(Date.UTC(year, month - 1, day));
  if (wall.getUTCFullYear() !== year || wall.getUTCMonth() !== month - 1 || wall.getUTCDate() !== day) return 0;
  const fracMs = frac ? Number((frac + '000').slice(0, 3)) : 0;
  let ms;
  if (hh === undefined || !zone) {
    // Naive ISO / date-only from the app is Cairo wall time (runner
    // TZ is UTC); derive the offset (DST-aware) via Intl.
    const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, second, fracMs);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date(wallAsUtc));
    const get = (t) => Number(parts.find((x) => x.type === t)?.value || 0);
    const offset = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) -
      Math.floor(wallAsUtc / 1000) * 1000;
    ms = wallAsUtc - offset;
  } else if (zone === 'Z' || zone === 'z') {
    ms = Date.UTC(year, month - 1, day, hour, minute, second, fracMs);
  } else {
    const sign = zone[0] === '-' ? -1 : 1;
    const digits = zone.slice(1).replace(':', '');
    const offH = Number(digits.slice(0, 2));
    const offM = digits.length > 2 ? Number(digits.slice(2, 4)) : 0;
    if (offH > 14 || offM > 59) return 0;
    ms = Date.UTC(year, month - 1, day, hour, minute, second, fracMs) - sign * (offH * 60 + offM) * 60000;
  }
  return Number.isFinite(ms) && ms >= MIN_START_MS && ms <= now + MAX_FUTURE_MS ? ms : 0;
}
export function normalizeRecordingStartDatetime(raw, nowMs = Date.now()) {
  const ms = parseRecordingStartMs(raw, nowMs);
  return ms > 0 ? new Date(ms).toISOString() : '';
}

/** YYYY-MM-DD in Africa/Cairo for an ISO datetime (lessons run on Cairo time). */
export function cairoDateString(isoDatetime) {
  const ms = parseRecordingStartMs(isoDatetime);
  if (!ms) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(ms));
}

/** YYYY-MM-DD in America/Los_Angeles (YouTube quota resets midnight PT). */
export function ptDateString(date = new Date()) {
  // Team27: an invalid Date made Intl throw RangeError and killed the run.
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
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
      used: numShape(used) !== undefined ? Math.max(0, Math.floor(numShape(used))) : 0, // Round33 string/Arabic used
      rolledOver: false
    };
  }
  return {
    budgetDay: today,
    // Review21: NaN/negative stored count made the budget check
    // pass forever (NaN comparisons) — sanitize to a real count.
    used: storedDay === today && numShape(storedUsed) !== undefined ? Math.max(0, Math.floor(numShape(storedUsed))) : 0, // Round33: '٥' stored reset budget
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
    numShape(r.duration_ms) !== undefined ? Math.round(numShape(r.duration_ms) / 1000) : NaN,
    numShape(r.duration_seconds) ?? NaN,
    numShape(r.duration) ?? NaN
  ];
  // Review21: NaN/negative duration poisoned budget/part math.
  // Team27: cap at 48h — a poisoned 1e308 duration overflowed
  // start+duration to Infinity, so isRecordingEnded never fired.
  const durationSeconds = Math.min(48 * 3600, candidates.find((d) => Number.isFinite(d) && d > 0) || 0);
  // Team27: non-scalar fields stringified to "[object Object]" and
  // entered queues/titles; only string/number scalars are real values.
  const scalar = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
  return {
    id: scalar(r.id),
    title: scalar(r.title),
    startDatetime:
      normalizeRecordingStartDatetime(r.start_datetime ?? r.startDatetime) ||
      normalizeRecordingStartDatetime(r.created_at),
    endDatetime: normalizeRecordingStartDatetime(r.end_datetime ?? r.endDatetime),
    durationSeconds,
    mediaType: scalar(r.media_type ?? r.mediaType).toLowerCase(),
    shareUrl: scalar(r.share_url ?? r.public_url ?? r.url)
  };
}

function startMs(rec) {
  return parseRecordingStartMs(rec?.startDatetime);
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
  // Team27: duplicate ids (overlapping pages / seed+list) counted as
  // extra segments, numbering part 2 as part 3. First occurrence wins.
  const seenIds = new Set();
  const group = [recording, ...(candidates || [])].filter((r) => {
    const id = typeof r?.id === 'string' || typeof r?.id === 'number' ? String(r.id).trim() : '';
    if (!id || seenIds.has(id)) return false;
    seenIds.add(id);
    return true;
  });
  const sorted = sortOldestFirst(group);
  const idx = sorted.findIndex((r) => String(r.id).trim() === String(recording.id).trim());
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
  return sorted.slice(lo, hi + 1).filter((r) => String(r.id).trim() !== String(recording.id).trim());
}

export function findSiblings(recording, all) {
  // Round23: seeded/merged rows can carry a missing or non-string
  // title — .trim() on it crashed the whole mirror run instead of
  // simply finding no siblings for that row.
  const titleOf = (r) => (typeof r?.title === 'string' ? r.title.trim().toLowerCase() : '');
  const title = titleOf(recording);
  if (!title) return [];
  const sameTitle = (all || []).filter(
    (r) => r && String(r.id ?? '').trim() !== String(recording.id ?? '').trim() && titleOf(r) === title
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
  const ms = parseRecordingStartMs(isoDatetime);
  if (!ms) return -1;
  const d = new Date(ms);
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
  // Team27: the loose regex accepted "24:99" (scheduled=1539, wrapped
  // offset labelled part 2) and any mid-title time in a nonstandard
  // title. Only the standardized title's validated slot counts.
  const parsed = parseStandardizedMirrorTitle(recording?.title || '');
  if (!parsed) return 1;
  const [hh, mm] = parsed.time.split(':').map(Number);
  const scheduled = hh * 60 + mm;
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
    return sorted.findIndex((r) => String(r.id).trim() === String(recording.id).trim()) + 1;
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
  // Team27: punctuation-only ("-") or control-char/newline group
  // segments are parser-shaped junk, never a real group — they created
  // phantom playlists/channels named "-" and multiline video titles.
  if (!/[\p{L}\p{N}]/u.test(groupName) || /[\u0000-\u001f\u007f]/.test(groupName)) return null;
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
  return String(groupName ?? '').replace(/\s+/g, ' ').trim();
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
  const baseTitle =
    stripMirrorTitleSuffix(recording.grainTitle || recording.title || '').replace(/\s+/g, ' ').trim() ||
    'Grain recording';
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
  const endMs = parseRecordingStartMs(recording?.endDatetime, nowMs);
  if (endMs) return nowMs - endMs >= graceMs;
  const startMs = parseRecordingStartMs(recording?.startDatetime, nowMs);
  if (!startMs) return false;
  const durRaw = numShape(recording?.durationSeconds);
  const dur = durRaw !== undefined ? Math.min(durRaw, 48 * 3600) : 0;
  if (dur > 0) return nowMs - (startMs + dur * 1000) >= graceMs;
  return nowMs - startMs >= 2 * 3600_000;
}

/** S7-17: fresh 'uploading' marker = another run may still own the upload. */
export function isFreshUploadingMarker(entry, nowMs = Date.now()) {
  if (!entry || normStatusToken(entry.status) !== 'uploading') return false;
  // Round32: epoch/Firestore/Arabic marker stamps read NaN via
  // Date.parse — a live upload looked stale and double-uploaded.
  const startedMs = parseRecordingStartMs(entry.uploadStartedAt, nowMs);
  if (!startedMs) return false;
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
  const prevRaw = numShape(entry?.processingAttempts);
  const prev = prevRaw !== undefined ? Math.max(0, Math.floor(prevRaw)) : 0;
  return {
    status: 'failed',
    processingAttempts: prev + 1,
    lastProcessingFailureAt: nowIso
  };
}

export function isTerminalProcessingFailure(entry) {
  return (
    !!entry &&
    normStatusToken(entry.status) === 'failed' &&
    (numShape(entry.processingAttempts) ?? -1) >= MAX_PROCESSING_ATTEMPTS
  );
}

/** Parse a Firestore Timestamp-like / ISO / epoch-ms value to ms (NaN if none). */
export function timestampToMs(value) {
  // Round31: epoch-s / numeric-string / Arabic-digit / Firestore
  // string-seconds stamps read NaN (fresh-marker + request-age checks).
  const ms = parseRecordingStartMs(value);
  return ms > 0 ? ms : NaN;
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
export async function listGrainRecordings(token, { afterDatetime, fetchImpl = undefined, timeoutMs = undefined }) {
  const all = [];
  // Team E1 2026-12-21: same guards the app sync already has — a
  // repeating cursor paged 50x pushing duplicates into the queue
  // (double title-gate marks, inflated defer counts), and overlapping
  // pages duplicated recordings. First occurrence wins.
  const seenIds = new Set();
  const seenCursors = new Set();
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
    // Team27: a null/non-object body crashed on data.recordings; a
    // shape with neither array silently read as an empty queue and the
    // run reported success over unfetched recordings. Fail loudly.
    if (!data || typeof data !== 'object' || (!Array.isArray(data.recordings) && !Array.isArray(data.data))) {
      throw new Error('Grain API list response had an unexpected shape');
    }
    const items = Array.isArray(data.recordings) ? data.recordings : data.data;
    for (const raw of items) {
      const rec = normalizeRecording(raw);
      if (rec.id && !seenIds.has(rec.id)) {
        seenIds.add(rec.id);
        all.push(rec);
      }
    }
    // Team27: a numeric cursor is still a live cursor — treating it
    // as end-of-list silently dropped every later page. A non-scalar
    // cursor is a broken response, not the end either.
    const rawCursor = data.cursor ?? data.next_cursor;
    if (rawCursor != null && rawCursor !== '' && typeof rawCursor !== 'string' && typeof rawCursor !== 'number') {
      throw new Error('Grain API list response carried an unusable cursor');
    }
    const next = rawCursor == null ? '' : String(rawCursor).trim();
    if (!next || seenCursors.has(next)) break;
    seenCursors.add(next);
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
  return !!doc && typeof doc === 'object' && isRemovedFlag(doc.removed);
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
    uploadedCount: numShape(d.uploadedCount) !== undefined ? Math.max(0, Math.floor(numShape(d.uploadedCount))) : 0 // Round33
  };
}

/** Count one successful videos.insert toward today (PT day). Transaction-safe across runs. */
export async function incrementDailyUploadCount(db, FieldValue, todayPt) {
  const ref = db.collection(DAILY_STATE_COLLECTION).doc(DAILY_STATE_DOC);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : {};
    const count =
      data?.ptDate === todayPt && numShape(data?.uploadedCount) !== undefined
        ? Math.max(0, Math.floor(numShape(data.uploadedCount))) + 1
        : 1; // Round33: string/Arabic prev count reset the budget
    tx.set(ref, { ptDate: todayPt, uploadedCount: count, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
}
