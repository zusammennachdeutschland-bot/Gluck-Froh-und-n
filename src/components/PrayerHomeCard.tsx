import React, { useEffect, useRef, useState } from 'react';
import { MoonStar } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  getNextPrayer, getHijriDate, formatCountdown, formatPrayerTimeAr,
} from '../services/worship/prayerTimes';
import { getWorshipSettings, subscribeWorshipSettings } from '../services/worship/worshipSettings';
import { pushPrayerWidgetData } from '../services/worship/adhanNative';
import { requestWorshipSection } from '../services/worship/worshipNav';

/**
 * Home card: next prayer + countdown + Hijri date.
 * Tap opens prayer times; long-press opens the worship page (tracker).
 */
export const PrayerHomeCard: React.FC = () => {
  const { setActiveTab, _t } = useApp() as any;
  const [, setTick] = useState(0);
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

  const openSection = (section: 'prayer' | 'tracker') => {
    requestWorshipSection(section);
    setActiveTab('worship');
  };

  useEffect(() => subscribeWorshipSettings(setSettings), []);
  useEffect(() => {
    const id = window.setInterval(() => setTick((v) => v + 1), 30000);
    return () => window.clearInterval(id);
  }, []);

  const next = getNextPrayer(new Date(), {
    cityId: settings.cityId, asrMethod: settings.asrMethod, includeSunrise: false,
  } as any);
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
    <button
      type="button"
      onClick={() => {
        // The click after a long-press must not also open prayer times.
        if (longPressed.current) { longPressed.current = false; return; }
        openSection('prayer');
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        longPressed.current = false;
        clearPressTimer();
        pressTimer.current = window.setTimeout(() => {
          longPressed.current = true;
          openSection('tracker');
        }, 500);
      }}
      onPointerUp={clearPressTimer}
      onPointerLeave={clearPressTimer}
      onPointerCancel={clearPressTimer}
      onContextMenu={(e) => e.preventDefault()}
      className="w-full min-h-[44px] text-start bg-primary text-primary-fg border border-primary rounded-xl p-3 shadow-2xs flex items-center gap-3 cursor-pointer select-none [-webkit-touch-callout:none]"
      aria-label={_t('مواقيت الصلاة — دوسة طويلة لصفحة العبادة', 'Prayer times — long-press for worship page', 'Gebetszeiten — lang drücken für Gebetsseite')}
      title={_t('دوسة: مواقيت الصلاة · دوسة طويلة: صفحة العبادة', 'Tap: prayer times · Long-press: worship page', 'Tippen: Gebetszeiten · Lang drücken: Gebetsseite')}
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
    </button>
  );
};
