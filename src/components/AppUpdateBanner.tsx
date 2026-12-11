/**
 * AppUpdateBanner — persistent "new version available" banner at the top
 * of Home (2026-12-01, Abdo: "عايز البرنامج يبعت اشعار لو في تحديث").
 *
 * Shown only while a newer build is pending (usePendingUpdateAlert).
 * - "تحديث" opens Settings → About & Version (the updater card).
 * - The X dismisses for THIS version only ("later") — a newer build will
 *   alert again, and one gentle reminder returns 7 days after the dismiss
 *   (P2-25, 2026-12-02). Dismissing never blocks the OS notification for a
 *   future version, and updating clears the banner on the next check.
 */
import React from 'react';
import { Download, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  markUpdateAlertDismissed,
  requestOpenUpdater,
  setPendingUpdateAlert,
  usePendingUpdateAlert
} from '../shared/appUpdateAlert';

export const AppUpdateBanner: React.FC = () => {
  const { setActiveTab, _t } = useApp();
  const pending = usePendingUpdateAlert();

  if (!pending) return null;

  const handleUpdate = () => {
    requestOpenUpdater();
    setActiveTab('settings');
  };

  const handleDismiss = () => {
    markUpdateAlertDismissed(pending.versionCode);
    setPendingUpdateAlert(null);
  };

  return (
    <div
      className="flex items-center gap-2 rounded-2xl border border-amber-300/70 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/40 px-3 py-2.5 shadow-sm"
      role="status"
    >
      <Download className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
      <p className="flex-1 min-w-0 text-xs font-bold text-amber-800 dark:text-amber-200 leading-snug">
        {_t(
          `في نسخة جديدة من البرنامج (Build #${pending.runNumber}) — حدّث من الإعدادات.`,
          `A new version of the app is available (Build #${pending.runNumber}) — update from Settings.`,
          `Eine neue Version der App ist verfügbar (Build #${pending.runNumber}) — bitte in den Einstellungen aktualisieren.`
        )}
      </p>
      <button
        type="button"
        onClick={handleUpdate}
        className="shrink-0 min-h-[44px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>{_t('تحديث', 'Update', 'Aktualisieren')}</span>
      </button>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label={_t('لاحقاً', 'Later', 'Später')}
        title={_t('لاحقاً', 'Later', 'Später')}
        className="shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 transition-all cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
