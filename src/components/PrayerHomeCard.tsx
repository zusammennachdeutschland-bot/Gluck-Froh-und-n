import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { useApp } from '../context/AppContext';
import {
  cairoDateStr, computePrayerTimes, getCityById, getNextPrayer,
  getHijriDate, getPrayerTimesForDate,
  formatCountdown, formatCountdownMinutes, formatPrayerTimeAr,
} from '../services/worship/prayerTimes';
import { getWorshipSettings, subscribeWorshipSettings } from '../services/worship/worshipSettings';
import { pushPrayerWidgetData } from '../services/worship/adhanNative';
import { buildPrayerWidgetData } from '../services/worship/worshipSync';
import { requestWorshipSection } from '../services/worship/worshipNav';
import {
  WEATHER_LABELS, WEATHER_REFRESH_MS, fetchWeather, hydrateCachedWeather, readCachedWeather,
  weatherIsStale, weatherRangeIsToday, OPEN_METEO_ATTRIBUTION, type WeatherKind, type WeatherNow,
} from '../services/worship/weather';
import {
  RACE_PRAYER_INDEX, canMarkRacePrayer, cairoDateKey, loadRaceName, loadRaceStore,
  pushRaceBoardMerged, raceStorageHealthy, retryPersistRaceStore, saveRaceStore,
  toggleRacePrayer,
} from '../services/worship/raceTracker';

/**
 * Decorative mihrab arch (chosen design 6) rising from the bottom-right
 * corner: two nested arches, an eight-pointed star inside, and a small
 * circle above it. Pure inline SVG, stroke = currentColor, so it inherits
 * white over the weather sky (v2 scene), faint gold-white identity touch.
 * Review20 visual: at 150px/opacity .22 the arch lines struck through
 * the prayer title/countdown and the expanded rows. Now 104px, pushed
 * further past the corner, opacity .12, and faded out toward the top
 * (mask) so it stays a corner ornament under the text, never over it.
 * pointer-events-none so tap/long-press are untouched.
 */
const PrayerCardPattern: React.FC = () => (
  <svg
    aria-hidden="true"
    focusable="false"
    viewBox="0 0 144 144"
    className="pointer-events-none absolute -bottom-[34px] -right-[30px] h-[104px] w-[104px] opacity-[0.12] [mask-image:linear-gradient(to_top,black_45%,transparent_92%)]"
  >
    <g fill="none" stroke="currentColor" strokeWidth="1.25">
      <path d="M22 144 V74 Q22 30 72 14 Q122 30 122 74 V144" />
      <path d="M36 144 V78 Q36 42 72 29 Q108 42 108 78 V144" />
      <g transform="translate(72 86)">
        <rect x="-17" y="-17" width="34" height="34" />
        <rect x="-17" y="-17" width="34" height="34" transform="rotate(45)" />
        <circle r="3" />
      </g>
      <circle cx="72" cy="52" r="3" />
    </g>
  </svg>
);


/**
 * Weather-sky scene (v2 design approved 2026-12-19 from Abdo's
 * examples): the card is a sky that changes with condition + time of
 * day in shades of the theme colour (variant 1, chosen 2026-12-19)
 * instead of fixed blue — warm sunset gradient for a clear
 * afternoon, theme-shade day, muted cloud/rain, dark night with
 * crescent + stars, pale snow. Layered drifting clouds sit at the
 * bottom (the dates read dark on them), rain/snow/stars animate, and
 * the mihrab arch stays as a faint identity touch. Pure inline
 * SVG/CSS (.wx-scene-* in index.css), frozen by the weather-animation
 * setting and prefers-reduced-motion. Decorative only.
 */
type WeatherSceneKind = 'sunny' | 'day' | 'cloudy' | 'rain' | 'night' | 'snow';

// A cached reading older than this no longer drives the scene: the
// condition itself may have changed, so fall back to a plain Cairo
// day/night sky until the refresh lands (temperature/label still show
// with their 'last updated' time in the expanded list).
export const WEATHER_SCENE_MAX_AGE_MS = 60 * 60 * 1000;

export const weatherSceneFor = (
  weather: WeatherNow | null, now: Date, cityId?: string,
): { scene: WeatherSceneKind; kind: WeatherKind | null } => {
  // Day/night comes from the CURRENT Cairo clock, never from the cached
  // reading's isDay/kind — a clear-day cache from the afternoon must not
  // keep a sunny sky (or a clear-night cache a night sky) hours later.
  // Real scenario 2026-12-22: a fixed 06:00–18:00 window called 17:30
  // in December "day" (Maghrib ≈16:59, already dark — no crescent on a
  // cloudy night) and 19:00 in June "night" (Maghrib ≈19:59, still
  // daylight). Use today's actual sunrise/Maghrib for the city.
  const today = computePrayerTimes(cairoDateStr(now), {
    cityId: cityId ?? weather?.cityId,
  });
  const isDayNow = now.getTime() >= today.times.sunrise.getTime()
    && now.getTime() < today.times.maghrib.getTime();
  if (!weather || now.getTime() - weather.fetchedAt > WEATHER_SCENE_MAX_AGE_MS) {
    return { scene: isDayNow ? 'day' : 'night', kind: null };
  }
  switch (weather.kind) {
    case 'clear-day':
    case 'clear-night': {
      // Warm 'sunny' sunset sky only in the last ~2.5h before the
      // real Maghrib: a fixed hour>=15 made 15:00 in June (Maghrib
      // ~19:59, sun still high) a sunset scene all afternoon.
      const sunsetGlow = isDayNow
        && today.times.maghrib.getTime() - now.getTime() <= 150 * 60000;
      return {
        scene: !isDayNow ? 'night' : sunsetGlow ? 'sunny' : 'day',
        kind: weather.kind,
      };
    }
    case 'partly-cloudy':
      return { scene: isDayNow ? 'day' : 'night', kind: weather.kind };
    case 'cloudy':
    case 'fog':
      // Night cloud cover still shows the night sky (crescent + stars
      // over the drifting clouds) — a flat dark 'cloudy' slab at 21:00
      // read as a solid block with no sky at all (device 2026-12-20).
      return { scene: isDayNow ? 'cloudy' : 'night', kind: weather.kind };
    case 'snow':
      return { scene: 'snow', kind: weather.kind };
    default:
      return { scene: 'rain', kind: weather.kind };
  }
};


const WeatherScene: React.FC<{
  scene: WeatherSceneKind;
  kind: WeatherKind | null;
  animated: boolean;
}> = ({ scene, kind, animated }) => (
  <div
    aria-hidden="true"
    data-weather-scene={scene}
    // z-0: own stacking context, so the sky scrim (z-index 1 inside,
    // over the clouds) can never paint over the card text after it.
    className={`pointer-events-none absolute inset-0 z-0 overflow-hidden ${animated ? '' : 'wx-static'}`}
  >
    <div className={`wx-scene-sky wx-scene-${scene}`} />
    {(scene === 'sunny' || scene === 'day') && (
      <div className={scene === 'sunny' ? 'wx-orb-sun' : 'wx-orb-day'} />
    )}
    {scene === 'night' && <div className="wx-orb-moon" />}
    {scene === 'night' && (
      <div className="absolute inset-0">
        {Array.from({ length: 22 }, (_, i) => (
          <span
            key={i}
            className="wx-scene-star"
            style={{
              left: `${(i * 47) % 96 + 2}%`,
              top: `${(i * 29) % 46}px`,
              animationDelay: `${(i % 9) * 0.3}s`,
            }}
          />
        ))}
      </div>
    )}
    {scene === 'rain' && (
      <div className="absolute inset-0">
        {Array.from({ length: kind === 'drizzle' ? 14 : 26 }, (_, i) => (
          <span
            key={i}
            className="wx-scene-rain"
            style={{
              left: `${(i * 47) % 96 + 2}%`,
              top: '-10px',
              animationDelay: `${(i % 9) * 0.14}s`,
            }}
          />
        ))}
        {(kind === 'thunderstorm' || kind === 'hail') && (
          <svg viewBox="0 0 48 48" className="wx-scene-bolt absolute left-[46%] top-1 h-9 w-9" aria-hidden="true">
            <path d="M26 4 13 27h8l-4 17L34 19h-9l5-15Z" fill="currentColor" />
          </svg>
        )}
      </div>
    )}
    {scene === 'snow' && (
      <div className="absolute inset-0">
        {Array.from({ length: 24 }, (_, i) => (
          <span
            key={i}
            className="wx-scene-snow"
            style={{
              left: `${(i * 47) % 96 + 2}%`,
              top: '-10px',
              animationDelay: `${(i % 9) * 0.5}s`,
            }}
          />
        ))}
      </div>
    )}
    {kind === 'fog' && (
      <div className="absolute inset-x-0 top-8 space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="wx-scene-fog" style={{ animationDelay: `${i * 0.7}s` }} />
        ))}
      </div>
    )}
    {/* Natural soft clouds: blurred puffs along the bottom bleeding
          past both edges — no hard ellipse shapes, nothing clipped
          (Abdo 2026-12-19: artificial + clipped left and right). */}
    <div className="wx-cloud-soft wx-cloud-layer-1" />
    <div className="wx-cloud-soft wx-cloud-soft-2 wx-cloud-layer-2" />
  </div>
);

/**
 * Home card: next prayer + countdown + Hijri/Gregorian dates + weather.
 * Tap expands the rest of today's prayer times inline (todo-card style);
 * long-press opens the worship page (tracker). In the expanded list each
 * of the 5 prayers is tappable: tap marks "prayed today", retap unmarks.
 * It writes the SAME raceTracker store the worship tracker checklist and
 * the race points/board use (toggleRacePrayer + save + fetch-merge board push, the
 * exact applyRace steps in WorshipView) — no duplicate state, so a mark
 * here is instantly the tracker/race state and vice versa. Sunrise and
 * tomorrow's Fajr rows stay static (not tracked prayers for today).
 */
/**
 * Perf 2026-12-22: the ONLY per-second ticker on the home card.
 * The whole card (weather scene, expanded list, race-store read,
 * getNextPrayer) used to re-render every second for this one text
 * node. This child ticks alone; the parent refreshes every 30s
 * (scene/day rollover) and immediately when the countdown target
 * passes (onRollover), so the prayer name never lags the countdown.
 */
const PrayerCountdownText: React.FC<{
  targetMs: number;
  inLabel: string;
  onRollover: () => void;
}> = ({ targetMs, inLabel, onRollover }) => {
  const [, setTick] = useState(0);
  const rolledForRef = useRef<number | null>(null);
  const onRolloverRef = useRef(onRollover);
  onRolloverRef.current = onRollover;
  useEffect(() => {
    // Device video 2026-12-23: countdown frozen 10s+ while native
    // scroll worked. The tick used to early-return while the page
    // reported itself hidden, and the visibility resume was gated
    // the same way — but Android WebView can keep reporting hidden
    // while visibly foreground (return from overlay/adhan/external
    // activity) without re-firing visibilitychange, freezing the
    // countdown indefinitely. Tick unconditionally: the browser
    // already throttles intervals in a truly hidden page, this
    // re-renders one text node, and the text is recomputed from
    // Date.now() so any stall self-corrects on the next tick.
    // Resume signals likewise tick ungated; Capacitor
    // appStateChange is the authoritative native foreground signal
    // when the WebView's own visibility state lies.
    // Hang hunt 2026-12-24 (resume): visibilitychange + pageshow +
    // focus + appStateChange all fire together on foreground, each
    // ticking a re-render in the same burst as every other resume
    // handler. Dedupe ticks <300 ms apart — still ungated (the
    // frozen-countdown fix above stands; the first signal ticks,
    // the 1 s interval catches any rollover a deduped tick skipped).
    let lastTickAt = 0;
    const tick = () => {
      const nowMs = Date.now();
      if (nowMs - lastTickAt < 300) return;
      lastTickAt = nowMs;
      if (nowMs >= targetMs && rolledForRef.current !== targetMs) {
        rolledForRef.current = targetMs;
        onRolloverRef.current();
      }
      setTick((v) => v + 1);
    };
    const id = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('pageshow', tick);
    window.addEventListener('focus', tick);
    let appListener: Promise<{ remove: () => Promise<void> }> | null = null;
    if (Capacitor.isNativePlatform()) {
      appListener = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) tick();
      });
    }
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('pageshow', tick);
      window.removeEventListener('focus', tick);
      if (appListener) void appListener.then((h) => h.remove()).catch(() => {});
    };
  }, [targetMs]);
  return <>{inLabel} {formatCountdown(Math.max(0, targetMs - Date.now()))}</>;
};

export const PrayerHomeCard: React.FC = () => {
  const { setActiveTab, _t } = useApp() as any;
  const [, setTick] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [settings, setSettings] = useState(getWorshipSettings);
  const [weather, setWeather] = useState<WeatherNow | null>(
    () => readCachedWeather(getWorshipSettings().cityId));
  const [weatherFailed, setWeatherFailed] = useState(false);
  // Army27 #7: banner is day-scoped + derived from live health, so
  // it cannot outlive its truth (storage recovery / Cairo midnight).
  // CrossC P3-1/P3-2 (logic only, layout untouched): seed from
  // live store health after a recovery re-persist, so a mark
  // quota ate in the tracker still warns here on expand.
  const [raceSaveFailedDay, setRaceSaveFailedDay] = useState(
    () => (retryPersistRaceStore() ? '' : cairoDateKey()));
  const pressTimer = useRef<number | null>(null);
  const longPressed = useRef(false);
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  // Hang hunt 2026-12-22: the weather scene is CSS-only (no canvas/
  // rAF), but its infinite animations include two full-width
  // blur(13/17px) cloud layers and a glowing orb — they kept the
  // compositor busy while the card was scrolled offscreen. Pause
  // via the existing wx-static freeze when not intersecting.
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [sceneInView, setSceneInView] = useState(true);
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => setSceneInView(entries.some((e) => e.isIntersecting)),
      { rootMargin: '80px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const clearPressTimer = () => {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };
  useEffect(() => clearPressTimer, []);

  const openWorshipPage = () => {
    requestWorshipSection('tracker');
    setActiveTab('worship');
  };

  useEffect(() => subscribeWorshipSettings(setSettings), []);
  // Weather (Open-Meteo, as in er4): fetch on mount/city change, then
  // every 15 min while visible; also on return-to-app, back-online and
  // pull-to-refresh. Cached value shows instantly and offline.
  useEffect(() => {
    const city = getCityById(settings.cityId);
    setWeather((prev) => (prev?.cityId === city.id ? prev : readCachedWeather(city.id)));
    let dead = false;
    let inFlight = false;
    const refresh = (force = false) => {
      if (dead || inFlight || document.hidden) return;
      if (!force && !weatherIsStale(readCachedWeather(city.id))) {
        setWeather(readCachedWeather(city.id));
        return;
      }
      inFlight = true;
      fetchWeather(city)
        .then((fresh) => { if (!dead) { setWeather(fresh); setWeatherFailed(false); } })
        .catch(() => { if (!dead) setWeatherFailed(true); })
        .finally(() => { inFlight = false; });
    };
    refresh();
    // Dexie-only cache (post-migration) hydrates async: show it as
    // soon as it lands instead of waiting for the next fetch tick.
    void hydrateCachedWeather(city.id).then((cached) => {
      // Review23: show even a stale Dexie copy when nothing fresher
      // is on screen (offline) — never overwrite a live fetch.
      if (!dead && cached) {
        // R3: fresher wins — an older legacy copy on screen used to
        // block a newer Dexie copy forever while offline.
        setWeather((prev) => (prev?.cityId === city.id
          && prev.fetchedAt >= cached.fetchedAt ? prev : cached));
      }
    }).catch(() => { /* live fetch still runs */ });
    const id = window.setInterval(() => refresh(), WEATHER_REFRESH_MS);
    const onVisible = () => { if (!document.hidden) refresh(); };
    const onOnline = () => refresh(true);
    const onPullRefresh = () => refresh(true);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    window.addEventListener('glueck-refresh-all', onPullRefresh);
    return () => {
      dead = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('glueck-refresh-all', onPullRefresh);
    };
  }, [settings.cityId]);
  // Recovery check on expand: freeing space + reopening clears
  // the warning only once the store actually re-persists.
  useEffect(() => {
    if (expanded && retryPersistRaceStore()) setRaceSaveFailedDay('');
  }, [expanded]);
  useEffect(() => {
    // Perf 2026-12-22: countdown seconds tick inside
    // PrayerCountdownText alone; the card itself only needs a 30s
    // refresh (scene/day/isPast rollover) plus the child's immediate
    // onRollover at the prayer moment. Ungated like the countdown
    // (2026-12-23 frozen-countdown video): a WebView stuck
    // reporting hidden while foreground must not leave the prayer
    // name/scene stale; a 30s re-render is cheap and the browser
    // throttles it further in a truly hidden page.
    // Same resume-burst dedupe as the countdown (2026-12-24): one
    // card re-render per foreground burst, not one per signal.
    let lastTickAt = 0;
    const tick = () => {
      const nowMs = Date.now();
      if (nowMs - lastTickAt < 300) return;
      lastTickAt = nowMs;
      setTick((v) => v + 1);
    };
    const id = window.setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('pageshow', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('pageshow', tick);
      window.removeEventListener('focus', tick);
    };
  }, []);

  const now = new Date();
  const opts = { cityId: settings.cityId, asrMethod: settings.asrMethod };
  const next = getNextPrayer(now, { ...opts, includeSunrise: false } as any);
  // Pass3 P3-6: today's list + Hijri (Intl) recomputed every second;
  // they only change with the day / settings.
  // Army27 Cairo-day keying (logic only, mobile01 owns layout):
  // device-local dayKey flipped the list/Hijri at the wrong midnight
  // on PC/travel; prayer times are Cairo civil days.
  const dayKey = cairoDateKey(now);
  const today = useMemo(
    () => getPrayerTimesForDate(new Date(), opts as any),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayKey, settings.cityId, settings.asrMethod],
  );
  const hijri = useMemo(
    () => getHijriDate(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayKey],
  );
  const gregorian = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(
        _t('ar-EG-u-nu-latn', 'en-GB', 'de-DE'),
        { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
      ).format(new Date());
    } catch {
      return dayKey;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey]);
  const city = getCityById(settings.cityId);
  const weatherLabel = weather
    ? _t(WEATHER_LABELS[weather.kind]?.ar || '', WEATHER_LABELS[weather.kind]?.en || '', WEATHER_LABELS[weather.kind]?.de || '')
    : '';
  const weatherText = weather
    ? `${Math.round(weather.temperature)}° ${weatherLabel} · ${_t(city.nameAr, city.nameEn, city.nameEn)}`
    : weatherFailed
      ? _t('الطقس غير متاح دلوقتي', 'Weather unavailable', 'Wetter nicht verfügbar')
      : _t('جاري تحديث الطقس…', 'Updating weather…', 'Wetter wird aktualisiert…');

  // Tracker day = Cairo day (raceTracker rule), same as dayKey above. Read the store fresh on every render
  // (the 1s countdown tick re-renders anyway; loadRaceStore serves its
  // in-memory cache unless storage changed behind it), so marks made in
  // the worship tracker show here without a remount and vice versa.
  const raceDayKey = cairoDateKey(now);
  const raceDay = loadRaceStore()[raceDayKey];
  // Centre info tried 2026-12-19 and rejected by Abdo the same day —
  // the middle stays empty; prayedCount only feeds the aria-label.
  const prayedCount = (Array.isArray(raceDay?.p) ? raceDay.p : []).slice(0, 5).filter((v) => v > 0).length;

  const togglePrayed = (prayerName: string) => {
    // Patch from the freshest store, never a render-stale copy, so rapid
    // taps on different rows cannot eat each other.
    // Review21: future prayer is not markable (unmarking a legacy
    // future mark still works). Checked against the freshest store.
    // Team36: ONE now/dayKey for check + toggle, and pass the guard
    // into toggleRacePrayer — separate cairoDateKey() calls across
    // Cairo midnight marked the NEW day's not-yet-due Fajr.
    const now = new Date();
    const dayKey = cairoDateKey(now);
    const raceIndex = RACE_PRAYER_INDEX[prayerName];
    if (raceIndex !== undefined
      && !(loadRaceStore()[dayKey]?.p[raceIndex] > 0)
      && !canMarkRacePrayer(dayKey, raceIndex, now, opts)) {
      return;
    }
    const nextStore = toggleRacePrayer(
      loadRaceStore(), dayKey, prayerName, { now, options: opts });
    if (!nextStore) return; // sunrise: not a tracked prayer
    // Same steps as WorshipView.applyRace: persist (surface quota
    // failure instead of faking "saved"), then push the race board.
    setRaceSaveFailedDay(
      (!saveRaceStore(nextStore) || !raceStorageHealthy()) ? dayKey : '');
    const name = loadRaceName();
    // Fix165 K (team16 P2): fetch-merge before pushing — a stale
    // PC/fresh-phone card tap used to overwrite the other device's
    // 8-day board scores. Merged superset is adopted into the same
    // tracker/race store (no duplicate state).
    if (name) {
      void pushRaceBoardMerged(() => loadRaceStore(), name, {
        onMerged: (merged) => {
          setRaceSaveFailedDay(
            (!saveRaceStore(merged) || !raceStorageHealthy())
              ? cairoDateKey() : '');
          setTick((v) => v + 1);
        },
      }).catch(() => false);
    }
    setTick((v) => v + 1); // immediate check flip, not on the next second
  };

  useEffect(() => {
    // Review20 P2-4: shared payload (real city + upcoming rollover);
    // the card used to push city:'' over worshipSync's city.
    pushPrayerWidgetData(buildPrayerWidgetData(settings));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next.name, next.time.getTime(), settings.cityId, settings.asrMethod]);

  const { scene, kind: sceneKind } = weatherSceneFor(weather, now, settings.cityId);

  return (
    <div ref={cardRef} className="relative w-full text-white rounded-[22px] shadow-[0_14px_34px_-12px_rgba(30,20,40,.45)] overflow-hidden transition-all">
      <WeatherScene scene={scene} kind={sceneKind} animated={settings.weatherAnimationEnabled && sceneInView} />
      <PrayerCardPattern />
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => {
          // The click after a long-press must not also toggle the card.
          if (longPressed.current) { longPressed.current = false; return; }
          setExpanded((v) => !v);
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          longPressed.current = false;
          pressStart.current = { x: e.clientX, y: e.clientY };
          clearPressTimer();
          pressTimer.current = window.setTimeout(() => {
            longPressed.current = true;
            openWorshipPage();
          }, 500);
        }}
        onPointerMove={(e) => {
          // Real scenario: starting a page scroll ON the card and
          // moving slowly held the press past 500ms, so scrolling
          // the home page ejected him into the worship page. A
          // real long-press stays put; movement cancels it.
          const start = pressStart.current;
          if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
            clearPressTimer();
            pressStart.current = null;
          }
        }}
        onPointerUp={clearPressTimer}
        onPointerLeave={clearPressTimer}
        onPointerCancel={clearPressTimer}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          // Army-worship #10: keyboard/AT path to the worship page
          // (long-press is pointer-only). Enter expands (native
          // button click); Shift+Enter opens worship.
          if (e.key === 'Enter' && e.shiftKey) {
            e.preventDefault();
            openWorshipPage();
          }
        }}
        dir="rtl"
        className="relative z-10 w-full min-h-[44px] text-start px-4 pt-1.5 pb-1 flex flex-col cursor-pointer select-none [-webkit-touch-callout:none] [text-shadow:0_1px_10px_rgba(0,0,0,.18)]"
        // Pass4 P3-7: minute-granularity in the label (visual keeps seconds).
        aria-label={`${next.labelAr} · ${formatPrayerTimeAr(next.time)} · ${_t('بعد', 'in', 'in')} ${formatCountdownMinutes(next.msUntil)} · ${_t('صلوات اليوم', 'Prayers today', 'Gebete heute')} ${prayedCount}/5 · ${hijri.formattedAr} · ${gregorian} · ${weatherText} — ${_t('مواقيت الصلاة — دوسة طويلة لصفحة العبادة', 'Prayer times — long-press for worship page', 'Gebetszeiten — lang drücken für Gebetsseite')}`}
        title={_t('دوسة: باقي المواقيت · دوسة طويلة: صفحة العبادة', 'Tap: all prayer times · Long-press: worship page', 'Tippen: alle Gebetszeiten · Lang drücken: Gebetsseite')}
      >
        <span className="flex w-full items-start gap-2">
          <span className="shrink-0 min-w-[92px]">
            <span className="block text-[18px] font-black leading-tight truncate">
              {next.labelAr}
            </span>
            <span className="block text-[14px] font-semibold leading-normal tabular-nums whitespace-nowrap">
              {formatPrayerTimeAr(next.time)}
            </span>
            <span className="mt-0.5 inline-flex items-center gap-1 text-[12.5px] font-bold tabular-nums opacity-95">
              <PrayerCountdownText
                targetMs={next.time.getTime()}
                inLabel={_t('بعد', 'in', 'in')}
                onRollover={() => setTick((v) => v + 1)}
              />
              <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`} />
            </span>
          </span>
          <span aria-hidden="true" className="flex-1 min-w-0" />
          <span dir="ltr" className="shrink-0 text-left">
            <span className="block text-[28px] font-extralight leading-none tracking-tight tabular-nums">
              {weather ? Math.round(weather.temperature) : '--'}
              <sup className="text-base font-light">°</sup>
            </span>
            <span className="mt-0.5 block text-end text-[13px] font-extrabold leading-tight">
              {weather ? weatherLabel : weatherText}
            </span>
            <span className="block text-end text-xs font-bold leading-tight opacity-95">
              {_t(city.nameAr, city.nameEn, city.nameEn)}
            </span>
          </span>
        </span>
        <span className="mt-1 flex w-full items-center justify-between gap-2.5 text-[12px] font-bold leading-tight text-white [text-shadow:0_1px_8px_rgba(0,0,0,.65)]">
          <span className="truncate">{gregorian}</span>
          <span className="shrink-0">{hijri.formattedAr}</span>
        </span>
      </button>
      {expanded && (
        <ul dir="rtl" className="relative z-10 mx-3 mb-3 space-y-1 rounded-2xl border border-white/30 bg-black/25 p-2">
          <li className="flex flex-wrap items-center gap-x-3 gap-y-1 min-h-[44px] px-2.5 py-1.5 rounded-xl text-xs tabular-nums border-b border-white/20">
            <span className="font-black">{weatherText}</span>
            {weather && (
              <>
                <span>{_t('المحسوسة', 'Feels', 'Gefühlt')} {Math.round(weather.apparentTemperature)}°</span>
                {weather.todayMax !== null && weather.todayMin !== null
                  && weatherRangeIsToday(weather, now) && (
                  <span>{Math.round(weather.todayMax)}° / {Math.round(weather.todayMin)}°</span>
                )}
                <span>{_t('رطوبة', 'Humidity', 'Feuchte')} {Math.round(weather.humidity)}%</span>
                <span>{_t('رياح', 'Wind', 'Wind')} {Math.round(weather.windKmh)} {_t('كم/س', 'km/h', 'km/h')}</span>
                <span className="opacity-80">
                  {_t('آخر تحديث', 'Updated', 'Aktualisiert')}{' '}
                  {new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
                    timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
                  }).format(new Date(weather.fetchedAt))}
                  {weatherFailed ? ` · ${_t('أوفلاين', 'offline', 'offline')}` : ''}
                </span>
                {/* Device bug 2026-12-22: this attribution was a live
                    external link inside the expanded card; a tap near
                    the weather row (queued during a hang) ejected
                    Abdo to open-meteo.com in Chrome. Attribution text
                    stays visible (CC BY 4.0); the deliberate link
                    lives in Settings → About only. */}
                <span className="opacity-80">
                  {_t('الطقس', 'Weather', 'Wetter')}: {OPEN_METEO_ATTRIBUTION.label}
                </span>
              </>
            )}
          </li>
          {today.list.map((p) => {
            const isNext = !next.isTomorrow && p.name === next.name;
            const isPast = p.time.getTime() <= now.getTime();
            const raceIndex = RACE_PRAYER_INDEX[p.name];
            // Sunrise has no race index: static row, no check, no tap.
            if (raceIndex === undefined) {
              return (
                <li
                  key={p.name}
                  className={`flex items-center gap-2 min-h-[44px] px-2.5 py-1.5 rounded-xl text-sm bg-white/10 ${
                    isPast ? 'opacity-75' : ''
                  }`}
                >
                  <span className="w-6 shrink-0" aria-hidden="true" />
                  <span className="flex-1 min-w-0 truncate">{p.labelAr}</span>
                  <span className="shrink-0 tabular-nums whitespace-nowrap">{formatPrayerTimeAr(p.time)}</span>
                </li>
              );
            }
            const prayedState = raceDay?.p[raceIndex] ?? 0;
            const prayed = prayedState > 0;
            // Review21: not-yet-due + unmarked = not markable yet
            // (aria-disabled, focus kept; togglePrayed no-ops via
            // the service guard). A legacy future mark can unmark.
            const notDueYet = !isPast && !prayed;
            return (
              <li key={p.name}>
                <button
                  type="button"
                  aria-pressed={prayed}
                  aria-disabled={notDueYet || undefined}
                  onClick={() => togglePrayed(p.name)}
                  aria-label={`${p.labelAr} · ${formatPrayerTimeAr(p.time)} — ${
                    prayed
                      ? _t('صليتها النهاردة، دوس تاني للإلغاء', 'Prayed today, tap again to unmark', 'Heute gebetet, erneut tippen zum Aufheben')
                      : notDueYet
                        ? _t('لسه ما جاش وقتها', 'Not due yet', 'Noch nicht fällig')
                        : _t('دوس لو صليتها النهاردة', 'Tap if you prayed it today', 'Tippen, wenn du es heute gebetet hast')
                  }`}
                  title={prayed
                    ? _t('صليتها — دوسة تانية تلغيها', 'Prayed — tap again to unmark', 'Gebetet — erneut tippen zum Aufheben')
                    : notDueYet
                      ? _t('لسه ما جاش وقتها', 'Not due yet', 'Noch nicht fällig')
                      : _t('دوس لو صليتها', 'Tap if you prayed it', 'Tippen, wenn du es gebetet hast')}
                  className={`flex w-full items-center gap-2 min-h-[44px] px-2.5 py-1.5 rounded-lg text-sm text-start select-none ${notDueYet ? 'cursor-default opacity-75' : 'cursor-pointer active:bg-white/30'} ${
                    isNext || prayed ? 'bg-white/25' : 'bg-white/10'
                  } ${isNext ? 'font-black' : ''} ${isPast && !isNext && !prayed ? 'opacity-75' : ''}`}
                >
                  <span
                    aria-hidden="true"
                    // Prayed check: dark theme shade on the white circle.
                    // --primary-fg is white on most accents (white-on-
                    // white, invisible); 55% primary toward black reads
                    // >= ~5.8:1 on white for every preset accent.
                    style={prayed
                      ? { color: 'color-mix(in srgb, var(--primary) 55%, black)' }
                      : undefined}
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                      prayed
                        ? 'border-white bg-white'
                        : 'border-white/60 text-transparent'
                    }`}
                  >
                    <Check className="h-4 w-4" strokeWidth={3.5} />
                  </span>
                  <span className="flex-1 min-w-0 truncate">{p.labelAr}</span>
                  {prayed && (
                    <span className="text-[11px] font-black">
                      {_t('صليتها', 'Prayed', 'Gebetet')}
                      {prayedState === 2 ? ` · ${_t('متأخرة', 'late', 'verspätet')}` : ''}
                    </span>
                  )}
                  <span className="shrink-0 tabular-nums whitespace-nowrap">{formatPrayerTimeAr(p.time)}</span>
                </button>
              </li>
            );
          })}
          {next.isTomorrow && (
            // Tomorrow's Fajr is not today's tracker day: static, never
            // marks today (the tracker only marks today/past days).
            <li className="flex items-center gap-2 min-h-[44px] px-2.5 py-1.5 rounded-xl text-sm bg-white/25 font-black">
              <span className="w-6 shrink-0" aria-hidden="true" />
              <span className="flex-1 min-w-0 truncate">{next.labelAr} ({_t('بكرة', 'tomorrow', 'morgen')})</span>
              <span className="shrink-0 tabular-nums whitespace-nowrap">{formatPrayerTimeAr(next.time)}</span>
            </li>
          )}
          {raceSaveFailedDay === raceDayKey && !raceStorageHealthy() && (
            <li className="px-2.5 pt-1 text-[11px] font-bold" role="alert">
              {_t('العلامة مش محفوظة — مساحة الجهاز مليانة', 'Mark not saved — device storage is full', 'Markierung nicht gespeichert — Speicher voll')}
            </li>
          )}
          {/* Army-ui P3-7: visible keyboard/AT path to the worship page
              (long-press + Shift+Enter are undiscoverable). */}
          <li>
            <button
              type="button"
              onClick={openWorshipPage}
              className="flex w-full items-center justify-center gap-2 min-h-[44px] px-2.5 py-1.5 rounded-lg text-sm font-black bg-white/25 hover:bg-white/35 cursor-pointer select-none"
            >
              {_t('فتح صفحة العبادة', 'Open worship page', 'Gebetsseite öffnen')}
            </button>
          </li>
        </ul>
      )}
    </div>
  );
};
