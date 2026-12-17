import React, { useEffect, useState } from 'react';
import { MoonStar } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  getNextPrayer, getHijriDate, formatCountdown, formatPrayerTimeAr,
} from '../services/worship/prayerTimes';
import { getWorshipSettings, subscribeWorshipSettings } from '../services/worship/worshipSettings';
import { pushPrayerWidgetData } from '../services/worship/adhanNative';

/** Home card: next prayer + countdown (er4 idea 1). Tap opens worship. */
export const PrayerHomeCard: React.FC = () => {
  const { setActiveTab, _t } = useApp() as any;
  const [, setTick] = useState(0);
  const [settings, setSettings] = useState(getWorshipSettings);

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
      onClick={() => setActiveTab('worship')}
      className="w-full min-h-[44px] text-start bg-primary text-primary-fg border border-primary rounded-xl p-3 shadow-2xs flex items-center gap-3 cursor-pointer"
      aria-label={_t('مواقيت الصلاة', 'Prayer times', 'Gebetszeiten')}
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
