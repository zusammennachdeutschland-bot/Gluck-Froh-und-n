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
  Loader2,
  RefreshCw,
  Smartphone
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { APP_BUILD_NUMBER, getRuntimeAppInfo } from '../shared/appVersion';
import {
  checkForAppUpdate,
  type ApkReleaseInfo
} from '../shared/appUpdate';
import {
  downloadApkFile,
  fetchApkAssetSize,
  formatDownloadSize,
  getUpdateConnectionType,
  installDownloadedApk,
  openUnknownSourcesSettings,
  readWifiOnlyUpdateSetting,
  shouldWaitForWifi,
  writeWifiOnlyUpdateSetting
} from '../shared/appUpdateInstallerPlugin';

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
  const [version, setVersion] = useState('');
  const [build, setBuild] = useState(APP_BUILD_NUMBER);
  const [phase, setPhase] = useState<Phase>('idle');
  const [latest, setLatest] = useState<ApkReleaseInfo | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  // X-P2-10: real APK size (bytes) from the release metadata; null = unknown.
  const [downloadSizeBytes, setDownloadSizeBytes] = useState<number | null>(null);
  // X-P2-10: seconds since the download started — the native plugin reports
  // no progress (see appUpdateInstallerPlugin.ts), so elapsed time + size is
  // the honest live feedback instead of a fake progress bar.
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

  // Elapsed-time ticker for the download phase only.
  useEffect(() => {
    if (phase !== 'downloading') return;
    setDownloadSeconds(0);
    const timer = setInterval(() => setDownloadSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    let isMounted = true;
    getRuntimeAppInfo().then((info) => {
      if (!isMounted) return;
      setIsNative(info.isNative);
      if (info.version) setVersion(info.version);
      if (info.build) setBuild(info.build);
    });
    return () => {
      isMounted = false;
    };
  }, []);

  // On the web version there is no APK to install.
  if (!isNative) return null;

  const currentBuildNumber = Number.parseInt(build, 10);
  const downloadSizeLabel = formatDownloadSize(downloadSizeBytes);

  const handleCheck = async () => {
    setPhase('checking');
    setErrorMessage('');
    setDownloadSizeBytes(null);
    const result = await checkForAppUpdate(
      Number.isFinite(currentBuildNumber) ? currentBuildNumber : 0
    );
    if (result.status === 'update-available') {
      setLatest(result.latest);
      setPhase('update-available');
      // X-P2-10: fetch the APK size from the release metadata (never throws).
      fetchApkAssetSize(result.latest.tag).then(setDownloadSizeBytes);
    } else if (result.status === 'up-to-date') {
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

  const handleDownloadAndInstall = async (allowCellular = false) => {
    if (!latest) return;
    if (downloaded) {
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
    // X-P2-10: if the size lookup at check time failed, try once more so the
    // downloading line can still show it; never blocks the download itself.
    if (downloadSizeBytes === null) {
      fetchApkAssetSize(latest.tag).then(setDownloadSizeBytes);
    }
    try {
      await downloadApkFile(latest.downloadUrl);
      setDownloaded(true);
      await handleInstall();
    } catch {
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

  return (
    <div className="bg-surface-hover/40 border border-surface-border rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Smartphone className="w-4 h-4 text-primary" />
        <h3 className="text-xs font-bold text-text-main">
          {_t('تحديث البرنامج', 'Update the App', 'App aktualisieren')}
        </h3>
        <span className="text-[11px] font-mono font-bold text-primary tabular-nums" dir="ltr">
          v{version || '—'} · Build #{build}
        </span>
      </div>

      <p className="text-[11px] text-text-muted font-medium leading-relaxed">
        {_t(
          'أندرويد هيطلب منك تأكيد التثبيت — التحديث مش بيتم من غير موافقتك.',
          'Android will ask you to confirm the install — the update never happens without your approval.',
          'Android fragt nach einer Bestätigung — das Update läuft nie ohne deine Zustimmung.'
        )}
      </p>

      {/* Idea 3 (2026-12-01): Wi-Fi-only downloads, default ON. */}
      <label className="flex items-center gap-2 text-[11px] font-bold text-text-main cursor-pointer select-none">
        <input
          type="checkbox"
          checked={wifiOnly}
          onChange={(e) => handleWifiOnlyToggle(e.target.checked)}
          className="w-3.5 h-3.5 rounded text-primary focus:ring-primary cursor-pointer shrink-0"
        />
        <span>
          {_t(
            'تنزيل التحديث على الواي فاي فقط',
            'Download updates on Wi-Fi only',
            'Updates nur über WLAN herunterladen'
          )}
        </span>
      </label>

      {phase === 'up-to-date' && (
        <p className="text-xs font-bold text-primary flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" />
          <span>{_t('النسخة اللي عندك هي الأحدث.', 'You already have the latest version.', 'Du hast bereits die neueste Version.')}</span>
        </p>
      )}

      {phase === 'update-available' && latest && (
        <p className="text-xs font-bold text-text-main">
          {_t(
            // X-P2-9: show the APK run number (e.g. 462), NOT the Android
            // numeric version (e.g. 762 = 300 + 462) — "Build #" means the run.
            `في نسخة جديدة (Build #${latest.runNumber})${downloadSizeLabel ? ` — حجمها ${downloadSizeLabel}` : ''}.`,
            `A new version is available (Build #${latest.runNumber})${downloadSizeLabel ? ` — ${downloadSizeLabel}` : ''}.`,
            `Eine neue Version ist verfügbar (Build #${latest.runNumber})${downloadSizeLabel ? ` — ${downloadSizeLabel}` : ''}.`
          )}
        </p>
      )}

      {phase === 'downloading' && (
        <div className="space-y-1">
          <p className="text-xs font-bold text-text-main flex items-center gap-1.5">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>{_t('جارٍ تنزيل التحديث…', 'Downloading the update…', 'Update wird heruntergeladen…')}</span>
          </p>
          <p className="text-[11px] font-medium text-text-muted" dir="auto">
            {downloadSizeLabel ? `${downloadSizeLabel} · ` : ''}
            {_t(`مرّ ${downloadSeconds} ث`, `${downloadSeconds}s elapsed`, `${downloadSeconds} s vergangen`)}
          </p>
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
              className="w-full min-h-[42px] py-2.5 px-3 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{_t('إعادة التحقق من الشبكة', 'Check Network Again', 'Netzwerk erneut prüfen')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadAndInstall(true)}
              className="w-full min-h-[42px] py-2.5 px-3 bg-primary-soft hover:bg-primary/20 text-primary border border-primary-border rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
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
            className="w-full min-h-[42px] py-2.5 px-3 bg-primary-soft hover:bg-primary/20 text-primary border border-primary-border rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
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
            className="w-full min-h-[42px] py-2.5 px-3 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {phase === 'checking' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>
              {phase === 'checking'
                ? _t('جارٍ التحقق…', 'Checking…', 'Wird geprüft…')
                : phase === 'up-to-date'
                  ? _t('إعادة التحقق', 'Check Again', 'Erneut prüfen')
                  : _t('التحقق من وجود تحديث', 'Check for Updates', 'Nach Updates suchen')}
            </span>
          </button>
        )}

        {(phase === 'update-available' || (phase === 'needs-permission' && downloaded)) && (
          <button
            type="button"
            // Arrow wrapper on purpose: passing handleDownloadAndInstall
            // directly would feed the click event in as `allowCellular`
            // and silently bypass the Wi-Fi-only gate.
            onClick={() => void handleDownloadAndInstall()}
            className="w-full min-h-[42px] py-2.5 px-3 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {downloaded
                ? _t('تثبيت التحديث', 'Install the Update', 'Update installieren')
                : _t('تنزيل وتثبيت', 'Download & Install', 'Herunterladen & installieren')}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
