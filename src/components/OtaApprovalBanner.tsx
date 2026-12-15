/**
 * OtaApprovalBanner — dashboard notification ONLY (Abdo 2026-12-12:
 * "خلي أساس التحديث جوا الصفحة دي بس… الداشبورد يجيلي فيها اشعار
 * لو في تحديث بس"). It never applies anything: it says an online
 * update exists and opens Settings → About, where the apply button
 * lives. Dismiss hides it for this session; it returns next open
 * while the update is still pending.
 */
import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getPendingOta, OTA_READY_EVENT, reconcilePendingOtaFromDevice } from '../shared/otaUpdate';
import { requestOpenUpdater } from '../shared/appUpdateAlert';

export const OtaApprovalBanner: React.FC = () => {
  const { setActiveTab, _t } = useApp();
  const [pending, setPending] = useState(() => getPendingOta());
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const onReady = () => { setPending(getPendingOta()); setDismissed(false); };
    window.addEventListener(OTA_READY_EVENT, onReady);
    // Bundle downloaded to 100% with no ready record: park from
    // device list so the notification appears (2026-12-15).
    void reconcilePendingOtaFromDevice().then(() => setPending(getPendingOta())).catch(() => {});
    return () => window.removeEventListener(OTA_READY_EVENT, onReady);
  }, []);

  if (!pending || dismissed) return null;

  const openAbout = () => {
    requestOpenUpdater();
    setActiveTab('settings');
  };

  return (
    <div
      className="fixed inset-x-2.5 bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] z-50 shadow-lg flex items-center gap-2 rounded-xl border border-primary-border bg-primary-soft px-3 py-2"
      role="status"
    >
      <Download className="w-4 h-4 text-primary shrink-0" />
      <p className="flex-1 min-w-0 text-xs font-bold text-text-main leading-snug">
        {_t('في تحديث أونلاين جديد', 'A new online update is available', 'Ein neues Online-Update ist verfügbar')}
      </p>
      <button
        type="button"
        onClick={openAbout}
        className="shrink-0 min-h-[44px] px-3 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg font-bold text-xs transition-all flex items-center justify-center cursor-pointer"
      >
        {_t('التحديث', 'Update', 'Aktualisieren')}
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label={_t('لاحقاً', 'Later', 'Später')}
        title={_t('لاحقاً', 'Later', 'Später')}
        className="shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-text-muted hover:text-text-main hover:bg-surface-hover transition-all cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
