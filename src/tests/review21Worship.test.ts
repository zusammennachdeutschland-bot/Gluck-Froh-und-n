/**
 * Review21 team07 (Worship/Android native):
 * 1. Future prayer was markable in the home card AND today's tracker
 *    checklist (race points for Isha at noon). Guarded now; past-day
 *    backfill and unmarking a legacy future mark still work.
 * 2. Full-adhan fallback sound was notif_chime; agreed sound until a
 *    licensed adhan file lands is the bell (adhan channel already
 *    uses it).
 * 3. clearAllWidgetData removed worship_widget_data only from the
 *    Capacitor CE store; the prayer widget reads device-protected
 *    prefs, so the wipe left it rendered. DE copy cleared too.
 * 4. Prayer widget showed a passed prayer as "next" for up to 30 min
 *    (updatePeriodMillis floor); it now arms a rollover refresh at
 *    the next prayer instant. (APK-needed, source-pinned here.)
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  canMarkRacePrayer, emptyRaceDay, toggleRacePrayer, type RaceStore,
} from '../services/worship/raceTracker';
import { computePrayerTimes } from '../services/worship/prayerTimes';

let n = 0;
const check = (name: string, fn: () => void) => {
  fn(); n += 1; console.log(`ok ${n} - ${name}`);
};

// Cairo noon on 2026-12-19 (UTC+2): Fajr/Dhuhr due, Isha not.
const NOW = new Date('2026-12-19T10:00:00Z');
const TODAY = '2026-12-19';
const guard = { now: NOW };

check('canMark: due prayers yes, future prayer no (today)', () => {
  assert.equal(canMarkRacePrayer(TODAY, 0, NOW), true, 'fajr due');
  assert.equal(canMarkRacePrayer(TODAY, 4, NOW), false, 'isha not due');
});

check('canMark: past day backfills, future day never', () => {
  assert.equal(canMarkRacePrayer('2026-12-18', 4, NOW), true);
  assert.equal(canMarkRacePrayer('2026-12-20', 0, NOW), false);
});

check('canMark: exactly at prayer time is markable', () => {
  const isha = computePrayerTimes(TODAY).times.isha;
  assert.equal(canMarkRacePrayer(TODAY, 4, isha), true);
  assert.equal(
    canMarkRacePrayer(TODAY, 4, new Date(isha.getTime() - 1000)), false);
});

check('canMark: city option honoured (Alexandria Maghrib is later)', () => {
  const cairoMaghrib = computePrayerTimes(TODAY).times.maghrib;
  const alexMaghrib = computePrayerTimes(TODAY, { cityId: 'alexandria' })
    .times.maghrib;
  assert.ok(alexMaghrib.getTime() > cairoMaghrib.getTime());
  const between = new Date(cairoMaghrib.getTime() + 60000);
  assert.equal(canMarkRacePrayer(TODAY, 3, between), true, 'cairo due');
  assert.equal(
    canMarkRacePrayer(TODAY, 3, between, { cityId: 'alexandria' }),
    false, 'alexandria not due yet');
});

check('toggle guard: marking future prayer returns null, store untouched', () => {
  const store: RaceStore = { [TODAY]: emptyRaceDay() };
  assert.equal(toggleRacePrayer(store, TODAY, 'isha', guard), null);
  assert.deepEqual(store[TODAY].p, [0, 0, 0, 0, 0]);
});

check('toggle guard: due prayer marks, past-day isha backfills', () => {
  assert.equal(toggleRacePrayer({}, TODAY, 'fajr', guard)![TODAY].p[0], 1);
  assert.equal(
    toggleRacePrayer({}, '2026-12-18', 'isha', guard)!['2026-12-18'].p[4], 1);
});

check('toggle guard: unmarking a legacy future mark still works', () => {
  const legacy: RaceStore = {
    [TODAY]: { ...emptyRaceDay(), p: [0, 0, 0, 0, 2] },
  };
  const next = toggleRacePrayer(legacy, TODAY, 'isha', guard)!;
  assert.equal(next[TODAY].p[4], 0);
  assert.ok((next[TODAY].s ?? 0) & (1 << 4), 'unmark tombstoned');
});

const card = readFileSync('src/components/PrayerHomeCard.tsx', 'utf8');
const view = readFileSync('src/components/WorshipView.tsx', 'utf8');
const widgetSvc = readFileSync('src/services/widgetService.ts', 'utf8');
const adhanSvc = readFileSync(
  'android/app/src/main/java/com/glueck/app/AdhanService.java', 'utf8');
const prayerWidget = readFileSync(
  'android/app/src/main/java/com/glueck/app/PrayerTimesWidget.java', 'utf8');

check('card: guard passed + not-due row aria-disabled with honest label', () => {
  assert.match(card, /canMarkRacePrayer\(dayKey, raceIndex, now, opts\)/);
  assert.match(card, /aria-disabled=\{notDueYet \|\| undefined\}/);
  assert.match(card, /لسه ما جاش وقتها/);
});

check('tracker: not-due item is aria-disabled and tap is a no-op', () => {
  assert.match(view, /canMarkRacePrayer\(dayKey, i, new Date\(\), prayerOpts\)/);
  // CrossD: tap re-checks fresh (no tick on this page, so a render-time
  // notDue would stay a dead no-op after the prayer time arrives).
  assert.match(view, /if \(i < 5 && !itemOn\[i\]\s*\n\s*&& !canMarkRacePrayer\(dayKey, i, new Date\(\), prayerOpts\)\) return;/);
  assert.match(view, /aria-disabled=\{notDue\[i\] \|\| undefined\}/);
});

check('adhan: bell fallback, no chime (until licensed file lands)', () => {
  assert.match(adhanSvc, /getIdentifier\("notif_bell", "raw"/);
  assert.doesNotMatch(adhanSvc, /getIdentifier\("notif_chime"/);
});

check('wipe: prayer widget DE copy cleared via native bridge', () => {
  assert.match(widgetSvc, /import \{ clearPrayerWidgetData \} from '\.\/worship\/adhanNative';/);
  assert.match(widgetSvc, /await clearPrayerWidgetData\(\);/);
});

check('prayer widget: rollover refresh armed at next prayer, cancelled on disable', () => {
  // 2026-12-21 partial: alarm capped at 15 min so countdown never freezes.
  assert.match(prayerWidget, /scheduleRollover\(context, at > now\s*\? Math\.min\(at \+ 1000, now \+ 15L \* 60 \* 1000\) : 0\)/);
  assert.match(prayerWidget, /onDisabled/);
  assert.match(prayerWidget, /ACTION_APPWIDGET_UPDATE/);
  // CrossD: exact grant revoked between check and set falls back to
  // inexact instead of losing the rollover.
  assert.match(prayerWidget, /catch \(SecurityException revoked\)/);
  assert.match(prayerWidget, /if \(!exactArmed\)/);
});

console.log(`review21Worship: ${n} checks passed`);
