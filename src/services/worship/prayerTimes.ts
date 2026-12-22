/**
 * Offline prayer-time calculation (worship core, 2026-12-17).
 *
 * Method: Egyptian General Authority of Survey — Fajr 19.5°,
 * Isha 17.5°, Maghrib = sunset, Asr shadow factor 1 (Shafi,
 * Egypt's official madhab) or 2 (Hanafi) by option.
 * Solar position: adhan-js (MIT) CalculationMethod.Egyptian()
 * (Fajr 19.5°, Isha 17.5°, Dhuhr +1min method adjustment).
 * Golden-tested against the previous hand-rolled solar math:
 * max difference 2 minutes across all cities sampled weekly
 * through 2026 (small-safe-batch 2026-12-20).
 * All civil dates/times are Africa/Cairo (DST-aware via Intl),
 * whatever the device timezone. No network, no storage.
 */

import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan';

export type PrayerName = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
export type AsrMethod = 'shafi' | 'hanafi';

export const PRAYER_NAMES: readonly PrayerName[] = [
  'fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha',
];

/** The five prayers that get an adhan (sunrise is a marker only). */
export const ADHAN_PRAYERS: readonly PrayerName[] = [
  'fajr', 'dhuhr', 'asr', 'maghrib', 'isha',
];

export const PRAYER_LABELS_AR: Record<PrayerName, string> = {
  fajr: 'الفجر',
  sunrise: 'الشروق',
  dhuhr: 'الظهر',
  asr: 'العصر',
  maghrib: 'المغرب',
  isha: 'العشاء',
};

const sunriseIncluded = (v: unknown): boolean => {
  if (v === false || v === 0) return false;
  if (typeof v !== 'string') return true;
  const k = v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase();
  return !['false', 'no', 'off', '0', '٠', 'لا', 'nein'].includes(k);
};

export interface EgyptianCity {
  id: string;
  nameAr: string;
  nameEn: string;
  latitude: number;
  longitude: number;
}

export const EGYPTIAN_CITIES: readonly EgyptianCity[] = [
  { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', latitude: 30.0444, longitude: 31.2357 },
  { id: 'giza', nameAr: 'الجيزة', nameEn: 'Giza', latitude: 30.0131, longitude: 31.2089 },
  { id: 'manial-shiha', nameAr: 'منيل شيحة', nameEn: 'Manial Shiha', latitude: 29.953, longitude: 31.2396 },
  { id: 'alexandria', nameAr: 'الإسكندرية', nameEn: 'Alexandria', latitude: 31.2001, longitude: 29.9187 },
  { id: 'port-said', nameAr: 'بورسعيد', nameEn: 'Port Said', latitude: 31.2653, longitude: 32.3019 },
  { id: 'suez', nameAr: 'السويس', nameEn: 'Suez', latitude: 29.9668, longitude: 32.5498 },
  { id: 'ismailia', nameAr: 'الإسماعيلية', nameEn: 'Ismailia', latitude: 30.5965, longitude: 32.2715 },
  { id: 'mansoura', nameAr: 'المنصورة', nameEn: 'Mansoura', latitude: 31.0409, longitude: 31.3785 },
  { id: 'tanta', nameAr: 'طنطا', nameEn: 'Tanta', latitude: 30.7865, longitude: 31.0004 },
  { id: 'zagazig', nameAr: 'الزقازيق', nameEn: 'Zagazig', latitude: 30.5877, longitude: 31.502 },
  { id: 'banha', nameAr: 'بنها', nameEn: 'Banha', latitude: 30.4667, longitude: 31.1833 },
  { id: 'damanhur', nameAr: 'دمنهور', nameEn: 'Damanhur', latitude: 31.0341, longitude: 30.4682 },
  { id: 'kafr-el-sheikh', nameAr: 'كفر الشيخ', nameEn: 'Kafr El Sheikh', latitude: 31.1107, longitude: 30.9388 },
  { id: 'damietta', nameAr: 'دمياط', nameEn: 'Damietta', latitude: 31.4175, longitude: 31.8144 },
  { id: 'shibin-el-kom', nameAr: 'شبين الكوم', nameEn: 'Shibin El Kom', latitude: 30.5549, longitude: 31.0124 },
  { id: 'faiyum', nameAr: 'الفيوم', nameEn: 'Faiyum', latitude: 29.3084, longitude: 30.8428 },
  { id: 'beni-suef', nameAr: 'بني سويف', nameEn: 'Beni Suef', latitude: 29.0661, longitude: 31.0994 },
  { id: 'minya', nameAr: 'المنيا', nameEn: 'Minya', latitude: 28.1099, longitude: 30.7503 },
  { id: 'asyut', nameAr: 'أسيوط', nameEn: 'Asyut', latitude: 27.1809, longitude: 31.1837 },
  { id: 'sohag', nameAr: 'سوهاج', nameEn: 'Sohag', latitude: 26.557, longitude: 31.6948 },
  { id: 'qena', nameAr: 'قنا', nameEn: 'Qena', latitude: 26.1551, longitude: 32.716 },
  { id: 'luxor', nameAr: 'الأقصر', nameEn: 'Luxor', latitude: 25.6872, longitude: 32.6396 },
  { id: 'aswan', nameAr: 'أسوان', nameEn: 'Aswan', latitude: 24.0889, longitude: 32.8998 },
  { id: 'hurghada', nameAr: 'الغردقة', nameEn: 'Hurghada', latitude: 27.2579, longitude: 33.8116 },
  { id: 'sharm-el-sheikh', nameAr: 'شرم الشيخ', nameEn: 'Sharm El Sheikh', latitude: 27.9158, longitude: 34.331 },
  { id: 'marsa-matrouh', nameAr: 'مرسى مطروح', nameEn: 'Marsa Matruh', latitude: 31.3543, longitude: 27.2373 },
  { id: 'arish', nameAr: 'العريش', nameEn: 'Arish', latitude: 31.1313, longitude: 33.7984 },
  { id: 'kharga', nameAr: 'الخارجة', nameEn: 'Kharga', latitude: 25.4514, longitude: 30.5586 },
];

export const DEFAULT_CITY_ID = 'cairo';
export const DEFAULT_CITY: EgyptianCity = EGYPTIAN_CITIES[0];

export function getCityById(cityId: string | null | undefined): EgyptianCity {
  // R23 R15: a hand-edited/synced ' ALEXANDRIA ' silently fell back to
  // Cairo prayer times. Case/space/underscore variants resolve.
  // R23 R31: the Arabic city name ('الإسكندرية' / 'اسكندرية') from
  // synced/Boody settings did the same.
  const key = String(cityId ?? '').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase().replace(/[\s_]+/g, '-'); // R39 fullwidth city fell back to Cairo
  const byId = EGYPTIAN_CITIES.find((c) => c.id === key
    || c.nameEn.toLowerCase().replace(/\s+/g, '-') === key);
  if (byId) return byId;
  const arabicKey = (v: string) => v.trim()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/^ال/, '').replace(/\s+/g, ' ');
  const wanted = arabicKey(String(cityId ?? ''));
  if (wanted) {
    const byName = EGYPTIAN_CITIES.find((c) => arabicKey(c.nameAr) === wanted);
    if (byName) return byName;
  }
  return DEFAULT_CITY;
}

export interface PrayerTimesOptions {
  cityId?: string;
  /** Explicit coordinates win over cityId (e.g. future GPS). */
  latitude?: number;
  longitude?: number;
  asrMethod?: AsrMethod;
}

export interface PrayerDay {
  /** Cairo civil date, YYYY-MM-DD. */
  dateStr: string;
  city: EgyptianCity;
  latitude: number;
  longitude: number;
  asrMethod: AsrMethod;
  times: Record<PrayerName, Date>;
  /** Same times as an ordered list for rendering. */
  list: { name: PrayerName; labelAr: string; time: Date }[];
}

// ---------------------------------------------------------------- Cairo dates

const CAIRO_TZ = 'Africa/Cairo';

// R23 R31: Arabic/Persian-digit numeric strings ('٣', '٧٢٠',
// '٣١.٢٠٠١') read as NaN via Number() and silently fell back to
// today/midnight/Cairo.
const prayerNumber = (v: unknown): number => {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string' || !v.trim()) return NaN;
  return Number(v.trim()
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    .replace('٫', '.'));
};

// R23 R33: synced JSON instants arrive as ISO strings / epoch
// numbers, not Date objects — format/Hijri rendered 00:00 / a fake
// today for them. Coerce Date | ISO string | date-only | epoch.
const coerceInstant = (value: unknown): Date | null => {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value : null;
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    const d = new Date(value >= 1e9 && value <= 4.2e9 ? value * 1000 : value);
    return Number.isFinite(d.getTime()) ? d : null;
  }
  if (typeof value === 'string' && value.trim()) {
    const clean = value.trim().normalize('NFKC')
      .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10));
    const dateOnly = normalizeDateStr(clean);
    if (dateOnly) return cairoInstant(dateOnly, 12 * 60);
    if (/^\d+(\.\d+)?$/.test(clean)) return coerceInstant(Number(clean));
    const parsed = new Date(clean);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }
  return null;
};

/** YYYY-MM-DD in Africa/Cairo for an instant. */
export function cairoDateStr(date: Date = new Date()): string {
  // Review23 R3: an invalid Date produced 'NaN-NaN-NaN' and crashed
  // addDaysToDateStr downstream (RangeError) — fall back to today.
  date = coerceInstant(date) ?? new Date();
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: CAIRO_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(date);
  } catch {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

/** Real calendar date only (2026-02-31 is not one). Team36: the
 * date helpers below used to throw RangeError on junk input or
 * silently roll an impossible date into the next month, so a
 * corrupt key crashed the card / labelled the wrong day. */
export function isRealDateStr(dateStr: unknown): dateStr is string {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1
    && probe.getUTCDate() === d;
}

/** R23 R27: canonical YYYY-MM-DD for a stored/synced day key, or
 * null. Padded (' 2026-12-20 ') and Arabic/Persian-digit
 * ('٢٠٢٦-١٢-٢٠') keys read as junk everywhere isRealDateStr gated,
 * so prayer/race/azkar/tasbih fell back to today and wiped or
 * mis-scored the real day. */
export function normalizeDateStr(dateStr: unknown): string | null {
  if (typeof dateStr !== 'string') return null;
  // R23 R33: fullwidth digits, ZWSP, unicode dashes, slash/dot
  // separators and single-digit month/day keys read as junk, so
  // prayer/race/azkar fell back to today (summer offset read 2).
  // Year-first only — DMY stays ambiguous and unguessed.
  const clean = dateStr.normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff]/g, '')
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    .trim()
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[/.]/g, '-');
  const m = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return null;
  const canonical = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return isRealDateStr(canonical) ? canonical : null;
}

/** dateStr + n days (pure calendar arithmetic on the string).
 * Junk/impossible date falls back to Cairo today; junk n to 0. */
export function addDaysToDateStr(dateStr: string, days: number): string {
  const base = normalizeDateStr(dateStr) ?? cairoDateStr();
  // Review23 R6: huge finite n overflowed Date -> toISOString threw.
  const numDays = prayerNumber(days);
  const n = typeof numDays === 'number' && Number.isFinite(numDays)
    ? Math.max(-36600, Math.min(36600, Math.trunc(numDays))) : 0;
  const [y, m, d] = base.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Cairo UTC offset in hours on a civil date (2, or 3 during DST). */
export function cairoUtcOffsetHours(dateStr: string): number {
  const safe = normalizeDateStr(dateStr) ?? cairoDateStr();
  const [y, m, d] = safe.split('-').map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: CAIRO_TZ, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    }).formatToParts(probe);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'),
      get('hour') % 24, get('minute'), get('second'));
    return (asUtc - probe.getTime()) / 3600000;
  } catch {
    return 2;
  }
}

/** Instant of a Cairo wall-clock time (minutes since Cairo midnight). */
export function cairoInstant(dateStr: string, minutesSinceMidnight: number): Date {
  const safe = normalizeDateStr(dateStr) ?? cairoDateStr();
  // R23 R14: a huge finite minute count overflowed Date into an
  // Invalid Date that poisoned next/current/countdown. Minutes of a
  // civil day clamp to that day.
  const numMinutes = prayerNumber(minutesSinceMidnight);
  const minutes = typeof numMinutes === 'number' && Number.isFinite(numMinutes)
    ? Math.max(0, Math.min(1439, numMinutes)) : 0;
  const [y, m, d] = safe.split('-').map(Number);
  const offsetMs = cairoUtcOffsetHours(safe) * 3600000;
  return new Date(Date.UTC(y, m - 1, d) + minutes * 60000 - offsetMs);
}

/** Minutes since Cairo midnight for an instant (0–1439). */
export function cairoMinutesOfDay(date: Date = new Date()): number {
  // Team36: an invalid Date made Intl throw and the catch return
  // NaN, which rendered as "NaN:NaN" on the card.
  const instant = coerceInstant(date);
  if (!instant) return 0;
  date = instant;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: CAIRO_TZ, hourCycle: 'h23', hour: 'numeric', minute: 'numeric',
    }).formatToParts(date);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
    return (get('hour') % 24) * 60 + get('minute');
  } catch {
    return date.getHours() * 60 + date.getMinutes();
  }
}

// ---------------------------------------------------------------- adhan-js

/**
 * Prayer times for one Cairo civil date. `dateStr` is YYYY-MM-DD;
 * an invalid string falls back to today (Cairo).
 * adhan-js reads the civil date from the Date's local components
 * and returns absolute instants for the coordinates, so building
 * local noon of the Cairo civil date yields correct Cairo times
 * whatever the device timezone.
 */
export function computePrayerTimes(
  dateStr: string,
  options: PrayerTimesOptions = {},
): PrayerDay {
  // Review23: shape alone let 2026-02-31 through — Date rolled it to
  // Mar 3 while dateStr stayed Feb 31, so callers keyed/labelled the
  // wrong day. Only real calendar dates pass.
  const safeDateStr = normalizeDateStr(dateStr) ?? cairoDateStr();
  const city = getCityById(options.cityId);
  // R3: NaN/out-of-range explicit coords yielded Invalid Date times.
  // R23 R27: string coords from synced settings fell back to Cairo
  // (weather buildWeatherUrl got this fix in R26, prayer did not).
  const coord = prayerNumber;
  const rawLat = coord(options.latitude);
  const rawLon = coord(options.longitude);
  let latitude = typeof rawLat === 'number'
    && Number.isFinite(rawLat) && rawLat >= -90 && rawLat <= 90
    ? rawLat : city.latitude;
  let longitude = typeof rawLon === 'number'
    && Number.isFinite(rawLon) && rawLon >= -180 && rawLon <= 180
    ? rawLon : city.longitude;
  // Review23 R22: ' Hanafi ' from synced settings silently fell
  // back to Shafi Asr.
  // R23 R31: 'حنفي' from synced settings fell back to Shafi Asr.
  const asrKey = String(options.asrMethod || '').trim().toLowerCase()
    .replace(/['’]/g, '');
  const asrMethod: AsrMethod =
    asrKey === 'hanafi' || asrKey === 'حنفي' || asrKey === 'الحنفي'
      ? 'hanafi'
      : 'shafi';

  // Perf 2026-12-22: the home prayer card + worship countdown call
  // getNextPrayer every second, and each call re-ran the adhan-js
  // solar calculation for today (and tomorrow after Isha). A day's
  // times are a pure function of (date, coords, asr) — cache them.
  // Bounded: a handful of entries (today/tomorrow × settings), the
  // map is cleared wholesale if it ever grows past 16.
  const cacheKey = `${safeDateStr}|${city.id}|${latitude}|${longitude}|${asrMethod}`;
  const cached = prayerDayCache.get(cacheKey);
  if (cached) return cached;

  const [year, month, day] = safeDateStr.split('-').map(Number);
  const params = CalculationMethod.Egyptian();
  params.madhab = asrMethod === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  let computed = new PrayerTimes(
    new Coordinates(latitude, longitude),
    new Date(year, month - 1, day, 12),
    params,
  );
  // Team36: in-range but extreme explicit coords (polar day/night)
  // yield Invalid Date times that poisoned next/current/countdown
  // with NaN. Fall back to the city's coords rather than NaN.
  if (PRAYER_NAMES.some((name) => !Number.isFinite(computed[name].getTime()))) {
    latitude = city.latitude;
    longitude = city.longitude;
    computed = new PrayerTimes(
      new Coordinates(city.latitude, city.longitude),
      new Date(year, month - 1, day, 12),
      params,
    );
  }
  const times = {} as Record<PrayerName, Date>;
  for (const name of PRAYER_NAMES) times[name] = computed[name];

  const result: PrayerDay = {
    dateStr: safeDateStr,
    city,
    latitude,
    longitude,
    asrMethod,
    times,
    list: PRAYER_NAMES.map((name) => ({
      name, labelAr: PRAYER_LABELS_AR[name], time: times[name],
    })),
  };
  if (prayerDayCache.size >= 16) prayerDayCache.clear();
  prayerDayCache.set(cacheKey, result);
  return result;
}

const prayerDayCache = new Map<string, PrayerDay>();

/** Prayer times for the Cairo civil date containing `date`. */
export function getPrayerTimesForDate(
  date: Date = new Date(),
  options: PrayerTimesOptions = {},
): PrayerDay {
  return computePrayerTimes(cairoDateStr(date), options);
}

// ---------------------------------------------------------------- next/current

export interface NextPrayer {
  name: PrayerName;
  labelAr: string;
  time: Date;
  dateStr: string;
  isTomorrow: boolean;
  msUntil: number;
  /** Whole minutes remaining (ceil), for "بعد X دقيقة" copy. */
  minutesUntil: number;
}

export interface NextPrayerOptions extends PrayerTimesOptions {
  /** Default true: after Fajr the next event is sunrise. Pass false
   * to count down only to the five adhan prayers. */
  includeSunrise?: boolean;
}

export function getNextPrayer(
  now: Date = new Date(),
  options: NextPrayerOptions = {},
): NextPrayer {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) now = new Date();
  // R22/R37: includeSunrise 'false'/'لا'/'off'/0/fullwidth (synced
  // settings) still counted down to sunrise.
  const includeSunrise = sunriseIncluded(options.includeSunrise);
  const names = includeSunrise ? PRAYER_NAMES : ADHAN_PRAYERS;
  const todayStr = cairoDateStr(now);
  for (const [dateStr, isTomorrow] of [[todayStr, false], [addDaysToDateStr(todayStr, 1), true]] as const) {
    const day = computePrayerTimes(dateStr, options);
    for (const name of names) {
      const time = day.times[name];
      if (time.getTime() > now.getTime()) {
        const msUntil = time.getTime() - now.getTime();
        return {
          name, labelAr: PRAYER_LABELS_AR[name], time, dateStr, isTomorrow,
          msUntil, minutesUntil: Math.ceil(msUntil / 60000),
        };
      }
    }
  }
  // Unreachable (tomorrow's Fajr is always ahead); keeps types honest.
  const tomorrow = computePrayerTimes(addDaysToDateStr(todayStr, 1), options);
  const time = tomorrow.times.fajr;
  const msUntil = Math.max(0, time.getTime() - now.getTime());
  return {
    name: 'fajr', labelAr: PRAYER_LABELS_AR.fajr, time,
    dateStr: tomorrow.dateStr, isTomorrow: true,
    msUntil, minutesUntil: Math.ceil(msUntil / 60000),
  };
}

/** The most recent prayer that has started (yesterday's Isha before Fajr). */
export function getCurrentPrayer(
  now: Date = new Date(),
  options: NextPrayerOptions = {},
): { name: PrayerName; labelAr: string; time: Date; dateStr: string } {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) now = new Date();
  // R22/R37: includeSunrise 'false'/'لا'/'off'/0/fullwidth (synced
  // settings) still counted down to sunrise.
  const includeSunrise = sunriseIncluded(options.includeSunrise);
  const names = includeSunrise ? PRAYER_NAMES : ADHAN_PRAYERS;
  const todayStr = cairoDateStr(now);
  const today = computePrayerTimes(todayStr, options);
  let current: { name: PrayerName; labelAr: string; time: Date; dateStr: string } | null = null;
  for (const name of names) {
    if (today.times[name].getTime() <= now.getTime()) {
      current = { name, labelAr: PRAYER_LABELS_AR[name], time: today.times[name], dateStr: todayStr };
    }
  }
  if (current) return current;
  const yesterdayStr = addDaysToDateStr(todayStr, -1);
  const yesterday = computePrayerTimes(yesterdayStr, options);
  return {
    name: 'isha', labelAr: PRAYER_LABELS_AR.isha,
    time: yesterday.times.isha, dateStr: yesterdayStr,
  };
}

/** "02:14:05" (or "14:05" under an hour when short). Latin digits. */
export function formatCountdown(ms: number, short = false): string {
  // R23 R27: string ms rendered 00:00:00; 'false' short flag shortened.
  const rawMs: unknown = ms;
  // R23 R30: Arabic-digit / grouped ms strings ('٩٠٠٠٠' / '90,000')
  // read as NaN and the aria countdown always said 00:01.
  let numMs: unknown = rawMs;
  if (typeof rawMs === 'string' && rawMs.trim()) {
    // R23 R40: fullwidth ms ('９００００') rendered 00:00:00 / 00:01.
    let t = rawMs.normalize('NFKC').trim()
      .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10));
    if (/^[+-]?\d{1,3}([,٬]\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/[,٬]/g, '');
    else t = t.replace('٫', '.').replace(',', '.');
    numMs = Number(t);
  }
  const totalSeconds = typeof numMs === 'number' && Number.isFinite(numMs)
    ? Math.max(0, Math.floor(numMs / 1000)) : 0;
  const isShort = short === true || (short as unknown) === 1
    || (typeof short === 'string' && ['true', '1', '١', 'yes', 'on', 'نعم', 'أيوه', 'ايوه']
      .includes((short as string).normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  if (isShort && h === 0) return `${mm}:${ss}`;
  return `${String(h).padStart(2, '0')}:${mm}:${ss}`;
}

/** "02:14" hours:minutes, rounded UP to the minute (pass4 P3-7:
 * the prayer card's aria-label used the per-second countdown, so
 * its accessible name changed — and could re-announce — every
 * second while focused; minute granularity keeps the meaning). */
export function formatCountdownMinutes(ms: number): string {
  const rawMs: unknown = ms;
  let numMs: unknown = rawMs;
  if (typeof rawMs === 'string' && rawMs.trim()) {
    // R23 R40: fullwidth ms ('９００００') rendered 00:00:00 / 00:01.
    let t = rawMs.normalize('NFKC').trim()
      .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10));
    if (/^[+-]?\d{1,3}([,٬]\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/[,٬]/g, '');
    else t = t.replace('٫', '.').replace(',', '.');
    numMs = Number(t);
  }
  const totalMinutes = typeof numMs === 'number' && Number.isFinite(numMs)
    ? Math.max(1, Math.ceil(Math.max(0, numMs) / 60000)) : 1;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Cairo wall-clock "05:09" (24h, Latin digits). */
export function formatPrayerTime24(time: Date): string {
  const minutes = cairoMinutesOfDay(time);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Cairo wall-clock Arabic 12h, e.g. "٥:٠٩ ص". */
export function formatPrayerTimeAr(time: Date): string {
  const minutes = cairoMinutesOfDay(time);
  const h24 = Math.floor(minutes / 60);
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const suffix = h24 < 12 ? 'ص' : 'م';
  const digits = `${h12}:${String(minutes % 60).padStart(2, '0')}`
    .replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  return `${digits} ${suffix}`;
}

// ---------------------------------------------------------------- hijri

export const HIJRI_MONTHS_AR: readonly string[] = [
  'محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة',
  'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة',
];

export interface HijriDate {
  day: number;
  /** 1–12; Ramadan = 9. */
  month: number;
  year: number;
  monthNameAr: string;
  /** e.g. "٨ رجب ١٤٤٨ هـ" */
  formattedAr: string;
  isRamadan: boolean;
}

/**
 * Hijri date (Cairo civil day) via Intl's islamic calendar.
 * Note: this is the astronomical/arithmetic calendar built into the
 * platform; Egypt's official Dar al-Ifta announcement can differ by
 * a day at month boundaries.
 */
export function getHijriDate(date: Date = new Date()): HijriDate {
  // Team36: an invalid Date silently rendered ١ محرم ١٤٤٨ — a fake
  // Hijri date. Fall back to today, like cairoDateStr.
  date = coerceInstant(date) ?? new Date();
  let day = 1;
  let month = 1;
  let year = 1448;
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic', {
      timeZone: CAIRO_TZ, day: 'numeric', month: 'numeric', year: 'numeric',
    }).formatToParts(date);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
    day = get('day') || day;
    month = get('month') || month;
    year = get('year') || year;
  } catch { /* keep defaults; formattedAr below still renders */ }
  const monthNameAr = HIJRI_MONTHS_AR[month - 1] || '';
  const arabicDigits = (n: number) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  return {
    day, month, year, monthNameAr,
    formattedAr: `${arabicDigits(day)} ${monthNameAr} ${arabicDigits(year)} هـ`,
    isRamadan: month === 9,
  };
}

export function isRamadan(date: Date = new Date()): boolean {
  return getHijriDate(date).isRamadan;
}

/** Ramadan check for a Cairo civil date (sampled at Cairo noon). */
export function isRamadanDateStr(dateStr: string): boolean {
  // R23 R19: a junk/impossible date fell back to today — during
  // Ramadan every junk date would read as Ramadan.
  const clean = normalizeDateStr(dateStr);
  if (!clean) return false;
  return isRamadan(cairoInstant(clean, 12 * 60));
}
