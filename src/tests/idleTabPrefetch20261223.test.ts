/**
 * Idle main-tab prefetch (2026-12-23): dock tabs are React.lazy chunks
 * with no prefetch, so first entry paid fetch+parse behind the loading
 * screen. Pins: dock-order resolution, network gate, teacher-route
 * guard, staggered one-at-a-time idle loading, hidden pause,
 * stop-on-failure, singleton, no localStorage writes, loader
 * specifiers matching App.tsx's lazy tabs, default order matching
 * AppContext, and the main.tsx wiring.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MAIN_TAB_LOADERS,
  PREFETCH_DEFAULT_DOCK_ORDER,
  __resetIdleTabPrefetchForTesting,
  isTeacherPrefetchRoute,
  resolvePrefetchTabIds,
  scheduleIdleTabPrefetch,
  shouldPrefetchOnConnection,
} from '../shared/idleTabPrefetch.js';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

// --- Dock resolution -------------------------------------------------
assert.deepEqual(
  resolvePrefetchTabIds(null, null),
  ['schedule', 'students', 'grainRecordings', 'lernstudio', 'parentPortal', 'payments', 'hod'],
  'default dock (8 incl. home) prefetches the 7 non-home tabs in dock order',
);
assert.deepEqual(
  resolvePrefetchTabIds(JSON.stringify(['home', 'payments', 'schedule', 'students']), '4'),
  ['payments', 'schedule', 'students'],
  'saved order + count honoured, home excluded',
);
assert.deepEqual(
  resolvePrefetchTabIds(JSON.stringify(['bogus', 'worship', 'worship', 'home']), 4),
  ['worship', 'schedule', 'students'],
  'unknown ids dropped, duplicates collapsed, missing known ids appended, count slices',
);
assert.deepEqual(
  resolvePrefetchTabIds('{corrupt', 'not-a-number'),
  resolvePrefetchTabIds(null, null),
  'corrupt saved values fall back to the default dock',
);
assert.equal(resolvePrefetchTabIds(null, 99).length, 7, 'count clamps to dock max 8');

// --- Network gate ------------------------------------------------------
assert.equal(shouldPrefetchOnConnection({ isLocalBundle: true, saveData: true, wifiOnly: true, connectionType: 'cellular' }), true,
  'native/Electron chunks are local files: no data cost, gate does not apply');
assert.equal(shouldPrefetchOnConnection({ isLocalBundle: false, saveData: true }), false, 'data-saver blocks web prefetch');
assert.equal(shouldPrefetchOnConnection({ isLocalBundle: false, effectiveType: '2g' }), false, '2g blocks web prefetch');
assert.equal(shouldPrefetchOnConnection({ isLocalBundle: false, effectiveType: 'slow-2g' }), false);
assert.equal(shouldPrefetchOnConnection({ isLocalBundle: false, wifiOnly: true, connectionType: 'cellular', effectiveType: '4g' }), false,
  'Wi-Fi-only + positively cellular blocks web prefetch');
assert.equal(shouldPrefetchOnConnection({ isLocalBundle: false, wifiOnly: false, connectionType: 'cellular', effectiveType: '4g' }), true,
  'Wi-Fi-only off allows cellular web prefetch');
assert.equal(shouldPrefetchOnConnection({ isLocalBundle: false, wifiOnly: true, effectiveType: '4g' }), true,
  'unknown web connection type (desktop Chrome ethernet/Wi-Fi) still prefetches');
assert.equal(shouldPrefetchOnConnection({ isLocalBundle: false, wifiOnly: true, connectionType: 'wifi' }), true);

// --- Route guard -------------------------------------------------------
assert.equal(isTeacherPrefetchRoute('/', ''), true);
assert.equal(isTeacherPrefetchRoute('/', '#/parent/token'), false, 'parent portal never prefetches teacher tabs');
assert.equal(isTeacherPrefetchRoute('/parent/token', ''), false);
assert.equal(isTeacherPrefetchRoute('/homework/abc', ''), false);
assert.equal(isTeacherPrefetchRoute('/', '#/homework/abc'), false);
assert.equal(isTeacherPrefetchRoute('/Herr-Abdul-rahman/course', ''), false);

// --- Scheduler behaviour ----------------------------------------------
const tick = () => new Promise((r) => setTimeout(r, 0));

async function runScheduler() {
  __resetIdleTabPrefetchForTesting();
  const events: string[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const loaders: Record<string, () => Promise<unknown>> = {};
  for (const id of ['schedule', 'students', 'payments']) {
    loaders[id] = async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      events.push(`load:${id}`);
      await tick();
      inFlight -= 1;
      return {};
    };
  }
  scheduleIdleTabPrefetch({
    loaders,
    tabIds: ['schedule', 'students', 'payments'],
    initialDelayMs: 0,
    staggerMs: 0,
    gate: () => true,
    isRouteAllowed: () => true,
    isHidden: () => false,
    requestIdle: (cb) => { events.push('idle'); cb(); },
    sleep: async (ms) => { events.push(`sleep:${ms}`); },
    onLoaded: (id) => events.push(`loaded:${id}`),
  });
  // Singleton: a second schedule while running is a no-op.
  scheduleIdleTabPrefetch({
    loaders,
    tabIds: ['schedule'],
    initialDelayMs: 0,
    staggerMs: 0,
    gate: () => true,
    isRouteAllowed: () => true,
    isHidden: () => false,
    requestIdle: (cb) => cb(),
    sleep: async () => {},
    onLoaded: (id) => events.push(`dup:${id}`),
  });
  await tick(); await tick(); await tick(); await tick(); await tick();
  assert.equal(maxInFlight, 1, 'chunks load one at a time, never in parallel');
  assert.deepEqual(
    events.filter((e) => e.startsWith('load:')),
    ['load:schedule', 'load:students', 'load:payments'],
    'dock order preserved, singleton prevented a duplicate queue',
  );
  assert.ok(events.indexOf('idle') < events.indexOf('load:schedule'), 'first chunk waits for an idle slot');
  assert.ok(!events.some((e) => e.startsWith('dup:')), 'second schedule call was a no-op');
}

async function runGateAndFailure() {
  // Gate closed: nothing loads.
  __resetIdleTabPrefetchForTesting();
  let loads = 0;
  scheduleIdleTabPrefetch({
    loaders: { schedule: async () => { loads += 1; } },
    tabIds: ['schedule'],
    initialDelayMs: 0,
    staggerMs: 0,
    gate: () => false,
    isRouteAllowed: () => true,
    isHidden: () => false,
    requestIdle: (cb) => cb(),
    sleep: async () => {},
  });
  await tick(); await tick();
  assert.equal(loads, 0, 'closed network gate loads nothing');

  // First failure stops the queue (stale bundle), later tabs untouched.
  __resetIdleTabPrefetchForTesting();
  const attempted: string[] = [];
  const failed: string[] = [];
  scheduleIdleTabPrefetch({
    loaders: {
      schedule: async () => { attempted.push('schedule'); throw new Error('404 chunk'); },
      students: async () => { attempted.push('students'); },
    },
    tabIds: ['schedule', 'students'],
    initialDelayMs: 0,
    staggerMs: 0,
    gate: () => true,
    isRouteAllowed: () => true,
    isHidden: () => false,
    requestIdle: (cb) => cb(),
    sleep: async () => {},
    onFailed: (id) => failed.push(id),
  });
  await tick(); await tick(); await tick();
  assert.deepEqual(attempted, ['schedule'], 'queue stops at first chunk failure');
  assert.deepEqual(failed, ['schedule']);

  // Hidden document pauses until visible.
  __resetIdleTabPrefetchForTesting();
  let hidden = true;
  let releaseVisible: (() => void) | null = null;
  const loaded: string[] = [];
  scheduleIdleTabPrefetch({
    loaders: { schedule: async () => { loaded.push('schedule'); } },
    tabIds: ['schedule'],
    initialDelayMs: 0,
    staggerMs: 0,
    gate: () => true,
    isRouteAllowed: () => true,
    isHidden: () => hidden,
    waitForVisible: () => new Promise<void>((resolve) => { releaseVisible = resolve; }),
    requestIdle: (cb) => cb(),
    sleep: async () => {},
  });
  await tick(); await tick();
  assert.deepEqual(loaded, [], 'no chunk loads while hidden');
  hidden = false;
  releaseVisible!();
  await tick(); await tick(); await tick();
  assert.deepEqual(loaded, ['schedule'], 'loading resumes when visible again');

  // Cancel before the initial delay elapses: nothing loads.
  __resetIdleTabPrefetchForTesting();
  let cancelLoads = 0;
  const cancel = scheduleIdleTabPrefetch({
    loaders: { schedule: async () => { cancelLoads += 1; } },
    tabIds: ['schedule'],
    initialDelayMs: 0,
    staggerMs: 0,
    gate: () => true,
    isRouteAllowed: () => true,
    isHidden: () => false,
    requestIdle: (cb) => cb(),
    sleep: async () => {},
  });
  cancel();
  await tick(); await tick();
  assert.equal(cancelLoads, 0, 'cancelled schedule loads nothing');
}

// --- Source pins -------------------------------------------------------
const moduleSrc = read('../shared/idleTabPrefetch.ts');
assert.ok(!/localStorage\.setItem|localStorage\.removeItem|localStorage\.clear/.test(moduleSrc),
  'prefetch never writes localStorage (full ~5 MB store stays untouched)');
assert.ok(moduleSrc.includes('requestIdleCallback'), 'idle slots via requestIdleCallback');
assert.ok(moduleSrc.includes('readWifiOnlyUpdateSetting'), 'reuses the existing Wi-Fi-only reader');

const appSrc = read('../App.tsx');
const lazyTabs: Record<string, string> = {
  schedule: './components/ScheduleView',
  students: './components/StudentsView',
  grainRecordings: './components/GrainRecordingsLibraryView',
  lernstudio: './shared/components/LernstudioView',
  parentPortal: './pages/ParentPortalManagementPage',
  payments: './components/finance/FinanceView',
  hod: './components/HodHubView',
  history: './components/SessionHistoryView',
  reports: './components/ReportsView',
  certificates: './components/certificates/CertificateCenter',
  freeTime: './components/FreeTimeSlotsView',
  schoolSchedule: './components/SchoolScheduleView',
  settings: './components/SettingsView',
  worship: './components/WorshipView',
};
for (const [tabId, specifier] of Object.entries(lazyTabs)) {
  assert.ok(tabId in MAIN_TAB_LOADERS, `loader exists for tab ${tabId}`);
  assert.ok(appSrc.includes(`import('${specifier}')`), `App.tsx lazy-loads ${tabId} from ${specifier}`);
  const fromShared = specifier.replace('./components/', '../components/')
    .replace('./pages/', '../pages/')
    .replace('./shared/components/', './components/');
  assert.ok(moduleSrc.includes(`import('${fromShared}')`),
    `prefetch loader for ${tabId} resolves to the same module (${fromShared}) so the chunk is shared`);
}

const contextSrc = read('../context/AppContext.tsx');
const orderMatch = contextSrc.match(/DEFAULT_BOTTOM_NAV_ORDER = \[([\s\S]*?)\]/);
assert.ok(orderMatch, 'AppContext default dock order found');
const contextOrder = [...orderMatch![1].matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1]);
assert.deepEqual([...PREFETCH_DEFAULT_DOCK_ORDER], contextOrder,
  'duplicated default dock order matches AppContext');

const mainSrc = read('../main.tsx');
assert.ok(mainSrc.includes("import('./shared/idleTabPrefetch')"), 'main.tsx wires the prefetch scheduler');
assert.ok(mainSrc.includes('scheduleIdleTabPrefetch()'), 'main.tsx starts the scheduler after first render');

await runScheduler();
await runGateAndFailure();
console.log('idleTabPrefetch20261223: all assertions passed');
