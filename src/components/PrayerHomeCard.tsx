import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, MoonStar } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  getNextPrayer, getHijriDate, getPrayerTimesForDate,
  formatCountdown, formatPrayerTimeAr,
} from '../services/worship/prayerTimes';
import { getWorshipSettings, subscribeWorshipSettings } from '../services/worship/worshipSettings';
import { pushPrayerWidgetData } from '../services/worship/adhanNative';
import { requestWorshipSection } from '../services/worship/worshipNav';

/**
 * Decorative mihrab arch (chosen design 6) rising from the bottom-right
 * corner: two nested arches, an eight-pointed star inside, and a small
 * circle above it. Pure inline SVG, stroke = currentColor, so it inherits
 * text-primary-fg and follows every accent in light/dark — including
 * white/black, where --primary-fg flips against --primary. Fixed 150px,
 * offset -18px past the corner and clipped by the card; no fade mask.
 * pointer-events-none so tap/long-press are untouched.
 */
const PrayerCardPattern: React.FC = () => (
  <svg
    aria-hidden="true"
    focusable="false"
    viewBox="0 0 144 144"
    className="pointer-events-none absolute -bottom-[18px] -right-[18px] h-[150px] w-[150px] opacity-[0.22]"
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
 * Home card: next prayer + countdown + Hijri date.
 * Tap expands the rest of today's prayer times inline (todo-card style);
 * long-press opens the worship page (tracker).
 */
export const PrayerHomeCard: React.FC = () => {
  const { setActiveTab, _t } = useApp() as any;
  const [, setTick] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [settings, setSettings] = useState(getWorshipSettings);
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
  useEffect(() => {
    const id = window.setInterval(() => setTick((v) => v + 1), 30000);
    return () => window.clearInterval(id);
  }, []);

  const now = new Date();
  const opts = { cityId: settings.cityId, asrMethod: settings.asrMethod };
  const next = getNextPrayer(now, { ...opts, includeSunrise: false } as any);
  const today = getPrayerTimesForDate(now, opts as any);
  const hijri = getHijriDate();

  useEffect(() => {
    pushPrayerWidgetData({
      nextName: next.labelAr,
      nextTime: formatPrayerTimeAr(next.time),
      countdown: `بعد ${formatCountdown(next.msUntil, true)}`,
      city: '',
      hijri: hijri.formattedAr,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next.name, next.time.getTime(), settings.cityId]);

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
        className="relative w-full min-h-[44px] text-start p-3 flex items-center gap-3 cursor-pointer select-none [-webkit-touch-callout:none]"
        aria-label={_t('مواقيت الصلاة — دوسة طويلة لصفحة العبادة', 'Prayer times — long-press for worship page', 'Gebetszeiten — lang drücken für Gebetsseite')}
        title={_t('دوسة: باقي المواقيت · دوسة طويلة: صفحة العبادة', 'Tap: all prayer times · Long-press: worship page', 'Tippen: alle Gebetszeiten · Lang drücken: Gebetsseite')}
      >
        <span className="p-2 bg-primary-fg/15 rounded-lg shrink-0 flex items-center justify-center">
          <MoonStar className="w-5 h-5" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-base font-black">
            {next.labelAr} · {formatPrayerTimeAr(next.time)}
          </span>
          <span className="block text-xs opacity-80">
            {_t('بعد', 'in', 'in')} {formatCountdown(next.msUntil)} · {hijri.formattedAr}
          </span>
        </span>
        <ChevronDown className={`w-5 h-5 shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>
      {expanded && (
        <ul dir="rtl" className="relative px-3 pb-3 space-y-1">
          {today.list.map((p) => {
            const isNext = !next.isTomorrow && p.name === next.name;
            const isPast = p.time.getTime() <= now.getTime();
            return (
              <li
                key={p.name}
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-sm ${
                  isNext ? 'bg-primary-fg/25 font-black' : 'bg-primary-fg/10'
                } ${isPast && !isNext ? 'opacity-60' : ''}`}
              >
                <span>{p.labelAr}</span>
                <span>{formatPrayerTimeAr(p.time)}</span>
              </li>
            );
          })}
          {next.isTomorrow && (
            <li className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-sm bg-primary-fg/25 font-black">
              <span>{next.labelAr} ({_t('بكرة', 'tomorrow', 'morgen')})</span>
              <span>{formatPrayerTimeAr(next.time)}</span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
};
