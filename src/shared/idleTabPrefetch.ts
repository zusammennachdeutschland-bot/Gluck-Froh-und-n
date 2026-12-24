/**
 * Idle prefetch of the main (dock) tab chunks — 2026-12-23.
 *
 * Why: every non-home tab in App.tsx is a React.lazy chunk and NOTHING
 * prefetched them, so the first entry into each tab paid the full
 * fetch + parse + execute of that chunk (Finance ~1.5 MB, HOD ~0.85 MB,
 * Lernstudio ~0.75 MB, Reports/Settings ~0.55 MB in the 2026-12-23
 * dist) behind the LoadingScreen fallback. That first-entry cost is
 * what reads as "every page loads long, apparently not cached".
 *
 * What this is NOT: a data cache. Tab views read the in-memory
 * AppContext, so there is no per-page data to cache in Dexie; and JS
 * chunks are never stored in localStorage (native: local APK/OTA
 * bundle files; web: HTTP cache, /assets/*.js is immutable 1y in
 * vercel.json), so Abdo's essentially-full ~5 MB localStorage cannot
 * evict them. This module therefore writes NOTHING to localStorage —
 * it only reads the tiny dock order/count keys. Repeat entries after
 * the first are remount + recompute (App renders one tab at a time,
 * key={activeTab}); prefetch cannot fix that part.
 *
 * Safety shape (the 2026-12-22 hang is the cautionary tale):
 *  - starts only after a floor delay past first paint, so it never
 *    competes with boot, the home entrance, or Boody's idle mount;
 *  - ONE chunk at a time, each in its own requestIdleCallback slot
 *    (timeout-capped so a busy-but-idle-ish page still progresses),
 *    with a stagger gap between chunks — never a parallel burst;
 *  - only the tabs actually in his dock (saved order + count, home
 *    excluded), in dock order — not all 14 lazy screens;
 *  - pauses while the document is hidden, stops for good on the
 *    first load failure (a 404 means a stale bundle; retrying the
 *    rest would just fail the same way — main.tsx's
 *    vite:preloadError handler owns the reload-once policy), and
 *    never runs on the parent-portal / homework routes;
 *  - network gate: on native/Electron the chunks are local bundle
 *    files (no data cost), so Wi-Fi-only does not apply. On the web
 *    it honours data-saver, 2g-class connections, and the existing
 *    Wi-Fi-only update setting when the connection is positively
 *    cellular. An *unknown* web connection type still prefetches:
 *    desktop Chrome reports no connection.type on ethernet/Wi-Fi, and
 *    the strict update-download rule (unknown = wait) would disable
 *    prefetch entirely on the PC where the complaint also applies.
 *    The bytes are the same ones a tap would fetch anyway; only
 *    never-visited dock tabs are potential waste, bounded by the
 *    dock count.
 */
import { clampBottomNavTabCount, BOTTOM_NAV_TAB_COUNT_KEY } from '../utils/bottomNavTabs';

/** Mirrors DEFAULT_BOTTOM_NAV_ORDER in src/context/AppContext.tsx.
 * Duplicated (not imported) so this module stays out of the
 * AppContext graph; idleTabPrefetch20261223.test.ts pins the two
 * lists equal by reading AppContext's source. */
export const PREFETCH_DEFAULT_DOCK_ORDER = [
  'home',
  'schedule',
  'students',
  'grainRecordings',
  'lernstudio',
  'parentPortal',
  'payments',
  'hod',
  'history',
  'reports',
  'certificates',
  'freeTime',
  'schoolSchedule',
  'settings',
  'worship',
] as const;

/**
 * One loader per lazy tab, using the exact module specifiers App.tsx's
 * React.lazy calls resolve to, so Rollup emits ONE shared chunk per
 * tab and a prefetched module is the same registry entry the lazy
 * component later renders from (no double download/parse).
 */
export const MAIN_TAB_LOADERS: Record<string, () => Promise<unknown>> = {
  schedule: () => import('../components/ScheduleView'),
  students: () => import('../components/StudentsView'),
  grainRecordings: () => import('../components/GrainRecordingsLibraryView'),
  lernstudio: () => import('./components/LernstudioView'),
  parentPortal: () => import('../pages/ParentPortalManagementPage'),
  payments: () => import('../components/finance/FinanceView'),
  hod: () => import('../components/HodHubView'),
  history: () => import('../components/SessionHistoryView'),
  reports: () => import('../components/ReportsView'),
  certificates: () => import('../components/certificates/CertificateCenter'),
  freeTime: () => import('../components/FreeTimeSlotsView'),
  schoolSchedule: () => import('../components/SchoolScheduleView'),
  settings: () => import('../components/SettingsView'),
  worship: () => import('../components/WorshipView'),
};

export const PREFETCH_INITIAL_DELAY_MS = 4000;
export const PREFETCH_STAGGER_MS = 1000;
// Home long-task fix 2026-12-23: the 4 s idle timeout FORCED a chunk
// load into a busy page (the timeout fires precisely when the user
// is interacting), stacking parse work on his taps. Prefetch is
// opportunistic: wait for real idle, cap only at 30 s.
export const PREFETCH_IDLE_TIMEOUT_MS = 30000;
/**
 * Hang hunt 2026-12-24 (Abdo: hang WHILE navigating «وأنا بتنقل»):
 * requestIdleCallback's timeout FORCES the callback after the cap
 * even when the main thread is busy, and the deadline was ignored —
 * so a 0.5–1.5 MB chunk parse+execute (Finance/HOD/Lernstudio, plus
 * their shared deps) could land exactly on a dock tap / tab switch
 * in the first minute, freezing taps while scroll (compositor)
 * still worked. A chunk now only starts after a real quiet window
 * with no pointer/touch/key/scroll interaction, on top of the idle
 * slot. (Shrink's home long-task fix added the same 2.5 s quiet
 * window independently; unified here, alias kept below.)
 */
export const PREFETCH_QUIET_MS = 2500;
// After any user interaction, hold prefetch this long — taps/scrolls
// mean the main thread belongs to the user, not to chunk parsing.
export const PREFETCH_INTERACTION_QUIET_MS = PREFETCH_QUIET_MS;

/** Pure quiet-window check (lastInteractionAt 0 = never interacted). */
export function isPrefetchQuiet(
  lastInteractionAt: number,
  now: number,
  quietMs: number = PREFETCH_QUIET_MS,
): boolean {
  return !lastInteractionAt || now - lastInteractionAt >= quietMs;
}

const DOCK_ORDER_KEY = 'dl_mobile_bottom_nav_order';

/**
 * Which tabs to prefetch, in dock order: the first `count` entries of
 * the saved order (unknown ids dropped, duplicates collapsed, missing
 * known ids appended like AppContext does), home excluded (it is in
 * the entry bundle already).
 */
export function resolvePrefetchTabIds(
  savedOrderRaw: string | null | undefined,
  savedCountRaw: string | number | null | undefined,
): string[] {
  let order: string[] = [...PREFETCH_DEFAULT_DOCK_ORDER];
  try {
    const parsed = savedOrderRaw ? JSON.parse(savedOrderRaw) : null;
    if (Array.isArray(parsed)) {
      const known = new Set<string>(PREFETCH_DEFAULT_DOCK_ORDER);
      const kept = [...new Set(parsed.filter((id) => typeof id === 'string' && known.has(id)))];
      if (kept.length > 0) {
        order = [...kept, ...PREFETCH_DEFAULT_DOCK_ORDER.filter((id) => !kept.includes(id))];
      }
    }
  } catch {
    // Corrupt saved order: default dock, same as AppContext's fallback.
  }
  const count = clampBottomNavTabCount(
    typeof savedCountRaw === 'string' ? Number.parseInt(savedCountRaw, 10) : savedCountRaw,
  );
  return order.slice(0, count).filter((id) => id !== 'home' && id in MAIN_TAB_LOADERS);
}

export interface PrefetchConnection {
  /** Native/Electron: chunks are local files, no network cost. */
  isLocalBundle: boolean;
  saveData?: boolean;
  effectiveType?: string;
  /** navigator.connection.type, when the browser exposes it. */
  connectionType?: string;
  /** The existing dl_update_wifi_only setting (default ON). */
  wifiOnly?: boolean;
}

export function shouldPrefetchOnConnection(conn: PrefetchConnection): boolean {
  if (conn.isLocalBundle) return true;
  if (conn.saveData) return false;
  const effective = String(conn.effectiveType || '').toLowerCase();
  if (effective === 'slow-2g' || effective === '2g') return false;
  const type = String(conn.connectionType || '').toLowerCase();
  if (conn.wifiOnly && type === 'cellular') return false;
  return true;
}

/** Parent-portal / homework surfaces never prefetch teacher tabs. */
export function isTeacherPrefetchRoute(pathname: string, hash: string): boolean {
  const path = pathname || '/';
  const frag = (hash || '').replace(/^#/, '');
  return !(
    path.startsWith('/parent/') || frag.startsWith('/parent/') ||
    path.startsWith('/homework/') || frag.startsWith('/homework/') ||
    /(?:^|\/)Herr-Abdul-rahman(\/|$)/i.test(path) ||
    /(?:^|\/)Herr-Abdul-rahman(\/|$)/i.test(frag)
  );
}

export interface IdleTabPrefetchDeps {
  loaders?: Record<string, () => Promise<unknown>>;
  tabIds?: string[];
  initialDelayMs?: number;
  staggerMs?: number;
  /** Resolve false to skip prefetching entirely (network gate). */
  gate?: () => Promise<boolean> | boolean;
  isRouteAllowed?: () => boolean;
  isHidden?: () => boolean;
  /** Resolves when the document becomes visible again. */
  waitForVisible?: () => Promise<void>;
  requestIdle?: (cb: () => void) => void;
  sleep?: (ms: number) => Promise<void>;
  /** Quiet window before each chunk (default PREFETCH_QUIET_MS). */
  quietMs?: number;
  /** Epoch ms of the last user interaction (0 = none). Injectable
   * for tests; default tracks pointer/touch/key/wheel/scroll. */
  lastInteractionAt?: () => number;
  now?: () => number;
  onLoaded?: (tabId: string) => void;
  onFailed?: (tabId: string, error: unknown) => void;
}

let started = false;

/** Test hook: forget the singleton guard. */
export function __resetIdleTabPrefetchForTesting(): void {
  started = false;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function defaultRequestIdle(cb: () => void): void {
  const ric = (globalThis as any).requestIdleCallback as
    | ((cb: (deadline?: { timeRemaining: () => number; didTimeout: boolean }) => void,
        opts?: { timeout: number }) => number)
    | undefined;
  if (typeof ric !== 'function') { setTimeout(cb, 800); return; }
  // Deadline-aware: an idle slot with <10 ms left cannot absorb even
  // the start of a chunk parse without janking the next frame —
  // requeue instead of starting. A didTimeout slot (busy for the
  // whole timeout) still proceeds; the quiet-window gate in the
  // scheduler is what protects taps in that case.
  let requeues = 0;
  const attempt = () => {
    ric((deadline) => {
      if (deadline && !deadline.didTimeout && deadline.timeRemaining() < 10
        && requeues < 8) {
        requeues += 1;
        attempt();
        return;
      }
      cb();
    }, { timeout: PREFETCH_IDLE_TIMEOUT_MS });
  };
  attempt();
}

function readLocalStorageKey(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

async function defaultGate(): Promise<boolean> {
  const nav = typeof navigator !== 'undefined' ? (navigator as any) : undefined;
  const capacitor = (globalThis as any).Capacitor;
  const protocol = typeof location !== 'undefined' ? location.protocol : '';
  const isLocalBundle =
    protocol === 'file:' ||
    protocol === 'capacitor:' ||
    (capacitor && typeof capacitor.isNativePlatform === 'function' && capacitor.isNativePlatform());
  let wifiOnly = true;
  if (!isLocalBundle) {
    try {
      // Reuse the one reader for dl_update_wifi_only (session memory
      // copy included) instead of re-parsing the raw key here. Dynamic
      // import keeps the installer plugin out of the entry graph.
      const mod = await import('./appUpdateInstallerPlugin');
      wifiOnly = mod.readWifiOnlyUpdateSetting();
    } catch {
      wifiOnly = true; // setting unreadable: its own default is ON
    }
  }
  return shouldPrefetchOnConnection({
    isLocalBundle: Boolean(isLocalBundle),
    saveData: Boolean(nav?.connection?.saveData),
    effectiveType: nav?.connection?.effectiveType,
    connectionType: nav?.connection?.type,
    wifiOnly,
  });
}

/**
 * Schedule the staggered idle prefetch. Returns a cancel function.
 * A second call while one is already scheduled/running is a no-op
 * (StrictMode / double wiring cannot double-load chunks; the module
 * registry would dedupe anyway, this just avoids queue churn).
 */
export function scheduleIdleTabPrefetch(deps: IdleTabPrefetchDeps = {}): () => void {
  if (started) return () => {};
  started = true;
  let cancelled = false;

  const loaders = deps.loaders ?? MAIN_TAB_LOADERS;
  const tabIds = deps.tabIds ?? resolvePrefetchTabIds(
    readLocalStorageKey(DOCK_ORDER_KEY),
    readLocalStorageKey(BOTTOM_NAV_TAB_COUNT_KEY),
  );
  const sleep = deps.sleep ?? defaultSleep;
  const requestIdle = deps.requestIdle ?? defaultRequestIdle;
  const isRouteAllowed = deps.isRouteAllowed ?? (() =>
    typeof location === 'undefined' || isTeacherPrefetchRoute(location.pathname, location.hash));
  const isHidden = deps.isHidden ?? (() =>
    typeof document !== 'undefined' && document.visibilityState === 'hidden');
  const waitForVisible = deps.waitForVisible ?? (() => new Promise<void>((resolve) => {
    if (typeof document === 'undefined') return resolve();
    const onChange = () => {
      if (document.visibilityState !== 'hidden') {
        document.removeEventListener('visibilitychange', onChange);
        resolve();
      }
    };
    document.addEventListener('visibilitychange', onChange);
  }));
  const idle = () => new Promise<void>((resolve) => requestIdle(resolve));
  // Interaction tracker for the quiet window (see PREFETCH_QUIET_MS).
  // Passive + capture so scrolls inside any container count; removed
  // when the run ends so it never outlives prefetching.
  const now = deps.now ?? (() => Date.now());
  let trackedLastInteractionAt = 0;
  const onInteract = () => { trackedLastInteractionAt = now(); };
  const interactionEvents = ['pointerdown', 'touchstart', 'wheel', 'keydown', 'scroll'];
  const trackInteractions = !deps.lastInteractionAt
    && typeof document !== 'undefined' && typeof document.addEventListener === 'function';
  if (trackInteractions) {
    for (const type of interactionEvents) {
      document.addEventListener(type, onInteract, { passive: true, capture: true });
    }
  }
  const lastInteractionAt = deps.lastInteractionAt ?? (() => trackedLastInteractionAt);
  const quietMs = deps.quietMs ?? PREFETCH_QUIET_MS;
  // Wait until no interaction for quietMs. Re-checked after sleeping
  // the remainder, so a tap during the wait extends it — a chunk
  // parse never starts on top of navigation.
  const waitForQuiet = async (): Promise<void> => {
    while (!cancelled && !isPrefetchQuiet(lastInteractionAt(), now(), quietMs)) {
      await sleep(Math.max(50, quietMs - (now() - lastInteractionAt())));
    }
  };
  // Shrink's call site (quiet before the hidden check) uses this
  // name; same unified wait, so both gates share one tracker.
  const waitForInteractionQuiet = waitForQuiet;

  // Release the singleton when this run ends (done, gated out, or
  // failed) so a later explicit schedule — e.g. after Wi-Fi connects
  // following a cellular gate-out — can retry. While running, repeat
  // calls stay no-ops.
  const finish = () => {
    started = false;
    if (trackInteractions) {
      for (const type of interactionEvents) {
        document.removeEventListener(type, onInteract, { capture: true } as any);
      }
    }
  };

  void (async () => {
    try {
    await sleep(deps.initialDelayMs ?? PREFETCH_INITIAL_DELAY_MS);
    if (cancelled || !isRouteAllowed()) return;
    try {
      if (!(await (deps.gate ?? defaultGate)())) return;
    } catch {
      return; // gate unreadable: skip rather than guess at data cost
    }
    for (const tabId of tabIds) {
      if (cancelled || !isRouteAllowed()) return;
      const load = loaders[tabId];
      if (!load) continue;
      await idle();
      if (cancelled || !isRouteAllowed()) return;
      await waitForInteractionQuiet();
      if (cancelled || !isRouteAllowed()) return;
      if (isHidden()) {
        await waitForVisible();
        if (cancelled || !isRouteAllowed()) return;
        await idle();
        if (cancelled) return;
      }
      // Resume counts as interaction: returning to the app and
      // immediately tapping must not meet a chunk parse either.
      await waitForQuiet();
      if (cancelled || !isRouteAllowed() || isHidden()) {
        // Became hidden while waiting for quiet: re-enter the loop
        // gates for this same tab instead of loading in background.
        if (!cancelled && isRouteAllowed() && isHidden()) {
          await waitForVisible();
          await idle();
          await waitForQuiet();
        }
        if (cancelled || !isRouteAllowed() || isHidden()) return;
      }
      try {
        await load();
        deps.onLoaded?.(tabId);
      } catch (error) {
        // Stale bundle / offline: the remaining chunks would fail the
        // same way. Stop; the tap-time lazy load (and main.tsx's
        // preload-error reload-once) remains the recovery path.
        deps.onFailed?.(tabId, error);
        return;
      }
      await sleep(deps.staggerMs ?? PREFETCH_STAGGER_MS);
    }
    } finally {
      finish();
    }
  })();

  return () => {
    cancelled = true;
    finish();
  };
}
