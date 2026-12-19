import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, MoonStar } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  getCityById, getNextPrayer, getHijriDate, getPrayerTimesForDate,
  formatCountdown, formatCountdownMinutes, formatPrayerTimeAr,
} from '../services/worship/prayerTimes';
import { getWorshipSettings, subscribeWorshipSettings } from '../services/worship/worshipSettings';
import { pushPrayerWidgetData } from '../services/worship/adhanNative';
import { buildPrayerWidgetData } from '../services/worship/worshipSync';
import { requestWorshipSection } from '../services/worship/worshipNav';
import {
  WEATHER_LABELS, WEATHER_REFRESH_MS, fetchWeather, readCachedWeather,
  weatherIsStale, type WeatherNow,
} from '../services/worship/weather';
import { WeatherAnimatedIcon } from './WeatherAnimatedIcon';
import {
  RACE_PRAYER_INDEX, canMarkRacePrayer, cairoDateKey, loadRaceName, loadRaceStore,
  pushRaceBoardMerged, raceStorageHealthy, retryPersistRaceStore, saveRaceStore,
  toggleRacePrayer,
} from '../services/worship/raceTracker';

/**
 * Decorative mihrab arch (chosen design 6) rising from the bottom-right
 * corner: two nested arches, an eight-pointed star inside, and a small
 * circle above it. Pure inline SVG, stroke = currentColor, so it inherits
 * text-primary-fg and follows every accent in light/dark — including
 * white/black, where --primary-fg flips against --primary.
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
    // Review20 P3-14: countdown shows seconds; tick every second.
    // Army-ui P3-7: pause while hidden (no re-render/race-store read
    // for a card nobody sees); resume with an immediate tick.
    const id = window.setInterval(() => {
      if (!document.hidden) setTick((v) => v + 1);
    }, 1000);
    const onVis = () => { if (!document.hidden) setTick((v) => v + 1); };
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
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
    ? _t(WEATHER_LABELS[weather.kind].ar, WEATHER_LABELS[weather.kind].en, WEATHER_LABELS[weather.kind].de)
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

  const togglePrayed = (prayerName: string) => {
    // Patch from the freshest store, never a render-stale copy, so rapid
    // taps on different rows cannot eat each other.
    // Review21: future prayer is not markable (unmarking a legacy
    // future mark still works). Checked against the freshest store.
    const raceIndex = RACE_PRAYER_INDEX[prayerName];
    if (raceIndex !== undefined
      && !(loadRaceStore()[cairoDateKey()]?.p[raceIndex] > 0)
      && !canMarkRacePrayer(cairoDateKey(), raceIndex, new Date(), opts)) {
      return;
    }
    const nextStore = toggleRacePrayer(loadRaceStore(), cairoDateKey(), prayerName);
    if (!nextStore) return; // sunrise: not a tracked prayer
    // Same steps as WorshipView.applyRace: persist (surface quota
    // failure instead of faking "saved"), then push the race board.
    setRaceSaveFailedDay(
      (!saveRaceStore(nextStore) || !raceStorageHealthy()) ? cairoDateKey() : '');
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

  return (
    <div className="relative w-full bg-primary text-primary-fg border border-primary rounded-xl shadow-2xs overflow-hidden transition-all">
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
          clearPressTimer();
          pressTimer.current = window.setTimeout(() => {
            longPressed.current = true;
            openWorshipPage();
          }, 500);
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
        className="relative w-full min-h-[44px] text-start px-2.5 py-3 flex items-center gap-2.5 cursor-pointer select-none [-webkit-touch-callout:none]"
        // Pass4 P3-7: minute-granularity in the label (visual keeps seconds).
        aria-label={`${next.labelAr} · ${formatPrayerTimeAr(next.time)} · ${_t('بعد', 'in', 'in')} ${formatCountdownMinutes(next.msUntil)} · ${hijri.formattedAr} · ${gregorian} · ${weatherText} — ${_t('مواقيت الصلاة — دوسة طويلة لصفحة العبادة', 'Prayer times — long-press for worship page', 'Gebetszeiten — lang drücken für Gebetsseite')}`}
        title={_t('دوسة: باقي المواقيت · دوسة طويلة: صفحة العبادة', 'Tap: all prayer times · Long-press: worship page', 'Tippen: alle Gebetszeiten · Lang drücken: Gebetsseite')}
      >
        <span className="p-2 bg-primary-fg/15 rounded-lg shrink-0 flex items-center justify-center">
          <MoonStar className="w-5 h-5" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-base font-black truncate tabular-nums">
            {next.labelAr} · {formatPrayerTimeAr(next.time)}
          </span>
          <span className="block text-xs opacity-90 truncate tabular-nums">
            {_t('بعد', 'in', 'in')} {formatCountdown(next.msUntil)} · {hijri.formattedAr}
          </span>
          <span className="block text-[11px] opacity-85 truncate">
            {gregorian}
          </span>
        </span>
        <span className="shrink-0 flex flex-col items-center gap-0.5 min-w-[64px] max-w-[92px] text-center">
          {weather ? (
            <WeatherAnimatedIcon
              kind={weather.kind}
              animated={settings.weatherAnimationEnabled}
              className="h-9 w-9"
            />
          ) : (
            <span className="h-9 w-9 rounded-full bg-primary-fg/15 animate-pulse" aria-hidden="true" />
          )}
          <span className="block text-[11px] font-black leading-tight tabular-nums">
            {weather ? `${Math.round(weather.temperature)}° ${weatherLabel}` : weatherText}
          </span>
          <span className="block text-[10px] leading-tight opacity-85 truncate max-w-full">
            {_t(city.nameAr, city.nameEn, city.nameEn)}
          </span>
        </span>
        <ChevronDown className={`w-5 h-5 shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>
      {expanded && (
        <ul dir="rtl" className="relative px-2.5 pb-2.5 space-y-1">
          <li className="flex flex-wrap items-center gap-x-3 gap-y-1 min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs bg-primary-fg/10 tabular-nums">
            <span className="font-black">{weatherText}</span>
            {weather && (
              <>
                <span>{_t('المحسوسة', 'Feels', 'Gefühlt')} {Math.round(weather.apparentTemperature)}°</span>
                {weather.todayMax !== null && weather.todayMin !== null && (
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
                  className={`flex items-center gap-2 min-h-[44px] px-2.5 py-1.5 rounded-lg text-sm bg-primary-fg/10 ${
                    isPast ? 'opacity-75' : ''
                  }`}
                >
                  <span className="w-6 shrink-0" aria-hidden="true" />
                  <span className="flex-1 min-w-0 truncate">{p.labelAr}</span>
                  <span className="shrink-0 tabular-nums">{formatPrayerTimeAr(p.time)}</span>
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
                  className={`flex w-full items-center gap-2 min-h-[44px] px-2.5 py-1.5 rounded-lg text-sm text-start select-none ${notDueYet ? 'cursor-default opacity-75' : 'cursor-pointer active:bg-primary-fg/30'} ${
                    isNext || prayed ? 'bg-primary-fg/25' : 'bg-primary-fg/10'
                  } ${isNext ? 'font-black' : ''} ${isPast && !isNext && !prayed ? 'opacity-75' : ''}`}
                >
                  <span
                    aria-hidden="true"
                    // text-[var(--primary)], NOT text-primary: index.css
                    // forces .bg-primary .text-primary to --primary-fg
                    // !important, which would paint the check white on
                    // the white filled circle (invisible).
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                      prayed
                        ? 'border-primary-fg bg-primary-fg text-[var(--primary)]'
                        : 'border-primary-fg/50 text-transparent'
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
                  <span className="shrink-0 tabular-nums">{formatPrayerTimeAr(p.time)}</span>
                </button>
              </li>
            );
          })}
          {next.isTomorrow && (
            // Tomorrow's Fajr is not today's tracker day: static, never
            // marks today (the tracker only marks today/past days).
            <li className="flex items-center gap-2 min-h-[44px] px-2.5 py-1.5 rounded-lg text-sm bg-primary-fg/25 font-black">
              <span className="w-6 shrink-0" aria-hidden="true" />
              <span className="flex-1 min-w-0 truncate">{next.labelAr} ({_t('بكرة', 'tomorrow', 'morgen')})</span>
              <span className="shrink-0 tabular-nums">{formatPrayerTimeAr(next.time)}</span>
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
              className="flex w-full items-center justify-center gap-2 min-h-[44px] px-2.5 py-1.5 rounded-lg text-sm font-black bg-primary-fg/25 hover:bg-primary-fg/35 cursor-pointer select-none"
            >
              {_t('فتح صفحة العبادة', 'Open worship page', 'Gebetsseite öffnen')}
            </button>
          </li>
        </ul>
      )}
    </div>
  );
};
