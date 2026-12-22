/**
 * Review20 pass4 fix team A — worship/Android/UI (11 problems).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review20Fix4Worship.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  cancelFullAdhanAlarms, invalidateNativeAlarmSchedule,
  nativeAlarmScheduleCovers, nativeAlarmScheduleGeneration,
  rememberNativeAlarmSchedule,
} from '../services/worship/adhanNative';
import { formatCountdown, formatCountdownMinutes } from '../services/worship/prayerTimes';
import {
  SURAHS, fetchAyah, fetchSurahAyahs,
} from '../services/worship/quranService';
import {
  cairoDateKey, fetchRaceBoard, pushRaceBoard,
} from '../services/worship/raceTracker';
import {
  deferUntilPagesClosed, goToTabWhenPagesClosed,
  hasDeferredPageAction,
} from '../shared/deferredTabSwitch';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// P1-1: fingerprint lives with the cancel function; ANY cancel clears it.
await check('P1-1 cancel invalidates native-alarm fingerprint', async () => {
  rememberNativeAlarmSchedule('fp-1', 35);
  assert.equal(nativeAlarmScheduleCovers('fp-1', 35), true);
  assert.equal(nativeAlarmScheduleCovers('fp-1', 36), false);
  assert.equal(nativeAlarmScheduleCovers('other', 1), false);
  const gen = nativeAlarmScheduleGeneration();
  await cancelFullAdhanAlarms(); // web no-op native leg, still invalidates
  assert.equal(nativeAlarmScheduleCovers('fp-1', 35), false,
    'master off→on would skip rescheduling cancelled alarms');
  assert.ok(nativeAlarmScheduleGeneration() > gen, 'generation must move');
  rememberNativeAlarmSchedule('fp-2', 10);
  invalidateNativeAlarmSchedule();
  assert.equal(nativeAlarmScheduleCovers('fp-2', 10), false);
});

await check('P1-1 wiring: sync generation-checks skip; external cancels covered', () => {
  const sync = read('src/services/worship/worshipSync.ts');
  assert.ok(sync.includes('nativeAlarmScheduleCovers'));
  assert.ok(sync.includes('nativeAlarmScheduleGeneration() === generation'),
    'cancel during permission check must force reschedule');
  assert.ok(!sync.includes('lastNativeAlarmFingerprint'),
    'stale module-local fingerprint is back');
  const notif = read('src/services/notificationService.ts');
  assert.ok((notif.match(/cancelFullAdhanAlarms\(\)/g) || []).length >= 2,
    'cancel-all + master-off rebuild still cancel (now invalidating)');
  const bridge = read('src/services/worship/adhanNative.ts');
  assert.ok(bridge.includes('generation !== nativeAlarmGeneration'),
    'cancel during scheduling must not resurrect fingerprint');
});

// P2-1 + P3-1: Java (uncompiled — source pins; APK/device owed).
await check('P2-1/P3-1 AdhanService/Activity state, duck, Back', () => {
  const svc = read('android/app/src/main/java/com/glueck/app/AdhanService.java');
  const act = read('android/app/src/main/java/com/glueck/app/AdhanActivity.java');
  assert.ok(svc.includes('static volatile boolean playbackActive'));
  assert.ok(svc.includes('playbackActive = true;'));
  assert.ok(svc.indexOf('playbackActive = true;')
    < svc.indexOf('startForeground('),
  'active must be set before the full-screen intent posts');
  assert.ok(svc.includes('playbackActive = false;'));
  assert.ok(svc.includes('duckedForFocus ? 0.2f : 1f'),
    'duck volume must be applied in onPrepared');
  assert.ok((act.match(/isPlaybackActive\(\)/g) || []).length >= 3,
    'onCreate/onResume/onNewIntent must check playback state');
  assert.ok(act.includes('KEYCODE_BACK'), 'Back must stop the adhan');
});

// P2-2 + P3-3: one observer, deferred until pages close.
// Pass9 P3-1: same-kind (tab) latest-wins, unlike kinds queue —
// the search target no longer evicts the pending tab switch.
await check('P2-2/P3-3 deferred tab coalesces, unlike kinds queue', () => {
  let pages = 1;
  let observerCount = 0;
  let observerCb: (() => void) | null = null;
  const g = globalThis as Record<string, unknown>;
  const prevDoc = g.document;
  const prevMO = g.MutationObserver;
  g.document = {
    body: {},
    querySelectorAll: (sel: string) =>
      sel === '[data-drill-in-page]' ? Array.from({ length: pages }) : [],
  };
  g.MutationObserver = class {
    constructor(cb: () => void) { observerCount += 1; observerCb = cb; }
    observe() { /* noop */ }
    disconnect() { /* noop */ }
  };
  try {
    const landed: string[] = [];
    goToTabWhenPagesClosed('students', (t) => landed.push(t));
    goToTabWhenPagesClosed('payments', (t) => landed.push(t));
    deferUntilPagesClosed(() => landed.push('search-target'));
    assert.deepEqual(landed, [], 'nothing lands under an open page');
    assert.equal(hasDeferredPageAction(), true);
    assert.equal(observerCount, 1, 'observers must not accumulate');
    observerCb?.(); // mutation while page still open
    assert.deepEqual(landed, []);
    pages = 0;
    observerCb?.();
    assert.deepEqual(landed, ['payments', 'search-target'],
      'tab latest-wins, search target queued after it (pass9 P3-1)');
    assert.equal(hasDeferredPageAction(), false);
    // No page open: immediate.
    goToTabWhenPagesClosed('home', (t) => landed.push(t));
    assert.deepEqual(landed, ['payments', 'search-target', 'home']);
  } finally {
    g.document = prevDoc;
    g.MutationObserver = prevMO;
  }
});

await check('P2-2 wiring: Alt+numbers, search, App use shared deferral', () => {
  const hook = read('src/hooks/useDesktopShortcuts.ts');
  assert.equal((hook.match(/goToTabWhenPagesClosed\('/g) || []).length, 8);
  assert.ok(!/setActiveTab\('(home|schedule|students|payments|history|reports|certificates|settings)'\)/.test(hook),
    'direct Alt tab switch is back');
  const search = read('src/components/GlobalSearchModal.tsx');
  assert.equal((search.match(/deferUntilPagesClosed\(\(\) => \{/g) || []).length, 3);
  const app = read('src/App.tsx');
  assert.ok(app.includes("from './shared/deferredTabSwitch'"));
  assert.ok(!app.includes('new MutationObserver'),
    'per-tap observer in App is back');
});

// P3-2: explicit sync refills retry budget; retry runs do not.
await check('P3-2 retry budget refills on explicit sync only', () => {
  const sync = read('src/services/worship/worshipSync.ts');
  assert.ok(sync.includes('if (!opts.fromRetry) {'));
  assert.ok(sync.includes('retryAttempt = 0;'));
  assert.ok(sync.includes('syncWorshipSchedules({ fromRetry: true })'),
    'retry timer must not refill its own budget');
});

// P3-4: push coalescing + GET body inside deadline.
await check('P3-4 race pushes coalesce: running + latest only', async () => {
  const key = cairoDateKey();
  const day = (q: number, t: number) => ({ p: [0, 0, 0, 0, 0], a: 0, q, t, k: 0, f: 0 });
  const bodies: number[] = [];
  let releaseFirst: (() => void) | null = null;
  let call = 0;
  const gated = (async (_url: string, opts: { body: string }) => {
    call += 1;
    bodies.push(JSON.parse(opts.body).mask);
    if (call === 1) {
      await new Promise<void>((r) => { releaseFirst = r; });
    }
    return { ok: true };
  }) as unknown as typeof fetch;
  const p1 = pushRaceBoard({ [key]: day(0, 0) }, 'بودا-fix4', '', gated);
  const p2 = pushRaceBoard({ [key]: day(1, 0) }, 'بودا-fix4', '', gated);
  const p3 = pushRaceBoard({ [key]: day(1, 1) }, 'بودا-fix4', '', gated);
  // Let the first push reach the gated fetch.
  await new Promise((r) => setTimeout(r, 10));
  releaseFirst?.();
  assert.deepEqual(await Promise.all([p1, p2, p3]), [true, true, true]);
  assert.deepEqual(bodies, [0, 128 | 256],
    'stale middle body must never be sent');
});

await check('P3-4 board GET body read is inside the timeout', async () => {
  const stalledBody = (async () => ({
    ok: true,
    json: () => new Promise(() => { /* headers sent, body stalls */ }),
  })) as unknown as typeof fetch;
  await assert.rejects(
    fetchRaceBoard('بودا-fix4', stalledBody, 30),
    /timeout/,
  );
});

// P3-5: no false overlay promise in worship settings.
await check('P3-5 overlay row dropped from worship; full-screen row stays', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.ok(!view.includes('الظهور فوق التطبيقات'));
  assert.ok(!view.includes('AdhanOverlay'));
  assert.ok(view.includes('إذن شاشة الأذان الكاملة'));
  const bridge = read('src/services/worship/adhanNative.ts');
  assert.ok(!bridge.includes('checkAdhanOverlayPermission'));
});

// P3-6: inAppConfirm accessible name + description.
await check('P3-6 inAppConfirm aria-label + aria-describedby', () => {
  const dialog = read('src/shared/inAppDialog.ts');
  assert.ok(dialog.includes("card.setAttribute('aria-label', title)"));
  assert.ok(dialog.includes("card.setAttribute('aria-describedby', messageId)"));
  assert.ok(dialog.includes('body.id = messageId'));
  assert.ok(dialog.includes('inapp-confirm-msg-'), 'ids must be unique per dialog');
});

// P3-7: minute label, tasbih/hisn context, Quran roving tabindex.
await check('P3-7 countdown label is minute-granularity', () => {
  assert.equal(formatCountdownMinutes(0), '00:01');
  assert.equal(formatCountdownMinutes(59_000), '00:01');
  assert.equal(formatCountdownMinutes(61_000), '00:02');
  assert.equal(formatCountdownMinutes(3_661_000), '01:02');
  // Same label across a whole minute of per-second re-renders.
  assert.equal(formatCountdownMinutes(179_000), formatCountdownMinutes(121_000));
  const card = read('src/components/PrayerHomeCard.tsx');
  assert.ok(card.includes('formatCountdownMinutes(next.msUntil)'));
  // Perf 2026-12-22: visual seconds live in the isolated per-second
  // PrayerCountdownText child; formatCountdown (no `short`) is HH:MM:SS.
  assert.equal(formatCountdown(3_661_000), '01:01:01');
  assert.equal(formatCountdown(61_000), '00:01:01');
  assert.ok(card.includes('<PrayerCountdownText'));
  assert.ok(card.includes('targetMs={next.time.getTime()}'));
  assert.ok(card.includes('{formatCountdown(Math.max(0, targetMs - Date.now()))}'),
    'visual countdown keeps seconds');
});

await check('P3-7 tasbih/hisn/Quran a11y wiring', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.ok(!view.includes('aria-label={`عدّ ${phrase.text}`}'),
    'tasbih label still hides the count');
  assert.ok(view.includes('aria-label={`${z.title}: ${count} من ${z.repeat}'),
    'hisn count button needs the zikr name');
  assert.ok(view.includes('currentInBrowsedSurah'));
  // Pass5 P3-4: tab stop follows focus; current/first is the fallback.
  assert.ok(view.includes('a.globalAyah === focusedAyah'));
  assert.ok(view.includes('a.globalAyah === current'));
  assert.ok(view.includes("e.key === 'ArrowLeft'"),
    'roving tabindex needs arrow-key movement');
});

// P3-8: concurrent same-surah fetches share one network request.
await check('P3-8 Quran double-fetch deduped in flight', async () => {
  const meta = SURAHS[111]; // Al-Ikhlas, 4 ayahs
  const payload = {
    data: {
      number: meta.number,
      ayahs: Array.from({ length: meta.ayahCount }, (_, i) => ({
        number: meta.firstGlobalAyah + i,
        numberInSurah: i + 1,
        text: `آية ${i + 1}`,
      })),
    },
  };
  let fetches = 0;
  const slowFetch = (async () => {
    fetches += 1;
    await new Promise((r) => setTimeout(r, 20));
    return { ok: true, json: async () => payload };
  }) as unknown as typeof fetch;
  const [surah, ayah] = await Promise.all([
    fetchSurahAyahs(meta.number, { cache: null, fetchFn: slowFetch }),
    fetchAyah(meta.firstGlobalAyah + 1, { cache: null, fetchFn: slowFetch }),
  ]);
  assert.equal(fetches, 1, 'same surah fetched twice concurrently');
  assert.equal(surah.ayahs.length, meta.ayahCount);
  assert.equal(ayah.ayah, 2);
  // After settling, a later call fetches again (no stale promise kept).
  await fetchSurahAyahs(meta.number, { cache: null, fetchFn: slowFetch });
  assert.equal(fetches, 2);
});

console.log(`\nreview20Fix4Worship: ${passed} checks passed`);
