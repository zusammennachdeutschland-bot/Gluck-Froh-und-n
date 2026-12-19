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
import { deferUntilPagesClosed } from '../shared/deferredTabSwitch';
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
    // Review21: same deferred switch as OtaApprovalBanner — a direct
    // setActiveTab could land Settings under an open drill-in page.
    deferUntilPagesClosed(() => {
      requestOpenUpdater();
      setActiveTab('settings');
    }, { kind: 'ota-about', priority: 0 });
  };

  const handleDismiss = () => {
    markUpdateAlertDismissed(pending.versionCode);
    setPendingUpdateAlert(null);
  };

  // Simple card, short line, theme colours (Abdo 2026-12-12: the yellow
  // banner was ugly — "شكلها أصفر وحش" — and he wants it a simple card
  // without much text, "كارت بسيط من غير رغي كتير"). One build number
  // everywhere: Build # is the versionCode number, same as Settings.
  return (
    <div
      className="flex items-center gap-2 rounded-xl border border-primary-border bg-primary-soft px-3 py-2"
      role="status"
    >
      <Download className="w-4 h-4 text-primary shrink-0" />
      <p className="flex-1 min-w-0 text-xs font-bold text-text-main leading-snug">
        {_t(
          `في تحديث جديد (Build #${pending.versionCode})`,
          `Update available (Build #${pending.versionCode})`,
          `Update verfügbar (Build #${pending.versionCode})`
        )}
      </p>
      <button
        type="button"
        onClick={handleUpdate}
        className="shrink-0 min-h-[44px] px-3 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>{_t('تحديث', 'Update', 'Aktualisieren')}</span>
      </button>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label={_t('لاحقاً', 'Later', 'Später')}
        title={_t('لاحقاً', 'Later', 'Später')}
        className="shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-text-muted hover:text-text-main hover:bg-surface-hover transition-all cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
