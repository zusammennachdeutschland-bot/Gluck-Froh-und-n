import React, { useEffect, useMemo, useRef, useState } from 'react';
import { usePendingSub } from '../utils/pendingSub';
import { TAB_SUBS } from '../utils/tabSubs';
import {
  MoonStar, Sunrise, Sunset, BookOpen, Play, Pause, Check, RotateCcw,
  Volume2, Bell, BellOff, ChevronLeft, ChevronRight, Trophy, RefreshCw,
  ListChecks, ShieldCheck, CircleDot, Settings,
} from 'lucide-react';
import {
  EGYPTIAN_CITIES, formatCountdown, formatPrayerTimeAr,
  getCityById, getHijriDate, getNextPrayer, getPrayerTimesForDate,
} from '../services/worship/prayerTimes';
import {
  clearQuiet, getWorshipSettings, isQuietNow, setQuietForMinutes,
  subscribeWorshipSettings, updateWorshipSettings, worshipSettingsStorageHealthy,
  type WorshipSettings,
} from '../services/worship/worshipSettings';
import { HISN_CATEGORIES, getHisnCategory } from '../services/worship/azkarData';
import {
  AZKAR_PROGRESS_STORAGE_KEY, azkarCompletion, azkarCount, incrementAzkar,
  loadAzkarProgress, resetAzkarProgress, saveAzkarProgress,
  type AzkarProgress,
} from '../services/worship/azkarProgress';
import {
  QURAN_READING_STORAGE_KEY, SURAHS, ayahAudioUrl, currentGlobalAyah,
  fetchAyah, fetchSurahAyahs, globalToSurahAyah, khatmaProgress,
  loadQuranReadingState, markAyahRead, normalizeQuranReadingState,
  saveQuranReadingState, setCurrentAyah,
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
  RACE_ITEM_NAMES, RACE_NAME, canMarkRacePrayer, cairoDateKey, fetchRaceBoard, isFridayKey, loadRaceName,
  loadRacePrevNames, loadRaceStore, mergeRaceBoardIntoStore, patchRaceDay,
  pushRaceBoard, pushRaceBoardMerged, raceBoardDays, raceDayMax,
  raceDayScore, raceMask, racePid,
  raceNameStorageHealthy, raceStorageHealthy, retryPersistRaceStore,
  saveRaceName, saveRacePrevNames, saveRaceStore, shiftDateKey,
  RACE_TRACK_KEY,
  type BoardPlayer, type BoardResponse, type RaceStore,
} from '../services/worship/raceTracker';
import {
  TASBIH_PHRASES, TASBIH_STORAGE_KEY, TASBIH_TARGETS, isTasbihRoundDone,
  loadTasbih,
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
  // Mobile09: label + select + toggle rows (sahoor worst: long
  // select text) overflowed the ~316px card on small phones and
  // page overflow-x-hidden clipped the toggle in RTL. Wrap the
  // control under the label when it cannot fit beside it.
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 min-h-[44px]">
      <span className="text-sm font-bold text-text-main min-w-0">{props.label}</span>
      {props.children}
    </div>
  );
}

export const WorshipView: React.FC = () => {
  // Home card intent: tap = prayer times, long-press = worship page
  // (tracker). Consumed once; manual visits default to tracker.
  const [section, setSection] = useState<Section>(() => consumeWorshipSection() ?? 'tracker');
  usePendingSub('worship',(sub)=>setSection(sub as Section),TAB_SUBS.worship);
  // Tab keep-alive (2026-12-23): Worship may already be mounted
  // hidden when the prayer card / Boody stamps a section intent.
  // Effects remount on every Activity re-show, so consume it here
  // too; on first mount the initializer above already took it. A
  // manual re-entry with no intent keeps the last section (state
  // preservation is the point of keep-alive).
  useEffect(() => {
    const intent = consumeWorshipSection();
    if (intent) setSection(intent as Section);
  }, []);
  const [settings, setSettings] = useState<WorshipSettings>(getWorshipSettings);
  const [raceStore, setRaceStore] = useState<RaceStore>(() => loadRaceStore());
  const raceStoreRef = useRef(raceStore);
  // CrossC P3-1/P3-2: banners derive from storage health on
  // mount (a quota-failed card mark showed nothing here until the
  // next failed tap), after one recovery re-persist attempt.
  const [raceSaveFailed, setRaceSaveFailed] = useState(
    () => !retryPersistRaceStore());
  // Army27/28 silent save failures: settings writes that quota ate
  // used to look saved. Surface it like the race banner.
  const [settingsSaveFailed, setSettingsSaveFailed] = useState(
    () => !worshipSettingsStorageHealthy());
  // Pass2 P3: no 1s tick for the whole page (Hisn/Quran long lists
  // re-rendered every second). The prayer countdown ticks alone
  // (PrayerCountdown below); here we only watch the Cairo day flip.
  const [todayKey, setTodayKey] = useState(cairoDateKey);

  useEffect(() => subscribeWorshipSettings((next) => {
    setSettings(next);
    setSettingsSaveFailed(!worshipSettingsStorageHealthy());
  }), []);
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
    // Army27 #5: fresh-read like the prayer card — a second tab's
    // marks (storage changed behind us) must not be overwritten by
    // this tab's stale whole store. loadRaceStore already handles
    // quota-failed own writes (cache wins when raw is unchanged).
    const fresh = loadRaceStore();
    const base = fresh === raceStoreRef.current ? fresh
      : (Object.keys(fresh).length ? fresh : raceStoreRef.current);
    applyRace(patchRaceDay(base, dayKey, fn));
  };
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== RACE_TRACK_KEY) return;
      const fresh = loadRaceStore();
      raceStoreRef.current = fresh;
      setRaceStore(fresh);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  // Adopt without pushing (board-merge results, sync merges).
  const adoptRace = (next: RaceStore) => {
    raceStoreRef.current = next;
    setRaceStore(next);
    // Review20 P2-8: surface quota failure instead of faking "saved".
    setRaceSaveFailed(!saveRaceStore(next) || !raceStorageHealthy());
  };
  const applyRace = (next: RaceStore) => {
    adoptRace(next);
    const name = loadRaceName();
    // Fix165 K (team16 P2): fetch-merge before pushing. A tap that
    // landed before the mount-merge fetch resolved (or after it
    // failed) used to push this device's stale store over the
    // other device's board scores. The getter re-reads the latest
    // store at push time; the merged superset is adopted locally.
    if (name) {
      void pushRaceBoardMerged(() => raceStoreRef.current, name, {
        onMerged: adoptRace,
      }).catch(() => false);
    }
  };

  // Auto-fill today's azkar/Quran/tasbih bits from this app's own counters
  // (OR with manual taps, never unchecks a manual mark). Review20 P2-5:
  // runs on mount/day-change AND on section switch AND immediately when
  // Hisn/Quran report completion — finishing azkar in حصن المسلم now
  // credits the race in the same visit.
  const autoFillRaceBits = (
    bits?: { morning?: boolean; evening?: boolean; quran?: boolean },
    // CrossC P2-1: a period RE-completed in Hisn after a reset is
    // a fresh completion event — it clears that bit's tombstone.
    completedPeriod?: 'morning' | 'evening',
  ) => {
    const az = loadAzkarProgress();
    const morning = bits?.morning ?? azkarCompletion(az, 'morning').percent >= 100;
    const evening = bits?.evening ?? azkarCompletion(az, 'evening').percent >= 100;
    const quran = bits?.quran ?? khatmaProgress(loadQuranReadingState()).dailyCount > 0;
    const tasbih = tasbihFeedsRace(loadTasbih());
    if (!morning && !evening && !quran && !tasbih) return;
    // Team36: credit the REAL Cairo today, not the 5s-interval
    // todayKey state — a completion in the first seconds after
    // midnight used to credit yesterday's race day.
    const dayKey = cairoDateKey();
    const prev = raceStoreRef.current;
    const cur = prev[dayKey];
    // Army28: a manual uncheck of an auto bit sticks (suppression
    // mask s) — auto-fill used to defeat it on every section switch.
    let suppressed = cur?.s ?? 0;
    if (completedPeriod === 'morning') suppressed &= ~(1 << 5);
    if (completedPeriod === 'evening') suppressed &= ~(1 << 6);
    const a = (cur?.a ?? 0)
      | (morning && !(suppressed & (1 << 5)) ? 1 : 0)
      | (evening && !(suppressed & (1 << 6)) ? 2 : 0);
    const q = cur?.q || (quran && !(suppressed & (1 << 7))) ? 1 : 0;
    const t = cur?.t || (tasbih && !(suppressed & (1 << 8))) ? 1 : 0;
    if (cur && cur.a === a && cur.q === q && cur.t === t
      && (cur.s ?? 0) === suppressed) return;
    applyRace(patchRaceDay(prev, dayKey,
      (d) => ({ ...d, a, q, t, s: suppressed })));
  };
  useEffect(() => {
    autoFillRaceBits();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey, section]);

  // Army28 P2: merge the board row into this device BEFORE any push
  // from it can overwrite the other device's scores (PC/fresh phone
  // opening worship used to zero the board). Once per mount; the
  // race section re-merges on every sync.
  useEffect(() => {
    const name = loadRaceName();
    if (!name) return;
    let alive = true;
    void fetchRaceBoard(name).then((board) => {
      if (!alive) return;
      const merged = mergeRaceBoardIntoStore(
        raceStoreRef.current, board, name, cairoDateKey());
      if (merged !== raceStoreRef.current) applyRace(merged);
    }).catch(() => undefined);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
              <button key={m} type="button" className={`${iconBtn} flex-1 px-1 py-1.5 leading-tight text-xs font-bold text-text-main`}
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
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2" role="tablist" aria-label="العبادة">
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
              className={`min-h-[44px] rounded-xl border p-2.5 text-start cursor-pointer shadow-2xs ${active ? selectedFill : 'bg-surface border-surface-border text-text-main'}`}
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

      {settingsSaveFailed && (
        <div className={`${card} text-sm font-bold text-red-600`}>
          إعدادات العبادة مش محفوظة على الجهاز دلوقتي (مساحة التخزين
          مليانة أو البيانات القديمة تالفة) — شغالة في الجلسة دي بس.
          فضّي مساحة وغيّر أي إعداد عشان تتحفظ.
        </div>
      )}
      {raceSaveFailed && (
        <div className={`${card} text-sm font-bold text-red-600`}>
          مساحة التخزين مليانة — نقاط السباق مش بتتحفظ على الجهاز دلوقتي،
          بس شغالة في الجلسة دي. فضّي مساحة عشان تتحفظ.
        </div>
      )}
      {section === 'tracker' && (
        <TrackerSection
          store={raceStore}
          applyRacePatch={applyRacePatch}
          todayKey={todayKey}
          prayerOpts={opts}
        />
      )}
      {section === 'race' && (
        <RaceSection store={raceStore} adoptRace={adoptRace} todayKey={todayKey} />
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
            {next.isTomorrow && (
              // After Isha the header counts down to tomorrow's
              // Fajr but the list showed only today's (all past)
              // times with nothing highlighted — same row the
              // home card already shows.
              <div className="flex items-center justify-between py-2 min-h-[44px] text-primary font-black">
                <span className="text-sm font-bold">{next.labelAr} (بكرة)</span>
                <span className="text-sm">{formatPrayerTimeAr(next.time)}</span>
              </div>
            )}
          </div>
        </>
      )}

      {/* Fix165 K (team17 P3-2): NO todayKey-keyed remount — it
          discarded Quran browsing/audio and the Hisn category at
          Cairo midnight. Sections get todayKey and reset only
          their daily counters on the flip (P2-6 intent kept). */}
      {section === 'hisn' && (
        <HisnSection
          todayKey={todayKey}
          prayerOpts={opts}
          onAzkarProgress={(progress, event) => {
            const morning = azkarCompletion(progress, 'morning').percent >= 100;
            const evening = azkarCompletion(progress, 'evening').percent >= 100;
            // CrossC P2-1: ONLY an explicit Hisn reset clears a
            // race bit. The old level check fired on every tap —
            // one incomplete zikr tap wiped manually-checked
            // morning+evening bits and pushed the loss. Reset
            // also tombstones the bit (P2-2) so board merge
            // cannot resurrect it; re-completing clears that.
            if (event?.resetPeriod) {
              const bit = event.resetPeriod === 'morning' ? 1 : 2;
              const sBit = event.resetPeriod === 'morning' ? 1 << 5 : 1 << 6;
              // Team36: fresh Cairo day (see autoFillRaceBits).
              applyRace(patchRaceDay(raceStoreRef.current, cairoDateKey(),
                (d) => ({ ...d, a: d.a & ~bit, s: (d.s ?? 0) | sBit })));
            }
            autoFillRaceBits({ morning, evening }, event?.completedPeriod);
          }}
        />
      )}
      {section === 'quran' && (
        <QuranSection
          todayKey={todayKey}
          onQuranRead={() => autoFillRaceBits({ quran: true })}
        />
      )}
      {section === 'tasbih' && (
        <TasbihSection
          todayKey={todayKey}
          onRaceBit={() => {
            const dayKey = cairoDateKey();
            const day = raceStoreRef.current[dayKey];
            if (!day?.t && !((day?.s ?? 0) & (1 << 8))) {
              applyRace(patchRaceDay(raceStoreRef.current, dayKey, (d) => ({ ...d, t: 1 })));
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
  // Army27 permission toggle race: enabling waits on the Android
  // prompt; toggling OFF (or another switch) meanwhile must win —
  // the stale prompt resolution used to re-apply the old ON patch.
  const toggleSeqRef = useRef(0);
  const toggleNotif = (patch: Partial<WorshipSettings>, enabling: boolean) => {
    const seq = ++toggleSeqRef.current;
    if (native && enabling && notifPerm !== 'granted') {
      void requestNotificationPermission().then((ok) => {
        if (seq !== toggleSeqRef.current) return; // superseded intent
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
  const [settingsOpenFailed, setSettingsOpenFailed] = useState(false);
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
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 min-h-[44px]">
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
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 min-h-[44px]">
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
          onClick={() => void openExactAdhanSettings()
            .then((ok) => setSettingsOpenFailed(!ok))}
        >
          تفعيل
        </button>
      </div>
    )}
    {native && settings.fullAdhanEnabled && fullScreenGranted === false && (
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 min-h-[44px]">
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
          onClick={() => void openFullScreenAdhanSettings()
            .then((ok) => setSettingsOpenFailed(!ok))}
        >
          تفعيل
        </button>
      </div>
    )}
    {settingsOpenFailed && (
      <p className="text-xs font-bold text-red-600 py-2">
        مقدرناش نفتح شاشة الإذن من هنا — افتحها من إعدادات أندرويد ←
        التطبيقات ← البرنامج ← الأذونات الخاصة
      </p>
    )}
    <Row label="المدينة (الصلاة والطقس)">
      <select
        aria-label="المدينة للصلاة والطقس"
        className="min-h-[44px] min-w-0 max-w-full rounded-lg border border-surface-border bg-surface px-2 text-sm"
        value={settings.cityId}
        onChange={(e) => updateWorshipSettings({ cityId: e.target.value })}
      >
        {EGYPTIAN_CITIES.map((c) => (
          <option key={c.id} value={c.id}>{c.nameAr}</option>
        ))}
      </select>
    </Row>
    <Row label="أنيميشن الطقس">
      <Toggle label="أنيميشن الطقس" on={settings.weatherAnimationEnabled}
        onChange={(v) => updateWorshipSettings({ weatherAnimationEnabled: v })} />
    </Row>
    <Row label="العصر">
      <select
        aria-label="طريقة حساب العصر"
        className="min-h-[44px] min-w-0 max-w-full rounded-lg border border-surface-border bg-surface px-2 text-sm"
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
      <span className="flex flex-wrap items-center justify-end gap-2 min-w-0">
        <select
          aria-label="دقائق قبل الصلاة"
          className="min-h-[44px] min-w-0 max-w-full rounded-lg border border-surface-border bg-surface px-2 text-sm"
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
      <span className="flex flex-wrap items-center justify-end gap-2 min-w-0">
        <select
          aria-label="كل كام دقيقة"
          className="min-h-[44px] min-w-0 max-w-full rounded-lg border border-surface-border bg-surface px-2 text-sm"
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
      <span className="flex flex-wrap items-center justify-end gap-1 text-sm min-w-0">
        <select aria-label="من ساعة" className="min-w-0 max-w-full min-h-[44px] rounded-lg border border-surface-border bg-surface px-1"
          value={settings.azkarStartHour}
          onChange={(e) => updateWorshipSettings({ azkarStartHour: Number(e.target.value) })}>
          {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}:00</option>)}
        </select>
        <span>إلى</span>
        <select aria-label="إلى ساعة" className="min-w-0 max-w-full min-h-[44px] rounded-lg border border-surface-border bg-surface px-1"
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
        <span className="flex flex-wrap justify-end gap-1 min-w-0">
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
      <span className="flex flex-wrap items-center justify-end gap-2 min-w-0">
        <select
          aria-label="دقائق قبل الفجر"
          className="min-h-[44px] min-w-0 max-w-full rounded-lg border border-surface-border bg-surface px-2 text-sm"
          value={settings.sahoorMinutesBeforeFajr}
          onChange={(e) => updateWorshipSettings({ sahoorMinutesBeforeFajr: Number(e.target.value) })}
        >
          {[15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>قبل الفجر بـ{m} دقيقة</option>)}
        </select>
        <Toggle label="منبه السحور" on={settings.sahoorEnabled}
          onChange={(v) => toggleNotif({ sahoorEnabled: v }, v)} />
      </span>
    </Row>
    {/* Pass4 P3-5 + Fix165 K team18 P3: no "draw over other apps"
        row and no SYSTEM_ALERT_WINDOW permission — no overlay
        window exists (AdhanActivity launches via full-screen
        intent, row above; lesson timer is a foreground service).
        Promising the grant sent Abdo into a sensitive-permission
        screen for no effect. */}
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
  prayerOpts: { cityId: string; asrMethod: WorshipSettings['asrMethod'] };
}> = ({ store, dayKey, applyRacePatch, prayerOpts }) => {
  const day = store[dayKey];
  const fri = isFridayKey(dayKey);
  const itemOn = [
    ...RACE_ITEM_NAMES.slice(0, 5).map((_, i) => (day?.p[i] ?? 0) > 0),
    !!((day?.a ?? 0) & 1), !!((day?.a ?? 0) & 2), !!day?.q, !!day?.t,
  ];
  const patch = (fn: Parameters<typeof patchRaceDay>[2]) =>
    applyRacePatch(dayKey, fn);
  // Review21: today's not-yet-due prayers are not markable (past
  // days backfill freely). A legacy future mark can only unmark.
  const notDue = RACE_ITEM_NAMES.map((_, i) =>
    i < 5 && !itemOn[i] && !canMarkRacePrayer(dayKey, i, new Date(), prayerOpts));
  const toggleItem = (i: number) => {
    // CrossD: re-check fresh, not the render-time notDue — the tracker
    // has no tick, so sitting on this page across the prayer time left
    // the button a dead no-op until some other re-render. Still a true
    // no-op while not due: no patch, no tombstone, no board push.
    if (i < 5 && !itemOn[i]
      && !canMarkRacePrayer(dayKey, i, new Date(), prayerOpts)) return;
    if (i < 5) patch((d) => {
      const p = [...d.p];
      if (!canMarkRacePrayer(dayKey, i, new Date(), prayerOpts)) {
        p[i] = 0; // unmark-only before its time, never mark/cycle
      } else {
        p[i] = ((p[i] ?? 0) + 1) % 3;
      }
      // CrossC P2-2: cycling to 0 tombstones the prayer bit so
      // board merge cannot resurrect the unmark; marking clears.
      const s = p[i] === 0 ? (d.s ?? 0) | (1 << i) : (d.s ?? 0) & ~(1 << i);
      return { ...d, p, s };
    });
    else {
      // Army28: unchecking an auto-filled bit records suppression
      // so auto-fill/board-merge cannot silently re-check it;
      // checking it again clears the suppression.
      patch((d) => {
        const bit = 1 << i;
        const on = i === 5 ? !!(d.a & 1) : i === 6 ? !!(d.a & 2)
          : i === 7 ? !!d.q : !!d.t;
        const s = on ? (d.s ?? 0) | bit : (d.s ?? 0) & ~bit;
        if (i === 5) return { ...d, a: d.a ^ 1, s };
        if (i === 6) return { ...d, a: d.a ^ 2, s };
        if (i === 7) return { ...d, q: d.q ? 0 : 1, s };
        return { ...d, t: d.t ? 0 : 1, s };
      });
    }
  };

  return (
    <div className="grid grid-cols-3 gap-2">
      {RACE_ITEM_NAMES.map((label, i) => (
        <button
          key={label}
          type="button"
          aria-pressed={itemOn[i]}
          aria-disabled={notDue[i] || undefined}
          aria-label={notDue[i] ? `${label} — لسه ما جاش وقتها` : undefined}
          onClick={() => toggleItem(i)}
          className={`min-h-[44px] px-1.5 py-2 leading-tight rounded-xl border text-xs font-bold cursor-pointer flex flex-col items-center justify-center gap-0.5 active:scale-[0.98] transition-transform ${notDue[i] ? 'opacity-50' : ''} ${itemOn[i] ? selectedFill : 'border-surface-border text-text-main'}`}
        >
          <span>{label}</span>
          {notDue[i] && <span className="text-[10px]">لسه ما جاش وقتها</span>}
          {i < 5 && (day?.p[i] ?? 0) === 2 && <span className="text-[10px]">متأخرة</span>}
          {i < 5 && (day?.p[i] ?? 0) === 1 && <span className="text-[10px]">في وقتها</span>}
        </button>
      ))}
      {fri && (
        <button
          type="button"
          aria-pressed={!!day?.k}
          onClick={() => patch((d) => ({
            ...d, k: d.k ? 0 : 1,
            s: d.k ? (d.s ?? 0) | (1 << 9) : (d.s ?? 0) & ~(1 << 9),
          }))}
          className={`min-h-[44px] px-1.5 py-2 leading-tight rounded-xl border text-xs font-bold cursor-pointer active:scale-[0.98] transition-transform ${day?.k ? selectedFill : 'border-surface-border text-text-main'}`}
        >
          سورة الكهف
        </button>
      )}
      <button
        type="button"
        aria-pressed={!!day?.f}
        onClick={() => patch((d) => ({ ...d, f: d.f ? 0 : 1 }))}
        className={`min-h-[44px] px-1.5 py-2 leading-tight rounded-xl border text-xs font-bold cursor-pointer active:scale-[0.98] transition-transform ${day?.f ? 'bg-primary-soft text-primary border-primary-border' : 'border-surface-border text-text-muted'}`}
      >
        صايم (من غير نقاط)
      </button>
    </div>
  );
};

/**
 * Tracker (screenshot bottom): date chips for the last 8 days, daily
 * checklist below. Same raceTracker store the race scores from, so
 * marking here moves the race points/board immediately.
 */
const TrackerSection: React.FC<{
  store: RaceStore;
  applyRacePatch: (dayKey: string, fn: Parameters<typeof patchRaceDay>[2]) => void;
  todayKey: string;
  prayerOpts: { cityId: string; asrMethod: WorshipSettings['asrMethod'] };
}> = ({ store, applyRacePatch, todayKey, prayerOpts }) => {
  const [selKey, setSelKey] = useState(todayKey);
  // CrossC P3-8: 8 chips = the board push window (raceBoardDays);
  // the oldest pushed day was uncorrectable. No key={todayKey}
  // remount: at Cairo midnight a backfill selection stays put,
  // while a "today" selection advances to the new today.
  const prevTodayRef = useRef(todayKey);
  useEffect(() => {
    const prevToday = prevTodayRef.current;
    if (prevToday === todayKey) return;
    prevTodayRef.current = todayKey;
    setSelKey((sel) => (sel === prevToday
      || sel < shiftDateKey(todayKey, -7) || sel > todayKey ? todayKey : sel));
  }, [todayKey]);
  const days = Array.from({ length: 8 }, (_, i) => shiftDateKey(todayKey, -i));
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
      <DayChecklist store={store} dayKey={selKey} applyRacePatch={applyRacePatch} prayerOpts={prayerOpts} />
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
  adoptRace: (next: RaceStore) => void;
  todayKey: string;
}> = ({ store, adoptRace, todayKey }) => {
  const [name, setName] = useState(() => loadRaceName());
  // Review21: the board name is FORCED to «بودا» (RACE_NAME in
  // raceTracker coerces every boundary) — no editable field, so a
  // typo can never create a second row on Emad's board.
  const [board, setBoard] = useState<BoardResponse | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'today' | 'week' | 'total'>('week');
  // Army28: owed rename cleanups persist across restarts; a name
  // save quota ate must not look saved either.
  const prevNamesRef = useRef<string[]>(loadRacePrevNames());
  const [nameSaveFailed, setNameSaveFailed] = useState(false);
  const [renamePending, setRenamePending] = useState(
    () => prevNamesRef.current.length > 0);

  const storeRef = useRef(store);
  storeRef.current = store;
  // Pass3 P2-5: only the LATEST sync may write board/offline/busy —
  // overlapping 30s/manual syncs let a slow older response overwrite
  // a fresher board and switch busy off early.
  const syncSeqRef = useRef(0);
  const sync = async (who: string) => {
    if (!who) return;
    const seq = ++syncSeqRef.current;
    setBusy(true);
    try {
      // Army28 P2: fetch+merge FIRST — pushing this device's stale
      // store first overwrote the other device's board scores. If
      // the board cannot be read, skip the push entirely this sync
      // (offline text shows; next sync retries) rather than risk
      // the overwrite.
      const before = await fetchRaceBoard(who);
      if (seq !== syncSeqRef.current) return;
      // Fix165 K (team16 P3): merge into the LATEST store, not the
      // one captured when sync started — a checklist/card tap
      // during the fetch used to be regressed on the board by this
      // sync's trailing push of the pre-tap store. Adopt silently
      // (this sync pushes below, with any owed prevs); every push
      // re-reads storeRef at call time for the same reason.
      const latest = storeRef.current;
      const merged = mergeRaceBoardIntoStore(latest, before, who, cairoDateKey());
      if (merged !== latest) adoptRace(merged);
      const prevs = prevNamesRef.current.filter((x) => x !== who);
      // Review23: clearing the name then rejoining with the SAME name
      // left the owed prev == who forever — filtered out of every
      // push, never cleared, banner + persisted debt never ended.
      if (prevs.length === 0 && prevNamesRef.current.length > 0) {
        prevNamesRef.current = [];
        saveRacePrevNames([]);
        setRenamePending(false);
      }
      let pushed = true;
      if (prevs.length) {
        for (const prev of prevs) {
          pushed = await pushRaceBoard(storeRef.current, who, prev).catch(() => false) && pushed;
        }
      } else {
        pushed = await pushRaceBoard(storeRef.current, who).catch(() => false);
      }
      // Only forget owed prevs once their pushes actually landed.
      if (pushed && prevs.length) {
        prevNamesRef.current = [];
        saveRacePrevNames([]);
        setRenamePending(false);
      }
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
    // Army28 board stale: a renamed/re-entered identity must not
    // keep showing the previous name's board while syncing.
    setBoard(null);
    setOffline(false);
    if (!name) return;
    // Review20 P2-8: sync reads the in-memory storeRef, never
    // loadRaceStore() (a quota-failed save left storage stale and
    // the 30s sync used to overwrite the board with old scores).
    void sync(name);
    const id = window.setInterval(() => void sync(name), 30000);
    return () => {
      window.clearInterval(id);
      syncSeqRef.current += 1; // in-flight sync may not write after leave/rename
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  if (!name) {
    return (
      <div className={`${card} space-y-3 text-center`}>
        <Trophy className="w-8 h-8 mx-auto text-primary" />
        <div className="text-sm font-black text-text-main">سباق العبادة مع عماد</div>
        <p className="text-xs text-text-muted">
          اسمك في السباق ثابت «{RACE_NAME}» زي ما هو عند عماد عشان متبقاش صفين، وعلّم كل يوم من المتابعة:
          5 صلوات + أذكار + قرآن + تسبيح = 9، والكهف الجمعة = 10.
        </p>
        {nameSaveFailed && (
          <p className="text-xs font-bold text-red-600">
            مساحة التخزين مليانة — الاسم مش هيتحفظ على الجهاز بعد قفل البرنامج
          </p>
        )}
        <button
          type="button"
          className="w-full min-h-[44px] rounded-xl bg-primary text-primary-fg font-black cursor-pointer"
          onClick={() => {
            setName(saveRaceName(RACE_NAME));
            setNameSaveFailed(!raceNameStorageHealthy());
          }}
        >
          ادخل السباق باسم {RACE_NAME}
        </button>
      </div>
    );
  }

  const meKey = board?.me || racePid();
  // Army28 #6: my week derives locally too — offline marks were
  // invisible in the default week ranking until a push landed.
  const localWeek = Object.values(raceBoardDays(store, todayKey))
    .reduce((sum, v) => sum + v, 0);
  const mineLocal: BoardPlayer = {
    pid: meKey, name, today: raceDayScore(store[todayKey], todayKey),
    week: localWeek, total: localWeek, seen: Date.now(),
    mask: raceMask(store[todayKey]),
  };
  const players = (board?.players ?? []).map((p) =>
    p.pid === meKey ? {
      ...p, today: mineLocal.today, mask: mineLocal.mask, name,
      week: Math.max(p.week, localWeek),
      total: Math.max(p.total, localWeek),
      seen: Date.now(),
    } : p);
  if (!players.some((p) => p.pid === meKey)) {
    players.push({ ...mineLocal });
  }
  const rankedAll = [...players].sort(
    (a, b) => (b[tab] - a[tab]) || (b.today - a.today) || a.name.localeCompare(b.name),
  );
  // Army28 #7: cap rendered rows (public board, unbounded) — top 20
  // plus me wherever I rank.
  const ranked = rankedAll.slice(0, 20);
  if (!ranked.some((p) => p.pid === meKey)) {
    const me = rankedAll.find((p) => p.pid === meKey);
    if (me) ranked.push(me);
  }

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
            onClick={() => { if (!busy) void sync(name); }}>
            <RefreshCw className={`w-5 h-5 ${busy ? 'animate-spin' : ''}`} />
          </button>
        </div>
        <div className="space-y-2">
          {ranked.map((p) => {
            const i = rankedAll.indexOf(p);
            // Army28 #7: mask lists only when seen today (Cairo) —
            // yesterday's mask showed as today's done/left.
            const maskFresh = p.seen > 0
              && cairoDateKey(new Date(p.seen)) === todayKey;
            const done = board?.show && maskFresh && typeof p.mask === 'number'
              ? RACE_ITEM_NAMES.filter((_, j) => ((p.mask as number) >> j) & 1) : [];
            const left = board?.show && maskFresh && typeof p.mask === 'number'
              ? RACE_ITEM_NAMES.filter((_, j) => !(((p.mask as number) >> j) & 1)) : [];
            return (
              <div key={p.pid}
                className={`rounded-xl border p-2 ${p.pid === meKey ? 'border-primary bg-primary-soft' : 'border-surface-border'}`}>
                <div className="flex items-center gap-2">
                  <span className="font-black text-text-muted min-w-[24px] px-0.5 text-center shrink-0">{i + 1}</span>
                  <span title={p.name} className="flex-1 min-w-0 truncate font-black text-text-main">{p.name}</span>
                  <span className="font-black text-primary shrink-0">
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
            مفيش نت دلوقتي — اللوحة المعروضة ممكن تكون قديمة، ونقاطك
            محفوظة وهتتبعت لوحدها
          </p>
        )}
        {renamePending && (
          <p className="text-xs text-text-muted text-center mt-2">
            لسه بنمسح صف الاسم القديم من اللوحة — هيتمسح مع أول مزامنة ناجحة
          </p>
        )}
        {nameSaveFailed && (
          <p className="text-xs font-bold text-red-600 text-center mt-2">
            مساحة التخزين مليانة — الاسم مش هيتحفظ على الجهاز بعد قفل البرنامج
          </p>
        )}
        <div className="flex items-center gap-2 mt-3">
          {/* Forced name: display only, no rename field. Exit is
              local — the board protocol deletes a row only via a
              prev under a DIFFERENT name, which the forced name
              forbids, so the «بودا» row stays with its last scores
              (honest copy, no fake deletion promise). */}
          <span className="flex-1 min-w-0 min-h-[44px] rounded-lg border border-surface-border bg-surface px-3 text-sm font-black text-text-main flex items-center">
            {RACE_NAME}
          </span>
          <span className="text-xs text-text-muted shrink-0">اسمك في اللوحة (ثابت)</span>
          <button
            type="button"
            className="min-h-[44px] px-3 rounded-lg border border-surface-border text-xs font-bold text-text-muted cursor-pointer shrink-0"
            onClick={async () => {
              const ok = await inAppConfirm(
                'الخروج هيوقف السباق على الجهاز ده، وصف «بودا» هيفضل على اللوحة بآخر نقاطه. متأكد؟');
              if (!ok) return;
              setName(saveRaceName(''));
              setNameSaveFailed(!raceNameStorageHealthy());
            }}
          >
            اخرج من السباق
          </button>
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
  todayKey: string;
  prayerOpts: { cityId: string; asrMethod: WorshipSettings['asrMethod'] };
  onAzkarProgress?: (
    progress: AzkarProgress,
    event?: {
      resetPeriod?: 'morning' | 'evening';
      completedPeriod?: 'morning' | 'evening';
    },
  ) => void;
}> = ({ todayKey, prayerOpts, onAzkarProgress }) => {
  // Default period follows the real prayer day, not noon: evening
  // azkar start after Asr, morning after Fajr. The old hour>=12
  // opened evening azkar at 13:00 (Asr 14:41 in Dec, 16:32 in Jun)
  // and morning azkar at 01:00, hours before Fajr.
  const [categoryId, setCategoryId] = useState(() => {
    const now = new Date();
    const today = getPrayerTimesForDate(now, prayerOpts);
    return now.getTime() >= today.times.asr.getTime()
      || now.getTime() < today.times.fajr.getTime()
      ? 'evening' : 'morning';
  });
  const [progress, setProgress] = useState<AzkarProgress>(() => loadAzkarProgress());
  const [sessionCounts, setSessionCounts] = useState<Record<string, number>>({});
  const [saveFailed, setSaveFailed] = useState(false);
  // Army28 hisn midnight: non-period session counts are day-scoped
  // too (the key={todayKey} remount is the belt, this is the guard
  // if the page stays open across Cairo midnight).
  const sessionDayRef = useRef(cairoDateKey());
  // Fix165 K (team17 P3-2): Cairo-midnight flip resets ONLY the
  // daily counters — category (e.g. sleep duas) and TTS state
  // survive; the old todayKey-keyed remount discarded both.
  const hisnDayRef = useRef(todayKey);
  useEffect(() => {
    if (hisnDayRef.current === todayKey) return;
    hisnDayRef.current = todayKey;
    sessionDayRef.current = todayKey;
    setSessionCounts({});
    setProgress(loadAzkarProgress());
  }, [todayKey]);
  // Fix165 K (team17 P3-1): another tab's azkar progress shows
  // here instead of being overwritten by this tab's next tap.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === AZKAR_PROGRESS_STORAGE_KEY) {
        setProgress(loadAzkarProgress());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const category = getHisnCategory(categoryId) ?? HISN_CATEGORIES[0];
  const period = category.period;

  const applyProgress = (
    next: AzkarProgress,
    event?: {
      resetPeriod?: 'morning' | 'evening';
      completedPeriod?: 'morning' | 'evening';
    },
  ) => {
    setProgress(next);
    setSaveFailed(!saveAzkarProgress(next));
    onAzkarProgress?.(next, event);
  };

  // Review20 P3-10: TTS must not keep talking after leaving the
  // section or switching category.
  useEffect(() => () => {
    try { window.speechSynthesis?.cancel(); } catch { /* no TTS */ }
    // CrossC P3-3: cancelled speech must not leave aria-pressed
    // stuck on — returning ate the first tap as a stop-toggle.
    setSpeakingId(null);
  }, [categoryId]);

  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const speak = (id: string, text: string) => {
    try {
      // Army28 #9: tapping the speaking item stops it.
      if (speakingId === id) {
        window.speechSynthesis.cancel();
        setSpeakingId(null);
        return;
      }
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ar-EG';
      u.onend = () => setSpeakingId((cur) => (cur === id ? null : cur));
      u.onerror = () => setSpeakingId((cur) => (cur === id ? null : cur));
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
      setSpeakingId(id);
    } catch { /* TTS unavailable */ }
  };

  const countOf = (id: string): number =>
    period ? azkarCount(progress, period, id) : (sessionCounts[id] ?? 0);

  const tap = (id: string, repeat: number) => {
    // Army28 hisn midnight: resolve TODAY's base first — the done
    // check used yesterday's count, so a completed zikr blocked the
    // first tap of the new day, and reset saved yesterday's record.
    const today = cairoDateKey();
    // Fix165 K (team17 P3-1): always transition from the freshest
    // record — load* returns this tab's quota-failed cache when
    // storage is unchanged, the other tab's write when it changed.
    // The old date-match shortcut used stale component state and
    // overwrote the other tab's counts.
    const base = loadAzkarProgress();
    if (base !== progress) setProgress(base);
    // CrossC P3-4: capture staleness BEFORE assigning — the old
    // order made the ternary always read yesterday's count, so a
    // completed non-period zikr ate today's first tap.
    const sessionStale = sessionDayRef.current !== today;
    if (sessionStale) {
      sessionDayRef.current = today;
      setSessionCounts({});
    }
    const current = period
      ? azkarCount(base, period, id)
      : (sessionStale ? 0 : (sessionCounts[id] ?? 0));
    const countOf = (x: string) => (x === id ? current : 0);
    // Pass5 P3-4: done items ignore taps (aria-disabled, not
    // disabled — see the button below); no save/progress churn.
    if (countOf(id) >= repeat) return;
    if (period) {
      const next = incrementAzkar(base, period, id);
      const completed = azkarCompletion(base, period).percent < 100
        && azkarCompletion(next, period).percent >= 100;
      applyProgress(next, completed ? { completedPeriod: period } : undefined);
    }
    else setSessionCounts((prev) => ({ ...prev, [id]: Math.min((prev[id] ?? 0) + 1, repeat) }));
  };

  const reset = () => {
    const today = cairoDateKey();
    const base = loadAzkarProgress(); // freshest, see tap()
    if (period) {
      // Cross-fix P3-8: only a reset that actually clears TODAY's
      // progress may fire resetPeriod (which clears + tombstones the
      // race bit). On a stale day / already-empty period nothing was
      // reset today — a manually-checked race bit must survive.
      const hadProgressToday = base.date === today
        && Object.values(base[period] || {}).some((n) => Number(n) > 0);
      applyProgress(
        resetAzkarProgress(base, period),
        hadProgressToday ? { resetPeriod: period } : undefined,
      );
    }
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
      {saveFailed && (
        <div className={`${card} text-sm font-bold text-red-600`}>
          مساحة التخزين مليانة — تقدّم الأذكار شغال في الجلسة دي بس ومش بيتحفظ على الجهاز
        </div>
      )}
      {category.items.map((z) => {
        const count = countOf(z.id);
        const done = count >= z.repeat;
        return (
          <div key={z.id} className={`${card} ${done ? 'opacity-70' : ''}`}>
            <div className="flex items-start justify-between gap-2">
              <span className="text-sm font-black text-text-main">{z.title}</span>
              <button type="button" aria-label={`اسمع ${z.title}`}
                aria-pressed={speakingId === z.id} className={iconBtn}
                onClick={() => speak(z.id, z.text)}>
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
              className={`w-full min-h-[56px] rounded-xl font-black flex items-center justify-center gap-2 ${done ? 'bg-primary-soft text-primary cursor-default' : 'bg-primary text-primary-fg cursor-pointer active:scale-[0.99] transition-transform'}`}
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
const TasbihSection: React.FC<{
  todayKey: string;
  onRaceBit: () => void;
}> = ({ todayKey, onRaceBit }) => {
  const [state, setState] = useState<TasbihState>(() => loadTasbih());
  const [saveFailed, setSaveFailed] = useState(false);
  // Fix165 K (team17 P3-2): midnight flip zeroes daily counts via
  // loadTasbih normalization (phrase/target kept) without remount.
  const tasbihDayRef = useRef(todayKey);
  useEffect(() => {
    if (tasbihDayRef.current === todayKey) return;
    tasbihDayRef.current = todayKey;
    setState(loadTasbih());
  }, [todayKey]);
  // Fix165 K (team17 P3-1): other tab's counts show here live.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === TASBIH_STORAGE_KEY) setState(loadTasbih());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const phrase = tasbihPhrase(state);
  const roundDone = isTasbihRoundDone(state);

  const apply = (next: TasbihState) => {
    setState(next);
    setSaveFailed(!saveTasbih(next));
  };

  const tap = () => {
    // Midnight guard (P2-6): normalize zeroes yesterday's total, so
    // one post-midnight tap can't earn today's race bit unearned.
    // Fix165 K (team17 P3-1): freshest record first (see Hisn tap).
    const { state: next } = tapTasbih(normalizeTasbih(loadTasbih()));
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
            onClick={() => apply(setTasbihPhrase(normalizeTasbih(loadTasbih()), p.id))}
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
            onClick={() => apply(setTasbihTarget(normalizeTasbih(loadTasbih()), t))}
            className={`flex-1 min-h-[44px] rounded-xl border text-sm font-black cursor-pointer ${state.target === t ? selectedFill : 'border-surface-border text-text-main'}`}
          >
            {t === 0 ? 'حر' : t}
          </button>
        ))}
        <button type="button" aria-label="تصفير العدّاد" title="تصفير"
          onClick={() => apply(resetTasbihRound(normalizeTasbih(loadTasbih())))} className={iconBtn}>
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

      <p className="text-xs text-text-muted text-center">
        تغيير الذكر أو الهدف بيبدأ عدّ الجولة من صفر — مجموع النهاردة ثابت
      </p>
      {saveFailed && (
        <div className={`${card} text-sm font-bold text-red-600`}>
          مساحة التخزين مليانة — العدّاد شغال في الجلسة دي بس ومش بيتحفظ على الجهاز
        </div>
      )}
      <div className={`${card} text-center text-sm font-bold text-text-main`}>
        مجموع النهاردة: <span className="text-primary font-black">{state.total}</span>
        {tasbihFeedsRace(state) && <span className="text-text-muted"> · نقطة التسبيح اتحسبت في المتابعة</span>}
      </div>
    </div>
  );
};

const QuranSection: React.FC<{
  todayKey: string;
  onQuranRead?: () => void;
}> = ({ todayKey, onQuranRead }) => {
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
  // Fix165 K (team17 P3-4): play() pending state, set synchronously
  // on tap — on a slow connection the button showed Play for
  // seconds and a second tap restarted the load instead of
  // cancelling it.
  const [audioPending, setAudioPending] = useState(false);
  const [playingGlobal, setPlayingGlobal] = useState<number | null>(null);
  const [audioError, setAudioError] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);
  // Army28 audio generation guard: a superseded play()/error/end
  // callback must not flip state for the ayah now playing.
  const audioGenRef = useRef(0);
  // Pass5 P3-4: the roving tab stop follows arrow-key focus, so
  // Tab away + Shift+Tab back returns to the ayah the user had
  // arrowed to, not the current/first ayah.
  const [focusedAyah, setFocusedAyah] = useState<number | null>(null);

  const stopAudio = () => {
    audioGenRef.current += 1;
    const audio = audioRef.current;
    if (audio) {
      try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch { /* noop */ }
    }
    setPlaying(false);
    setAudioPending(false);
    setPlayingGlobal(null);
    setAudioError('');
  };
  // Review20 P3-10: audio stops on unmount (section/tab switch).
  useEffect(() => () => {
    audioGenRef.current += 1;
    const audio = audioRef.current;
    if (audio) {
      try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch { /* noop */ }
    }
  }, []);

  const progress = useMemo(() => khatmaProgress(reading), [reading]);
  const current = currentGlobalAyah(reading);
  const currentRef = globalToSurahAyah(current);
  const currentInBrowsedSurah = ayahs.some((x) => x.globalAyah === current);

  const readingRef = useRef(reading);
  const applyReading = (next: QuranReadingState) => {
    readingRef.current = next;
    setReading(next);
    setSaveFailed(!saveQuranReadingState(next));
  };
  // Fix165 K (team17 P3-2): midnight flip resets only the daily
  // count (load normalization) — browsed surah, verse and playing
  // audio survive; the old remount stopped تلاوة mid-ayah.
  const quranDayRef = useRef(todayKey);
  useEffect(() => {
    if (quranDayRef.current === todayKey) return;
    quranDayRef.current = todayKey;
    const fresh = loadQuranReadingState();
    readingRef.current = fresh;
    setReading(fresh);
  }, [todayKey]);
  // Fix165 K (team17 P3-1): other tab's khatma position shows
  // here (surah browsing/audio untouched).
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== QURAN_READING_STORAGE_KEY) return;
      const fresh = loadQuranReadingState();
      readingRef.current = fresh;
      setReading(fresh);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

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
    if ((playing || audioPending) && playingGlobal === global) {
      // Pause, or cancel a still-pending play() (team17 P3-4).
      audioGenRef.current += 1;
      audio.pause();
      setPlaying(false);
      setAudioPending(false);
      return;
    }
    const gen = ++audioGenRef.current;
    setAudioError('');
    // Pass2 P3: resume the same ayah where it paused instead of
    // resetting src (which restarted it from the beginning).
    const resuming = playingGlobal === global && audio.src
      && audio.currentTime > 0 && !audio.ended;
    if (!resuming) {
      audio.src = ayahAudioUrl(global);
      setPlayingGlobal(global);
    }
    audio.onended = () => {
      if (gen !== audioGenRef.current) return;
      setPlaying(false); setAudioPending(false); setPlayingGlobal(null);
    };
    audio.onerror = () => {
      if (gen !== audioGenRef.current) return;
      setPlaying(false); setAudioPending(false);
      setAudioError('تعذر تشغيل التلاوة — اتأكد من النت وحاول تاني');
    };
    setAudioPending(true);
    void audio.play()
      .then(() => {
        if (gen !== audioGenRef.current) return;
        setAudioPending(false);
        setPlaying(true);
      })
      .catch(() => {
        if (gen !== audioGenRef.current) return;
        setPlaying(false); setAudioPending(false);
        setAudioError('تعذر تشغيل التلاوة — اتأكد من النت وحاول تاني');
      });
  };

  const markRead = () => {
    // Pass6 P3-2: ignore taps while the ayah loads (the button is
    // aria-disabled then, not disabled — see below).
    // CrossC P3-9: also on verse-load ERROR — it used to advance
    // past an ayah never displayed and credit the race bit.
    if (!verse) return;
    stopAudio();
    // Fix165 K (team17 P3-1): transition from the freshest record.
    // If another tab already advanced past the displayed ayah,
    // adopt its position instead of regressing/skipping.
    const fresh = loadQuranReadingState();
    if (currentGlobalAyah(fresh) !== current) {
      readingRef.current = fresh;
      setReading(fresh);
      return;
    }
    // Midnight-normalize first (P2-6) so daily count is today's.
    const next = markAyahRead(normalizeQuranReadingState(fresh));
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
    if (global - 1 < loadQuranReadingState().lastReadGlobal) {
      const ok = await inAppConfirm(
        'ده هيرجع موضع الختمة لورا للآية دي. متأكد؟',
      );
      if (!ok) return;
    }
    stopAudio();
    // Army-worship #9 + Fix165 K team17 P3-1: freshest state after
    // the confirm await (incl. another tab's write) must not revert.
    applyReading(setCurrentAyah(
      normalizeQuranReadingState(loadQuranReadingState()), global));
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
            {(playing || audioPending) && playingGlobal === current ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
          </button>
          {/* Pass6 P3-2: aria-disabled while loading, NOT disabled
              — every «قرأتها» advance clears verse until the fetch
              lands, which disabled the focused button each ayah
              and dropped keyboard focus to <body>. markRead()
              ignores taps in that state; focus stays put. */}
          <button type="button"
            aria-disabled={!verse || undefined}
            className={`min-h-[44px] px-4 rounded-xl bg-primary text-primary-fg font-black flex items-center gap-2 ${!verse ? 'opacity-50 cursor-default' : 'cursor-pointer'}`}
            onClick={markRead}>
            <Check className="w-5 h-5" /> قرأتها — الآية اللي بعدها
          </button>
        </div>
        {audioError && <p className="text-sm text-red-600 pt-2">{audioError}</p>}
        {saveFailed && (
          <p className="text-sm font-bold text-red-600 pt-2">
            مساحة التخزين مليانة — موضع الختمة شغال في الجلسة دي بس ومش بيتحفظ على الجهاز
          </p>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button type="button" aria-label="السورة اللي قبلها" className={iconBtn}
          onClick={() => { stopAudio(); setSurah((s) => Math.max(1, s - 1)); }}>
          <ChevronRight className="w-5 h-5" />
        </button>
        <select
          aria-label="اختر سورة"
          className="flex-1 min-h-[44px] min-w-0 max-w-full rounded-lg border border-surface-border bg-surface px-2 text-sm"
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
                className="inline cursor-pointer hover:bg-primary-soft rounded px-0.5"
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
