/**
 * OtaApprovalBanner — Abdo 2026-12-12: "عايزه ياخد رأيي الأول".
 * A downloaded live update is never applied automatically; this banner
 * asks first. "بعدين" hides it for this session only — it returns on
 * the next app open while the update is still pending.
 */
import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { applyPendingOta, getPendingOta, OTA_READY_EVENT } from '../shared/otaUpdate';

export const OtaApprovalBanner: React.FC = () => {
  const { _t } = useApp();
  const [pending, setPending] = useState(() => getPendingOta());
  const [dismissed, setDismissed] = useState(false);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    const onReady = () => { setPending(getPendingOta()); setDismissed(false); };
    window.addEventListener(OTA_READY_EVENT, onReady);
    return () => window.removeEventListener(OTA_READY_EVENT, onReady);
  }, []);

  if (!pending || dismissed) return null;

  const handleApply = async () => {
    setApplying(true);
    const ok = await applyPendingOta();
    if (!ok) { setApplying(false); setPending(null); }
  };

  return (
    <div className="flex items-center gap-2 rounded-xl border border-primary-border bg-primary-soft px-3 py-2" role="status">
      <Download className="w-4 h-4 text-primary shrink-0" />
      <p className="flex-1 min-w-0 text-xs font-bold text-text-main leading-snug">
        {_t('في تحديث جديد جاهز', 'A new update is ready', 'Ein neues Update ist bereit')}
      </p>
      <button
        type="button"
        onClick={handleApply}
        disabled={applying}
        className="shrink-0 min-h-[44px] px-3 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg font-bold text-xs transition-all flex items-center justify-center cursor-pointer disabled:opacity-60"
      >
        {_t('طبّق دلوقتي', 'Apply now', 'Jetzt anwenden')}
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="shrink-0 min-h-[44px] px-3 rounded-xl text-text-muted hover:text-text-main hover:bg-surface-hover font-bold text-xs transition-all flex items-center justify-center cursor-pointer"
      >
        {_t('بعدين', 'Later', 'Später')}
      </button>
    </div>
  );
};
