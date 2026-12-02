import React, { useState, useEffect } from 'react';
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

  const handleTabClick = (tabId: string) => {
    setActiveTab(tabId as any);
  };

  return (
    <>
      <div className="absolute bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] left-2 sm:left-4 right-2 sm:right-4 z-40 max-w-lg mx-auto select-none pointer-events-none">
        <div className="relative w-full flex justify-center">
          {/* Floating Dock near-transparent pure glass container */}
          <div 
            className="w-full bg-white/[0.06] dark:bg-black/[0.12] backdrop-blur-[6px] backdrop-saturate-125 border border-white/30 dark:border-white/10 rounded-[26px] shadow-[0_8px_30px_0_rgba(0,0,0,0.04),inset_0_1px_1px_0_rgba(255,255,255,0.4)] dark:shadow-[0_8px_30px_0_rgba(0,0,0,0.25),inset_0_1px_1px_0_rgba(255,255,255,0.08)] px-1 sm:px-2 py-1.5 sm:py-2 flex items-center justify-center gap-0 sm:gap-0.5 pointer-events-auto relative overflow-hidden transition-colors duration-200"
            style={{ WebkitBackdropFilter: 'blur(6px) saturate(125%)' }}
          >
            
            {/* LEFT TABS */}
            <div className="flex items-center gap-0 sm:gap-0.5">
              {leftTabs.map((tab) => {
                const IconComponent = tab.icon;
                const isActive = activeTab === tab.id;

                return (
                  <button
                    key={tab.id}
                    onClick={() => handleTabClick(tab.id)}
                    className="relative flex items-center justify-center min-h-[44px] min-w-[44px] py-1.5 sm:py-2 px-1 sm:px-1.5 rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0"
                    style={{ WebkitTapHighlightColor: 'transparent' }}
                    title={tab.label}
                    aria-label={tab.label}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    {/* Active background Pill with subtle glass tint */}
                    <div
                      className={`absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 bg-primary/10 dark:bg-primary/20 border border-primary/20 dark:border-primary/30 shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.3)] rounded-full -z-10 transition-all duration-150 ease-out ${
                        isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
                      }`}
                    />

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
            <div className="flex items-center gap-0 sm:gap-0.5">
              {rightTabs.map((tab) => {
                const IconComponent = tab.icon;
                const isActive = activeTab === tab.id;

                return (
                  <button
                    key={tab.id}
                    onClick={() => handleTabClick(tab.id)}
                    className="relative flex items-center justify-center min-h-[44px] min-w-[44px] py-1.5 sm:py-2 px-1 sm:px-1.5 rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0"
                    style={{ WebkitTapHighlightColor: 'transparent' }}
                    title={tab.label}
                    aria-label={tab.label}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <div
                      className={`absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 bg-primary/10 dark:bg-primary/20 border border-primary/20 dark:border-primary/30 shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.3)] rounded-full -z-10 transition-all duration-150 ease-out ${
                        isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
                      }`}
                    />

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
