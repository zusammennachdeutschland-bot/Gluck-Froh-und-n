/**
 * Vercel OTA live updates (2026-12-12, Abdo's request).
 *
 * The Android app is a Capacitor shell around this web bundle. Web-only
 * changes no longer need a new APK: every Vercel deploy publishes
 * /ota/manifest.json + /ota/bundle.zip (scripts/make-ota-bundle.mjs), and
 * on launch the native app compares the manifest version with the version
 * baked into the running bundle (__OTA_VERSION__, the git commit SHA).
 * A different version is downloaded (sha256-verified by the plugin),
 * queued with next(), and applied by reloading — only while the app has
 * just started, so a lesson in progress is never interrupted; otherwise
 * it applies on the next launch/background.
 *
 * Safety:
 * - notifyAppReady() is confirmed only AFTER the first render paints
 *   (otaReady.ts, problem 4); if a new bundle fails to boot,
 *   @capgo/capacitor-updater rolls back to the previous bundle
 *   (or the APK's bundled one) automatically.
 * - Offline / fetch failure: silently keep running the current bundle.
 * - A version that was applied but never confirmed ready is not retried
 *   in a loop (localStorage guard).
 * - The existing Wi-Fi-only update setting is honoured.
 * - APK updates (GitHub releases) remain for native changes only.
 */
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
// Same live portal domain as DEFAULT_VERCEL_DOMAIN in firebaseCloudSync.ts
// (duplicated to keep Firebase out of the boot path).
const DEFAULT_VERCEL_DOMAIN = 'https://gluck-froh-und-n-br5l.vercel.app';
import {
  getNativeConnectionType,
  onWifiConnected,
  readWifiOnlyUpdateSetting,
  shouldWaitForWifi,
  watchWifiOnlyDuringDownload,
  WIFI_ONLY_CHANGED_EVENT,
} from './appUpdateInstallerPlugin';
import { confirmOtaReadyAfterFirstRender } from './otaReady';

declare const __OTA_VERSION__: string | undefined;
declare const __APP_BUILD_TIME__: string | undefined;

// NOTE (problem 4): readiness is NOT confirmed at module load — that
// marked crash-on-boot bundles ready and defeated rollback. main.tsx
// confirms after first render via confirmOtaReadyAfterFirstRender();
// initOtaUpdates below joins the same confirmation for bookkeeping.

// Primary OTA host: GitHub rolling release `ota-latest` (2026-12-12,
// Abdo's choice — no Vercel daily deploy limit). The manifest is a
// release ASSET (manifest.json) fetched from the direct download URL:
// api.github.com unauthenticated is capped at 60 req/hour/IP, and with
// frequent boot+manual checks (plus the APK check on the same API) the
// cap was hit on 2026-12-12 — the check then fell back to the stale
// Vercel manifest and reported "up to date", so the new OTA never
// arrived. The asset URL has no such cap; it is read through native
// CapacitorHttp because release-assets sends no CORS headers. The API
// (release body) and Vercel remain fallbacks.
export const OTA_GITHUB_MANIFEST_URL =
  'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/ota-latest/manifest.json';
export const OTA_GITHUB_API_URL =
  'https://api.github.com/repos/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/tags/ota-latest';
export const OTA_GITHUB_BUNDLE_URL =
  'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/ota-latest/bundle.zip';
export const OTA_MANIFEST_URL = `${DEFAULT_VERCEL_DOMAIN}/ota/manifest.json`;
export const OTA_BUNDLE_URL = `${DEFAULT_VERCEL_DOMAIN}/ota/bundle.zip`;
const PENDING_KEY = 'dl_ota_pending_version';
const READY_KEY = 'dl_ota_ready_bundle';
export const OTA_READY_EVENT = 'gluck-ota-ready';
export const OTA_PROGRESS_EVENT = 'gluck-ota-progress';
const FAILED_KEY = 'dl_ota_failed_version';
/** R13-46: {version,count} of apply attempts that rolled back. */
const ROLLBACK_ATTEMPTS_KEY = 'dl_ota_rollback_attempts';
/** R16-9: {version,id,counted} of the CURRENT apply attempt. A
 * rollback is counted once per apply tap, not once per boot: the
 * pending marker survives a rollback, so deferring the re-apply
 * across restarts used to count the same single attempt again on
 * every boot and delete a good ready bundle after two restarts. */
const APPLY_ATTEMPT_KEY = 'dl_ota_apply_attempt';
export interface OtaApplyAttempt { version: string; id: string; counted: boolean }
// R23 R38: bundle/manifest status+version compared raw — status
// ' Pending ' never parked ready, 'Deleted' counted usable, and a
// version differing only by case/padding/fullwidth from the running
// SHA was offered as an update (redownload loop). Versions are git
// SHAs: one folded key for every comparison, canonical lowercase
// when a manifest is normalized.
export const otaVersionKey = (v: unknown): string =>
  typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()
    : '';
// R38: counted/verified 'true'/'نعم'/1 storage spellings.
const boolishOta38 = (v: unknown): boolean =>
  v === true || v === 1 || (typeof v === 'string' &&
    ['true','yes','on','y','1','١','نعم','أيوه','ايوه']
      .includes(v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()));
// R39: storage numeric/stamp shapes (Arabic/fullwidth digits, epoch
// s/ms, {seconds}) — Number()/Date.parse raw dropped sizeBytes/builtAt
// and sorted a just-downloaded bundle oldest.
const otaNum39 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  // R46: grouped size '5,242,880' / percent '٥٠٪' read null.
  const t = v.normalize('NFKC').replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)))
    .trim().replace(/[%٪]$/, '').trim().replace(/\s*bytes?$/i, '').trim() // R47 size suffix
    .replace(/(\d)[,\s](?=\d{3}\b)/g, '$1')
    // R48: European/underscore thousands ('5.242.880' / '5_242_880')
    // read null; only full 3-digit groups, so '5.5' stays decimal.
    .replace(/^(\d{1,3}(?:[._]\d{3})+)$/, (m) => m.replace(/[._]/g, ''))
    .replace(/^(\d+),(\d{1,2})$/, '$1.$2'); // R47 percent decimal comma
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
const otaStampMs39 = (v: unknown): number | null => {
  const num = otaNum39(v);
  if (num !== null && num > 0) return num >= 1e9 && num <= 4.2e9 ? Math.round(num * 1000) : Math.round(num);
  if (typeof v === 'string' && v.trim()) {
    const t = Date.parse(v.normalize('NFKC').replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
      (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))).trim());
    return Number.isFinite(t) && t > 0 ? t : null;
  }
  if (v && typeof v === 'object') {
    const sec = otaNum39((v as any).seconds) ?? otaNum39((v as any)._seconds);
    if (sec !== null && sec > 0) return Math.round(sec * 1000);
  }
  return null;
};
// R45: source/checksum/error spellings + boolish manual flag.
const otaSource45 = (v: unknown): string => typeof v === 'string'
  ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase() : '';
const otaChecksum45 = (v: unknown): string => typeof v === 'string'
  ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff\s]/g, '').toLowerCase() : '';
const otaErrText45 = (err: unknown): string => {
  const e: any = err as any;
  return [e?.message, e?.code, e?.name, typeof err === 'string' ? err : '']
    .filter((x) => typeof x === 'string').join(' ')
    .normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').toLowerCase();
};
export const otaStatusKey = (v: unknown): string =>
  typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
        .trim().toLowerCase().replace(/[\s-]+/g, '_')
    : '';
const otaBundleUsable38 = (b: any): boolean =>
  !['deleted', 'deleting', 'error', 'downloading'].includes(otaStatusKey(b?.status));
/** Pure (R16-9): count a rollback only if this apply attempt has not
 * been counted yet. No attempt record (marker written by an older
 * build) counts once, then the caller records it as counted. */
export function shouldCountOtaRollback(
  attempt: OtaApplyAttempt | null,
  pendingVersion: string | null,
): boolean {
  if (!otaVersionKey(pendingVersion)) return false;
  // R39: attempt version/counted storage variants recounted one apply
  // per boot and deleted a good ready bundle after two restarts.
  if (attempt && otaVersionKey(attempt.version) === otaVersionKey(pendingVersion)
    && boolishOta38(attempt.counted)) return false;
  return true;
}
function readOtaApplyAttempt(): OtaApplyAttempt | null {
  try {
    const raw = storageGet(APPLY_ATTEMPT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.version === 'string' && typeof parsed.id === 'string') {
      return { version: otaVersionKey(parsed.version), id: parsed.id.trim(), counted: boolishOta38(parsed.counted) }; // R38/R39
    }
  } catch {}
  return null;
}
function writeOtaApplyAttempt(attempt: OtaApplyAttempt | null): void {
  storageSet(APPLY_ATTEMPT_KEY, attempt ? JSON.stringify(attempt) : null);
}
/** Rollbacks tolerated before a version is marked failed (a single
 * transient app-ready timeout must not poison a good bundle). */
export const OTA_MAX_ROLLBACK_ATTEMPTS = 2;

/** Pure decision, unit-testable (R13-46): a pending marker naming a
 * version that is NOT running means the apply rolled back (crash on
 * open / never confirmed ready). Count it once per boot; at the cap
 * the version is failed and must not be re-offered automatically. */
export function nextOtaRollbackState(
  prev: { version: string; count: number } | null,
  pendingVersion: string | null,
  runningVersion: string,
): { attempts: { version: string; count: number } | null; failedVersion: string | null; rolledBack: boolean } {
  // R39: pending/running differing only by case/padding counted a
  // rollback of the RUNNING bundle; prev variant reset the cap.
  if (!otaVersionKey(pendingVersion) || otaVersionKey(pendingVersion) === otaVersionKey(runningVersion)) {
    return { attempts: null, failedVersion: null, rolledBack: false };
  }
  pendingVersion = otaVersionKey(pendingVersion);
  // Review23 round7: a NaN/Infinity/fractional prev.count (the pure
  // decision's own input, not just the stored copy the caller
  // sanitizes) made count NaN — the cap check never fired and a
  // crashing bundle was re-offered forever.
  const prevRawCount = prev && otaVersionKey(prev.version) === pendingVersion ? otaNum39(prev.count) : null;
  const prevCount = prevRawCount !== null && Number.isSafeInteger(Math.floor(prevRawCount)) && prevRawCount > 0
    ? Math.floor(prevRawCount) : 0;
  const count = prevCount + 1;
  return {
    attempts: { version: pendingVersion, count },
    failedVersion: count >= OTA_MAX_ROLLBACK_ATTEMPTS ? pendingVersion : null,
    rolledBack: true,
  };
}
let rollbackCountedThisBootFor: string | null = null;
/** Count a rolled-back apply once per boot; discard + mark failed at
 * the cap. Runs BEFORE the parked-ready short-circuit, or a crashed
 * bundle still parked as "ready" is re-offered without ever counting. */
async function noteOtaRollbackIfAny(running: string, manual: boolean): Promise<void> {
  const pendingMarkerRaw = storageGet(PENDING_KEY);
  const pendingMarker = pendingMarkerRaw ? otaVersionKey(pendingMarkerRaw) : null; // R39 variant marker
  if (!pendingMarker || pendingMarker === running) {
    if (pendingMarker === running) {
      storageSet(ROLLBACK_ATTEMPTS_KEY, null);
      writeOtaApplyAttempt(null);
    }
    return;
  }
  if (manual) {
    // Explicit manual check = retry override for this version.
    if (otaVersionKey(storageGet(FAILED_KEY)) === pendingMarker) storageSet(FAILED_KEY, null);
    storageSet(ROLLBACK_ATTEMPTS_KEY, null);
    rollbackCountedThisBootFor = null;
    return;
  }
  if (rollbackCountedThisBootFor === pendingMarker) return;
  // R16-9: this apply attempt was already counted on an earlier
  // boot — restarting without re-applying is not another rollback.
  const attempt = readOtaApplyAttempt();
  if (!shouldCountOtaRollback(attempt, pendingMarker)) return;
  rollbackCountedThisBootFor = pendingMarker;
  writeOtaApplyAttempt({
    version: pendingMarker,
    id: attempt && otaVersionKey(attempt.version) === pendingMarker ? attempt.id : `legacy-${pendingMarker}`,
    counted: true,
  });
  let prevAttempts: { version: string; count: number } | null = null;
  try {
    const parsed = JSON.parse(storageGet(ROLLBACK_ATTEMPTS_KEY) || 'null');
    // Round2-D: corrupt count ('x' / Infinity via 1e999) made
    // count+1 a string/Infinity that never reached the cap check
    // cleanly — a crashing bundle could be re-offered forever.
    const parsedCount = parsed ? otaNum39(parsed.count) : null;
    if (parsed && typeof parsed.version === 'string' && parsedCount !== null && parsedCount >= 0) {
      prevAttempts = { version: otaVersionKey(parsed.version), count: Math.floor(parsedCount) };
    }
  } catch {}
  const rollback = nextOtaRollbackState(prevAttempts, pendingMarker, running);
  if (rollback.attempts) storageSet(ROLLBACK_ATTEMPTS_KEY, JSON.stringify(rollback.attempts));
  if (rollback.failedVersion) {
    storageSet(FAILED_KEY, rollback.failedVersion);
    const parkedFailed = getPendingOta();
    if (parkedFailed && otaVersionKey(parkedFailed.version) === rollback.failedVersion) {
      await discardPendingOta(parkedFailed, 'نسخة التحديث دي فشلت في التشغيل قبل كده — مش هتتعرض تاني تلقائياً');
    }
  }
}
const DISCARDED_KEY = 'dl_ota_discarded_versions';
const DOWNLOAD_FAILED_KEY = 'dl_ota_download_failed'; // {version,at} — auto-check cooldown, manual retry overrides
const STATUS_KEY = 'dl_ota_status';
const LAST_CHECK_KEY = 'dl_ota_last_check_at';
/** Newest manifest builtAt (ms) ever seen from GitHub, or matching the
 * running version — the downgrade guard's memory (problem 6). */
const NEWEST_BUILT_AT_KEY = 'dl_ota_newest_built_at';
/** Auto checks at most every 5 min (manual always runs) — boot spam
 *  was burning the GitHub API budget (2026-12-12). */
export const OTA_AUTO_CHECK_MIN_INTERVAL_MS = 5 * 60 * 1000;
export function shouldThrottleOtaCheck(manual: boolean, lastCheckAt: number | null, now: number): boolean {
  const manual45 = typeof manual === 'boolean' ? manual
    : typeof manual === 'string' && ['true','yes','on','1','١','نعم'].includes(
        (manual as unknown as string).normalize('NFKC').trim().toLowerCase()) ? true
    : typeof manual === 'string' && ['false','no','off','0','٠','لا'].includes(
        (manual as unknown as string).normalize('NFKC').trim().toLowerCase()) ? false : Boolean(manual);
  const last45 = otaStampMs39(lastCheckAt); // R45 Arabic/string stamps
  const now45 = otaStampMs39(now) ?? Date.now();
  if (manual45 || !last45) return false;
  if (last45 > now45) return false;
  return now45 - last45 < OTA_AUTO_CHECK_MIN_INTERVAL_MS;
}
const OTA_NOTIFICATION_ID = 987001;

/**
 * Tell Abdo an update arrived (his request 2026-12-12): in-app toast
 * plus a system notification when permission is already granted
 * (never prompts). Best-effort, never throws.
 */
async function notifyOta(title: string, body: string): Promise<void> {
  try {
    const { Toast } = await import('@capacitor/toast');
    await Toast.show({ text: `${title} — ${body}`, duration: 'long' });
  } catch { /* ignore */ }
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
    await LocalNotifications.schedule({
      notifications: [{
        id: OTA_NOTIFICATION_ID,
        title,
        body,
        schedule: { at: new Date(Date.now() + 500) },
      }],
    });
  } catch { /* ignore */ }
}

export interface OtaManifest {
  version: string;
  url: string;
  checksum: string;
  size?: number;
  builtAt?: string;
}

/** Live OTA download info (Abdo 2026-12-12: progress bar + info like APK). */
export interface OtaDownloadState {
  phase: 'idle' | 'checking' | 'downloading' | 'ready' | 'up-to-date' | 'wifi-wait' | 'error';
  version: string | null;
  percent: number | null;
  sizeBytes: number | null;
  downloadedBytes: number | null;
}
let otaState: OtaDownloadState = { phase: 'idle', version: null, percent: null, sizeBytes: null, downloadedBytes: null };
export function getOtaDownloadState(): OtaDownloadState {
  // Round7: the live object let any consumer mutate phase/percent
  // for every other reader (a stale banner could paint "ready").
  return { ...otaState };
}
/** Team23: download progress events carry bundle.version — a timed-out
 * attempt still emitting natively must not paint its percent (or its
 * 100% reconcile) onto the next version's download. Events without a
 * version (older plugin) still count. */
export function isOtaProgressForVersion(ev: any, version: string): boolean {
  const v = ev?.bundle?.version;
  if (v === undefined || v === null || v === '') return true; // older plugin
  return otaVersionKey(v) !== '' && otaVersionKey(v) === otaVersionKey(version); // R45 numeric/other
}
export function clampOtaPercent(v: unknown): number | null {
  // Round7: Number(null)/Number('')/Number([]) are 0 and Number([50])
  // is 50 — a progress event with no percent painted 0%/50% instead
  // of "unknown". Only a real number or numeric string counts.
  const n = otaNum39(v) ?? NaN; // R41 Arabic/fullwidth percent; bool null
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(100, Math.round(n));
}
/**
 * What the plugin percent actually means (Capgo DownloadService /
 * CapgoUpdater, verified in the bundled native source 2026-12-16):
 * the zip download reports its real fraction but CLAMPED to 10–70, so
 * the number sits at 70 while the last ~30% still downloads; unzipping
 * then reports 75–90, and 100 = done. Abdo asked why it "stops at 70%
 * with 3.x of 4 MB downloaded" — the UI must name the stage instead of
 * showing a bare percent that looks stuck.
 */
export type OtaProgressStage = 'downloading' | 'downloading-tail' | 'unpacking' | 'finishing';
export function otaProgressStage(percent: number | null): OtaProgressStage {
  const pct45 = clampOtaPercent(percent); // R45 Arabic/string percent
  if (pct45 === null || pct45 < 70) return 'downloading';
  if (pct45 < 75) return 'downloading-tail';
  if (pct45 <= 90) return 'unpacking';
  return 'finishing';
}
function setOtaState(patch: Partial<OtaDownloadState>): void {
  otaState = { ...otaState, ...patch };
  try { window.dispatchEvent(new CustomEvent(OTA_PROGRESS_EVENT, { detail: otaState })); } catch { /* ignore */ }
}

export function currentOtaVersion(): string {
  return typeof __OTA_VERSION__ !== 'undefined' && __OTA_VERSION__
    ? __OTA_VERSION__
    : 'bundled';
}

/** Pure decision, unit-testable. */
/** R15-9: only a checksum-shape-valid manifest may condemn a parked
 * bundle. A malformed manifest (bad/missing checksum) is rejected by
 * shouldApplyOta below — pruning on it first deleted the healthy
 * ready bundle, then the manifest was ignored anyway. */
export function isOtaManifestShapeValid(
  manifest: Partial<OtaManifest> | null | undefined
): manifest is OtaManifest {
  // Team23: 'bundled' is the no-SHA build fallback, never a real OTA
  // version — a manifest naming it (Vercel deploy without a git SHA)
  // downloaded, applied, then read as up-to-date forever. Slash /
  // whitespace / control versions are not bundle-folder names either.
  return !!manifest
    && typeof manifest.version === 'string'
    // Review23 round2: unbounded version strings became bundle
    // folder names / storage keys; real versions are 40-char SHAs.
    // R38: padded/fullwidth spellings fold to the same SHA.
    && otaVersionKey(manifest.version).length <= 128
    && /^[a-z0-9][a-z0-9._-]*$/.test(otaVersionKey(manifest.version))
    && otaVersionKey(manifest.version) !== 'bundled'
    && /^[a-f0-9]{64}$/.test(otaChecksum45(manifest.checksum)); // R45 padded/fullwidth
}

/** Manifest size is display/progress only, but Infinity/NaN from a
 * crafted manifest (JSON 1e999) poisoned otaState bytes. Finite
 * positive or null. */
export function otaManifestSizeBytes(size: unknown): number | null {
  // R50: unit-suffixed sizes ('5 MB' / '5,2 MB' / '5242880 B' / '5MiB')
  // read null and progress bytes vanished.
  let n = otaNum39(size) ?? NaN; // R41 Arabic size; bool null
  if (!Number.isFinite(n) && typeof size === 'string') {
    // R51: '~5 MB' / '5 MBs' / '5 megabytes' / decimal '0.005 GB'
    // (thousands-fold read 5 GB, over cap) read null.
    // R52: '5 MB.' / 'approx. 5 MB' / '5 MB approx' / Arabic units
    // ('٥ ميجا', '5 ميجابايت') read null.
    const unit50 = size.normalize('NFKC').trim()
      // R53: Arabic approx (حوالي/تقريبا), '(approx)' tail, Arabic
      // decimal separator (٥٫٢) read null.
      // R118: 'Size of the <adj> software/program/application
      // build/installer/…' for any adjective, not only listed.
      // R119: this/that, two adjectives, app, bare build/software,
      // build file, '<adj> software build size', download-size-of.
      // R120: bare '<noun> size' / '<adj> <noun> size', size-of
      // download/file/update, 'shipped build is/:', حجم النسخة.
      // R122: bundle/release/artifact/total/file is + size-of,
      // artifact/total size, size on device, حجمها/حجمه.
      // R121: '<noun> size is'/'<noun> is', size-of file/app/
      // version (no article), installed/disk size, حجم/حجم الإصدار.
      // R123: Size is, Total download, required/needed space,
      // حجم التحميل/تحميل التحديث/كلي/الداونلود/الأبديت,
      // إجمالي الحجم, المساحة المطلوبة.
      // R127: Download size required, Download/Installation
      // space, Space for download, مساحة التنزيل المطلوبة,
      // توفير مساحة, يحتاج التحديث إلى, مساحة التثبيت.
      // R126: Disk/Free-disk/Available space required, مساحة
      // التحديث, اللازمة للتنزيل, مساحة فارغة, نحتاج/يتطلب.
      // R124: Disk/Free-space required, Space, Storage space,
      // المساحة اللازمة (للتحديث), مساحة مطلوبة, مساحة التخزين
      // المطلوبة, يلزم/يحتاج مساحة.
      // R129: '<download/update/installation> requires
      // (free) space/storage', يتطلب/يحتاج التنزيل (إلى)
      // مساحة, مساحة القرص المطلوبة phrasing.
      // R131: Version/Release/Build/File requires/needs,
      // Insufficient/Not enough space/storage, التحديث يحتاج مساحة.
      // R132: Archive/Installer/Binary/Payload/Artifact/
      // Asset/Resource/Module/Component/Image/Snapshot
      // subjects + demands/wants verbs.
      // R133: Bundle/Application/Program/Software/Firmware/
      // System/Device/Phone/Storage/Disk/Memory subjects,
      // No space/storage available.
      // R134: Data/Content/Backup/Restore/Sync/Transfer/Import/
      // Export/Library/Media/Video/Audio/Document(s)/Photos/
      // Images subjects, requires/needs disk space, No free/
      // disk space available.
      // R135: Folder/Files/Database/Cache/Downloads/Upload(s)/
      // Course/Lesson(s)/Recording(s)/Homework/Student(s)/
      // Group(s)/Settings/Profile/Account/User(s)/Teacher(s)/
      // Class(es)/School/Portal/Report(s)/Grade(s)/Exam(s)/
      // Test(s)/Quiz(zes) subjects.
      // R136: Videos/Photo/Picture(s)/Message(s)/
      // Notification(s)/Reminder(s)/Payment(s)/Invoice(s)/
      // Receipt(s)/Certificate(s)/Vocabulary/Grammar/Word(s)/
      // Sentence(s)/Question(s)/Answer(s)/Exercise(s)/
      // Activity/Activities/Schedule/Calendar/Attendance/
      // Progress/Level(s)/Skill(s)/Parent(s)/Family/Families/
      // Child/Children/Admin/Backups/Archives/History/Space/
      // Devices/Computer/Apps/Programs/Network/Internet/Server/
      // Cloud/Website/Page(s)/Link(s)/Token(s)/Key(s)/
      // Password(s)/Code(s) subjects.
      // R137: Mark(s)/Score(s)/Result(s)/Assignment(s)/
      // Project(s)/Task(s)/Note(s)/Comment(s)/Feedback/
      // Review(s)/Rating(s)/Star(s)/Badge(s)/Point(s)/Coin(s)/
      // Gem(s)/Trophy/Trophies/Medal(s)/Streak(s)/Goal(s)/
      // Plan(s)/Target(s)/Habit(s)/Prayer(s)/Azkar/Dhikr/Quran/
      // Surah/Ayah/Verse(s)/Chapter(s)/Unit(s)/Topic(s)/
      // Theme(s)/Story/Stories/Song(s)/Game(s) subjects.
      // R138: School(s)/Course(s)/Session(s)/Lecture(s)/
      // Paragraph(s)/Text(s)/Book(s)/Listening/Speaking/Reading/
      // Writing/Pronunciation/Dictation/Translation/Folder(s)/
      // Update(s)/Version(s)/Release(s)/Build(s)/Library/
      // Libraries/Collection(s)/Playlist(s)/Channel(s)/
      // Account(s)/Profile(s)/Member(s)/Guardian(s)/Tutor(s)/
      // Mentor(s)/Coach(es)/Trainer(s)/Instructor(s)/
      // Principal(s)/Director(s)/Manager(s)/Admin(s)/Staff/
      // Team(s)/Department(s)/Subject(s)/Section(s)/Part(s)/
      // Segment(s)/Module(s)/Block(s)/Cycle(s)/Round(s)/
      // Season(s)/Period(s)/Term(s)/Semester(s)/Quarter(s)/
      // Year(s)/Month(s)/Week(s)/Day(s)/Hour(s)/Minute(s)/
      // Second(s) subjects.
      // R139: Presentation(s)/Slide(s)/Example(s)/Dialogue(s)/
      // Conversation(s)/Reward(s)/Prize(s)/Gift(s)/
      // Announcement(s)/News/Event(s)/Meeting(s)/Appointment(s)/
      // Schedules/Calendars/Todo(s)/List(s)/Item(s)/Record(s)/
      // Information/Detail(s)/Setting/Option(s)/Preference(s)/
      // Language(s)/Color(s)/Colour(s)/Font(s)/Size(s)/Drive/
      // Exports/Imports/Print(s)/Share(s) subjects.
      // R140: Chart(s)/Table(s)/Graph(s)/Diagram(s)/Map(s)/
      // Chat(s)/Call(s)/Voice(s)/Music/Worksheet(s)/Icon(s)/
      // Logo(s)/Banner(s)/Poster(s)/Card(s)/Diploma(s)/
      // Degree(s)/License(s)/Passport(s)/Ticket(s)/Coupon(s)/
      // Voucher(s)/Bill(s)/Price(s) subjects.
      // R141: Cost(s)/Fee(s)/Tax(es)/Rent(s)/Salary/Salaries/
      // Wage(s)/Bonus(es)/Discount(s)/Offer(s)/Deal(s)/Sale(s)/
      // Order(s)/Refund(s)/Balance(s)/Budget(s)/Expense(s)
      // subjects.
      // R142: Loan(s)/Credit(s)/Debit(s)/Mortgage(s)/
      // Interest(s)/Premium(s)/Charge(s)/Amount(s)/Total(s)/
      // Sum(s)/Cash/Money/Income(s)/Revenue(s)/Profit(s)/
      // Loss(es)/Purchase(s)/Product(s) subjects.
      // R143: Client(s)/Customer(s)/Subscriber(s)/Buyer(s)/
      // Seller(s)/Vendor(s)/Merchant(s)/Partner(s)/Owner(s)/
      // Tenant(s)/Guest(s)/Visitor(s)/Patient(s) subjects
      // (Account(s) already worked).
      // R144: Doctor(s)/Nurse(s)/Lawyer(s)/Engineer(s)/
      // Officer(s)/Leader(s)/Chief(s)/Head(s) subjects
      // (Teacher/Parent/Student already worked).
      // R164: Boardingcaptain(s)/Boardingconductor(s)/
      // Boardinginspector(s) subjects.
      // R163: Boardingdriver(s)/Boardingchauffeur(s)/
      // Boardingpilot(s) subjects.
      // R162: Boardingagent(s)/Boardingclerk(s)/
      // Boardingporter(s) subjects.
      // R161: Boardingattendant(s)/Boardinghost(s)/
      // Boardingusher(s) subjects.
      // R160: Boardingwarden(s)/Boardingkeeper(s)/
      // Boardingsteward(s) subjects.
      // R159: Boardingguardian(s)/Boardingcustodian(s)/
      // Boardingcaretaker(s) subjects.
      // R158: Boardingparent(s)/Boardingmother(s)/
      // Boardingfather(s) subjects.
      // R157: Boardingmaster(s)/Boardingmistress(es)/
      // Boardingmatron(s) subjects.
      // R156: Dormparent(s)/Dormmother(s)/Dormfather(s) subjects.
      // R155: Dormmaster(s)/Dormmistress(es)/Headmatron(s) subjects.
      // R154: Housemaster(s)/Housemistress(es)/Matron(s)/
      // Housemother(s)/Houseparent(s) subjects.
      // R153: Headteacher(s)/Headmaster(s)/
      // Headmistress(es)/Schoolmaster(s)/
      // Schoolmistress(es) subjects.
      // R152: Bibliographer(s)/Cataloguer(s)/Cataloger(s)/
      // Docent(s)/Preceptor(s) subjects.
      // R151: Librarian(s)/Archivist(s)/Curator(s)/
      // Conservator(s)/Ombudsman/men/woman/women/person(s).
      // R150: Registrar(s)/Recorder(s)/Surveyor(s)/
      // Solicitor(s)/Attorney(s)/Dean(s)/Provost(s)/
      // Bursar(s)/Proctor(s) subjects.
      // R149: Comptroller(s)/Auditor(s)/Assessor(s)/
      // Coroner(s)/Chaplain(s)/Clerk(s)/Marshal(s)/
      // Warden(s)/Bailiff(s) subjects.
      // R148: Investigator(s)/Prosecutor(s)/Justice(s)/
      // Councilor(s)/Councillor(s)/Selectman/men/
      // Selectwoman/women/Assemblyman/men/Assemblywoman/
      // women/Delegate(s) subjects.
      // R147: Inspector(s)/Constable(s)/Commissioner(s)/
      // Magistrate(s)/Alderman/men/Alderwoman/women/
      // Councilman/men/Councilwoman/women/Supervisor(s)/
      // Administrator(s) subjects.
      // R146: Chancellor(s)/Premier(s)/Congressman/men/
      // Congresswoman/women/Representative(s)/
      // Ambassador(s)/Secretary/Secretaries/Treasurer(s)/
      // Sheriff(s)/Detective(s) subjects (President worked).
      // R145: Superintendent(s)/Captain(s)/Sergeant(s)/
      // Colonel(s)/General(s)/Judge(s)/Senator(s)/
      // Governor(s)/Mayor(s)/Minister(s)/President(s)
      // subjects (Manager/Director/Principal worked).
      .replace(/^(?:(?:download|update|installation|install|upgrade|patch|package|app|version|release|build|file|archive|installer|binary|payload|artifact|asset|resource|module|component|image|snapshot|bundle|application|program|software|firmware|system|device|phone|storage|disk|memory|data|content|backup|restore|sync|transfer|import|export|library|media|video|audio|document|documents|photos|images|folder|files|database|cache|downloads|upload|uploads|course|lesson|lessons|recording|recordings|homework|student|students|group|groups|settings|profile|account|user|users|teacher|teachers|class|classes|school|portal|report|reports|grade|grades|exam|exams|test|tests|quiz|quizzes|videos|photo|picture|pictures|message|messages|notification|notifications|reminder|reminders|payment|payments|invoice|invoices|receipt|receipts|certificate|certificates|vocabulary|grammar|word|words|sentence|sentences|question|questions|answer|answers|exercise|exercises|activity|activities|schedule|calendar|attendance|progress|level|levels|skill|skills|parent|parents|family|families|child|children|admin|backups|archives|history|space|devices|computer|apps|programs|network|internet|server|cloud|website|page|pages|link|links|token|tokens|key|keys|password|passwords|code|codes|mark|marks|score|scores|result|results|assignment|assignments|project|projects|task|tasks|note|notes|comment|comments|feedback|review|reviews|rating|ratings|star|stars|badge|badges|point|points|coin|coins|gem|gems|trophy|trophies|medal|medals|streak|streaks|goal|goals|plan|plans|target|targets|habit|habits|prayer|prayers|azkar|dhikr|quran|surah|ayah|verse|verses|chapter|chapters|unit|units|topic|topics|theme|themes|story|stories|song|songs|game|games|schools|courses|session|sessions|lecture|lectures|paragraph|paragraphs|text|texts|book|books|listening|speaking|reading|writing|pronunciation|dictation|translation|folders|updates|versions|releases|builds|libraries|collection|collections|playlist|playlists|channel|channels|accounts|profiles|member|members|guardian|guardians|tutor|tutors|mentor|mentors|coach|coaches|trainer|trainers|instructor|instructors|principal|principals|director|directors|manager|managers|admins|staff|team|teams|department|departments|subject|subjects|section|sections|part|parts|segment|segments|modules|block|blocks|cycle|cycles|round|rounds|season|seasons|period|periods|term|terms|semester|semesters|quarter|quarters|year|years|month|months|week|weeks|day|days|hour|hours|minute|minutes|second|seconds|presentation|presentations|slide|slides|example|examples|dialogue|dialogues|conversation|conversations|reward|rewards|prize|prizes|gift|gifts|announcement|announcements|news|event|events|meeting|meetings|appointment|appointments|schedules|calendars|todo|todos|list|lists|item|items|record|records|information|detail|details|setting|option|options|preference|preferences|language|languages|color|colors|colour|colours|font|fonts|size|sizes|drive|exports|imports|print|prints|share|shares|chart|charts|table|tables|graph|graphs|diagram|diagrams|map|maps|chat|chats|call|calls|voice|voices|music|worksheet|worksheets|icon|icons|logo|logos|banner|banners|poster|posters|card|cards|diploma|diplomas|degree|degrees|license|licenses|passport|passports|ticket|tickets|coupon|coupons|voucher|vouchers|bill|bills|price|prices|cost|costs|fee|fees|tax|taxes|rent|rents|salary|salaries|wage|wages|bonus|bonuses|discount|discounts|offer|offers|deal|deals|sale|sales|order|orders|refund|refunds|balance|balances|budget|budgets|expense|expenses|loan|loans|credit|credits|debit|debits|mortgage|mortgages|interest|interests|premium|premiums|charge|charges|amount|amounts|total|totals|sum|sums|cash|money|income|incomes|revenue|revenues|profit|profits|loss|losses|purchase|purchases|product|products|client|clients|customer|customers|subscriber|subscribers|buyer|buyers|seller|sellers|vendor|vendors|merchant|merchants|partner|partners|owner|owners|tenant|tenants|guest|guests|visitor|visitors|patient|doctor|doctors|nurse|nurses|lawyer|lawyers|engineer|engineers|officer|officers|leader|leaders|chief|chiefs|head|heads|superintendent|superintendents|captain|captains|sergeant|sergeants|colonel|colonels|general|generals|judge|judges|senator|senators|governor|governors|mayor|mayors|minister|ministers|president|presidents|chancellor|chancellors|premier|premiers|congressman|congressmen|congresswoman|congresswomen|representative|representatives|ambassador|ambassadors|secretary|secretaries|treasurer|treasurers|sheriff|sheriffs|detective|detectives|inspector|inspectors|constable|constables|commissioner|commissioners|magistrate|magistrates|alderman|aldermen|alderwoman|alderwomen|councilman|councilmen|councilwoman|councilwomen|supervisor|supervisors|administrator|administrators|investigator|investigators|prosecutor|prosecutors|justice|justices|councilor|councilors|councillor|councillors|selectman|selectmen|selectwoman|selectwomen|assemblyman|assemblymen|assemblywoman|assemblywomen|delegate|delegates|comptroller|comptrollers|auditor|auditors|assessor|assessors|coroner|coroners|chaplain|chaplains|clerk|clerks|marshal|marshals|warden|wardens|bailiff|bailiffs|registrar|registrars|recorder|recorders|surveyor|surveyors|solicitor|solicitors|attorney|attorneys|dean|deans|provost|provosts|bursar|bursars|proctor|proctors|librarian|librarians|archivist|archivists|curator|curators|conservator|conservators|ombudsman|ombudsmen|ombudswoman|ombudswomen|ombudsperson|ombudspersons|bibliographer|bibliographers|cataloguer|cataloguers|cataloger|catalogers|docent|docents|preceptor|preceptors|headteacher|headteachers|headmaster|headmasters|headmistress|headmistresses|schoolmaster|schoolmasters|schoolmistress|schoolmistresses|housemaster|housemasters|housemistress|housemistresses|matron|matrons|housemother|housemothers|houseparent|houseparents|dormmaster|dormmasters|dormmistress|dormmistresses|headmatron|headmatrons|dormparent|dormparents|dormmother|dormmothers|dormfather|dormfathers|boardingmaster|boardingmasters|boardingmistress|boardingmistresses|boardingmatron|boardingmatrons|boardingparent|boardingparents|boardingmother|boardingmothers|boardingfather|boardingfathers|boardingguardian|boardingguardians|boardingcustodian|boardingcustodians|boardingcaretaker|boardingcaretakers|boardingwarden|boardingwardens|boardingkeeper|boardingkeepers|boardingsteward|boardingstewards|boardingattendant|boardingattendants|boardinghost|boardinghosts|boardingusher|boardingushers|boardingagent|boardingagents|boardingclerk|boardingclerks|boardingporter|boardingporters|boardingdriver|boardingdrivers|boardingchauffeur|boardingchauffeurs|boardingpilot|boardingpilots|boardingcaptain|boardingcaptains|boardingconductor|boardingconductors|boardinginspector|boardinginspectors|patients) (?:requires|needs|demands|wants) (?:free |disk )?(?:space|storage)|(?:(?:insufficient|not enough) (?:space|storage)|no (?:free |disk )?(?:space|storage) available)|(?:يتطلب|يحتاج|تحتاج) (?:التنزيل|التحديث|التثبيت) (?:إلى )?(?:المساحة|مساحة)(?: (?:فارغة|خالية))?|(?:التحديث|التنزيل|التثبيت) (?:يحتاج|يتطلب) (?:إلى )?(?:المساحة|مساحة)(?: (?:فارغة|خالية))?|مساحة القرص (?:المطلوبة|اللازمة|مطلوبة|لازمة))\s*[:=]?\s*/i, '')
      // Pattern-fix A (push army): generic 'Size of the <any adjectives>
      // <software-ish head noun>: N MB/KB/GB', 'Size to download',
      // 'size of 5 MB', 'Size on disk/is', 'Space is required' and
      // Arabic 'حجم <up to 4 words>:' / 'المساحة الفارغة المطلوبة:'.
      // MUST run before the R128 frame below: that frame strips the
      // bare head word ('Size'/'Space'/'المساحة') first, leaving
      // 'of the ensuing software build: 5 MB' which no later
      // size-of pattern can match (rounds 60-125 all read null).
      // Bounded on purpose: the object phrase must end in an
      // OTA/software head noun (build/app/release/version/download/
      // file/update/...) and must not name a quota/allowance/حصة,
      // so unrelated sizes ('Size of the storage quota: 5 MB',
      // 'Quota size: 5 MB', 'حجم الحصة: 5 MB') stay null. The
      // trailing lookahead requires the amount (digit/approx/word
      // numeral) right after the label, so a partial label strip
      // can never manufacture a size out of a longer sentence.
      .replace(/^(?:(?:(?:download|file|update|app|package|bundle|archive|installer|version|release|build) )?size of (?:the|this|that) (?![^:=]*\b(?:quota|allowance)\b)(?:[a-z]+(?:-[a-z]+)* ){0,5}(?:build|installer|bundle|archive|distribution|version|release|package|software|program|application|app|download|file|update|edition|artifact|asset|binary|payload|snapshot|image|component|module|resource|firmware|patch|upgrade|installation|install|apk|zip)(?: file)?|(?:(?:download|file|update|app|package|bundle|archive|installer|version|release|build) )?size of (?![^:=]*\b(?:quota|allowance)\b)(?:[a-z]+(?:-[a-z]+)* ){0,3}(?:build|installer|bundle|archive|distribution|version|release|package|software|program|application|app|download|file|update|edition|artifact|asset|binary|payload|snapshot|image|component|module|resource|firmware|patch|upgrade|installation|install|apk|zip)(?: file)?|size (?:to download|on (?:disk|device)|is (?:required|needed)|is|of)|space is (?:required|needed)|حجم (?![^:=]*حصة)(?:[\u0621-\u064A]+ ){0,3}[\u0621-\u064A]+|(?:المساحة|مساحة) (?:الفارغة|الخالية|الحرة|المتاحة)(?: (?:المطلوبة|اللازمة|مطلوبة|لازمة))?)\s*(?:[:=]|is)?\s*(?=[\d\u0660-\u0669\u06F0-\u06F9~([]|approx|about|around|roughly|circa|etwa|ungefähr|حوالي|تقريبا|one\b|two\b|three\b|four\b|five\b|six\b|seven\b|eight\b|nine\b|ten\b|eins\b|zwei\b|drei\b|vier\b|fünf\b|sechs\b|sieben\b|acht\b|neun\b|zehn\b|واحد|اثنين|اتنين|ثلاثة|تلاتة|أربعة|خمسة|خمس\b)/i, '')
      // R128: generic EN size/space/storage label frame
      // (Installation size required, Space needed for
      // installation, Free storage required, Download storage,
      // Update space required) and Arabic مساحة frame
      // (المساحة اللازمة للتثبيت, يلزم توفير مساحة للتثبيت,
      // نحتاج مساحة للتحديث, مساحة خالية مطلوبة, المساحة الحرة
      // المطلوبة, يتطلب/يحتاج التثبيت (إلى) مساحة).
      .replace(/^(?:(?:the )?(?:(?:required|needed|free|available|download|installation|install|update|storage|disk|total) )*(?:size|space|storage)(?: (?:required|needed))?(?: for (?:the )?(?:download|installation|install|update))?|size of (?:the )?(?:download|installation|update)|(?:(?:يلزم|مطلوب|لازم|يتطلب|نحتاج|يحتاج|تحتاج) )?(?:توفير )?(?:التحديث |التثبيت )?(?:إلى )?(?:المساحة|مساحة)(?: (?:اللازمة|المطلوبة|فارغة|خالية|الحرة|المتاحة|مطلوبة|لازمة|التنزيل|التثبيت|التحديث|التخزين)){0,3}(?: (?:للتثبيت|للتنزيل|للتحديث))?)\s*[:=]?\s*/i, '')
      .replace(/^(?:download size required|download space|installation space|space for download|مساحة التنزيل المطلوبة|(?:يلزم|مطلوب|لازم|يتطلب) توفير مساحة(?: فارغة)?|يحتاج التحديث إلى مساحة(?: فارغة)?|نحتاج إلى مساحة فارغة|مساحة التثبيت|المساحة المطلوبة للتثبيت|required download|space is (?:required|needed)|(?:المساحة|مساحة) الفارغة (?:المطلوبة|اللازمة|مطلوبة|لازمة)|مساحة فارغة (?:مطلوبة|لازمة)|يلزم توفير مساحة|يحتاج إلى مساحة|تحتاج إلى مساحة|لازم مساحة(?: فارغة)?|مطلوب مساحة(?: فارغة)?|size is|total download|(?:required|needed) (?:space|storage)|(?:space|storage) (?:required|needed)|disk space(?: (?:required|needed))?|free disk space(?: (?:required|needed))?|available space(?: (?:required|needed))?|disk (?:space|required|needed)|free space (?:required|needed)|storage space|space|حجم (?![^:=]*حصة)[\u0621-\u064A]+(?: [\u0621-\u064A]+)?|إجمالي الحجم|(?:المساحة|مساحة)(?: (?:التخزين|التحديث|المتاحة))? (?:المطلوبة|اللازمة|مطلوبة|لازمة)(?: (?:للتحديث|للتنزيل|للتحميل))?|مساحة التحديث|المساحة المتاحة|(?:يلزم|يحتاج|تحتاج|نحتاج|مطلوب|لازم|يتطلب)(?: التحديث)? مساحة(?: فارغة)?)\s*[:=]?\s*/i, '')
      .replace(/^(?:size of (?:the|this|that) (?:[a-z]+(?:-[a-z]+)? ){0,2}(?:(?:software|program|application|app) )?(?:build|installer|bundle|archive|distribution|version|release|package|software|program|application|app|download|file|update)(?: file)?|(?:the )?[a-z]+ (?:software|program|application|app) (?:build|installer|bundle|archive|distribution|version|release|package) size|download size of the [a-z]+ (?:build|installer|bundle|archive|distribution|version|release|package)|(?:the )?(?:[a-z]+ )?(?:build|installer|bundle|archive|distribution|version|release|package|file|update|download|app|software|program|application|artifact|total) size(?: is)?|(?:the )?[a-z]+ (?:build|installer|bundle|archive|distribution|version|release|package|file|update)(?: is)?|حجم (?:النسخة|التحديث|البرنامج|التطبيق|الملف|الحزمة|التنزيل|الإصدار|الباقة)|(?:the )?(?:file|download|update|app|version|package|release|build|bundle|artifact|total) size is|(?:the )?(?:download|update|app|version|package|bundle|release|artifact|total|file|build) is|size of (?:file|app|version|download|update|bundle|release|artifact|total|package|build)|installed size|size on disk|size on device|disk size|حجمها|حجمه|حجم)\s*[:=]?\s*/i, '')
      .replace(/^(?:(?:size of the attached software build|size of the attached program build|size of the attached application build|size of the attached software installer|size of the attached application installer|size of the attached software bundle|size of the attached application bundle|size of the attached software archive|size of the attached application archive|size of the attached software distribution|size of the attached application distribution|size of the attached software version|size of the attached software release|size of the attached software package|size of the enclosed software build|size of the enclosed program build|size of the enclosed application build|size of the enclosed software installer|size of the enclosed application installer|size of the enclosed software bundle|size of the enclosed application bundle|size of the enclosed software archive|size of the enclosed application archive|size of the enclosed software distribution|size of the enclosed application distribution|size of the enclosed software version|size of the enclosed software release|size of the enclosed software package|size of the included software build|size of the included program build|size of the included application build|size of the included software installer|size of the included application installer|size of the included software bundle|size of the included application bundle|size of the included software archive|size of the included application archive|size of the included software distribution|size of the included application distribution|size of the included software version|size of the included software release|size of the included software package|size of the packaged software build|size of the packaged program build|size of the packaged application build|size of the packaged software installer|size of the packaged application installer|size of the packaged software bundle|size of the packaged application bundle|size of the packaged software archive|size of the packaged application archive|size of the packaged software distribution|size of the packaged application distribution|size of the packaged software version|size of the packaged software release|size of the packaged software package|size of the compiled software build|size of the compiled program build|size of the compiled application build|size of the compiled software installer|size of the compiled application installer|size of the compiled software bundle|size of the compiled application bundle|size of the compiled software archive|size of the compiled application archive|size of the compiled software distribution|size of the compiled application distribution|size of the compiled software version|size of the compiled software release|size of the compiled software package|size of the produced software build|size of the produced program build|size of the produced application build|size of the produced software installer|size of the produced application installer|size of the produced software bundle|size of the produced application bundle|size of the produced software archive|size of the produced application archive|size of the produced software distribution|size of the produced application distribution|size of the produced software version|size of the produced software release|size of the produced software package|size of the distributed software build|size of the distributed program build|size of the distributed application build|size of the distributed software installer|size of the distributed application installer|size of the distributed software bundle|size of the distributed application bundle|size of the distributed software archive|size of the distributed application archive|size of the distributed software distribution|size of the distributed application distribution|size of the distributed software version|size of the distributed software release|size of the distributed software package|size of the circulated software build|size of the circulated program build|size of the circulated application build|size of the circulated software installer|size of the circulated application installer|size of the circulated software bundle|size of the circulated application bundle|size of the circulated software archive|size of the circulated application archive|size of the circulated software distribution|size of the circulated application distribution|size of the circulated software version|size of the circulated software release|size of the circulated software package|size of the conveyed software build|size of the conveyed program build|size of the conveyed application build|size of the conveyed software installer|size of the conveyed application installer|size of the conveyed software bundle|size of the conveyed application bundle|size of the conveyed software archive|size of the conveyed application archive|size of the conveyed software distribution|size of the conveyed application distribution|size of the conveyed software version|size of the conveyed software release|size of the conveyed software package|size of the transmitted software build|size of the transmitted program build|size of the transmitted application build|size of the transmitted software installer|size of the transmitted application installer|size of the transmitted software bundle|size of the transmitted application bundle|size of the transmitted software archive|size of the transmitted application archive|size of the transmitted software distribution|size of the transmitted application distribution|size of the transmitted software version|size of the transmitted software release|size of the transmitted software package|size of the relayed software build|size of the relayed program build|size of the relayed application build|size of the relayed software installer|size of the relayed application installer|size of the relayed software bundle|size of the relayed application bundle|size of the relayed software archive|size of the relayed application archive|size of the relayed software distribution|size of the relayed application distribution|size of the relayed software version|size of the relayed software release|size of the relayed software package|size of the mailed software build|size of the mailed program build|size of the mailed application build|size of the mailed software installer|size of the mailed application installer|size of the mailed software bundle|size of the mailed application bundle|size of the mailed software archive|size of the mailed application archive|size of the mailed software distribution|size of the mailed application distribution|size of the mailed software version|size of the mailed software release|size of the mailed software package|size of the emailed software build|size of the emailed program build|size of the emailed application build|size of the emailed software installer|size of the emailed application installer|size of the emailed software bundle|size of the emailed application bundle|size of the emailed software archive|size of the emailed application archive|size of the emailed software distribution|size of the emailed application distribution|size of the emailed software version|size of the emailed software release|size of the emailed software package|size of the texted software build|size of the texted program build|size of the texted application build|size of the texted software installer|size of the texted application installer|size of the texted software bundle|size of the texted application bundle|size of the texted software archive|size of the texted application archive|size of the texted software distribution|size of the texted application distribution|size of the texted software version|size of the texted software release|size of the texted software package|size of the faxed software build|size of the faxed program build|size of the faxed application build|size of the faxed software installer|size of the faxed application installer|size of the faxed software bundle|size of the faxed application bundle|size of the faxed software archive|size of the faxed application archive|size of the faxed software distribution|size of the faxed application distribution|size of the faxed software version|size of the faxed software release|size of the faxed software package|size of the quoted software build|size of the quoted program build|size of the quoted application build|size of the quoted software installer|size of the quoted application installer|size of the quoted software bundle|size of the quoted application bundle|size of the quoted software archive|size of the quoted application archive|size of the quoted software distribution|size of the quoted application distribution|size of the quoted software version|size of the quoted software release|size of the quoted software package|size of the printed software build|size of the printed program build|size of the printed application build|size of the printed software installer|size of the printed application installer|size of the printed software bundle|size of the printed application bundle|size of the printed software archive|size of the printed application archive|size of the printed software distribution|size of the printed application distribution|size of the printed software version|size of the printed software release|size of the printed software package|size of the written software build|size of the written program build|size of the written application build|size of the written software installer|size of the written application installer|size of the written software bundle|size of the written application bundle|size of the written software archive|size of the written application archive|size of the written software distribution|size of the written application distribution|size of the written software version|size of the written software release|size of the written software package|size of the typed software build|size of the typed program build|size of the typed application build|size of the typed software installer|size of the typed application installer|size of the typed software bundle|size of the typed application bundle|size of the typed software archive|size of the typed application archive|size of the typed software distribution|size of the typed application distribution|size of the typed software version|size of the typed software release|size of the typed software package|size of the entered software build|size of the entered program build|size of the entered application build|size of the entered software installer|size of the entered application installer|size of the entered software bundle|size of the entered application bundle|size of the entered software archive|size of the entered application archive|size of the entered software distribution|size of the entered application distribution|size of the entered software version|size of the entered software release|size of the entered software package|size of the recorded software build|size of the recorded program build|size of the recorded application build|size of the recorded software installer|size of the recorded application installer|size of the recorded software bundle|size of the recorded application bundle|size of the recorded software archive|size of the recorded application archive|size of the recorded software distribution|size of the recorded application distribution|size of the recorded software version|size of the recorded software release|size of the recorded software package|size of the logged software build|size of the logged program build|size of the logged application build|size of the logged software installer|size of the logged application installer|size of the logged software bundle|size of the logged application bundle|size of the logged software archive|size of the logged application archive|size of the logged software distribution|size of the logged application distribution|size of the logged software version|size of the logged software release|size of the logged software package|size of the filed software build|size of the filed program build|size of the filed application build|size of the filed software installer|size of the filed application installer|size of the filed software bundle|size of the filed application bundle|size of the filed software archive|size of the filed application archive|size of the filed software distribution|size of the filed application distribution|size of the filed software version|size of the filed software release|size of the filed software package|size of the archived software build|size of the archived program build|size of the archived application build|size of the archived software installer|size of the archived application installer|size of the archived software bundle|size of the archived application bundle|size of the archived software archive|size of the archived application archive|size of the archived software distribution|size of the archived application distribution|size of the archived software version|size of the archived software release|size of the archived software package|size of the stored software build|size of the stored program build|size of the stored application build|size of the stored software installer|size of the stored application installer|size of the stored software bundle|size of the stored application bundle|size of the stored software archive|size of the stored application archive|size of the stored software distribution|size of the stored application distribution|size of the stored software version|size of the stored software release|size of the stored software package|size of the saved software build|size of the saved program build|size of the saved application build|size of the saved software installer|size of the saved application installer|size of the saved software bundle|size of the saved application bundle|size of the saved software archive|size of the saved application archive|size of the saved software distribution|size of the saved application distribution|size of the saved software version|size of the saved software release|size of the saved software package|size of the provided software build|size of the provided program build|size of the provided application build|size of the provided software installer|size of the provided application installer|size of the provided software bundle|size of the provided application bundle|size of the provided software archive|size of the provided application archive|size of the provided software distribution|size of the provided application distribution|size of the provided software version|size of the provided software release|size of the provided software package|size of the supplied software build|size of the supplied program build|size of the supplied application build|size of the supplied software installer|size of the supplied application installer|size of the supplied software bundle|size of the supplied application bundle|size of the supplied software archive|size of the supplied application archive|size of the supplied software distribution|size of the supplied application distribution|size of the supplied software version|size of the supplied software release|size of the supplied software package|size of the sent software build|size of the sent program build|size of the sent application build|size of the sent software installer|size of the sent application installer|size of the sent software bundle|size of the sent application bundle|size of the sent software archive|size of the sent application archive|size of the sent software distribution|size of the sent application distribution|size of the sent software version|size of the sent software release|size of the sent software package|size of the received software build|size of the received program build|size of the received application build|size of the received software installer|size of the received application installer|size of the received software bundle|size of the received application bundle|size of the received software archive|size of the received application archive|size of the received software distribution|size of the received application distribution|size of the received software version|size of the received software release|size of the received software package|size of the perfect software build|size of the perfect program build|size of the perfect application build|size of the perfect software installer|size of the perfect application installer|size of the perfect software bundle|size of the perfect application bundle|size of the perfect software archive|size of the perfect application archive|size of the perfect software distribution|size of the perfect application distribution|size of the perfect software version|size of the perfect software release|size of the perfect software package|size of the typical software build|size of the typical program build|size of the typical application build|size of the typical software installer|size of the typical application installer|size of the typical software bundle|size of the typical application bundle|size of the typical software archive|size of the typical application archive|size of the typical software distribution|size of the typical application distribution|size of the typical software version|size of the typical software release|size of the typical software package|size of the given software build|size of the given program build|size of the given application build|size of the given software installer|size of the given application installer|size of the given software bundle|size of the given application bundle|size of the given software archive|size of the given application archive|size of the given software distribution|size of the given application distribution|size of the given software version|size of the given software release|size of the given software package|size of the ideal software build|size of the ideal program build|size of the ideal application build|size of the ideal software installer|size of the ideal application installer|size of the ideal software bundle|size of the ideal application bundle|size of the ideal software archive|size of the ideal application archive|size of the ideal software distribution|size of the ideal application distribution|size of the ideal software version|size of the ideal software release|size of the ideal software package|size of the flawless software build|size of the flawless program build|size of the flawless application build|size of the flawless software installer|size of the flawless application installer|size of the flawless software bundle|size of the flawless application bundle|size of the flawless software archive|size of the flawless application archive|size of the flawless software distribution|size of the flawless application distribution|size of the flawless software version|size of the flawless software release|size of the flawless software package|size of the faultless software build|size of the faultless program build|size of the faultless application build|size of the faultless software installer|size of the faultless application installer|size of the faultless software bundle|size of the faultless application bundle|size of the faultless software archive|size of the faultless application archive|size of the faultless software distribution|size of the faultless application distribution|size of the faultless software version|size of the faultless software release|size of the faultless software package|size of the impeccable software build|size of the impeccable program build|size of the impeccable application build|size of the impeccable software installer|size of the impeccable application installer|size of the impeccable software bundle|size of the impeccable application bundle|size of the impeccable software archive|size of the impeccable application archive|size of the impeccable software distribution|size of the impeccable application distribution|size of the impeccable software version|size of the impeccable software release|size of the impeccable software package|size of the exemplary software build|size of the exemplary program build|size of the exemplary application build|size of the exemplary software installer|size of the exemplary application installer|size of the exemplary software bundle|size of the exemplary application bundle|size of the exemplary software archive|size of the exemplary application archive|size of the exemplary software distribution|size of the exemplary application distribution|size of the exemplary software version|size of the exemplary software release|size of the exemplary software package|size of the model software build|size of the model program build|size of the model application build|size of the model software installer|size of the model application installer|size of the model software bundle|size of the model application bundle|size of the model software archive|size of the model application archive|size of the model software distribution|size of the model application distribution|size of the model software version|size of the model software release|size of the model software package|size of the classic software build|size of the classic program build|size of the classic application build|size of the classic software installer|size of the classic application installer|size of the classic software bundle|size of the classic application bundle|size of the classic software archive|size of the classic application archive|size of the classic software distribution|size of the classic application distribution|size of the classic software version|size of the classic software release|size of the classic software package|size of the latter software build|size of the latter program build|size of the latter application build|size of the latter software installer|size of the latter application installer|size of the latter software bundle|size of the latter application bundle|size of the latter software archive|size of the latter application archive|size of the latter software distribution|size of the latter application distribution|size of the latter software version|size of the latter software release|size of the latter software package|size of the erstwhile software build|size of the erstwhile program build|size of the erstwhile application build|size of the erstwhile software installer|size of the erstwhile application installer|size of the erstwhile software bundle|size of the erstwhile application bundle|size of the erstwhile software archive|size of the erstwhile application archive|size of the erstwhile software distribution|size of the erstwhile application distribution|size of the erstwhile software version|size of the erstwhile software release|size of the erstwhile software package|size of the would-be software build|size of the would-be program build|size of the would-be application build|size of the would-be software installer|size of the would-be application installer|size of the would-be software bundle|size of the would-be application bundle|size of the would-be software archive|size of the would-be application archive|size of the would-be software distribution|size of the would-be application distribution|size of the would-be software version|size of the would-be software release|size of the would-be software package|size of the identical software build|size of the identical program build|size of the identical application build|size of the identical software installer|size of the identical application installer|size of the identical software bundle|size of the identical application bundle|size of the identical software archive|size of the identical application archive|size of the identical software distribution|size of the identical application distribution|size of the identical software version|size of the identical software release|size of the identical software package|size of the respective software build|size of the respective program build|size of the respective application build|size of the respective software installer|size of the respective application installer|size of the respective software bundle|size of the respective application bundle|size of the respective software archive|size of the respective application archive|size of the respective software distribution|size of the respective application distribution|size of the respective software version|size of the respective software release|size of the respective software package|size of the stated software build|size of the stated program build|size of the stated application build|size of the stated software installer|size of the stated application installer|size of the stated software bundle|size of the stated application bundle|size of the stated software archive|size of the stated application archive|size of the stated software distribution|size of the stated application distribution|size of the stated software version|size of the stated software release|size of the stated software package|size of the named software build|size of the named program build|size of the named application build|size of the named software installer|size of the named application installer|size of the named software bundle|size of the named application bundle|size of the named software archive|size of the named application archive|size of the named software distribution|size of the named application distribution|size of the named software version|size of the named software release|size of the named software package|size of the listed software build|size of the listed program build|size of the listed application build|size of the listed software installer|size of the listed application installer|size of the listed software bundle|size of the listed application bundle|size of the listed software archive|size of the listed application archive|size of the listed software distribution|size of the listed application distribution|size of the listed software version|size of the listed software release|size of the listed software package|size of the shown software build|size of the shown program build|size of the shown application build|size of the shown software installer|size of the shown application installer|size of the shown software bundle|size of the shown application bundle|size of the shown software archive|size of the shown application archive|size of the shown software distribution|size of the shown application distribution|size of the shown software version|size of the shown software release|size of the shown software package|size of the displayed software build|size of the displayed program build|size of the displayed application build|size of the displayed software installer|size of the displayed application installer|size of the displayed software bundle|size of the displayed application bundle|size of the displayed software archive|size of the displayed application archive|size of the displayed software distribution|size of the displayed application distribution|size of the displayed software version|size of the displayed software release|size of the displayed software package|size of the indicated software build|size of the indicated program build|size of the indicated application build|size of the indicated software installer|size of the indicated application installer|size of the indicated software bundle|size of the indicated application bundle|size of the indicated software archive|size of the indicated application archive|size of the indicated software distribution|size of the indicated application distribution|size of the indicated software version|size of the indicated software release|size of the indicated software package|size of the mentioned software build|size of the mentioned program build|size of the mentioned application build|size of the mentioned software installer|size of the mentioned application installer|size of the mentioned software bundle|size of the mentioned application bundle|size of the mentioned software archive|size of the mentioned application archive|size of the mentioned software distribution|size of the mentioned application distribution|size of the mentioned software version|size of the mentioned software release|size of the mentioned software package|size of the described software build|size of the described program build|size of the described application build|size of the described software installer|size of the described application installer|size of the described software bundle|size of the described application bundle|size of the described software archive|size of the described application archive|size of the described software distribution|size of the described application distribution|size of the described software version|size of the described software release|size of the described software package|size of the noted software build|size of the noted program build|size of the noted application build|size of the noted software installer|size of the noted application installer|size of the noted software bundle|size of the noted application bundle|size of the noted software archive|size of the noted application archive|size of the noted software distribution|size of the noted application distribution|size of the noted software version|size of the noted software release|size of the noted software package|size of the cited software build|size of the cited program build|size of the cited application build|size of the cited software installer|size of the cited application installer|size of the cited software bundle|size of the cited application bundle|size of the cited software archive|size of the cited application archive|size of the cited software distribution|size of the cited application distribution|size of the cited software version|size of the cited software release|size of the cited software package|size of the utter software build|size of the utter program build|size of the utter application build|size of the utter software installer|size of the utter application installer|size of the utter software bundle|size of the utter application bundle|size of the utter software archive|size of the utter application archive|size of the utter software distribution|size of the utter application distribution|size of the utter software version|size of the utter software release|size of the utter software package|size of the sheer software build|size of the sheer program build|size of the sheer application build|size of the sheer software installer|size of the sheer application installer|size of the sheer software bundle|size of the sheer application bundle|size of the sheer software archive|size of the sheer application archive|size of the sheer software distribution|size of the sheer application distribution|size of the sheer software version|size of the sheer software release|size of the sheer software package|size of the mere software build|size of the mere program build|size of the mere application build|size of the mere software installer|size of the mere application installer|size of the mere software bundle|size of the mere application bundle|size of the mere software archive|size of the mere application archive|size of the mere software distribution|size of the mere application distribution|size of the mere software version|size of the mere software release|size of the mere software package|size of the very software build|size of the very program build|size of the very application build|size of the very software installer|size of the very application installer|size of the very software bundle|size of the very application bundle|size of the very software archive|size of the very application archive|size of the very software distribution|size of the very application distribution|size of the very software version|size of the very software release|size of the very software package|size of the own software build|size of the own program build|size of the own application build|size of the own software installer|size of the own application installer|size of the own software bundle|size of the own application bundle|size of the own software archive|size of the own application archive|size of the own software distribution|size of the own application distribution|size of the own software version|size of the own software release|size of the own software package|size of the same software build|size of the same program build|size of the same application build|size of the same software installer|size of the same application installer|size of the same software bundle|size of the same application bundle|size of the same software archive|size of the same application archive|size of the same software distribution|size of the same application distribution|size of the same software version|size of the same software release|size of the same software package|size of the other software build|size of the other program build|size of the other application build|size of the other software installer|size of the other application installer|size of the other software bundle|size of the other application bundle|size of the other software archive|size of the other application archive|size of the other software distribution|size of the other application distribution|size of the other software version|size of the other software release|size of the other software package|size of the another software build|size of the another program build|size of the another application build|size of the another software installer|size of the another application installer|size of the another software bundle|size of the another application bundle|size of the another software archive|size of the another application archive|size of the another software distribution|size of the another application distribution|size of the another software version|size of the another software release|size of the another software package|size of the each software build|size of the each program build|size of the each application build|size of the each software installer|size of the each application installer|size of the each software bundle|size of the each application bundle|size of the each software archive|size of the each application archive|size of the each software distribution|size of the each application distribution|size of the each software version|size of the each software release|size of the each software package|size of the every software build|size of the every program build|size of the every application build|size of the every software installer|size of the every application installer|size of the every software bundle|size of the every application bundle|size of the every software archive|size of the every application archive|size of the every software distribution|size of the every application distribution|size of the every software version|size of the every software release|size of the every software package|size of the any software build|size of the any program build|size of the any application build|size of the any software installer|size of the any application installer|size of the any software bundle|size of the any application bundle|size of the any software archive|size of the any application archive|size of the any software distribution|size of the any application distribution|size of the any software version|size of the any software release|size of the any software package|size of the top-level software build|size of the top-level program build|size of the top-level application build|size of the top-level software installer|size of the top-level application installer|size of the top-level software bundle|size of the top-level application bundle|size of the top-level software archive|size of the top-level application archive|size of the top-level software distribution|size of the top-level application distribution|size of the top-level software version|size of the top-level software release|size of the top-level software package|size of the first-class software build|size of the first-class program build|size of the first-class application build|size of the first-class software installer|size of the first-class application installer|size of the first-class software bundle|size of the first-class application bundle|size of the first-class software archive|size of the first-class application archive|size of the first-class software distribution|size of the first-class application distribution|size of the first-class software version|size of the first-class software release|size of the first-class software package|size of the world-class software build|size of the world-class program build|size of the world-class application build|size of the world-class software installer|size of the world-class application installer|size of the world-class software bundle|size of the world-class application bundle|size of the world-class software archive|size of the world-class application archive|size of the world-class software distribution|size of the world-class application distribution|size of the world-class software version|size of the world-class software release|size of the world-class software package|size of the high-quality software build|size of the high-quality program build|size of the high-quality application build|size of the high-quality software installer|size of the high-quality application installer|size of the high-quality software bundle|size of the high-quality application bundle|size of the high-quality software archive|size of the high-quality application archive|size of the high-quality software distribution|size of the high-quality application distribution|size of the high-quality software version|size of the high-quality software release|size of the high-quality software package|size of the well-known software build|size of the well-known program build|size of the well-known application build|size of the well-known software installer|size of the well-known application installer|size of the well-known software bundle|size of the well-known application bundle|size of the well-known software archive|size of the well-known application archive|size of the well-known software distribution|size of the well-known application distribution|size of the well-known software version|size of the well-known software release|size of the well-known software package|size of the so-called software build|size of the so-called program build|size of the so-called application build|size of the so-called software installer|size of the so-called application installer|size of the so-called software bundle|size of the so-called application bundle|size of the so-called software archive|size of the so-called application archive|size of the so-called software distribution|size of the so-called application distribution|size of the so-called software version|size of the so-called software release|size of the so-called software package|size of the above-mentioned software build|size of the above-mentioned program build|size of the above-mentioned application build|size of the above-mentioned software installer|size of the above-mentioned application installer|size of the above-mentioned software bundle|size of the above-mentioned application bundle|size of the above-mentioned software archive|size of the above-mentioned application archive|size of the above-mentioned software distribution|size of the above-mentioned application distribution|size of the above-mentioned software version|size of the above-mentioned software release|size of the above-mentioned software package|size of the global software build|size of the global program build|size of the global application build|size of the global software installer|size of the global application installer|size of the global software bundle|size of the global application bundle|size of the global software archive|size of the global application archive|size of the global software distribution|size of the global application distribution|size of the global software version|size of the global software release|size of the global software package|size of the worldwide software build|size of the worldwide program build|size of the worldwide application build|size of the worldwide software installer|size of the worldwide application installer|size of the worldwide software bundle|size of the worldwide application bundle|size of the worldwide software archive|size of the worldwide application archive|size of the worldwide software distribution|size of the worldwide application distribution|size of the worldwide software version|size of the worldwide software release|size of the worldwide software package|size of the international software build|size of the international program build|size of the international application build|size of the international software installer|size of the international application installer|size of the international software bundle|size of the international application bundle|size of the international software archive|size of the international application archive|size of the international software distribution|size of the international application distribution|size of the international software version|size of the international software release|size of the international software package|size of the national software build|size of the national program build|size of the national application build|size of the national software installer|size of the national application installer|size of the national software bundle|size of the national application bundle|size of the national software archive|size of the national application archive|size of the national software distribution|size of the national application distribution|size of the national software version|size of the national software release|size of the national software package|size of the local software build|size of the local program build|size of the local application build|size of the local software installer|size of the local application installer|size of the local software bundle|size of the local application bundle|size of the local software archive|size of the local application archive|size of the local software distribution|size of the local application distribution|size of the local software version|size of the local software release|size of the local software package|size of the regional software build|size of the regional program build|size of the regional application build|size of the regional software installer|size of the regional application installer|size of the regional software bundle|size of the regional application bundle|size of the regional software archive|size of the regional application archive|size of the regional software distribution|size of the regional application distribution|size of the regional software version|size of the regional software release|size of the regional software package|size of the timeless software build|size of the timeless program build|size of the timeless application build|size of the timeless software installer|size of the timeless application installer|size of the timeless software bundle|size of the timeless application bundle|size of the timeless software archive|size of the timeless application archive|size of the timeless software distribution|size of the timeless application distribution|size of the timeless software version|size of the timeless software release|size of the timeless software package|size of the definite software build|size of the definite program build|size of the definite application build|size of the definite software installer|size of the definite application installer|size of the definite software bundle|size of the definite application bundle|size of the definite software archive|size of the definite application archive|size of the definite software distribution|size of the definite application distribution|size of the definite software version|size of the definite software release|size of the definite software package|size of the absolute software build|size of the absolute program build|size of the absolute application build|size of the absolute software installer|size of the absolute application installer|size of the absolute software bundle|size of the absolute application bundle|size of the absolute software archive|size of the absolute application archive|size of the absolute software distribution|size of the absolute application distribution|size of the absolute software version|size of the absolute software release|size of the absolute software package|size of the pure software build|size of the pure program build|size of the pure application build|size of the pure software installer|size of the pure application installer|size of the pure software bundle|size of the pure application bundle|size of the pure software archive|size of the pure application archive|size of the pure software distribution|size of the pure application distribution|size of the pure software version|size of the pure software release|size of the pure software package|size of the plain software build|size of the plain program build|size of the plain application build|size of the plain software installer|size of the plain application installer|size of the plain software bundle|size of the plain application bundle|size of the plain software archive|size of the plain application archive|size of the plain software distribution|size of the plain application distribution|size of the plain software version|size of the plain software release|size of the plain software package|size of the simple software build|size of the simple program build|size of the simple application build|size of the simple software installer|size of the simple application installer|size of the simple software bundle|size of the simple application bundle|size of the simple software archive|size of the simple application archive|size of the simple software distribution|size of the simple application distribution|size of the simple software version|size of the simple software release|size of the simple software package|size of the usual software build|size of the usual program build|size of the usual application build|size of the usual software installer|size of the usual application installer|size of the usual software bundle|size of the usual application bundle|size of the usual software archive|size of the usual application archive|size of the usual software distribution|size of the usual application distribution|size of the usual software version|size of the usual software release|size of the usual software package|size of the advanced software build|size of the advanced program build|size of the advanced application build|size of the advanced software installer|size of the advanced application installer|size of the advanced software bundle|size of the advanced application bundle|size of the advanced software archive|size of the advanced application archive|size of the advanced software distribution|size of the advanced application distribution|size of the advanced software version|size of the advanced software release|size of the advanced software package|size of the premium software build|size of the premium program build|size of the premium application build|size of the premium software installer|size of the premium application installer|size of the premium software bundle|size of the premium application bundle|size of the premium software archive|size of the premium application archive|size of the premium software distribution|size of the premium application distribution|size of the premium software version|size of the premium software release|size of the premium software package|size of the best software build|size of the best program build|size of the best application build|size of the best software installer|size of the best application installer|size of the best software bundle|size of the best application bundle|size of the best software archive|size of the best application archive|size of the best software distribution|size of the best application distribution|size of the best software version|size of the best software release|size of the best software package|size of the finest software build|size of the finest program build|size of the finest application build|size of the finest software installer|size of the finest application installer|size of the finest software bundle|size of the finest application bundle|size of the finest software archive|size of the finest application archive|size of the finest software distribution|size of the finest application distribution|size of the finest software version|size of the finest software release|size of the finest software package|size of the greatest software build|size of the greatest program build|size of the greatest application build|size of the greatest software installer|size of the greatest application installer|size of the greatest software bundle|size of the greatest application bundle|size of the greatest software archive|size of the greatest application archive|size of the greatest software distribution|size of the greatest application distribution|size of the greatest software version|size of the greatest software release|size of the greatest software package|size of the distinct software build|size of the distinct program build|size of the distinct application build|size of the distinct software installer|size of the distinct application installer|size of the distinct software bundle|size of the distinct application bundle|size of the distinct software archive|size of the distinct application archive|size of the distinct software distribution|size of the distinct application distribution|size of the distinct software version|size of the distinct software release|size of the distinct software package|size of the separate software build|size of the separate program build|size of the separate application build|size of the separate software installer|size of the separate application installer|size of the separate software bundle|size of the separate application bundle|size of the separate software archive|size of the separate application archive|size of the separate software distribution|size of the separate application distribution|size of the separate software version|size of the separate software release|size of the separate software package|size of the individual software build|size of the individual program build|size of the individual application build|size of the individual software installer|size of the individual application installer|size of the individual software bundle|size of the individual application bundle|size of the individual software archive|size of the individual application archive|size of the individual software distribution|size of the individual application distribution|size of the individual software version|size of the individual software release|size of the individual software package|size of the personal software build|size of the personal program build|size of the personal application build|size of the personal software installer|size of the personal application installer|size of the personal software bundle|size of the personal application bundle|size of the personal software archive|size of the personal application archive|size of the personal software distribution|size of the personal application distribution|size of the personal software version|size of the personal software release|size of the personal software package|size of the private software build|size of the private program build|size of the private application build|size of the private software installer|size of the private application installer|size of the private software bundle|size of the private application bundle|size of the private software archive|size of the private application archive|size of the private software distribution|size of the private application distribution|size of the private software version|size of the private software release|size of the private software package|size of the public software build|size of the public program build|size of the public application build|size of the public software installer|size of the public application installer|size of the public software bundle|size of the public application bundle|size of the public software archive|size of the public application archive|size of the public software distribution|size of the public application distribution|size of the public software version|size of the public software release|size of the public software package|size of the formal software build|size of the formal program build|size of the formal application build|size of the formal software installer|size of the formal application installer|size of the formal software bundle|size of the formal application bundle|size of the formal software archive|size of the formal application archive|size of the formal software distribution|size of the formal application distribution|size of the formal software version|size of the formal software release|size of the formal software package|size of the informal software build|size of the informal program build|size of the informal application build|size of the informal software installer|size of the informal application installer|size of the informal software bundle|size of the informal application bundle|size of the informal software archive|size of the informal application archive|size of the informal software distribution|size of the informal application distribution|size of the informal software version|size of the informal software release|size of the informal software package|size of the real software build|size of the real program build|size of the real application build|size of the real software installer|size of the real application installer|size of the real software bundle|size of the real application bundle|size of the real software archive|size of the real application archive|size of the real software distribution|size of the real application distribution|size of the real software version|size of the real software release|size of the real software package|size of the true software build|size of the true program build|size of the true application build|size of the true software installer|size of the true application installer|size of the true software bundle|size of the true application bundle|size of the true software archive|size of the true application archive|size of the true software distribution|size of the true application distribution|size of the true software version|size of the true software release|size of the true software package|size of the genuine software build|size of the genuine program build|size of the genuine application build|size of the genuine software installer|size of the genuine application installer|size of the genuine software bundle|size of the genuine application bundle|size of the genuine software archive|size of the genuine application archive|size of the genuine software distribution|size of the genuine application distribution|size of the genuine software version|size of the genuine software release|size of the genuine software package|size of the authentic software build|size of the authentic program build|size of the authentic application build|size of the authentic software installer|size of the authentic application installer|size of the authentic software bundle|size of the authentic application bundle|size of the authentic software archive|size of the authentic application archive|size of the authentic software distribution|size of the authentic application distribution|size of the authentic software version|size of the authentic software release|size of the authentic software package|size of the valid software build|size of the valid program build|size of the valid application build|size of the valid software installer|size of the valid application installer|size of the valid software bundle|size of the valid application bundle|size of the valid software archive|size of the valid application archive|size of the valid software distribution|size of the valid application distribution|size of the valid software version|size of the valid software release|size of the valid software package|size of the proper software build|size of the proper program build|size of the proper application build|size of the proper software installer|size of the proper application installer|size of the proper software bundle|size of the proper application bundle|size of the proper software archive|size of the proper application archive|size of the proper software distribution|size of the proper application distribution|size of the proper software version|size of the proper software release|size of the proper software package|size of the correct software build|size of the correct program build|size of the correct application build|size of the correct software installer|size of the correct application installer|size of the correct software bundle|size of the correct application bundle|size of the correct software archive|size of the correct application archive|size of the correct software distribution|size of the correct application distribution|size of the correct software version|size of the correct software release|size of the correct software package|size of the exact software build|size of the exact program build|size of the exact application build|size of the exact software installer|size of the exact application installer|size of the exact software bundle|size of the exact application bundle|size of the exact software archive|size of the exact application archive|size of the exact software distribution|size of the exact application distribution|size of the exact software version|size of the exact software release|size of the exact software package|size of the precise software build|size of the precise program build|size of the precise application build|size of the precise software installer|size of the precise application installer|size of the precise software bundle|size of the precise application bundle|size of the precise software archive|size of the precise application archive|size of the precise software distribution|size of the precise application distribution|size of the precise software version|size of the precise software release|size of the precise software package|size of the combined software build|size of the combined program build|size of the combined application build|size of the combined software installer|size of the combined application installer|size of the combined software bundle|size of the combined application bundle|size of the combined software archive|size of the combined application archive|size of the combined software distribution|size of the combined application distribution|size of the combined software version|size of the combined software release|size of the combined software package|size of the merged software build|size of the merged program build|size of the merged application build|size of the merged software installer|size of the merged application installer|size of the merged software bundle|size of the merged application bundle|size of the merged software archive|size of the merged application archive|size of the merged software distribution|size of the merged application distribution|size of the merged software version|size of the merged software release|size of the merged software package|size of the unified software build|size of the unified program build|size of the unified application build|size of the unified software installer|size of the unified application installer|size of the unified software bundle|size of the unified application bundle|size of the unified software archive|size of the unified application archive|size of the unified software distribution|size of the unified application distribution|size of the unified software version|size of the unified software release|size of the unified software package|size of the joint software build|size of the joint program build|size of the joint application build|size of the joint software installer|size of the joint application installer|size of the joint software bundle|size of the joint application bundle|size of the joint software archive|size of the joint application archive|size of the joint software distribution|size of the joint application distribution|size of the joint software version|size of the joint software release|size of the joint software package|size of the collective software build|size of the collective program build|size of the collective application build|size of the collective software installer|size of the collective application installer|size of the collective software bundle|size of the collective application bundle|size of the collective software archive|size of the collective application archive|size of the collective software distribution|size of the collective application distribution|size of the collective software version|size of the collective software release|size of the collective software package|size of the shared software build|size of the shared program build|size of the shared application build|size of the shared software installer|size of the shared application installer|size of the shared software bundle|size of the shared application bundle|size of the shared software archive|size of the shared application archive|size of the shared software distribution|size of the shared application distribution|size of the shared software version|size of the shared software release|size of the shared software package|size of the sole software build|size of the sole program build|size of the sole application build|size of the sole software installer|size of the sole application installer|size of the sole software bundle|size of the sole application bundle|size of the sole software archive|size of the sole application archive|size of the sole software distribution|size of the sole application distribution|size of the sole software version|size of the sole software release|size of the sole software package|size of the single software build|size of the single program build|size of the single application build|size of the single software installer|size of the single application installer|size of the single software bundle|size of the single application bundle|size of the single software archive|size of the single application archive|size of the single software distribution|size of the single application distribution|size of the single software version|size of the single software release|size of the single software package|size of the only software build|size of the only program build|size of the only application build|size of the only software installer|size of the only application installer|size of the only software bundle|size of the only application bundle|size of the only software archive|size of the only application archive|size of the only software distribution|size of the only application distribution|size of the only software version|size of the only software release|size of the only software package|size of the lone software build|size of the lone program build|size of the lone application build|size of the lone software installer|size of the lone application installer|size of the lone software bundle|size of the lone application bundle|size of the lone software archive|size of the lone application archive|size of the lone software distribution|size of the lone application distribution|size of the lone software version|size of the lone software release|size of the lone software package|size of the unique software build|size of the unique program build|size of the unique application build|size of the unique software installer|size of the unique application installer|size of the unique software bundle|size of the unique application bundle|size of the unique software archive|size of the unique application archive|size of the unique software distribution|size of the unique application distribution|size of the unique software version|size of the unique software release|size of the unique software package|size of the singular software build|size of the singular program build|size of the singular application build|size of the singular software installer|size of the singular application installer|size of the singular software bundle|size of the singular application bundle|size of the singular software archive|size of the singular application archive|size of the singular software distribution|size of the singular application distribution|size of the singular software version|size of the singular software release|size of the singular software package|size of the exclusive software build|size of the exclusive program build|size of the exclusive application build|size of the exclusive software installer|size of the exclusive application installer|size of the exclusive software bundle|size of the exclusive application bundle|size of the exclusive software archive|size of the exclusive application archive|size of the exclusive software distribution|size of the exclusive application distribution|size of the exclusive software version|size of the exclusive software release|size of the exclusive software package|size of the dedicated software build|size of the dedicated program build|size of the dedicated application build|size of the dedicated software installer|size of the dedicated application installer|size of the dedicated software bundle|size of the dedicated application bundle|size of the dedicated software archive|size of the dedicated application archive|size of the dedicated software distribution|size of the dedicated application distribution|size of the dedicated software version|size of the dedicated software release|size of the dedicated software package|size of the special software build|size of the special program build|size of the special application build|size of the special software installer|size of the special application installer|size of the special software bundle|size of the special application bundle|size of the special software archive|size of the special application archive|size of the special software distribution|size of the special application distribution|size of the special software version|size of the special software release|size of the special software package|size of the particular software build|size of the particular program build|size of the particular application build|size of the particular software installer|size of the particular application installer|size of the particular software bundle|size of the particular application bundle|size of the particular software archive|size of the particular application archive|size of the particular software distribution|size of the particular application distribution|size of the particular software version|size of the particular software release|size of the particular software package|size of the specific software build|size of the specific program build|size of the specific application build|size of the specific software installer|size of the specific application installer|size of the specific software bundle|size of the specific application bundle|size of the specific software archive|size of the specific application archive|size of the specific software distribution|size of the specific application distribution|size of the specific software version|size of the specific software release|size of the specific software package|size of the certain software build|size of the certain program build|size of the certain application build|size of the certain software installer|size of the certain application installer|size of the certain software bundle|size of the certain application bundle|size of the certain software archive|size of the certain application archive|size of the certain software distribution|size of the certain application distribution|size of the certain software version|size of the certain software release|size of the certain software package|size of the canonical software build|size of the canonical program build|size of the canonical application build|size of the canonical software installer|size of the canonical application installer|size of the canonical software bundle|size of the canonical application bundle|size of the canonical software archive|size of the canonical application archive|size of the canonical software distribution|size of the canonical application distribution|size of the canonical software version|size of the canonical software release|size of the canonical software package|size of the authoritative software build|size of the authoritative program build|size of the authoritative application build|size of the authoritative software installer|size of the authoritative application installer|size of the authoritative software bundle|size of the authoritative application bundle|size of the authoritative software archive|size of the authoritative application archive|size of the authoritative software distribution|size of the authoritative application distribution|size of the authoritative software version|size of the authoritative software release|size of the authoritative software package|size of the official software build|size of the official program build|size of the official application build|size of the official software installer|size of the official application installer|size of the official software bundle|size of the official application bundle|size of the official software archive|size of the official application archive|size of the official software distribution|size of the official application distribution|size of the official software version|size of the official software release|size of the official software package|size of the standard software build|size of the standard program build|size of the standard application build|size of the standard software installer|size of the standard application installer|size of the standard software bundle|size of the standard application bundle|size of the standard software archive|size of the standard application archive|size of the standard software distribution|size of the standard application distribution|size of the standard software version|size of the standard software release|size of the standard software package|size of the regular software build|size of the regular program build|size of the regular application build|size of the regular software installer|size of the regular application installer|size of the regular software bundle|size of the regular application bundle|size of the regular software archive|size of the regular application archive|size of the regular software distribution|size of the regular application distribution|size of the regular software version|size of the regular software release|size of the regular software package|size of the normal software build|size of the normal program build|size of the normal application build|size of the normal software installer|size of the normal application installer|size of the normal software bundle|size of the normal application bundle|size of the normal software archive|size of the normal application archive|size of the normal software distribution|size of the normal application distribution|size of the normal software version|size of the normal software release|size of the normal software package|size of the ordinary software build|size of the ordinary program build|size of the ordinary application build|size of the ordinary software installer|size of the ordinary application installer|size of the ordinary software bundle|size of the ordinary application bundle|size of the ordinary software archive|size of the ordinary application archive|size of the ordinary software distribution|size of the ordinary application distribution|size of the ordinary software version|size of the ordinary software release|size of the ordinary software package|size of the common software build|size of the common program build|size of the common application build|size of the common software installer|size of the common application installer|size of the common software bundle|size of the common application bundle|size of the common software archive|size of the common application archive|size of the common software distribution|size of the common application distribution|size of the common software version|size of the common software release|size of the common software package|size of the general software build|size of the general program build|size of the general application build|size of the general software installer|size of the general application installer|size of the general software bundle|size of the general application bundle|size of the general software archive|size of the general application archive|size of the general software distribution|size of the general application distribution|size of the general software version|size of the general software release|size of the general software package|size of the generic software build|size of the generic program build|size of the generic application build|size of the generic software installer|size of the generic application installer|size of the generic software bundle|size of the generic application bundle|size of the generic software archive|size of the generic application archive|size of the generic software distribution|size of the generic application distribution|size of the generic software version|size of the generic software release|size of the generic software package|size of the universal software build|size of the universal program build|size of the universal application build|size of the universal software installer|size of the universal application installer|size of the universal software bundle|size of the universal application bundle|size of the universal software archive|size of the universal application archive|size of the universal software distribution|size of the universal application distribution|size of the universal software version|size of the universal software release|size of the universal software package|size of the overall software build|size of the overall program build|size of the overall application build|size of the overall software installer|size of the overall application installer|size of the overall software bundle|size of the overall application bundle|size of the overall software archive|size of the overall application archive|size of the overall software distribution|size of the overall application distribution|size of the overall software version|size of the overall software release|size of the overall software package|size of the total software build|size of the total program build|size of the total application build|size of the total software installer|size of the total application installer|size of the total software bundle|size of the total application bundle|size of the total software archive|size of the total application archive|size of the total software distribution|size of the total application distribution|size of the total software version|size of the total software release|size of the total software package|size of the whole software build|size of the whole program build|size of the whole application build|size of the whole software installer|size of the whole application installer|size of the whole software bundle|size of the whole application bundle|size of the whole software archive|size of the whole application archive|size of the whole software distribution|size of the whole application distribution|size of the whole software version|size of the whole software release|size of the whole software package|size of the entire software build|size of the entire program build|size of the entire application build|size of the entire software installer|size of the entire application installer|size of the entire software bundle|size of the entire application bundle|size of the entire software archive|size of the entire application archive|size of the entire software distribution|size of the entire application distribution|size of the entire software version|size of the entire software release|size of the entire software package|size of the complete software build|size of the complete program build|size of the complete application build|size of the complete software installer|size of the complete application installer|size of the complete software bundle|size of the complete application bundle|size of the complete software archive|size of the complete application archive|size of the complete software distribution|size of the complete application distribution|size of the complete software version|size of the complete software release|size of the complete software package|size of the full software build|size of the full program build|size of the full application build|size of the full software installer|size of the full application installer|size of the full software bundle|size of the full application bundle|size of the full software archive|size of the full application archive|size of the full software distribution|size of the full application distribution|size of the full software version|size of the full software release|size of the full software package|size of the head software build|size of the head program build|size of the head application build|size of the head software installer|size of the head application installer|size of the head software bundle|size of the head application bundle|size of the head software archive|size of the head application archive|size of the head software distribution|size of the head application distribution|size of the head software version|size of the head software release|size of the head software package|size of the top software build|size of the top program build|size of the top application build|size of the top software installer|size of the top application installer|size of the top software bundle|size of the top application bundle|size of the top software archive|size of the top application archive|size of the top software distribution|size of the top application distribution|size of the top software version|size of the top software release|size of the top software package|size of the focal software build|size of the focal program build|size of the focal application build|size of the focal software installer|size of the focal application installer|size of the focal software bundle|size of the focal application bundle|size of the focal software archive|size of the focal application archive|size of the focal software distribution|size of the focal application distribution|size of the focal software version|size of the focal software release|size of the focal software package|size of the pivotal software build|size of the pivotal program build|size of the pivotal application build|size of the pivotal software installer|size of the pivotal application installer|size of the pivotal software bundle|size of the pivotal application bundle|size of the pivotal software archive|size of the pivotal application archive|size of the pivotal software distribution|size of the pivotal application distribution|size of the pivotal software version|size of the pivotal software release|size of the pivotal software package|size of the crucial software build|size of the crucial program build|size of the crucial application build|size of the crucial software installer|size of the crucial application installer|size of the crucial software bundle|size of the crucial application bundle|size of the crucial software archive|size of the crucial application archive|size of the crucial software distribution|size of the crucial application distribution|size of the crucial software version|size of the crucial software release|size of the crucial software package|size of the essential software build|size of the essential program build|size of the essential application build|size of the essential software installer|size of the essential application installer|size of the essential software bundle|size of the essential application bundle|size of the essential software archive|size of the essential application archive|size of the essential software distribution|size of the essential application distribution|size of the essential software version|size of the essential software release|size of the essential software package|size of the vital software build|size of the vital program build|size of the vital application build|size of the vital software installer|size of the vital application installer|size of the vital software bundle|size of the vital application bundle|size of the vital software archive|size of the vital application archive|size of the vital software distribution|size of the vital application distribution|size of the vital software version|size of the vital software release|size of the vital software package|size of the fundamental software build|size of the fundamental program build|size of the fundamental application build|size of the fundamental software installer|size of the fundamental application installer|size of the fundamental software bundle|size of the fundamental application bundle|size of the fundamental software archive|size of the fundamental application archive|size of the fundamental software distribution|size of the fundamental application distribution|size of the fundamental software version|size of the fundamental software release|size of the fundamental software package|size of the basic software build|size of the basic program build|size of the basic application build|size of the basic software installer|size of the basic application installer|size of the basic software bundle|size of the basic application bundle|size of the basic software archive|size of the basic application archive|size of the basic software distribution|size of the basic application distribution|size of the basic software version|size of the basic software release|size of the basic software package|size of the core software build|size of the core program build|size of the core application build|size of the core software installer|size of the core application installer|size of the core software bundle|size of the core application bundle|size of the core software archive|size of the core application archive|size of the core software distribution|size of the core application distribution|size of the core software version|size of the core software release|size of the core software package|size of the main software build|size of the main program build|size of the main application build|size of the main software installer|size of the main application installer|size of the main software bundle|size of the main application bundle|size of the main software archive|size of the main application archive|size of the main software distribution|size of the main application distribution|size of the main software version|size of the main software release|size of the main software package|size of the major software build|size of the major program build|size of the major application build|size of the major software installer|size of the major application installer|size of the major software bundle|size of the major application bundle|size of the major software archive|size of the major application archive|size of the major software distribution|size of the major application distribution|size of the major software version|size of the major software release|size of the major software package|size of the key software build|size of the key program build|size of the key application build|size of the key software installer|size of the key application installer|size of the key software bundle|size of the key application bundle|size of the key software archive|size of the key application archive|size of the key software distribution|size of the key application distribution|size of the key software version|size of the key software release|size of the key software package|size of the central software build|size of the central program build|size of the central application build|size of the central software installer|size of the central application installer|size of the central software bundle|size of the central application bundle|size of the central software archive|size of the central application archive|size of the central software distribution|size of the central application distribution|size of the central software version|size of the central software release|size of the central software package|size of the primary software build|size of the primary program build|size of the primary application build|size of the primary software installer|size of the primary application installer|size of the primary software bundle|size of the primary application bundle|size of the primary software archive|size of the primary application archive|size of the primary software distribution|size of the primary application distribution|size of the primary software version|size of the primary software release|size of the primary software package|size of the original software build|size of the original program build|size of the original application build|size of the original software installer|size of the original application installer|size of the original software bundle|size of the original application bundle|size of the original software archive|size of the original application archive|size of the original software distribution|size of the original application distribution|size of the original software version|size of the original software release|size of the original software package|size of the actual software build|size of the actual program build|size of the actual application build|size of the actual software installer|size of the actual application installer|size of the actual software bundle|size of the actual application bundle|size of the actual software archive|size of the actual application archive|size of the actual software distribution|size of the actual application distribution|size of the actual software version|size of the actual software release|size of the actual software package|size of the present software build|size of the present program build|size of the present application build|size of the present software installer|size of the present application installer|size of the present software bundle|size of the present application bundle|size of the present software archive|size of the present application archive|size of the present software distribution|size of the present application distribution|size of the present software version|size of the present software release|size of the present software package|size of the supreme software build|size of the paramount software build|size of the utmost software build|size of the prime software build|size of the premier software build|size of the preeminent software build|size of the dominant software build|size of the predominant software build|size of the overriding software build|size of the overarching software build|size of the cardinal software build|size of the concluding software build|size of the concluding program build|size of the concluding application build|size of the concluding software installer|size of the concluding application installer|size of the concluding software bundle|size of the concluding application bundle|size of the concluding software archive|size of the concluding application archive|size of the concluding software distribution|size of the concluding application distribution|size of the concluding software version|size of the concluding software release|size of the concluding software package|size of the terminal software build|size of the terminal program build|size of the terminal application build|size of the terminal software installer|size of the terminal application installer|size of the terminal software bundle|size of the terminal application bundle|size of the terminal software archive|size of the terminal application archive|size of the terminal software distribution|size of the terminal application distribution|size of the terminal software version|size of the terminal software release|size of the terminal software package|size of the closing software build|size of the closing program build|size of the closing application build|size of the closing software installer|size of the closing application installer|size of the closing software bundle|size of the closing application bundle|size of the closing software archive|size of the closing application archive|size of the closing software distribution|size of the closing application distribution|size of the closing software version|size of the closing software release|size of the closing software package|size of the initial software build|size of the initial program build|size of the initial application build|size of the initial software installer|size of the initial application installer|size of the initial software bundle|size of the initial application bundle|size of the initial software archive|size of the initial application archive|size of the initial software distribution|size of the initial application distribution|size of the initial software version|size of the initial software release|size of the initial software package|size of the opening software build|size of the opening program build|size of the opening application build|size of the opening software installer|size of the opening application installer|size of the opening software bundle|size of the opening application bundle|size of the opening software archive|size of the opening application archive|size of the opening software distribution|size of the opening application distribution|size of the opening software version|size of the opening software release|size of the opening software package|size of the prior software build|size of the prior program build|size of the prior application build|size of the prior software installer|size of the prior application installer|size of the prior software bundle|size of the prior application bundle|size of the prior software archive|size of the prior application archive|size of the prior software distribution|size of the prior application distribution|size of the prior software version|size of the prior software release|size of the prior software package|size of the preceding software build|size of the preceding program build|size of the preceding application build|size of the preceding software installer|size of the preceding application installer|size of the preceding software bundle|size of the preceding application bundle|size of the preceding software archive|size of the preceding application archive|size of the preceding software distribution|size of the preceding application distribution|size of the preceding software version|size of the preceding software release|size of the preceding software package|size of the beginning software build|size of the former software build|size of the antecedent software build|size of the foregoing software build|size of the aforementioned software build|size of the aforesaid software build|size of the selfsame software build|size of the principal software build|size of the chief software build|size of the leading software build|size of the foremost software build|size of the ensuing software build|size of the ensuing program build|size of the ensuing application build|size of the ensuing software installer|size of the ensuing application installer|size of the ensuing software bundle|size of the ensuing application bundle|size of the ensuing software archive|size of the ensuing application archive|size of the ensuing software distribution|size of the ensuing application distribution|size of the ensuing software version|size of the ensuing software release|size of the ensuing software package|size of the consequent software build|size of the consequent program build|size of the consequent application build|size of the consequent software installer|size of the consequent application installer|size of the consequent software bundle|size of the consequent application bundle|size of the consequent software archive|size of the consequent application archive|size of the consequent software distribution|size of the consequent application distribution|size of the consequent software version|size of the consequent software release|size of the consequent software package|size of the resultant software build|size of the resultant program build|size of the resultant application build|size of the resultant software installer|size of the resultant application installer|size of the resultant software bundle|size of the resultant application bundle|size of the resultant software archive|size of the resultant application archive|size of the resultant software distribution|size of the resultant application distribution|size of the resultant software version|size of the resultant software release|size of the resultant software package|size of the resulting software build|size of the resulting program build|size of the resulting application build|size of the resulting software installer|size of the resulting application installer|size of the resulting software bundle|size of the resulting application bundle|size of the resulting software archive|size of the resulting application archive|size of the resulting software distribution|size of the resulting application distribution|size of the resulting software version|size of the resulting software release|size of the resulting software package|size of the immediate software build|size of the immediate program build|size of the immediate application build|size of the immediate software installer|size of the immediate application installer|size of the immediate software bundle|size of the immediate application bundle|size of the immediate software archive|size of the immediate application archive|size of the immediate software distribution|size of the immediate application distribution|size of the immediate software version|size of the immediate software release|size of the immediate software package|size of the instant software build|size of the instant program build|size of the instant application build|size of the instant software installer|size of the instant application installer|size of the instant software bundle|size of the instant application bundle|size of the instant software archive|size of the instant application archive|size of the instant software distribution|size of the instant application distribution|size of the instant software version|size of the instant software release|size of the instant software package|size of the prompt software build|size of the prompt program build|size of the prompt application build|size of the prompt software installer|size of the prompt application installer|size of the prompt software bundle|size of the prompt application bundle|size of the prompt software archive|size of the prompt application archive|size of the prompt software distribution|size of the prompt application distribution|size of the prompt software version|size of the prompt software release|size of the prompt software package|size of the looming software build|size of the looming program build|size of the looming application build|size of the looming software installer|size of the looming application installer|size of the looming software bundle|size of the looming application bundle|size of the looming software archive|size of the looming application archive|size of the looming software distribution|size of the looming application distribution|size of the looming software version|size of the looming software release|size of the looming software package|size of the oncoming software build|size of the oncoming program build|size of the oncoming application build|size of the oncoming software installer|size of the oncoming application installer|size of the oncoming software bundle|size of the oncoming application bundle|size of the oncoming software archive|size of the oncoming application archive|size of the oncoming software distribution|size of the oncoming application distribution|size of the oncoming software version|size of the oncoming software release|size of the oncoming software package|size of the following software build|size of the following program build|size of the following application build|size of the following software installer|size of the following application installer|size of the following software bundle|size of the following application bundle|size of the following software archive|size of the following application archive|size of the following software distribution|size of the following application distribution|size of the following software version|size of the following software release|size of the following software package|size of the succeeding software build|size of the succeeding program build|size of the succeeding application build|size of the succeeding software installer|size of the succeeding application installer|size of the succeeding software bundle|size of the succeeding application bundle|size of the succeeding software archive|size of the succeeding application archive|size of the succeeding software distribution|size of the succeeding application distribution|size of the succeeding software version|size of the succeeding software release|size of the succeeding software package|size of the subsequent software build|size of the subsequent program build|size of the subsequent application build|size of the subsequent software installer|size of the subsequent application installer|size of the subsequent software bundle|size of the subsequent application bundle|size of the subsequent software archive|size of the subsequent application archive|size of the subsequent software distribution|size of the subsequent application distribution|size of the subsequent software version|size of the subsequent software release|size of the subsequent software package|size of the later software build|size of the later program build|size of the later application build|size of the later software installer|size of the later application installer|size of the later software bundle|size of the later application bundle|size of the later software archive|size of the later application archive|size of the later software distribution|size of the later application distribution|size of the later software version|size of the later software release|size of the later software package|size of the future software build|size of the future program build|size of the future application build|size of the future software installer|size of the future application installer|size of the future software bundle|size of the future application bundle|size of the future software archive|size of the future application archive|size of the future software distribution|size of the future application distribution|size of the future software version|size of the future software release|size of the future software package|size of the impending software build|size of the impending program build|size of the impending application build|size of the impending software installer|size of the impending application installer|size of the impending software bundle|size of the impending application bundle|size of the impending software archive|size of the impending application archive|size of the impending software distribution|size of the impending application distribution|size of the impending software version|size of the impending software release|size of the impending software package|size of the awaited software build|size of the awaited program build|size of the awaited application build|size of the awaited software installer|size of the awaited application installer|size of the awaited software bundle|size of the awaited application bundle|size of the awaited software archive|size of the awaited application archive|size of the awaited software distribution|size of the awaited application distribution|size of the awaited software version|size of the awaited software release|size of the awaited software package|size of the approaching software build|size of the approaching program build|size of the approaching application build|size of the approaching software installer|size of the approaching application installer|size of the approaching software bundle|size of the approaching application bundle|size of the approaching software archive|size of the approaching application archive|size of the approaching software distribution|size of the approaching application distribution|size of the approaching software version|size of the approaching software release|size of the approaching software package|size of the nearing software build|size of the nearing program build|size of the nearing application build|size of the nearing software installer|size of the nearing application installer|size of the nearing software bundle|size of the nearing application bundle|size of the nearing software archive|size of the nearing application archive|size of the nearing software distribution|size of the nearing application distribution|size of the nearing software version|size of the nearing software release|size of the nearing software package|size of the ultimate software build|size of the ultimate program build|size of the ultimate application build|size of the ultimate software installer|size of the ultimate application installer|size of the ultimate software bundle|size of the ultimate application bundle|size of the ultimate software archive|size of the ultimate application archive|size of the ultimate software distribution|size of the ultimate application distribution|size of the ultimate software version|size of the ultimate software release|size of the ultimate software package|size of the final software build|size of the final program build|size of the final application build|size of the final software installer|size of the final application installer|size of the final software bundle|size of the final application bundle|size of the final software archive|size of the final application archive|size of the final software distribution|size of the final application distribution|size of the final software version|size of the final software release|size of the final software package|size of the definitive software build|size of the definitive program build|size of the definitive application build|size of the definitive software installer|size of the definitive application installer|size of the definitive software bundle|size of the definitive application bundle|size of the definitive software archive|size of the definitive application archive|size of the definitive software distribution|size of the definitive application distribution|size of the definitive software version|size of the definitive software release|size of the definitive software package|size of the proposed software build|size of the proposed program build|size of the proposed application build|size of the proposed software installer|size of the proposed application installer|size of the proposed software bundle|size of the proposed application bundle|size of the proposed software archive|size of the proposed application archive|size of the proposed software distribution|size of the proposed application distribution|size of the proposed software version|size of the proposed software release|size of the proposed software package|size of the intended software build|size of the intended program build|size of the intended application build|size of the intended software installer|size of the intended application installer|size of the intended software bundle|size of the intended application bundle|size of the intended software archive|size of the intended application archive|size of the intended software distribution|size of the intended application distribution|size of the intended software version|size of the intended software release|size of the intended software package|size of the slated software build|size of the slated program build|size of the slated application build|size of the slated software installer|size of the slated application installer|size of the slated software bundle|size of the slated application bundle|size of the slated software archive|size of the slated application archive|size of the slated software distribution|size of the slated application distribution|size of the slated software version|size of the slated software release|size of the slated software package|size of the earmarked software build|size of the earmarked program build|size of the earmarked application build|size of the earmarked software installer|size of the earmarked application installer|size of the earmarked software bundle|size of the earmarked application bundle|size of the earmarked software archive|size of the earmarked application archive|size of the earmarked software distribution|size of the earmarked application distribution|size of the earmarked software version|size of the earmarked software release|size of the earmarked software package|size of the designated software build|size of the designated program build|size of the designated application build|size of the designated software installer|size of the designated application installer|size of the designated software bundle|size of the designated application bundle|size of the designated software archive|size of the designated application archive|size of the designated software distribution|size of the designated application distribution|size of the designated software version|size of the designated software release|size of the designated software package|size of the targeted software build|size of the targeted program build|size of the targeted application build|size of the targeted software installer|size of the targeted application installer|size of the targeted software bundle|size of the targeted application bundle|size of the targeted software archive|size of the targeted application archive|size of the targeted software distribution|size of the targeted application distribution|size of the targeted software version|size of the targeted software release|size of the targeted software package|size of the projected software build|size of the projected program build|size of the projected application build|size of the projected software installer|size of the projected application installer|size of the projected software bundle|size of the projected application bundle|size of the projected software archive|size of the projected application archive|size of the projected software distribution|size of the projected application distribution|size of the projected software version|size of the projected software release|size of the projected software package|size of the forecast software build|size of the forecast program build|size of the forecast application build|size of the forecast software installer|size of the forecast application installer|size of the forecast software bundle|size of the forecast application bundle|size of the forecast software archive|size of the forecast application archive|size of the forecast software distribution|size of the forecast application distribution|size of the forecast software version|size of the forecast software release|size of the forecast software package|size of the predicted software build|size of the predicted program build|size of the predicted application build|size of the predicted software installer|size of the predicted application installer|size of the predicted software bundle|size of the predicted application bundle|size of the predicted software archive|size of the predicted application archive|size of the predicted software distribution|size of the predicted application distribution|size of the predicted software version|size of the predicted software release|size of the predicted software package|size of the promised software build|size of the promised program build|size of the promised application build|size of the promised software installer|size of the promised application installer|size of the promised software bundle|size of the promised application bundle|size of the promised software archive|size of the promised application archive|size of the promised software distribution|size of the promised application distribution|size of the promised software version|size of the promised software release|size of the promised software package|size of the prospective software build|size of the prospective program build|size of the prospective application build|size of the prospective software installer|size of the prospective application installer|size of the prospective software bundle|size of the prospective application bundle|size of the prospective software archive|size of the prospective application archive|size of the prospective software distribution|size of the prospective application distribution|size of the prospective software version|size of the prospective software release|size of the prospective software package|size of the eventual software build|size of the eventual program build|size of the eventual application build|size of the eventual software installer|size of the eventual application installer|size of the eventual software bundle|size of the eventual application bundle|size of the eventual software archive|size of the eventual application archive|size of the eventual software distribution|size of the eventual application distribution|size of the eventual software version|size of the eventual software release|size of the eventual software package|size of the planned software build|size of the planned program build|size of the planned application build|size of the planned software installer|size of the planned application installer|size of the planned software bundle|size of the planned application bundle|size of the planned software archive|size of the planned application archive|size of the planned software distribution|size of the planned application distribution|size of the planned software version|size of the planned software release|size of the planned software package|size of the scheduled software build|size of the scheduled program build|size of the scheduled application build|size of the scheduled software installer|size of the scheduled application installer|size of the scheduled software bundle|size of the scheduled application bundle|size of the scheduled software archive|size of the scheduled application archive|size of the scheduled software distribution|size of the scheduled application distribution|size of the scheduled software version|size of the scheduled software release|size of the scheduled software package|size of the announced software build|size of the announced program build|size of the announced application build|size of the announced software installer|size of the announced application installer|size of the announced software bundle|size of the announced application bundle|size of the announced software archive|size of the announced application archive|size of the announced software distribution|size of the announced application distribution|size of the announced software version|size of the announced software release|size of the announced software package|size of the anticipated software build|size of the anticipated program build|size of the anticipated application build|size of the anticipated software installer|size of the anticipated application installer|size of the anticipated software bundle|size of the anticipated application bundle|size of the anticipated software archive|size of the anticipated application archive|size of the anticipated software distribution|size of the anticipated application distribution|size of the anticipated software version|size of the anticipated software release|size of the anticipated software package|size of the expected software build|size of the expected program build|size of the expected application build|size of the expected software installer|size of the expected application installer|size of the expected software bundle|size of the expected application bundle|size of the expected software archive|size of the expected application archive|size of the expected software distribution|size of the expected application distribution|size of the expected software version|size of the expected software release|size of the expected software package|size of the imminent software build|size of the imminent program build|size of the imminent application build|size of the imminent software installer|size of the imminent application installer|size of the imminent software bundle|size of the imminent application bundle|size of the imminent software archive|size of the imminent application archive|size of the imminent software distribution|size of the imminent application distribution|size of the imminent software version|size of the imminent software release|size of the imminent software package|size of the arriving software build|size of the arriving program build|size of the arriving application build|size of the arriving software installer|size of the arriving application installer|size of the arriving software bundle|size of the arriving application bundle|size of the arriving software archive|size of the arriving application archive|size of the arriving software distribution|size of the arriving application distribution|size of the arriving software version|size of the arriving software release|size of the arriving software package|size of the landing software build|size of the landing program build|size of the landing application build|size of the landing software installer|size of the landing application installer|size of the landing software bundle|size of the landing application bundle|size of the landing software archive|size of the landing application archive|size of the landing software distribution|size of the landing application distribution|size of the landing software version|size of the landing software release|size of the landing software package|size of the rolling software build|size of the rolling program build|size of the rolling application build|size of the rolling software installer|size of the rolling application installer|size of the rolling software bundle|size of the rolling application bundle|size of the rolling software archive|size of the rolling application archive|size of the rolling software distribution|size of the rolling application distribution|size of the rolling software version|size of the rolling software release|size of the rolling software package|size of the shipping software build|size of the shipping program build|size of the shipping application build|size of the shipping software installer|size of the shipping application installer|size of the shipping software bundle|size of the shipping application bundle|size of the shipping software archive|size of the shipping application archive|size of the shipping software distribution|size of the shipping application distribution|size of the shipping software version|size of the shipping software release|size of the shipping software package|size of the deploying software build|size of the deploying program build|size of the deploying application build|size of the deploying software installer|size of the deploying application installer|size of the deploying software bundle|size of the deploying application bundle|size of the deploying software archive|size of the deploying application archive|size of the deploying software distribution|size of the deploying application distribution|size of the deploying software version|size of the deploying software release|size of the deploying software package|size of the launching software build|size of the launching program build|size of the launching application build|size of the launching software installer|size of the launching application installer|size of the launching software bundle|size of the launching application bundle|size of the launching software archive|size of the launching application archive|size of the launching software distribution|size of the launching application distribution|size of the launching software version|size of the launching software release|size of the launching software package|size of the next software build|size of the next program build|size of the next application build|size of the next software installer|size of the next application installer|size of the next software bundle|size of the next application bundle|size of the next software archive|size of the next application archive|size of the next software distribution|size of the next application distribution|size of the next software version|size of the next software release|size of the next software package|size of the available software build|size of the available program build|size of the available application build|size of the available software installer|size of the available application installer|size of the available software bundle|size of the available application bundle|size of the available software archive|size of the available application archive|size of the available software distribution|size of the available application distribution|size of the available software version|size of the available software release|size of the available software package|size of the incoming software build|size of the incoming program build|size of the incoming application build|size of the incoming software installer|size of the incoming application installer|size of the incoming software bundle|size of the incoming application bundle|size of the incoming software archive|size of the incoming application archive|size of the incoming software distribution|size of the incoming application distribution|size of the incoming software version|size of the incoming software release|size of the incoming software package|size of the forthcoming software build|size of the forthcoming program build|size of the forthcoming application build|size of the forthcoming software installer|size of the forthcoming application installer|size of the forthcoming software bundle|size of the forthcoming application bundle|size of the forthcoming software archive|size of the forthcoming application archive|size of the forthcoming software distribution|size of the forthcoming application distribution|size of the forthcoming software version|size of the forthcoming software release|size of the forthcoming software package|size of the upcoming software build|size of the upcoming program build|size of the upcoming application build|size of the upcoming software installer|size of the upcoming application installer|size of the upcoming software bundle|size of the upcoming application bundle|size of the upcoming software archive|size of the upcoming application archive|size of the upcoming software distribution|size of the upcoming application distribution|size of the upcoming software version|size of the upcoming software release|size of the upcoming software package|size of the pending software build|size of the pending program build|size of the pending application build|size of the pending software installer|size of the pending application installer|size of the pending software bundle|size of the pending application bundle|size of the pending software archive|size of the pending application archive|size of the pending software distribution|size of the pending application distribution|size of the pending software version|size of the pending software release|size of the pending software package|size of the downloadable software build|size of the downloadable program build|size of the downloadable application build|size of the downloadable software installer|size of the downloadable application installer|size of the downloadable software bundle|size of the downloadable application bundle|size of the downloadable software archive|size of the downloadable application archive|size of the downloadable software distribution|size of the downloadable application distribution|size of the downloadable software version|size of the downloadable software release|size of the downloadable software package|size of the ready software build|size of the ready program build|size of the ready application build|size of the ready software installer|size of the ready application installer|size of the ready software bundle|size of the ready application bundle|size of the ready software archive|size of the ready application archive|size of the ready software distribution|size of the ready application distribution|size of the ready software version|size of the ready software release|size of the ready software package|size of the prepared software build|size of the prepared program build|size of the prepared application build|size of the prepared software installer|size of the prepared application installer|size of the prepared software bundle|size of the prepared application bundle|size of the prepared software archive|size of the prepared application archive|size of the prepared software distribution|size of the prepared application distribution|size of the prepared software version|size of the prepared software release|size of the prepared software package|size of the published software build|size of the published program build|size of the published application build|size of the published software installer|size of the published application installer|size of the published software bundle|size of the published application bundle|size of the published software archive|size of the published application archive|size of the published software distribution|size of the published application distribution|size of the published software version|size of the published software release|size of the published software package|size of the released software build|size of the released program build|size of the released application build|size of the released software installer|size of the released application installer|size of the released software bundle|size of the released application bundle|size of the released software archive|size of the released application archive|size of the released software distribution|size of the released application distribution|size of the released software version|size of the released software release|size of the released software package|size of the issued software build|size of the issued program build|size of the issued application build|size of the issued software installer|size of the issued application installer|size of the issued software bundle|size of the issued application bundle|size of the issued software archive|size of the issued application archive|size of the issued software distribution|size of the issued application distribution|size of the issued software version|size of the issued software release|size of the issued software package|size of the posted software build|size of the posted program build|size of the posted application build|size of the posted software installer|size of the posted application installer|size of the posted software bundle|size of the posted application bundle|size of the posted software archive|size of the posted application archive|size of the posted software distribution|size of the posted application distribution|size of the posted software version|size of the posted software release|size of the posted software package|size of the fresh software build|size of the fresh software installer|size of the fresh software bundle|size of the fresh software archive|size of the fresh software distribution|size of the fresh program build|size of the fresh program installer|size of the fresh program bundle|size of the fresh program archive|size of the fresh program distribution|size of the fresh app build|size of the fresh app installer|size of the fresh app bundle|size of the fresh app archive|size of the fresh app distribution|size of the fresh application build|size of the fresh application installer|size of the fresh application bundle|size of the fresh application archive|size of the fresh application distribution|size of the new software build|size of the new software installer|size of the new software bundle|size of the new software archive|size of the new software distribution|size of the new program build|size of the new program installer|size of the new program bundle|size of the new program archive|size of the new program distribution|size of the new app build|size of the new app installer|size of the new app bundle|size of the new app archive|size of the new app distribution|size of the new application build|size of the new application installer|size of the new application bundle|size of the new application archive|size of the new application distribution|size of the recent software build|size of the recent software installer|size of the recent software bundle|size of the recent software archive|size of the recent software distribution|size of the recent program build|size of the recent program installer|size of the recent program bundle|size of the recent program archive|size of the recent program distribution|size of the recent app build|size of the recent app installer|size of the recent app bundle|size of the recent app archive|size of the recent app distribution|size of the recent application build|size of the recent application installer|size of the recent application bundle|size of the recent application archive|size of the recent application distribution|size of the updated software build|size of the updated software installer|size of the updated software bundle|size of the updated software archive|size of the updated software distribution|size of the updated program build|size of the updated program installer|size of the updated program bundle|size of the updated program archive|size of the updated program distribution|size of the updated app build|size of the updated app installer|size of the updated app bundle|size of the updated app archive|size of the updated app distribution|size of the updated application build|size of the updated application installer|size of the updated application bundle|size of the updated application archive|size of the updated application distribution|size of the up-to-date software build|size of the up-to-date software installer|size of the up-to-date software bundle|size of the up-to-date software archive|size of the up-to-date software distribution|size of the up-to-date program build|size of the up-to-date program installer|size of the up-to-date program bundle|size of the up-to-date program archive|size of the up-to-date program distribution|size of the up-to-date app build|size of the up-to-date app installer|size of the up-to-date app bundle|size of the up-to-date app archive|size of the up-to-date app distribution|size of the up-to-date application build|size of the up-to-date application installer|size of the up-to-date application bundle|size of the up-to-date application archive|size of the up-to-date application distribution|size of the modern software build|size of the modern software installer|size of the modern software bundle|size of the modern software archive|size of the modern software distribution|size of the modern program build|size of the modern program installer|size of the modern program bundle|size of the modern program archive|size of the modern program distribution|size of the modern app build|size of the modern app installer|size of the modern app bundle|size of the modern app archive|size of the modern app distribution|size of the modern application build|size of the modern application installer|size of the modern application bundle|size of the modern application archive|size of the modern application distribution|size of the newest software distribution|size of the newest program distribution|size of the newest app distribution|size of the newest application distribution|size of the latest software distribution|size of the latest program distribution|size of the latest app distribution|size of the latest application distribution|size of the current software distribution|size of the current program distribution|size of the current app distribution|size of the current application distribution|size of the most recent software distribution|size of the most recent program distribution|size of the most recent app distribution|size of the most recent application distribution|size of the freshest software distribution|size of the freshest program distribution|size of the freshest app distribution|size of the freshest application distribution|size of the fresh software version|size of the fresh software release|size of the fresh software package|size of the fresh software download|size of the fresh software file|size of the fresh software update|size of the fresh software edition|size of the fresh program version|size of the fresh program release|size of the fresh program package|size of the fresh program download|size of the fresh program file|size of the fresh program update|size of the fresh program edition|size of the fresh app version|size of the fresh app release|size of the fresh app package|size of the fresh app download|size of the fresh app file|size of the fresh app update|size of the fresh app edition|size of the fresh application version|size of the fresh application release|size of the fresh application package|size of the fresh application download|size of the fresh application file|size of the fresh application update|size of the fresh application edition|size of the new software version|size of the new program version|size of the new application version|size of the new software release|size of the new application release|size of the new software package|size of the new application package|size of the recent software version|size of the recent program version|size of the recent application version|size of the recent software release|size of the recent application release|size of the recent software package|size of the recent application package|size of the updated software version|size of the updated program version|size of the updated application version|size of the updated software release|size of the updated application release|size of the updated software package|size of the updated application package|size of the up-to-date software version|size of the up-to-date program version|size of the up-to-date application version|size of the up-to-date software release|size of the up-to-date application release|size of the up-to-date software package|size of the up-to-date application package|size of the modern software version|size of the modern program version|size of the modern application version|size of the modern software release|size of the modern application release|size of the modern software package|size of the modern application package|size of the latest software edition|size of the latest program edition|size of the latest app edition|size of the latest application edition|size of the latest application download|size of the latest application file|size of the latest application update|size of the current software edition|size of the current program edition|size of the current app edition|size of the current application edition|size of the current application download|size of the current application file|size of the current application update|size of the most recent software edition|size of the most recent program edition|size of the most recent app edition|size of the most recent application edition|size of the most recent application download|size of the most recent application file|size of the most recent application update|size of the freshest software edition|size of the freshest program edition|size of the freshest app edition|size of the freshest application edition|size of the freshest application download|size of the freshest application file|size of the freshest application update|size of the newest software edition|size of the newest program edition|size of the newest app edition|size of the newest application edition|size of the newest application download|size of the newest application file|size of the newest application update|size of the latest software download|size of the latest software file|size of the latest software update|size of the latest program download|size of the latest program file|size of the latest program update|size of the latest app download|size of the latest app file|size of the latest app update|size of the current software download|size of the current software file|size of the current software update|size of the current program download|size of the current program file|size of the current program update|size of the current app download|size of the current app file|size of the current app update|size of the most recent software download|size of the most recent software file|size of the most recent software update|size of the most recent program download|size of the most recent program file|size of the most recent program update|size of the most recent app download|size of the most recent app file|size of the most recent app update|size of the freshest software download|size of the freshest software file|size of the freshest software update|size of the freshest program download|size of the freshest program file|size of the freshest program update|size of the freshest app download|size of the freshest app file|size of the freshest app update|size of the newest software download|size of the newest software file|size of the newest software update|size of the newest program download|size of the newest program file|size of the newest program update|size of the newest app download|size of the newest app file|size of the newest app update|size of the latest software build|size of the latest software release|size of the latest software version|size of the latest program build|size of the latest program release|size of the latest program version|size of the current software build|size of the current software release|size of the current software version|size of the current program build|size of the current program release|size of the current program version|size of the most recent software build|size of the most recent software release|size of the most recent software version|size of the most recent program build|size of the most recent program release|size of the most recent program version|size of the freshest software build|size of the freshest software release|size of the freshest software version|size of the freshest program build|size of the freshest program release|size of the freshest program version|size of the newest software build|size of the newest software release|size of the newest software version|size of the newest program build|size of the newest program release|size of the newest program version|size of the latest software archive|size of the latest software installer|size of the latest program archive|size of the latest program installer|size of the current software archive|size of the current software installer|size of the current program archive|size of the current program installer|size of the most recent software archive|size of the most recent software installer|size of the most recent program archive|size of the most recent program installer|size of the freshest software archive|size of the freshest software installer|size of the freshest program archive|size of the freshest program installer|size of the newest software archive|size of the newest software installer|size of the newest program archive|size of the newest program installer|size of the latest app archive|size of the latest app installer|size of the latest application archive|size of the latest application installer|size of the latest software package|size of the latest program package|size of the latest application package|size of the latest software bundle|size of the latest program bundle|size of the current app archive|size of the current app installer|size of the current application archive|size of the current application installer|size of the current software package|size of the current program package|size of the current application package|size of the current software bundle|size of the current program bundle|size of the most recent app archive|size of the most recent app installer|size of the most recent application archive|size of the most recent application installer|size of the most recent software package|size of the most recent program package|size of the most recent application package|size of the most recent software bundle|size of the most recent program bundle|size of the freshest app archive|size of the freshest app installer|size of the freshest application archive|size of the freshest application installer|size of the freshest software package|size of the freshest program package|size of the freshest application package|size of the freshest software bundle|size of the freshest program bundle|size of the newest app archive|size of the newest app installer|size of the newest application archive|size of the newest application installer|size of the newest software package|size of the newest program package|size of the newest application package|size of the newest software bundle|size of the newest program bundle|size of the newest app bundle|size of the latest app bundle|size of the current app bundle|size of the most recent app bundle|size of the freshest app bundle|size of the newest application bundle|size of the latest application bundle|size of the current application bundle|size of the most recent application bundle|size of the freshest application bundle|size of the newest app archive|size of the newest app installer|size of the newest software package|size of the newest program package|size of the latest app package|size of the newest app package|size of the most recent app package|size of the current app package|size of the freshest app package|size of the most recent app build|size of the freshest app build|size of the newest application release|size of the newest application package|size of the most recent application release|size of the most recent application package|size of the current application release|size of the current application package|size of the latest application build|size of the latest application release|size of the latest application package|size of the freshest application build|size of the freshest application release|size of the freshest application package|size of the newest application build|size of the most recent application build|size of the current application build|size of the most recent application version|size of the freshest application version|size of the newest application version|size of the current application version|size of the most recent app version|size of the freshest app version|size of the latest application version|size of the current app version|size of the latest app build|size of the current app build|size of the current version|size of the latest version|size of the newest version|size of the latest release|size of the newest release|size of the current release|حجم النسخة الحالية(?=\s*:)|size of the newest build|size of the latest build|حجم أحدث بيلد|size of the current build|حجم البيلد الحالي|size of the newest app build|حجم أحدث بيلد من التطبيق|size of the latest app version|size of the current app release|current app package size|حجم النسخة الحالية من البرنامج|حجم إصدار البرنامج الحالي|größe der aktuellen app(?=\s*:)|paketgröße der aktuellen app(?=\s*:)|größe des aktuellen app-pakets|current app release size|size of the most recent app release|most recent app package size|حجم أحدث نسخة من البرنامج|حجم إصدار البرنامج الجديد|größe der jüngsten app(?=\s*:)|paketgröße der jüngsten app(?=\s*:)|größe des jüngsten app-pakets|most recent app release size|size of the freshest app release|freshest app package size|حجم أحدث إصدار من التطبيق|حجم نسخة البرنامج الأحدث|größe der frischesten app(?=\s*:)|paketgröße der frischesten app(?=\s*:)|größe des frischesten app-pakets|freshest app release size|size of the newest app release|newest app package size|حجم أحدث نسخة من التطبيق|حجم إصدار البرنامج الأحدث|größe der neuesten app(?=\s*:)|paketgröße der neuesten app(?=\s*:)|größe des neuesten app-pakets|latest app release size|size of the latest app release|newest version package size|حجم أحدث إصدار|حجم إصدار التطبيق الأحدث|größe der neuesten app-version|paketgröße der neuesten app-version|größe des aktuellsten pakets|latest release package size|size of the newest app version|latest version package size|حجم أحدث نسخة|حجم الإصدار الأحدث|größe der aktuellsten version|paketgröße der aktuellsten version|größe des neuesten pakets|latest app version size|size of the new app version|new version package size|حجم إصدار التطبيق الجديد|حجم النسخة الأحدث|größe der neuesten version|paketgröße der neuen version|größe des neuen pakets|app version size|size of update package|app package size|حجم حزمة النسخة|حجم التحديث الجديد|größe des update-pakets|update-paketgröße|größe der neuen version|size of the app update|app update download size|حجم النسخة الجديدة|حجم ملف النسخة|größe des app-updates|app-update-größe|downloadgröße des updates|file size of update|update package size|حجم حزمة التحديث|حجم نسخة التحديث|größe der aktualisierung|aktualisierungsgröße|download size of (?:the )?update|update file size|app update size|size to download|update download size|حجم ملف التحديث|حجم تنزيل التحديث|حجم تحديث التطبيق|size of (?:the )?update|(?:total|full) download size|update download|größe des updates|größe der app|حجم تحديث البرنامج|download-größe|paket-größe|update-größe|dateigröße|gesamtgröße|download size|حجم التحميل|حجم التنزيل|حجم الملف المضغوط|حجم الملف|الحجم الكلي|حجم التحديث|حجم الحزمة|حجم الباقة|حجم الأرشيف|الحجم)\s*:?|bundle-größe\s*:?|downloadgröße\s*:|paketgröße\s*:|updategröße\s*:|installergröße\s*:|bundlegröße\s*:|archivgröße\s*:|apk-größe\s*:|größe des downloads\s*:|download\s*:|(?:package|bundle|archive|compressed|file|app|total|full|complete) size\s*:?|update size\s*:?|app-größe\s*:?|حجم البرنامج\s*:?|حجم التطبيق\s*:?|apk size\s*:?|size of|insgesamt|total|mehr\s+als|weniger\s+als|at\s+least|bis\s+zu|up\s+to|max\.?|größe\s*:|groesse\s*:|size\s*:|gut|fast|beinahe|over|under|just\s+(?:under|over)|knapp|approximately|approx\.?|roughly|about|around|nearly|almost|ca\.?|circa|rund|etwa|ungefähr|ungefaehr|~|≈|حوالي|نحو|قرابة|تقريبًا|تقريبا)\s*/i, '') // R58 knapp/just under // R57 roughly + approx ate approximately; R56
      .replace(/\s*(?:(?:bundle|file|compressed|archive|package|update|app|total)\s+size|größe|حجم التنزيل|حجم الحزمة|حجم الملف|حجم البرنامج|حجم التطبيق|حجم التحديث|paketgröße|bundlegröße|archivgröße|download size|dateigröße|gesamtgröße|حجم التحميل|الحجم|حجم|downloadgröße|download|update|package|installer|bundle|archive|zip|apk|file|in size|total|insgesamt|or\s+more|max|groß|gross|approximately|approx\.?|roughly|circa|rund|ungefähr|ungefaehr|تقريبًا|تقريباً|تقريبا|\(\s*(?:approx\.?|approximately|roughly|about|around|ungefähr|ungefaehr|etwa|ca\.?)\s*\)|~|or so)$/i, '') // R57 parenthetical/tilde tail; R56
      .replace(/٫/g, '.')
      // R56: '(ca. 5 MB)' wrapper + word numerals (fünf/خمسة/خمس).
      .replace(/^\(\s*(?:ca\.?|circa|approx\.?)\s*/i, '').replace(/\)$/, '')
      .replace(/^(eins|zwei|drei|vier|fünf|fuenf|sechs|sieben|acht|neun|one|two|three|four|five|six|seven|eight|nine)\s+(?:komma|point)\s+(eins|zwei|drei|vier|fünf|fuenf|sechs|sieben|acht|neun|one|two|three|four|five|six|seven|eight|nine)(?=\s)/i, (_m57: string, a57: string, b57: string) => { const w57: Record<string, number> = { eins:1,zwei:2,drei:3,vier:4,'fünf':5,fuenf:5,sechs:6,sieben:7,acht:8,neun:9,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9 }; return `${w57[a57.toLowerCase()]}.${w57[b57.toLowerCase()]}`; }) // R58 five point two; R57 fünf komma zwei
      .replace(/^(eins|zwei|drei|vier|fünf|fuenf|sechs|sieben|acht|neun|zehn|one|two|three|four|five|six|seven|eight|nine|ten|واحد|اتنين|اثنين|ثلاثة|تلاتة|أربعة|اربعة|خمسة|خمس|ستة|سبعة|ثمانية|تمانية|تسعة|عشرة)(?=\s)/i,
        (w56: string) => String({ eins:1,zwei:2,drei:3,vier:4,'fünf':5,fuenf:5,sechs:6,sieben:7,acht:8,neun:9,zehn:10,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,'واحد':1,'اتنين':2,'اثنين':2,'ثلاثة':3,'تلاتة':3,'أربعة':4,'اربعة':4,'خمسة':5,'خمس':5,'ستة':6,'سبعة':7,'ثمانية':8,'تمانية':8,'تسعة':9,'عشرة':10 }[w56.toLowerCase()] ?? w56))
      .replace(/^(\d+)\s+(?:point|komma)\s+(\d+)(?=\s)/i, '$1.$2') // R59 digit point/komma
      .match(/^(.+?)\s*(bytes?|kilobytes?|megabytes?|gigabytes?|kbytes?|mbytes?|gbytes?|B|KB|MB|GB|KiB|MiB|GiB|ميجابايت|ميغابايت|ميجا|كيلوبايت|جيجابايت|جيجا|بايت)s?\.?$/i);
    if (unit50) {
      const mult50: Record<string, number> = { b: 1, byte: 1, bytes: 1, kb: 1e3,
        kilobyte: 1e3, kilobytes: 1e3, mb: 1e6, megabyte: 1e6, megabytes: 1e6,
        gb: 1e9, gigabyte: 1e9, gigabytes: 1e9, kbyte: 1e3, kbytes: 1e3, mbyte: 1e6, mbytes: 1e6, gbyte: 1e9, gbytes: 1e9, // R59 MByte
        kib: 1024, mib: 1024 ** 2, gib: 1024 ** 3,
        'بايت': 1, 'كيلوبايت': 1e3, 'ميجا': 1e6, 'ميجابايت': 1e6, 'ميغابايت': 1e6, 'جيجا': 1e9, 'جيجابايت': 1e9 }; // R52
      const mult = mult50[unit50[2].toLowerCase()];
      let base50 = otaNum39(unit50[1]);
      // R53: '0,005 GB' decimal comma read thousands-fold/null.
      if (/^0,\d+$/.test(unit50[1].trim())) base50 = Number(unit50[1].trim().replace(',', '.'));
      if (base50 !== null && base50 * mult > 512 * 1024 * 1024
        && /^\d+\.\d+$/.test(unit50[1].trim())) base50 = Number(unit50[1].trim());
      if (base50 !== null) n = base50 * mult;
    }
  }
  // Review23 round6: a finite-but-absurd size (1e308) passed and
  // poisoned progress bytes; the bundle is ~5 MB, cap far above it.
  return Number.isFinite(n) && n > 0 && n <= 512 * 1024 * 1024 ? Math.floor(n) : null;
}
export function shouldPrunePendingOtaForManifest(
  manifest: Partial<OtaManifest> | null | undefined,
  manifestIsDowngrade: boolean
): boolean {
  return !boolishOta38(manifestIsDowngrade) && isOtaManifestShapeValid(manifest); // R46 'false'
}

export function shouldApplyOta(
  manifest: Partial<OtaManifest> | null | undefined,
  runningVersion: string,
  failedVersion: string | null,
): manifest is OtaManifest {
  if (!isOtaManifestShapeValid(manifest)) return false;
  if (otaVersionKey(manifest.version) === otaVersionKey(runningVersion)) return false;
  if (failedVersion && otaVersionKey(manifest.version) === otaVersionKey(failedVersion)) return false;
  return true;
}


export type OtaManifestSource = 'github' | 'vercel';

/** Parse a manifest builtAt to epoch ms; null when absent/unparseable.
 * Round8: bare Date.parse accepted "Jan 5 2026" / "2026/01/05" and
 * rolled 2026-02-31 over to Mar 3 — a mangled builtAt could outrank
 * the running build and pass the downgrade guard. Only the real
 * ISO-8601 shape the publisher emits (toISOString) counts. */
export function parseOtaBuiltAt(value: unknown): number | null {
  // R46: epoch builtAt (number / digit string) is unambiguous.
  const epoch46 = otaStampMs39(value);
  if (epoch46 !== null && (typeof value === 'number'
    || (typeof value === 'string' && /^\d+$/.test(value.normalize('NFKC').trim()
      .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
        (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))))))) return epoch46;
  if (typeof value !== 'string' || !value) return null;
  const trimmed = value.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
      (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))).trim(); // R45
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(Z|[+-]\d{2}:?\d{2})$/.exec(trimmed);
  if (!m) return null;
  const [, y, mo, d, hh, mi, ss] = m;
  const probe = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  if (probe.getUTCFullYear() !== Number(y) || probe.getUTCMonth() !== Number(mo) - 1
    || probe.getUTCDate() !== Number(d)) return null;
  if (Number(hh) > 23 || Number(mi) > 59 || Number(ss) > 59) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Problem 6 (2026-12-14): versions are git SHAs with no ordering, so a
 * lagging Vercel fallback manifest (any different SHA) was downloaded
 * and offered as an "update" even when it was OLDER than the running
 * bundle — a silent downgrade. builtAt is the only ordering signal:
 * a manifest built before the newest build we have ever seen (from
 * GitHub, or the running version's own manifest) is a downgrade.
 * A Vercel manifest without a parseable builtAt cannot prove it is
 * fresh and is rejected; GitHub is authoritative even without one.
 */
export function isOtaDowngrade(
  manifest: Partial<OtaManifest> | null | undefined,
  source: OtaManifestSource,
  knownNewestBuiltAtMs: number | null,
  runningBuiltAtMs: number | null = null,
): boolean {
  if (!otaVersionKey(manifest?.version)) return false; // R46 whitespace version
  const builtAtMs = parseOtaBuiltAt(manifest.builtAt);
  if (builtAtMs === null) return otaSource45(source) === 'vercel'; // R45
  // Round8: a Vercel manifest stamped far in the future outranked
  // every floor and passed as fresh — a lagging/poisoned fallback
  // naming an OLD version was offered as an update (silent
  // downgrade). Future builtAt from the fallback proves nothing.
  // GitHub stays authoritative (its publish clock is the source).
  if (otaSource45(source) === 'vercel' && builtAtMs > Date.now() + OTA_BUILT_AT_MAX_FUTURE_MS) return true;
  const known45 = otaStampMs39(knownNewestBuiltAtMs);
  if (known45 !== null && builtAtMs < known45) return true;
  // P2-26: an APK newer than the manifest (md-only push skipped OTA
  // publish, or publish failed) — the manifest is an older commit than
  // the running bundle, but no manifest for the running version was
  // ever seen, so knownNewest never learned it. The running bundle's
  // own baked build time is the floor: a manifest built before it is
  // a downgrade. (A newer manifest is always built after the running
  // bundle was built.)
  const running45 = otaStampMs39(runningBuiltAtMs);
  if (running45 !== null && builtAtMs < running45) return true;
  return false;
}

/** Baked build time of the running bundle (APK or OTA), null in dev. */
export function runningBundleBuiltAtMs(): number | null {
  return typeof __APP_BUILD_TIME__ !== 'undefined'
    ? parseOtaBuiltAt(__APP_BUILD_TIME__)
    : null;
}

/** Checksum mismatch = publish window / mismatched pair, not a bad
 * connection: it must not arm the 30-min download cooldown (P3-42). */
export function isOtaChecksumError(err: unknown): boolean {
  return otaErrText45(err).includes('checksum'); // R45 code/name shapes
}

/** A builtAt further than this ahead of the device clock is poison
 * (bad CI clock / crafted manifest), not a real build. */
export const OTA_BUILT_AT_MAX_FUTURE_MS = 60 * 60 * 1000;

/**
 * Downgrade-guard memory must be un-poisonable: a future builtAt
 * stored by an older build (remembered pre-validation, from any
 * source — a Vercel redeploy of old code stamps builtAt=now, a bad
 * clock stamps next year) permanently rejected every real update as
 * a "downgrade" and reported false up-to-date. Future values read
 * back as unknown so the guard self-heals.
 */
export function sanitizeKnownNewestBuiltAt(ms: number | null, now: number): number | null {
  const ms45 = otaStampMs39(ms); const now45 = otaStampMs39(now) ?? Date.now(); // R45
  if (ms45 === null || ms45 <= 0) return null;
  if (ms45 > now45 + OTA_BUILT_AT_MAX_FUTURE_MS) return null;
  return ms45;
}

function readKnownNewestBuiltAt(): number | null {
  return sanitizeKnownNewestBuiltAt(otaStampMs39(storageGet(NEWEST_BUILT_AT_KEY)), Date.now()); // R41
}
function rememberNewestBuiltAt(builtAtMs: number | null): void {
  // Never store a future builtAt (clamp would still raise the bar
  // above every real build until the clock catches up).
  const sane = sanitizeKnownNewestBuiltAt(builtAtMs, Date.now());
  if (sane === null) return;
  const known = readKnownNewestBuiltAt();
  if (known === null || sane > known) storageSet(NEWEST_BUILT_AT_KEY, String(sane));
}

/**
 * An "up to date" verdict is a claim, and only a trustworthy manifest
 * may make it: shape-valid (version + sha256 checksum), naming the
 * running version, not a downgrade/stale copy, with a sane builtAt
 * when present. GitHub is the trusted source (authoritative even
 * without builtAt); a Vercel manifest must additionally prove
 * freshness — builtAt at/after the newest-build / running-build
 * floor. Anything else is "couldn't verify", never "latest": a
 * stale cached or malformed manifest naming the running version
 * used to report up-to-date while a newer bundle existed.
 */
export function isOtaUpToDateVerdictTrusted(
  manifest: Partial<OtaManifest> | null | undefined,
  source: OtaManifestSource,
  runningVersion: string,
  knownNewestBuiltAtMs: number | null,
  runningBuiltAtMs: number | null = null,
  nowMs: number = Date.now(),
): boolean {
  if (!isOtaManifestShapeValid(manifest) || otaVersionKey(manifest?.version) !== otaVersionKey(runningVersion)) return false;
  if (isOtaDowngrade(manifest, source, knownNewestBuiltAtMs, runningBuiltAtMs)) return false;
  const builtAtMs = parseOtaBuiltAt(manifest?.builtAt);
  if (manifest?.builtAt && builtAtMs === null) return false;
  if (builtAtMs !== null && builtAtMs > (otaStampMs39(nowMs) ?? Date.now()) + OTA_BUILT_AT_MAX_FUTURE_MS) return false;
  if (otaSource45(source) === 'github') return true;
  const floors = [knownNewestBuiltAtMs, runningBuiltAtMs]
    .map(otaStampMs39).filter((v): v is number => v !== null); // R45
  if (!floors.length || builtAtMs === null) return false;
  return builtAtMs >= Math.max(...floors);
}

/**
 * Problem 13 (2026-12-14): the publish workflow now uploads a
 * versioned bundle-<sha>.zip first and flips manifest.json last, so a
 * cancelled publish can never leave manifest/bundle mismatched. The
 * client must therefore honour manifest.url (validated to this repo's
 * ota-latest release) instead of always fetching the rolling
 * bundle.zip. Anything else falls back to the rolling asset.
 */
export function isValidOtaBundleUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const clean45 = url.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim(); // R45 padded
  const prefix = 'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/ota-latest/';
  const rest = clean45.startsWith(prefix) ? clean45.slice(prefix.length) : '';
  // Round7: '.zip' alone and control characters in the asset name
  // passed; a real bundle asset is a plain bounded file name.
  return rest.length > 4 && rest.length <= 128
    && /^[A-Za-z0-9][A-Za-z0-9._-]*\.zip$/.test(rest) && !rest.includes('..');
}
export function resolveOtaBundleUrl(manifest: Partial<OtaManifest> | null | undefined): string {
  const url = typeof manifest?.url === 'string'
    ? manifest.url.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim() : manifest?.url;
  return isValidOtaBundleUrl(url) ? url : OTA_GITHUB_BUNDLE_URL;
}
function manifestResult(manifest: Partial<OtaManifest> | null | undefined) {
  // Team23: a malformed manifest is NO hit at all — it used to shadow
  // a valid fallback source and end the check as manifest-error.
  if (!isOtaManifestShapeValid(manifest)) return null;
  const normalized = { ...manifest, version: otaVersionKey(manifest.version), checksum: otaChecksum45(manifest.checksum) };
  return { manifest: normalized, bundleUrl: resolveOtaBundleUrl(normalized), sizeBytes: otaManifestSizeBytes(normalized.size), source: 'github' as OtaManifestSource };
}

export interface OtaManifestHit {
  manifest: Partial<OtaManifest>;
  bundleUrl: string;
  sizeBytes: number | null;
  source: OtaManifestSource;
}

/** Cache-bust a manifest URL. The native CapacitorHttp fetch used the
 * bare asset URL while the web fetch already appended ?t= — a cached
 * manifest.json (CDN/WebView) naming the RUNNING version made the
 * check report "up to date" minutes after a new OTA published
 * (2026-12-19: online bfcd9e6a, device on e70ba4a9 said latest). */
export function otaManifestCacheBustUrl(url: string, now: number): string {
  // Round13: `?t=` appended after a `#fragment` never reaches the
  // server (the cached manifest wins again), and a NaN stamp is a
  // constant cache key. Insert before the fragment, sanitize stamp.
  const stamp = otaStampMs39(now) ?? Date.now(); // R45 Arabic/string now
  url = String(url ?? '');
  const hashAt = url.indexOf('#');
  let base = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const frag = hashAt >= 0 ? url.slice(hashAt) : '';
  // R46: an existing t= (stale cached URL) must be replaced, not
  // duplicated — the first value may be the one served.
  base = base.replace(/([?&])t=[^&]*/g, '$1').replace(/[?&]$/, '');
  return `${base}${base.includes('?') ? '&' : '?'}t=${stamp}${frag}`;
}

/**
 * Pure choice among manifest hits from several sources. A hit naming
 * a different version from GitHub is authoritative. But an
 * "up to date" verdict (every GitHub hit names the running version)
 * must not rest on one possibly-cached response: a different-version
 * hit from another source whose builtAt is NEWER than the
 * running-version manifest wins, so a stale cached manifest can
 * never hide a published update. A different-version hit that is
 * not provably newer (lagging Vercel) never condemns up-to-date.
 */
export function chooseOtaManifestHit(
  hits: Array<OtaManifestHit | null | undefined>,
  runningVersion: string,
  nowMs: number = Date.now(),
): OtaManifestHit | null {
  const valid = (Array.isArray(hits) ? hits : []).filter((h): h is OtaManifestHit => isOtaManifestShapeValid(h?.manifest));
  if (!valid.length) return null;
  // R46: two GitHub hits (cached asset + API) — the stale first
  // hit hid the newer published bundle.
  // R47: a future-dated GitHub hit (poisoned clock/manifest) beat a
  // sane fresher Vercel hit — the sane-builtAt guard below never ran
  // for the GitHub-first path. Future GitHub only wins when no sane
  // different-version hit exists (handled by the fallthrough).
  const now47 = otaStampMs39(nowMs) ?? Date.now();
  const githubDifferent = valid
    .filter((h) => otaSource45(h.source) === 'github' && otaVersionKey(h.manifest.version) !== otaVersionKey(runningVersion))
    .filter((h) => { const ms = parseOtaBuiltAt(h.manifest.builtAt);
      return ms === null || ms <= now47 + OTA_BUILT_AT_MAX_FUTURE_MS; })
    .sort((a, b) => (parseOtaBuiltAt(b.manifest.builtAt) ?? 0) - (parseOtaBuiltAt(a.manifest.builtAt) ?? 0))[0];
  if (githubDifferent) return githubDifferent;
  // Team23: a future builtAt is poison, not freshness — it must not
  // raise the running floor nor let a different-version hit win.
  const saneBuiltAt = (h: OtaManifestHit): number | null => {
    const ms = parseOtaBuiltAt(h.manifest.builtAt);
    return ms !== null && ms <= (otaStampMs39(nowMs) ?? Date.now()) + OTA_BUILT_AT_MAX_FUTURE_MS ? ms : null;
  };
  const runningBuiltAts = valid
    .filter((h) => otaVersionKey(h.manifest.version) === otaVersionKey(runningVersion))
    .map(saneBuiltAt)
    .filter((ms): ms is number => ms !== null);
  const runningFloor = runningBuiltAts.length ? Math.max(...runningBuiltAts) : null;
  const fresherDifferent = valid
    .filter((h) => otaVersionKey(h.manifest.version) !== otaVersionKey(runningVersion))
    .filter((h) => {
      const builtAt = saneBuiltAt(h);
      return builtAt !== null && (runningFloor === null || builtAt > runningFloor);
    })
    .sort((a, b) => (saneBuiltAt(b) ?? 0) - (saneBuiltAt(a) ?? 0))[0];
  if (fresherDifferent) return fresherDifferent;
  return valid.find((h) => otaSource45(h.source) === 'github') ?? valid[0];
}

/** Per-source manifest fetch cap. Without it a hung connection blocked
 * the in-flight check (and everything queued behind it, incl. apply's
 * freshness fetch) forever. */
export const OTA_MANIFEST_TIMEOUT_MS = 10000;

export function withOtaTimeout<T>(promise: Promise<T>, ms: number, message = 'ota manifest fetch timeout'): Promise<T> {
  // Round7: NaN/Infinity/negative ms made setTimeout fire ~immediately
  // (or overflow to 1ms) — every fetch "timed out" instantly.
  const ms45 = otaNum39(ms); const safeMs = ms45 !== null && ms45 > 0 ? Math.min(ms45, 10 * 60 * 1000) : OTA_MANIFEST_TIMEOUT_MS; // R45
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), safeMs);
    }),
  ]).finally(() => clearTimeout(timer));
}

/** R14-11: outer cap for one bundle download attempt. The plugin has
 * no timeout of its own, so a hung connection held the single OTA
 * queue (checks AND apply) for the whole session. 10 min is far above
 * a ~5 MB bundle even on slow mobile data. */
export const OTA_DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;
/** R18-7: Wi-Fi dropped mid-download while Wi-Fi-only is on. */
export const OTA_WIFI_LOST_MESSAGE = 'ota wifi lost during download';
export function isOtaWifiLostError(err: unknown): boolean {
  return otaErrText45(err).includes(OTA_WIFI_LOST_MESSAGE); // R45 case/code
}

/**
 * R18-7: race one bundle download against the Wi-Fi-only watcher
 * (the APK path already cancels this way; OTA only re-checked
 * BEFORE each attempt, so a mid-download drop burned mobile data
 * for the rest of the attempt). On violation the race rejects
 * immediately, the caller deletes the in-progress bundle and goes
 * to wifi-wait; a download that nevertheless completes natively is
 * parked by the 100% reconcile, never re-downloaded.
 */
export async function raceOtaDownloadWithWifiWatch<T>(
  download: Promise<T>,
  startWatch: (onViolation: () => void) => () => void
): Promise<T> {
  let stopWatch: () => void = () => {};
  try {
    return await Promise.race([
      download,
      new Promise<T>((_resolve, reject) => {
        stopWatch = startWatch(() => reject(new Error(OTA_WIFI_LOST_MESSAGE)));
      })
    ]);
  } finally {
    try { stopWatch(); } catch { /* ignore */ }
  }
}

/** R18-7: best-effort native cancel — delete the in-progress
 * bundle for this version so the plugin stops transferring. */
async function cancelDownloadingOtaBundle(version: string): Promise<void> {
  try {
    const { bundles } = await CapacitorUpdater.list();
    const downloading = (bundles || []).find(
      (b: any) => otaVersionKey(b?.version) === otaVersionKey(version) && b?.id && otaStatusKey(b?.status) === 'downloading'
    );
    if (downloading?.id) {
      await CapacitorUpdater.delete({ id: downloading.id });
    }
  } catch { /* best-effort: wifi-wait + reconcile still protect data */ }
}

export function isOtaDownloadTimeoutError(err: unknown): boolean {
  return otaErrText45(err).includes('ota download timeout');
}

/**
 * GitHub manifest asset first (direct URL, no API rate limit), then the
 * GitHub API release body, then Vercel. Every manifest request is
 * cache-busted, and a hit naming the RUNNING version is cross-checked
 * against the other sources before "up to date" is believed — one
 * cached manifest response must never hide a published update
 * (2026-12-19). A different-version GitHub hit returns immediately,
 * so the common update path costs no extra requests.
 */
export async function fetchOtaManifest(): Promise<OtaManifestHit | null> {
  const running = currentOtaVersion();
  const hits: OtaManifestHit[] = [];
  // 1) Direct asset URL via native HTTP (no CORS, no 60/hr API cap).
  try {
    if (Capacitor.isNativePlatform()) {
      const res = await withOtaTimeout(CapacitorHttp.get({ url: otaManifestCacheBustUrl(OTA_GITHUB_MANIFEST_URL, Date.now()), headers: { Accept: 'application/json', 'Cache-Control': 'no-cache', Pragma: 'no-cache' }, connectTimeout: OTA_MANIFEST_TIMEOUT_MS, readTimeout: OTA_MANIFEST_TIMEOUT_MS }), OTA_MANIFEST_TIMEOUT_MS);
      if (res.status >= 200 && res.status < 300) {
        const data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
        const hit = manifestResult(data as Partial<OtaManifest>);
        if (hit) hits.push(hit);
      }
    }
  } catch { /* fall through */ }
  if (!hits.length) {
    try {
      const res = await withOtaTimeout(fetch(otaManifestCacheBustUrl(OTA_GITHUB_MANIFEST_URL, Date.now()), { cache: 'no-store' }), OTA_MANIFEST_TIMEOUT_MS);
      if (res.ok) { const hit = manifestResult((await res.json()) as Partial<OtaManifest>); if (hit) hits.push(hit); }
    } catch { /* CORS/offline — fall through */ }
  }
  if (hits[0] && hits[0].manifest.version !== running) return hits[0];
  // 2) GitHub API release body (rate-limited): cross-checks an
  // up-to-date claim from the asset, fallback when the asset failed.
  try {
    const res = await withOtaTimeout(fetch(OTA_GITHUB_API_URL, { cache: 'no-store', headers: { Accept: 'application/vnd.github+json' } }), OTA_MANIFEST_TIMEOUT_MS);
    if (res.ok) {
      const rel = await res.json();
      const manifest = JSON.parse(String(rel?.body || '')) as Partial<OtaManifest>;
      const wantedName = resolveOtaBundleUrl(manifest).split('/').pop();
      const asset = Array.isArray(rel?.assets) ? rel.assets.find((a: any) => a?.name === wantedName) : null;
      if (isOtaManifestShapeValid(manifest)) {
        const normalized = { ...manifest, version: otaVersionKey(manifest.version), checksum: otaChecksum45(manifest.checksum) };
        hits.push({ manifest: normalized, bundleUrl: isValidOtaBundleUrl(asset?.browser_download_url) ? asset.browser_download_url : resolveOtaBundleUrl(normalized), sizeBytes: otaManifestSizeBytes(asset?.size) ?? otaManifestSizeBytes(normalized.size), source: 'github' as OtaManifestSource });
      }
    }
  } catch { /* fall through to Vercel */ }
  const afterApi = chooseOtaManifestHit(hits, running);
  if (afterApi && afterApi.manifest.version !== running) return afterApi;
  // 3) Vercel manifest: last cross-check / fallback, cache-busted.
  try {
    const res = await withOtaTimeout(fetch(otaManifestCacheBustUrl(OTA_MANIFEST_URL, Date.now()), { cache: 'no-store' }), OTA_MANIFEST_TIMEOUT_MS);
    // Vercel manifest's url field names the GitHub rolling asset, whose
    // bytes/checksum may differ from this manifest — always download
    // the Vercel bundle that was built alongside it.
    if (res.ok) { const manifest = (await res.json()) as Partial<OtaManifest>; if (isOtaManifestShapeValid(manifest)) hits.push({ manifest: { ...manifest, version: otaVersionKey(manifest.version), checksum: otaChecksum45(manifest.checksum) }, bundleUrl: OTA_BUNDLE_URL, sizeBytes: otaManifestSizeBytes(manifest.size), source: 'vercel' as OtaManifestSource }); }
  } catch { /* offline */ }
  return chooseOtaManifestHit(hits, running);
}

function storageGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key: string, value: string | null): void {
  // Team7 (2026-12-22): a blocked/full store can also drop the
  // write/removal SILENTLY (no throw). An unverified ready record
  // then vanished on restart (reconcile rebuilt it unverified, or
  // the same bundle redownloaded), and an unverified removal
  // resurrected a discarded bundle. Verify read-back; a mismatch
  // takes the same evict+retry path as a quota throw.
  const landed = (): boolean => value === null
    ? localStorage.getItem(key) === null
    : localStorage.getItem(key) === value;
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    if (landed()) return;
    throw new Error('ota storage write silently dropped');
  } catch {
    // localStorage full (2026-12-15 quota crash): the ready record
    // silently never persisted, so Apply fell through to a fresh
    // check and redownloaded the same bundle. On native, evict dead
    // legacy Firestore multi-tab keys and retry once.
    if (!Capacitor.isNativePlatform()) return;
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && /^(firestore_clients_|firestore_targets_|firestore_mutations_|firestore_online_state_|firestore_sequence_number_|firestore_zombie_)/.test(k)) localStorage.removeItem(k);
      }
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch { /* in-memory pending still holds */ }
  }
}

/** Downloaded bundle waiting for Abdo's approval (2026-12-12: "عايزه ياخد رأيي الأول"). */
export interface PendingOta {
  id: string;
  version: string;
  sizeBytes?: number | null;
  builtAt?: string | null;
  /** P2-24: true only when a manifest named this version (downloaded
   * for it, or reused/validated against it). A bundle merely found on
   * the device by reconcile is unverified: it may be stale or a
   * downgrade, so it must not block manifest checks and must not
   * apply offline. Legacy records with a builtAt were manifest-
   * downloaded, so they read as verified. */
  verified?: boolean;
}

/** Versions discarded as stale/superseded/dead (P2-25): reconcile must
 * never resurrect them from the device list — that looped Apply on a
 * dead bundle. A manifest naming the version again (rollback publish)
 * clears the discard via the download/reuse park paths. */
let discardedMemory: string[] | null = null;
function readDiscardedVersions(): string[] {
  if (discardedMemory) return discardedMemory;
  try {
    const parsed = JSON.parse(storageGet(DISCARDED_KEY) || '[]');
    discardedMemory = Array.isArray(parsed) ? [...new Set(parsed.filter((v) => typeof v === 'string').map((v) => otaVersionKey(v)).filter(Boolean))] : []; // R39
  } catch { discardedMemory = []; }
  return discardedMemory;
}
function rememberDiscardedVersion(version: string): void {
  version = otaVersionKey(version); // R39 variant discard resurrected
  const next = [version, ...readDiscardedVersions().filter((v) => v !== version)].slice(0, 5);
  discardedMemory = next;
  storageSet(DISCARDED_KEY, JSON.stringify(next));
}
function clearDiscardedVersion(version: string): void {
  version = otaVersionKey(version);
  if (!readDiscardedVersions().includes(version)) return;
  discardedMemory = readDiscardedVersions().filter((v) => v !== version);
  storageSet(DISCARDED_KEY, JSON.stringify(discardedMemory));
}
/** Bumped on every discard so an in-flight reconcile (started before
 * the discard, awaiting the device list) cannot park afterwards. */
let otaDiscardEpoch = 0;
/** In-memory ready record: localStorage can be full, and a silently
 * failed READY_KEY write made Apply redownload instead of install
 * (2026-12-15). Memory is authoritative for the session; reconcile
 * from the device bundle list rebuilds it after restart. */
let pendingMemory: PendingOta | null = null;
function writePendingOta(pending: PendingOta | null): void {
  pendingMemory = pending;
  storageSet(READY_KEY, pending ? JSON.stringify(pending) : null);
}
function readPendingOtaRaw(): PendingOta | null {
  if (pendingMemory) return pendingMemory;
  try {
    const raw = storageGet(READY_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw);
    if (!j?.id || !j?.version) return null;
    // Round2-D: sizeBytes 1e999 parsed to Infinity and poisoned
    // progress bytes; non-string id/version stringified objects.
    if (typeof j.id !== 'string' || typeof j.version !== 'string') return null;
    // R39: padded id/version, Arabic sizeBytes, epoch builtAt.
    const builtAtMs = otaStampMs39(j.builtAt);
    const sizeNum = otaNum39(j.sizeBytes);
    pendingMemory = { id: j.id.trim(), version: otaVersionKey(j.version),
      sizeBytes: sizeNum !== null && sizeNum > 0 ? Math.floor(sizeNum) : null,
      builtAt: builtAtMs !== null ? new Date(builtAtMs).toISOString() : null,
      verified: boolishOta38(j.verified) || (j.verified === undefined && builtAtMs !== null) };
    return pendingMemory;
  } catch { return null; }
}
export function getPendingOta(): PendingOta | null {
  const pending = readPendingOtaRaw();
  if (!pending) return null;
  if (otaVersionKey(pending.version) === otaVersionKey(currentOtaVersion())) {
    // Already running it (applied, or a newer APK shipped it): the
    // parked record is obsolete — clear it instead of offering it.
    writePendingOta(null);
    return null;
  }
  return pending;
}

/**
 * Is a parked bundle obsolete? Versions are git SHAs (no ordering), so
 * the manifest is the only authority on what is latest:
 * - pending === running: already have it.
 * - pending === manifest: it IS the latest, keep.
 * - manifest === running (GitHub): running is latest, pending is an
 *   older bundle left over from before an APK update — stale. A Vercel
 *   manifest saying so proves nothing (it can lag GitHub), keep then.
 * - manifest is something else entirely (GitHub): pending was
 *   superseded by a newer download-to-be. A Vercel manifest naming a
 *   different version proves nothing either (R12-13): it can lag the
 *   GitHub publish the downloaded bundle came from, and pruning on it
 *   deleted that bundle, then the downgrade guard ignored the stale
 *   manifest — so the same bundle redownloaded next check, in a loop
 *   through the unverified path. The check flow downloads/parks the
 *   manifest bundle over the record instead of deleting first.
 * Screenshot 2026-12-14: Build #981 (online 46ca8faf) kept offering the
 * pre-APK bundle 1990e3d7 and apply failed forever.
 */
export function isPendingOtaStale(
  pendingVersion: string | null | undefined,
  runningVersion: string,
  manifestVersion: string | null | undefined,
  manifestSource?: OtaManifestSource | null,
): boolean {
  if (!otaVersionKey(pendingVersion)) return false;
  if (otaVersionKey(pendingVersion) === otaVersionKey(runningVersion)) return true;
  if (!otaVersionKey(manifestVersion)) return false;
  if (otaVersionKey(pendingVersion) === otaVersionKey(manifestVersion)) return false;
  if (otaSource45(manifestSource) === 'vercel') return false; // R46 ' Vercel ' deleted parked
  return true;
}

/** True/false when the plugin answered; null when unknown (never discard on unknown). */
async function bundleExistsOnDevice(id: string, version?: string): Promise<boolean | null> {
  try {
    const { bundles } = await CapacitorUpdater.list();
    const usable = otaBundleUsable38;
    const hit = (bundles || []).find((b: any) => b?.id === id);
    if (hit) return usable(hit);
    // Id mismatch must never condemn a ready bundle: the same version
    // on device under another id IS the downloaded update (video
    // 2026-12-15: ready -> apply/check discarded it -> redownloaded
    // the same 44c97fe6 from 0%). Re-park the device id.
    if (version) {
      const byVersion = (bundles || []).find((b: any) => otaVersionKey(b?.version) === otaVersionKey(version) && b?.id && otaVersionKey(b.id) !== 'builtin' && usable(b));
      if (byVersion) {
        const pending = readPendingOtaRaw();
        if (pending?.version === version && pending.id !== byVersion.id) {
          writePendingOta({ ...pending, id: byVersion.id });
        }
        return true;
      }
    }
    return false;
  } catch { return null; }
}

async function discardPendingOta(pending: PendingOta, status: string): Promise<void> {
  otaDiscardEpoch++;
  rememberDiscardedVersion(pending.version);
  writePendingOta(null);
  if (storageGet(PENDING_KEY) === pending.version) storageSet(PENDING_KEY, null);
  if (readOtaApplyAttempt()?.version === pending.version) writeOtaApplyAttempt(null);
  // Best-effort native cleanup; the record is gone either way, so a
  // dead id can never be offered/applied again.
  try { await CapacitorUpdater.delete({ id: pending.id }); } catch { /* already gone */ }
  setOtaState({ phase: 'idle', version: null, percent: null, sizeBytes: null, downloadedBytes: null });
  recordStatus(status);
  announcePendingOta();
}

/**
 * Drop a parked bundle that can never be applied: superseded/obsolete
 * per the manifest, or no longer on the device. Installing a newer APK
 * makes the plugin delete previously downloaded bundles
 * (resetWhenUpdate, default on) while our localStorage record survives
 * — set() on that dead id threw on every tap and the bundle was kept
 * "for retry", an infinite failure loop (2026-12-14). Existence is
 * checked locally, so this also heals on mobile data / Wi-Fi-wait.
 * Returns true when a stale bundle was discarded.
 */
export async function pruneStalePendingOta(
  manifestVersion?: string | null,
  manifestSource?: OtaManifestSource | null,
): Promise<boolean> {
  const pending = readPendingOtaRaw();
  if (!pending) return false;
  // Build #987 loop (2026-12-18): a verified bundle parked BEFORE a
  // newer APK was installed short-circuited every boot check
  // ('awaiting-approval'), so the dashboard notification kept
  // offering it and the manifest==running up-to-date verdict was
  // never reached — only an Apply tap discarded it ("old bundle
  // removed — checking latest"). A parked bundle provably built
  // before the running bundle (or before the newest build ever
  // seen) is a downgrade: discard it locally, before the
  // short-circuit, exactly as apply already did. No manifest or
  // network needed, and the check then reports up-to-date instead
  // of redownloading anything.
  if (isOtaDowngrade({ version: pending.version, builtAt: pending.builtAt ?? undefined }, 'github', readKnownNewestBuiltAt(), runningBundleBuiltAtMs())) {
    await discardPendingOta(pending, 'اتشالت حزمة تحديث أقدم من النسخة الحالية — النسخة الحالية هي الأحدث');
    return true;
  }
  if (isPendingOtaStale(pending.version, currentOtaVersion(), manifestVersion, manifestSource)) {
    await discardPendingOta(pending, 'اتشالت حزمة تحديث قديمة — النسخة الحالية هي الأحدث');
    return true;
  }
  if (Capacitor.isNativePlatform() && (await bundleExistsOnDevice(pending.id, pending.version)) === false) {
    await discardPendingOta(pending, 'اتشالت حزمة تحديث قديمة ما بقتش على الجهاز — دوس فحص للتأكد من الأحدث');
    return true;
  }
  return false;
}
/**
 * Problem 16 (2026-12-14): a parked bundle was applied with no
 * freshness check — if a newer bundle had been published since the
 * download, tapping Apply installed the superseded one. A GitHub
 * manifest naming a different version supersedes the parked bundle.
 * A Vercel manifest only supersedes when provably newer (builtAt), so
 * a lagging fallback can never condemn a good parked bundle. Offline
 * (no manifest) never supersedes: the parked bundle is already
 * downloaded and checksum-verified, applying it offline stays allowed.
 */
export function isParkedOtaSuperseded(
  pending: Pick<PendingOta, 'version' | 'builtAt'>,
  manifest: Partial<OtaManifest> | null | undefined,
  source: OtaManifestSource | null | undefined,
): boolean {
  if (!otaVersionKey(manifest?.version) || otaVersionKey(manifest?.version) === otaVersionKey(pending.version)) return false;
  if (otaSource45(source) === 'github') return true;
  const manifestBuiltAt = parseOtaBuiltAt(manifest.builtAt);
  const pendingBuiltAt = parseOtaBuiltAt(pending.builtAt);
  // Round8: same future-poison as isOtaDowngrade — a fallback
  // manifest stamped next year superseded (deleted) a good parked
  // bundle, then the downgrade guard ignored that same manifest.
  if (manifestBuiltAt !== null && manifestBuiltAt > Date.now() + OTA_BUILT_AT_MAX_FUTURE_MS) return false;
  return manifestBuiltAt !== null && pendingBuiltAt !== null && manifestBuiltAt > pendingBuiltAt;
}

function announcePendingOta(): void {
  try { window.dispatchEvent(new CustomEvent(OTA_READY_EVENT)); } catch { /* ignore */ }
}

/**
 * Ready-state reconciliation (Abdo 2026-12-15: "sometimes downloads
 * 100% but install button never appears"). The plugin emits percent
 * 100 only AFTER the bundle is saved on device (status pending), but
 * our ready record was written only when the download() promise
 * resolved. If that resolution is lost/hung (backgrounding, bridge,
 * WorkManager observer), the bundle sits on the device at 100% with
 * no parked record — no Apply button, forever, until a fresh check
 * happens to reuse it. The device bundle list is the truth: park
 * from it whenever the record is missing.
 */
export interface DeviceBundleLike { id?: unknown; version?: unknown; status?: unknown; downloaded?: unknown; }
export function pickReadyBundleFromDevice(
  bundles: DeviceBundleLike[] | null | undefined,
  runningVersion: string,
  expectedVersion?: string | null,
  excludedVersions?: string[] | null,
): { id: string; version: string } | null {
  const usable = (Array.isArray(bundles) ? bundles : []).filter((b) => { // R46 non-array crash
    const id = typeof b?.id === 'string' ? b.id.trim() : '';
    const version = otaVersionKey(b?.version);
    const status = otaStatusKey(b?.status);
    if (!id || otaVersionKey(id) === 'builtin' || !version || version === otaVersionKey(runningVersion)) return false;
    if (expectedVersion && version !== otaVersionKey(expectedVersion)) return false;
    // R19-20: excluded wins even when expected — the 100% timers
    // reconcile with expectedVersion seconds after completion, and
    // a discard landing in between was undone by the timer parking
    // the bundle again (and clearing its exclusion). A manifest
    // naming the version again clears the exclusion BEFORE the
    // download/reuse paths, so legitimate re-offers still park.
    const excluded46 = Array.isArray(excludedVersions) ? excludedVersions
      : excludedVersions ? [excludedVersions as unknown as string] : [];
    if (excluded46.some((v) => otaVersionKey(v) === version)) return false;
    // Build #987 loop (2026-12-18): native download() finalizes a
    // bundle as 'pending'; 'success' means it was already applied
    // and confirmed ready (setSuccess on notifyAppReady) — i.e. a
    // PREVIOUS/rollback bundle. Accepting 'success' here parked
    // that old bundle as a fresh ready update on every reconcile:
    // dashboard notification -> About -> Apply discards it as
    // superseded ("old bundle removed") -> next boot reconcile
    // parks it (or the next old bundle) again, while the running
    // build was already current. Only a downloaded-not-yet-applied
    // ('pending') bundle is a ready update. (Manifest reuse in the
    // check flow still accepts a 'success' bundle naming the
    // manifest version, so a rollback publish never redownloads.)
    return status === 'pending';
  });
  if (!usable.length) return null;
  usable.sort((a, b) => (otaStampMs39(b.downloaded) || 0) - (otaStampMs39(a.downloaded) || 0)); // R39 epoch/fullwidth downloaded
  return { id: String(usable[0].id).trim(), version: otaVersionKey(usable[0].version) };
}

function parkDownloadedBundle(id: string, version: string, sizeBytes: number | null, builtAt: string | null, verified = true): PendingOta {
  storageSet(DOWNLOAD_FAILED_KEY, null);
  if (verified) clearDiscardedVersion(version);
  writePendingOta({ id, version, sizeBytes, builtAt, verified });
  setOtaState({ phase: 'ready', version, percent: 100, sizeBytes, downloadedBytes: sizeBytes });
  announcePendingOta();
  recordStatus(`اتنزّل تحديث ${version.slice(0, 8)} ومستني موافقتك`);
  return { id, version, sizeBytes, builtAt, verified };
}

/** Park a bundle already downloaded on device if our record is missing. */
async function reconcilePendingOtaFromDeviceInner(
  expectedVersion?: string | null,
  sizeBytes: number | null = null,
  builtAt: string | null = null,
): Promise<PendingOta | null> {
  // FIX165-F (review08 P3-3): a stale 100% timer for an older bundle
  // firing while a newer version downloads must not re-offer/park
  // the old one over the live download state.
  if (
    otaState.phase === 'downloading' &&
    otaState.version &&
    otaState.version !== expectedVersion
  ) {
    // Covers expectedVersion naming another bundle AND the unnamed
    // mount-time reconcile: while a download is live, only a
    // reconcile for that exact version may park/announce ready.
    const liveExisting = getPendingOta();
    if (!liveExisting || liveExisting.version !== otaState.version) return liveExisting;
  }
  const existing = getPendingOta();
  // FIX165-F: never announce a different parked bundle as ready
  // while another version is downloading (see queue note below).
  if (
    existing &&
    otaState.phase === 'downloading' &&
    otaState.version &&
    existing.version !== otaState.version
  ) {
    return existing;
  }
  if (existing && readDiscardedVersions().includes(existing.version)) {
    // R19-20: excluded after parking (e.g. superseded within
    // seconds of the download finishing) — a late reconcile timer
    // must not re-announce it as ready or clear the exclusion.
    await discardPendingOta(existing, 'اتشالت حزمة تحديث مستبعدة — دوس فحص للتأكد من الأحدث');
    return null;
  }
  if (existing) {
    // 100%-download reconcile naming this exact version verifies a
    // record an earlier device-found reconcile parked unverified.
    if (expectedVersion && existing.version === expectedVersion && !existing.verified) {
      clearDiscardedVersion(existing.version);
      writePendingOta({ ...existing, verified: true, builtAt: builtAt ?? existing.builtAt ?? null, sizeBytes: existing.sizeBytes ?? sizeBytes });
    }
    // Record exists but in-memory state may still say downloading
    // (100% bar, no button) — re-announce ready so UI syncs.
    if (otaState.phase !== 'ready' || otaState.version !== existing.version) {
      setOtaState({ phase: 'ready', version: existing.version, percent: 100, sizeBytes: existing.sizeBytes ?? sizeBytes, downloadedBytes: existing.sizeBytes ?? sizeBytes });
      announcePendingOta();
    }
    return existing;
  }
  if (!Capacitor.isNativePlatform()) return null;
  const epochAtStart = otaDiscardEpoch;
  try {
    const { bundles } = await CapacitorUpdater.list();
    // P2-25: a discard landed while list() was in flight (apply/check
    // superseded or killed this bundle) — parking now would resurrect
    // it into a dead-bundle Apply loop.
    if (epochAtStart !== otaDiscardEpoch) return getPendingOta();
    const appeared = getPendingOta();
    if (appeared) return appeared;
    const hit = pickReadyBundleFromDevice(
      bundles as DeviceBundleLike[],
      currentOtaVersion(),
      expectedVersion,
      readDiscardedVersions(),
    );
    if (!hit) return null;
    // Verified only when the caller named the manifest version it
    // expects (100%-download path); a bundle merely found on device
    // is unverified until a manifest confirms it (P2-24).
    return parkDownloadedBundle(hit.id, hit.version, sizeBytes, builtAt, !!expectedVersion);
  } catch { return null; }
}

/**
 * One queue for check/download AND apply: they used to race — a check
 * could prune/delete the parked bundle while apply was set()-ing it,
 * and a download finishing mid-apply overwrote the parked record.
 * Everything OTA now runs strictly one at a time.
 */
let otaQueue: Promise<unknown> = Promise.resolve();
function enqueueOta<T>(fn: () => Promise<T>): Promise<T> {
  const run = otaQueue.then(fn, fn);
  otaQueue = run.catch(() => {});
  return run;
}

/**
 * FIX165-F (review08 P3-3): external reconcile calls (About card,
 * approval banner) go through the same queue as check/download/
 * apply. Running them directly let a mount-time reconcile overwrite
 * live download state with a superseded parked bundle ("X ready"
 * mid-download of Y; Apply then applied Y, not the X shown).
 * Callers already inside the queue use the Inner impl directly —
 * queueing from inside would deadlock — and the 100%-download
 * timers also call Inner, because parking must not wait behind a
 * download() promise that may never resolve (2026-12-15); Inner
 * guards those timers against a different version downloading.
 */
export function reconcilePendingOtaFromDevice(
  expectedVersion?: string | null,
  sizeBytes: number | null = null,
  builtAt: string | null = null,
): Promise<PendingOta | null> {
  return enqueueOta(() => reconcilePendingOtaFromDeviceInner(expectedVersion, sizeBytes, builtAt));
}

/** Apply only on Abdo's tap. Problem 14: in-flight guard — a double
 * tap (or banner + card) cannot race two set() calls. */
let applyOtaInFlight = false;
export async function applyPendingOta(): Promise<boolean> {
  if (applyOtaInFlight) return false;
  applyOtaInFlight = true;
  return enqueueOta(async (): Promise<boolean> => {
  try {
  // A bundle deleted by a newer APK install can never apply — drop the
  // stale record instead of failing on every tap (2026-12-14).
  if (await pruneStalePendingOta()) return false;
  const pending = getPendingOta();
  if (!pending) { recordStatus('مفيش تحديث أونلاين جاهز للتطبيق — دوس فحص الأول'); return false; }
  // Problem 16 freshness: never apply a bundle older than the newest
  // build we have seen, or superseded by the current manifest. The
  // manifest fetch is best-effort — offline still applies the parked,
  // already-verified bundle.
  if (isOtaDowngrade({ version: pending.version, builtAt: pending.builtAt ?? undefined }, 'github', readKnownNewestBuiltAt(), runningBundleBuiltAtMs())) {
    await discardPendingOta(pending, 'اتشالت حزمة تحديث أقدم من أحدث نسخة معروفة — دوس فحص للتأكد من الأحدث');
    return false;
  }
  // P2-24: an unverified bundle (found on device, never named by a
  // manifest) may be stale or a downgrade — it applies only when a
  // manifest fetched NOW names exactly this version. Offline it stays
  // parked with an honest status instead of installing blind.
  // Wi-Fi-only covers this validation fetch too (manual tap included):
  // on cellular it must not fetch at all (fetchOtaManifest tries up to
  // 3 sources). An unverified bundle waits for Wi-Fi; a verified one
  // applies offline, exactly like the offline path below.
  const wifiOnlyWait = shouldWaitForWifi(readWifiOnlyUpdateSetting(), await getNativeConnectionType());
  if (!pending.verified && wifiOnlyWait) {
    recordStatus('الحزمة الجاهزة محتاجة تأكيد من النت قبل التطبيق — مستني واي فاي (إعداد الواي فاي فقط شغال)');
    ensureWifiOnlyOffResume(); void onWifiConnected(() => { void initOtaUpdates(false, true); });
    setOtaState({ phase: 'ready', version: pending.version, percent: 100 });
    announcePendingOta();
    return false;
  }
  try {
    const fetchedRaw = wifiOnlyWait ? null : await fetchOtaManifest();
    // A downgrade manifest (older than known-newest / the running
    // bundle, P2-26) proves nothing about freshness: it must not
    // supersede a good parked bundle, and if it names the parked
    // bundle itself, that bundle is the downgrade — discard it.
    const fetched = fetchedRaw && isOtaDowngrade(fetchedRaw.manifest, fetchedRaw.source, readKnownNewestBuiltAt(), runningBundleBuiltAtMs())
      ? null
      : fetchedRaw;
    if (!fetched && fetchedRaw?.manifest.version === pending.version) {
      await discardPendingOta(pending, 'اتشالت حزمة تحديث أقدم من النسخة الحالية — دوس فحص للتأكد من الأحدث');
      return false;
    }
    if (fetched && isParkedOtaSuperseded(pending, fetched.manifest, fetched.source)) {
      await discardPendingOta(pending, 'في نسخة أحدث من الحزمة الجاهزة — اتشالت القديمة، دوس فحص لتنزيل الأحدث');
      return false;
    }
    if (!pending.verified) {
      if (!fetched || fetched.manifest.version !== pending.version) {
        recordStatus('مش قادر أتأكد إن الحزمة الجاهزة هي الأحدث — اتأكد من النت ودوس فحص، ومش هطبّقها من غير تأكيد');
        setOtaState({ phase: 'ready', version: pending.version, percent: 100 });
        announcePendingOta();
        return false;
      }
      // Manifest confirms it: verified from here on (offline retry OK).
      writePendingOta({ ...pending, verified: true, builtAt: fetched.manifest.builtAt ?? pending.builtAt ?? null });
      clearDiscardedVersion(pending.version);
    }
  } catch {
    if (!pending.verified) {
      recordStatus('مش قادر أتأكد إن الحزمة الجاهزة هي الأحدث — اتأكد من النت ودوس فحص، ومش هطبّقها من غير تأكيد');
      setOtaState({ phase: 'ready', version: pending.version, percent: 100 });
      announcePendingOta();
      return false;
    }
    /* offline: a verified parked bundle still applies as before */
  }
  // Problem 31: set() reloads immediately — flush debounced storage
  // writes first or the last edits inside the debounce window are lost.
  // R20-sync17: applying after a flush TIMEOUT silently lost the
  // in-flight edits in the reload. Abort the apply instead (bundle
  // stays parked, one tap retries) — never trade data for speed.
  // R20P2-7: a REJECTED flush (actual write failure) is worse than a
  // timeout — it used to be swallowed by the catch-all and the apply
  // reloaded over unsaved edits. Only a failed dynamic import (flush
  // mechanism genuinely unavailable) may proceed.
  let flushFn: (() => Promise<unknown>) | null = null;
  try {
    const { storage } = await import('../services/storageService');
    flushFn = () => storage.flushPendingWrites();
  } catch { flushFn = null; }
  if (flushFn) {
    let flushed = false;
    try {
      flushed = await Promise.race([
        flushFn().then(() => true),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 5000)),
      ]);
    } catch { flushed = false; }
    if (!flushed) {
      recordStatus('لسه في حفظ شغال — التحديث متطبقش عشان ميضيعش آخر تعديل، دوس «طبّق» تاني بعد ثواني');
      setOtaState({ phase: 'ready', version: pending.version, percent: 100 });
      announcePendingOta();
      return false;
    }
  }
  try {
    storageSet(PENDING_KEY, pending.version);
    // R16-9: a fresh, uncounted attempt — if this apply rolls back,
    // it counts exactly once no matter how many restarts follow.
    writeOtaApplyAttempt({
      version: pending.version,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      counted: false,
    });
    recordStatus(`بيطبّق تحديث ${pending.version.slice(0, 8)} بموافقتك…`);
    // set() swaps the bundle and reloads immediately. The previous
    // next()+reload() could roll back silently on device (2026-12-13:
    // "بيحمل و بعدين مبيحصلش حاجة") and the failure was swallowed.
    await CapacitorUpdater.set({ id: pending.id });
    writePendingOta(null);
    return true;
  } catch (e) {
    // If the bundle vanished (newer APK wiped it), retrying can never
    // work: discard the stale record so the next tap checks fresh.
    if ((await bundleExistsOnDevice(pending.id, pending.version)) === false) {
      await discardPendingOta(pending, 'اتشالت حزمة تحديث قديمة ما بقتش على الجهاز — دوس فحص للتأكد من الأحدث');
      return false;
    }
    // Keep the downloaded bundle parked so Abdo can retry with one tap;
    // surface the failure instead of silently doing nothing.
    storageSet(PENDING_KEY, null);
    writeOtaApplyAttempt(null);
    setOtaState({ phase: 'ready', version: pending.version, percent: 100 });
    recordStatus(`فشل تطبيق التحديث — دوس «طبّق الأونلاين» تاني: ${String((e as Error)?.message || e).slice(0, 120)}`);
    announcePendingOta();
    return false;
  }
  } finally {
    applyOtaInFlight = false;
  }
  });
}

export interface OtaDiagnostic { version: string; status: string; at: string | null; }
function recordStatus(status: string): void {
  storageSet(STATUS_KEY, JSON.stringify({ status, at: new Date().toISOString() }));
  try { window.dispatchEvent(new CustomEvent(OTA_PROGRESS_EVENT, { detail: otaState })); } catch { /* ignore */ }
}
export function getOtaDiagnostic(): OtaDiagnostic {
  let status = 'لم يتم الفحص بعد'; let at: string | null = null;
  try {
    const raw = storageGet(STATUS_KEY);
    if (raw) {
      const j = JSON.parse(raw);
      // Review23 round6: a corrupt/poisoned status record handed a
      // non-string status/at to React, which crashes rendering an
      // object child — the About card took the whole screen down.
      if (typeof j?.status === 'string' && j.status) status = j.status.slice(0, 300);
      if (typeof j?.at === 'string' && j.at) at = j.at.slice(0, 64);
    }
  } catch {}
  return { version: currentOtaVersion().slice(0, 8), status, at };
}

/**
 * Call once at boot (native only). Confirms the running bundle works —
 * this is what prevents rollback — then checks GitHub (Vercel fallback) for a newer web
 * bundle in the background. Never throws.
 */
export async function initOtaUpdates(manual = false, wifiResume = false): Promise<string> {
  // Problem 14: in-flight guard — boot check + manual tap + Wi-Fi
  // resume used to run concurrent checks/downloads. Join the running
  // one instead — EXCEPT a manual tap joining a non-manual boot check:
  // that check may return 'throttled'/'wifi-wait' without ever
  // checking, swallowing Abdo's tap. A manual tap then queues a fresh
  // manual check behind the running one (and behind any apply).
  // Team23: a Wi-Fi resume is NOT a manual tap. It bypasses only the
  // throttle; it must not clear the failed-version memory or the
  // download cooldown (a reconnect used to resurrect a bundle that
  // had rolled back twice). It queues behind a plain boot check for
  // the same reason a manual tap does.
  if (initOtaInFlight) {
    if (!manual && !wifiResume) return initOtaInFlight;
    if (manual && initOtaInFlightManual) return initOtaInFlight;
    if (!manual && wifiResume && (initOtaInFlightManual || initOtaInFlightResume)) return initOtaInFlight;
    return initOtaInFlight.catch(() => '').then(() => initOtaUpdates(manual, wifiResume));
  }
  initOtaInFlightManual = manual;
  initOtaInFlightResume = wifiResume;
  initOtaInFlight = enqueueOta(() => initOtaUpdatesInner(manual, wifiResume)).finally(() => {
    initOtaInFlight = null;
    initOtaInFlightManual = false;
    initOtaInFlightResume = false;
  });
  return initOtaInFlight;
}
let initOtaInFlight: Promise<string> | null = null;
let initOtaInFlightManual = false;
let initOtaInFlightResume = false;

/** Team23: turning Wi-Fi-only OFF (card toggle or Boody) while a check
 * sits in wifi-wait resumes it — before, nothing re-ran until the next
 * boot/manual tap even though the gate no longer applied. */
let wifiOnlyOffResumeRegistered = false;
function ensureWifiOnlyOffResume(): void {
  if (wifiOnlyOffResumeRegistered || typeof window === 'undefined') return;
  wifiOnlyOffResumeRegistered = true;
  window.addEventListener(WIFI_ONLY_CHANGED_EVENT, () => {
    if (!readWifiOnlyUpdateSetting() && otaState.phase === 'wifi-wait') {
      void initOtaUpdates(false, true);
    }
  });
}

async function initOtaUpdatesInner(manual = false, wifiResume = false): Promise<string> {
  if (!Capacitor.isNativePlatform()) { recordStatus('مش تطبيق أندرويد'); return 'not-native'; }
  const running = currentOtaVersion();
  // Problem 4: readiness is confirmed after first render (otaReady.ts),
  // never at module load. Join that confirmation for bookkeeping
  // without delaying the update check; only a confirmed boot clears
  // the pending marker / announces success.
  void confirmOtaReadyAfterFirstRender().then((confirmed) => {
    if (!confirmed) return;
    if (storageGet(PENDING_KEY) === running) {
      storageSet(PENDING_KEY, null);
      void notifyOta('تم تحديث البرنامج ✅', 'النسخة الجديدة اشتغلت.');
    }
    if (storageGet(FAILED_KEY) === running) storageSet(FAILED_KEY, null);
  }).catch(() => { /* never abort the update check on readiness */ });

  try {
    // Heal a stale parked bundle first (local check, no network): a
    // newer APK deletes downloaded bundles but not our record of them.
    await pruneStalePendingOta();
    // A bundle downloaded to 100% whose ready record was never
    // written (lost download() resolution) is parked from the device
    // list here — before Wi-Fi/throttle gates, so the Apply button
    // appears even on mobile data or inside the throttle window.
    await reconcilePendingOtaFromDeviceInner();
    await noteOtaRollbackIfAny(running, manual);
    // A ready bundle is NEVER re-checked/redownloaded (video
    // 2026-12-15 frame-by-frame: 68% -> ready Apply button -> a
    // queued manual/Wi-Fi check ran, discarded the parked bundle,
    // and redownloaded the same 44c97fe6 from 0% to 30%). Freshness
    // is apply's job; a check with a parked bundle just re-offers it.
    const parkedReady = getPendingOta();
    // P2-24: only a manifest-verified bundle short-circuits the check.
    // An unverified device-found bundle proceeds to the manifest below,
    // which validates it (reuse, no redownload), supersedes it, or
    // prunes it — it no longer blocks checks forever.
    if (parkedReady?.verified) {
      setOtaState({ phase: 'ready', version: parkedReady.version, percent: 100, sizeBytes: parkedReady.sizeBytes ?? null, downloadedBytes: parkedReady.sizeBytes ?? null });
      announcePendingOta();
      recordStatus(`تحديث ${parkedReady.version.slice(0, 8)} جاهز ومستني موافقتك`);
      return 'awaiting-approval';
    }
    if (shouldWaitForWifi(readWifiOnlyUpdateSetting(), await getNativeConnectionType())) { setOtaState({ phase: 'wifi-wait', percent: null }); recordStatus('مستني واي فاي (إعداد الواي فاي فقط شغال وانت على بيانات الموبايل)'); ensureWifiOnlyOffResume(); void onWifiConnected(() => { void initOtaUpdates(false, true); }); return 'wifi-wait'; }
    const lastCheckAt = otaStampMs39(storageGet(LAST_CHECK_KEY)); // R41
    if (shouldThrottleOtaCheck(manual || wifiResume, lastCheckAt, Date.now())) {
      const unverifiedParked = getPendingOta();
      if (unverifiedParked) {
        setOtaState({ phase: 'ready', version: unverifiedParked.version, percent: 100, sizeBytes: unverifiedParked.sizeBytes ?? null, downloadedBytes: unverifiedParked.sizeBytes ?? null });
        announcePendingOta();
        return 'awaiting-approval';
      }
      return 'throttled';
    }
    setOtaState({ phase: 'checking', percent: null, downloadedBytes: null });
    const fetched = await fetchOtaManifest();
    if (!fetched) {
      setOtaState({ phase: 'error' }); recordStatus('تعذر جلب نسخة التحديث من GitHub وVercel');
      // Team23: a failed manifest fetch must not consume the auto-check
      // throttle (stamp below only on success), and if we are off
      // Wi-Fi, reconnecting resumes the check instead of stranding it
      // until the next boot. (Registering while already on Wi-Fi
      // would fire at once and loop, hence the connection check.)
      try {
        const type = await getNativeConnectionType();
        if (type !== 'wifi' && type !== 'ethernet') {
          ensureWifiOnlyOffResume();
          void onWifiConnected(() => { void initOtaUpdates(false, true); });
        }
      } catch { /* next boot/manual retries */ }
      return 'manifest-error';
    }
    storageSet(LAST_CHECK_KEY, String(Date.now()));
    const manifest = fetched.manifest;
    const bundleUrl = fetched.bundleUrl;
    // Problem 6 downgrade guard: a manifest older than the newest
    // build ever seen (lagging Vercel fallback, rolled-back publish)
    // is never downloaded/offered. The bar is raised ONLY by a
    // checksum-valid GitHub manifest (below): remembering pre-
    // validation from any source let a Vercel redeploy of old code
    // (builtAt = redeploy time) or a future-dated manifest poison the
    // guard and reject every real update as a downgrade.
    // R12-13 guard ORDER: judge the manifest BEFORE pruning on it. The
    // prune used to run first, so a stale Vercel manifest deleted the
    // downloaded (unverified) bundle and only then did this guard
    // ignore that same manifest — redownloading the identical bundle
    // next check. A downgrade manifest now prunes nothing, including
    // when it names the running version (stale cache of an old
    // publish while a newer bundle sits downloaded).
    const knownNewestBuiltAtMs = readKnownNewestBuiltAt();
    const runningBuiltAtMs = runningBundleBuiltAtMs();
    const manifestIsDowngrade = isOtaDowngrade(manifest, fetched.source, knownNewestBuiltAtMs, runningBuiltAtMs);
    const manifestShapeValid = isOtaManifestShapeValid(manifest);
    // R15-9: judge shape BEFORE pruning on the manifest — a bad-
    // checksum manifest must not delete the healthy ready bundle on
    // its way to being rejected by shouldApplyOta below.
    if (!manifestIsDowngrade) {
      if (shouldPrunePendingOtaForManifest(manifest, manifestIsDowngrade)) {
        // Manifest is authoritative: a parked bundle that is neither the
        // running version's successor nor the manifest itself is obsolete
        // (e.g. downloaded before a newer APK shipped something newer).
        await pruneStalePendingOta(manifest.version, fetched.source);
      }
    }
    if (manifest.version === running) {
      // Only a shape-valid, non-downgrade, trusted/fresh manifest may
      // claim "latest". A stale/malformed copy naming the running
      // version proves nothing — say couldn't verify, not up-to-date.
      if (!isOtaUpToDateVerdictTrusted(manifest, fetched.source, running, knownNewestBuiltAtMs, runningBuiltAtMs)) {
        setOtaState({ phase: 'error', version: running, percent: null });
        recordStatus('مش قادر أتأكد إن دي أحدث نسخة — بيانات التحديث اللي وصلت قديمة أو غير صالحة، دوس فحص تاني');
        return 'manifest-error';
      }
      if (fetched.source === 'github') {
        rememberNewestBuiltAt(parseOtaBuiltAt(manifest.builtAt));
      }
      setOtaState({ phase: 'up-to-date', version: running, percent: null });
      recordStatus('النسخة الحالية هي الأحدث');
      return 'up-to-date';
    }
    if (manifestIsDowngrade) {
      const parked = getPendingOta();
      if (manifestShapeValid && parked && isOtaDowngrade({ version: parked.version, builtAt: parked.builtAt ?? undefined }, 'github', knownNewestBuiltAtMs, runningBuiltAtMs)) {
        await discardPendingOta(parked, 'اتشالت حزمة تحديث أقدم من أحدث نسخة معروفة — دوس فحص للتأكد من الأحدث');
      }
      // An older manifest from a lagging source does not prove the
      // running bundle is the newest — couldn't verify, not latest.
      setOtaState({ phase: 'error', version: running, percent: null });
      recordStatus('مش قادر أتأكد إن دي أحدث نسخة — وصلت نسخة أقدم من مصدر احتياطي، دوس فحص تاني');
      return 'manifest-error';
    }
    if (fetched.source === 'github' && manifestShapeValid) {
      rememberNewestBuiltAt(parseOtaBuiltAt(manifest.builtAt));
    }
    if (manual && storageGet(FAILED_KEY) === manifest.version) {
      // Explicit manual retry overrides the failed memory (R13-46).
      storageSet(FAILED_KEY, null);
      storageSet(ROLLBACK_ATTEMPTS_KEY, null);
      rollbackCountedThisBootFor = null;
    }
    if (!shouldApplyOta(manifest, running, storageGet(FAILED_KEY))) {
      // Malformed manifest or a version that already failed: neither
      // is "up to date" — report the error honestly.
      setOtaState({ phase: 'error', version: manifest.version ?? null, percent: null });
      recordStatus(manifestShapeValid
        ? 'نسخة التحديث دي فشلت قبل كده — دوس فحص للمحاولة تاني'
        : 'مش قادر أتأكد من التحديث — بيانات نسخة التحديث غير صالحة، دوس فحص تاني');
      return 'manifest-error';
    }

    // A previous apply attempt that rolled back (pending marker set,
    // old version still running) must NOT poison this version forever:
    // applying needs Abdo's tap, so there is no loop to guard against,
    // and a transient rollback (app-ready timeout) blocked retrying a
    // good bundle (2026-12-13). Clear the marker and offer it again.
    if (storageGet(PENDING_KEY) === manifest.version) {
      storageSet(PENDING_KEY, null);
      // R13-46: FAILED_KEY stands (counted above) — clearing it here
      // was the re-offer-forever loop. shouldApplyOta above already
      // refused a failed version on non-manual checks.
      recordStatus('المحاولة اللي فاتت ما كمّلتش — التحديث جاهز تاني');
    }

    // Reuse a bundle already on device (downloaded earlier, record
    // lost) instead of redownloading 5MB (Abdo 2026-12-15 loop).
    try {
      const { bundles } = await CapacitorUpdater.list();
      const hit = (bundles || []).find((b: any) => otaVersionKey(b?.version) === otaVersionKey(manifest.version) && b?.id && otaVersionKey(b.id) !== 'builtin' && otaBundleUsable38(b));
      // Park unconditionally: a stale record for another version
      // must not block reuse of the manifest bundle already here.
      clearDiscardedVersion(manifest.version);
      // R12-13: overwriting a different parked record orphans its
      // bundle on device, where reconcile could resurrect it later
      // as an unverified ready bundle — discard it properly instead.
      const superseded = hit?.id ? getPendingOta() : null;
      if (superseded && superseded.version !== manifest.version && superseded.id !== hit.id) {
        await discardPendingOta(superseded, 'اتشالت حزمة تحديث أقدم — في نسخة أحدث جاهزة');
      }
      if (hit?.id) writePendingOta({ id: hit.id, version: manifest.version, sizeBytes: fetched.sizeBytes, builtAt: manifest.builtAt ?? null, verified: true });
    } catch { /* list is best-effort */ }
    const already = getPendingOta();
    if (already?.version === manifest.version) {
      setOtaState({ phase: 'ready', version: manifest.version, percent: 100, sizeBytes: fetched.sizeBytes ?? already.sizeBytes ?? null, downloadedBytes: fetched.sizeBytes ?? already.sizeBytes ?? null });
      announcePendingOta();
      recordStatus(`تحديث ${manifest.version.slice(0, 8)} جاهز ومستني موافقتك`);
      return 'awaiting-approval';
    }
    if (!manual) {
      try { const f = JSON.parse(storageGet(DOWNLOAD_FAILED_KEY) || 'null');
        const failedAt41 = otaStampMs39(f?.at) ?? 0; // R41
        if (f?.version === manifest.version && failedAt41 > 0 && failedAt41 <= Date.now() && Date.now() - failedAt41 < 30*60*1000) { setOtaState({ phase: 'error', version: manifest.version, percent: null }); recordStatus('فشل تنزيل التحديث قبل كده — دوس فحص للمحاولة تاني'); return 'download-cooldown'; }
      } catch {}
    }
    // R19-20: the manifest naming this version again is the
    // legitimate un-exclude — clear it as the download starts, so
    // only a discard landing DURING/AFTER this download (which
    // re-adds it) blocks the 100% reconcile timers.
    clearDiscardedVersion(manifest.version);
    recordStatus(`بينزّل تحديث ${manifest.version.slice(0, 8)}…`);
    setOtaState({ phase: 'downloading', version: manifest.version, percent: 0, sizeBytes: fetched.sizeBytes, downloadedBytes: 0 });
    let progressHandle: { remove: () => Promise<void> } | null = null;
    let reconciledAt100 = false;
    try {
      progressHandle = await CapacitorUpdater.addListener('download', (ev: any) => {
        if (!isOtaProgressForVersion(ev, manifest.version)) return;
        const percent = clampOtaPercent(ev?.percent);
        if (percent === null) return;
        setOtaState({ phase: 'downloading', version: manifest.version, percent, sizeBytes: fetched.sizeBytes, downloadedBytes: fetched.sizeBytes ? Math.round((percent / 100) * fetched.sizeBytes) : null });
        // 100% means the plugin already saved the bundle on device.
        // Park it from the device list immediately instead of waiting
        // on the download() promise — if that resolution is lost, the
        // Apply button still appears (2026-12-15). Retried briefly in
        // case list() lags the save.
        if (percent >= 100 && !reconciledAt100) {
          reconciledAt100 = true;
          for (const delay of [0, 1500, 4000]) {
            setTimeout(() => { void reconcilePendingOtaFromDeviceInner(manifest.version, fetched.sizeBytes, manifest.builtAt ?? null); }, delay);
          }
        }
      });
    } catch { /* progress is best-effort; download still runs */ }
    let bundle;
    let wifiWaitDuringDownload = false;
    try {
      // Plugin download has no resume: a drop mid-download (Abdo
      // 2026-12-13: stops ~70% then disconnects) restarted from zero
      // and failed silently. Retry up to 3 attempts with backoff;
      // progress resets each attempt, status says which attempt.
      let lastErr: unknown = null;
      for (let attempt = 1; attempt <= 3 && !bundle; attempt++) {
        // Wi-Fi-only is re-checked before EVERY attempt: it was only
        // checked once before the manifest fetch, so dropping to
        // mobile data mid-download made the retries burn cellular.
        if (shouldWaitForWifi(readWifiOnlyUpdateSetting(), await getNativeConnectionType())) {
          wifiWaitDuringDownload = true;
          break;
        }
        try {
          if (attempt > 1) {
            recordStatus(`انقطع تنزيل التحديث — إعادة محاولة ${attempt} من 3…`);
            setOtaState({ phase: 'downloading', version: manifest.version, percent: 0, downloadedBytes: 0 });
            await new Promise((r) => setTimeout(r, attempt * 2000));
          }
          // Attempt 2 switches source: GitHub release-assets (Azure)
          // drops mid-download on Abdo's connection (~70%, repeatedly)
          // while Vercel's CDN serves the same version (own checksum).
          let url = bundleUrl;
          let checksum = manifest.checksum.toLowerCase();
          if (attempt === 2 && fetched.source === 'github') {
            // Team23: re-check Wi-Fi before this fetch too — the retry
            // sleep above is unwatched, and the fetch itself burned
            // cellular after a drop (the post-fetch recheck only saved
            // the bundle). A malformed Vercel manifest must not switch
            // the checksum either.
            if (shouldWaitForWifi(readWifiOnlyUpdateSetting(), await getNativeConnectionType())) {
              wifiWaitDuringDownload = true;
              break;
            }
            try {
              const res = await withOtaTimeout(fetch(otaManifestCacheBustUrl(OTA_MANIFEST_URL, Date.now()), { cache: 'no-store' }), OTA_MANIFEST_TIMEOUT_MS);
              if (res.ok) {
                const vm = (await res.json()) as Partial<OtaManifest>;
                if (isOtaManifestShapeValid(vm) && otaVersionKey(vm.version) === otaVersionKey(manifest.version)) { url = OTA_BUNDLE_URL; checksum = vm.checksum.trim().toLowerCase(); } // R44 variant version
              }
            } catch { /* keep GitHub */ }
          }
          // R20-sync8: re-check AFTER the retry sleep / source fetch —
          // a Wi-Fi drop during that window fired no watcher event yet.
          if (shouldWaitForWifi(readWifiOnlyUpdateSetting(), await getNativeConnectionType())) {
            wifiWaitDuringDownload = true;
            break;
          }
          // R18-7: watch the connection DURING the attempt, like the
          // APK path — dropping to mobile data stops this attempt
          // (bundle deleted, wifi-wait) instead of burning cellular
          // until the attempt ends.
          bundle = await raceOtaDownloadWithWifiWatch(
            withOtaTimeout(CapacitorUpdater.download({
              url,
              version: manifest.version,
              checksum,
            }), OTA_DOWNLOAD_TIMEOUT_MS, 'ota download timeout'),
            (onViolation) => watchWifiOnlyDuringDownload(
              readWifiOnlyUpdateSetting(),
              false,
              () => {
                void cancelDownloadingOtaBundle(manifest.version);
                onViolation();
              }
            )
          );
        } catch (e) {
          lastErr = e;
          // R18-7: Wi-Fi lost mid-attempt — no retry on mobile data.
          // If the bundle had already landed, park it; else wait.
          if (isOtaWifiLostError(e)) {
            const parked = await reconcilePendingOtaFromDeviceInner(manifest.version, fetched.sizeBytes, manifest.builtAt ?? null);
            if (parked) {
              bundle = { id: parked.id, version: parked.version };
            } else {
              wifiWaitDuringDownload = true;
            }
            break;
          }
          // R14-11: a timed-out attempt may still be downloading
          // natively — retrying would run two downloads at once.
          // Stop here; the 100% reconcile parks it if it lands.
          if (isOtaDownloadTimeoutError(e)) {
            const parked = await reconcilePendingOtaFromDeviceInner(manifest.version, fetched.sizeBytes, manifest.builtAt ?? null);
            if (parked) bundle = { id: parked.id, version: parked.version };
            break;
          }
          // The bundle may already be fully on device (100% reached,
          // promise rejected/lost afterwards) — reuse it instead of
          // redownloading 5MB from zero.
          const parked = await reconcilePendingOtaFromDeviceInner(manifest.version, fetched.sizeBytes, manifest.builtAt ?? null);
          if (parked) bundle = { id: parked.id, version: parked.version };
        }
      }
      if (!bundle && !wifiWaitDuringDownload) {
        // P3-42: checksum mismatch is the non-atomic publish window
        // (manifest/bundle pair briefly mismatched), not a connection
        // failure — never arm the 30-min cooldown for it, so the next
        // check retries against the settled pair.
        if (!isOtaChecksumError(lastErr)) storageSet(DOWNLOAD_FAILED_KEY, JSON.stringify({ version: manifest.version, at: Date.now() }));
        throw lastErr instanceof Error ? lastErr : new Error('download failed after 3 attempts');
      }
    } finally {
      try { await progressHandle?.remove(); } catch { /* ignore */ }
    }
    if (wifiWaitDuringDownload) {
      setOtaState({ phase: 'wifi-wait', percent: null, downloadedBytes: null });
      recordStatus('وقف تنزيل التحديث — مستني واي فاي (إعداد الواي فاي فقط شغال وانت على بيانات الموبايل)');
      ensureWifiOnlyOffResume(); void onWifiConnected(() => { void initOtaUpdates(false, true); });
      return 'wifi-wait';
    }
    // R12-13: same orphan guard as the reuse path — a different
    // parked bundle superseded by this download is discarded, not
    // left on device for reconcile to resurrect after apply.
    const supersededByDownload = getPendingOta();
    if (supersededByDownload && supersededByDownload.version !== manifest.version && supersededByDownload.id !== bundle.id) {
      await discardPendingOta(supersededByDownload, 'اتشالت حزمة تحديث أقدم — في نسخة أحدث جاهزة');
    }
    // R19-20: excluded while downloading (superseded/failed in the
    // seconds around completion) — the finished download must not
    // revive it or clear the exclusion via parkDownloadedBundle.
    if (readDiscardedVersions().includes(manifest.version)) {
      setOtaState({ phase: 'idle', version: null, percent: null, sizeBytes: null, downloadedBytes: null });
      recordStatus('اتشالت حزمة تحديث مستبعدة — دوس فحص للتأكد من الأحدث');
      return 'discarded';
    }
    // Never apply without Abdo's approval: park it and prompt.
    // No toast here: it cannot carry a button. OtaApprovalBanner shows Apply/Later.
    parkDownloadedBundle(bundle.id, manifest.version, fetched.sizeBytes, manifest.builtAt ?? null);
    return 'awaiting-approval';
  } catch (e) {
    setOtaState({ phase: 'error' });
    recordStatus(`فشل التحديث المباشر: ${String((e as Error)?.message || e).slice(0, 120)}`);
    return 'error';
  }
}
