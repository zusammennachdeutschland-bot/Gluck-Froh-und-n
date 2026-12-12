/**
 * AppUpdateCard — "تحديث البرنامج" card in Settings → About & Version.
 *
 * User-initiated only: nothing checks or downloads in the background.
 * Flow: check GitHub releases → if a newer build exists, download the APK
 * from the repo's own release → open the Android install intent.
 *
 * Android always shows its own install confirmation and, on first use, the
 * "allow installs from this app" system screen — a fully silent update is
 * impossible for a sideloaded app, and the card says so in Arabic right
 * under the button. Rendered only on native Android (on the web version
 * there is nothing to install).
 */
import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wifi,
  X,
  Zap
} from 'lucide-react';
import { useApp } from '../context/AppContext';
// DIAG-FLIP (temporary): one-tap export of the flip-back diagnostic log.
import { diagFlipExportLog } from '../utils/diagFlipLog';
import { APP_BUILD_NUMBER, getRuntimeAppInfo } from '../shared/appVersion';
import {
  checkForAppUpdate,
  type ApkReleaseInfo
} from '../shared/appUpdate';
import {
  cancelApkDownload,
  computeDownloadPercent,
  downloadApkFile,
  fetchApkAssetSize,
  formatDownloadSize,
  getUpdateConnectionType,
  installDownloadedApk,
  isDownloadCancelledError,
  openUnknownSourcesSettings,
  readWifiOnlyUpdateSetting,
  resolveDownloadTotal,
  shouldWaitForWifi,
  subscribeApkDownloadProgress,
  writeWifiOnlyUpdateSetting
} from '../shared/appUpdateInstallerPlugin';
import { getOtaDiagnostic, initOtaUpdates, type OtaDiagnostic } from '../shared/otaUpdate';

type Phase =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'update-available'
  | 'downloading'
  | 'waiting-wifi'
  | 'install-started'
  | 'needs-permission'
  | 'error';

export default function AppUpdateCard() {
  const { _t } = useApp();
  const [isNative, setIsNative] = useState(false);
  const [build, setBuild] = useState(APP_BUILD_NUMBER);
  const [phase, setPhase] = useState<Phase>('idle');
  const [latest, setLatest] = useState<ApkReleaseInfo | null>(null);
  // S8-30: the downloaded APK is bound to its release tag — a bare
  // boolean let a later check install the previous version's file.
  const [downloadedTag, setDownloadedTag] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  // X-P2-10: real APK size (bytes) from the release metadata; null = unknown.
  const [downloadSizeBytes, setDownloadSizeBytes] = useState<number | null>(null);
  // X-P2-10: live download progress from the native plugin. The raw
  // event values are kept as-is (percent/total are -1 when the server
  // sent no Content-Length); the effective % / total are derived below
  // from the event AND the release asset size, so the bar appears even
  // when one of the two sources is missing.
  const [downloadProgress, setDownloadProgress] = useState<{ percent: number; total: number; bytes: number } | null>(null);
  // X-P2-10: set when the user cancels a download, so the card can say so
  // instead of showing a download-failed error.
  const [downloadCancelledNote, setDownloadCancelledNote] = useState(false);
  // X-P2-10: seconds since the download started — shown next to the
  // progress % (or on its own while the total is unknown).
  const [downloadSeconds, setDownloadSeconds] = useState(0);
  // Idea 3 (2026-12-01): "Download update on Wi-Fi only" — DEFAULT ON
  // (persisted in localStorage as dl_update_wifi_only; only an explicit
  // 'false' turns it off). On mobile data the download waits instead of
  // eating the data plan.
  const [wifiOnly, setWifiOnly] = useState<boolean>(() => readWifiOnlyUpdateSetting());

  const handleWifiOnlyToggle = (next: boolean) => {
    setWifiOnly(next);
    writeWifiOnlyUpdateSetting(next);
  };

  // DIAG-FLIP (temporary): export the flip-back diagnostic log (ring
  // buffer) as a shareable .txt file. Removed with the diag build.
  const [diagExporting, setDiagExporting] = useState(false);
  const [diagExportNote, setDiagExportNote] = useState('');
  const handleDiagExport = async () => {
    setDiagExporting(true);
    setDiagExportNote('');
    try {
      const res = await diagFlipExportLog();
      setDiagExportNote(
        res.result === 'shared'
          ? _t(
              `اتشارك سجل التشخيص (${res.lines} سطر) — ابعته في الشات.`,
              `Diagnostic log shared (${res.lines} lines) — send it in the chat.`,
              `Diagnose-Protokoll geteilt (${res.lines} Zeilen) — bitte im Chat senden.`
            )
          : res.result === 'saved'
            ? _t(
                `اتحفظ سجل التشخيص (${res.lines} سطر) في ملف «${res.fileName}» — شاركه من «الملفات المُنزَّلة».`,
                `Diagnostic log saved (${res.lines} lines) as «${res.fileName}» — share it from "Downloaded Files".`,
                `Diagnose-Protokoll gespeichert (${res.lines} Zeilen) als «${res.fileName}» — bitte aus „Downloaded Files“ teilen.`
              )
            : _t(
                'تعذّر تصدير سجل التشخيص — جرّب تاني.',
                'Could not export the diagnostic log — try again.',
                'Diagnose-Protokoll konnte nicht exportiert werden – bitte erneut versuchen.'
              )
      );
    } catch {
      setDiagExportNote(
        _t(
          'تعذّر تصدير سجل التشخيص — جرّب تاني.',
          'Could not export the diagnostic log — try again.',
          'Diagnose-Protokoll konnte nicht exportiert werden – bitte erneut versuchen.'
        )
      );
    } finally {
      setDiagExporting(false);
    }
  };

  // Elapsed-time ticker for the download phase only.
  useEffect(() => {
    if (phase !== 'downloading') return;
    setDownloadSeconds(0);
    const timer = setInterval(() => setDownloadSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  // X-P2-10: subscribe to the native downloadProgress events while
  // downloading; the progress bar reads this state. Unsubscribes when the
  // download ends (phase change) or the card unmounts.
  useEffect(() => {
    if (phase !== 'downloading') return;
    setDownloadProgress(null);
    const unsubscribe = subscribeApkDownloadProgress((event) => {
      setDownloadProgress({
        percent: event.percent,
        total: event.total,
        bytes: event.bytes
      });
    });
    return unsubscribe;
  }, [phase]);

  useEffect(() => {
    let isMounted = true;
    getRuntimeAppInfo().then((info) => {
      if (!isMounted) return;
      setIsNative(info.isNative);
      if (info.build) setBuild(info.build);
    });
    return () => {
      isMounted = false;
    };
  }, []);

  // OTA diagnostic state — MUST stay above the early return below:
  // hooks after `if (!isNative) return null` change hook count when
  // isNative flips true and crash About (2026-12-12).
  const [otaDiag, setOtaDiag] = useState<OtaDiagnostic>(() => getOtaDiagnostic());
  const [otaChecking, setOtaChecking] = useState(false);
  const handleOtaCheck = async () => {
    setOtaChecking(true);
    try { await initOtaUpdates(true); } catch {}
    try { setOtaDiag(getOtaDiagnostic()); } catch {}
    setOtaChecking(false);
  };

  // On the web version there is no APK to install.
  if (!isNative) return null;

  const currentBuildNumber = Number.parseInt(build, 10);
  const downloadSizeLabel = formatDownloadSize(downloadSizeBytes);

  // X-P2-10 progress bar (2026-12-01, Abdo: "البار بتاع التحميل مش بيظهر
  // ولا حمل كام من حجم الملف"): the effective total comes from the native
  // event's Content-Length first, the release asset size second — the
  // card used to keep only the asset size, so when that lookup failed
  // the bar never appeared even though bytes were counting up. The %
  // comes from the native event when it has one, otherwise it is computed
  // here from bytes + effective total. Both stay null when the total is
  // genuinely unknown — then the bar renders indeterminate and the line
  // shows downloaded MB + elapsed seconds only. Never a fake %.
  const downloadedBytes = downloadProgress?.bytes ?? 0;
  const downloadedLabel = formatDownloadSize(downloadedBytes) ?? '0 B';
  const effectiveTotalBytes = downloadProgress
    ? resolveDownloadTotal(downloadProgress.total, downloadSizeBytes)
    : downloadSizeBytes;
  const effectiveTotalLabel = effectiveTotalBytes !== null ? formatDownloadSize(effectiveTotalBytes) : null;
  const downloadPercent = downloadProgress
    ? (downloadProgress.percent >= 0
        ? downloadProgress.percent
        : computeDownloadPercent(downloadProgress.bytes, effectiveTotalBytes))
    : null;

  const handleCheck = async () => {
    setPhase('checking');
    setErrorMessage('');
    setDownloadCancelledNote(false);
    setDownloadSizeBytes(null);
    const result = await checkForAppUpdate(
      Number.isFinite(currentBuildNumber) ? currentBuildNumber : 0
    );
    if (result.status === 'update-available') {
      if (downloadedTag !== result.latest.tag) setDownloadedTag(null);
      setLatest(result.latest);
      setPhase('update-available');
      // X-P2-10: fetch the APK size from the release metadata (never throws).
      fetchApkAssetSize(result.latest.tag).then(setDownloadSizeBytes);
    } else if (result.status === 'up-to-date') {
      setDownloadedTag(null);
      setLatest(result.latest);
      setPhase('up-to-date');
    } else {
      setErrorMessage(
        _t(
          'مفيش إنترنت أو تعذّر الوصول للتحديثات — اتأكد من النت وجرّب تاني.',
          'No internet or the update server could not be reached — check your connection and try again.',
          'Kein Internet oder der Update-Server ist nicht erreichbar — bitte Verbindung prüfen und erneut versuchen.'
        )
      );
      setPhase('error');
    }
  };

  const handleInstall = async () => {
    try {
      const res = await installDownloadedApk();
      if (res.needsUnknownSourcesPermission) {
        setPhase('needs-permission');
      } else if (res.started) {
        setPhase('install-started');
      }
    } catch {
      setErrorMessage(
        _t(
          'تعذّر فتح شاشة التثبيت — جرّب تاني.',
          'Could not open the install screen — please try again.',
          'Der Installationsbildschirm konnte nicht geöffnet werden — bitte erneut versuchen.'
        )
      );
      setPhase('error');
    }
  };

  // X-P2-10: cancel the in-progress download. The native call aborts the
  // stream at once; the downloadApkFile promise below then rejects with
  // DOWNLOAD_CANCELLED, and its catch returns the card to
  // update-available with a "cancelled" note (not an error). If the
  // download already finished, this is a harmless no-op.
  const handleCancelDownload = async () => {
    await cancelApkDownload();
  };

  const handleDownloadAndInstall = async (allowCellular = false) => {
    if (!latest) return;
    if (downloadedTag === latest.tag) {
      await handleInstall();
      return;
    }
    // Idea 3: Wi-Fi-only (default ON) — on mobile data the download waits
    // instead of downloading. `allowCellular` is the explicit one-time
    // "download on mobile data anyway" override; it never changes the
    // saved option. Unknown connection types never wait (see
    // getUpdateConnectionType) — only a confirmed cellular connection does.
    if (!allowCellular && shouldWaitForWifi(wifiOnly, getUpdateConnectionType())) {
      setPhase('waiting-wifi');
      return;
    }
    setPhase('downloading');
    setErrorMessage('');
    setDownloadCancelledNote(false);
    // X-P2-10: if the size lookup at check time failed, try once more so the
    // downloading line can still show it; never blocks the download itself.
    let expectedBytes = downloadSizeBytes;
    if (expectedBytes === null) {
      expectedBytes = await fetchApkAssetSize(latest.tag);
      setDownloadSizeBytes(expectedBytes);
    }
    try {
      await downloadApkFile(latest.downloadUrl, expectedBytes);
      setDownloadedTag(latest.tag);
      await handleInstall();
    } catch (err) {
      // X-P2-10: a user cancel is not a failure — back to update-available
      // with a short note, ready to retry. Anything else is a real error.
      if (isDownloadCancelledError(err)) {
        setDownloadedTag(null);
        setDownloadProgress(null);
        setDownloadCancelledNote(true);
        setPhase('update-available');
        return;
      }
      setErrorMessage(
        _t(
          'تعذّر تنزيل التحديث — اتأكد من النت وجرّب تاني.',
          'The update could not be downloaded — check your connection and try again.',
          'Das Update konnte nicht heruntergeladen werden — bitte Verbindung prüfen und erneut versuchen.'
        )
      );
      setPhase('error');
    }
  };

  const handleOpenSettings = async () => {
    try {
      await openUnknownSourcesSettings();
    } catch {
      setErrorMessage(
        _t(
          'تعذّر فتح الإعدادات — افتح إعدادات أندرويد وفعّل "السماح بالتثبيت من هذا المصدر" للتطبيق.',
          'Could not open Settings — open Android Settings and allow "Install from this source" for the app.',
          'Die Einstellungen konnten nicht geöffnet werden — bitte in den Android-Einstellungen „Installation aus dieser Quelle“ für die App erlauben.'
        )
      );
      setPhase('error');
    }
  };

  const lastCheckTime = (() => {
    try {
      if (!otaDiag?.at) return null;
      const d = new Date(otaDiag.at);
      return Number.isNaN(d.getTime()) ? null : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch { return null; }
  })();
  const allCurrent = phase !== 'update-available' && phase !== 'error' && phase !== 'downloading' && phase !== 'waiting-wifi' && phase !== 'needs-permission';

  return (
    <div className="bg-surface-hover/40 border border-surface-border rounded-2xl p-4 space-y-3">
      {/* Header */}
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-primary-soft border border-primary-border flex items-center justify-center shrink-0">
          <Download className="w-5 h-5 text-primary" />
        </span>
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-black text-text-main leading-tight">
            {_t('تحديث البرنامج', 'Update the App', 'App aktualisieren')}
          </h3>
          <p className="text-[11px] font-medium text-text-muted" dir="auto">
            {_t('App aktualisieren', 'تحديث البرنامج', 'تحديث البرنامج')}
          </p>
        </div>
        <span className="text-[11px] font-mono font-black text-primary bg-primary-soft border border-primary-border rounded-full px-2.5 py-1 tabular-nums shrink-0" dir="ltr">
          Build #{build}
        </span>
      </div>

      {/* Overall status */}
      {allCurrent && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2.5 flex items-center gap-2.5">
          <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-black text-text-main leading-tight">
              {_t('كل حاجة محدثة', 'Everything is up to date', 'Alles aktuell')}
            </p>
            <p className="text-[11px] font-medium text-text-muted" dir="auto">
              {_t('Alles aktuell', 'كل حاجة محدثة', 'كل حاجة محدثة')}
              {lastCheckTime ? ` · ${_t('آخر فحص', 'Last check', 'Letzte Prüfung')} ${lastCheckTime}` : ''}
            </p>
          </div>
        </div>
      )}

      {/* Android-App + Live-Update rows */}
      <div className="rounded-xl bg-primary-soft/60 border border-primary-border px-3 py-1">
        <div className="flex items-center gap-3 py-2.5">
          <Smartphone className="w-5 h-5 text-primary shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-black text-text-main leading-tight" dir="ltr">Android-App</p>
            <p className="text-[11px] font-medium text-text-muted tabular-nums" dir="ltr">APK · Build #{build}</p>
          </div>
          <span className="text-[11px] font-black text-emerald-600 border border-emerald-500/40 rounded-full px-2.5 py-1 shrink-0">
            {_t('مثبت', 'Installed', 'Installiert')}
          </span>
        </div>
        <div className="h-px bg-primary-border" />
        <div className="flex items-center gap-3 py-2.5">
          <Zap className="w-5 h-5 text-primary shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-black text-text-main leading-tight" dir="ltr">Live-Update</p>
            <p className="text-[11px] font-medium text-text-muted tabular-nums" dir="auto">
              <span className="font-mono" dir="ltr">{otaDiag?.version ?? '—'}</span>
              {' · '}{_t('من غير تثبيت', 'No install', 'ohne Installation')}
              {otaDiag?.status ? ` · ${otaDiag.status}` : ''}
            </p>
          </div>
          <span className="text-[11px] font-black text-primary bg-primary-soft border border-primary-border rounded-full px-2.5 py-1 shrink-0">
            {_t('شغال', 'Active', 'Aktiv')}
          </span>
        </div>
      </div>

      {/* Wi-Fi only toggle */}
      <div className="rounded-xl border border-surface-border px-3 py-2.5 flex items-center gap-3">
        <Wifi className="w-5 h-5 text-primary shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-black text-text-main leading-tight">
            {_t('تنزيل التحديث على الواي فاي فقط', 'Download updates on Wi-Fi only', 'Nur über WLAN laden')}
          </p>
          <p className="text-[11px] font-medium text-text-muted" dir="auto">
            {_t('Nur über WLAN laden', 'التحميل على الواي فاي بس', 'التحميل على الواي فاي بس')}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={wifiOnly}
          aria-label={_t('تنزيل التحديث على الواي فاي فقط', 'Download updates on Wi-Fi only', 'Nur über WLAN laden')}
          onClick={() => handleWifiOnlyToggle(!wifiOnly)}
          className={`relative w-12 h-7 rounded-full transition-colors shrink-0 cursor-pointer ${wifiOnly ? 'bg-primary' : 'bg-surface-border'}`}
        >
          <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${wifiOnly ? 'start-[22px]' : 'start-0.5'}`} />
        </button>
      </div>

      {phase === 'up-to-date' && (
        <p className="text-xs font-bold text-primary flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" />
          <span>{_t('النسخة اللي عندك هي الأحدث.', 'You already have the latest version.', 'Du hast bereits die neueste Version.')}</span>
        </p>
      )}

      {phase === 'update-available' && latest && (
        <div className="space-y-1">
          <p className="text-xs font-bold text-text-main">
            {_t(
              // One build number everywhere (Abdo 2026-12-12: "خليها رقم
              // واحد"): Build # is the versionCode number, same as Settings.
              `في نسخة جديدة (Build #${latest.versionCode})${downloadSizeLabel ? ` — حجمها ${downloadSizeLabel}` : ''}.`,
              `A new version is available (Build #${latest.versionCode})${downloadSizeLabel ? ` — ${downloadSizeLabel}` : ''}.`,
              `Eine neue Version ist verfügbar (Build #${latest.versionCode})${downloadSizeLabel ? ` — ${downloadSizeLabel}` : ''}.`
            )}
          </p>
          {downloadCancelledNote && (
            <p className="text-[11px] font-medium text-text-muted">
              {_t(
                'تم إلغاء التنزيل — يمكنك إعادة المحاولة في أي وقت.',
                'Download cancelled — you can retry any time.',
                'Download abgebrochen — du kannst es jederzeit erneut versuchen.'
              )}
            </p>
          )}
        </div>
      )}

      {phase === 'downloading' && (
        <div className="space-y-2">
          <p className="text-xs font-bold text-text-main flex items-center gap-1.5">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>{_t('جارٍ تنزيل التحديث…', 'Downloading the update…', 'Update wird heruntergeladen…')}</span>
          </p>
          {/* X-P2-10: the bar is ALWAYS visible while downloading.
              Determinate (fills with the %) when the total is known;
              indeterminate (pulsing full bar) when the total is genuinely
              unknown — never hidden, never a fake %. */}
          <div
            className="h-2.5 rounded-full bg-surface-border overflow-hidden"
            role="progressbar"
            {...(downloadPercent !== null
              ? { 'aria-valuenow': downloadPercent, 'aria-valuemin': 0, 'aria-valuemax': 100 }
              : { 'aria-label': _t('جارٍ تنزيل التحديث — حجم الملف الكلي غير معروف', 'Downloading the update — total file size unknown', 'Update wird heruntergeladen — Gesamtgröße unbekannt') })}
          >
            {downloadPercent !== null ? (
              <div
                className="h-full bg-primary rounded-full transition-all duration-300"
                style={{ width: `${downloadPercent}%` }}
              />
            ) : (
              <div className="h-full w-full bg-primary/60 rounded-full animate-pulse" />
            )}
          </div>
          <p className="text-[11px] font-medium text-text-muted" dir="auto">
            {downloadPercent !== null && effectiveTotalLabel
              ? _t(
                  `تم تنزيل ${downloadedLabel} من ${effectiveTotalLabel} · ${downloadPercent}% · مرّ ${downloadSeconds} ث`,
                  `${downloadedLabel} of ${effectiveTotalLabel} · ${downloadPercent}% · ${downloadSeconds}s elapsed`,
                  `${downloadedLabel} von ${effectiveTotalLabel} · ${downloadPercent} % · ${downloadSeconds} s vergangen`
                )
              : _t(
                  `${downloadedLabel} · مرّ ${downloadSeconds} ث`,
                  `${downloadedLabel} · ${downloadSeconds}s elapsed`,
                  `${downloadedLabel} · ${downloadSeconds} s vergangen`
                )}
          </p>
          <button
            type="button"
            onClick={() => void handleCancelDownload()}
            className="w-full min-h-[44px] py-2.5 px-3 bg-primary-soft hover:bg-primary/20 text-primary border border-primary-border rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>{_t('إلغاء التنزيل', 'Cancel Download', 'Download abbrechen')}</span>
          </button>
        </div>
      )}

      {phase === 'waiting-wifi' && (
        <div className="space-y-2">
          <p className="text-xs font-bold text-amber-600 flex items-start gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {_t(
                `أنت على بيانات الهاتف — التنزيل مستنّي الواي فاي${downloadSizeLabel ? ` (حجم التحديث ${downloadSizeLabel})` : ''}. وصّل الجهاز بواي فاي ودوس "إعادة التحقق"، أو نزّل على بيانات الهاتف لو مستعجل.`,
                `You are on mobile data — the download is waiting for Wi-Fi${downloadSizeLabel ? ` (update size ${downloadSizeLabel})` : ''}. Connect to Wi-Fi and tap "Check Again", or download over mobile data if you are in a hurry.`,
                `Du bist in einem Mobilfunknetz — der Download wartet auf WLAN${downloadSizeLabel ? ` (Update-Größe ${downloadSizeLabel})` : ''}. Verbinde dich mit einem WLAN und tippe auf „Erneut prüfen“, oder lade über Mobilfunkdaten herunter, wenn es eilig ist.`
              )}
            </span>
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={() => void handleDownloadAndInstall()}
              className="w-full min-h-[44px] py-2.5 px-3 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{_t('إعادة التحقق من الشبكة', 'Check Network Again', 'Netzwerk erneut prüfen')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadAndInstall(true)}
              className="w-full min-h-[44px] py-2.5 px-3 bg-primary-soft hover:bg-primary/20 text-primary border border-primary-border rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{_t('تنزيل على بيانات الهاتف', 'Download on Mobile Data', 'Über Mobilfunkdaten laden')}</span>
            </button>
          </div>
        </div>
      )}

      {phase === 'install-started' && (
        <p className="text-xs font-bold text-primary flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" />
          <span>
            {_t(
              'اتفتحت شاشة التثبيت — كمّل من أندرويد.',
              'The install screen is open — continue on Android.',
              'Der Installationsbildschirm ist offen — bitte auf Android fortfahren.'
            )}
          </span>
        </p>
      )}

      {phase === 'needs-permission' && (
        <div className="space-y-2">
          <p className="text-xs font-bold text-amber-600 flex items-start gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {_t(
                'أندرويد محتاج إذن التثبيت من التطبيق ده الأول — فعّل "السماح بالتثبيت من هذا المصدر" وبعدين ارجع ودوس تثبيت تاني.',
                'Android needs install permission for this app first — allow "Install from this source", then come back and tap install again.',
                'Android braucht zuerst die Installationsberechtigung für diese App — bitte „Installation aus dieser Quelle“ erlauben und dann erneut auf Installieren tippen.'
              )}
            </span>
          </p>
          <button
            type="button"
            onClick={handleOpenSettings}
            className="w-full min-h-[44px] py-2.5 px-3 bg-primary-soft hover:bg-primary/20 text-primary border border-primary-border rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>{_t('فتح إعدادات التثبيت', 'Open Install Settings', 'Installationseinstellungen öffnen')}</span>
          </button>
        </div>
      )}

      {phase === 'error' && errorMessage && (
        <p className="text-xs font-bold text-rose-600 flex items-start gap-1.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </p>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        {phase !== 'update-available' && phase !== 'downloading' && phase !== 'waiting-wifi' && phase !== 'needs-permission' && (
          <button
            type="button"
            onClick={handleCheck}
            disabled={phase === 'checking'}
            className="w-full min-h-[52px] py-3 px-4 bg-primary hover:bg-primary-dark text-white rounded-2xl font-black text-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {phase === 'checking' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>
              {phase === 'checking'
                ? _t('جارٍ التحقق…', 'Checking…', 'Wird geprüft…')
                : _t('فحص التحديثات · Updates prüfen', 'Check for Updates', 'Updates prüfen · فحص')}
            </span>
          </button>
        )}

        {(phase === 'update-available' || (phase === 'needs-permission' && downloadedTag !== null && downloadedTag === latest?.tag)) && (
          <button
            type="button"
            // Arrow wrapper on purpose: passing handleDownloadAndInstall
            // directly would feed the click event in as `allowCellular`
            // and silently bypass the Wi-Fi-only gate.
            onClick={() => void handleDownloadAndInstall()}
            className="w-full min-h-[44px] py-2.5 px-3 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {downloadedTag !== null && downloadedTag === latest?.tag
                ? _t('تثبيت التحديث', 'Install the Update', 'Update installieren')
                : _t('تنزيل وتثبيت', 'Download & Install', 'Herunterladen & installieren')}
            </span>
          </button>
        )}
      </div>

      {/* Live-Update check + diagnostic export */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handleOtaCheck}
          disabled={otaChecking}
          className="min-h-[52px] py-2.5 px-3 bg-primary-soft hover:bg-primary/20 text-text-main border border-primary-border rounded-2xl font-black text-xs transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {otaChecking ? <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" /> : <Zap className="w-4 h-4 text-primary shrink-0" />}
          <span className="text-start leading-tight">
            <span dir="ltr">Live-Update</span>
            <span className="block text-[10px] font-bold text-text-muted">{_t('المباشر', 'Live', 'المباشر')}</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => void handleDiagExport()}
          disabled={diagExporting}
          className="min-h-[52px] py-2.5 px-3 bg-primary-soft hover:bg-primary/20 text-text-main border border-primary-border rounded-2xl font-black text-xs transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {diagExporting ? <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" /> : <FileText className="w-4 h-4 text-primary shrink-0" />}
          <span className="text-start leading-tight">
            {_t('التشخيص', 'Diagnose', 'Diagnose')}
            <span className="block text-[10px] font-bold text-text-muted">{_t('Diagnose', 'التشخيص', 'التشخيص')}</span>
          </span>
        </button>
      </div>
      {diagExportNote && (
        <p className="text-xs font-bold text-primary flex items-start gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{diagExportNote}</span>
        </p>
      )}

      <p className="text-[11px] text-text-muted font-medium leading-relaxed flex items-start gap-1.5">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          {_t('أندرويد هيطلب تأكيد التثبيت منك قبل التثبيت', 'Android asks before installing', 'Android fragt vor der Installation')}
          {' · '}
          {_t('Android fragt vor der Installation', 'أندرويد بيطلب تأكيد التثبيت منك قبل التثبيت', 'أندرويد بيطلب تأكيد التثبيت منك قبل التثبيت')}
        </span>
      </p>
    </div>
  );
}
