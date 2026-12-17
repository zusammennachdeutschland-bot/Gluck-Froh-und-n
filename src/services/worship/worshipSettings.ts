/**
 * Worship settings (worship core, 2026-12-17): device-local only.
 *
 * One tiny localStorage key (storage is nearly full on Abdo's phone,
 * so the whole settings object is ~200 bytes of JSON). Never synced,
 * never sent anywhere. If a write fails (quota), the in-memory copy
 * still applies for the session.
 */
import { AsrMethod, DEFAULT_CITY_ID, getCityById } from './prayerTimes';

export const WORSHIP_SETTINGS_STORAGE_KEY = 'dl_worship_settings_v1';

export interface WorshipSettings {
  cityId: string;
  asrMethod: AsrMethod;
  /** Adhan notification at each of the five prayers. */
  adhanEnabled: boolean;
  /** "Prayer in X minutes" reminder before each adhan. */
  beforePrayerEnabled: boolean;
  beforePrayerMinutes: number;
  /** Periodic azkar/dua reminders. */
  azkarEnabled: boolean;
  /** 5–30 minutes between azkar reminders. */
  azkarIntervalMinutes: number;
  /** Cairo hour azkar window opens (0–23). */
  azkarStartHour: number;
  /** Cairo hour azkar window closes, exclusive (0–23; wraps past
   * midnight when <= start; equal to start = all day). */
  azkarEndHour: number;
  /** Quiet mode: epoch ms until which periodic azkar is suppressed.
   * Adhan/before/sahoor are never suppressed. 0 = off. */
  quietUntil: number;
  /** Sahoor alarm, Ramadan only. */
  sahoorEnabled: boolean;
  /** 15–120 minutes before Fajr. */
  sahoorMinutesBeforeFajr: number;
  /** Full adhan audio + screen (native APK only, idea 5). */
  fullAdhanEnabled: boolean;
}

export const DEFAULT_WORSHIP_SETTINGS: WorshipSettings = {
  cityId: DEFAULT_CITY_ID,
  asrMethod: 'shafi',
  adhanEnabled: true,
  beforePrayerEnabled: true,
  beforePrayerMinutes: 10,
  azkarEnabled: false,
  azkarIntervalMinutes: 15,
  azkarStartHour: 6,
  azkarEndHour: 22,
  quietUntil: 0,
  sahoorEnabled: true,
  sahoorMinutesBeforeFajr: 45,
  fullAdhanEnabled: true,
};

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

const boolOr = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

/** Merge unknown/partial data onto defaults, clamping every range. */
export function normalizeWorshipSettings(
  raw: Partial<WorshipSettings> | null | undefined,
): WorshipSettings {
  const d = DEFAULT_WORSHIP_SETTINGS;
  const r = raw || {};
  return {
    cityId: getCityById(typeof r.cityId === 'string' ? r.cityId : d.cityId).id,
    asrMethod: r.asrMethod === 'hanafi' ? 'hanafi' : 'shafi',
    adhanEnabled: boolOr(r.adhanEnabled, d.adhanEnabled),
    beforePrayerEnabled: boolOr(r.beforePrayerEnabled, d.beforePrayerEnabled),
    beforePrayerMinutes: clampInt(r.beforePrayerMinutes, 1, 60, d.beforePrayerMinutes),
    azkarEnabled: boolOr(r.azkarEnabled, d.azkarEnabled),
    azkarIntervalMinutes: clampInt(r.azkarIntervalMinutes, 5, 30, d.azkarIntervalMinutes),
    azkarStartHour: clampInt(r.azkarStartHour, 0, 23, d.azkarStartHour),
    azkarEndHour: clampInt(r.azkarEndHour, 0, 23, d.azkarEndHour),
    quietUntil: typeof r.quietUntil === 'number' && Number.isFinite(r.quietUntil) && r.quietUntil > 0
      ? r.quietUntil : 0,
    sahoorEnabled: boolOr(r.sahoorEnabled, d.sahoorEnabled),
    sahoorMinutesBeforeFajr: clampInt(r.sahoorMinutesBeforeFajr, 15, 120, d.sahoorMinutesBeforeFajr),
    fullAdhanEnabled: typeof r.fullAdhanEnabled === 'boolean' ? r.fullAdhanEnabled : d.fullAdhanEnabled,
  };
}

type Listener = (settings: WorshipSettings) => void;
const listeners = new Set<Listener>();
let cache: WorshipSettings | null = null;
let storageListenerInstalled = false;

function readStored(): WorshipSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_WORSHIP_SETTINGS };
    const raw = localStorage.getItem(WORSHIP_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WORSHIP_SETTINGS };
    return normalizeWorshipSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_WORSHIP_SETTINGS };
  }
}

function notify(): void {
  if (!cache) return;
  for (const listener of Array.from(listeners)) {
    try { listener(cache); } catch { /* one bad listener must not break the rest */ }
  }
}

function installStorageListener(): void {
  if (storageListenerInstalled || typeof window === 'undefined') return;
  storageListenerInstalled = true;
  try {
    window.addEventListener('storage', (event) => {
      if (event.key !== WORSHIP_SETTINGS_STORAGE_KEY) return;
      cache = readStored();
      notify();
    });
  } catch { /* non-browser runtime */ }
}

export function getWorshipSettings(): WorshipSettings {
  if (!cache) {
    cache = readStored();
    installStorageListener();
  }
  return cache;
}

/**
 * Apply a patch, persist (best-effort), notify subscribers.
 * Returns the full normalized settings. Callers that change anything
 * schedule-related should then call rescheduleWorshipNotifications().
 */
export function updateWorshipSettings(patch: Partial<WorshipSettings>): WorshipSettings {
  const next = normalizeWorshipSettings({ ...getWorshipSettings(), ...patch });
  cache = next;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WORSHIP_SETTINGS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch { /* quota full: in-memory copy still applies this session */ }
  notify();
  return next;
}

/** Subscribe to changes; returns an unsubscribe function. */
export function subscribeWorshipSettings(listener: Listener): () => void {
  listeners.add(listener);
  installStorageListener();
  return () => { listeners.delete(listener); };
}

/** Quiet mode active at `now`? Suppresses periodic azkar only. */
export function isQuietNow(
  settings: WorshipSettings = getWorshipSettings(),
  now: Date = new Date(),
): boolean {
  return settings.quietUntil > now.getTime();
}

/** Turn quiet mode on for `minutes` from now (e.g. during a lesson). */
export function setQuietForMinutes(minutes: number, now: Date = new Date()): WorshipSettings {
  const safe = Math.max(1, Math.round(minutes) || 1);
  return updateWorshipSettings({ quietUntil: now.getTime() + safe * 60000 });
}

export function clearQuiet(): WorshipSettings {
  return updateWorshipSettings({ quietUntil: 0 });
}
