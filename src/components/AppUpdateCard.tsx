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
 * under the button.
 *
 * Review21 partial closed: on the Vercel web/PC version the card used
 * to render NOTHING (About had no update surface at all there). Web
 * now gets the same card shell with the running build and one honest
 * action — reload the page to pick up the latest deployment (the
 * service worker caches no fetch responses, so a reload really does
 * fetch the fresh index/assets). No APK/OTA buttons on web: there is
 * nothing to install, and claiming an in-page update check we cannot
 * verify (no running-bundle sha on web) would be a fake verdict.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  RefreshCw,
  Smartphone,
  X,
  Zap
} from 'lucide-react';
import { useApp } from '../context/AppContext';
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
  getNativeConnectionType,
  installDownloadedApk,
  isDownloadCancelledError,
  openUnknownSourcesSettings,
  readWifiOnlyUpdateSetting,
  isReadyApkForRelease,
  isReadyApkFileGoneError,
  readReadyApkRecord,
  resolveDownloadTotal,
  shouldWaitForWifi,
  watchWifiOnlyDuringDownload,
  writeReadyApkRecord,
  subscribeApkDownloadProgress,
  writeWifiOnlyUpdateSetting
} from '../shared/appUpdateInstallerPlugin';
import { applyPendingOta, getOtaDiagnostic, getOtaDownloadState, getPendingOta, initOtaUpdates, otaProgressStage, OTA_PROGRESS_EVENT, OTA_READY_EVENT, reconcilePendingOtaFromDevice, type OtaDiagnostic, type OtaDownloadState } from '../shared/otaUpdate';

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
  // Tri-state: null = platform not resolved yet. Defaulting to false
  // flashed the web card on Android before getRuntimeAppInfo landed.
  const [isNative, setIsNative] = useState<boolean | null>(null);
  const [build, setBuild] = useState(APP_BUILD_NUMBER);
  const [phase, setPhase] = useState<Phase>('idle');
  const [latest, setLatest] = useState<ApkReleaseInfo | null>(null);
  // S8-30: the downloaded APK is bound to its release tag — a bare
  // boolean let a later check install the previous version's file.
  const [downloadedTag, setDownloadedTag] = useState<string | null>(null);
  const wifiViolationRef = useRef(false);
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
  // R15-10: cached APK file deleted/changed — ready record dropped,
  // next tap downloads again instead of looping on install.
  const [readyApkGoneNote, setReadyApkGoneNote] = useState(false);
  // X-P2-10: seconds since the download started — shown next to the
  // progress % (or on its own while the total is unknown).
  const [downloadSeconds, setDownloadSeconds] = useState(0);
  // Idea 3 (2026-12-01): "Download update on Wi-Fi only" — DEFAULT ON
  // (persisted in localStorage as dl_update_wifi_only; only an explicit
  // 'false' turns it off). On mobile data the download waits instead of
  // eating the data plan.
  const [wifiOnly, setWifiOnly] = useState<boolean>(() => readWifiOnlyUpdateSetting());
  // Army29 #8: persist-failure booleans were discarded — warn that
  // the value may not survive restart (storage essentially full).
  const [persistFailed, setPersistFailed] = useState(false);
  // R20-fix3 (army17 #3): synchronous double-tap guards. otaBusy/
  // apkBusy derive from state set only after an await (reconcile /
  // connection check), so a rapid double-tap passed the aria-disabled
  // guard twice — spurious apply-failed error / DOWNLOAD_IN_PROGRESS
  // flash while the first action was still running.
  const otaActionRef = useRef(false);
  const apkActionRef = useRef(false);
  // FIX165-F (review08 P3-1): generation of the latest APK check, so
  // a slow size reply from an earlier check cannot overwrite the
  // current release's size (stale expectedBytes rejected a correct
  // APK as DOWNLOAD_INCOMPLETE).
  const apkCheckGenRef = useRef(0);
  // FIX165-F: Cancel tapped while the pre-download size fetch is
  // still in flight (no native download to cancel yet) — honoured
  // right after the fetch instead of starting the download anyway.
  const apkCancelRef = useRef(false);
  const toggleWifiOnly = () => {
    const next = !wifiOnly;
    // R20-sync7: session memory in the plugin makes OTA agree even if
    // persistence fails; read back so the toggle never lies.
    setPersistFailed(!writeWifiOnlyUpdateSetting(next));
    setWifiOnly(readWifiOnlyUpdateSetting());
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
  const [otaDl, setOtaDl] = useState<OtaDownloadState>(() => getOtaDownloadState());
  useEffect(() => {
    const sync = () => { setOtaDl(getOtaDownloadState()); setOtaDiag(getOtaDiagnostic()); };
    window.addEventListener(OTA_PROGRESS_EVENT, sync);
    window.addEventListener(OTA_READY_EVENT, sync);
    return () => { window.removeEventListener(OTA_PROGRESS_EVENT, sync); window.removeEventListener(OTA_READY_EVENT, sync); };
  }, []);
  const [otaApplying, setOtaApplying] = useState(false);
  // Persisted ready bundle (survives restart): button/line read this,
  // not only in-memory download phase (2026-12-13).
  const [otaPending, setOtaPending] = useState(() => getPendingOta());
  const [otaApplyError, setOtaApplyError] = useState('');
  useEffect(() => {
    const syncPending = () => setOtaPending(getPendingOta());
    window.addEventListener(OTA_PROGRESS_EVENT, syncPending);
    window.addEventListener(OTA_READY_EVENT, syncPending);
    // Ready-state heal (2026-12-15): a bundle downloaded to 100%
    // whose ready record was never written must still show Apply
    // when About opens — reconcile from the device bundle list.
    void reconcilePendingOtaFromDevice().then(syncPending).catch(() => {});
    return () => { window.removeEventListener(OTA_PROGRESS_EVENT, syncPending); window.removeEventListener(OTA_READY_EVENT, syncPending); };
  }, []);
  // Download hit 100% but no pending record yet: reconcile now
  // instead of leaving a full bar with no install button.
  useEffect(() => {
    if (otaDl.percent !== null && otaDl.percent >= 100 && !otaPending) {
      void reconcilePendingOtaFromDevice(otaDl.version).then(() => setOtaPending(getPendingOta())).catch(() => {});
    }
  }, [otaDl.percent, otaDl.version, otaPending]);
  // Pass7 P3-2: aria-disabled + guard, never `disabled` — disabling
  // the focused button on activation dropped keyboard/SR focus to
  // <body> for the whole check/download.
  const otaBusy = otaApplying || (otaChecking && !otaPending && otaDl.phase !== 'ready'
    && !(otaDl.percent !== null && otaDl.percent >= 100));
  const handleOtaCheckInner = async () => {
    if (otaBusy) return;
    // Heal a 100%-downloaded bundle with no ready record first, so
    // this tap applies it instead of starting another download.
    await reconcilePendingOtaFromDevice().catch(() => null);
    setOtaPending(getPendingOta());
    if (getPendingOta()) {
      setOtaApplying(true); setOtaApplyError('');
      const ok = await applyPendingOta();
      setOtaApplying(false);
      if (!ok && !getPendingOta()) {
        // Stale bundle (downloaded before a newer APK, which deleted
        // it natively) was discarded — not a retryable failure. Say so
        // and check fresh instead of looping on a dead bundle.
        setOtaApplyError(_t('الحزمة القديمة اتشالت — بفحص أحدث نسخة دلوقتي.', 'The old bundle was removed — checking for the latest version now.', 'Das alte Paket wurde entfernt — prüfe jetzt die neueste Version.'));
        setOtaChecking(true);
        try { await initOtaUpdates(true); } catch {}
        setOtaChecking(false);
        // Build #987 loop (2026-12-18): the fresh check proved the
        // running build is current, but the "old bundle removed —
        // checking" line stayed on screen forever next to the
        // up-to-date line, reading as a loop. Clear it once the
        // check it announced has actually completed up-to-date.
        if (getOtaDownloadState().phase === 'up-to-date') setOtaApplyError('');
      } else if (!ok) setOtaApplyError(_t('فشل تطبيق التحديث الأونلاين — الحزمة لسه جاهزة، دوس «طبّق الأونلاين» تاني.', 'Applying the online update failed — the bundle is still ready, tap “Apply online update” again.', 'Online-Update konnte nicht angewendet werden — das Paket ist noch bereit, bitte erneut tippen.'));
      try { setOtaDiag(getOtaDiagnostic()); setOtaDl(getOtaDownloadState()); setOtaPending(getPendingOta()); } catch {}
      return;
    }
    setOtaChecking(true);
    // A fresh check supersedes any stale apply error line.
    setOtaApplyError('');
    try { await initOtaUpdates(true); } catch {}
    try { setOtaDiag(getOtaDiagnostic()); setOtaDl(getOtaDownloadState()); setOtaPending(getPendingOta()); } catch {}
    setOtaChecking(false);
  };
  const handleOtaCheck = async () => {
    if (otaActionRef.current) return;
    otaActionRef.current = true;
    try { await handleOtaCheckInner(); } finally { otaActionRef.current = false; }
  };

  // Platform unresolved: render nothing rather than flashing the
  // wrong card (web card on Android / native card on PC).
  if (isNative === null) return null;

  // Vercel web / PC: no APK to install and no OTA bundle to apply —
  // the deployment IS the update. Show the running build and the one
  // real action (reload), compact, same shell as the native card.
  if (!isNative) {
    return (
      <div className="bg-surface-hover/40 border border-surface-border rounded-2xl p-4 space-y-3">
        <div>
          <p className="text-sm font-black text-text-main flex items-center gap-2" dir="auto">
            <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-emerald-500" />
            <span dir="ltr">Web · Build #{build}</span>
            <span className="text-text-muted font-bold">
              · {_t('نسخة الكمبيوتر (Vercel)', 'PC version (Vercel)', 'PC-Version (Vercel)')}
            </span>
          </p>
          <p className="text-[11px] font-medium text-text-muted mt-1" dir="auto">
            {_t(
              'نسخة الويب بتتحدث مع كل نشر جديد — دوس «تحديث الصفحة» عشان تجيب أحدث نسخة دلوقتي. تحديث APK والأونلاين دول للموبايل بس.',
              'The web version updates with every new deployment — tap “Reload page” to get the latest now. APK and online updates are phone-only.',
              'Die Web-Version aktualisiert sich mit jeder neuen Bereitstellung — „Seite neu laden“ holt die neueste. APK- und Online-Updates sind nur fürs Handy.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-full min-h-[52px] py-3 px-3 bg-primary hover:bg-primary-hover text-primary-fg rounded-2xl font-black text-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4 shrink-0" />
          <span>{_t('تحديث الصفحة', 'Reload page', 'Seite neu laden')}</span>
        </button>
      </div>
    );
  }

  // R43: Arabic/fullwidth build digits parseInt NaN -> build 0.
  const currentBuildNumber = (() => {
    const t = String(build ?? '').normalize('NFKC').trim()
      .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
        (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
    return /^\d+$/.test(t) ? Number(t) : NaN;
  })();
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
    ? (computeDownloadPercent(downloadProgress.percent, 100) !== null // R43 shape/clamp
        ? computeDownloadPercent(downloadProgress.percent, 100)
        : computeDownloadPercent(downloadProgress.bytes, effectiveTotalBytes))
    : null;

  const handleCheckInner = async () => {
    const checkGen = ++apkCheckGenRef.current;
    setPhase('checking');
    setErrorMessage('');
    setDownloadCancelledNote(false);
    setReadyApkGoneNote(false);
    setDownloadSizeBytes(null);
    const result = await checkForAppUpdate(
      Number.isFinite(currentBuildNumber) ? currentBuildNumber : 0
    );
    if (result.status === 'update-available') {
      // R14-42: a ready APK from before a restart is reused, not
      // redownloaded — only when tag/size/hash all match this release.
      const ready = readReadyApkRecord();
      if (isReadyApkForRelease(ready, result.latest)) {
        setDownloadedTag(result.latest.tag);
        setDownloadSizeBytes(ready!.bytes);
      } else {
        if (ready && ready.tag !== result.latest.tag) writeReadyApkRecord(null);
        if (downloadedTag !== result.latest.tag) setDownloadedTag(null);
        const sizeTag = result.latest.tag;
        void fetchApkAssetSize(sizeTag).then((size) => {
          if (apkCheckGenRef.current === checkGen) setDownloadSizeBytes(size);
        });
      }
      setLatest(result.latest);
      setPhase('update-available');
    } else if (result.status === 'up-to-date') {
      setDownloadedTag(null);
      writeReadyApkRecord(null);
      setLatest(result.latest);
      setPhase('up-to-date');
    } else if (result.status === 'check-incomplete') {
      // Cross-fix P3-8: page cap hit — never claim up-to-date.
      setErrorMessage(_t('تعذّر التأكد من أحدث نسخة — جرّب تاني.', 'Could not verify the latest version — try again.', 'Neueste Version konnte nicht geprüft werden — bitte erneut versuchen.'));
      setPhase('error');
    } else {
      setErrorMessage(
        result.message === 'rate-limit'
          ? _t('النت شغال — GitHub وصل لحد الفحص المؤقت، جرّب كمان شوية.', 'Internet is fine — GitHub hit its temporary check limit, try again later.', 'Internet läuft — GitHub hat sein Prüflimit erreicht, bitte später erneut versuchen.')
          : _t('تعذّر الوصول لخادم التحديث — جرّب تاني.', 'The update server could not be reached — try again.', 'Update-Server nicht erreichbar — bitte erneut versuchen.')
      );
      setPhase('error');
    }
  };

  const handleInstall = async () => {
    try {
      const ready = readReadyApkRecord();
      const res = await installDownloadedApk(
        ready && latest && ready.tag === latest.tag
          ? { bytes: ready.bytes, sha256: ready.sha256 }
          : { bytes: downloadSizeBytes, sha256: latest?.sha256 }
      );
      if (res.needsUnknownSourcesPermission) {
        setPhase('needs-permission');
      } else if (res.started) {
        setPhase('install-started');
      } else {
        // Neither started nor permission: do not sit in a dead phase
        // whose only tap retries the same install forever.
        setErrorMessage(
          _t(
            'تعذّر فتح شاشة التثبيت — جرّب تاني.',
            'Could not open the install screen — please try again.',
            'Der Installationsbildschirm konnte nicht geöffnet werden — bitte erneut versuchen.'
          )
        );
        setPhase('error');
      }
    } catch (err) {
      // R15-10: the downloaded file is gone/changed (cache cleared).
      // Drop the ready record + tag so the button offers Download
      // again; keeping them looped check->install->fail forever.
      if (isReadyApkFileGoneError(err)) {
        writeReadyApkRecord(null);
        setDownloadedTag(null);
        setReadyApkGoneNote(true);
        setErrorMessage('');
        setPhase(latest ? 'update-available' : 'idle');
        return;
      }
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
    apkCancelRef.current = true;
    await cancelApkDownload();
  };

  const handleCheck = async () => {
    if (apkActionRef.current) return;
    apkActionRef.current = true;
    try { await handleCheckInner(); } finally { apkActionRef.current = false; }
  };

  const handleDownloadAndInstallInner = async (allowCellular = false) => {
    if (!latest) return;
    if (downloadedTag === latest.tag) {
      await handleInstall();
      return;
    }
    // Idea 3: Wi-Fi-only (default ON) — on mobile data the download waits
    // instead of downloading. `allowCellular` is the explicit one-time
    // "download on mobile data anyway" override; it never changes the
    // saved option. Anything not positively Wi-Fi/ethernet waits (P3-43).
    if (!allowCellular && shouldWaitForWifi(wifiOnly, await getNativeConnectionType())) {
      setPhase('waiting-wifi');
      return;
    }
    setPhase('downloading');
    setErrorMessage('');
    setDownloadCancelledNote(false);
    setReadyApkGoneNote(false);
    // FIX165-F (review08 P3-1): start the Wi-Fi watch BEFORE the
    // size fetch — the fetch ran after the Wi-Fi gate with no watch,
    // so a drop to cellular in that window used mobile data despite
    // Wi-Fi-only (and a hung fetch wedged the card; the fetch now
    // times out in fetchApkAssetSize).
    wifiViolationRef.current = false;
    apkCancelRef.current = false;
    const stopWifiWatch = watchWifiOnlyDuringDownload(wifiOnly, allowCellular, () => {
      wifiViolationRef.current = true;
      void cancelApkDownload();
    });
    try {
      // X-P2-10: if the size lookup at check time failed, try once more so the
      // downloading line can still show it; never blocks the download itself.
      let expectedBytes = downloadSizeBytes;
      if (expectedBytes === null) {
        expectedBytes = await fetchApkAssetSize(latest.tag);
        setDownloadSizeBytes(expectedBytes);
      }
      if (apkCancelRef.current) {
        setDownloadProgress(null);
        setDownloadCancelledNote(true);
        setPhase('update-available');
        return;
      }
      if (wifiViolationRef.current) {
        // Dropped to mobile data during the size fetch — wait for
        // Wi-Fi instead of starting the APK download on cellular.
        setDownloadProgress(null);
        setPhase('waiting-wifi');
        return;
      }
      const res = await downloadApkFile(latest.downloadUrl, expectedBytes ?? latest.sizeBytes, latest.sha256);
      // R20-fix3 (army17 #2): branch on the write boolean — a
      // record that did not persist means a restart before
      // installing redownloads; warn instead of staying silent.
      // (The old void readReadyApkRecord() proved nothing: session
      // memory was set before the storage attempt.) Install below
      // still proceeds this session either way.
      setPersistFailed(!writeReadyApkRecord({
        tag: latest.tag,
        versionCode: latest.versionCode,
        bytes: res.bytes,
        sha256: res.sha256 || latest.sha256 || null
      }));
      setDownloadedTag(latest.tag);
      await handleInstall();
    } catch (err) {
      if (wifiViolationRef.current) {
        // R14-43: connection dropped to mobile data mid-download.
        setDownloadProgress(null);
        setPhase('waiting-wifi');
        return;
      }
      // X-P2-10: a user cancel is not a failure — back to update-available
      // with a short note, ready to retry. Anything else is a real error.
      if (isDownloadCancelledError(err)) {
        // R19-23: a cancelled re-download no longer destroys the
        // ready APK (native temp file) — keep it installable.
        const ready = readReadyApkRecord();
        setDownloadedTag(ready && ready.tag === latest.tag ? ready.tag : null);
        setDownloadProgress(null);
        setDownloadCancelledNote(true);
        setPhase('update-available');
        return;
      }
      // R19-23: same for a failed re-download — the ready record
      // still names an intact file.
      const readyAfterFailure = readReadyApkRecord();
      if (readyAfterFailure && readyAfterFailure.tag === latest.tag) {
        setDownloadedTag(readyAfterFailure.tag);
      }
      setErrorMessage(
        _t(
          'تعذّر تنزيل التحديث — اتأكد من النت وجرّب تاني.',
          'The update could not be downloaded — check your connection and try again.',
          'Das Update konnte nicht heruntergeladen werden — bitte Verbindung prüfen und erneut versuchen.'
        )
      );
      setPhase('error');
    } finally {
      stopWifiWatch();
    }
  };
  const handleDownloadAndInstall = async (allowCellular = false) => {
    if (apkActionRef.current) return;
    apkActionRef.current = true;
    try { await handleDownloadAndInstallInner(allowCellular); } finally { apkActionRef.current = false; }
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

  // Two buttons only (Abdo 2026-12-12): Online-Update + APK-Update.
  // Everything else is plain info text — no Diagnose, no boxes,
  // single language (the app language via _t).
  const apkBusy = phase === 'checking' || phase === 'downloading';
  const apkLabel =
    phase === 'checking'
      ? _t('جارٍ التحقق…', 'Checking…', 'Wird geprüft…')
      : phase === 'downloading'
        ? _t('جارٍ التنزيل…', 'Downloading…', 'Wird geladen…')
        : phase === 'update-available' || (phase === 'needs-permission' && downloadedTag !== null && downloadedTag === latest?.tag)
          ? downloadedTag !== null && downloadedTag === latest?.tag
            ? _t('تثبيت APK', 'Install APK', 'APK installieren')
            : _t('تنزيل APK', 'Download APK', 'APK laden')
          : 'APK-Update';
  const handleApkButton = () => {
    if (apkBusy) return; // pass7 P3-2 guard (aria-disabled below)
    if (phase === 'update-available' || (phase === 'needs-permission' && downloadedTag !== null && downloadedTag === latest?.tag)) {
      void handleDownloadAndInstall();
    } else {
      void handleCheck();
    }
  };
  // Problem 17 (2026-12-14): idle/checking used to fall through to
  // "محدث / up to date" before any check had run. Only a completed
  // up-to-date check may claim that.
  const statusText =
    phase === 'update-available' && latest
      ? _t(`في نسخة جديدة (Build #${latest.versionCode})`, `New version (Build #${latest.versionCode})`, `Neue Version (Build #${latest.versionCode})`)
      : phase === 'error'
        ? _t('تعذّر الفحص', 'Check failed', 'Prüfung fehlgeschlagen')
        : phase === 'up-to-date'
          ? _t('محدث', 'up to date', 'aktuell')
          : phase === 'downloading'
            ? _t('جارٍ التنزيل…', 'Downloading…', 'Wird geladen…')
            : phase === 'waiting-wifi'
              ? _t('مستني واي فاي', 'waiting for Wi-Fi', 'wartet auf WLAN')
              : phase === 'checking'
                ? _t('جارٍ التحقق…', 'Checking…', 'Wird geprüft…')
                : _t('لم يتم الفحص بعد', 'Not checked yet', 'Noch nicht geprüft');
  // ONE online line only (Abdo 2026-12-12: "في 2 ليه… امسح اللي تحت"):
  // ready/downloading describe the incoming version, otherwise the
  // current one. The apply control lives here in About only.
  const otaLine =
    (otaPending || otaDl.phase === 'ready')
      ? `${_t('النسخة الأونلاين', 'Online version', 'Online-Version')}: ${(otaPending?.version ?? otaDl.version)?.slice(0, 8) ?? '—'} · ${_t('جاهزة — دوس «طبّق الأونلاين»', 'ready — tap “Apply online update”', 'bereit — „Online-Update anwenden“ tippen')}${(otaPending?.sizeBytes ?? otaDl.sizeBytes) ? ` · ${formatDownloadSize((otaPending?.sizeBytes ?? otaDl.sizeBytes) as number)}` : ''}`
      : otaDl.phase === 'downloading'
        // Stage wording (Abdo 2026-12-16: "ليه بيقف عند 70%… بيقول
        // 4 ميجا ويحمل 3 وشوية"): the plugin clamps download progress
        // at 70% while the last part still downloads, then unzips at
        // 75–90% — say which stage it is in instead of a bare percent.
        ? (() => {
            const stage = otaProgressStage(otaDl.percent);
            const ver = otaDl.version ? ` · ${otaDl.version.slice(0, 8)}` : '';
            const pct = otaDl.percent !== null ? ` · ${otaDl.percent}%` : '';
            if (stage === 'downloading-tail') return `${_t('بينزّل آخر جزء من التحديث — النسبة بتقف عند 70% لحد ما التنزيل يخلص، وبعدين يفك ويثبّت', 'Downloading the last part — the percent stays at 70% until the download finishes, then it unpacks and installs', 'Letzter Teil wird geladen — die Prozentzahl bleibt bei 70%, bis der Download fertig ist, dann wird entpackt und installiert')}${ver}${otaDl.sizeBytes ? ` · ${formatDownloadSize(otaDl.sizeBytes)}` : ''}`;
            if (stage === 'unpacking') return `${_t('التنزيل خلص — بيفك التحديث ويثبّته', 'Download finished — unpacking and installing the update', 'Download fertig — Update wird entpackt und installiert')}${ver}${pct}`;
            if (stage === 'finishing') return `${_t('بيجهّز التحديث للتطبيق', 'Preparing the update to apply', 'Update wird zum Anwenden vorbereitet')}${ver}${pct}`;
            return `${_t('بينزّل التحديث الأونلاين', 'Downloading the online update', 'Online-Update wird heruntergeladen')}${ver}${otaDl.downloadedBytes !== null && otaDl.sizeBytes ? ` · ${formatDownloadSize(otaDl.downloadedBytes)} / ${formatDownloadSize(otaDl.sizeBytes)}` : otaDl.sizeBytes ? ` · ${formatDownloadSize(otaDl.sizeBytes)}` : ''}${pct}`;
          })()
        : `${_t('النسخة الشغالة', 'Current version', 'Aktuelle Version')}: ${otaDiag?.version ?? '—'} · ${otaDl.phase === 'error' ? _t('تعذّر فحص الأونلاين', 'online check failed', 'Online-Prüfung fehlgeschlagen') : otaDl.phase === 'wifi-wait' ? _t('مستني واي فاي', 'waiting for Wi-Fi', 'wartet auf WLAN') : otaDl.phase === 'up-to-date' ? _t('محدث', 'up to date', 'aktuell') : otaDl.phase === 'checking' || otaChecking ? _t('جارٍ التحقق…', 'Checking…', 'Wird geprüft…') : _t('لم يتم الفحص بعد', 'Not checked yet', 'Noch nicht geprüft')}`;

  return (
    <div className="bg-surface-hover/40 border border-surface-border rounded-2xl p-4 space-y-3">
      <div>
        <p className="text-sm font-black text-text-main flex items-center gap-2" dir="auto">
          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${phase === 'error' ? 'bg-rose-500' : phase === 'update-available' ? 'bg-amber-500' : phase === 'up-to-date' ? 'bg-emerald-500' : 'bg-surface-border'}`} />
          <span dir="ltr">APK · Build #{build}</span>
          <span className="text-text-muted font-bold">· {statusText}</span>
        </p>
        <p className="text-[11px] font-medium text-text-muted mt-1" dir="auto">{otaLine}</p>
        {(otaApplyError || otaDiag?.status?.startsWith('فشل تطبيق')) && (
          <p className="text-[11px] font-bold text-rose-600 mt-1" dir="auto">{otaApplyError || _t(otaDiag.status, 'Applying the online update failed — tap “Apply online update” again.', 'Online-Update konnte nicht angewendet werden — bitte erneut tippen.')}</p>
        )}
      </div>

      {phase === 'up-to-date' && (
        <p className="text-xs font-bold text-primary flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" />
          <span>{_t('نسخة APK هي الأحدث — التحديث الأونلاين من زرار Online-Update.', 'The APK is the latest — online updates come from the Online-Update button.', 'Die APK ist aktuell — Online-Updates über die Online-Update-Taste.')}</span>
        </p>
      )}
      {phase === 'update-available' && readyApkGoneNote && (
        <p className="text-[11px] font-medium text-text-muted">
          {_t('ملف التحديث اللي اتنزّل اتمسح — دوس تنزيل APK عشان ينزّل تاني.', 'The downloaded update file was deleted — tap Download APK to fetch it again.', 'Die geladene Update-Datei wurde gelöscht — bitte APK erneut laden.')}
        </p>
      )}
      {phase === 'update-available' && downloadCancelledNote && (
        <p className="text-[11px] font-medium text-text-muted">
          {_t('تم إلغاء التنزيل — يمكنك إعادة المحاولة في أي وقت.', 'Download cancelled — you can retry any time.', 'Download abgebrochen — du kannst es jederzeit erneut versuchen.')}
        </p>
      )}

      {phase === 'downloading' && (
        <div className="space-y-2">
          <div
            className="h-2.5 rounded-full bg-surface-border overflow-hidden"
            role="progressbar"
            {...(downloadPercent !== null
              ? { 'aria-valuenow': downloadPercent, 'aria-valuemin': 0, 'aria-valuemax': 100 }
              : { 'aria-label': _t('جارٍ تنزيل التحديث', 'Downloading the update', 'Update wird heruntergeladen') })}
          >
            {downloadPercent !== null ? (
              <div className="h-full bg-primary rounded-full transition-all duration-300" style={{ width: `${downloadPercent}%` }} />
            ) : (
              <div className="h-full w-full bg-primary/60 rounded-full animate-pulse motion-reduce:animate-none" />
            )}
          </div>
          <p className="text-[11px] font-medium text-text-muted" dir="auto">
            {downloadPercent !== null && effectiveTotalLabel
              ? `${downloadedLabel} / ${effectiveTotalLabel} · ${downloadPercent}% · ${downloadSeconds}s`
              : `${downloadedLabel} · ${downloadSeconds}s`}
          </p>
          <button
            type="button"
            onClick={() => void handleCancelDownload()}
            className="min-h-[44px] py-2 px-3 text-primary font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>{_t('إلغاء التنزيل', 'Cancel Download', 'Download abbrechen')}</span>
          </button>
        </div>
      )}

      {phase === 'waiting-wifi' && (
        <div className="space-y-1">
          <p className="text-xs font-bold text-amber-600 flex items-start gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{_t('أنت على بيانات الهاتف — التنزيل مستنّي الواي فاي.', 'You are on mobile data — the download is waiting for Wi-Fi.', 'Du bist in einem Mobilfunknetz — der Download wartet auf WLAN.')}</span>
          </p>
          <div className="flex gap-4">
            <button type="button" onClick={() => void handleDownloadAndInstall()} className="min-h-[44px] text-primary font-bold text-xs flex items-center gap-1.5 cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{_t('إعادة التحقق', 'Check Again', 'Erneut prüfen')}</span>
            </button>
            <button type="button" onClick={() => void handleDownloadAndInstall(true)} className="min-h-[44px] text-primary font-bold text-xs flex items-center gap-1.5 cursor-pointer">
              <Download className="w-3.5 h-3.5" />
              <span>{_t('تنزيل على بيانات الهاتف', 'Download on Mobile Data', 'Über Mobilfunkdaten laden')}</span>
            </button>
          </div>
        </div>
      )}

      {phase === 'install-started' && (
        <p className="text-xs font-bold text-primary flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" />
          <span>{_t('اتفتحت شاشة التثبيت — كمّل من أندرويد.', 'The install screen is open — continue on Android.', 'Der Installationsbildschirm ist offen — bitte auf Android fortfahren.')}</span>
        </p>
      )}

      {phase === 'needs-permission' && (
        <div className="space-y-1">
          <p className="text-xs font-bold text-amber-600 flex items-start gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{_t('أندرويد محتاج إذن التثبيت من التطبيق ده الأول.', 'Android needs install permission for this app first.', 'Android braucht zuerst die Installationsberechtigung für diese App.')}</span>
          </p>
          <button type="button" onClick={handleOpenSettings} className="min-h-[44px] text-primary font-bold text-xs flex items-center gap-1.5 cursor-pointer">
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


      {persistFailed && (
        <p className="text-xs font-bold text-rose-600">
          {_t('مساحة التخزين مليانة — ده ممكن ميتحفظش بعد قفل البرنامج، والتحديث ممكن يتحمّل من جديد', 'Storage is full — this may not survive a restart, and the update may download again', 'Speicher voll — bleibt evtl. nicht gespeichert, das Update lädt evtl. erneut')}
        </p>
      )}
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-bold text-text-main">{_t('التحميل على الواي فاي فقط', 'Download on Wi-Fi only', 'Nur über WLAN laden')}</span>
        <button
          type="button"
          role="switch"
          aria-checked={wifiOnly}
          aria-label={_t('التحميل على الواي فاي فقط', 'Download on Wi-Fi only', 'Nur über WLAN laden')}
          onClick={toggleWifiOnly}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 cursor-pointer bg-transparent border-0 p-0"
        >
          <span className={`relative w-11 h-6 rounded-full transition-colors ${wifiOnly ? 'bg-primary' : 'bg-surface-border'}`}>
            <span className="absolute top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-white shadow transition-all" style={wifiOnly ? { insetInlineEnd: 2 } : { insetInlineStart: 2 }} />
          </span>
        </button>
      </div>

      {otaDl.phase === 'downloading' && (
        <div className="h-2.5 rounded-full bg-surface-border overflow-hidden" role="progressbar"
          {...(otaDl.percent !== null ? { 'aria-valuenow': otaDl.percent, 'aria-valuemin': 0, 'aria-valuemax': 100 } : { 'aria-label': _t('جارٍ تنزيل التحديث الأونلاين', 'Downloading the online update', 'Online-Update wird heruntergeladen') })}>
          {otaDl.percent !== null
            ? <div className="h-full bg-primary rounded-full transition-all duration-300" style={{ width: `${otaDl.percent}%` }} />
            : <div className="h-full w-full bg-primary/60 rounded-full animate-pulse motion-reduce:animate-none" />}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handleOtaCheck}
          aria-disabled={otaBusy}
          className={`min-h-[52px] py-3 px-3 bg-primary hover:bg-primary-hover text-primary-fg rounded-2xl font-black text-sm transition-all flex items-center justify-center gap-2 ${otaBusy ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
        >
          <Zap className={`w-4 h-4 shrink-0 ${otaBusy ? 'animate-pulse motion-reduce:animate-none' : ''}`} />
          <span>{otaApplying ? _t('جارٍ التطبيق…', 'Applying…', 'Wird angewendet…') : (otaPending || otaDl.phase === 'ready' || (otaDl.percent !== null && otaDl.percent >= 100)) ? _t('طبّق الأونلاين', 'Apply online update', 'Online-Update anwenden') : otaChecking ? _t('جارٍ التحقق…', 'Checking…', 'Wird geprüft…') : 'Online-Update'}</span>
        </button>
        <button
          type="button"
          onClick={handleApkButton}
          aria-disabled={apkBusy}
          className={`min-h-[52px] py-3 px-3 bg-surface-hover hover:bg-primary-soft text-text-main border border-surface-border rounded-2xl font-black text-sm transition-all flex items-center justify-center gap-2 ${apkBusy ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
        >
          <Download className={`w-4 h-4 shrink-0 ${apkBusy ? 'animate-pulse motion-reduce:animate-none' : ''}`} />
          <span>{apkLabel}</span>
        </button>
      </div>
    </div>
  );
}
