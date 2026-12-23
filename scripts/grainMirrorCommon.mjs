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
  // R38 parity TS/Py: fullwidth/ZW/Arabic complete re-uploaded.
  if (typeof value !== 'string') return '';
  const t = value.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
    .trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '');
  const ar = {'مكتملة':'complete','مكتمل':'complete','متجاهل':'ignored','تم_الرفع':'uploaded','فشل':'failed','محظور':'blocked','جاري_الرفع':'uploading','قيد_المعالجة':'processing','معلق':'pending'};
  return ar[t] || t;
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
export const boolishFlag = (value) => isRemovedFlag(value); // R40 generic variant flag
export function isRemovedFlag(value) {
  return value === true || value === 1 ||
    (typeof value === 'string' && ['true', 'yes', 'on', 'y', '1', '١', 'نعم', 'أيوه', 'ايوه']
      .includes(value.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()));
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
    .replace(/\b(?:Bearer|Basic)\s*:?\s*[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]') // R46 Basic
    .replace(/\b(pwd|passcode|authorization)(["']?\s*[:=]\s*["']?)\S+/gi, '$1$2[redacted]')
    .replace(/\b(access[_\s-]?token|api[_\s-]?key|client[_\s-]?secret|refresh[_\s-]?token|password|passwd|secret|token)(["']?\s*[:=]\s*["']?)[^\s&,;"'}]+/gi, '$1$2[redacted]') // R45 colon/JSON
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
  /^(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?\s*(Z|z|[+-]\d{2}(?::?\d{2})?)?)?$/;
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
  const trimmed = foldStartDigits(raw.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim()).replace(/\u00a0/g, ' ');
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
    mediaType: scalar(r.media_type ?? r.mediaType).normalize('NFKC').trim().toLowerCase().replace(/[\s-]+/g, '_'), // R45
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
  const durMin = (r) => durationShape(r?.durationSeconds) / 60;
  // Team6 2026-12-22 (real makeup, same Zoom link/title): regular
  // 17:32+44m, part 2 18:17+14m, makeup 19:02+44m chained by the
  // start-to-start rule into "part 3", while the app correctly bound
  // the makeup as its own lesson's part 1. A short final segment
  // (<30m) after a full segment (>=35m, the Zoom-free cut) ends the
  // lesson: a following full segment is a new lesson, and so is any
  // segment starting >20m after the previous one ENDED once the
  // lesson already ran its course (short final segment, or >75m
  // since the first segment started). Unknown durations never split.
  const startsNewLesson = (prev, cur, cluster) => {
    const gap = startMs(cur) - startMs(prev);
    // Unparseable start (0): keep the legacy pairing, never split blind.
    if (!startMs(prev) || !startMs(cur)) return false;
    if (gap < 0 || gap > maxGapMs) return true;
    const prevDur = durMin(prev);
    const curDur = durMin(cur);
    if (!prevDur || !curDur) return false;
    const hasFullBeforePrev = cluster.slice(0, -1).some((r) => durMin(r) >= 35);
    if (prevDur < 30 && curDur >= 35 && hasFullBeforePrev) return true;
    const gapAfterEndMin = gap / 60000 - prevDur;
    const spanMin = (startMs(cur) - startMs(cluster[0])) / 60000;
    return gapAfterEndMin > 20 && (prevDur < 30 || spanMin > 75);
  };
  const clusters = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const cluster = clusters[clusters.length - 1];
    if (startsNewLesson(cluster[cluster.length - 1], sorted[i], cluster)) {
      clusters.push([sorted[i]]);
    } else {
      cluster.push(sorted[i]);
    }
  }
  const own = clusters.find((c) =>
    c.some((r) => String(r.id).trim() === String(recording.id).trim())) || [recording];
  return own.filter((r) => String(r.id).trim() !== String(recording.id).trim());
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
  if (offset <= PART_2_START_OFFSET_MINUTES) return 1;
  // Team6 2026-12-22: a lone recording starting >75m after the title
  // slot cannot be part 2 of that slot's lesson (part 2 follows the
  // ~45m Zoom cut; the app window ends at +52m) — it is a makeup /
  // second lesson reusing the same Zoom link and standardized title,
  // i.e. its own part 1. Likewise a >50m recording (longer than any
  // Zoom-free segment) starting late and running well past a 60m
  // lesson's end is a delayed-start whole lesson, not a part 2.
  const durMin = durationShape(recording?.durationSeconds) / 60;
  if (offset > 75) return 1;
  // Full-length segment starting >60m past the slot (back-to-back
  // makeup at +72): a real part 2 starts at the ~45m cut.
  if (offset > 60 && durMin >= 35) return 1;
  if (durMin >= 50 && offset + durMin > 80) return 1;
  return 2;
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
  // Team6: split into its own cluster by the makeup rule above and
  // full-length => first segment of the new lesson, even though its
  // start is far past the title slot (lone offset would say part 2).
  // A short split-off segment keeps the lone rule (a lone part 2
  // beside a later makeup stays part 2).
  if ((siblings || []).length > 0 && durationShape(recording?.durationSeconds) / 60 >= 35) {
    const earlier = (siblings || []).some(
      (r) => startMs(r) && startMs(recording) && startMs(r) < startMs(recording));
    if (earlier) return 1;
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
  // R46: Arabic-digit date/part suffix never stripped.
  return foldStartDigits(String(title ?? '').normalize('NFKC')) // R50 fullwidth colon (Python parity)
    .trim()
    // R121: Part#2 before generic suffix ate #2 and left Part.
    .replace(/\s+(?:[-–—]\s*)?(?:Part|Teil)\s*#\s*\d+\s*[;,.!?…:]*$/i, '')
    // R50: '- Teil 2' / '(Teil 2)' suffix polluted the group/playlist
    // name; German-date suffix was terminally ignored.
    .replace(/\s*(?:(?:[-–—]\s*)?[-–—|:·•/_*~+;,،]\s*(?:(?:Video|Recording|Session)\s+Part\s+\d+|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+part|(?:Teil|Part|Episode|Folge|Aufnahme|Recording|Sitzung|Session|Lesson|Lektion|Stunde|Video|Clip|Segment|Section|Abschnitt|Aufzeichnung|Mitschnitt|Chapter|Kapitel|Unit|Einheit|Modul|Module)\s*(?:[-_~|/+:@%&;?<>\\]?|[\^*$!•·◦●○▪▫‣⁃–—◆◇■□▲△★☆➤→►✦✧❖⬢⬣✿❀➔➜⟶➥➦➧➨➩➪➫➬➭➮➯➱➲➳➴➵➶➷➸➹➺➻➼➽➾➿➰])(?:\(|\)|\[|\]|{|}|"|,|'|«|»|‹|›|“|”|‘|’|„|؛|،)?\s*(?:\d+(?:\s*(?:of|von|\/)\s*\d+)?|I{1,3}|IV|VI{0,3}|IX|X|one|two|three|four|five|six|eins|zwei|drei|vier|fünf|fuenf|sechs)|(?:Teil|Part)\s*[\(\[\{]\s*\d+\s*[\)\]\}]|(?:Teil|Part)\s*(?:#|:|=|\.)\s*\d+|\{\s*\d+\s*\/\s*\d+\s*\}|[\(\[\{]\s*\d+\s+(?:of|von)\s+\d+\s*[\)\]\}]|[\(\[]\s*\d+\s*\/\s*\d+\s*[\)\]]|Pt\.?\s*\d+|(?:No\.?|Nr\.?|Nummer|Number|رقم)\s*(?:\d+|one|two|three|eins|zwei|drei|اثنين|اتنين|ثلاثة|تلاتة)|\d+\s*\/\s*\d+|\d+\s+(?:von|of)\s+\d+|\(\s*\d+\s*\)|\[\s*\d+\s*\]|\d+\.\s*Teil|\d+(?:st|nd|rd|th)\s+part|(?:erster|zweiter|dritter)\s+Teil|(?:الحلقة|التسجيل|الحصة|الدرس|الجلسة|المقطع|القسم|الفيديو|حلقة|تسجيل|مقطع|قسم|فيديو|جلسة|حصة|درس|محاضرة|لقاء|مقابلة|شرح|جزء|بارت)\s+\S+)|(?:[-–—]\s*)?\[\s*(?:Teil|Part)\s+\d+\s*\]|(?:[-–—]\s*)?\{\s*(?:Teil|Part)\s+\d+\s*\}|(?:[-–—]\s*)?#\s*\d+|(?:[-–—]\s*)?\(\s*Teil\s+\d+\s*\)|(?:[-–—]\s*)?[«"\']\s*(?:Teil|Part)\s+\d+\s*[»"\']|(?:[-–—]\s*)(?:Teil|Part)\s*\d+\s*[\)\]]|(?:[-–—]\s*)?\(\s*(?:Teil|Part)\s+\d+)\s*[;,.!?…:]*$/i, '') // R51 Part/[Teil]
    .replace(/\s+[—–-]\s+(?:\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4})(\s+[—–-]\s+الجزء\s*[-:]?\s*\S+)?$/, '')
    .replace(/\s+[—–-]\s+الجزء\s*[-:]?\s*\S+(?:\s+من\s+\S+)?$/, '')
    .replace(/\s*(?:(?:[-–—]\s*)?[-–—|:·•/_*~+;,،]\s*(?:(?:Video|Recording|Session)\s+Part\s+\d+|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+part|(?:Teil|Part|Episode|Folge|Aufnahme|Recording|Sitzung|Session|Lesson|Lektion|Stunde|Video|Clip|Segment|Section|Abschnitt|Aufzeichnung|Mitschnitt|Chapter|Kapitel|Unit|Einheit|Modul|Module)\s*(?:[-_~|/+:@%&;?<>\\]?|[\^*$!•·◦●○▪▫‣⁃–—◆◇■□▲△★☆➤→►✦✧❖⬢⬣✿❀➔➜⟶➥➦➧➨➩➪➫➬➭➮➯➱➲➳➴➵➶➷➸➹➺➻➼➽➾➿➰])(?:\(|\)|\[|\]|{|}|"|,|'|«|»|‹|›|“|”|‘|’|„|؛|،)?\s*(?:\d+(?:\s*(?:of|von|\/)\s*\d+)?|I{1,3}|IV|VI{0,3}|IX|X|one|two|three|four|five|six|eins|zwei|drei|vier|fünf|fuenf|sechs)|(?:Teil|Part)\s*[\(\[\{]\s*\d+\s*[\)\]\}]|(?:Teil|Part)\s*(?:#|:|=|\.)\s*\d+|\{\s*\d+\s*\/\s*\d+\s*\}|[\(\[\{]\s*\d+\s+(?:of|von)\s+\d+\s*[\)\]\}]|[\(\[]\s*\d+\s*\/\s*\d+\s*[\)\]]|Pt\.?\s*\d+|(?:No\.?|Nr\.?|Nummer|Number|رقم)\s*(?:\d+|one|two|three|eins|zwei|drei|اثنين|اتنين|ثلاثة|تلاتة)|\d+\s*\/\s*\d+|\d+\s+(?:von|of)\s+\d+|\(\s*\d+\s*\)|\[\s*\d+\s*\]|\d+\.\s*Teil|\d+(?:st|nd|rd|th)\s+part|(?:erster|zweiter|dritter)\s+Teil|(?:الحلقة|التسجيل|الحصة|الدرس|الجلسة|المقطع|القسم|الفيديو|حلقة|تسجيل|مقطع|قسم|فيديو|جلسة|حصة|درس|محاضرة|لقاء|مقابلة|شرح|جزء|بارت)\s+\S+)|(?:[-–—]\s*)?\[\s*(?:Teil|Part)\s+\d+\s*\]|(?:[-–—]\s*)?\{\s*(?:Teil|Part)\s+\d+\s*\}|(?:[-–—]\s*)?#\s*\d+|(?:[-–—]\s*)?\(\s*Teil\s+\d+\s*\)|(?:[-–—]\s*)?[«"\']\s*(?:Teil|Part)\s+\d+\s*[»"\']|(?:[-–—]\s*)(?:Teil|Part)\s*\d+\s*[\)\]]|(?:[-–—]\s*)?\(\s*(?:Teil|Part)\s+\d+)\s*[;,.!?…:]*$/i, '') // R51 Part/[Teil]
    .replace(/\s+(?:Part|Teil)\s*➬\s*\d+\s*[;,.!?…:]*$/i, '') // R77 dash-less Part➬2
    .replace(/\s+(?:Part|Teil)\s*➭\s*\d+\s*[;,.!?…:]*$/i, '') // R78 dash-less Part➭2
    .replace(/\s+(?:Part|Teil)\s*➮\s*\d+\s*[;,.!?…:]*$/i, '') // R79 dash-less Part➮2
    .replace(/\s+(?:Part|Teil)\s*➯\s*\d+\s*[;,.!?…:]*$/i, '') // R80 dash-less Part➯2
    .replace(/\s+(?:Part|Teil)\s*➲\s*\d+\s*[;,.!?…:]*$/i, '') // R81 dash-less Part➲2
    .replace(/\s+(?:Part|Teil)\s*➳\s*\d+\s*[;,.!?…:]*$/i, '') // R82 dash-less Part➳2
    .replace(/\s+(?:Part|Teil)\s*➴\s*\d+\s*[;,.!?…:]*$/i, '') // R83 dash-less Part➴2
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿|(?:Part|Teil)\s*➿➿➿|(?:Part|Teil)\s*➰➰➰|(?:Part|Teil)\s*➿➰➿|(?:Part|Teil)\s*➰➿➰|(?:Part|Teil)\s*➿➿|(?:Part|Teil)\s*➰➰|(?:Part|Teil)\s*➰➿|(?:Part|Teil)\s*➿➰|(?:Part|Teil)\s*[➵➶➷➸➹➺➻➼➽➾➿➰])\s*\d+\s*[;,.!?…:]*$/i, '') // R97 Part➰➿2 // R96 Part➿➰2 // R92 dash-less Part➽2; R91 Part➼2; R90 Part➻2; R89 Part➺2; R88 ➹; R84/R85/R86/R87 ➵➶➷➸
    // R118: Part/Teil + any run of ➿/➰ (×22 and beyond);
    // '(Part-2)' has no loop arrow and stays terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:Part|Teil)\s*[➿➰]+\s*\d+\s*[;,.!?…:]*$/i, '')
    // R119: Part➿×23 itself passes (generic); dash-before-digit
    // and ➔-run kin polluted the runner group.
    .replace(/\s+(?:[-–—]\s*)?(?:Part|Teil)\s*(?:[➿➰]+\s*[-–—]|➔+\s*[-–—]?)\s*\d+\s*[;,.!?…:]*$/i, '')
    // R120: any arrow-glyph run and bare space/dash Part-2/Part 2
    // suffix polluted the group; '(Part-2)' stays terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:Part|Teil)\s*(?:[➜➤➢➣➥➦➧➨➩➪➫➬➭➮➯➱➲➳➴➵➶➷➸➹➺➻➼➽➾➔➿➰→►▶➡]+\s*[-–—]?|[-–—]|\s)\s*\d+\s*[;,.!?…:]*$/i, '')
    // R121: bare Part_2/Part:2/Part.2/Part/2/Part#2, Part (2)/
    // Part [2], {Part 2} polluted the group; {Part-2}/جزء-2
    // stay terminal like [Part-2]/الجزء-2 (standardized only).
    .replace(/\s+(?:[-–—]\s*)?(?:Part|Teil)\s*(?:[_:./#]|\s*[\(\[]\s*)\s*\d+\s*[\)\]]?\s*[;,.!?…:]*$/i, '')
    .replace(/\s+\{(?:Part|Teil)\s+\d+\}\s*[;,.!?…:]*$/i, '')
    // R122: bare Part+2/Part~2/Part=2/Part@2/Part%2/Part&2/
    // Part*2/Part|2/Part\2/Part;2/Part,2/Part<2>/Part{2}/
    // Part−2/Part·2/Part•2 and glued Part2 polluted the group;
    // bracketed-whole (Part+2)/[Part+2]/{Part+2}/جزء+2 stay
    // terminal like (Part-2) at 20:20 (standardized only).
    .replace(/\s+(?:[-–—]\s*)?(?:Part|Teil)\s*(?:[+~=@%&*|\\;،,<>−·•^$?!'\"`…]|\.{3}|\s*[\{<]\s*)\s*\d+\s*[\}>]?\s*[;,.!?…:]*$/i, '') // R124 bare Part…2
    .replace(/\s+(?:[-–—]\s*)?(?:Part|Teil)\d+\s*[;,.!?…:]*$/i, '')
    // R123: bare Part^2/Part$2/Part?2/Part!2/Part'2/Part"2/
    // Part`2 (separator class above) and جزء ٢/جزء ثاني/جزء2
    // polluted the group; (Part^2)/[Part^2]/جزء^2 stay terminal.
    .replace(/\s+(?:[-–—]\s*)?جزء\s*(?:\d+|أول|الأول|الاول|الأولى|ثان|ثاني|الثاني|ثالث|الثالث|رابع|خامس|سادس|سابع|ثامن|تاسع|عاشر|أخير|أخيرة|آخر|أخر|نهائي|نهائية|ختامي|ختامية|حادي عشر|حادية عشرة|ثاني عشر|ثانية عشرة|الحادي عشر|الثاني عشر)\s*[;,.!?…:]*$/, '') // R124 جزء أخير/سادس…عاشر, R126 جزء ثان/الأول/نهائي/ختامي
    // R126: bare Part 2 of 2/Teil 2 von 2/Part two/Teil zwei/
    // Part final/last/Teil letzter polluted the group;
    // (Part;2) terminal (standardized only).
    .replace(/\s+(?:[-–—]\s*)?(?:Part\s+\d+\s+of\s+\d+|Teil\s+\d+\s+von\s+\d+)\s*[;,.!?…:]*$/i, '')
    // R127: bare Part first/Teil erster, Part 2/2, Part II/
    // Teil II polluted the group; {جزء:2} terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:first|erster|II|III|IV|V)|(?:Part|Teil)\s+\d+\s*\/\s*\d+)\s*[;,.!?…:]*$/i, '')
    // R128: bare Part third/fourth, Teil dritter/vierter,
    // جزء 2/2 and الجزء <digit> polluted the group;
    // [جزء،2] terminal (standardized only).
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|zweiter|dritter|vierter|fünfter|sechster|siebter|achter|neunter|zehnter)|جزء\s+\d+\s*\/\s*\d+|الجزء\s+\d+)\s*[;,.!?…:]*$/i, '')
    // R129: bare الجزء الثاني/الثالث/الأخير, جزء 2 من 2,
    // Part II/II and جزء/الجزء II polluted the group;
    // [جزء+2] terminal (standardized only).
    .replace(/\s+(?:[-–—]\s*)?(?:الجزء\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الأخير|النهائي)|جزء\s+\d+\s+من\s+\d+|(?:Part|Teil)\s+(?:II|III|IV|V)\s*\/\s*(?:II|III|IV|V)|(?:جزء|الجزء)\s+(?:II|III|IV|V))\s*[;,.!?…:]*$/i, '')
    // R130: bare Part VI..X, Part/Teil III of/von III, جزء
    // الثالث من الثالث, Part third of third, Part No./number,
    // جزء/الجزء رقم, Part 1st/2nd/3rd, جزء تاني/تالت, الجزء
    // التاني/التالت/الختامي polluted the group; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:VI|VII|VIII|IX|X)|(?:Part|Teil)\s+(?:II|III|IV|V|VI|VII|VIII|IX|X)\s+(?:of|von)\s+(?:II|III|IV|V|VI|VII|VIII|IX|X)|جزء\s+(?:الثاني|الثالث|الرابع|الخامس)\s+من\s+(?:الثاني|الثالث|الرابع|الخامس)|Part\s+(?:second|third|fourth|fifth)\s+of\s+(?:second|third|fourth|fifth)|(?:Part|Teil)\s+(?:No\.?|number|Nummer)\s+\d+|(?:جزء|الجزء)\s+رقم\s+\d+|Part\s+\d+(?:st|nd|rd|th)|جزء\s+(?:تاني|تالت)|الجزء\s+(?:التاني|التالت|الختامي))\s*[;,.!?…:]*$/i, '')
    // R131: bare Part/Teil XI..XX, Part XI of XI, الجزء
    // الحادي عشر kin, Part eleventh/twelfth, Teil
    // elfter/zwölfter, جزء/الجزء تامن, جزء السادس من
    // السادس kin, Part sixth of sixth kin; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:XI|XII|XIII|XIV|XV|XVI|XVII|XVIII|XIX|XX)|(?:Part|Teil)\s+(?:XI|XII|XIII|XIV|XV|XVI)\s+(?:of|von)\s+(?:XI|XII|XIII|XIV|XV|XVI)|الجزء\s+(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+عشر|(?:Part|Teil)\s+(?:eleventh|twelfth|elfter|zwölfter)|جزء\s+تامن|الجزء\s+التامن|جزء\s+(?:السادس|السابع|الثامن|التاسع|العاشر)\s+من\s+(?:السادس|السابع|الثامن|التاسع|العاشر)|Part\s+(?:sixth|seventh|eighth|ninth|tenth)\s+of\s+(?:sixth|seventh|eighth|ninth|tenth))\s*[;,.!?…:]*$/i, '')
    // R132: bare Part/Teil XXI..XXX, Part XXI of XXI,
    // الجزء الحادي والعشرون kin, Part twenty-first kin,
    // Teil einundzwanzigster kin, جزء واحد وعشرين;
    // [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:XXI|XXII|XXIII|XXIV|XXV|XXX)|(?:Part|Teil)\s+(?:XXI|XXII|XXIII)\s+(?:of|von)\s+(?:XXI|XXII|XXIII)|الجزء\s+(?:الحادي|الثاني|الثالث|الرابع|الخامس|الواحد)\s+والعشر(?:ون|ين)|Part\s+(?:twenty-first|twenty-second|twenty-third)|Teil\s+(?:einundzwanzigster|zweiundzwanzigster|dreiundzwanzigster)|جزء\s+واحد\s+وعشرين|جزء\s+(?:الحادي|الثاني|الثالث)\s+والعشرين\s+من\s+(?:الحادي|الثاني|الثالث)\s+والعشرين|Part\s+(?:twenty-first|twenty-second)\s+of\s+(?:twenty-first|twenty-second))\s*[;,.!?…:]*$/i, '')
    // R133: bare Part/Teil XXVI..XXIX/XXXI..XXXV/XL, Part XXXI
    // of XXXI, الجزء السادس والعشرون kin, الجزء الحادي والثلاثون
    // kin, Part twenty-sixth/thirty-first kin, Teil
    // sechsundzwanzigster/einunddreißigster kin, جزء واحد
    // وثلاثين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:XXVI|XXVII|XXVIII|XXIX|XXXI|XXXII|XXXIII|XXXIV|XXXV|XL)|(?:Part|Teil)\s+(?:XXXI|XXXII|XXXIII)\s+(?:of|von)\s+(?:XXXI|XXXII|XXXIII)|الجزء\s+(?:السادس|السابع|الثامن|التاسع)\s+والعشر(?:ون|ين)|الجزء\s+(?:الحادي|الثاني|الثالث|الرابع|الخامس|الواحد)\s+والثلاث(?:ون|ين)|Part\s+(?:twenty-sixth|twenty-seventh|twenty-eighth|twenty-ninth|thirty-first|thirty-second|thirty-third)|Teil\s+(?:sechsundzwanzigster|siebenundzwanzigster|achtundzwanzigster|neunundzwanzigster|einunddreißigster|zweiunddreißigster|dreiunddreißigster)|جزء\s+واحد\s+وثلاثين|جزء\s+(?:الحادي|الثاني|الثالث)\s+والثلاثين\s+من\s+(?:الحادي|الثاني|الثالث)\s+والثلاثين|Part\s+(?:thirty-first|thirty-second|thirty-third)\s+of\s+(?:thirty-first|thirty-second|thirty-third))\s*[;,.!?…:]*$/i, '')
    // R134: bare Part/Teil XXXVI..XXXIX/XLI..XLV/L, Part XXXVI
    // of XXXVI, الجزء السادس والثلاثون kin, الجزء الحادي
    // والأربعون kin, Part thirty-sixth/forty-first kin, Teil
    // sechsunddreißigster/einundvierzigster kin, جزء ستة
    // وثلاثين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:XXXVI|XXXVII|XXXVIII|XXXIX|XLI|XLII|XLIII|XLIV|XLV|L)|(?:Part|Teil)\s+(?:XXXVI|XXXVII|XXXVIII)\s+(?:of|von)\s+(?:XXXVI|XXXVII|XXXVIII)|الجزء\s+(?:السادس|السابع|الثامن|التاسع)\s+والثلاث(?:ون|ين)|الجزء\s+(?:الحادي|الثاني)\s+والأربع(?:ون|ين)|Part\s+(?:thirty-sixth|thirty-seventh|thirty-eighth|thirty-ninth|forty-first)|Teil\s+(?:sechsunddreißigster|siebenunddreißigster|achtunddreißigster|neununddreißigster|einundvierzigster)|جزء\s+(?:ستة|سبعة)\s+وثلاثين|جزء\s+(?:السادس|السابع)\s+والثلاثين\s+من\s+(?:السادس|السابع)\s+والثلاثين|Part\s+(?:thirty-sixth|thirty-seventh)\s+of\s+(?:thirty-sixth|thirty-seventh))\s*[;,.!?…:]*$/i, '')
    // R135: bare Part/Teil XLVI..XLIX/LI/LII, Part XLVI of XLVI,
    // الجزء الثالث والأربعون kin, Part forty-sixth/fifty-first
    // kin, Teil sechsundvierzigster/einundfünfzigster kin, جزء
    // ثلاثة وأربعين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:XLVI|XLVII|XLVIII|XLIX|LI|LII)|(?:Part|Teil)\s+(?:XLVI|XLVII|XLVIII)\s+(?:of|von)\s+(?:XLVI|XLVII|XLVIII)|الجزء\s+(?:الثالث|الرابع|الخامس|السادس)\s+والأربع(?:ون|ين)|Part\s+(?:forty-sixth|forty-seventh|forty-eighth|forty-ninth|fifty-first|fifty-second)|Teil\s+(?:sechsundvierzigster|siebenundvierzigster|achtundvierzigster|neunundvierzigster|einundfünfzigster|zweiundfünfzigster)|جزء\s+(?:ثلاثة|أربعة)\s+وأربعين|جزء\s+(?:الثالث|الرابع)\s+والأربعين\s+من\s+(?:الثالث|الرابع)\s+والأربعين|Part\s+(?:forty-sixth|forty-seventh)\s+of\s+(?:forty-sixth|forty-seventh))\s*[;,.!?…:]*$/i, '')
    // R137: bare Part/Teil LXI..LXX, Part LXI of LXI, الجزء
    // الثالث والخمسون kin, الجزء الستون kin, Part
    // sixty-first/seventieth kin, Teil einundsechzigster/
    // siebzigster kin, جزء تسعة وأربعين..ستين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:LXI|LXII|LXIII|LXIV|LXV|LXVI|LXVII|LXVIII|LXIX|LXX)|(?:Part|Teil)\s+(?:LXI|LXII|LXIII)\s+(?:of|von)\s+(?:LXI|LXII|LXIII)|الجزء\s+(?:(?:الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والخمس(?:ون|ين)|الست(?:ون|ين)|(?:الحادي|الثاني|الثالث)\s+والست(?:ون|ين))|Part\s+(?:sixty-first|sixty-second|sixty-third|sixty-fourth|sixty-fifth|sixty-sixth|sixty-seventh|sixty-eighth|sixty-ninth|seventieth)|Teil\s+(?:einundsechzigster|zweiundsechzigster|dreiundsechzigster|vierundsechzigster|fünfundsechzigster|sechsundsechzigster|siebenundsechzigster|achtundsechzigster|neunundsechzigster|siebzigster)|جزء\s+(?:(?:تسعة|عشرة)\s+وأربعين|خمسين|(?:واحد|اتنين|تلاتة|أربعة|خمسة|ستة|سبعة|تمانية|تسعة)\s+وخمسين|ستين)|جزء\s+(?:الثالث|الرابع)\s+والخمسين\s+من\s+(?:الثالث|الرابع)\s+والخمسين|Part\s+(?:sixty-first|sixty-second)\s+of\s+(?:sixty-first|sixty-second))\s*[;,.!?…:]*$/i, '')
    // R139: bare Part/Teil LXXXI..XC, Part LXXXI of LXXXI,
    // الجزء الرابع والسبعون kin, الجزء الثمانون kin, Part
    // eighty-first/ninetieth kin, Teil einundachtzigster/
    // neunzigster kin, جزء اتنين وسبعين..ثمانين;
    // [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:LXXXI|LXXXII|LXXXIII|LXXXIV|LXXXV|LXXXVI|LXXXVII|LXXXVIII|LXXXIX|XC)|(?:Part|Teil)\s+(?:LXXXI|LXXXII|LXXXIII)\s+(?:of|von)\s+(?:LXXXI|LXXXII|LXXXIII)|الجزء\s+(?:(?:الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والسبع(?:ون|ين)|الثمان(?:ون|ين)|(?:الحادي|الثاني|الثالث)\s+والثمان(?:ون|ين))|Part\s+(?:eighty-first|eighty-second|eighty-third|eighty-fourth|eighty-fifth|eighty-sixth|eighty-seventh|eighty-eighth|eighty-ninth|ninetieth)|Teil\s+(?:einundachtzigster|zweiundachtzigster|dreiundachtzigster|vierundachtzigster|fünfundachtzigster|sechsundachtzigster|siebenundachtzigster|achtundachtzigster|neunundachtzigster|neunzigster)|جزء\s+(?:(?:اتنين|تلاتة|أربعة|خمسة|ستة|سبعة|تمانية|تسعة)\s+وسبعين|ثمانين|واحد\s+وثمانين)|جزء\s+(?:الرابع|الخامس)\s+والسبعين\s+من\s+(?:الرابع|الخامس)\s+والسبعين|Part\s+(?:eighty-first|eighty-second)\s+of\s+(?:eighty-first|eighty-second))\s*[;,.!?…:]*$/i, '')
    // R140: bare Part/Teil XCI..C, Part XCI of XCI,
    // الجزء الرابع والثمانون kin, الجزء التسعون kin, Part
    // ninety-first/hundredth kin, Teil einundneunzigster/
    // hundertster kin, جزء اتنين وتمانين..تسعين;
    // [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:XCI|XCII|XCIII|XCIV|XCV|XCVI|XCVII|XCVIII|XCIX|C)|(?:Part|Teil)\s+(?:XCI|XCII|XCIII)\s+(?:of|von)\s+(?:XCI|XCII|XCIII)|الجزء\s+(?:(?:الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والثمان(?:ون|ين)|التسع(?:ون|ين)|(?:الحادي|الثاني|الثالث)\s+والتسع(?:ون|ين))|Part\s+(?:ninety-first|ninety-second|ninety-third|ninety-fourth|ninety-fifth|ninety-sixth|ninety-seventh|ninety-eighth|ninety-ninth|hundredth)|Teil\s+(?:einundneunzigster|zweiundneunzigster|dreiundneunzigster|vierundneunzigster|fünfundneunzigster|sechsundneunzigster|siebenundneunzigster|achtundneunzigster|neunundneunzigster|hundertster)|جزء\s+(?:(?:اتنين|تلاتة|أربعة|خمسة|ستة|سبعة|تمانية|تسعة)\s+وتمانين|تسعين|واحد\s+وتسعين)|جزء\s+(?:الرابع|الخامس)\s+والثمانين\s+من\s+(?:الرابع|الخامس)\s+والثمانين|Part\s+(?:ninety-first|ninety-second)\s+of\s+(?:ninety-first|ninety-second))\s*[;,.!?…:]*$/i, '')
    // R141: bare Part/Teil CI..CX, Part CI of CI,
    // الجزء الرابع والتسعون kin, الجزء المائة kin, Part
    // hundred-first/hundred-tenth kin, Teil einhunderterster/
    // einhundertzehnter kin, جزء اتنين وتسعين..مية;
    // [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CI|CII|CIII|CIV|CV|CVI|CVII|CVIII|CIX|CX)|(?:Part|Teil)\s+(?:CI|CII|CIII)\s+(?:of|von)\s+(?:CI|CII|CIII)|الجزء\s+(?:(?:الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والتسع(?:ون|ين)|المائة|(?:الحادي|الثاني|الثالث)\s+والمائة)|Part\s+(?:hundred-first|hundred-second|hundred-third|hundred-fourth|hundred-fifth|hundred-sixth|hundred-seventh|hundred-eighth|hundred-ninth|hundred-tenth)|Teil\s+(?:einhunderterster|einhundertzweiter|einhundertdritter|einhundertvierter|einhundertfünfter|einhundertsechster|einhundertsiebter|einhundertachter|einhundertneunter|einhundertzehnter)|جزء\s+(?:(?:اتنين|تلاتة|أربعة|خمسة|ستة|سبعة|تمانية|تسعة)\s+وتسعين|مية|(?:واحد|اتنين|تلاتة)\s+ومية)|جزء\s+(?:الرابع|الخامس)\s+والتسعين\s+من\s+(?:الرابع|الخامس)\s+والتسعين|Part\s+(?:hundred-first|hundred-second)\s+of\s+(?:hundred-first|hundred-second))\s*[;,.!?…:]*$/i, '')
    // R142: bare Part/Teil CXI..CXX, Part CXI of CXI,
    // الجزء الرابع والمائة kin, الجزء الثالث عشر والمائة kin,
    // Part hundred-eleventh/hundred-twentieth kin, Teil
    // einhundertelfter/einhundertzwanzigster kin, جزء أربعة..
    // تلتاشر ومية; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CXI|CXII|CXIII|CXIV|CXV|CXVI|CXVII|CXVIII|CXIX|CXX)|(?:Part|Teil)\s+(?:CXI|CXII|CXIII)\s+(?:of|von)\s+(?:CXI|CXII|CXIII)|الجزء\s+(?:(?:الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر)\s+والمائة|(?:الحادي|الثاني|الثالث)\s+عشر\s+والمائة)|Part\s+(?:hundred-eleventh|hundred-twelfth|hundred-thirteenth|hundred-fourteenth|hundred-fifteenth|hundred-sixteenth|hundred-seventeenth|hundred-eighteenth|hundred-nineteenth|hundred-twentieth)|Teil\s+(?:einhundertelfter|einhundertzwölfter|einhundertdreizehnter|einhundertvierzehnter|einhundertfünfzehnter|einhundertsechzehnter|einhundertsiebzehnter|einhundertachtzehnter|einhundertneunzehnter|einhundertzwanzigster)|جزء\s+(?:(?:أربعة|خمسة|ستة|سبعة|تمانية|تسعة|عشرة|حداشر|اتناشر|تلتاشر)\s+ومية)|جزء\s+(?:الرابع|الخامس)\s+والمائة\s+من\s+(?:الرابع|الخامس)\s+والمائة|Part\s+(?:hundred-eleventh|hundred-twelfth)\s+of\s+(?:hundred-eleventh|hundred-twelfth))\s*[;,.!?…:]*$/i, '')
    // R164: bare Part/Teil CCCXXXI..CCCXL, Part CCCXXXI of CCCXXXI,
    // الجزء الحادي والثلاثون والثلاثمائة kin, Part three-hundred-thirty-first
    // kin, Teil dreihunderteinunddreißigster kin, جزء واحد وتلاتين وتلتمية
    // kin; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCCXXXVIII|CCCXXXIII|CCCXXXVII|CCCXXXII|CCCXXXIV|CCCXXXVI|CCCXXXIX|CCCXXXI|CCCXXXV|CCCXL)|(?:Part|Teil)\s+(?:CCCXXXI|CCCXXXII|CCCXXXIII)\s+(?:of|von)\s+(?:CCCXXXI|CCCXXXII|CCCXXXIII)|الجزء\s+(?:(?:الحادي والثلاثون|الثاني والثلاثون|الثالث والثلاثون|الرابع والثلاثون|الخامس والثلاثون|السادس والثلاثون|السابع والثلاثون|الثامن والثلاثون|التاسع والثلاثون|الأربعون)\s+والثلاثمائة)|Part\s+(?:three-hundred-(?:thirty-first|thirty-second|thirty-third|thirty-fourth|thirty-fifth|thirty-sixth|thirty-seventh|thirty-eighth|thirty-ninth|fortieth))|Teil\s+(?:dreihundert(?:einunddreißigster|zweiunddreißigster|dreiunddreißigster|vierunddreißigster|fünfunddreißigster|sechsunddreißigster|siebenunddreißigster|achtunddreißigster|neununddreißigster|vierzigster))|جزء\s+(?:(?:واحد وتلاتين|اتنين وتلاتين|تلاتة وتلاتين|أربعة وتلاتين|خمسة وتلاتين|ستة وتلاتين|سبعة وتلاتين|تمانية وتلاتين|تسعة وتلاتين|أربعين)\s+وتلتمية)|جزء\s+(?:الحادي والثلاثون|الثاني والثلاثون)\s+والثلاثمائة\s+من\s+(?:الحادي والثلاثون|الثاني والثلاثون)\s+والثلاثمائة|Part\s+(?:three-hundred-thirty-first|three-hundred-thirty-second)\s+of\s+(?:three-hundred-thirty-first|three-hundred-thirty-second))\s*[;,.!?…:]*$/i, '')
    // R163: bare Part/Teil CCCXXI..CCCXXX, Part CCCXXI of CCCXXI,
    // الجزء الحادي والعشرون والثلاثمائة kin, Part three-hundred-twenty-first
    // kin, Teil dreihunderteinundzwanzigster kin, جزء واحد وعشرين وتلتمية
    // kin; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCCXXVIII|CCCXXIII|CCCXXVII|CCCXXII|CCCXXIV|CCCXXVI|CCCXXIX|CCCXXI|CCCXXV|CCCXXX)|(?:Part|Teil)\s+(?:CCCXXI|CCCXXII|CCCXXIII)\s+(?:of|von)\s+(?:CCCXXI|CCCXXII|CCCXXIII)|الجزء\s+(?:(?:الحادي والعشرون|الثاني والعشرون|الثالث والعشرون|الرابع والعشرون|الخامس والعشرون|السادس والعشرون|السابع والعشرون|الثامن والعشرون|التاسع والعشرون|الثلاثون)\s+والثلاثمائة)|Part\s+(?:three-hundred-(?:twenty-first|twenty-second|twenty-third|twenty-fourth|twenty-fifth|twenty-sixth|twenty-seventh|twenty-eighth|twenty-ninth|thirtieth))|Teil\s+(?:dreihundert(?:einundzwanzigster|zweiundzwanzigster|dreiundzwanzigster|vierundzwanzigster|fünfundzwanzigster|sechsundzwanzigster|siebenundzwanzigster|achtundzwanzigster|neunundzwanzigster|dreißigster))|جزء\s+(?:(?:واحد وعشرين|اتنين وعشرين|تلاتة وعشرين|أربعة وعشرين|خمسة وعشرين|ستة وعشرين|سبعة وعشرين|تمانية وعشرين|تسعة وعشرين|تلاتين)\s+وتلتمية)|جزء\s+(?:الحادي والعشرون|الثاني والعشرون)\s+والثلاثمائة\s+من\s+(?:الحادي والعشرون|الثاني والعشرون)\s+والثلاثمائة|Part\s+(?:three-hundred-twenty-first|three-hundred-twenty-second)\s+of\s+(?:three-hundred-twenty-first|three-hundred-twenty-second))\s*[;,.!?…:]*$/i, '')
    // R162: bare Part/Teil CCCXI..CCCXX, Part CCCXI of CCCXI,
    // الجزء الحادي عشر والثلاثمائة kin, Part three-hundred-eleventh
    // kin, Teil dreihundertelfter kin, جزء حداشر وتلتمية
    // kin; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCCXVIII|CCCXIII|CCCXVII|CCCXII|CCCXIV|CCCXVI|CCCXIX|CCCXI|CCCXV|CCCXX)|(?:Part|Teil)\s+(?:CCCXI|CCCXII|CCCXIII)\s+(?:of|von)\s+(?:CCCXI|CCCXII|CCCXIII)|الجزء\s+(?:(?:الحادي عشر|الثاني عشر|الثالث عشر|الرابع عشر|الخامس عشر|السادس عشر|السابع عشر|الثامن عشر|التاسع عشر|العشرون)\s+والثلاثمائة)|Part\s+(?:three-hundred-(?:eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth))|Teil\s+(?:dreihundert(?:elfter|zwölfter|dreizehnter|vierzehnter|fünfzehnter|sechzehnter|siebzehnter|achtzehnter|neunzehnter|zwanzigster))|جزء\s+(?:(?:حداشر|اتناشر|تلتاشر|أربعتاشر|خمستاشر|ستاشر|سبعتاشر|تمنتاشر|تسعتاشر|عشرين)\s+وتلتمية)|جزء\s+(?:الحادي عشر|الثاني عشر)\s+والثلاثمائة\s+من\s+(?:الحادي عشر|الثاني عشر)\s+والثلاثمائة|Part\s+(?:three-hundred-eleventh|three-hundred-twelfth)\s+of\s+(?:three-hundred-eleventh|three-hundred-twelfth))\s*[;,.!?…:]*$/i, '')
    // R161: bare Part/Teil CCCI..CCCX, Part CCCI of CCCI,
    // الجزء الحادي والثلاثمائة kin, Part three-hundred-first
    // kin, Teil dreihunderterster kin, جزء واحد وتلتمية
    // kin; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCCVIII|CCCIII|CCCVII|CCCII|CCCIV|CCCVI|CCCIX|CCCI|CCCV|CCCX)|(?:Part|Teil)\s+(?:CCCI|CCCII|CCCIII)\s+(?:of|von)\s+(?:CCCI|CCCII|CCCIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر)\s+والثلاثمائة)|Part\s+(?:three-hundred-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth))|Teil\s+(?:dreihundert(?:erster|zweiter|dritter|vierter|fünfter|sechster|siebter|achter|neunter|zehnter))|جزء\s+(?:(?:واحد|اتنين|تلاتة|أربعة|خمسة|ستة|سبعة|تمانية|تسعة|عشرة)\s+وتلتمية)|جزء\s+(?:الحادي|الثاني)\s+والثلاثمائة\s+من\s+(?:الحادي|الثاني)\s+والثلاثمائة|Part\s+(?:three-hundred-first|three-hundred-second)\s+of\s+(?:three-hundred-first|three-hundred-second))\s*[;,.!?…:]*$/i, '')
    // R160: bare Part/Teil CCXCI..CCC, Part CCXCI of CCXCI,
    // الجزء الحادي والتسعون والمائتان kin, الجزء الثلاثمائة
    // kin, Part two-hundred-ninety-first/three-hundredth kin,
    // Teil zweihunderteinundneunzigster/dreihundertster
    // kin, جزء واحد وتسعين وميتين..تلتمية; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCXCVIII|CCXCIII|CCXCVII|CCXCII|CCXCIV|CCXCVI|CCXCIX|CCXCI|CCXCV|CCC)|(?:Part|Teil)\s+(?:CCXCI|CCXCII|CCXCIII)\s+(?:of|von)\s+(?:CCXCI|CCXCII|CCXCIII)|الجزء\s+(?:(?:الحادي والتسعون|الثاني والتسعون|الثالث والتسعون|الرابع والتسعون|الخامس والتسعون|السادس والتسعون|السابع والتسعون|الثامن والتسعون|التاسع والتسعون)\s+والمائتان)|الجزء\s+الثلاثمائة|Part\s+(?:two-hundred-(?:ninety-first|ninety-second|ninety-third|ninety-fourth|ninety-fifth|ninety-sixth|ninety-seventh|ninety-eighth|ninety-ninth))|Part\s+three-hundredth|Teil\s+(?:zweihundert(?:einundneunzigster|zweiundneunzigster|dreiundneunzigster|vierundneunzigster|fünfundneunzigster|sechsundneunzigster|siebenundneunzigster|achtundneunzigster|neunundneunzigster))|Teil\s+dreihundertster|جزء\s+(?:(?:واحد وتسعين|اتنين وتسعين|تلاتة وتسعين|أربعة وتسعين|خمسة وتسعين|ستة وتسعين|سبعة وتسعين|تمانية وتسعين|تسعة وتسعين)\s+وميتين)|جزء\s+تلتمية|جزء\s+(?:الحادي والتسعون|الثاني والتسعون)\s+والمائتان\s+من\s+(?:الحادي والتسعون|الثاني والتسعون)\s+والمائتان|Part\s+(?:two-hundred-ninety-first|two-hundred-ninety-second)\s+of\s+(?:two-hundred-ninety-first|two-hundred-ninety-second))\s*[;,.!?…:]*$/i, '')
    // R159: bare Part/Teil CCLXXXI..CCXC, Part CCLXXXI of CCLXXXI,
    // الجزء الحادي والثمانون والمائتان kin, الجزء التسعون والمائتان
    // kin, Part two-hundred-eighty-first/ninetieth kin,
    // Teil zweihunderteinundachtzigster/zweihundertneunzigster
    // kin, جزء واحد وتمانين وميتين..تسعين وميتين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCLXXXVIII|CCLXXXIII|CCLXXXVII|CCLXXXII|CCLXXXIV|CCLXXXVI|CCLXXXIX|CCLXXXI|CCLXXXV|CCXC)|(?:Part|Teil)\s+(?:CCLXXXI|CCLXXXII|CCLXXXIII)\s+(?:of|von)\s+(?:CCLXXXI|CCLXXXII|CCLXXXIII)|الجزء\s+(?:(?:الحادي والثمانون|الثاني والثمانون|الثالث والثمانون|الرابع والثمانون|الخامس والثمانون|السادس والثمانون|السابع والثمانون|الثامن والثمانون|التاسع والثمانون|التسعون)\s+والمائتان)|Part\s+(?:two-hundred-(?:eighty-first|eighty-second|eighty-third|eighty-fourth|eighty-fifth|eighty-sixth|eighty-seventh|eighty-eighth|eighty-ninth|ninetieth))|Teil\s+(?:zweihundert(?:einundachtzigster|zweiundachtzigster|dreiundachtzigster|vierundachtzigster|fünfundachtzigster|sechsundachtzigster|siebenundachtzigster|achtundachtzigster|neunundachtzigster|neunzigster))|جزء\s+(?:(?:واحد وتمانين|اتنين وتمانين|تلاتة وتمانين|أربعة وتمانين|خمسة وتمانين|ستة وتمانين|سبعة وتمانين|تمانية وتمانين|تسعة وتمانين|تسعين)\s+وميتين)|جزء\s+(?:الحادي والثمانون|الثاني والثمانون)\s+والمائتان\s+من\s+(?:الحادي والثمانون|الثاني والثمانون)\s+والمائتان|Part\s+(?:two-hundred-eighty-first|two-hundred-eighty-second)\s+of\s+(?:two-hundred-eighty-first|two-hundred-eighty-second))\s*[;,.!?…:]*$/i, '')
    // R158: bare Part/Teil CCLXXI..CCLXXX, Part CCLXXI of CCLXXI,
    // الجزء الحادي والسبعون والمائتان kin, الجزء الثمانون والمائتان
    // kin, Part two-hundred-seventy-first/eightieth kin,
    // Teil zweihunderteinundsiebzigster/zweihundertachtzigster
    // kin, جزء واحد وسبعين وميتين..تمانين وميتين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCLXXVIII|CCLXXIII|CCLXXVII|CCLXXII|CCLXXIV|CCLXXVI|CCLXXIX|CCLXXI|CCLXXV|CCLXXX)|(?:Part|Teil)\s+(?:CCLXXI|CCLXXII|CCLXXIII)\s+(?:of|von)\s+(?:CCLXXI|CCLXXII|CCLXXIII)|الجزء\s+(?:(?:الحادي والسبعون|الثاني والسبعون|الثالث والسبعون|الرابع والسبعون|الخامس والسبعون|السادس والسبعون|السابع والسبعون|الثامن والسبعون|التاسع والسبعون|الثمانون)\s+والمائتان)|Part\s+(?:two-hundred-(?:seventy-first|seventy-second|seventy-third|seventy-fourth|seventy-fifth|seventy-sixth|seventy-seventh|seventy-eighth|seventy-ninth|eightieth))|Teil\s+(?:zweihundert(?:einundsiebzigster|zweiundsiebzigster|dreiundsiebzigster|vierundsiebzigster|fünfundsiebzigster|sechsundsiebzigster|siebenundsiebzigster|achtundsiebzigster|neunundsiebzigster|achtzigster))|جزء\s+(?:(?:واحد وسبعين|اتنين وسبعين|تلاتة وسبعين|أربعة وسبعين|خمسة وسبعين|ستة وسبعين|سبعة وسبعين|تمانية وسبعين|تسعة وسبعين|تمانين)\s+وميتين)|جزء\s+(?:الحادي والسبعون|الثاني والسبعون)\s+والمائتان\s+من\s+(?:الحادي والسبعون|الثاني والسبعون)\s+والمائتان|Part\s+(?:two-hundred-seventy-first|two-hundred-seventy-second)\s+of\s+(?:two-hundred-seventy-first|two-hundred-seventy-second))\s*[;,.!?…:]*$/i, '')
    // R157: bare Part/Teil CCLXI..CCLXX, Part CCLXI of CCLXI,
    // الجزء الحادي والستون والمائتان kin, الجزء السبعون والمائتان
    // kin, Part two-hundred-sixty-first/seventieth kin,
    // Teil zweihunderteinundsechzigster/zweihundertsiebzigster
    // kin, جزء واحد وستين وميتين..سبعين وميتين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCLXVIII|CCLXIII|CCLXVII|CCLXII|CCLXIV|CCLXVI|CCLXIX|CCLXI|CCLXV|CCLXX)|(?:Part|Teil)\s+(?:CCLXI|CCLXII|CCLXIII)\s+(?:of|von)\s+(?:CCLXI|CCLXII|CCLXIII)|الجزء\s+(?:(?:الحادي والستون|الثاني والستون|الثالث والستون|الرابع والستون|الخامس والستون|السادس والستون|السابع والستون|الثامن والستون|التاسع والستون|السبعون)\s+والمائتان)|Part\s+(?:two-hundred-(?:sixty-first|sixty-second|sixty-third|sixty-fourth|sixty-fifth|sixty-sixth|sixty-seventh|sixty-eighth|sixty-ninth|seventieth))|Teil\s+(?:zweihundert(?:einundsechzigster|zweiundsechzigster|dreiundsechzigster|vierundsechzigster|fünfundsechzigster|sechsundsechzigster|siebenundsechzigster|achtundsechzigster|neunundsechzigster|siebzigster))|جزء\s+(?:(?:واحد وستين|اتنين وستين|تلاتة وستين|أربعة وستين|خمسة وستين|ستة وستين|سبعة وستين|تمانية وستين|تسعة وستين|سبعين)\s+وميتين)|جزء\s+(?:الحادي والستون|الثاني والستون)\s+والمائتان\s+من\s+(?:الحادي والستون|الثاني والستون)\s+والمائتان|Part\s+(?:two-hundred-sixty-first|two-hundred-sixty-second)\s+of\s+(?:two-hundred-sixty-first|two-hundred-sixty-second))\s*[;,.!?…:]*$/i, '')
    // R156: bare Part/Teil CCLI..CCLX, Part CCLI of CCLI,
    // الجزء الحادي والخمسون والمائتان kin, الجزء الستون والمائتان
    // kin, Part two-hundred-fifty-first/sixtieth kin,
    // Teil zweihunderteinundfünfzigster/zweihundertsechzigster
    // kin, جزء واحد وخمسين وميتين..ستين وميتين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCLVIII|CCLIII|CCLVII|CCLII|CCLIV|CCLVI|CCLIX|CCLI|CCLV|CCLX)|(?:Part|Teil)\s+(?:CCLI|CCLII|CCLIII)\s+(?:of|von)\s+(?:CCLI|CCLII|CCLIII)|الجزء\s+(?:(?:الحادي والخمسون|الثاني والخمسون|الثالث والخمسون|الرابع والخمسون|الخامس والخمسون|السادس والخمسون|السابع والخمسون|الثامن والخمسون|التاسع والخمسون|الستون)\s+والمائتان)|Part\s+(?:two-hundred-(?:fifty-first|fifty-second|fifty-third|fifty-fourth|fifty-fifth|fifty-sixth|fifty-seventh|fifty-eighth|fifty-ninth|sixtieth))|Teil\s+(?:zweihundert(?:einundfünfzigster|zweiundfünfzigster|dreiundfünfzigster|vierundfünfzigster|fünfundfünfzigster|sechsundfünfzigster|siebenundfünfzigster|achtundfünfzigster|neunundfünfzigster|sechzigster))|جزء\s+(?:(?:واحد وخمسين|اتنين وخمسين|تلاتة وخمسين|أربعة وخمسين|خمسة وخمسين|ستة وخمسين|سبعة وخمسين|تمانية وخمسين|تسعة وخمسين|ستين)\s+وميتين)|جزء\s+(?:الحادي والخمسون|الثاني والخمسون)\s+والمائتان\s+من\s+(?:الحادي والخمسون|الثاني والخمسون)\s+والمائتان|Part\s+(?:two-hundred-fifty-first|two-hundred-fifty-second)\s+of\s+(?:two-hundred-fifty-first|two-hundred-fifty-second))\s*[;,.!?…:]*$/i, '')
    // R155: bare Part/Teil CCXLI..CCL, Part CCXLI of CCXLI,
    // الجزء الحادي والأربعون والمائتان kin, الجزء الخمسون والمائتان
    // kin, Part two-hundred-forty-first/fiftieth kin,
    // Teil zweihunderteinundvierzigster/zweihundertfünfzigster
    // kin, جزء واحد وأربعين وميتين..خمسين وميتين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCXLVIII|CCXLIII|CCXLVII|CCXLII|CCXLIV|CCXLVI|CCXLIX|CCXLI|CCXLV|CCL)|(?:Part|Teil)\s+(?:CCXLI|CCXLII|CCXLIII)\s+(?:of|von)\s+(?:CCXLI|CCXLII|CCXLIII)|الجزء\s+(?:(?:الحادي والأربعون|الثاني والأربعون|الثالث والأربعون|الرابع والأربعون|الخامس والأربعون|السادس والأربعون|السابع والأربعون|الثامن والأربعون|التاسع والأربعون|الخمسون)\s+والمائتان)|Part\s+(?:two-hundred-(?:forty-first|forty-second|forty-third|forty-fourth|forty-fifth|forty-sixth|forty-seventh|forty-eighth|forty-ninth|fiftieth))|Teil\s+(?:zweihundert(?:einundvierzigster|zweiundvierzigster|dreiundvierzigster|vierundvierzigster|fünfundvierzigster|sechsundvierzigster|siebenundvierzigster|achtundvierzigster|neunundvierzigster|fünfzigster))|جزء\s+(?:(?:واحد وأربعين|اتنين وأربعين|تلاتة وأربعين|أربعة وأربعين|خمسة وأربعين|ستة وأربعين|سبعة وأربعين|تمانية وأربعين|تسعة وأربعين|خمسين)\s+وميتين)|جزء\s+(?:الحادي والأربعون|الثاني والأربعون)\s+والمائتان\s+من\s+(?:الحادي والأربعون|الثاني والأربعون)\s+والمائتان|Part\s+(?:two-hundred-forty-first|two-hundred-forty-second)\s+of\s+(?:two-hundred-forty-first|two-hundred-forty-second))\s*[;,.!?…:]*$/i, '')
    // R154: bare Part/Teil CCXXXI..CCXL, Part CCXXXI of CCXXXI,
    // الجزء الحادي والثلاثون والمائتان kin, الجزء الأربعون والمائتان
    // kin, Part two-hundred-thirty-first/fortieth kin,
    // Teil zweihunderteinunddreißigster/zweihundertvierzigster
    // kin, جزء واحد وتلاتين وميتين..أربعين وميتين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCXXXVIII|CCXXXIII|CCXXXVII|CCXXXII|CCXXXIV|CCXXXVI|CCXXXIX|CCXXXI|CCXXXV|CCXL)|(?:Part|Teil)\s+(?:CCXXXI|CCXXXII|CCXXXIII)\s+(?:of|von)\s+(?:CCXXXI|CCXXXII|CCXXXIII)|الجزء\s+(?:(?:الحادي والثلاثون|الثاني والثلاثون|الثالث والثلاثون|الرابع والثلاثون|الخامس والثلاثون|السادس والثلاثون|السابع والثلاثون|الثامن والثلاثون|التاسع والثلاثون|الأربعون)\s+والمائتان)|Part\s+(?:two-hundred-(?:thirty-first|thirty-second|thirty-third|thirty-fourth|thirty-fifth|thirty-sixth|thirty-seventh|thirty-eighth|thirty-ninth|fortieth))|Teil\s+(?:zweihundert(?:einunddreißigster|zweiunddreißigster|dreiunddreißigster|vierunddreißigster|fünfunddreißigster|sechsunddreißigster|siebenunddreißigster|achtunddreißigster|neununddreißigster|vierzigster))|جزء\s+(?:(?:واحد وتلاتين|اتنين وتلاتين|تلاتة وتلاتين|أربعة وتلاتين|خمسة وتلاتين|ستة وتلاتين|سبعة وتلاتين|تمانية وتلاتين|تسعة وتلاتين|أربعين)\s+وميتين)|جزء\s+(?:الحادي والثلاثون|الثاني والثلاثون)\s+والمائتان\s+من\s+(?:الحادي والثلاثون|الثاني والثلاثون)\s+والمائتان|Part\s+(?:two-hundred-thirty-first|two-hundred-thirty-second)\s+of\s+(?:two-hundred-thirty-first|two-hundred-thirty-second))\s*[;,.!?…:]*$/i, '')
    // R153: bare Part/Teil CCXXI..CCXXX, Part CCXXI of CCXXI,
    // الجزء الحادي والعشرون والمائتان kin, الجزء الثلاثون والمائتان
    // kin, Part two-hundred-twenty-first/thirtieth kin,
    // Teil zweihunderteinundzwanzigster/zweihundertdreißigster
    // kin, جزء واحد وعشرين وميتين..تلاتين وميتين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCXXVIII|CCXXIII|CCXXVII|CCXXII|CCXXIV|CCXXVI|CCXXIX|CCXXI|CCXXV|CCXXX)|(?:Part|Teil)\s+(?:CCXXI|CCXXII|CCXXIII)\s+(?:of|von)\s+(?:CCXXI|CCXXII|CCXXIII)|الجزء\s+(?:(?:الحادي والعشرون|الثاني والعشرون|الثالث والعشرون|الرابع والعشرون|الخامس والعشرون|السادس والعشرون|السابع والعشرون|الثامن والعشرون|التاسع والعشرون|الثلاثون)\s+والمائتان)|Part\s+(?:two-hundred-(?:twenty-first|twenty-second|twenty-third|twenty-fourth|twenty-fifth|twenty-sixth|twenty-seventh|twenty-eighth|twenty-ninth|thirtieth))|Teil\s+(?:zweihundert(?:einundzwanzigster|zweiundzwanzigster|dreiundzwanzigster|vierundzwanzigster|fünfundzwanzigster|sechsundzwanzigster|siebenundzwanzigster|achtundzwanzigster|neunundzwanzigster|dreißigster))|جزء\s+(?:(?:واحد وعشرين|اتنين وعشرين|تلاتة وعشرين|أربعة وعشرين|خمسة وعشرين|ستة وعشرين|سبعة وعشرين|تمانية وعشرين|تسعة وعشرين|تلاتين)\s+وميتين)|جزء\s+(?:الحادي والعشرون|الثاني والعشرون)\s+والمائتان\s+من\s+(?:الحادي والعشرون|الثاني والعشرون)\s+والمائتان|Part\s+(?:two-hundred-twenty-first|two-hundred-twenty-second)\s+of\s+(?:two-hundred-twenty-first|two-hundred-twenty-second))\s*[;,.!?…:]*$/i, '')
    // R152: bare Part/Teil CCXI..CCXX, Part CCXI of CCXI,
    // الجزء الحادي عشر والمائتان kin, الجزء العشرون والمائتان
    // kin, Part two-hundred-eleventh/twentieth kin,
    // Teil zweihundertelfter/zweihundertzwanzigster
    // kin, جزء حداشر وميتين..عشرين وميتين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCXI|CCXII|CCXIII|CCXIV|CCXV|CCXVI|CCXVII|CCXVIII|CCXIX|CCXX)|(?:Part|Teil)\s+(?:CCXI|CCXII|CCXIII)\s+(?:of|von)\s+(?:CCXI|CCXII|CCXIII)|الجزء\s+(?:(?:الحادي عشر|الثاني عشر|الثالث عشر|الرابع عشر|الخامس عشر|السادس عشر|السابع عشر|الثامن عشر|التاسع عشر|العشرون)\s+والمائتان)|Part\s+(?:two-hundred-(?:eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth))|Teil\s+(?:zweihundert(?:elfter|zwölfter|dreizehnter|vierzehnter|fünfzehnter|sechzehnter|siebzehnter|achtzehnter|neunzehnter|zwanzigster))|جزء\s+(?:(?:حداشر|اتناشر|تلتاشر|أربعتاشر|خمستاشر|ستاشر|سبعتاشر|تمنتاشر|تسعتاشر|عشرين)\s+وميتين)|جزء\s+(?:الحادي عشر|الثاني عشر)\s+والمائتان\s+من\s+(?:الحادي عشر|الثاني عشر)\s+والمائتان|Part\s+(?:two-hundred-eleventh|two-hundred-twelfth)\s+of\s+(?:two-hundred-eleventh|two-hundred-twelfth))\s*[;,.!?…:]*$/i, '')
    // R151: bare Part/Teil CCI..CCX, Part CCI of CCI,
    // الجزء الحادي والمائتان kin, الجزء العاشر والمائتان
    // kin, Part two-hundred-first/tenth kin,
    // Teil zweihunderterster/zweihundertzehnter
    // kin, جزء واحد وميتين..عشرة وميتين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCI|CCII|CCIII|CCIV|CCV|CCVI|CCVII|CCVIII|CCIX|CCX)|(?:Part|Teil)\s+(?:CCI|CCII|CCIII)\s+(?:of|von)\s+(?:CCI|CCII|CCIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر)\s+والمائتان)|Part\s+(?:two-hundred-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth))|Teil\s+(?:zweihundert(?:erster|zweiter|dritter|vierter|fünfter|sechster|siebter|achter|neunter|zehnter))|جزء\s+(?:(?:واحد|اتنين|تلاتة|أربعة|خمسة|ستة|سبعة|تمانية|تسعة|عشرة)\s+وميتين)|جزء\s+(?:الحادي|الثاني)\s+والمائتان\s+من\s+(?:الحادي|الثاني)\s+والمائتان|Part\s+(?:two-hundred-first|two-hundred-second)\s+of\s+(?:two-hundred-first|two-hundred-second))\s*[;,.!?…:]*$/i, '')
    // R150: bare Part/Teil CXCI..CC, Part CXCI of CXCI,
    // الجزء الحادي والتسعون والمائة kin, الجزء المائتان
    // kin, Part hundred-ninety-first/two-hundredth kin,
    // Teil einhunderteinundneunzigster/zweihundertster
    // kin, جزء واحد وتسعين..ميتين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CXCI|CXCII|CXCIII|CXCIV|CXCV|CXCVI|CXCVII|CXCVIII|CXCIX|CC)|(?:Part|Teil)\s+(?:CXCI|CXCII|CXCIII)\s+(?:of|von)\s+(?:CXCI|CXCII|CXCIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والتسعون\s+والمائة|المائتان)|Part\s+(?:hundred-ninety-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|two-hundredth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)neunzigster|zweihundertster)|جزء\s+(?:(?:واحد\s+وتسعين|اتنين\s+وتسعين|تلاتة\s+وتسعين|أربعة\s+وتسعين|خمسة\s+وتسعين|ستة\s+وتسعين|سبعة\s+وتسعين|تمانية\s+وتسعين|تسعة\s+وتسعين)\s+ومية|ميتين)|جزء\s+(?:الحادي|الثاني)\s+والتسعون\s+والمائة\s+من\s+(?:الحادي|الثاني)\s+والتسعون\s+والمائة|Part\s+(?:hundred-ninety-first|hundred-ninety-second)\s+of\s+(?:hundred-ninety-first|hundred-ninety-second))\s*[;,.!?…:]*$/i, '')
    // R149: bare Part/Teil CLXXXI..CXC, Part CLXXXI of CLXXXI,
    // الجزء الحادي والثمانون والمائة kin, الجزء التسعون
    // والمائة kin, Part hundred-eighty-first/
    // hundred-ninetieth kin, Teil einhunderteinundachtzigster/
    // einhundertneunzigster kin, جزء واحد وتمانين..تسعين
    // ومية; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CLXXXI|CLXXXII|CLXXXIII|CLXXXIV|CLXXXV|CLXXXVI|CLXXXVII|CLXXXVIII|CLXXXIX|CXC)|(?:Part|Teil)\s+(?:CLXXXI|CLXXXII|CLXXXIII)\s+(?:of|von)\s+(?:CLXXXI|CLXXXII|CLXXXIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والثمانون\s+والمائة|التسعون\s+والمائة)|Part\s+(?:hundred-eighty-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|hundred-ninetieth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)achtzigster|einhundertneunzigster)|جزء\s+(?:(?:واحد\s+وتمانين|اتنين\s+وتمانين|تلاتة\s+وتمانين|أربعة\s+وتمانين|خمسة\s+وتمانين|ستة\s+وتمانين|سبعة\s+وتمانين|تمانية\s+وتمانين|تسعة\s+وتمانين|تسعين)\s+ومية)|جزء\s+(?:الحادي|الثاني)\s+والثمانون\s+والمائة\s+من\s+(?:الحادي|الثاني)\s+والثمانون\s+والمائة|Part\s+(?:hundred-eighty-first|hundred-eighty-second)\s+of\s+(?:hundred-eighty-first|hundred-eighty-second))\s*[;,.!?…:]*$/i, '')
    // R148: bare Part/Teil CLXXI..CLXXX, Part CLXXI of CLXXI,
    // الجزء الحادي والسبعون والمائة kin, الجزء الثمانون
    // والمائة kin, Part hundred-seventy-first/
    // hundred-eightieth kin, Teil einhunderteinundsiebzigster/
    // einhundertachtzigster kin, جزء واحد وسبعين..ثمانين
    // ومية; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CLXXI|CLXXII|CLXXIII|CLXXIV|CLXXV|CLXXVI|CLXXVII|CLXXVIII|CLXXIX|CLXXX)|(?:Part|Teil)\s+(?:CLXXI|CLXXII|CLXXIII)\s+(?:of|von)\s+(?:CLXXI|CLXXII|CLXXIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والسبعون\s+والمائة|الثمانون\s+والمائة)|Part\s+(?:hundred-seventy-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|hundred-eightieth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)siebzigster|einhundertachtzigster)|جزء\s+(?:(?:واحد\s+وسبعين|اتنين\s+وسبعين|تلاتة\s+وسبعين|أربعة\s+وسبعين|خمسة\s+وسبعين|ستة\s+وسبعين|سبعة\s+وسبعين|تمانية\s+وسبعين|تسعة\s+وسبعين|ثمانين)\s+ومية)|جزء\s+(?:الحادي|الثاني)\s+والسبعون\s+والمائة\s+من\s+(?:الحادي|الثاني)\s+والسبعون\s+والمائة|Part\s+(?:hundred-seventy-first|hundred-seventy-second)\s+of\s+(?:hundred-seventy-first|hundred-seventy-second))\s*[;,.!?…:]*$/i, '')
    // R147: bare Part/Teil CLXI..CLXX, Part CLXI of CLXI,
    // الجزء الحادي والستون والمائة kin, الجزء السبعون
    // والمائة kin, Part hundred-sixty-first/
    // hundred-seventieth kin, Teil einhunderteinundsechzigster/
    // einhundertsiebzigster kin, جزء واحد وستين..سبعين
    // ومية; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CLXI|CLXII|CLXIII|CLXIV|CLXV|CLXVI|CLXVII|CLXVIII|CLXIX|CLXX)|(?:Part|Teil)\s+(?:CLXI|CLXII|CLXIII)\s+(?:of|von)\s+(?:CLXI|CLXII|CLXIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والستون\s+والمائة|السبعون\s+والمائة)|Part\s+(?:hundred-sixty-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|hundred-seventieth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)sechzigster|einhundertsiebzigster)|جزء\s+(?:(?:واحد\s+وستين|اتنين\s+وستين|تلاتة\s+وستين|أربعة\s+وستين|خمسة\s+وستين|ستة\s+وستين|سبعة\s+وستين|تمانية\s+وستين|تسعة\s+وستين|سبعين)\s+ومية)|جزء\s+(?:الحادي|الثاني)\s+والستون\s+والمائة\s+من\s+(?:الحادي|الثاني)\s+والستون\s+والمائة|Part\s+(?:hundred-sixty-first|hundred-sixty-second)\s+of\s+(?:hundred-sixty-first|hundred-sixty-second))\s*[;,.!?…:]*$/i, '')
    // R146: bare Part/Teil CLI..CLX, Part CLI of CLI,
    // الجزء الحادي والخمسون والمائة kin, الجزء الستون
    // والمائة kin, Part hundred-fifty-first/
    // hundred-sixtieth kin, Teil einhunderteinundfünfzigster/
    // einhundertsechzigster kin, جزء واحد وخمسين..ستين
    // ومية; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CLI|CLII|CLIII|CLIV|CLV|CLVI|CLVII|CLVIII|CLIX|CLX)|(?:Part|Teil)\s+(?:CLI|CLII|CLIII)\s+(?:of|von)\s+(?:CLI|CLII|CLIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والخمسون\s+والمائة|الستون\s+والمائة)|Part\s+(?:hundred-fifty-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|hundred-sixtieth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)fünfzigster|einhundertsechzigster)|جزء\s+(?:(?:واحد\s+وخمسين|اتنين\s+وخمسين|تلاتة\s+وخمسين|أربعة\s+وخمسين|خمسة\s+وخمسين|ستة\s+وخمسين|سبعة\s+وخمسين|تمانية\s+وخمسين|تسعة\s+وخمسين|ستين)\s+ومية)|جزء\s+(?:الحادي|الثاني)\s+والخمسون\s+والمائة\s+من\s+(?:الحادي|الثاني)\s+والخمسون\s+والمائة|Part\s+(?:hundred-fifty-first|hundred-fifty-second)\s+of\s+(?:hundred-fifty-first|hundred-fifty-second))\s*[;,.!?…:]*$/i, '')
    // R145: bare Part/Teil CXLI..CL, Part CXLI of CXLI,
    // الجزء الحادي والأربعون والمائة kin, الجزء الخمسون
    // والمائة kin, Part hundred-forty-first/
    // hundred-fiftieth kin, Teil einhunderteinundvierzigster/
    // einhundertfünfzigster kin, جزء واحد وأربعين..خمسين
    // ومية; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CXLI|CXLII|CXLIII|CXLIV|CXLV|CXLVI|CXLVII|CXLVIII|CXLIX|CL)|(?:Part|Teil)\s+(?:CXLI|CXLII|CXLIII)\s+(?:of|von)\s+(?:CXLI|CXLII|CXLIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والأربعون\s+والمائة|الخمسون\s+والمائة)|Part\s+(?:hundred-forty-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|hundred-fiftieth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)vierzigster|einhundertfünfzigster)|جزء\s+(?:(?:واحد\s+وأربعين|اتنين\s+وأربعين|تلاتة\s+وأربعين|أربعة\s+وأربعين|خمسة\s+وأربعين|ستة\s+وأربعين|سبعة\s+وأربعين|تمانية\s+وأربعين|تسعة\s+وأربعين|خمسين)\s+ومية)|جزء\s+(?:الحادي|الثاني)\s+والأربعون\s+والمائة\s+من\s+(?:الحادي|الثاني)\s+والأربعون\s+والمائة|Part\s+(?:hundred-forty-first|hundred-forty-second)\s+of\s+(?:hundred-forty-first|hundred-forty-second))\s*[;,.!?…:]*$/i, '')
    // R144: bare Part/Teil CXXXI..CXL, Part CXXXI of CXXXI,
    // الجزء الرابع والعشرون والمائة kin, الجزء الثالث
    // والثلاثون والمائة kin, Part hundred-thirty-first/
    // hundred-fortieth kin, Teil einhunderteinunddreißigster/
    // einhundertvierzigster kin, جزء أربعة وعشرين..تلاتة
    // وتلاتين ومية; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CXXXI|CXXXII|CXXXIII|CXXXIV|CXXXV|CXXXVI|CXXXVII|CXXXVIII|CXXXIX|CXL)|(?:Part|Teil)\s+(?:CXXXI|CXXXII|CXXXIII)\s+(?:of|von)\s+(?:CXXXI|CXXXII|CXXXIII)|الجزء\s+(?:(?:الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والعشرون\s+والمائة|الثلاثون\s+والمائة|(?:الحادي|الثاني|الثالث)\s+والثلاثون\s+والمائة)|Part\s+(?:hundred-thirty-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|hundred-fortieth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)dreißigster|einhundertvierzigster)|جزء\s+(?:(?:أربعة\s+وعشرين|خمسة\s+وعشرين|ستة\s+وعشرين|سبعة\s+وعشرين|تمانية\s+وعشرين|تسعة\s+وعشرين|تلاتين|واحد\s+وتلاتين|اتنين\s+وتلاتين|تلاتة\s+وتلاتين)\s+ومية)|جزء\s+(?:الرابع|الخامس)\s+والعشرون\s+والمائة\s+من\s+(?:الرابع|الخامس)\s+والعشرون\s+والمائة|Part\s+(?:hundred-thirty-first|hundred-thirty-second)\s+of\s+(?:hundred-thirty-first|hundred-thirty-second))\s*[;,.!?…:]*$/i, '')
    // R143: bare Part/Teil CXXI..CXXX, Part CXXI of CXXI,
    // الجزء الرابع عشر والمائة kin, الجزء الثالث والعشرون
    // والمائة kin, Part hundred-twenty-first/hundred-
    // thirtieth kin, Teil einhunderteinundzwanzigster/
    // einhundertdreißigster kin, جزء أربعتاشر..تلاتة
    // وعشرين ومية; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CXXI|CXXII|CXXIII|CXXIV|CXXV|CXXVI|CXXVII|CXXVIII|CXXIX|CXXX)|(?:Part|Teil)\s+(?:CXXI|CXXII|CXXIII)\s+(?:of|von)\s+(?:CXXI|CXXII|CXXIII)|الجزء\s+(?:(?:الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+عشر\s+والمائة|العشرون\s+والمائة|(?:الحادي|الثاني|الثالث)\s+والعشرون\s+والمائة)|Part\s+(?:hundred-twenty-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|hundred-thirtieth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)zwanzigster|einhundertdreißigster)|جزء\s+(?:(?:أربعتاشر|خمستاشر|ستاشر|سبعتاشر|تمنتاشر|تسعتاشر|عشرين|واحد\s+وعشرين|اتنين\s+وعشرين|تلاتة\s+وعشرين)\s+ومية)|جزء\s+(?:الرابع|الخامس)\s+عشر\s+والمائة\s+من\s+(?:الرابع|الخامس)\s+عشر\s+والمائة|Part\s+(?:hundred-twenty-first|hundred-twenty-second)\s+of\s+(?:hundred-twenty-first|hundred-twenty-second))\s*[;,.!?…:]*$/i, '')
    // R138: bare Part/Teil LXXI..LXXX, Part LXXI of LXXI, الجزء
    // الرابع والستون kin, الجزء السبعون kin, Part
    // seventy-first/eightieth kin, Teil einundsiebzigster/
    // achtzigster kin, جزء واحد وستين..سبعين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:LXXI|LXXII|LXXIII|LXXIV|LXXV|LXXVI|LXXVII|LXXVIII|LXXIX|LXXX)|(?:Part|Teil)\s+(?:LXXI|LXXII|LXXIII)\s+(?:of|von)\s+(?:LXXI|LXXII|LXXIII)|الجزء\s+(?:(?:الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والست(?:ون|ين)|السبع(?:ون|ين)|(?:الحادي|الثاني|الثالث)\s+والسبع(?:ون|ين))|Part\s+(?:seventy-first|seventy-second|seventy-third|seventy-fourth|seventy-fifth|seventy-sixth|seventy-seventh|seventy-eighth|seventy-ninth|eightieth)|Teil\s+(?:einundsiebzigster|zweiundsiebzigster|dreiundsiebzigster|vierundsiebzigster|fünfundsiebzigster|sechsundsiebzigster|siebenundsiebzigster|achtundsiebzigster|neunundsiebzigster|achtzigster)|جزء\s+(?:(?:واحد|اتنين|تلاتة|أربعة|خمسة|ستة|سبعة|تمانية|تسعة)\s+وستين|سبعين|واحد\s+وسبعين)|جزء\s+(?:الرابع|الخامس)\s+والستين\s+من\s+(?:الرابع|الخامس)\s+والستين|Part\s+(?:seventy-first|seventy-second)\s+of\s+(?:seventy-first|seventy-second))\s*[;,.!?…:]*$/i, '')
    // R136: bare Part/Teil LIII..LX, Part LIII of LIII, الجزء
    // السابع والأربعون kin, الجزء الخمسون kin, Part
    // fifty-third/sixtieth kin, Teil dreiundfünfzigster/
    // sechzigster kin, جزء سبعة وأربعين; [جزء+2] terminal.
    .replace(/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:LIII|LIV|LV|LVI|LVII|LVIII|LIX|LX)|(?:Part|Teil)\s+(?:LIII|LIV|LV)\s+(?:of|von)\s+(?:LIII|LIV|LV)|الجزء\s+(?:(?:السابع|الثامن|التاسع)\s+والأربع(?:ون|ين)|الخمس(?:ون|ين)|(?:الحادي|الثاني)\s+والخمس(?:ون|ين))|Part\s+(?:fifty-third|fifty-fourth|fifty-fifth|fifty-sixth|fifty-seventh|fifty-eighth|fifty-ninth|sixtieth)|Teil\s+(?:dreiundfünfzigster|vierundfünfzigster|fünfundfünfzigster|sechsundfünfzigster|siebenundfünfzigster|achtundfünfzigster|neunundfünfzigster|sechzigster)|جزء\s+(?:سبعة|تمانية)\s+وأربعين|جزء\s+(?:السابع|الثامن)\s+والأربعين\s+من\s+(?:السابع|الثامن)\s+والأربعين|Part\s+(?:fifty-third|fifty-fourth)\s+of\s+(?:fifty-third|fifty-fourth))\s*[;,.!?…:]*$/i, '')
    .replace(/\s+(?:[-–—]\s*)?(?:Part|Teil)\s+(?:one|two|three|four|five|six|seven|eight|nine|ten|eins|zwei|drei|vier|fünf|fuenf|sechs|sieben|acht|neun|zehn|final|last|letzter|letzte|letztes|erste|zweite|dritte)\s*[;,.!?…:]*$/i, '')
    .replace(/\s+(?:Part|Teil)\s*➱\s*\d+\s*[;,.!?…:]*$/i, '') // R81 dash-less Part➱2 parity
    .trim();
}

const STANDARDIZED_WEEKDAYS = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
  // Historical app titles used German weekday names; they are still the
  // standardized weekday/time/group shape, unlike a bare student/class name.
  'Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'
];
// R47: Arabic weekday names are the same standardized shape (German
// names already were); en/em-dash separators, German dot-time
// (19.00) and a seconds tail were terminally ignored.
const STANDARDIZED_WEEKDAYS_AR47 = {
  'الأحد': 'Sunday', 'الاثنين': 'Monday', 'الثلاثاء': 'Tuesday',
  'الأربعاء': 'Wednesday', 'الخميس': 'Thursday', 'الجمعة': 'Friday',
  'السبت': 'Saturday',
  // R50: hamza-less spellings are the same standardized weekday.
  'الاحد': 'Sunday', 'الثلاثا': 'Tuesday', 'الاربعاء': 'Wednesday',
  'الجمعه': 'Friday',
};
const STANDARDIZED_TITLE_RE = new RegExp(
  `^(${[...STANDARDIZED_WEEKDAYS, ...Object.keys(STANDARDIZED_WEEKDAYS_AR47)].join('|')})` +
  `\\s*[-–—]\\s*(\\d{1,2})[:.](\\d{2})(?::(\\d{2}))?\\s*[-–—]\\s*(.+)$`,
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
  // R46: Arabic-digit time terminally ignored here while Python
  // parsed it — fold digits like the Python parity path.
  const clean = stripMirrorTitleSuffix(
    typeof title === 'string' || typeof title === 'number' ? String(title) : '');
  const match = STANDARDIZED_TITLE_RE.exec(clean);
  if (!match) return null;
  const hour = Number(match[2]);
  const minute = Number(match[3]);
  const second47 = match[4] === undefined ? 0 : Number(match[4]);
  const groupName = match[5].trim();
  if (hour > 23 || minute > 59 || second47 > 59 || !groupName) return null;
  // Team27: punctuation-only ("-") or control-char/newline group
  // segments are parser-shaped junk, never a real group — they created
  // phantom playlists/channels named "-" and multiline video titles.
  if (!/[\p{L}\p{N}]/u.test(groupName) || /[\u0000-\u001f\u007f]/.test(groupName)) return null;
  // A date/part fragment inside the group segment is a parser-shaped
  // nonstandard title, never a real app group name.
  if (/[\(\[\{]جزء\s*[^0-9\s\)\]\}]\s*\d+[\)\]\}]\s*$/.test(groupName)) return null; // R128 [جزء،2] terminal
  if (/الجزء/.test(groupName) || /(?:^|\s)جزء\s*[-:]\s*\d+\s*$/.test(groupName) /* R121 جزء-2 terminal */ || /\(Part[\s-]\d+\)\s*$/i.test(groupName) || /[\(\[\{](?:Part|Teil)[\s-]\d+[\)\]\}]\s*$/i.test(groupName) /* R120 (Teil-2)/[Part-2], R121 {Part-2} terminal */ || /[\(\[\{](?:Part|Teil)\s*[+~=@%&*|\\;،,<>−·•^$?!'\"`_:./#…–—]\s*\d+[\)\]\}]\s*$|[\(\[\{](?:Part|Teil)\s*\.{3}\s*\d+[\)\]\}]\s*$/i.test(groupName) /* R122 (Part+2) terminal, R124 (Part:2)/(Part…2) terminal */ || /(?:^|\s)جزء\s*(?:[+~=@%&*|\\;،,<>−·•^$?!'\"`_#/.…–—]|\.{3})\s*\d+\s*$/.test(groupName) /* R122 جزء+2 terminal, R124 جزء_2 terminal */ || /(?:^|\s)جزء\s*[\(\[\{]\s*\d+\s*[\)\]\}]\s*$/.test(groupName) /* R124 جزء (2) terminal */ || /[\(\[\{]جزء\s*[;:,]\s*\d+[\)\]\}]\s*$/.test(groupName) /* R127 {جزء:2} terminal */ || /(?:^|\s)جزء\s*$/.test(groupName) /* R124 bare جزء fragment (جزء#2) terminal */ || /\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4}/.test(groupName)) {
    return null;
  }
  return {
    // R47: canonical English weekday so slot matching sees Arabic titles.
    weekday: STANDARDIZED_WEEKDAYS_AR47[match[1]] || match[1],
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
  return String(groupName ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Pure helpers — video titles / descriptions (shared by both providers)
// ---------------------------------------------------------------------------

/** Video title = Grain title + Cairo date + part suffix, capped at 100 chars. */
export function buildVideoTitle(recording, part) {
  recording = recording && typeof recording === 'object' ? recording : {}; // R46 null crash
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
  nowMs = numShape(nowMs) ?? Date.now(); // R46 string/Arabic clock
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
  // R39: seeded/telegram-shaped markers carry only updatedAt — the
  // Python runner reads it, JS read stale and double-uploaded.
  const startedMs = parseRecordingStartMs(entry.uploadStartedAt, nowMs)
    || parseRecordingStartMs(entry.updatedAt, nowMs);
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
  const prevRaw = numShape(entry?.processingAttempts);
  const prev = prevRaw !== undefined ? Math.max(0, Math.floor(prevRaw)) : 0;
  const stamp46 = parseRecordingStartMs(nowIso);
  return {
    status: 'failed',
    processingAttempts: prev + 1,
    lastProcessingFailureAt: stamp46 ? new Date(stamp46).toISOString() : new Date().toISOString()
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
    const found = all.find((r) => r.id === String(recordingId ?? '').trim()); // R39 padded id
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
const artifactId45 = (v) => (typeof v === 'string' ? v.trim()
  : typeof v === 'number' && Number.isFinite(v) && v !== 0 ? String(v) : ''); // R45
export function hasMirrorProviderArtifact(doc) {
  if (!doc || typeof doc !== 'object') return false;
  const providers = doc.providers && typeof doc.providers === 'object' ? doc.providers : {};
  if (artifactId45(providers.youtube?.videoId)) return true;
  if (artifactId45(providers.dailymotion?.videoId)) return true;
  if ((numShape(providers.telegram?.messageId) ?? 0) > 0) return true;
  return Boolean(artifactId45(doc.youtubeVideoId));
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
  return { lastSeedAt: d.lastSeedAt ?? '' }; // R40 epoch/{seconds} seed stamp dropped -> reseeded hourly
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
        attempts: (numShape(attempts) ?? 0) > 0 ? Math.floor(numShape(attempts)) : 1, // R43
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
    ptDate: typeof d.ptDate === 'string' ? d.ptDate.normalize('NFKC').trim() : '',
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
