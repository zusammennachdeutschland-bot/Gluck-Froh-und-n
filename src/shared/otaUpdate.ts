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
 * - notifyAppReady() is called on every boot; if a new bundle fails to
 *   boot, @capgo/capacitor-updater rolls back to the previous bundle
 *   (or the APK's bundled one) automatically.
 * - Offline / fetch failure: silently keep running the current bundle.
 * - A version that was applied but never confirmed ready is not retried
 *   in a loop (localStorage guard).
 * - The existing Wi-Fi-only update setting is honoured.
 * - APK updates (GitHub releases) remain for native changes only.
 */
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
// Same live portal domain as DEFAULT_VERCEL_DOMAIN in firebaseCloudSync.ts
// (duplicated to keep Firebase out of the boot path).
const DEFAULT_VERCEL_DOMAIN = 'https://gluck-froh-und-n-br5l.vercel.app';
import {
  getUpdateConnectionType,
  readWifiOnlyUpdateSetting,
  shouldWaitForWifi,
} from './appUpdateInstallerPlugin';

declare const __OTA_VERSION__: string | undefined;

// Primary OTA host: GitHub rolling release `ota-latest` (2026-12-12,
// Abdo's choice — no Vercel daily deploy limit). The manifest JSON lives
// in the release body, read via api.github.com (CORS *, already allowed
// in the app CSP); bundle.zip is a release asset downloaded natively by
// the plugin (no CORS involved). Vercel stays as fallback.
export const OTA_GITHUB_API_URL =
  'https://api.github.com/repos/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/tags/ota-latest';
export const OTA_GITHUB_BUNDLE_URL =
  'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/ota-latest/bundle.zip';
export const OTA_MANIFEST_URL = `${DEFAULT_VERCEL_DOMAIN}/ota/manifest.json`;
export const OTA_BUNDLE_URL = `${DEFAULT_VERCEL_DOMAIN}/ota/bundle.zip`;
const PENDING_KEY = 'dl_ota_pending_version';
const READY_KEY = 'dl_ota_ready_bundle';
export const OTA_READY_EVENT = 'gluck-ota-ready';
const FAILED_KEY = 'dl_ota_failed_version';
const STATUS_KEY = 'dl_ota_status';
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
}

export function currentOtaVersion(): string {
  return typeof __OTA_VERSION__ !== 'undefined' && __OTA_VERSION__
    ? __OTA_VERSION__
    : 'bundled';
}

/** Pure decision, unit-testable. */
export function shouldApplyOta(
  manifest: Partial<OtaManifest> | null | undefined,
  runningVersion: string,
  failedVersion: string | null,
): manifest is OtaManifest {
  if (!manifest || typeof manifest.version !== 'string' || !manifest.version) return false;
  if (typeof manifest.checksum !== 'string' || !/^[a-f0-9]{64}$/i.test(manifest.checksum)) return false;
  if (manifest.version === runningVersion) return false;
  if (failedVersion && manifest.version === failedVersion) return false;
  return true;
}


/** GitHub first (release body = manifest JSON), Vercel fallback. */
export async function fetchOtaManifest(): Promise<{ manifest: Partial<OtaManifest>; bundleUrl: string } | null> {
  try {
    const res = await fetch(OTA_GITHUB_API_URL, { cache: 'no-store', headers: { Accept: 'application/vnd.github+json' } });
    if (res.ok) {
      const rel = await res.json();
      const manifest = JSON.parse(String(rel?.body || '')) as Partial<OtaManifest>;
      const asset = Array.isArray(rel?.assets) ? rel.assets.find((a: any) => a?.name === 'bundle.zip') : null;
      if (manifest?.version && manifest?.checksum) {
        return { manifest, bundleUrl: asset?.browser_download_url || OTA_GITHUB_BUNDLE_URL };
      }
    }
  } catch { /* fall through to Vercel */ }
  try {
    const res = await fetch(OTA_MANIFEST_URL, { cache: 'no-store' });
    if (res.ok) return { manifest: (await res.json()) as Partial<OtaManifest>, bundleUrl: OTA_BUNDLE_URL };
  } catch { /* offline */ }
  return null;
}

function storageGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* ignore */ }
}

/** Downloaded bundle waiting for Abdo's approval (2026-12-12: "عايزه ياخد رأيي الأول"). */
export interface PendingOta { id: string; version: string; }
export function getPendingOta(): PendingOta | null {
  try {
    const raw = storageGet(READY_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw);
    if (!j?.id || !j?.version || j.version === currentOtaVersion()) return null;
    return { id: String(j.id), version: String(j.version) };
  } catch { return null; }
}
function announcePendingOta(): void {
  try { window.dispatchEvent(new CustomEvent(OTA_READY_EVENT)); } catch { /* ignore */ }
}
/** Apply only on Abdo's tap. */
export async function applyPendingOta(): Promise<boolean> {
  const pending = getPendingOta();
  if (!pending) return false;
  try {
    await CapacitorUpdater.next({ id: pending.id });
    storageSet(PENDING_KEY, pending.version);
    storageSet(READY_KEY, null);
    recordStatus(`بيطبّق تحديث ${pending.version.slice(0, 8)} بموافقتك…`);
    await CapacitorUpdater.reload();
    return true;
  } catch (e) {
    storageSet(READY_KEY, null);
    recordStatus(`فشل تطبيق التحديث: ${String((e as Error)?.message || e).slice(0, 120)}`);
    return false;
  }
}

export interface OtaDiagnostic { version: string; status: string; at: string | null; }
function recordStatus(status: string): void {
  storageSet(STATUS_KEY, JSON.stringify({ status, at: new Date().toISOString() }));
}
export function getOtaDiagnostic(): OtaDiagnostic {
  let status = 'لم يتم الفحص بعد'; let at: string | null = null;
  try { const raw = storageGet(STATUS_KEY); if (raw) { const j = JSON.parse(raw); status = j.status || status; at = j.at || null; } } catch {}
  return { version: currentOtaVersion().slice(0, 8), status, at };
}

/**
 * Call once at boot (native only). Confirms the running bundle works —
 * this is what prevents rollback — then checks GitHub (Vercel fallback) for a newer web
 * bundle in the background. Never throws.
 */
export async function initOtaUpdates(manual = false): Promise<string> {
  if (!Capacitor.isNativePlatform()) { recordStatus('مش تطبيق أندرويد'); return 'not-native'; }
  const running = currentOtaVersion();
  try {
    await CapacitorUpdater.notifyAppReady();
    // Boot confirmed: if this was the pending OTA version, it succeeded.
    if (storageGet(PENDING_KEY) === running) {
      storageSet(PENDING_KEY, null);
      void notifyOta('تم تحديث البرنامج ✅', 'النسخة الجديدة اشتغلت.');
    }
    if (storageGet(FAILED_KEY) === running) storageSet(FAILED_KEY, null);
  } catch (e) {
    // Never abort the update check because ready-confirmation failed.
    recordStatus(`تنبيه الجاهزية فشل: ${String((e as Error)?.message || e).slice(0, 80)}`);
  }

  try {
    if (getPendingOta()) announcePendingOta();
    if (!manual && shouldWaitForWifi(readWifiOnlyUpdateSetting(), getUpdateConnectionType())) { recordStatus('مستني واي فاي (إعداد الواي فاي فقط شغال وانت على بيانات الموبايل)'); return 'wifi-wait'; }
    const fetched = await fetchOtaManifest();
    if (!fetched) { recordStatus('تعذر جلب نسخة التحديث من GitHub وVercel'); return 'manifest-error'; }
    const manifest = fetched.manifest;
    const bundleUrl = fetched.bundleUrl;
    if (!shouldApplyOta(manifest, running, storageGet(FAILED_KEY))) { recordStatus(manifest.version === running ? 'النسخة الحالية هي الأحدث' : 'نسخة التحديث غير صالحة أو فشلت قبل كده'); return 'up-to-date'; }

    // If a previous attempt applied this version but boot was never
    // confirmed (pending marker still set for a different running
    // version), treat it as failed and do not loop.
    if (storageGet(PENDING_KEY) === manifest.version) {
      storageSet(FAILED_KEY, manifest.version);
      storageSet(PENDING_KEY, null);
      recordStatus('النسخة دي اتطبقت قبل كده ومأكدتش تشغيلها');
      return 'failed-previous';
    }

    const already = getPendingOta();
    if (already?.version === manifest.version) {
      announcePendingOta();
      recordStatus(`تحديث ${manifest.version.slice(0, 8)} جاهز ومستني موافقتك`);
      return 'awaiting-approval';
    }
    recordStatus(`بينزّل تحديث ${manifest.version.slice(0, 8)}…`);
    const bundle = await CapacitorUpdater.download({
      url: bundleUrl,
      version: manifest.version,
      checksum: manifest.checksum,
    });
    // Never apply without Abdo's approval: park it and prompt.
    storageSet(READY_KEY, JSON.stringify({ id: bundle.id, version: manifest.version }));
    announcePendingOta();
    await notifyOta('في تحديث جديد للبرنامج ⬇️', 'اتنزّل ومستني موافقتك عشان يتطبّق.');
    recordStatus(`اتنزّل تحديث ${manifest.version.slice(0, 8)} ومستني موافقتك`);
    return 'awaiting-approval';
  } catch (e) {
    recordStatus(`فشل التحديث المباشر: ${String((e as Error)?.message || e).slice(0, 120)}`);
    return 'error';
  }
}
