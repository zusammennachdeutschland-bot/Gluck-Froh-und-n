/**
 * Worship prayer core (2026-12-17): Egyptian General Authority
 * method offline calculation, hijri/Ramadan, device-local settings,
 * quiet mode, adhan/before/azkar/sahoor notification planning and
 * the worship notification ID band.
 * Run: npx tsx src/tests/worshipPrayer20261217.test.ts
 */
import assert from 'node:assert/strict';
import {
  ADHAN_PRAYERS,
  EGYPTIAN_CITIES,
  cairoInstant,
  cairoMinutesOfDay,
  computePrayerTimes,
  formatCountdown,
  formatPrayerTime24,
  getCityById,
  getCurrentPrayer,
  getHijriDate,
  getNextPrayer,
  isRamadanDateStr,
} from '../services/worship/prayerTimes';
import {
  DEFAULT_WORSHIP_SETTINGS,
  WORSHIP_SETTINGS_STORAGE_KEY,
  clearQuiet,
  getWorshipSettings,
  isQuietNow,
  normalizeWorshipSettings,
  setQuietForMinutes,
  subscribeWorshipSettings,
  updateWorshipSettings,
} from '../services/worship/worshipSettings';
import {
  AZKAR_TEXTS,
  MAX_AZKAR_NOTIFICATIONS,
  WORSHIP_NOTIFICATION_ID_BASE,
  WORSHIP_NOTIFICATION_ID_MAX,
  cancelWorshipNotifications,
  isWorshipNotificationId,
  planWorshipNotifications,
  rescheduleWorshipNotifications,
  worshipNotificationId,
} from '../services/worship/worshipNotifications';

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const minutesOf = (dateStr: string, time: Date): number =>
  Math.round((time.getTime() - cairoInstant(dateStr, 0).getTime()) / 60000);

async function main(): Promise<void> {
  await check('Cairo 2026-12-17 matches Egyptian-method reference (±3 min)', () => {
    const day = computePrayerTimes('2026-12-17');
    assert.equal(day.city.id, 'cairo');
    const reference: Record<string, number> = {
      fajr: 5 * 60 + 9, dhuhr: 11 * 60 + 49, maghrib: 16 * 60 + 58,
    };
    for (const [name, expected] of Object.entries(reference)) {
      const actual = minutesOf('2026-12-17', day.times[name as keyof typeof day.times]);
      assert.ok(Math.abs(actual - expected) <= 3,
        `${name} ${formatPrayerTime24(day.times[name as keyof typeof day.times])} vs reference ±3`);
    }
    // Full ordering + sane winter values.
    const order = day.list.map((p) => p.time.getTime());
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assert.equal(formatPrayerTime24(day.times.sunrise), '06:45');
    assert.ok(minutesOf('2026-12-17', day.times.isha) > minutesOf('2026-12-17', day.times.maghrib) + 60);
  });

  await check('cities list + Hanafi Asr later than Shafi', () => {
    assert.ok(EGYPTIAN_CITIES.length >= 20);
    assert.equal(getCityById('nope').id, 'cairo');
    const shafi = computePrayerTimes('2026-12-17');
    const hanafi = computePrayerTimes('2026-12-17', { asrMethod: 'hanafi' });
    assert.ok(hanafi.times.asr.getTime() > shafi.times.asr.getTime() + 20 * 60000);
    assert.equal(hanafi.times.fajr.getTime(), shafi.times.fajr.getTime());
    const alex = computePrayerTimes('2026-12-17', { cityId: 'alexandria' });
    assert.ok(alex.times.fajr.getTime() > shafi.times.fajr.getTime(), 'Alexandria Fajr after Cairo');
  });

  await check('next prayer + rollover to tomorrow Fajr', () => {
    const beforeFajr = getNextPrayer(cairoInstant('2026-12-17', 4 * 60));
    assert.equal(beforeFajr.name, 'fajr');
    assert.equal(beforeFajr.isTomorrow, false);
    assert.ok(beforeFajr.msUntil > 0 && beforeFajr.minutesUntil >= 60);

    const afterIsha = getNextPrayer(cairoInstant('2026-12-17', 20 * 60));
    assert.equal(afterIsha.name, 'fajr');
    assert.equal(afterIsha.isTomorrow, true);
    assert.equal(afterIsha.dateStr, '2026-12-18');

    const day = computePrayerTimes('2026-12-17');
    const afterFajr = new Date(day.times.fajr.getTime() + 60000);
    assert.equal(getNextPrayer(afterFajr).name, 'sunrise');
    assert.equal(getNextPrayer(afterFajr, { includeSunrise: false }).name, 'dhuhr');
    assert.equal(getCurrentPrayer(afterFajr).name, 'fajr');
    assert.equal(getCurrentPrayer(cairoInstant('2026-12-17', 3 * 60)).name, 'isha');

    assert.equal(formatCountdown(2 * 3600000 + 14 * 60000 + 5000), '02:14:05');
    assert.equal(formatCountdown(14 * 60000 + 5000, true), '14:05');
  });

  await check('hijri date + Ramadan detection', () => {
    const hijri = getHijriDate(cairoInstant('2026-12-17', 12 * 60));
    assert.equal(hijri.month, 7); // Rajab
    assert.equal(hijri.year, 1448);
    assert.equal(hijri.isRamadan, false);
    assert.ok(hijri.formattedAr.includes('رجب'));
    assert.equal(isRamadanDateStr('2026-12-17'), false);
    assert.equal(isRamadanDateStr('2026-03-01'), true); // Ramadan 1447
    assert.equal(getHijriDate(cairoInstant('2026-03-01', 12 * 60)).monthNameAr, 'رمضان');
  });

  await check('settings: defaults, clamps, one tiny storage key, subscribe', () => {
    const store = new Map<string, string>();
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    };
    try {
      assert.deepEqual(getWorshipSettings(), DEFAULT_WORSHIP_SETTINGS);
      const clamped = normalizeWorshipSettings({
        cityId: 'atlantis', azkarIntervalMinutes: 99, sahoorMinutesBeforeFajr: 5,
        beforePrayerMinutes: 0, azkarStartHour: 30, quietUntil: -5,
      });
      assert.equal(clamped.cityId, 'cairo');
      assert.equal(clamped.azkarIntervalMinutes, 30);
      assert.equal(clamped.sahoorMinutesBeforeFajr, 15);
      assert.equal(clamped.beforePrayerMinutes, 5, 'crossC: snaps to UI options');
      assert.equal(clamped.azkarStartHour, 23);
      assert.equal(clamped.quietUntil, 0);

      let notified = 0;
      const unsubscribe = subscribeWorshipSettings(() => { notified += 1; });
      const updated = updateWorshipSettings({ cityId: 'luxor', azkarEnabled: true });
      assert.equal(updated.cityId, 'luxor');
      assert.equal(notified, 1);
      unsubscribe();
      updateWorshipSettings({ cityId: 'cairo' });
      assert.equal(notified, 1, 'unsubscribed listener not called');
      assert.deepEqual([...store.keys()], [WORSHIP_SETTINGS_STORAGE_KEY]);
      assert.ok((store.get(WORSHIP_SETTINGS_STORAGE_KEY) || '').length < 400, 'settings stay tiny');
    } finally {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
  });

  await check('plan: 3-day adhan + before horizon, no sahoor outside Ramadan', () => {
    const now = cairoInstant('2026-12-17', 30);
    const plan = planWorshipNotifications({ ...DEFAULT_WORSHIP_SETTINGS }, now);
    const byKind = (kind: string) => plan.filter((p) => p.kind === kind);
    assert.equal(byKind('adhan').length, 3 * ADHAN_PRAYERS.length);
    assert.equal(byKind('beforePrayer').length, 3 * ADHAN_PRAYERS.length);
    assert.equal(byKind('sahoor').length, 0);
    assert.equal(byKind('azkar').length, 0, 'azkar off by default');
    assert.ok(plan.every((p) => p.at.getTime() > now.getTime()));
    assert.ok(plan.every((p) => p.extra.worship === true));
    const fajrAdhan = byKind('adhan').find((p) => p.prayer === 'fajr' && p.dateStr === '2026-12-17');
    const fajrBefore = byKind('beforePrayer').find((p) => p.prayer === 'fajr' && p.dateStr === '2026-12-17');
    assert.equal(fajrAdhan!.at.getTime() - fajrBefore!.at.getTime(), 10 * 60000);
    // Independent toggles.
    const noAdhan = planWorshipNotifications(
      { ...DEFAULT_WORSHIP_SETTINGS, adhanEnabled: false }, now);
    assert.equal(noAdhan.filter((p) => p.kind === 'adhan').length, 0);
    assert.ok(noAdhan.some((p) => p.kind === 'beforePrayer'));
  });

  await check('quiet mode suppresses azkar only, never adhan', () => {
    const now = cairoInstant('2026-12-17', 8 * 60);
    const quietUntil = cairoInstant('2026-12-17', 13 * 60).getTime(); // covers Dhuhr
    const settings = {
      ...DEFAULT_WORSHIP_SETTINGS, azkarEnabled: true, azkarIntervalMinutes: 15, quietUntil,
    };
    assert.equal(isQuietNow(settings, now), true);
    const plan = planWorshipNotifications(settings, now);
    const azkar = plan.filter((p) => p.kind === 'azkar');
    assert.ok(azkar.length > 0, 'azkar resumes after quiet ends');
    assert.ok(azkar.every((p) => p.at.getTime() >= quietUntil));
    assert.ok(plan.some((p) => p.kind === 'adhan' && p.prayer === 'dhuhr'
      && p.at.getTime() < quietUntil), 'adhan inside quiet window still planned');

    const quiet = setQuietForMinutes(90, now);
    assert.equal(quiet.quietUntil, now.getTime() + 90 * 60000);
    assert.equal(isQuietNow(quiet, now), true);
    assert.equal(isQuietNow(clearQuiet(), now), false);
  });

  await check('sahoor: Ramadan only, X minutes before Fajr', () => {
    const ramadanNow = cairoInstant('2026-03-01', 30);
    const plan = planWorshipNotifications({ ...DEFAULT_WORSHIP_SETTINGS }, ramadanNow);
    const sahoor = plan.filter((p) => p.kind === 'sahoor');
    assert.equal(sahoor.length, 3);
    for (const item of sahoor) {
      const fajr = computePrayerTimes(item.dateStr).times.fajr;
      assert.equal(fajr.getTime() - item.at.getTime(), 45 * 60000);
      assert.equal(isRamadanDateStr(item.dateStr), true);
    }
    const off = planWorshipNotifications(
      { ...DEFAULT_WORSHIP_SETTINGS, sahoorEnabled: false }, ramadanNow);
    assert.equal(off.filter((p) => p.kind === 'sahoor').length, 0);
    // Minutes clamp to the 15–120 range through the planner too.
    const clamped = planWorshipNotifications(
      { ...DEFAULT_WORSHIP_SETTINGS, sahoorMinutesBeforeFajr: 999 }, ramadanNow);
    const first = clamped.find((p) => p.kind === 'sahoor')!;
    assert.equal(computePrayerTimes(first.dateStr).times.fajr.getTime() - first.at.getTime(),
      120 * 60000);
  });

  await check('azkar: bounded 24h horizon, window hours, rotating texts', () => {
    const now = cairoInstant('2026-12-17', 5 * 60);
    const plan = planWorshipNotifications({
      ...DEFAULT_WORSHIP_SETTINGS, azkarEnabled: true, azkarIntervalMinutes: 5,
      azkarStartHour: 0, azkarEndHour: 0, // all day: worst case
    }, now);
    const azkar = plan.filter((p) => p.kind === 'azkar');
    assert.ok(azkar.length <= MAX_AZKAR_NOTIFICATIONS);
    assert.ok(azkar.every((p) => p.at.getTime() <= now.getTime() + 24 * 3600000));
    for (let i = 1; i < azkar.length; i += 1) {
      assert.ok(azkar[i].at.getTime() - azkar[i - 1].at.getTime() >= 5 * 60000);
    }
    assert.ok(new Set(azkar.map((p) => p.body)).size > 2, 'texts rotate');
    assert.ok(azkar.every((p) => AZKAR_TEXTS.some((t) => t.body === p.body)));

    const windowed = planWorshipNotifications({
      ...DEFAULT_WORSHIP_SETTINGS, azkarEnabled: true, azkarIntervalMinutes: 30,
      azkarStartHour: 6, azkarEndHour: 22,
    }, now).filter((p) => p.kind === 'azkar');
    assert.ok(windowed.length > 0);
    assert.ok(windowed.every((p) => {
      const hour = Math.floor(cairoMinutesOfDay(p.at) / 60);
      return hour >= 6 && hour < 22;
    }));
  });

  await check('ID band: deterministic, unique, disjoint from existing bands', () => {
    const now = cairoInstant('2026-03-01', 30); // Ramadan: all four kinds
    const plan = planWorshipNotifications({
      ...DEFAULT_WORSHIP_SETTINGS, azkarEnabled: true, azkarIntervalMinutes: 5,
      azkarStartHour: 0, azkarEndHour: 0,
    }, now);
    const ids = plan.map((p) => p.id);
    assert.equal(new Set(ids).size, ids.length, 'no duplicate ids in plan');
    assert.ok(ids.every((id) => isWorshipNotificationId(id)));
    // Existing bands: 1,2,4,6,8,12,14 million + fixed ids < 1,000,000.
    const existingBands = [1, 2, 4, 6, 8, 12, 14].map((b) => b * 1000000);
    assert.ok(ids.every((id) => !existingBands.some((b) => id >= b && id < b + 1000000)));
    assert.ok(ids.every((id) => ![9999, 40001, 50001, 777001, 987001].includes(id)));

    assert.equal(worshipNotificationId('adhan', '2026-12-17', 0),
      worshipNotificationId('adhan', '2026-12-17', 0));
    assert.notEqual(worshipNotificationId('adhan', '2026-12-17', 0),
      worshipNotificationId('beforePrayer', '2026-12-17', 0));
    assert.ok(isWorshipNotificationId(WORSHIP_NOTIFICATION_ID_BASE));
    assert.ok(isWorshipNotificationId(WORSHIP_NOTIFICATION_ID_MAX));
    assert.equal(isWorshipNotificationId(WORSHIP_NOTIFICATION_ID_BASE - 1), false);
    assert.equal(isWorshipNotificationId(WORSHIP_NOTIFICATION_ID_MAX + 1), false);
    // Extreme slots stay inside the band.
    assert.ok(isWorshipNotificationId(worshipNotificationId('azkar', '2099-12-31', 1435)));
    assert.ok(isWorshipNotificationId(worshipNotificationId('sahoor', '2099-12-31', 0)));
  });

  await check('web: scheduling is a no-op, plan still returned', async () => {
    const now = cairoInstant('2026-12-17', 30);
    const result = await rescheduleWorshipNotifications({ ...DEFAULT_WORSHIP_SETTINGS }, now);
    assert.equal(result.native, false);
    assert.equal(result.scheduled, 0);
    assert.ok(result.planned > 0);
    assert.equal(await cancelWorshipNotifications(), 0);
  });

  console.log(`\nworshipPrayer20261217: ${passed} checks passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
