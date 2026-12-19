import React from 'react';
import { useApp } from '../context/AppContext';
import { 
  Home, Calendar, Users, Wallet, BarChart2, Settings, 
  History, Award, Clock, BookOpen, Layers, Gamepad2, Video,
  SlidersHorizontal, ArrowUp, ArrowDown, RotateCcw, X, Check, ArrowUpToLine, ArrowDownToLine, ShieldCheck, MoonStar
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { BOTTOM_NAV_TAB_COUNT_OPTIONS } from '../utils/bottomNavTabs';
import { overlayInHiddenBranch } from '../shared/backNavigation';
import { useDialogFocus } from '../shared/useDialogFocus';

interface ReorderBottomNavModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ReorderBottomNavModal: React.FC<ReorderBottomNavModalProps> = ({ isOpen, onClose }) => {
  const { 
    bottomNavOrder, 
    setBottomNavOrder,
    bottomNavTabCount,
    setBottomNavTabCount,
    resetBottomNavOrder, 
    language, 
    _t, 
    t 
  } = useApp();

  const isRtl = language === 'ar' || (typeof document !== 'undefined' && document.documentElement.dir === 'rtl');

  const navItemDefs: Record<string, { label: string; icon: any; colorClass: string }> = {
    home: { 
      label: t('nav_home') || (language === 'ar' ? 'الرئيسية' : language === 'de' ? 'Startseite' : 'Home'), 
      icon: Home,
      colorClass: 'text-blue-500 bg-blue-500/10'
    },
    schedule: { 
      label: t('nav_schedule') || (language === 'ar' ? 'الجدول والمواعيد' : language === 'de' ? 'Termine & Kalender' : 'Schedule'), 
      icon: Calendar,
      colorClass: 'text-indigo-500 bg-indigo-500/10'
    },
    students: { 
      label: t('nav_students') || (language === 'ar' ? 'الطلاب والمجموعات' : language === 'de' ? 'Schüler & Gruppen' : 'Students'), 
      icon: Users,
      colorClass: 'text-emerald-500 bg-emerald-500/10'
    },
    parentPortal: {
      label: language === 'ar' ? 'بوابة أولياء الأمور' : language === 'de' ? 'Elternportal' : 'Parent Portal',
      icon: ShieldCheck,
      colorClass: 'text-teal-500 bg-teal-500/10'
    },
    payments: { 
      label: t('nav_payments') || (language === 'ar' ? 'المدفوعات والمالية' : language === 'de' ? 'Zahlungen & Finanzen' : 'Payments'), 
      icon: Wallet,
      colorClass: 'text-amber-500 bg-amber-500/10'
    },
    lernstudio: { 
      label: language === 'ar' ? 'استوديو التعلم (Lernstudio)' : language === 'de' ? 'Lernstudio' : 'Lernstudio', 
      icon: Gamepad2,
      colorClass: 'text-fuchsia-500 bg-fuchsia-500/10'
    },
    grainRecordings: {
      label: language === 'ar' ? 'تسجيلات الحصص (Grain Recordings)' : language === 'de' ? 'Grain-Aufzeichnungen' : 'Grain Recordings',
      icon: Video,
      colorClass: 'text-indigo-500 bg-indigo-500/10'
    },
    hod: { 
      label: language === 'ar' ? 'إدارة القسم (HOD)' : language === 'de' ? 'Fachleiter Hub' : 'HOD Hub', 
      icon: Layers,
      colorClass: 'text-cyan-500 bg-cyan-500/10'
    },
    history: { 
      label: t('nav_history') || (language === 'ar' ? 'سجل الحصص' : language === 'de' ? 'Sitzungshistorie' : 'Session History'), 
      icon: History,
      colorClass: 'text-purple-500 bg-purple-500/10'
    },
    reports: { 
      label: t('nav_reports') || (language === 'ar' ? 'التقارير والإحصائيات' : language === 'de' ? 'Berichte & Statistiken' : 'Reports & Stats'), 
      icon: BarChart2,
      colorClass: 'text-teal-500 bg-teal-500/10'
    },
    certificates: { 
      label: t('nav_certificates') || (language === 'ar' ? 'مركز الشهادات' : language === 'de' ? 'Zertifikate-Zentrum' : 'Certificates'), 
      icon: Award,
      colorClass: 'text-rose-500 bg-rose-500/10'
    },
    freeTime: { 
      label: t('nav_free_time') || (language === 'ar' ? 'أوقات الفراغ' : language === 'de' ? 'Freie Zeiten' : 'Free Time'), 
      icon: Clock,
      colorClass: 'text-orange-500 bg-orange-500/10'
    },
    schoolSchedule: { 
      label: language === 'ar' ? 'جدول المدرسة' : language === 'de' ? 'Stundenplan' : 'School Schedule', 
      icon: BookOpen,
      colorClass: 'text-sky-500 bg-sky-500/10'
    },
    worship: {
      label: language === 'ar' ? 'العبادة' : language === 'de' ? 'Gebet' : 'Worship',
      icon: MoonStar,
      colorClass: 'text-emerald-600 bg-emerald-600/10'
    },
    settings: { 
      label: t('nav_settings') || (language === 'ar' ? 'الإعدادات' : language === 'de' ? 'Einstellungen' : 'Settings'), 
      icon: Settings,
      colorClass: 'text-slate-500 bg-slate-500/10'
    }
  };

  const moveItem = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= bottomNavOrder.length) return;
    const updated = [...bottomNavOrder];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;
    setBottomNavOrder(updated);
  };

  const moveToBar = (index: number) => {
    if (index < bottomNavTabCount) return;
    // Move to the last position in the bottom bar
    const updated = [...bottomNavOrder];
    const [item] = updated.splice(index, 1);
    updated.splice(bottomNavTabCount - 1, 0, item);
    setBottomNavOrder(updated);
  };

  const removeFromBar = (index: number) => {
    if (index >= bottomNavTabCount) return;
    const updated = [...bottomNavOrder];
    const [item] = updated.splice(index, 1);
    updated.push(item);
    setBottomNavOrder(updated);
  };

  // Army30 #9: Escape closes (hidden-branch guarded like the drawer);
  // the sheet stays mounted through AnimatePresence so the exit slide
  // actually plays instead of vanishing.
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  useDialogFocus(rootRef, isOpen, true); // Fix165-L focus/trap/isolate/restore
  React.useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (rootRef.current && overlayInHiddenBranch(rootRef.current)) return;
      onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
      <div
        ref={rootRef}
        role="dialog"
        aria-modal="true"
        aria-label={_t('ترتيب صفحات القائمة السفلية', 'Reorder Bottom Navigation', 'Untere Leiste anpassen')}
        data-dismissable
        className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-sm"
        dir={isRtl ? 'rtl' : 'ltr'}
      >
        {/* Invisible Click-away Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-transparent cursor-pointer"
          onClick={onClose}
        />

        {/* Modal Window Container */}
        <motion.div
          initial={{ y: '100%', opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '100%', opacity: 0 }}
          transition={{ type: 'spring', damping: 28, stiffness: 300 }}
          className="relative z-10 w-full max-w-lg bg-surface border-t sm:border border-surface-border rounded-t-[28px] sm:rounded-3xl shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col"
        >
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-surface-border flex items-center justify-between shrink-0 bg-surface">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shadow-xs">
                <SlidersHorizontal className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-base sm:text-lg text-text-main leading-snug">
                  {_t('ترتيب صفحات القائمة السفلية', 'Reorder Bottom Navigation', 'Untere Leiste anpassen')}
                </h3>
                <p className="text-[11px] sm:text-xs text-text-muted">
                  {_t(
                    `أول ${bottomNavTabCount} صفحات تظهر مباشرة بالشريط السفلي المحمول`,
                    `Top ${bottomNavTabCount} pages appear directly on the mobile bottom bar`,
                    `Die ersten ${bottomNavTabCount} Seiten erscheinen in der unteren Leiste`
                  )}
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2 rounded-xl text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
              aria-label={_t('إغلاق', 'Close', 'Schließen')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Mini Guide / Visual Bar Representation */}
          <div className="px-4 py-2.5 bg-primary/5 dark:bg-primary/10 border-b border-primary/10 flex items-center justify-between text-[11px] font-semibold text-primary">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              {_t(`الصفحات 1 إلى ${bottomNavTabCount} في الشريط`, `Pages 1-${bottomNavTabCount} are active in bar`, `Seiten 1 bis ${bottomNavTabCount} aktiv in Leiste`)}
            </span>
          </div>

          {/* Optional dock tab count (2026-12-12) */}
          <div className="px-4 py-3 border-b border-surface-border flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="text-xs font-black text-text-main">
              {_t('عدد الصفحات في الشريط', 'Pages in the bar', 'Seiten in der Leiste')}
            </span>
            <div className="flex items-center gap-1" role="radiogroup" aria-label={_t('عدد الصفحات في الشريط', 'Pages in the bar', 'Seiten in der Leiste')}>
              {BOTTOM_NAV_TAB_COUNT_OPTIONS.map((n) => (
                <button
                  key={n}
                  role="radio"
                  aria-checked={bottomNavTabCount === n}
                  onClick={() => setBottomNavTabCount(n)}
                  className={`min-w-[44px] min-h-[44px] px-2 rounded-xl text-sm font-black transition-colors cursor-pointer ${
                    bottomNavTabCount === n
                      ? 'bg-primary text-primary-fg'
                      : 'bg-surface-hover text-text-muted hover:text-text-main'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          {/* List of items */}
          <div className="p-3 sm:p-4 overflow-y-auto space-y-2 flex-1 overscroll-contain">
            {bottomNavOrder.map((id, index) => {
              const def = navItemDefs[id];
              if (!def) return null;
              const Icon = def.icon;
              const isInBottomBar = index < bottomNavTabCount;

              return (
                <React.Fragment key={id}>
                  {/* Visual Divider before Additional Pages */}
                  {index === bottomNavTabCount && (
                    <div className="pt-3 pb-1.5 px-1 border-t border-dashed border-surface-border flex items-center justify-between">
                      <span className="text-xs font-black text-text-muted uppercase tracking-wider">
                        {_t('صفحات إضافية في القائمة الجانبية', 'Additional Pages (In Drawer)', 'Weitere Seiten (Im Seitenmenü)')}
                      </span>
                      <span className="text-[10px] text-text-muted">
                        {_t('انقل لأعلى لإظهارها في الشريط', 'Move up to display in bar', 'Nach oben schieben')}
                      </span>
                    </div>
                  )}

                  <div
                    className={`flex items-center justify-between p-2.5 sm:p-3 rounded-2xl border transition-all ${
                      isInBottomBar
                        ? 'bg-surface border-surface-border shadow-xs'
                        : 'bg-surface-hover/40 border-surface-border/50 opacity-80 hover:opacity-100'
                    }`}
                  >
                    {/* Item Information */}
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                      {/* Rank Index */}
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${
                          isInBottomBar
                            ? 'bg-primary text-white shadow-xs'
                            : 'bg-surface-border/80 text-text-muted'
                        }`}
                      >
                        {index + 1}
                      </span>

                      {/* Icon */}
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${def.colorClass}`}>
                        <Icon className="w-4 h-4" />
                      </div>

                      {/* Title & Badge */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-bold text-text-main truncate">
                            {def.label}
                          </span>
                        </div>
                        <span className="block text-[10px] text-text-muted truncate">
                          {isInBottomBar
                            ? _t(`في الشريط — مكان ${index + 1}`, `In the bar — position ${index + 1}`, `In der Leiste — Position ${index + 1}`)
                            : _t('في القائمة الجانبية', 'In Android drawer menu', 'Im Hauptmenü')}
                        </span>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-1 shrink-0">
                      {!isInBottomBar ? (
                        <button
                          onClick={() => moveToBar(index)}
                          className="min-h-[44px] px-2.5 rounded-xl bg-primary/10 text-primary hover:bg-primary hover:text-white text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer mr-1 rtl:ml-1"
                          title={_t('إضافة للشريط السفلي', 'Add to Bottom Bar', 'Zur Leiste hinzufügen')}
                        >
                          <ArrowUpToLine className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">{_t('للشريط', 'To Bar', 'Zur Leiste')}</span>
                        </button>
                      ) : index !== 0 ? (
                        <button
                          onClick={() => removeFromBar(index)}
                          className="min-h-[44px] px-2.5 rounded-xl bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer mr-1 rtl:ml-1"
                          title={_t('إزالة من الشريط السفلي', 'Remove from Bar', 'Aus Leiste entfernen')}
                        >
                          <ArrowDownToLine className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">{_t('إزالة', 'Remove', 'Entfernen')}</span>
                        </button>
                      ) : null}

                      <button
                        onClick={() => moveItem(index, 'up')}
                        aria-disabled={index === 0}
                        className={`min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2 rounded-xl bg-surface hover:bg-surface-hover border border-surface-border text-text-muted hover:text-text-main transition-all shadow-xs ${index === 0 ? 'opacity-20 cursor-not-allowed' : 'cursor-pointer active:scale-95'}`}
                        aria-label={_t('تحريك لأعلى', 'Move Up', 'Nach oben')}
                        title={_t('تحريك لأعلى', 'Move Up', 'Nach oben')}
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => moveItem(index, 'down')}
                        aria-disabled={index === bottomNavOrder.length - 1}
                        className={`min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2 rounded-xl bg-surface hover:bg-surface-hover border border-surface-border text-text-muted hover:text-text-main transition-all shadow-xs ${index === bottomNavOrder.length - 1 ? 'opacity-20 cursor-not-allowed' : 'cursor-pointer active:scale-95'}`}
                        aria-label={_t('تحريك لأسفل', 'Move Down', 'Nach unten')}
                        title={_t('تحريك لأسفل', 'Move Down', 'Nach unten')}
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </React.Fragment>
              );
            })}
          </div>

          {/* Footer Controls */}
          <div className="p-3 sm:p-4 pb-[max(12px,env(safe-area-inset-bottom,12px))] sm:pb-4 border-t border-surface-border flex items-center justify-between gap-2 bg-surface shrink-0">
            <button
              onClick={resetBottomNavOrder}
              className="min-h-[44px] min-w-0 flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold leading-tight text-start text-text-muted hover:text-text-main hover:bg-surface-hover transition-all cursor-pointer active:scale-95"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>{_t('استعادة الترتيب والعدد الافتراضي', 'Reset order & count', 'Reihenfolge & Anzahl zurücksetzen')}</span>
            </button>

            <button
              onClick={onClose}
              className="min-h-[44px] shrink-0 flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-black bg-primary text-white shadow-md shadow-primary/20 hover:bg-primary-hover active:scale-95 transition-all cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{_t('حفظ وتم', 'Save & Done', 'Fertig')}</span>
            </button>
          </div>
        </motion.div>
      </div>
      )}
    </AnimatePresence>
  );
};
