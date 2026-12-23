import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeInitialData, getSanitizeCorruptKeys } from '../services/dataSanitizer';
import {
  storage,
  safeLocalStorageSetItem,
  withStorageTimeout,
  STORAGE_PRIMARY_READ_TIMEOUT_MS,
  STORAGE_PRIMARY_WRITE_TIMEOUT_MS,
} from '../services/storageService';
import {
  dexieCacheGet,
  dexieCachePut,
  dexieCacheClearAll,
  withDexieTimeout,
  DEXIE_CACHE_TIMEOUT_MS,
  __setDexieCacheTestStore,
  __resetDexieCacheDbForTesting,
} from '../services/dexieCacheDb';
import { isOtaRootReady, isOtaErrorFallbackText } from '../shared/otaReady';
import { getDashboardTodaySummary, getDashboardLessonsForRange } from '../utils/dashboardStatsUtils';
import { buildAssistantSnapshot } from '../utils/aiAssistant';
import { getNextPrayer } from '../services/worship/prayerTimes';

/**
 * Area 9 real scenarios (2026-12-22): startup / crash resilience.
 * The 2026-12-20 crash class: full localStorage + unguarded render
 * read -> root ErrorBoundary on launch. Pins: corrupt JSON in every
 * major store, malformed/duplicate rows, Dexie/IndexedDB unavailable
 * or hung, error-boundary isolation + recovery without delete-data,
 * empty first run, 71-student/hundreds-of-lessons prep, offline
 * startup pieces, SW/OTA bundle mismatch guards.
 */
let checks = 0;
const check = (name: string, fn: () => void) => { fn(); checks += 1; void name; };
const read = (p: string) => readFileSync(p, 'utf8');

async function main(): Promise<void> {
  // --- 1. Corrupted JSON in each major store: fallback, flagged, no throw ---
  check('corrupt-json-each-store', () => {
    const s = sanitizeInitialData({
      dl_groups: '{{{', dl_students: 'no', dl_lessons: '[', dl_payments: '{',
      dl_notifications: '5', dl_profile: 'x', dl_finance_accounts: '{}',
      dl_recently_deleted: '[]', dl_lernstudio_sets: '"s"',
      dl_notification_settings: '[1]', dl_quick_todos: '{"a":1}',
    });
    for (const k of ['dl_groups', 'dl_students', 'dl_lessons', 'dl_payments',
      'dl_notifications', 'dl_finance_accounts']) {
      assert.deepEqual(s[k], [], `${k} falls back to []`);
    }
    assert.ok(s.dl_profile && typeof s.dl_profile === 'object', 'profile falls back to seed');
    assert.deepEqual(s.dl_recently_deleted.students, [], 'trash falls back');
    // Lernstudio sets quarantine (live-browser fix, same day):
    // present-but-unusable raw value is preserved untouched + flagged.
    assert.equal(s.dl_lernstudio_sets, '"s"', 'corrupt sets raw bytes preserved for quarantine');
    const corrupt = getSanitizeCorruptKeys();
    assert.ok(corrupt.includes('dl_lernstudio_sets'), 'corrupt sets flagged');
    for (const k of ['dl_groups', 'dl_students', 'dl_lessons', 'dl_payments', 'dl_profile']) {
      assert.ok(corrupt.includes(k), `${k} flagged corrupt (raw bytes never overwritten)`);
    }
  });

  // --- 2. Malformed rows: null / primitive / array rows, wrong types, dup IDs ---
  check('malformed-rows-dropped', () => {
    const s = sanitizeInitialData({
      dl_groups: [null, 42, 'x', [], { id: 'g', name: 'G' }],
      dl_students: [null, ['x'], { id: 's', name: 'A', groupId: 'g' }],
      dl_lessons: [null, ['2026-12-22'], { id: 'l', date: '2026-12-22', time: '10:00', groupId: 'g' }],
      dl_payments: [null, [], { id: 'p', amountPaid: 150, amountDue: 150, lessonIds: ['l'] }],
    });
    assert.equal(s.dl_groups.length, 1, 'array/primitive group rows dropped, no phantom group');
    assert.equal(s.dl_students.length, 1, 'array student row dropped, no phantom student');
    assert.equal(s.dl_lessons.length, 1, 'array lesson row dropped');
    assert.equal(s.dl_payments.length, 1, 'array payment row dropped');
  });

  check('duplicate-ids-deduped', () => {
    const s = sanitizeInitialData({
      dl_groups: [{ id: 'g', name: 'G' }, { id: 'g', name: 'G copy' }],
      dl_students: [{ id: 's', name: 'A', groupId: 'g' }, { id: 's', name: 'A copy', groupId: 'g' }],
      dl_lessons: [
        { id: 'l', date: '2026-12-22', time: '10:00', groupId: 'g', status: 'completed' },
        { id: 'l', date: '2026-12-22', time: '10:00', groupId: 'g', status: 'completed' },
      ],
      dl_payments: [
        { id: 'p', amountPaid: 150, amountDue: 150, lessonIds: ['l'] },
        { id: 'p', amountPaid: 150, amountDue: 150, lessonIds: ['l'] },
      ],
    });
    assert.equal(s.dl_groups.length, 1, 'duplicate group id deduped');
    assert.equal(s.dl_students.length, 1, 'duplicate student id deduped');
    assert.equal(s.dl_lessons.length, 1, 'duplicate lesson id deduped (period stats double-counted it)');
    assert.equal(s.dl_payments.length, 1, 'duplicate payment id deduped (money double-counted)');
    assert.equal(s.dl_students[0].name, 'A', 'first row wins');
  });

  check('wrong-types-coerced', () => {
    const s = sanitizeInitialData({
      dl_students: [{ id: 5, name: 42, groupId: 7 }],
      dl_lessons: [{ id: 1, date: 20261222, time: 1000, groupId: 'g' },
                   { id: 'l2', date: '2026-02-30', time: '10:00', groupId: 'g' }],
      dl_payments: [{ id: 'p', amountPaid: NaN, amountDue: Infinity, lessonIds: 'l' }],
      dl_profile: { displayName: 'Herr X', workingHours: '9-5', weeklyWorkingHours: ['Mon'] },
      dl_notification_settings: { lessonReminder: 'on', paymentDue: 5 },
    });
    assert.equal(s.dl_students[0].id, '5');
    assert.equal(s.dl_lessons[0].date, '', 'numeric date cleared, not crashed on');
    assert.equal(s.dl_lessons[1].date, '', 'impossible calendar date cleared');
    assert.equal(s.dl_payments[0].amountPaid, 0, 'NaN amount (IndexedDB can store it) -> 0');
    assert.equal(s.dl_payments[0].amountDue, 0, 'Infinity amount -> 0');
    assert.deepEqual(s.dl_payments[0].lessonIds, ['l']);
    assert.deepEqual(s.dl_profile.weeklyWorkingHours, {}, 'array weeklyWorkingHours -> {}');
    assert.equal(typeof s.dl_notification_settings.lessonReminder.enabled, 'boolean',
      'string notification category falls back to default, reminders not silently off');
  });

  // --- 3. Empty state first run ---
  check('empty-first-run', () => {
    const s = sanitizeInitialData({});
    assert.deepEqual(s.dl_students, []);
    assert.equal(s.dl_lernstudio_sets, null, 'missing sets key = first run (null), not corrupt');
    assert.ok(s.dl_profile, 'seed profile');
    const today = getDashboardTodaySummary({
      todayStr: '2026-12-22', lessons: s.dl_lessons, groups: s.dl_groups, students: s.dl_students,
    });
    assert.equal(today.lessonsCount, 0);
    assert.equal(sanitizeInitialData(null as any).dl_students.length, 0, 'null raw dict survives');
  });

  // --- 4. Huge dataset: 71 students, 800 lessons/payments render-data prep ---
  check('huge-dataset-prep', () => {
    const students = Array.from({ length: 71 }, (_, i) => ({ id: 's' + i, name: 'Student ' + i, groupId: 'g' + (i % 20) }));
    const groups = Array.from({ length: 20 }, (_, i) => ({
      id: 'g' + i, name: 'Group ' + i, scheduleDays: ['Friday'], schedules: [{ day: 'Friday', time: '10:00' }],
    }));
    const lessons: any[] = []; const payments: any[] = [];
    for (let i = 0; i < 800; i++) {
      const d = new Date(2026, 0, 1 + (i % 340));
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      lessons.push({ id: 'l' + i, date: iso, time: '10:00', groupId: 'g' + (i % 20), status: 'completed', attendance: {} });
      payments.push({ id: 'p' + i, amountPaid: 150, amountDue: 150, lessonIds: ['l' + i], date: iso });
    }
    const t0 = Date.now();
    const big = sanitizeInitialData({ dl_students: students, dl_groups: groups, dl_lessons: lessons, dl_payments: payments });
    const range = getDashboardLessonsForRange({
      startDateStr: '2026-12-01', endDateStr: '2026-12-31', todayStr: '2026-12-22',
      lessons: big.dl_lessons, groups: big.dl_groups, students: big.dl_students,
    });
    const snap = buildAssistantSnapshot({
      students: big.dl_students, groups: big.dl_groups, lessons: big.dl_lessons, payments: big.dl_payments,
      todos: [], homeworkAssignments: [], financeAccounts: [], financeTransactions: [], lernstudioSets: [],
      certificates: [], notifications: [], recentlyDeleted: {}, financeRecurring: [], financeInstallments: [],
      schoolNotes: [], hodStudents: [], hodComplaints: [], hodActionPlans: [], hodVisits: [],
      profile: {}, theme: 'dark', language: 'ar',
    } as any);
    const ms = Date.now() - t0;
    console.log(`huge prep: ${ms}ms (sanitize+range+snapshot, 71/800/800)`);
    assert.equal(big.dl_students.length, 71);
    assert.ok(range.length > 0 && snap.today, 'prep produced data');
    assert.ok(ms < 10000, `prep must not hang startup (${ms}ms)`);
  });

  // --- 5. localStorage full / throwing at startup ---
  const quotaError = () => Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
  (globalThis as any).localStorage = {
    getItem: () => { throw Object.assign(new Error('denied'), { name: 'SecurityError' }); },
    setItem: () => { throw quotaError(); },
    removeItem: () => { throw quotaError(); },
    key: () => null, length: 0,
  };
  check('full-localstorage-write-never-throws', () => {
    assert.equal(safeLocalStorageSetItem('dl_theme', '"dark"'), false, 'quota write reports false');
  });
  const got = await storage.getItem('dl_students');
  check('throwing-localstorage-read-resolves', () => {
    assert.equal(got, null, 'boot read resolves null instead of crashing the loader');
  });
  delete (globalThis as any).localStorage;

  // --- 6. IndexedDB/Dexie unavailable or hung ---
  __resetDexieCacheDbForTesting();
  __setDexieCacheTestStore(null);
  assert.equal(await dexieCacheGet('k'), null, 'Dexie unavailable -> null'); checks += 1;
  assert.equal(await dexieCachePut('k', 1), false, 'Dexie unavailable -> false'); checks += 1;
  assert.equal(await dexieCacheClearAll(), 'unavailable', 'no IndexedDB -> unavailable, not failed'); checks += 1;

  const hang = new Promise<never>(() => { /* blocked IDB open: never settles */ });
  const tHang = Date.now();
  assert.equal(await withStorageTimeout(hang, 40, 'fallback'), 'fallback',
    'hung primary-DB read times out to fallback (boot skeleton must not spin forever)'); checks += 1;
  assert.ok(Date.now() - tHang < 2000, 'timeout is prompt'); checks += 1;
  assert.equal(await withStorageTimeout(Promise.resolve(7), 40, 0), 7, 'fast read passes through'); checks += 1;
  await assert.rejects(withStorageTimeout(Promise.reject(new Error('idb')), 40, 0), /idb/,
    'fast rejection still rejects (caller fallback logic unchanged)'); checks += 1;
  assert.equal(await withDexieTimeout(hang, 40, null), null, 'hung Dexie op times out'); checks += 1;
  assert.ok(STORAGE_PRIMARY_READ_TIMEOUT_MS >= 3000 && STORAGE_PRIMARY_READ_TIMEOUT_MS <= 15000,
    'primary read timeout generous for slow phones, inside OTA 30s window'); checks += 1;
  assert.ok(DEXIE_CACHE_TIMEOUT_MS >= 2000 && DEXIE_CACHE_TIMEOUT_MS <= 15000, 'dexie timeout sane'); checks += 1;
  check('timeout-wiring', () => {
    const svc = read('src/services/storageService.ts');
    assert.ok(/withStorageTimeout\(\s*localforage\.getItem/.test(svc),
      'storage.getItem primary read is timeout-raced');
    assert.ok(/withStorageTimeout\(\s*localforage\.setItem/.test(svc),
      'primary write is timeout-raced (emergency backup cannot hang repair forever)');
    assert.ok(STORAGE_PRIMARY_WRITE_TIMEOUT_MS >= 3000, 'write timeout sane');
    const dex = read('src/services/dexieCacheDb.ts');
    assert.ok(dex.includes('withDexieTimeout(database.cache.get'), 'dexie get timeout-raced');
    assert.ok(dex.includes('withDexieTimeout(database.cache.put'), 'dexie put timeout-raced');
  });

  // --- 7. Error boundaries: isolation, bounded retry, repair without delete ---
  check('boundary-isolation-and-retry', () => {
    const app = read('src/App.tsx');
    for (const label of ['boody', 'prayer-card', 'bottom-nav']) {
      assert.ok(app.includes(`<UiMountBoundary label="${label}">`), `${label} isolated`);
    }
    const nav = read('src/components/BottomNav.tsx');
    assert.ok(nav.includes('getDerivedStateFromError'), 'boundary catches');
    assert.ok(/retry|attempt/i.test(nav) && nav.includes('setTimeout'),
      'boundary retries a bounded number of times (transient crash must not kill the dock/Boody for the whole session)');
    assert.ok(nav.includes('componentWillUnmount'), 'retry timer cleaned up');
  });

  check('error-screen-repair-without-delete', () => {
    const eb = read('src/components/ErrorBoundary.tsx');
    assert.ok(eb.includes('saveEmergencyBackup'), 'repair backs up first');
    assert.ok(eb.includes('dl_repair_empty_once_v1'), 'repair hands off via one-shot flag');
    assert.ok(eb.includes('Wrench'), 'repair button rendered');
    const app = read('src/App.tsx');
    assert.ok(app.includes('dl_repair_empty_once_v1'), 'loader consumes the repair flag');
    assert.ok(app.includes('removeItem'), 'flag consumed once, not a permanent empty-data mode');
  });

  // --- 8. Offline startup + SW/OTA bundle mismatch ---
  check('offline-and-bundle-mismatch', () => {
    const sw = read('public/sw.js');
    // 2026-12-23 (lazyChunkCache20261223): SW now cache-firsts ONLY
    // content-hashed /assets/<name>-<hash>.(js|css) — immutable by
    // construction, so it still can never serve a stale/mismatched
    // bundle; the shell (index/sw/manifest) is never intercepted.
    assert.ok(sw.includes('HASHED_ASSET_PATH_RE') && sw.includes("addEventListener('fetch'"),
      'SW caches hashed assets only: it can never serve a stale/mismatched bundle offline');
    assert.ok(!/cache\.put\([^)]*index\.html/.test(sw), 'SW never stores index.html');
    const main = read('src/main.tsx');
    assert.ok(main.includes("serviceWorker.register('/sw.js').catch"), 'SW registration failure is non-fatal');
    assert.ok(main.includes('vite:preloadError'), 'lazy-chunk mismatch (new deploy) handled');
    assert.ok(main.includes('dl_chunk_reload_once'), 'chunk recovery reloads at most once per session');
    const next = getNextPrayer(new Date(), { cityId: 'manial-shiha', asrMethod: 'shafi' } as any);
    assert.ok(next.name && next.time instanceof Date, 'prayer card computes fully offline');
  });

  check('ota-ready-fail-closed', () => {
    assert.equal(isOtaRootReady(null), false, 'empty root not ready');
    assert.equal(isOtaRootReady({ childElementCount: 1, textContent: 'Ein Fehler beim Laden der Daten' }), false,
      'crash screen never confirms a bundle ready (rollback stays armed)');
    assert.equal(isOtaErrorFallbackText('Something went wrong while loading'), true);
    assert.equal(isOtaRootReady({ childElementCount: 1, textContent: 'الرئيسية', querySelector: () => null }), true,
      'real content confirms');
    assert.equal(isOtaRootReady({
      childElementCount: 1, textContent: 'الرئيسية',
      querySelector: (s: string) => (s.includes('data-loading-screen') ? {} : null),
    }), false, 'stuck skeleton (missing lazy chunk) does not confirm');
  });

  console.log(`realScenarios20261222Startup: ${checks} checks passed`);
}

main().catch((err) => { console.error(err); process.exit(1); });
