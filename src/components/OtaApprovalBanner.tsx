/**
 * OtaApprovalBanner — Abdo 2026-12-12: "عايزه ياخد رأيي الأول".
 * A downloaded live update is never applied automatically; this banner
 * asks first. "بعدين" hides it for this session only — it returns on
 * the next app open while the update is still pending.
 */
import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { applyPendingOta, getOtaDownloadState, getPendingOta, OTA_PROGRESS_EVENT, OTA_READY_EVENT, type OtaDownloadState } from '../shared/otaUpdate';
import { formatDownloadSize } from '../shared/appUpdateInstallerPlugin';

export const OtaApprovalBanner: React.FC = () => {
  const { _t } = useApp();
  const [pending, setPending] = useState(() => getPendingOta());
  const [dismissed, setDismissed] = useState(false);
  const [applying, setApplying] = useState(false);
  const [dl, setDl] = useState<OtaDownloadState>(() => getOtaDownloadState());

  useEffect(() => {
    const onReady = () => { setPending(getPendingOta()); setDismissed(false); };
    const onProgress = () => setDl(getOtaDownloadState());
    window.addEventListener(OTA_READY_EVENT, onReady);
    window.addEventListener(OTA_PROGRESS_EVENT, onProgress);
    return () => { window.removeEventListener(OTA_READY_EVENT, onReady); window.removeEventListener(OTA_PROGRESS_EVENT, onProgress); };
  }, []);

  // No banner for the brief 'checking' phase, and the banner floats
  // above the page (fixed, above the dock) — in-flow it appeared and
  // vanished within a second, shoving the whole page down and up
  // (Abdo video 2026-12-12: "حركة غريبة جدا").
  const downloading = dl.phase === 'downloading';
  if ((!pending && !downloading) || dismissed) return null;
  const floatClass = 'fixed inset-x-2.5 bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] z-50 shadow-lg rounded-xl border border-primary-border bg-primary-soft px-3 py-2';
  if (!pending && downloading) {
    return (
      <div className={`${floatClass} space-y-1.5`} role="status">
        <p className="text-xs font-bold text-text-main flex items-center gap-2">
          <Download className="w-4 h-4 text-primary shrink-0" />
          <span className="flex-1 min-w-0">
            {`${_t('بينزّل تحديث جديد', 'Downloading a new update', 'Neues Update wird heruntergeladen')}${dl.version ? ` · ${dl.version.slice(0, 8)}` : ''}${dl.downloadedBytes !== null && dl.sizeBytes ? ` · ${formatDownloadSize(dl.downloadedBytes)} / ${formatDownloadSize(dl.sizeBytes)}` : dl.sizeBytes ? ` · ${formatDownloadSize(dl.sizeBytes)}` : ''}${dl.percent !== null ? ` · ${dl.percent}%` : ''}`}
          </span>
        </p>
        <div className="h-2 rounded-full bg-surface-border overflow-hidden" role="progressbar"
          {...(dl.percent !== null ? { 'aria-valuenow': dl.percent, 'aria-valuemin': 0, 'aria-valuemax': 100 } : {})}>
          {dl.percent !== null
            ? <div className="h-full bg-primary rounded-full transition-all duration-300" style={{ width: `${dl.percent}%` }} />
            : <div className="h-full w-full bg-primary/60 rounded-full animate-pulse" />}
        </div>
      </div>
    );
  }
  if (!pending) return null;

  const handleApply = async () => {
    setApplying(true);
    const ok = await applyPendingOta();
    if (!ok) { setApplying(false); setPending(null); }
  };

  return (
    <div className={`${floatClass} flex items-center gap-2`} role="status">
      <Download className="w-4 h-4 text-primary shrink-0" />
      <p className="flex-1 min-w-0 text-xs font-bold text-text-main leading-snug">
        {_t('في تحديث جديد جاهز', 'A new update is ready', 'Ein neues Update ist bereit')}
        <span className="block text-[11px] font-medium text-text-muted" dir="auto">
          {pending.version.slice(0, 8)}{pending.sizeBytes ? ` · ${formatDownloadSize(pending.sizeBytes)}` : ''} · 100%
        </span>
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
