import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { 
  Home, Calendar, Users, Wallet, BarChart2, Settings, 
  History, Clock, Award, BookOpen, Layers, 
  Gamepad2, Video, ShieldCheck, ChevronUp, ChevronDown, Plus, SlidersHorizontal, UserPlus, CalendarPlus
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  DOCK_LONG_PRESS_MS,
  DOCK_LONG_PRESS_MOVE_TOLERANCE_PX,
  dockShortcutTabs,
} from '../utils/dockGestures';
import { calculateDuePaymentCycles } from '../utils/paymentUtils';
import { ReorderBottomNavModal } from './ReorderBottomNavModal';
import { usePendingUpdateAlert } from '../shared/appUpdateAlert';
import { initialDockMorphState, nextDockMorphState, resetDockMorphState, DOCK_FULL_WIDTH, DOCK_COMPACT_WIDTH, DOCK_MORPH_MS, DOCK_COMPACT_DROP_PX } from '../utils/dockMorph';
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
    payments,
    setIsAddStudentModalOpen,
    setIsAddLessonModalOpen,
    setIsAddGroupModalOpen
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
  // Dock upgrades (Abdo, 2026-12-16): long-press a tab for shortcuts,
  // chevron expands the dock into the full menu. No search tab.
  const [dockExpanded, setDockExpanded] = useState(false);
  const [shortcutTab, setShortcutTab] = useState<string | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickUntilRef = useRef(0);
  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };
  const startLongPress = (tabId: string, e: React.PointerEvent) => {
    cancelLongPress();
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      suppressClickUntilRef.current = Date.now() + 400;
      setDockExpanded(false);
      setDockCompact(false);
      setShortcutTab(tabId);
      try { navigator.vibrate?.(15); } catch { /* haptics optional */ }
    }, DOCK_LONG_PRESS_MS);
  };
  const moveLongPress = (e: React.PointerEvent) => {
    const start = longPressStartRef.current;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > DOCK_LONG_PRESS_MOVE_TOLERANCE_PX) {
      cancelLongPress();
    }
  };
  useEffect(() => cancelLongPress, []);
  // Page switch closes any open dock panel.
  useEffect(() => { setDockExpanded(false); setShortcutTab(null); }, [activeTab]);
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
        dockMorphRef.current = { ...resetDockMorphState(), anchorY: Math.max(0, y) };
        setDockCompact(false);
        return;
      }
      const next = nextDockMorphState(dockMorphRef.current, y);
      if (next !== dockMorphRef.current) {
        dockMorphRef.current = next;
        setDockCompact(next.compact);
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
    dockMorphRef.current = resetDockMorphState();
    ignoreScrollUntilRef.current = Date.now() + 450;
    setDockCompact(false);
  }, [activeTab]);

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // App-update alert (2026-12-01): a pending newer build puts a badge on
  // the Settings tab so he sees it without opening About & Version.
  const pendingUpdate = usePendingUpdateAlert();

  const dueCycles = calculateDuePaymentCycles(students, groups, lessons, payments);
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

  // Animated icons (2026-12-16): each tab's icon moves its own way on
  // tap — gear spins, calendar flips, gamepad wiggles, home bounces.
  const ICON_KEYFRAMES: Record<string, Keyframe[]> = {
    home: [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-4px) scale(1.12)', offset: 0.45 }, { transform: 'translateY(0) scale(1)' }],
    schedule: [{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(70deg) scale(1.1)', offset: 0.5 }, { transform: 'rotateX(0deg)' }],
    students: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-10deg) scale(1.12)', offset: 0.35 }, { transform: 'rotate(8deg)', offset: 0.7 }, { transform: 'rotate(0deg)' }],
    payments: [{ transform: 'translateX(0)' }, { transform: 'translateX(-3px) rotate(-6deg)', offset: 0.3 }, { transform: 'translateX(3px) rotate(6deg)', offset: 0.65 }, { transform: 'translateX(0)' }],
    settings: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(120deg) scale(1.1)' }],
    lernstudio: [{ transform: 'rotate(0deg) scale(1)' }, { transform: 'rotate(-14deg) scale(1.18)', offset: 0.4 }, { transform: 'rotate(10deg)', offset: 0.75 }, { transform: 'rotate(0deg) scale(1)' }],
    grainRecordings: [{ transform: 'scale(1)' }, { transform: 'scale(1.22)', offset: 0.4 }, { transform: 'scale(0.94)', offset: 0.7 }, { transform: 'scale(1)' }],
    reports: [{ transform: 'translateY(0)' }, { transform: 'translateY(3px) scaleY(0.85)', offset: 0.4 }, { transform: 'translateY(-2px) scaleY(1.08)', offset: 0.75 }, { transform: 'translateY(0)' }],
  };
  const animateIcon = (tabId: string, btn: HTMLElement) => {
    if (prefersReducedMotion()) return;
    const svg = btn.querySelector('svg');
    svg?.animate(
      ICON_KEYFRAMES[tabId] || [
        { transform: 'scale(1)' },
        { transform: 'scale(1.18)', offset: 0.5 },
        { transform: 'scale(1)' },
      ],
      { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
  };

  const handleTabClick = (tabId: string, btn: HTMLButtonElement) => {
    if (Date.now() < suppressClickUntilRef.current) return;
    animateIcon(tabId, btn);
    setShortcutTab(null);
    setDockExpanded(false);
    if (tabId === activeTab) return;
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
          {/* Expand handle: dock grows into the full menu (2026-12-16) */}
          <button
            type="button"
            aria-label={_t('كل الأقسام', 'All sections', 'Alle Bereiche')}
            aria-expanded={dockExpanded}
            onClick={() => { setShortcutTab(null); setDockCompact(false); setDockExpanded(v => !v); }}
            className="absolute -top-5 left-1/2 -translate-x-1/2 z-[3] w-11 h-5 min-h-[20px] rounded-full bg-white/85 dark:bg-black/70 backdrop-blur-md border border-white/40 dark:border-white/10 shadow flex items-center justify-center text-text-muted pointer-events-auto cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            style={{ WebkitTapHighlightColor: 'transparent' }}
          >
            {dockExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>

          {(dockExpanded || shortcutTab) && (
            <button
              type="button"
              aria-label={_t('إغلاق', 'Close', 'Schließen')}
              onClick={() => { setDockExpanded(false); setShortcutTab(null); }}
              className="fixed inset-x-0 top-0 bottom-24 z-[2] cursor-default pointer-events-auto"
              style={{ WebkitTapHighlightColor: 'transparent' }}
            />
          )}
          <AnimatePresence>
            {(dockExpanded || shortcutTab) && (
              <motion.div
                key={dockExpanded ? 'dock-expanded' : `dock-shortcuts-${shortcutTab}`}
                initial={{ opacity: 0, y: 14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.97 }}
                transition={prefersReducedMotion() ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 30 }}
                className="absolute bottom-full mb-7 left-[4%] z-[4] w-[92%] pointer-events-auto"
                style={{ transformOrigin: 'bottom center' }}
              >
                <div className="bg-white/90 dark:bg-black/80 backdrop-blur-md backdrop-saturate-125 border border-white/40 dark:border-white/10 rounded-[26px] shadow-[0_18px_44px_-8px_rgba(0,0,0,0.35)] p-2.5">
                  {dockExpanded ? (
                    <div className="grid grid-cols-4 gap-1" role="menu" aria-label={_t('كل الأقسام', 'All sections', 'Alle Bereiche')}>
                      {(bottomNavOrder || Object.keys(allTabDefs)).map((id) => {
                        const def = allTabDefs[id];
                        if (!def) return null;
                        const Icon = def.icon;
                        const isActive = activeTab === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            role="menuitem"
                            aria-label={def.label}
                            title={def.label}
                            aria-current={isActive ? 'page' : undefined}
                            onClick={(e) => handleTabClick(id, e.currentTarget)}
                            className={`min-h-[44px] rounded-2xl flex items-center justify-center px-1 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${isActive ? 'bg-primary text-primary-fg' : 'text-text-main hover:bg-surface-hover'}`}
                            style={{ WebkitTapHighlightColor: 'transparent' }}
                          >
                            <span className="relative">
                              <Icon className="w-6 h-6" />
                              {def.badge ? (
                                <span className={`absolute -top-1.5 -right-2 text-[10px] font-bold px-1 min-w-[16px] h-[16px] rounded-full flex items-center justify-center ${isActive ? 'bg-primary-fg text-primary' : 'bg-primary text-primary-fg'}`}>{def.badge}</span>
                              ) : null}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : shortcutTab ? (
                    <div className="flex flex-wrap items-center justify-center gap-1.5" role="menu" aria-label={allTabDefs[shortcutTab]?.label}>
                      {shortcutTab === 'students' && (
                        <>
                          <button type="button" role="menuitem" aria-label={_t('طالب جديد', 'New student', 'Neuer Schüler')} title={_t('طالب جديد', 'New student', 'Neuer Schüler')} onClick={() => { setShortcutTab(null); setIsAddStudentModalOpen(true); }} className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-primary text-primary-fg flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"><UserPlus className="w-5 h-5" /></button>
                          <button type="button" role="menuitem" aria-label={_t('مجموعة جديدة', 'New group', 'Neue Gruppe')} title={_t('مجموعة جديدة', 'New group', 'Neue Gruppe')} onClick={() => { setShortcutTab(null); setIsAddGroupModalOpen(true); }} className="relative w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-primary/10 text-primary flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"><Users className="w-5 h-5" /><Plus className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5" /></button>
                        </>
                      )}
                      {(shortcutTab === 'schedule' || shortcutTab === 'home') && (
                        <button type="button" role="menuitem" aria-label={_t('حصة جديدة', 'New lesson', 'Neue Lektion')} title={_t('حصة جديدة', 'New lesson', 'Neue Lektion')} onClick={() => { setShortcutTab(null); setIsAddLessonModalOpen(true); }} className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-primary text-primary-fg flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"><CalendarPlus className="w-5 h-5" /></button>
                      )}
                      {shortcutTab === 'settings' && (
                        <button type="button" role="menuitem" aria-label={_t('ترتيب الشريط', 'Reorder dock', 'Leiste anpassen')} title={_t('ترتيب الشريط', 'Reorder dock', 'Leiste anpassen')} onClick={() => { setShortcutTab(null); setIsReorderBottomNavOpen(true); }} className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-primary text-primary-fg flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"><SlidersHorizontal className="w-5 h-5" /></button>
                      )}
                      {dockShortcutTabs(shortcutTab).map((id) => {
                        const def = allTabDefs[id];
                        if (!def) return null;
                        const Icon = def.icon;
                        return (
                          <button
                            key={id}
                            type="button"
                            role="menuitem"
                            aria-label={def.label}
                            title={def.label}
                            onClick={(e) => handleTabClick(id, e.currentTarget)}
                            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-surface-hover text-text-main flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            style={{ WebkitTapHighlightColor: 'transparent' }}
                          >
                            <Icon className="w-5 h-5 text-primary" />
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          {/* Floating Dock near-transparent pure glass container */}
          <div
            dir="ltr"
            className="bg-white/85 dark:bg-black/70 backdrop-blur-md backdrop-saturate-125 border border-white/40 dark:border-white/10 rounded-[26px] shadow-[0_14px_36px_-6px_rgba(0,0,0,0.28),0_4px_12px_-2px_rgba(0,0,0,0.16),inset_0_1px_1px_0_rgba(255,255,255,0.4)] dark:shadow-[0_14px_36px_-6px_rgba(0,0,0,0.65),0_4px_12px_-2px_rgba(0,0,0,0.5),inset_0_1px_1px_0_rgba(255,255,255,0.08)] py-1.5 flex items-center pointer-events-auto relative overflow-hidden"
            style={{
              WebkitBackdropFilter: 'blur(12px) saturate(125%)',
              // Drop rides the same transition as the width morph, so
              // shrink+slide-down / expand+rise are one smooth motion.
              // translateZ(0) keeps the dock on its own layer (glitch fix).
              transform: `translateY(${dockCompact ? DOCK_COMPACT_DROP_PX : 0}px) translateZ(0)`,
              width: dockCompact ? DOCK_COMPACT_WIDTH : DOCK_FULL_WIDTH,
              transition: prefersReducedMotion()
                ? 'none'
                : `width ${DOCK_MORPH_MS}ms cubic-bezier(0.22, 1, 0.36, 1), transform ${DOCK_MORPH_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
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
                transition: prefersReducedMotion()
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
                  onPointerDown={(e) => startLongPress(tab.id, e)}
                  onPointerMove={moveLongPress}
                  onPointerUp={cancelLongPress}
                  onPointerLeave={cancelLongPress}
                  onPointerCancel={cancelLongPress}
                  onContextMenu={(e) => e.preventDefault()}
                  className="relative z-[2] flex flex-1 min-w-0 items-center justify-center min-h-[44px] rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  style={{ WebkitTapHighlightColor: 'transparent' }}
                  title={tab.label}
                  aria-label={tab.label}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <span className="relative">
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
