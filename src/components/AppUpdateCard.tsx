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
  installDownloadedApk,
  openUnknownSourcesSettings
} from '../shared/appUpdateInstallerPlugin';

type Phase =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'update-available'
  | 'downloading'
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

  const handleCheck = async () => {
    setPhase('checking');
    setErrorMessage('');
    const result = await checkForAppUpdate(
      Number.isFinite(currentBuildNumber) ? currentBuildNumber : 0
    );
    if (result.status === 'update-available') {
      setLatest(result.latest);
      setPhase('update-available');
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

  const handleDownloadAndInstall = async () => {
    if (!latest) return;
    if (downloaded) {
      await handleInstall();
      return;
    }
    setPhase('downloading');
    setErrorMessage('');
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

      {phase === 'up-to-date' && (
        <p className="text-xs font-bold text-primary flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" />
          <span>{_t('النسخة اللي عندك هي الأحدث.', 'You already have the latest version.', 'Du hast bereits die neueste Version.')}</span>
        </p>
      )}

      {phase === 'update-available' && latest && (
        <p className="text-xs font-bold text-text-main">
          {_t(
            `في نسخة جديدة (Build #${latest.versionCode}).`,
            `A new version is available (Build #${latest.versionCode}).`,
            `Eine neue Version ist verfügbar (Build #${latest.versionCode}).`
          )}
        </p>
      )}

      {phase === 'downloading' && (
        <p className="text-xs font-bold text-text-main flex items-center gap-1.5">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{_t('جارٍ تنزيل التحديث…', 'Downloading the update…', 'Update wird heruntergeladen…')}</span>
        </p>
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
        {phase !== 'update-available' && phase !== 'downloading' && phase !== 'needs-permission' && (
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
            onClick={handleDownloadAndInstall}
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
