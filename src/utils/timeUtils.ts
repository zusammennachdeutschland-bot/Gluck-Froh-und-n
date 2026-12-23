import { WeeklyWorkingHours, Lesson, Group, TeacherProfile } from '../types';
import { getSchoolSettings, calculatePeriodsTimings, parseTimeToMinutes } from './schoolUtils';
import { normalizeDigits } from './phoneUtils';

/**
 * Minutes since midnight for a stored time string. Review 2026-12-14
 * (#29): 12-hour forms must be honoured — "3:00 PM" / "٣:٠٠ م" is
 * 15:00, not 03:00, and "12:00 AM" / "١٢:٠٠ ص" is 00:00. The old
 * split(':') parse ignored the AM/PM (ص/م) suffix entirely, so every
 * afternoon lesson stored in 12-hour form sorted/compared as early
 * morning. 24-hour strings ("15:00") are unchanged.
 */
export const parseTime = (time: string): number => {
  if (!time) return 0;
  // Review23 round15: fullwidth colon ("17：30") validated/normalized
  // everywhere else but parseTime dropped its minutes (17:00).
  const normalized = normalizeDigits(String(time).trim()).replace(/：/g, ':');
  // Review 2026-12-16 (#16): the app itself writes the long Arabic forms
  // "مساءً" / "صباحاً" (LessonReminderModal, SmartDailySummaryWidget) —
  // the old suffix list only knew ص/م, so "3:00 مساءً" fell into the
  // split(':') fallback and parsed as 03:00. Long forms must precede
  // م/ص in the alternation or م would match first and strand "ساءً".
  const match = normalized.match(/^(\d{1,2})(?::(\d{1,2}))?(?::\d{1,2})?\s*(مساءً|مساءا|مساء|بالليل|في الليل|ظهراً|ظهرا|بعد الضهر|بعد الظهر|صباحاً|صباحا|صباح|الفجر|in the evening|at night|noon|midday|midnight|am|pm|a\.m\.|p\.m\.|ص\.?|م\.?)?$/i); // R43 dayparts
  if (!match) {
    const parts = normalized.split(':');
    const h = Math.min(23, Math.max(0, parseInt(parts[0], 10) || 0));
    const m = Math.min(59, Math.max(0, parseInt(parts[1], 10) || 0));
    return h * 60 + m;
  }
  let h = parseInt(match[1], 10) || 0;
  // #16: invalid minutes ("3:75") used to pass through as 4:15 worth of
  // minutes. Clamp like parseTimeForSort below — every caller compares,
  // sorts or formats, none can use a 75th minute.
  const m = Math.min(59, Math.max(0, parseInt(match[2] || '0', 10) || 0));
  const period = (match[3] || '').toLowerCase();
  if (period && h <= 12) {
    const isPm = period === 'pm' || period === 'p.m.' || period.startsWith('م')
      || ['بالليل', 'في الليل', 'ظهراً', 'ظهرا', 'بعد الضهر', 'بعد الظهر', 'in the evening', 'at night', 'noon', 'midday'].includes(period); // R43 R44 noon R45 midday
    if (isPm && h < 12) h += 12;
    if (!isPm && h === 12) h = 0;
  }
  return Math.min(23, h) * 60 + m;
};

/**
 * Review23 round3: is this a real clock time parseTime can honour?
 * parseTime CLAMPS corrupt input ("25:00" -> 23:00, "17:99" -> 17:59,
 * "13:00 PM" -> 13:00) — fine for sorting, but a surface that BLOCKS
 * free time / announces a current group must skip a corrupt slot
 * entirely (round2 fixed the schedule projector; booked-slot and
 * group-filter surfaces still clamped). 12-hour forms need 1-12,
 * 24-hour forms 0-23, minutes 0-59. Hour-only ("17", "5 PM") counts.
 */
export const isValidTimeString = (time?: string | null): boolean => {
  if (!time || typeof time !== 'string') return false;
  const normalized = normalizeDigits(time.trim()).replace(/：/g, ':');
  const match = normalized.match(/^(\d{1,2})(?::(\d{1,2}))?(?::(\d{1,2}))?\s*(مساءً|مساءا|مساء|بالليل|في الليل|ظهراً|ظهرا|بعد الضهر|بعد الظهر|صباحاً|صباحا|صباح|الفجر|in the evening|at night|noon|midday|midnight|am|pm|a\.m\.|p\.m\.|ص\.?|م\.?)?$/i); // R43 dayparts
  if (!match) return false;
  const h = parseInt(match[1], 10);
  const m = match[2] === undefined ? 0 : parseInt(match[2], 10);
  const s = match[3] === undefined ? 0 : parseInt(match[3], 10);
  if (m > 59 || s > 59) return false;
  // Review23 round4: "0:30 AM"/"٠:٣٠ ص" is 00:30 everywhere else
  // (normalizeTime, parseTime, schedule mirror) but read invalid
  // here, so its booked slot blocked nothing and its group was
  // never current. "0 PM" stays invalid, as in normalizeTime.
  if (match[4]) {
    const period = match[4].toLowerCase();
    const isAm = period.startsWith('a') || period.startsWith('ص') || period === 'الفجر'; // R43
    return h <= 12 && (h >= 1 || isAm);
  }
  return h <= 23;
};

/** R20-data7: parse a human numeric string — Arabic-Indic digits,
 * thousands separators ('1,500' / '1.500' / '1 500'), currency words
 * ('1500 EGP' / '١٥٠٠ جنيه'), Arabic decimal mark. Returns NaN when
 * there is no number at all. Shared by backup sanitize + AI import. */
export function parseHumanNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : NaN;
  if (typeof val !== 'string') return NaN;
  // Hang regression 2026-12-22: plain stored amounts ('150', '-400',
  // '150.50') are the overwhelmingly common input in render loops;
  // the full human-format chain below costs ~35us each. Fast path
  // only where semantics are identical: a 3-digit fraction after a
  // 1-3 digit integer part is thousands grouping below ('1.500' =
  // 1500), so those stay on the slow path.
  const plain = /^\s*([+-]?\d+)(?:\.(\d+))?\s*$/.exec(val);
  if (plain && !(plain[2] !== undefined && plain[2].length === 3 && plain[1].replace(/^[+-]/, '').length <= 3)) {
    const fast = Number(val.trim());
    return Number.isFinite(fast) ? fast : NaN;
  }
  let t = normalizeDigits(val).trim().replace(/٫/g, '.').replace(/٬/g, ',')
    .replace(/−/g, '-'); // R43: unicode minus read as +400
  t = t.replace(/(EGP|LE|جنيه|ج\.?م\.?|pounds?)/gi, '').trim();
  // R42: accounting '(400)' is -400 (read +400, flipping a finance
  // balance), underscore grouping '1_600' read 1, and a vulgar
  // fraction '400½'/'½' dropped its half / read NaN.
  let parenSign = 1;
  if (/^\(.*\)$/.test(t)) { parenSign = -1; t = t.slice(1, -1).trim(); }
  // R43: accounting trailing minus '400-'/'400.50-' read +400 (but
  // Swiss '400.-' is +400 — minus after a dot is not a sign), Swiss
  // apostrophe grouping "1'600" read 1, slash fractions '400 1/2'
  // dropped the half and bare '1/2' read 1.
  if (/\d-$/.test(t)) { parenSign = -1; t = t.slice(0, -1).trim(); }
  t = t.replace(/(?<=\d)['’](?=\d)/g, '')
    .replace(/^(\d+)\s+(\d+)\/(2|3|4|8)$/, (_m, w, num, den) => String(Number(w) + Number(num) / Number(den)))
    .replace(/^(\d+)\/(2|3|4|8)$/, (_m, num, den) => String(Number(num) / Number(den)));
  t = t.replace(/(?<=\d)_(?=\d)/g, '')
    .replace(/\s*([½¼¾⅓⅔])/g, (_m, f) => ({ '½': '.5', '¼': '.25', '¾': '.75', '⅓': '.3333333333', '⅔': '.6666666667' } as Record<string, string>)[f]);
  // R2-B 2026-12-21: space thousands ('1 500' / '1 200 000' /
  // '1 500,50') read as just the first group (1) — the lazy match
  // below stopped at the space, so an imported/sanitized payment
  // amount silently shrank to its leading digits. Collapse a space
  // that precedes a 3-digit thousands group before matching.
  t = t.replace(/(?<=\d)[\s\u00a0\u202f]+(?=\d{3}(?:[.,]\d+)?(?:\s|$|[^\d]))/g, '');
  // R20P2-4: sign may be spaced ('- 500'), scientific notation is a
  // real number ('1e3' = 1000, not 1).
  // Review23 round3: a leading-decimal amount (".5" / "٫٥") read as 5 —
  // the match must include the decimal mark before the first digit.
  const m = t.match(/([+-]?)\s*((?:\d[\d.,\s]*?|[.,]\d+))(?:[eE]([+-]?\d+))?(?![\d.,])/);
  if (!m) return NaN;
  const sign = m[1] === '-' ? -1 : 1;
  let n = m[2].replace(/\s/g, '').replace(/[.,]+$/, '');
  if (!n) return NaN;
  if (/^[.,]/.test(n)) n = `0.${n.slice(1).replace(/[.,]/g, '')}`;
  const hasDot = n.includes('.');
  const hasComma = n.includes(',');
  if (hasDot && hasComma) {
    // Last separator is the decimal mark: '1.500,50' and '1,500.50'
    // are both 1500.5.
    if (n.lastIndexOf(',') > n.lastIndexOf('.')) n = n.replace(/\./g, '').replace(',', '.');
    else n = n.replace(/,/g, '');
  } else if (hasComma) {
    if (/^\d{1,3}(,\d{3})+$/.test(n)) n = n.replace(/,/g, '');
    else if (/^\d+,\d{1,2}$/.test(n)) n = n.replace(',', '.');
    else n = n.replace(/,/g, '');
  } else if (hasDot) {
    if (/^\d{1,3}(\.\d{3})+$/.test(n)) n = n.replace(/\./g, '');
    // else a single decimal dot stands ('1.5')
  }
  const parsed = Number(n);
  if (!Number.isFinite(parsed)) return NaN;
  const exp = m[3] ? Number(m[3]) : 0;
  // Review23 round3: "1e999" overflowed to Infinity and sailed past
  // every finite check downstream (amounts, balances).
  const result = parenSign * sign * parsed * Math.pow(10, exp);
  return Number.isFinite(result) ? result : NaN;
}

export const formatTime = (minutes: number): string => {
  // Review23 round3: NaN/Infinity/negative minutes rendered
  // "NaN:NaN" / "-1:-30" into slot labels. Past-midnight ends
  // (>1440 -> "25:00") stay as-is; only unusable values clamp.
  const safe = Number.isFinite(minutes) ? Math.max(0, minutes) : 0;
  const h = Math.floor(safe / 60);
  const m = Math.floor(safe % 60);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
};

export const formatTimeDisplay = (time: string, language: string): string => {
  if (!time) return '';
  // Review23 round5: a corrupt stored time displayed as an invented
  // clock time ("25:00" -> 11:00 PM, "abc" -> 12:00 AM) in parent
  // messages, widgets and delete confirmations. No time, no label.
  if (!isValidTimeString(time)) return '';
  // #29: go through parseTime so a stored 12-hour string ("3:00 PM")
  // displays as 3 PM, not 3 AM.
  const totalMinutes = parseTime(time);
  const h24 = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  const ampm = h24 >= 12 ? (language === 'ar' ? 'م' : 'PM') : (language === 'ar' ? 'ص' : 'AM');
  const h = h24 % 12 || 12;
  return `${h}:${String(minutes).padStart(2, '0')} ${ampm}`;
};

/**
 * Review16 #17: ICS DTSTART/DTEND pair (YYYYMMDDTHHMMSS, local wall time)
 * for a stored lesson date/time. Stored times may be 12-hour ("5:00 PM",
 * "٥:٠٠ م") — the old export stripped ':' ("500 PM00") and built the end
 * from `new Date(date + 'T' + time)`, which is Invalid Date for 12-hour
 * strings, so DTEND came out as NaNNaNNaNTNaNNaN00. parseTime honours
 * AM/PM; the end rolls over midnight via the Date constructor.
 */
export const icsDateTimeRange = (
  dateStr: string,
  timeStr: string | undefined,
  durationMinutes: number
): { startDT: string; endDT: string } => {
  const base = parseLocalDate(normalizeDateToISO(dateStr) || dateStr);
  // Review23 round3: an unparseable date exported "0NaNNaNNaNTNaNNaN00"
  // into the .ics, a corrupt time ("25:00") clamped to 23:00, and a
  // negative duration ended the event before it started.
  if (Number.isNaN(base.getTime())) return { startDT: '', endDT: '' };
  // Review23 round5: a corrupt/missing time exported at an invented
  // 17:00 with alarms — the teacher's calendar rang for a lesson at
  // a time nobody set. Empty pair; both exporters skip it, exactly
  // like a dateless lesson.
  if (!isValidTimeString(timeStr)) return { startDT: '', endDT: '' };
  const startMin = parseTime(timeStr as string);
  const duration = Number.isFinite(durationMinutes) && durationMinutes > 0
    ? Math.min(1440, durationMinutes) : 60;
  const fmt = (d: Date) =>
    `${String(d.getFullYear()).padStart(4, '0')}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;
  const start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, startMin);
  const end = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, startMin + duration);
  return { startDT: fmt(start), endDT: fmt(end) };
};

export const getDayOfWeekIndex = (dateStr: string): number => {
  const d = parseLocalDate(dateStr);
  return d.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
};

const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const isValidCalendarDate = (year: number, month: number, day: number): boolean => {
  if (!Number.isInteger(year) || year < 1 || month < 1 || month > 12 || day < 1) return false;
  let maxDay = DAYS_IN_MONTH[month];
  if (month === 2 && ((year % 4 === 0 && year % 100 !== 0) || year % 400 === 0)) {
    maxDay = 29;
  }
  return day <= maxDay;
};

/**
 * Normalizes any date string (DD/MM/YYYY, YYYY-MM-DD, ISO string) into canonical YYYY-MM-DD format.
 */
const normalizeDateToISORaw = (dateStr: string): string => {
  if (!dateStr || typeof dateStr !== 'string') return '';

  // Fast path for canonical ASCII YYYY-MM-DD without allocating Date objects or running regexes
  if (
    dateStr.length === 10 &&
    dateStr.charCodeAt(4) === 45 &&
    dateStr.charCodeAt(7) === 45
  ) {
    const c0 = dateStr.charCodeAt(0) - 48;
    const c1 = dateStr.charCodeAt(1) - 48;
    const c2 = dateStr.charCodeAt(2) - 48;
    const c3 = dateStr.charCodeAt(3) - 48;
    const c5 = dateStr.charCodeAt(5) - 48;
    const c6 = dateStr.charCodeAt(6) - 48;
    const c8 = dateStr.charCodeAt(8) - 48;
    const c9 = dateStr.charCodeAt(9) - 48;
    if (
      c0 >= 0 && c0 <= 9 && c1 >= 0 && c1 <= 9 && c2 >= 0 && c2 <= 9 && c3 >= 0 && c3 <= 9 &&
      c5 >= 0 && c5 <= 9 && c6 >= 0 && c6 <= 9 && c8 >= 0 && c8 <= 9 && c9 >= 0 && c9 <= 9
    ) {
      const year = c0 * 1000 + c1 * 100 + c2 * 10 + c3;
      const month = c5 * 10 + c6;
      const day = c8 * 10 + c9;
      return isValidCalendarDate(year, month, day) ? dateStr : '';
    }
  }

  // R42: a weekday prefix ('الأحد 21/12/2026', 'Sunday 21/12/2026')
  // made the whole date unparseable — the sanitizer then overwrote
  // the real lesson date. Strip it; the numeric date still validates.
  const normalized = normalizeDigits(dateStr.trim()).replace(/^[([\]"'«»“”‘’]+/, '').replace(/[)\].،,;؛"'»«“”‘’]+$/, '').replace(/(\d)\s*(?:ميلادي|م)$/, '$1').replace(/[\u2013\u2014]/g, '-').replace(/^the\s+/i, '') // R50 quoted/ميلادي dates // R49 trailing-dot/parenthesised dates // R48 en/em-dash dates // R44 'the 21st of December'
    .replace(/^(?:يوم\s+)?(?:الأحد|الاحد|الاثنين|الإثنين|الثلاثاء|الأربعاء|الاربعاء|الخميس|الجمعة|السبت|sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sonntag|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend)[،,\s]+/i, '');
  if (!normalized) return '';
  // R55: bracket numeric dates ('21(12)2026', '21[12]2026') read ''.
  const bracket55 = normalized.replace(/(\d)[(\[{<](\d{1,2})[)\]}>](?=\d)/g, '$1/$2/');
  if (bracket55 !== normalized) return normalizeDateToISO(bracket55);
  // R56: quote/backtick ('21"12"2026') and double-separator
  // ('21::12::2026', '21..12..2026', '21--12--2026') dates read ''.
  const quote56 = normalized
    .replace(/(\d)["'`\u201c\u201d\u2018\u2019](\d{1,2})["'`\u201c\u201d\u2018\u2019](?=\d)/g, '$1/$2/')
    .replace(/(\d)(?:::|\.\.|--|\/\/)(?=\d)/g, '$1/')
    // R57: middle-dot/bullet ('21·12·2026'), guillemet ('21«12»2026')
    // and triple-separator ('21...12...2026') dates read ''.
    .replace(/(\d)[·•◦](?=\d)/g, '$1/')
    .replace(/(\d)[«‹](\d{1,2})[»›](?=\d)/g, '$1/$2/')
    .replace(/(\d)(?:\.\.\.|\/\/\/|---)(?=\d)/g, '$1/');
  if (quote56 !== normalized) return normalizeDateToISO(quote56);
  // R58: bracket-each-part ('[21][12][2026]'), CJK brackets,
  // fullwidth digits, double-underscore, same-side guillemets and
  // mixed dot/slash/dash separators read ''.
  const r58date = normalized
    .replace(/[０-９]/g, (c) => String(c.charCodeAt(0) - 0xFF10))
    .replace(/^[([\{<【〔〚]+/, '').replace(/[)\]}>】〕〛]+$/, '')
    .replace(/(\d)[)\]}>][(\[{<](?=\d)/g, '$1/')
    .replace(/(\d)[【〔〚](\d{1,2})[】〕〛](?=\d)/g, '$1/$2/')
    .replace(/(\d)(?:__|\.\.|--)(?=\d)/g, '$1/')
    .replace(/(\d)[«»](?=\d)/g, '$1/')
    .replace(/^(\d{1,2})[./-](\d{1,2})[./-](?=\d{4}(?:$|[T\s]))/, '$1/$2/');
  if (r58date !== normalized) return normalizeDateToISO(r58date);
  // R59: fraction/division/box/fullwidth slash-like separators
  // ('21⁄12⁄2026', '21／12／2026', '21‖12‖2026') read ''.
  const r59date = normalized.replace(/(\d)[\u2044\u2215\u2571\uFF0F\uFF3C\uFE73\u29F8\u27CB\u2AFD\u2016\u00A6\u2758](?=\d)/g, '$1/');
  if (r59date !== normalized) return normalizeDateToISO(r59date);
  // R60: two-dot/ellipsis/low-quote/prime/figure-dash/hyphen/minus/
  // one-dot-leader separators ('21…12…2026', '21−12−2026') read ''.
  const r60date = normalized.replace(/(\d)[\u2025\u2026\u201A\u201E\u2032\u2033\u2034\u2043\u2012\u2015\u2010\u2011\u2212\uFE63\uFF0D\u2024\u2035\u2036\u2E3A\u2E3B](?=\d)/g, '$1/');
  if (r60date !== normalized) return normalizeDateToISO(r60date);
  // R61: small/presentation comma, modifier-colon, Armenian/Ethiopic/
  // Arabic full-stop and reversed-comma separators read ''.
  const r61date = normalized.replace(/(\d)[\uFE50\uFE51\uFE10\uA789\u0589\u1362\u06D4\u2E3E\u2E41\u2E42\u2E34](?=\d)/g, '$1/');
  if (r61date !== normalized) return normalizeDateToISO(r61date);
  // R62: hyphenation-point/dot-operator/katakana/fullwidth/Syriac/
  // Mongolian/Myanmar/Khmer/Philippine/runic/two-dot/double-hyphen/
  // Armenian-hyphen/oblique-hyphen separators read ''.
  const r62date = normalized.replace(/(\d)[\u2027\u22C5\u30FB\uFF0E\uFF0C\u0701\u0702\u1803\u104A\u104B\u17D4\u1735\u1736\u16EB\u16EC\u16ED\u205A\u205D\u205E\u2E40\u058A\u1806\u2E17\u2E1A](?=\d)/g, '$1/');
  if (r62date !== normalized) return normalizeDateToISO(r62date);
  // R63: supplemental-punctuation/Vai separators read ''.
  const r63date = normalized.replace(/(\d)[\u2E0F\u2E10\u2E11\u2E12\u2E13\u2E14\u2E15\u2E16\u2E18\u2E19\u2E1B\u2E1E\u2E1F\u2E20\u2E21\u2E22\u2E23\u2E24\u2E25\u2E26\u2E27\u2E28\u2E29\u2E2A\u2E2B\u2E2C\u2E2D\u2E2E\u2E2F\u2E30\u2E31\u2E32\u2E33\u2E35\u2E36\u2E37\u2E38\u2E39\u2E3C\u2E3D\u2E44\u2E45\uA60E\uA60F\uA6F2\uA6F3](?=\d)/g, '$1/');
  if (r63date !== normalized) return normalizeDateToISO(r63date);
  // R64: Ethiopic/Tibetan/Devanagari/Armenian/Hebrew/NKo/Lisu separators read ''.
  const r64date = normalized.replace(/(\d)[\u1361\u1363\u1364\u1365\u1366\u1367\u1368\u0F0D\u0F14\u0964\u0965\u055D\u055E\u05C0\u05C3\u05C6\u07F7\u07F8\uA4F8\uA4F9\uA4FA\uA4FB\uA4FC\uA4FD\uA4FE\uA4FF](?=\d)/g, '$1/');
  if (r64date !== normalized) return normalizeDateToISO(r64date);
  // R65: Gujarati/Oriya/Malayalam/Thai/Tibetan/Myanmar/Khmer/Mongolian/
  // Limbu/Balinese/Javanese/TaiViet/Meetei separators read ''.
  const r65date = normalized.replace(/(\d)[\u0AF1\u0B70\u0D79\u0E4F\u0F08\u104F\u109E\u17D8\u1801\u1802\u1804\u1805\u1807\u1808\u1809\u180A\u1944\u1945\u1B5E\u1B5F\uA9DE\uA9DF\uAADE\uAAF0\uAAF1](?=\d)/g, '$1/');
  if (r65date !== normalized) return normalizeDateToISO(r65date);
  // R66: Gurmukhi/Gujarati/Oriya/Telugu/Malayalam/Sinhala/Thai/
  // Tibetan/Myanmar/Khmer/Mongolian/Limbu/Balinese/Cham separators read ''.
  const r66date = normalized.replace(/(\d)[\u0A76\u0AF0\u0B77\u0C77\u0D4F\u0DF4\u0E5A\u0E5B\u0F04\u0F05\u0F06\u0F07\u0F0E\u0F11\u0F12\u104C\u104D\u17D9\u17DA\u1800\u1940\u1B5D\uAA5C\uAA5D\uAA5E\uAA5F](?=\d)/g, '$1/');
  if (r66date !== normalized) return normalizeDateToISO(r66date);
  // R67: Greek/Hebrew/Arabic/Syriac/Samaritan/Devanagari/Kannada/
  // Malayalam/Balinese/Lepcha/OlChiki/Coptic/Phags-pa/Saurashtra/
  // Kayah/Rejang/Javanese/small-form separators read ''.
  const r67date = normalized.replace(/(\d)[\u0387\u055C\u05F3\u05F4\u061E\u066A\u066B\u066C\u066D\u0700\u0703\u0704\u0705\u0706\u0707\u0708\u0709\u070A\u070B\u070C\u070D\u0830\u0831\u0832\u0833\u0834\u0835\u0836\u0837\u0838\u0839\u083A\u083B\u083C\u083D\u083E\u085E\u0970\u0C84\u0D4E\u1B4B\u1B4C\u1B74\u1B75\u1B76\u1B77\u1B78\u1B79\u1B7A\u1B7B\u1B7C\u1B7D\u1C3B\u1C3C\u1C3D\u1C3E\u1C3F\u1C7E\u1C7F\u2CF9\u2CFA\u2CFB\u2CFC\uA874\uA875\uA876\uA877\uA8CE\uA8CF\uA8F8\uA8F9\uA8FA\uA92E\uA92F\uA95F\uA9C1\uA9C2\uA9C3\uA9C4\uA9C5\uA9C6\uA9C7\uA9C8\uA9C9\uA9CA\uA9CB\uA9CC\uA9CD\uFE30\uFE31\uFE32\uFE4D\uFE4E\uFE4F\uFE54\uFE55\uFE56\uFE57\uFE5F\uFE60\uFE61\uFE68](?=\d)/g, '$1/');
  if (r67date !== normalized) return normalizeDateToISO(r67date);
  // R68: Sundanese/Batak/Buginese/Tagalog/Hanunoo/Buhid/Tagbanwa/
  // TaiLe/NewTaiLue/TaiTham/TaiViet/Ogham/Glagolitic/Tifinagh/
  // Mandaic/Arabic separators read ''.
  const r68date = normalized.replace(/(\d)[\u1BAA\u1BAB\u1BAC\u1BEB\u1BEC\u1BED\u1BEE\u1BEF\u1BF0\u1BF1\u1A1E\u1A1F\u170D\u1714\u1715\u1752\u1753\u1772\u1773\u1950\u1951\u19DE\u19DF\u1A55\u1A56\u1A57\u1A58\u1A59\u1A5A\u1A5B\u1A5C\u1A5D\u1A5E\u1AA0\u1AA1\u1AA2\u1AA3\u1AA4\u1AA5\u1AA6\u1AA7\u1AA8\u1AA9\u1AAA\u1AAB\u1AAC\u1AAD\u168C\u168D\u2C70\u2D7F\u0859\u085A\u085B\u060D](?=\d)/g, '$1/');
  if (r68date !== normalized) return normalizeDateToISO(r68date);
  // R69: Phags-pa/Tibetan/Khmer/Ethiopic/Coptic/Kharoshthi
  // separators read ''.
  const r69date = normalized
    .replace(/(\d)[\uA836-\uA83F\u0F0B\u0F0C\u17D5\u17D6\u1360\u2CFD-\u2CFF](?=\d)/g, '$1/')
    .replace(/(\d)\uD802[\uDE50-\uDE5F](?=\d)/g, '$1/');
  if (r69date !== normalized) return normalizeDateToISO(r69date);
  // R70: Canadian/Balinese/Batak/Sundanese/Vai/Bamum/Meetei/TaiViet/Tibetan separators read ''.
  const r70date = normalized.replace(/(\d)[\u1427-\u1429\u166E\u1400\u1B5A-\u1B5C\u1B60\u1B7E\u1BFC-\u1BFF\u1CC0-\u1CC7\uA60D\uA6F4-\uA6F7\uABEB\uAADF\u0F09\u0F0A\u0F0F\u0F10\u0F85\u0FD0-\u0FD4\u0FD9\u0FDA](?=\d)/g, '$1/');
  if (r70date !== normalized) return normalizeDateToISO(r70date);
  // R71: Canadian/Balinese/Sundanese/Vai/Bamum/Meetei/Tibetan separators read ''.
  const r71date = normalized.replace(/(\d)[\u142A-\u142F\u1430\u166D\u166F\u1670\u1401\u1B61\u1B62\u1CC8\u1CC9\uA60C\uA6F0\uA6F1\uABEA\uABEC\uAAD8-\uAADD\u0FD5-\u0FD8\u0FDB\u0FDC](?=\d)/g, '$1/');
  if (r71date !== normalized) return normalizeDateToISO(r71date);
  // R72: Armenian/Ogham/Georgian/Ethiopic/Khmer/Balinese/Myanmar/
  // NKo/Syriac/Hebrew/Tibetan separators read ''.
  const r72date = normalized.replace(/(\d)[\u055A\u055B\u055F\u058D-\u058F\u169B\u169C\u10FB\u1390-\u1399\u17DB\u1B4E\u1B4F\u104E\u109F\u07F6\u07F9\u07FE\u07FF\u0888\u05BE\u0F13\u0F34](?=\d)/g, '$1/');
  if (r72date !== normalized) return normalizeDateToISO(r72date);
  // R73: section/dagger/reference/swung-dash/flower/Tamil/
  // supplemental-punctuation separators read ''.
  const r73date = normalized.replace(/(\d)[\u00A7\u2017\u2020\u2021\u203B\u203C\u203E\u2053\u2055\u2056\u2057\u2219\u0BFA\u2E01-\u2E0E\u2E1C\u2E1D\u2E3F\u2E43\u2E46](?=\d)/g, '$1/');
  if (r73date !== normalized) return normalizeDateToISO(r73date);
  // R74: pilcrow/triangle/asterism/bracket/caret/letterlike/ratio/
  // supplemental-punctuation separators read ''.
  const r74date = normalized.replace(/(\d)[\u00B6\u2023\u2042\u2045\u2046\u2050\u2051\u2052\u2054\u2058\u2059\u205B\u205C\u207A\u208A\u2100\u2116\u212E\u218A\u218B\u221A\u2236\u2237\u22A5\u23D0\u2E48-\u2E52](?=\d)/g, '$1/');
  if (r74date !== normalized) return normalizeDateToISO(r74date);
  // R75: tie/caret/question/bullet/low-asterisk/reversed-semicolon/
  // letterlike/math/supplemental-punctuation separators read ''.
  const r75date = normalized.replace(/(\d)[\u2040\u2041\u2047-\u204F\u2101\u2102\u2103\u2105\u2106\u2107\u2108\u2109\u210A\u2117\u2118\u2119\u211A\u211B\u211C\u211D\u211F\u2120\u2121\u2122\u2123\u2125\u2127\u2128\u2129\u212A\u212C\u212D\u212F\u2130\u2131\u2132\u2133\u2135-\u213B\u213C-\u214A\u214C-\u214F\u2189\u2190\u21D2\u2200-\u220D\u220F\u2210\u2211\u2213\u2214\u2216\u2217\u2218\u221B-\u2225\u2E53-\u2E5D](?=\d)/g, '$1/');
  if (r75date !== normalized) return normalizeDateToISO(r75date);
  // R76: space/zero-width/general-punctuation/letterlike/CJK/
  // small-form/fullwidth separators read ''.
  const r76date = normalized.replace(/(\d)[\u2000-\u200F\u201B\u201F\u2028\u2029\u202F\u2037-\u203A\u203D\u203F\u205F\u2060\uFEFF\u2104\u210B-\u2115\u211E\u2124\u2126\u212B\u2134\u214B\u3001-\u3006\u3008-\u3011\u3014-\u301F\u3030\u3036\u3037\u303B-\u303F\uFE52\uFE53\uFE58-\uFE5E\uFE62\uFE64-\uFE67\uFE69-\uFE6F\uFF01-\uFF0B\uFF1A-\uFF20\uFF3B\uFF3D-\uFF40\uFF5B-\uFF60](?=\d)/g, '$1/');
  if (r76date !== normalized) return normalizeDateToISO(r76date);
  // R77: NEL/NBSP/soft-hyphen/CGJ/ALM/ogham-space/Khmer-inherent/
  // Mongolian-vowel/bidi/isolate/ideographic-space/variation-
  // selector/specials separators read ''.
  const r77date = normalized.replace(/(\d)[\u0085\u00A0\u00AD\u034F\u061C\u1680\u17B4\u17B5\u180B-\u180E\u202A-\u202E\u2066-\u206F\u3000\uFE00-\uFE0F\uFFF0-\uFFF8\uFFFC\uFFFD](?=\d)/g, '$1/');
  if (r77date !== normalized) return normalizeDateToISO(r77date);
  // R78: Arabic-format/Arabic-extended/Mongolian-format/
  // presentation-form/interlinear/shorthand-format/musical-format/
  // tag-char separators read ''.
  const r78date = normalized.replace(/(\d)[\u0600-\u0605\u0890\u0891\u08E2\u180F\uFE18\uFFFB](?=\d)/g, '$1/')
    .replace(/(\d)(?:\uD82F[\uDCA0-\uDCA3]|\uD834[\uDD73-\uDD7A]|\uDB40[\uDC01\uDC20-\uDC7F])(?=\d)/g, '$1/');
  if (r78date !== normalized) return normalizeDateToISO(r78date);
  // R79: Arabic-end-of-text/Syriac-abbreviation/Arabic-extended/
  // presentation-form/interlinear-annotation separators and
  // Kaktovik digits (U+1D2C0-1D2D3 = 0-19) read ''.
  const r79date = normalized.replace(/(\d)[\u061D\u070F\u0897\u08E1\uFE19\uFFF9\uFFFA](?=\d)/g, '$1/')
    .replace(/\uD834[\uDEC0-\uDED3]/g, (c) => String(c.codePointAt(0)! - 0x1D2C0));
  if (r79date !== normalized) return normalizeDateToISO(r79date);
  // R164: Egyptian hieroglyph V020B U+13388 = ten
  // variant repeated additively + Z009 U+133EC = 9,
  // composites/standalone/month read ''/misread
  // (V020A/Z009 R163 already read — neighbours;
  // U+133ED stays invalid, cuneiform/Roman/fraction
  // glyphs stay ruled invalid, fraction partial stays).
  const r164date = normalized.replace(/(\u{13388}+)(\u{133EC}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 9)).replace(/(\u{13388}+)/gu, (_m: string, o: string) => String([...o].length * 10));
  if (r164date !== normalized) return normalizeDateToISO(r164date);
  // R163: Egyptian hieroglyph V020A U+13387 = ten
  // variant repeated additively + Z009 U+133EC = 9,
  // composites/standalone/month read '' (next-stroke
  // U+133ED probe invalid-by-design — swapped;
  // Z009/V020 R162 already read — neighbours;
  // cuneiform/Roman/fraction glyphs stay ruled invalid,
  // fraction partial stays).
  const r163date = normalized.replace(/(\u{13387}+)(\u{133EC}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 9)).replace(/(\u{13387}+)/gu, (_m: string, o: string) => String([...o].length * 10));
  if (r163date !== normalized) return normalizeDateToISO(r163date);
  // R162: Egyptian hieroglyph Z009 U+133EC = 9 strokes
  // repeated additively + V020 U+13386 = 10, composites/
  // standalone/month nine-strokes read '' (Z008/V020
  // R161 and Z007 R160 already read — neighbours;
  // cuneiform/Roman/fraction glyphs stay ruled invalid,
  // fraction partial stays).
  const r162date = normalized.replace(/(\u{13386}+)(\u{133EC}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 9)).replace(/(\u{133EC}+)/gu, (_m: string, o: string) => String([...o].length * 9));
  if (r162date !== normalized) return normalizeDateToISO(r162date);
  // R161: Egyptian hieroglyph Z008 U+133EB = 8 strokes
  // repeated additively + V020 U+13386 = 10, composites/
  // standalone/month eight-strokes read '' (Z007/V020
  // R160 and Z006 R159 already read — neighbours;
  // cuneiform/Roman/fraction glyphs stay ruled invalid,
  // fraction partial stays).
  const r161date = normalized.replace(/(\u{13386}+)(\u{133EB}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 8)).replace(/(\u{133EB}+)/gu, (_m: string, o: string) => String([...o].length * 8));
  if (r161date !== normalized) return normalizeDateToISO(r161date);
  // R160: Egyptian hieroglyph Z007 U+133EA = 7 strokes
  // repeated additively + V020 U+13386 = 10, composites/
  // standalone/month seven-strokes read '' (Z006/V020
  // R159 and Z005 R158 already read — neighbours;
  // cuneiform/Roman/fraction glyphs stay ruled invalid,
  // fraction partial stays).
  const r160date = normalized.replace(/(\u{13386}+)(\u{133EA}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 7)).replace(/(\u{133EA}+)/gu, (_m: string, o: string) => String([...o].length * 7));
  if (r160date !== normalized) return normalizeDateToISO(r160date);
  // R159: Egyptian hieroglyph Z006 U+133E9 = 6 strokes
  // repeated additively + V020 U+13386 = 10, composites/
  // standalone/month six-strokes read '' (Z005/V020
  // R158 and Z004 R157 already read — neighbours;
  // cuneiform/Roman/fraction glyphs stay ruled invalid,
  // fraction partial stays).
  const r159date = normalized.replace(/(\u{13386}+)(\u{133E9}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 6)).replace(/(\u{133E9}+)/gu, (_m: string, o: string) => String([...o].length * 6));
  if (r159date !== normalized) return normalizeDateToISO(r159date);
  // R158: Egyptian hieroglyph Z005 U+133E8 = 5 strokes
  // repeated additively + V020 U+13386 = 10, composites/
  // standalone/month five-strokes read '' (Z004/V020
  // R157 and Z003 R156 already read — neighbours;
  // cuneiform/Roman/fraction glyphs stay ruled invalid,
  // fraction partial stays).
  const r158date = normalized.replace(/(\u{13386}+)(\u{133E8}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 5)).replace(/(\u{133E8}+)/gu, (_m: string, o: string) => String([...o].length * 5));
  if (r158date !== normalized) return normalizeDateToISO(r158date);
  // R157: Egyptian hieroglyph Z004 U+133E7 = 4 strokes
  // repeated additively + V020 U+13386 = 10, composites/
  // standalone/month four-strokes read '' (Z003/V020
  // R156 and Z002 R155 already read — neighbours;
  // cuneiform/Roman/fraction glyphs stay ruled invalid,
  // fraction partial stays).
  const r157date = normalized.replace(/(\u{13386}+)(\u{133E7}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 4)).replace(/(\u{133E7}+)/gu, (_m: string, o: string) => String([...o].length * 4));
  if (r157date !== normalized) return normalizeDateToISO(r157date);
  // R156: Egyptian hieroglyph Z003 U+133E6 = 3 strokes
  // repeated additively + V020 U+13386 = 10, composites/
  // standalone/month three-strokes read '' (Z002/V020
  // R155 and Z001 R154 already read — neighbours;
  // cuneiform/Roman/fraction glyphs stay ruled invalid,
  // fraction partial stays).
  const r156date = normalized.replace(/(\u{13386}+)(\u{133E6}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 3)).replace(/(\u{133E6}+)/gu, (_m: string, o: string) => String([...o].length * 3));
  if (r156date !== normalized) return normalizeDateToISO(r156date);
  // R155: Egyptian hieroglyph Z002 U+133E5 = 2 strokes
  // repeated additively + V020 U+13386 = 10, composites/
  // standalone/month two-strokes read '' (Z001/V020 R154
  // and Chorasmian R153 already read — neighbours;
  // cuneiform/Roman/fraction glyphs stay ruled invalid,
  // fraction partial stays).
  const r155date = normalized.replace(/(\u{13386}+)(\u{133E5}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 2)).replace(/(\u{133E5}+)/gu, (_m: string, o: string) => String([...o].length * 2));
  if (r155date !== normalized) return normalizeDateToISO(r155date);
  // R154: Egyptian hieroglyph Z001 U+133E4 = 1 stroke
  // repeated additively + V020 U+13386 = 10, composites/
  // standalone/month ones read '' (V020/Z015 R152 and
  // Chorasmian ten/one R153 already read — neighbours;
  // cuneiform/Roman/fraction glyphs stay ruled invalid,
  // fraction partial stays).
  const r154date = normalized.replace(/(\u{13386}+)(\u{133E4}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length)).replace(/(\u{133E4}+)/gu, (_m: string, o: string) => String([...o].length));
  if (r154date !== normalized) return normalizeDateToISO(r154date);
  // R153: hieroglyph V011 U+13378/Z016 U+13404 are
  // not numeral signs, stay invalid-by-design —
  // swapped Chorasmian ten U+10FC9 repeated additively
  // + one U+10FC5, twenty U+10FCA + ones, composites
  // read ''/misread the label and month ones
  // concatenated; standalone ten/one/twenty already
  // read; hieroglyph V020/Z015 R152 already read;
  // cuneiform/Roman/fraction glyphs stay ruled
  // invalid, fraction partial stays).
  const r153date = normalized.replace(/(\u{10FC9}+|\u{10FCA})(\u{10FC5}*)/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0) === 0x10FCA ? 20 : [...t].length * 10) + [...o].length)).replace(/(?<![\u{10FC5}-\u{10FC8}])(\u{10FC5}{2,})(?![\u{10FC5}-\u{10FC8}])/gu, (_m: string, o: string) => String([...o].length));
  if (r153date !== normalized) return normalizeDateToISO(r153date);
  // R152: Egyptian hieroglyph V020 U+13386 = 10 repeated
  // additively + Z015 U+133FA = 1 stroke repeated,
  // composites/standalone read '' (probe: ruled invalid
  // in R151, superseded here; Aegean repeated already
  // read; cuneiform/Roman/fraction glyphs stay ruled
  // invalid, fraction partial stays).
  const r152date = normalized.replace(/(\u{13386}+)(\u{133FA}*)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length)).replace(/(\u{133FA}+)/gu, (_m: string, o: string) => String([...o].length));
  if (r152date !== normalized) return normalizeDateToISO(r152date);
  // R151: Aegean tens U+10110 = 10 repeated
  // additively + one U+10107, composites misread the
  // repeated tens (1011); standalone ten/one, ten+one
  // and twenty-glyph+one already read; Greek acrophonic
  // repeated already read; Egyptian hieroglyph/
  // cuneiform/Roman/fraction glyphs stay ruled invalid,
  // fraction partial stays).
  const r151date = normalized.replace(/(\u{10110}{2,})(\u{10107}*)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length));
  if (r151date !== normalized) return normalizeDateToISO(r151date);
  // R150: Samaritan/Mandaic have no numeral codepoints
  // (letters only) — swapped Greek acrophonic tens
  // U+10160-10164 = 10 repeated additively + ones
  // U+10159/1015A, composites and standalone ten/one
  // read ''; Phoenician repeated already read;
  // Samaritan/Mandaic letter/Attic drachma/Roman/
  // fraction glyphs stay ruled invalid, fraction
  // partial stays).
  const r150date = normalized.replace(/([\u{10160}-\u{10164}]+)([\u{10159}\u{1015A}]*)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length)).replace(/([\u{10159}\u{1015A}]+)/gu, (_m: string, o: string) => String([...o].length));
  if (r150date !== normalized) return normalizeDateToISO(r150date);
  // R149: Phoenician tens U+10917 = 10 repeated
  // additively + one U+10916, composites read ''/
  // misread the repeated tens; standalone ten/one,
  // ten+ones and twenty+one already read; Elymaic
  // letter/Greek acrophonic/Roman/fraction glyphs
  // stay ruled invalid, fraction partial stays).
  const r149date = normalized.replace(/(\u{10917}{2,})(\u{10916}*)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length));
  if (r149date !== normalized) return normalizeDateToISO(r149date);
  // R148: Nabataean tens U+108AD = 10 + one
  // U+108A7 repeated additively, composites misread
  // the repeated tens/ones; standalone ten/one and
  // ten+one already read; Elymaic letter/Greek
  // acrophonic/Roman/fraction glyphs stay ruled
  // invalid, fraction partial stays).
  const r148date = normalized.replace(/(\u{108AD}+)(\u{108A7}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length));
  if (r148date !== normalized) return normalizeDateToISO(r148date);
  // R147: Palmyrene tens U+1087E = 10 + one
  // U+10879 and Imperial Aramaic tens U+1085B = 10 +
  // one U+10858, both repeated additively, composites
  // misread the repeated tens/ones; standalone ten/one
  // and ten+one already read; Elymaic letter/Greek
  // acrophonic/Roman/fraction glyphs stay ruled
  // invalid, fraction partial stays).
  const r147date = normalized.replace(/(\u{1087E}+)(\u{10879}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length)).replace(/(\u{1085B}+)(\u{10858}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length));
  if (r147date !== normalized) return normalizeDateToISO(r147date);
  // R146: Elymaic has no numerals at all (letters
  // only) — swapped Hatran tens U+108FD = 10 + one
  // U+108FB, both repeated additively, composites
  // misread the repeated tens/ones; standalone Hatran
  // ten/one/five and ten+one already read; Elymaic
  // letter/Greek acrophonic/Roman/fraction glyphs stay
  // ruled invalid, fraction partial stays).
  const r146date = normalized.replace(/(\u{108FD}+)(\u{108FB}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length));
  if (r146date !== normalized) return normalizeDateToISO(r146date);
  // R145: Ancient South Arabian has no tens (only ONE
  // U+10A7D/FIFTY U+10A7E) — swapped Old Hungarian
  // tens U+10CFC = 10 + one U+10CFA, both repeated
  // additively, composites misread the tens;
  // standalone Old Hungarian ten/one/five already
  // read; Greek acrophonic/Roman/fraction glyphs stay
  // ruled invalid, fraction partial stays).
  const r145date = normalized.replace(/(\u{10CFC}+)(\u{10CFA}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length));
  if (r145date !== normalized) return normalizeDateToISO(r145date);
  // R144: Manichaean tens U+10AED/10AEE = 10/20 + one
  // U+10AEB repeated additively, composites read '' /
  // label dropped the tens; standalone Manichaean
  // tens/one/five already read; Greek acrophonic/Roman/
  // fraction glyphs stay ruled invalid, fraction
  // partial stays).
  const r144date = normalized.replace(/([\u{10AED}\u{10AEE}])(\u{10AEB}+)/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10AEC) * 10 + [...o].length));
  if (r144date !== normalized) return normalizeDateToISO(r144date);
  // R143: uncovered numeral kin (Lycian letters only,
  // no numeral codepoints — swapped Old North Arabian
  // tens U+10A9E/10A9F = 10/20 + one U+10A9D repeated
  // additively, composites read '' / label dropped the
  // tens; standalone Old North Arabian tens/one already
  // read; Greek acrophonic/Roman/fraction glyphs stay
  // ruled invalid, fraction partial stays).
  const r143date = normalized.replace(/([\u{10A9E}\u{10A9F}])(\u{10A9D}+)/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10A9D) * 10 + [...o].length));
  if (r143date !== normalized) return normalizeDateToISO(r143date);
  // R142: uncovered numeral kin (Psalter Pahlavi
  // tens U+10BAD/10BAE = 10/20 + ones
  // U+10BA9-10BAC = 1-4, one repeated additively,
  // composites read '' / label dropped the tens;
  // standalone Psalter tens/ones already read; Greek
  // acrophonic/Roman/fraction glyphs stay ruled
  // invalid, fraction partial stays).
  const r142date = normalized.replace(/([\u{10BAD}\u{10BAE}])(\u{10BA9}+|[\u{10BAA}-\u{10BAC}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10BAC) * 10 + ([...o].length > 1 || o.codePointAt(0)! === 0x10BA9 ? [...o].length : o.codePointAt(0)! - 0x10BA8)));
  if (r142date !== normalized) return normalizeDateToISO(r142date);
  // R141: uncovered numeral kin (Inscriptional
  // Pahlavi tens U+10B7C/10B7D = 10/20 + ones
  // U+10B78-10B7B = 1-4, one repeated additively,
  // composites read '' / label dropped the tens;
  // standalone Pahlavi tens/ones already read; Greek
  // acrophonic/Roman/fraction glyphs stay ruled
  // invalid, fraction partial stays).
  const r141date = normalized.replace(/([\u{10B7C}\u{10B7D}])(\u{10B78}+|[\u{10B79}-\u{10B7B}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10B7B) * 10 + ([...o].length > 1 || o.codePointAt(0)! === 0x10B78 ? [...o].length : o.codePointAt(0)! - 0x10B77)));
  if (r141date !== normalized) return normalizeDateToISO(r141date);
  // R140: uncovered numeral kin (Inscriptional
  // Parthian tens U+10B5C/10B5D = 10/20 + ones
  // U+10B58-10B5B = 1-4, one repeated additively,
  // composites read '' / label dropped the tens;
  // standalone Parthian tens/ones already read; Greek
  // acrophonic/Roman/fraction glyphs stay ruled
  // invalid, fraction partial stays).
  const r140date = normalized.replace(/([\u{10B5C}\u{10B5D}])(\u{10B58}+|[\u{10B59}-\u{10B5B}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10B5B) * 10 + ([...o].length > 1 || o.codePointAt(0)! === 0x10B58 ? [...o].length : o.codePointAt(0)! - 0x10B57)));
  if (r140date !== normalized) return normalizeDateToISO(r140date);
  // R139: uncovered numeral kin (Sogdian tens
  // U+10F52/10F53 = 10/20 + one U+10F51 repeated
  // additively and Old Sogdian tens U+10F22/10F23 =
  // 10/20 + ones U+10F1D repeated/U+10F1F=3/U+10F21=5
  // composites read '' / label dropped the tens;
  // standalone Sogdian/Old Sogdian tens/ones already
  // read; Greek acrophonic/Roman/fraction glyphs stay
  // ruled invalid, fraction partial stays).
  const r139date = normalized
    .replace(/([\u{10F52}\u{10F53}])(\u{10F51}+)/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10F51) * 10 + [...o].length))
    .replace(/([\u{10F22}\u{10F23}])(\u{10F1D}+|[\u{10F1E}-\u{10F21}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10F21) * 10 + ([...o].length > 1 || o.codePointAt(0)! === 0x10F1D ? [...o].length : o.codePointAt(0)! - 0x10F1C)));
  if (r139date !== normalized) return normalizeDateToISO(r139date);
  // R138: uncovered numeral kin (Phoenician tens
  // U+10917/10918 = 10/20 + one U+10916 repeated
  // additively composites read '' / label dropped the
  // tens; standalone Phoenician tens/ones already read;
  // Greek acrophonic/Roman/fraction glyphs stay ruled
  // invalid, fraction partial stays).
  const r138date = normalized.replace(/([\u{10917}\u{10918}])(\u{10916}+)/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10916) * 10 + [...o].length));
  if (r138date !== normalized) return normalizeDateToISO(r138date);
  // R137: uncovered numeral kin (Nabataean tens
  // U+108AD/108AE = 10/20 + ones U+108A7-108AC =
  // 1/2/3/3/4/5 composites dropped the tens to a wrong
  // day / label read ''; standalone Nabataean tens/ones
  // already read; Greek acrophonic/Roman/fraction glyphs
  // stay ruled invalid, fraction partial stays).
  const r137date = normalized.replace(/([\u{108AD}\u{108AE}])([\u{108A7}-\u{108AC}])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const one = cp === 0x108AB ? 4 : cp === 0x108AC ? 5 : cp - 0x108A6 > 3 ? 3 : cp - 0x108A6; return String((t.codePointAt(0)! - 0x108AC) * 10 + one); });
  if (r137date !== normalized) return normalizeDateToISO(r137date);
  // R136: uncovered numeral kin (Imperial Aramaic tens
  // U+1085B/1085C = 10/20 + ones U+10858-1085A = 1-3 and
  // Hatran tens U+108FD/108FE = 10/20 + ones U+108FB/108FC
  // = 1/5 composites dropped the tens to a wrong day /
  // label read ''; standalone Aramaic/Hatran tens/ones
  // already read; Greek acrophonic/Roman/fraction glyphs
  // stay ruled invalid, fraction partial stays).
  const r136date = normalized.replace(/([\u{1085B}\u{1085C}])([\u{10858}-\u{1085A}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1085A) * 10 + (o.codePointAt(0)! - 0x10857))).replace(/([\u{108FD}\u{108FE}])([\u{108FB}\u{108FC}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x108FC) * 10 + (o.codePointAt(0)! === 0x108FB ? 1 : 5)));
  if (r136date !== normalized) return normalizeDateToISO(r136date);
  // R135: uncovered numeral kin (Palmyrene tens
  // U+1087E/1087F = 10/20 + ones U+10879-1087D = 1-5
  // composites read '' / label dropped the tens;
  // standalone Palmyrene tens/ones already read;
  // Greek acrophonic/Roman/fraction glyphs stay ruled
  // invalid, fraction partial stays).
  const r135date = normalized.replace(/([\u{1087E}\u{1087F}])([\u{10879}-\u{1087D}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1087D) * 10 + (o.codePointAt(0)! - 0x10878)));
  if (r135date !== normalized) return normalizeDateToISO(r135date);
  // R134: uncovered numeral kin (Kharoshthi tens
  // U+10A44/10A45 = 10/20 + ones U+10A40-10A43 = 1-4
  // composites read '' / label dropped the tens;
  // standalone Kharoshthi tens/ones already read R92;
  // out-of-range, Greek acrophonic/Roman/fraction glyphs
  // stay ruled invalid).
  const r134date = normalized.replace(/([\u{10A44}\u{10A45}])([\u{10A40}-\u{10A43}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10A43) * 10 + (o.codePointAt(0)! - 0x10A3F)));
  if (r134date !== normalized) return normalizeDateToISO(r134date);
  // R133: uncovered numeral kin (Indic Siyaq tens
  // U+1EC7A-1EC7C = 10/20/30 + prefixed ones 3-9
  // U+1ECA5-1ECAB composites dropped the tens to a
  // wrong day / label read ''; tens+prefixed 1/2
  // already read R132; out-of-range, Greek
  // acrophonic/Roman/fraction glyphs stay ruled invalid).
  const r133date = normalized.replace(/([\u{1EC7A}-\u{1EC7C}])([\u{1ECA5}-\u{1ECAB}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1EC79) * 10 + (o.codePointAt(0)! - 0x1ECA2)));
  if (r133date !== normalized) return normalizeDateToISO(r133date);
  // R132: uncovered numeral kin (Indic Siyaq tens
  // U+1EC7A-1EC7C = 10/20/30 + prefixed ones
  // U+1ECA3/1ECA4 = 1/2 composites read '' / dropped the
  // tens to a wrong day; standalone tens/prefixed ones
  // already read; out-of-range, Greek acrophonic/Roman/
  // fraction glyphs stay ruled invalid).
  const r132date = normalized.replace(/([\u{1EC7A}-\u{1EC7C}])([\u{1ECA3}\u{1ECA4}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1EC79) * 10 + (o.codePointAt(0)! - 0x1ECA2)));
  if (r132date !== normalized) return normalizeDateToISO(r132date);
  // R131: uncovered numeral kin (Indic Siyaq tens
  // U+1EC7A-1EC7C = 10/20/30 + alternate ones
  // U+1ECB1/1ECB2 = 1/2 composites read '' / dropped the
  // tens to a wrong day; standalone tens/alt ones already
  // read; out-of-range, Greek acrophonic/Roman/fraction
  // glyphs stay ruled invalid).
  const r131date = normalized.replace(/([\u{1EC7A}-\u{1EC7C}])([\u{1ECB1}\u{1ECB2}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1EC79) * 10 + (o.codePointAt(0)! - 0x1ECB0)));
  if (r131date !== normalized) return normalizeDateToISO(r131date);
  // R130: uncovered numeral kin next after Ottoman Siyaq
  // tens+ones (Ottoman Siyaq alternate ten U+1ED37 = 10 +
  // alternate ones U+1ED2F-1ED36 = 2-9 / regular ones, and
  // Ottoman tens + alternate ones composites dropped the
  // ten to a wrong day / month read ''; standalone alt
  // ten/ones already read; out-of-range, Greek
  // acrophonic/Roman/fraction glyphs stay ruled invalid).
  const r130date = normalized.replace(/(?:([\u{1ED37}])([\u{1ED01}-\u{1ED09}\u{1ED2F}-\u{1ED36}])|([\u{1ED0A}-\u{1ED0C}])([\u{1ED2F}-\u{1ED36}]))/gu, (_m: string, at: string, ao: string, t: string, o: string) => { const one = (c: string) => { const cp = c.codePointAt(0)!; return cp >= 0x1ED2F ? cp - 0x1ED2D : cp - 0x1ED00; }; return String(at ? 10 + one(ao) : (t.codePointAt(0)! - 0x1ED09) * 10 + one(o)); });
  if (r130date !== normalized) return normalizeDateToISO(r130date);
  // R129: uncovered numeral kin next after Indic Siyaq
  // (Ottoman Siyaq tens U+1ED0A-1ED0C = 10/20/30 +
  // Ottoman Siyaq ones U+1ED01-1ED09 = 1-9 composites
  // dropped the tens to a wrong day / month read '';
  // standalone ones already read; out-of-range, Greek
  // acrophonic/Roman/fraction glyphs stay ruled invalid).
  const r129date = normalized.replace(/([\u{1ED0A}-\u{1ED0C}])([\u{1ED01}-\u{1ED09}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1ED09) * 10 + (o.codePointAt(0)! - 0x1ED00)));
  if (r129date !== normalized) return normalizeDateToISO(r129date);
  // R128: uncovered numeral kin next after Mende Kikakui
  // (Indic Siyaq tens U+1EC7A-1EC7C = 10/20/30 + Indic
  // Siyaq ones U+1EC71-1EC79 = 1-9 composites dropped
  // the tens to a wrong day / month read ''; standalone
  // tens/ones already read; out-of-range, Greek
  // acrophonic/Roman/fraction glyphs stay ruled invalid).
  const r128date = normalized.replace(/([\u{1EC7A}-\u{1EC7C}])([\u{1EC71}-\u{1EC79}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1EC79) * 10 + (o.codePointAt(0)! - 0x1EC70)));
  if (r128date !== normalized) return normalizeDateToISO(r128date);
  // R127: uncovered numeral kin next after Rumi
  // (Mende Kikakui digit + combining teens U+1E8D0 =
  // +10 and digit + combining tens U+1E8D1 = x10 +
  // digit composites read '' / dropped the tens to a
  // wrong day; standalone digits already read;
  // out-of-range, Greek acrophonic/Roman/fraction
  // glyphs stay ruled invalid).
  const r127date = normalized
    .replace(/([\u{1E8C7}-\u{1E8CF}])\u{1E8D1}([\u{1E8C7}-\u{1E8CF}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1E8C6) * 10 + (o.codePointAt(0)! - 0x1E8C6)))
    .replace(/([\u{1E8C7}-\u{1E8CF}])\u{1E8D0}/gu, (_m: string, o: string) => String(10 + (o.codePointAt(0)! - 0x1E8C6)))
    .replace(/([\u{1E8C7}-\u{1E8CF}])\u{1E8D1}/gu, (_m: string, t: string) => String((t.codePointAt(0)! - 0x1E8C6) * 10));
  if (r127date !== normalized) return normalizeDateToISO(r127date);
  // R126: uncovered numeral kin next after Coptic Epact
  // (Rumi tens U+10E69-10E6B = 10/20/30 + Rumi ones
  // U+10E60-10E68 = 1-9 composites read '' / dropped the
  // tens to a wrong day; standalone tens/ones already
  // read; out-of-range, Greek acrophonic/Roman/fraction
  // glyphs stay ruled invalid).
  const r126date = normalized.replace(/([\u{10E69}-\u{10E6B}])([\u{10E60}-\u{10E68}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10E68) * 10 + (o.codePointAt(0)! - 0x10E5F)));
  if (r126date !== normalized) return normalizeDateToISO(r126date);
  // R125: uncovered numeral kin next after Meroitic
  // Cursive (Coptic Epact tens U+102EA-102EC = 10/20/30 +
  // Coptic Epact ones U+102E1-102E9 = 1-9 composites read
  // '' / dropped the tens to a wrong day; standalone
  // tens/ones already read; out-of-range, Greek
  // acrophonic/Roman/fraction glyphs stay ruled invalid).
  const r125date = normalized.replace(/([\u{102EA}-\u{102EC}])([\u{102E1}-\u{102E9}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x102E9) * 10 + (o.codePointAt(0)! - 0x102E0)));
  if (r125date !== normalized) return normalizeDateToISO(r125date);
  // R124: uncovered numeral kin next after Bhaiksuki
  // (Meroitic Cursive tens U+109C9-109CB = 10/20/30 +
  // Meroitic ones U+109C0-109C8 = 1-9 composites read
  // '' / dropped the tens to a wrong day; standalone
  // tens/ones already read; out-of-range, Greek
  // acrophonic/Roman/fraction glyphs stay ruled invalid).
  const r124date = normalized.replace(/([\u{109C9}-\u{109CB}])([\u{109C0}-\u{109C8}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x109C8) * 10 + (o.codePointAt(0)! - 0x109BF)));
  if (r124date !== normalized) return normalizeDateToISO(r124date);
  // R123: uncovered numeral kin (Bhaiksuki tens
  // U+11C63-11C65 = 10/20/30 + Bhaiksuki ones
  // U+11C5A-11C62 = 1-9 composites dropped the tens to a
  // wrong day / month read ''; standalone tens/ones
  // already read; out-of-range, Greek acrophonic/Roman/
  // fraction glyphs stay ruled invalid).
  const r123date = normalized.replace(/([\u{11C63}-\u{11C65}])([\u{11C5A}-\u{11C62}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x11C62) * 10 + (o.codePointAt(0)! - 0x11C59)));
  if (r123date !== normalized) return normalizeDateToISO(r123date);
  // R122: uncovered numeral kin (Warang Citi tens
  // U+118EA-118EC = 10/20/30 + Warang Citi ones
  // U+118E1-118E9 = 1-9 composites read '' / dropped
  // the tens to a wrong day; standalone tens/ones
  // already read; out-of-range, Greek acrophonic/Roman/
  // fraction glyphs stay ruled invalid).
  const r122date = normalized.replace(/([\u{118EA}-\u{118EC}])([\u{118E1}-\u{118E9}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x118E9) * 10 + (o.codePointAt(0)! - 0x118E0)));
  if (r122date !== normalized) return normalizeDateToISO(r122date);
  // R121: uncovered numeral kin (Sinhala archaic tens
  // U+111EA-111EC = 10/20/30 + Sinhala archaic ones
  // U+111E1-111E9 = 1-9 composites dropped the tens to a
  // wrong day / month read ''; standalone tens/ones
  // already read; out-of-range, Greek acrophonic/Roman/
  // fraction glyphs stay ruled invalid).
  const r121date = normalized.replace(/([\u{111EA}-\u{111EC}])([\u{111E1}-\u{111E9}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x111E9) * 10 + (o.codePointAt(0)! - 0x111E0)));
  if (r121date !== normalized) return normalizeDateToISO(r121date);
  // R80: Osmanya/Brahmi/Sora/Chakma/Sharada/Khudawadi/Newa/
  // Tirhuta/Modi/Takri/Ahom/Warang/Dives/Bhaiksuki/Masaram/
  // Gunjala/Kawi digits and Sinhala archaic digits (1-9) read ''.
  const r80date = normalized
    .replace(/[\u{104A0}-\u{104A9}\u{11066}-\u{1106F}\u{110F0}-\u{110F9}\u{11136}-\u{1113F}\u{111D0}-\u{111D9}\u{112F0}-\u{112F9}\u{11450}-\u{11459}\u{114D0}-\u{114D9}\u{11650}-\u{11659}\u{116C0}-\u{116C9}\u{11730}-\u{11739}\u{118E0}-\u{118E9}\u{11950}-\u{11959}\u{11C50}-\u{11C59}\u{11D50}-\u{11D59}\u{11DA0}-\u{11DA9}\u{11F50}-\u{11F59}]/gu, (c) => { const cp = c.codePointAt(0)!; const base = [0x104A0, 0x11066, 0x110F0, 0x11136, 0x111D0, 0x112F0, 0x11450, 0x114D0, 0x11650, 0x116C0, 0x11730, 0x118E0, 0x11950, 0x11C50, 0x11D50, 0x11DA0, 0x11F50].find((b) => cp >= b && cp <= b + 9)!; return String(cp - base); })
    .replace(/[\u{111E1}-\u{111E9}]/gu, (c) => String(c.codePointAt(0)! - 0x111E0));
  if (r80date !== normalized) return normalizeDateToISO(r80date);
  // R120: uncovered numeral kin (Brahmi tens
  // U+1105B-1105D = 10/20/30 + Brahmi ones U+11052-1105A
  // = 1-9 composites read '' / dropped to a wrong day;
  // out-of-range, Greek acrophonic/Roman/fraction
  // glyphs stay ruled invalid).
  const r120date = normalized.replace(/([\u{1105B}-\u{1105D}])([\u{11052}-\u{1105A}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1105A) * 10 + (o.codePointAt(0)! - 0x11051)));
  if (r120date !== normalized) return normalizeDateToISO(r120date);
  // R119: uncovered numeral kin (Aegean tens
  // U+10110-10112 = 10/20/30 + Aegean ones U+10107-1010F
  // = 1-9 composites dropped the tens to a wrong day /
  // month read ''; out-of-range, Greek acrophonic/Roman/
  // fraction glyphs stay ruled invalid).
  const r119date = normalized.replace(/([\u{10110}-\u{10112}])([\u{10107}-\u{1010F}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1010F) * 10 + (o.codePointAt(0)! - 0x10106)));
  if (r119date !== normalized) return normalizeDateToISO(r119date);
  // R118: uncovered numeral kin (Ethiopic tens
  // U+1372-1374 = 10/20/30 + Ethiopic ones U+1369-1371
  // = 1-9 composites read '' / dropped to a wrong day;
  // ፴+፮ out-of-range, Greek acrophonic/Roman/fraction
  // glyphs stay ruled invalid).
  const r118date = normalized.replace(/([\u1372-\u1374])([\u1369-\u1371])/g, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1371) * 10 + (o.codePointAt(0)! - 0x1368)));
  if (r118date !== normalized) return normalizeDateToISO(r118date);
  // R117: uncovered numeral kin (Suzhou tens + tag-digit
  // ones U+E0031-E0039 = 1-9 composites read '' / dropped
  // to a wrong day; 〺+tag-six out-of-range, Greek
  // acrophonic/Roman/fraction glyphs stay ruled invalid).
  const r117date = normalized.replace(/([〸〹〺])([\u{E0031}-\u{E0039}])/gu, (_m: string, t: string, o: string) => String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + (o.codePointAt(0)! - 0xE0030)));
  if (r117date !== normalized) return normalizeDateToISO(r117date);
  // R116: uncovered numeral kin (Suzhou tens + combining
  // Devanagari ones U+A8E1-A8E9 = 1-9 composites read
  // '' / dropped to a wrong day; 〺+devanagari-six
  // out-of-range, Greek acrophonic/Roman/fraction glyphs
  // stay ruled invalid).
  const r116date = normalized.replace(/([〸〹〺])([\uA8E1-\uA8E9])/g, (_m: string, t: string, o: string) => String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + (o.codePointAt(0)! - 0xA8E0)));
  if (r116date !== normalized) return normalizeDateToISO(r116date);
  // R115: uncovered numeral kin (Suzhou tens + Grantha
  // combining ones U+11367-1136C = 1-6 composites read
  // '' / dropped to a wrong day; 〺+grantha-six
  // out-of-range, Greek acrophonic/Roman/fraction glyphs
  // stay ruled invalid).
  const r115date = normalized.replace(/([〸〹〺])([\u{11367}-\u{1136C}])/gu, (_m: string, t: string, o: string) => String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + (o.codePointAt(0)! - 0x11366)));
  if (r115date !== normalized) return normalizeDateToISO(r115date);
  // R113: uncovered numeral kin (Suzhou tens + Nabataean/
  // Hatran/Pahlavi/OldPermic/Mahajani/Siddham/Marchen
  // ones composites read ''; 〺+nabataean-nine
  // out-of-range, 百/Roman/fraction glyphs stay ruled
  // invalid).
  const r113date = normalized.replace(/([〸〹〺])([\u{10881}-\u{10889}\u{108E1}-\u{108E9}\u{10B61}-\u{10B69}\u{10351}-\u{10359}\u{11151}-\u{11159}\u{11591}-\u{11599}\u{11C71}-\u{11C79}])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const one = cp - [0x10880, 0x108E0, 0x10B60, 0x10350, 0x11150, 0x11590, 0x11C70].find((b) => cp > b && cp <= b + 9)!; return String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + one); });
  if (r113date !== normalized) return normalizeDateToISO(r113date);
  // R112: uncovered numeral kin (Suzhou tens + Elbasan/
  // CaucasianAlbanian/Vithkuqi/LinearA/Cypriot/
  // ImperialAramaic/Palmyrene ones composites read '';
  // 〺+elbasan-nine out-of-range, 百/Roman/fraction
  // glyphs stay ruled invalid).
  const r112date = normalized.replace(/([〸〹〺])([\u{10501}-\u{10509}\u{10531}-\u{10539}\u{10571}-\u{10579}\u{10601}-\u{10609}\u{10801}-\u{10809}\u{10841}-\u{10849}\u{10861}-\u{10869}])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const one = cp - [0x10500, 0x10530, 0x10570, 0x10600, 0x10800, 0x10840, 0x10860].find((b) => cp > b && cp <= b + 9)!; return String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + one); });
  if (r112date !== normalized) return normalizeDateToISO(r112date);
  // R111: uncovered numeral kin (Suzhou tens + Javanese/
  // Cham/Meetei/Mro/BassaVah/PahawHmong/Osmanya ones
  // composites read ''; 〺+javanese-nine out-of-range,
  // 百/Roman/fraction glyphs stay ruled invalid).
  const r111date = normalized.replace(/([〸〹〺])([\uA981-\uA989\uAA01-\uAA09\uABC1-\uABC9\u{16A41}-\u{16A49}\u{16AD1}-\u{16AD9}\u{16B01}-\u{16B09}\u{10481}-\u{10489}])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const one = cp - [0xA980, 0xAA00, 0xABC0, 0x16A40, 0x16AD0, 0x16B00, 0x10480].find((b) => cp > b && cp <= b + 9)!; return String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + one); });
  if (r111date !== normalized) return normalizeDateToISO(r111date);
  // R110: uncovered numeral kin (Suzhou tens + Buginese/
  // TaiLe/TaiTham/Balinese/Sundanese/Lepcha/KayahLi ones
  // composites read '' / dropped to a wrong day; 〺+
  // buginese-nine out-of-range, 百/Roman/fraction glyphs
  // stay ruled invalid).
  const r110date = normalized.replace(/([〸〹〺])([\u1A01-\u1A09\u1951-\u1959\u1A41-\u1A49\u1B01-\u1B09\u1B81-\u1B89\u1C01-\u1C09\uA921-\uA929])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const one = cp - [0x1A00, 0x1950, 0x1A40, 0x1B00, 0x1B80, 0x1C00, 0xA920].find((b) => cp > b && cp <= b + 9)!; return String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + one); });
  if (r110date !== normalized) return normalizeDateToISO(r110date);
  // R109: uncovered numeral kin (Suzhou tens + Rejang/
  // Tagalog/Hanunoo/Buhid/Tagbanwa/Rumi/Indic-Siyaq-alt/
  // Ottoman-Siyaq-alt ones composites read '' / dropped
  // to a wrong day; 〺+rejang-nine out-of-range, 百/Roman/
  // fraction glyphs stay ruled invalid).
  const r109date = normalized.replace(/([〸〹〺])([\uA931-\uA939\u1711-\u1719\u1731-\u1739\u1751-\u1759\u1771-\u1779\u{10E60}-\u{10E68}\u{1ECB1}\u{1ECB2}\u{1ED2F}-\u{1ED36}])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const one = cp >= 0x1ED2F ? cp - 0x1ED2D : cp - [0xA930, 0x1710, 0x1730, 0x1750, 0x1770, 0x10E5F, 0x1ECB0].find((b) => cp > b && cp <= b + 9)!; return String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + one); });
  if (r109date !== normalized) return normalizeDateToISO(r109date);
  // R101: uncovered numeral kin (Suzhou tens + CJK/
  // formal/Arabic-Indic ones composites 〸一/〹一/〺一
  // read '' / dropped to a wrong day; 〺九
  // out-of-range, 百/Roman/fraction glyphs stay
  // ruled invalid).
  const r101date = normalized.replace(/([〸〹〺])([壹貳參肆伍陸柒捌玖一二三四五六七八九1-9١-٩])/g, (_m: string, t: string, o: string) => String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + ('壹貳參肆伍陸柒捌玖一二三四五六七八九123456789١٢٣٤٥٦٧٨٩'.indexOf(o) % 9 + 1)));
  if (r101date !== normalized) return normalizeDateToISO(r101date);
  // R100: uncovered numeral kin (Suzhou tens
  // composites 〸〡/〹〡/〺〡 read '' / dropped to a
  // wrong day; 〺〩 out-of-range, 百/Roman/fraction
  // glyphs stay ruled invalid).
  const r100date = normalized.replace(/([〸〹〺])([〡〢〣〤〥〦〧〨〩])/g, (_m: string, t: string, o: string) => String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + ('〡〢〣〤〥〦〧〨〩'.indexOf(o) + 1)));
  if (r100date !== normalized) return normalizeDateToISO(r100date);
  // R99: uncovered numeral kin (one+plain-ten
  // composites 一十/一十一/壹十一 read '' / dropped
  // to a wrong day; 肆十一 out-of-range, 百/Roman/
  // fraction glyphs stay ruled invalid).
  const r99date = normalized.replace(/[壹一]十([壹貳參肆伍陸柒捌玖一二三四五六七八九1-9])?/g, (_m: string, o?: string) => String(10 + (o ? ('壹貳參肆伍陸柒捌玖一二三四五六七八九123456789'.indexOf(o) % 9 + 1) : 0)));
  if (r99date !== normalized) return normalizeDateToISO(r99date);
  // R81: Lepcha/Ol Chiki/Vai/Saurashtra/Kayah Li/Javanese/
  // Myanmar Tai Laing/Tai Tham hora+tham/Meetei/Nag Mundari
  // (U+1E4F0, not Tai Yo)/Segmented digits read ''.
  const r81date = normalized
    .replace(/[\u{1C40}-\u{1C49}\u{1C50}-\u{1C59}\u{A620}-\u{A629}\u{A8D0}-\u{A8D9}\u{A900}-\u{A909}\u{A9D0}-\u{A9D9}\u{A9F0}-\u{A9F9}\u{1A80}-\u{1A89}\u{1A90}-\u{1A99}\u{ABF0}-\u{ABF9}\u{1E4F0}-\u{1E4F9}\u{1FBF0}-\u{1FBF9}]/gu, (c) => { const cp = c.codePointAt(0)!; const base = [0x1C40, 0x1C50, 0xA620, 0xA8D0, 0xA900, 0xA9D0, 0xA9F0, 0x1A80, 0x1A90, 0xABF0, 0x1E4F0, 0x1FBF0].find((b) => cp >= b && cp <= b + 9)!; return String(cp - base); });
  if (r81date !== normalized) return normalizeDateToISO(r81date);
  // R82: Hanifi Rohingya/Adlam/Mro/Tangsa/Pahawh/Medefaidrin/
  // Nyiakeng/Wancho/Cham/Balinese/Sundanese/Limbu/New Tai Lue/
  // Mathematical digits read ''. (Garay/Yezidi/Arabic-math have
  // no digits; Siyaq/Mende are non-positional.)
  const r82date = normalized
    .replace(/[\u{10D30}-\u{10D39}\u{1E950}-\u{1E959}\u{16A60}-\u{16A69}\u{16AC0}-\u{16AC9}\u{16B50}-\u{16B59}\u{16E80}-\u{16E89}\u{1E140}-\u{1E149}\u{1E2F0}-\u{1E2F9}\u{AA50}-\u{AA59}\u{1B50}-\u{1B59}\u{1BB0}-\u{1BB9}\u{1946}-\u{194F}\u{19D0}-\u{19D9}\u{1D7CE}-\u{1D7D7}\u{1D7D8}-\u{1D7E1}\u{1D7E2}-\u{1D7EB}\u{1D7EC}-\u{1D7F5}\u{1D7F6}-\u{1D7FF}]/gu, (c) => { const cp = c.codePointAt(0)!; const base = [0x10D30, 0x1E950, 0x16A60, 0x16AC0, 0x16B50, 0x16E80, 0x1E140, 0x1E2F0, 0xAA50, 0x1B50, 0x1BB0, 0x1946, 0x19D0, 0x1D7CE, 0x1D7D8, 0x1D7E2, 0x1D7EC, 0x1D7F6].find((b) => cp >= b && cp <= b + 9)!; return String(cp - base); });
  if (r82date !== normalized) return normalizeDateToISO(r82date);
  // R83: Coptic epact (U+102E1-102E9 = 1-9)/Circled (+zero
  // U+24EA)/Parenthesized/Digit-full-stop/Dingbat circled
  // (+negative zero U+24FF)/Double circled/Superscript/
  // Subscript digits read ''. (Greek acrophonic/Roman are
  // non-positional.)
  const r83date = normalized
    .replace(/[\u{102E1}-\u{102E9}\u2460-\u2468\u24EA\u2474-\u247C\u2488-\u2490\u2776-\u277E\u2780-\u2788\u278A-\u2792\u24F5-\u24FD\u24FF\u2070\u00B9\u00B2\u00B3\u2074-\u2079\u2080-\u2089]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp === 0x24EA || cp === 0x24FF || cp === 0x2070) return '0'; if (cp === 0x00B9) return '1'; if (cp === 0x00B2) return '2'; if (cp === 0x00B3) return '3'; const r = [[0x102E1, 1], [0x2460, 1], [0x2474, 1], [0x2488, 1], [0x2776, 1], [0x2780, 1], [0x278A, 1], [0x24F5, 1], [0x2074, 4], [0x2080, 0]].find(([lo, v]) => cp >= lo && cp <= lo + 9 - v)!; return String(cp - r[0] + r[1]); });
  if (r83date !== normalized) return normalizeDateToISO(r83date);
  // R84: every remaining Unicode Nd set (NKo/Devanagari/
  // Bengali/Gurmukhi/Gujarati/Oriya/Tamil/Telugu/Kannada/
  // Malayalam/Sinhala Lith/Thai/Lao/Tibetan/Myanmar/
  // Myanmar Shan/Khmer/Mongolian) and Counting rod
  // unit/tens digits (U+1D360-1D371 = 1-9,1-9) read ''.
  // (Vulgar/Number-Forms fractions and Rumi are not
  // positional date digits.)
  const r84date = normalized.replace(/[\u07C0-\u07C9\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F\u0DE6-\u0DEF\u0E50-\u0E59\u0ED0-\u0ED9\u0F20-\u0F29\u1040-\u1049\u1090-\u1099\u17E0-\u17E9\u1810-\u1819\u{1D360}-\u{1D371}]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp >= 0x1D360) return String(cp <= 0x1D368 ? cp - 0x1D360 + 1 : cp - 0x1D369 + 1); const base = [0x07C0, 0x0966, 0x09E6, 0x0A66, 0x0AE6, 0x0B66, 0x0BE6, 0x0C66, 0x0CE6, 0x0D66, 0x0DE6, 0x0E50, 0x0ED0, 0x0F20, 0x1040, 0x1090, 0x17E0, 0x1810].find((b) => cp >= b && cp <= b + 9)!; return String(cp - base); });
  if (r84date !== normalized) return normalizeDateToISO(r84date);
  // R85: remaining additive numeral unit signs (Aegean
  // U+10107-1010F, Ethiopic U+1369-1371, Brahmi number
  // signs U+11052-1105A, Kharoshthi U+10A40-10A43,
  // Imperial Aramaic U+10858-1085A, Palmyrene
  // U+10879-1087D = 1-9/1-4/1-3/1-5; Hatran
  // U+108FB=1/U+108FC=5) read ''. (Ancient Greek
  // acrophonic is currency fractions with duplicate
  // values and Nabataean has no Unicode number signs —
  // not positional date digits.)
  const r85date = normalized.replace(/[\u{10107}-\u{1010F}\u1369-\u1371\u{11052}-\u{1105A}\u{10A40}-\u{10A43}\u{10858}-\u{1085A}\u{10879}-\u{1087D}\u{108FB}\u{108FC}]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp === 0x108FB) return '1'; if (cp === 0x108FC) return '5'; const lo = [0x10107, 0x1369, 0x11052, 0x10A40, 0x10858, 0x10879].find((b) => cp >= b && cp <= b + 8)!; return String(cp - lo + 1); });
  if (r85date !== normalized) return normalizeDateToISO(r85date);
  // R86: remaining additive/other numeral systems
  // (Hangzhou/Meroitic Cursive/Bhaiksuki number/Mende
  // Kikakui 1-9, Nabataean incl. duplicate FOUR/Old
  // Sogdian 1-5, Chorasmian/Parthian/Pahlavi/Psalter
  // 1-4, Phoenician/Medefaidrin alternate 1-3, Old
  // Persian 1-2, Old Italic/Manichaean/Old Hungarian
  // 1/5, Old South/North Arabian/Sogdian/New Tai Lue
  // Tham 1 only, Mayan/CJK ideographic/digit-comma
  // 0-9) read ''.
  const r86date = normalized.replace(/[\u3021-\u3029\u{109C0}-\u{109C8}\u{11C5A}-\u{11C62}\u{1E8C7}-\u{1E8CF}\u{108A7}-\u{108AC}\u{10F1D}-\u{10F21}\u{10FC5}-\u{10FC8}\u{10B58}-\u{10B5B}\u{10B78}-\u{10B7B}\u{10BA9}-\u{10BAC}\u{16E94}-\u{16E96}\u{103D1}\u{103D2}\u{10916}\u{1091A}\u{1091B}\u{10320}\u{10321}\u{10AEB}\u{10AEC}\u{10CFA}\u{10CFB}\u{10A7D}\u{10A9D}\u{10F51}\u19DA\u{1D2E0}-\u{1D2F3}\u3007\u4E00\u4E8C\u4E09\u56DB\u4E94\u516D\u4E03\u516B\u4E5D\u{1F100}-\u{1F10C}]/gu, (c) => { const cp = c.codePointAt(0)!; const cjk = '〇一二三四五六七八九'.indexOf(c); if (cjk >= 0) return String(cjk); if (cp >= 0x1D2E0 && cp <= 0x1D2F3) return String(cp - 0x1D2E0); if (cp >= 0x1F100 && cp <= 0x1F10C) return String(cp <= 0x1F101 || cp >= 0x1F10B ? 0 : cp - 0x1F101); if (cp === 0x108AB) return '4'; if (cp === 0x108AC) return '5'; if (cp === 0x10916) return '1'; if (cp === 0x1091A) return '2'; if (cp === 0x1091B) return '3'; if ([0x10320, 0x10AEB, 0x10CFA, 0x10A7D, 0x10A9D, 0x10F51, 0x19DA].includes(cp)) return '1'; if ([0x10321, 0x10AEC, 0x10CFB].includes(cp)) return '5'; const r = [[0x3021, 9], [0x109C0, 9], [0x11C5A, 9], [0x1E8C7, 9], [0x108A7, 4], [0x10F1D, 5], [0x10FC5, 4], [0x10B58, 4], [0x10B78, 4], [0x10BA9, 4], [0x16E94, 3], [0x103D1, 2]].find(([lo, max]) => cp >= lo && cp <= lo + max - 1)!; return String(cp - r[0] + 1); });
  if (r86date !== normalized) return normalizeDateToISO(r86date);
  // R87: uncovered numeral systems (Khmer Lek Attak
  // U+17F0-17F9 = 0-9, ideographic annotation
  // U+3192-3195 = 1-4, parenthesized/circled ideograph
  // U+3220-3229/U+3280-3289 = 1-9, ideographic tally
  // U+1D372-1D376 = 1-5, Indic Siyaq U+1EC71-1EC79 and
  // prefixed U+1ECA3-1ECAB = 1-9, alternate
  // U+1ECB1-1ECB2 = 1-2, Ottoman Siyaq U+1ED01-1ED09
  // = 1-9) read ''. (Telugu fraction digits and Rumi
  // stay non-positional as ruled before.)
  const r87date = normalized.replace(/[\u17F0-\u17F9\u3192-\u3195\u3220-\u3229\u3280-\u3289\u{1D372}-\u{1D376}\u{1EC71}-\u{1EC79}\u{1ECA3}-\u{1ECAB}\u{1ECB1}\u{1ECB2}\u{1ED01}-\u{1ED09}]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp >= 0x17F0 && cp <= 0x17F9) return String(cp - 0x17F0); const r = [[0x3192, 4], [0x3220, 10], [0x3280, 10], [0x1D372, 5], [0x1EC71, 9], [0x1ECA3, 9], [0x1ECB1, 2], [0x1ED01, 9]].find(([lo, max]) => cp >= lo && cp <= lo + max - 1)!; return String(cp - r[0] + 1); });
  if (r87date !== normalized) return normalizeDateToISO(r87date);
  // R88: uncovered numeral kin (Bamum U+A6E6-A6EF =
  // 1-9,0, Greek zero U+1018A, Cuneiform numeric series
  // ASH/DISH/U/GESH2/GESHU/SHAR2/SHARU/BURU/BAN2/ESHE3
  // incl. variant forms, tally U+1D377/U+1D378 = 1/5,
  // Ottoman Siyaq alternate U+1ED2F-1ED36 = 2-9, and the
  // remaining Nd sets U+10D40/U+116D0/U+116DA/U+11BF0/
  // U+11DE0/U+16130/U+16D70/U+1CCF0 = 0-9 plus
  // U+1E5F1-1E5FA = 1-9,0) read ''. (Roman/acrophonic/
  // Rumi/Telugu-fraction stay non-positional as ruled.)
  const r88date = normalized.replace(/[\uA6E6-\uA6EF\u{1018A}\u{10D40}-\u{10D49}\u{116D0}-\u{116E3}\u{11BF0}-\u{11BF9}\u{11DE0}-\u{11DE9}\u{12400}-\u{12431}\u{12434}-\u{12459}\u{12469}-\u{1246E}\u{16130}-\u{16139}\u{16D70}-\u{16D79}\u{1CCF0}-\u{1CCF9}\u{1D377}\u{1D378}\u{1E5F1}-\u{1E5FA}\u{1ED2F}-\u{1ED36}]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp === 0x1018A) return '0'; if (cp >= 0xA6E6 && cp <= 0xA6EF) return String(cp === 0xA6EF ? 0 : cp - 0xA6E5); if (cp === 0x1D377) return '1'; if (cp === 0x1D378) return '5'; if (cp >= 0x1ED2F && cp <= 0x1ED36) return String(cp - 0x1ED2D); if (cp >= 0x1E5F1 && cp <= 0x1E5FA) return String(cp === 0x1E5FA ? 0 : cp - 0x1E5F0); const nd = [0x10D40, 0x116D0, 0x116DA, 0x11BF0, 0x11DE0, 0x16130, 0x16D70, 0x1CCF0].find((b) => cp >= b && cp <= b + 9); if (nd !== undefined) return String(cp - nd); if (cp >= 0x12423) { if (cp >= 0x12469) return String(cp - 0x12465); return '23345678912334512334533444467778899992345612344552312'[cp - 0x12423 - (cp > 0x12433 ? 2 : 0)]; } const r = [[0x12400, 2, 8], [0x12408, 3, 7], [0x1240F, 4, 6], [0x12415, 1, 9], [0x1241E, 1, 5]].find(([lo, , max]) => cp >= lo && cp <= lo + max - 1)!; return String(cp - r[0] + r[1]); });
  if (r88date !== normalized) return normalizeDateToISO(r88date);
  // R89: enclosed multi-digit numerals (circled
  // U+2469-2473, parenthesized U+247D-2487, full-stop
  // U+2491-249B = 10-20, negative circled U+24EB-24F4
  // = 11-20, double/dingbat/ideograph ten U+24FE/
  // U+277F/U+2789/U+2793/U+3229/U+3289, black-square
  // tens U+3248-324F = 10-80, circled U+3251-325F =
  // 21-35 and U+32B1-32BF = 36-50) read ''.
  const r89date = normalized.replace(/[\u2469-\u2473\u247D-\u2487\u2491-\u249B\u24EB-\u24F4\u24FE\u277F\u2789\u2793\u3248-\u324F\u3251-\u325F\u32B1-\u32BF]/g, (c) => { const cp = c.codePointAt(0)!; if (cp >= 0x3248 && cp <= 0x324F) return String((cp - 0x3247) * 10); const r = [[0x2469, 10, 0x2473], [0x247D, 10, 0x2487], [0x2491, 10, 0x249B], [0x24EB, 11, 0x24F4], [0x3251, 21, 0x325F], [0x32B1, 36, 0x32BF]].find(([lo, , hi]) => cp >= lo && cp <= hi); return r ? String(cp - r[0] + r[1]) : '10'; });
  if (r89date !== normalized) return normalizeDateToISO(r89date);
  // R90: uncovered numeral kin (Hangzhou tens
  // U+3038-303A = 10/20/30, telegraph months
  // U+32C0-32CB = 1-12, telegraph days U+33E0-33FE
  // = 1-31, annotation ordinals U+3199-319C = 1-4,
  // circled zero with slash U+1F10D = 0) read ''.
  const r90date = normalized.replace(/[\u3038-\u303A\u32C0-\u32CB\u33E0-\u33FE\u3199-\u319C\u{1F10D}]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp === 0x1F10D) return '0'; if (cp >= 0x3038 && cp <= 0x303A) return String((cp - 0x3037) * 10); const r = [[0x32C0, 1, 0x32CB], [0x33E0, 1, 0x33FE], [0x3199, 1, 0x319C]].find(([lo, , hi]) => cp >= lo && cp <= hi)!; return String(cp - r[0] + r[1]); });
  if (r90date !== normalized) return normalizeDateToISO(r90date);
  // R91: uncovered numeral kin (additive tens/hundreds:
  // Ethiopic U+1372-137C, Aegean U+10110-10119, Coptic
  // epact U+102EA-102F3, Brahmi U+1105B-11065, Sinhala
  // archaic U+111EA-111F4, Warang Citi U+118EA-118F2,
  // Bhaiksuki U+11C63-11C6B, Meroitic U+109C9-109CF
  // tens, Medefaidrin U+16E8A-16E93 = 10-19, runic
  // U+16EE-16F0 = 17-19, Tamil U+0BF0-0BF2, Malayalam
  // U+0D70-0D72, Pahawh U+16B5B-16B5D, Ahom
  // U+1173A-1173B) read ''.
  const r91date = normalized.replace(/[\u1372-\u137C\u0BF0-\u0BF2\u0D70-\u0D72\u16EE-\u16F0\u{10110}-\u{10119}\u{102EA}-\u{102F3}\u{109C9}-\u{109CF}\u{1105B}-\u{11065}\u{111EA}-\u{111F4}\u{1173A}\u{1173B}\u{118EA}-\u{118F2}\u{11C63}-\u{11C6B}\u{16B5B}-\u{16B5D}\u{16E8A}-\u{16E93}]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp >= 0x16E8A && cp <= 0x16E93) return String(cp - 0x16E8A + 10); if (cp >= 0x16EE && cp <= 0x16F0) return String(cp - 0x16EE + 17); const fixed: Record<number, number> = { 0x137B: 100, 0x137C: 10000, 0x10119: 100, 0x102F3: 100, 0x11064: 100, 0x11065: 1000, 0x111F3: 100, 0x111F4: 1000, 0x0BF0: 10, 0x0BF1: 100, 0x0BF2: 1000, 0x0D70: 10, 0x0D71: 100, 0x0D72: 1000, 0x16B5B: 10, 0x16B5C: 100, 0x16B5D: 10000, 0x1173A: 10, 0x1173B: 20 }; if (fixed[cp] !== undefined) return String(fixed[cp]); const lo = [0x1372, 0x10110, 0x102EA, 0x109C9, 0x1105B, 0x111EA, 0x118EA, 0x11C63].find((b) => cp >= b && cp <= b + 8)!; return String((cp - lo + 1) * 10); });
  if (r91date !== normalized) return normalizeDateToISO(r91date);
  // R92: uncovered numeral kin (Aramaic/Palmyrene/
  // Nabataean/Hatran/Phoenician/Kharoshthi/Old North
  // Arabian/Old Persian/Parthian/Pahlavi/Psalter
  // Pahlavi/Old Sogdian/Chorasmian tens+hundreds,
  // Indic Siyaq U+1EC7A-1EC83, Ottoman Siyaq alt ten
  // U+1ED37; Greek acrophonic/Roman stay ruled out)
  // read ''.
  const r92date = normalized.replace(/[\u{103D3}-\u{103D5}\u{1085B}-\u{1085F}\u{1087E}\u{1087F}\u{108AD}-\u{108AF}\u{108FD}-\u{108FF}\u{10917}-\u{10919}\u{10A44}-\u{10A47}\u{10A9E}\u{10A9F}\u{10B5C}-\u{10B5F}\u{10B7C}-\u{10B7F}\u{10BAD}-\u{10BAF}\u{10F22}-\u{10F25}\u{10FC9}-\u{10FCB}\u{1EC7A}-\u{1EC83}\u{1ED37}]/gu, (c) => String(({ 0x1085B: 10, 0x1085C: 20, 0x1085D: 100, 0x1085E: 1000, 0x1085F: 10000, 0x1087E: 10, 0x1087F: 20, 0x108AD: 10, 0x108AE: 20, 0x108AF: 100, 0x108FD: 10, 0x108FE: 20, 0x108FF: 100, 0x10917: 10, 0x10918: 20, 0x10919: 100, 0x10A44: 10, 0x10A45: 20, 0x10A46: 100, 0x10A47: 1000, 0x10A9E: 10, 0x10A9F: 20, 0x103D3: 10, 0x103D4: 20, 0x103D5: 100, 0x10B5C: 10, 0x10B5D: 20, 0x10B5E: 100, 0x10B5F: 1000, 0x10B7C: 10, 0x10B7D: 20, 0x10B7E: 100, 0x10B7F: 1000, 0x10BAD: 10, 0x10BAE: 20, 0x10BAF: 100, 0x10F22: 10, 0x10F23: 20, 0x10F24: 30, 0x10F25: 100, 0x10FC9: 10, 0x10FCA: 20, 0x10FCB: 100, 0x1EC7A: 10, 0x1EC7B: 20, 0x1EC7C: 30, 0x1EC7D: 40, 0x1EC7E: 50, 0x1EC7F: 60, 0x1EC80: 70, 0x1EC81: 80, 0x1EC82: 90, 0x1EC83: 100, 0x1ED37: 10 } as Record<number, number>)[c.codePointAt(0)!]));
  if (r92date !== normalized) return normalizeDateToISO(r92date);
  // R98: uncovered numeral kin (digit+formal-ten
  // composites 一拾一/二拾/二拾一/三拾一 read ''
  // / dropped to a wrong day; 四拾一 out-of-range,
  // 百/Roman/fraction glyphs stay ruled invalid).
  const r98date = normalized.replace(/([壹貳參肆伍陸柒捌玖一二三四五六七八九1-9])拾([壹貳參肆伍陸柒捌玖一二三四五六七八九1-9])?/g, (_m: string, t: string, o?: string) => String((('壹貳參肆伍陸柒捌玖一二三四五六七八九123456789'.indexOf(t) % 9 + 1) * 10) + (o ? ('壹貳參肆伍陸柒捌玖一二三四五六七八九123456789'.indexOf(o) % 9 + 1) : 0)));
  if (r98date !== normalized) return normalizeDateToISO(r98date);
  // R97: uncovered numeral kin (CJK formal-ten
  // composites 拾壹/卄一/念一/廿一/卅一/丗一 read ''
  // / dropped to a wrong day; 百/Roman/fraction
  // glyphs stay ruled invalid) read ''.
  const r97date = normalized.replace(/([拾卄念廿卅丗])([壹貳參肆伍陸柒捌玖一二三四五六七八九1-9])/g, (_m: string, t: string, o: string) => String((({ '拾': 10, '卄': 20, '念': 20, '廿': 20, '卅': 30, '丗': 30 } as Record<string, number>)[t]) + ('壹貳參肆伍陸柒捌玖一二三四五六七八九123456789'.indexOf(o) % 9 + 1)));
  if (r97date !== normalized) return normalizeDateToISO(r97date);
  // R93: uncovered numeral kin (Rumi digits/tens/
  // hundreds U+10E60-10E7A, Sogdian ten/twenty/
  // hundred, Old Hungarian ten/fifty/hundred/
  // thousand, Old South Arabian fifty, Manichaean
  // ten/twenty/hundred, Old Italic ten/fifty, CJK
  // formal 拾/廿/卅/卌/佰/仟/萬; Roman stays ruled
  // non-positional) read ''.
  const r93date = normalized.replace(/[\u{10E60}-\u{10E7A}\u{10F52}-\u{10F54}\u{10CFC}-\u{10CFF}\u{10A7E}\u{10AED}-\u{10AEF}\u{10322}\u{10323}\u62FE\u5EFF\u5345\u534C\u4F70\u4EDF\u842C]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp >= 0x10E60 && cp <= 0x10E68) return String(cp - 0x10E5F); if (cp >= 0x10E69 && cp <= 0x10E71) return String((cp - 0x10E68) * 10); if (cp >= 0x10E72 && cp <= 0x10E7A) return String((cp - 0x10E71) * 100); return String(({ 0x10F52: 10, 0x10F53: 20, 0x10F54: 100, 0x10CFC: 10, 0x10CFD: 50, 0x10CFE: 100, 0x10CFF: 1000, 0x10A7E: 50, 0x10AED: 10, 0x10AEE: 20, 0x10AEF: 100, 0x10322: 10, 0x10323: 50, 0x62FE: 10, 0x5EFF: 20, 0x5345: 30, 0x534C: 40, 0x4F70: 100, 0x4EDF: 1000, 0x842C: 10000 } as Record<number, number>)[cp]); });
  if (r93date !== normalized) return normalizeDateToISO(r93date);
  // R94: uncovered numeral kin (CJK formal digits
  // 壹-玖 + 念/卄 twenty + 丗 thirty, combining
  // Devanagari digits U+A8E0-A8E9, combining Grantha
  // digits U+11366-1136C, tag digits U+E0030-E0039;
  // Roman/Greek acrophonic stay ruled non-positional)
  // read '' (formal digits dropped to a wrong day in
  // labels).
  const r94date = normalized.replace(/[\u58F9\u8CB3\u53C3\u8086\u4F0D\u9678\u67D2\u634C\u7396\u5FF5\u5344\u4E17\u{A8E0}-\u{A8E9}\u{11366}-\u{1136C}\u{E0030}-\u{E0039}]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp >= 0xA8E0 && cp <= 0xA8E9) return String(cp - 0xA8E0); if (cp >= 0x11366 && cp <= 0x1136C) return String(cp - 0x11366); if (cp >= 0xE0030 && cp <= 0xE0039) return String(cp - 0xE0030); return String(({ 0x58F9: 1, 0x8CB3: 2, 0x53C3: 3, 0x8086: 4, 0x4F0D: 5, 0x9678: 6, 0x67D2: 7, 0x634C: 8, 0x7396: 9, 0x5FF5: 20, 0x5344: 20, 0x4E17: 30 } as Record<number, number>)[cp]); });
  if (r94date !== normalized) return normalizeDateToISO(r94date);
  // R96: uncovered numeral kin (CJK composites
  // 十一-二十九 read '' / dropped to a wrong day,
  // keycap 🔟 ten; fraction glyphs stay invalid)
  // read ''.
  const r96date = normalized
    .replace(/([23\u4E8C\u4E09])?\u5341([1-9\u4E00-\u4E5D])?/g, (_m: string, t?: string, o?: string) => String((t ? ({ '2': 2, '3': 3, '\u4E8C': 2, '\u4E09': 3 } as Record<string, number>)[t] : 1) * 10 + (o ? '123456789\u4E00\u4E8C\u4E09\u56DB\u4E94\u516D\u4E03\u516B\u4E5D'.indexOf(o) % 9 + 1 : 0)))
    .replace(/\u{1F51F}/gu, '10');
  if (r96date !== normalized) return normalizeDateToISO(r96date);
  // R95: uncovered numeral kin (Braille digits,
  // die faces U+2680-2685 dropped to a wrong day,
  // keycap digit sequences, CJK 十 ten; 百 hundred
  // and Roman/acrophonic stay ruled non-positional)
  // read ''.
  const r95date = normalized
    .replace(/[\u2801\u2803\u2809\u2819\u2811\u280B\u281B\u2813\u280A\u281A\u2680-\u2685\u5341]/gu, (c) => String(({ 0x2801: 1, 0x2803: 2, 0x2809: 3, 0x2819: 4, 0x2811: 5, 0x280B: 6, 0x281B: 7, 0x2813: 8, 0x280A: 9, 0x281A: 0, 0x5341: 10 } as Record<number, number>)[c.codePointAt(0)!] ?? (c.codePointAt(0)! - 0x267F)))
    .replace(/(\d)\uFE0F?\u20E3/g, '$1');
  if (r95date !== normalized) return normalizeDateToISO(r95date);

  // R20-data8: a full ISO timestamp WITH a zone designator is an instant,
  // not a wall date — slicing its UTC date shifted Cairo-evening lessons
  // a day back. Convert through Date so the local (Cairo) calendar day wins.
  // Zone-less datetimes keep the wall-date behaviour below.
  if (/^\d{4}-\d{1,2}-\d{1,2}[T ]\d{1,2}:\d{2}/.test(normalized) && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)) {
    const instant = new Date(normalized.replace(' ', 'T'));
    if (!Number.isNaN(instant.getTime())) return formatLocalDate(instant);
    return '';
  }

  // R20-data8: German DD.MM.YYYY and DD-MM-YYYY (booklet/manual entry)
  // used to fall through to '' and the sanitizer overwrote the real date.
  const deMatch = normalized.match(/^(\d{1,2})\s*[.\\\-_ |,;:~*+=#@&%!،^$?؛؟]\s*(\d{1,2})\s*[.\\\-_ |,;:~*+=#@&%!،^$?؛؟]\s*(\d{4})(?:$|[T\s])/); // R51 tilde/star/plus // R46 underscore/space R47 pipe/comma R50 backslash/semicolon/colon/spaced numeric (colon date read 2026-01-01 via Date fallback)
  if (deMatch) {
    // R47: US order ('12.21.2026') — month slot >12 can only be the day.
    const swap47 = Number(deMatch[2]) > 12 && Number(deMatch[1]) <= 12;
    const day = Number(swap47 ? deMatch[2] : deMatch[1]); const month = Number(swap47 ? deMatch[1] : deMatch[2]); const year = Number(deMatch[3]);
    if (!isValidCalendarDate(year, month, day)) return '';
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const dmMatch = normalized.match(/^(\d{1,2})\s*[/\\|,;:~*+=#@&%!،^$?؛؟]\s*(\d{1,2})\s*[/\\|,;:~*+=#@&%!،^$?؛؟]\s*(\d{4})(?:$|[T\s])/); // R51 // R47 pipe/comma R50 backslash/semicolon/colon/spaced
  // Round11: year-first slash/dot ("2026/12/21", "2026.12.21") only
  // parsed via the engine Date fallback below — explicit, validated.
  const isoMatch = normalized.match(/^(\d{4})\s*[./\\\-_ |,;:~*+=#@&%!،^$?؛؟]\s*(\d{1,2})\s*[./\\\-_ |,;:~*+=#@&%!،^$?؛؟]\s*(\d{1,2})(?:$|[T\s])/); // R51 // R46 R47 pipe/comma R50 backslash/semicolon/colon/spaced
  const match = dmMatch
    // R47: US order ('12/21/2026') — month slot >12 can only be the day.
    ? (Number(dmMatch[2]) > 12 && Number(dmMatch[1]) <= 12
      ? { year: Number(dmMatch[3]), month: Number(dmMatch[1]), day: Number(dmMatch[2]) }
      : { year: Number(dmMatch[3]), month: Number(dmMatch[2]), day: Number(dmMatch[1]) })
    : isoMatch
      ? { year: Number(isoMatch[1]), month: Number(isoMatch[2]), day: Number(isoMatch[3]) }
      : null;

  if (match) {
    const { year, month, day } = match;
    if (!isValidCalendarDate(year, month, day)) {
      return '';
    }
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  // R42: month-name dates ('21 ديسمبر 2026', '21. Dezember 2026',
  // 'Dec 21, 2026') and 2-digit years ('21/12/26') read '' — a
  // recorded lesson/payment date vanished in sanitize/due math.
  const MONTH42: Record<string, number> = {
    'يناير': 1, 'فبراير': 2, 'مارس': 3, 'أبريل': 4, 'ابريل': 4, 'مايو': 5, 'يونيو': 6,
    'يوليو': 7, 'أغسطس': 8, 'اغسطس': 8, 'سبتمبر': 9, 'أكتوبر': 10, 'اكتوبر': 10,
    'نوفمبر': 11, 'ديسمبر': 12, 'كانون الثاني': 1, 'شباط': 2, 'آذار': 3, 'نيسان': 4,
    'أيار': 5, 'حزيران': 6, 'تموز': 7, 'آب': 8, 'أيلول': 9, 'تشرين الأول': 10,
    'تشرين الثاني': 11, 'كانون الأول': 12,
    january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7,
    august: 8, september: 9, october: 10, november: 11, december: 12,
    jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9,
    oct: 10, nov: 11, dec: 12,
    januar: 1, februar: 2, 'märz': 3, maerz: 3, mai: 5, juni: 6, juli: 7,
    oktober: 10, dezember: 12, 'mär': 3, okt: 10, dez: 12,
    // R46: Roman-numeral months ('21/XII/2026') read ''.
    i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12,
  };
  const monthAlt = Object.keys(MONTH42).sort((a, b) => b.length - a.length)
    .map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  // R43: ordinal ('21st December'), month-first Arabic with comma
  // ('ديسمبر 21، 2026'), comma before the year and 2-digit years
  // ('21 Dec 26') all read ''.
  // R45: slash/dot/dash separators ('21/Dec/2026', '21.Dez.2026',
  // '٢١/ديسمبر/٢٠٢٦') and year-first ('2026/Dec/21') read ''.
  const nameMatch = normalized.match(new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\.?[\\s./-]+(?:of\\s+|من\\s+)?(${monthAlt})\\.?[,،]?[\\s./-]+'?(\\d{2,4})(?:$|[T\\s])`, 'i'))
    || normalized.match(new RegExp(`^(${monthAlt})\\.?[\\s./-]+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?[,،]?[\\s./-]+'?(\\d{2,4})(?:$|[T\\s])`, 'i')) // R44 of/the/apostrophe-year
    || (() => { const yf = normalized.match(new RegExp(`^(\\d{4})[\\s./-]+(${monthAlt})\\.?[\\s./-]+(\\d{1,2})(?:st|nd|rd|th)?(?:$|[T\\s])`, 'i')); return yf ? [yf[0], yf[3], yf[2], yf[1]] as unknown as RegExpMatchArray : null; })();
  if (nameMatch) {
    const dayFirst = /^\d/.test(nameMatch[1]);
    const day = Number(dayFirst ? nameMatch[1] : nameMatch[2]);
    const month = MONTH42[(dayFirst ? nameMatch[2] : nameMatch[1]).toLowerCase()];
    const yy = Number(nameMatch[3]);
    const year = nameMatch[3].length === 2 ? (yy <= 69 ? 2000 + yy : 1900 + yy) : yy;
    if (!month || !isValidCalendarDate(year, month, day)) return '';
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  const shortYear = normalized.match(/^(\d{1,2})\s*[/.\\\-_ |,;:~*+=#@&%!،^$?؛؟]\s*(\d{1,2})\s*[/.\\\-_ |,;:~*+=#@&%!،^$?؛؟]\s*(\d{2})(?:$|[T\s])/); // R51 // R46 R47 pipe/comma R50 backslash/semicolon/colon/spaced
  if (shortYear) {
    const swap47 = Number(shortYear[2]) > 12 && Number(shortYear[1]) <= 12; // R47 US '12/21/26'
    const day = Number(swap47 ? shortYear[2] : shortYear[1]); const month = Number(swap47 ? shortYear[1] : shortYear[2]);
    const yy = Number(shortYear[3]);
    const year = yy <= 69 ? 2000 + yy : 1900 + yy;
    if (!isValidCalendarDate(year, month, day)) return '';
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  // R47: compact YYYYMMDD ('20261221') read '' — validated, never sliced blind.
  const compact47 = normalized.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact47) {
    const year = Number(compact47[1]); const month = Number(compact47[2]); const day = Number(compact47[3]);
    return isValidCalendarDate(year, month, day)
      ? `${compact47[1]}-${compact47[2]}-${compact47[3]}` : '';
  }

  // Preserve compatibility with other parseable date formats without slicing arbitrary text.
  const parsed = new Date(normalized);
  if (!Number.isNaN(parsed.getTime())) return formatLocalDate(parsed);
  return '';
};

// Hang regression 2026-12-22: non-ISO stored dates ('21/12/2026')
// cost ~49us of synthetic-round regex chains per call and this is
// called in loops over lessons/payments (490 call sites) on every
// startup recompute. Pure string->string, dates repeat heavily:
// bounded memo. Canonical ISO already fast-paths inside the raw fn.
const normalizeDateToISOCache = new Map<string, string>();
export const normalizeDateToISO = (dateStr: string): string => {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const hit = normalizeDateToISOCache.get(dateStr);
  if (hit !== undefined) return hit;
  const value = normalizeDateToISORaw(dateStr);
  if (normalizeDateToISOCache.size >= 4096) normalizeDateToISOCache.clear();
  normalizeDateToISOCache.set(dateStr, value);
  return value;
};


/**
 * Safely parses a 'YYYY-MM-DD' or 'DD/MM/YYYY' date string into a local Date object at 00:00:00 local time.
 * Prevents UTC timezone shifting and handles Arabic/Eastern numerals.
 */
export const parseLocalDate = (dateStr: string): Date => {
  // R20-data8: unknown date must NOT read as today (dateless lessons
  // appeared in today's lists / due math). Invalid Date compares false
  // everywhere, so callers naturally exclude it.
  if (!dateStr) return new Date(NaN);
  const iso = normalizeDateToISO(dateStr);
  const parts = iso.split('-');
  if (parts.length === 3 && parts[0]) {
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const d = parseInt(parts[2], 10);
    if (y && m && d) return new Date(y, m - 1, d);
  }
  return new Date(NaN);
};

/**
 * Safely formats a Date object into 'YYYY-MM-DD' using local time components.
 * Prevents toISOString() UTC backward/forward day shifts.
 */
export const formatLocalDate = (date: Date = new Date()): string => {
  // Review23 round5: an invalid Date stamped "NaN-NaN-NaN" as a
  // stored date. '' is the honest no-date every caller handles.
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * F9 (fourth-pass review 2026-12-07): compact local time `HHmmss` for
 * file names. Date-only backup/notice names collide when two files are
 * saved the same day (the second silently overwrites the first on disk
 * while both registry entries still point at the same path); appending
 * the time makes each name unique.
 */
export const formatLocalTimeCompact = (date: Date = new Date()): string => {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${h}${m}${s}`;
};

export const getLocalDateStr = formatLocalDate;

/**
 * Review23 round5: 'YYYY-MM-DD' in Africa/Cairo for an instant.
 * Lesson/money day words ("النهاردة"/"بكرة") and due checks read the
 * DEVICE-local day, so a phone abroad (or a PC in another zone)
 * told parents tomorrow's lesson was today. Cairo is the lesson
 * timezone everywhere else (notifications, quiet hours, ICS TZID).
 */
export const getCairoDateStr = (date: Date = new Date()): string => {
  const safe = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(safe);
  } catch {
    return formatLocalDate(safe);
  }
};

/**
 * R15-37: format an ISO timestamp as 'YYYY-MM-DD HH:mm' in Africa/Cairo.
 * Slicing the ISO string showed raw UTC — ~2h behind Cairo and the wrong
 * date after midnight. Returns '' for unparseable input.
 */
export const formatCairoDateTime = (iso: string | null | undefined): string => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const get = (type: string): string => parts.find((part) => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
};

export interface TimeSlot {
  start: string;
  end: string;
  startMin: number;
  endMin: number;
}

export const getBookedSlotsForDate = (dateStr: string, lessons: Lesson[], groups: Group[]): TimeSlot[] => {
  const slots: TimeSlot[] = [];
  
  // Army09 #3: soft-deleted lessons and lessons of archived/deleted
  // groups must not block free time. Quick/group-less lessons still do.
  // R37: raw deleted/status — ملغاه blocked free time, a live
  // deleted:'false' lesson/group vanished, مؤرشف group still blocked.
  const flag37 = (v: unknown): boolean => v === true || v === 1
    || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
  const stamp37 = (v: unknown): boolean => (typeof v === 'number' && Number.isFinite(v) && v > 0)
    || (typeof v === 'string' && v.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
  const tok37 = (v: unknown): string => {
    const t = typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
    return ({ 'ملغاة': 'cancelled', 'ملغاه': 'cancelled', 'ملغية': 'cancelled', 'ملغي': 'cancelled', 'اتلغت': 'cancelled', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', canceled: 'cancelled', 'مؤرشف': 'archived', 'مؤرشفه': 'archived', 'مؤرشفة': 'archived', 'محذوف': 'deleted', 'محذوفه': 'deleted', 'محذوفة': 'deleted' } as Record<string, string>)[t] || t;
  };
  const gone37 = (x: any): boolean => !!x && (flag37(x.deleted) || flag37(x.isDeleted)
    || flag37(x.archived) || flag37(x.isArchived) || stamp37(x.deletedAt) || stamp37(x.archivedAt)
    || ['deleted', 'archived'].includes(tok37(x.status)));
  const archivedGroupIds = new Set(
    (groups || []).filter(g => gone37(g)).map(g => String(g.id ?? '').trim())
  );
  const targetIso = normalizeDateToISO(dateStr);
  const prevDay = parseLocalDate(targetIso);
  prevDay.setDate(prevDay.getDate() - 1);
  const prevIso = Number.isNaN(prevDay.getTime()) ? '' : formatLocalDate(prevDay);
  lessons.filter(l =>
    !gone37(l) &&
    tok37(l.status) !== 'cancelled' && // R37 ملغاه/اتلغت blocked free time
    !(l.groupId && String(l.groupId).trim() !== 'quick_group' && archivedGroupIds.has(String(l.groupId).trim())) &&
    (normalizeDateToISO(l.date) === targetIso || normalizeDateToISO(l.date) === prevIso)
  ).forEach(l => {
    // Team09: a corrupt time ("abc"/"25:00") parsed as 00:00/23:00 and
    // blocked free time at a slot no lesson occupies.
    // Review23 round3: the digit-start guard still let "25:00"/"17:99"
    // through to parseTime's clamp (23:00 / 17:59 blocked).
    if (!isValidTimeString(l.time)) return;
    const rawStart = parseTime(l.time);
    const startMin = normalizeDateToISO(l.date) === prevIso ? rawStart - 1440 : rawStart;
    // Review23 round5: same duration rule as checkOverlap — a corrupt
    // non-positive/Infinity duration blocked NOTHING (free-time then
    // offered the lesson's own slot for double-booking) and a huge
    // one ended at "1683:40". Fall back to the standard hour, cap 720.
    const durationRaw = Number(l.durationMinutes || (l as any).duration || 60);
    const duration = Number.isFinite(durationRaw) && durationRaw > 0 ? Math.min(720, durationRaw) : 60;
    if (!Number.isFinite(startMin)) return;
    const endMin = startMin + duration;
    // Yesterday's lesson only blocks today where it spills past midnight.
    if (endMin <= 0) return;
    slots.push({ start: formatTime(Math.max(0, startMin)), end: formatTime(endMin), startMin, endMin });
  });

  // Merge overlapping slots
  slots.sort((a, b) => a.startMin - b.startMin);
  const merged: TimeSlot[] = [];
  for (const slot of slots) {
    if (merged.length === 0) {
      merged.push(slot);
    } else {
      const last = merged[merged.length - 1];
      if (slot.startMin < last.endMin) { // overlap
        last.endMin = Math.max(last.endMin, slot.endMin);
        last.end = formatTime(last.endMin);
      } else {
        merged.push(slot);
      }
    }
  }
  
  return merged;
};

/**
 * Computes the school day end time for a given day (in minutes from midnight).
 * Returns 0 if school is not active on this day.
 */
export const getEffectiveSchoolEndForDay = (
  dayIndex: number | string,
  profile?: TeacherProfile | null
): number => {
  if (!profile) return 0;
  const schoolSettings = getSchoolSettings(profile);
  const dayKey = String(dayIndex);
  const presence = schoolSettings.presence[dayKey];

  if (!presence || !presence.active) {
    return 0;
  }

  // Check presence departure time
  const departureMinutes = presence.departureTime ? parseTimeToMinutes(presence.departureTime) : 0;

  // Check last period or scheduled period end time
  const daySchedule = schoolSettings.schedule[dayKey] || [];
  const calculatedPeriods = calculatePeriodsTimings(schoolSettings.periodSettings);
  
  let lastLessonEndMinutes = 0;
  const filledPeriods = daySchedule.filter(r => (r.className || r.subjectName));
  
  if (filledPeriods.length > 0) {
    filledPeriods.forEach(r => {
      const timing = calculatedPeriods.find(p => p.periodNumber === r.periodNumber);
      if (timing) {
        lastLessonEndMinutes = Math.max(lastLessonEndMinutes, parseTimeToMinutes(timing.endTime));
      }
    });
  }

  return Math.max(departureMinutes, lastLessonEndMinutes);
};

/**
 * Calculates free continuous periods for a specific date.
 * If the user has an active school schedule on that day, the free time start automatically starts
 * right after the school day ends (effective departure/last period).
 */
export const getFreePeriodsForDate = (
  dateStr: string,
  lessons: Lesson[],
  groups: Group[],
  weeklyWorkingHours: WeeklyWorkingHours,
  profile?: TeacherProfile | null
): TimeSlot[] => {
  const dayIndex = getDayOfWeekIndex(dateStr) as keyof WeeklyWorkingHours;
  const hours = weeklyWorkingHours?.[dayIndex];
  if (!hours || hours.isOff) return [];
  // Review23 round3: corrupt working hours clamped into a phantom
  // free window ("17:99" end offered free time until 17:59).
  if (!isValidTimeString(hours.startTime) || !isValidTimeString(hours.endTime)) return [];

  let workStartMin = parseTime(hours.startTime);
  const workEndMin = parseTime(hours.endTime);

  // If school is active on this day, free time starts after school ends
  // — but never before working hours start (Army09 #3: school ending
  // 13:00 with work from 16:00 offered free time from 13:00).
  if (profile) {
    const schoolEndMin = getEffectiveSchoolEndForDay(dayIndex, profile);
    if (schoolEndMin > 0) {
      workStartMin = Math.max(workStartMin, schoolEndMin);
    }
  }
  
  if (workStartMin >= workEndMin) {
    return [];
  }
  
  const booked = getBookedSlotsForDate(dateStr, lessons, groups);
  
  const free: TimeSlot[] = [];
  let currentMin = workStartMin;
  
  for (const b of booked) {
    // S8-147: clip every free period at workEndMin — a later lesson must
    // not stretch free time past the end of working hours.
    const clippedStart = Math.min(b.startMin, workEndMin);
    if (clippedStart > currentMin && currentMin < workEndMin) {
      free.push({ start: formatTime(currentMin), end: formatTime(clippedStart), startMin: currentMin, endMin: clippedStart });
    }
    currentMin = Math.max(currentMin, b.endMin);
    if (currentMin >= workEndMin) break;
  }
  
  if (currentMin < workEndMin) {
    free.push({ start: formatTime(currentMin), end: formatTime(workEndMin), startMin: currentMin, endMin: workEndMin });
  }
  
  return free;
};

/** Army09 #6: drop/clip free periods that are already past today, so
 * "available today" never counts morning hours at 20:00. */
export const clipFreePeriodsFrom = (periods: TimeSlot[], fromMin: number): TimeSlot[] =>
  // Review23 round3: a NaN fromMin dropped every period (endMin > NaN
  // is false) — "available today" read empty, not unclipped.
  // Review23 round5: the filter kept them but the map still clipped
  // to startMin NaN / start "00:00". Non-finite = truly unclipped.
  !Number.isFinite(fromMin)
    ? (periods || []).filter(Boolean)
    : (periods || [])
        .filter(p => p && p.endMin > fromMin)
        .map(p => p.startMin >= fromMin
          ? p
          : { start: formatTime(fromMin), end: p.end, startMin: fromMin, endMin: p.endMin });

export const parseTimeForSort = (time?: string): number => {
  if (!time || typeof time !== 'string') return 0;
  // R15-38/R17-12: delegate to parseTime so PM / Arabic-numeral / ص-م
  // forms sort by real time of day, not by their raw 12-hour digits
  // ("5:00 PM" must not sort as 05:00). Non-time strings sort first.
  // Review23 round3: corrupt digit times ("25:00") sorted at their
  // clamped 23:00, after every real evening lesson.
  if (!isValidTimeString(time)) return 0;
  return parseTime(time);
};

export const advanceDueDateByFrequency = (
  baseDateStr: string,
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly' | string,
  // Review 2026-12-16 (#7): the ORIGINAL due day (e.g. 31). Without it a
  // Jan-31 bill clamps to Feb 28 and every later advance anchors on 28,
  // so March lands on the 28th forever. Callers that know the anchor
  // (installment firstDueDate, recurring dueDayOfMonth) pass it; the
  // clamp then applies only inside short months.
  anchorDay?: number
): string => {
  const baseDate = parseLocalDate(baseDateStr || formatLocalDate());
  // Review23 round3: an unparseable base advanced to "NaN-NaN-NaN",
  // which then persisted as a plan's nextDueDate. '' = no usable date
  // (callers already treat a missing due date as not-yet-due).
  if (Number.isNaN(baseDate.getTime())) return '';
  const nextDue = new Date(baseDate.getTime());
  const dayOfMonth = anchorDay && anchorDay >= 1 && anchorDay <= 31
    ? Math.floor(anchorDay)
    : baseDate.getDate();

  // Review23 round15: capitalised Weekly/Yearly advanced monthly.
  // R39: Arabic frequencies (أسبوعي/سنوي/ربع سنوي/كل أسبوعين) and
  // quarterly/semiannual/biweekly/every-2-months/semimonthly all
  // advanced monthly — a quarterly bill came due every month and
  // a weekly Arabic bill came due a month late. Unknown junk keeps
  // the R2-B monthly default.
  const rawFreq = typeof frequency === 'string'
    ? frequency.normalize('NFKC').trim().toLowerCase()
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[\s-]+/g, '_').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    : '';
  const freq = ({
    'يومي': 'daily', 'يوميا': 'daily', 'أسبوعي': 'weekly', 'اسبوعي': 'weekly', 'أسبوعيا': 'weekly', 'اسبوعيا': 'weekly',
    'شهري': 'monthly', 'شهريا': 'monthly', 'سنوي': 'yearly', 'سنويا': 'yearly', annual: 'yearly',
    'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', half_yearly: 'semiannual',
    'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months',
    'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', twice_monthly: 'semimonthly',
    // R40: كل شهر/أسبوع/يوم/سنة, نصف شهري, fortnightly/every-two-weeks
    // and German frequencies advanced monthly.
    'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily',
    'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', fortnightly: 'biweekly',
    every_two_weeks: 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly',
    monatlich: 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly',
    'halbjährlich': 'semiannual',
    // R41: every month/week/day/year, alle zwei Wochen, zweimal
    // monatlich, 14-tägig, كل يومين, twice-weekly advanced monthly.
    every_month: 'monthly', every_week: 'weekly', every_day: 'daily',
    every_year: 'yearly', alle_zwei_wochen: 'biweekly',
    zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly',
    'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly',
    'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly',
    'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly',
    // R42: every-other/alle-2/jeden/thrice-weekly/every-3-days and
    // semi-annual/كل نصف سنة advanced monthly.
    every_2_weeks: 'biweekly', every_other_week: 'biweekly',
    alle_2_wochen: 'biweekly', every_fortnight: 'biweekly',
    every_other_month: 'every_2_months', semi_annual: 'semiannual',
    'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly',
    jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily',
    jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly',
    three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly',
    'ثلاث_مرات_اسبوعيا': 'thrice_weekly',
    'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days',
    'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days',
    'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days',
    // R43: once/twice phrases advanced monthly.
    twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly',
    'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly',
    einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly',
    every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual',
    // R44: alle zwei Monate / semi-monthly / once-a-year / 4x-monthly.
    alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly',
    once_a_year: 'yearly', einmal_pro_jahr: 'yearly',
    '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly',
    'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly',
    // R45: every-other-day/3x-monthly/half-year/2-yearly frequencies.
    every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days',
    every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly',
    three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual',
    semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years',
    'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years',
    alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly',
    every_six_months: 'every_6_months',
    // R46: word-number frequencies advanced monthly.
    every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days',
    'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days',
    'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months',
    'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly',
    'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly',
    viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months',
    alle_sechs_monate: 'every_6_months',
    // R47: semiannually/annually/twice-yearly/3x-monthly advanced monthly.
    semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly',
    'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly',
    dreimal_im_monat: 'three_times_monthly',
    // R48: أسبوع وأسبوع لا / zweimal wöchentlich / ٣ مرات أسبوعيا /
    // كل أسبوعين مرة / كل ست شهور advanced monthly.
    'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly',
    zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly',
    dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual',
    // R49: يوم ويوم لا/jeden zweiten Tag/every two days/كل تلات أيام/نص سنوي.
    'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days',
    every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days',
    'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual',
    // R50: word-number day frequencies / zweimal pro Woche /
    // كل تلات شهور / كل نص شهر advanced monthly.
    'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days',
    alle_drei_tage: 'every_3_days', every_three_days: 'every_3_days',
    'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days',
    'alle_fünf_tage': 'every_5_days', every_five_days: 'every_5_days',
    zweimal_pro_woche: 'twice_weekly', 'كل_تلات_شهور': 'quarterly',
    'كل_نص_شهر': 'semimonthly',
    // R51: كل ست/عشر أيام, كل أربع/خمس شهور word frequencies.
    'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days',
    alle_sechs_tage: 'every_6_days', every_six_days: 'every_6_days',
    'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days',
    'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months',
    alle_vier_monate: 'every_4_months', every_four_months: 'every_4_months',
    'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months',
    every_five_months: 'every_5_months',
    // R52: كل سبع/تمن أيام, كل سبع/تمن شهور word frequencies.
    'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days',
    every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days',
    'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days',
    every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days',
    'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months',
    alle_sieben_monate: 'every_7_months',
    'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months',
    alle_acht_monate: 'every_8_months',
    // R53: كل تسع أيام/شهور, كل عشر شهور word frequencies.
    'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days',
    every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days',
    'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months',
    alle_neun_monate: 'every_9_months',
    'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months',
    alle_zehn_monate: 'every_10_months',
    // R54: كل حداشر يوم/شهر, كل اتناشر شهر, كل أربعين يوم frequencies.
    'كل_حداشر_يوم': 'every_11_days', every_eleven_days: 'every_11_days',
    alle_elf_tage: 'every_11_days',
    'كل_حداشر_شهر': 'every_11_months', every_eleven_months: 'every_11_months',
    alle_elf_monate: 'every_11_months',
    'كل_اتناشر_شهر': 'every_12_months', every_twelve_months: 'every_12_months',
    alle_zwölf_monate: 'every_12_months',
    'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days',
    every_forty_days: 'every_40_days', alle_vierzig_tage: 'every_40_days',
    // R55: كل تلاتاشر يوم/شهر, كل خمستاشر يوم, كل خمسين يوم frequencies.
    'كل_تلاتاشر_يوم': 'every_13_days', every_thirteen_days: 'every_13_days',
    alle_dreizehn_tage: 'every_13_days',
    'كل_تلاتاشر_شهر': 'every_13_months', every_thirteen_months: 'every_13_months',
    alle_dreizehn_monate: 'every_13_months',
    'كل_خمستاشر_يوم': 'every_15_days', every_fifteen_days: 'every_15_days',
    alle_fünfzehn_tage: 'every_15_days',
    'كل_خمسين_يوم': 'every_50_days', every_fifty_days: 'every_50_days',
    alle_fünfzig_tage: 'every_50_days',
    // R56: كل أربعتاشر يوم/شهر, كل ستاشر يوم, كل ستين يوم frequencies.
    'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days',
    every_fourteen_days: 'every_14_days', alle_vierzehn_tage: 'every_14_days',
    'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months',
    every_fourteen_months: 'every_14_months', alle_vierzehn_monate: 'every_14_months',
    'كل_ستاشر_يوم': 'every_16_days', every_sixteen_days: 'every_16_days',
    alle_sechzehn_tage: 'every_16_days',
    
    // R57: كل سبعتاشر يوم/شهر, كل تمنتاشر يوم, كل سبعين يوم frequencies.
    'كل_سبعتاشر_يوم': 'every_17_days', every_seventeen_days: 'every_17_days',
    alle_siebzehn_tage: 'every_17_days',
    'كل_سبعتاشر_شهر': 'every_17_months', every_seventeen_months: 'every_17_months',
    alle_siebzehn_monate: 'every_17_months',
    'كل_تمنتاشر_يوم': 'every_18_days', every_eighteen_days: 'every_18_days',
    alle_achtzehn_tage: 'every_18_days',
    
    // R58: كل تسعتاشر/عشرين يوم وشهر, كل تمانين/تسعين يوم frequencies.
    'كل_تسعتاشر_يوم': 'every_19_days', every_nineteen_days: 'every_19_days',
    alle_neunzehn_tage: 'every_19_days',
    'كل_تسعتاشر_شهر': 'every_19_months', every_nineteen_months: 'every_19_months',
    alle_neunzehn_monate: 'every_19_months',
    'كل_عشرين_يوم': 'every_20_days', every_twenty_days: 'every_20_days',
    alle_zwanzig_tage: 'every_20_days',
    'كل_عشرين_شهر': 'every_20_months', every_twenty_months: 'every_20_months',
    alle_zwanzig_monate: 'every_20_months',
    'كل_تمانين_يوم': 'every_80_days', every_eighty_days: 'every_80_days',
    alle_achtzig_tage: 'every_80_days',
    
    // R59: كل واحد وعشرين/خمسة وعشرين/مية/ميتين يوم وشهر frequencies.
    'كل_واحد_وعشرين_يوم': 'every_21_days', every_twenty_one_days: 'every_21_days',
    alle_einundzwanzig_tage: 'every_21_days',
    'كل_واحد_وعشرين_شهر': 'every_21_months', every_twenty_one_months: 'every_21_months',
    alle_einundzwanzig_monate: 'every_21_months',
    'كل_خمسه_وعشرين_يوم': 'every_25_days', 'كل_خمسة_وعشرين_يوم': 'every_25_days',
    every_twenty_five_days: 'every_25_days', alle_fünfundzwanzig_tage: 'every_25_days',
    'كل_ميه_يوم': 'every_100_days', 'كل_مية_يوم': 'every_100_days',
    every_hundred_days: 'every_100_days', alle_hundert_tage: 'every_100_days',
    'كل_ميه_شهر': 'every_100_months', 'كل_مية_شهر': 'every_100_months',
    every_hundred_months: 'every_100_months', alle_hundert_monate: 'every_100_months',
    'كل_ميتين_يوم': 'every_200_days', every_two_hundred_days: 'every_200_days',
    alle_zweihundert_tage: 'every_200_days',
    // R60: كل اتنين/تلاتة/أربعة/ستة/تمانية/تسعة وعشرين + تلتمية.
    'كل_اتنين_وعشرين_يوم': 'every_22_days', every_twenty_two_days: 'every_22_days',
    alle_zweiundzwanzig_tage: 'every_22_days',
    'كل_اتنين_وعشرين_شهر': 'every_22_months', every_twenty_two_months: 'every_22_months',
    alle_zweiundzwanzig_monate: 'every_22_months',
    'كل_تلاته_وعشرين_يوم': 'every_23_days', 'كل_تلاتة_وعشرين_يوم': 'every_23_days',
    every_twenty_three_days: 'every_23_days', alle_dreiundzwanzig_tage: 'every_23_days',
    'كل_أربعه_وعشرين_يوم': 'every_24_days', 'كل_أربعة_وعشرين_يوم': 'every_24_days',
    every_twenty_four_days: 'every_24_days', alle_vierundzwanzig_tage: 'every_24_days',
    'كل_أربعه_وعشرين_شهر': 'every_24_months', 'كل_أربعة_وعشرين_شهر': 'every_24_months',
    every_twenty_four_months: 'every_24_months', alle_vierundzwanzig_monate: 'every_24_months',
    'كل_سته_وعشرين_يوم': 'every_26_days', 'كل_ستة_وعشرين_يوم': 'every_26_days',
    every_twenty_six_days: 'every_26_days', alle_sechsundzwanzig_tage: 'every_26_days',
    'كل_تمانيه_وعشرين_يوم': 'every_28_days', 'كل_تمانية_وعشرين_يوم': 'every_28_days',
    every_twenty_eight_days: 'every_28_days', alle_achtundzwanzig_tage: 'every_28_days',
    'كل_تسعه_وعشرين_يوم': 'every_29_days', 'كل_تسعة_وعشرين_يوم': 'every_29_days',
    every_twenty_nine_days: 'every_29_days', alle_neunundzwanzig_tage: 'every_29_days',
    'كل_تلتميه_يوم': 'every_300_days', 'كل_تلتمية_يوم': 'every_300_days',
    every_three_hundred_days: 'every_300_days', alle_dreihundert_tage: 'every_300_days',
    'كل_تلتميه_شهر': 'every_300_months', 'كل_تلتمية_شهر': 'every_300_months',
    every_three_hundred_months: 'every_300_months', alle_dreihundert_monate: 'every_300_months',
    // R61: كل سبعة وعشرين/تلاتين/واحد وتلاتين/أربعمية/خمسمية.
    'كل_سبعه_وعشرين_يوم': 'every_27_days', 'كل_سبعة_وعشرين_يوم': 'every_27_days',
    every_twenty_seven_days: 'every_27_days', alle_siebenundzwanzig_tage: 'every_27_days',
    'كل_سبعه_وعشرين_شهر': 'every_27_months', 'كل_سبعة_وعشرين_شهر': 'every_27_months',
    every_twenty_seven_months: 'every_27_months', alle_siebenundzwanzig_monate: 'every_27_months',
    'كل_تلاتين_يوم': 'every_30_days', every_thirty_days: 'every_30_days',
    alle_dreissig_tage: 'every_30_days', 'alle_dreißig_tage': 'every_30_days',
    'كل_واحد_وتلاتين_يوم': 'every_31_days', every_thirty_one_days: 'every_31_days',
    alle_einunddreissig_tage: 'every_31_days', 'alle_einunddreißig_tage': 'every_31_days',
    'كل_أربعميه_يوم': 'every_400_days', 'كل_أربعمية_يوم': 'every_400_days',
    every_four_hundred_days: 'every_400_days', alle_vierhundert_tage: 'every_400_days',
    'كل_أربعميه_شهر': 'every_400_months', 'كل_أربعمية_شهر': 'every_400_months',
    every_four_hundred_months: 'every_400_months', alle_vierhundert_monate: 'every_400_months',
    'كل_خمسميه_يوم': 'every_500_days', 'كل_خمسمية_يوم': 'every_500_days',
    every_five_hundred_days: 'every_500_days', alle_fuenfhundert_tage: 'every_500_days',
    'alle_fünfhundert_tage': 'every_500_days',
    // R62: كل اتنين وتلاتين/تلاتة وتلاتين/خمسة وأربعين/ستمية.
    'كل_اتنين_وتلاتين_يوم': 'every_32_days', every_thirty_two_days: 'every_32_days',
    'alle_zweiunddreißig_tage': 'every_32_days', alle_zweiunddreissig_tage: 'every_32_days',
    'كل_اتنين_وتلاتين_شهر': 'every_32_months', every_thirty_two_months: 'every_32_months',
    'alle_zweiunddreißig_monate': 'every_32_months', alle_zweiunddreissig_monate: 'every_32_months',
    'كل_تلاته_وتلاتين_يوم': 'every_33_days', 'كل_تلاتة_وتلاتين_يوم': 'every_33_days',
    every_thirty_three_days: 'every_33_days',
    'alle_dreiunddreißig_tage': 'every_33_days', alle_dreiunddreissig_tage: 'every_33_days',
    'كل_خمسه_وأربعين_يوم': 'every_45_days', 'كل_خمسة_وأربعين_يوم': 'every_45_days',
    every_forty_five_days: 'every_45_days',
    'alle_fünfundvierzig_tage': 'every_45_days', alle_fuenfundvierzig_tage: 'every_45_days',
    'كل_ستميه_يوم': 'every_600_days', 'كل_ستمية_يوم': 'every_600_days',
    every_six_hundred_days: 'every_600_days', alle_sechshundert_tage: 'every_600_days',
    'كل_ستميه_شهر': 'every_600_months', 'كل_ستمية_شهر': 'every_600_months',
    every_six_hundred_months: 'every_600_months', alle_sechshundert_monate: 'every_600_months',
    // R63: كل أربعة/خمسة/ستة وتلاتين + سبعمية.
    'كل_أربعه_وتلاتين_يوم': 'every_34_days', 'كل_أربعة_وتلاتين_يوم': 'every_34_days',
    every_thirty_four_days: 'every_34_days',
    'alle_vierunddreißig_tage': 'every_34_days', alle_vierunddreissig_tage: 'every_34_days',
    'كل_أربعه_وتلاتين_شهر': 'every_34_months', 'كل_أربعة_وتلاتين_شهر': 'every_34_months',
    every_thirty_four_months: 'every_34_months',
    'alle_vierunddreißig_monate': 'every_34_months', alle_vierunddreissig_monate: 'every_34_months',
    'كل_خمسه_وتلاتين_يوم': 'every_35_days', 'كل_خمسة_وتلاتين_يوم': 'every_35_days',
    every_thirty_five_days: 'every_35_days',
    'alle_fünfunddreißig_tage': 'every_35_days', alle_fuenfunddreissig_tage: 'every_35_days',
    'كل_سته_وتلاتين_يوم': 'every_36_days', 'كل_ستة_وتلاتين_يوم': 'every_36_days',
    every_thirty_six_days: 'every_36_days',
    'alle_sechsunddreißig_tage': 'every_36_days', alle_sechsunddreissig_tage: 'every_36_days',
    'كل_سبعميه_يوم': 'every_700_days', 'كل_سبعمية_يوم': 'every_700_days',
    every_seven_hundred_days: 'every_700_days', alle_siebenhundert_tage: 'every_700_days',
    'كل_سبعميه_شهر': 'every_700_months', 'كل_سبعمية_شهر': 'every_700_months',
    every_seven_hundred_months: 'every_700_months', alle_siebenhundert_monate: 'every_700_months',
    // R64: كل سبعة/تمانية/تسعة وتلاتين + تمنمية.
    'كل_سبعه_وتلاتين_يوم': 'every_37_days', 'كل_سبعة_وتلاتين_يوم': 'every_37_days',
    every_thirty_seven_days: 'every_37_days',
    'alle_siebenunddreißig_tage': 'every_37_days', alle_siebenunddreissig_tage: 'every_37_days',
    'كل_سبعه_وتلاتين_شهر': 'every_37_months', 'كل_سبعة_وتلاتين_شهر': 'every_37_months',
    every_thirty_seven_months: 'every_37_months',
    'alle_siebenunddreißig_monate': 'every_37_months', alle_siebenunddreissig_monate: 'every_37_months',
    'كل_تمانيه_وتلاتين_يوم': 'every_38_days', 'كل_تمانية_وتلاتين_يوم': 'every_38_days',
    every_thirty_eight_days: 'every_38_days',
    'alle_achtunddreißig_tage': 'every_38_days', alle_achtunddreissig_tage: 'every_38_days',
    'كل_تسعه_وتلاتين_يوم': 'every_39_days', 'كل_تسعة_وتلاتين_يوم': 'every_39_days',
    every_thirty_nine_days: 'every_39_days',
    'alle_neununddreißig_tage': 'every_39_days', alle_neununddreissig_tage: 'every_39_days',
    'كل_تمنميه_يوم': 'every_800_days', 'كل_تمنمية_يوم': 'every_800_days',
    every_eight_hundred_days: 'every_800_days', alle_achthundert_tage: 'every_800_days',
    'كل_تمنميه_شهر': 'every_800_months', 'كل_تمنمية_شهر': 'every_800_months',
    every_eight_hundred_months: 'every_800_months', alle_achthundert_monate: 'every_800_months',
    // R65: كل واحد/اتنين/تلاتة وأربعين + تسعمية.
    'كل_واحد_وأربعين_يوم': 'every_41_days',
    every_forty_one_days: 'every_41_days', alle_einundvierzig_tage: 'every_41_days',
    'كل_واحد_وأربعين_شهر': 'every_41_months',
    every_forty_one_months: 'every_41_months', alle_einundvierzig_monate: 'every_41_months',
    'كل_اتنين_وأربعين_يوم': 'every_42_days',
    every_forty_two_days: 'every_42_days', alle_zweiundvierzig_tage: 'every_42_days',
    'كل_تلاته_وأربعين_يوم': 'every_43_days', 'كل_تلاتة_وأربعين_يوم': 'every_43_days',
    every_forty_three_days: 'every_43_days', alle_dreiundvierzig_tage: 'every_43_days',
    'كل_تسعميه_يوم': 'every_900_days', 'كل_تسعمية_يوم': 'every_900_days',
    every_nine_hundred_days: 'every_900_days', alle_neunhundert_tage: 'every_900_days',
    'كل_تسعميه_شهر': 'every_900_months', 'كل_تسعمية_شهر': 'every_900_months',
    every_nine_hundred_months: 'every_900_months', alle_neunhundert_monate: 'every_900_months',
    // R66: كل أربعة/ستة/سبعة وأربعين + ألف (45 already covered).
    'كل_أربعه_وأربعين_يوم': 'every_44_days', 'كل_أربعة_وأربعين_يوم': 'every_44_days',
    every_forty_four_days: 'every_44_days', alle_vierundvierzig_tage: 'every_44_days',
    'كل_أربعه_وأربعين_شهر': 'every_44_months', 'كل_أربعة_وأربعين_شهر': 'every_44_months',
    every_forty_four_months: 'every_44_months', alle_vierundvierzig_monate: 'every_44_months',
    'كل_سته_وأربعين_يوم': 'every_46_days', 'كل_ستة_وأربعين_يوم': 'every_46_days',
    every_forty_six_days: 'every_46_days', alle_sechsundvierzig_tage: 'every_46_days',
    'كل_سبعه_وأربعين_يوم': 'every_47_days', 'كل_سبعة_وأربعين_يوم': 'every_47_days',
    every_forty_seven_days: 'every_47_days', alle_siebenundvierzig_tage: 'every_47_days',
    'كل_ألف_يوم': 'every_1000_days', every_one_thousand_days: 'every_1000_days',
    alle_tausend_tage: 'every_1000_days',
    'كل_ألف_شهر': 'every_1000_months', every_one_thousand_months: 'every_1000_months',
    alle_tausend_monate: 'every_1000_months',
    // R164: كل مائة وخمسة وخمسين شهر/مائة وأربعة وخمسين يوم/تسعين سنة وست شهور.
    "كل_مائه_وخمسه_وخمسين_شهر": "every_155_months",
    "كل_مائه_وخمسه_وخمسون_شهر": "every_155_months",
    "every_one_hundred_fifty_five_months": "every_155_months",
    "alle_einhundertfünfundfünfzig_monate": "every_155_months",
    "كل_مائه_وأربعه_وخمسين_يوم": "every_154_days",
    "every_one_hundred_fifty_four_days": "every_154_days",
    "alle_einhundertvierundfünfzig_tage": "every_154_days",
    "كل_تسعين_سنه_وست_شهور": "every_1086_months",
    "every_ninety_years_and_six_months": "every_1086_months",
    "alle_neunzig_jahre_und_sechs_monate": "every_1086_months",
    "كل_مائه_وأربعه_وخمسون_يوم": "every_154_days",
    // R163: كل مائة وأربعة وخمسين شهر/مائة وتلاتة وخمسين يوم/تسعة وتمانين سنة وست شهور.
    "كل_مائه_وأربعه_وخمسين_شهر": "every_154_months",
    "كل_مائه_وأربعه_وخمسون_شهر": "every_154_months",
    "every_one_hundred_fifty_four_months": "every_154_months",
    "alle_einhundertvierundfünfzig_monate": "every_154_months",
    "كل_مائه_وتلاته_وخمسين_يوم": "every_153_days",
    "كل_مائه_وثلاثه_وخمسين_يوم": "every_153_days",
    "every_one_hundred_fifty_three_days": "every_153_days",
    "alle_einhundertdreiundfünfzig_tage": "every_153_days",
    "كل_تسعه_وتمانين_سنه_وست_شهور": "every_1074_months",
    "كل_تسعه_وثمانين_سنه_وست_شهور": "every_1074_months",
    "every_eighty_nine_years_and_six_months": "every_1074_months",
    "alle_neunundachtzig_jahre_und_sechs_monate": "every_1074_months",
    "كل_مائه_وتلاته_وخمسون_يوم": "every_153_days",
    // R162: كل مائة وتلاتة وخمسين شهر/مائة واتنين وخمسين يوم/تمانية وتمانين سنة وست شهور.
    "كل_مائه_وتلاته_وخمسين_شهر": "every_153_months",
    "كل_مائه_وثلاثه_وخمسين_شهر": "every_153_months",
    "every_one_hundred_fifty_three_months": "every_153_months",
    "alle_einhundertdreiundfünfzig_monate": "every_153_months",
    "كل_مائه_واتنين_وخمسين_يوم": "every_152_days",
    "كل_مائه_واتنين_وخمسون_يوم": "every_152_days",
    "every_one_hundred_fifty_two_days": "every_152_days",
    "alle_einhundertzweiundfünfzig_tage": "every_152_days",
    "كل_تمانيه_وتمانين_سنه_وست_شهور": "every_1062_months",
    "كل_ثمانيه_وثمانين_سنه_وست_شهور": "every_1062_months",
    "every_eighty_eight_years_and_six_months": "every_1062_months",
    "alle_achtundachtzig_jahre_und_sechs_monate": "every_1062_months",
    "كل_مائه_واثنين_وخمسين_يوم": "every_152_days",
    // R161: كل مائة واتنين وخمسين شهر/مائة وواحد وخمسين يوم/سبعة وتمانين سنة وست شهور.
    "كل_مائه_واتنين_وخمسين_شهر": "every_152_months",
    "كل_مائة_واتنين_وخمسين_شهر": "every_152_months",
    "كل_مائه_واثنين_وخمسين_شهر": "every_152_months",
    "كل_مائة_واثنين_وخمسين_شهر": "every_152_months",
    "every_one_hundred_fifty_two_months": "every_152_months",
    "alle_einhundertzweiundfünfzig_monate": "every_152_months",
    "كل_مائه_وواحد_وخمسين_يوم": "every_151_days",
    "كل_مائة_وواحد_وخمسين_يوم": "every_151_days",
    "كل_مائة_وواحد_وخمسون_يوم": "every_151_days",
    "كل_مائه_وواحد_وخمسون_يوم": "every_151_days",
    "every_one_hundred_fifty_one_days": "every_151_days",
    "alle_einhunderteinundfünfzig_tage": "every_151_days",
    "كل_سبعه_وتمانين_سنه_وست_شهور": "every_1050_months",
    "كل_سبعة_وتمانين_سنة_وست_شهور": "every_1050_months",
    "كل_سبعه_وثمانين_سنه_وست_شهور": "every_1050_months",
    "كل_سبعة_وثمانين_سنة_وست_شهور": "every_1050_months",
    "كل_سبعة_وتمانين_سنه_وست_شهور": "every_1050_months",
    "every_eighty_seven_years_and_six_months": "every_1050_months",
    "alle_siebenundachtzig_jahre_und_sechs_monate": "every_1050_months",
    // R160: كل مائة وواحد وخمسين شهر/مائة وخمسين يوم/ستة وتمانين سنة وست شهور.
    'كل_مائة_وواحد_وخمسين_شهر': 'every_151_months', 'كل_مائه_وواحد_وخمسين_شهر': 'every_151_months', 'كل_مائة_وواحد_وخمسون_شهر': 'every_151_months', 'كل_مائه_وواحد_وخمسون_شهر': 'every_151_months',
    'every_one_hundred_fifty_one_months': 'every_151_months', 'alle_einhunderteinundfünfzig_monate': 'every_151_months',
    'كل_مائة_وخمسين_يوم': 'every_150_days', 'كل_مائه_وخمسين_يوم': 'every_150_days', 'كل_مائة_وخمسون_يوم': 'every_150_days', 'كل_مائه_وخمسون_يوم': 'every_150_days',
    'every_one_hundred_fifty_days': 'every_150_days', 'alle_einhundertfünfzig_tage': 'every_150_days',
    'كل_ستة_وتمانين_سنة_وست_شهور': 'every_1038_months', 'كل_ستة_وتمانين_سنه_وست_شهور': 'every_1038_months', 'كل_ستة_وثمانين_سنة_وست_شهور': 'every_1038_months',
    'كل_سته_وتمانين_سنه_وست_شهور': 'every_1038_months', 'كل_سته_وثمانين_سنه_وست_شهور': 'every_1038_months',
    'every_eighty_six_years_and_six_months': 'every_1038_months', 'alle_sechsundachtzig_jahre_und_sechs_monate': 'every_1038_months',
    // R159: كل مائة وخمسين شهر/مائة وتسعة وأربعين يوم/خمسة وتمانين سنة وست شهور.
    'كل_مائة_وخمسين_شهر': 'every_150_months', 'كل_مائه_وخمسين_شهر': 'every_150_months', 'كل_مائة_وخمسون_شهر': 'every_150_months', 'كل_مائه_وخمسون_شهر': 'every_150_months',
    'every_one_hundred_fifty_months': 'every_150_months', 'alle_einhundertfünfzig_monate': 'every_150_months',
    'كل_مائة_وتسعة_وأربعين_يوم': 'every_149_days', 'كل_مائة_وتسعه_وأربعين_يوم': 'every_149_days', 'كل_مائه_وتسعة_وأربعين_يوم': 'every_149_days', 'كل_مائه_وتسعه_وأربعين_يوم': 'every_149_days',
    'every_one_hundred_forty_nine_days': 'every_149_days', 'alle_einhundertneunundvierzig_tage': 'every_149_days',
    'كل_خمسة_وتمانين_سنة_وست_شهور': 'every_1026_months', 'كل_خمسة_وتمانين_سنه_وست_شهور': 'every_1026_months', 'كل_خمسة_وثمانين_سنة_وست_شهور': 'every_1026_months',
    'كل_خمسه_وتمانين_سنه_وست_شهور': 'every_1026_months', 'كل_خمسه_وثمانين_سنه_وست_شهور': 'every_1026_months',
    'every_eighty_five_years_and_six_months': 'every_1026_months', 'alle_fünfundachtzig_jahre_und_sechs_monate': 'every_1026_months',
    // R158: كل مائة وتسعة وأربعين شهر/مائة وثمانية وأربعين يوم/أربعة وتمانين سنة وست شهور.
    'كل_مائة_وتسعة_وأربعين_شهر': 'every_149_months', 'كل_مائة_وتسعه_وأربعين_شهر': 'every_149_months', 'كل_مائه_وتسعة_وأربعين_شهر': 'every_149_months', 'كل_مائه_وتسعه_وأربعين_شهر': 'every_149_months',
    'every_one_hundred_forty_nine_months': 'every_149_months', 'alle_einhundertneunundvierzig_monate': 'every_149_months',
    'كل_مائة_وثمانية_وأربعين_يوم': 'every_148_days', 'كل_مائة_وثمانيه_وأربعين_يوم': 'every_148_days', 'كل_مائه_وثمانية_وأربعين_يوم': 'every_148_days', 'كل_مائه_وثمانيه_وأربعين_يوم': 'every_148_days',
    'every_one_hundred_forty_eight_days': 'every_148_days', 'alle_einhundertachtundvierzig_tage': 'every_148_days',
    'كل_أربعة_وتمانين_سنة_وست_شهور': 'every_1014_months', 'كل_أربعة_وتمانين_سنه_وست_شهور': 'every_1014_months', 'كل_أربعة_وثمانين_سنة_وست_شهور': 'every_1014_months',
    'كل_أربعه_وتمانين_سنه_وست_شهور': 'every_1014_months', 'كل_أربعه_وثمانين_سنه_وست_شهور': 'every_1014_months',
    'every_eighty_four_years_and_six_months': 'every_1014_months', 'alle_vierundachtzig_jahre_und_sechs_monate': 'every_1014_months',
    // R156: كل مائة وسبعة وأربعين شهر/مائة وستة وأربعين يوم/اتنين وتمانين سنة وست شهور.
    'كل_مائة_وثمانية_وأربعين_شهر': 'every_148_months', 'كل_مائة_وثمانيه_وأربعين_شهر': 'every_148_months', 'كل_مائه_وثمانية_وأربعين_شهر': 'every_148_months', 'كل_مائه_وثمانيه_وأربعين_شهر': 'every_148_months',
    'every_one_hundred_forty_eight_months': 'every_148_months', 'alle_einhundertachtundvierzig_monate': 'every_148_months',
    'كل_مائة_وسبعة_وأربعين_يوم': 'every_147_days', 'كل_مائة_وسبعه_وأربعين_يوم': 'every_147_days', 'كل_مائه_وسبعة_وأربعين_يوم': 'every_147_days', 'كل_مائه_وسبعه_وأربعين_يوم': 'every_147_days',
    'every_one_hundred_forty_seven_days': 'every_147_days', 'alle_einhundertsiebenundvierzig_tage': 'every_147_days',
    'كل_تلاتة_وتمانين_سنة_وست_شهور': 'every_1002_months', 'كل_تلاتة_وتمانين_سنه_وست_شهور': 'every_1002_months', 'كل_ثلاثة_وثمانين_سنة_وست_شهور': 'every_1002_months', 'كل_ثلاثة_وثمانين_سنه_وست_شهور': 'every_1002_months',
    'كل_تلاته_وتمانين_سنه_وست_شهور': 'every_1002_months', 'كل_ثلاثه_وثمانين_سنه_وست_شهور': 'every_1002_months',
    'every_eighty_three_years_and_six_months': 'every_1002_months', 'alle_dreiundachtzig_jahre_und_sechs_monate': 'every_1002_months',
    'كل_مائة_وسبعة_وأربعين_شهر': 'every_147_months', 'كل_مائة_وسبعه_وأربعين_شهر': 'every_147_months', 'كل_مائه_وسبعة_وأربعين_شهر': 'every_147_months', 'كل_مائه_وسبعه_وأربعين_شهر': 'every_147_months',
    'every_one_hundred_forty_seven_months': 'every_147_months', 'alle_einhundertsiebenundvierzig_monate': 'every_147_months',
    'كل_مائة_وستة_وأربعين_يوم': 'every_146_days', 'كل_مائة_وسته_وأربعين_يوم': 'every_146_days', 'كل_مائه_وستة_وأربعين_يوم': 'every_146_days', 'كل_مائه_وسته_وأربعين_يوم': 'every_146_days',
    'every_one_hundred_forty_six_days': 'every_146_days', 'alle_einhundertsechsundvierzig_tage': 'every_146_days',
    'كل_اتنين_وتمانين_سنة_وست_شهور': 'every_990_months', 'كل_اتنين_وتمانين_سنه_وست_شهور': 'every_990_months', 'كل_اثنين_وثمانين_سنة_وست_شهور': 'every_990_months', 'كل_اثنين_وثمانين_سنه_وست_شهور': 'every_990_months',
    'every_eighty_two_years_and_six_months': 'every_990_months', 'alle_zweiundachtzig_jahre_und_sechs_monate': 'every_990_months',
    // R155: كل مائة وستة وأربعين شهر/مائة وخمسة وأربعين يوم/واحد وتمانين سنة وست شهور.
    'كل_مائة_وستة_وأربعين_شهر': 'every_146_months', 'كل_مائة_وسته_وأربعين_شهر': 'every_146_months', 'كل_مائه_وستة_وأربعين_شهر': 'every_146_months', 'كل_مائه_وسته_وأربعين_شهر': 'every_146_months',
    'every_one_hundred_forty_six_months': 'every_146_months', 'alle_einhundertsechsundvierzig_monate': 'every_146_months',
    'كل_مائة_وخمسة_وأربعين_يوم': 'every_145_days', 'كل_مائة_وخمسه_وأربعين_يوم': 'every_145_days', 'كل_مائه_وخمسة_وأربعين_يوم': 'every_145_days', 'كل_مائه_وخمسه_وأربعين_يوم': 'every_145_days',
    'every_one_hundred_forty_five_days': 'every_145_days', 'alle_einhundertfünfundvierzig_tage': 'every_145_days',
    'كل_واحد_وتمانين_سنة_وست_شهور': 'every_978_months', 'كل_واحد_وتمانين_سنه_وست_شهور': 'every_978_months', 'كل_واحد_وثمانين_سنة_وست_شهور': 'every_978_months', 'كل_واحد_وثمانين_سنه_وست_شهور': 'every_978_months',
    'every_eighty_one_years_and_six_months': 'every_978_months', 'alle_einundachtzig_jahre_und_sechs_monate': 'every_978_months',
    // R154: كل مائة وخمسة وأربعين شهر/مائة وأربعة وأربعين يوم/تمانين سنة وست شهور.
    'كل_مائة_وخمسة_وأربعين_شهر': 'every_145_months', 'كل_مائة_وخمسه_وأربعين_شهر': 'every_145_months', 'كل_مائه_وخمسة_وأربعين_شهر': 'every_145_months', 'كل_مائه_وخمسه_وأربعين_شهر': 'every_145_months',
    'every_one_hundred_forty_five_months': 'every_145_months', 'alle_einhundertfünfundvierzig_monate': 'every_145_months',
    'كل_مائة_وأربعة_وأربعين_يوم': 'every_144_days', 'كل_مائة_واربعة_وأربعين_يوم': 'every_144_days', 'كل_مائة_وأربعه_وأربعين_يوم': 'every_144_days', 'كل_مائة_واربعه_وأربعين_يوم': 'every_144_days', 'كل_مائه_وأربعة_وأربعين_يوم': 'every_144_days', 'كل_مائه_واربعة_وأربعين_يوم': 'every_144_days', 'كل_مائه_وأربعه_وأربعين_يوم': 'every_144_days', 'كل_مائه_واربعه_وأربعين_يوم': 'every_144_days',
    'every_one_hundred_forty_four_days': 'every_144_days', 'alle_einhundertvierundvierzig_tage': 'every_144_days',
    'كل_تمانين_سنة_وست_شهور': 'every_966_months', 'كل_تمانين_سنه_وست_شهور': 'every_966_months', 'كل_ثمانين_سنة_وست_شهور': 'every_966_months', 'كل_ثمانين_سنه_وست_شهور': 'every_966_months',
    'every_eighty_years_and_six_months': 'every_966_months', 'alle_achtzig_jahre_und_sechs_monate': 'every_966_months',
    // R153: كل مائة وأربعة وأربعين شهر/مائة وتلاتة وأربعين يوم/تسعة وسبعين سنة وست شهور.
    'كل_مائة_وأربعة_وأربعين_شهر': 'every_144_months', 'كل_مائة_واربعة_وأربعين_شهر': 'every_144_months', 'كل_مائة_وأربعه_وأربعين_شهر': 'every_144_months', 'كل_مائة_واربعه_وأربعين_شهر': 'every_144_months', 'كل_مائه_وأربعة_وأربعين_شهر': 'every_144_months', 'كل_مائه_واربعة_وأربعين_شهر': 'every_144_months', 'كل_مائه_وأربعه_وأربعين_شهر': 'every_144_months', 'كل_مائه_واربعه_وأربعين_شهر': 'every_144_months',
    'every_one_hundred_forty_four_months': 'every_144_months', 'alle_einhundertvierundvierzig_monate': 'every_144_months',
    'كل_مائة_وتلاتة_وأربعين_يوم': 'every_143_days', 'كل_مائة_وتلاته_وأربعين_يوم': 'every_143_days', 'كل_مائة_وثلاثة_وأربعين_يوم': 'every_143_days', 'كل_مائة_وثلاثه_وأربعين_يوم': 'every_143_days', 'كل_مائه_وتلاتة_وأربعين_يوم': 'every_143_days', 'كل_مائه_وتلاته_وأربعين_يوم': 'every_143_days', 'كل_مائه_وثلاثة_وأربعين_يوم': 'every_143_days', 'كل_مائه_وثلاثه_وأربعين_يوم': 'every_143_days',
    'every_one_hundred_forty_three_days': 'every_143_days', 'alle_einhundertdreiundvierzig_tage': 'every_143_days',
    'كل_تسعة_وسبعين_سنة_وست_شهور': 'every_954_months', 'كل_تسعة_وسبعين_سنه_وست_شهور': 'every_954_months', 'كل_تسعه_وسبعين_سنة_وست_شهور': 'every_954_months', 'كل_تسعه_وسبعين_سنه_وست_شهور': 'every_954_months',
    'every_seventy_nine_years_and_six_months': 'every_954_months', 'alle_neunundsiebzig_jahre_und_sechs_monate': 'every_954_months',
    // R152: كل مائة وتلاته وأربعين شهر/مائة واتنين وأربعين يوم/تمانية وسبعين سنة وست شهور.
    'كل_مائة_وتلاته_وأربعين_شهر': 'every_143_months', 'كل_مائه_وتلاته_وأربعين_شهر': 'every_143_months',
    'كل_مائة_وثلاثه_وأربعين_شهر': 'every_143_months', 'كل_مائه_وثلاثه_وأربعين_شهر': 'every_143_months',
    'every_one_hundred_forty_three_months': 'every_143_months', 'alle_einhundertdreiundvierzig_monate': 'every_143_months',
    'كل_مائة_واتنين_وأربعين_يوم': 'every_142_days', 'كل_مائه_واتنين_وأربعين_يوم': 'every_142_days',
    'كل_مائة_واثنين_وأربعين_يوم': 'every_142_days', 'كل_مائه_واثنين_وأربعين_يوم': 'every_142_days',
    'every_one_hundred_forty_two_days': 'every_142_days', 'alle_einhundertzweiundvierzig_tage': 'every_142_days',
    'كل_تمانيه_وسبعين_سنه_وست_شهور': 'every_942_months',
    'كل_ثمانيه_وسبعين_سنه_وست_شهور': 'every_942_months',
    'every_seventy_eight_years_and_six_months': 'every_942_months', 'alle_achtundsiebzig_jahre_und_sechs_monate': 'every_942_months',
    // R151: كل مائة واتنين وأربعين شهر/مائة وواحد وأربعين يوم/سبعة وسبعين سنة وست شهور.
    'كل_مائة_واتنين_وأربعين_شهر': 'every_142_months', 'كل_مائه_واتنين_وأربعين_شهر': 'every_142_months',
    'كل_مائة_واثنين_وأربعين_شهر': 'every_142_months', 'كل_مائه_واثنين_وأربعين_شهر': 'every_142_months',
    'every_one_hundred_forty_two_months': 'every_142_months', 'alle_einhundertzweiundvierzig_monate': 'every_142_months',
    'كل_مائة_وواحد_وأربعين_يوم': 'every_141_days', 'كل_مائه_وواحد_وأربعين_يوم': 'every_141_days',
    'كل_مائة_وواحد_واربعين_يوم': 'every_141_days', 'كل_مائه_وواحد_واربعين_يوم': 'every_141_days',
    'every_one_hundred_forty_one_days': 'every_141_days', 'alle_einhunderteinundvierzig_tage': 'every_141_days',
    'كل_سبعة_وسبعين_سنة_وست_شهور': 'every_930_months', 'كل_سبعه_وسبعين_سنه_وست_شهور': 'every_930_months',
    'every_seventy_seven_years_and_six_months': 'every_930_months', 'alle_siebenundsiebzig_jahre_und_sechs_monate': 'every_930_months',
    // R150: كل مائة وواحد وأربعين شهر/مائة وأربعين يوم/ستة وسبعين سنة وست شهور.
    'كل_مائة_وواحد_وأربعين_شهر': 'every_141_months', 'كل_مائه_وواحد_وأربعين_شهر': 'every_141_months',
    'كل_مائة_وواحد_واربعين_شهر': 'every_141_months', 'كل_مائه_وواحد_واربعين_شهر': 'every_141_months',
    'every_one_hundred_forty_one_months': 'every_141_months', 'alle_einhunderteinundvierzig_monate': 'every_141_months',
    'كل_مائة_وأربعين_يوم': 'every_140_days', 'كل_مائه_وأربعين_يوم': 'every_140_days',
    'كل_مائة_واربعين_يوم': 'every_140_days', 'كل_مائه_واربعين_يوم': 'every_140_days',
    'every_one_hundred_forty_days': 'every_140_days', 'alle_einhundertvierzig_tage': 'every_140_days',
    'كل_ستة_وسبعين_سنة_وست_شهور': 'every_918_months', 'كل_سته_وسبعين_سنه_وست_شهور': 'every_918_months',
    'every_seventy_six_years_and_six_months': 'every_918_months', 'alle_sechsundsiebzig_jahre_und_sechs_monate': 'every_918_months',
    // R149: كل مائة وأربعين شهر/مائة وتسعة وتلاتين يوم/خمسة وسبعين سنة وست شهور.
    'كل_مائة_وأربعين_شهر': 'every_140_months', 'كل_مائه_وأربعين_شهر': 'every_140_months',
    'كل_مائة_واربعين_شهر': 'every_140_months', 'كل_مائه_واربعين_شهر': 'every_140_months',
    'every_one_hundred_forty_months': 'every_140_months', 'alle_einhundertvierzig_monate': 'every_140_months',
    'كل_مائة_وتسعة_وتلاتين_يوم': 'every_139_days', 'كل_مائه_وتسعه_وتلاتين_يوم': 'every_139_days',
    'كل_مائة_وتسعة_وثلاثين_يوم': 'every_139_days', 'كل_مائه_وتسعه_وثلاثين_يوم': 'every_139_days',
    'every_one_hundred_thirty_nine_days': 'every_139_days', 'alle_einhundertneununddreißig_tage': 'every_139_days',
    'كل_خمسة_وسبعين_سنة_وست_شهور': 'every_906_months', 'كل_خمسه_وسبعين_سنه_وست_شهور': 'every_906_months',
    'every_seventy_five_years_and_six_months': 'every_906_months', 'alle_fünfundsiebzig_jahre_und_sechs_monate': 'every_906_months',
    // R148: كل مائة وتسعة وتلاتين شهر/مائة وتمانية وتلاتين يوم/أربعة وسبعين سنة وست شهور.
    'كل_مائة_وتسعة_وتلاتين_شهر': 'every_139_months', 'كل_مائه_وتسعه_وتلاتين_شهر': 'every_139_months',
    'كل_مائة_وتسعة_وثلاثين_شهر': 'every_139_months', 'كل_مائه_وتسعه_وثلاثين_شهر': 'every_139_months',
    'every_one_hundred_thirty_nine_months': 'every_139_months', 'alle_einhundertneununddreißig_monate': 'every_139_months',
    'كل_مائة_وتمانية_وتلاتين_يوم': 'every_138_days', 'كل_مائه_وتمانيه_وتلاتين_يوم': 'every_138_days',
    'كل_مائة_وتمانية_وثلاثين_يوم': 'every_138_days', 'كل_مائه_وتمانيه_وثلاثين_يوم': 'every_138_days',
    'every_one_hundred_thirty_eight_days': 'every_138_days', 'alle_einhundertachtunddreißig_tage': 'every_138_days',
    'كل_أربعة_وسبعين_سنة_وست_شهور': 'every_894_months', 'كل_أربعه_وسبعين_سنه_وست_شهور': 'every_894_months',
    'every_seventy_four_years_and_six_months': 'every_894_months', 'alle_vierundsiebzig_jahre_und_sechs_monate': 'every_894_months',
    // R147: كل مائة وتمانية وتلاتين شهر/مائة وسبعة وتلاتين يوم/تلاتة وسبعين سنة وست شهور.
    'كل_مائة_وتمانية_وتلاتين_شهر': 'every_138_months', 'كل_مائه_وتمانيه_وتلاتين_شهر': 'every_138_months',
    'كل_مائة_وتمانية_وثلاثين_شهر': 'every_138_months', 'كل_مائه_وتمانيه_وثلاثين_شهر': 'every_138_months',
    'every_one_hundred_thirty_eight_months': 'every_138_months', 'alle_einhundertachtunddreißig_monate': 'every_138_months',
    'كل_مائة_وسبعة_وتلاتين_يوم': 'every_137_days', 'كل_مائه_وسبعه_وتلاتين_يوم': 'every_137_days',
    'كل_مائة_وسبعة_وثلاثين_يوم': 'every_137_days', 'كل_مائه_وسبعه_وثلاثين_يوم': 'every_137_days',
    'every_one_hundred_thirty_seven_days': 'every_137_days', 'alle_einhundertsiebenunddreißig_tage': 'every_137_days',
    'كل_تلاتة_وسبعين_سنة_وست_شهور': 'every_882_months', 'كل_تلاته_وسبعين_سنه_وست_شهور': 'every_882_months',
    'every_seventy_three_years_and_six_months': 'every_882_months', 'alle_dreiundsiebzig_jahre_und_sechs_monate': 'every_882_months',
    // R146: كل مائة وسبعة وتلاتين شهر/مائة وستة وتلاتين يوم/اتنين وسبعين سنة وست شهور.
    'كل_مائة_وسبعة_وتلاتين_شهر': 'every_137_months', 'كل_مائه_وسبعه_وتلاتين_شهر': 'every_137_months',
    'كل_مائة_وسبعة_وثلاثين_شهر': 'every_137_months', 'كل_مائه_وسبعه_وثلاثين_شهر': 'every_137_months',
    'every_one_hundred_thirty_seven_months': 'every_137_months', 'alle_einhundertsiebenunddreißig_monate': 'every_137_months',
    'كل_مائة_وستة_وتلاتين_يوم': 'every_136_days', 'كل_مائه_وسته_وتلاتين_يوم': 'every_136_days',
    'كل_مائة_وستة_وثلاثين_يوم': 'every_136_days', 'كل_مائه_وسته_وثلاثين_يوم': 'every_136_days',
    'every_one_hundred_thirty_six_days': 'every_136_days', 'alle_einhundertsechsunddreißig_tage': 'every_136_days',
    'كل_اتنين_وسبعين_سنة_وست_شهور': 'every_870_months', 'كل_اتنين_وسبعين_سنه_وست_شهور': 'every_870_months',
    'every_seventy_two_years_and_six_months': 'every_870_months', 'alle_zweiundsiebzig_jahre_und_sechs_monate': 'every_870_months',
    // R145: كل مائة وستة وتلاتين شهر/مائة وخمسة وتلاتين يوم/واحد وسبعين سنة وست شهور.
    'كل_مائة_وستة_وتلاتين_شهر': 'every_136_months', 'كل_مائه_وسته_وتلاتين_شهر': 'every_136_months',
    'كل_مائة_وستة_وثلاثين_شهر': 'every_136_months', 'كل_مائه_وسته_وثلاثين_شهر': 'every_136_months',
    'every_one_hundred_thirty_six_months': 'every_136_months', 'alle_einhundertsechsunddreißig_monate': 'every_136_months',
    'كل_مائة_وخمسة_وتلاتين_يوم': 'every_135_days', 'كل_مائه_وخمسه_وتلاتين_يوم': 'every_135_days',
    'كل_مائة_وخمسة_وثلاثين_يوم': 'every_135_days', 'كل_مائه_وخمسه_وثلاثين_يوم': 'every_135_days',
    'every_one_hundred_thirty_five_days': 'every_135_days', 'alle_einhundertfünfunddreißig_tage': 'every_135_days',
    'كل_واحد_وسبعين_سنة_وست_شهور': 'every_858_months', 'كل_واحد_وسبعين_سنه_وست_شهور': 'every_858_months',
    'every_seventy_one_years_and_six_months': 'every_858_months', 'alle_einundsiebzig_jahre_und_sechs_monate': 'every_858_months',
    // R144: كل مائة وخمسة وتلاتين شهر/مائة وأربعة وتلاتين يوم/سبعين سنة وست شهور.
    'كل_مائة_وخمسة_وتلاتين_شهر': 'every_135_months', 'كل_مائه_وخمسه_وتلاتين_شهر': 'every_135_months',
    'كل_مائة_وخمسة_وثلاثين_شهر': 'every_135_months', 'كل_مائه_وخمسه_وثلاثين_شهر': 'every_135_months',
    'every_one_hundred_thirty_five_months': 'every_135_months', 'alle_einhundertfünfunddreißig_monate': 'every_135_months',
    'كل_مائة_وأربعة_وتلاتين_يوم': 'every_134_days', 'كل_مائه_وأربعه_وتلاتين_يوم': 'every_134_days',
    'كل_مائة_وأربعة_وثلاثين_يوم': 'every_134_days', 'كل_مائه_وأربعه_وثلاثين_يوم': 'every_134_days',
    'every_one_hundred_thirty_four_days': 'every_134_days', 'alle_einhundertvierunddreißig_tage': 'every_134_days',
    'كل_سبعين_سنة_وست_شهور': 'every_846_months', 'كل_سبعين_سنه_وست_شهور': 'every_846_months',
    'every_seventy_years_and_six_months': 'every_846_months', 'alle_siebzig_jahre_und_sechs_monate': 'every_846_months',
    // R143: كل مائة وأربعة وتلاتين شهر/مائة وتلاتة وتلاتين يوم/تسعة وستين سنة وست شهور.
    'كل_مائة_وأربعة_وتلاتين_شهر': 'every_134_months', 'كل_مائه_وأربعه_وتلاتين_شهر': 'every_134_months',
    'كل_مائة_وأربعة_وثلاثين_شهر': 'every_134_months', 'كل_مائه_وأربعه_وثلاثين_شهر': 'every_134_months',
    'every_one_hundred_thirty_four_months': 'every_134_months', 'alle_einhundertvierunddreißig_monate': 'every_134_months',
    'كل_مائة_وتلاتة_وتلاتين_يوم': 'every_133_days', 'كل_مائه_وتلاته_وتلاتين_يوم': 'every_133_days',
    'كل_مائة_وثلاثة_وثلاثين_يوم': 'every_133_days', 'كل_مائه_وثلاثه_وثلاثين_يوم': 'every_133_days',
    'every_one_hundred_thirty_three_days': 'every_133_days', 'alle_einhundertdreiunddreißig_tage': 'every_133_days',
    'كل_تسعة_وستين_سنة_وست_شهور': 'every_834_months', 'كل_تسعه_وستين_سنه_وست_شهور': 'every_834_months',
    'every_sixty_nine_years_and_six_months': 'every_834_months', 'alle_neunundsechzig_jahre_und_sechs_monate': 'every_834_months',
    // R142: كل مائة وتلاتة وتلاتين شهر/مائة واتنين وتلاتين يوم/تمانية وستين سنة وست شهور.
    'كل_مائة_وتلاتة_وتلاتين_شهر': 'every_133_months', 'كل_مائه_وتلاته_وتلاتين_شهر': 'every_133_months',
    'كل_مائة_وثلاثة_وثلاثين_شهر': 'every_133_months', 'كل_مائه_وثلاثه_وثلاثين_شهر': 'every_133_months',
    'every_one_hundred_thirty_three_months': 'every_133_months', 'alle_einhundertdreiunddreißig_monate': 'every_133_months',
    'كل_مائة_واتنين_وتلاتين_يوم': 'every_132_days', 'كل_مائه_واتنين_وتلاتين_يوم': 'every_132_days',
    'كل_مائة_واثنين_وثلاثين_يوم': 'every_132_days', 'كل_مائه_واثنين_وثلاثين_يوم': 'every_132_days',
    'every_one_hundred_thirty_two_days': 'every_132_days', 'alle_einhundertzweiunddreißig_tage': 'every_132_days',
    'كل_تمانية_وستين_سنة_وست_شهور': 'every_822_months', 'كل_تمانيه_وستين_سنه_وست_شهور': 'every_822_months',
    'every_sixty_eight_years_and_six_months': 'every_822_months', 'alle_achtundsechzig_jahre_und_sechs_monate': 'every_822_months',
    // R141: كل مائة واتنين وتلاتين شهر/مائة وواحد وتلاتين يوم/سبعة وستين سنة وست شهور.
    'كل_مائة_واتنين_وتلاتين_شهر': 'every_132_months', 'كل_مائه_واتنين_وتلاتين_شهر': 'every_132_months',
    'كل_مائة_واثنين_وثلاثين_شهر': 'every_132_months', 'كل_مائه_واثنين_وثلاثين_شهر': 'every_132_months',
    'every_one_hundred_thirty_two_months': 'every_132_months', 'alle_einhundertzweiunddreißig_monate': 'every_132_months',
    'كل_مائة_وواحد_وتلاتين_يوم': 'every_131_days', 'كل_مائه_وواحد_وتلاتين_يوم': 'every_131_days',
    'كل_مائة_وواحد_وثلاثين_يوم': 'every_131_days', 'كل_مائه_وواحد_وثلاثين_يوم': 'every_131_days',
    'every_one_hundred_thirty_one_days': 'every_131_days', 'alle_einhunderteinunddreißig_tage': 'every_131_days',
    'كل_سبعة_وستين_سنة_وست_شهور': 'every_810_months', 'كل_سبعه_وستين_سنه_وست_شهور': 'every_810_months',
    'every_sixty_seven_years_and_six_months': 'every_810_months', 'alle_siebenundsechzig_jahre_und_sechs_monate': 'every_810_months',
    // R140: كل مائة وواحد وتلاتين شهر/مائة وتلاتين يوم/ستة وستين سنة وست شهور.
    'كل_مائة_وواحد_وتلاتين_شهر': 'every_131_months', 'كل_مائه_وواحد_وتلاتين_شهر': 'every_131_months',
    'كل_مائة_وواحد_وثلاثين_شهر': 'every_131_months', 'كل_مائه_وواحد_وثلاثين_شهر': 'every_131_months',
    'every_one_hundred_thirty_one_months': 'every_131_months', 'alle_einhunderteinunddreißig_monate': 'every_131_months',
    'كل_مائة_وتلاتين_يوم': 'every_130_days', 'كل_مائه_وتلاتين_يوم': 'every_130_days',
    'every_one_hundred_thirty_days': 'every_130_days', 'alle_einhundertdreißig_tage': 'every_130_days',
    'كل_ستة_وستين_سنة_وست_شهور': 'every_798_months', 'كل_سته_وستين_سنه_وست_شهور': 'every_798_months',
    'every_sixty_six_years_and_six_months': 'every_798_months', 'alle_sechsundsechzig_jahre_und_sechs_monate': 'every_798_months',
    // R139: كل مائة وتسعة وعشرين شهر/مائة وتمانية وعشرين يوم/أربعة وستين سنة وست شهور.
    'كل_مائة_وتلاتين_شهر': 'every_130_months', 'كل_مائه_وتلاتين_شهر': 'every_130_months',
    'كل_مائة_وثلاثين_شهر': 'every_130_months', 'كل_مائه_وثلاثين_شهر': 'every_130_months',
    'every_one_hundred_thirty_months': 'every_130_months', 'alle_einhundertdreißig_monate': 'every_130_months',
    'كل_مائة_وتسعة_وعشرين_يوم': 'every_129_days', 'كل_مائه_وتسعه_وعشرين_يوم': 'every_129_days',
    'every_one_hundred_twenty_nine_days': 'every_129_days', 'alle_einhundertneunundzwanzig_tage': 'every_129_days',
    'كل_خمسة_وستين_سنة_وست_شهور': 'every_786_months', 'كل_خمسه_وستين_سنه_وست_شهور': 'every_786_months',
    'every_sixty_five_years_and_six_months': 'every_786_months', 'alle_fünfundsechzig_jahre_und_sechs_monate': 'every_786_months',
    // R138: كل مائة وتسعة وعشرين شهر/مائة وتمانية وعشرين يوم/أربعة وستين سنة وست شهور.
    'كل_مائة_وتسعة_وعشرين_شهر': 'every_129_months', 'كل_مائه_وتسعه_وعشرين_شهر': 'every_129_months',
    'every_one_hundred_twenty_nine_months': 'every_129_months', 'alle_einhundertneunundzwanzig_monate': 'every_129_months',
    'كل_مائة_وتمانية_وعشرين_يوم': 'every_128_days', 'كل_مائه_وتمانيه_وعشرين_يوم': 'every_128_days',
    'every_one_hundred_twenty_eight_days': 'every_128_days', 'alle_einhundertachtundzwanzig_tage': 'every_128_days',
    'كل_أربعة_وستين_سنة_وست_شهور': 'every_774_months', 'كل_أربعه_وستين_سنه_وست_شهور': 'every_774_months',
    'كل_اربعة_وستين_سنة_وست_شهور': 'every_774_months', 'كل_اربعه_وستين_سنه_وست_شهور': 'every_774_months',
    'every_sixty_four_years_and_six_months': 'every_774_months', 'alle_vierundsechzig_jahre_und_sechs_monate': 'every_774_months',
    // R137: كل مائة وتمانية وعشرين شهر/مائة وسبعة وعشرين يوم/تلاتة وستين سنة وست شهور.
    'كل_مائة_وتمانية_وعشرين_شهر': 'every_128_months', 'كل_مائه_وتمانيه_وعشرين_شهر': 'every_128_months',
    'every_one_hundred_twenty_eight_months': 'every_128_months', 'alle_einhundertachtundzwanzig_monate': 'every_128_months',
    'كل_مائة_وسبعة_وعشرين_يوم': 'every_127_days', 'كل_مائه_وسبعه_وعشرين_يوم': 'every_127_days',
    'every_one_hundred_twenty_seven_days': 'every_127_days', 'alle_einhundertsiebenundzwanzig_tage': 'every_127_days',
    'كل_تلاتة_وستين_سنة_وست_شهور': 'every_762_months', 'كل_تلاته_وستين_سنه_وست_شهور': 'every_762_months',
    'كل_ثلاثة_وستين_سنة_وست_شهور': 'every_762_months', 'كل_ثلاثه_وستين_سنه_وست_شهور': 'every_762_months',
    'every_sixty_three_years_and_six_months': 'every_762_months', 'alle_dreiundsechzig_jahre_und_sechs_monate': 'every_762_months',
    // R136: كل مائة وسبعة وعشرين شهر/مائة وستة وعشرين يوم/اتنين وستين سنة وست شهور.
    'كل_مائة_وسبعة_وعشرين_شهر': 'every_127_months', 'كل_مائه_وسبعه_وعشرين_شهر': 'every_127_months',
    'every_one_hundred_twenty_seven_months': 'every_127_months', 'alle_einhundertsiebenundzwanzig_monate': 'every_127_months',
    'كل_مائة_وستة_وعشرين_يوم': 'every_126_days', 'كل_مائه_وسته_وعشرين_يوم': 'every_126_days',
    'every_one_hundred_twenty_six_days': 'every_126_days', 'alle_einhundertsechsundzwanzig_tage': 'every_126_days',
    'كل_اتنين_وستين_سنة_وست_شهور': 'every_750_months', 'كل_اتنين_وستين_سنه_وست_شهور': 'every_750_months',
    'كل_اثنين_وستين_سنة_وست_شهور': 'every_750_months', 'كل_اثنين_وستين_سنه_وست_شهور': 'every_750_months',
    'every_sixty_two_years_and_six_months': 'every_750_months', 'alle_zweiundsechzig_jahre_und_sechs_monate': 'every_750_months',
    // R135: كل مائة وستة وعشرين شهر/مائة وخمسة وعشرين يوم/واحد وستين سنة وست شهور.
    'كل_مائة_وستة_وعشرين_شهر': 'every_126_months', 'كل_مائه_وسته_وعشرين_شهر': 'every_126_months',
    'every_one_hundred_twenty_six_months': 'every_126_months', 'alle_einhundertsechsundzwanzig_monate': 'every_126_months',
    'كل_مائة_وخمسة_وعشرين_يوم': 'every_125_days',
    'كل_مائه_وخمسه_وعشرين_يوم': 'every_125_days',
    'every_one_hundred_twenty_five_days': 'every_125_days', 'alle_einhundertfünfundzwanzig_tage': 'every_125_days',
    'كل_واحد_وستين_سنة_وست_شهور': 'every_738_months', 'كل_واحد_وستين_سنه_وست_شهور': 'every_738_months',
    'every_sixty_one_years_and_six_months': 'every_738_months', 'alle_einundsechzig_jahre_und_sechs_monate': 'every_738_months',
    // R134: كل مائة وخمسة وعشرين شهر/مائة وأربعة وعشرين يوم/ستين سنة وست شهور.
    'كل_مائة_وخمسة_وعشرين_شهر': 'every_125_months', 'كل_مائه_وخمسه_وعشرين_شهر': 'every_125_months',
    'every_one_hundred_twenty_five_months': 'every_125_months', 'alle_einhundertfünfundzwanzig_monate': 'every_125_months',
    'كل_مائة_وأربعة_وعشرين_يوم': 'every_124_days', 'كل_مائة_واربعة_وعشرين_يوم': 'every_124_days',
    'كل_مائه_وأربعه_وعشرين_يوم': 'every_124_days', 'كل_مائه_واربعه_وعشرين_يوم': 'every_124_days',
    'every_one_hundred_twenty_four_days': 'every_124_days', 'alle_einhundertvierundzwanzig_tage': 'every_124_days',
    'كل_ستين_سنة_وست_شهور': 'every_726_months', 'كل_ستين_سنه_وست_شهور': 'every_726_months',
    'every_sixty_years_and_six_months': 'every_726_months', 'alle_sechzig_jahre_und_sechs_monate': 'every_726_months',
    // R133: كل مائة وأربعة وعشرين شهر/مائة وثلاثة وعشرين يوم/تسعة وخمسين سنة وست شهور.
    'كل_مائه_وأربعه_وعشرين_شهر': 'every_124_months', 'كل_مائة_وأربعة_وعشرين_شهر': 'every_124_months',
    'كل_مائه_واربعه_وعشرين_شهر': 'every_124_months', 'كل_مائة_واربعة_وعشرين_شهر': 'every_124_months',
    'every_one_hundred_twenty_four_months': 'every_124_months', 'alle_einhundertvierundzwanzig_monate': 'every_124_months',
    'كل_مائه_وثلاثه_وعشرين_يوم': 'every_123_days', 'كل_مائة_وثلاثة_وعشرين_يوم': 'every_123_days',
    'كل_مائه_وتلاته_وعشرين_يوم': 'every_123_days', 'كل_مائة_وتلاتة_وعشرين_يوم': 'every_123_days',
    'every_one_hundred_twenty_three_days': 'every_123_days', 'alle_einhundertdreiundzwanzig_tage': 'every_123_days',
    'كل_تسعه_وخمسين_سنه_وست_شهور': 'every_714_months', 'كل_تسعة_وخمسين_سنة_وست_شهور': 'every_714_months',
    'every_fifty_nine_years_and_six_months': 'every_714_months',
    'alle_neunundfünfzig_jahre_und_sechs_monate': 'every_714_months',
    // R132: كل مائة وثلاثة وعشرين شهر/مائة واثنين وعشرين يوم/ثمانية وخمسين سنة وست شهور.
    'كل_مائه_وثلاثه_وعشرين_شهر': 'every_123_months', 'كل_مائة_وثلاثة_وعشرين_شهر': 'every_123_months',
    'كل_مائه_وتلاته_وعشرين_شهر': 'every_123_months', 'كل_مائة_وتلاتة_وعشرين_شهر': 'every_123_months',
    'every_one_hundred_twenty_three_months': 'every_123_months', 'alle_einhundertdreiundzwanzig_monate': 'every_123_months',
    'كل_مائه_واثنين_وعشرين_يوم': 'every_122_days', 'كل_مائة_واثنين_وعشرين_يوم': 'every_122_days',
    'كل_مائه_واتنين_وعشرين_يوم': 'every_122_days', 'كل_مائة_واتنين_وعشرين_يوم': 'every_122_days',
    'every_one_hundred_twenty_two_days': 'every_122_days', 'alle_einhundertzweiundzwanzig_tage': 'every_122_days',
    'كل_ثمانيه_وخمسين_سنه_وست_شهور': 'every_702_months', 'كل_ثمانية_وخمسين_سنة_وست_شهور': 'every_702_months',
    'كل_تمانيه_وخمسين_سنه_وست_شهور': 'every_702_months', 'كل_تمانية_وخمسين_سنة_وست_شهور': 'every_702_months',
    'every_fifty_eight_years_and_six_months': 'every_702_months',
    'alle_achtundfünfzig_jahre_und_sechs_monate': 'every_702_months',
    // R131: كل مائة واثنين وعشرين شهر/مائة وواحد وعشرين يوم/سبعة وخمسين سنة وست شهور.
    'كل_مائه_واثنين_وعشرين_شهر': 'every_122_months', 'كل_مائة_واثنين_وعشرين_شهر': 'every_122_months',
    'كل_مائه_واتنين_وعشرين_شهر': 'every_122_months', 'كل_مائة_واتنين_وعشرين_شهر': 'every_122_months',
    'every_one_hundred_twenty_two_months': 'every_122_months', 'alle_einhundertzweiundzwanzig_monate': 'every_122_months',
    'كل_مائه_وواحد_وعشرين_يوم': 'every_121_days', 'كل_مائة_وواحد_وعشرين_يوم': 'every_121_days',
    'every_one_hundred_twenty_one_days': 'every_121_days', 'alle_einhunderteinundzwanzig_tage': 'every_121_days',
    'كل_سبعه_وخمسين_سنه_وست_شهور': 'every_690_months', 'كل_سبعة_وخمسين_سنة_وست_شهور': 'every_690_months',
    'every_fifty_seven_years_and_six_months': 'every_690_months',
    'alle_siebenundfünfzig_jahre_und_sechs_monate': 'every_690_months',
    // R130: كل مائة وواحد وعشرين شهر/مائة وعشرين يوم/ستة وخمسين سنة وست شهور.,
    'كل_مائه_وواحد_وعشرين_شهر': 'every_121_months', 'كل_مائة_وواحد_وعشرين_شهر': 'every_121_months',
    'every_one_hundred_twenty_one_months': 'every_121_months', 'alle_einhunderteinundzwanzig_monate': 'every_121_months',
    'كل_مائه_وعشرين_يوم': 'every_120_days', 'كل_مائة_وعشرين_يوم': 'every_120_days',
    'every_one_hundred_twenty_days': 'every_120_days', 'alle_einhundertzwanzig_tage': 'every_120_days',
    'كل_سته_وخمسين_سنه_وست_شهور': 'every_678_months', 'كل_ستة_وخمسين_سنة_وست_شهور': 'every_678_months',
    'every_fifty_six_years_and_six_months': 'every_678_months',
    'alle_sechsundfünfzig_jahre_und_sechs_monate': 'every_678_months',
    // R129: كل مائة وعشرين شهر/مائة وتسعة عشر يوم/خمسة وخمسين سنة وست شهور.
    'كل_مائه_وعشرين_شهر': 'every_120_months', 'كل_مائة_وعشرين_شهر': 'every_120_months',
    'every_one_hundred_twenty_months': 'every_120_months', 'alle_einhundertzwanzig_monate': 'every_120_months',
    'كل_مائه_وتسعه_عشر_يوم': 'every_119_days', 'كل_مائة_وتسعة_عشر_يوم': 'every_119_days',
    'كل_مائه_وتسع_عشر_يوم': 'every_119_days', 'كل_مائة_وتسع_عشر_يوم': 'every_119_days',
    'كل_مائه_وتسعتاشر_يوم': 'every_119_days', 'كل_مائة_وتسعتاشر_يوم': 'every_119_days',
    'every_one_hundred_nineteen_days': 'every_119_days', 'alle_einhundertneunzehn_tage': 'every_119_days',
    'كل_خمسه_وخمسين_سنه_وست_شهور': 'every_666_months', 'كل_خمسة_وخمسين_سنة_وست_شهور': 'every_666_months',
    'every_fifty_five_years_and_six_months': 'every_666_months',
    'alle_fünfundfünfzig_jahre_und_sechs_monate': 'every_666_months',
    // R128: كل مائة وتسعة عشر شهر/مائة وثمانية عشر يوم/أربعة وخمسين سنة وست شهور.
    'كل_مائه_وتسعه_عشر_شهر': 'every_119_months', 'كل_مائة_وتسعة_عشر_شهر': 'every_119_months',
    'كل_مائه_وتسع_عشر_شهر': 'every_119_months', 'كل_مائة_وتسع_عشر_شهر': 'every_119_months',
    'كل_مائه_وتسعتاشر_شهر': 'every_119_months', 'كل_مائة_وتسعتاشر_شهر': 'every_119_months',
    'every_one_hundred_nineteen_months': 'every_119_months', 'alle_einhundertneunzehn_monate': 'every_119_months',
    'كل_مائه_وثمانيه_عشر_يوم': 'every_118_days', 'كل_مائة_وثمانية_عشر_يوم': 'every_118_days',
    'كل_مائه_وثماني_عشر_يوم': 'every_118_days', 'كل_مائة_وثماني_عشر_يوم': 'every_118_days',
    'كل_مائه_وتمنتاشر_يوم': 'every_118_days', 'كل_مائة_وتمنتاشر_يوم': 'every_118_days',
    'every_one_hundred_eighteen_days': 'every_118_days', 'alle_einhundertachtzehn_tage': 'every_118_days',
    'كل_أربعه_وخمسين_سنه_وست_شهور': 'every_654_months', 'كل_أربعة_وخمسين_سنة_وست_شهور': 'every_654_months',
    'كل_اربعه_وخمسين_سنه_وست_شهور': 'every_654_months', 'كل_اربعة_وخمسين_سنة_وست_شهور': 'every_654_months',
    'every_fifty_four_years_and_six_months': 'every_654_months', 'alle_vierundfünfzig_jahre_und_sechs_monate': 'every_654_months',
    // R127: كل مائة وثمانية عشر شهر/مائة وسبعة عشر يوم/ثلاثة وخمسين سنة وست شهور.
    'كل_مائه_وثمانيه_عشر_شهر': 'every_118_months', 'كل_مائة_وثمانية_عشر_شهر': 'every_118_months',
    'كل_مائه_وثماني_عشر_شهر': 'every_118_months', 'كل_مائة_وثماني_عشر_شهر': 'every_118_months',
    'كل_مائه_وتمنتاشر_شهر': 'every_118_months', 'كل_مائة_وتمنتاشر_شهر': 'every_118_months',
    'every_one_hundred_eighteen_months': 'every_118_months', 'alle_einhundertachtzehn_monate': 'every_118_months',
    'كل_مائه_وسبعه_عشر_يوم': 'every_117_days', 'كل_مائة_وسبعة_عشر_يوم': 'every_117_days',
    'كل_مائه_وسبع_عشر_يوم': 'every_117_days', 'كل_مائة_وسبع_عشر_يوم': 'every_117_days',
    'كل_مائه_وسبعتاشر_يوم': 'every_117_days', 'كل_مائة_وسبعتاشر_يوم': 'every_117_days',
    'every_one_hundred_seventeen_days': 'every_117_days', 'alle_einhundertsiebzehn_tage': 'every_117_days',
    'كل_ثلاثه_وخمسين_سنه_وست_شهور': 'every_642_months', 'كل_ثلاثة_وخمسين_سنة_وست_شهور': 'every_642_months',
    'كل_تلاته_وخمسين_سنه_وست_شهور': 'every_642_months', 'كل_تلاتة_وخمسين_سنة_وست_شهور': 'every_642_months',
    'every_fifty_three_years_and_six_months': 'every_642_months', 'alle_dreiundfünfzig_jahre_und_sechs_monate': 'every_642_months',
    // R126: كل مائة وسبعة عشر شهر/مائة وستة عشر يوم/اثنين وخمسين سنة وست شهور.
    'كل_مائه_وسبعه_عشر_شهر': 'every_117_months', 'كل_مائة_وسبعة_عشر_شهر': 'every_117_months',
    'كل_مائه_وسبع_عشر_شهر': 'every_117_months', 'كل_مائة_وسبع_عشر_شهر': 'every_117_months',
    'كل_مائه_وسبعتاشر_شهر': 'every_117_months', 'every_one_hundred_seventeen_months': 'every_117_months',
    'alle_einhundertsiebzehn_monate': 'every_117_months', 'كل_مائه_وسته_عشر_يوم': 'every_116_days',
    'كل_مائة_وستة_عشر_يوم': 'every_116_days', 'كل_مائة_وست_عشر_يوم': 'every_116_days',
    'كل_مائه_وست_عشر_يوم': 'every_116_days', 'كل_مائه_وستاشر_يوم': 'every_116_days',
    'every_one_hundred_sixteen_days': 'every_116_days', 'alle_einhundertsechzehn_tage': 'every_116_days',
    'كل_اثنين_وخمسين_سنه_وست_شهور': 'every_630_months', 'كل_اثنين_وخمسين_سنة_وست_شهور': 'every_630_months',
    'كل_اتنين_وخمسين_سنه_وست_شهور': 'every_630_months', 'كل_اتنين_وخمسين_سنة_وست_شهور': 'every_630_months',
    'every_fifty_two_years_and_six_months': 'every_630_months',
    'alle_zweiundfünfzig_jahre_und_sechs_monate': 'every_630_months',
    // R125: كل مائة وستة عشر شهر/مائة وخمسة عشر يوم/واحد وخمسين سنة وست شهور.
    'كل_مائه_وسته_عشر_شهر': 'every_116_months', 'كل_مائة_وستة_عشر_شهر': 'every_116_months',
    'كل_مائه_وست_عشر_شهر': 'every_116_months', 'كل_مائة_وست_عشر_شهر': 'every_116_months',
    'كل_مائه_وستاشر_شهر': 'every_116_months', 'every_one_hundred_sixteen_months': 'every_116_months',
    'alle_einhundertsechzehn_monate': 'every_116_months', 'كل_مائه_وخمسه_عشر_يوم': 'every_115_days',
    'كل_مائة_وخمسة_عشر_يوم': 'every_115_days', 'كل_مائة_وخمس_عشر_يوم': 'every_115_days',
    'كل_مائه_وخمس_عشر_يوم': 'every_115_days', 'كل_مائه_وخمستاشر_يوم': 'every_115_days',
    'every_one_hundred_fifteen_days': 'every_115_days', 'alle_einhundertfünfzehn_tage': 'every_115_days',
    'كل_واحد_وخمسين_سنه_وست_شهور': 'every_618_months', 'كل_واحد_وخمسين_سنة_وست_شهور': 'every_618_months',
    'every_fifty_one_years_and_six_months': 'every_618_months',
    'alle_einundfünfzig_jahre_und_sechs_monate': 'every_618_months',
    // R124: كل مائة وخمسة عشر شهر/مائة وأربعة عشر يوم/خمسين سنة وست شهور.
    'كل_مائه_وخمسه_عشر_شهر': 'every_115_months', 'كل_مائة_وخمسة_عشر_شهر': 'every_115_months',
    'كل_مائه_وخمس_عشر_شهر': 'every_115_months', 'كل_مائة_وخمس_عشر_شهر': 'every_115_months',
    'كل_مائه_وخمستاشر_شهر': 'every_115_months', 'every_one_hundred_fifteen_months': 'every_115_months',
    'alle_einhundertfünfzehn_monate': 'every_115_months', 'كل_مائه_وأربعه_عشر_يوم': 'every_114_days',
    'كل_مائة_وأربعة_عشر_يوم': 'every_114_days', 'كل_مائة_وأربع_عشر_يوم': 'every_114_days',
    'كل_مائه_وأربع_عشر_يوم': 'every_114_days', 'كل_مائه_واربعتاشر_يوم': 'every_114_days',
    'every_one_hundred_fourteen_days': 'every_114_days', 'alle_einhundertvierzehn_tage': 'every_114_days',
    'كل_خمسين_سنه_وست_شهور': 'every_606_months', 'كل_خمسين_سنة_وست_شهور': 'every_606_months',
    'every_fifty_years_and_six_months': 'every_606_months',
    'alle_fünfzig_jahre_und_sechs_monate': 'every_606_months',
    // R123: كل مائة وأربعة عشر شهر/مائة وثلاثة عشر يوم/تسعة وأربعين سنة وست شهور.
    'كل_مائه_وأربعه_عشر_شهر': 'every_114_months', 'كل_مائة_وأربعة_عشر_شهر': 'every_114_months',
    'كل_مائه_وأربع_عشر_شهر': 'every_114_months', 'كل_مائة_وأربع_عشر_شهر': 'every_114_months',
    'كل_مائه_واربعتاشر_شهر': 'every_114_months', 'every_one_hundred_fourteen_months': 'every_114_months',
    'alle_einhundertvierzehn_monate': 'every_114_months', 'كل_مائه_وثلاثه_عشر_يوم': 'every_113_days',
    'كل_مائة_وثلاثة_عشر_يوم': 'every_113_days', 'كل_مائة_وثلاث_عشر_يوم': 'every_113_days',
    'كل_مائه_وثلاث_عشر_يوم': 'every_113_days', 'كل_مائه_وتلتاشر_يوم': 'every_113_days',
    'every_one_hundred_thirteen_days': 'every_113_days', 'alle_einhundertdreizehn_tage': 'every_113_days',
    'كل_تسعه_وأربعين_سنه_وست_شهور': 'every_594_months', 'كل_تسعة_وأربعين_سنة_وست_شهور': 'every_594_months',
    'كل_تسعه_واربعين_سنه_وست_شهور': 'every_594_months', 'every_forty_nine_years_and_six_months': 'every_594_months',
    'alle_neunundvierzig_jahre_und_sechs_monate': 'every_594_months',
    // R122: كل مائة وثلاثة عشر شهر/مائة واثني عشر يوم/ثمانية وأربعين سنة وست شهور.
    'كل_مائه_وثلاثه_عشر_شهر': 'every_113_months', 'كل_مائة_وثلاثة_عشر_شهر': 'every_113_months',
    'كل_مائة_وثلاث_عشر_شهر': 'every_113_months', 'كل_مائه_وتلتاشر_شهر': 'every_113_months',
    'every_one_hundred_thirteen_months': 'every_113_months', 'alle_einhundertdreizehn_monate': 'every_113_months',
    'كل_مائه_واثني_عشر_يوم': 'every_112_days', 'كل_مائة_واثني_عشر_يوم': 'every_112_days',
    'كل_مائة_واثنا_عشر_يوم': 'every_112_days', 'كل_مائه_واتناشر_يوم': 'every_112_days',
    'every_one_hundred_twelve_days': 'every_112_days', 'alle_einhundertzwölf_tage': 'every_112_days',
    'كل_ثمانيه_وأربعين_سنه_وست_شهور': 'every_582_months', 'كل_ثمانية_وأربعين_سنة_وست_شهور': 'every_582_months',
    'كل_ثمانيه_واربعين_سنه_وست_شهور': 'every_582_months', 'every_forty_eight_years_and_six_months': 'every_582_months',
    'alle_achtundvierzig_jahre_und_sechs_monate': 'every_582_months',
    // R121: كل مائة واثني عشر شهر/مائة وأحد عشر يوم/سبعة وأربعين سنة وست شهور.
    'كل_مائه_واثني_عشر_شهر': 'every_112_months', 'كل_مائة_واثني_عشر_شهر': 'every_112_months',
    'كل_مائة_واثنا_عشر_شهر': 'every_112_months', 'كل_مائه_واتناشر_شهر': 'every_112_months',
    'every_one_hundred_twelve_months': 'every_112_months', 'alle_einhundertzwölf_monate': 'every_112_months',
    'كل_مائه_وأحد_عشر_يوم': 'every_111_days', 'كل_مائة_وأحد_عشر_يوم': 'every_111_days',
    'كل_مائة_واحد_عشر_يوم': 'every_111_days', 'كل_مائه_وحداشر_يوم': 'every_111_days',
    'every_one_hundred_eleven_days': 'every_111_days', 'alle_einhundertelf_tage': 'every_111_days',
    'كل_سبعه_وأربعين_سنه_وست_شهور': 'every_570_months', 'كل_سبعة_وأربعين_سنة_وست_شهور': 'every_570_months',
    'كل_سبعه_واربعين_سنه_وست_شهور': 'every_570_months', 'every_forty_seven_years_and_six_months': 'every_570_months',
    'alle_siebenundvierzig_jahre_und_sechs_monate': 'every_570_months',
    // R120: كل مائة وأحد عشر شهر/مائة وعشرة يوم/ستة وأربعين سنة وست شهور.
    'كل_مائه_وأحد_عشر_شهر': 'every_111_months', 'كل_مائة_وأحد_عشر_شهر': 'every_111_months',
    'كل_مائة_واحد_عشر_شهر': 'every_111_months', 'كل_مائه_وحداشر_شهر': 'every_111_months',
    'every_one_hundred_eleven_months': 'every_111_months', 'alle_einhundertelf_monate': 'every_111_months',
    'كل_مائه_وعشره_يوم': 'every_110_days', 'كل_مائة_وعشرة_يوم': 'every_110_days',
    'every_one_hundred_ten_days': 'every_110_days', 'alle_einhundertzehn_tage': 'every_110_days',
    'كل_سته_وأربعين_سنه_وست_شهور': 'every_558_months', 'كل_ستة_وأربعين_سنة_وست_شهور': 'every_558_months',
    'كل_سته_واربعين_سنه_وست_شهور': 'every_558_months', 'every_forty_six_years_and_six_months': 'every_558_months',
    'alle_sechsundvierzig_jahre_und_sechs_monate': 'every_558_months',
    // R119: كل مائة وعشرة شهر/مائة وتسعة يوم/خمسة وأربعين سنة وست شهور.
    'كل_مائه_وعشره_شهر': 'every_110_months', 'كل_مائة_وعشرة_شهر': 'every_110_months',
    'every_one_hundred_ten_months': 'every_110_months', 'alle_einhundertzehn_monate': 'every_110_months',
    'كل_مائه_وتسعه_يوم': 'every_109_days', 'كل_مائة_وتسعة_يوم': 'every_109_days',
    'every_one_hundred_nine_days': 'every_109_days', 'alle_einhundertneun_tage': 'every_109_days',
    'كل_خمسه_وأربعين_سنه_وست_شهور': 'every_546_months', 'كل_خمسة_وأربعين_سنة_وست_شهور': 'every_546_months',
    'كل_خمسه_واربعين_سنه_وست_شهور': 'every_546_months', 'every_forty_five_years_and_six_months': 'every_546_months',
    'alle_fünfundvierzig_jahre_und_sechs_monate': 'every_546_months',
    // R118: كل مائة وتسعة شهر/مائة وثمانية يوم/أربعة وأربعين سنة وست شهور.
    'كل_مائه_وتسعه_شهر': 'every_109_months', 'كل_مائة_وتسعة_شهر': 'every_109_months',
    'كل_مائه_وتسعة_شهر': 'every_109_months', 'كل_مائة_وتسعه_شهر': 'every_109_months',
    'every_one_hundred_nine_months': 'every_109_months', 'alle_einhundertneun_monate': 'every_109_months',
    'كل_مائه_وثمانيه_يوم': 'every_108_days', 'كل_مائة_وثمانية_يوم': 'every_108_days',
    'كل_مائه_وثمانية_يوم': 'every_108_days', 'كل_مائة_وثمانيه_يوم': 'every_108_days',
    'every_one_hundred_eight_days': 'every_108_days', 'alle_einhundertacht_tage': 'every_108_days',
    'كل_أربعه_وأربعين_سنه_وست_شهور': 'every_534_months', 'كل_أربعة_وأربعين_سنة_وست_شهور': 'every_534_months',
    'كل_اربعه_واربعين_سنه_وست_شهور': 'every_534_months', 'كل_أربعه_واربعين_سنه_وست_شهور': 'every_534_months',
    'every_forty_four_years_and_six_months': 'every_534_months', 'alle_vierundvierzig_jahre_und_sechs_monate': 'every_534_months',
    // R117: كل مائة وثمانية شهر/مائة وسبعة يوم/تلاتة وأربعين سنة وست شهور.
    'كل_مائه_وثمانيه_شهر': 'every_108_months', 'كل_مائة_وثمانية_شهر': 'every_108_months',
    'كل_مائه_وثمانية_شهر': 'every_108_months', 'كل_مائة_وثمانيه_شهر': 'every_108_months',
    'every_one_hundred_eight_months': 'every_108_months', 'alle_einhundertacht_monate': 'every_108_months',
    'كل_مائه_وسبعه_يوم': 'every_107_days', 'كل_مائة_وسبعة_يوم': 'every_107_days',
    'كل_مائه_وسبعة_يوم': 'every_107_days', 'كل_مائة_وسبعه_يوم': 'every_107_days',
    'every_one_hundred_seven_days': 'every_107_days', 'alle_einhundertsieben_tage': 'every_107_days',
    'كل_تلاته_وأربعين_سنه_وست_شهور': 'every_522_months', 'كل_تلاتة_وأربعين_سنة_وست_شهور': 'every_522_months',
    'كل_تلاته_واربعين_سنه_وست_شهور': 'every_522_months', 'كل_ثلاثه_وأربعين_سنه_وست_شهور': 'every_522_months',
    'كل_ثلاثة_وأربعين_سنة_وست_شهور': 'every_522_months', 'every_forty_three_years_and_six_months': 'every_522_months',
    'alle_dreiundvierzig_jahre_und_sechs_monate': 'every_522_months',
    // R116: كل مائة وسبعة شهر/مائة وستة يوم/اتنين وأربعين سنة وست شهور.
    'كل_مائه_وسبعه_شهر': 'every_107_months', 'كل_مائة_وسبعة_شهر': 'every_107_months',
    'كل_مائه_وسبعة_شهر': 'every_107_months', 'كل_مائة_وسبعه_شهر': 'every_107_months',
    every_one_hundred_seven_months: 'every_107_months',
    alle_einhundertsieben_monate: 'every_107_months',
    'كل_مائه_وسته_يوم': 'every_106_days', 'كل_مائة_وستة_يوم': 'every_106_days',
    'كل_مائه_وستة_يوم': 'every_106_days', 'كل_مائة_وسته_يوم': 'every_106_days',
    every_one_hundred_six_days: 'every_106_days',
    alle_einhundertsechs_tage: 'every_106_days',
    'كل_اتنين_وأربعين_سنه_وست_شهور': 'every_510_months', 'كل_اتنين_وأربعين_سنة_وست_شهور': 'every_510_months',
    'كل_اثنين_وأربعين_سنه_وست_شهور': 'every_510_months', 'كل_اثنين_وأربعين_سنة_وست_شهور': 'every_510_months',
    'كل_اتنين_واربعين_سنه_وست_شهور': 'every_510_months',
    every_forty_two_years_and_six_months: 'every_510_months',
    alle_zweiundvierzig_jahre_und_sechs_monate: 'every_510_months',
    // R115: كل مائة وستة شهر/مائة وخمسة يوم/واحد وأربعين سنة وست شهور.
    'كل_مائه_وسته_شهر': 'every_106_months', 'كل_مائة_وستة_شهر': 'every_106_months',
    'كل_مائه_وستة_شهر': 'every_106_months', 'كل_مائة_وسته_شهر': 'every_106_months',
    every_one_hundred_six_months: 'every_106_months',
    alle_einhundertsechs_monate: 'every_106_months',
    'كل_مائه_وخمسه_يوم': 'every_105_days', 'كل_مائة_وخمسة_يوم': 'every_105_days',
    'كل_مائه_وخمسة_يوم': 'every_105_days', 'كل_مائة_وخمسه_يوم': 'every_105_days',
    every_one_hundred_five_days: 'every_105_days',
    'alle_einhundertfünf_tage': 'every_105_days',
    'كل_واحد_وأربعين_سنه_وست_شهور': 'every_498_months', 'كل_واحد_وأربعين_سنة_وست_شهور': 'every_498_months',
    'كل_واحد_واربعين_سنه_وست_شهور': 'every_498_months',
    every_forty_one_years_and_six_months: 'every_498_months',
    alle_einundvierzig_jahre_und_sechs_monate: 'every_498_months',
    // R114: كل مائة وخمسة شهر/مائة وأربعة يوم/أربعين سنة وست شهور.
    'كل_مائه_وخمسه_شهر': 'every_105_months', 'كل_مائة_وخمسة_شهر': 'every_105_months',
    'كل_مائه_وخمسة_شهر': 'every_105_months', 'كل_مائة_وخمسه_شهر': 'every_105_months',
    every_one_hundred_five_months: 'every_105_months',
    'alle_einhundertfünf_monate': 'every_105_months',
    'كل_مائه_وأربعه_يوم': 'every_104_days', 'كل_مائة_وأربعة_يوم': 'every_104_days',
    'كل_مائه_وأربعة_يوم': 'every_104_days', 'كل_مائة_واربعه_يوم': 'every_104_days',
    every_one_hundred_four_days: 'every_104_days',
    alle_einhundertvier_tage: 'every_104_days',
    'كل_أربعين_سنه_وست_شهور': 'every_486_months', 'كل_أربعين_سنة_وست_شهور': 'every_486_months',
    'كل_اربعين_سنه_وست_شهور': 'every_486_months',
    every_forty_years_and_six_months: 'every_486_months',
    alle_vierzig_jahre_und_sechs_monate: 'every_486_months',
    // R113: كل مائة وأربعة شهر/مائة وتلاتة يوم/تسعة وتلاتين سنة وست شهور.
    'كل_مائه_وأربعه_شهر': 'every_104_months', 'كل_مائة_وأربعة_شهر': 'every_104_months',
    'كل_مائه_وأربعة_شهر': 'every_104_months', 'كل_مائة_واربعه_شهر': 'every_104_months',
    every_one_hundred_four_months: 'every_104_months',
    'alle_einhundertvier_monate': 'every_104_months',
    'كل_مائه_وتلاته_يوم': 'every_103_days', 'كل_مائة_وتلاتة_يوم': 'every_103_days',
    'كل_مائه_وثلاثه_يوم': 'every_103_days', 'كل_مائة_وثلاثة_يوم': 'every_103_days',
    every_one_hundred_three_days: 'every_103_days',
    'alle_einhundertdrei_tage': 'every_103_days',
    'كل_تسعه_وتلاتين_سنه_وست_شهور': 'every_474_months', 'كل_تسعة_وتلاتين_سنة_وست_شهور': 'every_474_months',
    'كل_تسعه_وثلاثين_سنه_وست_شهور': 'every_474_months', 'كل_تسعة_وثلاثين_سنة_وست_شهور': 'every_474_months',
    every_thirty_nine_years_and_six_months: 'every_474_months',
    'alle_neununddreißig_jahre_und_sechs_monate': 'every_474_months',
    // R112: كل مائة وتلاتة شهر/مائة واتنين يوم/تمانية وتلاتين سنة وست شهور.
    'كل_مائه_وتلاته_شهر': 'every_103_months', 'كل_مائة_وتلاتة_شهر': 'every_103_months',
    'كل_مائه_وثلاثه_شهر': 'every_103_months', 'كل_مائة_وثلاثة_شهر': 'every_103_months',
    every_one_hundred_three_months: 'every_103_months',
    'alle_einhundertdrei_monate': 'every_103_months',
    'كل_مائه_واتنين_يوم': 'every_102_days', 'كل_مائة_واتنين_يوم': 'every_102_days',
    'كل_مائه_واثنين_يوم': 'every_102_days', 'كل_مائة_واثنين_يوم': 'every_102_days',
    every_one_hundred_two_days: 'every_102_days',
    'alle_einhundertzwei_tage': 'every_102_days',
    'كل_تمانيه_وتلاتين_سنه_وست_شهور': 'every_462_months', 'كل_تمانية_وتلاتين_سنة_وست_شهور': 'every_462_months',
    'كل_ثمانيه_وثلاثين_سنه_وست_شهور': 'every_462_months', 'كل_ثمانية_وثلاثين_سنة_وست_شهور': 'every_462_months',
    every_thirty_eight_years_and_six_months: 'every_462_months',
    'alle_achtunddreißig_jahre_und_sechs_monate': 'every_462_months',
    // R111: كل مائة واتنين شهر/مائة وواحد يوم/سبعة وتلاتين سنة وست شهور.
    'كل_مائه_واتنين_شهر': 'every_102_months', 'كل_مائة_واتنين_شهر': 'every_102_months',
    'كل_مائه_واثنين_شهر': 'every_102_months', 'كل_مائة_واثنين_شهر': 'every_102_months',
    every_one_hundred_two_months: 'every_102_months',
    'alle_einhundertzwei_monate': 'every_102_months',
    'كل_مائه_وواحد_يوم': 'every_101_days', 'كل_مائة_وواحد_يوم': 'every_101_days',
    every_one_hundred_one_days: 'every_101_days',
    'alle_einhunderteins_tage': 'every_101_days',
    'كل_سبعه_وتلاتين_سنه_وست_شهور': 'every_450_months', 'كل_سبعة_وتلاتين_سنة_وست_شهور': 'every_450_months',
    'كل_سبعه_وثلاثين_سنه_وست_شهور': 'every_450_months', 'كل_سبعة_وثلاثين_سنة_وست_شهور': 'every_450_months',
    every_thirty_seven_years_and_six_months: 'every_450_months',
    'alle_siebenunddreißig_jahre_und_sechs_monate': 'every_450_months',
    // R110: كل مائة وواحد شهر/مائة يوم/ستة وتلاتين سنة وست شهور.
    'كل_مائه_وواحد_شهر': 'every_101_months', 'كل_مائة_وواحد_شهر': 'every_101_months',
    every_one_hundred_one_months: 'every_101_months',
    'alle_einhunderteins_monate': 'every_101_months',
    'كل_مائه_يوم': 'every_100_days', 'كل_مائة_يوم': 'every_100_days',
    every_one_hundred_days: 'every_100_days',
    'alle_einhundert_tage': 'every_100_days',
    'كل_سته_وتلاتين_سنه_وست_شهور': 'every_438_months', 'كل_ستة_وتلاتين_سنة_وست_شهور': 'every_438_months',
    'كل_سته_وثلاثين_سنه_وست_شهور': 'every_438_months', 'كل_ستة_وثلاثين_سنة_وست_شهور': 'every_438_months',
    every_thirty_six_years_and_six_months: 'every_438_months',
    'alle_sechsunddreißig_jahre_und_sechs_monate': 'every_438_months',
    // R109: كل مائة شهر/تسعة وتسعين يوم/خمسة وتلاتين سنة وست شهور.
    'كل_مائه_شهر': 'every_100_months', 'كل_مائة_شهر': 'every_100_months',
    every_one_hundred_months: 'every_100_months',
    'alle_einhundert_monate': 'every_100_months',
    'كل_تسعه_وتسعين_يوم': 'every_99_days', 'كل_تسعة_وتسعين_يوم': 'every_99_days',
    every_ninety_nine_days: 'every_99_days',
    'alle_neunundneunzig_tage': 'every_99_days',
    'كل_خمسه_وتلاتين_سنه_وست_شهور': 'every_426_months', 'كل_خمسة_وتلاتين_سنة_وست_شهور': 'every_426_months',
    'كل_خمسه_وثلاثين_سنه_وست_شهور': 'every_426_months', 'كل_خمسة_وثلاثين_سنة_وست_شهور': 'every_426_months',
    every_thirty_five_years_and_six_months: 'every_426_months',
    'alle_fünfunddreißig_jahre_und_sechs_monate': 'every_426_months',
    // R108: كل تسعة وتسعين شهر/تمانية وتسعين يوم/أربعة وتلاتين سنة وست شهور.
    'كل_تسعه_وتسعين_شهر': 'every_99_months', 'كل_تسعة_وتسعين_شهر': 'every_99_months',
    every_ninety_nine_months: 'every_99_months',
    'alle_neunundneunzig_monate': 'every_99_months',
    'كل_تمانيه_وتسعين_يوم': 'every_98_days', 'كل_تمانية_وتسعين_يوم': 'every_98_days',
    'كل_ثمانيه_وتسعين_يوم': 'every_98_days', 'كل_ثمانية_وتسعين_يوم': 'every_98_days',
    every_ninety_eight_days: 'every_98_days',
    'alle_achtundneunzig_tage': 'every_98_days',
    'كل_أربعه_وتلاتين_سنه_وست_شهور': 'every_414_months', 'كل_أربعة_وتلاتين_سنة_وست_شهور': 'every_414_months',
    'كل_اربعه_وثلاثين_سنه_وست_شهور': 'every_414_months', 'كل_اربعة_وثلاثين_سنة_وست_شهور': 'every_414_months',
    every_thirty_four_years_and_six_months: 'every_414_months',
    'alle_vierunddreißig_jahre_und_sechs_monate': 'every_414_months',
    // R107: كل تمانية وتسعين شهر/سبعة وتسعين يوم/تلاتة وتلاتين سنة وست شهور.
    'كل_تمانيه_وتسعين_شهر': 'every_98_months', 'كل_تمانية_وتسعين_شهر': 'every_98_months',
    'كل_ثمانيه_وتسعين_شهر': 'every_98_months', 'كل_ثمانية_وتسعين_شهر': 'every_98_months',
    every_ninety_eight_months: 'every_98_months',
    'alle_achtundneunzig_monate': 'every_98_months',
    'كل_سبعه_وتسعين_يوم': 'every_97_days', 'كل_سبعة_وتسعين_يوم': 'every_97_days',
    every_ninety_seven_days: 'every_97_days',
    'alle_siebenundneunzig_tage': 'every_97_days',
    'كل_تلاته_وتلاتين_سنه_وست_شهور': 'every_402_months', 'كل_تلاتة_وتلاتين_سنة_وست_شهور': 'every_402_months',
    'كل_ثلاثه_وثلاثين_سنه_وست_شهور': 'every_402_months', 'كل_ثلاثة_وثلاثين_سنة_وست_شهور': 'every_402_months',
    every_thirty_three_years_and_six_months: 'every_402_months',
    'alle_dreiunddreißig_jahre_und_sechs_monate': 'every_402_months',
    // R106: كل سبعة وتسعين شهر/ستة وتسعين يوم/اتنين وتلاتين سنة وست شهور.
    'كل_سبعه_وتسعين_شهر': 'every_97_months', 'كل_سبعة_وتسعين_شهر': 'every_97_months',
    every_ninety_seven_months: 'every_97_months',
    'alle_siebenundneunzig_monate': 'every_97_months',
    'كل_سته_وتسعين_يوم': 'every_96_days', 'كل_ستة_وتسعين_يوم': 'every_96_days',
    every_ninety_six_days: 'every_96_days',
    'alle_sechsundneunzig_tage': 'every_96_days',
    'كل_اتنين_وتلاتين_سنه_وست_شهور': 'every_390_months', 'كل_اتنين_وتلاتين_سنة_وست_شهور': 'every_390_months',
    'كل_اثنين_وثلاثين_سنه_وست_شهور': 'every_390_months', 'كل_اثنين_وثلاثين_سنة_وست_شهور': 'every_390_months',
    every_thirty_two_years_and_six_months: 'every_390_months',
    'alle_zweiunddreißig_jahre_und_sechs_monate': 'every_390_months',
    // R105: كل ستة وتسعين شهر/خمسة وتسعين يوم/واحد وتلاتين سنة وست شهور.
    'كل_سته_وتسعين_شهر': 'every_96_months', 'كل_ستة_وتسعين_شهر': 'every_96_months',
    every_ninety_six_months: 'every_96_months',
    'alle_sechsundneunzig_monate': 'every_96_months',
    'كل_خمسه_وتسعين_يوم': 'every_95_days', 'كل_خمسة_وتسعين_يوم': 'every_95_days',
    every_ninety_five_days: 'every_95_days',
    'alle_fünfundneunzig_tage': 'every_95_days',
    'كل_واحد_وتلاتين_سنه_وست_شهور': 'every_378_months', 'كل_واحد_وتلاتين_سنة_وست_شهور': 'every_378_months',
    'كل_واحد_وثلاثين_سنه_وست_شهور': 'every_378_months', 'كل_واحد_وثلاثين_سنة_وست_شهور': 'every_378_months',
    every_thirty_one_years_and_six_months: 'every_378_months',
    'alle_einunddreißig_jahre_und_sechs_monate': 'every_378_months',
    // R104: كل خمسة وتسعين شهر/أربعة وتسعين يوم/تلاتين سنة وست شهور.
    'كل_خمسه_وتسعين_شهر': 'every_95_months', 'كل_خمسة_وتسعين_شهر': 'every_95_months',
    every_ninety_five_months: 'every_95_months',
    'alle_fünfundneunzig_monate': 'every_95_months',
    'كل_أربعه_وتسعين_يوم': 'every_94_days', 'كل_أربعة_وتسعين_يوم': 'every_94_days',
    'كل_اربعه_وتسعين_يوم': 'every_94_days', 'كل_اربعة_وتسعين_يوم': 'every_94_days',
    every_ninety_four_days: 'every_94_days',
    'alle_vierundneunzig_tage': 'every_94_days',
    'كل_تلاتين_سنه_وست_شهور': 'every_366_months', 'كل_تلاتين_سنة_وست_شهور': 'every_366_months',
    'كل_ثلاثين_سنه_وست_شهور': 'every_366_months', 'كل_ثلاثين_سنة_وست_شهور': 'every_366_months',
    every_thirty_years_and_six_months: 'every_366_months',
    'alle_dreißig_jahre_und_sechs_monate': 'every_366_months',
    // R103: كل أربعة وتسعين شهر/تلاتة وتسعين يوم/تسعة وعشرين سنة وست شهور.
    'كل_أربعه_وتسعين_شهر': 'every_94_months', 'كل_أربعة_وتسعين_شهر': 'every_94_months',
    'كل_اربعه_وتسعين_شهر': 'every_94_months', 'كل_اربعة_وتسعين_شهر': 'every_94_months',
    every_ninety_four_months: 'every_94_months',
    'alle_vierundneunzig_monate': 'every_94_months',
    'كل_تلاته_وتسعين_يوم': 'every_93_days', 'كل_تلاتة_وتسعين_يوم': 'every_93_days',
    'كل_ثلاثه_وتسعين_يوم': 'every_93_days', 'كل_ثلاثة_وتسعين_يوم': 'every_93_days',
    every_ninety_three_days: 'every_93_days',
    'alle_dreiundneunzig_tage': 'every_93_days',
    'كل_تسعه_وعشرين_سنه_وست_شهور': 'every_354_months', 'كل_تسعة_وعشرين_سنة_وست_شهور': 'every_354_months',
    every_twenty_nine_years_and_six_months: 'every_354_months',
    alle_neunundzwanzig_jahre_und_sechs_monate: 'every_354_months',
    // R102: كل تلاتة وتسعين شهر/اتنين وتسعين يوم/تمانية وعشرين سنة وست شهور.
    'كل_تلاته_وتسعين_شهر': 'every_93_months', 'كل_تلاتة_وتسعين_شهر': 'every_93_months',
    'كل_ثلاثه_وتسعين_شهر': 'every_93_months', 'كل_ثلاثة_وتسعين_شهر': 'every_93_months',
    every_ninety_three_months: 'every_93_months',
    'alle_dreiundneunzig_monate': 'every_93_months',
    'كل_اتنين_وتسعين_يوم': 'every_92_days', 'كل_اثنين_وتسعين_يوم': 'every_92_days',
    every_ninety_two_days: 'every_92_days',
    'alle_zweiundneunzig_tage': 'every_92_days',
    'كل_تمانيه_وعشرين_سنه_وست_شهور': 'every_342_months', 'كل_تمانية_وعشرين_سنة_وست_شهور': 'every_342_months',
    'كل_ثمانيه_وعشرين_سنه_وست_شهور': 'every_342_months', 'كل_ثمانية_وعشرين_سنة_وست_شهور': 'every_342_months',
    every_twenty_eight_years_and_six_months: 'every_342_months',
    alle_achtundzwanzig_jahre_und_sechs_monate: 'every_342_months',
    // R101: كل اتنين وتسعين شهر/واحد وتسعين يوم/سبعة وعشرين سنة وست شهور.
    'كل_اتنين_وتسعين_شهر': 'every_92_months', 'كل_اثنين_وتسعين_شهر': 'every_92_months',
    every_ninety_two_months: 'every_92_months',
    'alle_zweiundneunzig_monate': 'every_92_months',
    'كل_واحد_وتسعين_يوم': 'every_91_days',
    every_ninety_one_days: 'every_91_days',
    'alle_einundneunzig_tage': 'every_91_days',
    'كل_سبعه_وعشرين_سنه_وست_شهور': 'every_330_months', 'كل_سبعة_وعشرين_سنة_وست_شهور': 'every_330_months',
    every_twenty_seven_years_and_six_months: 'every_330_months',
    alle_siebenundzwanzig_jahre_und_sechs_monate: 'every_330_months',
    // R100: كل واحد وتسعين شهر/تسعين يوم/ستة وعشرين سنة وست شهور.
    'كل_واحد_وتسعين_شهر': 'every_91_months',
    every_ninety_one_months: 'every_91_months',
    'alle_einundneunzig_monate': 'every_91_months',
    'كل_تسعين_يوم': 'every_90_days',
    every_ninety_days: 'every_90_days',
    'alle_neunzig_tage': 'every_90_days',
    'كل_سته_وعشرين_سنه_وست_شهور': 'every_318_months', 'كل_ستة_وعشرين_سنة_وست_شهور': 'every_318_months',
    every_twenty_six_years_and_six_months: 'every_318_months',
    alle_sechsundzwanzig_jahre_und_sechs_monate: 'every_318_months',
    // R99: كل تسعين شهر/تسعة وتمانين يوم/خمسة وعشرين سنة وست شهور.
    'كل_تسعين_شهر': 'every_90_months',
    every_ninety_months: 'every_90_months',
    'alle_neunzig_monate': 'every_90_months',
    'كل_تسعه_وتمانين_يوم': 'every_89_days', 'كل_تسعة_وتمانين_يوم': 'every_89_days',
    'كل_تسعه_وثمانين_يوم': 'every_89_days', 'كل_تسعة_وثمانين_يوم': 'every_89_days',
    every_eighty_nine_days: 'every_89_days',
    'alle_neunundachtzig_tage': 'every_89_days',
    'كل_خمسه_وعشرين_سنه_وست_شهور': 'every_306_months', 'كل_خمسة_وعشرين_سنة_وست_شهور': 'every_306_months',
    every_twenty_five_years_and_six_months: 'every_306_months',
    alle_fünfundzwanzig_jahre_und_sechs_monate: 'every_306_months',
    // R98: كل تسعة وتمانين شهر/تمانية وتمانين يوم/أربعة وعشرين سنة وست شهور.
    'كل_تسعه_وتمانين_شهر': 'every_89_months', 'كل_تسعة_وتمانين_شهر': 'every_89_months',
    'كل_تسعه_وثمانين_شهر': 'every_89_months', 'كل_تسعة_وثمانين_شهر': 'every_89_months',
    every_eighty_nine_months: 'every_89_months',
    'alle_neunundachtzig_monate': 'every_89_months',
    'كل_تمانيه_وتمانين_يوم': 'every_88_days', 'كل_تمانية_وتمانين_يوم': 'every_88_days',
    'كل_ثمانيه_وثمانين_يوم': 'every_88_days', 'كل_ثمانية_وثمانين_يوم': 'every_88_days',
    every_eighty_eight_days: 'every_88_days',
    'alle_achtundachtzig_tage': 'every_88_days',
    'كل_أربعه_وعشرين_سنه_وست_شهور': 'every_294_months', 'كل_أربعة_وعشرين_سنة_وست_شهور': 'every_294_months',
    every_twenty_four_years_and_six_months: 'every_294_months',
    alle_vierundzwanzig_jahre_und_sechs_monate: 'every_294_months',
    // R97: كل تمانية وتمانين شهر/سبعة وتمانين يوم/تلاتة وعشرين سنة وست شهور.
    'كل_تمانيه_وتمانين_شهر': 'every_88_months', 'كل_تمانية_وتمانين_شهر': 'every_88_months',
    'كل_ثمانيه_وثمانين_شهر': 'every_88_months', 'كل_ثمانية_وثمانين_شهر': 'every_88_months',
    every_eighty_eight_months: 'every_88_months',
    'alle_achtundachtzig_monate': 'every_88_months',
    'كل_سبعه_وتمانين_يوم': 'every_87_days', 'كل_سبعة_وتمانين_يوم': 'every_87_days',
    'كل_سبعه_وثمانين_يوم': 'every_87_days', 'كل_سبعة_وثمانين_يوم': 'every_87_days',
    every_eighty_seven_days: 'every_87_days',
    'alle_siebenundachtzig_tage': 'every_87_days',
    'كل_تلاته_وعشرين_سنه_وست_شهور': 'every_282_months', 'كل_تلاتة_وعشرين_سنة_وست_شهور': 'every_282_months',
    every_twenty_three_years_and_six_months: 'every_282_months',
    alle_dreiundzwanzig_jahre_und_sechs_monate: 'every_282_months',
    // R96: كل سبعة وتمانين شهر/ستة وتمانين يوم/اتنين وعشرين سنة وست شهور.
    'كل_سبعه_وتمانين_شهر': 'every_87_months', 'كل_سبعة_وتمانين_شهر': 'every_87_months',
    'كل_سبعه_وثمانين_شهر': 'every_87_months', 'كل_سبعة_وثمانين_شهر': 'every_87_months',
    every_eighty_seven_months: 'every_87_months',
    'alle_siebenundachtzig_monate': 'every_87_months',
    'كل_سته_وتمانين_يوم': 'every_86_days', 'كل_ستة_وتمانين_يوم': 'every_86_days',
    'كل_سته_وثمانين_يوم': 'every_86_days', 'كل_ستة_وثمانين_يوم': 'every_86_days',
    every_eighty_six_days: 'every_86_days',
    'alle_sechsundachtzig_tage': 'every_86_days',
    'كل_اتنين_وعشرين_سنه_وست_شهور': 'every_270_months', 'كل_اتنين_وعشرين_سنة_وست_شهور': 'every_270_months',
    every_twenty_two_years_and_six_months: 'every_270_months',
    alle_zweiundzwanzig_jahre_und_sechs_monate: 'every_270_months',
    // R95: كل ستة وتمانين شهر/خمسة وتمانين يوم/واحد وعشرين سنة وست شهور.
    'كل_سته_وتمانين_شهر': 'every_86_months', 'كل_ستة_وتمانين_شهر': 'every_86_months',
    'كل_سته_وثمانين_شهر': 'every_86_months', 'كل_ستة_وثمانين_شهر': 'every_86_months',
    every_eighty_six_months: 'every_86_months',
    'alle_sechsundachtzig_monate': 'every_86_months',
    'كل_خمسه_وتمانين_يوم': 'every_85_days', 'كل_خمسة_وتمانين_يوم': 'every_85_days',
    'كل_خمسه_وثمانين_يوم': 'every_85_days', 'كل_خمسة_وثمانين_يوم': 'every_85_days',
    every_eighty_five_days: 'every_85_days',
    'alle_fünfundachtzig_tage': 'every_85_days',
    'كل_واحد_وعشرين_سنه_وست_شهور': 'every_258_months', 'كل_واحد_وعشرين_سنة_وست_شهور': 'every_258_months',
    every_twenty_one_years_and_six_months: 'every_258_months',
    alle_einundzwanzig_jahre_und_sechs_monate: 'every_258_months',
    // R94: كل خمسة وتمانين شهر/أربعة وتمانين يوم/عشرين سنة وست شهور.
    'كل_خمسه_وتمانين_شهر': 'every_85_months', 'كل_خمسة_وتمانين_شهر': 'every_85_months',
    'كل_خمسه_وثمانين_شهر': 'every_85_months', 'كل_خمسة_وثمانين_شهر': 'every_85_months',
    every_eighty_five_months: 'every_85_months',
    'alle_fünfundachtzig_monate': 'every_85_months',
    'كل_أربعه_وتمانين_يوم': 'every_84_days', 'كل_أربعة_وتمانين_يوم': 'every_84_days',
    'كل_اربعه_وثمانين_يوم': 'every_84_days', 'كل_اربعة_وثمانين_يوم': 'every_84_days',
    every_eighty_four_days: 'every_84_days',
    alle_vierundachtzig_tage: 'every_84_days',
    'كل_عشرين_سنه_وست_شهور': 'every_246_months', 'كل_عشرين_سنة_وست_شهور': 'every_246_months',
    every_twenty_years_and_six_months: 'every_246_months',
    alle_zwanzig_jahre_und_sechs_monate: 'every_246_months',
    // R93: كل أربعة وتمانين شهر/تلاتة وتمانين يوم/تسعتاشر سنة وست شهور.
    'كل_أربعه_وتمانين_شهر': 'every_84_months', 'كل_أربعة_وتمانين_شهر': 'every_84_months',
    'كل_اربعه_وثمانين_شهر': 'every_84_months', 'كل_اربعة_وثمانين_شهر': 'every_84_months',
    every_eighty_four_months: 'every_84_months',
    alle_vierundachtzig_monate: 'every_84_months',
    'كل_تلاته_وتمانين_يوم': 'every_83_days', 'كل_تلاتة_وتمانين_يوم': 'every_83_days',
    'كل_ثلاثه_وثمانين_يوم': 'every_83_days', 'كل_ثلاثة_وثمانين_يوم': 'every_83_days',
    every_eighty_three_days: 'every_83_days',
    alle_dreiundachtzig_tage: 'every_83_days',
    'كل_تسعتاشر_سنه_وست_شهور': 'every_234_months', 'كل_تسعتاشر_سنة_وست_شهور': 'every_234_months',
    every_nineteen_years_and_six_months: 'every_234_months',
    alle_neunzehn_jahre_und_sechs_monate: 'every_234_months',
    // R92: كل تلاتة وتمانين شهر/اتنين وتمانين يوم/تمنتاشر سنة وست شهور.
    'كل_تلاته_وتمانين_شهر': 'every_83_months', 'كل_تلاتة_وتمانين_شهر': 'every_83_months',
    'كل_ثلاثه_وثمانين_شهر': 'every_83_months', 'كل_ثلاثة_وثمانين_شهر': 'every_83_months',
    every_eighty_three_months: 'every_83_months',
    alle_dreiundachtzig_monate: 'every_83_months',
    'كل_اتنين_وتمانين_يوم': 'every_82_days', 'كل_اتنين_وثمانين_يوم': 'every_82_days',
    every_eighty_two_days: 'every_82_days',
    alle_zweiundachtzig_tage: 'every_82_days',
    'كل_تمنتاشر_سنه_وست_شهور': 'every_222_months', 'كل_تمنتاشر_سنة_وست_شهور': 'every_222_months',
    'كل_ثمانتاشر_سنه_وست_شهور': 'every_222_months', 'كل_ثمانتاشر_سنة_وست_شهور': 'every_222_months',
    every_eighteen_years_and_six_months: 'every_222_months',
    alle_achtzehn_jahre_und_sechs_monate: 'every_222_months',
    // R91: كل اتنين وتمانين شهر/واحد وتمانين يوم/سبعتاشر سنة وست شهور.
    'كل_اتنين_وتمانين_شهر': 'every_82_months', 'كل_اتنين_وثمانين_شهر': 'every_82_months',
    every_eighty_two_months: 'every_82_months',
    alle_zweiundachtzig_monate: 'every_82_months',
    'كل_واحد_وتمانين_يوم': 'every_81_days', 'كل_واحد_وثمانين_يوم': 'every_81_days',
    every_eighty_one_days: 'every_81_days',
    alle_einundachtzig_tage: 'every_81_days',
    'كل_سبعتاشر_سنه_وست_شهور': 'every_210_months', 'كل_سبعتاشر_سنة_وست_شهور': 'every_210_months',
    every_seventeen_years_and_six_months: 'every_210_months',
    alle_siebzehn_jahre_und_sechs_monate: 'every_210_months',
    // R90: كل واحد وتمانين شهر/ستاشر سنة وست شهور.
    'كل_واحد_وتمانين_شهر': 'every_81_months', 'كل_واحد_وثمانين_شهر': 'every_81_months',
    every_eighty_one_months: 'every_81_months',
    alle_einundachtzig_monate: 'every_81_months',
    'كل_ستاشر_سنه_وست_شهور': 'every_198_months', 'كل_ستاشر_سنة_وست_شهور': 'every_198_months',
    every_sixteen_years_and_six_months: 'every_198_months',
    alle_sechzehn_jahre_und_sechs_monate: 'every_198_months',
    // R89: كل تمانين شهر/تسعة وسبعين يوم/خمستاشر سنة وست شهور.
    'كل_تمانين_شهر': 'every_80_months', 'كل_ثمانين_شهر': 'every_80_months',
    every_eighty_months: 'every_80_months',
    alle_achtzig_monate: 'every_80_months',
    'كل_تسعه_وسبعين_يوم': 'every_79_days', 'كل_تسعة_وسبعين_يوم': 'every_79_days',
    every_seventy_nine_days: 'every_79_days',
    'alle_neunundsiebzig_tage': 'every_79_days',
    'كل_خمستاشر_سنه_وست_شهور': 'every_186_months', 'كل_خمستاشر_سنة_وست_شهور': 'every_186_months',
    every_fifteen_years_and_six_months: 'every_186_months',
    alle_fünfzehn_jahre_und_sechs_monate: 'every_186_months',
    // R88: كل تسعة وسبعين شهر/تمانية وسبعين يوم/أربعتاشر سنة وست شهور.
    'كل_تسعه_وسبعين_شهر': 'every_79_months', 'كل_تسعة_وسبعين_شهر': 'every_79_months',
    every_seventy_nine_months: 'every_79_months',
    alle_neunundsiebzig_monate: 'every_79_months',
    'كل_تمانيه_وسبعين_يوم': 'every_78_days', 'كل_تمانية_وسبعين_يوم': 'every_78_days',
    every_seventy_eight_days: 'every_78_days',
    'alle_achtundsiebzig_tage': 'every_78_days',
    'كل_أربعتاشر_سنه_وست_شهور': 'every_174_months', 'كل_أربعتاشر_سنة_وست_شهور': 'every_174_months',
    every_fourteen_years_and_six_months: 'every_174_months',
    alle_vierzehn_jahre_und_sechs_monate: 'every_174_months',
    // R87: كل تمانية وسبعين شهر/سبعة وسبعين يوم/تلتاشر سنة وست شهور.
    'كل_تمانيه_وسبعين_شهر': 'every_78_months', 'كل_تمانية_وسبعين_شهر': 'every_78_months',
    every_seventy_eight_months: 'every_78_months',
    alle_achtundsiebzig_monate: 'every_78_months',
    'كل_سبعه_وسبعين_يوم': 'every_77_days', 'كل_سبعة_وسبعين_يوم': 'every_77_days',
    every_seventy_seven_days: 'every_77_days',
    'alle_siebenundsiebzig_tage': 'every_77_days',
    'كل_تلتاشر_سنه_وست_شهور': 'every_162_months', 'كل_تلتاشر_سنة_وست_شهور': 'every_162_months',
    every_thirteen_years_and_six_months: 'every_162_months',
    alle_dreizehn_jahre_und_sechs_monate: 'every_162_months',
    // R86: كل سبعة وسبعين شهر/ستة وسبعين يوم/اتناشر سنة وست شهور.
    'كل_سبعه_وسبعين_شهر': 'every_77_months', 'كل_سبعة_وسبعين_شهر': 'every_77_months',
    every_seventy_seven_months: 'every_77_months',
    'alle_siebenundsiebzig_monate': 'every_77_months',
    'كل_سته_وسبعين_يوم': 'every_76_days', 'كل_ستة_وسبعين_يوم': 'every_76_days',
    every_seventy_six_days: 'every_76_days',
    'alle_sechsundsiebzig_tage': 'every_76_days',
    'كل_اتناشر_سنه_وست_شهور': 'every_150_months', 'كل_اتناشر_سنة_وست_شهور': 'every_150_months',
    every_twelve_years_and_six_months: 'every_150_months',
    'alle_zwölf_jahre_und_sechs_monate': 'every_150_months',
    // R85: كل ستة وسبعين شهر/خمسة وسبعين يوم/حداشر سنة وست شهور.
    'كل_سته_وسبعين_شهر': 'every_76_months', 'كل_ستة_وسبعين_شهر': 'every_76_months',
    every_seventy_six_months: 'every_76_months',
    'alle_sechsundsiebzig_monate': 'every_76_months',
    'كل_خمسه_وسبعين_يوم': 'every_75_days', 'كل_خمسة_وسبعين_يوم': 'every_75_days',
    every_seventy_five_days: 'every_75_days',
    'alle_fünfundsiebzig_tage': 'every_75_days',
    'كل_حداشر_سنه_وست_شهور': 'every_138_months', 'كل_حداشر_سنة_وست_شهور': 'every_138_months',
    every_eleven_years_and_six_months: 'every_138_months',
    alle_elf_jahre_und_sechs_monate: 'every_138_months',
    // R84: كل خمسة وسبعين شهر/أربعة وسبعين يوم/عشر سنين وست شهور.
    'كل_خمسه_وسبعين_شهر': 'every_75_months', 'كل_خمسة_وسبعين_شهر': 'every_75_months',
    every_seventy_five_months: 'every_75_months',
    'alle_fünfundsiebzig_monate': 'every_75_months',
    'كل_أربعه_وسبعين_يوم': 'every_74_days', 'كل_أربعة_وسبعين_يوم': 'every_74_days',
    every_seventy_four_days: 'every_74_days',
    alle_vierundsiebzig_tage: 'every_74_days',
    'كل_عشر_سنين_وست_شهور': 'every_126_months',
    every_ten_years_and_six_months: 'every_126_months',
    alle_zehn_jahre_und_sechs_monate: 'every_126_months',
    // R83: كل أربعة وسبعين شهر/تلاتة وسبعين يوم/تسع سنين وست شهور.
    'كل_أربعه_وسبعين_شهر': 'every_74_months', 'كل_أربعة_وسبعين_شهر': 'every_74_months',
    every_seventy_four_months: 'every_74_months',
    alle_vierundsiebzig_monate: 'every_74_months',
    'كل_تلاته_وسبعين_يوم': 'every_73_days', 'كل_تلاتة_وسبعين_يوم': 'every_73_days',
    every_seventy_three_days: 'every_73_days',
    alle_dreiundsiebzig_tage: 'every_73_days',
    'كل_تسع_سنين_وست_شهور': 'every_114_months',
    every_nine_years_and_six_months: 'every_114_months',
    alle_neun_jahre_und_sechs_monate: 'every_114_months',
    // R82: كل تلاتة وسبعين شهر/اتنين وسبعين يوم/تمان سنين وست شهور.
    'كل_تلاته_وسبعين_شهر': 'every_73_months', 'كل_تلاتة_وسبعين_شهر': 'every_73_months',
    every_seventy_three_months: 'every_73_months',
    alle_dreiundsiebzig_monate: 'every_73_months',
    'كل_اتنين_وسبعين_يوم': 'every_72_days',
    every_seventy_two_days: 'every_72_days',
    alle_zweiundsiebzig_tage: 'every_72_days',
    'كل_تمان_سنين_وست_شهور': 'every_102_months',
    every_eight_years_and_six_months: 'every_102_months',
    alle_acht_jahre_und_sechs_monate: 'every_102_months',
    // R81: كل اتنين وسبعين شهر/واحد وسبعين يوم/سبع سنين وست شهور.
    'كل_اتنين_وسبعين_شهر': 'every_72_months',
    every_seventy_two_months: 'every_72_months',
    alle_zweiundsiebzig_monate: 'every_72_months',
    'كل_واحد_وسبعين_يوم': 'every_71_days',
    every_seventy_one_days: 'every_71_days',
    alle_einundsiebzig_tage: 'every_71_days',
    'كل_سبع_سنين_وست_شهور': 'every_90_months',
    every_seven_years_and_six_months: 'every_90_months',
    alle_sieben_jahre_und_sechs_monate: 'every_90_months',
    // R80: كل واحد وسبعين شهر/سبعين يوم/ست سنين وست شهور.
    'كل_واحد_وسبعين_شهر': 'every_71_months',
    every_seventy_one_months: 'every_71_months',
    alle_einundsiebzig_monate: 'every_71_months',
    'كل_سبعين_يوم': 'every_70_days',
    every_seventy_days: 'every_70_days',
    alle_siebzig_tage: 'every_70_days',
    'كل_ست_سنين_وست_شهور': 'every_78_months',
    every_six_years_and_six_months: 'every_78_months',
    alle_sechs_jahre_und_sechs_monate: 'every_78_months',
    // R79: كل سبعين شهر/تسعة وستين يوم/خمس سنين وست شهور.
    'كل_سبعين_شهر': 'every_70_months',
    every_seventy_months: 'every_70_months',
    alle_siebzig_monate: 'every_70_months',
    'كل_تسعه_وستين_يوم': 'every_69_days', 'كل_تسعة_وستين_يوم': 'every_69_days',
    every_sixty_nine_days: 'every_69_days',
    alle_neunundsechzig_tage: 'every_69_days',
    'كل_خمس_سنين_وست_شهور': 'every_66_months',
    every_five_years_and_six_months: 'every_66_months',
    'alle_fünf_jahre_und_sechs_monate': 'every_66_months',
    // R78: كل تسعة وستين شهر/تمانية وستين يوم/أربع سنين وست شهور.
    'كل_تسعه_وستين_شهر': 'every_69_months', 'كل_تسعة_وستين_شهر': 'every_69_months',
    every_sixty_nine_months: 'every_69_months',
    alle_neunundsechzig_monate: 'every_69_months',
    'كل_تمانيه_وستين_يوم': 'every_68_days', 'كل_تمانية_وستين_يوم': 'every_68_days',
    every_sixty_eight_days: 'every_68_days',
    alle_achtundsechzig_tage: 'every_68_days',
    'كل_أربع_سنين_وست_شهور': 'every_54_months',
    every_four_years_and_six_months: 'every_54_months',
    alle_vier_jahre_und_sechs_monate: 'every_54_months',
    // R77: كل تمانية وستين شهر/سبعة وستين يوم/تلات سنين وست شهور.
    'كل_تمانيه_وستين_شهر': 'every_68_months', 'كل_تمانية_وستين_شهر': 'every_68_months',
    every_sixty_eight_months: 'every_68_months',
    alle_achtundsechzig_monate: 'every_68_months',
    'كل_سبعه_وستين_يوم': 'every_67_days', 'كل_سبعة_وستين_يوم': 'every_67_days',
    every_sixty_seven_days: 'every_67_days',
    alle_siebenundsechzig_tage: 'every_67_days',
    'كل_تلات_سنين_وست_شهور': 'every_42_months',
    every_three_years_and_six_months: 'every_42_months',
    alle_drei_jahre_und_sechs_monate: 'every_42_months',
    // R76: كل سبعة وستين شهر/خمسة وستين يوم/ستة وستين/سنتين وست شهور.
    'كل_سبعه_وستين_شهر': 'every_67_months', 'كل_سبعة_وستين_شهر': 'every_67_months',
    every_sixty_seven_months: 'every_67_months',
    'alle_siebenundsechzig_monate': 'every_67_months',
    'كل_خمسه_وستين_يوم': 'every_65_days', 'كل_خمسة_وستين_يوم': 'every_65_days',
    every_sixty_five_days: 'every_65_days',
    'alle_fünfundsechzig_tage': 'every_65_days',
    'كل_سته_وستين_يوم': 'every_66_days', 'كل_ستة_وستين_يوم': 'every_66_days',
    every_sixty_six_days: 'every_66_days',
    'alle_sechsundsechzig_tage': 'every_66_days',
    'كل_سته_وستين_شهر': 'every_66_months', 'كل_ستة_وستين_شهر': 'every_66_months',
    every_sixty_six_months: 'every_66_months',
    'alle_sechsundsechzig_monate': 'every_66_months',
    'كل_سنتين_وست_شهور': 'every_30_months',
    every_two_years_and_six_months: 'every_30_months',
    alle_zwei_jahre_und_sechs_monate: 'every_30_months',
    // R75: كل تلاتة وستين شهر/أربعة وستين يوم.
    'كل_تلاته_وستين_شهر': 'every_63_months', 'كل_تلاتة_وستين_شهر': 'every_63_months',
    every_sixty_three_months: 'every_63_months',
    'alle_dreiundsechzig_monate': 'every_63_months',
    'كل_أربعه_وستين_يوم': 'every_64_days', 'كل_أربعة_وستين_يوم': 'every_64_days',
    every_sixty_four_days: 'every_64_days',
    'alle_vierundsechzig_tage': 'every_64_days',
    // R74: كل اتنين/تلاتة وستين.
    'كل_اتنين_وستين_يوم': 'every_62_days', every_sixty_two_days: 'every_62_days',
    'alle_zweiundsechzig_tage': 'every_62_days',
    'كل_اتنين_وستين_شهر': 'every_62_months', every_sixty_two_months: 'every_62_months',
    'alle_zweiundsechzig_monate': 'every_62_months',
    'كل_تلاته_وستين_يوم': 'every_63_days', 'كل_تلاتة_وستين_يوم': 'every_63_days',
    every_sixty_three_days: 'every_63_days',
    'alle_dreiundsechzig_tage': 'every_63_days',
    // R73: كل ستين/واحد وستين.
    'كل_ستين_يوم': 'every_60_days', every_sixty_days: 'every_60_days',
    'alle_sechzig_tage': 'every_60_days',
    'كل_ستين_شهر': 'every_60_months', every_sixty_months: 'every_60_months',
    'alle_sechzig_monate': 'every_60_months',
    'كل_واحد_وستين_يوم': 'every_61_days', every_sixty_one_days: 'every_61_days',
    'alle_einundsechzig_tage': 'every_61_days',
    // R72: كل تمانية/تسعة وخمسين.
    'كل_تمانيه_وخمسين_يوم': 'every_58_days', 'كل_تمانية_وخمسين_يوم': 'every_58_days',
    every_fifty_eight_days: 'every_58_days', 'alle_achtundfünfzig_tage': 'every_58_days',
    'كل_تمانيه_وخمسين_شهر': 'every_58_months', 'كل_تمانية_وخمسين_شهر': 'every_58_months',
    every_fifty_eight_months: 'every_58_months', 'alle_achtundfünfzig_monate': 'every_58_months',
    'كل_تسعه_وخمسين_يوم': 'every_59_days', 'كل_تسعة_وخمسين_يوم': 'every_59_days',
    every_fifty_nine_days: 'every_59_days', 'alle_neunundfünfzig_tage': 'every_59_days',
    // R71: كل ستة/سبعة وخمسين.
    'كل_سته_وخمسين_يوم': 'every_56_days', 'كل_ستة_وخمسين_يوم': 'every_56_days',
    every_fifty_six_days: 'every_56_days', 'alle_sechsundfünfzig_tage': 'every_56_days',
    'كل_سته_وخمسين_شهر': 'every_56_months', 'كل_ستة_وخمسين_شهر': 'every_56_months',
    every_fifty_six_months: 'every_56_months', 'alle_sechsundfünfzig_monate': 'every_56_months',
    'كل_سبعه_وخمسين_يوم': 'every_57_days', 'كل_سبعة_وخمسين_يوم': 'every_57_days',
    every_fifty_seven_days: 'every_57_days', 'alle_siebenundfünfzig_tage': 'every_57_days',
    // R70: كل أربعة/خمسة وخمسين.
    'كل_أربعه_وخمسين_يوم': 'every_54_days', 'كل_أربعة_وخمسين_يوم': 'every_54_days',
    every_fifty_four_days: 'every_54_days', 'alle_vierundfünfzig_tage': 'every_54_days',
    'كل_أربعه_وخمسين_شهر': 'every_54_months', 'كل_أربعة_وخمسين_شهر': 'every_54_months',
    every_fifty_four_months: 'every_54_months', 'alle_vierundfünfzig_monate': 'every_54_months',
    'كل_خمسه_وخمسين_يوم': 'every_55_days', 'كل_خمسة_وخمسين_يوم': 'every_55_days',
    every_fifty_five_days: 'every_55_days', 'alle_fünfundfünfzig_tage': 'every_55_days',
    // R69: كل اتنين/تلاتة وخمسين.
    'كل_اتنين_وخمسين_يوم': 'every_52_days', every_fifty_two_days: 'every_52_days',
    'alle_zweiundfünfzig_tage': 'every_52_days',
    'كل_اتنين_وخمسين_شهر': 'every_52_months', every_fifty_two_months: 'every_52_months',
    'alle_zweiundfünfzig_monate': 'every_52_months',
    'كل_تلاته_وخمسين_يوم': 'every_53_days', 'كل_تلاتة_وخمسين_يوم': 'every_53_days',
    every_fifty_three_days: 'every_53_days', 'alle_dreiundfünfzig_tage': 'every_53_days',
    // R68: كل خمسين شهر + واحد وخمسين.
    'كل_خمسين_شهر': 'every_50_months', every_fifty_months: 'every_50_months',
    'alle_fünfzig_monate': 'every_50_months',
    'كل_واحد_وخمسين_يوم': 'every_51_days', every_fifty_one_days: 'every_51_days',
    'alle_einundfünfzig_tage': 'every_51_days',
    'كل_واحد_وخمسين_شهر': 'every_51_months', every_fifty_one_months: 'every_51_months',
    'alle_einundfünfzig_monate': 'every_51_months',
    // R67: كل تمانية/تسعة وأربعين + ألفين.
    'كل_تمانيه_وأربعين_يوم': 'every_48_days', 'كل_تمانية_وأربعين_يوم': 'every_48_days',
    every_forty_eight_days: 'every_48_days', alle_achtundvierzig_tage: 'every_48_days',
    'كل_تمانيه_وأربعين_شهر': 'every_48_months', 'كل_تمانية_وأربعين_شهر': 'every_48_months',
    every_forty_eight_months: 'every_48_months', alle_achtundvierzig_monate: 'every_48_months',
    'كل_تسعه_وأربعين_يوم': 'every_49_days', 'كل_تسعة_وأربعين_يوم': 'every_49_days',
    every_forty_nine_days: 'every_49_days', alle_neunundvierzig_tage: 'every_49_days',
    'كل_ألفين_يوم': 'every_2000_days', every_two_thousand_days: 'every_2000_days',
    alle_zweitausend_tage: 'every_2000_days',
    'كل_ألفين_شهر': 'every_2000_months', every_two_thousand_months: 'every_2000_months',
    alle_zweitausend_monate: 'every_2000_months',
  } as Record<string, string>)[rawFreq] || rawFreq;
  // R43: generic every-N (every 4 weeks / alle 3 Monate / كل 3 شهور)
  // advanced monthly — a 4-week bill came due a month out, a
  // 6-month bill every month.
  const generic43 = normalizeDigits(freq).match(/^(?:every|alle|كل)_(\d+)_(weeks?|months?|days?|years?|wochen|monate|tage|jahre|أسابيع|اسابيع|أسبوع|اسبوع|شهور|أشهر|اشهر|شهر|أيام|ايام|يوم|سنوات|سنين|سنه)$/);
  const genericN = generic43 ? Math.max(1, Math.min(3660, Number(generic43[1]))) : 0; // R61: 366 cap truncated 400-day/month frequencies
  const genericUnit = generic43 ? generic43[2] : '';
  const genericDays = !generic43 ? 0
    : /^(weeks?|wochen|أسابيع|اسابيع|أسبوع|اسبوع)$/.test(genericUnit) ? genericN * 7
    : /^(days?|tage|أيام|ايام|يوم)$/.test(genericUnit) ? genericN : 0;
  const genericMonths = !generic43 || genericDays ? 0
    : /^(years?|jahre|سنوات|سنين|سنه)$/.test(genericUnit) ? genericN * 12 : genericN;
  const dayStep = genericDays || ({ daily: 1, weekly: 7, biweekly: 14, semimonthly: 15, every_2_days: 2, twice_weekly: 3, thrice_weekly: 2, every_3_days: 3, every_4_days: 4, every_5_days: 5, every_6_days: 6, every_7_days: 7, every_8_days: 8, every_9_days: 9, every_11_days: 11, every_40_days: 40, every_13_days: 13, every_15_days: 15, every_50_days: 50, every_14_days: 14, every_16_days: 16, every_60_days: 60, every_17_days: 17, every_18_days: 18, every_70_days: 70, every_19_days: 19, every_20_days: 20, every_80_days: 80, every_90_days: 90, every_21_days: 21, every_25_days: 25, every_100_days: 100, every_200_days: 200, every_22_days: 22, every_23_days: 23, every_24_days: 24, every_26_days: 26, every_28_days: 28, every_29_days: 29, every_300_days: 300, every_27_days: 27, every_30_days: 30, every_31_days: 31, every_400_days: 400, every_500_days: 500, /* R61 */ /* R57 R58 R59 R60 */ every_10_days: 10, four_times_monthly: 7, three_times_monthly: 10, four_times_weekly: 2 } as Record<string, number>)[freq]; // R45 R46 R50
  if (dayStep) {
    nextDue.setDate(nextDue.getDate() + dayStep);
  } else {
    const monthStep = genericMonths || ({ yearly: 12, semiannual: 6, quarterly: 3, every_2_months: 2, every_4_months: 4, every_5_months: 5, every_7_months: 7, every_8_months: 8, every_9_months: 9, every_10_months: 10, every_11_months: 11, every_12_months: 12, every_13_months: 13, every_14_months: 14, every_17_months: 17, every_19_months: 19, every_20_months: 20, every_21_months: 21, every_100_months: 100, every_22_months: 22, every_24_months: 24, every_300_months: 300, every_27_months: 27, every_400_months: 400 } /* R61 */ /* R57 R58 R59 R60 */ as Record<string, number>)[freq] || 1;
    const targetMonth = nextDue.getMonth() + monthStep;
    const targetYear = nextDue.getFullYear() + Math.floor(targetMonth / 12);
    const month = ((targetMonth % 12) + 12) % 12;
    const lastDay = new Date(targetYear, month + 1, 0).getDate();
    return formatLocalDate(new Date(targetYear, month, Math.min(dayOfMonth, lastDay)));
  }

  return formatLocalDate(nextDue);
};


export const getBookableSlots = (freePeriods: TimeSlot[], slotDurationMinutes: number): TimeSlot[] => {
  const bookable: TimeSlot[] = [];
  // Review23 round3: a 0/negative/NaN duration (corrupt draft) looped
  // forever building slots — the add-lesson modal froze solid.
  if (!Number.isFinite(slotDurationMinutes) || slotDurationMinutes <= 0) return bookable;
  for (const period of freePeriods || []) {
    if (!period || !Number.isFinite(period.startMin) || !Number.isFinite(period.endMin)) continue;
    let currentMin = period.startMin;
    while (currentMin + slotDurationMinutes <= period.endMin) {
      bookable.push({
        start: formatTime(currentMin),
        end: formatTime(currentMin + slotDurationMinutes),
        startMin: currentMin,
        endMin: currentMin + slotDurationMinutes
      });
      currentMin += slotDurationMinutes;
    }
  }
  return bookable;
};

/**
 * Computes the nearest rounded hour string "HH:00" from the given date/time (default: current local time).
 * For example: 14:15 -> "14:00", 14:35 -> "15:00", 23:45 -> "00:00".
 */
export const getNearestHourTime = (date: Date = new Date()): string => {
  // Review23 round5: an invalid Date seeded the quick-lesson time
  // field with "NaN:NaN". Fall back to now, like cairoDateStr.
  const d = new Date(date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date());
  const minutes = d.getMinutes();
  if (minutes >= 30) {
    d.setHours(d.getHours() + 1);
  }
  d.setMinutes(0, 0, 0);
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${mins}`;
};

/**
 * Army31 #8: dates must follow the APP language, not the device locale
 * (an en-US PC rendered MM/DD/YYYY inside the Arabic RTL finance UI).
 * Language defaults to the <html lang> AppContext maintains.
 */
export const localeForLanguage = (language?: string): string => {
  const lang = language
    || (typeof document !== 'undefined' ? document.documentElement.lang : '')
    || 'ar';
  return lang === 'ar' ? 'ar-EG' : lang === 'de' ? 'de-DE' : 'en-GB';
};

export const fmtDate = (
  value: string | number | Date,
  language?: string,
  options?: Intl.DateTimeFormatOptions,
): string => {
  // Review23 round3: a stored variant date ("21.12.2026" / "21/12/2026")
  // is Invalid Date to `new Date()` and rendered raw, bypassing the
  // app-language format; a date-only ISO string parsed as UTC midnight
  // and shifted a day west of UTC. Normalize first, parse local.
  const iso = typeof value === 'string' ? normalizeDateToISO(value) : '';
  const d = value instanceof Date ? value : iso ? parseLocalDate(iso) : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value ?? '');
  return d.toLocaleDateString(localeForLanguage(language), options);
};

export const fmtDateTime = (
  value: string | number | Date,
  language?: string,
  options?: Intl.DateTimeFormatOptions,
): string => {
  const iso = typeof value === 'string' && !/\d{1,2}:\d{2}/.test(value)
    ? normalizeDateToISO(value) : '';
  const d = value instanceof Date ? value : iso ? parseLocalDate(iso) : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value ?? '');
  return d.toLocaleString(localeForLanguage(language), options);
};
