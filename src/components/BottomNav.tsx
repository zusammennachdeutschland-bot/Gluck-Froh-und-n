import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { isRedundantScreenHidden } from '../utils/boodyFeatureRegistry';
import { 
  Home, Calendar, Users, Wallet, BarChart2, Settings, 
  History, Clock, Award, BookOpen, Layers, 
  Gamepad2, Video, ShieldCheck, MoonStar, Sparkles
} from 'lucide-react';
import { useDuePaymentCycles } from '../hooks/useDuePaymentCycles';
import { parseHumanNumber } from '../utils/timeUtils'; // R37 due money
// Bundle D (2026-12-23): long-press-only modal lazy-loads on first
// open and stays mounted after, so its exit animation is unchanged.
const ReorderBottomNavModal = React.lazy(() => import('./ReorderBottomNavModal').then(m => ({ default: m.ReorderBottomNavModal })));
import { usePendingUpdateAlert } from '../shared/appUpdateAlert';
import { initialDockMorphState, nextDockMorphState, anchorDockMorphState, resetDockMorphState, dockScaleForProgress, DOCK_FULL_WIDTH, DOCK_MORPH_SMOOTH_MS, DOCK_COMPACT_DROP_PX } from '../utils/dockMorph';
import { visibleBottomNavIds, dockPillGeometry } from '../utils/bottomNavTabs';

/**
 * Crash isolation for always-mounted UI (2026-12-20 device crash:
 * the whole app showed the root ErrorBoundary on first render).
 * Boody (lazy chunk + snapshot over real data + GSAP), the prayer
 * card (adhan-js) and the dock itself must never take the app down:
 * if one throws while mounting/rendering — including a lazy chunk
 * that fails to load from a stale OTA bundle — it disappears and
 * the rest of the app keeps working. Lives here (main bundle, not
 * a lazy chunk) so it still exists when the chunk it guards fails.
 */
export class UiMountBoundary extends React.Component<
  { children: React.ReactNode; label: string },
  { failed: boolean }
> {
  state = { failed: false };
  // Area 9 (2026-12-22): a transient mount failure (data not yet
  // synced in, a chunk that loads on the second try) used to kill
  // the dock/Boody/prayer card for the WHOLE session — only a full
  // reload brought it back. Retry a bounded number of times with
  // backoff; a deterministically crashing child just stays hidden
  // after the last attempt, exactly as before.
  private retryAttempts = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  componentDidCatch(error: Error): void {
    console.error(`[UiMountBoundary:${this.props.label}]`, error);
    if (this.retryAttempts >= 3) return;
    this.retryAttempts += 1;
    const delayMs = this.retryAttempts * 10000;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.setState({ failed: false });
    }, delayMs);
  }
  componentDidUpdate(): void {
    // A child that recovered and stayed up earns its retry budget
    // back, so three transient failures spread over a long session
    // do not permanently disable recovery.
    if (!this.state.failed && this.retryAttempts > 0 && this.retryTimer === null) {
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        this.retryAttempts = 0;
      }, 60000);
    }
  }
  componentWillUnmount(): void {
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }
  render(): React.ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

export const BottomNav: React.FC = () => {
  const { 
    activeTab, 
    setActiveTab, 
    isReorderBottomNavOpen,
    setIsReorderBottomNavOpen,
    bottomNavOrder,
    bottomNavTabCount,
    t,
    language,
    _t,
    students,
    groups,
    lessons,
    payments
  } = useApp();
  
  // Review 12 #23: track WHICH due cycles were seen, not how many —
  // a count baseline hid a genuinely new cycle whenever the count
  // dropped (one paid) and rose again (new cycle due) back to/below it.
  const [seenDueIds, setSeenDueIds] = useState<ReadonlySet<string>>(() => new Set());
  const [reorderModalMounted, setReorderModalMounted] = useState(false);
  useEffect(() => { if (isReorderBottomNavOpen) setReorderModalMounted(true); }, [isReorderBottomNavOpen]);

  // Cached once (+ live updates) instead of matchMedia on every render.
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(
    () => typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const reducedMotionRef = useRef(prefersReducedMotion);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => {
      reducedMotionRef.current = mq.matches;
      setPrefersReducedMotion(mq.matches);
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // WhatsApp-style dock morph, scroll-linked (2026-12-17 video
  // comparison): progress follows scroll delta directly — shrink
  // starts with the first movement and passes through every
  // intermediate width, no threshold/cooldown/binary flip. Rendered
  // progress eases toward the target in rAF and writes transforms
  // straight to the DOM: zero React re-renders while scrolling.
  const dockMorphRef = useRef(initialDockMorphState);
  const dockElRef = useRef<HTMLElement | null>(null);
  const renderedProgressRef = useRef(0);
  const morphRafRef = useRef(0);
  const scrollElRef = useRef<HTMLElement | null>(null);
  const ignoreScrollUntilRef = useRef(0);
  // Hang hunt 2026-12-24 (navigation/resume): applyDockProgress ran
  // on every morph rAF frame AND after every BottomNav re-render,
  // each time reading offsetHeight/offsetWidth (forced synchronous
  // layout — on a tab switch, of the whole incoming page) and
  // writing three CSS vars on <html> (style invalidation across a
  // DOM that now holds up to 5 kept-alive page trees). Dock size
  // only changes on resize / tab-count change, so cache it, and
  // skip var writes whose rounded value did not change.
  const dockSizeRef = useRef<{ h: number; w: number; rtl: boolean } | null>(null);
  const dockVarsRef = useRef<Record<string, string>>({});
  useEffect(() => {
    const invalidate = () => { dockSizeRef.current = null; };
    window.addEventListener('resize', invalidate);
    window.addEventListener('orientationchange', invalidate);
    return () => {
      window.removeEventListener('resize', invalidate);
      window.removeEventListener('orientationchange', invalidate);
    };
  }, []);
  // Tab count changes the dock's width: re-measure next apply.
  useEffect(() => { dockSizeRef.current = null; }, [bottomNavTabCount, language]);

  const applyDockProgress = (progress: number) => {
    const dock = dockElRef.current;
    if (dock) {
      if (!dockSizeRef.current) {
        dockSizeRef.current = {
          h: dock.offsetHeight,
          w: dock.offsetWidth,
          rtl: document.documentElement.getAttribute('dir') === 'rtl',
        };
      }
      const setDockVar = (name: string, value: string) => {
        if (dockVarsRef.current[name] === value) return;
        dockVarsRef.current[name] = value;
        document.documentElement.style.setProperty(name, value);
      };
      // Uniform scale (device bug 2026-12-18): scaleX alone shrank
      // only the width — height stayed full, so the pill/icons sat
      // in a tall distorted bar. One scale factor for both axes
      // shrinks width AND height proportionally; icons, pill and
      // badges shrink with it, undistorted (no counter-scale).
      dock.style.transform =
        `translateY(${(progress * DOCK_COMPACT_DROP_PX).toFixed(2)}px) ` +
        `scale(${dockScaleForProgress(progress).toFixed(4)}) translateZ(0)`;
      // Boody rides the dock morph (Abdo 2026-12-19): publish how far
      // the dock's top edge has moved down (drop + height lost to the
      // bottom-anchored scale) so the static character translates by
      // exactly that — moving only while the dock shrinks/expands.
      const topOffset = progress * DOCK_COMPACT_DROP_PX
        + dockSizeRef.current.h * (1 - dockScaleForProgress(progress));
      setDockVar('--gluck-dock-top-offset', `${topOffset.toFixed(2)}px`);
      // Boody peeks from behind the dock's end edge, hands on top
      // (Abdo 2026-12-19): as the dock shrinks toward the centre its
      // end edge also moves inward — publish that (signed for RTL,
      // where Boody peeks from the left) plus raw progress for his
      // lean, so his hands stay glued to the edge while it drops.
      const edgeIn = dockSizeRef.current.w * (1 - dockScaleForProgress(progress)) / 2;
      const rtl = dockSizeRef.current.rtl;
      setDockVar('--gluck-dock-edge-x', `${(rtl ? edgeIn : -edgeIn).toFixed(2)}px`);
      setDockVar('--gluck-dock-progress', progress.toFixed(4));
    }
  };

  const animateDockProgress = () => {
    if (morphRafRef.current) return;
    let last = performance.now();
    const step = (now: number) => {
      morphRafRef.current = 0;
      const target = reducedMotionRef.current ? 0 : dockMorphRef.current.progress;
      const current = renderedProgressRef.current;
      const dt = Math.min(64, Math.max(1, now - last));
      last = now;
      const alpha = 1 - Math.exp(-dt / DOCK_MORPH_SMOOTH_MS);
      const next = current + (target - current) * alpha;
      if (Math.abs(target - next) < 0.001) {
        renderedProgressRef.current = target;
        applyDockProgress(target);
        return;
      }
      renderedProgressRef.current = next;
      applyDockProgress(next);
      morphRafRef.current = requestAnimationFrame(step);
    };
    morphRafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    let raf = 0;
    let pending: { el: HTMLElement; y: number } | null = null;
    const process = () => {
      raf = 0;
      if (!pending) return;
      const { el, y } = pending;
      pending = null;
      if (Date.now() < ignoreScrollUntilRef.current || reducedMotionRef.current) {
        // Page switch settling / reduced motion: re-anchor only, never
        // move — and never accumulate progress while reduced motion is
        // on, or turning it off shrank the dock with no scroll at all
        // (army30 #13).
        scrollElRef.current = el;
        dockMorphRef.current = anchorDockMorphState(
          reducedMotionRef.current ? resetDockMorphState() : dockMorphRef.current, y);
        return;
      }
      if (scrollElRef.current !== el) {
        // Different scroll container: scrollTop not comparable — reset
        // expanded and anchor here.
        scrollElRef.current = el;
        dockMorphRef.current = anchorDockMorphState(resetDockMorphState(), y);
        animateDockProgress();
        return;
      }
      const next = nextDockMorphState(dockMorphRef.current, y);
      if (next !== dockMorphRef.current) {
        dockMorphRef.current = next;
        animateDockProgress();
      }
    };
    const onScroll = (e: Event) => {
      const target = e.target as HTMLElement | Document;
      const el = target instanceof HTMLElement ? target : null;
      if (!el || !(el.hasAttribute('data-app-scroll-container') || el.tagName === 'MAIN')) return;
      pending = { el, y: el.scrollTop };
      if (!raf) raf = requestAnimationFrame(process);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      if (raf) cancelAnimationFrame(raf);
      if (morphRafRef.current) cancelAnimationFrame(morphRafRef.current);
      morphRafRef.current = 0;
      // Dock unmounts on desktop layout: drop the Boody ride vars or
      // a shrunk-dock offset stays applied to desktop Boody forever.
      document.documentElement.style.removeProperty('--gluck-dock-top-offset');
      document.documentElement.style.removeProperty('--gluck-dock-edge-x');
      document.documentElement.style.removeProperty('--gluck-dock-progress');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Page switch: dock starts expanded and ignores settling scroll.
  useEffect(() => {
    dockMorphRef.current = resetDockMorphState();
    ignoreScrollUntilRef.current = Date.now() + 450;
    animateDockProgress();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // Re-assert the manual transform after any re-render (React may
  // rewrite the style prop back to the expanded transform).
  useEffect(() => {
    applyDockProgress(renderedProgressRef.current);
  });

  // Reduced motion turning on: settle back to full width and drop any
  // accumulated progress so turning it off cannot shrink unprompted.
  useEffect(() => {
    if (prefersReducedMotion) {
      dockMorphRef.current = resetDockMorphState();
      animateDockProgress();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefersReducedMotion]);

  // App-update alert (2026-12-01): a pending newer build puts a badge on
  // the Settings tab so he sees it without opening About & Version.
  const pendingUpdate = usePendingUpdateAlert();

  // Memoized (lag fix 2026-12-17) + deferred (hang hunt
  // 2026-12-24): the full finance due-cycle derivation no longer
  // runs inside the tab-tap commit on a data-identity change; the
  // badge paints with the previous count and updates on idle with
  // the exact same values (useDuePaymentCycles).
  const dueCycles = useDuePaymentCycles(students, groups, lessons, payments);
  // Review23 round9: a 0-amount cycle (unresolved price) is not
  // collectable — DesktopSidebar/FinanceView filter it, the dock
  // badged it forever.
  const dueIdsKey = [...new Set(dueCycles.filter((c) => parseHumanNumber(c.amountDue) > 0).map((c) => String(c.id ?? '').trim()).filter(Boolean))].join('|'); // R37

  useEffect(() => {
    const ids = dueIdsKey ? dueIdsKey.split('|') : [];
    if (activeTab === 'payments' || activeTab === 'finance') {
      setSeenDueIds((prev) =>
        prev.size === ids.length && ids.every((id) => prev.has(id)) ? prev : new Set(ids)
      );
    } else {
      // Prune seen ids that are no longer due, so a cycle that later
      // becomes due again counts as new instead of staying hidden.
      setSeenDueIds((prev) => {
        if (prev.size === 0) return prev;
        const current = new Set(ids);
        const next = new Set([...prev].filter((id) => current.has(id)));
        return next.size === prev.size ? prev : next;
      });
    }
  }, [activeTab, dueIdsKey]);

  const unreadDueCount = (activeTab === 'payments' || activeTab === 'finance')
    ? 0
    : [...new Set(dueCycles.filter((c) => parseHumanNumber(c.amountDue) > 0).map((c) => String(c.id ?? '').trim()).filter(Boolean))].filter((id) => !seenDueIds.has(id)).length; // R37 dup ids

  // Tab definitions dictionary with clean dynamic translation according to active language
  const allTabDefs: Record<string, { label: string; icon: any; badge?: number | null }> = {
    home: { 
      label: t('nav_home') || (language === 'ar' ? 'الرئيسية' : language === 'de' ? 'Start' : 'Home'), 
      icon: Home 
    },
    schedule: { 
      label: t('nav_schedule') || (language === 'ar' ? 'المواعيد' : language === 'de' ? 'Termine' : 'Schedule'), 
      icon: Calendar 
    },
    students: { 
      label: t('nav_students') || (language === 'ar' ? 'الطلاب' : language === 'de' ? 'Schüler' : 'Students'), 
      icon: Users 
    },
    parentPortal: {
      label: _t('بوابة أولياء الأمور', 'Parent Portal', 'Elternportal'),
      icon: ShieldCheck
    },
    payments: { 
      label: t('nav_payments') || (language === 'ar' ? 'المالية' : language === 'de' ? 'Zahlungen' : 'Payments'), 
      icon: Wallet, 
      badge: unreadDueCount > 0 ? unreadDueCount : null 
    },
    lernstudio: { 
      label: 'Lernstudio', 
      icon: Gamepad2 
    },
    grainRecordings: {
      label: _t('التسجيلات', 'Recordings', 'Aufzeichnungen'),
      icon: Video
    },
    hod: { 
      label: _t('القسم', 'HOD', 'Fachleiter'), 
      icon: Layers 
    },
    history: { 
      label: t('nav_history') || (language === 'ar' ? 'السجل' : language === 'de' ? 'Sitzungen' : 'History'), 
      icon: History 
    },
    reports: { 
      label: t('nav_reports') || (language === 'ar' ? 'التقارير' : language === 'de' ? 'Berichte' : 'Reports'), 
      icon: BarChart2 
    },
    certificates: { 
      label: t('nav_certificates') || (language === 'ar' ? 'الشهادات' : language === 'de' ? 'Zertifikate' : 'Certs'), 
      icon: Award 
    },
    freeTime: { 
      label: t('nav_free_time') || (language === 'ar' ? 'الفراغ' : language === 'de' ? 'Frei' : 'Free Time'), 
      icon: Clock 
    },
    schoolSchedule: { 
      label: _t('المدرسة', 'School', 'Schule'), 
      icon: BookOpen 
    },
    worship: {
      label: _t('العبادة', 'Worship', 'Gebet'),
      icon: MoonStar
    },
    settings: { 
      label: t('nav_settings') || (language === 'ar' ? 'الإعدادات' : language === 'de' ? 'Einstellungen' : 'Settings'), 
      icon: Settings,
      badge: pendingUpdate ? 1 : null
    }
  };

  // Optional tab count (2026-12-12): first `bottomNavTabCount` pages of
  // the saved order sit in the dock as ONE equal-width row — the old
  // two-halves split made odd counts (5/7) uneven: left tabs narrower
  // than right tabs, icons unevenly spaced, pill geometry inconsistent.
  const dockTabIds = visibleBottomNavIds((bottomNavOrder || []).filter(id => id !== 'freeTime' || !isRedundantScreenHidden('free_time')), bottomNavTabCount);
  const dockTabs = dockTabIds.map(id => ({
    id,
    ...(allTabDefs[id] || { label: id, icon: Home })
  }));
  // Filled pill A, percentage geometry: centred on the active tab for
  // every count/position, full or shrunk; hidden when the current page
  // is outside the chosen dock tabs.
  const pill = dockPillGeometry(dockTabs.length, dockTabIds.indexOf(activeTab));
  // Army30 #13: leaving the dock tabs hid the pill at leftPercent 0, so
  // it slid to the edge while fading. Keep the last visible geometry
  // and fade in place instead.
  const lastVisiblePillRef = useRef(pill);
  if (pill.visible) lastVisiblePillRef.current = pill;
  const pillShown = pill.visible ? pill : lastVisiblePillRef.current;

  const handleTabClick = (tabId: string, btn: HTMLButtonElement) => {
    if (tabId === activeTab) return;
    // Tapped icon gives a quick subtle pulse (2026-12-03: the old 420 ms
    // spring pop went with the rejected travelling pill).
    if (!prefersReducedMotion) {
      const svg = btn.querySelector('svg');
      svg?.animate(
        [
          { transform: 'scale(1)' },
          { transform: 'scale(1.15)', offset: 0.5 },
          { transform: 'scale(1)' },
        ],
        { duration: 200, easing: 'ease-out' }
      );
    }
    setActiveTab(tabId as any);
  };

  // Telegram-style long-press on the rightmost dock button (Abdo
  // 2026-12-18): hold opens the remaining pages above it, drag the
  // finger up over an item to highlight it, release to open it.
  // Release on the button keeps the menu open for a tap; dragging
  // away and releasing outside cancels. Normal tap unchanged.
  const remainingTabs = (bottomNavOrder || Object.keys(allTabDefs))
    .filter((id) => !dockTabIds.includes(id) && allTabDefs[id])
    .map((id) => ({ id, ...allTabDefs[id] }));
  // Sandbox 2026-12-22: when Finance (or Settings) sits in the
  // long-press overflow, its badge was invisible everywhere. The
  // last dock button (the overflow opener) carries the hidden total.
  const hiddenBadgeTotal = remainingTabs.reduce(
    (sum, tab) => sum + (Number((tab as any).badge) || 0), 0);
  const [dockMenuOpen, setDockMenuOpen] = useState(false);
  const [dockMenuHighlight, setDockMenuHighlight] = useState<string | null>(null);
  const longPressTimerRef = useRef(0);
  const longPressFiredRef = useRef(false);
  const pressStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressDockClickRef = useRef(0);
  const clearLongPress = () => { window.clearTimeout(longPressTimerRef.current); };
  const dockMenuItemAt = (x: number, y: number) =>
    document.elementFromPoint(x, y)?.closest?.('[data-dock-menu-item]')?.getAttribute('data-dock-menu-item') || null;
  const onLastDockPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (remainingTabs.length === 0) return;
    longPressFiredRef.current = false;
    pressStartRef.current = { x: e.clientX, y: e.clientY };
    clearLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      setDockMenuHighlight(null);
      setDockMenuOpen(true);
      try { navigator.vibrate?.(10); } catch { /* noop */ }
    }, 350);
  };
  const onLastDockPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = pressStartRef.current;
    if (!longPressFiredRef.current) {
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 12) clearLongPress();
      return;
    }
    setDockMenuHighlight(dockMenuItemAt(e.clientX, e.clientY));
  };
  const onLastDockPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    clearLongPress();
    if (!longPressFiredRef.current) return;
    const picked = dockMenuItemAt(e.clientX, e.clientY);
    const start = pressStartRef.current;
    const draggedUp = !!start && start.y - e.clientY > 24;
    longPressFiredRef.current = false;
    pressStartRef.current = null;
    suppressDockClickRef.current = Date.now();
    if (picked) {
      setDockMenuOpen(false);
      setDockMenuHighlight(null);
      setActiveTab(picked as any);
    } else if (draggedUp) {
      // Released outside the menu after dragging: cancel.
      setDockMenuOpen(false);
      setDockMenuHighlight(null);
    }
    // Released on the button: menu stays open for a tap.
  };
  // Review21: Escape closes the long-press menu (keyboard/PC parity).
  useEffect(() => {
    if (!dockMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setDockMenuOpen(false); setDockMenuHighlight(null); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dockMenuOpen]);
  // Long-press timer must not fire (setState/vibrate) after unmount.
  useEffect(() => () => window.clearTimeout(longPressTimerRef.current), []);
  const onLastDockPointerCancel = () => {
    clearLongPress();
    if (longPressFiredRef.current) { setDockMenuOpen(false); setDockMenuHighlight(null); }
    longPressFiredRef.current = false;
    pressStartRef.current = null;
  };

  return (
    <>
      {/* Telegram-style shading (2026-12-12): gradient scrim behind the
          dock so page content fades into the background under it instead
          of showing hard behind the glass. Theme-aware via --background,
          never blocks touches, dock morph/slide untouched. */}
      <div
        aria-hidden="true"
        className="absolute bottom-0 left-0 right-0 z-30 h-[120px] pointer-events-none select-none"
        style={{
          background:
            'linear-gradient(to bottom, transparent 0%, color-mix(in srgb, var(--background) 45%, transparent) 45%, color-mix(in srgb, var(--background) 88%, transparent) 78%, var(--background) 100%)',
        }}
      />
      {/* data-stale-tap-exempt: the dock is fixed chrome with the same
          tabs on every screen, so a tap queued through a main-thread
          stall still lands on the tab Abdo aimed at — the stale-tap
          guard must never discard it (2026-12-23: dock dead while
          countdown froze and scroll worked; the dock is the escape
          hatch off a stalled screen). Covers nav + overflow menu;
          the reorder modal below is outside and stays guarded. */}
      <div data-stale-tap-exempt className="absolute bottom-[calc(12px+env(safe-area-inset-bottom,0px))] left-1 sm:left-4 right-1 sm:right-4 z-40 max-w-lg mx-auto select-none pointer-events-none">
        <div className="relative w-full flex justify-center">
          {dockMenuOpen && remainingTabs.length > 0 && (
            <>
              <button type="button" aria-label={_t('إغلاق', 'Close', 'Schließen')} className="fixed inset-0 z-[39] cursor-default pointer-events-auto" onClick={() => { setDockMenuOpen(false); setDockMenuHighlight(null); }} />
              <div role="menu" aria-label={_t('بقية الصفحات', 'More pages', 'Weitere Seiten')} className="absolute bottom-full right-1 z-[41] mb-2 w-52 max-h-[60dvh] overflow-y-auto rounded-2xl border border-surface-border bg-surface shadow-2xl p-1 pointer-events-auto">
                {remainingTabs.map((tab) => {
                  const IconComponent = tab.icon;
                  const highlighted = dockMenuHighlight === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="menuitem"
                      data-dock-menu-item={tab.id}
                      onClick={() => { setDockMenuOpen(false); setDockMenuHighlight(null); setActiveTab(tab.id as any); }}
                      onPointerEnter={() => setDockMenuHighlight(tab.id)}
                      className={`w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs font-bold text-start cursor-pointer transition-colors ${highlighted ? 'bg-primary text-primary-fg' : 'text-text-main hover:bg-surface-hover'}`}
                    >
                      <IconComponent className={`w-4 h-4 shrink-0 ${highlighted ? 'text-primary-fg' : 'text-primary'}`} />
                      <span className="truncate flex-1">{tab.label}</span>
                      {(tab as any).badge ? (
                        <span aria-hidden="true" className="text-[10px] font-bold px-1.5 min-w-[18px] h-[18px] rounded-full flex items-center justify-center bg-primary text-primary-fg">
                          {(tab as any).badge > 99 ? '99+' : (tab as any).badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {/* Floating Dock container (mostly opaque, no backdrop blur) */}
          <nav
            ref={dockElRef}
            aria-label={_t('التنقل الرئيسي', 'Main navigation', 'Hauptnavigation')}
            dir="ltr"
            className="bg-white dark:bg-black border border-white/40 dark:border-white/10 rounded-[26px] shadow-[0_14px_36px_-6px_rgba(0,0,0,0.28),0_4px_12px_-2px_rgba(0,0,0,0.16),inset_0_1px_1px_0_rgba(255,255,255,0.4)] dark:shadow-[0_14px_36px_-6px_rgba(0,0,0,0.65),0_4px_12px_-2px_rgba(0,0,0,0.5),inset_0_1px_1px_0_rgba(255,255,255,0.08)] py-1.5 flex items-center pointer-events-auto relative overflow-hidden"
            style={{
              // NO backdrop-filter (lag fix 2026-12-17): blurred bar
              // over scrolling cards re-blurs every frame in WebView.
              // Scroll-linked morph: transform is written directly by
              // applyDockProgress per rAF — NO CSS transition here (a
              // transition restarts/lags behind the finger, which is
              // what made it feel delayed then jump). Width never
              // animates; uniform scale() only (width+height shrink
              // together, anchored to the bottom edge so the shrunk
              // dock keeps its bottom position + drop).
              transform: 'translateY(0px) scale(1) translateZ(0)',
              transformOrigin: 'center bottom',
              width: DOCK_FULL_WIDTH,
              willChange: 'transform',
            }}
          >
            {/* Filled pill (A): theme-filled, 34px tall inside the dock,
                percentage-centred on the active tab — no DOM measuring,
                no per-frame re-seating, so it cannot drift
                or flicker during the morph. */}
            <div
              aria-hidden="true"
              className="liquid-glass-pill pointer-events-none absolute top-1/2 -mt-[17px] h-[34px] rounded-full z-[1]"
              style={{
                left: `${pillShown.leftPercent}%`,
                width: pillShown.widthCss,
                opacity: pill.visible ? 1 : 0,
                transform: 'translateX(-50%)',
                transition: prefersReducedMotion
                  ? 'none'
                  : pill.visible
                    ? 'left 180ms ease-out, opacity 120ms ease-out'
                    : 'opacity 120ms ease-out',
              }}
            />

            {dockTabs.map((tab, tabIndex) => {
              const IconComponent = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={(e) => { if (Date.now() - suppressDockClickRef.current < 400) return; if (dockMenuOpen) { setDockMenuOpen(false); setDockMenuHighlight(null); return; } handleTabClick(tab.id, e.currentTarget); }}
                  onPointerDown={tabIndex === dockTabs.length - 1 ? onLastDockPointerDown : undefined}
                  onPointerMove={tabIndex === dockTabs.length - 1 ? onLastDockPointerMove : undefined}
                  onPointerUp={tabIndex === dockTabs.length - 1 ? onLastDockPointerUp : undefined}
                  onPointerCancel={tabIndex === dockTabs.length - 1 ? onLastDockPointerCancel : undefined}
                  onContextMenu={tabIndex === dockTabs.length - 1 ? (e) => e.preventDefault() : undefined}
                  style={tabIndex === dockTabs.length - 1 ? { WebkitTapHighlightColor: 'transparent', touchAction: 'none' } : { WebkitTapHighlightColor: 'transparent' }}
                  className="relative z-[2] flex flex-1 min-w-0 items-center justify-center min-h-[44px] rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  title={tab.label}
                  aria-label={(tab as any).badge ? `${tab.label} (${(tab as any).badge})` : tab.label}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <span className="relative inline-flex">
                    <IconComponent
                      className={`w-5 h-5 transition-colors duration-150 ${
                        isActive
                          ? 'text-primary-fg'
                          : 'text-text-muted hover:text-text-main'
                      }`}
                    />
                    {((tab as any).badge || (tabIndex === dockTabs.length - 1 && hiddenBadgeTotal > 0)) && (
                      <span aria-hidden="true" className={`absolute -top-1.5 -right-2 text-[10px] font-bold px-1 min-w-[16px] h-[16px] rounded-full flex items-center justify-center shadow-xs ${isActive ? 'bg-primary-fg text-primary' : 'bg-primary text-primary-fg'}`}>
                        {(() => { const n = (tab as any).badge || hiddenBadgeTotal; return n > 99 ? '99+' : n; })()}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Reorder Bottom Nav Modal */}
      {reorderModalMounted && (
        <React.Suspense fallback={null}>
          <ReorderBottomNavModal
            isOpen={isReorderBottomNavOpen}
            onClose={() => setIsReorderBottomNavOpen(false)}
          />
        </React.Suspense>
      )}
    </>
  );
};
