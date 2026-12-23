/**
 * Current weather for the worship card (2026-12-19).
 *
 * Source found in er4's feed.tsx: Open-Meteo's free forecast API
 * (no key, no account). Reimplemented here, not copied: only the
 * current conditions + today's range are requested, every field is
 * range-validated before use, the request times out, and the last
 * good result is cached per city so the card still reads offline.
 * Refresh every 30 minutes while visible; attribution shown on
 * the card (Open-Meteo data, CC BY 4.0).
 */
import { DEFAULT_CITY, cairoDateStr, type EgyptianCity } from './prayerTimes';
import {
  dexieCachePutVerified, migrateLocalStorageJsonToDexie,
  safeLocalStorageRead, safeLocalStorageRemove, safeLocalStorageWrite,
} from '../dexieCacheDb';

// 30min (was 15): Open-Meteo's free API is non-commercial-use
// terms; cache hard and attribute (small-safe-batch 2026-12-20).
export const WEATHER_REFRESH_MS = 30 * 60 * 1000;
export const OPEN_METEO_ATTRIBUTION = {
  label: 'Open-Meteo',
  url: 'https://open-meteo.com/',
  license: 'CC BY 4.0',
} as const;
const CACHE_PREFIX = 'dl_worship_weather_v1_';

export type WeatherKind =
  | 'clear-day' | 'clear-night' | 'partly-cloudy' | 'cloudy'
  | 'fog' | 'drizzle' | 'rain' | 'heavy-rain' | 'snow'
  | 'thunderstorm' | 'hail';

export interface WeatherNow {
  cityId: string;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  windKmh: number;
  weatherCode: number;
  isDay: boolean;
  kind: WeatherKind;
  todayMax: number | null;
  todayMin: number | null;
  fetchedAt: number;
}

export const WEATHER_LABELS: Record<WeatherKind, { ar: string; en: string; de: string }> = {
  'clear-day': { ar: 'صافي', en: 'Clear', de: 'Klar' },
  'clear-night': { ar: 'صافي', en: 'Clear', de: 'Klar' },
  'partly-cloudy': { ar: 'غيم خفيف', en: 'Partly cloudy', de: 'Teils bewölkt' },
  cloudy: { ar: 'غيم', en: 'Cloudy', de: 'Bewölkt' },
  fog: { ar: 'شبورة', en: 'Fog', de: 'Nebel' },
  drizzle: { ar: 'رذاذ', en: 'Drizzle', de: 'Nieselregen' },
  rain: { ar: 'مطر', en: 'Rain', de: 'Regen' },
  'heavy-rain': { ar: 'مطر غزير', en: 'Heavy rain', de: 'Starkregen' },
  snow: { ar: 'ثلج', en: 'Snow', de: 'Schnee' },
  thunderstorm: { ar: 'رعد', en: 'Thunderstorm', de: 'Gewitter' },
  hail: { ar: 'رعد وبَرَد', en: 'Thunderstorm with hail', de: 'Gewitter mit Hagel' },
};

/** WMO weather-code table (Open-Meteo), grouped for icon/animation. */
export function weatherKind(code: number, isDay: boolean): WeatherKind {
  // R23 R19: a junk-typed code/isDay from a cached payload ('0',
  // 'false') read as cloudy / clear-day at night.
  const rawCode: unknown = code;
  const rawIsDay: unknown = isDay;
  // R23 R34: Arabic-digit code ('٠'/'٩٥') read cloudy; نعم/لا isDay
  // read as night/day wrongly.
  const cleanCode = typeof rawCode === 'string' && rawCode.trim() !== ''
    ? Number(rawCode.normalize('NFKC').trim()
        .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10)))
    : rawCode;
  // R23 R26: padded/cased ' TRUE ' read as night.
  const isDayKey = typeof rawIsDay === 'string'
    ? rawIsDay.normalize('NFKC').trim().toLowerCase() : '';
  const cleanIsDay = rawIsDay === true || rawIsDay === 1 ||
    isDayKey === '1' || isDayKey === '١' || isDayKey === 'true' ||
    isDayKey === 'yes' || isDayKey === 'on' || isDayKey === 'نعم' || isDayKey === 'أيوه' || isDayKey === 'ايوه';
  code = typeof cleanCode === 'number' && Number.isFinite(cleanCode) ? cleanCode : -1;
  if (code === 0 || code === 1) return cleanIsDay ? 'clear-day' : 'clear-night';
  if (code === 2) return 'partly-cloudy';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code === 51 || code === 53 || code === 55 || code === 56 || code === 57) return 'drizzle';
  if (code === 61 || code === 66 || code === 80) return 'rain';
  if (code === 63 || code === 65 || code === 67 || code === 81 || code === 82) return 'heavy-rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code === 96 || code === 99) return 'hail';
  if (code === 95) return 'thunderstorm';
  return 'cloudy';
}

export function buildWeatherUrl(city: EgyptianCity): string {
  // R23 R19: a null/junk city threw or sent latitude=NaN to the API.
  // R23 R26: string coords from a synced city fell back to Cairo.
  // R23 R31: Arabic-digit coords fell back to Cairo weather.
  const coord = (v: unknown) => (typeof v === 'string' && v.trim()
    ? Number(v.normalize('NFKC').trim()
      .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
      .replace('٫', '.'))
    : v);
  const lat = coord(city?.latitude);
  const lon = coord(city?.longitude);
  const valid = typeof lat === 'number' && Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
    typeof lon === 'number' && Number.isFinite(lon) && lon >= -180 && lon <= 180;
  const params = new URLSearchParams({
    latitude: String(valid ? lat : DEFAULT_CITY.latitude),
    longitude: String(valid ? lon : DEFAULT_CITY.longitude),
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day',
    daily: 'temperature_2m_max,temperature_2m_min',
    timezone: 'Africa/Cairo',
    forecast_days: '1',
    wind_speed_unit: 'kmh',
  });
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

const numIn = (value: unknown, min: number, max: number): number | null => {
  // Review23 R4: Number(null)/Number('')/Number(false) are all 0, so a
  // payload with null fields parsed as a plausible 0°C/clear/humidity-0
  // reading (and a cached todayMax:null rehydrated as 0°) instead of
  // being rejected. R37: a cached/synced string numeric ('25'/'٢٤')
  // rejected the whole payload instead — read those, junk stays null.
  const n = typeof value === 'number' ? value
    : typeof value === 'string' && value.trim()
      ? Number(value.normalize('NFKC').trim()
          .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
          .replace('٫', '.'))
      : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

/** Validate an Open-Meteo payload; null on anything implausible. */
export function parseWeather(
  payload: unknown, cityId: string, fetchedAt: number = Date.now(),
): WeatherNow | null {
  const root = payload as { current?: Record<string, unknown>; daily?: Record<string, unknown> } | null;
  const current = root?.current;
  if (!current || typeof current !== 'object') return null;
  const temperature = numIn(current.temperature_2m, -60, 60);
  const apparent = numIn(current.apparent_temperature, -60, 60);
  const humidity = numIn(current.relative_humidity_2m, 0, 100);
  const wind = numIn(current.wind_speed_10m, 0, 300);
  const code = numIn(current.weather_code, 0, 99);
  if (temperature === null || apparent === null || humidity === null
    || wind === null || code === null) return null;
  // Review23 R23: a fractional WMO code (0.6) rounded into a
  // different condition, and a string is_day ('1' from a cached/
  // synced payload) read as night — weatherKind already accepted
  // the string form, parseWeather did not.
  if (!Number.isInteger(code)) return null;
  // R37: is_day 'نعم'/'١'/fullwidth (cached/synced) read as night here
  // while weatherKind already accepted those spellings.
  const isDayKey = typeof current.is_day === 'string'
    ? current.is_day.normalize('NFKC').trim().toLowerCase() : '';
  const isDay = current.is_day === 1 || current.is_day === true
    || ['1', '١', 'true', 'yes', 'on', 'نعم', 'أيوه', 'ايوه'].includes(isDayKey);
  const daily = root?.daily;
  const maxArr = Array.isArray(daily?.temperature_2m_max) ? daily.temperature_2m_max : [];
  const minArr = Array.isArray(daily?.temperature_2m_min) ? daily.temperature_2m_min : [];
  // F3: an inverted range (max < min) is corrupt data, not a range
  // to render — drop both ends instead of showing «15° / 25°».
  let todayMax = numIn(maxArr[0], -60, 60);
  let todayMin = numIn(minArr[0], -60, 60);
  if (todayMax !== null && todayMin !== null && todayMax < todayMin) {
    todayMax = null;
    todayMin = null;
  }
  return {
    // R23 R26: padded cityId stored verbatim never matched the cache key.
    cityId: typeof cityId === 'string' ? cityId.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase() : cityId,
    temperature,
    apparentTemperature: apparent,
    humidity,
    windKmh: wind,
    weatherCode: Math.round(code),
    isDay,
    kind: weatherKind(Math.round(code), isDay),
    todayMax,
    todayMin,
    fetchedAt: Number.isFinite(fetchedAt) && fetchedAt > 0 ? fetchedAt : Date.now(),
  };
}

// Team 2 (2026-12-21): the per-city weather cache moved to Dexie
// (IndexedDB). localStorage is essentially full; this cache is
// rewritten every refresh and read on every card mount. The sync
// read API is unchanged for callers (PrayerHomeCard, Boody): it
// serves the in-memory copy, seeded synchronously from any legacy
// localStorage copy on first read, while Dexie hydration/migration
// runs behind it. The legacy copy is removed only after a verified
// Dexie read-back (migrateLocalStorageJsonToDexie).
const memoryWeather = new Map<string, WeatherNow>();
const weatherHydration = new Map<string, Promise<WeatherNow | null>>();
// A fetch that lands while hydration is in flight is newer than
// whatever hydration reads; the generation guard stops hydration
// from overwriting it with the older cached value.
const weatherGeneration = new Map<string, number>();

// R23 R27: parseWeather canonicalises the stored cityId (R26) but
// the cache readers keyed/compared the raw id — a padded/cased
// city missed its own cache, and a cached entry carrying a padded
// cityId or string fetchedAt was rejected outright.
const cleanWeatherCityId = (cityId: unknown): string =>
  typeof cityId === 'string' ? cityId.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase().replace(/_/g, '-') : '';

function validateCachedWeather(parsed: Partial<WeatherNow> | null, cityId: string): WeatherNow | null {
  const cleanCity = cleanWeatherCityId(cityId);
  const rawFetchedAt: unknown = parsed?.fetchedAt;
  // R23 R40 (R39 partial): Arabic/fullwidth-digit fetchedAt ('١٧٩…')
  // read NaN and the whole cached reading was rejected; the num()
  // pre-convert below likewise destroyed Arabic-digit fields that
  // parseWeather's numIn already reads — pass raw values through.
  const fetchedAt = typeof rawFetchedAt === 'string' && rawFetchedAt.trim()
    ? Number(rawFetchedAt.normalize('NFKC').trim()
        .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10)))
    : rawFetchedAt;
  if (!parsed || cleanWeatherCityId(parsed.cityId) !== cleanCity
    || typeof fetchedAt !== 'number') return null;
  parsed = { ...parsed, fetchedAt };
  // Review23: a future fetchedAt (clock skew / corrupt cache) never
  // went stale and kept driving the scene/label indefinitely.
  if (!Number.isFinite(parsed.fetchedAt) || parsed.fetchedAt <= 0
    || parsed.fetchedAt > Date.now() + 5 * 60 * 1000) return null;
  return parseWeather({
    current: {
      temperature_2m: parsed.temperature,
      apparent_temperature: parsed.apparentTemperature,
      relative_humidity_2m: parsed.humidity,
      wind_speed_10m: parsed.windKmh,
      weather_code: parsed.weatherCode,
      // R23 R27: 'false' is truthy — pre-converting here read a
      // cached night as day; parseWeather already parses the raw
      // string/boolean forms.
      is_day: parsed.isDay,
    },
    daily: {
      temperature_2m_max: [parsed.todayMax],
      temperature_2m_min: [parsed.todayMin],
    },
  }, cleanCity, parsed.fetchedAt);
}

function readLegacyWeather(cityId: string): WeatherNow | null {
  try {
    const raw = safeLocalStorageRead(CACHE_PREFIX + cityId);
    if (!raw) return null;
    return validateCachedWeather(JSON.parse(raw) as Partial<WeatherNow>, cityId);
  } catch {
    return null;
  }
}

/** Hydrate one city from Dexie (migrating the legacy copy). Exported
 * so the card can await it once instead of showing no weather until
 * the next fetch when only the Dexie copy exists. */
export function hydrateCachedWeather(cityId: string): Promise<WeatherNow | null> {
  cityId = cleanWeatherCityId(cityId);
  const pending = weatherHydration.get(cityId);
  if (pending) return pending;
  const generationAtStart = weatherGeneration.get(cityId) || 0;
  const run = (async (): Promise<WeatherNow | null> => {
    const { value } = await migrateLocalStorageJsonToDexie(CACHE_PREFIX + cityId);
    const fromDexie = validateCachedWeather(value as Partial<WeatherNow> | null, cityId);
    if (fromDexie && (weatherGeneration.get(cityId) || 0) === generationAtStart) {
      const current = memoryWeather.get(cityId);
      if (!current || fromDexie.fetchedAt >= current.fetchedAt) {
        memoryWeather.set(cityId, fromDexie);
      }
    }
    return memoryWeather.get(cityId) ?? null;
  })().catch(() => memoryWeather.get(cityId) ?? null);
  weatherHydration.set(cityId, run);
  return run;
}

export function readCachedWeather(cityId: string): WeatherNow | null {
  cityId = cleanWeatherCityId(cityId);
  const memory = memoryWeather.get(cityId);
  if (memory) return memory;
  const legacy = readLegacyWeather(cityId);
  if (legacy) memoryWeather.set(cityId, legacy);
  void hydrateCachedWeather(cityId);
  return legacy;
}

function cacheWeather(weather: WeatherNow): void {
  memoryWeather.set(weather.cityId, weather);
  weatherGeneration.set(weather.cityId, (weatherGeneration.get(weather.cityId) || 0) + 1);
  const key = CACHE_PREFIX + weather.cityId;
  void (async () => {
    // Wait for any in-flight hydration/migration so this newer value
    // is not overwritten by the migration of the older legacy copy.
    await weatherHydration.get(weather.cityId)?.catch(() => null);
    if (await dexieCachePutVerified(key, weather)) {
      safeLocalStorageRemove(key);
    } else {
      // IndexedDB unavailable: guarded localStorage fallback (a full
      // store just keeps the in-memory copy for this session).
      safeLocalStorageWrite(key, JSON.stringify(weather));
    }
  })().catch(() => { /* cache only */ });
}

export async function fetchWeather(
  city: EgyptianCity,
  fetchImpl: typeof fetch = fetch,
): Promise<WeatherNow> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), 8000)
    : null;
  try {
    const response = await fetchImpl(buildWeatherUrl(city), {
      signal: controller?.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`weather ${response.status}`);
    // Review23 R23: buildWeatherUrl falls back to Cairo for a junk
    // city, but reading city.id here threw for the same input.
    const parsed = parseWeather(
      await response.json(),
      typeof city?.id === 'string' && city.id ? city.id : DEFAULT_CITY.id,
    );
    if (!parsed) throw new Error('weather payload');
    cacheWeather(parsed);
    return parsed;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Real scenario 2026-12-22: a reading fetched 23:50 is still
 * "fresh" at 00:10, but its todayMax/todayMin are YESTERDAY's
 * range (forecast_days=1 in Cairo time) — the card showed them as
 * today's. The range is only today's on the Cairo day it was
 * fetched; temperature/condition stay usable across midnight.
 */
export const weatherRangeIsToday = (
  weather: WeatherNow | null, now: Date = new Date(),
): boolean => !!weather
  && Number.isFinite(weather.fetchedAt)
  && cairoDateStr(new Date(weather.fetchedAt)) === cairoDateStr(now);

export const weatherIsStale = (
  weather: WeatherNow | null, now: number = Date.now(),
): boolean => !weather
  // R23 R15: NaN fetchedAt/clock compared false both ways — the
  // reading never went stale and never refreshed.
  || !Number.isFinite(weather.fetchedAt)
  || !Number.isFinite(now)
  // F3: a future fetchedAt (clock skew) never went stale.
  || weather.fetchedAt > now + 5 * 60 * 1000
  || now - weather.fetchedAt >= WEATHER_REFRESH_MS;
