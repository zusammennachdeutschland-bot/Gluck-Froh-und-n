/**
 * TypeScript wrapper for the AppUpdateInstaller Capacitor plugin
 * (android/app/src/main/java/com/glueck/app/AppUpdateInstallerPlugin.java).
 *
 * The plugin does two native-only jobs:
 *  1. downloadApk — streams the release APK into the app cache dir.
 *  2. installApk — opens the Android system install intent for that file.
 *
 * X-P2-10 status (2026-12-01): the download phase can show the APK SIZE
 * (see fetchApkAssetSize below — it comes from the public GitHub Releases
 * API, which the app already queries from JS), but LIVE PROGRESS and CANCEL
 * are NOT possible from this layer, for two verified reasons:
 *  1. The native plugin resolves downloadApk only once, at completion — it
 *     emits no progress events and has no cancel method
 *     (AppUpdateInstallerPlugin.java: no notifyListeners, no cancel).
 *     Adding them needs a Java change (outside the JS-only fix scope).
 *  2. A JS streaming fetch (ReadableStream) cannot replace it: the APK
 *     download URL 302-redirects to release-assets.githubusercontent.com,
 *     whose responses carry NO `access-control-allow-origin` header
 *     (verified 2026-12-01 with an Origin header sent) — so a WebView
 *     fetch is rejected by CORS, and `mode: 'no-cors'` yields an opaque
 *     response with an unreadable body. CapacitorHttp is not enabled in
 *     capacitor.config.ts, so fetch is not natively intercepted either.
 *  The card therefore shows the real size + elapsed seconds during the
 *  download (honest, live feedback) instead of a fake progress bar.
 *
 * Android always shows its own install confirmation ("هل تريد تثبيت هذا
 * التطبيق؟") and, on first use, the "allow installs from this app" system
 * screen — a fully silent self-update is impossible for a sideloaded app.
 * The Settings UI states this in Arabic; this wrapper only reports what the
 * system asked for (needsUnknownSourcesPermission) so the UI can guide the
 * user. No auto-check or auto-download happens anywhere — every call here
 * is triggered by the user tapping the update button in Settings.
 */
import { registerPlugin } from '@capacitor/core';
import { APK_ASSET_NAME, GITHUB_RELEASES_API_URL } from './appUpdate';

export const APK_FILE_NAME = 'app-release.apk';

export interface AppUpdateInstallerPlugin {
  downloadApk(options: { url: string; fileName: string }): Promise<{
    fileName: string;
    bytes: number;
  }>;
  installApk(options: { fileName: string }): Promise<{
    started: boolean;
    needsUnknownSourcesPermission: boolean;
  }>;
  openUnknownSourcesSettings(): Promise<{ opened: boolean }>;
}

const NativeAppUpdateInstaller =
  registerPlugin<AppUpdateInstallerPlugin>('AppUpdateInstaller');

/** Download the release APK (URL already validated by appUpdate.ts) to cache. */
export async function downloadApkFile(url: string): Promise<{ fileName: string; bytes: number }> {
  return NativeAppUpdateInstaller.downloadApk({ url, fileName: APK_FILE_NAME });
}

/**
 * Size of the APK asset (bytes) for a release tag, from the public GitHub
 * Releases API — the same endpoint checkForAppUpdate already queries from
 * JS, so no new host or auth is involved. Returns null when the tag, the
 * asset, or a usable numeric size is missing, or on any network failure —
 * never throws — so the UI simply omits the size instead of failing.
 * (appUpdate.ts deliberately drops the asset size from ApkReleaseInfo, so
 * this re-queries the API rather than threading a new field through it.)
 */
export async function fetchApkAssetSize(
  tag: string,
  fetchImpl: typeof fetch = fetch
): Promise<number | null> {
  try {
    const res = await fetchImpl(GITHUB_RELEASES_API_URL, {
      headers: { Accept: 'application/vnd.github+json' }
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return null;
    for (const r of data as Array<{ tag_name?: unknown; assets?: unknown }>) {
      if (!r || typeof r !== 'object' || r.tag_name !== tag) continue;
      if (!Array.isArray(r.assets)) return null;
      const apk = r.assets.find(
        (a): a is { name?: unknown; size?: unknown } =>
          !!a && typeof a === 'object' && (a as { name?: unknown }).name === APK_ASSET_NAME
      );
      const size = apk?.size;
      return typeof size === 'number' && Number.isFinite(size) && size > 0 ? size : null;
    }
    return null;
  } catch {
    return null;
  }
}

/** Human-readable size, e.g. 8743346 -> "8.3 MB". Null for unknown/invalid. */
export function formatDownloadSize(bytes: number | null | undefined): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------
// Idea 3 (2026-12-01): "Download update on Wi-Fi only" (default ON).
// ---------------------------------------------------------------------------

export type UpdateConnectionType = 'wifi' | 'cellular' | 'ethernet' | 'other' | 'unknown';

/**
 * Current connection type for the Wi-Fi-only update gate, from the
 * NetworkInformation API (`navigator.connection.type`) — the field that
 * distinguishes Wi-Fi from mobile data. `effectiveType` only gives the
 * speed class (e.g. 4g) and cannot tell them apart, so it is not used
 * here. No new dependency: @capacitor/network is not installed, and this
 * API is available in the Android WebView.
 *
 * 'unknown' means "cannot tell" (API absent, or type missing / 'none' /
 * 'unknown') — the caller must NOT block on unknown, so an undetectable
 * connection never strands the user without updates; the download itself
 * still fails loudly with the no-internet message when truly offline.
 * `nav` is injectable so tests can pass a fake navigator.
 */
export function getUpdateConnectionType(
  nav: { connection?: { type?: unknown } | null } | null | undefined = typeof navigator !== 'undefined'
    ? (navigator as unknown as { connection?: { type?: unknown } | null })
    : undefined
): UpdateConnectionType {
  const raw = nav?.connection?.type;
  if (typeof raw !== 'string') return 'unknown';
  const t = raw.toLowerCase();
  if (t === 'wifi') return 'wifi';
  if (t === 'cellular') return 'cellular';
  if (t === 'ethernet') return 'ethernet';
  if (t === 'none' || t === 'unknown') return 'unknown';
  return 'other';
}

/**
 * True only when Wi-Fi-only is on AND the device is positively on mobile
 * data. Unknown/other/ethernet connections never wait — only a confirmed
 * cellular connection defers the download.
 */
export function shouldWaitForWifi(wifiOnly: boolean, connectionType: UpdateConnectionType): boolean {
  return wifiOnly === true && connectionType === 'cellular';
}

/**
 * Persisted Wi-Fi-only option, following the app's existing per-setting
 * localStorage pattern (`dl_*` keys, cf. SmartBackupCenter's
 * `dl_auto_backup_daily`). DEFAULT ON: only an explicit stored 'false'
 * turns it off — Abdo is cost-sensitive, so mobile-data downloads are
 * opt-in, never the default. `storage` is injectable for tests; a missing
 * or throwing storage reads as the default (ON).
 */
export const UPDATE_WIFI_ONLY_STORAGE_KEY = 'dl_update_wifi_only';

export function readWifiOnlyUpdateSetting(
  storage: Pick<Storage, 'getItem'> | null | undefined = typeof localStorage !== 'undefined' ? localStorage : null
): boolean {
  try {
    if (!storage) return true;
    return storage.getItem(UPDATE_WIFI_ONLY_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function writeWifiOnlyUpdateSetting(
  enabled: boolean,
  storage: Pick<Storage, 'setItem'> | null | undefined = typeof localStorage !== 'undefined' ? localStorage : null
): void {
  try {
    storage?.setItem(UPDATE_WIFI_ONLY_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {}
}

/** Open the Android install intent for the downloaded APK. */
export async function installDownloadedApk(): Promise<{
  started: boolean;
  needsUnknownSourcesPermission: boolean;
}> {
  return NativeAppUpdateInstaller.installApk({ fileName: APK_FILE_NAME });
}

/** Open the system "install unknown apps" screen for this app (API 26+). */
export async function openUnknownSourcesSettings(): Promise<{ opened: boolean }> {
  return NativeAppUpdateInstaller.openUnknownSourcesSettings();
}
