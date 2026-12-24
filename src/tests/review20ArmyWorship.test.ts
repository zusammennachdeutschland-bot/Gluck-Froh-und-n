/**
 * Review20 army27/28/29 + broad worship fix batch.
 * Prayer/Quran/azkar/race/Android-native. Native Java is asserted
 * structurally (uncompiled here — APK + device confirmation owed).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cairoDateKey, emptyRaceDay, loadRacePrevNames, mergeRaceBoardIntoStore,
  normalizeRaceStore, patchRaceDay, raceMask, saveRacePrevNames,
  validateBoardResponse,
} from '../services/worship/raceTracker';
import {
  QURAN_CACHE_TTL_MS, fetchSurahAyahs, unwrapQuranCacheEntry,
  wrapQuranCacheEntry,
} from '../services/worship/quranService';
import {
  updateWorshipSettings, worshipSettingsStorageHealthy,
} from '../services/worship/worshipSettings';
import { worshipPlanMatchesPending } from '../services/worship/worshipNotifications';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
let checks = 0;
const check = (name: string, fn: () => void | Promise<void>) => Promise.resolve()
  .then(fn).then(() => { checks += 1; console.log(`ok - ${name}`); });

const today = cairoDateKey();

// P2 second-device overwrite: board mask/days merge into stale store.
await check('board merge raises stale second-device store, respects suppression', () => {
  const stale = { [today]: { ...emptyRaceDay(), q: 0, s: 1 << 7 } };
  const board = validateBoardResponse({
    show: true, me: 'pid1',
    players: [{
      pid: 'pid1', name: 'بودا', today: 4, week: 4, total: 4, seen: 1,
      mask: 0b010100111, // fajr+dhuhr+asr (bits0-2) + morning (5) + quran (7)
    }],
  });
  const merged = mergeRaceBoardIntoStore(stale, board, 'بودا', today);
  assert.deepEqual(merged[today].p.slice(0, 3), [1, 1, 1]);
  assert.equal(merged[today].a & 1, 1);
  assert.equal(merged[today].q, 0, 'manual uncheck suppression wins over board');
  // No my row -> unchanged reference.
  assert.equal(mergeRaceBoardIntoStore(stale, { players: [], show: false }, 'بودا', today), stale);
});

// Board validation.
await check('board validation sanitizes garbage players', () => {
  const board = validateBoardResponse({
    show: 'yes', me: 42,
    players: [
      { pid: 'a', name: 'بودا', today: 99, week: NaN, total: -5, seen: 'x', mask: 99999 },
      { pid: 'a', name: 'بودا', today: 3, week: 3, total: 3, seen: 2, mask: 1 },
      { pid: 7, name: 'x' }, { pid: 'b', name: 9 }, null, 'junk',
      { pid: 'c', name: 'عماد', today: 2, week: 9, total: 20, seen: 3, days: { [today]: 50, bad: 3 } },
    ],
  });
  assert.equal(board.show, false);
  assert.equal(board.me, undefined);
  assert.equal(board.players.length, 2, 'dup pid deduped, garbage dropped');
  const boda = board.players.find((p) => p.pid === 'a')!;
  assert.ok(boda.today <= 10 && Number.isFinite(boda.week));
  assert.ok((boda.mask ?? 0) <= 0b111111111);
  assert.equal(board.players.find((p) => p.pid === 'c')!.days![today], 10);
});

// Auto-fill suppression persists through sanitize/patch.
await check('suppression mask sanitizes and survives patch', () => {
  const store = normalizeRaceStore({ [today]: { ...emptyRaceDay(), s: 0b111111111 } });
  assert.equal(store[today].s, 0b111111111, 'crossC: tombstone bits 0-8 kept');
  const next = patchRaceDay(store, today, (d) => ({ ...d, q: 1 }));
  assert.equal(next[today].s, 0b111111111);
  assert.equal(raceMask(next[today]) & (1 << 7), 1 << 7);
  const view = read('src/components/WorshipView.tsx');
  assert.ok(view.includes('suppressed & (1 << 5)'), 'autoFill respects suppression');
  assert.ok(view.includes('const s = on ? (d.s ?? 0) | bit'), 'uncheck records suppression');
});

// Race-name orphan: prevs persist.
await check('pending prev names persist across restarts', () => {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, v); },
  };
  assert.equal(saveRacePrevNames(['بودا'], storage), true);
  assert.deepEqual(loadRacePrevNames(storage), ['بودا']);
  const view = read('src/components/WorshipView.tsx');
  assert.ok(view.includes('loadRacePrevNames()'));
  assert.ok(view.includes('saveRacePrevNames(prevNamesRef.current)'));
  assert.ok(view.includes('fetchRaceBoard(who)'), 'merge-before-push in sync');
  assert.ok(view.indexOf('mergeRaceBoardIntoStore(latest, before')
    < view.indexOf('pushRaceBoard(storeRef.current, who, prev)'),
  'board merge happens before the push');
});

// Quran cache expiry.
await check('quran cache wrapper expires, legacy accepted once', async () => {
  const payload = { data: { number: 112, ayahs: [] } };
  const fresh = unwrapQuranCacheEntry(wrapQuranCacheEntry(payload, 1000), 2000);
  assert.equal(fresh?.fresh, true);
  const expired = unwrapQuranCacheEntry(
    wrapQuranCacheEntry(payload, 1000), 1000 + QURAN_CACHE_TTL_MS + 1);
  assert.equal(expired?.fresh, false);
  assert.equal(unwrapQuranCacheEntry(payload)?.legacy, true);

  // Expired cache + offline -> stale text served, not an error.
  const ayahs = [1, 2, 3, 4].map((n) => ({
    number: 6221 + n, numberInSurah: n, text: `آية ${n}`,
  }));
  // Surah 112 first global ayah is 6222.
  ayahs.forEach((a, i) => { a.number = 6222 + i; });
  const staleEntry = wrapQuranCacheEntry(
    { data: { number: 112, ayahs } }, Date.now() - QURAN_CACHE_TTL_MS - 1000);
  const cache = {
    get: async () => staleEntry,
    set: async () => undefined,
  };
  const res = await fetchSurahAyahs(112, {
    cache,
    fetchFn: (async () => { throw new Error('offline'); }) as typeof fetch,
  });
  assert.equal(res.source, 'cache');
  assert.equal(res.ayahs.length, 4);
});

// Settings persist boolean.
await check('settings persist failure is visible, not silent', () => {
  const g = globalThis as { localStorage?: unknown };
  const prev = g.localStorage;
  g.localStorage = {
    getItem: () => null,
    setItem: () => { throw new Error('quota'); },
  };
  try {
    updateWorshipSettings({ azkarEnabled: true });
    assert.equal(worshipSettingsStorageHealthy(), false);
  } finally {
    if (prev === undefined) delete g.localStorage;
    else g.localStorage = prev;
  }
  const view = read('src/components/WorshipView.tsx');
  for (const needle of [
    'settingsSaveFailed', 'setSaveFailed(!saveAzkarProgress(next))',
    'setSaveFailed(!saveTasbih(next))', 'setSaveFailed(!saveQuranReadingState(next))',
    'nameSaveFailed',
  ]) assert.ok(view.includes(needle), `silent-save surface: ${needle}`);
});

// Hisn midnight + audio generation + permission toggle race + Cairo day.
await check('hisn midnight, audio generation, toggle race, Cairo keying', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.ok(view.includes('const base = loadAzkarProgress();')); // Fix165 K: freshest, other-tab safe
  assert.ok(view.includes('sessionDayRef'));
  assert.ok(view.includes('resetAzkarProgress(base, period)'));
  assert.ok(view.includes('audioGenRef'));
  assert.ok(view.includes('if (gen !== audioGenRef.current) return;'));
  assert.ok(view.includes('toggleSeqRef'));
  assert.ok(view.includes('if (seq !== toggleSeqRef.current) return;'));
  const card = read('src/components/PrayerHomeCard.tsx');
  assert.ok(card.includes('const dayKey = cairoDateKey(now);'));
  assert.ok(!card.includes('now.getFullYear()}-${now.getMonth()'));
});

// Android native structural checks.
await check('android: exported/directBoot/commit/watchdog/generation/channel/widget', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const boot = manifest.slice(manifest.indexOf('.AdhanBootReceiver') - 400,
    manifest.indexOf('.AdhanBootReceiver') + 600);
  assert.ok(boot.includes('android:exported="false"'), 'boot receiver not exported');
  assert.ok(boot.includes('android:directBootAware="true"'));
  assert.ok(manifest.includes('LOCKED_BOOT_COMPLETED'));
  for (const comp of ['.AdhanReceiver', '.AdhanService', '.PrayerTimesWidget']) {
    const slice = manifest.slice(manifest.indexOf(comp) - 200, manifest.indexOf(comp) + 300);
    assert.ok(slice.includes('directBootAware'), `${comp} directBootAware`);
  }
  const plugin = read('android/app/src/main/java/com/glueck/app/WorshipPlugin.java');
  assert.ok(!plugin.includes('.apply()'), 'commit() everywhere in plugin');
  assert.ok(plugin.includes('createDeviceProtectedStorageContext'));
  assert.ok(plugin.includes('Cancel only codes the new list no longer uses'),
    'schedule-then-cancel-stale');
  assert.ok(!plugin.includes('static int scheduleAlarms(Context context, JSONArray alarms) {\n        cancelAllAlarms(context);'));
  const bootJava = read('android/app/src/main/java/com/glueck/app/AdhanBootReceiver.java');
  assert.ok(bootJava.includes('editor.commit()'));
  assert.ok(bootJava.includes('ACTION_BOOT_COMPLETED.equals(action)'), 'action whitelist');
  assert.ok(bootJava.includes('isWorshipExtra'));
  assert.ok(bootJava.includes("yyyy-MM-dd'T'HH:mm:ss'Z'"), 'robust prune date parse');
  const service = read('android/app/src/main/java/com/glueck/app/AdhanService.java');
  assert.ok(service.includes('playbackGeneration'));
  assert.ok(service.includes('WATCHDOG_MS'));
  assert.ok(service.includes('PREPARE_TIMEOUT_MS'));
  assert.ok(service.includes('mp == player'), 'MediaPlayer identity guard');
  for (const f of ['AdhanReceiver.java', 'AdhanService.java']) {
    const java = read(`android/app/src/main/java/com/glueck/app/${f}`);
    assert.ok(java.includes('setLightColor(0xFFD4AF37)'), `${f} channel light colour = JS spec`);
    assert.ok(!java.includes('setVibrationPattern(new long[]{0, 400, 200, 400});\n                channel.enableLights'),
      `${f} fallback channel pattern divergence removed`);
  }
  const widget = read('android/app/src/main/java/com/glueck/app/PrayerTimesWidget.java');
  assert.ok(widget.includes('IslamicCalendar'));
  assert.ok(widget.includes('Africa/Cairo'));
  assert.ok(widget.includes('WorshipPlugin.prefs(context)'));
});


// Army27/28/29 + broad-worship items found in the actual reports
// (~/workspace/review20-army*.md, not review/).
await check('identical-plan match compares channel/title/body', () => {
  const at = new Date(Date.now() + 3600000);
  const plan = [{ id: 1, at, channelId: 'worship_adhan_v3', title: 't', body: 'b' }];
  assert.equal(worshipPlanMatchesPending(plan,
    [{ id: 1, schedule: { at }, channelId: 'worship_adhan_v2', title: 't', body: 'b' }]), false);
  assert.equal(worshipPlanMatchesPending(plan,
    [{ id: 1, schedule: { at }, channelId: 'worship_adhan_v3', title: 't', body: 'b' }]), true);
  const notif = read('src/services/worship/worshipNotifications.ts');
  assert.ok(notif.indexOf('await initWorshipNotificationChannels();')
    < notif.indexOf('worshipPlanMatchesPending(plan, previousPending)'),
  'channel migration runs before identical-plan return');
  assert.ok(notif.includes('actionTypesRegistered'), 'action types retry separately');
  assert.ok(notif.includes('cancelWorshipNotificationsResult'));
  const sync = read('src/services/worship/worshipSync.ts');
  assert.ok(sync.includes('cancelError'), 'master-off cancel failure retries');
  const view = read('src/components/WorshipView.tsx');
  for (const needle of [
    'loadRaceStore()', "window.addEventListener('storage', onStorage)",
    'localWeek', 'rankedAll.slice(0, 20)', 'maskFresh',
    'speakingId', 'readingRef.current', 'settingsOpenFailed',
  ]) assert.ok(view.includes(needle), `view fix: ${needle}`);
  const card = read('src/components/PrayerHomeCard.tsx');
  assert.ok(card.includes('raceSaveFailedDay === raceDayKey'));
  assert.ok(card.includes("e.key === 'Enter' && e.shiftKey"));
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.ok(manifest.includes('SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED'));
  assert.ok(manifest.includes('QUICKBOOT_POWERON'));
  const boot = read('android/app/src/main/java/com/glueck/app/AdhanBootReceiver.java');
  assert.ok(!boot.includes('group.size() >= 4'), 'dead prune heuristic removed');
  assert.ok(boot.includes('e.getValue() <= now'), 'no 60s prune grace');
  const plugin = read('android/app/src/main/java/com/glueck/app/WorshipPlugin.java');
  assert.ok(plugin.includes('now - 120000L'), 'due adhan not eaten by resync');
  assert.ok(plugin.includes('openAppDetailsSettings'));
  assert.ok(plugin.includes('ret.put("opened", opened)'));
  const wm = read('android/app/src/main/java/com/glueck/app/WidgetManagerPlugin.java');
  assert.ok(wm.includes('PrayerTimesWidget.class'));
  const svc = read('android/app/src/main/java/com/glueck/app/AdhanService.java');
  assert.ok(svc.includes('setOnPreparedListener(null)'));
  const update = read('src/components/AppUpdateCard.tsx');
  assert.ok(update.includes('setPersistFailed(!writeWifiOnlyUpdateSetting(next))'));
  assert.ok(update.includes('setPersistFailed(!writeReadyApkRecord({'));
});

console.log(`review20ArmyWorship: ${checks} checks passed`);
