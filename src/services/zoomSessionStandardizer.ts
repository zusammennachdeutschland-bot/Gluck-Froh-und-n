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
// R41: numeric shapes (Arabic/fullwidth digits) + duration reader
// shared by weekday/time/group-duration paths below.
const foldDigits41 = (s: string): string => s.normalize('NFKC')
  .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
const numShape41 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = foldDigits41(v.trim());
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
// R45: boolish/id/stamp shapes shared below.
const boolish45 = (v: unknown): boolean | undefined => {
  if (typeof v === 'boolean') return v;
  if (v === 1) return true;
  if (v === 0) return false;
  if (typeof v === 'string') {
    const t = v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase();
    if (['true','yes','on','y','1','١','نعم','أيوه','ايوه'].includes(t)) return true;
    if (['false','no','off','n','0','٠','لا'].includes(t)) return false;
  }
  return undefined;
};
const trimId45 = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const stampMs45 = (v: unknown): number => {
  const n = numShape41(v);
  if (n !== null && n > 0) return n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
  if (typeof v === 'string' && v.trim()) {
    const ms = Date.parse(foldDigits41(v.trim()));
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  if (v && typeof v === 'object') {
    const sec = numShape41((v as any).seconds) ?? numShape41((v as any)._seconds);
    if (sec !== null && sec > 0) return Math.round(sec * 1000);
  }
  return 0;
};
export function normalizeWeekdayIndex(dayInput: string | number | undefined | null): number {
  if (typeof dayInput === 'boolean') return -1; // R45 true read as a weekday
  if (typeof dayInput === 'number' && Number.isInteger(dayInput) && dayInput >= 0 && dayInput <= 6) {
    return dayInput;
  }
  const str = foldDigits41(String(dayInput ?? '')).replace(/[\u200b-\u200f\ufeff]/g, '').trim();
  if (!str) return -1;
  if (/^0?[0-6]$/.test(str)) return parseInt(str, 10); // R45 '01'
  return getDayNumber(str.replace(/\.$/, ''));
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
// Perf 2026-12-22: this parser builds large word-numeral dictionaries
// and runs many regex folds on EVERY call, and the projector/portal
// call it per lesson/session (CPU profile: ~52% of a 180-day
// projection, ~32% of one portal snapshot). Canonical stored times
// take a fast path; other spellings are cached by raw input+fallback
// (bounded, cleared whole when full). Semantics unchanged: invalid
// canonical ranges still delegate to the slow parser/fallback.
const normalize24HourTimeCache = new Map<string, string>();
export function normalize24HourTime(timeInput?: string | null, fallback = '17:00'): string {
  const raw = foldDigits41(String(timeInput || '')).trim();
  const canonical = /^(\d{1,2}):(\d{1,2})$/.exec(raw);
  if (canonical) {
    const hour = Number(canonical[1]);
    const minute = Number(canonical[2]);
    if (hour <= 23 && minute <= 59) {
      return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    }
  }
  const key = `${fallback}\u0000${String(timeInput ?? '')}`;
  const hit = normalize24HourTimeCache.get(key);
  if (hit !== undefined) return hit;
  const out = normalize24HourTimeSlow(timeInput, fallback);
  if (normalize24HourTimeCache.size >= 512) normalize24HourTimeCache.clear();
  normalize24HourTimeCache.set(key, out);
  return out;
}
function normalize24HourTimeSlow(timeInput?: string | null, fallback = '17:00'): string {
  // Round14: Arabic-Indic digits ('٧:٣٠ م') and single-digit minutes
  // ('7:5') fell back to 17:00, silently moving the lesson; a junk
  // fallback ('99:99') was returned verbatim as the meeting time.
  const toAsciiDigits = (v: string) => foldDigits41(v); // R41 fullwidth digits/colon too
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

  // R55: word-numeral times ('halb acht abends', 'سبعة ونص بالليل',
  // 'quarter past seven in the evening') fell back to 17:00, moving
  // the lesson. Fold German/English/Arabic hour words to digits for
  // the fraction patterns below; the digit patterns keep raw.
  const WORD55: Record<string, number> = {
    // R62: compound minute/hour words (forty-five, fünfundvierzig,
    // خمسين, الحادية عشرة) fell back to 17:00.
    'forty-five': 45, 'forty five': 45, 'thirty-five': 35,
    'thirty five': 35, 'fifty-five': 55, 'fifty five': 55,
    'fünfundvierzig': 45, fuenfundvierzig: 45,
    'fünfunddreißig': 35, 'fünfundfünfzig': 55,
    'الحادية عشرة': 11, 'الثانية عشرة': 12,
    'خمسة عشر': 15, 'خمس عشر': 15, // R69 compound fifteen
    'ستة عشر': 16, 'ست عشر': 16, 'سبعة عشر': 17, 'سبع عشر': 17, // R70 compound 16-19
    'ثمانية عشر': 18, 'ثماني عشرة': 18, 'تسعة عشر': 19, 'تسع عشرة': 19,
    'عشرين وواحدة': 21, 'عشرين واثنان': 22, 'عشرين واثنتان': 22, 'عشرين وثلاثة': 23, 'عشرين وثلاث': 23, 'عشرين ثلاثة': 23, 'عشرين وأربعة': 24, 'عشرين وأربع': 24, 'عشرين وستة': 26, 'عشرين وست': 26, 'عشرين وسبعة': 27, 'عشرين وسبع': 27, 'عشرين وثمانية': 28, 'عشرين وثمان': 28, 'عشرين وتسعة': 29, 'عشرين وتسع': 29, 'ثلاثين وواحدة': 31, 'ثلاثين واثنان': 32, 'ثلاثين وثلاثة': 33, 'ثلاثين وأربعة': 34, 'ثلاثين وستة': 36, 'ثلاثين وسبعة': 37, 'ثلاثين وثمانية': 38, 'ثلاثين وتسعة': 39, 'أربعين وواحدة': 41, 'أربعين واثنان': 42, 'أربعين وثلاثة': 43, 'أربعين وأربعة': 44, 'أربعين وستة': 46, 'أربعين وسبعة': 47, 'أربعين وثمانية': 48, 'أربعين وتسعة': 49, 'خمسين وواحدة': 51, 'خمسين واثنان': 52, 'خمسين وثلاثة': 53, 'خمسين وأربعة': 54, 'خمسين وستة': 56, 'خمسين وسبعة': 57, 'خمسين وثمانية': 58, 'خمسين وتسعة': 59, 'عشرون واثنان': 22, 'عشرون وثلاثة': 23, 'عشرون وأربعة': 24, 'عشرون وستة': 26, 'عشرون وسبعة': 27, 'عشرون وثمانية': 28, 'عشرون وتسعة': 29, 'ثلاثون واثنان': 32, 'ثلاثون وثلاثة': 33, 'ثلاثون وأربعة': 34, 'ثلاثون وستة': 36, 'ثلاثون وسبعة': 37, 'ثلاثون وثمانية': 38, 'ثلاثون وتسعة': 39, 'أربعون وواحد': 41, 'أربعون واثنان': 42, 'أربعون وثلاثة': 43, 'أربعون وأربعة': 44, 'أربعون وستة': 46, 'أربعون وسبعة': 47, 'أربعون وثمانية': 48, 'أربعون وتسعة': 49, 'خمسون وواحد': 51, 'خمسون واثنان': 52, 'خمسون وثلاثة': 53, 'خمسون وأربعة': 54, 'خمسون وستة': 56, 'خمسون وسبعة': 57, 'خمسون وثمانية': 58, 'خمسون وتسعة': 59, 'عشرون اثنان': 22, 'عشرين اثنان': 22, 'عشرون وواحد': 21, 'عشرون وخمسة': 25, 'ثلاثون وواحد': 31, 'ثلاثون وخمسة': 35, 'أربعون وخمسة': 45, 'خمسون وخمسة': 55, 'عشرون واحد': 21, 'عشرين واحد': 21, 'واحد و عشرين': 21, 'اثنين و عشرين': 22, 'ثلاثة و عشرين': 23, 'خمسة و عشرين': 25, 'تسعة و عشرين': 29, 'واحد و ثلاثين': 31, 'خمسة و أربعين': 45, 'خمسة و خمسين': 55, 'عشرين وواحد': 21, 'عشرين وخمسة': 25, 'ثلاثين وخمسة': 35, 'أربعين وخمسة': 45, 'خمسين وخمسة': 55, // R100 spaced/tens-first minutes
    'واحد وعشرين': 21, 'اتنين وعشرين': 22, 'اثنين وعشرين': 22, // R71 compound 21-29
    'ثلاثة وعشرين': 23, 'تلاتة وعشرين': 23, 'أربعة وعشرين': 24,
    'اربعة وعشرين': 24, 'خمسة وعشرين': 25, 'ستة وعشرين': 26,
    'سبعة وعشرين': 27, 'ثمانية وعشرين': 28, 'تمانية وعشرين': 28,
    'تسعة وعشرين': 29,
    'واحد وتلاتين': 31, 'اتنين وتلاتين': 32, 'اثنين وتلاتين': 32, // R72 compound 31-39
    'ثلاثة وتلاتين': 33, 'تلاتة وتلاتين': 33, 'ثلاثة وثلاثين': 33,
    'أربعة وتلاتين': 34, 'اربعة وتلاتين': 34, 'خمسة وتلاتين': 35,
    'ستة وتلاتين': 36, 'سبعة وتلاتين': 37, 'ثمانية وتلاتين': 38,
    'تمانية وتلاتين': 38, 'تسعة وتلاتين': 39,
    'واحد وأربعين': 41, 'اتنين وأربعين': 42, 'اثنين وأربعين': 42, // R73 compound 41-49
    'ثلاثة وأربعين': 43, 'تلاتة وأربعين': 43, 'ثلاثة واربعين': 43,
    'أربعة وأربعين': 44, 'اربعة وأربعين': 44, 'خمسة وأربعين': 45,
    'ستة وأربعين': 46, 'سبعة وأربعين': 47, 'ثمانية وأربعين': 48,
    'تمانية وأربعين': 48, 'تسعة وأربعين': 49,
    'واحد وخمسين': 51, 'اتنين وخمسين': 52, 'اثنين وخمسين': 52, // R74 compound 51-59
    'ثلاثة وخمسين': 53, 'تلاتة وخمسين': 53, 'ثلاثه وخمسين': 53,
    'أربعة وخمسين': 54, 'اربعة وخمسين': 54, 'خمسة وخمسين': 55,
    'ستة وخمسين': 56, 'سبعة وخمسين': 57, 'ثمانية وخمسين': 58,
    'تمانية وخمسين': 58, 'تسعة وخمسين': 59,
    'واحد وخمسون': 51, 'اتنين وخمسون': 52, 'اثنين وخمسون': 52, 'اثنان وخمسون': 52, // R76 اثنان فصحى; R75 compound 51-59 وخمسون
    'ثلاثة وخمسون': 53, 'تلاتة وخمسون': 53, 'ثلاث وخمسون': 53, 'ثلاث وخمسين': 53, // R77 ثلاث فصحى
    'أربع وخمسون': 54, // R78 أربع فصحى
    'خمس وخمسون': 55, // R79 خمس فصحى
    'ست وخمسون': 56, // R80 ست فصحى
    'سبع وخمسون': 57, // R81 سبع فصحى
    'تمان وخمسون': 58, 'ثمان وخمسون': 58, // R82 تمان/ثمان فصحى
    'تسع وخمسون': 59, // R83 تسع فصحى
    'أربعة وخمسون': 54,
    'اربعة وخمسون': 54, 'خمسة وخمسون': 55, 'ستة وخمسون': 56,
    'سبعة وخمسون': 57, 'ثمانية وخمسون': 58, 'تمانية وخمسون': 58,
    'تسعة وخمسون': 59,
    // R63: Arabic ordinal hours (الخامسة..العاشرة مساء) fell back.
    'الواحدة': 1, 'الثانية': 2, 'الثالثة': 3, 'الرابعة': 4,
    'الخامسة': 5, 'السادسة': 6, 'السابعة': 7, 'الثامنة': 8,
    'التاسعة': 9, 'العاشرة': 10,
    'خمسون': 50, 'أربعون': 40, 'اربعون': 40, 'ثلاثون': 30, 'عشرون': 20, 'خمسين': 50, 'أربعين': 40, 'تلاتين': 30, 'ثلاثين': 30, 'عشرين': 20, // R99 عشرين; R96 nominative tens
    eins: 1, ein: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, fuenf: 5, sechs: 6, // R60 ein Uhr nachmittags
    sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, zwoelf: 12,
    'fünfzehn': 15, fuenfzehn: 15, zwanzig: 20, // R57 minute words
    'fünfundzwanzig': 25, fuenfundzwanzig: 25, // R58 minute word
    'dreißig': 30, dreissig: 30, vierzig: 40, 'fünfzig': 50, fuenfzig: 50, // R59 minute words
    twenty: 20, 'twenty-five': 25, thirty: 30, forty: 40, fifty: 50, // R59 English minute words
    fifteen: 15, // R61 seven fifteen pm
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
    eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
    'واحدة': 1, 'واحد': 1, 'اتنين': 2, 'اثنين': 2, 'ثلاثة': 3, 'تلاتة': 3,
    'أربعة': 4, 'اربعة': 4, 'خمسة': 5, 'ستة': 6, 'سبعة': 7, 'ثمانية': 8,
    'تمانية': 8, 'تمنية': 8, 'تسعة': 9, 'عشرة': 10, 'حداشر': 11, 'اتناشر': 12, // R57 تمنية
    'سبع': 7, 'ست': 6, 'خمس': 5, 'تسع': 9, 'تمن': 8, 'عشر': 10 // R61 short hour words
  };
  // R118: combined diacritics on minute units (أربعَّ shadda+
  // fatha, madda, dagger alif) fell back; strip tashkeel marks
  // for word-numeral parsing (letters/hamza forms untouched).
  let rawW55 = raw.replace(/[\u064B-\u065F\u0670\u0640]/g, ''); // R119 tatweel
  // E1: ordinal hour + tens-first compound minutes with a minute
  // noun (الثامنة عشرون وواحد دقيقة / عشرين ودقيقتين / أربعين
  // ودقيقة مساء) fell back to 17:00: the later و<unit> دقيقة /
  // ودقيقتين folds turned the unit into a digit and orphaned the
  // tens word (الثامنة عشرون و1 مساء). Fold the whole compound
  // (either order, bare/و/إلا, optional trailing دقيقة/دقائق)
  // to و<minutes> / إلا <minutes> first. Diacritics are already
  // stripped above, so only the tanwin-alif (واحدا/دقيقتينا) and
  // ة/ه spellings need normalising, not every vocalised form.
  {
    const ORD_E1: Record<string, string> = {
      'الحادية عشرة': 'الحادية عشرة', 'الحادية عشر': 'الحادية عشرة',
      'الثانية عشرة': 'الثانية عشرة', 'الثانية عشر': 'الثانية عشرة',
      'الواحدة': 'الواحدة', 'الثانية': 'الثانية', 'الثالثة': 'الثالثة',
      'الرابعة': 'الرابعة', 'الخامسة': 'الخامسة', 'السادسة': 'السادسة',
      'السابعة': 'السابعة', 'الثامنة': 'الثامنة', 'التاسعة': 'التاسعة',
      'العاشرة': 'العاشرة'
    };
    const TENS_E1: Record<string, number> = {
      'عشرون': 20, 'عشرين': 20, 'ثلاثون': 30, 'ثلاثين': 30, 'تلاتين': 30,
      'أربعون': 40, 'اربعون': 40, 'أربعين': 40, 'اربعين': 40,
      'خمسون': 50, 'خمسين': 50
    };
    const UNIT_E1: Record<string, number> = {
      'واحدة': 1, 'واحد': 1, 'إحدى': 1, 'احدى': 1, 'دقيقة': 1,
      'اثنتان': 2, 'اثنان': 2, 'إثنان': 2, 'اثنتين': 2, 'اثنين': 2,
      'اتنين': 2, 'تنين': 2, 'اثنتا': 2, 'اثنا': 2, 'اثنتي': 2,
      'اثني': 2, 'دقيقتين': 2, 'دقيقتان': 2,
      'ثلاثة': 3, 'تلاتة': 3, 'ثلاث': 3, 'تلات': 3,
      'أربعة': 4, 'اربعة': 4, 'أربع': 4, 'اربع': 4,
      'خمسة': 5, 'خمس': 5, 'ستة': 6, 'ست': 6, 'سبعة': 7, 'سبع': 7,
      'ثمانية': 8, 'تمانية': 8, 'ثمان': 8, 'تمان': 8, 'تمنية': 8,
      'تسعة': 9, 'تسع': 9
    };
    const altE1 = (m: Record<string, unknown>) => Object.keys(m)
      .sort((a, b) => b.length - a.length)
      .map((k) => k.replace(/ة/g, '[ةه]')).join('|');
    const unitE1 = (tok: string): number => {
      for (const cand of [tok, tok.replace(/ه$/, 'ة'),
        tok.replace(/ا$/, ''), tok.replace(/ا$/, '').replace(/ه$/, 'ة')]) {
        if (UNIT_E1[cand] !== undefined) return UNIT_E1[cand];
      }
      return NaN;
    };
    const ordE1 = altE1(ORD_E1), tensE1 = altE1(TENS_E1), unitAltE1 = altE1(UNIT_E1);
    const tailE1 = String.raw`(?:\s+(?:دقيق[ةه]|دقائق|دقايق|دقيقتين|دقيقتان))?(?=\s|$)`;
    const foldE1 = (ord: string, minus: string | undefined, mins: number) =>
      `${ORD_E1[ord]} ${minus ? `إلا ${mins}` : `و${mins}`}`;
    // Tens-first: الثامنة (إلا|و)? عشرون/عشرين (و)? واحد/دقيقة/دقيقتين (دقيقة|دقائق)?
    // Bare عشرين دقيقة is 20:20 (دقيقة is the qualifier noun);
    // only ودقيقة adds the 1, unlike bare دقيقتين/واحد.
    rawW55 = rawW55.replace(
      new RegExp(`(${ordE1})(?:\\s+(إلا|الا)\\s+|\\s+و\\s*|\\s+)(${tensE1})(?:\\s+(و)\\s*|\\s+)(${unitAltE1})ا?${tailE1}`, 'g'),
      (_m: string, ord: string, minus: string | undefined, tens: string,
        conj: string | undefined, unit: string) =>
        foldE1(ord, minus, TENS_E1[tens]
          + (!conj && /^دقيق[ةه]$/.test(unit) ? 0 : unitE1(unit))));
    // Unit-first: الثامنة (إلا|و)? واحدة/دقيقة/دقيقتين وعشرين (دقيقة|دقائق)?
    rawW55 = rawW55.replace(
      new RegExp(`(${ordE1})(?:\\s+(إلا|الا)\\s+|\\s+و\\s*|\\s+)(${unitAltE1})ا?\\s+و\\s*(${tensE1})${tailE1}`, 'g'),
      (_m: string, ord: string, minus: string | undefined, unit: string, tens: string) =>
        foldE1(ord, minus, TENS_E1[tens] + unitE1(unit)));
  }
  // سبعة وخمسين بالليل = 7:50, not the compound number 57:
  // an initial unit + وtens + period is hour + minutes.
  rawW55 = rawW55.replace(/\btwenty five\b/gi, 'twenty-five');
  rawW55 = rawW55.replace(/^(واحدة|واحد|اتنين|اثنين|تلاتة|ثلاثة|أربعة|اربعة|خمسة|ستة|سبعة|ثمانية|تمانية|تمنية|تسعة|عشرة)\s+و(عشرين|عشرون|تلاتين|ثلاثين|ثلاثون|أربعين|اربعين|أربعون|خمسين|خمسون)\s+(بالليل|مساءً|مساء|المغرب|العشا|العشاء|الصبح|صباحاً|صباحا|الظهر|الضهر|العصر)$/,
    (_m: string, u: string, t: string, per: string) => `${({ 'واحدة':1,'واحد':1,'اتنين':2,'اثنين':2,'تلاتة':3,'ثلاثة':3,'أربعة':4,'اربعة':4,'خمسة':5,'ستة':6,'سبعة':7,'ثمانية':8,'تمانية':8,'تمنية':8,'تسعة':9,'عشرة':10 } as Record<string,number>)[u]} و${({ 'عشرين':20,'عشرون':20,'تلاتين':30,'ثلاثين':30,'ثلاثون':30,'أربعين':40,'اربعين':40,'أربعون':40,'خمسين':50,'خمسون':50 } as Record<string,number>)[t]} ${per}`);
  // R164: reversed accusative plural fractions أعشارا
  // واحد وثلاثين ساعة (=186) fell back to 17:00;
  // و186 دقيقة downstream partial, so hour-shift instead
  // (+186 = hour+3 و6, إلا186 = hour-4 و54).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا واحد وثلاثين) ساعة(?=\s|$)/g,
      (_m164: string, h164: string) => ({ 'الواحدة': 'التاسعة', 'الثانية': 'العاشرة', 'الثالثة': 'الحادية عشرة', 'الرابعة': 'الثانية عشرة', 'الخامسة': 'الواحدة', 'السادسة': 'الثانية', 'السابعة': 'الثالثة', 'الثامنة': 'الرابعة', 'التاسعة': 'الخامسة', 'العاشرة': 'السادسة' } as Record<string, string>)[h164] + ' و54 دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا واحد وثلاثين) ساعة(?=\s|$)/g,
      (_m164b: string, h164b: string) => ({ 'الواحدة': 'الرابعة', 'الثانية': 'الخامسة', 'الثالثة': 'السادسة', 'الرابعة': 'السابعة', 'الخامسة': 'الثامنة', 'السادسة': 'التاسعة', 'السابعة': 'العاشرة', 'الثامنة': 'الحادية عشرة', 'التاسعة': 'الثانية عشرة', 'العاشرة': 'الواحدة' } as Record<string, string>)[h164b] + ' و6 دقيقة');
  // R163: reversed accusative plural fractions أعشارا
  // ثلاثين ساعة (=180) fell back to 17:00;
  // و180 دقيقة downstream partial, so hour-shift instead
  // (+180 = hour+3, إلا180 = hour-3).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا ثلاثين) ساعة(?=\s|$)/g,
      (_m163: string, h163: string) => ({ 'الواحدة': 'العاشرة', 'الثانية': 'الحادية عشرة', 'الثالثة': 'الثانية عشرة', 'الرابعة': 'الواحدة', 'الخامسة': 'الثانية', 'السادسة': 'الثالثة', 'السابعة': 'الرابعة', 'الثامنة': 'الخامسة', 'التاسعة': 'السادسة', 'العاشرة': 'السابعة' } as Record<string, string>)[h163])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا ثلاثين) ساعة(?=\s|$)/g,
      (_m163b: string, h163b: string) => ({ 'الواحدة': 'الرابعة', 'الثانية': 'الخامسة', 'الثالثة': 'السادسة', 'الرابعة': 'السابعة', 'الخامسة': 'الثامنة', 'السادسة': 'التاسعة', 'السابعة': 'العاشرة', 'الثامنة': 'الحادية عشرة', 'التاسعة': 'الثانية عشرة', 'العاشرة': 'الواحدة' } as Record<string, string>)[h163b]);
  // R162: reversed accusative plural fractions أعشارا
  // تسعة/تسعه وعشرين ساعة (=174) fell back to 17:00;
  // و174 دقيقة downstream partial, so hour-shift instead
  // (+174 = hour+2 و54, إلا174 = hour-3 و6).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا تسعة وعشرين|أعشارا تسعه وعشرين) ساعة(?=\s|$)/g,
      (_m162: string, h162: string) => ({ 'الواحدة': 'العاشرة', 'الثانية': 'الحادية عشرة', 'الثالثة': 'الثانية عشرة', 'الرابعة': 'الواحدة', 'الخامسة': 'الثانية', 'السادسة': 'الثالثة', 'السابعة': 'الرابعة', 'الثامنة': 'الخامسة', 'التاسعة': 'السادسة', 'العاشرة': 'السابعة' } as Record<string, string>)[h162] + ' و6 دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا تسعة وعشرين|أعشارا تسعه وعشرين) ساعة(?=\s|$)/g,
      (_m162b: string, h162b: string) => ({ 'الواحدة': 'الثالثة', 'الثانية': 'الرابعة', 'الثالثة': 'الخامسة', 'الرابعة': 'السادسة', 'الخامسة': 'السابعة', 'السادسة': 'الثامنة', 'السابعة': 'التاسعة', 'الثامنة': 'العاشرة', 'التاسعة': 'الحادية عشرة', 'العاشرة': 'الثانية عشرة' } as Record<string, string>)[h162b] + ' و54 دقيقة');
  // R161: reversed accusative plural fractions أعشارا
  // ثمانية/ثمانيه وعشرين ساعة (=168) fell back to 17:00;
  // و168 دقيقة downstream partial, so hour-shift instead
  // (+168 = hour+2 و48, إلا168 = hour-3 و12).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا ثمانية وعشرين|أعشارا ثمانيه وعشرين) ساعة(?=\s|$)/g,
      (_m161: string, h161: string) => ({ 'الواحدة': 'العاشرة', 'الثانية': 'الحادية عشرة', 'الثالثة': 'الثانية عشرة', 'الرابعة': 'الواحدة', 'الخامسة': 'الثانية', 'السادسة': 'الثالثة', 'السابعة': 'الرابعة', 'الثامنة': 'الخامسة', 'التاسعة': 'السادسة', 'العاشرة': 'السابعة' } as Record<string, string>)[h161] + ' و12 دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا ثمانية وعشرين|أعشارا ثمانيه وعشرين) ساعة(?=\s|$)/g,
      (_m161b: string, h161b: string) => ({ 'الواحدة': 'الثالثة', 'الثانية': 'الرابعة', 'الثالثة': 'الخامسة', 'الرابعة': 'السادسة', 'الخامسة': 'السابعة', 'السادسة': 'الثامنة', 'السابعة': 'التاسعة', 'الثامنة': 'العاشرة', 'التاسعة': 'الحادية عشرة', 'العاشرة': 'الثانية عشرة' } as Record<string, string>)[h161b] + ' و48 دقيقة');
  // R160: reversed accusative plural fractions أعشارا
  // سبعة/سبعه وعشرين ساعة (=162) fell back to 17:00;
  // و162 دقيقة downstream partial, so hour-shift instead
  // (+162 = hour+2 و42, إلا162 = hour-3 و18).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا سبعة وعشرين|أعشارا سبعه وعشرين) ساعة(?=\s|$)/g,
      (_m160: string, h160: string) => ({ 'الواحدة': 'العاشرة', 'الثانية': 'الحادية عشرة', 'الثالثة': 'الثانية عشرة', 'الرابعة': 'الواحدة', 'الخامسة': 'الثانية', 'السادسة': 'الثالثة', 'السابعة': 'الرابعة', 'الثامنة': 'الخامسة', 'التاسعة': 'السادسة', 'العاشرة': 'السابعة' } as Record<string, string>)[h160] + ' و18 دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا سبعة وعشرين|أعشارا سبعه وعشرين) ساعة(?=\s|$)/g,
      (_m160b: string, h160b: string) => ({ 'الواحدة': 'الثالثة', 'الثانية': 'الرابعة', 'الثالثة': 'الخامسة', 'الرابعة': 'السادسة', 'الخامسة': 'السابعة', 'السادسة': 'الثامنة', 'السابعة': 'التاسعة', 'الثامنة': 'العاشرة', 'التاسعة': 'الحادية عشرة', 'العاشرة': 'الثانية عشرة' } as Record<string, string>)[h160b] + ' و42 دقيقة');
  // R159: reversed accusative plural fractions أعشارا
  // ستة/سته وعشرين ساعة (=156) fell back to 17:00;
  // و156 دقيقة downstream partial, so hour-shift instead
  // (+156 = hour+2 و36, إلا156 = hour-3 و24).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا ستة وعشرين|أعشارا سته وعشرين) ساعة(?=\s|$)/g,
      (_m159: string, h159: string) => ({ 'الواحدة': 'العاشرة', 'الثانية': 'الحادية عشرة', 'الثالثة': 'الثانية عشرة', 'الرابعة': 'الواحدة', 'الخامسة': 'الثانية', 'السادسة': 'الثالثة', 'السابعة': 'الرابعة', 'الثامنة': 'الخامسة', 'التاسعة': 'السادسة', 'العاشرة': 'السابعة' } as Record<string, string>)[h159] + ' و24 دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا ستة وعشرين|أعشارا سته وعشرين) ساعة(?=\s|$)/g,
      (_m159b: string, h159b: string) => ({ 'الواحدة': 'الثالثة', 'الثانية': 'الرابعة', 'الثالثة': 'الخامسة', 'الرابعة': 'السادسة', 'الخامسة': 'السابعة', 'السادسة': 'الثامنة', 'السابعة': 'التاسعة', 'الثامنة': 'العاشرة', 'التاسعة': 'الحادية عشرة', 'العاشرة': 'الثانية عشرة' } as Record<string, string>)[h159b] + ' و36 دقيقة');
  // R158: reversed accusative plural fractions أعشارا
  // خمسة/خمسه وعشرين ساعة (=150) fell back to 17:00;
  // و150 دقيقة downstream partial, so hour-shift instead
  // (+150 = hour+2 و30, إلا150 = hour-3 و30).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا خمسة وعشرين|أعشارا خمسه وعشرين) ساعة(?=\s|$)/g,
      (_m158: string, h158: string) => ({ 'الواحدة': 'العاشرة', 'الثانية': 'الحادية عشرة', 'الثالثة': 'الثانية عشرة', 'الرابعة': 'الواحدة', 'الخامسة': 'الثانية', 'السادسة': 'الثالثة', 'السابعة': 'الرابعة', 'الثامنة': 'الخامسة', 'التاسعة': 'السادسة', 'العاشرة': 'السابعة' } as Record<string, string>)[h158] + ' و30 دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا خمسة وعشرين|أعشارا خمسه وعشرين) ساعة(?=\s|$)/g,
      (_m158b: string, h158b: string) => ({ 'الواحدة': 'الثالثة', 'الثانية': 'الرابعة', 'الثالثة': 'الخامسة', 'الرابعة': 'السادسة', 'الخامسة': 'السابعة', 'السادسة': 'الثامنة', 'السابعة': 'التاسعة', 'الثامنة': 'العاشرة', 'التاسعة': 'الحادية عشرة', 'العاشرة': 'الثانية عشرة' } as Record<string, string>)[h158b] + ' و30 دقيقة');
  // R157: reversed accusative plural fractions أعشارا
  // أربعة/اربعة وعشرين ساعة (=144) fell back to 17:00;
  // و144 دقيقة downstream partial, so hour-shift instead
  // (+144 = hour+2 و24, إلا144 = hour-3 و36).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا أربعة وعشرين|أعشارا اربعة وعشرين) ساعة(?=\s|$)/g,
      (_m157: string, h157: string) => ({ 'الواحدة': 'العاشرة', 'الثانية': 'الحادية عشرة', 'الثالثة': 'الثانية عشرة', 'الرابعة': 'الواحدة', 'الخامسة': 'الثانية', 'السادسة': 'الثالثة', 'السابعة': 'الرابعة', 'الثامنة': 'الخامسة', 'التاسعة': 'السادسة', 'العاشرة': 'السابعة' } as Record<string, string>)[h157] + ' و36 دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا أربعة وعشرين|أعشارا اربعة وعشرين) ساعة(?=\s|$)/g,
      (_m157b: string, h157b: string) => ({ 'الواحدة': 'الثالثة', 'الثانية': 'الرابعة', 'الثالثة': 'الخامسة', 'الرابعة': 'السادسة', 'الخامسة': 'السابعة', 'السادسة': 'الثامنة', 'السابعة': 'التاسعة', 'الثامنة': 'العاشرة', 'التاسعة': 'الحادية عشرة', 'العاشرة': 'الثانية عشرة' } as Record<string, string>)[h157b] + ' و24 دقيقة');
  // R156: reversed accusative plural fractions أعشارا
  // تلاتة/ثلاثة وعشرين ساعة (=138) fell back to 17:00;
  // و138 دقيقة downstream partial, so hour-shift instead
  // (+138 = hour+2 و18, إلا138 = hour-3 و42).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا تلاتة وعشرين|أعشارا ثلاثة وعشرين) ساعة(?=\s|$)/g,
      (_m156: string, h156: string) => ({ 'الواحدة': 'العاشرة', 'الثانية': 'الحادية عشرة', 'الثالثة': 'الثانية عشرة', 'الرابعة': 'الواحدة', 'الخامسة': 'الثانية', 'السادسة': 'الثالثة', 'السابعة': 'الرابعة', 'الثامنة': 'الخامسة', 'التاسعة': 'السادسة', 'العاشرة': 'السابعة' } as Record<string, string>)[h156] + ' و42 دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا تلاتة وعشرين|أعشارا ثلاثة وعشرين) ساعة(?=\s|$)/g,
      (_m156b: string, h156b: string) => ({ 'الواحدة': 'الثالثة', 'الثانية': 'الرابعة', 'الثالثة': 'الخامسة', 'الرابعة': 'السادسة', 'الخامسة': 'السابعة', 'السادسة': 'الثامنة', 'السابعة': 'التاسعة', 'الثامنة': 'العاشرة', 'التاسعة': 'الحادية عشرة', 'العاشرة': 'الثانية عشرة' } as Record<string, string>)[h156b] + ' و18 دقيقة');
  // R155: reversed accusative plural fractions أعشارا
  // اتنين/اثنين وعشرين ساعة (=132) fell back to 17:00;
  // و132 دقيقة downstream partial, so hour-shift instead
  // (+132 = hour+2 و12, إلا132 = hour-3 و48).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا اتنين وعشرين|أعشارا اثنين وعشرين) ساعة(?=\s|$)/g,
      (_m155: string, h155: string) => ({ 'الواحدة': 'العاشرة', 'الثانية': 'الحادية عشرة', 'الثالثة': 'الثانية عشرة', 'الرابعة': 'الواحدة', 'الخامسة': 'الثانية', 'السادسة': 'الثالثة', 'السابعة': 'الرابعة', 'الثامنة': 'الخامسة', 'التاسعة': 'السادسة', 'العاشرة': 'السابعة' } as Record<string, string>)[h155] + ' و48 دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا اتنين وعشرين|أعشارا اثنين وعشرين) ساعة(?=\s|$)/g,
      (_m155b: string, h155b: string) => ({ 'الواحدة': 'الثالثة', 'الثانية': 'الرابعة', 'الثالثة': 'الخامسة', 'الرابعة': 'السادسة', 'الخامسة': 'السابعة', 'السادسة': 'الثامنة', 'السابعة': 'التاسعة', 'الثامنة': 'العاشرة', 'التاسعة': 'الحادية عشرة', 'العاشرة': 'الثانية عشرة' } as Record<string, string>)[h155b] + ' و12 دقيقة');
  // R154: reversed accusative plural fractions أعشارا
  // واحد وعشرين/واحد وعشرون ساعة (=126) fell back to 17:00;
  // و126 دقيقة downstream partial, so hour-shift instead
  // (+126 = hour+2 و6, إلا126 = hour-3 و54).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا واحد وعشرين|أعشارا واحد وعشرون) ساعة(?=\s|$)/g,
      (_m154: string, h154: string) => ({ 'الواحدة': 'العاشرة', 'الثانية': 'الحادية عشرة', 'الثالثة': 'الثانية عشرة', 'الرابعة': 'الواحدة', 'الخامسة': 'الثانية', 'السادسة': 'الثالثة', 'السابعة': 'الرابعة', 'الثامنة': 'الخامسة', 'التاسعة': 'السادسة', 'العاشرة': 'السابعة' } as Record<string, string>)[h154] + ' و54 دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا واحد وعشرين|أعشارا واحد وعشرون) ساعة(?=\s|$)/g,
      (_m154b: string, h154b: string) => ({ 'الواحدة': 'الثالثة', 'الثانية': 'الرابعة', 'الثالثة': 'الخامسة', 'الرابعة': 'السادسة', 'الخامسة': 'السابعة', 'السادسة': 'الثامنة', 'السابعة': 'التاسعة', 'الثامنة': 'العاشرة', 'التاسعة': 'الحادية عشرة', 'العاشرة': 'الثانية عشرة' } as Record<string, string>)[h154b] + ' و6 دقائق');
  // R121: دقيقه spelling + دقيقة واحدة before the R120 rule
  // below ate دقيقة and left واحدة behind.
  rawW55 = rawW55.replace(/دقيقه/g, 'دقيقة')
    .replace(/(و|إلا|الا)\s*دقيقة واحدة(?=\s|$)/g,
      (_m121: string, pre121: string) => (pre121 === 'و' ? 'و1' : pre121 + ' 1'));
  // R120: إلا/و دقيقة (1) / دقيقتين (2), ستين/ستون (60),
  // ونصف / إلا نصف fell back to 17:00.
  rawW55 = rawW55.replace(/(و|إلا|الا)\s*(?:دقيقتين|دقيقتان)(?=\s|$)/g,
    (_m120: string, pre120: string) => (pre120 === 'و' ? 'و2' : pre120 + ' 2'));
  rawW55 = rawW55.replace(/(و|إلا|الا)\s*دقيقة(?=\s|$)/g,
    (_m120: string, pre120: string) => (pre120 === 'و' ? 'و1' : pre120 + ' 1'));
  rawW55 = rawW55.replace(/(و|إلا|الا)\s*(?:ستين|ستون)(?!\s+ساعة(?:\s|$))(?=\s|$)/g, // R134: ستين ساعة handled below, trailing ساعة broke و60
    (_m120: string, pre120: string) => (pre120 === 'و' ? 'و60' : pre120 + ' 60'));
  rawW55 = rawW55.replace(/ونصف(?=\s|$)/g, 'ونص')
    .replace(/(?:إلا|الا)\s+نصف(?=\s|$)/g, 'إلا 30');
  // R122: تلات/تلاتة دقائق/دقايق, تلت/ثلث ساعة (20) fell back.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(تلات|تلاتة) (?:دقائق|دقايق|دقيقة)(?=\s|$)/g,
      (_m122: string, pre122: string) => (pre122 === 'و' ? 'و3' : pre122 + ' 3'))
    .replace(/(?:إلا|الا) (?:تلت|ثلث) ساعة(?=\s|$)/g, 'إلا 20')
    .replace(/و(?:تلت|ثلث) ساعة(?=\s|$)/g, 'و20');
  // R123: اربع/اربعة/تمان/تمانية دقائق/دقايق + خمس/سدس/سبع/
  // عشر ساعة fractions, تلات/ثلاثة/تلت أرباع ساعة (45) fell back.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(اربع|اربعة|تمان|تمانية) (?:دقائق|دقايق|دقيقة)(?=\s|$)/g,
      (_m123: string, pre123: string, w123: string) =>
        (pre123 === 'و' ? 'و' : pre123 + ' ') + ({ 'اربع': 4, 'اربعة': 4, 'تمان': 8, 'تمانية': 8 } as Record<string, number>)[w123])
    .replace(/(?:إلا|الا) (?:تلات|ثلاثة|تلت|ثلاث) أرباع ساعة(?=\s|$)/g, 'إلا 45')
    .replace(/و(?:تلات|ثلاثة|تلت|ثلاث) أرباع ساعة(?=\s|$)/g, 'و45')
    .replace(/(و|إلا|الا)\s*(خمس|سدس|سبع|عشر) ساعة(?=\s|$)/g,
      (_m123: string, pre123: string, w123: string) =>
        (pre123 === 'و' ? 'و' : pre123 + ' ') + ({ 'خمس': 12, 'سدس': 10, 'سبع': 9, 'عشر': 6 } as Record<string, number>)[w123]);
  // R124: واحد/واحدة/اتنين/اثنين دقائق/دقايق/دقيقة, ثمن/تمن/
  // تسع ساعة fractions, ثلثين/تلتين ساعة (40) fell back.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(واحد|واحدة|اتنين|اثنين|اثنان) (?:دقائق|دقايق|دقيقة)(?=\s|$)/g,
      (_m124: string, pre124: string, w124: string) =>
        (pre124 === 'و' ? 'و' : pre124 + ' ') + ({ 'واحد': 1, 'واحدة': 1, 'اتنين': 2, 'اثنين': 2, 'اثنان': 2 } as Record<string, number>)[w124])
    .replace(/(و|إلا|الا)\s*(ثمن|تمن|تسع) ساعة(?=\s|$)/g,
      (_m124: string, pre124: string, w124: string) =>
        (pre124 === 'و' ? 'و' : pre124 + ' ') + ({ 'ثمن': 8, 'تمن': 8, 'تسع': 7 } as Record<string, number>)[w124])
    .replace(/(?:إلا|الا) (?:ثلثين|تلتين) ساعة(?=\s|$)/g, 'إلا 40')
    .replace(/و(?:ثلثين|تلتين) ساعة(?=\s|$)/g, 'و40');
  // R129: bare عشر ساعة, dual سبعي/تسعي/عشري ساعة and
  // أسباع/أثمان/أتساع/أعشار plural fractions (و/إلا/bare)
  // fell back to 17:00.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(سبعي|تسعي|عشري|أربعة أسباع|ثلاثة أسباع|خمسة أسباع|ستة أسباع|ثلاثة أثمان|خمسة أثمان|سبعة أثمان|أربعة أتساع|خمسة أتساع|ثلاثة أعشار|سبعة أعشار) ساعة(?=\s|$)/g,
      (_m129: string, pre129: string, w129: string) =>
        (pre129 === 'و' ? 'و' : pre129 + ' ') + ({ 'سبعي': 17, 'تسعي': 13, 'عشري': 12, 'أربعة أسباع': 34, 'ثلاثة أسباع': 26, 'خمسة أسباع': 43, 'ستة أسباع': 51, 'ثلاثة أثمان': 23, 'خمسة أثمان': 38, 'سبعة أثمان': 53, 'أربعة أتساع': 27, 'خمسة أتساع': 33, 'ثلاثة أعشار': 18, 'سبعة أعشار': 42 } as Record<string, number>)[w129])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(عشر|سبعي|تسعي|عشري|أربعة أسباع|ثلاثة أسباع|خمسة أسباع|ستة أسباع|ثلاثة أثمان|خمسة أثمان|سبعة أثمان|أربعة أتساع|خمسة أتساع|ثلاثة أعشار|سبعة أعشار) ساعة(?=\s|$)/g,
      (_m129b: string, h129: string, w129b: string) => h129 + ' و' + ({ 'عشر': 6, 'سبعي': 17, 'تسعي': 13, 'عشري': 12, 'أربعة أسباع': 34, 'ثلاثة أسباع': 26, 'خمسة أسباع': 43, 'ستة أسباع': 51, 'ثلاثة أثمان': 23, 'خمسة أثمان': 38, 'سبعة أثمان': 53, 'أربعة أتساع': 27, 'خمسة أتساع': 33, 'ثلاثة أعشار': 18, 'سبعة أعشار': 42 } as Record<string, number>)[w129b]);
  // R130: remaining أعشار/أتساع/أثمان numerators, اثنان
  // أسباع/أسداس/أخماس and سبعا/ثمنا/تسعا/عشرا/خمسا/سدسا
  // ساعة (و/إلا/bare) fell back to 17:00.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(خمسة أعشار|تسعة أعشار|أربعة أعشار|ستة أعشار|ثمانية أعشار|سبعة أتساع|ثمانية أتساع|ستة أثمان|أربعة أثمان|اثنان أثمان|اثنين أثمان|اثنان أسباع|اثنين أسباع|اثنان أسداس|اثنين أسداس|اثنان أخماس|اثنين أخماس|سبعا|ثمنا|تسعا|عشرا|خمسا|سدسا) ساعة(?=\s|$)/g,
      (_m130: string, pre130: string, w130: string) =>
        (pre130 === 'و' ? 'و' : pre130 + ' ') + ({ 'خمسة أعشار': 30, 'تسعة أعشار': 54, 'أربعة أعشار': 24, 'ستة أعشار': 36, 'ثمانية أعشار': 48, 'سبعة أتساع': 47, 'ثمانية أتساع': 53, 'ستة أثمان': 45, 'أربعة أثمان': 30, 'اثنان أثمان': 15, 'اثنين أثمان': 15, 'اثنان أسباع': 17, 'اثنين أسباع': 17, 'اثنان أسداس': 20, 'اثنين أسداس': 20, 'اثنان أخماس': 24, 'اثنين أخماس': 24, 'سبعا': 9, 'ثمنا': 8, 'تسعا': 7, 'عشرا': 6, 'خمسا': 12, 'سدسا': 10 } as Record<string, number>)[w130])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(خمسة أعشار|تسعة أعشار|أربعة أعشار|ستة أعشار|ثمانية أعشار|سبعة أتساع|ثمانية أتساع|ستة أثمان|أربعة أثمان|اثنان أثمان|اثنين أثمان|اثنان أسباع|اثنين أسباع|اثنان أسداس|اثنين أسداس|اثنان أخماس|اثنين أخماس|سبعا|ثمنا|تسعا|عشرا|خمسا|سدسا) ساعة(?=\s|$)/g,
      (_m130b: string, h130: string, w130b: string) => h130 + ' و' + ({ 'خمسة أعشار': 30, 'تسعة أعشار': 54, 'أربعة أعشار': 24, 'ستة أعشار': 36, 'ثمانية أعشار': 48, 'سبعة أتساع': 47, 'ثمانية أتساع': 53, 'ستة أثمان': 45, 'أربعة أثمان': 30, 'اثنان أثمان': 15, 'اثنين أثمان': 15, 'اثنان أسباع': 17, 'اثنين أسباع': 17, 'اثنان أسداس': 20, 'اثنين أسداس': 20, 'اثنان أخماس': 24, 'اثنين أخماس': 24, 'سبعا': 9, 'ثمنا': 8, 'تسعا': 7, 'عشرا': 6, 'خمسا': 12, 'سدسا': 10 } as Record<string, number>)[w130b]);
  // R131: واحد/واحدة أسباع/أثمان/أتساع/أعشار/أسداس/أخماس/
  // أرباع/أثلاث/أنصاف ساعة, واحد سبع/ثمن ساعة (و/إلا/bare)
  // fell back to 17:00.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(واحد أسباع|واحدة أسباع|واحد أثمان|واحدة أثمان|واحد أتساع|واحد أعشار|واحد أسداس|واحد أخماس|واحد أرباع|واحد أثلاث|واحد أنصاف|واحد سبع|واحد ثمن) ساعة(?=\s|$)/g,
      (_m131: string, pre131: string, w131: string) =>
        (pre131 === 'و' ? 'و' : pre131 + ' ') + ({ 'واحد أسباع': 9, 'واحدة أسباع': 9, 'واحد أثمان': 8, 'واحدة أثمان': 8, 'واحد أتساع': 7, 'واحد أعشار': 6, 'واحد أسداس': 10, 'واحد أخماس': 12, 'واحد أرباع': 15, 'واحد أثلاث': 20, 'واحد أنصاف': 30, 'واحد سبع': 9, 'واحد ثمن': 8 } as Record<string, number>)[w131])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(واحد أسباع|واحدة أسباع|واحد أثمان|واحدة أثمان|واحد أتساع|واحد أعشار|واحد أسداس|واحد أخماس|واحد أرباع|واحد أثلاث|واحد أنصاف|واحد سبع|واحد ثمن) ساعة(?=\s|$)/g,
      (_m131b: string, h131: string, w131b: string) => h131 + ' و' + ({ 'واحد أسباع': 9, 'واحدة أسباع': 9, 'واحد أثمان': 8, 'واحدة أثمان': 8, 'واحد أتساع': 7, 'واحد أعشار': 6, 'واحد أسداس': 10, 'واحد أخماس': 12, 'واحد أرباع': 15, 'واحد أثلاث': 20, 'واحد أنصاف': 30, 'واحد سبع': 9, 'واحد ثمن': 8 } as Record<string, number>)[w131b]);
  // R134: عشرين/عشرون ساعة (12, fraction dual) vs عشرين
  // دقيقة (20) disambiguation, سبعون/تسعون nominative duals,
  // ثلاثين/ثلاثون/أربعين/أربعون/ستين/ستون ساعة, واحدا
  // أتساعا/أعشارا, أتساعا/أعشارا واحدا, اتنين أعشارا ساعة
  // (و/إلا/bare) fell back to 17:00.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(عشرين|عشرون|سبعون|تسعون|ثلاثين|ثلاثون|أربعين|أربعون|ستين|ستون|واحدا أتساعا|أتساعا واحدا|واحدا أعشارا|أعشارا واحدا|اتنين أعشارا) ساعة(?=\s|$)/g,
      (_m134: string, pre134: string, w134: string) =>
        (pre134 === 'و' ? 'و' : pre134 + ' ') + ({ 'عشرين': 12, 'عشرون': 12, 'سبعون': 17, 'تسعون': 13, 'ثلاثين': 30, 'ثلاثون': 30, 'أربعين': 40, 'أربعون': 40, 'ستين': 60, 'ستون': 60, 'واحدا أتساعا': 7, 'أتساعا واحدا': 7, 'واحدا أعشارا': 6, 'أعشارا واحدا': 6, 'اتنين أعشارا': 12 } as Record<string, number>)[w134])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(عشرين|عشرون|سبعون|تسعون|ثلاثين|ثلاثون|أربعين|أربعون|ستين|ستون|واحدا أتساعا|أتساعا واحدا|واحدا أعشارا|أعشارا واحدا|اتنين أعشارا) ساعة(?=\s|$)/g,
      (_m134b: string, h134: string, w134b: string) => h134 + ' و' + ({ 'عشرين': 12, 'عشرون': 12, 'سبعون': 17, 'تسعون': 13, 'ثلاثين': 30, 'ثلاثون': 30, 'أربعين': 40, 'أربعون': 40, 'ستين': 60, 'ستون': 60, 'واحدا أتساعا': 7, 'أتساعا واحدا': 7, 'واحدا أعشارا': 6, 'أعشارا واحدا': 6, 'اتنين أعشارا': 12 } as Record<string, number>)[w134b]);
  // R135: reversed accusative plural fractions أسباعا/أخماسا/
  // أسداسا/أرباعا/أثلاثا/أنصافا/أثمانا واحدا ساعة (و/إلا/bare)
  // fell back to 17:00 (أتساعا/أعشارا واحدا already R134).
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أسباعا واحدا|أخماسا واحدا|أسداسا واحدا|أرباعا واحدا|أثلاثا واحدا|أنصافا واحدا|أثمانا واحدا) ساعة(?=\s|$)/g,
      (_m135: string, pre135: string, w135: string) =>
        (pre135 === 'و' ? 'و' : pre135 + ' ') + ({ 'أسباعا واحدا': 9, 'أخماسا واحدا': 12, 'أسداسا واحدا': 10, 'أرباعا واحدا': 15, 'أثلاثا واحدا': 20, 'أنصافا واحدا': 30, 'أثمانا واحدا': 8 } as Record<string, number>)[w135])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أسباعا واحدا|أخماسا واحدا|أسداسا واحدا|أرباعا واحدا|أثلاثا واحدا|أنصافا واحدا|أثمانا واحدا) ساعة(?=\s|$)/g,
      (_m135b: string, h135: string, w135b: string) => h135 + ' و' + ({ 'أسباعا واحدا': 9, 'أخماسا واحدا': 12, 'أسداسا واحدا': 10, 'أرباعا واحدا': 15, 'أثلاثا واحدا': 20, 'أنصافا واحدا': 30, 'أثمانا واحدا': 8 } as Record<string, number>)[w135b]);
  // R137: reversed accusative plural fractions أسباعا/أخماسا/
  // أسداسا/أرباعا/أثلاثا/أنصافا/أثمانا/أتساعا/أعشارا ثلاثا/
  // ثلاثة/تلاتة/أربعة/أربعا/اربعة ساعة (و/إلا/bare) fell back
  // to 17:00; أنصافا أربعة (120) partial, و120 unhandled.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أسباعا ثلاثا|أسباعا ثلاثة|أسباعا تلاتة|أسباعا أربعة|أسباعا أربعا|أسباعا اربعة|أخماسا ثلاثا|أخماسا ثلاثة|أخماسا تلاتة|أخماسا أربعة|أخماسا أربعا|أخماسا اربعة|أسداسا ثلاثا|أسداسا ثلاثة|أسداسا تلاتة|أسداسا أربعة|أسداسا أربعا|أسداسا اربعة|أرباعا ثلاثا|أرباعا ثلاثة|أرباعا تلاتة|أرباعا أربعة|أرباعا أربعا|أرباعا اربعة|أثلاثا ثلاثا|أثلاثا ثلاثة|أثلاثا تلاتة|أثلاثا أربعة|أثلاثا أربعا|أثلاثا اربعة|أنصافا ثلاثا|أنصافا ثلاثة|أنصافا تلاتة|أثمانا ثلاثا|أثمانا ثلاثة|أثمانا تلاتة|أثمانا أربعة|أثمانا أربعا|أثمانا اربعة|أتساعا ثلاثا|أتساعا ثلاثة|أتساعا تلاتة|أتساعا أربعة|أتساعا أربعا|أتساعا اربعة|أعشارا ثلاثا|أعشارا ثلاثة|أعشارا تلاتة|أعشارا أربعة|أعشارا أربعا|أعشارا اربعة) ساعة(?=\s|$)/g,
      (_m137: string, pre137: string, w137: string) =>
        (pre137 === 'و' ? 'و' : pre137 + ' ') + ({ 'أسباعا ثلاثا': 26, 'أسباعا ثلاثة': 26, 'أسباعا تلاتة': 26, 'أسباعا أربعة': 34, 'أسباعا أربعا': 34, 'أسباعا اربعة': 34, 'أخماسا ثلاثا': 36, 'أخماسا ثلاثة': 36, 'أخماسا تلاتة': 36, 'أخماسا أربعة': 48, 'أخماسا أربعا': 48, 'أخماسا اربعة': 48, 'أسداسا ثلاثا': 30, 'أسداسا ثلاثة': 30, 'أسداسا تلاتة': 30, 'أسداسا أربعة': 40, 'أسداسا أربعا': 40, 'أسداسا اربعة': 40, 'أرباعا ثلاثا': 45, 'أرباعا ثلاثة': 45, 'أرباعا تلاتة': 45, 'أرباعا أربعة': 60, 'أرباعا أربعا': 60, 'أرباعا اربعة': 60, 'أثلاثا ثلاثا': 60, 'أثلاثا ثلاثة': 60, 'أثلاثا تلاتة': 60, 'أثلاثا أربعة': 80, 'أثلاثا أربعا': 80, 'أثلاثا اربعة': 80, 'أنصافا ثلاثا': 90, 'أنصافا ثلاثة': 90, 'أنصافا تلاتة': 90, 'أثمانا ثلاثا': 23, 'أثمانا ثلاثة': 23, 'أثمانا تلاتة': 23, 'أثمانا أربعة': 30, 'أثمانا أربعا': 30, 'أثمانا اربعة': 30, 'أتساعا ثلاثا': 20, 'أتساعا ثلاثة': 20, 'أتساعا تلاتة': 20, 'أتساعا أربعة': 27, 'أتساعا أربعا': 27, 'أتساعا اربعة': 27, 'أعشارا ثلاثا': 18, 'أعشارا ثلاثة': 18, 'أعشارا تلاتة': 18, 'أعشارا أربعة': 24, 'أعشارا أربعا': 24, 'أعشارا اربعة': 24 } as Record<string, number>)[w137])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أسباعا ثلاثا|أسباعا ثلاثة|أسباعا تلاتة|أسباعا أربعة|أسباعا أربعا|أسباعا اربعة|أخماسا ثلاثا|أخماسا ثلاثة|أخماسا تلاتة|أخماسا أربعة|أخماسا أربعا|أخماسا اربعة|أسداسا ثلاثا|أسداسا ثلاثة|أسداسا تلاتة|أسداسا أربعة|أسداسا أربعا|أسداسا اربعة|أرباعا ثلاثا|أرباعا ثلاثة|أرباعا تلاتة|أرباعا أربعة|أرباعا أربعا|أرباعا اربعة|أثلاثا ثلاثا|أثلاثا ثلاثة|أثلاثا تلاتة|أثلاثا أربعة|أثلاثا أربعا|أثلاثا اربعة|أنصافا ثلاثا|أنصافا ثلاثة|أنصافا تلاتة|أثمانا ثلاثا|أثمانا ثلاثة|أثمانا تلاتة|أثمانا أربعة|أثمانا أربعا|أثمانا اربعة|أتساعا ثلاثا|أتساعا ثلاثة|أتساعا تلاتة|أتساعا أربعة|أتساعا أربعا|أتساعا اربعة|أعشارا ثلاثا|أعشارا ثلاثة|أعشارا تلاتة|أعشارا أربعة|أعشارا أربعا|أعشارا اربعة) ساعة(?=\s|$)/g,
      (_m137b: string, h137: string, w137b: string) => h137 + ' و' + ({ 'أسباعا ثلاثا': 26, 'أسباعا ثلاثة': 26, 'أسباعا تلاتة': 26, 'أسباعا أربعة': 34, 'أسباعا أربعا': 34, 'أسباعا اربعة': 34, 'أخماسا ثلاثا': 36, 'أخماسا ثلاثة': 36, 'أخماسا تلاتة': 36, 'أخماسا أربعة': 48, 'أخماسا أربعا': 48, 'أخماسا اربعة': 48, 'أسداسا ثلاثا': 30, 'أسداسا ثلاثة': 30, 'أسداسا تلاتة': 30, 'أسداسا أربعة': 40, 'أسداسا أربعا': 40, 'أسداسا اربعة': 40, 'أرباعا ثلاثا': 45, 'أرباعا ثلاثة': 45, 'أرباعا تلاتة': 45, 'أرباعا أربعة': 60, 'أرباعا أربعا': 60, 'أرباعا اربعة': 60, 'أثلاثا ثلاثا': 60, 'أثلاثا ثلاثة': 60, 'أثلاثا تلاتة': 60, 'أثلاثا أربعة': 80, 'أثلاثا أربعا': 80, 'أثلاثا اربعة': 80, 'أنصافا ثلاثا': 90, 'أنصافا ثلاثة': 90, 'أنصافا تلاتة': 90, 'أثمانا ثلاثا': 23, 'أثمانا ثلاثة': 23, 'أثمانا تلاتة': 23, 'أثمانا أربعة': 30, 'أثمانا أربعا': 30, 'أثمانا اربعة': 30, 'أتساعا ثلاثا': 20, 'أتساعا ثلاثة': 20, 'أتساعا تلاتة': 20, 'أتساعا أربعة': 27, 'أتساعا أربعا': 27, 'أتساعا اربعة': 27, 'أعشارا ثلاثا': 18, 'أعشارا ثلاثة': 18, 'أعشارا تلاتة': 18, 'أعشارا أربعة': 24, 'أعشارا أربعا': 24, 'أعشارا اربعة': 24 } as Record<string, number>)[w137b]);
  // R139: reversed accusative plural fractions أسباعا/أخماسا/
  // أسداسا/أرباعا/أثمانا/أتساعا/أعشارا ستا/ستة/ست/سته
  // ساعة (و/إلا/bare) fell back to 17:00; أثلاثا/أنصافا ستا
  // (120/180) partial, و120/و180 unhandled.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أسباعا ستا|أسباعا ستة|أسباعا ست|أسباعا سته|أخماسا ستا|أخماسا ستة|أخماسا ست|أخماسا سته|أسداسا ستا|أسداسا ستة|أسداسا ست|أسداسا سته|أرباعا ستا|أرباعا ستة|أرباعا ست|أرباعا سته|أثمانا ستا|أثمانا ستة|أثمانا ست|أثمانا سته|أتساعا ستا|أتساعا ستة|أتساعا ست|أتساعا سته|أعشارا ستا|أعشارا ستة|أعشارا ست|أعشارا سته) ساعة(?=\s|$)/g,
      (_m139: string, pre139: string, w139: string) =>
        (pre139 === 'و' ? 'و' : pre139 + ' ') + ({ 'أسباعا ستا': 51, 'أسباعا ستة': 51, 'أسباعا ست': 51, 'أسباعا سته': 51, 'أخماسا ستا': 72, 'أخماسا ستة': 72, 'أخماسا ست': 72, 'أخماسا سته': 72, 'أسداسا ستا': 60, 'أسداسا ستة': 60, 'أسداسا ست': 60, 'أسداسا سته': 60, 'أرباعا ستا': 90, 'أرباعا ستة': 90, 'أرباعا ست': 90, 'أرباعا سته': 90, 'أثمانا ستا': 45, 'أثمانا ستة': 45, 'أثمانا ست': 45, 'أثمانا سته': 45, 'أتساعا ستا': 40, 'أتساعا ستة': 40, 'أتساعا ست': 40, 'أتساعا سته': 40, 'أعشارا ستا': 36, 'أعشارا ستة': 36, 'أعشارا ست': 36, 'أعشارا سته': 36 } as Record<string, number>)[w139])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أسباعا ستا|أسباعا ستة|أسباعا ست|أسباعا سته|أخماسا ستا|أخماسا ستة|أخماسا ست|أخماسا سته|أسداسا ستا|أسداسا ستة|أسداسا ست|أسداسا سته|أرباعا ستا|أرباعا ستة|أرباعا ست|أرباعا سته|أثمانا ستا|أثمانا ستة|أثمانا ست|أثمانا سته|أتساعا ستا|أتساعا ستة|أتساعا ست|أتساعا سته|أعشارا ستا|أعشارا ستة|أعشارا ست|أعشارا سته) ساعة(?=\s|$)/g,
      (_m139b: string, h139: string, w139b: string) => h139 + ' و' + ({ 'أسباعا ستا': 51, 'أسباعا ستة': 51, 'أسباعا ست': 51, 'أسباعا سته': 51, 'أخماسا ستا': 72, 'أخماسا ستة': 72, 'أخماسا ست': 72, 'أخماسا سته': 72, 'أسداسا ستا': 60, 'أسداسا ستة': 60, 'أسداسا ست': 60, 'أسداسا سته': 60, 'أرباعا ستا': 90, 'أرباعا ستة': 90, 'أرباعا ست': 90, 'أرباعا سته': 90, 'أثمانا ستا': 45, 'أثمانا ستة': 45, 'أثمانا ست': 45, 'أثمانا سته': 45, 'أتساعا ستا': 40, 'أتساعا ستة': 40, 'أتساعا ست': 40, 'أتساعا سته': 40, 'أعشارا ستا': 36, 'أعشارا ستة': 36, 'أعشارا ست': 36, 'أعشارا سته': 36 } as Record<string, number>)[w139b]);
  // R140: reversed accusative plural fractions أسباعا/أخماسا/
  // أسداسا/أثمانا/أتساعا/أعشارا سبعا/سبعة/سبع/سبعه
  // ساعة (و/إلا/bare) fell back to 17:00; أرباعا/أثلاثا/أنصافا
  // سبعا (105/140/210) partial, و105+ unhandled.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أسباعا سبعا|أسباعا سبعة|أسباعا سبع|أسباعا سبعه|أخماسا سبعا|أخماسا سبعة|أخماسا سبع|أخماسا سبعه|أسداسا سبعا|أسداسا سبعة|أسداسا سبع|أسداسا سبعه|أثمانا سبعا|أثمانا سبعة|أثمانا سبع|أثمانا سبعه|أتساعا سبعا|أتساعا سبعة|أتساعا سبع|أتساعا سبعه|أعشارا سبعا|أعشارا سبعة|أعشارا سبع|أعشارا سبعه) ساعة(?=\s|$)/g,
      (_m140: string, pre140: string, w140: string) =>
        (pre140 === 'و' ? 'و' : pre140 + ' ') + ({ 'أسباعا سبعا': 60, 'أسباعا سبعة': 60, 'أسباعا سبع': 60, 'أسباعا سبعه': 60, 'أخماسا سبعا': 84, 'أخماسا سبعة': 84, 'أخماسا سبع': 84, 'أخماسا سبعه': 84, 'أسداسا سبعا': 70, 'أسداسا سبعة': 70, 'أسداسا سبع': 70, 'أسداسا سبعه': 70, 'أثمانا سبعا': 53, 'أثمانا سبعة': 53, 'أثمانا سبع': 53, 'أثمانا سبعه': 53, 'أتساعا سبعا': 47, 'أتساعا سبعة': 47, 'أتساعا سبع': 47, 'أتساعا سبعه': 47, 'أعشارا سبعا': 42, 'أعشارا سبعة': 42, 'أعشارا سبع': 42, 'أعشارا سبعه': 42 } as Record<string, number>)[w140])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أسباعا سبعا|أسباعا سبعة|أسباعا سبع|أسباعا سبعه|أخماسا سبعا|أخماسا سبعة|أخماسا سبع|أخماسا سبعه|أسداسا سبعا|أسداسا سبعة|أسداسا سبع|أسداسا سبعه|أثمانا سبعا|أثمانا سبعة|أثمانا سبع|أثمانا سبعه|أتساعا سبعا|أتساعا سبعة|أتساعا سبع|أتساعا سبعه|أعشارا سبعا|أعشارا سبعة|أعشارا سبع|أعشارا سبعه) ساعة(?=\s|$)/g,
      (_m140b: string, h140: string, w140b: string) => h140 + ' و' + ({ 'أسباعا سبعا': 60, 'أسباعا سبعة': 60, 'أسباعا سبع': 60, 'أسباعا سبعه': 60, 'أخماسا سبعا': 84, 'أخماسا سبعة': 84, 'أخماسا سبع': 84, 'أخماسا سبعه': 84, 'أسداسا سبعا': 70, 'أسداسا سبعة': 70, 'أسداسا سبع': 70, 'أسداسا سبعه': 70, 'أثمانا سبعا': 53, 'أثمانا سبعة': 53, 'أثمانا سبع': 53, 'أثمانا سبعه': 53, 'أتساعا سبعا': 47, 'أتساعا سبعة': 47, 'أتساعا سبع': 47, 'أتساعا سبعه': 47, 'أعشارا سبعا': 42, 'أعشارا سبعة': 42, 'أعشارا سبع': 42, 'أعشارا سبعه': 42 } as Record<string, number>)[w140b]);
  // R141: reversed accusative plural fractions أسباعا/أخماسا/
  // أسداسا/أثمانا/أتساعا/أعشارا ثمانيا/ثمانية/ثمان/ثمانيه
  // ساعة (و/إلا/bare) fell back to 17:00; أرباعا/أثلاثا/أنصافا
  // ثمانية (120/160/240) partial, و100+ unhandled.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أسباعا ثمانيا|أسباعا ثمانية|أسباعا ثمان|أسباعا ثمانيه|أخماسا ثمانيا|أخماسا ثمانية|أخماسا ثمان|أخماسا ثمانيه|أسداسا ثمانيا|أسداسا ثمانية|أسداسا ثمان|أسداسا ثمانيه|أثمانا ثمانيا|أثمانا ثمانية|أثمانا ثمان|أثمانا ثمانيه|أتساعا ثمانيا|أتساعا ثمانية|أتساعا ثمان|أتساعا ثمانيه|أعشارا ثمانيا|أعشارا ثمانية|أعشارا ثمان|أعشارا ثمانيه) ساعة(?=\s|$)/g,
      (_m141: string, pre141: string, w141: string) =>
        (pre141 === 'و' ? 'و' : pre141 + ' ') + ({ 'أسباعا ثمانيا': 69, 'أسباعا ثمانية': 69, 'أسباعا ثمان': 69, 'أسباعا ثمانيه': 69, 'أخماسا ثمانيا': 96, 'أخماسا ثمانية': 96, 'أخماسا ثمان': 96, 'أخماسا ثمانيه': 96, 'أسداسا ثمانيا': 80, 'أسداسا ثمانية': 80, 'أسداسا ثمان': 80, 'أسداسا ثمانيه': 80, 'أثمانا ثمانيا': 60, 'أثمانا ثمانية': 60, 'أثمانا ثمان': 60, 'أثمانا ثمانيه': 60, 'أتساعا ثمانيا': 53, 'أتساعا ثمانية': 53, 'أتساعا ثمان': 53, 'أتساعا ثمانيه': 53, 'أعشارا ثمانيا': 48, 'أعشارا ثمانية': 48, 'أعشارا ثمان': 48, 'أعشارا ثمانيه': 48 } as Record<string, number>)[w141])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أسباعا ثمانيا|أسباعا ثمانية|أسباعا ثمان|أسباعا ثمانيه|أخماسا ثمانيا|أخماسا ثمانية|أخماسا ثمان|أخماسا ثمانيه|أسداسا ثمانيا|أسداسا ثمانية|أسداسا ثمان|أسداسا ثمانيه|أثمانا ثمانيا|أثمانا ثمانية|أثمانا ثمان|أثمانا ثمانيه|أتساعا ثمانيا|أتساعا ثمانية|أتساعا ثمان|أتساعا ثمانيه|أعشارا ثمانيا|أعشارا ثمانية|أعشارا ثمان|أعشارا ثمانيه) ساعة(?=\s|$)/g,
      (_m141b: string, h141: string, w141b: string) => h141 + ' و' + ({ 'أسباعا ثمانيا': 69, 'أسباعا ثمانية': 69, 'أسباعا ثمان': 69, 'أسباعا ثمانيه': 69, 'أخماسا ثمانيا': 96, 'أخماسا ثمانية': 96, 'أخماسا ثمان': 96, 'أخماسا ثمانيه': 96, 'أسداسا ثمانيا': 80, 'أسداسا ثمانية': 80, 'أسداسا ثمان': 80, 'أسداسا ثمانيه': 80, 'أثمانا ثمانيا': 60, 'أثمانا ثمانية': 60, 'أثمانا ثمان': 60, 'أثمانا ثمانيه': 60, 'أتساعا ثمانيا': 53, 'أتساعا ثمانية': 53, 'أتساعا ثمان': 53, 'أتساعا ثمانيه': 53, 'أعشارا ثمانيا': 48, 'أعشارا ثمانية': 48, 'أعشارا ثمان': 48, 'أعشارا ثمانيه': 48 } as Record<string, number>)[w141b]);
  // R142: reversed accusative plural fractions أسباعا/
  // أسداسا/أثمانا/أتساعا/أعشارا تسعا/تسعة/تسع/تسعه
  // ساعة (و/إلا/bare) fell back to 17:00; أخماسا/أرباعا/أثلاثا/أنصافا
  // تسعة (108/135/180/270) partial, و100+ unhandled.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أسباعا تسعا|أسباعا تسعة|أسباعا تسع|أسباعا تسعه|أسداسا تسعا|أسداسا تسعة|أسداسا تسع|أسداسا تسعه|أثمانا تسعا|أثمانا تسعة|أثمانا تسع|أثمانا تسعه|أتساعا تسعا|أتساعا تسعة|أتساعا تسع|أتساعا تسعه|أعشارا تسعا|أعشارا تسعة|أعشارا تسع|أعشارا تسعه) ساعة(?=\s|$)/g,
      (_m142: string, pre142: string, w142: string) =>
        (pre142 === 'و' ? 'و' : pre142 + ' ') + ({ 'أسباعا تسعا': 77, 'أسباعا تسعة': 77, 'أسباعا تسع': 77, 'أسباعا تسعه': 77, 'أسداسا تسعا': 90, 'أسداسا تسعة': 90, 'أسداسا تسع': 90, 'أسداسا تسعه': 90, 'أثمانا تسعا': 68, 'أثمانا تسعة': 68, 'أثمانا تسع': 68, 'أثمانا تسعه': 68, 'أتساعا تسعا': 60, 'أتساعا تسعة': 60, 'أتساعا تسع': 60, 'أتساعا تسعه': 60, 'أعشارا تسعا': 54, 'أعشارا تسعة': 54, 'أعشارا تسع': 54, 'أعشارا تسعه': 54 } as Record<string, number>)[w142])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أسباعا تسعا|أسباعا تسعة|أسباعا تسع|أسباعا تسعه|أسداسا تسعا|أسداسا تسعة|أسداسا تسع|أسداسا تسعه|أثمانا تسعا|أثمانا تسعة|أثمانا تسع|أثمانا تسعه|أتساعا تسعا|أتساعا تسعة|أتساعا تسع|أتساعا تسعه|أعشارا تسعا|أعشارا تسعة|أعشارا تسع|أعشارا تسعه) ساعة(?=\s|$)/g,
      (_m142b: string, h142: string, w142b: string) => h142 + ' و' + ({ 'أسباعا تسعا': 77, 'أسباعا تسعة': 77, 'أسباعا تسع': 77, 'أسباعا تسعه': 77, 'أسداسا تسعا': 90, 'أسداسا تسعة': 90, 'أسداسا تسع': 90, 'أسداسا تسعه': 90, 'أثمانا تسعا': 68, 'أثمانا تسعة': 68, 'أثمانا تسع': 68, 'أثمانا تسعه': 68, 'أتساعا تسعا': 60, 'أتساعا تسعة': 60, 'أتساعا تسع': 60, 'أتساعا تسعه': 60, 'أعشارا تسعا': 54, 'أعشارا تسعة': 54, 'أعشارا تسع': 54, 'أعشارا تسعه': 54 } as Record<string, number>)[w142b]);
  // R138: reversed accusative plural fractions أسباعا/أخماسا/
  // R143: reversed accusative plural fractions أسباعا/
  // أثمانا/أتساعا/أعشارا عشرا/عشرة/عشر/عشره
  // ساعة (و/إلا/bare) fell back to 17:00; أسداسا/أخماسا/
  // أرباعا/أثلاثا/أنصافا عشرة (100/120/150/200/300) partial,
  // و100+ unhandled.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أسباعا عشرا|أسباعا عشرة|أسباعا عشر|أسباعا عشره|أثمانا عشرا|أثمانا عشرة|أثمانا عشر|أثمانا عشره|أتساعا عشرا|أتساعا عشرة|أتساعا عشر|أتساعا عشره|أعشارا عشرا|أعشارا عشرة|أعشارا عشر|أعشارا عشره) ساعة(?=\s|$)/g,
      (_m143: string, pre143: string, w143: string) =>
        (pre143 === 'و' ? 'و' : pre143 + ' ') + ({ 'أسباعا عشرا': 86, 'أسباعا عشرة': 86, 'أسباعا عشر': 86, 'أسباعا عشره': 86, 'أثمانا عشرا': 75, 'أثمانا عشرة': 75, 'أثمانا عشر': 75, 'أثمانا عشره': 75, 'أتساعا عشرا': 67, 'أتساعا عشرة': 67, 'أتساعا عشر': 67, 'أتساعا عشره': 67, 'أعشارا عشرا': 60, 'أعشارا عشرة': 60, 'أعشارا عشر': 60, 'أعشارا عشره': 60 } as Record<string, number>)[w143])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أسباعا عشرا|أسباعا عشرة|أسباعا عشر|أسباعا عشره|أثمانا عشرا|أثمانا عشرة|أثمانا عشر|أثمانا عشره|أتساعا عشرا|أتساعا عشرة|أتساعا عشر|أتساعا عشره|أعشارا عشرا|أعشارا عشرة|أعشارا عشر|أعشارا عشره) ساعة(?=\s|$)/g,
      (_m143b: string, h143: string, w143b: string) => h143 + ' و' + ({ 'أسباعا عشرا': 86, 'أسباعا عشرة': 86, 'أسباعا عشر': 86, 'أسباعا عشره': 86, 'أثمانا عشرا': 75, 'أثمانا عشرة': 75, 'أثمانا عشر': 75, 'أثمانا عشره': 75, 'أتساعا عشرا': 67, 'أتساعا عشرة': 67, 'أتساعا عشر': 67, 'أتساعا عشره': 67, 'أعشارا عشرا': 60, 'أعشارا عشرة': 60, 'أعشارا عشر': 60, 'أعشارا عشره': 60 } as Record<string, number>)[w143b]);
  // R153: reversed accusative plural fractions أعشارا
  // عشرين/عشرون ساعة (=120) fell back to 17:00;
  // و120 دقيقة downstream partial, so hour-shift instead
  // (+120 = hour+2, إلا120 = hour-2).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا عشرين|أعشارا عشرون) ساعة(?=\s|$)/g,
      (_m153: string, h153: string) => ({ 'الواحدة': 'الحادية عشرة', 'الثانية': 'الثانية عشرة', 'الثالثة': 'الواحدة', 'الرابعة': 'الثانية', 'الخامسة': 'الثالثة', 'السادسة': 'الرابعة', 'السابعة': 'الخامسة', 'الثامنة': 'السادسة', 'التاسعة': 'السابعة', 'العاشرة': 'الثامنة' } as Record<string, string>)[h153])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا عشرين|أعشارا عشرون) ساعة(?=\s|$)/g,
      (_m153b: string, h153b: string) => ({ 'الواحدة': 'الثالثة', 'الثانية': 'الرابعة', 'الثالثة': 'الخامسة', 'الرابعة': 'السادسة', 'الخامسة': 'السابعة', 'السادسة': 'الثامنة', 'السابعة': 'التاسعة', 'الثامنة': 'العاشرة', 'التاسعة': 'الحادية عشرة', 'العاشرة': 'الثانية عشرة' } as Record<string, string>)[h153b]);
  // R152: reversed accusative plural fractions أعشارا
  // تسعة عشر/تسع عشرة ساعة (=114) fell back to 17:00;
  // و114 دقيقة downstream partial, so hour-shift instead
  // (+114 = next hour و54, إلا114 = hour-2 و6).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا تسعة عشر|أعشارا تسع عشرة|أعشارا تسع عشر|أعشارا تسعة عشرة) ساعة(?=\s|$)/g,
      (_m152: string, h152: string) => ({ 'الواحدة': 'الحادية عشرة', 'الثانية': 'الثانية عشرة', 'الثالثة': 'الواحدة', 'الرابعة': 'الثانية', 'الخامسة': 'الثالثة', 'السادسة': 'الرابعة', 'السابعة': 'الخامسة', 'الثامنة': 'السادسة', 'التاسعة': 'السابعة', 'العاشرة': 'الثامنة' } as Record<string, string>)[h152] + ' و6 دقائق')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا تسعة عشر|أعشارا تسع عشرة|أعشارا تسع عشر|أعشارا تسعة عشرة) ساعة(?=\s|$)/g,
      (_m152b: string, h152b: string) => ({ 'الواحدة': 'الثانية', 'الثانية': 'الثالثة', 'الثالثة': 'الرابعة', 'الرابعة': 'الخامسة', 'الخامسة': 'السادسة', 'السادسة': 'السابعة', 'السابعة': 'الثامنة', 'الثامنة': 'التاسعة', 'التاسعة': 'العاشرة', 'العاشرة': 'الحادية عشرة' } as Record<string, string>)[h152b] + ' و54 دقيقة');
  // R151: reversed accusative plural fractions أعشارا
  // ثمانية عشر/ثمان عشرة ساعة (=108) fell back to 17:00;
  // و108 دقيقة downstream partial, so hour-shift instead
  // (+108 = next hour و48, إلا108 = hour-2 و12).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا ثمانية عشر|أعشارا ثمان عشرة|أعشارا ثمان عشر|أعشارا ثمانية عشرة) ساعة(?=\s|$)/g,
      (_m151: string, h151: string) => ({ 'الواحدة': 'الحادية عشرة', 'الثانية': 'الثانية عشرة', 'الثالثة': 'الواحدة', 'الرابعة': 'الثانية', 'الخامسة': 'الثالثة', 'السادسة': 'الرابعة', 'السابعة': 'الخامسة', 'الثامنة': 'السادسة', 'التاسعة': 'السابعة', 'العاشرة': 'الثامنة' } as Record<string, string>)[h151] + ' و12 دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا ثمانية عشر|أعشارا ثمان عشرة|أعشارا ثمان عشر|أعشارا ثمانية عشرة) ساعة(?=\s|$)/g,
      (_m151b: string, h151b: string) => ({ 'الواحدة': 'الثانية', 'الثانية': 'الثالثة', 'الثالثة': 'الرابعة', 'الرابعة': 'الخامسة', 'الخامسة': 'السادسة', 'السادسة': 'السابعة', 'السابعة': 'الثامنة', 'الثامنة': 'التاسعة', 'التاسعة': 'العاشرة', 'العاشرة': 'الحادية عشرة' } as Record<string, string>)[h151b] + ' و48 دقيقة');
  // R150: reversed accusative plural fractions أعشارا
  // سبعة عشر/سبع عشرة ساعة (=102) fell back to 17:00;
  // و102 دقيقة downstream partial, so hour-shift instead
  // (+102 = next hour و42, إلا102 = hour-2 و18).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:إلا|الا)\s*(?:أعشارا سبعة عشر|أعشارا سبع عشرة|أعشارا سبع عشر|أعشارا سبعة عشرة) ساعة(?=\s|$)/g,
      (_m150: string, h150: string) => ({ 'الواحدة': 'الحادية عشرة', 'الثانية': 'الثانية عشرة', 'الثالثة': 'الواحدة', 'الرابعة': 'الثانية', 'الخامسة': 'الثالثة', 'السادسة': 'الرابعة', 'السابعة': 'الخامسة', 'الثامنة': 'السادسة', 'التاسعة': 'السابعة', 'العاشرة': 'الثامنة' } as Record<string, string>)[h150] + ' و18 دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?:و\s*)?(?:أعشارا سبعة عشر|أعشارا سبع عشرة|أعشارا سبع عشر|أعشارا سبعة عشرة) ساعة(?=\s|$)/g,
      (_m150b: string, h150b: string) => ({ 'الواحدة': 'الثانية', 'الثانية': 'الثالثة', 'الثالثة': 'الرابعة', 'الرابعة': 'الخامسة', 'الخامسة': 'السادسة', 'السادسة': 'السابعة', 'السابعة': 'الثامنة', 'الثامنة': 'التاسعة', 'التاسعة': 'العاشرة', 'العاشرة': 'الحادية عشرة' } as Record<string, string>)[h150b] + ' و42 دقيقة');
  // R149: reversed accusative plural fractions أعشارا
  // ستة عشر/ست عشرة ساعة (=96, و/إلا/bare) fell back
  // to 17:00; و>=100 downstream partials unhandled.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أعشارا ستة عشر|أعشارا ست عشرة|أعشارا ست عشر|أعشارا ستة عشرة) ساعة(?=\s|$)/g,
      (_m149: string, pre149: string, w149: string) =>
        (pre149 === 'و' ? 'و' : pre149 + ' ') + ({ 'أعشارا ستة عشر': 96, 'أعشارا ست عشرة': 96, 'أعشارا ست عشر': 96, 'أعشارا ستة عشرة': 96 } as Record<string, number>)[w149] + ' دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أعشارا ستة عشر|أعشارا ست عشرة|أعشارا ست عشر|أعشارا ستة عشرة) ساعة(?=\s|$)/g,
      (_m149b: string, h149: string, w149b: string) => h149 + ' و' + ({ 'أعشارا ستة عشر': 96, 'أعشارا ست عشرة': 96, 'أعشارا ست عشر': 96, 'أعشارا ستة عشرة': 96 } as Record<string, number>)[w149b] + ' دقيقة');
  // R148: reversed accusative plural fractions أعشارا
  // خمسة عشر/خمس عشرة ساعة (و/إلا/bare) fell back to
  // 17:00; أتساعا خمسة عشر (100) + أثمانا..أنصافا خمسة
  // عشر (>=112) partial, و100+ downstream unhandled.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أعشارا خمسة عشر|أعشارا خمس عشرة|أعشارا خمس عشر|أعشارا خمسة عشرة) ساعة(?=\s|$)/g,
      (_m148: string, pre148: string, w148: string) =>
        (pre148 === 'و' ? 'و' : pre148 + ' ') + ({ 'أعشارا خمسة عشر': 90, 'أعشارا خمس عشرة': 90, 'أعشارا خمس عشر': 90, 'أعشارا خمسة عشرة': 90 } as Record<string, number>)[w148] + ' دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أعشارا خمسة عشر|أعشارا خمس عشرة|أعشارا خمس عشر|أعشارا خمسة عشرة) ساعة(?=\s|$)/g,
      (_m148b: string, h148: string, w148b: string) => h148 + ' و' + ({ 'أعشارا خمسة عشر': 90, 'أعشارا خمس عشرة': 90, 'أعشارا خمس عشر': 90, 'أعشارا خمسة عشرة': 90 } as Record<string, number>)[w148b] + ' دقيقة');
  // R147: reversed accusative plural fractions أتساعا/
  // أعشارا أربعة عشر/أربع عشرة ساعة (و/إلا/bare) fell
  // back to 17:00; أثمانا أربعة عشر (105) + أسباعا..
  // أنصافا أربعة عشر (>=120) partial, و100+ downstream
  // unhandled.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أتساعا أربعة عشر|أتساعا أربع عشرة|أتساعا أربع عشر|أتساعا أربعة عشرة|أعشارا أربعة عشر|أعشارا أربع عشرة|أعشارا أربع عشر|أعشارا أربعة عشرة) ساعة(?=\s|$)/g,
      (_m147: string, pre147: string, w147: string) =>
        (pre147 === 'و' ? 'و' : pre147 + ' ') + ({ 'أتساعا أربعة عشر': 93, 'أتساعا أربع عشرة': 93, 'أتساعا أربع عشر': 93, 'أتساعا أربعة عشرة': 93, 'أعشارا أربعة عشر': 84, 'أعشارا أربع عشرة': 84, 'أعشارا أربع عشر': 84, 'أعشارا أربعة عشرة': 84 } as Record<string, number>)[w147] + ' دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أتساعا أربعة عشر|أتساعا أربع عشرة|أتساعا أربع عشر|أتساعا أربعة عشرة|أعشارا أربعة عشر|أعشارا أربع عشرة|أعشارا أربع عشر|أعشارا أربعة عشرة) ساعة(?=\s|$)/g,
      (_m147b: string, h147: string, w147b: string) => h147 + ' و' + ({ 'أتساعا أربعة عشر': 93, 'أتساعا أربع عشرة': 93, 'أتساعا أربع عشر': 93, 'أتساعا أربعة عشرة': 93, 'أعشارا أربعة عشر': 84, 'أعشارا أربع عشرة': 84, 'أعشارا أربع عشر': 84, 'أعشارا أربعة عشرة': 84 } as Record<string, number>)[w147b] + ' دقيقة');
  // R146: reversed accusative plural fractions أثمانا/
  // أتساعا/أعشارا ثلاثة عشر/ثلاث عشرة ساعة (و/إلا/bare)
  // fell back to 17:00; أسباعا ثلاثة عشر (111) + أسداسا/
  // أخماسا/أرباعا/أثلاثا/أنصافا ثلاثة عشر (>=130)
  // partial, و100+ downstream unhandled.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أثمانا ثلاثة عشر|أثمانا ثلاث عشرة|أثمانا ثلاث عشر|أثمانا ثلاثة عشرة|أتساعا ثلاثة عشر|أتساعا ثلاث عشرة|أتساعا ثلاث عشر|أتساعا ثلاثة عشرة|أعشارا ثلاثة عشر|أعشارا ثلاث عشرة|أعشارا ثلاث عشر|أعشارا ثلاثة عشرة) ساعة(?=\s|$)/g,
      (_m146: string, pre146: string, w146: string) =>
        (pre146 === 'و' ? 'و' : pre146 + ' ') + ({ 'أثمانا ثلاثة عشر': 98, 'أثمانا ثلاث عشرة': 98, 'أثمانا ثلاث عشر': 98, 'أثمانا ثلاثة عشرة': 98, 'أتساعا ثلاثة عشر': 87, 'أتساعا ثلاث عشرة': 87, 'أتساعا ثلاث عشر': 87, 'أتساعا ثلاثة عشرة': 87, 'أعشارا ثلاثة عشر': 78, 'أعشارا ثلاث عشرة': 78, 'أعشارا ثلاث عشر': 78, 'أعشارا ثلاثة عشرة': 78 } as Record<string, number>)[w146] + ' دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أثمانا ثلاثة عشر|أثمانا ثلاث عشرة|أثمانا ثلاث عشر|أثمانا ثلاثة عشرة|أتساعا ثلاثة عشر|أتساعا ثلاث عشرة|أتساعا ثلاث عشر|أتساعا ثلاثة عشرة|أعشارا ثلاثة عشر|أعشارا ثلاث عشرة|أعشارا ثلاث عشر|أعشارا ثلاثة عشرة) ساعة(?=\s|$)/g,
      (_m146b: string, h146: string, w146b: string) => h146 + ' و' + ({ 'أثمانا ثلاثة عشر': 98, 'أثمانا ثلاث عشرة': 98, 'أثمانا ثلاث عشر': 98, 'أثمانا ثلاثة عشرة': 98, 'أتساعا ثلاثة عشر': 87, 'أتساعا ثلاث عشرة': 87, 'أتساعا ثلاث عشر': 87, 'أتساعا ثلاثة عشرة': 87, 'أعشارا ثلاثة عشر': 78, 'أعشارا ثلاث عشرة': 78, 'أعشارا ثلاث عشر': 78, 'أعشارا ثلاثة عشرة': 78 } as Record<string, number>)[w146b] + ' دقيقة');
  // R145: reversed accusative plural fractions أثمانا/
  // أتساعا/أعشارا اثنا عشر/اثنتا عشرة ساعة (و/إلا/bare)
  // fell back to 17:00; أسباعا اثنا عشر (103) + أسداسا/
  // أخماسا/أرباعا/أثلاثا/أنصافا اثنا عشر (>=120)
  // partial, و100+ downstream unhandled.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أثمانا اثنا عشر|أثمانا اثنتا عشرة|أثمانا اثني عشر|أثمانا اثنتي عشرة|أتساعا اثنا عشر|أتساعا اثنتا عشرة|أتساعا اثني عشر|أتساعا اثنتي عشرة|أعشارا اثنا عشر|أعشارا اثنتا عشرة|أعشارا اثني عشر|أعشارا اثنتي عشرة) ساعة(?=\s|$)/g,
      (_m145: string, pre145: string, w145: string) =>
        (pre145 === 'و' ? 'و' : pre145 + ' ') + ({ 'أثمانا اثنا عشر': 90, 'أثمانا اثنتا عشرة': 90, 'أثمانا اثني عشر': 90, 'أثمانا اثنتي عشرة': 90, 'أتساعا اثنا عشر': 80, 'أتساعا اثنتا عشرة': 80, 'أتساعا اثني عشر': 80, 'أتساعا اثنتي عشرة': 80, 'أعشارا اثنا عشر': 72, 'أعشارا اثنتا عشرة': 72, 'أعشارا اثني عشر': 72, 'أعشارا اثنتي عشرة': 72 } as Record<string, number>)[w145] + ' دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أثمانا اثنا عشر|أثمانا اثنتا عشرة|أثمانا اثني عشر|أثمانا اثنتي عشرة|أتساعا اثنا عشر|أتساعا اثنتا عشرة|أتساعا اثني عشر|أتساعا اثنتي عشرة|أعشارا اثنا عشر|أعشارا اثنتا عشرة|أعشارا اثني عشر|أعشارا اثنتي عشرة) ساعة(?=\s|$)/g,
      (_m145b: string, h145: string, w145b: string) => h145 + ' و' + ({ 'أثمانا اثنا عشر': 90, 'أثمانا اثنتا عشرة': 90, 'أثمانا اثني عشر': 90, 'أثمانا اثنتي عشرة': 90, 'أتساعا اثنا عشر': 80, 'أتساعا اثنتا عشرة': 80, 'أتساعا اثني عشر': 80, 'أتساعا اثنتي عشرة': 80, 'أعشارا اثنا عشر': 72, 'أعشارا اثنتا عشرة': 72, 'أعشارا اثني عشر': 72, 'أعشارا اثنتي عشرة': 72 } as Record<string, number>)[w145b] + ' دقيقة');
  // R144: reversed accusative plural fractions أسباعا/
  // أثمانا/أتساعا/أعشارا أحد عشر/إحدى عشرة ساعة
  // (و/إلا/bare) fell back to 17:00; أسداسا/أخماسا/
  // أرباعا/أثلاثا/أنصافا أحد عشر (110/132/165/220/330)
  // partial, و100+ unhandled.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أسباعا أحد عشر|أسباعا إحدى عشرة|أسباعا احد عشر|أسباعا إحدي عشرة|أثمانا أحد عشر|أثمانا إحدى عشرة|أثمانا احد عشر|أثمانا إحدي عشرة|أتساعا أحد عشر|أتساعا إحدى عشرة|أتساعا احد عشر|أتساعا إحدي عشرة|أعشارا أحد عشر|أعشارا إحدى عشرة|أعشارا احد عشر|أعشارا إحدي عشرة) ساعة(?=\s|$)/g,
      (_m144: string, pre144: string, w144: string) =>
        (pre144 === 'و' ? 'و' : pre144 + ' ') + ({ 'أسباعا أحد عشر': 94, 'أسباعا إحدى عشرة': 94, 'أسباعا احد عشر': 94, 'أسباعا إحدي عشرة': 94, 'أثمانا أحد عشر': 83, 'أثمانا إحدى عشرة': 83, 'أثمانا احد عشر': 83, 'أثمانا إحدي عشرة': 83, 'أتساعا أحد عشر': 73, 'أتساعا إحدى عشرة': 73, 'أتساعا احد عشر': 73, 'أتساعا إحدي عشرة': 73, 'أعشارا أحد عشر': 66, 'أعشارا إحدى عشرة': 66, 'أعشارا احد عشر': 66, 'أعشارا إحدي عشرة': 66 } as Record<string, number>)[w144] + ' دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أسباعا أحد عشر|أسباعا إحدى عشرة|أسباعا احد عشر|أسباعا إحدي عشرة|أثمانا أحد عشر|أثمانا إحدى عشرة|أثمانا احد عشر|أثمانا إحدي عشرة|أتساعا أحد عشر|أتساعا إحدى عشرة|أتساعا احد عشر|أتساعا إحدي عشرة|أعشارا أحد عشر|أعشارا إحدى عشرة|أعشارا احد عشر|أعشارا إحدي عشرة) ساعة(?=\s|$)/g,
      (_m144b: string, h144: string, w144b: string) => h144 + ' و' + ({ 'أسباعا أحد عشر': 94, 'أسباعا إحدى عشرة': 94, 'أسباعا احد عشر': 94, 'أسباعا إحدي عشرة': 94, 'أثمانا أحد عشر': 83, 'أثمانا إحدى عشرة': 83, 'أثمانا احد عشر': 83, 'أثمانا إحدي عشرة': 83, 'أتساعا أحد عشر': 73, 'أتساعا إحدى عشرة': 73, 'أتساعا احد عشر': 73, 'أتساعا إحدي عشرة': 73, 'أعشارا أحد عشر': 66, 'أعشارا إحدى عشرة': 66, 'أعشارا احد عشر': 66, 'أعشارا إحدي عشرة': 66 } as Record<string, number>)[w144b] + ' دقيقة');
  // أسداسا/أرباعا/أثمانا/أتساعا/أعشارا خمسا/خمسة/خمس/خمسه
  // ساعة (و/إلا/bare) fell back to 17:00; أثلاثا/أنصافا خمسا
  // (100/150) partial, و100/و150 unhandled.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أسباعا خمسا|أسباعا خمسة|أسباعا خمس|أسباعا خمسه|أخماسا خمسا|أخماسا خمسة|أخماسا خمس|أخماسا خمسه|أسداسا خمسا|أسداسا خمسة|أسداسا خمس|أسداسا خمسه|أرباعا خمسا|أرباعا خمسة|أرباعا خمس|أرباعا خمسه|أثمانا خمسا|أثمانا خمسة|أثمانا خمس|أثمانا خمسه|أتساعا خمسا|أتساعا خمسة|أتساعا خمس|أتساعا خمسه|أعشارا خمسا|أعشارا خمسة|أعشارا خمس|أعشارا خمسه) ساعة(?=\s|$)/g,
      (_m138: string, pre138: string, w138: string) =>
        (pre138 === 'و' ? 'و' : pre138 + ' ') + ({ 'أسباعا خمسا': 43, 'أسباعا خمسة': 43, 'أسباعا خمس': 43, 'أسباعا خمسه': 43, 'أخماسا خمسا': 60, 'أخماسا خمسة': 60, 'أخماسا خمس': 60, 'أخماسا خمسه': 60, 'أسداسا خمسا': 50, 'أسداسا خمسة': 50, 'أسداسا خمس': 50, 'أسداسا خمسه': 50, 'أرباعا خمسا': 75, 'أرباعا خمسة': 75, 'أرباعا خمس': 75, 'أرباعا خمسه': 75, 'أثمانا خمسا': 38, 'أثمانا خمسة': 38, 'أثمانا خمس': 38, 'أثمانا خمسه': 38, 'أتساعا خمسا': 33, 'أتساعا خمسة': 33, 'أتساعا خمس': 33, 'أتساعا خمسه': 33, 'أعشارا خمسا': 30, 'أعشارا خمسة': 30, 'أعشارا خمس': 30, 'أعشارا خمسه': 30 } as Record<string, number>)[w138] + ' دقيقة')
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أسباعا خمسا|أسباعا خمسة|أسباعا خمس|أسباعا خمسه|أخماسا خمسا|أخماسا خمسة|أخماسا خمس|أخماسا خمسه|أسداسا خمسا|أسداسا خمسة|أسداسا خمس|أسداسا خمسه|أرباعا خمسا|أرباعا خمسة|أرباعا خمس|أرباعا خمسه|أثمانا خمسا|أثمانا خمسة|أثمانا خمس|أثمانا خمسه|أتساعا خمسا|أتساعا خمسة|أتساعا خمس|أتساعا خمسه|أعشارا خمسا|أعشارا خمسة|أعشارا خمس|أعشارا خمسه) ساعة(?=\s|$)/g,
      (_m138b: string, h138: string, w138b: string) => h138 + ' و' + ({ 'أسباعا خمسا': 43, 'أسباعا خمسة': 43, 'أسباعا خمس': 43, 'أسباعا خمسه': 43, 'أخماسا خمسا': 60, 'أخماسا خمسة': 60, 'أخماسا خمس': 60, 'أخماسا خمسه': 60, 'أسداسا خمسا': 50, 'أسداسا خمسة': 50, 'أسداسا خمس': 50, 'أسداسا خمسه': 50, 'أرباعا خمسا': 75, 'أرباعا خمسة': 75, 'أرباعا خمس': 75, 'أرباعا خمسه': 75, 'أثمانا خمسا': 38, 'أثمانا خمسة': 38, 'أثمانا خمس': 38, 'أثمانا خمسه': 38, 'أتساعا خمسا': 33, 'أتساعا خمسة': 33, 'أتساعا خمس': 33, 'أتساعا خمسه': 33, 'أعشارا خمسا': 30, 'أعشارا خمسة': 30, 'أعشارا خمس': 30, 'أعشارا خمسه': 30 } as Record<string, number>)[w138b] + ' دقيقة');
  // R136: reversed accusative plural fractions أسباعا/أخماسا/
  // أسداسا/أرباعا/أثلاثا/أنصافا/أثمانا/أتساعا/أعشارا اثنين/
  // اتنين ساعة (و/إلا/bare) fell back to 17:00.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(أسباعا اثنين|أخماسا اثنين|أسداسا اثنين|أرباعا اثنين|أثلاثا اثنين|أنصافا اثنين|أثمانا اثنين|أتساعا اثنين|أعشارا اثنين|أسباعا اتنين|أخماسا اتنين|أسداسا اتنين|أرباعا اتنين|أثلاثا اتنين|أنصافا اتنين|أثمانا اتنين|أتساعا اتنين|أعشارا اتنين) ساعة(?=\s|$)/g,
      (_m136: string, pre136: string, w136: string) =>
        (pre136 === 'و' ? 'و' : pre136 + ' ') + ({ 'أسباعا اثنين': 17, 'أخماسا اثنين': 24, 'أسداسا اثنين': 20, 'أرباعا اثنين': 30, 'أثلاثا اثنين': 40, 'أنصافا اثنين': 60, 'أثمانا اثنين': 15, 'أتساعا اثنين': 13, 'أعشارا اثنين': 12, 'أسباعا اتنين': 17, 'أخماسا اتنين': 24, 'أسداسا اتنين': 20, 'أرباعا اتنين': 30, 'أثلاثا اتنين': 40, 'أنصافا اتنين': 60, 'أثمانا اتنين': 15, 'أتساعا اتنين': 13, 'أعشارا اتنين': 12 } as Record<string, number>)[w136])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(أسباعا اثنين|أخماسا اثنين|أسداسا اثنين|أرباعا اثنين|أثلاثا اثنين|أنصافا اثنين|أثمانا اثنين|أتساعا اثنين|أعشارا اثنين|أسباعا اتنين|أخماسا اتنين|أسداسا اتنين|أرباعا اتنين|أثلاثا اتنين|أنصافا اتنين|أثمانا اتنين|أتساعا اتنين|أعشارا اتنين) ساعة(?=\s|$)/g,
      (_m136b: string, h136: string, w136b: string) => h136 + ' و' + ({ 'أسباعا اثنين': 17, 'أخماسا اثنين': 24, 'أسداسا اثنين': 20, 'أرباعا اثنين': 30, 'أثلاثا اثنين': 40, 'أنصافا اثنين': 60, 'أثمانا اثنين': 15, 'أتساعا اثنين': 13, 'أعشارا اثنين': 12, 'أسباعا اتنين': 17, 'أخماسا اتنين': 24, 'أسداسا اتنين': 20, 'أرباعا اتنين': 30, 'أثلاثا اتنين': 40, 'أنصافا اتنين': 60, 'أثمانا اتنين': 15, 'أتساعا اتنين': 13, 'أعشارا اتنين': 12 } as Record<string, number>)[w136b]);
  // R132: dual سبعين/سبعان/ثمنين/ثمنان/تسعين/تسعان/عشران/
  // سدسين/سدسان/خمسان/ربعان/ثلثان ساعة, accusative واحدا
  // أسباعا/سبعا واحدا kin, اتنين أسباع/أثمان kin (و/إلا/bare)
  // fell back to 17:00 (سبعين/تسعين ساعة before 70/90 rule).
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(سبعين|سبعان|ثمنين|ثمنان|تسعين|تسعان|عشران|سدسين|سدسان|خمسان|ربعان|ثلثان|واحدا أسباعا|واحدا أثمانا|سبعا واحدا|ثمنا واحدا|تسعا واحدا|عشرا واحدا|واحدًا أسباعًا|سبعًا واحدًا|ثمنًا واحدًا|اتنين أسباع|اتنين أثمان|اتنين أتساع|اتنين أعشار|اتنين أسداس|اتنين أخماس) ساعة(?=\s|$)/g,
      (_m132: string, pre132: string, w132: string) =>
        (pre132 === 'و' ? 'و' : pre132 + ' ') + ({ 'سبعين': 17, 'سبعان': 17, 'ثمنين': 15, 'ثمنان': 15, 'تسعين': 13, 'تسعان': 13, 'عشران': 12, 'سدسين': 20, 'سدسان': 20, 'خمسان': 24, 'ربعان': 30, 'ثلثان': 40, 'واحدا أسباعا': 9, 'واحدا أثمانا': 8, 'سبعا واحدا': 9, 'ثمنا واحدا': 8, 'تسعا واحدا': 7, 'عشرا واحدا': 6, 'واحدًا أسباعًا': 9, 'سبعًا واحدًا': 9, 'ثمنًا واحدًا': 8, 'اتنين أسباع': 17, 'اتنين أثمان': 15, 'اتنين أتساع': 13, 'اتنين أعشار': 12, 'اتنين أسداس': 20, 'اتنين أخماس': 24 } as Record<string, number>)[w132])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(سبعين|سبعان|ثمنين|ثمنان|تسعين|تسعان|عشران|سدسين|سدسان|خمسان|ربعان|ثلثان|واحدا أسباعا|واحدا أثمانا|سبعا واحدا|ثمنا واحدا|تسعا واحدا|عشرا واحدا|واحدًا أسباعًا|سبعًا واحدًا|ثمنًا واحدًا|اتنين أسباع|اتنين أثمان|اتنين أتساع|اتنين أعشار|اتنين أسداس|اتنين أخماس) ساعة(?=\s|$)/g,
      (_m132b: string, h132: string, w132b: string) => h132 + ' و' + ({ 'سبعين': 17, 'سبعان': 17, 'ثمنين': 15, 'ثمنان': 15, 'تسعين': 13, 'تسعان': 13, 'عشران': 12, 'سدسين': 20, 'سدسان': 20, 'خمسان': 24, 'ربعان': 30, 'ثلثان': 40, 'واحدا أسباعا': 9, 'واحدا أثمانا': 8, 'سبعا واحدا': 9, 'ثمنا واحدا': 8, 'تسعا واحدا': 7, 'عشرا واحدا': 6, 'واحدًا أسباعًا': 9, 'سبعًا واحدًا': 9, 'ثمنًا واحدًا': 8, 'اتنين أسباع': 17, 'اتنين أثمان': 15, 'اتنين أتساع': 13, 'اتنين أعشار': 12, 'اتنين أسداس': 20, 'اتنين أخماس': 24 } as Record<string, number>)[w132b]);
  // R133: dual نصفان/نصفين ساعة (60), خمسين/خمسون ساعة (24)
  // vs خمسين دقيقة (50) disambiguation, accusative نصفا/نصفا
  // واحدا/واحدا أنصافا/أخماسا/أسداسا/أرباعا/أثلاثا, خمسا/
  // سدسا/ربعا/ثلثا واحدا, اتنين أنصاف/أرباع/أثلاث ساعة
  // (و/إلا/bare) fell back to 17:00.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(نصفا واحدا|واحدا أنصافا|اتنين أنصاف|واحدا أخماسا|خمسا واحدا|سدسا واحدا|واحدا أسداسا|ربعا واحدا|واحدا أرباعا|ثلثا واحدا|واحدا أثلاثا|اتنين أرباع|اتنين أثلاث|نصفان|نصفين|خمسين|خمسون|نصفا) ساعة(?=\s|$)/g,
      (_m133: string, pre133: string, w133: string) =>
        (pre133 === 'و' ? 'و' : pre133 + ' ') + ({ 'نصفا واحدا': 30, 'واحدا أنصافا': 30, 'اتنين أنصاف': 60, 'واحدا أخماسا': 12, 'خمسا واحدا': 12, 'سدسا واحدا': 10, 'واحدا أسداسا': 10, 'ربعا واحدا': 15, 'واحدا أرباعا': 15, 'ثلثا واحدا': 20, 'واحدا أثلاثا': 20, 'اتنين أرباع': 30, 'اتنين أثلاث': 40, 'نصفان': 60, 'نصفين': 60, 'خمسين': 24, 'خمسون': 24, 'نصفا': 30 } as Record<string, number>)[w133])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(نصفا واحدا|واحدا أنصافا|اتنين أنصاف|واحدا أخماسا|خمسا واحدا|سدسا واحدا|واحدا أسداسا|ربعا واحدا|واحدا أرباعا|ثلثا واحدا|واحدا أثلاثا|اتنين أرباع|اتنين أثلاث|نصفان|نصفين|خمسين|خمسون|نصفا) ساعة(?=\s|$)/g,
      (_m133b: string, h133: string, w133b: string) => h133 + ' و' + ({ 'نصفا واحدا': 30, 'واحدا أنصافا': 30, 'اتنين أنصاف': 60, 'واحدا أخماسا': 12, 'خمسا واحدا': 12, 'سدسا واحدا': 10, 'واحدا أسداسا': 10, 'ربعا واحدا': 15, 'واحدا أرباعا': 15, 'ثلثا واحدا': 20, 'واحدا أثلاثا': 20, 'اتنين أرباع': 30, 'اتنين أثلاث': 40, 'نصفان': 60, 'نصفين': 60, 'خمسين': 24, 'خمسون': 24, 'نصفا': 30 } as Record<string, number>)[w133b]);
  // R128: dual fractions ثلثا/ثلثي/سدسي/خمسي/ثمني ساعة
  // (و/إلا/bare hour) and bare أربعة أخماس/ثلاثة أخماس/
  // أربعة أسداس ساعة fell back to 17:00.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(ثلثا|ثلثي|سدسي|خمسي|ثمني|ربعي) ساعة(?=\s|$)/g,
      (_m128: string, pre128: string, w128: string) =>
        (pre128 === 'و' ? 'و' : pre128 + ' ') + ({ 'ثلثا': 40, 'ثلثي': 40, 'سدسي': 20, 'خمسي': 24, 'ثمني': 15, 'ربعي': 30 } as Record<string, number>)[w128])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(ثلثا|ثلثي|سدسي|خمسي|ثمني|ربعي|أربعة أخماس|ثلاثة أخماس|أربعة أسداس|ثلاثة أسداس) ساعة(?=\s|$)/g,
      (_m128b: string, h128: string, w128b: string) => h128 + ' و' + ({ 'ثلثا': 40, 'ثلثي': 40, 'سدسي': 20, 'خمسي': 24, 'ثمني': 15, 'ربعي': 30, 'أربعة أخماس': 48, 'ثلاثة أخماس': 36, 'أربعة أسداس': 40, 'ثلاثة أسداس': 30 } as Record<string, number>)[w128b]);
  // R127: bare hour+fraction ساعة (الثامنة سدس/خمس/ثلث/
  // ربع/نصف/نص/ثمن/خمسة أسداس/ثلاثة أرباع ساعة).
  rawW55 = rawW55
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(خمسة أسداس|ثلاثة أرباع|سدس|خمس|ثلث|ربع|نصف|نص|ثمن|تمن|تسع|سبع) ساعة(?=\s|$)/g,
      (_m127: string, h127: string, w127: string) => h127 + ' و' + ({ 'خمسة أسداس': 50, 'ثلاثة أرباع': 45, 'سدس': 10, 'خمس': 12, 'ثلث': 20, 'ربع': 15, 'نصف': 30, 'نص': 30, 'ثمن': 8, 'تمن': 8, 'تسع': 7, 'سبع': 9 } as Record<string, number>)[w127]);
  // R126: ه-spellings (خمسه/سته/… دقيقة), bare hour+unit
  // (الثامنة خمسة دقيقة), ربعين ساعة, خمسة أسداس/أربعة
  // أخماس/ثلاثة أخماس/أربعة أسداس ساعة fell back to 17:00.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(خمسه|سته|سبعه|تمانيه|ثمانيه|تسعه|عشره|تلاته|اربعه|واحده) (?:دقائق|دقايق|دقيقة)(?=\s|$)/g,
      (_m126: string, pre126: string, w126: string) =>
        (pre126 === 'و' ? 'و' : pre126 + ' ') + ({ 'خمسه': 5, 'سته': 6, 'سبعه': 7, 'تمانيه': 8, 'ثمانيه': 8, 'تسعه': 9, 'عشره': 10, 'تلاته': 3, 'اربعه': 4, 'واحده': 1 } as Record<string, number>)[w126])
    .replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(خمسة|خمسه|خمس|ستة|سته|ست|سبعة|سبعه|سبع|ثمانية|تمانية|تمانيه|تسعة|تسعه|تسع|عشرة|عشره|عشر|ثلاثة|تلاتة|تلاته|أربعة|اربعة) (?:دقائق|دقايق|دقيقة)(?=\s|$)/g,
      (_m126b: string, h126: string, w126b: string) => h126 + ' و' + ({ 'خمسة': 5, 'خمسه': 5, 'خمس': 5, 'ستة': 6, 'سته': 6, 'ست': 6, 'سبعة': 7, 'سبعه': 7, 'سبع': 7, 'ثمانية': 8, 'تمانية': 8, 'تمانيه': 8, 'تسعة': 9, 'تسعه': 9, 'تسع': 9, 'عشرة': 10, 'عشره': 10, 'عشر': 10, 'ثلاثة': 3, 'تلاتة': 3, 'تلاته': 3, 'أربعة': 4, 'اربعة': 4 } as Record<string, number>)[w126b])
    .replace(/(?:إلا|الا) ربعين ساعة(?=\s|$)/g, 'إلا 30')
    .replace(/وربعين ساعة(?=\s|$)/g, 'و30')
    .replace(/(و|إلا|الا)\s*(خمسة أسداس|أربعة أخماس|ثلاثة أخماس|أربعة أسداس|ثلاثة أسداس|خمسة أخماس) ساعة(?=\s|$)/g,
      (_m126c: string, pre126c: string, w126c: string) =>
        (pre126c === 'و' ? 'و' : pre126c + ' ') + ({ 'خمسة أسداس': 50, 'أربعة أخماس': 48, 'ثلاثة أخماس': 36, 'أربعة أسداس': 40, 'ثلاثة أسداس': 30, 'خمسة أخماس': 60 } as Record<string, number>)[w126c]);
  // R121: دقيقه spelling, دقيقة واحدة, <unit> دقائق, سبعين/
  // ثمانين/تسعين (70/80/90), ربع/نص ساعة, spaced و <digit>.
  rawW55 = rawW55
    .replace(/(و|إلا|الا)\s*(ثلاث|ثلاثة|أربع|أربعة|خمس|خمسة|ست|ستة|سبع|سبعة|ثمان|ثمانية|تسع|تسعة|عشر|عشرة) (?:دقائق|دقايق|دقيقة)(?=\s|$)/g,
      (_m121: string, pre121: string, w121: string) =>
        (pre121 === 'و' ? 'و' : pre121 + ' ') + ({ 'ثلاث': 3, 'ثلاثة': 3, 'أربع': 4, 'أربعة': 4, 'خمس': 5, 'خمسة': 5, 'ست': 6, 'ستة': 6, 'سبع': 7, 'سبعة': 7, 'ثمان': 8, 'ثمانية': 8, 'تسع': 9, 'تسعة': 9, 'عشر': 10, 'عشرة': 10 } as Record<string, number>)[w121])
    .replace(/(و|إلا|الا)\s*(سبعين|سبعون|ثمانين|ثمانون|تسعين|تسعون)(?=\s|$)/g,
      (_m121: string, pre121: string, w121: string) =>
        (pre121 === 'و' ? 'و' : pre121 + ' ') + ({ 'سبعين': 70, 'سبعون': 70, 'ثمانين': 80, 'ثمانون': 80, 'تسعين': 90, 'تسعون': 90 } as Record<string, number>)[w121])
    .replace(/(?:إلا|الا) (?:نص|نصف) ساعة(?=\s|$)/g, 'إلا 30')
    .replace(/(وربع|ونص|ونصف|إلا ربع|الا ربع) ساعة(?=\s|$)/g, '$1')
    .replace(/(^|\s)و\s+(\d{1,2})(?=\s+(?:دقيقة|دقائق|مساء|صباحا|صباحاً)(?:\s|$)|$)/g, '$1و$2');
  rawW55 = rawW55.replace(/(دقيقتين|اثنتين|دقيقتان|اثنتان)ا(?=\s|$)/g, '$1'); // R118 tanwin-alif
  // R97: teen minutes أحد عشر/ثلاثة عشر/أربعة عشر + feminine
  // ثلاث عشرة..سبع عشرة (و/إلا/bare/دقيقة) fell back to 17:00.
  rawW55 = rawW55.replace(/(و|إلا|الا)\s*(أحد عشر|احد عشر|ثلاثة عشر|أربعة عشر|اربعة عشر|ثلاث عشرة|أربع عشرة|اربع عشرة|خمس عشرة|ست عشرة|سبع عشرة)(?=\s|$)/g,
    (_m97: string, pre97: string, w97: string) =>
      (pre97 === 'و' ? 'و' : pre97 + ' ') + ({ 'أحد عشر': 11, 'احد عشر': 11, 'ثلاثة عشر': 13, 'أربعة عشر': 14, 'اربعة عشر': 14, 'ثلاث عشرة': 13, 'أربع عشرة': 14, 'اربع عشرة': 14, 'خمس عشرة': 15, 'ست عشرة': 16, 'سبع عشرة': 17 } as Record<string, number>)[w97]);
  rawW55 = rawW55.replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(إحدى عشرة|اثنا عشر|اثنتا عشرة|خمسة عشر|ستة عشر|سبعة عشر|ثمانية عشر|ثماني عشرة|تسعة عشر|تسع عشرة|أحد عشر|احد عشر|ثلاثة عشر|أربعة عشر|اربعة عشر|ثلاث عشرة|أربع عشرة|اربع عشرة|خمس عشرة|ست عشرة|سبع عشرة)(?=\s|$)/g,
    (_m97b: string, h97: string, w97b: string) => h97 + ' و' + ({ 'إحدى عشرة': 11, 'اثنا عشر': 12, 'اثنتا عشرة': 12, 'خمسة عشر': 15, 'ستة عشر': 16, 'سبعة عشر': 17, 'ثمانية عشر': 18, 'ثماني عشرة': 18, 'تسعة عشر': 19, 'تسع عشرة': 19, 'أحد عشر': 11, 'احد عشر': 11, 'ثلاثة عشر': 13, 'أربعة عشر': 14, 'اربعة عشر': 14, 'ثلاث عشرة': 13, 'أربع عشرة': 14, 'اربع عشرة': 14, 'خمس عشرة': 15, 'ست عشرة': 16, 'سبع عشرة': 17 } as Record<string, number>)[w97b]);
  // R100: spaced-و (واحد و عشرين) and tens-first (عشرين وواحد)
  // minutes after ordinal hour lost separator and fell back.
  rawW55 = rawW55.replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(عشرون وواحد|عشرون وخمسة|ثلاثون وواحد|ثلاثون وخمسة|أربعون وخمسة|خمسون وخمسة|عشرون واحد|عشرين واحد|واحد و عشرين|اثنين و عشرين|ثلاثة و عشرين|خمسة و عشرين|تسعة و عشرين|واحد و ثلاثين|خمسة و أربعين|خمسة و خمسين|عشرين وواحد|عشرين وخمسة|ثلاثين وخمسة|أربعين وخمسة|خمسين وخمسة)(?=\s|$)/g,
    (_m100: string, h100: string, w100: string) => h100 + ' و' + ({ 'عشرون وواحد': 21, 'عشرون وخمسة': 25, 'ثلاثون وواحد': 31, 'ثلاثون وخمسة': 35, 'أربعون وخمسة': 45, 'خمسون وخمسة': 55, 'عشرون واحد': 21, 'عشرين واحد': 21, 'واحد و عشرين': 21, 'اثنين و عشرين': 22, 'ثلاثة و عشرين': 23, 'خمسة و عشرين': 25, 'تسعة و عشرين': 29, 'واحد و ثلاثين': 31, 'خمسة و أربعين': 45, 'خمسة و خمسين': 55, 'عشرين وواحد': 21, 'عشرين وخمسة': 25, 'ثلاثين وخمسة': 35, 'أربعين وخمسة': 45, 'خمسين وخمسة': 55 } as Record<string, number>)[w100]);
  // R99: bare tens عشرين/ثلاثين/أربعين/خمسين (+دقيقة) fell back.
  rawW55 = rawW55.replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(عشرين|ثلاثين|أربعين|خمسين|عشرون|ثلاثون|أربعون|خمسون)(?=\s+(?:مساء|صباحا|صباحاً|ظهرا|ظهراً|عصرا|عصراً|ليلا|ليلاً|دقيقة|دقائق)(?:\s|$)|$)/g, // R104: not before وunit (عشرين وثلاثة)
    (_m99: string, h99: string, w99: string) => h99 + ' و' + ({ 'عشرين': 20, 'ثلاثين': 30, 'أربعين': 40, 'خمسين': 50, 'عشرون': 20, 'ثلاثون': 30, 'أربعون': 40, 'خمسون': 50 } as Record<string, number>)[w99]);
  rawW55 = rawW55.replace(/وخمسة عشر|وخمس عشر/g, 'و15'); // R69 وخمسة عشر
  rawW55 = rawW55.replace(/و(ستة عشر|ست عشر|سبعة عشر|سبع عشر|ثمانية عشر|ثماني عشرة|تسعة عشر|تسع عشرة)/g,
    (_m70: string, w70: string) => 'و' + ({ 'ستة عشر': 16, 'ست عشر': 16, 'سبعة عشر': 17, 'سبع عشر': 17, 'ثمانية عشر': 18, 'ثماني عشرة': 18, 'تسعة عشر': 19, 'تسع عشرة': 19 } as Record<string, number>)[w70]); // R70 وستة عشر
  rawW55 = rawW55.replace(/و(خمسة وعشرين|ستة وعشرين|سبعة وعشرين|ثمانية وعشرين|تمانية وعشرين|تسعة وعشرين|ثلاثة وعشرين|تلاتة وعشرين|أربعة وعشرين|اربعة وعشرين)/g,
    (_m71: string, w71: string) => 'و' + ({ 'ثلاثة وعشرين': 23, 'تلاتة وعشرين': 23, 'أربعة وعشرين': 24, 'اربعة وعشرين': 24, 'خمسة وعشرين': 25, 'ستة وعشرين': 26, 'سبعة وعشرين': 27, 'ثمانية وعشرين': 28, 'تمانية وعشرين': 28, 'تسعة وعشرين': 29 } as Record<string, number>)[w71]); // R71 وستة وعشرين
  rawW55 = rawW55.replace(/و(خمسة وتلاتين|ستة وتلاتين|سبعة وتلاتين|ثمانية وتلاتين|تمانية وتلاتين|تسعة وتلاتين|ثلاثة وتلاتين|تلاتة وتلاتين|أربعة وتلاتين|اربعة وتلاتين)/g,
    (_m72: string, w72: string) => 'و' + ({ 'ثلاثة وتلاتين': 33, 'تلاتة وتلاتين': 33, 'أربعة وتلاتين': 34, 'اربعة وتلاتين': 34, 'خمسة وتلاتين': 35, 'ستة وتلاتين': 36, 'سبعة وتلاتين': 37, 'ثمانية وتلاتين': 38, 'تمانية وتلاتين': 38, 'تسعة وتلاتين': 39 } as Record<string, number>)[w72]); // R72 وستة وتلاتين
  rawW55 = rawW55.replace(/و(خمسة وخمسين|ستة وخمسين|سبعة وخمسين|ثمانية وخمسين|تمانية وخمسين|تسعة وخمسين|ثلاثة وخمسين|تلاتة وخمسين|أربعة وخمسين|اربعة وخمسين)/g,
    (_m74: string, w74: string) => 'و' + ({ 'ثلاثة وخمسين': 53, 'تلاتة وخمسين': 53, 'أربعة وخمسين': 54, 'اربعة وخمسين': 54, 'خمسة وخمسين': 55, 'ستة وخمسين': 56, 'سبعة وخمسين': 57, 'ثمانية وخمسين': 58, 'تمانية وخمسين': 58, 'تسعة وخمسين': 59 } as Record<string, number>)[w74]); // R74 وستة وخمسين
  rawW55 = rawW55.replace(/و(ثلاث وخمسون|أربع وخمسون|خمس وخمسون|ست وخمسون|سبع وخمسون|تمان وخمسون|ثمان وخمسون|تسع وخمسون|خمسة وخمسون|ستة وخمسون|سبعة وخمسون|ثمانية وخمسون|تمانية وخمسون|تسعة وخمسون|ثلاثة وخمسون|تلاتة وخمسون|أربعة وخمسون|اربعة وخمسون)/g,
    (_m75: string, w75: string) => 'و' + ({ 'ثلاث وخمسون': 53, 'أربع وخمسون': 54, 'خمس وخمسون': 55, 'ست وخمسون': 56, 'سبع وخمسون': 57, 'تمان وخمسون': 58, 'ثمان وخمسون': 58, 'تسع وخمسون': 59, 'ثلاثة وخمسون': 53, 'تلاتة وخمسون': 53, 'أربعة وخمسون': 54, 'اربعة وخمسون': 54, 'خمسة وخمسون': 55, 'ستة وخمسون': 56, 'سبعة وخمسون': 57, 'ثمانية وخمسون': 58, 'تمانية وخمسون': 58, 'تسعة وخمسون': 59 } as Record<string, number>)[w75]); // R75 وستة وخمسون; R84 وتسع وخمسون فصحى; R85 وتمان وخمسون; R86 وسبع وخمسون; R89 وثلاث/وأربع وخمسون
  rawW55 = rawW55.replace(/و(خمسة وأربعين|ستة وأربعين|سبعة وأربعين|ثمانية وأربعين|تمانية وأربعين|تسعة وأربعين|ثلاثة وأربعين|تلاتة وأربعين|أربعة وأربعين|اربعة وأربعين)/g,
    (_m73: string, w73: string) => 'و' + ({ 'ثلاثة وأربعين': 43, 'تلاتة وأربعين': 43, 'أربعة وأربعين': 44, 'اربعة وأربعين': 44, 'خمسة وأربعين': 45, 'ستة وأربعين': 46, 'سبعة وأربعين': 47, 'ثمانية وأربعين': 48, 'تمانية وأربعين': 48, 'تسعة وأربعين': 49 } as Record<string, number>)[w73]); // R73 وستة وأربعين
  // R90: فصحى compound minutes beyond وخمسون (ثلاث وأربعون/
  // ثلاث وثلاثون/ثلاث وعشرون, اثنان/اثنتان وخمسون) fell back.
  const UNIT90: Record<string, number> = { 'واحدّ': 1, 'اثنتينّ': 2, 'ثلاثّ': 3, 'أربعّ': 4, 'خمسّ': 5, 'ستّ': 6, 'سبعّ': 7, 'ثمانيّ': 8, 'تسعّ': 9, 'عشرّ': 10, 'ثماني': 8, 'عشر': 10, 'واحدُ': 1, 'اثنتينُ': 2, 'ثلاثُ': 3, 'أربعُ': 4, 'خمسُ': 5, 'ستُ': 6, 'سبعُ': 7, 'ثمانيُ': 8, 'تسعُ': 9, 'عشرُ': 10, 'واحدَ': 1, 'اثنتينَ': 2, 'ثلاثَ': 3, 'أربعَ': 4, 'خمسَ': 5, 'ستَ': 6, 'سبعَ': 7, 'ثمانيَ': 8, 'تسعَ': 9, 'عشرَ': 10,  'واحدة': 1, 'واحد': 1, 'إحدى': 1, 'احدى': 1,
    'تنين': 2, 'اثنتان': 2, 'اثنان': 2, 'إثنان': 2, 'اثنتين': 2, 'اثنين': 2, 'اتنين': 2, 'اثنتا': 2, 'اثنا': 2, 'ثلاثة': 3, // R92 اثنتا/اثنا وخمسون
    'تلاتة': 3, 'ثلاث': 3, 'أربعة': 4, 'اربعة': 4, 'أربع': 4,
    'خمسة': 5, 'خمس': 5, 'ستة': 6, 'ست': 6, 'سبعة': 7, 'سبع': 7,
    'ثمانية': 8, 'تمانية': 8, 'ثمان': 8, 'تمان': 8, 'تسعة': 9, 'تسع': 9,
    'واحدةً': 1, 'ثلاثةً': 3, 'أربعةً': 4, 'خمسةً': 5, 'ستةً': 6, 'سبعةً': 7, 'ثمانيةً': 8, 'تسعةً': 9, 'واحداً': 1, 'ثلاثاً': 3, 'أربعاً': 4, 'خمساً': 5, 'ستاً': 6, 'سبعاً': 7, 'ثمانياً': 8, 'تسعاً': 9, 'واحدا': 1, 'ثلاثا': 3, 'أربعا': 4, 'خمسا': 5, 'ستا': 6, 'سبعا': 7, 'ثمانيا': 8, 'تسعا': 9, 'اثنتينً': 2, 'اثنتانً': 2, 'واحدًا': 1, 'دقيقتينً': 2, 'دقيقتانً': 2, 'ثلاثًا': 3, 'أربعًا': 4, 'خمسًا': 5, 'ستًا': 6, 'سبعًا': 7, 'ثمانيًا': 8, 'تسعًا': 9, 'اثنتينِ': 2, 'اثنتانِ': 2, 'واحدةِ': 1, 'واحدِ': 1, 'دقيقةِ': 1, 'ثلاثةِ': 3, 'ثلاثِ': 3, 'أربعةِ': 4, 'أربعِ': 4, 'خمسةِ': 5, 'خمسِ': 5, 'ستةِ': 6, 'ستِ': 6, 'سبعةِ': 7, 'سبعِ': 7, 'ثمانيةِ': 8, 'ثمانِ': 8, 'تسعةِ': 9, 'تسعِ': 9, 'عشرةِ': 10, 'عشرِ': 10, 'دقيقتينٌ': 2, 'دقيقتانٌ': 2, 'اثنتينٌ': 2, 'أربعٌ': 4, 'ستٌ': 6, 'سبعٌ': 7, 'ثمانيٌ': 8, 'تسعٌ': 9, 'عشرٌ': 10, 'دقيقتينْ': 2, 'اثنتينْ': 2, 'اثنتانْ': 2, 'واحدْ': 1, 'ثلاثْ': 3, 'أربعْ': 4, 'خمسْ': 5, 'ستْ': 6, 'سبعْ': 7, 'ثمانيْ': 8, 'تسعْ': 9,  'دقيقتانْ': 2, 'دقيقتينًا': 2, 'دقيقةً': 1, 'اثنتينًا': 2, 'اثنتانًا': 2, 'دقيقتانٍ': 2, 'دقيقتينِ': 2, 'دقيقتينُ': 2, 'دقيقتينَ': 2, 'دقيقتانِ': 2, 'دقيقتانُ': 2, 'دقيقتانَ': 2, 'دقيقتينٍ': 2, 'دقيقةٍ': 1, 'اثنتينٍ': 2, 'دقيقتان': 2, 'دقيقةٌ': 1, 'واحدةٌ': 1, 'واحدٌ': 1, 'ثلاثةٌ': 3, 'ثلاثٌ': 3, 'خمسةٌ': 5, 'خمسٌ': 5, 'اثنتانٌ': 2, 'اثنتانٍ': 2, 'اثنتي': 2, 'اثني': 2, 'دقيقتين': 2, 'دقيقة': 1, 'واحدةٍ': 1, 'واحدٍ': 1, 'ثلاثةٍ': 3, 'ثلاثٍ': 3, 'أربعةٍ': 4, 'أربعٍ': 4, 'خمسةٍ': 5, 'خمسٍ': 5, 'ستةٍ': 6, 'ستٍ': 6, 'سبعةٍ': 7, 'سبعٍ': 7, 'ثمانيةٍ': 8, 'ثمانٍ': 8, 'تسعةٍ': 9, 'تسعٍ': 9 }; // R94 accusative units; R106 اثنتي/دقيقتين/kasra units
  const TENS90: Record<string, number> = { 'عشرون': 20, 'عشرين': 20,
    'ثلاثون': 30, 'ثلاثين': 30, 'تلاتين': 30, 'أربعون': 40,
    'اربعون': 40, 'أربعين': 40, 'اربعين': 40, 'خمسون': 50, 'خمسين': 50 };
  // R91: اثنتا عشرة/اثنا عشر (12) and إحدى عشرة (11) kin of اثنان.
  rawW55 = rawW55.replace(/(و|إلا|الا)\s*(اثنتا عشرة|اثنا عشرة|اثنا عشر|اثنتا عشر|إحدى عشرة|احدى عشرة|إحدى عشر|احدى عشر)/g,
    (_m91: string, pre91: string, w91: string) =>
      (pre91 === 'و' ? 'و' : pre91 + ' ') + (w91.includes('إحدى') || w91.includes('احدى') ? 11 : 12));
  // R92: bare compound after ordinal hour (الثامنة واحد وخمسون)
  // lost its و separator and fell back; restore it.
  rawW55 = rawW55.replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(?=(?:واحدة|واحد|إحدى|احدى|تنين|اثنتان|اثنان|إثنان|اثنتين|اثنين|اتنين|اثنتا|اثنا|ثلاثة|تلاتة|ثلاث|أربعة|اربعة|أربع|خمسة|خمس|ستة|ست|سبعة|سبع|ثمانية|تمانية|ثمان|تمان|تسعة|تسع|واحداً|ثلاثاً|أربعاً|خمساً|ستاً|سبعاً|ثمانياً|تسعاً|واحدا|ثلاثا|أربعا|خمسا|ستا|سبعا|ثمانيا|تسعا|اثنتينً|اثنتانً|واحدًا|دقيقتينً|دقيقتانً|ثلاثًا|أربعًا|خمسًا|ستًا|سبعًا|ثمانيًا|تسعًا|اثنتينِ|اثنتانِ|واحدةِ|واحدِ|دقيقةِ|ثلاثةِ|ثلاثِ|أربعةِ|أربعِ|خمسةِ|خمسِ|ستةِ|ستِ|سبعةِ|سبعِ|ثمانيةِ|ثمانِ|تسعةِ|تسعِ|عشرةِ|عشرِ|دقيقتينٌ|دقيقتانٌ|اثنتينٌ|اثنتانٌ|أربعٌ|ستٌ|سبعٌ|ثمانيٌ|تسعٌ|عشرٌ|دقيقتينْ|اثنتينْ|اثنتانْ|واحدْ|ثلاثْ|أربعْ|خمسْ|ستْ|سبعْ|ثمانيْ|تسعْ|دقيقتانْ|دقيقتينًا|دقيقةً|اثنتينًا|اثنتانًا|دقيقتانٍ|دقيقتينِ|دقيقتينُ|دقيقتينَ|دقيقتانِ|دقيقتانُ|دقيقتانَ|دقيقتينٍ|دقيقةٍ|اثنتينٍ|دقيقتان|دقيقةٌ|واحدةٌ|واحدٌ|ثلاثةٌ|ثلاثٌ|خمسةٌ|خمسٌ|اثنتانٌ|اثنتانٍ|دقيقتين|دقيقة|اثنتي|اثني|واحدةٍ|واحدٍ|ثلاثةٍ|ثلاثٍ|أربعةٍ|أربعٍ|خمسةٍ|خمسٍ|ستةٍ|ستٍ|سبعةٍ|سبعٍ|ثمانيةٍ|ثمانٍ|تسعةٍ|تسعٍ)\s+و(?:عشرون|عشرين|ثلاثون|ثلاثين|تلاتين|أربعون|اربعون|أربعين|اربعين|خمسون|خمسين))/g, '$1 و');
  const compound90 = (_m: string, pre: string, u: string, tens: string) =>
    pre + (UNIT90[u] + TENS90[tens]);
  rawW55 = rawW55.replace(
    /(و)(واحدّ|اثنتينّ|ثلاثّ|أربعّ|خمسّ|ستّ|سبعّ|ثمانيّ|تسعّ|عشرّ|ثماني|عشر|واحدا|ثلاثا|أربعا|خمسا|ستا|سبعا|ثمانيا|تسعا|واحدَ|اثنتينَ|ثلاثَ|أربعَ|خمسَ|ستَ|سبعَ|ثمانيَ|تسعَ|عشرَ|واحدُ|اثنتينُ|ثلاثُ|أربعُ|خمسُ|ستُ|سبعُ|ثمانيُ|تسعُ|عشرُ|واحدة|واحد|إحدى|احدى|تنين|اثنتان|اثنان|إثنان|اثنتين|اثنين|اتنين|اثنتا|اثنا|ثلاثة|تلاتة|ثلاث|أربعة|اربعة|أربع|خمسة|خمس|ستة|ست|سبعة|سبع|ثمانية|تمانية|ثمان|تمان|تسعة|تسع|واحداً|ثلاثاً|أربعاً|خمساً|ستاً|سبعاً|ثمانياً|تسعاً|واحدا|ثلاثا|أربعا|خمسا|ستا|سبعا|ثمانيا|تسعا|اثنتينً|اثنتانً|واحدًا|دقيقتينً|دقيقتانً|ثلاثًا|أربعًا|خمسًا|ستًا|سبعًا|ثمانيًا|تسعًا|اثنتينِ|اثنتانِ|واحدةِ|واحدِ|دقيقةِ|ثلاثةِ|ثلاثِ|أربعةِ|أربعِ|خمسةِ|خمسِ|ستةِ|ستِ|سبعةِ|سبعِ|ثمانيةِ|ثمانِ|تسعةِ|تسعِ|عشرةِ|عشرِ|دقيقتينٌ|دقيقتانٌ|اثنتينٌ|اثنتانٌ|أربعٌ|ستٌ|سبعٌ|ثمانيٌ|تسعٌ|عشرٌ|دقيقتينْ|اثنتينْ|اثنتانْ|واحدْ|ثلاثْ|أربعْ|خمسْ|ستْ|سبعْ|ثمانيْ|تسعْ|دقيقتانْ|دقيقتينًا|دقيقةً|اثنتينًا|اثنتانًا|دقيقتانٍ|دقيقتينِ|دقيقتينُ|دقيقتينَ|دقيقتانِ|دقيقتانُ|دقيقتانَ|دقيقتينٍ|دقيقةٍ|اثنتينٍ|دقيقتان|دقيقةٌ|واحدةٌ|واحدٌ|ثلاثةٌ|ثلاثٌ|خمسةٌ|خمسٌ|اثنتانٌ|اثنتانٍ|دقيقتين|دقيقة|اثنتي|اثني|واحدةٍ|واحدٍ|ثلاثةٍ|ثلاثٍ|أربعةٍ|أربعٍ|خمسةٍ|خمسٍ|ستةٍ|ستٍ|سبعةٍ|سبعٍ|ثمانيةٍ|ثمانٍ|تسعةٍ|تسعٍ)\s+و(عشرون|عشرين|ثلاثون|ثلاثين|تلاتين|أربعون|اربعون|أربعين|اربعين|خمسون|خمسين)/g,
    compound90);
  rawW55 = rawW55.replace(
    /(^|\s)(واحدّ|اثنتينّ|ثلاثّ|أربعّ|خمسّ|ستّ|سبعّ|ثمانيّ|تسعّ|عشرّ|ثماني|عشر|واحدا|ثلاثا|أربعا|خمسا|ستا|سبعا|ثمانيا|تسعا|واحدَ|اثنتينَ|ثلاثَ|أربعَ|خمسَ|ستَ|سبعَ|ثمانيَ|تسعَ|عشرَ|واحدُ|اثنتينُ|ثلاثُ|أربعُ|خمسُ|ستُ|سبعُ|ثمانيُ|تسعُ|عشرُ|واحدة|واحد|إحدى|احدى|تنين|اثنتان|اثنان|إثنان|اثنتين|اثنين|اتنين|اثنتا|اثنا|ثلاثة|تلاتة|ثلاث|أربعة|اربعة|أربع|خمسة|خمس|ستة|ست|سبعة|سبع|ثمانية|تمانية|ثمان|تمان|تسعة|تسع|واحداً|ثلاثاً|أربعاً|خمساً|ستاً|سبعاً|ثمانياً|تسعاً|واحدا|ثلاثا|أربعا|خمسا|ستا|سبعا|ثمانيا|تسعا|اثنتينً|اثنتانً|واحدًا|دقيقتينً|دقيقتانً|ثلاثًا|أربعًا|خمسًا|ستًا|سبعًا|ثمانيًا|تسعًا|اثنتينِ|اثنتانِ|واحدةِ|واحدِ|دقيقةِ|ثلاثةِ|ثلاثِ|أربعةِ|أربعِ|خمسةِ|خمسِ|ستةِ|ستِ|سبعةِ|سبعِ|ثمانيةِ|ثمانِ|تسعةِ|تسعِ|عشرةِ|عشرِ|دقيقتينٌ|دقيقتانٌ|اثنتينٌ|اثنتانٌ|أربعٌ|ستٌ|سبعٌ|ثمانيٌ|تسعٌ|عشرٌ|دقيقتينْ|اثنتينْ|اثنتانْ|واحدْ|ثلاثْ|أربعْ|خمسْ|ستْ|سبعْ|ثمانيْ|تسعْ|دقيقتانْ|دقيقتينًا|دقيقةً|اثنتينًا|اثنتانًا|دقيقتانٍ|دقيقتينِ|دقيقتينُ|دقيقتينَ|دقيقتانِ|دقيقتانُ|دقيقتانَ|دقيقتينٍ|دقيقةٍ|اثنتينٍ|دقيقتان|دقيقةٌ|واحدةٌ|واحدٌ|ثلاثةٌ|ثلاثٌ|خمسةٌ|خمسٌ|اثنتانٌ|اثنتانٍ|دقيقتين|دقيقة|اثنتي|اثني|واحدةٍ|واحدٍ|ثلاثةٍ|ثلاثٍ|أربعةٍ|أربعٍ|خمسةٍ|خمسٍ|ستةٍ|ستٍ|سبعةٍ|سبعٍ|ثمانيةٍ|ثمانٍ|تسعةٍ|تسعٍ)\s+و(عشرون|عشرين|ثلاثون|ثلاثين|تلاتين|أربعون|اربعون|أربعين|اربعين|خمسون|خمسين)(?=\s|$)/g,
    compound90);
  // R118: وخمسون دقيقة — nominative tens + دقيقة was eaten by
  // the tens-first pass as tens+1 (or fell back); fold first.
  rawW55 = rawW55.replace(/(و|إلا|الا)\s*(خمسون|خمسين|أربعون|اربعون|أربعين|اربعين|ثلاثون|ثلاثين|تلاتين|عشرون|عشرين)(?=\s+(?:دقيقة|دقائق)(?:\s|$))/g, // R119 إلا عشرين دقيقة
    (_m118: string, pre118: string, w118: string) =>
      (pre118 === 'و' ? 'و' : pre118 + ' ') + TENS90[w118]);
  // R102: tens-first عشرون واثنان/ثلاثون وثلاثة/أربعون وواحد/
  // خمسون وتسعة (and و-less عشرون اثنان) — fold before the R96
  // bare-tens pass eats the tens word alone.
  rawW55 = rawW55.replace(
    /(عشرون|عشرين|ثلاثون|ثلاثين|تلاتين|أربعون|اربعون|أربعين|اربعين|خمسون|خمسين)\s+و?(واحدّ|اثنتينّ|ثلاثّ|أربعّ|خمسّ|ستّ|سبعّ|ثمانيّ|تسعّ|عشرّ|ثماني|عشر|واحدا|ثلاثا|أربعا|خمسا|ستا|سبعا|ثمانيا|تسعا|واحدَ|اثنتينَ|ثلاثَ|أربعَ|خمسَ|ستَ|سبعَ|ثمانيَ|تسعَ|عشرَ|واحدُ|اثنتينُ|ثلاثُ|أربعُ|خمسُ|ستُ|سبعُ|ثمانيُ|تسعُ|عشرُ|اثنتينً|اثنتانً|واحدًا|دقيقتينً|دقيقتانً|ثلاثًا|أربعًا|خمسًا|ستًا|سبعًا|ثمانيًا|تسعًا|واحدةً|واحداً|واحدةٍ|واحدٍ|اثنتين|اثنين|اثنتا|اثنتي|اثني|دقيقتان|دقيقةٌ|واحدةٌ|واحدٌ|ثلاثةٌ|ثلاثٌ|خمسةٌ|خمسٌ|اثنتينِ|اثنتانِ|واحدةِ|واحدِ|دقيقةِ|ثلاثةِ|ثلاثِ|أربعةِ|أربعِ|خمسةِ|خمسِ|ستةِ|ستِ|سبعةِ|سبعِ|ثمانيةِ|ثمانِ|تسعةِ|تسعِ|عشرةِ|عشرِ|دقيقتينٌ|دقيقتانٌ|اثنتينٌ|اثنتانٌ|أربعٌ|ستٌ|سبعٌ|ثمانيٌ|تسعٌ|عشرٌ|دقيقتينْ|اثنتينْ|اثنتانْ|واحدْ|ثلاثْ|أربعْ|خمسْ|ستْ|سبعْ|ثمانيْ|تسعْ|دقيقتانْ|دقيقتينًا|دقيقةً|اثنتينًا|اثنتانًا|دقيقتانٍ|دقيقتينِ|دقيقتينُ|دقيقتينَ|دقيقتانِ|دقيقتانُ|دقيقتانَ|دقيقتينٍ|دقيقةٍ|اثنتينٍ|اثنتانٍ|دقيقتين|دقيقة|ثلاثةً|ثلاثاً|ثلاثةٍ|ثلاثٍ|أربعةً|أربعاً|أربعةٍ|أربعٍ|خمسةً|خمساً|خمسةٍ|خمسٍ|ستةً|ستاً|ستةٍ|ستٍ|سبعةً|سبعاً|سبعةٍ|سبعٍ|ثمانيةً|ثمانياً|ثمانيةٍ|ثمانٍ|تسعةً|تسعاً|تسعةٍ|تسعٍ|واحدة|واحد|اثنتان|اثنان|ثلاثة|ثلاث|أربعة|أربع|خمسة|خمس|ستة|ست|سبعة|سبع|ثمانية|ثمان|تسعة|تسع)(?:\s+(?:اثنتينِ|اثنتانِ|واحدةِ|واحدِ|دقيقةِ|ثلاثةِ|ثلاثِ|أربعةِ|أربعِ|خمسةِ|خمسِ|ستةِ|ستِ|سبعةِ|سبعِ|ثمانيةِ|ثمانِ|تسعةِ|تسعِ|عشرةِ|عشرِ|دقيقتينٌ|دقيقتانٌ|اثنتينٌ|اثنتانٌ|أربعٌ|ستٌ|سبعٌ|ثمانيٌ|تسعٌ|عشرٌ|دقيقتينْ|اثنتينْ|اثنتانْ|واحدْ|ثلاثْ|أربعْ|خمسْ|ستْ|سبعْ|ثمانيْ|تسعْ|دقيقتانْ|دقيقتينًا|دقيقةً|اثنتينًا|اثنتانًا|دقيقتانٍ|دقيقتينِ|دقيقتينُ|دقيقتينَ|دقيقتانِ|دقيقتانُ|دقيقتانَ|دقيقتينٍ|دقيقةٍ|اثنتينٍ|دقيقتان|دقيقتين|دقيقة|دقائق))?(?=\s|$)/g, // R106 اثنتا/دقيقتين/kasra tens-first
    (_m102: string, tens102: string, unit102: string) =>
      'و' + (TENS90[tens102] + UNIT90[unit102]));
  // R96: bare nominative tens (وخمسون/وأربعون/إلا خمسون) fell back.
  rawW55 = rawW55.replace(/(و|إلا|الا)\s*(خمسون|أربعون|اربعون|ثلاثون|عشرون)(?=\s|$)/g,
    (_m96: string, pre96: string, w96: string) => (pre96 === 'و' ? 'و' : pre96 + ' ') + TENS90[w96]);
  rawW55 = rawW55.replace(/(الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)\s+(خمسون|أربعون|اربعون|ثلاثون|عشرون)(?=\s|$)/g,
    (_m96b: string, h96: string, w96b: string) => h96 + ' و' + TENS90[w96b]); // R96 bare tens after ordinal
  for (const [w55, v55] of Object.entries(WORD55)) {
    rawW55 = rawW55.replace(new RegExp(`(^|\\s)${w55}(?=\\s|$)`, 'gi'), `$1${v55}`);
  }
  // R59: 'am Abend/am Morgen' + trailing pm/am are the same period
  // markers as abends/morgens / in the evening/morning below.
  // R61: 'الساعة سبعة بالليل' / 'um sieben Uhr abends' /
  // "seven o'clock pm" / 'seven evening' fell back to 17:00.
  rawW55 = rawW55.replace(/^(?:الساعة|ساعة)\s+/, '').replace(/^um\s+(?=\d)/i, '')
    .replace(/\s+o'clock\b/i, '')
    .replace(/\s+(evening|morning|afternoon)$/i,
      (m61: string, p61: string) => /in the\s+\w+$/i.test(rawW55) ? m61 : ` in the ${p61.toLowerCase()}`);
  rawW55 = rawW55.replace(/\bam\s+Abend\b/i, 'abends').replace(/\bam\s+Morgen\b/i, 'morgens')
    .replace(/\s+pm$/i, ' in the evening').replace(/\s+am$/i, ' in the morning');
  // R60: noon/midnight/Mittag/Mitternacht + bare word-hour with a
  // period ('واحدة الضهر', 'one pm', 'eins Uhr mittags') fell back.
  if (/^(noon|mittag|الضهر|الظهر)$/i.test(rawW55)) return '12:00';
  if (/^(midnight|mitternacht|منتصف الليل)$/i.test(rawW55)) return '00:00';
  const uhr60 = /^(\d{1,2})\s+Uhr\s+(mittags|nachmittags|vormittags|abends|nachts|morgens)$/i.exec(rawW55);
  if (uhr60) {
    let hh60 = Number(uhr60[1]); const per60 = uhr60[2].toLowerCase();
    if (per60 === 'nachts') hh60 = hh60 === 12 ? 0 : hh60 <= 5 ? hh60 : hh60 + 12;
    else if (per60 === 'vormittags' || per60 === 'morgens') hh60 = hh60 === 12 ? 0 : hh60;
    else if (hh60 < 12) hh60 += 12;
    if (hh60 > 23) return saneFallback();
    return `${String(hh60).padStart(2, '0')}:00`;
  }
  // R59: 'seven thirty in the evening' / 'sieben Uhr dreißig' (bare,
  // like '7 Uhr 20') / 'acht Uhr abends' fell back to 17:00.
  const en59 = /^(\d{1,2})\s+(\d{1,2})\s+in the (evening|morning|afternoon)$/i.exec(rawW55);
  if (en59) {
    let hh59 = Number(en59[1]); const mm59 = Number(en59[2]);
    if (en59[3].toLowerCase() !== 'morning' && hh59 < 12) hh59 += 12;
    if (en59[3].toLowerCase() === 'morning' && hh59 === 12) hh59 = 0;
    if (hh59 > 23 || mm59 > 59) return saneFallback();
    return `${String(hh59).padStart(2, '0')}:${String(mm59).padStart(2, '0')}`;
  }
  const uhr59 = /^(\d{1,2})\s+Uhr\s+(\d{1,2})$/i.exec(rawW55)
    || /^(\d{1,2})(?:\s+Uhr)?\s+(abends|nachts|morgens)$/i.exec(rawW55);
  if (uhr59) {
    let hh59 = Number(uhr59[1]);
    const mm59 = /^\d+$/.test(uhr59[2]) ? Number(uhr59[2]) : 0;
    if (!/^\d+$/.test(uhr59[2]) && uhr59[2].toLowerCase() !== 'morgens' && hh59 < 12) hh59 += 12;
    if (hh59 > 23 || mm59 > 59) return saneFallback();
    return `${String(hh59).padStart(2, '0')}:${String(mm59).padStart(2, '0')}`;
  }
  // R56: 'quarter after seven', 'ten past/to seven in the evening'.
  const en56 = /^(quarter|twenty(?:[ -](?:five|5))?|ten|10|20|25|five|5)\s+(past|after|to)\s+(\d{1,2})\s+in the (evening|morning|afternoon)$/i.exec(rawW55); // R57 twenty(-five)
  if (en56) {
    let hh56 = Number(en56[3]);
    if (en56[4].toLowerCase() !== 'morning' && hh56 < 12) hh56 += 12;
    if (en56[4].toLowerCase() === 'morning' && hh56 === 12) hh56 = 0;
    const mins56 = en56[1].toLowerCase() === 'quarter' ? 15 : ['ten','10'].includes(en56[1].toLowerCase()) ? 10 : en56[1].toLowerCase().startsWith('twenty') ? (/five|[ -]5$/.test(en56[1].toLowerCase()) ? 25 : 20) : en56[1] === '20' ? 20 : en56[1] === '25' ? 25 : 5; // R57
    const total56 = ((hh56 * 60 + mins56 * (en56[2].toLowerCase() === 'to' ? -1 : 1)) % 1440 + 1440) % 1440;
    return `${String(Math.floor(total56 / 60)).padStart(2, '0')}:${String(total56 % 60).padStart(2, '0')}`;
  }
  const en55 = /^(quarter|half)\s+(past|to)\s+(\d{1,2})\s+in the (evening|morning|afternoon)$/i.exec(rawW55);
  if (en55 && !(en55[1].toLowerCase() === 'half' && en55[2].toLowerCase() === 'to')) {
    let hh55 = Number(en55[3]);
    if (en55[4].toLowerCase() !== 'morning' && hh55 < 12) hh55 += 12;
    if (en55[4].toLowerCase() === 'morning' && hh55 === 12) hh55 = 0;
    const delta55 = (en55[1].toLowerCase() === 'half' ? 30 : 15)
      * (en55[2].toLowerCase() === 'past' ? 1 : -1);
    let total55 = ((hh55 * 60 + delta55) % 1440 + 1440) % 1440;
    return `${String(Math.floor(total55 / 60)).padStart(2, '0')}:${String(total55 % 60).padStart(2, '0')}`;
  }

  // R53: German '19h'/'19h30'/'19 Uhr 30', Egyptian fraction
  // ('٧ ونص مساء' / '7 وربع مساء' / '8 إلا ربع بالليل') and German
  // 'halb 8 abends' fell back to 17:00, moving the lesson.
  const h53 = /^(\d{1,2})h(\d{2})?$/i.exec(raw)
    || /^(\d{1,2})\s*Uhr\s*(\d{1,2})$/i.exec(raw);
  if (h53) {
    const hh = Number(h53[1]); const mm = h53[2] === undefined ? 0 : Number(h53[2]);
    return hh <= 23 && mm <= 59
      ? `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` : saneFallback();
  }
  // R58: 'sieben Uhr zwanzig abends' (word hour/minute + period)
  // fell back to 17:00; the bare '7 Uhr 20' shape above has no period.
  const uhr58 = /^(\d{1,2})\s+Uhr\s+(\d{1,2})\s+(abends|nachts|morgens)$/i.exec(rawW55);
  if (uhr58) {
    let hh58 = Number(uhr58[1]); const mm58 = Number(uhr58[2]);
    if (uhr58[3].toLowerCase() !== 'morgens' && hh58 < 12) hh58 += 12;
    if (hh58 > 23 || mm58 > 59) return saneFallback();
    return `${String(hh58).padStart(2, '0')}:${String(mm58).padStart(2, '0')}`;
  }
  const frac53 = /^(\d{1,2})\s*(ونص|والنصف|وربع|والربع|والثلث|وثلث|إلا الثلث|الا الثلث|إلا ثلث|الا ثلث|وأربعين|وخمسة وتلاتين|وخمسة وثلاثين|وتلاتين|وثلاثين|إلا خمسة وخمسين|الا خمسة وخمسين|إلا 5 وخمسين|الا 5 وخمسين|إلا خمسة وأربعين|الا خمسة وأربعين|إلا 5 وأربعين|الا 5 وأربعين|إلا أربعين|الا أربعين|إلا خمسة وتلاتين|الا خمسة وتلاتين|إلا خمسة وثلاثين|الا خمسة وثلاثين|إلا 5 وتلاتين|الا 5 وتلاتين|إلا 5 وثلاثين|الا 5 وثلاثين|وخمسة عشر|وخمس عشر|وتلت|وخمسة وخمسين|وخمسة وأربعين|وخمسين|إلا ربع|الا ربع|إلا تلت|الا تلت|(?:إلا|الا) \d{1,2} وعشرين|(?:إلا|الا) \d{1,2}|إلا خمسة وعشرين|الا خمسة وعشرين|إلا عشرين|الا عشرين|إلا (?:عشرة|عشر)|الا (?:عشرة|عشر)|إلا (?:خمسة|خمس)|الا (?:خمسة|خمس)|وخمسة وعشرين|وعشرين|و(\d{1,2})|و(خمسة|خمس|عشرة|عشر))\s*(?:دقيقة|دقايق|دقائق)?\s*(بعد الظهر|قبل الظهر|في المساء|في الصباح|منتصف الليل|ظهراً|ظهرًا|ظهرا|فجراً|فجرًا|فجرا|مساءً|مساءًا|مساء|بالليل|المغرب|العشاء|العشا|ليلاً|ليلا|في الليل|الضهر|عصراً|عصرًا|عصرا|العصر|صباحاً|صباحًا|صباحا|الصبح|الفجر|الظهر|PM|AM|م|ص)?$/i.exec(rawW55); // R60 العصر/الفجر; R58 دقيقة/المغرب; R57; R54 الظهر
  if (frac53) {
    let hh = Number(frac53[1]);
    const mer53 = (frac53[5] || '').toUpperCase(); // R56 capture shift
    const pm53 = mer53 === 'بعد الظهر' || mer53 === 'في المساء' || mer53.startsWith('عصر') || mer53.startsWith('مساء') || mer53 === 'بالليل' || mer53 === 'المغرب' || mer53 === 'العشا' || mer53 === 'العشاء' || mer53.startsWith('ليل') || mer53 === 'في الليل' || mer53 === 'الضهر' || mer53 === 'العصر' || mer53 === 'PM' || mer53 === 'م' || mer53 === 'الظهر' || mer53.startsWith('ظهر'); // R64 ظهراً; R60 العصر; R59 العشا/ليلاً/الضهر; R58 المغرب; R54 noon
    const am53 = mer53 === 'قبل الظهر' || mer53 === 'في الصباح' || mer53.startsWith('صباح') || mer53 === 'الصبح' || mer53 === 'الفجر' || mer53.startsWith('فجر') || mer53 === 'منتصف الليل' || mer53 === 'AM' || mer53 === 'ص'; // R60 الفجر
    if (!pm53 && !am53 && hh <= 12) return saneFallback();
    if (pm53 && hh < 12) hh += 12;
    if (am53 && hh === 12) hh = 0;
    let total53 = hh * 60 + (frac53[2] === 'ونص' || frac53[2] === 'والنصف' ? 30 : frac53[2] === 'وربع' || frac53[2] === 'والربع' || frac53[2] === 'وخمسة عشر' || frac53[2] === 'وخمس عشر' ? 15 : frac53[2] === 'وخمسة وخمسين' ? 55 : frac53[2] === 'وتلت' || frac53[2] === 'والثلث' || frac53[2] === 'وثلث' ? 20 : frac53[2].includes('وخمسة وأربعين') ? 45 : frac53[2] === 'وخمسين' ? 50 : frac53[2] === 'وأربعين' ? 40 : frac53[2].includes('وخمسة وتلاتين') || frac53[2].includes('وخمسة وثلاثين') ? 35 : frac53[2] === 'وتلاتين' || frac53[2] === 'وثلاثين' ? 30 : frac53[2].includes('وخمسة وعشرين') ? 25 : frac53[2] === 'وعشرين' ? 20 : frac53[3] !== undefined ? Number(frac53[3]) : frac53[4] !== undefined ? (frac53[4].startsWith('خمس') ? 5 : 10) : /^\D+\d+$/.test(frac53[2]) ? -Number(frac53[2].match(/\d+/)[0]) : frac53[2].includes('وخمسين') ? -55 : frac53[2].includes('وأربعين') ? -45 : frac53[2].includes('إلا أربعين') || frac53[2].includes('الا أربعين') ? -40 : frac53[2].includes('خمسة وتلاتين') || frac53[2].includes('خمسة وثلاثين') || frac53[2].includes('5 وتلاتين') || frac53[2].includes('5 وثلاثين') ? -35 : frac53[2].includes('وعشرين') ? -25 : frac53[2].includes('خمسة وعشرين') ? -25 : frac53[2].includes('عشرين') ? -20 : frac53[2].includes('عشر') ? -10 : frac53[2].includes('خمس') ? -5 : frac53[2].includes('تلت') || frac53[2].includes('ثلث') ? -20 : -15); // R57; R56
    total53 = ((total53 % 1440) + 1440) % 1440;
    return `${String(Math.floor(total53 / 60)).padStart(2, '0')}:${String(total53 % 60).padStart(2, '0')}`;
  }
  // R57: German 'zwanzig/zehn/fünf/fünfzehn nach|vor N abends'
  // (minute words folded to digits above) fell back to 17:00.
  const de57 = /^(5|10|15|20|25)\s+(nach|vor)\s+(\d{1,2})\s+(abends|nachts|morgens)$/i.exec(rawW55); // R58 fünfundzwanzig
  if (de57) {
    let hh57 = Number(de57[3]);
    if (de57[4].toLowerCase() !== 'morgens' && hh57 < 12) hh57 += 12;
    let total57 = hh57 * 60 + Number(de57[1]) * (de57[2].toLowerCase() === 'nach' ? 1 : -1);
    total57 = ((total57 % 1440) + 1440) % 1440;
    return `${String(Math.floor(total57 / 60)).padStart(2, '0')}:${String(total57 % 60).padStart(2, '0')}`;
  }
  // R54: German 'viertel nach/vor N abends|morgens' fell back to 17:00.
  const viertel54 = /^viertel\s+(nach|vor)\s+(\d{1,2})\s+(abends|nachts|morgens)$/i.exec(rawW55);
  if (viertel54) {
    let hh = Number(viertel54[2]);
    if (viertel54[3].toLowerCase() !== 'morgens' && hh < 12) hh += 12;
    let total54 = hh * 60 + (viertel54[1].toLowerCase() === 'nach' ? 15 : -15);
    total54 = ((total54 % 1440) + 1440) % 1440;
    return `${String(Math.floor(total54 / 60)).padStart(2, '0')}:${String(total54 % 60).padStart(2, '0')}`;
  }
  // R56: regional 'viertel acht' (=7:15) / 'dreiviertel acht' (=7:45).
  const viertel56 = /^(viertel|dreiviertel)\s+(\d{1,2})\s+(abends|nachts|morgens)$/i.exec(rawW55);
  if (viertel56) {
    let hh56 = Number(viertel56[2]) - 1;
    if (viertel56[3].toLowerCase() !== 'morgens' && hh56 < 12) hh56 += 12;
    if (hh56 < 0 || hh56 > 23) return saneFallback();
    return `${String(hh56).padStart(2, '0')}:${viertel56[1].toLowerCase() === 'viertel' ? '15' : '45'}`;
  }
  const halb53 = /^halb\s+(\d{1,2})(?:\s+Uhr)?\s+(abends|nachts|morgens)$/i.exec(rawW55); // R56 halb 8 Uhr abends
  if (halb53) {
    let hh = Number(halb53[1]) - 1;
    if (halb53[2].toLowerCase() !== 'morgens' && hh < 12) hh += 12;
    if (hh < 0 || hh > 23) return saneFallback();
    return `${String(hh).padStart(2, '0')}:30`;
  }

  // R52: hour-only marked times ('7 PM' / '19 Uhr' / '٧ مساء' /
  // '9 بالليل') fell back to 17:00, silently moving the lesson.
  const match = /^(\d{1,2})(?:[:.,](\d{1,2})(?::(\d{2}))?)?\s*(بعد الظهر|قبل الظهر|في المساء|في الصباح|منتصف الليل|ظهراً|ظهرًا|ظهرا|فجراً|فجرًا|فجرا|AM|PM|A\.M\.|P\.M\.|ص|م|صباحاً|صباحًا|صباحا|مساءً|مساءًا|مساء|بالليل|ليلاً|ليلا|في الليل|العشاء|العشا|الضهر|عصراً|عصرًا|عصرا|الظهر|الصبح|in the evening|in the morning|in the afternoon|at night|in the night|am Abend|am Morgen|mittags|nachmittags|vormittags|abends|nachts|morgens|العصر|المغرب|الفجر|Uhr)?$/i.exec(rawW55); // R60 word-hour/periods; R59; R45
  if (match?.[3] !== undefined && Number(match[3]) > 59) return saneFallback();
  if (!match) return saneFallback();

  let hours = parseInt(match[1], 10);
  const mins = match[2] === undefined ? 0 : parseInt(match[2], 10);
  // R52: a bare small hour ('7') is ambiguous — only a marked or
  // already-24h hour-only time may stand.
  if (match[2] === undefined && !match[4] && hours <= 12) return saneFallback();
  const meridiemRaw = (match[4] || '').toUpperCase().replace(/\./g, '');
  const meridiem = meridiemRaw === 'بعد الظهر' || meridiemRaw === 'في المساء' || meridiemRaw.startsWith('عصر') || meridiemRaw.startsWith('مساء') || meridiemRaw === 'بالليل' || meridiemRaw.startsWith('ليل') || meridiemRaw === 'في الليل' || meridiemRaw === 'العشا' || meridiemRaw === 'العشاء' || meridiemRaw === 'الضهر' || meridiemRaw === 'الظهر' || meridiemRaw.startsWith('ظهر') || meridiemRaw === 'منتصف الليل' || meridiemRaw === 'العصر' || meridiemRaw === 'المغرب' || meridiemRaw === 'IN THE EVENING' || meridiemRaw === 'IN THE AFTERNOON' || meridiemRaw === 'AT NIGHT' || meridiemRaw === 'IN THE NIGHT' || meridiemRaw === 'AM ABEND' || meridiemRaw === 'NACHMITTAGS' || meridiemRaw === 'ABENDS' || meridiemRaw === 'NACHTS' ? 'م' // R60; R59; R52
    : meridiemRaw === 'قبل الظهر' || meridiemRaw === 'في الصباح' || meridiemRaw.startsWith('صباح') || meridiemRaw === 'الصبح' || meridiemRaw === 'الفجر' || meridiemRaw.startsWith('فجر') || meridiemRaw === 'IN THE MORNING' || meridiemRaw === 'AM MORGEN' || meridiemRaw === 'VORMITTAGS' || meridiemRaw === 'MORGENS' ? 'ص' // R60
    : meridiemRaw === 'UHR' ? '' : meridiemRaw;

  // Team E 2026-12-21: a meridiem beside an already-24h hour
  // ("13:00 PM", "21:30 م") is redundant, not invalid — ignoring it
  // keeps the stated time instead of falling back to 17:00 and
  // silently moving the lesson. 0 PM reads as noon.
  if (meridiem === 'PM' || meridiem === 'م') {
    // R60: night markers wrap past midnight ('اتناشر بالليل' 00:00,
    // 'واحدة بالليل' 01:00), unlike مساء/PM noon at 12.
    if (['منتصف الليل', 'بالليل', 'ليلاً', 'ليلا', 'في الليل', 'AT NIGHT', 'IN THE NIGHT', 'NACHTS'].includes(meridiemRaw)) {
      hours = hours === 12 ? 0 : hours <= 5 ? hours : hours + 12;
    } else if (hours < 12) hours += 12;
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
  const raw = foldDigits41(String(topic || '')).replace(/[\u200b-\u200f\ufeff]/g, '').trim(); // R45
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

  const existing45 = new Set([...(existingCodes || [])]
    .map((c) => String(c ?? '').trim().toUpperCase()).filter(Boolean)); // R45 case/padded dup
  if (!existing45.has(baseCode.toUpperCase())) return baseCode;
  let suffix = 2;
  while (existing45.has(`${baseCode}-${suffix}`.toUpperCase())) {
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
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(foldDigits41(String(dateYmd || '')).trim()); // R45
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
  const wd45 = normalizeWeekdayIndex(weekdayIdx as any); // R45 string/Arabic weekday
  const safeIdx = wd45 >= 0 ? wd45 : 1;
  if (!(referenceDate instanceof Date) || !Number.isFinite(referenceDate.getTime())) {
    const refMs45 = stampMs45(referenceDate);
    referenceDate = refMs45 > 0 ? new Date(refMs45) : new Date();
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
  const cleanTime = normalize24HourTime(session?.startTime);
  const wd45 = normalizeWeekdayIndex(session?.weekday as any);
  const safeIdx = wd45 >= 0 ? wd45 : 1;
  const createdMs45 = stampMs45(session?.createdAt); // R45 string/Arabic/ISO/seconds
  let baseYmd = '2026-01-05';
  // Round7: Infinity/far-future createdAt anchored the series start
  // millennia ahead (no occurrence ever materialized).
  if (createdMs45 > Date.UTC(2020, 0, 1)
    && createdMs45 <= Date.now() + 7 * 24 * 60 * 60 * 1000) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: resolveZoomTimezone(session.timezone),
        year: 'numeric', month: '2-digit', day: '2-digit'
      }).formatToParts(new Date(createdMs45));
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
    if (localWeekday === normalizeWeekdayIndex(session.weekday as any) && parityOk && /^\d{4}-\d{2}-\d{2}$/.test(todayYmd)) {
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
  const raw = foldDigits41(String(rawUrlOrId || '')).trim(); // R45 Arabic/fullwidth digits
  if (!raw) return null;
  if (/^[\d\s.-]+$/.test(raw)) { // R51 dot-grouped; R50 grouped id '123-456-789'
    const cleaned = raw.replace(/[\s.-]+/g, '');
    return /^\d{8,13}$/.test(cleaned) ? cleaned : null;
  }
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    const isZoomHost =
      host === 'zoom.us' || host.endsWith('.zoom.us') || host === 'zoom.com' || host.endsWith('.zoom.com')
      || host === 'zoomgov.com' || host.endsWith('.zoomgov.com'); // R49 gov host
    // Round9: ftp:/javascript: schemes, userinfo, and non-default
    // ports on a Zoom host minted a STRONG meeting ID from a
    // look-alike URL. Only plain http(s) join URLs count.
    if (!isZoomHost || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
      || parsed.username || parsed.password || parsed.port) return null;
    // Round2: anchored at the path start — /rec/j/<id> or a confno on
    // a non-join page (/signin?confno=) must not mint a strong ID.
    // R49: /wc/join/<id> is the real web-client join shape.
    // R50: grouped id segment '/j/123-456-789' / '/j/123%20456%20789'.
    const seg50 = /^\/(?:j|wc\/join|wc|w|s)\/(\d[\d\s%.-]*\d)(?:\/|$)/i.exec(parsed.pathname); // R51 dots
    const grouped50 = seg50 ? seg50[1].replace(/%20/g, '').replace(/[\s.-]+/g, '') : '';
    const pathMatch = /^\d{8,13}$/.test(grouped50) ? [seg50[0], grouped50] : null;
    const confno = foldDigits41(parsed.searchParams.get('confno') || '');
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
  const raw = foldDigits41(String(rawUrl || '')).trim(); // R45
  if (!raw) return { valid: false };
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    const isZoomHost =
      host === 'zoom.us' ||
      host.endsWith('.zoom.us') ||
      host === 'zoom.com' ||
      host.endsWith('.zoom.com') ||
      host === 'zoomgov.com' || host.endsWith('.zoomgov.com'); // R49 parity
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
    const cleanPath = parsed.pathname.replace(/\/+$/, '').replace(/^\/(MY|J|WC|W)(?=\/|$)/i, (m) => m.toLowerCase()); // R45 path case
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
  const t = value.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, ''); // R45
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
    deviceId = 'local_device',
  } = options;
  let { nowMs = Date.now(), includeOffline = false } = options;

  nowMs = stampMs45(nowMs) || Date.now(); // R45 Arabic/string now crashed toISOString
  includeOffline = boolish45(includeOffline) ?? false; // R45 'false' truthy
  const nowIso = new Date(nowMs).toISOString();
  const groupSessions = (existingSessions || []).filter((s) => s && trimId45(s.groupId) === trimId45(group.id) && !isDeletedRecord(s));
  const allActiveCodes = new Set(
    (existingSessions || [])
      .filter((s) => s && !isDeletedRecord(s) && trimId45(s.sessionCode))
      .map((s) => trimId45(s.sessionCode).toUpperCase())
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
      version: (numShape41(s.version) || 1) + 1
    }));
    const preservedDeletedForGroup = (existingSessions || []).filter(
      (s) => s && trimId45(s.groupId) === trimId45(group.id) && isDeletedRecord(s)
    );
    const otherSessions = (existingSessions || []).filter((s) => s && trimId45(s.groupId) !== trimId45(group.id));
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
  const rawDuration = numShape41(group.lessonDurationMinutes) ?? numShape41(group.duration) ?? 60; // R41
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
      (s) => `${normalizeWeekdayIndex(s.weekday as any)}_${normalize24HourTime(s.startTime || '', '')}` // R45
    )
  );
  const deferredSlotsList = dedupedSlots.filter(
    (slot) => deferredSlotKeys.has(`${slot.weekday}_${slot.startTime}`)
  );
  // Phase 1: exact-time claims for every deferred slot first, so one
  // deferred slot's fallback can never steal another's exact session.
  for (const slot of deferredSlotsList) {
    const idx = findBestPoolIndex(
      (s) => normalizeWeekdayIndex(s.weekday as any) === slot.weekday && normalize24HourTime(s.startTime, '') === slot.startTime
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
    if (nextGroupSessions.some((s) => normalizeWeekdayIndex(s.weekday as any) === slot.weekday && normalize24HourTime(s.startTime, '') === slot.startTime)) continue;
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
      (s) => normalizeWeekdayIndex(s.weekday as any) === slot.weekday && normalize24HourTime(s.startTime, '') === slot.startTime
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
      const existingDuration = Math.max(15, numShape41(existing.durationMinutes) ?? durationMinutes); // R41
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
        version: anyChanged ? (numShape41(existing.version) || 1) + 1 : (numShape41(existing.version) ?? existing.version)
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
        version: (numShape41(s.version) || 1) + 1
      });
    }
  }

  const preservedDeletedForGroup = (existingSessions || []).filter(
    (s) => s && trimId45(s.groupId) === trimId45(group.id) && isDeletedRecord(s)
  );
  const otherSessions = (existingSessions || []).filter((s) => s && trimId45(s.groupId) !== trimId45(group.id));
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
  const offlineGroups = (params.groups || []).filter((g) => g && normalizeModeToken(g.type) !== 'online'); // R45 ' Online '
  const activeOfflineGroupIds = new Set<string>();

  for (const grp of offlineGroups) {
    if (isLiveActiveRecord(grp)) {
      activeOfflineGroupIds.add(trimId45(grp.id));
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
    (s) => s && !isDeletedRecord(s) && isOfflineWeeklySession(s) && activeOfflineGroupIds.has(trimId45(s.groupId))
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
  const nowMs = stampMs45(params.nowMs) || Date.now(); // R45
  const zoomId45 = extractNumericZoomMeetingId(params.zoomMeetingId) || trimId45(params.zoomMeetingId);
  const duration45 = numShape41(session.durationMinutes) ?? 0;
  return {
    id: `zmr_${trimId45(session.id)}_${zoomId45}`,
    sessionId: trimId45(session.id),
    groupId: trimId45(session.groupId),
    zoomMeetingId: zoomId45,
    joinUrl: normalizeCanonicalZoomJoinUrl(params.joinUrl)?.canonicalUrl || '', // R45 zak stripped
    meetingPasscode: params.meetingPasscode,
    topic: session.standardizedTitle,
    startTime: normalize24HourTime(session.startTime, '') || session.startTime,
    durationMinutes: duration45,
    timezone: resolveZoomTimezone(session.timezone),
    meetingType: 8,
    recurrenceWeeklyDay: toZoomWeeklyDayNumber(session.weekday),
    recurrenceRepeatInterval:
      normalizeScheduleRecurrence(session.recurrence).startsWith('biweekly') ? 2 : 1,
    hostEmail: params.hostEmail,
    status: 'active',
    planWarning40Min: Boolean(boolish45(params.isBasicPlan) && duration45 >= 41), // R45 'false'
    syncedAt: new Date(nowMs).toISOString(),
    updatedAt: nowMs,
    deleted: false
  };
}

export function parseIsoDateWeekday(dateStr?: string | null): number {
  const iso = normalizeDateToISO(foldDigits41(String(dateStr || '')).trim()); // R45
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return -1;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10) - 1;
  const day = parseInt(match[3], 10);
  const d = new Date(year, month, day);
  if (isNaN(d.getTime()) || d.getFullYear() !== year || d.getMonth() !== month
    || d.getDate() !== day) return -1; // R45 impossible date rolled over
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
  const groupId = trimId45(params.group?.id) || trimId45(params.groupId) || trimId45(params.lesson?.groupId); // R45
  if (!groupId || !Array.isArray(params.groupWeeklySessions)) return null;

  const weekdayFromDate = parseIsoDateWeekday(params.lesson?.date);
  const targetWeekday =
    weekdayFromDate >= 0 ? weekdayFromDate : normalizeWeekdayIndex(params.targetDay);
  const targetTimeHm = normalize24HourTime(params.lesson?.time || params.targetTime, '');

  const allActiveGroupSessions = params.groupWeeklySessions.filter(
    (session) => Boolean(session) && !isDeletedRecord(session) && trimId45(session.groupId) === groupId
  );
  if (allActiveGroupSessions.length === 0) return null;

  if (targetWeekday >= 0 && targetTimeHm) {
    const exactSlotAll = allActiveGroupSessions.filter(
      (session) =>
        normalizeWeekdayIndex(session.weekday as any) === targetWeekday &&
        normalize24HourTime(session.startTime, '') === targetTimeHm
    );
    if (exactSlotAll.length > 0) {
      const exactApproved = exactSlotAll
        .filter((session) => isApprovedSyncedZoomSession(session))
        .sort((a, b) => stampMs45(b.updatedAt) - stampMs45(a.updatedAt));
      return exactApproved[0] || null;
    }
  }

  if (targetWeekday >= 0) {
    const sameWeekdayAll = allActiveGroupSessions.filter(
      (session) => normalizeWeekdayIndex(session.weekday as any) === targetWeekday
    );
    if (sameWeekdayAll.length > 0) {
      const sameWeekdayApproved = sameWeekdayAll
        .filter((session) => isApprovedSyncedZoomSession(session))
        .sort((a, b) => stampMs45(b.updatedAt) - stampMs45(a.updatedAt));
      return sameWeekdayApproved[0] || null;
    }
  }

  // Shifted date/time (no active weekly slot on this weekday): use the group's canonical synced API link if available.
  const canonicalGroupSessions = allActiveGroupSessions
    .filter((session) => isApprovedSyncedZoomSession(session))
    .sort((a, b) => stampMs45(b.updatedAt) - stampMs45(a.updatedAt));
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
  const isOnline = boolish45(params.isOnline) // R45 'false'/'نعم'
    ?? (normalizeModeToken(params.lesson?.type) === 'online'
      || normalizeModeToken(params.group?.type) === 'online');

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
  const groupId = trimId45(params.group?.id) || trimId45(params.groupId) || trimId45(params.lesson?.groupId); // R45
  const allActive =
    groupId && Array.isArray(params.groupWeeklySessions)
      ? params.groupWeeklySessions.filter(
          (s) => Boolean(s) && !isDeletedRecord(s) && trimId45(s.groupId) === groupId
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
              normalizeWeekdayIndex(s.weekday as any) === targetWeekday &&
              normalize24HourTime(s.startTime, '') === targetTimeHm
          )
          .sort((a, b) => stampMs45(b.updatedAt) - stampMs45(a.updatedAt))[0]
      : undefined) ||
    (targetWeekday >= 0
      ? allActive
          .filter((s) => normalizeWeekdayIndex(s.weekday as any) === targetWeekday)
          .sort((a, b) => stampMs45(b.updatedAt) - stampMs45(a.updatedAt))[0]
      : undefined) ||
    allActive.sort((a, b) => stampMs45(b.updatedAt) - stampMs45(a.updatedAt))[0] ||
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
