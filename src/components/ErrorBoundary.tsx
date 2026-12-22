import React from 'react';
import { AlertTriangle, RefreshCw, Home, Wrench, Trash2 } from 'lucide-react';
import { clearAllLocalDataAndReset, saveEmergencyBackup } from '../services/dataSanitizer';
import { inAppConfirm } from '../shared/inAppDialog';


// Review21: this boundary sits outside AppContext, so it read Arabic
// hardcoded even when the app language was English/German. Read the
// persisted language directly (stored raw or JSON-quoted).
type EbLang = 'ar' | 'en' | 'de';
function ebLang(): EbLang {
  try {
    const raw = (localStorage.getItem('dl_language') || '').replace(/"/g, '');
    return raw === 'en' || raw === 'de' ? raw : 'ar';
  } catch { return 'ar'; }
}
function eb(ar: string, en: string, de: string): string {
  const l = ebLang();
  return l === 'en' ? en : l === 'de' ? de : ar;
}

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  repairFailed: string | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = {
    hasError: false,
    error: null,
    repairFailed: null
  };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('[ErrorBoundary caught error]:', error, errorInfo);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  // M18 (2026-12-06): the old "Home" only cleared hasError, so a render
  // error re-threw on the next render and the button went nowhere. This
  // boundary wraps <App/> in main.tsx, outside any navigation state, so
  // the only way home is a reload — and a reload always lands on the
  // initial (home) view, because the app does not restore the view from
  // storage. (Reload does the same by definition; Home just says so.)
  handleGoHome = (): void => {
    window.location.reload();
  };

  // Area 9 (2026-12-22): this screen's only escapes were Reload/Home
  // (the same reload — a deterministic render crash loops straight
  // back here) and erase-all-data. The App load-error screen already
  // had a repair path; the render-crash screen (the 2026-12-20
  // class) did not, despite its text promising one. Repair mirrors
  // it: emergency backup FIRST (refused without one, so stored data
  // is never overwritten unrecoverably), then a one-shot session
  // flag tells the loader to mount clean data once. Stored data is
  // not deleted; the backup restores from the Backup Center.
  handleRepair = async (): Promise<void> => {
    const backup = await saveEmergencyBackup();
    if (!backup.saved) {
      this.setState({ repairFailed: eb('تعذّر حفظ نسخة الطوارئ الاحتياطية — تم إيقاف الإصلاح حتى لا تضيع البيانات. حرّر مساحة ثم حاول مرة أخرى.', 'The emergency backup could not be saved — repair stopped so no data is lost. Free some space and try again.', 'Notfall-Backup konnte nicht gespeichert werden — Reparatur gestoppt, damit keine Daten verloren gehen. Speicher freigeben und erneut versuchen.') });
      return;
    }
    try {
      sessionStorage.setItem('dl_repair_empty_once_v1', '1');
    } catch {
      this.setState({ repairFailed: eb('تعذّر بدء الإصلاح على هذا الجهاز. جرّب إعادة التحميل.', 'Repair could not start on this device. Try reloading.', 'Reparatur konnte auf diesem Gerät nicht starten. Bitte neu laden.') });
      return;
    }
    window.location.reload();
  };

  handleClearData = async (): Promise<void> => {
    // H5 (review 2026-12-06): the old confirm promised an emergency backup
    // "سيتم حفظ نسخة طوارئ احتياطية تلقائياً" that usually never got written
    // (one localStorage value, over quota). Take the backup first and tell
    // the truth about whether it landed before asking.
    const backup = await saveEmergencyBackup();
    const message = backup.saved
      ? eb('هل تود تفريغ البيانات القديمة التالفة وإعادة تشغيل التطبيق بحالة نظيفة؟ (تم حفظ نسخة طوارئ — يمكن استعادتها من مركز النسخ الاحتياطي)', 'Clear the old damaged data and restart clean? (An emergency backup was saved — restore it from the Backup Center)', 'Alte beschädigte Daten löschen und sauber neu starten? (Notfall-Backup gespeichert — im Backup-Center wiederherstellbar)')
      : eb('هل تود تفريغ البيانات القديمة التالفة وإعادة تشغيل التطبيق بحالة نظيفة؟ (تعذّر حفظ نسخة الطوارئ — سيتم مسح البيانات نهائياً بلا نسخة)', 'Clear the old damaged data and restart clean? (The emergency backup could NOT be saved — data will be erased with no copy)', 'Alte beschädigte Daten löschen und sauber neu starten? (Notfall-Backup konnte NICHT gespeichert werden — Daten werden ohne Kopie gelöscht)');
    if (await inAppConfirm(message)) {
      clearAllLocalDataAndReset({ allowWithoutBackup: true }); // user was told if no backup could be saved
    }
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      // Fix165-L: parents/students on portal/homework routes must never
      // see the teacher wipe-all-data recovery — reload only.
      const path = typeof window !== 'undefined' ? window.location.pathname : '';
      const isGuestRoute = path.includes('/parent/') || path.includes('/homework/') || path.includes('parent-portal') || path.includes('homework');
      if (isGuestRoute) {
        return (
          <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6 text-center select-none font-sans">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mb-4 text-amber-400">
              <AlertTriangle className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-bold text-slate-100 mb-2">{eb('حدث خطأ غير متوقع', 'Something went wrong', 'Ein Fehler ist aufgetreten')}</h2>
            <p className="text-xs text-slate-400 max-w-sm mb-6 leading-relaxed">{eb('برجاء إعادة تحميل الصفحة. بياناتك محفوظة ولم يتم حذف أي شيء.', 'Please reload the page. Your data is safe — nothing was deleted.', 'Bitte Seite neu laden. Deine Daten sind sicher — nichts wurde gelöscht.')}</p>
            <button onClick={this.handleReload} className="min-h-[44px] py-2.5 px-6 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer">
              <RefreshCw className="w-4 h-4" /><span>{eb('إعادة التحميل', 'Reload', 'Neu laden')}</span>
            </button>
          </div>
        );
      }
      return (
        <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6 text-center select-none font-sans">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mb-4 text-amber-400">
            <AlertTriangle className="w-8 h-8" />
          </div>

          <h2 className="text-lg font-bold text-slate-100 mb-2">
            {eb('حدث خطأ غير متوقع في معالجة البيانات', 'Something went wrong while loading your data', 'Ein Fehler beim Laden der Daten')}
          </h2>
          <p className="text-xs text-slate-400 max-w-sm mb-6 leading-relaxed">
            {eb('تم حماية التطبيق ومنع إغلاقه. إذا كان الخطأ بسبب بيانات قديمة غير متوافقة، يمكنك استخدام خيار الترميم أو إعادة التشغيل بأمان.', 'The app was protected from closing. If old incompatible data caused this, use the repair option or restart safely.', 'Die App wurde vor dem Absturz geschützt. Bei alten inkompatiblen Daten die Reparatur nutzen oder sicher neu starten.')}
          </p>

          {/* M18 (2026-12-06): the raw error message used to render here.
              It is still logged to the console in componentDidCatch for
              debugging, but it no longer shows on screen. */}

          <div className="flex flex-col gap-3 w-full max-w-xs">
            <div className="flex items-center gap-3 w-full">
              <button
                onClick={this.handleGoHome}
                className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95"
              >
                <Home className="w-4 h-4" />
                <span>{eb('الرئيسية', 'Home', 'Start')}</span>
              </button>

              <button
                onClick={this.handleReload}
                className="flex-1 py-2.5 px-3 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95 shadow-md"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{eb('إعادة التحميل', 'Reload', 'Neu laden')}</span>
              </button>
            </div>

            <button
              onClick={this.handleRepair}
              className="w-full py-2.5 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95 shadow-md"
            >
              <Wrench className="w-4 h-4" />
              <span>{eb('إصلاح وترميم البيانات والمتابعة', 'Repair data & continue', 'Daten reparieren & weiter')}</span>
            </button>

            {this.state.repairFailed && (
              <p className="text-xs text-rose-300 leading-relaxed">{this.state.repairFailed}</p>
            )}

            <button
              onClick={this.handleClearData}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95"
            >
              <Trash2 className="w-4 h-4" />
              <span>{eb('تصفير البيانات التالفة والبدء النظيف', 'Erase damaged data & start clean', 'Beschädigte Daten löschen & sauber starten')}</span>
            </button>
          </div>
        </div>
      );
    }

    return (this as any).props.children;
  }
}
