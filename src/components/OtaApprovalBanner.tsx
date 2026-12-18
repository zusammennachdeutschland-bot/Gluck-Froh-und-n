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
import {
  deferUntilPagesClosed, useDrillInPagesOpen,
} from '../shared/deferredTabSwitch';

export const OtaApprovalBanner: React.FC = () => {
  const { setActiveTab, _t } = useApp();
  const [pending, setPending] = useState(() => getPendingOta());
  const [dismissed, setDismissed] = useState(false);
  // Pass5 P3-2: hidden while a drill-in page is open — the fixed
  // z-50 banner used to float over the z-[45] page, inert (shell
  // background isolation) with dead buttons covering page content.
  // State (pending/dismissed) survives: stays mounted, renders null.
  // Pass6: observer extracted to useDrillInPagesOpen (shared with
  // the floating network pill, same defect shape).
  const pageOpen = useDrillInPagesOpen();

  useEffect(() => {
    const onReady = () => { setPending(getPendingOta()); setDismissed(false); };
    window.addEventListener(OTA_READY_EVENT, onReady);
    // Bundle downloaded to 100% with no ready record: park from
    // device list so the notification appears (2026-12-15).
    void reconcilePendingOtaFromDevice().then(() => setPending(getPendingOta())).catch(() => {});
    return () => window.removeEventListener(OTA_READY_EVENT, onReady);
  }, []);

  if (!pending || dismissed || pageOpen) return null;

  const openAbout = () => {
    // Pass5 P3-2: through the deferred switch like every other
    // tab jump — a direct setActiveTab could land under a page
    // that opened between render and tap. requestOpenUpdater
    // rides the same deferred action so Settings → About is
    // still the landing spot when the switch flushes.
    deferUntilPagesClosed(() => {
      requestOpenUpdater();
      setActiveTab('settings');
    }, { kind: 'ota-about', priority: 0 });
  };

  return (
    <div
      // Pass6 visual P3: bg-primary-soft is a 10–15% transparent
      // tint — banner text garbled over the dashboard card beneath
      // it, and on PC it spanned the sidebar. Opaque theme surface
      // with the primary tint layered over it (legible light/dark/
      // red/amoled, where --surface is opaque in every theme), and
      // on desktop (md+, sidebar w-64 / xl:w-72 at inline-start)
      // inset to the content column; bottom drops to 1.5rem there
      // (no dock to clear). Minimized sidebar (w-20) just leaves a
      // gap — never an overlap.
      className="fixed inset-x-2.5 md:rtl:right-[calc(16rem+0.625rem)] xl:rtl:right-[calc(18rem+0.625rem)] md:ltr:left-[calc(16rem+0.625rem)] xl:ltr:left-[calc(18rem+0.625rem)] bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] md:bottom-6 z-[35] shadow-lg flex items-center gap-2 rounded-xl border border-primary-border bg-surface px-3 py-2"
      style={{
        backgroundImage:
          'linear-gradient(var(--primary-soft), var(--primary-soft))',
      }}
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
