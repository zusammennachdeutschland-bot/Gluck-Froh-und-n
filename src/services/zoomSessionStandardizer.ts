import {
  Group,
  GroupScheduleSlot,
  GroupWeeklySession,
  Lesson,
  ScheduleRecurrence,
  ZoomMeetingHistory,
  ZoomMeetingRecord
} from '../types';
import { getDayNumber, getGroupScheduleSlots, normalizeScheduleRecurrence } from '../utils/scheduleUtils';
import { getGroupMeetingLink, isMeetGroup } from '../utils/groupPlatformUtils';
import { normalizeDateToISO } from '../utils/timeUtils';
import { isDeletedRecord, isLiveActiveRecord } from '../utils/studentGroupGuards'; // Round33

export const DEFAULT_ZOOM_TIMEZONE = 'Africa/Cairo';

/** Review23 round9: an invalid stored/synced timezone fell back to the
 * DEVICE zone in computeNext (and to the anchor week in the series
 * variant), so the same session anchored differently per device.
 * Invalid zone = the app default, everywhere. */
function resolveZoomTimezone(timezone?: string | null): string {
  const tz = typeof timezone === 'string' ? timezone.trim() : '';
  if (!tz) return DEFAULT_ZOOM_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_ZOOM_TIMEZONE;
  }
}
export const ZOOM_MAX_TOPIC_LENGTH = 200;

const ENGLISH_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday'
] as const;

const WEEKDAY_SHORT_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
const RRULE_BYDAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;

/**
 * Normalizes any weekday input (number 0..6, English, short key, German, or Arabic) to 0..6 (Sunday..Saturday).
 */
export function normalizeWeekdayIndex(dayInput: string | number | undefined | null): number {
  if (typeof dayInput === 'number' && Number.isInteger(dayInput) && dayInput >= 0 && dayInput <= 6) {
    return dayInput;
  }
  const str = String(dayInput ?? '').trim();
  if (!str) return -1;
  if (/^[0-6]$/.test(str)) {
    return parseInt(str, 10);
  }
  return getDayNumber(str);
}

/**
 * Returns the strict English weekday name required in standardized Zoom meeting titles.
 */
export function formatEnglishWeekday(dayInput: string | number): string {
  const idx = normalizeWeekdayIndex(dayInput);
  if (idx < 0 || idx > 6) return 'Monday';
  return ENGLISH_WEEKDAYS[idx];
}

/**
 * Returns the 3-letter uppercase weekday code for Session IDs (`MON`, `WED`, etc.).
 */
export function formatWeekdayShortCode(dayInput: string | number): string {
  const idx = normalizeWeekdayIndex(dayInput);
  if (idx < 0 || idx > 6) return 'MON';
  return WEEKDAY_SHORT_CODES[idx];
}
/**
 * Zoom API v2 `weekly_days` mapping: 1 = Sunday .. 7 = Saturday.
 */
export function toZoomWeeklyDayNumber(dayInput: string | number): number {
  const idx = normalizeWeekdayIndex(dayInput);
  return idx >= 0 && idx <= 6 ? idx + 1 : 2;
}

/**
 * RFC 5545 / Google Calendar RRULE BYDAY code (`SU` .. `SA`).
 */
export function toRRuleByDay(dayInput: string | number): string {
  const idx = normalizeWeekdayIndex(dayInput);
  return idx >= 0 && idx <= 6 ? RRULE_BYDAY_CODES[idx] : 'MO';
}

/**
 * Normalizes any time string (including 12h AM/PM or Arabic ص/م) to strict 24-hour `HH:mm`.
 */
export function normalize24HourTime(timeInput?: string | null, fallback = '17:00'): string {
  // Round14: Arabic-Indic digits ('٧:٣٠ م') and single-digit minutes
  // ('7:5') fell back to 17:00, silently moving the lesson; a junk
  // fallback ('99:99') was returned verbatim as the meeting time.
  const toAsciiDigits = (v: string) => v.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) =>
    String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)));
  const saneFallback = (): string => {
    // '' fallback is the established "invalid" sentinel for parsers.
    if (fallback === '') return '';
    const fb = toAsciiDigits(String(fallback || '')).trim();
    return fb && fb !== String(timeInput || '').trim()
      ? normalize24HourTime(fb, '17:00')
      : '17:00';
  };
  const raw = toAsciiDigits(String(timeInput || '')).trim();
  if (!raw) return saneFallback();

  const match = /^(\d{1,2}):(\d{1,2})(?::(\d{2}))?\s*(AM|PM|ص|م)?$/i.exec(raw);
  if (match?.[3] !== undefined && Number(match[3]) > 59) return saneFallback();
  if (!match) return saneFallback();

  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2], 10);
  const meridiem = (match[4] || '').toUpperCase();

  // Team E 2026-12-21: a meridiem beside an already-24h hour
  // ("13:00 PM", "21:30 م") is redundant, not invalid — ignoring it
  // keeps the stated time instead of falling back to 17:00 and
  // silently moving the lesson. 0 PM reads as noon.
  if (meridiem === 'PM' || meridiem === 'م') {
    if (hours < 12) hours += 12;
  } else if (meridiem === 'AM' || meridiem === 'ص') {
    if (hours === 12) hours = 0;
  }

  if (isNaN(hours) || isNaN(mins) || hours < 0 || hours > 23 || mins < 0 || mins > 59) {
    return saneFallback();
  }

  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

/**
 * Builds the canonical standardized Zoom meeting title:
 * `"{Weekday} - {HH:mm} - {GroupName}"`
 * Examples:
 * - `"Monday - 19:00 - Grade 8 A1"`
 * - `"Wednesday - 15:00 - Grade 8 A1"`
 * Never includes student names.
 */
export function formatStandardizedZoomTopic(
  weekdayInput: string | number,
  startTimeInput: string,
  groupName: string
): string {
  const weekday = formatEnglishWeekday(weekdayInput);
  const timeHm = normalize24HourTime(startTimeInput);
  // Team27: a punctuation-only group ("-") produced a standardized
  // title the mirror gate now rejects as junk — fall back instead of
  // minting a title that can never mirror.
  const rawGroup = String(groupName || 'Online Group').replace(/\s+/g, ' ').trim();
  const cleanGroup = /[\p{L}\p{N}]/u.test(rawGroup) ? rawGroup : 'Online Group';

  const prefix = `${weekday} - ${timeHm} - `;
  const maxGroupLen = Math.max(10, ZOOM_MAX_TOPIC_LENGTH - prefix.length);
  // Round9: slicing at the cap could split a surrogate pair (emoji in
  // a group name), minting a lone surrogate into the Zoom/Grain title.
  const truncatedGroup = cleanGroup.length > maxGroupLen
    ? `${cleanGroup.slice(0, maxGroupLen - 1).replace(/[\uD800-\uDBFF]$/, '').trim()}…`
    : cleanGroup;

  return `${prefix}${truncatedGroup}`;
}

/**
 * Parses a standardized Zoom/Grain topic back into its structural parts if it conforms to
 * `"{Weekday} - {HH:mm} - {GroupName}"`.
 */
export function parseStandardizedZoomTopic(topic?: string | null): {
  weekdayIndex: number;
  weekdayName: string;
  startTime: string;
  groupName: string;
} | null {
  const raw = String(topic || '').trim();
  if (!raw) return null;
  // German weekday names are accepted too (historical app titles, and
  // the mirrors' standardized-title gate already accepts them) — the
  // result is normalized to the English weekdayName below, so every
  // downstream exactness check sees one canonical label.
  const match =
    /^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sonntag|Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag)\s*[-–—]\s*(\d{1,2}:\d{2}(?::\d{2})?)\s*[-–—]\s*(.+)$/i.exec(raw);
  if (!match) return null;
  const weekdayIndex = normalizeWeekdayIndex(match[1]);
  if (weekdayIndex < 0) return null;
  const startTime = normalize24HourTime(match[2], '');
  if (!startTime) return null;
  const groupName = match[3].trim();
  if (!groupName || !/[\p{L}\p{N}]/u.test(groupName) || /[\u0000-\u001f\u007f]/.test(groupName)) return null;
  return {
    weekdayIndex,
    weekdayName: ENGLISH_WEEKDAYS[weekdayIndex],
    startTime,
    groupName
  };
}

/**
 * Generates a compact, human-readable prefix from a group name for Session Codes.
 * E.g. `"Grade 8 A1"` -> `"GR8A1"`, `"Deutsch Kurs B1"` -> `"DEUTB1"`.
 */
export function buildGroupPrefixCode(groupName: string, fallbackId?: string): string {
  const clean = String(groupName || '').trim();
  if (!clean) {
    const fb = String(fallbackId || 'GRP').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return fb.slice(0, 6) || 'GRP';
  }

  // Prefer extracting ASCII letters/numbers cleanly first
  const words = clean
    .replace(/grade\s*/gi, 'GR')
    .replace(/klasse\s*/gi, 'KL')
    .replace(/group\s*/gi, 'G')
    .split(/[^a-zA-Z0-9\u0600-\u06FF]+/)
    .filter(Boolean);

  let code = '';
  for (const w of words) {
    const ascii = w.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (!ascii) continue;
    if (/^\d+$/.test(ascii) || /^[A-C][12]$/i.test(ascii) || /^GR\d+$/i.test(ascii)) {
      code += ascii;
    } else if (code.length < 4) {
      code += ascii.slice(0, Math.max(2, 5 - code.length));
    } else {
      code += ascii.slice(0, 2);
    }
    if (code.length >= 8) break;
  }

  code = code.replace(/[^A-Z0-9]/g, '').slice(0, 8);
  if (code.length >= 3) {
    return code;
  }

  // Deterministic short hash for purely Arabic or symbolic group names
  const fb = String(fallbackId || 'GRP').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hashTag = (hash >>> 0).toString(36).toUpperCase().slice(0, 4).padStart(4, '0');
  return `${code || fb.slice(0, 2) || 'GR'}${hashTag}`.slice(0, 8);
}

/**
 * Generates a unique readable Session Code (e.g. `GR8A1-MON-1900`).
 */
export function generateReadableSessionCode(
  groupName: string,
  weekdayInput: string | number,
  startTimeInput: string,
  existingCodes?: Set<string>,
  fallbackGroupId?: string
): string {
  const prefix = buildGroupPrefixCode(groupName, fallbackGroupId);
  const dayCode = formatWeekdayShortCode(weekdayInput);
  const timeCode = normalize24HourTime(startTimeInput).replace(':', '');
  const baseCode = `${prefix}-${dayCode}-${timeCode}`;

  if (!existingCodes || !existingCodes.has(baseCode)) {
    return baseCode;
  }

  let suffix = 2;
  while (existingCodes.has(`${baseCode}-${suffix}`)) {
    suffix++;
  }
  return `${baseCode}-${suffix}`;
}

/**
 * Generates an immutable RFC 5545 / ICS stable UID for a weekly session.
 * Independent of Google Calendar's internal event.id or server-generated iCalUID.
 */
export function generateStableCalendarUid(sessionId: string): string {
  const rawId = String(sessionId || '').trim();
  const cleanId = rawId.replace(/[^a-zA-Z0-9_-]/g, '-');
  // Review23 round7: lossy sanitization collided distinct sessions
  // onto one UID ("a/b" vs "a-b", any two Arabic ids, every empty
  // id) — Google/ICS then treated them as the same event and one
  // overwrote the other. Plain ASCII ids keep their historical UID;
  // a lossy/empty/over-long id gains a deterministic hash of the
  // original so distinct ids stay distinct.
  if (cleanId && cleanId === rawId && cleanId.length <= 128) {
    return `gluck-session-${cleanId}@glueck.app`;
  }
  let hash = 2166136261;
  for (let i = 0; i < rawId.length; i++) {
    hash ^= rawId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const tag = (hash >>> 0).toString(36);
  const base = (cleanId || 'session').slice(0, 96);
  return `gluck-session-${base}-${tag}@glueck.app`;
}

/**
 * Derives a deterministic, strictly valid Google Calendar API `event.id` from a Glück session ID.
 * Google Calendar v3 requires:
 * - Lowercase base32hex characters ONLY: `[0-9a-v]`
 * - Length between 5 and 1024 characters.
 * Encodes `glueck:${sessionId}` into lowercase hex `[0-9a-f]` (a strict subset of `[0-9a-v]`),
 * hashing deterministically only if the raw encoding would exceed 512 chars.
 */
export function deriveDeterministicGoogleEventId(sessionId: string): string {
  const cleanId = String(sessionId || '').trim() || 'session';
  const payload = `glueck:${cleanId}`;
  // Review23 round7: the variable-width hex below was ambiguous —
  // U+0100 encoded as "0100", exactly like U+0001 U+0000, so two
  // distinct sessions shared one Google event id. ASCII ids keep
  // their historical encoding; anything else takes the hashed form.
  const asciiOnly = /^[\x20-\x7e]*$/.test(payload);
  let hex = '';
  for (let i = 0; i < payload.length; i++) {
    const code = payload.charCodeAt(i);
    if (code <= 0xff) {
      hex += code.toString(16).padStart(2, '0');
    } else {
      hex += code.toString(16).padStart(4, '0');
    }
  }
  if (asciiOnly && hex.length >= 5 && hex.length <= 240) {
    return hex;
  }
  // Fallback deterministic multi-round FNV-1a 128-bit hex digest for unusually long IDs
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i++) {
    h1 ^= payload.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= payload.charCodeAt(i) + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${hex.slice(0, 64)}${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function getAlternatingWeekFromYmdUtc(dateYmd: string): 'A' | 'B' {
  // Review23 round7: 'junk' gave NaN weeks -> 'B' and 2026-02-31
  // rolled into March, flipping biweekly parity for a corrupt date.
  // An unparseable/impossible date is the anchor week, never a guess
  // from rolled-over arithmetic.
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateYmd || '').trim());
  if (!match) return 'A';
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return 'A';
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const mondayMs = Date.UTC(y, m - 1, d + diffToMonday);
  const refMondayMs = Date.UTC(2026, 0, 5); // Anchor Monday: 2026-01-05 (Week A)
  const diffWeeks = Math.round((mondayMs - refMondayMs) / (7 * 24 * 60 * 60 * 1000));
  return Math.abs(diffWeeks) % 2 === 0 ? 'A' : 'B';
}

/**
 * Computes the next upcoming date YYYY-MM-DD for a weekly session weekday (and time)
 * in the configured timezone, returning an ISO-like wall-clock string `YYYY-MM-DDTHH:mm:00`
 * appropriate for Zoom `start_time` and Google Calendar `start.dateTime` when paired with `timeZone`.
 * Respects `biweekly_a` / `biweekly_b` alternating week parity relative to anchor Monday 2026-01-05.
 */
export function computeNextSessionStartWallTime(
  weekdayIdx: number,
  startTimeHm: string,
  timezone: string = DEFAULT_ZOOM_TIMEZONE,
  referenceDate: Date = new Date(),
  recurrence?: ScheduleRecurrence
): { dateYmd: string; startTimeIsoLocal: string } {
  // Round27: synced ' Biweekly_B ' anchored on the off-parity week.
  recurrence = (normalizeScheduleRecurrence(recurrence) || undefined) as ScheduleRecurrence | undefined;
  const cleanTime = normalize24HourTime(startTimeHm);
  // Round7: a fractional weekday (1.5) passed the range check and
  // produced a fractional dayDiff; an invalid referenceDate produced
  // a "NaN-NaN-NaN" wall time. Both fall back to sane defaults.
  const safeIdx = Number.isInteger(weekdayIdx) && weekdayIdx >= 0 && weekdayIdx <= 6 ? weekdayIdx : 1;
  if (!(referenceDate instanceof Date) || !Number.isFinite(referenceDate.getTime())) {
    referenceDate = new Date();
  }

  // Format today's date in the target timezone using Intl
  let localYmd = '';
  let localWeekday = referenceDate.getDay();
  let localHm = '00:00';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: resolveZoomTimezone(timezone),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      weekday: 'long'
    }).formatToParts(referenceDate);
    const map: Record<string, string> = {};
    for (const p of parts) {
      map[p.type] = p.value;
    }
    const hh = map.hour === '24' ? '00' : (map.hour || '00');
    localYmd = `${map.year}-${map.month}-${map.day}`;
    localHm = `${hh}:${map.minute || '00'}`;
    const parsedDay = normalizeWeekdayIndex(map.weekday);
    if (parsedDay >= 0) localWeekday = parsedDay;
  } catch {
    const y = referenceDate.getFullYear();
    const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
    const d = String(referenceDate.getDate()).padStart(2, '0');
    localYmd = `${y}-${m}-${d}`;
    localHm = `${String(referenceDate.getHours()).padStart(2, '0')}:${String(referenceDate.getMinutes()).padStart(2, '0')}`;
  }

  let dayDiff = safeIdx - localWeekday;
  if (dayDiff < 0 || (dayDiff === 0 && cleanTime <= localHm)) {
    dayDiff += 7;
  }

  const [y, m, d] = localYmd.split('-').map(Number);
  let targetUtc = new Date(Date.UTC(y, m - 1, d + dayDiff));
  let dateYmd = `${targetUtc.getUTCFullYear()}-${String(targetUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(targetUtc.getUTCDate()).padStart(2, '0')}`;

  if (recurrence === 'biweekly_a' || recurrence === 'biweekly_b') {
    const expectedWeek = recurrence === 'biweekly_a' ? 'A' : 'B';
    if (getAlternatingWeekFromYmdUtc(dateYmd) !== expectedWeek) {
      targetUtc = new Date(Date.UTC(y, m - 1, d + dayDiff + 7));
      dateYmd = `${targetUtc.getUTCFullYear()}-${String(targetUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(targetUtc.getUTCDate()).padStart(2, '0')}`;
    }
  }

  return {
    dateYmd,
    startTimeIsoLocal: `${dateYmd}T${cleanTime}:00`
  };
}

/** Review20 #11: stable series anchor for Google Calendar / ICS.
 * DTSTART must not jump to the next occurrence on every sync (that
 * erased past occurrences). Anchored to the session's creation date
 * (first matching weekday on/after it, biweekly parity honoured);
 * sessions without a creation date anchor to the parity reference
 * week (Mon 2026-01-05). Same session -> same DTSTART forever. */
export function computeSessionSeriesStartWallTime(session: {
  weekday: number;
  startTime: string;
  timezone?: string;
  recurrence?: ScheduleRecurrence;
  createdAt?: number;
}): { dateYmd: string; startTimeIsoLocal: string } {
  const cleanTime = normalize24HourTime(session.startTime);
  const safeIdx = Number.isInteger(session.weekday) && session.weekday >= 0 && session.weekday <= 6 ? session.weekday : 1;
  let baseYmd = '2026-01-05';
  // Round7: Infinity/far-future createdAt anchored the series start
  // millennia ahead (no occurrence ever materialized).
  if (session.createdAt && Number.isFinite(session.createdAt)
    && session.createdAt > Date.UTC(2020, 0, 1)
    && session.createdAt <= Date.now() + 7 * 24 * 60 * 60 * 1000) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: resolveZoomTimezone(session.timezone),
        year: 'numeric', month: '2-digit', day: '2-digit'
      }).formatToParts(new Date(session.createdAt));
      const map: Record<string, string> = {};
      for (const part of parts) map[part.type] = part.value;
      if (map.year && map.month && map.day) baseYmd = `${map.year}-${map.month}-${map.day}`;
    } catch { /* keep reference anchor */ }
  }
  const [y, m, d] = baseYmd.split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  let diff = safeIdx - base.getUTCDay();
  if (diff < 0) diff += 7;
  let target = new Date(Date.UTC(y, m - 1, d + diff));
  const toYmd = (dt: Date) => `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  const seriesRec = normalizeScheduleRecurrence(session.recurrence);
  if (seriesRec === 'biweekly_a' || seriesRec === 'biweekly_b') {
    const expected = seriesRec === 'biweekly_a' ? 'A' : 'B';
    if (getAlternatingWeekFromYmdUtc(toYmd(target)) !== expected) {
      target = new Date(target.getTime() + 7 * 24 * 60 * 60 * 1000);
    }
  }
  const dateYmd = toYmd(target);
  return { dateYmd, startTimeIsoLocal: `${dateYmd}T${cleanTime}:00` };
}

/** Review20 pass2 #6: anchor for a NEW or schedule-changed Google
 * Calendar series — the next future occurrence, never a past DTSTART.
 * Patching an existing series with a past anchor resurrects manually
 * deleted/moved past occurrences and regenerates history at the new
 * time. Existing unchanged series keep their remote DTSTART (the
 * calendar sync omits start/end/recurrence from the PATCH).
 *
 * Device bug 2026-12-18: when today IS the session weekday, the anchor
 * stays TODAY even if the lesson time already passed (group moved
 * 16:00 -> 13:00 and synced at 14:30): rolling to next week made
 * today's occurrence vanish from Google Calendar entirely. Anchoring
 * to today resurrects at most today's occurrence — exactly the lesson
 * the schedule change is about — never earlier history. */
export function computeFutureSeriesStartWallTime(session: {
  weekday: number;
  startTime: string;
  timezone?: string;
  recurrence?: ScheduleRecurrence;
}, referenceDate: Date = new Date()): { dateYmd: string; startTimeIsoLocal: string } {
  const tz = resolveZoomTimezone(session.timezone);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long'
    }).formatToParts(referenceDate);
    const map: Record<string, string> = {};
    for (const p of parts) map[p.type] = p.value;
    const localWeekday = normalizeWeekdayIndex(map.weekday);
    const todayYmd = `${map.year}-${map.month}-${map.day}`;
    const futureRec = normalizeScheduleRecurrence(session.recurrence);
    const parityOk = futureRec !== 'biweekly_a' && futureRec !== 'biweekly_b'
      ? true
      : getAlternatingWeekFromYmdUtc(todayYmd) === (futureRec === 'biweekly_a' ? 'A' : 'B');
    if (localWeekday === session.weekday && parityOk && /^\d{4}-\d{2}-\d{2}$/.test(todayYmd)) {
      return {
        dateYmd: todayYmd,
        startTimeIsoLocal: `${todayYmd}T${normalize24HourTime(session.startTime)}:00`
      };
    }
  } catch { /* fall through to next-occurrence anchor */ }
  return computeNextSessionStartWallTime(
    session.weekday, session.startTime, tz,
    referenceDate, session.recurrence
  );
}

/**
 * Extracts canonical numeric Zoom meeting ID from a Zoom URL or a bare
 * numeric input. Team26 (2026-12-21): a Zoom meeting ID is a STRONG
 * identifier for Grain matching, so it must never be minted from
 * look-alike data — the old version accepted /j/<id> on ANY host
 * (evil.example, grain.com/s/…), truncated >13-digit runs to a
 * different meeting's ID, and grabbed any embedded 9–13 digit run
 * (a phone number in a free-text field) as a meeting ID. Now: bare
 * input must be digits/spaces only (8–13 digits total), and a URL
 * must be on a real Zoom host with the ID as a whole path segment.
 */
export function extractNumericZoomMeetingId(rawUrlOrId?: string | null): string | null {
  const raw = String(rawUrlOrId || '').trim();
  if (!raw) return null;
  if (/^[\d\s]+$/.test(raw)) {
    const cleaned = raw.replace(/\s+/g, '');
    return /^\d{8,13}$/.test(cleaned) ? cleaned : null;
  }
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    const isZoomHost =
      host === 'zoom.us' || host.endsWith('.zoom.us') || host === 'zoom.com' || host.endsWith('.zoom.com');
    // Round9: ftp:/javascript: schemes, userinfo, and non-default
    // ports on a Zoom host minted a STRONG meeting ID from a
    // look-alike URL. Only plain http(s) join URLs count.
    if (!isZoomHost || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
      || parsed.username || parsed.password || parsed.port) return null;
    // Round2: anchored at the path start — /rec/j/<id> or a confno on
    // a non-join page (/signin?confno=) must not mint a strong ID.
    const pathMatch = /^\/(?:j|wc|w|s)\/(\d{8,13})(?:\/|$)/i.exec(parsed.pathname);
    const confno = parsed.searchParams.get('confno');
    const confnoJoinPath = /^\/$|^\/(?:j|wc)(?:\/|$)/i.test(parsed.pathname);
    return pathMatch?.[1] || (confnoJoinPath && confno && /^\d{8,13}$/.test(confno) ? confno : null);
  } catch {
    return null;
  }
}

/**
 * Builds canonical sanitized Zoom join URL if numeric ID is available, preserving ?pwd= if present.
 */
export function normalizeCanonicalZoomJoinUrl(rawUrl?: string | null): {
  valid: boolean;
  canonicalUrl?: string;
  meetingId?: string;
  passcode?: string;
} {
  const raw = String(rawUrl || '').trim();
  if (!raw) return { valid: false };
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    const isZoomHost =
      host === 'zoom.us' ||
      host.endsWith('.zoom.us') ||
      host === 'zoom.com' ||
      host.endsWith('.zoom.com');
    // Round9: same scheme/userinfo/port guard as the ID extractor —
    // a javascript:/ftp: "join URL" must never canonicalize as valid.
    if (!isZoomHost || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
      || parsed.username || parsed.password || parsed.port) return { valid: false };

    const meetingId = extractNumericZoomMeetingId(raw);
    const pwd = parsed.searchParams.get('pwd') || undefined;
    if (meetingId) {
      return {
        valid: true,
        canonicalUrl: pwd ? `https://zoom.us/j/${meetingId}?pwd=${encodeURIComponent(pwd)}` : `https://zoom.us/j/${meetingId}`,
        meetingId,
        passcode: pwd
      };
    }

    // Review23 round3: any zoom.us path used to count as a join
    // link with its FULL query preserved — /my/name?zak=… carried
    // the host token into the stored/shared join URL, and /rec/
    // recording-share or /signin pages became "join" links. Only
    // join-shaped paths (personal /my/, /j/, webinar /w/, web
    // client /wc/) are valid, and only pwd= survives the query.
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    // Team26: /j/ or /wc/ with a non-ID segment (over-long digit run,
    // trailing letters) is a corrupted meeting link, not a personal
    // room — never canonicalize it into a join URL.
    if (/^\/(?:j|wc)\//.test(cleanPath) && !/^\/(?:j|wc)\/\d{8,13}$/.test(cleanPath)) {
      return { valid: false };
    }
    if (/^\/(?:my|j|wc)\/[^/]+$/.test(cleanPath) || /^\/w\/(?:register\/)?[^/]+$/.test(cleanPath)) {
      return {
        valid: true,
        canonicalUrl: `https://${host}${cleanPath}${pwd ? `?pwd=${encodeURIComponent(pwd)}` : ''}`,
        passcode: pwd
      };
    }
    return { valid: false };
  } catch {
    return { valid: false };
  }
}

export interface ReconcileGroupSessionsResult {
  sessions: GroupWeeklySession[];
  addedSessions: GroupWeeklySession[];
  updatedSessions: GroupWeeklySession[];
  archivedSessions: GroupWeeklySession[];
  historyEntries: ZoomMeetingHistory[];
  slotsMissingSchedule: boolean;
}

/**
 * Reconciles a single Group's schedule slots with existing `GroupWeeklySession[]`.
 * - Preserves internal session ID, `sessionCode`, `calendarEventUid`, active Zoom IDs across group renames.
 * - Flags `syncState = 'needs_update'` when an API-managed session's topic/day/time/duration/recurrence changes.
 * - Archives removed slots via `deleted: true` (never destroys ZoomMeetingHistory).
 * - Never touches historical `Lesson`s, attendance, grades, or payments.
 */
export function normalizeModeToken(value: unknown): string {
  // Round25: synced/imported mode spellings (' Offline ', ' Online ')
  // must classify the same everywhere, not only in the calendar.
  // Round30: synonym/separator spellings too — backupEngine already
  // canonicalizes in_person/onsite/حضوري->offline, أونلاين->online and
  // canceled->cancelled, but live P2P/imported records bypass it, so
  // an 'in_person' session warned as expiring Zoom and a 'canceled'
  // lesson matched Grain. Separator folding also canonicalizes
  // syncState/meetingSource spellings ('needs-update', 'zoom-api').
  if (typeof value !== 'string') return '';
  const t = value.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '');
  if (t === 'in_person' || t === 'off_line' || t === 'onsite' || t === 'حضوري') return 'offline';
  if (t === 'on_line' || t === 'أونلاين' || t === 'اونلاين') return 'online';
  if (t === 'canceled') return 'cancelled';
  return t;
}

export function isOfflineWeeklySession(session?: GroupWeeklySession | null): boolean {
  // Round14: ' Offline ' spelling variants minted Zoom meetings for
  // in-person sessions.
  return Boolean(session && normalizeModeToken(session.sessionMode) === 'offline');
}

export function reconcileGroupWeeklySessions(options: {
  group: Group;
  existingSessions: GroupWeeklySession[];
  timezone?: string;
  nowMs?: number;
  deviceId?: string;
  includeOffline?: boolean;
  /**
   * Review20 pass9 core #6: slots whose external series is deferred
   * (standing collision with another group). A deferred slot never
   * creates a session and never moves/updates its existing one —
   * the existing session is preserved exactly as-is (not archived)
   * while the group's other slots reconcile normally.
   */
  deferredSlots?: Array<{ weekday: number; startTime: string }>;
}): ReconcileGroupSessionsResult {
  const {
    group,
    existingSessions,
    timezone = DEFAULT_ZOOM_TIMEZONE,
    nowMs = Date.now(),
    deviceId = 'local_device',
    includeOffline = false
  } = options;

  const nowIso = new Date(nowMs).toISOString();
  const groupSessions = (existingSessions || []).filter((s) => s && s.groupId === group.id && !isDeletedRecord(s));
  const allActiveCodes = new Set(
    (existingSessions || [])
      .filter((s) => s && !isDeletedRecord(s) && s.sessionCode)
      .map((s) => s.sessionCode.toUpperCase())
  );

  const isOfflineGroup = normalizeModeToken(group.type) !== 'online';
  const isArchivedOrDeleted = Boolean(!isLiveActiveRecord(group)); // Round10 legacy flag

  // Deleted/archived groups always soft-archive all active weekly sessions (online & offline).
  // Non-online groups without includeOffline archive any online Zoom sessions while leaving
  // previously synced offline Calendar sessions intact.
  if (isArchivedOrDeleted || (isOfflineGroup && !includeOffline)) {
    const sessionsToArchive = isArchivedOrDeleted
      ? groupSessions
      : groupSessions.filter((s) => !isOfflineWeeklySession(s));
    const keptOfflineSessions = isArchivedOrDeleted
      ? []
      : groupSessions.filter((s) => isOfflineWeeklySession(s));
    const archived = sessionsToArchive.map((s) => ({
      ...s,
      deleted: true,
      updatedAt: nowMs,
      version: (s.version || 1) + 1
    }));
    const preservedDeletedForGroup = (existingSessions || []).filter(
      (s) => s && s.groupId === group.id && isDeletedRecord(s)
    );
    const otherSessions = (existingSessions || []).filter((s) => s && s.groupId !== group.id);
    return {
      sessions: [...otherSessions, ...preservedDeletedForGroup, ...keptOfflineSessions, ...archived],
      addedSessions: [],
      updatedSessions: [],
      archivedSessions: archived,
      historyEntries: [],
      slotsMissingSchedule: false
    };
  }

  const rawSlots: GroupScheduleSlot[] = getGroupScheduleSlots(group);
  if (rawSlots.length === 0) {
    return {
      sessions: existingSessions || [],
      addedSessions: [],
      updatedSessions: [],
      archivedSessions: [],
      historyEntries: [],
      slotsMissingSchedule: true
    };
  }

  // Team28: never invent schedule values. A non-numeric duration used
  // to become NaN (Math.max(15, NaN)) and poison every downstream
  // Zoom/Calendar payload; an invalid weekday silently became Monday
  // and an invalid time 17:00, moving the lesson without a trace.
  const rawDuration = Number(group.lessonDurationMinutes || group.duration || 60);
  const durationMinutes = Number.isFinite(rawDuration) && rawDuration > 0
    ? Math.min(1440, Math.max(15, Math.round(rawDuration)))
    : 60;
  const recurrence: ScheduleRecurrence = (normalizeScheduleRecurrence(group.scheduleRecurrence) || 'weekly') as ScheduleRecurrence; // Round27: store canonical

  const normalizedSlots = rawSlots.flatMap((slot) => {
    const weekday = normalizeWeekdayIndex(slot.day);
    const startTime =
      normalize24HourTime(slot.time, '') || normalize24HourTime(group.scheduleTime, '');
    if (weekday < 0 || !startTime) return [];
    return [{
      weekday,
      weekdayName: ENGLISH_WEEKDAYS[weekday],
      startTime
    }];
  });

  if (normalizedSlots.length === 0) {
    // Every slot was unreadable: keep existing sessions untouched and
    // flag the missing schedule instead of minting a Monday 17:00 one.
    return {
      sessions: existingSessions || [],
      addedSessions: [],
      updatedSessions: [],
      archivedSessions: [],
      historyEntries: [],
      slotsMissingSchedule: true
    };
  }

  // Deduplicate identical day+time slots on the same group
  const dedupedSlots: typeof normalizedSlots = [];
  const seenSlotKeys = new Set<string>();
  for (const sl of normalizedSlots) {
    const key = `${sl.weekday}_${sl.startTime}`;
    if (!seenSlotKeys.has(key)) {
      seenSlotKeys.add(key);
      dedupedSlots.push(sl);
    }
  }

  const matchedExistingIds = new Set<string>();
  const addedSessions: GroupWeeklySession[] = [];
  const updatedSessions: GroupWeeklySession[] = [];
  const historyEntries: ZoomMeetingHistory[] = [];
  const nextGroupSessions: GroupWeeklySession[] = [];

  // Legacy group zoom URL (only for online groups)
  const legacyZoomParsed = isOfflineGroup
    ? { valid: false as const, canonicalUrl: undefined, meetingId: undefined, passcode: undefined }
    : normalizeCanonicalZoomJoinUrl(group.zoomLink);
  const normalizedLocationAddress = isOfflineGroup
    ? String(group.address || '').replace(/\s+/g, ' ').trim() || undefined
    : undefined;
  const targetSessionMode: 'online' | 'offline' = isOfflineGroup ? 'offline' : 'online';

  // Helper to claim best existing session for each normalized slot
  const pool = [...groupSessions];
  // Pass12 core #4: among claim candidates prefer the session that
  // already carries the live remote series (Zoom meeting / Calendar
  // event), then a synced one, before pool order. Exact duplicates
  // at one slot are the residue of the old duplicate-series bugs
  // and sync/merge can reorder the pool — a plain findIndex kept a
  // pending twin listed first, soft-archived the synced series
  // parents hold the link to, and auto-sync minted a replacement.
  const claimRank = (s: GroupWeeklySession) =>
    ((s.zoomMeetingId || s.googleCalendarEventId) ? 2 : 0)
    + (normalizeModeToken(s.syncState) === 'synced' ? 1 : 0);
  const findBestPoolIndex = (pred: (s: GroupWeeklySession) => boolean): number => {
    let bestIdx = -1;
    let bestRank = -1;
    for (let i = 0; i < pool.length; i++) {
      if (matchedExistingIds.has(pool[i].id) || !pred(pool[i])) continue;
      const rank = claimRank(pool[i]);
      if (rank > bestRank) {
        bestRank = rank;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  // Pass9 #6: pre-claim deferred slots' existing sessions BEFORE the
  // main loop, so a free same-weekday slot cannot claim (and move)
  // the deferred slot's session via the same-weekday fallback, and
  // the archive sweep below cannot soft-delete it. Preserved
  // byte-for-byte: no move, no syncState change, no new session.
  const deferredSlotKeys = new Set(
    (options.deferredSlots || []).map(
      (s) => `${s.weekday}_${normalize24HourTime(s.startTime || '', '')}`
    )
  );
  const deferredSlotsList = dedupedSlots.filter(
    (slot) => deferredSlotKeys.has(`${slot.weekday}_${slot.startTime}`)
  );
  // Phase 1: exact-time claims for every deferred slot first, so one
  // deferred slot's fallback can never steal another's exact session.
  for (const slot of deferredSlotsList) {
    const idx = findBestPoolIndex(
      (s) => s.weekday === slot.weekday && s.startTime === slot.startTime
    );
    if (idx >= 0) {
      matchedExistingIds.add(pool[idx].id);
      nextGroupSessions.push(pool[idx]);
    }
  }
  // Phase 2: same-weekday fallback (the moved-slot case: the deferred
  // slot's session still sits at its old time). Pass10 #5: never claim
  // a session that exactly matches a FREE slot that weekday — that is
  // the free slot's own synced series, and claiming it made the main
  // loop create a duplicate pending series for the free slot. A
  // session at a non-free-slot time that weekday can only be the
  // deferred slot's old series, so preserving it is safe (and keeps
  // the archive sweep from soft-deleting it).
  const freeSlotKeys = new Set(
    dedupedSlots
      .filter((slot) => !deferredSlotKeys.has(`${slot.weekday}_${slot.startTime}`))
      .map((slot) => `${slot.weekday}_${slot.startTime}`)
  );
  for (const slot of deferredSlotsList) {
    if (nextGroupSessions.some((s) => s.weekday === slot.weekday && s.startTime === slot.startTime)) continue;
    const idx = findBestPoolIndex(
      (s) => s.weekday === slot.weekday
        && !freeSlotKeys.has(`${s.weekday}_${normalize24HourTime(s.startTime, '')}`)
    );
    if (idx >= 0) {
      matchedExistingIds.add(pool[idx].id);
      nextGroupSessions.push(pool[idx]);
    }
  }

  // Pass11 core #1: the SAME two-phase discipline for the main
  // (non-deferred) loop. Claiming slot-by-slot let an earlier-listed
  // free slot's same-weekday fallback steal (and move) a later free
  // slot's synced session, then create a duplicate series for the
  // untouched slot — pure slot-order luck. Phase 1: exact-time
  // claims for every free slot. Phase 2: same-weekday fallback
  // (time edited) only for sessions not exactly matching a free
  // slot that weekday. Phase 3: single-to-single fallback.
  const freeClaimBySlotIdx = new Map<number, number>();
  const claimFreeSlot = (slotIdx: number, poolIdx: number) => {
    freeClaimBySlotIdx.set(slotIdx, poolIdx);
    matchedExistingIds.add(pool[poolIdx].id);
  };
  dedupedSlots.forEach((slot, slotIdx) => {
    if (deferredSlotKeys.has(`${slot.weekday}_${slot.startTime}`)) return;
    const idx = findBestPoolIndex(
      (s) => s.weekday === slot.weekday && s.startTime === slot.startTime
    );
    if (idx >= 0) claimFreeSlot(slotIdx, idx);
  });
  dedupedSlots.forEach((slot, slotIdx) => {
    if (deferredSlotKeys.has(`${slot.weekday}_${slot.startTime}`)) return;
    if (freeClaimBySlotIdx.has(slotIdx)) return;
    const idx = findBestPoolIndex(
      (s) => s.weekday === slot.weekday
        && !freeSlotKeys.has(`${s.weekday}_${normalize24HourTime(s.startTime, '')}`)
    );
    if (idx >= 0) claimFreeSlot(slotIdx, idx);
  });
  if (dedupedSlots.length === 1 && !freeClaimBySlotIdx.has(0)
    && !deferredSlotKeys.has(`${dedupedSlots[0].weekday}_${dedupedSlots[0].startTime}`)
    && pool.filter((s) => !matchedExistingIds.has(s.id)).length === 1) {
    claimFreeSlot(0, pool.findIndex((s) => !matchedExistingIds.has(s.id)));
  }

  for (let slotIdx = 0; slotIdx < dedupedSlots.length; slotIdx++) {
    const slot = dedupedSlots[slotIdx];
    // Pass9 #6: deferred slot — already preserved above (or no
    // session exists yet and none is created while conflicted).
    if (deferredSlotKeys.has(`${slot.weekday}_${slot.startTime}`)) continue;
    const matchedIdx = freeClaimBySlotIdx.get(slotIdx) ?? -1;

    const standardizedTitle = formatStandardizedZoomTopic(slot.weekday, slot.startTime, group.name);
    const effectiveTz = timezone || DEFAULT_ZOOM_TIMEZONE;

    if (matchedIdx >= 0) {
      const existing = pool[matchedIdx];
      matchedExistingIds.add(existing.id);

      const normalizedExistingGroupName = String(existing.groupNameSnapshot || '').replace(/\s+/g, ' ').trim();
      const normalizedCurrentGroupName = String(group.name || '').replace(/\s+/g, ' ').trim();
      const groupRenamed =
        Boolean(normalizedExistingGroupName) && normalizedExistingGroupName !== normalizedCurrentGroupName;
      const existingStartTime = normalize24HourTime(existing.startTime, '');
      const existingDuration = Math.max(15, Number(existing.durationMinutes || durationMinutes));
      const existingRecurrence: ScheduleRecurrence = existing.recurrence || 'weekly';
      const existingMode: 'online' | 'offline' = isOfflineWeeklySession(existing) ? 'offline' : 'online';
      const modeChanged = existingMode !== targetSessionMode;
      const existingAddress = String(existing.locationAddress || '').replace(/\s+/g, ' ').trim() || undefined;
      const locationChanged = isOfflineGroup && existingAddress !== normalizedLocationAddress;
      const scheduleChanged =
        existing.weekday !== slot.weekday ||
        existingStartTime !== slot.startTime ||
        existingDuration !== durationMinutes ||
        existingRecurrence !== recurrence;
      const topicChanged = existing.standardizedTitle !== standardizedTitle;

      const needsZoomPatch =
        !isOfflineGroup &&
        normalizeModeToken(existing.meetingSource) === 'zoom_api' &&
        Boolean(existing.zoomMeetingId) &&
        (groupRenamed || scheduleChanged || topicChanged);
      const needsCalendarPatch =
        Boolean(existing.googleCalendarEventId) &&
        (groupRenamed || scheduleChanged || topicChanged || locationChanged || modeChanged);

      const anyChanged = groupRenamed || scheduleChanged || topicChanged || locationChanged || modeChanged;
      const updated: GroupWeeklySession = {
        ...existing,
        groupNameSnapshot: group.name,
        weekday: slot.weekday,
        weekdayName: slot.weekdayName,
        startTime: slot.startTime,
        durationMinutes,
        timezone: existing.timezone || effectiveTz,
        recurrence,
        standardizedTitle,
        sessionMode: targetSessionMode,
        locationAddress: normalizedLocationAddress,
        ...(isOfflineGroup
          ? {
              zoomMeetingId: undefined,
              zoomJoinUrl: undefined,
              zoomPasscode: undefined,
              meetingSource: 'manual' as const,
              syncState: 'manual_only' as const,
              planWarning40Min: undefined
            }
          : {
              syncState: needsZoomPatch ? 'needs_update' : existing.syncState,
              // Team28: recompute — shortening 60 -> 30 must clear a
              // stale 40-minute plan warning.
              planWarning40Min: durationMinutes >= 41 ? true : undefined
            }),
        calendarEventUid: existing.calendarEventUid || generateStableCalendarUid(existing.id),
        calendarSyncStatus: needsCalendarPatch
          ? 'needs_update'
          : existing.calendarSyncStatus || 'not_synced',
        updatedAt: anyChanged ? nowMs : existing.updatedAt,
        version: anyChanged ? (existing.version || 1) + 1 : existing.version
      };

      if (anyChanged) {
        updatedSessions.push(updated);
        if (!isOfflineGroup && (groupRenamed || scheduleChanged || topicChanged)) {
          historyEntries.push({
            id: `zmhist_${existing.id}_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
            sessionId: existing.id,
            groupId: group.id,
            action: groupRenamed ? 'group_renamed' : 'schedule_changed',
            previousZoomMeetingId: existing.zoomMeetingId,
            previousJoinUrl: existing.zoomJoinUrl,
            previousTopic: existing.standardizedTitle,
            newTopic: standardizedTitle,
            reason: groupRenamed
              ? `Group renamed from "${existing.groupNameSnapshot}" to "${group.name}"`
              : `Schedule slot updated (${existing.weekdayName} ${existing.startTime} -> ${slot.weekdayName} ${slot.startTime})`,
            recordedAt: nowIso,
            updatedAt: nowMs,
            originDeviceId: deviceId,
            originRevision: 1,
            deleted: false
          });
        }
      }

      nextGroupSessions.push(updated);
    } else {
      const usedSessionIds = new Set<string>([
        ...(existingSessions || []).map((s) => s?.id).filter((x): x is string => Boolean(x)),
        ...nextGroupSessions.map((s) => s.id)
      ]);
      const baseId = `gws_${group.id}_${slot.weekday}_${slot.startTime.replace(':', '')}`;
      let id = baseId;
      let suffix = 2;
      while (usedSessionIds.has(id)) {
        id = `${baseId}_${suffix++}`;
      }
      const sessionCode = generateReadableSessionCode(
        group.name,
        slot.weekday,
        slot.startTime,
        allActiveCodes,
        group.id
      );
      allActiveCodes.add(sessionCode.toUpperCase());

      const hasLegacyUrl = !isOfflineGroup && Boolean(legacyZoomParsed.valid && legacyZoomParsed.canonicalUrl);
      const newSession: GroupWeeklySession = {
        id,
        groupId: group.id,
        groupNameSnapshot: group.name,
        weekday: slot.weekday,
        weekdayName: slot.weekdayName,
        startTime: slot.startTime,
        durationMinutes,
        timezone: effectiveTz,
        recurrence,
        sessionCode,
        standardizedTitle,
        sessionMode: targetSessionMode,
        locationAddress: normalizedLocationAddress,
        zoomMeetingId: isOfflineGroup ? undefined : legacyZoomParsed.meetingId,
        zoomJoinUrl: hasLegacyUrl ? legacyZoomParsed.canonicalUrl : undefined,
        zoomPasscode: isOfflineGroup ? undefined : legacyZoomParsed.passcode,
        meetingSource: isOfflineGroup ? 'manual' : hasLegacyUrl ? 'legacy_migrated' : 'zoom_api',
        syncState: isOfflineGroup ? 'manual_only' : 'pending',
        calendarEventUid: generateStableCalendarUid(id),
        calendarSyncStatus: 'not_synced',
        planWarning40Min: !isOfflineGroup && durationMinutes >= 41 ? true : undefined,
        updatedAt: nowMs,
        originDeviceId: deviceId,
        originRevision: 1,
        deleted: false
      };

      addedSessions.push(newSession);
      nextGroupSessions.push(newSession);
    }
  }

  // Soft-archive unmatched sessions (no longer part of group schedule) while keeping ZoomMeetingHistory intact
  const archivedSessions: GroupWeeklySession[] = [];
  for (const s of groupSessions) {
    if (!matchedExistingIds.has(s.id)) {
      archivedSessions.push({
        ...s,
        deleted: true,
        updatedAt: nowMs,
        version: (s.version || 1) + 1
      });
    }
  }

  const preservedDeletedForGroup = (existingSessions || []).filter(
    (s) => s && s.groupId === group.id && isDeletedRecord(s)
  );
  const otherSessions = (existingSessions || []).filter((s) => s && s.groupId !== group.id);
  return {
    sessions: [...otherSessions, ...preservedDeletedForGroup, ...nextGroupSessions, ...archivedSessions],
    addedSessions,
    updatedSessions,
    archivedSessions,
    historyEntries,
    slotsMissingSchedule: false
  };
}

/**
 * Reconciles weekly Calendar sessions for all offline/in-person groups without touching
 * online Zoom sessions or creating Zoom meeting records.
 */
export function reconcileOfflineGroupsWeeklySessions(params: {
  groups: Group[];
  existingSessions: GroupWeeklySession[];
  timezone?: string;
  nowMs?: number;
  deviceId?: string;
}): {
  sessions: GroupWeeklySession[];
  offlineActiveSessions: GroupWeeklySession[];
  groupsMissingSchedule: Array<{ groupId: string; groupName: string }>;
} {
  let workingSessions = [...(params.existingSessions || [])];
  const groupsMissingSchedule: Array<{ groupId: string; groupName: string }> = [];
  const offlineGroups = (params.groups || []).filter((g) => g && g.type !== 'online');
  const activeOfflineGroupIds = new Set<string>();

  for (const grp of offlineGroups) {
    if (isLiveActiveRecord(grp)) {
      activeOfflineGroupIds.add(grp.id);
    }
    const rec = reconcileGroupWeeklySessions({
      group: grp,
      existingSessions: workingSessions,
      timezone: params.timezone || DEFAULT_ZOOM_TIMEZONE,
      nowMs: params.nowMs,
      deviceId: params.deviceId,
      includeOffline: true
    });
    workingSessions = rec.sessions;
    if (isLiveActiveRecord(grp) && rec.slotsMissingSchedule) {
      groupsMissingSchedule.push({ groupId: grp.id, groupName: grp.name });
    }
  }

  const offlineActiveSessions = workingSessions.filter(
    (s) => s && !isDeletedRecord(s) && isOfflineWeeklySession(s) && activeOfflineGroupIds.has(s.groupId)
  );

  return {
    sessions: workingSessions,
    offlineActiveSessions,
    groupsMissingSchedule
  };
}

/**
 * Helper to derive a sanitized ZoomMeetingRecord snapshot from an active GroupWeeklySession.
 */
export function buildZoomMeetingRecordFromSession(
  session: GroupWeeklySession,
  params: {
    zoomMeetingId: string;
    joinUrl: string;
    meetingPasscode?: string;
    hostEmail?: string;
    isBasicPlan?: boolean;
    nowMs?: number;
  }
): ZoomMeetingRecord {
  const nowMs = params.nowMs || Date.now();
  return {
    id: `zmr_${session.id}_${params.zoomMeetingId}`,
    sessionId: session.id,
    groupId: session.groupId,
    zoomMeetingId: params.zoomMeetingId,
    joinUrl: params.joinUrl,
    meetingPasscode: params.meetingPasscode,
    topic: session.standardizedTitle,
    startTime: session.startTime,
    durationMinutes: session.durationMinutes,
    timezone: session.timezone || DEFAULT_ZOOM_TIMEZONE,
    meetingType: 8,
    recurrenceWeeklyDay: toZoomWeeklyDayNumber(session.weekday),
    recurrenceRepeatInterval:
      normalizeScheduleRecurrence(session.recurrence).startsWith('biweekly') ? 2 : 1,
    hostEmail: params.hostEmail,
    status: 'active',
    planWarning40Min: Boolean(params.isBasicPlan && session.durationMinutes >= 41),
    syncedAt: new Date(nowMs).toISOString(),
    updatedAt: nowMs,
    deleted: false
  };
}

export function parseIsoDateWeekday(dateStr?: string | null): number {
  const iso = normalizeDateToISO(String(dateStr || '').trim());
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return -1;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10) - 1;
  const day = parseInt(match[3], 10);
  const d = new Date(year, month, day);
  if (isNaN(d.getTime())) return -1;
  return d.getDay();
}

export function isApprovedSyncedZoomSession(session?: GroupWeeklySession | null): session is GroupWeeklySession {
  if (!session || isDeletedRecord(session) || isOfflineWeeklySession(session)) return false;
  if (normalizeModeToken(session.meetingSource) !== 'zoom_api' || normalizeModeToken(session.syncState) !== 'synced') return false;
  // Team28: 'synced' alone does not approve a stored non-join URL
  // (host-start /s/, recording, foreign host) — the link itself must
  // canonicalize as a Zoom join link, and its meeting ID must agree
  // with the bound ID when both are known.
  const parsed = normalizeCanonicalZoomJoinUrl(session.zoomJoinUrl || '');
  if (!parsed.valid || !parsed.canonicalUrl) return false;
  const boundId = extractNumericZoomMeetingId(session.zoomMeetingId);
  if (boundId && parsed.meetingId && boundId !== parsed.meetingId) return false;
  return true;
}

/**
 * Resolves only a current, successfully synced Zoom API session for the group,
 * preferring the exact weekday + start-time slot, then same weekday, then the
 * group's active canonical synced API-managed session (for shifted ad-hoc lessons).
 *
 * CRITICAL: If an active (non-deleted) session exists for the exact requested slot
 * (or same weekday when exact slot is absent) and is blocked (`needs_update`, `error`,
 * `pending`, `manual`, `legacy_migrated`, or missing URL), this returns `null` rather
 * than silently substituting another slot's link or an outdated legacy link.
 */
export function resolveActiveWeeklySessionForLesson(params: {
  group?: Partial<Group> | null;
  groupId?: string | null;
  lesson?: Partial<Lesson> | null;
  groupWeeklySessions?: GroupWeeklySession[] | null;
  targetDay?: string | number | null;
  targetTime?: string | null;
}): GroupWeeklySession | null {
  const groupId = params.group?.id || params.groupId || params.lesson?.groupId;
  if (!groupId || !Array.isArray(params.groupWeeklySessions)) return null;

  const weekdayFromDate = parseIsoDateWeekday(params.lesson?.date);
  const targetWeekday =
    weekdayFromDate >= 0 ? weekdayFromDate : normalizeWeekdayIndex(params.targetDay);
  const targetTimeHm = normalize24HourTime(params.lesson?.time || params.targetTime, '');

  const allActiveGroupSessions = params.groupWeeklySessions.filter(
    (session) => Boolean(session) && !isDeletedRecord(session) && session.groupId === groupId
  );
  if (allActiveGroupSessions.length === 0) return null;

  if (targetWeekday >= 0 && targetTimeHm) {
    const exactSlotAll = allActiveGroupSessions.filter(
      (session) =>
        session.weekday === targetWeekday &&
        normalize24HourTime(session.startTime, '') === targetTimeHm
    );
    if (exactSlotAll.length > 0) {
      const exactApproved = exactSlotAll
        .filter((session) => isApprovedSyncedZoomSession(session))
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      return exactApproved[0] || null;
    }
  }

  if (targetWeekday >= 0) {
    const sameWeekdayAll = allActiveGroupSessions.filter(
      (session) => session.weekday === targetWeekday
    );
    if (sameWeekdayAll.length > 0) {
      const sameWeekdayApproved = sameWeekdayAll
        .filter((session) => isApprovedSyncedZoomSession(session))
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      return sameWeekdayApproved[0] || null;
    }
  }

  // Shifted date/time (no active weekly slot on this weekday): use the group's canonical synced API link if available.
  const canonicalGroupSessions = allActiveGroupSessions
    .filter((session) => isApprovedSyncedZoomSession(session))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return canonicalGroupSessions[0] || null;
}

export interface CanonicalZoomLinkStatus {
  url: string;
  session: GroupWeeklySession | null;
  slotSession: GroupWeeklySession | null;
  status: 'approved' | 'needs_update' | 'error' | 'pending' | 'manual_unverified' | 'missing' | 'offline';
  shouldWarn: boolean;
  warningKey: 'none' | 'needs_update' | 'error' | 'pending' | 'missing';
}

/**
 * Single authoritative Zoom link + status resolver shared by Group page, Lesson screen,
 * Lesson Reminder modal, Schedule, and Calendar exports.
 * Never silently falls back to stale/legacy `group.zoomLink`, `lesson.meetingLink`, or `defaultZoomLink`.
 */
export function resolveCanonicalZoomLinkStatus(params: {
  isOnline?: boolean;
  group?: Partial<Group> | null;
  groupId?: string | null;
  lesson?: Partial<Lesson> | null;
  groupWeeklySessions?: GroupWeeklySession[] | null;
  targetDay?: string | number | null;
  targetTime?: string | null;
}): CanonicalZoomLinkStatus {
  const isOnline =
    typeof params.isOnline === 'boolean'
      ? params.isOnline
      : normalizeModeToken(params.lesson?.type) === 'online' || normalizeModeToken(params.group?.type) === 'online';

  if (!isOnline) {
    return {
      url: '',
      session: null,
      slotSession: null,
      status: 'offline',
      shouldWarn: false,
      warningKey: 'none'
    };
  }

  // Meet groups never use Zoom: their Google Meet link is the canonical meeting link,
  // so no Zoom "missing/needs_update" warning may ever fire for them.
  if (isMeetGroup(params.group)) {
    const meetUrl = getGroupMeetingLink(params.group);
    // Review20 #13: a Meet group with no link is NOT approved.
    if (!meetUrl) {
      return { url: '', session: null, slotSession: null, status: 'missing', shouldWarn: true, warningKey: 'missing' };
    }
    return {
      url: meetUrl,
      session: null,
      slotSession: null,
      status: 'approved',
      shouldWarn: false,
      warningKey: 'none'
    };
  }

  const approvedSession = resolveActiveWeeklySessionForLesson(params);
  if (approvedSession && (approvedSession.zoomJoinUrl || '').trim()) {
    return {
      // Team28: hand out the canonical join URL, never the raw stored
      // string (which may carry extra query params).
      url: normalizeCanonicalZoomJoinUrl(approvedSession.zoomJoinUrl || '').canonicalUrl
        || (approvedSession.zoomJoinUrl || '').trim(),
      session: approvedSession,
      slotSession: approvedSession,
      status: 'approved',
      shouldWarn: false,
      warningKey: 'none'
    };
  }

  // Locate the relevant non-deleted slot session so UI surfaces the exact warning reason
  const groupId = params.group?.id || params.groupId || params.lesson?.groupId;
  const allActive =
    groupId && Array.isArray(params.groupWeeklySessions)
      ? params.groupWeeklySessions.filter(
          (s) => Boolean(s) && !isDeletedRecord(s) && s.groupId === groupId
        )
      : [];

  const weekdayFromDate = parseIsoDateWeekday(params.lesson?.date);
  const targetWeekday =
    weekdayFromDate >= 0 ? weekdayFromDate : normalizeWeekdayIndex(params.targetDay);
  const targetTimeHm = normalize24HourTime(params.lesson?.time || params.targetTime, '');

  const slotSession =
    (targetWeekday >= 0 && targetTimeHm
      ? allActive
          .filter(
            (s) =>
              s.weekday === targetWeekday &&
              normalize24HourTime(s.startTime, '') === targetTimeHm
          )
          .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0]
      : undefined) ||
    (targetWeekday >= 0
      ? allActive
          .filter((s) => s.weekday === targetWeekday)
          .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0]
      : undefined) ||
    allActive.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] ||
    null;

  if (!slotSession) {
    return {
      url: '',
      session: null,
      slotSession: null,
      status: 'missing',
      shouldWarn: true,
      warningKey: 'missing'
    };
  }

  if (normalizeModeToken(slotSession.syncState) === 'needs_update') {
    return {
      url: '',
      session: null,
      slotSession,
      status: 'needs_update',
      shouldWarn: true,
      warningKey: 'needs_update'
    };
  }

  if (normalizeModeToken(slotSession.syncState) === 'error') {
    return {
      url: '',
      session: null,
      slotSession,
      status: 'error',
      shouldWarn: true,
      warningKey: 'error'
    };
  }

  if (normalizeModeToken(slotSession.meetingSource) !== 'zoom_api') {
    // Review20 #25: a teacher-saved manual link IS the link — use it
    // in reminders instead of blocking as if none existed.
    const manual = normalizeCanonicalZoomJoinUrl(slotSession.zoomJoinUrl || '');
    if (manual.valid && manual.canonicalUrl) {
      return {
        url: manual.canonicalUrl,
        session: slotSession,
        slotSession,
        status: 'manual_unverified',
        shouldWarn: false,
        warningKey: 'none'
      };
    }
    return {
      url: '',
      session: null,
      slotSession,
      status: 'manual_unverified',
      shouldWarn: true,
      warningKey: 'pending'
    };
  }

  return {
    url: '',
    session: null,
    slotSession,
    status: 'pending',
    shouldWarn: true,
    warningKey: 'pending'
  };
}

/**
 * Resolves the canonical approved Zoom join URL for a lesson or group reminder.
 * Strictly returns ONLY an active, synced Zoom API weekly session link for the matching slot.
 * Never silently falls back to stale/legacy `group.zoomLink`, `lesson.meetingLink`, or `defaultZoomLink`
 * so UI components display an explicit sync/update warning instead.
 */
export function resolveActiveZoomLinkForLesson(params: {
  group?: Partial<Group> | null;
  groupId?: string | null;
  lesson?: Partial<Lesson> | null;
  groupWeeklySessions?: GroupWeeklySession[] | null;
  targetDay?: string | number | null;
  targetTime?: string | null;
  defaultZoomLink?: string | null;
}): string {
  const approved = (resolveActiveWeeklySessionForLesson(params)?.zoomJoinUrl || '').trim();
  // Round9: this returned the RAW stored URL — an approved session
  // whose stored link carried zak=/extra params handed the host
  // token to parents/reminders, bypassing the canonicalizer the
  // status resolver already used. Canonical or nothing.
  if (approved) {
    const canonical = normalizeCanonicalZoomJoinUrl(approved).canonicalUrl;
    if (!canonical) return '';
    // Preserve the session's own Zoom subdomain (us05web.zoom.us):
    // canonicalization forces zoom.us for /j/ links, and the stored
    // regional host is the one the meeting was created on.
    try {
      const out = new URL(canonical);
      out.hostname = new URL(approved).hostname;
      return out.toString();
    } catch {
      return canonical;
    }
  }
  if (isMeetGroup(params.group)) return '';
  return resolveCanonicalZoomLinkStatus(params).url;
}

/**
 * Platform-aware meeting link for a lesson: the group's Google Meet link for
 * Meet groups, otherwise the canonical approved Zoom join URL. Use this
 * wherever a lesson's `meetingLink` is assigned or displayed — never the
 * Zoom-only resolver above, or Meet groups would get a Zoom link (or none).
 */
export function resolveActiveMeetingLinkForLesson(params: {
  group?: Partial<Group> | null;
  groupId?: string | null;
  lesson?: Partial<Lesson> | null;
  groupWeeklySessions?: GroupWeeklySession[] | null;
  targetDay?: string | number | null;
  targetTime?: string | null;
  defaultZoomLink?: string | null;
}): string {
  if (isMeetGroup(params.group)) return getGroupMeetingLink(params.group);
  return resolveActiveZoomLinkForLesson(params);
}
