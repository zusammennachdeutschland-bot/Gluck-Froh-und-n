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
  return EGYPTIAN_CITIES.find((c) => c.id === cityId) || DEFAULT_CITY;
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

/** YYYY-MM-DD in Africa/Cairo for an instant. */
export function cairoDateStr(date: Date = new Date()): string {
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

/** dateStr + n days (pure calendar arithmetic on the string). */
export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Cairo UTC offset in hours on a civil date (2, or 3 during DST). */
export function cairoUtcOffsetHours(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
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
  const [y, m, d] = dateStr.split('-').map(Number);
  const offsetMs = cairoUtcOffsetHours(dateStr) * 3600000;
  return new Date(Date.UTC(y, m - 1, d) + minutesSinceMidnight * 60000 - offsetMs);
}

/** Minutes since Cairo midnight for an instant (0–1439). */
export function cairoMinutesOfDay(date: Date = new Date()): number {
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
  const safeDateStr = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : cairoDateStr();
  const city = getCityById(options.cityId);
  const latitude = typeof options.latitude === 'number' ? options.latitude : city.latitude;
  const longitude = typeof options.longitude === 'number' ? options.longitude : city.longitude;
  const asrMethod: AsrMethod = options.asrMethod === 'hanafi' ? 'hanafi' : 'shafi';

  const [year, month, day] = safeDateStr.split('-').map(Number);
  const params = CalculationMethod.Egyptian();
  params.madhab = asrMethod === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  const computed = new PrayerTimes(
    new Coordinates(latitude, longitude),
    new Date(year, month - 1, day, 12),
    params,
  );
  const times = {} as Record<PrayerName, Date>;
  for (const name of PRAYER_NAMES) times[name] = computed[name];

  return {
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
}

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
  const names = options.includeSunrise === false ? ADHAN_PRAYERS : PRAYER_NAMES;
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
  const names = options.includeSunrise === false ? ADHAN_PRAYERS : PRAYER_NAMES;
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
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  if (short && h === 0) return `${mm}:${ss}`;
  return `${String(h).padStart(2, '0')}:${mm}:${ss}`;
}

/** "02:14" hours:minutes, rounded UP to the minute (pass4 P3-7:
 * the prayer card's aria-label used the per-second countdown, so
 * its accessible name changed — and could re-announce — every
 * second while focused; minute granularity keeps the meaning). */
export function formatCountdownMinutes(ms: number): string {
  const totalMinutes = Math.max(1, Math.ceil(Math.max(0, ms) / 60000));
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
  return isRamadan(cairoInstant(dateStr, 12 * 60));
}
