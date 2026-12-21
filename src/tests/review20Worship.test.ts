/**
 * Review20 worship+Android fixes (19 items + visual toggle/arch).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review20Worship.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_WORSHIP_SETTINGS } from '../services/worship/worshipSettings';
import {
  MAX_AZKAR_NOTIFICATIONS, WORSHIP_CHANNELS, filterRestorableWorshipPending,
  planWorshipNotifications, worshipNotificationId, worshipPlanMatchesPending,
} from '../services/worship/worshipNotifications';
import { localDateKey as azkarDateKey } from '../services/worship/azkarProgress';
import {
  QuranOfflineError, emptyQuranReadingState, fetchSurahAyahs,
  normalizeQuranReadingState,
} from '../services/worship/quranService';
import {
  RACE_RESEND_AFTER_MS, deterministicRacePid, fetchRaceWithTimeout,
  loadRaceName, loadRaceStore, pushRaceBoard, racePid, saveRaceName,
  saveRaceStore, shouldSendRaceBody,
} from '../services/worship/raceTracker';
import {
  buildPrayerWidgetData, worshipRetryDelayMs,
} from '../services/worship/worshipSync';
import { isDisplayableScheduledNotification } from '../services/notificationService';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// P3-13: DST-start day azkar has no duplicate instants.
await check('P3-13 azkar planner: no duplicate instants on DST-start day', () => {
  const now = new Date('2026-04-23T20:00:00Z'); // Cairo 22:00 Apr 23
  const plan = planWorshipNotifications({
    ...DEFAULT_WORSHIP_SETTINGS,
    azkarEnabled: true, azkarIntervalMinutes: 15,
    azkarStartHour: 0, azkarEndHour: 0, // all day incl. 00-02
    adhanEnabled: false, beforePrayerEnabled: false, sahoorEnabled: false,
  }, now);
  const instants = plan.map((p) => p.at.getTime());
  assert.equal(new Set(instants).size, instants.length,
    `duplicate azkar instants: ${instants.length - new Set(instants).size}`);
  assert.ok(plan.length > 20, 'azkar plan unexpectedly small');
});

// P3-12: azkar + Quran day = Cairo day.
await check('P3-12 azkar/Quran dates are Cairo dates', () => {
  // 2026-12-17T22:30Z = Cairo 2026-12-18 00:30.
  const instant = new Date('2026-12-17T22:30:00Z');
  assert.equal(azkarDateKey(instant), '2026-12-18');
  const q = normalizeQuranReadingState(
    { ...emptyQuranReadingState(instant), daily: { date: '2026-12-17', count: 5 } },
    instant,
  );
  assert.equal(q.daily.date, '2026-12-18');
  assert.equal(q.daily.count, 0, 'yesterday daily count must reset on Cairo day');
});

// P3-11: quran fetch timeout, Arabic parse error, non-blocking cache.
await check('P3-11 surah fetch times out instead of hanging', async () => {
  const hangingFetch = ((_url: string, opts?: { signal?: AbortSignal }) =>
    new Promise((_resolve, reject) => {
      opts?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    })) as typeof fetch;
  await assert.rejects(
    fetchSurahAyahs(1, { fetchFn: hangingFetch, cache: null, timeoutMs: 30 }),
    (e: unknown) => e instanceof QuranOfflineError,
  );
});
await check('P3-11 malformed surah response errors in Arabic', async () => {
  const badFetch = (async () => ({
    ok: true, json: async () => ({ data: { ayahs: 'junk' } }),
  })) as unknown as typeof fetch;
  await assert.rejects(
    fetchSurahAyahs(1, { fetchFn: badFetch, cache: null }),
    (e: unknown) => e instanceof QuranOfflineError && /[\u0600-\u06FF]/.test((e as Error).message),
  );
});

// P2-8: quota-proof race pid/name/store.
await check('P2-8 race pid is deterministic from name when storage throws', () => {
  const quota = {
    getItem: (k: string) => (k.includes('raceName') ? 'بودا' : null),
    setItem: () => { throw new Error('QuotaExceededError'); },
  };
  assert.equal(racePid(quota), deterministicRacePid('بودا'));
  assert.equal(racePid(quota), racePid(quota), 'pid must be stable across calls/restarts');
});
await check('P2-8 in-memory store/name survive quota failure', () => {
  const quota = {
    getItem: () => null,
    setItem: () => { throw new Error('QuotaExceededError'); },
  };
  const store = { '2026-12-17': { p: [1, 0, 0, 0, 0], a: 1, q: 1, t: 0, k: 0, f: 0 } };
  assert.equal(saveRaceStore(store, quota), false);
  assert.deepEqual(loadRaceStore(quota), store, 'load must not revert to stale storage');
  assert.equal(saveRaceName('بودا', quota), 'بودا');
  assert.equal(loadRaceName(quota), 'بودا');
});

// P3-15: pushes are serialized in call order.
await check('P3-15 race pushes land in order', async () => {
  const order: string[] = [];
  let call = 0;
  const slowFirst = (async (_url: string, opts: { body: string }) => {
    const mine = ++call;
    const mask = JSON.parse(opts.body).mask;
    await new Promise((r) => setTimeout(r, mine === 1 ? 40 : 0));
    order.push(String(mask));
    return { ok: true };
  }) as unknown as typeof fetch;
  const day = (q: number) => ({ p: [0, 0, 0, 0, 0], a: 0, q, t: 0, k: 0, f: 0 });
  const today = new Date().toISOString().slice(0, 10);
  const { cairoDateKey } = await import('../services/worship/raceTracker');
  const key = cairoDateKey();
  void today;
  await Promise.all([
    pushRaceBoard({ [key]: day(0) }, 'بودا', '', slowFirst),
    pushRaceBoard({ [key]: day(1) }, 'بودا', '', slowFirst),
  ]);
  assert.deepEqual(order, ['0', '128'], 'older body must not land last');
});

// P2-4: widget payload carries city + upcoming rollover.
await check('P2-4 widget payload has city, nextAt, upcoming', () => {
  const data = buildPrayerWidgetData(DEFAULT_WORSHIP_SETTINGS, new Date('2026-12-17T10:00:00Z'));
  assert.ok(data.city.length > 0, 'city wiped');
  assert.ok((data.nextAt ?? 0) > Date.parse('2026-12-17T10:00:00Z'));
  assert.ok((data.upcoming?.length ?? 0) >= 5);
  const ats = data.upcoming!.map((u) => u.at);
  assert.deepEqual(ats, [...ats].sort((a, b) => a - b));
});

// Source-level checks for native/UI wiring that needs a device.
await check('P1-1 exact-only native alarms + JS suppression gate', () => {
  const plugin = read('android/app/src/main/java/com/glueck/app/WorshipPlugin.java');
  assert.ok(!plugin.includes('setAndAllowWhileIdle('), 'inexact fallback still schedules');
  assert.ok(plugin.includes('exactAllowed'));
  assert.ok(plugin.includes('KEY_ALARMS'), 'alarms not persisted for boot');
  const sync = read('src/services/worship/worshipSync.ts');
  assert.ok(sync.includes('res.exactAllowed ? res.scheduled : 0'));
  const receiver = read('android/app/src/main/java/com/glueck/app/AdhanReceiver.java');
  assert.ok(receiver.includes('catch (Throwable'), 'receiver FGS start unguarded');
  assert.ok(receiver.includes('postFallbackNotification'));
});
await check('P1-2/P2-3 boot receiver + manifest + foreground resync', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.ok(manifest.includes('AdhanBootReceiver'));
  assert.ok(manifest.includes('BOOT_COMPLETED'));
  assert.ok(manifest.includes('MY_PACKAGE_REPLACED'));
  const boot = read('android/app/src/main/java/com/glueck/app/AdhanBootReceiver.java');
  assert.ok(boot.includes('reschedulePersistedAlarms'));
  assert.ok(boot.includes('pruneStaleWorshipNotifications'));
  assert.ok(boot.includes('NOTIFICATION_STORE'));
  const sync = read('src/services/worship/worshipSync.ts');
  assert.ok(sync.includes('visibilitychange'));
  assert.ok(sync.includes('FULL_ADHAN_HORIZON_DAYS = 7'));
});
await check('P2-7 master/cancel-all govern worship', () => {
  const ns = read('src/services/notificationService.ts');
  assert.ok(ns.includes('cancelWorshipNotifications()'));
  assert.ok(ns.includes('cancelFullAdhanAlarms()'));
  assert.ok(ns.includes('clearPrayerWidgetData()'));
  assert.ok(ns.includes('syncWorshipSchedules()'));
  const sync = read('src/services/worship/worshipSync.ts');
  assert.ok(sync.includes('isWorshipMasterEnabled'));
  assert.ok(sync.includes('dl_notification_settings'));
});
await check('P2-5/P2-6/P3-10/P3-16 WorshipView wiring', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.ok(view.includes('onAzkarProgress'));
  assert.ok(view.includes('onQuranRead'));
  // Fix165 K team17 P3-2: no midnight remount (discarded Quran
  // audio/browsing + Hisn category); todayKey prop resets counters.
  assert.ok(!/<(Hisn|Quran|Tasbih)Section\s+key=/.test(view), 'midnight remount is back');
  assert.ok(view.includes('todayKey={todayKey}'), 'day-flip prop missing');
  assert.ok(view.includes('normalizeTasbih(loadTasbih())'), 'tasbih midnight/fresh guard missing');
  assert.ok(view.includes('speechSynthesis?.cancel()'), 'TTS cleanup missing');
  assert.ok(view.includes("removeAttribute('src')"), 'quran audio cleanup missing');
  assert.ok(!view.includes('window.confirm('), 'window.confirm is back in worship');
  assert.ok(view.includes('await inAppConfirm('), 'ayah backward-jump confirm missing');
  // Army28: owed previous names are a persisted list; cleared only
  // once their pushes landed.
  assert.ok(view.includes('prevNamesRef.current = []'), 'name clear fix missing');
  assert.ok(view.includes('if (pushed && prevs.length)'), 'rename retry fix missing');
  assert.ok(view.includes('storeRef.current'), 'race sync must use in-memory store');
});
await check('visual toggle pill + prayer arch + 1s ticks', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.ok(!view.includes('w-12 h-7 min-h-[44px]'), 'deformed toggle class remains');
  assert.ok(view.includes('block w-12 h-7 rounded-full'));
  // Pass2: 1s tick isolated to PrayerCountdown, not the whole page.
  assert.ok(view.includes('const PrayerCountdown'));
  assert.equal((view.match(/setInterval\(\(\) => setTick/g) || []).length, 1,
    'only the countdown ticks every second');
  const card = read('src/components/PrayerHomeCard.tsx');
  assert.ok(card.includes('h-[104px] w-[104px] opacity-[0.12]'));
  assert.ok(card.includes('mask-image'));
  assert.ok(card.includes('buildPrayerWidgetData(settings)'));
  assert.ok(!card.includes("city: ''"), 'card still wipes widget city');
});
await check('P3-17/P3-18/P3-19 settings + service + restore', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.ok(view.includes('بتشتغل على تطبيق الموبايل بس'), 'web note missing');
  assert.ok(view.includes('requestNotificationPermission'), 'permission request missing');
  assert.ok(view.includes('checkExactAdhanPermission'), 'exact-alarm row missing');
  const svc = read('android/app/src/main/java/com/glueck/app/AdhanService.java');
  assert.ok(svc.includes('AudioFocusRequest'));
  assert.ok(svc.includes('PARTIAL_WAKE_LOCK'));
  assert.ok(svc.includes('prepareAsync()'));
  const notif = read('src/services/worship/worshipNotifications.ts');
  assert.ok(notif.includes('previousPending'), 'restore-on-failure missing');
  const widget = read('android/app/src/main/java/com/glueck/app/PrayerTimesWidget.java');
  assert.ok(widget.includes('upcoming'));
  assert.ok(widget.includes('formatCountdown'));
});

console.log(`review20Worship: ${passed} checks passed`);

// ---- Review20 pass2 ----
await check('pass2 P2-1/P1-2 adhan channel v3 full spec, service fallback', () => {
  assert.equal(WORSHIP_CHANNELS.adhan, 'worship_adhan_v3');
  const notif = read('src/services/worship/worshipNotifications.ts');
  assert.ok(notif.includes("'worship_adhan_v2',"), 'poisoned v2 not in legacy delete list');
  for (const f of ['AdhanReceiver.java', 'AdhanService.java']) {
    const java = read(`android/app/src/main/java/com/glueck/app/${f}`);
    assert.ok(java.includes('"worship_adhan_v3"'), `${f} not on v3`);
    assert.ok(java.includes('IMPORTANCE_MAX'), `${f} channel not MAX`);
    assert.ok(java.includes('"notif_bell"'), `${f} channel soundless`);
    assert.ok(!java.includes('String channelId = "worship_adhan_v2"'), `${f} still creates v2`);
  }
  const svc = read('android/app/src/main/java/com/glueck/app/AdhanService.java');
  assert.ok(svc.includes('postFallbackNotification(prayerName)'),
    'startForeground refusal has no in-service fallback');
  assert.ok(svc.includes('stopPlaybackWithFallback()'), 'failure paths still silent');
});
await check('pass2 P2-5 audio focus: denied/duck/prepare-loss/pre-O abandon', () => {
  const svc = read('android/app/src/main/java/com/glueck/app/AdhanService.java');
  assert.ok(svc.includes('AUDIOFOCUS_REQUEST_GRANTED'), 'focus result ignored');
  assert.ok(svc.includes('setVolume(0.2f, 0.2f)'), 'CAN_DUCK does not duck');
  assert.ok(svc.includes('if (pausedForFocus) return;'), 'onPrepared starts over a call');
  assert.ok(svc.includes('abandonAudioFocus(focusListener)'), 'pre-O abandon missing');
});
await check('pass2 P2-7 restore never resurrects disabled kinds or landed chunks', () => {
  const mk = (kind: 'adhan' | 'azkar', slot: number) => ({
    id: worshipNotificationId(kind, '2026-12-18', slot),
    extra: { worship: true, kind, dateStr: '2026-12-18' },
  });
  const prev = [mk('adhan', 0), mk('azkar', 600), mk('azkar', 605)];
  const settings = { ...DEFAULT_WORSHIP_SETTINGS, adhanEnabled: false, azkarEnabled: true };
  const landed = new Set([prev[1].id]);
  const out = filterRestorableWorshipPending(prev, settings, landed);
  assert.deepEqual(out.map((n) => n.id), [prev[2].id],
    'disabled adhan resurrected or landed chunk overwritten');
});
await check('pass2 azkar cap covers full 24h at 5 minutes', () => {
  assert.ok(MAX_AZKAR_NOTIFICATIONS >= 288);
  const now = new Date('2026-12-17T10:00:00Z');
  const plan = planWorshipNotifications({
    ...DEFAULT_WORSHIP_SETTINGS,
    azkarEnabled: true, azkarIntervalMinutes: 5,
    azkarStartHour: 0, azkarEndHour: 0,
    adhanEnabled: false, beforePrayerEnabled: false, sahoorEnabled: false,
  }, now);
  const azkar = plan.filter((n) => n.kind === 'azkar');
  assert.ok(azkar.length > 200, `azkar stops early: ${azkar.length}`);
  const last = Math.max(...azkar.map((n) => n.at.getTime()));
  assert.ok(last > now.getTime() + 20 * 3600000, 'azkar horizon under 20h');
});
await check('pass2 race cache: external wipe wins, no-storage unhealthy, pid stable', async () => {
  const { raceStorageHealthy: healthy } = await import('../services/worship/raceTracker');
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, v); },
  };
  saveRaceName('بودا', storage);
  assert.equal(loadRaceName(storage), 'بودا');
  const pid1 = racePid(storage);
  mem.clear(); // external wipe in-session
  assert.equal(loadRaceName(storage), '', 'cache resurrected wiped name');
  assert.deepEqual(loadRaceStore(storage), {}, 'cache resurrected wiped store');
  saveRaceName('اسم جديد', null);
  assert.equal(healthy(), false, 'no storage marked healthy');
  // Rename with failing pid write keeps the session pid.
  const quota = {
    getItem: (k: string) => (k.includes('raceName') ? 'بودا' : null),
    setItem: () => { throw new Error('QuotaExceededError'); },
  };
  const q1 = racePid(quota);
  saveRaceName('بودا٢', quota);
  assert.equal(racePid(quota), q1, 'pid changed on rename');
  void pid1;
});
await check('pass2 sync coalesce + master dedupe + partial native keeps Capacitor', () => {
  const sync = read('src/services/worship/worshipSync.ts');
  assert.ok(sync.includes('syncTrailing'), 'sync queue does not coalesce');
  // Stale pin updated: raw value is parsed first (masterFlag:
  // 'false'/'off'/0 variants), and the no-change dedupe compares the
  // PARSED value — same dedupe, stronger (variant no-change also dedupes).
  assert.ok(sync.includes('parsed !== effectiveBefore'), 'master no-change still syncs');
  assert.ok(sync.includes('nativeAdhanScheduled >= nativeAlarmsWanted'),
    'partial native schedule still silences Capacitor adhan');
  const view = read('src/components/WorshipView.tsx');
  assert.ok(view.includes('مفتاح الإشعارات الرئيسي مقفول'), 'master-off notice missing');
  assert.ok(view.includes('if (ok) updateWorshipSettings(patch)'),
    'permission-denied still saves ON');
  assert.ok(view.includes('applyRacePatch'), 'checklist still patches stale store');
  assert.ok(view.includes('audio.onerror'), 'quran audio error silent');
  assert.ok(view.includes('const resuming'), 'quran resume restarts ayah');
});
// --- Review20 pass3 (worship + visual) -------------------------------------

await check('pass3 P2-2 retry: permission denial never retries, others capped+backoff', () => {
  assert.equal(worshipRetryDelayMs('Notifications not enabled on this device', 0), null);
  assert.equal(worshipRetryDelayMs('permission denied', 0), null);
  assert.equal(worshipRetryDelayMs(undefined, 0), null);
  assert.equal(worshipRetryDelayMs('boom', 0), 60000);
  assert.equal(worshipRetryDelayMs('boom', 1), 300000);
  assert.equal(worshipRetryDelayMs('boom', 2), 900000);
  assert.equal(worshipRetryDelayMs('boom', 3), null, 'retry loop unbounded');
});

await check('pass3 P2-6 identical worship plan matches pending (no cancel window)', () => {
  const at = new Date('2026-12-18T03:12:00Z');
  const plan = [{ id: 20000001, at }, { id: 20000002, at: new Date(at.getTime() + 60000) }];
  assert.ok(worshipPlanMatchesPending(plan, [
    { id: 20000002, schedule: { at: new Date(at.getTime() + 60000) } },
    { id: 20000001, schedule: { at: at.toISOString() } },
  ]));
  assert.ok(!worshipPlanMatchesPending(plan, [{ id: 20000001, schedule: { at } }]));
  assert.ok(!worshipPlanMatchesPending(plan, [
    { id: 20000001, schedule: { at } },
    { id: 20000002, schedule: { at } },
  ]), 'moved instant must reschedule');
  const notif = read('src/services/worship/worshipNotifications.ts');
  assert.ok(notif.indexOf('LocalNotifications.schedule({ notifications: chunk })')
    < notif.indexOf('const staleIds'),
    'stale cancel must come after scheduling the new plan');
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('lastForegroundRebuildRef'), 'foreground rebuild unthrottled');
  assert.ok(ctx.includes('now - lastForegroundRebuildRef.current < 60000'));
});

await check('pass3 P2-5 race fetch times out even if fetch ignores abort', async () => {
  const hanging = (() => new Promise(() => {})) as unknown as typeof fetch;
  await assert.rejects(
    fetchRaceWithTimeout(hanging, 'https://example.invalid/', {}, 30),
    /timeout/);
  // Dedupe expiry: identical body resends after the window.
  assert.ok(!shouldSendRaceBody('a', 'a', 1000, 1000 + RACE_RESEND_AFTER_MS - 1));
  assert.ok(shouldSendRaceBody('a', 'a', 1000, 1000 + RACE_RESEND_AFTER_MS));
  assert.ok(shouldSendRaceBody('b', 'a', 1000, 1000));
  const view = read('src/components/WorshipView.tsx');
  assert.ok(view.includes('syncSeqRef'), 'race sync responses unsequenced');
});

await check('pass3 P3-3 quran cache read timeout falls through to network', async () => {
  const hangingCache = {
    get: () => new Promise<null>(() => {}),
    set: async () => {},
  };
  const okFetch = (async () => ({
    ok: true,
    json: async () => ({
      data: {
        number: 1,
        ayahs: [1, 2, 3, 4, 5, 6, 7].map((n) => ({
          number: n, numberInSurah: n, text: `ayah ${n}`,
        })),
      },
    }),
  })) as unknown as typeof fetch;
  const res = await fetchSurahAyahs(1, {
    fetchFn: okFetch, cache: hangingCache, cacheTimeoutMs: 30,
  });
  assert.equal(res.source, 'network');
  assert.equal(res.ayahs.length, 7);
  const view = read('src/components/WorshipView.tsx');
  assert.ok(view.includes('setVerse(null);'), 'stale verse not cleared on change');
});

await check('pass3 P2-1/P3-7 full-screen grant surfaced, grants resync', () => {
  const plugin = read('android/app/src/main/java/com/glueck/app/WorshipPlugin.java');
  assert.ok(plugin.includes('canUseFullScreenIntent()'));
  assert.ok(plugin.includes('ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT'));
  const view = read('src/components/WorshipView.tsx');
  assert.ok(view.includes('إذن شاشة الأذان الكاملة مش مفعّل'), 'no full-screen row');
  assert.ok(view.includes('openFullScreenAdhanSettings'));
  assert.ok(view.includes('toggleNotif({ fullAdhanEnabled: v }, v)'),
    'full-adhan toggle bypasses notification permission');
  assert.ok(view.includes('prevGrantsRef'), 'grant return does not resync');
});

await check('pass3 P2-3/P2-4 adhan activity finishes, focus loss falls back', () => {
  const activity = read('android/app/src/main/java/com/glueck/app/AdhanActivity.java');
  assert.ok(activity.includes('onNewIntent'), 'second adhan stacks a copy');
  assert.ok(activity.includes('ACTION_ADHAN_FINISHED'));
  assert.ok(activity.includes('SAFETY_TIMEOUT_MS'));
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.ok(manifest.includes('android:launchMode="singleTop"'));
  const service = read('android/app/src/main/java/com/glueck/app/AdhanService.java');
  const loss = service.slice(service.indexOf('AUDIOFOCUS_LOSS)'));
  assert.ok(loss.slice(0, 400).includes('stopPlaybackWithFallback()'),
    'permanent focus loss still silent');
  assert.ok(service.includes('sendBroadcast(new Intent(ACTION_ADHAN_FINISHED)'));
  assert.ok(service.includes('focusGeneration'), 'stale focus listener unguarded');
});

await check('pass3 P2-7/P3-1/P3-2 escape page, deferred tabs, dialog stack', () => {
  const shortcuts = read('src/hooks/useDesktopShortcuts.ts');
  assert.ok(shortcuts.includes("querySelector('[data-drill-in-page]')"));
  assert.ok(shortcuts.includes('requestBackStep()'));
  const app = read('src/App.tsx');
  assert.ok(!app.includes('10 * 60 * 1000'), 'deferred tab still expires silently');
  const deepLink = app.slice(app.indexOf('const handleDeepLink'),
    app.indexOf('const handleDeepLinkRef'));
  assert.ok(!deepLink.includes("setActiveTab('"),
    'deep link still switches tab under an open page');
  assert.ok(deepLink.includes("goToTabWhenPagesClosed('payments')"));
  const dialog = read('src/shared/inAppDialog.ts');
  assert.ok(dialog.includes('confirmStack'), 'stacked confirms share Escape');
  assert.ok(dialog.includes('stopImmediatePropagation'));
});

await check('pass3 P3-4 electron print window + external fallback', () => {
  const main = read('electron/main.cjs');
  assert.ok(main.includes("url === 'about:blank'"), 'print window still denied');
  assert.ok(main.includes('overrideBrowserWindowOptions'));
  assert.ok(main.includes('did-create-window'), 'print child uncontained');
  assert.ok(main.includes('whatsappHttpsFallback'), 'no wa.me fallback');
  assert.ok(main.includes('openExternalWithFallback'));
});

await check('pass3 P3-5 queue hides worship/reserved, clear-all scoped', () => {
  assert.ok(!isDisplayableScheduledNotification({ id: 20000123 }));
  assert.ok(!isDisplayableScheduledNotification({ id: 5, extra: { worship: true } }));
  assert.ok(!isDisplayableScheduledNotification({ id: 777001 }));
  assert.ok(isDisplayableScheduledNotification({ id: 1000001 }));
  const ctx = read('src/context/AppContext.tsx');
  const clearAll = ctx.slice(ctx.indexOf('cancelAllPendingScheduledNotifications = useCallback'));
  assert.ok(clearAll.slice(0, 600).includes('includeSnoozed: true }'),
    'clear-all still wipes worship then resurrects it');
});

await check('pass3 P3-6 stale worship page + prayer card aria; visual toast/homework', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.ok(view.includes('setBoundaryTick'), 'page stale across prayer boundary');
  const card = read('src/components/PrayerHomeCard.tsx');
  assert.ok(card.includes('next.labelAr} · ${formatPrayerTimeAr(next.time)} ·'),
    'aria-label still hides next prayer');
  const css = read('src/index.css');
  assert.ok(css.includes('translate: none;'), 'PC toast still shifted off-screen');
  const hw = read('src/components/HomeworkFollowUpModal.tsx');
  assert.ok(hw.includes('dir="auto" title={p.groupName}'),
    'homework group name still tail-truncated');
});

console.log(`review20Worship pass3: ${passed} checks passed`);
