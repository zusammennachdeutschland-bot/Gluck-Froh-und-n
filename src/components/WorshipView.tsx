import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MoonStar, Sunrise, Sunset, BookOpen, Play, Pause, Check, RotateCcw,
  Volume2, Bell, BellOff, ChevronLeft, ChevronRight, Trophy, RefreshCw,
  ListChecks, ShieldCheck, CircleDot, Settings,
} from 'lucide-react';
import {
  EGYPTIAN_CITIES, formatCountdown, formatPrayerTimeAr, getCityById,
  getHijriDate, getNextPrayer, getPrayerTimesForDate,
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
  saveQuranReadingState, setCurrentAyah, type QuranAyah, type QuranReadingState,
} from '../services/worship/quranService';
import {
  checkAdhanOverlayPermission, isWorshipNativeAvailable, openAdhanOverlaySettings,
} from '../services/worship/adhanNative';
import {
  RACE_ITEM_NAMES, cairoDateKey, fetchRaceBoard, isFridayKey, loadRaceName,
  loadRaceStore, patchRaceDay, pushRaceBoard, raceDayMax, raceDayScore,
  raceMask, racePid, saveRaceName, saveRaceStore, shiftDateKey,
  type BoardPlayer, type BoardResponse, type RaceStore,
} from '../services/worship/raceTracker';
import {
  TASBIH_PHRASES, TASBIH_TARGETS, isTasbihRoundDone, loadTasbih,
  resetTasbihRound, saveTasbih, setTasbihPhrase, setTasbihTarget,
  tapTasbih, tasbihFeedsRace, tasbihPhrase, type TasbihState, type TasbihTarget,
} from '../services/worship/tasbih';
import { consumeWorshipSection, type WorshipSection } from '../services/worship/worshipNav';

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
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.on}
      aria-label={props.label}
      onClick={() => props.onChange(!props.on)}
      className={`w-12 h-7 min-h-[44px] rounded-full relative shrink-0 cursor-pointer ${props.on ? 'bg-primary' : 'bg-surface-border'}`}
    >
      <span
        className={`absolute top-1/2 -translate-y-1/2 w-5 h-5 rounded-full shadow transition-all ${props.on ? 'bg-primary-fg' : 'bg-surface'}`}
        style={{ insetInlineStart: props.on ? 24 : 4 }}
      />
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
  const [, setTick] = useState(0);

  useEffect(() => subscribeWorshipSettings(setSettings), []);
  useEffect(() => {
    const id = window.setInterval(() => setTick((v) => v + 1), 30000);
    return () => window.clearInterval(id);
  }, []);

  const todayKey = cairoDateKey();

  /**
   * One shared race-tracker store for Tracker + Race + Tasbih: marking in
   * the tracker is exactly what the race scores/pushes (no second copy).
   */
  const applyRace = (next: RaceStore) => {
    setRaceStore(next);
    saveRaceStore(next);
    const name = loadRaceName();
    if (name) void pushRaceBoard(next, name).catch(() => false);
  };

  // Auto-fill today's azkar/Quran/tasbih bits from this app's own counters
  // (OR with manual taps, never unchecks a manual mark).
  useEffect(() => {
    const az = loadAzkarProgress();
    const morning = azkarCompletion(az, 'morning').percent >= 100;
    const evening = azkarCompletion(az, 'evening').percent >= 100;
    const quran = khatmaProgress(loadQuranReadingState()).dailyCount > 0;
    const tasbih = tasbihFeedsRace(loadTasbih());
    if (!morning && !evening && !quran && !tasbih) return;
    setRaceStore((prev) => {
      const cur = prev[todayKey];
      const a = (cur?.a ?? 0) | (morning ? 1 : 0) | (evening ? 2 : 0);
      const q = cur?.q || quran ? 1 : 0;
      const t = cur?.t || tasbih ? 1 : 0;
      if (cur && cur.a === a && cur.q === q && cur.t === t) return prev;
      const next = patchRaceDay(prev, todayKey, (d) => ({ ...d, a, q, t }));
      saveRaceStore(next);
      const name = loadRaceName();
      if (name) void pushRaceBoard(next, name).catch(() => false);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey]);

  const opts = { cityId: settings.cityId, asrMethod: settings.asrMethod };
  const today = getPrayerTimesForDate(new Date(), opts);
  const next = getNextPrayer(new Date(), { ...opts, includeSunrise: false });
  const hijri = getHijriDate();
  const quiet = isQuietNow(settings);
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

      {section === 'tracker' && (
        <TrackerSection store={raceStore} applyRace={applyRace} todayKey={todayKey} />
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
            <div className="text-sm text-primary font-bold">بعد {formatCountdown(next.msUntil)}</div>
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

      {section === 'hisn' && <HisnSection />}
      {section === 'quran' && <QuranSection />}
      {section === 'tasbih' && (
        <TasbihSection
          onRaceBit={() => {
            if (!raceStore[todayKey]?.t) {
              applyRace(patchRaceDay(raceStore, todayKey, (d) => ({ ...d, t: 1 })));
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

/** Worship settings (notifications complete): every change resyncs
 * schedules via the worshipSync subscription in App. */
const SettingsSection: React.FC<{ settings: WorshipSettings; quiet: boolean }> = ({ settings, quiet }) => {
  const native = isWorshipNativeAvailable();
  const [overlayGranted, setOverlayGranted] = useState<boolean | null>(null);

  // "Draw over other apps" status for the adhan screen; re-checked when
  // returning from Android settings (visibility/focus).
  useEffect(() => {
    if (!native) return;
    let alive = true;
    const check = () => {
      void checkAdhanOverlayPermission().then((g) => { if (alive) setOverlayGranted(g); });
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

  return (
  <div className={card}>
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
        onChange={(v) => updateWorshipSettings({ adhanEnabled: v })} />
    </Row>
    {isWorshipNativeAvailable() && (
      <Row label="الأذان كامل بصوت مؤذن">
        <Toggle label="الأذان كامل" on={settings.fullAdhanEnabled}
          onChange={(v) => updateWorshipSettings({ fullAdhanEnabled: v })} />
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
          onChange={(v) => updateWorshipSettings({ beforePrayerEnabled: v })} />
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
          onChange={(v) => updateWorshipSettings({ azkarEnabled: v })} />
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
          onChange={(v) => updateWorshipSettings({ sahoorEnabled: v })} />
      </span>
    </Row>
    {native && (
      <div className="flex items-center justify-between gap-3 py-2 min-h-[44px]">
        <span className="min-w-0">
          <span className="block text-sm font-bold text-text-main">الظهور فوق التطبيقات</span>
          <span className="block text-xs text-text-muted">
            عشان شاشة الأذان تظهر فوق أي تطبيق
            {overlayGranted === null ? '' : overlayGranted ? ' · مفعّلة' : ' · مش مفعّلة'}
          </span>
        </span>
        {overlayGranted ? (
          <span className="flex items-center gap-1 text-sm font-black text-primary shrink-0">
            <Check className="w-5 h-5" /> مفعّلة
          </span>
        ) : (
          <button
            type="button"
            className="min-h-[44px] px-4 rounded-xl bg-primary text-primary-fg text-sm font-black cursor-pointer shrink-0"
            onClick={() => void openAdhanOverlaySettings()}
          >
            تفعيل
          </button>
        )}
      </div>
    )}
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
  applyRace: (next: RaceStore) => void;
}> = ({ store, dayKey, applyRace }) => {
  const day = store[dayKey];
  const fri = isFridayKey(dayKey);
  const itemOn = [
    ...RACE_ITEM_NAMES.slice(0, 5).map((_, i) => (day?.p[i] ?? 0) > 0),
    !!((day?.a ?? 0) & 1), !!((day?.a ?? 0) & 2), !!day?.q, !!day?.t,
  ];
  const patch = (fn: Parameters<typeof patchRaceDay>[2]) =>
    applyRace(patchRaceDay(store, dayKey, fn));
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
  applyRace: (next: RaceStore) => void;
  todayKey: string;
}> = ({ store, applyRace, todayKey }) => {
  const [selKey, setSelKey] = useState(todayKey);
  const days = Array.from({ length: 7 }, (_, i) => shiftDateKey(todayKey, -i));
  const score = raceDayScore(store[selKey], selKey);
  const max = raceDayMax(selKey);

  return (
    <div className={`${card} space-y-3`}>
      <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="اليوم">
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
      <DayChecklist store={store} dayKey={selKey} applyRace={applyRace} />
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

  const sync = async (current: RaceStore, who: string) => {
    if (!who) return;
    setBusy(true);
    try {
      await pushRaceBoard(current, who, prevNameRef.current).catch(() => false);
      const data = await fetchRaceBoard(who);
      prevNameRef.current = '';
      setBoard(data);
      setOffline(false);
    } catch {
      setOffline(true);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!name) return;
    void sync(loadRaceStore(), name);
    const id = window.setInterval(() => void sync(loadRaceStore(), name), 30000);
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
          <button type="button" aria-label="تحديث اللوحة" className={iconBtn} disabled={busy}
            onClick={() => void sync(store, name)}>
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
              if (next && next !== name) { prevNameRef.current = name; setName(next); }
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
const HisnSection: React.FC = () => {
  const hour = new Date().getHours();
  const [categoryId, setCategoryId] = useState(hour >= 12 ? 'evening' : 'morning');
  const [progress, setProgress] = useState<AzkarProgress>(() => loadAzkarProgress());
  const [sessionCounts, setSessionCounts] = useState<Record<string, number>>({});
  const category = getHisnCategory(categoryId) ?? HISN_CATEGORIES[0];
  const period = category.period;

  const applyProgress = (next: AzkarProgress) => {
    setProgress(next);
    saveAzkarProgress(next);
  };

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
    if (period) applyProgress(incrementAzkar(progress, period, id));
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
      <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="حصن المسلم">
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
            <button
              type="button"
              disabled={done}
              onClick={() => tap(z.id, z.repeat)}
              className={`w-full min-h-[44px] rounded-xl font-black cursor-pointer flex items-center justify-center gap-2 ${done ? 'bg-primary-soft text-primary' : 'bg-primary text-primary-fg'}`}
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
    const { state: next } = tapTasbih(state);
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
            onClick={() => apply(setTasbihPhrase(state, p.id))}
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
            onClick={() => apply(setTasbihTarget(state, t))}
            className={`flex-1 min-h-[44px] rounded-xl border text-sm font-black cursor-pointer ${state.target === t ? selectedFill : 'border-surface-border text-text-main'}`}
          >
            {t === 0 ? 'حر' : t}
          </button>
        ))}
        <button type="button" aria-label="تصفير العدّاد" title="تصفير"
          onClick={() => apply(resetTasbihRound(state))} className={iconBtn}>
          <RotateCcw className="w-5 h-5" />
        </button>
      </div>

      <button
        type="button"
        aria-label={`عدّ ${phrase.text}`}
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

const QuranSection: React.FC = () => {
  const [reading, setReading] = useState<QuranReadingState>(() => loadQuranReadingState());
  const [surah, setSurah] = useState(() => globalToSurahAyah(currentGlobalAyah(loadQuranReadingState())).surah);
  const [ayahs, setAyahs] = useState<QuranAyah[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [verse, setVerse] = useState<QuranAyah | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);

  const progress = useMemo(() => khatmaProgress(reading), [reading]);
  const current = currentGlobalAyah(reading);
  const currentRef = globalToSurahAyah(current);

  const applyReading = (next: QuranReadingState) => {
    setReading(next);
    saveQuranReadingState(next);
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    fetchSurahAyahs(surah)
      .then((res) => { if (alive) setAyahs(res.ayahs); })
      .catch((e) => { if (alive) setError(e?.message || 'تعذر تحميل السورة'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [surah]);

  useEffect(() => {
    let alive = true;
    fetchAyah(current).then((a) => { if (alive) setVerse(a); }).catch(() => { if (alive) setVerse(null); });
    return () => { alive = false; };
  }, [current]);

  const toggleAudio = (global: number) => {
    if (!audioRef.current) audioRef.current = new Audio();
    const audio = audioRef.current;
    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }
    audio.src = ayahAudioUrl(global);
    audio.onended = () => setPlaying(false);
    void audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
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
        {verse && (
          <>
            <p className="text-xl leading-10 text-text-main py-2">{verse.text}</p>
            <div className="flex gap-2 justify-center">
              <button type="button" aria-label="تلاوة الآية" className={iconBtn}
                onClick={() => toggleAudio(current)}>
                {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              </button>
              <button type="button"
                className="min-h-[44px] px-4 rounded-xl bg-primary text-primary-fg font-black cursor-pointer flex items-center gap-2"
                onClick={() => applyReading(markAyahRead(reading))}>
                <Check className="w-5 h-5" /> قرأتها — الآية اللي بعدها
              </button>
            </div>
          </>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button type="button" aria-label="السورة اللي قبلها" className={iconBtn}
          onClick={() => setSurah((s) => Math.max(1, s - 1))}>
          <ChevronRight className="w-5 h-5" />
        </button>
        <select
          aria-label="اختر سورة"
          className="flex-1 min-h-[44px] rounded-lg border border-surface-border bg-surface px-2 text-sm"
          value={surah}
          onChange={(e) => setSurah(Number(e.target.value))}
        >
          {SURAHS.map((s) => (
            <option key={s.number} value={s.number}>
              {s.number}. {s.nameArabic} ({s.ayahCount} آية)
            </option>
          ))}
        </select>
        <button type="button" aria-label="السورة اللي بعدها" className={iconBtn}
          onClick={() => setSurah((s) => Math.min(114, s + 1))}>
          <ChevronLeft className="w-5 h-5" />
        </button>
      </div>

      <div className={card}>
        {loading && <p className="text-sm text-text-muted text-center py-4">بيحمّل…</p>}
        {error && <p className="text-sm text-red-600 text-center py-4">{error}</p>}
        {!loading && !error && (
          <p className="text-xl leading-[2.2] text-text-main text-justify">
            {ayahs.map((a) => (
              <button
                key={a.globalAyah}
                type="button"
                className="cursor-pointer hover:bg-primary-soft rounded px-0.5"
                title="حفظ الموضع هنا"
                onClick={() => applyReading(setCurrentAyah(reading, a.globalAyah))}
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
