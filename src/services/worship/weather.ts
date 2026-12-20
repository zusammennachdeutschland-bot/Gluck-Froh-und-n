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
import type { EgyptianCity } from './prayerTimes';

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
  if (code === 0 || code === 1) return isDay ? 'clear-day' : 'clear-night';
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
  const params = new URLSearchParams({
    latitude: String(city.latitude),
    longitude: String(city.longitude),
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day',
    daily: 'temperature_2m_max,temperature_2m_min',
    timezone: 'Africa/Cairo',
    forecast_days: '1',
    wind_speed_unit: 'kmh',
  });
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

const numIn = (value: unknown, min: number, max: number): number | null => {
  const n = typeof value === 'number' ? value : Number(value);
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
  const isDay = current.is_day === 1 || current.is_day === true;
  const daily = root?.daily;
  const maxArr = Array.isArray(daily?.temperature_2m_max) ? daily.temperature_2m_max : [];
  const minArr = Array.isArray(daily?.temperature_2m_min) ? daily.temperature_2m_min : [];
  return {
    cityId,
    temperature,
    apparentTemperature: apparent,
    humidity,
    windKmh: wind,
    weatherCode: Math.round(code),
    isDay,
    kind: weatherKind(Math.round(code), isDay),
    todayMax: numIn(maxArr[0], -60, 60),
    todayMin: numIn(minArr[0], -60, 60),
    fetchedAt,
  };
}

export function readCachedWeather(cityId: string): WeatherNow | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(CACHE_PREFIX + cityId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WeatherNow>;
    if (parsed.cityId !== cityId || typeof parsed.fetchedAt !== 'number') return null;
    // Re-validate through the same ranges via a synthetic payload.
    return parseWeather({
      current: {
        temperature_2m: parsed.temperature,
        apparent_temperature: parsed.apparentTemperature,
        relative_humidity_2m: parsed.humidity,
        wind_speed_10m: parsed.windKmh,
        weather_code: parsed.weatherCode,
        is_day: parsed.isDay ? 1 : 0,
      },
      daily: {
        temperature_2m_max: [parsed.todayMax],
        temperature_2m_min: [parsed.todayMin],
      },
    }, cityId, parsed.fetchedAt);
  } catch {
    return null;
  }
}

function cacheWeather(weather: WeatherNow): void {
  try {
    localStorage?.setItem(CACHE_PREFIX + weather.cityId, JSON.stringify(weather));
  } catch { /* quota full: card still shows the live value */ }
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
    const parsed = parseWeather(await response.json(), city.id);
    if (!parsed) throw new Error('weather payload');
    cacheWeather(parsed);
    return parsed;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const weatherIsStale = (
  weather: WeatherNow | null, now: number = Date.now(),
): boolean => !weather || now - weather.fetchedAt >= WEATHER_REFRESH_MS;
