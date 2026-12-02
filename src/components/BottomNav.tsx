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

  // Liquid-glass dock pill (2026-12-02, approved preview): ONE shared 40px
  // glass pill glides between tabs instead of one fading pill per tab
  // (the old per-tab pills only faded in/out, so the bar looked static).
  // Position is measured from the button rects — direction-independent,
  // so it works in RTL exactly like in LTR.
  const dockRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<HTMLDivElement>(null);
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
    const trail = trailRef.current;
    if (trail) trail.style.transform = `translateX(${x}px)`;
  };

  const glidePillTo = (to: number) => {
    const from = pillXRef.current;
    const pill = pillRef.current;
    if (!pill || from === null || from === to) {
      placePillInstantly(to);
      return;
    }
    if (prefersReducedMotion()) {
      placePillInstantly(to);
      return;
    }
    const dir = Math.sign(to - from);
    const dist = Math.abs(to - from);
    const stretch = Math.min(1.45, 1 + dist / 320); // farther = more liquid stretch
    const over = Math.min(10, 4 + dist / 40); // overshoot past the target
    pillXRef.current = to;
    // Trail lags behind on its slower CSS transition -> liquid smear.
    const trail = trailRef.current;
    if (trail) trail.style.transform = `translateX(${to}px)`;
    pill.getAnimations().forEach((a) => a.cancel());
    // Final resting spot, already in place once the WAAPI fill ends.
    pill.style.transform = `translateX(${to}px)`;
    pill.animate(
      [
        { transform: `translateX(${from}px) scale(1, 1)`, easing: 'cubic-bezier(.22,1,.36,1)' },
        { transform: `translateX(${from + (to - from) * 0.45}px) scale(${stretch}, 1)`, offset: 0.38, easing: 'cubic-bezier(.22,1,.36,1)' },
        { transform: `translateX(${to + dir * over}px) scale(0.94, 1.06)`, offset: 0.68, easing: 'cubic-bezier(.22,1,.36,1)' },
        { transform: `translateX(${to - dir * over * 0.35}px) scale(1.03, 0.97)`, offset: 0.85, easing: 'cubic-bezier(.22,1,.36,1)' },
        { transform: `translateX(${to}px) scale(1, 1)`, offset: 1 },
      ],
      { duration: 480, fill: 'forwards' }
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
    // Mount only — later activeTab changes glide via the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tab changes (dock tap or programmatic navigation) glide the pill.
  // The <1px guard keeps re-renders during a glide from cancelling it.
  useEffect(() => {
    if (!dockMountedRef.current) return;
    const btn = tabButtonRefs.current.get(activeTab);
    if (!btn) return;
    const x = pillCenterX(btn);
    if (x === null) return;
    if (pillXRef.current !== null && Math.abs(x - pillXRef.current) < 1) return;
    glidePillTo(x);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, bottomNavOrder]);

  // Layout shifts (rotation, window resize) re-seat the pill instantly —
  // never mid-glide from a stale position.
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
    // Tapped icon pops as the pill arrives (spring, like the preview).
    if (!prefersReducedMotion()) {
      const svg = btn.querySelector('svg');
      svg?.animate(
        [
          { transform: 'scale(1)' },
          { transform: 'scale(1.32)', offset: 0.45 },
          { transform: 'scale(0.94)', offset: 0.7 },
          { transform: 'scale(1)' },
        ],
        { duration: 420, easing: 'cubic-bezier(.34,1.56,.64,1)' }
      );
    }
    setActiveTab(tabId as any);
  };

  return (
    <>
      <div className="absolute bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] left-2 sm:left-4 right-2 sm:right-4 z-40 max-w-lg mx-auto select-none pointer-events-none">
        <div className="relative w-full flex justify-center">
          {/* Floating Dock near-transparent pure glass container */}
          <div
            ref={dockRef}
            className="w-full bg-white/[0.06] dark:bg-black/[0.12] backdrop-blur-[6px] backdrop-saturate-125 border border-white/30 dark:border-white/10 rounded-[26px] shadow-[0_8px_30px_0_rgba(0,0,0,0.04),inset_0_1px_1px_0_rgba(255,255,255,0.4)] dark:shadow-[0_8px_30px_0_rgba(0,0,0,0.25),inset_0_1px_1px_0_rgba(255,255,255,0.08)] px-1 sm:px-2 py-1.5 sm:py-2 flex items-center justify-center gap-0 sm:gap-0.5 pointer-events-auto relative overflow-hidden transition-colors duration-200"
            style={{ WebkitBackdropFilter: 'blur(6px) saturate(125%)' }}
          >
            {/* Liquid-glass trail: blurred accent smear lagging behind the pill */}
            <div
              ref={trailRef}
              aria-hidden="true"
              className="liquid-glass-trail pointer-events-none absolute left-0 top-1/2 -mt-5 h-10 w-10 rounded-full z-[1]"
            />
            {/* Liquid-glass pill: ONE shared pill that glides between tabs */}
            <div
              ref={pillRef}
              aria-hidden="true"
              className="liquid-glass-pill pointer-events-none absolute left-0 top-1/2 -mt-5 h-10 w-10 rounded-full z-[1]"
            />

            {/* LEFT TABS */}
            <div className="relative z-[2] flex items-center gap-0 sm:gap-0.5">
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
                    className="relative flex items-center justify-center min-h-[44px] min-w-[44px] py-1.5 sm:py-2 px-1 sm:px-1.5 rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0"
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
            <div className="relative z-[2] flex items-center gap-0 sm:gap-0.5">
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
                    className="relative flex items-center justify-center min-h-[44px] min-w-[44px] py-1.5 sm:py-2 px-1 sm:px-1.5 rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0"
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
