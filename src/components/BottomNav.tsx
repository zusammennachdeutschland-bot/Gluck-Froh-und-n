import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { 
  Home, Calendar, Users, Wallet, BarChart2, Settings, 
  History, Clock, Award, BookOpen, Layers, 
  Gamepad2, Video, ShieldCheck
} from 'lucide-react';
import { calculateDuePaymentCycles } from '../utils/paymentUtils';
import { ReorderBottomNavModal } from './ReorderBottomNavModal';
import { usePendingUpdateAlert } from '../shared/appUpdateAlert';
import { initialDockMorphState, nextDockMorphState, DOCK_COMPACT_WIDTH, DOCK_MORPH_MS } from '../utils/dockMorph';

export const BottomNav: React.FC = () => {
  const { 
    activeTab, 
    setActiveTab, 
    isReorderBottomNavOpen,
    setIsReorderBottomNavOpen,
    bottomNavOrder,
    t,
    language,
    _t,
    students,
    groups,
    lessons,
    payments
  } = useApp();
  
  const [seenDueCount, setSeenDueCount] = useState(0);

  // WhatsApp-style dock morph (2026-12-12): scroll down -> dock shrinks
  // to ~74% width; scroll up / near top -> expands. Icons, badges and the
  // selected pill stay visible in both states.
  const [dockCompact, setDockCompact] = useState(false);
  const dockMorphRef = useRef(initialDockMorphState);
  useEffect(() => {
    const onScroll = (e: Event) => {
      const target = e.target as HTMLElement | Document;
      const el = target instanceof HTMLElement ? target : null;
      if (!el || !(el.hasAttribute('data-app-scroll-container') || el.tagName === 'MAIN')) return;
      const next = nextDockMorphState(dockMorphRef.current, el.scrollTop);
      if (next !== dockMorphRef.current) {
        dockMorphRef.current = next;
        setDockCompact(next.compact);
      }
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
  }, []);

  // Liquid-glass dock pill: ONE shared 40px glass pill that moves
  // between tabs with a very light, very quick shift (2026-12-03: the
  // user rejected the 480 ms travelling pill — no glide, no scale games,
  // no trail; the pill just hops to the new tab in 140 ms). Position is
  // measured from the button rects — direction-independent, so it works
  // in RTL exactly like in LTR.
  const dockRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const tabButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const pillXRef = useRef<number | null>(null);
  const dockMountedRef = useRef(false);

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const pillCenterX = (btn: HTMLButtonElement): number | null => {
    const dock = dockRef.current;
    if (!dock) return null;
    const d = dock.getBoundingClientRect();
    const b = btn.getBoundingClientRect();
    return b.left + b.width / 2 - d.left - 20; // pill is 40px wide
  };

  const placePillInstantly = (x: number) => {
    pillXRef.current = x;
    const pill = pillRef.current;
    if (pill) {
      pill.getAnimations().forEach((a) => a.cancel());
      pill.style.transform = `translateX(${x}px)`;
    }
  };

  // Light, quick reposition (2026-12-03): the pill shifts to the new tab
  // in 140 ms, translateX only, ease-out — no glide, no scale games, no
  // trail, no settling wobble. Feels instant but not jarring.
  const movePillTo = (to: number) => {
    const pill = pillRef.current;
    if (!pill) {
      placePillInstantly(to);
      return;
    }
    if (prefersReducedMotion()) {
      placePillInstantly(to);
      return;
    }
    // Start from the pill's live visual position so a mid-flight re-tap
    // never snaps it back to the previous target.
    const running = pill.getAnimations().find((a) => a.playState === 'running');
    const from = running !== undefined
      ? new DOMMatrixReadOnly(getComputedStyle(pill).transform).e
      : pillXRef.current;
    if (from === null || from === to) {
      placePillInstantly(to);
      return;
    }
    pillXRef.current = to;
    pill.getAnimations().forEach((a) => a.cancel());
    // Final resting spot, already in place once the WAAPI fill ends.
    pill.style.transform = `translateX(${to}px)`;
    pill.animate(
      [
        { transform: `translateX(${from}px)` },
        { transform: `translateX(${to}px)` },
      ],
      { duration: 140, easing: 'ease-out', fill: 'forwards' }
    );
  };

  // First render: the pill starts exactly on the active tab — no glide
  // from tab 0 on load.
  useLayoutEffect(() => {
    const btn = tabButtonRefs.current.get(activeTab);
    if (btn) {
      const x = pillCenterX(btn);
      if (x !== null) placePillInstantly(x);
    }
    dockMountedRef.current = true;
    // Mount only — later activeTab changes move the pill via the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tab changes (dock tap or programmatic navigation) shift the pill.
  // The <1px guard keeps re-renders during a shift from cancelling it.
  useEffect(() => {
    if (!dockMountedRef.current) return;
    const btn = tabButtonRefs.current.get(activeTab);
    if (!btn) return;
    const x = pillCenterX(btn);
    if (x === null) return;
    if (pillXRef.current !== null && Math.abs(x - pillXRef.current) < 1) return;
    movePillTo(x);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, bottomNavOrder]);

  // Layout shifts (rotation, window resize) re-seat the pill instantly —
  // never mid-shift from a stale position.
  useEffect(() => {
    const onResize = () => {
      const btn = tabButtonRefs.current.get(activeTab);
      if (!btn) return;
      const x = pillCenterX(btn);
      if (x !== null) placePillInstantly(x);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // While the dock morphs, the selected pill re-seats every frame so it
  // stays centred on the active tab as the icons compress/expand.
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const follow = () => {
      const btn = tabButtonRefs.current.get(activeTab);
      if (btn) {
        const x = pillCenterX(btn);
        if (x !== null) placePillInstantly(x);
      }
      if (performance.now() - start < DOCK_MORPH_MS + 60) raf = requestAnimationFrame(follow);
    };
    raf = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dockCompact]);

  // App-update alert (2026-12-01): a pending newer build puts a badge on
  // the Settings tab so he sees it without opening About & Version.
  const pendingUpdate = usePendingUpdateAlert();

  const dueCycles = calculateDuePaymentCycles(students, groups, lessons, payments);
  const dueCount = dueCycles.length;

  useEffect(() => {
    if (activeTab === 'payments' || activeTab === 'finance') {
      setSeenDueCount(dueCount);
    }
  }, [activeTab, dueCount]);

  const unreadDueCount = (activeTab === 'payments' || activeTab === 'finance') ? 0 : Math.max(0, dueCount - seenDueCount);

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
    settings: { 
      label: t('nav_settings') || (language === 'ar' ? 'الإعدادات' : language === 'de' ? 'Einstellungen' : 'Settings'), 
      icon: Settings,
      badge: pendingUpdate ? 1 : null
    }
  };

  // Derive left (first 4) and right (next 4) items from dynamic bottomNavOrder
  // — 8 icon-only tabs in one continuous row (no center FAB).
  const leftTabIds = (bottomNavOrder || []).slice(0, 4);
  const rightTabIds = (bottomNavOrder || []).slice(4, 8);

  const leftTabs = leftTabIds.map(id => ({
    id,
    ...(allTabDefs[id] || { label: id, icon: Home })
  }));

  const rightTabs = rightTabIds.map(id => ({
    id,
    ...(allTabDefs[id] || { label: id, icon: Home })
  }));

  const handleTabClick = (tabId: string, btn: HTMLButtonElement) => {
    if (tabId === activeTab) return;
    // Tapped icon gives a quick subtle pulse (2026-12-03: the old 420 ms
    // spring pop went with the rejected travelling pill).
    if (!prefersReducedMotion()) {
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
      <div className="absolute bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] left-1 sm:left-4 right-1 sm:right-4 z-40 max-w-lg mx-auto select-none pointer-events-none">
        <div className="relative w-full flex justify-center">
          {/* Floating Dock near-transparent pure glass container */}
          <div
            ref={dockRef}
            className="bg-white/[0.06] dark:bg-black/[0.12] backdrop-blur-[6px] backdrop-saturate-125 border border-white/30 dark:border-white/10 rounded-[26px] shadow-[0_14px_36px_-6px_rgba(0,0,0,0.28),0_4px_12px_-2px_rgba(0,0,0,0.16),inset_0_1px_1px_0_rgba(255,255,255,0.4)] dark:shadow-[0_14px_36px_-6px_rgba(0,0,0,0.65),0_4px_12px_-2px_rgba(0,0,0,0.5),inset_0_1px_1px_0_rgba(255,255,255,0.08)] px-0.5 sm:px-2 py-1.5 sm:py-2 flex items-center justify-center gap-0 sm:gap-0.5 pointer-events-auto relative overflow-hidden"
            style={{
              WebkitBackdropFilter: 'blur(6px) saturate(125%)',
              width: dockCompact ? DOCK_COMPACT_WIDTH : '100%',
              transition: prefersReducedMotion()
                ? 'none'
                : `width ${DOCK_MORPH_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
            }}
          >
            {/* Liquid-glass pill: ONE shared pill that shifts between tabs */}
            <div
              ref={pillRef}
              aria-hidden="true"
              className="liquid-glass-pill pointer-events-none absolute left-0 top-1/2 -mt-5 h-10 w-10 rounded-full z-[1]"
            />

            {/* LEFT TABS */}
            <div className="relative z-[2] flex flex-1 min-w-0 items-center gap-0 sm:gap-0.5">
              {leftTabs.map((tab) => {
                const IconComponent = tab.icon;
                const isActive = activeTab === tab.id;

                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      if (el) tabButtonRefs.current.set(tab.id, el);
                      else tabButtonRefs.current.delete(tab.id);
                    }}
                    onClick={(e) => handleTabClick(tab.id, e.currentTarget)}
                    className="relative flex flex-1 min-w-0 items-center justify-center min-h-[44px] py-1.5 sm:py-2 px-0 sm:px-1.5 rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    style={{ WebkitTapHighlightColor: 'transparent' }}
                    title={tab.label}
                    aria-label={tab.label}
                    aria-current={isActive ? 'page' : undefined}
                  >

                    <div className="flex items-center gap-1.5">
                      <div className="relative">
                        <IconComponent
                          className={`w-4.5 h-4.5 sm:w-5 sm:h-5 transition-colors duration-150 ${
                            isActive
                              ? 'text-primary'
                              : 'text-text-muted hover:text-text-main'
                          }`}
                        />
                        {(tab as any).badge && (
                          <span className="absolute -top-1 -right-1 bg-primary text-white text-[10px] font-bold px-1 min-w-[16px] h-[16px] rounded-full flex items-center justify-center shadow-xs">
                            {(tab as any).badge}
                          </span>
                        )}
                      </div>
                      
                    </div>
                  </button>
                );
              })}
            </div>

            {/* RIGHT TABS */}
            <div className="relative z-[2] flex flex-1 min-w-0 items-center gap-0 sm:gap-0.5">
              {rightTabs.map((tab) => {
                const IconComponent = tab.icon;
                const isActive = activeTab === tab.id;

                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      if (el) tabButtonRefs.current.set(tab.id, el);
                      else tabButtonRefs.current.delete(tab.id);
                    }}
                    onClick={(e) => handleTabClick(tab.id, e.currentTarget)}
                    className="relative flex flex-1 min-w-0 items-center justify-center min-h-[44px] py-1.5 sm:py-2 px-0 sm:px-1.5 rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    style={{ WebkitTapHighlightColor: 'transparent' }}
                    title={tab.label}
                    aria-label={tab.label}
                    aria-current={isActive ? 'page' : undefined}
                  >

                    <div className="flex items-center gap-1.5">
                      <div className="relative">
                        <IconComponent
                          className={`w-4.5 h-4.5 sm:w-5 sm:h-5 transition-colors duration-150 ${
                            isActive
                              ? 'text-primary'
                              : 'text-text-muted hover:text-text-main'
                          }`}
                        />
                        {(tab as any).badge && (
                          <span className="absolute -top-1 -right-1 bg-primary text-white text-[10px] font-bold px-1 min-w-[16px] h-[16px] rounded-full flex items-center justify-center shadow-xs">
                            {(tab as any).badge}
                          </span>
                        )}
                      </div>
                      
                    </div>
                  </button>
                );
              })}
            </div>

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
