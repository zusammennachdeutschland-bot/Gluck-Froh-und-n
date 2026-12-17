import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { 
  Home, Calendar, Users, Wallet, BarChart2, Settings, 
  History, Clock, Award, BookOpen, Layers, 
  Gamepad2, Video, ShieldCheck, MoonStar
} from 'lucide-react';
import { calculateDuePaymentCycles } from '../utils/paymentUtils';
import { ReorderBottomNavModal } from './ReorderBottomNavModal';
import { usePendingUpdateAlert } from '../shared/appUpdateAlert';
import { initialDockMorphState, nextDockMorphState, resetDockMorphState, DOCK_FULL_WIDTH, DOCK_COMPACT_SCALE, DOCK_ICON_COUNTER_SCALE, DOCK_MORPH_MS, DOCK_MORPH_EASING, DOCK_COMPACT_DROP_PX } from '../utils/dockMorph';
import { visibleBottomNavIds, dockPillGeometry } from '../utils/bottomNavTabs';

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

  // WhatsApp-style dock morph (2026-12-12): scroll down -> dock shrinks
  // to ~74% width and slides down toward the bottom edge; scroll up /
  // near top -> expands and rises back. Icons, badges and the
  // selected pill stay visible in both states.
  const [dockCompact, setDockCompact] = useState(false);
  const dockMorphRef = useRef(initialDockMorphState);
  const scrollElRef = useRef<HTMLElement | null>(null);
  const ignoreScrollUntilRef = useRef(0);
  useEffect(() => {
    let raf = 0;
    let pending: { el: HTMLElement; y: number } | null = null;
    const process = () => {
      raf = 0;
      if (!pending) return;
      const { el, y } = pending;
      pending = null;
      if (Date.now() < ignoreScrollUntilRef.current) {
        // Page switch settling: re-anchor only, never flip.
        scrollElRef.current = el;
        dockMorphRef.current = { ...dockMorphRef.current, anchorY: Math.max(0, y) };
        return;
      }
      if (scrollElRef.current !== el) {
        // A different scroll container (page switch): its scrollTop is
        // not comparable to the previous page's — reset, don't flip.
        scrollElRef.current = el;
        const wasCompact = dockMorphRef.current.compact;
        dockMorphRef.current = { ...resetDockMorphState(), anchorY: Math.max(0, y) };
        if (wasCompact) setDockCompact(false);
        return;
      }
      const next = nextDockMorphState(dockMorphRef.current, y);
      if (next !== dockMorphRef.current) {
        // Anchor-only updates must not re-render the dock (lag fix
        // 2026-12-17): setState only on a real full<->compact flip.
        const flipped = next.compact !== dockMorphRef.current.compact;
        dockMorphRef.current = next;
        if (flipped) setDockCompact(next.compact);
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
    };
  }, []);

  // Page switch: dock starts expanded on the new page and ignores the
  // settling scroll events, so switching pages never flickers it.
  useEffect(() => {
    const wasCompact = dockMorphRef.current.compact;
    dockMorphRef.current = resetDockMorphState();
    ignoreScrollUntilRef.current = Date.now() + 450;
    if (wasCompact) setDockCompact(false);
  }, [activeTab]);

  // Cached once (+ live updates) instead of matchMedia on every render.
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(
    () => typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // App-update alert (2026-12-01): a pending newer build puts a badge on
  // the Settings tab so he sees it without opening About & Version.
  const pendingUpdate = usePendingUpdateAlert();

  // Memoized (lag fix 2026-12-17): this is the full finance due-cycle
  // computation; running it on every AppContext render made the dock
  // (and tab taps) stutter. It only depends on these four arrays.
  const dueCycles = useMemo(
    () => calculateDuePaymentCycles(students, groups, lessons, payments),
    [students, groups, lessons, payments]
  );
  const dueIdsKey = dueCycles.map((c) => c.id).join('|');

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
    : dueCycles.filter((c) => !seenDueIds.has(c.id)).length;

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
  const dockTabIds = visibleBottomNavIds(bottomNavOrder || [], bottomNavTabCount);
  const dockTabs = dockTabIds.map(id => ({
    id,
    ...(allTabDefs[id] || { label: id, icon: Home })
  }));
  // Filled pill A, percentage geometry: centred on the active tab for
  // every count/position, full or shrunk; hidden when the current page
  // is outside the chosen dock tabs.
  const pill = dockPillGeometry(dockTabs.length, dockTabIds.indexOf(activeTab));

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
      <div className="absolute bottom-[calc(12px+env(safe-area-inset-bottom,0px))] left-1 sm:left-4 right-1 sm:right-4 z-40 max-w-lg mx-auto select-none pointer-events-none">
        <div className="relative w-full flex justify-center">
          {/* Floating Dock container (mostly opaque, no backdrop blur) */}
          <div
            dir="ltr"
            className="bg-white/95 dark:bg-black/85 border border-white/40 dark:border-white/10 rounded-[26px] shadow-[0_14px_36px_-6px_rgba(0,0,0,0.28),0_4px_12px_-2px_rgba(0,0,0,0.16),inset_0_1px_1px_0_rgba(255,255,255,0.4)] dark:shadow-[0_14px_36px_-6px_rgba(0,0,0,0.65),0_4px_12px_-2px_rgba(0,0,0,0.5),inset_0_1px_1px_0_rgba(255,255,255,0.08)] py-1.5 flex items-center pointer-events-auto relative overflow-hidden"
            style={{
              // NO backdrop-filter (lag fix 2026-12-17, Abdo: dock
              // "بيلاج اووي"): a blurred fixed bar over scrolling cards
              // forces Android WebView to re-blur its whole area every
              // scroll frame. The surface was already mostly opaque, so
              // dropping the blur and raising opacity keeps the look.
                            // Smooth shrink (2026-12-17): transform scaleX only —
              // animating width re-laid-out the row and repainted the
              // shadows every frame over scrolling cards (jank/slow).
              // Width stays full; scaleX gives the same visual 70%
              // size, icons counter-scale so only spacing compresses.
              // Drop rides the same transition, so shrink+slide-down /
              // expand+rise are one smooth motion. translateZ(0) keeps
              // the dock on its own compositor layer (glitch fix).
              transform: `translateY(${dockCompact ? DOCK_COMPACT_DROP_PX : 0}px) scaleX(${dockCompact ? DOCK_COMPACT_SCALE : 1}) translateZ(0)`,
              transformOrigin: 'center',
              width: DOCK_FULL_WIDTH,
              transition: prefersReducedMotion
                ? 'none'
                : `transform ${DOCK_MORPH_MS}ms ${DOCK_MORPH_EASING}`,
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
                left: `${pill.leftPercent}%`,
                width: pill.widthCss,
                opacity: pill.visible ? 1 : 0,
                transform: 'translateX(-50%)',
                transition: prefersReducedMotion
                  ? 'none'
                  : 'left 180ms ease-out, opacity 120ms ease-out',
              }}
            />

            {dockTabs.map((tab) => {
              const IconComponent = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={(e) => handleTabClick(tab.id, e.currentTarget)}
                  className="relative z-[2] flex flex-1 min-w-0 items-center justify-center min-h-[44px] rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  style={{ WebkitTapHighlightColor: 'transparent' }}
                  title={tab.label}
                  aria-label={tab.label}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <span
                    className="relative inline-flex"
                    style={{
                      // Counter-scale against the dock's scaleX shrink
                      // so icons/badges keep their exact size and shape;
                      // same duration/easing = one smooth motion.
                      transform: `scaleX(${dockCompact ? DOCK_ICON_COUNTER_SCALE : 1})`,
                      transition: prefersReducedMotion
                        ? 'none'
                        : `transform ${DOCK_MORPH_MS}ms ${DOCK_MORPH_EASING}`,
                    }}
                  >
                    <IconComponent
                      className={`w-5 h-5 transition-colors duration-150 ${
                        isActive
                          ? 'text-primary-fg'
                          : 'text-text-muted hover:text-text-main'
                      }`}
                    />
                    {(tab as any).badge && (
                      <span className={`absolute -top-1.5 -right-2 text-[10px] font-bold px-1 min-w-[16px] h-[16px] rounded-full flex items-center justify-center shadow-xs ${isActive ? 'bg-primary-fg text-primary' : 'bg-primary text-primary-fg'}`}>
                        {(tab as any).badge}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Reorder Bottom Nav Modal */}
      <ReorderBottomNavModal 
        isOpen={isReorderBottomNavOpen} 
        onClose={() => setIsReorderBottomNavOpen(false)} 
      />
    </>
  );
};
