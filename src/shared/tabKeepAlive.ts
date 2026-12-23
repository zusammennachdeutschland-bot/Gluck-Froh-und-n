/**
 * Tab keep-alive bookkeeping (2026-12-23, Abdo: "every page loads
 * separately long every entry").
 *
 * Root cause: App.tsx rendered ONLY the active tab inside a
 * `key={activeTab}` wrapper, so every tab entry unmounted the previous
 * page and remounted the next from scratch — all local state reset
 * (Students search/filters, Finance sub-tab, Schedule date/view,
 * Settings category) and every render/useMemo recompute re-ran
 * (dues, projections, lists) even though the lazy chunk itself was
 * already cached after the first visit. There was no artificial
 * skeleton minimum: the wait was the remount itself.
 *
 * Fix shape (App.tsx): visited tabs stay mounted under React 19
 * <Activity mode="hidden"> — state and memoised computations survive,
 * but effects are unmounted while hidden (intervals, back-step and
 * Escape listeners, drill-in registration all stop, exactly as on
 * unmount) and hidden re-renders are deferred behind the visible tab.
 * Effects remount on re-show, so effect-driven intents
 * (usePendingSub, globalSearchTarget, dictation bridge) and refresh
 * fetches behave as they did on a fresh mount.
 *
 * This module is only the bounded LRU policy: at most
 * KEEP_ALIVE_TAB_LIMIT tab trees stay mounted (DOM/memory bound on
 * Abdo's phone — Reports/HOD/Lernstudio trees are large), Home is
 * pinned (it is the hub he returns to between every lesson), and the
 * least-recently-used other tab is evicted (full unmount, as before)
 * when the cap is exceeded.
 */

export const KEEP_ALIVE_TAB_LIMIT = 5;
export const KEEP_ALIVE_PINNED_TAB = 'home';

export interface KeptAliveTabsState {
  /** Tabs currently mounted, in mount order (DOM order never churns). */
  mounted: string[];
  /** Same tabs, least- to most-recently shown (eviction order). */
  recent: string[];
}

export function initialKeptAliveTabs(activeTab: string): KeptAliveTabsState {
  return { mounted: [activeTab], recent: [activeTab] };
}

/**
 * Record `activeTab` as shown now. Returns the SAME state object when
 * nothing changed (already most-recent), so callers can use it in
 * React's adjust-state-during-render pattern without looping.
 * Unknown/blank ids are ignored (legacy 'finance'/'assistant' values
 * render nothing in App.tsx; the previously kept tabs stay hidden).
 */
export function updateKeptAliveTabs(
  state: KeptAliveTabsState,
  activeTab: string,
  knownTabs: readonly string[],
  limit: number = KEEP_ALIVE_TAB_LIMIT,
): KeptAliveTabsState {
  if (!activeTab || !knownTabs.includes(activeTab)) return state;
  if (state.recent[state.recent.length - 1] === activeTab
    && state.mounted.includes(activeTab)) {
    return state;
  }
  const recent = [...state.recent.filter((t) => t !== activeTab), activeTab];
  let mounted = state.mounted.includes(activeTab)
    ? [...state.mounted]
    : [...state.mounted, activeTab];
  // Evict least-recently-used tabs beyond the cap — never the tab
  // being shown, never pinned Home.
  while (mounted.length > Math.max(1, limit)) {
    const victim = recent.find(
      (t) => t !== activeTab && t !== KEEP_ALIVE_PINNED_TAB && mounted.includes(t),
    );
    if (!victim) break;
    mounted = mounted.filter((t) => t !== victim);
    recent.splice(recent.indexOf(victim), 1);
  }
  return { mounted, recent };
}

/**
 * Media in a hidden kept-alive tab must not keep sounding: display:none
 * does not pause <video>/<audio>, and a cross-origin embed iframe
 * (Grain's YouTube player) cannot be paused at all — its src is
 * blanked and stashed for restore on re-show. Before keep-alive the
 * unmount killed both, so this is parity, not a new restriction.
 * Duck-typed so tests can pass fakes.
 */
interface MediaLike {
  pause?: () => void;
}
interface IframeLike {
  getAttribute?: (name: string) => string | null;
  setAttribute?: (name: string, value: string) => void;
  removeAttribute?: (name: string) => void;
  dataset?: Record<string, string | undefined>;
}
interface TabRootLike {
  querySelectorAll?: (selector: string) => Iterable<unknown>;
}

export function silenceHiddenTabMedia(root: TabRootLike | null | undefined): void {
  try {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    for (const el of root.querySelectorAll('video, audio')) {
      try { (el as MediaLike).pause?.(); } catch { /* already stopped */ }
    }
    for (const el of root.querySelectorAll('iframe')) {
      const frame = el as IframeLike;
      try {
        const src = frame.getAttribute?.('src');
        if (src && src !== 'about:blank' && frame.dataset
          && !frame.dataset.keptAliveSrc) {
          frame.dataset.keptAliveSrc = src;
          frame.setAttribute?.('src', 'about:blank');
        }
      } catch { /* embed already gone */ }
    }
  } catch { /* best-effort: never break a tab switch */ }
}

export function restoreShownTabMedia(root: TabRootLike | null | undefined): void {
  try {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    for (const el of root.querySelectorAll('iframe')) {
      const frame = el as IframeLike;
      try {
        const stashed = frame.dataset?.keptAliveSrc;
        if (stashed) {
          delete frame.dataset!.keptAliveSrc;
          frame.setAttribute?.('src', stashed);
        }
      } catch { /* embed already gone */ }
    }
  } catch { /* best-effort */ }
}
