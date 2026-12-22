/**
 * Worship settings (worship core, 2026-12-17): device-local only.
 *
 * One tiny localStorage key (storage is nearly full on Abdo's phone,
 * so the whole settings object is ~200 bytes of JSON). Never synced,
 * never sent anywhere. If a write fails (quota), the in-memory copy
 * still applies for the session.
 */
import { AsrMethod, DEFAULT_CITY_ID, EGYPTIAN_CITIES, getCityById } from './prayerTimes';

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
  /** Animated weather glyph on the worship card. */
  weatherAnimationEnabled: boolean;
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
  weatherAnimationEnabled: true,
};

// R23 R28: Arabic-Indic digit numbers ('١٥') read as NaN everywhere.
const settingNumber = (value: unknown): number =>
  typeof value === 'number' ? value
  : typeof value === 'string' && value.trim() !== ''
    ? Number(value.normalize('NFKC').trim() // R39: fullwidth '１５' NaN
        .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
        .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0)))
    : NaN;

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  // R23 R7: Number(null)/Number('') === 0 — a null stored hour became
  // 0 (azkar window 0-0 = all day) instead of the default.
  const n = settingNumber(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

const boolOr = (value: unknown, fallback: boolean): boolean => {
  // R23 R26: a synced/hand-edited 'false' toggle fell back to the
  // default — adhan the teacher turned OFF came back ON.
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const k = value.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase(); // R39 fullwidth toggle
    // R23 R28: an 'off'/'no' toggle fell back to the default — the
    // adhan the teacher turned OFF came back ON.
    if (['true', '1', '١', 'yes', 'on'].includes(k)) return true;
    if (['false', '0', '٠', 'no', 'off'].includes(k)) return false;
    // R23 R32: Arabic toggles ('لا'/'نعم') fell back to the default —
    // the adhan the teacher turned OFF came back ON, like 'off' in R28.
    if (['نعم', 'ايوه', 'أيوه', 'مفتوح', 'مفعّل', 'مفعل'].includes(k)) return true;
    if (['لا', 'لأ', 'مغلق', 'مقفول', 'معطّل', 'معطل'].includes(k)) return false;
  }
  if (value === 1) return true;
  if (value === 0) return false;
  return fallback;
};

// CrossC P3-7a: minute settings snap to the UI option lists — a
// legacy/hand-edited off-list value rendered a blank controlled
// <select> while scheduling silently used the stored number.
export const BEFORE_PRAYER_MINUTE_OPTIONS = [5, 10, 15, 20, 30] as const;
export const AZKAR_INTERVAL_OPTIONS = [5, 10, 15, 20, 30] as const;
export const SAHOOR_MINUTE_OPTIONS = [15, 30, 45, 60, 90, 120] as const;
const snapToOptions = (
  value: unknown, options: readonly number[], fallback: number,
): number => {
  const n = settingNumber(value);
  if (!Number.isFinite(n)) return fallback;
  return options.reduce((best, o) =>
    (Math.abs(o - n) < Math.abs(best - n) ? o : best), options[0]);
};

/** Merge unknown/partial data onto defaults, clamping every range. */
export function normalizeWorshipSettings(
  raw: Partial<WorshipSettings> | null | undefined,
): WorshipSettings {
  const d = DEFAULT_WORSHIP_SETTINGS;
  const r = raw || {};
  return {
    cityId: getCityById(typeof r.cityId === 'string' ? r.cityId : d.cityId).id,
    // R23 R26: padded/cased ' Hanafi ' silently became Shafi Asr.
    // R23 R31: 'حنفي' silently became Shafi Asr too.
    asrMethod: typeof r.asrMethod === 'string'
      && ['hanafi', 'hanafy', 'حنفي', 'الحنفي', 'حنفية', 'الحنفية'].includes(
        // R39: fullwidth/tatweel asrMethod silently became Shafi.
        r.asrMethod.normalize('NFKC').replace(/[\u0640\u064b-\u065f]/g, '')
          .trim().toLowerCase().replace(/['’]/g, ''))
      ? 'hanafi' : 'shafi',
    adhanEnabled: boolOr(r.adhanEnabled, d.adhanEnabled),
    beforePrayerEnabled: boolOr(r.beforePrayerEnabled, d.beforePrayerEnabled),
    beforePrayerMinutes: snapToOptions(r.beforePrayerMinutes, BEFORE_PRAYER_MINUTE_OPTIONS, d.beforePrayerMinutes),
    azkarEnabled: boolOr(r.azkarEnabled, d.azkarEnabled),
    azkarIntervalMinutes: snapToOptions(r.azkarIntervalMinutes, AZKAR_INTERVAL_OPTIONS, d.azkarIntervalMinutes),
    azkarStartHour: clampInt(r.azkarStartHour, 0, 23, d.azkarStartHour),
    azkarEndHour: clampInt(r.azkarEndHour, 0, 23, d.azkarEndHour),
    // Team36: a far-future quietUntil (hand-edit/corrupt) suppressed
    // periodic azkar for years with no visible cause. Cap at 7 days.
    // R23 R26: numeric-string quietUntil from sync was dropped.
    quietUntil: (() => {
      const rawQ: unknown = r.quietUntil;
      // R23 R28: an ISO quietUntil was dropped, so azkar fired
      // during the lesson quiet mode was meant to cover.
      let q = settingNumber(rawQ);
      if (!Number.isFinite(q) && typeof rawQ === 'string' && rawQ.trim()) {
        q = Date.parse(rawQ.trim());
      }
      return Number.isFinite(q) && q > 0
        ? Math.min(q, Date.now() + 7 * 24 * 60 * 60000) : 0;
    })(),
    sahoorEnabled: boolOr(r.sahoorEnabled, d.sahoorEnabled),
    sahoorMinutesBeforeFajr: snapToOptions(r.sahoorMinutesBeforeFajr, SAHOOR_MINUTE_OPTIONS, d.sahoorMinutesBeforeFajr),
    fullAdhanEnabled: boolOr(r.fullAdhanEnabled, d.fullAdhanEnabled),
    weatherAnimationEnabled: boolOr(r.weatherAnimationEnabled, d.weatherAnimationEnabled),
  };
}

type Listener = (settings: WorshipSettings) => void;
const listeners = new Set<Listener>();
let cache: WorshipSettings | null = null;
/** Army27/28 persist boolean: last write actually landed? Callers
 * used to show toggles ON while quota silently ate the save. */
let lastPersistOk = true;
export function worshipSettingsStorageHealthy(): boolean { return lastPersistOk; }
let storageListenerInstalled = false;

function readStored(): WorshipSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_WORSHIP_SETTINGS };
    const raw = localStorage.getItem(WORSHIP_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WORSHIP_SETTINGS };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      // CrossC P3-7c: corrupt stored settings silently became
      // defaults with healthy=true — a reset looked intentional.
      lastPersistOk = false;
      return { ...DEFAULT_WORSHIP_SETTINGS };
    }
    return normalizeWorshipSettings(parsed as Partial<WorshipSettings>);
  } catch {
    lastPersistOk = false;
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
      // CrossC P3-7b: another tab's landed write proves storage
      // works again — the banner must not outlive it. (A corrupt
      // value read above re-flags unhealthy.)
      if (event.newValue !== null && lastPersistOk !== false) {
        lastPersistOk = true;
      } else if (event.newValue !== null) {
        try {
          const parsed: unknown = JSON.parse(event.newValue);
          if (parsed && typeof parsed === 'object') lastPersistOk = true;
        } catch { /* corrupt: stay unhealthy */ }
      }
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
  // Review23: a patch carrying undefined/invalid values (e.g. Boody's
  // optional action fields) must keep the CURRENT setting — normalize
  // merges onto defaults, so {cityId: undefined} silently reset the
  // city to Cairo and {adhanEnabled: undefined} re-enabled the adhan.
  const current = getWorshipSettings();
  const clean: Partial<WorshipSettings> = {};
  for (const [key, value] of Object.entries(patch || {})) {
    if (value === undefined) continue;
    // R23 R26: padded/cased city/asr and 'false'-string toggles in a
    // patch were skipped, so the change silently never landed.
    let v: unknown = value;
    if (key === 'cityId') {
      // R23 R31: an Arabic city name in a patch was skipped, so the
      // change silently never landed. Junk still keeps current:
      // getCityById falls back to Cairo, so only accept Cairo when
      // the input actually names it.
      if (typeof v !== 'string' || !v.trim()) continue;
      // R23 R32: v is unknown — narrowing died inside the .some arrow
      // (tsc TS2339 line 243). Bind the trimmed key once.
      const cityKey = v.trim().toLowerCase();
      const city = getCityById(v);
      const namesCairo = ['cairo', 'القاهرة', 'قاهرة'].includes(cityKey);
      if (city.id === DEFAULT_CITY_ID && !namesCairo
        && !EGYPTIAN_CITIES.some((c) => c.id === cityKey)) continue;
      v = city.id;
    }
    if (key === 'asrMethod') {
      const k = typeof v === 'string'
        ? v.trim().toLowerCase().replace(/['’]/g, '') : '';
      if (['hanafi', 'hanafy', 'حنفي', 'الحنفي', 'حنفية', 'الحنفية'].includes(k)) v = 'hanafi';
      else if (['shafi', 'shafii', 'شافعي', 'الشافعي', 'شافعية', 'الشافعية'].includes(k)) v = 'shafi';
      else continue;
    }
    const currentValue = current[key as keyof WorshipSettings];
    if (typeof currentValue === 'boolean') {
      const b = boolOr(v, currentValue);
      if (typeof v !== 'boolean' && b === currentValue
        && !(typeof v === 'string' && ['true','false','1','0','١','٠','yes','no','on','off','نعم','ايوه','أيوه','مفتوح','مفعّل','مفعل','لا','لأ','مغلق','مقفول','معطّل','معطل'].includes(v.normalize('NFKC').trim().toLowerCase()))
        && v !== 1 && v !== 0) continue;
      v = b;
    }
    if (typeof currentValue === 'number') {
      let n = settingNumber(v);
      if (!Number.isFinite(n) && key === 'quietUntil' &&
          typeof v === 'string' && v.trim()) n = Date.parse(v.trim());
      if (!Number.isFinite(n)) continue;
      v = n;
    }
    (clean as Record<string, unknown>)[key] = v;
  }
  const next = normalizeWorshipSettings({ ...current, ...clean });
  cache = next;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WORSHIP_SETTINGS_STORAGE_KEY, JSON.stringify(next));
      lastPersistOk = true;
    } else {
      lastPersistOk = false;
    }
  } catch {
    /* quota full: in-memory copy still applies this session */
    lastPersistOk = false;
  }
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
  // R23 R15: null settings crashed; an invalid clock read as
  // not-quiet (azkar during the lesson); Infinity quieted forever.
  const quietUntil = settingNumber((settings as any)?.quietUntil);
  if (!settings || !Number.isFinite(quietUntil)) return false;
  const nowMs = now instanceof Date && Number.isFinite(now.getTime())
    ? now.getTime() : Date.now();
  return quietUntil > nowMs;
}

/** Turn quiet mode on for `minutes` from now (e.g. during a lesson). */
export function setQuietForMinutes(minutes: number, now: Date = new Date()): WorshipSettings {
  // Team36: Infinity/huge minutes became quietUntil 0 (normalize
  // rejected it) or years of silence. Clamp to a day, like Boody.
  const base = now instanceof Date && Number.isFinite(now.getTime())
    ? now.getTime() : Date.now();
  const mins = settingNumber(minutes);
  const safe = Number.isFinite(mins)
    ? Math.min(1440, Math.max(1, Math.round(mins))) : 60;
  return updateWorshipSettings({ quietUntil: base + safe * 60000 });
}

export function clearQuiet(): WorshipSettings {
  return updateWorshipSettings({ quietUntil: 0 });
}
