import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MoonStar, Sunrise, Sunset, BookOpen, Play, Pause, Check, RotateCcw,
  Volume2, Bell, BellOff, ChevronLeft, ChevronRight, Trophy, RefreshCw,
  ListChecks, ShieldCheck, CircleDot, Settings,
} from 'lucide-react';
import {
  EGYPTIAN_CITIES, cairoMinutesOfDay, formatCountdown, formatPrayerTimeAr,
  getCityById, getHijriDate, getNextPrayer, getPrayerTimesForDate,
} from '../services/worship/prayerTimes';
import {
  clearQuiet, getWorshipSettings, isQuietNow, setQuietForMinutes,
  subscribeWorshipSettings, updateWorshipSettings, type WorshipSettings,
} from '../services/worship/worshipSettings';
import { HISN_CATEGORIES, getHisnCategory } from '../services/worship/azkarData';
import {
  azkarCompletion, azkarCount, incrementAzkar, loadAzkarProgress,
  resetAzkarProgress, saveAzkarProgress, type AzkarProgress,
} from '../services/worship/azkarProgress';
import {
  SURAHS, ayahAudioUrl, currentGlobalAyah, fetchAyah, fetchSurahAyahs,
  globalToSurahAyah, khatmaProgress, loadQuranReadingState, markAyahRead,
  normalizeQuranReadingState, saveQuranReadingState, setCurrentAyah,
  type QuranAyah, type QuranReadingState,
} from '../services/worship/quranService';
import {
  checkExactAdhanPermission, checkFullScreenAdhanPermission,
  isWorshipNativeAvailable, openExactAdhanSettings,
  openFullScreenAdhanSettings,
} from '../services/worship/adhanNative';
import {
  getNotificationPermission, requestNotificationPermission,
} from '../services/notificationService';
import {
  RACE_ITEM_NAMES, cairoDateKey, fetchRaceBoard, isFridayKey, loadRaceName,
  loadRaceStore, patchRaceDay, pushRaceBoard, raceDayMax, raceDayScore,
  raceMask, racePid, raceStorageHealthy, saveRaceName, saveRaceStore, shiftDateKey,
  type BoardPlayer, type BoardResponse, type RaceStore,
} from '../services/worship/raceTracker';
import {
  TASBIH_PHRASES, TASBIH_TARGETS, isTasbihRoundDone, loadTasbih,
  normalizeTasbih, resetTasbihRound, saveTasbih, setTasbihPhrase, setTasbihTarget,
  tapTasbih, tasbihFeedsRace, tasbihPhrase, type TasbihState, type TasbihTarget,
} from '../services/worship/tasbih';
import { consumeWorshipSection, type WorshipSection } from '../services/worship/worshipNav';
import {
  isWorshipMasterEnabled, syncWorshipSchedules,
} from '../services/worship/worshipSync';
import { inAppConfirm } from '../shared/inAppDialog';

/**
 * Worship page, laid out like er4's worship screenshot (quiet-mode card,
 * settings row, 2-column section grid, tracker with date chips) but in
 * Gluck's own theme tokens only (bg-primary / text-primary-fg / surface…)
 * so it follows Abdo's chosen accent (his red) in light and dark.
 */
type Section = WorshipSection;

const card = 'bg-surface border border-surface-border rounded-xl p-3 shadow-2xs';
const iconBtn =
  'min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-surface-border cursor-pointer';
const selectedFill = 'bg-primary text-primary-fg border-primary';

function Toggle(props: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  // Review20 visual: w-12 h-7 + min-h-[44px] rendered a ~48x44
  // near-circle. The button keeps the 44px touch target; the pill
  // inside is a true 48x28 switch.
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.on}
      aria-label={props.label}
      onClick={() => props.onChange(!props.on)}
      className="min-w-[48px] min-h-[44px] flex items-center justify-center shrink-0 cursor-pointer bg-transparent border-0 p-0"
    >
      <span
        className={`block w-12 h-7 rounded-full relative transition-colors ${props.on ? 'bg-primary' : 'bg-surface-border'}`}
      >
        <span
          className={`absolute top-1/2 -translate-y-1/2 w-5 h-5 rounded-full shadow transition-all ${props.on ? 'bg-primary-fg' : 'bg-surface'}`}
          style={{ insetInlineStart: props.on ? 24 : 4 }}
        />
      </span>
    </button>
  );
}

function Row(props: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 min-h-[44px]">
      <span className="text-sm font-bold text-text-main">{props.label}</span>
      {props.children}
    </div>
  );
}

export const WorshipView: React.FC = () => {
  // Home card intent: tap = prayer times, long-press = worship page
  // (tracker). Consumed once; manual visits default to tracker.
  const [section, setSection] = useState<Section>(() => consumeWorshipSection() ?? 'tracker');
  const [settings, setSettings] = useState<WorshipSettings>(getWorshipSettings);
  const [raceStore, setRaceStore] = useState<RaceStore>(() => loadRaceStore());
  const raceStoreRef = useRef(raceStore);
  const [raceSaveFailed, setRaceSaveFailed] = useState(false);
  // Pass2 P3: no 1s tick for the whole page (Hisn/Quran long lists
  // re-rendered every second). The prayer countdown ticks alone
  // (PrayerCountdown below); here we only watch the Cairo day flip.
  const [todayKey, setTodayKey] = useState(cairoDateKey);

  useEffect(() => subscribeWorshipSettings(setSettings), []);
  useEffect(() => {
    const id = window.setInterval(() => {
      const key = cairoDateKey();
      setTodayKey((prev) => (prev === key ? prev : key));
    }, 5000);
    return () => window.clearInterval(id);
  }, []);

  /**
   * One shared race-tracker store for Tracker + Race + Tasbih: marking in
   * the tracker is exactly what the race scores/pushes (no second copy).
   */
  // Pass2 P3: patch from the ref, not a render-stale store prop, so
  // rapid checklist taps in one frame cannot eat each other.
  const applyRacePatch = (dayKey: string, fn: Parameters<typeof patchRaceDay>[2]) => {
    applyRace(patchRaceDay(raceStoreRef.current, dayKey, fn));
  };
  const applyRace = (next: RaceStore) => {
    raceStoreRef.current = next;
    setRaceStore(next);
    // Review20 P2-8: surface quota failure instead of faking "saved".
    setRaceSaveFailed(!saveRaceStore(next) || !raceStorageHealthy());
    const name = loadRaceName();
    if (name) void pushRaceBoard(next, name).catch(() => false);
  };

  // Auto-fill today's azkar/Quran/tasbih bits from this app's own counters
  // (OR with manual taps, never unchecks a manual mark). Review20 P2-5:
  // runs on mount/day-change AND on section switch AND immediately when
  // Hisn/Quran report completion — finishing azkar in حصن المسلم now
  // credits the race in the same visit.
  const autoFillRaceBits = (bits?: { morning?: boolean; evening?: boolean; quran?: boolean }) => {
    const az = loadAzkarProgress();
    const morning = bits?.morning ?? azkarCompletion(az, 'morning').percent >= 100;
    const evening = bits?.evening ?? azkarCompletion(az, 'evening').percent >= 100;
    const quran = bits?.quran ?? khatmaProgress(loadQuranReadingState()).dailyCount > 0;
    const tasbih = tasbihFeedsRace(loadTasbih());
    if (!morning && !evening && !quran && !tasbih) return;
    const prev = raceStoreRef.current;
    const cur = prev[todayKey];
    const a = (cur?.a ?? 0) | (morning ? 1 : 0) | (evening ? 2 : 0);
    const q = cur?.q || quran ? 1 : 0;
    const t = cur?.t || tasbih ? 1 : 0;
    if (cur && cur.a === a && cur.q === q && cur.t === t) return;
    applyRace(patchRaceDay(prev, todayKey, (d) => ({ ...d, a, q, t })));
  };
  useEffect(() => {
    autoFillRaceBits();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey, section]);

  const opts = { cityId: settings.cityId, asrMethod: settings.asrMethod };
  const today = getPrayerTimesForDate(new Date(), opts);
  const next = getNextPrayer(new Date(), { ...opts, includeSunrise: false });
  const hijri = getHijriDate();
  const quiet = isQuietNow(settings);

  // Pass3 P3-6: page left open across a prayer time / quiet expiry
  // kept the stale next-prayer header, today-list highlight and
  // quiet card (only the countdown ticked). Wake exactly at the
  // next boundary instead of ticking the whole page.
  const [, setBoundaryTick] = useState(0);
  const nextPrayerAt = next.time.getTime();
  useEffect(() => {
    const nowMs = Date.now();
    const boundaries = [nextPrayerAt, settings.quietUntil]
      .filter((t) => t > nowMs);
    if (boundaries.length === 0) return;
    const delay = Math.min(...boundaries) - nowMs + 1000;
    const id = window.setTimeout(
      () => setBoundaryTick((v) => v + 1), Math.min(delay, 2 ** 31 - 1));
    return () => window.clearTimeout(id);
  }, [nextPrayerAt, settings.quietUntil]);
  const todayScore = raceDayScore(raceStore[todayKey], todayKey);
  const todayMax = raceDayMax(todayKey);

  const sections: Array<{ id: Section; icon: React.ReactNode; label: string; subtitle: string }> = [
    { id: 'tracker', icon: <ListChecks className="w-5 h-5" />, label: 'المتابعة', subtitle: 'الصلاة · الأذكار · القرآن' },
    { id: 'race', icon: <Trophy className="w-5 h-5" />, label: 'السباق', subtitle: `نقاط النهاردة ${todayScore} / ${todayMax}` },
    { id: 'prayer', icon: <MoonStar className="w-5 h-5" />, label: 'الصلاة', subtitle: `${next.labelAr} ${formatPrayerTimeAr(next.time)}` },
    { id: 'hisn', icon: <ShieldCheck className="w-5 h-5" />, label: 'حصن المسلم', subtitle: 'أذكار · أدعية' },
    { id: 'quran', icon: <BookOpen className="w-5 h-5" />, label: 'القرآن', subtitle: 'الورد اليومي' },
    { id: 'tasbih', icon: <CircleDot className="w-5 h-5" />, label: 'التسبيح', subtitle: 'العدّاد' },
  ];

  return (
    <div className="space-y-3" dir="rtl">
      {/* Quiet mode card (screenshot top) */}
      <div className={card}>
        <div className="flex items-center gap-3">
          <span className={`p-2.5 rounded-xl shrink-0 flex items-center justify-center ${quiet ? 'bg-primary text-primary-fg' : 'bg-primary-soft text-primary'}`}>
            <BellOff className="w-5 h-5" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-black text-text-main">وضع الهدوء</span>
            <span className="block text-xs text-text-muted">
              {quiet
                ? `شغال لحد ${formatPrayerTimeAr(new Date(settings.quietUntil))} — الأذكار الدورية واقفة، الأذان شغال`
                : 'مقفول — الأذكار الدورية شغالة عادي'}
            </span>
          </span>
          <Toggle label="وضع الهدوء" on={quiet}
            onChange={(v) => (v ? setQuietForMinutes(60) : clearQuiet())} />
        </div>
        {quiet && (
          <div className="flex gap-1 mt-2">
            {[30, 60, 120].map((m) => (
              <button key={m} type="button" className={`${iconBtn} flex-1 px-2 text-xs font-bold text-text-main`}
                onClick={() => setQuietForMinutes(m)}>
                {m === 120 ? 'ساعتين من دلوقتي' : m === 60 ? 'ساعة من دلوقتي' : 'نص ساعة من دلوقتي'}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Worship settings row (screenshot) */}
      <button
        type="button"
        aria-expanded={section === 'settings'}
        onClick={() => setSection(section === 'settings' ? 'tracker' : 'settings')}
        className={`${card} w-full flex items-center gap-3 text-start cursor-pointer ${section === 'settings' ? 'border-primary bg-primary-soft' : ''}`}
      >
        <span className="p-2.5 rounded-xl shrink-0 flex items-center justify-center bg-primary-soft text-primary">
          <Settings className="w-5 h-5" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-black text-text-main">إعدادات العبادة</span>
          <span className="block text-xs text-text-muted">الإشعارات · المدينة · الأذان · الأذكار</span>
        </span>
        <ChevronLeft className="w-5 h-5 text-text-muted shrink-0" />
      </button>

      {/* Section grid (screenshot): selected card filled with theme primary */}
      <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="العبادة">
        {sections.map((s) => {
          const active = section === s.id;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={s.label}
              onClick={() => setSection(s.id)}
              className={`min-h-[44px] rounded-xl border p-3 text-start cursor-pointer shadow-2xs ${active ? selectedFill : 'bg-surface border-surface-border text-text-main'}`}
            >
              <span className={`inline-flex p-2 rounded-lg mb-1.5 ${active ? 'bg-primary-fg/15' : 'bg-primary-soft text-primary'}`}>
                {s.icon}
              </span>
              <span className="block text-sm font-black">{s.label}</span>
              <span className={`block text-xs ${active ? 'opacity-80' : 'text-text-muted'}`}>{s.subtitle}</span>
            </button>
          );
        })}
      </div>

      {raceSaveFailed && (
        <div className={`${card} text-sm font-bold text-red-600`}>
          مساحة التخزين مليانة — نقاط السباق مش بتتحفظ على الجهاز دلوقتي،
          بس شغالة في الجلسة دي. فضّي مساحة عشان تتحفظ.
        </div>
      )}
      {section === 'tracker' && (
        <TrackerSection
          key={todayKey}
          store={raceStore}
          applyRacePatch={applyRacePatch}
          todayKey={todayKey}
        />
      )}
      {section === 'race' && (
        <RaceSection store={raceStore} applyRace={applyRace} todayKey={todayKey} />
      )}

      {section === 'prayer' && (
        <>
          <div className={`${card} text-center space-y-1`}>
            <div className="text-xs text-text-muted">
              {getCityById(settings.cityId).nameAr} · {hijri.formattedAr}
              {hijri.isRamadan ? ' · رمضان مبارك' : ''}
            </div>
            <div className="text-2xl font-black text-text-main">
              {next.labelAr} · {formatPrayerTimeAr(next.time)}
            </div>
            <PrayerCountdown opts={opts} />
            {quiet && (
              <div className="text-xs text-text-muted flex items-center justify-center gap-1">
                <BellOff className="w-4 h-4" /> وضع الهدوء شغال — الأذكار الدورية واقفة، الأذان شغال
              </div>
            )}
          </div>
          <div className={card}>
            {today.list.map((p) => (
              <div
                key={p.name}
                className={`flex items-center justify-between py-2 min-h-[44px] ${p.name === next.name && !next.isTomorrow ? 'text-primary font-black' : 'text-text-main'}`}
              >
                <span className="text-sm font-bold">{p.labelAr}</span>
                <span className="text-sm">{formatPrayerTimeAr(p.time)}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* key={todayKey}: midnight remount reloads each section's daily
          state instead of carrying yesterday's counters (P2-6). */}
      {section === 'hisn' && (
        <HisnSection
          key={todayKey}
          onAzkarProgress={(progress) => autoFillRaceBits({
            morning: azkarCompletion(progress, 'morning').percent >= 100,
            evening: azkarCompletion(progress, 'evening').percent >= 100,
          })}
        />
      )}
      {section === 'quran' && (
        <QuranSection
          key={todayKey}
          onQuranRead={() => autoFillRaceBits({ quran: true })}
        />
      )}
      {section === 'tasbih' && (
        <TasbihSection
          key={todayKey}
          onRaceBit={() => {
            if (!raceStoreRef.current[todayKey]?.t) {
              applyRace(patchRaceDay(raceStoreRef.current, todayKey, (d) => ({ ...d, t: 1 })));
            }
          }}
        />
      )}
      {section === 'settings' && (
        <SettingsSection settings={settings} quiet={quiet} />
      )}
    </div>
  );
};

/** The only 1s ticker on the page (pass2 P3): the countdown itself. */
const PrayerCountdown: React.FC<{
  opts: { cityId: string; asrMethod: WorshipSettings['asrMethod'] };
}> = ({ opts }) => {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  const next = getNextPrayer(new Date(), { ...opts, includeSunrise: false });
  return (
    <div className="text-sm text-primary font-bold">
      بعد {formatCountdown(next.msUntil)}
    </div>
  );
};

/** Worship settings (notifications complete): every change resyncs
 * schedules via the worshipSync subscription in App. */
const SettingsSection: React.FC<{ settings: WorshipSettings; quiet: boolean }> = ({ settings, quiet }) => {
  const native = isWorshipNativeAvailable();
  const [exactGranted, setExactGranted] = useState<boolean | null>(null);
  const [fullScreenGranted, setFullScreenGranted] =
    useState<boolean | null>(null);
  const [notifPerm, setNotifPerm] = useState<string | null>(null);
  // Pass3 P3-7: remember last seen grants so returning from Android
  // settings with a fresh grant resyncs immediately (exact alarms
  // used to wait for the 6h timer / next settings change).
  const prevGrantsRef = useRef<{ exact: boolean | null; notif: string | null }>(
    { exact: null, notif: null });

  // Review20 P3-17/P1-1: permission state for worship alerts —
  // POST_NOTIFICATIONS and exact alarms — rechecked on return from
  // Android settings.
  useEffect(() => {
    if (!native) return;
    let alive = true;
    const check = () => {
      void checkExactAdhanPermission().then((g) => {
        if (!alive) return;
        if (g === true && prevGrantsRef.current.exact === false) {
          void syncWorshipSchedules();
        }
        prevGrantsRef.current.exact = g;
        setExactGranted(g);
      });
      void checkFullScreenAdhanPermission().then((g) => {
        if (alive) setFullScreenGranted(g);
      });
      void getNotificationPermission().then((s) => {
        if (!alive) return;
        if (s === 'granted' && prevGrantsRef.current.notif !== null
          && prevGrantsRef.current.notif !== 'granted') {
          void syncWorshipSchedules();
        }
        prevGrantsRef.current.notif = s;
        setNotifPerm(s);
      });
    };
    check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [native]);

  // Enabling a worship alert asks for notification permission first,
  // instead of showing ON while Android silently drops everything.
  const toggleNotif = (patch: Partial<WorshipSettings>, enabling: boolean) => {
    if (native && enabling && notifPerm !== 'granted') {
      void requestNotificationPermission().then((ok) => {
        setNotifPerm(ok ? 'granted' : 'denied');
        // Pass2 P3: permission denied = do NOT save ON. The switch
        // used to show enabled while Android dropped every alert.
        if (ok) updateWorshipSettings(patch);
      });
    } else {
      updateWorshipSettings(patch);
    }
  };
  // Pass2 P3: master switch off makes every worship switch below
  // dead — say so instead of showing live-looking toggles.
  const [masterOn, setMasterOn] = useState(isWorshipMasterEnabled);
  useEffect(() => {
    const check = () => setMasterOn(isWorshipMasterEnabled());
    check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    const id = window.setInterval(check, 5000);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      window.clearInterval(id);
    };
  }, []);

  return (
  <div className={card}>
    {!masterOn && (
      <p className="text-xs font-bold text-red-600 py-2">
        مفتاح الإشعارات الرئيسي مقفول من إعدادات البرنامج — تنبيهات
        العبادة واقفة كلها مهما كانت المفاتيح اللي تحت شغالة.
      </p>
    )}
    {!native && (
      <p className="text-xs font-bold text-text-muted py-2">
        تنبيهات الأذان والأذكار بتشتغل على تطبيق الموبايل بس — على الكمبيوتر
        المواقيت والمتابعة شغالين، بس مفيش تنبيهات والبرنامج مقفول.
      </p>
    )}
    {native && notifPerm !== null && notifPerm !== 'granted' && (
      <div className="flex items-center justify-between gap-3 py-2 min-h-[44px]">
        <span className="min-w-0">
          <span className="block text-sm font-bold text-red-600">إذن الإشعارات مش مفعّل</span>
          <span className="block text-xs text-text-muted">
            من غيره تنبيهات الأذان والأذكار مش هتظهر حتى لو المفاتيح شغالة
          </span>
        </span>
        <button
          type="button"
          className="min-h-[44px] px-4 rounded-xl bg-primary text-primary-fg text-sm font-black cursor-pointer shrink-0"
          onClick={() => void requestNotificationPermission().then((ok) => {
            setNotifPerm(ok ? 'granted' : 'denied');
            // Pass3 P3-7: grant = resync now, not on the retry timer.
            if (ok) void syncWorshipSchedules();
          })}
        >
          تفعيل
        </button>
      </div>
    )}
    {native && settings.fullAdhanEnabled && exactGranted === false && (
      <div className="flex items-center justify-between gap-3 py-2 min-h-[44px]">
        <span className="min-w-0">
          <span className="block text-sm font-bold text-red-600">إذن المنبهات الدقيقة مش مفعّل</span>
          <span className="block text-xs text-text-muted">
            الأذان الكامل محتاجه عشان يرن في معاده بالظبط — لحد ما تفعّله
            هيوصلك تنبيه أذان عادي بدل الصوت الكامل
          </span>
        </span>
        <button
          type="button"
          className="min-h-[44px] px-4 rounded-xl bg-primary text-primary-fg text-sm font-black cursor-pointer shrink-0"
          onClick={() => void openExactAdhanSettings()}
        >
          تفعيل
        </button>
      </div>
    )}
    {native && settings.fullAdhanEnabled && fullScreenGranted === false && (
      <div className="flex items-center justify-between gap-3 py-2 min-h-[44px]">
        <span className="min-w-0">
          <span className="block text-sm font-bold text-red-600">إذن شاشة الأذان الكاملة مش مفعّل</span>
          <span className="block text-xs text-text-muted">
            أندرويد محتاج الإذن ده عشان شاشة الأذان تفتح والشاشة مقفولة —
            من غيره هيوصلك تنبيه عائم بس ومش هتفتح الشاشة
          </span>
        </span>
        <button
          type="button"
          className="min-h-[44px] px-4 rounded-xl bg-primary text-primary-fg text-sm font-black cursor-pointer shrink-0"
          onClick={() => void openFullScreenAdhanSettings()}
        >
          تفعيل
        </button>
      </div>
    )}
    <Row label="المدينة">
      <select
        aria-label="المدينة"
        className="min-h-[44px] rounded-lg border border-surface-border bg-surface px-2 text-sm"
        value={settings.cityId}
        onChange={(e) => updateWorshipSettings({ cityId: e.target.value })}
      >
        {EGYPTIAN_CITIES.map((c) => (
          <option key={c.id} value={c.id}>{c.nameAr}</option>
        ))}
      </select>
    </Row>
    <Row label="العصر">
      <select
        aria-label="طريقة حساب العصر"
        className="min-h-[44px] rounded-lg border border-surface-border bg-surface px-2 text-sm"
        value={settings.asrMethod}
        onChange={(e) => updateWorshipSettings({ asrMethod: e.target.value as 'shafi' | 'hanafi' })}
      >
        <option value="shafi">شافعي (الجمهور)</option>
        <option value="hanafi">حنفي</option>
      </select>
    </Row>
    <Row label="تنبيه الأذان">
      <Toggle label="تنبيه الأذان" on={settings.adhanEnabled}
        onChange={(v) => toggleNotif({ adhanEnabled: v }, v)} />
    </Row>
    {isWorshipNativeAvailable() && (
      <Row label="الأذان كامل بصوت مؤذن">
        <Toggle label="الأذان كامل" on={settings.fullAdhanEnabled}
          onChange={(v) => toggleNotif({ fullAdhanEnabled: v }, v)} />
      </Row>
    )}
    <Row label="تنبيه قبل الصلاة">
      <span className="flex items-center gap-2">
        <select
          aria-label="دقائق قبل الصلاة"
          className="min-h-[44px] rounded-lg border border-surface-border bg-surface px-2 text-sm"
          value={settings.beforePrayerMinutes}
          onChange={(e) => updateWorshipSettings({ beforePrayerMinutes: Number(e.target.value) })}
        >
          {[5, 10, 15, 20, 30].map((m) => <option key={m} value={m}>{m} دقيقة</option>)}
        </select>
        <Toggle label="تنبيه قبل الصلاة" on={settings.beforePrayerEnabled}
          onChange={(v) => toggleNotif({ beforePrayerEnabled: v }, v)} />
      </span>
    </Row>
    <Row label="أذكار دورية">
      <span className="flex items-center gap-2">
        <select
          aria-label="كل كام دقيقة"
          className="min-h-[44px] rounded-lg border border-surface-border bg-surface px-2 text-sm"
          value={settings.azkarIntervalMinutes}
          onChange={(e) => updateWorshipSettings({ azkarIntervalMinutes: Number(e.target.value) })}
        >
          {[5, 10, 15, 20, 30].map((m) => <option key={m} value={m}>كل {m} دقيقة</option>)}
        </select>
        <Toggle label="أذكار دورية" on={settings.azkarEnabled}
          onChange={(v) => toggleNotif({ azkarEnabled: v }, v)} />
      </span>
    </Row>
    <Row label="ساعات الأذكار">
      <span className="flex items-center gap-1 text-sm">
        <select aria-label="من ساعة" className="min-h-[44px] rounded-lg border border-surface-border bg-surface px-1"
          value={settings.azkarStartHour}
          onChange={(e) => updateWorshipSettings({ azkarStartHour: Number(e.target.value) })}>
          {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}:00</option>)}
        </select>
        <span>إلى</span>
        <select aria-label="إلى ساعة" className="min-h-[44px] rounded-lg border border-surface-border bg-surface px-1"
          value={settings.azkarEndHour}
          onChange={(e) => updateWorshipSettings({ azkarEndHour: Number(e.target.value) })}>
          {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}:00</option>)}
        </select>
      </span>
    </Row>
    <Row label="وضع الهدوء">
      {quiet ? (
        <button type="button" className={`${iconBtn} px-3 text-sm font-bold text-text-main`} onClick={() => clearQuiet()}>
          إلغاء الهدوء
        </button>
      ) : (
        <span className="flex gap-1">
          {[30, 60, 120].map((m) => (
            <button key={m} type="button" className={`${iconBtn} px-2 text-xs font-bold text-text-main`}
              onClick={() => setQuietForMinutes(m)}>
              {m === 120 ? 'ساعتين' : m === 60 ? 'ساعة' : 'نص ساعة'}
            </button>
          ))}
        </span>
      )}
    </Row>
    <Row label="منبه السحور (رمضان)">
      <span className="flex items-center gap-2">
        <select
          aria-label="دقائق قبل الفجر"
          className="min-h-[44px] rounded-lg border border-surface-border bg-surface px-2 text-sm"
          value={settings.sahoorMinutesBeforeFajr}
          onChange={(e) => updateWorshipSettings({ sahoorMinutesBeforeFajr: Number(e.target.value) })}
        >
          {[15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>قبل الفجر بـ{m} دقيقة</option>)}
        </select>
        <Toggle label="منبه السحور" on={settings.sahoorEnabled}
          onChange={(v) => toggleNotif({ sahoorEnabled: v }, v)} />
      </span>
    </Row>
    {/* Pass4 P3-5: no "draw over other apps" row here — no adhan
        code uses SYSTEM_ALERT_WINDOW (AdhanActivity launches via
        full-screen intent, row above). The overlay grant belongs
        to the lesson timer and already has its row in notification
        settings; promising it for the adhan sent Abdo into a
        sensitive-permission screen for no effect. */}
  </div>
  );
};

/** Arabic short label for a date chip: النهاردة / إمبارح / weekday + d/m. */
function dateChipLabel(key: string, todayKey: string): string {
  if (key === todayKey) return 'النهاردة';
  if (key === shiftDateKey(todayKey, -1)) return 'إمبارح';
  const d = new Date(`${key}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat('ar-EG', { weekday: 'short', timeZone: 'UTC' }).format(d);
  return `${weekday} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`;
}

/**
 * Daily checklist on the shared raceTracker store — the exact items and
 * scoring the race uses (prayers cycle: not done -> on time -> late).
 */
const DayChecklist: React.FC<{
  store: RaceStore;
  dayKey: string;
  applyRacePatch: (dayKey: string, fn: Parameters<typeof patchRaceDay>[2]) => void;
}> = ({ store, dayKey, applyRacePatch }) => {
  const day = store[dayKey];
  const fri = isFridayKey(dayKey);
  const itemOn = [
    ...RACE_ITEM_NAMES.slice(0, 5).map((_, i) => (day?.p[i] ?? 0) > 0),
    !!((day?.a ?? 0) & 1), !!((day?.a ?? 0) & 2), !!day?.q, !!day?.t,
  ];
  const patch = (fn: Parameters<typeof patchRaceDay>[2]) =>
    applyRacePatch(dayKey, fn);
  const toggleItem = (i: number) => {
    if (i < 5) patch((d) => { const p = [...d.p]; p[i] = ((p[i] ?? 0) + 1) % 3; return { ...d, p }; });
    else if (i === 5) patch((d) => ({ ...d, a: d.a ^ 1 }));
    else if (i === 6) patch((d) => ({ ...d, a: d.a ^ 2 }));
    else if (i === 7) patch((d) => ({ ...d, q: d.q ? 0 : 1 }));
    else patch((d) => ({ ...d, t: d.t ? 0 : 1 }));
  };

  return (
    <div className="grid grid-cols-3 gap-2">
      {RACE_ITEM_NAMES.map((label, i) => (
        <button
          key={label}
          type="button"
          aria-pressed={itemOn[i]}
          onClick={() => toggleItem(i)}
          className={`min-h-[44px] rounded-xl border text-xs font-bold cursor-pointer flex flex-col items-center justify-center gap-0.5 ${itemOn[i] ? selectedFill : 'border-surface-border text-text-main'}`}
        >
          <span>{label}</span>
          {i < 5 && (day?.p[i] ?? 0) === 2 && <span className="text-[10px]">متأخرة</span>}
          {i < 5 && (day?.p[i] ?? 0) === 1 && <span className="text-[10px]">في وقتها</span>}
        </button>
      ))}
      {fri && (
        <button
          type="button"
          aria-pressed={!!day?.k}
          onClick={() => patch((d) => ({ ...d, k: d.k ? 0 : 1 }))}
          className={`min-h-[44px] rounded-xl border text-xs font-bold cursor-pointer ${day?.k ? selectedFill : 'border-surface-border text-text-main'}`}
        >
          سورة الكهف
        </button>
      )}
      <button
        type="button"
        aria-pressed={!!day?.f}
        onClick={() => patch((d) => ({ ...d, f: d.f ? 0 : 1 }))}
        className={`min-h-[44px] rounded-xl border text-xs font-bold cursor-pointer ${day?.f ? 'bg-primary-soft text-primary border-primary-border' : 'border-surface-border text-text-muted'}`}
      >
        صايم (من غير نقاط)
      </button>
    </div>
  );
};

/**
 * Tracker (screenshot bottom): date chips for the last 7 days, daily
 * checklist below. Same raceTracker store the race scores from, so
 * marking here moves the race points/board immediately.
 */
const TrackerSection: React.FC<{
  store: RaceStore;
  applyRacePatch: (dayKey: string, fn: Parameters<typeof patchRaceDay>[2]) => void;
  todayKey: string;
}> = ({ store, applyRacePatch, todayKey }) => {
  const [selKey, setSelKey] = useState(todayKey);
  const days = Array.from({ length: 7 }, (_, i) => shiftDateKey(todayKey, -i));
  const score = raceDayScore(store[selKey], selKey);
  const max = raceDayMax(selKey);

  return (
    <div className={`${card} space-y-3`}>
      <div className="flex gap-1.5 overflow-x-auto pb-1 scroll-fade-x" role="tablist" aria-label="اليوم">
        {days.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={selKey === key}
            onClick={() => setSelKey(key)}
            className={`min-h-[44px] shrink-0 px-3 rounded-full border text-xs font-black cursor-pointer ${selKey === key ? selectedFill : 'border-surface-border text-text-main'}`}
          >
            {dateChipLabel(key, todayKey)}
          </button>
        ))}
      </div>
      <div className="text-center">
        <span className="text-sm font-black text-text-main">{dateChipLabel(selKey, todayKey)} · </span>
        <span className="text-2xl font-black text-primary">{score} / {max}</span>
      </div>
      <DayChecklist store={store} dayKey={selKey} applyRacePatch={applyRacePatch} />
    </div>
  );
};

/**
 * Worship race: points + er4's shared board, so Abdo races Emad from
 * Gluck while Emad stays in er4. The daily checklist itself lives in
 * the Tracker section above (same store, same scoring: 9, Friday 10
 * with Al-Kahf; fasting shown, 0 points).
 */
const RaceSection: React.FC<{
  store: RaceStore;
  applyRace: (next: RaceStore) => void;
  todayKey: string;
}> = ({ store, todayKey }) => {
  const [name, setName] = useState(() => loadRaceName());
  const [draft, setDraft] = useState('');
  const [board, setBoard] = useState<BoardResponse | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'today' | 'week' | 'total'>('week');
  const prevNameRef = useRef('');

  const storeRef = useRef(store);
  storeRef.current = store;
  // Pass3 P2-5: only the LATEST sync may write board/offline/busy —
  // overlapping 30s/manual syncs let a slow older response overwrite
  // a fresher board and switch busy off early.
  const syncSeqRef = useRef(0);
  const sync = async (current: RaceStore, who: string) => {
    if (!who) return;
    const seq = ++syncSeqRef.current;
    setBusy(true);
    try {
      const pushed = await pushRaceBoard(current, who, prevNameRef.current).catch(() => false);
      // Review20 P3-15: only forget the old name once the rename push
      // actually landed; a failed push retries on the next sync.
      if (pushed) prevNameRef.current = '';
      const data = await fetchRaceBoard(who);
      if (seq !== syncSeqRef.current) return;
      setBoard(data);
      setOffline(!pushed);
    } catch {
      if (seq === syncSeqRef.current) setOffline(true);
    } finally {
      if (seq === syncSeqRef.current) setBusy(false);
    }
  };

  useEffect(() => {
    if (!name) return;
    // Review20 P2-8: sync the in-memory store, never loadRaceStore()
    // (a quota-failed save left storage stale and the 30s sync used
    // to overwrite the board with the old scores).
    void sync(storeRef.current, name);
    const id = window.setInterval(() => void sync(storeRef.current, name), 30000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  if (!name) {
    return (
      <div className={`${card} space-y-3 text-center`}>
        <Trophy className="w-8 h-8 mx-auto text-primary" />
        <div className="text-sm font-black text-text-main">سباق العبادة مع عماد</div>
        <p className="text-xs text-text-muted">
          اكتب اسمك في السباق (زي ما هو عند عماد عشان متبقاش صفين)، وعلّم كل يوم من المتابعة:
          5 صلوات + أذكار + قرآن + تسبيح = 9، والكهف الجمعة = 10.
        </p>
        <input
          className="w-full min-h-[44px] rounded-lg border border-surface-border bg-surface px-3 text-center"
          value={draft}
          maxLength={20}
          placeholder="بودا"
          aria-label="اسمك في السباق"
          onChange={(e) => setDraft(e.target.value)}
        />
        <button
          type="button"
          disabled={!draft.trim()}
          className="w-full min-h-[44px] rounded-xl bg-primary text-primary-fg font-black cursor-pointer disabled:opacity-50"
          onClick={() => setName(saveRaceName(draft))}
        >
          ادخل السباق
        </button>
      </div>
    );
  }

  const meKey = board?.me || racePid();
  const mineLocal: BoardPlayer = {
    pid: meKey, name, today: raceDayScore(store[todayKey], todayKey),
    week: 0, total: 0, seen: Date.now(), mask: raceMask(store[todayKey]),
  };
  const players = (board?.players ?? []).map((p) =>
    p.pid === meKey ? { ...p, today: mineLocal.today, mask: mineLocal.mask, name } : p);
  if (!players.some((p) => p.pid === meKey)) {
    players.push({ ...mineLocal, week: mineLocal.today, total: mineLocal.today });
  }
  const ranked = [...players].sort(
    (a, b) => (b[tab] - a[tab]) || (b.today - a.today) || a.name.localeCompare(b.name),
  );

  return (
    <div className="space-y-3">
      <div className={`${card} text-center space-y-1`}>
        <div className="text-sm font-black text-text-main">سباق العبادة · نقاط النهاردة</div>
        <div className="text-2xl font-black text-primary">
          {mineLocal.today} / {raceDayMax(todayKey)}
        </div>
        <div className="text-xs text-text-muted">علّم من المتابعة، والنقاط بتتحسب هنا على طول</div>
      </div>

      <div className={card}>
        <div className="flex gap-2 mb-2">
          {([['today', 'النهاردة'], ['week', 'الأسبوع'], ['total', 'الكل']] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setTab(id)}
              className={`flex-1 min-h-[44px] rounded-xl border text-sm font-black cursor-pointer ${tab === id ? selectedFill : 'border-surface-border text-text-main'}`}>
              {label}
            </button>
          ))}
          {/* Pass6 P3-2: aria-disabled, NOT disabled — tapping (or
              the 30s auto-sync) set busy and disabled the focused
              button, dropping keyboard/SR focus to <body>. */}
          <button type="button" aria-label="تحديث اللوحة"
            aria-disabled={busy || undefined}
            className={`${iconBtn} ${busy ? 'opacity-50 cursor-default' : ''}`}
            onClick={() => { if (!busy) void sync(store, name); }}>
            <RefreshCw className={`w-5 h-5 ${busy ? 'animate-spin' : ''}`} />
          </button>
        </div>
        <div className="space-y-2">
          {ranked.map((p, i) => {
            const done = board?.show && typeof p.mask === 'number'
              ? RACE_ITEM_NAMES.filter((_, j) => ((p.mask as number) >> j) & 1) : [];
            const left = board?.show && typeof p.mask === 'number'
              ? RACE_ITEM_NAMES.filter((_, j) => !(((p.mask as number) >> j) & 1)) : [];
            return (
              <div key={p.pid}
                className={`rounded-xl border p-2 ${p.pid === meKey ? 'border-primary bg-primary-soft' : 'border-surface-border'}`}>
                <div className="flex items-center gap-2">
                  <span className="font-black text-text-muted w-6 text-center">{i + 1}</span>
                  <span className="flex-1 font-black text-text-main">{p.name}</span>
                  <span className="font-black text-primary">
                    {p[tab]}{tab === 'today' ? ` / ${raceDayMax(todayKey)}` : ''}
                  </span>
                </div>
                {done.length > 0 && (
                  <div className="text-xs text-text-muted mt-1">عمل: {done.join(' · ')}</div>
                )}
                {left.length > 0 && (
                  <div className="text-xs text-text-muted">ناقص: {left.join(' · ')}</div>
                )}
              </div>
            );
          })}
        </div>
        {offline && (
          <p className="text-xs text-text-muted text-center mt-2">
            مفيش نت دلوقتي — نقاطك محفوظة وهتتبعت لوحدها
          </p>
        )}
        <div className="flex items-center gap-2 mt-3">
          <input
            className="flex-1 min-h-[44px] rounded-lg border border-surface-border bg-surface px-3 text-sm"
            defaultValue={name}
            maxLength={20}
            aria-label="اسمك في السباق"
            onBlur={(e) => {
              const next = saveRaceName(e.target.value);
              if (next !== name) {
                // Review20 P3-15: clearing the name leaves the race in
                // UI too (was: storage cleared, page still "racing").
                prevNameRef.current = next ? name : '';
                setName(next);
              }
            }}
          />
          <span className="text-xs text-text-muted">اسمك في اللوحة</span>
        </div>
      </div>
    </div>
  );
};

/**
 * Hisn al-Muslim: category chips (morning/evening + daily duas), tap
 * counter per text. Morning/evening progress persists via azkarProgress
 * (feeds the race azkar bits); other categories count for the session.
 */
const HisnSection: React.FC<{
  onAzkarProgress?: (progress: AzkarProgress) => void;
}> = ({ onAzkarProgress }) => {
  // Cairo hour (P3-12), not device-local.
  const hour = Math.floor(cairoMinutesOfDay() / 60);
  const [categoryId, setCategoryId] = useState(hour >= 12 ? 'evening' : 'morning');
  const [progress, setProgress] = useState<AzkarProgress>(() => loadAzkarProgress());
  const [sessionCounts, setSessionCounts] = useState<Record<string, number>>({});
  const category = getHisnCategory(categoryId) ?? HISN_CATEGORIES[0];
  const period = category.period;

  const applyProgress = (next: AzkarProgress) => {
    setProgress(next);
    saveAzkarProgress(next);
    onAzkarProgress?.(next);
  };

  // Review20 P3-10: TTS must not keep talking after leaving the
  // section or switching category.
  useEffect(() => () => {
    try { window.speechSynthesis?.cancel(); } catch { /* no TTS */ }
  }, [categoryId]);

  const speak = (text: string) => {
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ar-EG';
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch { /* TTS unavailable */ }
  };

  const countOf = (id: string): number =>
    period ? azkarCount(progress, period, id) : (sessionCounts[id] ?? 0);

  const tap = (id: string, repeat: number) => {
    // Pass5 P3-4: done items ignore taps (aria-disabled, not
    // disabled — see the button below); no save/progress churn.
    if (countOf(id) >= repeat) return;
    // Midnight guard (P2-6): never increment yesterday's record.
    const base = progress.date === cairoDateKey() ? progress : loadAzkarProgress();
    if (period) applyProgress(incrementAzkar(base, period, id));
    else setSessionCounts((prev) => ({ ...prev, [id]: Math.min((prev[id] ?? 0) + 1, repeat) }));
  };

  const reset = () => {
    if (period) applyProgress(resetAzkarProgress(progress, period));
    else setSessionCounts((prev) => {
      const next = { ...prev };
      category.items.forEach((z) => { delete next[z.id]; });
      return next;
    });
  };

  const doneCount = category.items.filter((z) => countOf(z.id) >= z.repeat).length;
  const percent = category.items.length
    ? Math.round((doneCount / category.items.length) * 100) : 0;

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1 scroll-fade-x" role="tablist" aria-label="حصن المسلم">
        {HISN_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={categoryId === c.id}
            onClick={() => setCategoryId(c.id)}
            className={`min-h-[44px] shrink-0 px-3 rounded-full border text-xs font-black cursor-pointer flex items-center gap-1 ${categoryId === c.id ? selectedFill : 'border-surface-border text-text-main'}`}
          >
            {c.id === 'morning' && <Sunrise className="w-4 h-4" />}
            {c.id === 'evening' && <Sunset className="w-4 h-4" />}
            {c.title}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-center gap-2">
        <span className="text-sm font-bold text-text-main">
          {category.title} · {doneCount}/{category.items.length} ({percent}%)
        </span>
        <button type="button" aria-label="تصفير" title="تصفير" onClick={reset} className={iconBtn}>
          <RotateCcw className="w-5 h-5" />
        </button>
      </div>
      {category.items.map((z) => {
        const count = countOf(z.id);
        const done = count >= z.repeat;
        return (
          <div key={z.id} className={`${card} ${done ? 'opacity-70' : ''}`}>
            <div className="flex items-start justify-between gap-2">
              <span className="text-sm font-black text-text-main">{z.title}</span>
              <button type="button" aria-label={`اسمع ${z.title}`} className={iconBtn}
                onClick={() => speak(z.text)}>
                <Volume2 className="w-4 h-4" />
              </button>
            </div>
            <p className="text-base leading-8 text-text-main my-2">{z.text}</p>
            {z.virtue && <p className="text-xs text-text-muted mb-2">{z.virtue}</p>}
            {/* Pass5 P3-4: aria-disabled, NOT disabled — the tap
                reaching `repeat` used to disable the focused
                button, dropping keyboard/SR focus to <body> in a
                ~30-item list and making the "— خلص" label
                unreachable. Focus and tab stop now stay put;
                tap() ignores done items. */}
            <button
              type="button"
              aria-disabled={done || undefined}
              aria-label={`${z.title}: ${count} من ${z.repeat}${done ? ' — خلص' : ''}`}
              onClick={() => tap(z.id, z.repeat)}
              className={`w-full min-h-[44px] rounded-xl font-black flex items-center justify-center gap-2 ${done ? 'bg-primary-soft text-primary cursor-default' : 'bg-primary text-primary-fg cursor-pointer'}`}
            >
              {done ? <Check className="w-5 h-5" /> : null}
              {count} / {z.repeat}
            </button>
          </div>
        );
      })}
    </div>
  );
};

/**
 * Tasbih counter: phrase chips, target 33/100/free, big tap counter,
 * reset, daily total (tiny localStorage record). Reaching 33 today
 * feeds the race tasbih bit via onRaceBit.
 */
const TasbihSection: React.FC<{ onRaceBit: () => void }> = ({ onRaceBit }) => {
  const [state, setState] = useState<TasbihState>(() => loadTasbih());
  const phrase = tasbihPhrase(state);
  const roundDone = isTasbihRoundDone(state);

  const apply = (next: TasbihState) => {
    setState(next);
    saveTasbih(next);
  };

  const tap = () => {
    // Midnight guard (P2-6): normalize zeroes yesterday's total, so
    // one post-midnight tap can't earn today's race bit unearned.
    const { state: next } = tapTasbih(normalizeTasbih(state));
    apply(next);
    if (tasbihFeedsRace(next)) onRaceBit();
    try { navigator.vibrate?.(isTasbihRoundDone(next) ? [40, 60, 40] : 10); } catch { /* no vibrate */ }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="ذكر التسبيح">
        {TASBIH_PHRASES.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={state.phraseId === p.id}
            onClick={() => apply(setTasbihPhrase(normalizeTasbih(state), p.id))}
            className={`min-h-[44px] px-3 rounded-full border text-sm font-black cursor-pointer ${state.phraseId === p.id ? selectedFill : 'border-surface-border text-text-main'}`}
          >
            {p.text}
          </button>
        ))}
      </div>

      <div className="flex gap-2" role="tablist" aria-label="هدف التسبيح">
        {TASBIH_TARGETS.map((t: TasbihTarget) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={state.target === t}
            onClick={() => apply(setTasbihTarget(normalizeTasbih(state), t))}
            className={`flex-1 min-h-[44px] rounded-xl border text-sm font-black cursor-pointer ${state.target === t ? selectedFill : 'border-surface-border text-text-main'}`}
          >
            {t === 0 ? 'حر' : t}
          </button>
        ))}
        <button type="button" aria-label="تصفير العدّاد" title="تصفير"
          onClick={() => apply(resetTasbihRound(normalizeTasbih(state)))} className={iconBtn}>
          <RotateCcw className="w-5 h-5" />
        </button>
      </div>

      {/* Pass4 P3-7: no aria-label — it overrode the content, so the
          count/target inside was never announced while tapping. The
          accessible name now comes from phrase + count + target. */}
      <button
        type="button"
        onClick={tap}
        className={`w-full rounded-2xl border p-6 text-center cursor-pointer shadow-2xs active:scale-[0.99] transition-transform ${roundDone ? 'bg-primary text-primary-fg border-primary' : 'bg-primary-soft border-primary-border text-text-main'}`}
      >
        <span className="block text-2xl font-black leading-10">{phrase.text}</span>
        <span className={`block text-6xl font-black my-3 ${roundDone ? '' : 'text-primary'}`}>
          {state.count}
        </span>
        <span className={`block text-sm font-bold ${roundDone ? 'opacity-80' : 'text-text-muted'}`}>
          {roundDone
            ? 'خلصت الجولة — دوس تبدأ جولة جديدة'
            : state.target > 0 ? `من ${state.target} — دوس للعدّ` : 'عدّ حر — دوس للعدّ'}
        </span>
      </button>

      <div className={`${card} text-center text-sm font-bold text-text-main`}>
        مجموع النهاردة: <span className="text-primary font-black">{state.total}</span>
        {tasbihFeedsRace(state) && <span className="text-text-muted"> · نقطة التسبيح اتحسبت في المتابعة</span>}
      </div>
    </div>
  );
};

const QuranSection: React.FC<{ onQuranRead?: () => void }> = ({ onQuranRead }) => {
  const [reading, setReading] = useState<QuranReadingState>(() => loadQuranReadingState());
  const [surah, setSurah] = useState(() => globalToSurahAyah(currentGlobalAyah(loadQuranReadingState())).surah);
  const [ayahs, setAyahs] = useState<QuranAyah[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [verse, setVerse] = useState<QuranAyah | null>(null);
  const [verseError, setVerseError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playingGlobal, setPlayingGlobal] = useState<number | null>(null);
  const [audioError, setAudioError] = useState('');
  // Pass5 P3-4: the roving tab stop follows arrow-key focus, so
  // Tab away + Shift+Tab back returns to the ayah the user had
  // arrowed to, not the current/first ayah.
  const [focusedAyah, setFocusedAyah] = useState<number | null>(null);

  const stopAudio = () => {
    const audio = audioRef.current;
    if (audio) {
      try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch { /* noop */ }
    }
    setPlaying(false);
    setPlayingGlobal(null);
  };
  // Review20 P3-10: audio stops on unmount (section/tab switch).
  useEffect(() => () => {
    const audio = audioRef.current;
    if (audio) {
      try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch { /* noop */ }
    }
  }, []);

  const progress = useMemo(() => khatmaProgress(reading), [reading]);
  const current = currentGlobalAyah(reading);
  const currentRef = globalToSurahAyah(current);
  const currentInBrowsedSurah = ayahs.some((x) => x.globalAyah === current);

  const applyReading = (next: QuranReadingState) => {
    setReading(next);
    saveQuranReadingState(next);
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    setFocusedAyah(null);
    fetchSurahAyahs(surah)
      .then((res) => { if (alive) setAyahs(res.ayahs); })
      .catch((e) => { if (alive) setError(e?.message || 'تعذر تحميل السورة'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [surah, reloadKey]);

  useEffect(() => {
    let alive = true;
    // Pass3 P3-3: clear the previous ayah immediately — it used to
    // stay under the NEW surah/ayah heading until the fetch landed.
    setVerse(null);
    setVerseError('');
    fetchAyah(current)
      .then((a) => { if (alive) setVerse(a); })
      .catch((e) => {
        // Review20 P3-11: failure is shown with retry; the mark-read
        // card below stays instead of silently vanishing.
        if (alive) { setVerse(null); setVerseError(e?.message || 'تعذر تحميل الآية'); }
      });
    return () => { alive = false; };
  }, [current, reloadKey]);

  const toggleAudio = (global: number) => {
    if (!audioRef.current) audioRef.current = new Audio();
    const audio = audioRef.current;
    if (playing && playingGlobal === global) {
      audio.pause();
      setPlaying(false);
      return;
    }
    setAudioError('');
    // Pass2 P3: resume the same ayah where it paused instead of
    // resetting src (which restarted it from the beginning).
    const resuming = playingGlobal === global && audio.src
      && audio.currentTime > 0 && !audio.ended;
    if (!resuming) {
      audio.src = ayahAudioUrl(global);
      setPlayingGlobal(global);
    }
    audio.onended = () => { setPlaying(false); setPlayingGlobal(null); };
    audio.onerror = () => {
      setPlaying(false);
      setAudioError('تعذر تشغيل التلاوة — اتأكد من النت وحاول تاني');
    };
    void audio.play()
      .then(() => setPlaying(true))
      .catch(() => {
        setPlaying(false);
        setAudioError('تعذر تشغيل التلاوة — اتأكد من النت وحاول تاني');
      });
  };

  const markRead = () => {
    // Pass6 P3-2: ignore taps while the ayah loads (the button is
    // aria-disabled then, not disabled — see below).
    if (!verse && !verseError) return;
    stopAudio();
    // Midnight-normalize first (P2-6) so daily count is today's.
    const next = markAyahRead(normalizeQuranReadingState(reading));
    applyReading(next);
    onQuranRead?.();
    // Follow the current ayah across a surah boundary (P3-16).
    const nextSurah = globalToSurahAyah(currentGlobalAyah(next)).surah;
    if (nextSurah !== surah) setSurah(nextSurah);
  };

  const jumpToAyah = async (global: number) => {
    // Review20 P3-16 + pass2 P2-6: confirm any backward jump with the
    // in-app dialog (window.confirm can be swallowed in the WebView
    // and is banned since the seventh review).
    if (global - 1 < reading.lastReadGlobal) {
      const ok = await inAppConfirm(
        'ده هيرجع موضع الختمة لورا للآية دي. متأكد؟',
      );
      if (!ok) return;
    }
    stopAudio();
    applyReading(setCurrentAyah(normalizeQuranReadingState(reading), global));
  };

  return (
    <div className="space-y-3">
      <div className={`${card} text-center space-y-1`}>
        <div className="text-sm font-black text-text-main">
          الختمة: {progress.percent}% · صفحة {progress.currentPageApprox} تقريبًا · ختمات {reading.khatmas}
        </div>
        <div className="text-xs text-text-muted">
          آخر موضع: سورة {SURAHS[currentRef.surah - 1]?.nameArabic} آية {currentRef.ayah} · قرأت اليوم {progress.dailyCount} آية
        </div>
        {verse ? (
          <p className="text-xl leading-10 text-text-main py-2">{verse.text}</p>
        ) : verseError ? (
          <div className="py-2 space-y-2">
            <p className="text-sm text-red-600">{verseError}</p>
            <button type="button"
              className="min-h-[44px] px-4 rounded-xl border border-surface-border font-black cursor-pointer"
              onClick={() => setReloadKey((k) => k + 1)}>
              حاول تاني
            </button>
          </div>
        ) : (
          <p className="text-sm text-text-muted py-2">بيحمّل الآية…</p>
        )}
        <div className="flex gap-2 justify-center">
          <button type="button" aria-label="تلاوة الآية" className={iconBtn}
            onClick={() => toggleAudio(current)}>
            {playing && playingGlobal === current ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
          </button>
          {/* Pass6 P3-2: aria-disabled while loading, NOT disabled
              — every «قرأتها» advance clears verse until the fetch
              lands, which disabled the focused button each ayah
              and dropped keyboard focus to <body>. markRead()
              ignores taps in that state; focus stays put. */}
          <button type="button"
            aria-disabled={(!verse && !verseError) || undefined}
            className={`min-h-[44px] px-4 rounded-xl bg-primary text-primary-fg font-black flex items-center gap-2 ${!verse && !verseError ? 'opacity-50 cursor-default' : 'cursor-pointer'}`}
            onClick={markRead}>
            <Check className="w-5 h-5" /> قرأتها — الآية اللي بعدها
          </button>
        </div>
        {audioError && <p className="text-sm text-red-600 pt-2">{audioError}</p>}
      </div>

      <div className="flex items-center gap-2">
        <button type="button" aria-label="السورة اللي قبلها" className={iconBtn}
          onClick={() => { stopAudio(); setSurah((s) => Math.max(1, s - 1)); }}>
          <ChevronRight className="w-5 h-5" />
        </button>
        <select
          aria-label="اختر سورة"
          className="flex-1 min-h-[44px] rounded-lg border border-surface-border bg-surface px-2 text-sm"
          value={surah}
          onChange={(e) => { stopAudio(); setSurah(Number(e.target.value)); }}
        >
          {SURAHS.map((s) => (
            <option key={s.number} value={s.number}>
              {s.number}. {s.nameArabic} ({s.ayahCount} آية)
            </option>
          ))}
        </select>
        <button type="button" aria-label="السورة اللي بعدها" className={iconBtn}
          onClick={() => { stopAudio(); setSurah((s) => Math.min(114, s + 1)); }}>
          <ChevronLeft className="w-5 h-5" />
        </button>
      </div>

      <div className={card}>
        {loading && <p className="text-sm text-text-muted text-center py-4">بيحمّل…</p>}
        {error && (
          <div className="text-center py-4 space-y-2">
            <p className="text-sm text-red-600">{error}</p>
            <button type="button"
              className="min-h-[44px] px-4 rounded-xl border border-surface-border font-black cursor-pointer"
              onClick={() => setReloadKey((k) => k + 1)}>
              حاول تاني
            </button>
          </div>
        )}
        {/* Pass4 P3-7: roving tabindex — every ayah used to be a
            tab stop (Al-Baqarah = 286). One stop (current ayah,
            else the first); arrow keys move between ayahs
            (RTL: ArrowLeft = next, ArrowRight = previous).
            Pass5 P3-4: the stop follows focus (onFocus below). */}
        {!loading && !error && (
          <p className="text-xl leading-[2.2] text-text-main text-justify">
            {ayahs.map((a, idx) => (
              <button
                key={a.globalAyah}
                type="button"
                tabIndex={(focusedAyah !== null
                    && ayahs.some((x) => x.globalAyah === focusedAyah)
                    ? a.globalAyah === focusedAyah
                    : a.globalAyah === current
                      || (!currentInBrowsedSurah && idx === 0)) ? 0 : -1}
                className="cursor-pointer hover:bg-primary-soft rounded px-0.5"
                title="حفظ الموضع هنا"
                onFocus={() => setFocusedAyah(a.globalAyah)}
                onClick={() => void jumpToAyah(a.globalAyah)}
                onKeyDown={(e) => {
                  const delta = e.key === 'ArrowLeft' ? 1
                    : e.key === 'ArrowRight' ? -1 : 0;
                  if (!delta && e.key !== 'Home' && e.key !== 'End') return;
                  e.preventDefault();
                  const buttons = e.currentTarget.parentElement
                    ?.querySelectorAll<HTMLButtonElement>('button');
                  if (!buttons?.length) return;
                  const target = e.key === 'Home' ? 0
                    : e.key === 'End' ? buttons.length - 1
                    : Math.min(buttons.length - 1, Math.max(0, idx + delta));
                  buttons[target]?.focus();
                }}
              >
                {a.text} <span className="text-primary text-sm">﴿{a.ayah}﴾</span>{' '}
              </button>
            ))}
          </p>
        )}
      </div>
    </div>
  );
};
