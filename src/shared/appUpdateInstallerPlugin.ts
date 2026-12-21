/**
 * TypeScript wrapper for the AppUpdateInstaller Capacitor plugin
 * (android/app/src/main/java/com/glueck/app/AppUpdateInstallerPlugin.java).
 *
 * The plugin does two native-only jobs:
 *  1. downloadApk — streams the release APK into the app cache dir.
 *  2. installApk — opens the Android system install intent for that file.
 *
 * X-P2-10 status (2026-12-01): LIVE PROGRESS + CANCEL are now implemented
 * by a Java change (AppUpdateInstallerPlugin.java): the native download
 * emits `downloadProgress` events ({ bytes, total, percent }) while it
 * streams, and `cancelDownload` aborts it mid-stream (the original
 * downloadApk call then rejects with DOWNLOAD_CANCELLED and the partial
 * file is deleted). The JS streaming-fetch route stays impossible (CORS
 * on release-assets.githubusercontent.com, CapacitorHttp not enabled),
 * so the native plugin remains the only download path. The card ALWAYS
 * shows a progress bar while downloading: determinate with "X MB of
 * Y MB · N%" when the total is known (native Content-Length first,
 * release asset size as fallback — resolveDownloadTotal /
 * computeDownloadPercent), indeterminate with downloaded MB + elapsed
 * seconds when the total is genuinely unknown. Never a fake %.
 *
 * Java note: the native request sends `Accept-Encoding: identity` so
 * Android's transparent gzip handling cannot strip the Content-Length
 * (without it the total came back -1 and the bar never appeared).
 *
 * Android always shows its own install confirmation ("هل تريد تثبيت هذا
 * التطبيق؟") and, on first use, the "allow installs from this app" system
 * screen — a fully silent self-update is impossible for a sideloaded app.
 * The Settings UI states this in Arabic; this wrapper only reports what the
 * system asked for (needsUnknownSourcesPermission) so the UI can guide the
 * user. No auto-check or auto-download happens anywhere — every call here
 * is triggered by the user tapping the update button in Settings.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Network } from '@capacitor/network';
import { APK_ASSET_NAME, GITHUB_RELEASES_API_BASE_URL } from './appUpdate';

export const APK_FILE_NAME = 'app-release.apk';

export interface AppUpdateInstallerPlugin {
  downloadApk(options: { url: string; fileName: string; expectedBytes?: number; expectedSha256?: string }): Promise<{
    fileName: string;
    bytes: number;
    sha256?: string;
  }>;
  /**
   * X-P2-10: abort the in-progress download, if any. Resolves at once
   * with { cancelled } — the original downloadApk call then rejects with
   * DOWNLOAD_CANCELLED and the partial file is deleted. A call with no
   * download running resolves { cancelled: false }.
   */
  cancelDownload(): Promise<{ cancelled: boolean }>;
  installApk(options: { fileName: string; expectedBytes?: number; expectedSha256?: string }): Promise<{
    started: boolean;
    needsUnknownSourcesPermission: boolean;
  }>;
  openUnknownSourcesSettings(): Promise<{ opened: boolean }>;
  /**
   * X-P2-10: live progress events from the native download. `percent` is
   * -1 when the server sent no Content-Length (bytes still counts up).
   * Emitted at most every ~250 ms, plus a final 100% on completion.
   */
  addListener?(
    eventName: 'downloadProgress',
    listenerFunc: (event: ApkDownloadProgressEvent) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

export interface ApkDownloadProgressEvent {
  /** Bytes downloaded so far. */
  bytes: number;
  /** Total bytes from Content-Length, or -1 when unknown. */
  total: number;
  /** 0-100, or -1 when the total is unknown. */
  percent: number;
}

const NativeAppUpdateInstaller =
  registerPlugin<AppUpdateInstallerPlugin>('AppUpdateInstaller');

/** Download the release APK (URL already validated by appUpdate.ts) to cache. */
export async function downloadApkFile(
  url: string,
  expectedBytes?: number | null,
  expectedSha256?: string | null
): Promise<{ fileName: string; bytes: number; sha256?: string }> {
  // S8-30: pass the release asset size so native can reject a
  // truncated download instead of installing it. R14-42: same for hash.
  return NativeAppUpdateInstaller.downloadApk({
    url,
    fileName: APK_FILE_NAME,
    ...(typeof expectedBytes === 'number' && expectedBytes > 0 ? { expectedBytes } : {}),
    ...(expectedSha256 ? { expectedSha256 } : {})
  });
}

/** R14-42: persisted ready-APK record. The downloaded file lives in the
 * cache dir across restarts, but the tag binding used to be in-memory
 * only, so a restart forgot it and redownloaded the same APK. */
export interface ReadyApkRecord {
  tag: string;
  versionCode: number;
  bytes: number;
  sha256: string | null;
}
export const READY_APK_STORAGE_KEY = 'dl_apk_ready_record';

// R20-sync12: in-memory ready record + eviction retry + honest return.
// A swallowed quota failure forgot the downloaded APK across restart
// and redownloaded it (mobile data). Memory covers the session; the
// eviction retry (dead Firestore keys, same as OTA storageSet) gives
// the persisted copy its best chance to survive restart.
// R20-syncfix: evict dead Firestore localStorage keys (quota hogs
// from the removed cloud-sync) and retry a small critical write —
// shared by the ready-APK record and the Wi-Fi-only setting, whose
// silent quota failure reverted them across restart.
function evictDeadFirestoreKeys(storage: Storage): void {
  for (let i = (storage.length ?? 0) - 1; i >= 0; i--) {
    const k = storage.key?.(i);
    if (k && /^(firestore_clients_|firestore_targets_|firestore_mutations_|firestore_online_state_|firestore_sequence_number_|firestore_zombie_)/.test(k)) {
      storage.removeItem(k);
    }
  }
}

let readyApkMemory: ReadyApkRecord | null = null;
// R20P2-3: once a write was attempted this session, memory is truth —
// a stale stored record (quota-blocked overwrite / failed remove)
// or a corrupt raw must not resurrect the old/cleared record.
let readyApkMemorySet = false;
export function writeReadyApkRecord(
  record: ReadyApkRecord | null,
  storage: (Pick<Storage, 'setItem' | 'removeItem'> & Partial<Pick<Storage, 'length' | 'key'>>) | null | undefined =
    typeof localStorage !== 'undefined' ? localStorage : null
): boolean {
  // R20-syncfix: never persist (or session-trust) a malformed record —
  // NaN/Infinity bytes or versionCode read back as a "ready" APK that
  // could never match the release, looping install/redownload.
  if (record && (!record.tag || !Number.isFinite(record.bytes) || record.bytes <= 0
    || !Number.isFinite(record.versionCode) || record.versionCode < 0)) {
    record = null;
  }
  if (record) {
    // Review23 round12: write accepted what read would normalize —
    // fractional bytes/versionCode, a padded tag, and a non-hex
    // sha256 lived in session memory and storage verbatim, so the
    // ready record never matched its release (redownload loop).
    const tag = typeof record.tag === 'string' ? record.tag.trim() : '';
    const bytes = Math.floor(record.bytes);
    if (!tag || bytes <= 0) {
      record = null;
    } else {
      record = {
        tag,
        versionCode: Math.floor(record.versionCode),
        bytes,
        sha256: typeof record.sha256 === 'string'
          && /^[a-f0-9]{64}$/i.test(record.sha256)
          ? record.sha256.toLowerCase() : null,
      };
    }
  }
  readyApkMemory = record;
  readyApkMemorySet = true;
  try {
    if (!storage) return false;
    if (record) storage.setItem(READY_APK_STORAGE_KEY, JSON.stringify(record));
    else storage.removeItem(READY_APK_STORAGE_KEY);
    return true;
  } catch {
    if (!record || !storage) return false;
    try {
      evictDeadFirestoreKeys(storage as Storage);
      storage.setItem(READY_APK_STORAGE_KEY, JSON.stringify(record));
      return true;
    } catch { return false; }
  }
}

export function readReadyApkRecord(
  storage: Pick<Storage, 'getItem'> | null | undefined =
    typeof localStorage !== 'undefined' ? localStorage : null
): ReadyApkRecord | null {
  // Round12: hand out a copy — a caller mutating the returned
  // record corrupted session truth for every later reader.
  if (readyApkMemorySet) return readyApkMemory ? { ...readyApkMemory } : null;
  try {
    const raw = storage?.getItem(READY_APK_STORAGE_KEY);
    if (!raw) return readyApkMemory ? { ...readyApkMemory } : null; // R20-sync12 session fallback
    const j = JSON.parse(raw);
    if (!j || typeof j.tag !== 'string' || !j.tag.trim()) return null;
    if (typeof j.bytes !== 'number' || !Number.isFinite(j.bytes) || Math.floor(j.bytes) < 1) return null;
    return {
      tag: j.tag.trim(),
      versionCode: typeof j.versionCode === 'number' && Number.isFinite(j.versionCode) && j.versionCode >= 0
        ? Math.floor(j.versionCode) : 0,
      bytes: Math.floor(j.bytes),
      sha256: typeof j.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(j.sha256) ? j.sha256.toLowerCase() : null
    };
  } catch {
    return null;
  }
}

/** A ready record only counts for the exact release it was downloaded
 * for, with matching size/hash when the release reports them. */
export function isReadyApkForRelease(
  record: ReadyApkRecord | null,
  release: { tag: string; sizeBytes?: number | null; sha256?: string | null }
): boolean {
  if (!record || record.tag !== release.tag) return false;
  if (!Number.isFinite(record.bytes) || record.bytes <= 0) return false;
  if (typeof release.sizeBytes === 'number' && Number.isFinite(release.sizeBytes)
    && release.sizeBytes > 0 && record.bytes !== release.sizeBytes) return false;
  if (release.sha256 && record.sha256 !== release.sha256.toLowerCase()) return false;
  return true;
}

/** R14-43: watch the connection DURING an APK download. Wi-Fi-only was
 * checked once before starting; dropping to mobile data mid-download
 * kept burning cellular. Calls onViolation once, returns unsubscribe. */
export const WIFI_ONLY_CHANGED_EVENT = 'gluck:wifi-only-changed';
export function watchWifiOnlyDuringDownload(
  wifiOnly: boolean,
  allowCellular: boolean,
  onViolation: () => void
): () => void {
  // Review21: the setting is read LIVE, not captured at download start.
  // Capturing it meant toggling Wi-Fi-only ON mid-download (APK or OTA)
  // never blocked the cellular download already running, and toggling
  // it OFF mid-download still cancelled on the next network change.
  // `wifiOnly` stays as the caller's starting value for signature
  // compatibility; the live setting (session memory first) decides.
  void wifiOnly;
  if (allowCellular || !Capacitor.isNativePlatform()) return () => {};
  let handle: { remove: () => Promise<void> } | null = null;
  let stopped = false;
  const violate = () => {
    if (stopped) return;
    stopped = true;
    onViolation();
  };
  const checkType = (type: UpdateConnectionType) => {
    if (!stopped && shouldWaitForWifi(readWifiOnlyUpdateSetting(), type)) violate();
  };
  const recheckNow = () => {
    void getNativeConnectionType().then(checkType).catch(() => {});
  };
  const onSettingChanged = () => recheckNow();
  if (typeof window !== 'undefined') {
    window.addEventListener(WIFI_ONLY_CHANGED_EVENT, onSettingChanged);
  }
  Network.addListener('networkStatusChange', (status) => {
    if (stopped) return;
    const type = !status.connected ? 'unknown'
      : status.connectionType === 'wifi' ? 'wifi'
      : status.connectionType === 'cellular' ? 'cellular' : 'other';
    checkType(type as UpdateConnectionType);
  }).then(async (h) => {
    handle = h;
    if (stopped) { void h.remove().catch(() => {}); return; }
    // R20-sync8: a Wi-Fi drop BEFORE registration (retry sleep / size
    // fetch / async addListener) fires no event — re-read current
    // status once registered, like onWifiConnected (P3-43).
    recheckNow();
  }).catch(() => {});
  return () => {
    stopped = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener(WIFI_ONLY_CHANGED_EVENT, onSettingChanged);
    }
    if (handle) void handle.remove().catch(() => {});
  };
}

/**
 * X-P2-10: cancel the in-progress APK download. Returns true only when a
 * download was actually aborted; false when nothing was running (or the
 * native call is unavailable, e.g. on web) — never throws, so the card
 * can call it from a plain click handler.
 */
export async function cancelApkDownload(): Promise<boolean> {
  try {
    const res = await NativeAppUpdateInstaller.cancelDownload();
    return res?.cancelled === true;
  } catch {
    return false;
  }
}

/**
 * X-P2-10: subscribe to the native downloadProgress events. Returns an
 * unsubscribe function; a no-op when the native listener is unavailable
 * (e.g. on web). Same listener-handle pattern as
 * subscribeNativeCalendarAuthProcessRestored (googleCredentialAuthPlugin).
 */
export function subscribeApkDownloadProgress(
  listener: (event: ApkDownloadProgressEvent) => void
): () => void {
  if (typeof NativeAppUpdateInstaller.addListener !== 'function') {
    return () => {};
  }
  let handlePromise: Promise<{ remove: () => Promise<void> }> | null = null;
  try {
    handlePromise = NativeAppUpdateInstaller.addListener('downloadProgress', listener);
  } catch {
    return () => {};
  }
  return () => {
    if (handlePromise) {
      handlePromise.then((h) => h.remove()).catch(() => {});
    }
  };
}

/**
 * X-P2-10 progress % (2026-12-01, Abdo: "البار بتاع التحميل مش بيظهر
 * ولا حمل كام من حجم الملف"): the total can come from TWO places — the
 * native event's Content-Length (`total`) and the release asset size
 * (`downloadSizeBytes`). The card used to keep only the asset size and
 * dropped `event.total` entirely, so when the asset-size lookup failed
 * the bar never appeared even though bytes were counting up. These pure
 * helpers resolve the total from either source and compute the %; they
 * never invent a number — unknown stays unknown (null) and the card
 * shows an indeterminate bar instead of a fake %.
 */
export function resolveDownloadTotal(
  eventTotal: number | null | undefined,
  assetSizeBytes: number | null | undefined
): number | null {
  if (typeof eventTotal === 'number' && Number.isFinite(eventTotal) && eventTotal > 0) {
    return eventTotal;
  }
  if (typeof assetSizeBytes === 'number' && Number.isFinite(assetSizeBytes) && assetSizeBytes > 0) {
    return assetSizeBytes;
  }
  return null;
}

/** Whole-number 0-100, or null when the total is unknown. Never > 100. */
export function computeDownloadPercent(
  bytes: number | null | undefined,
  totalBytes: number | null | undefined
): number | null {
  if (
    typeof bytes !== 'number' ||
    typeof totalBytes !== 'number' ||
    !Number.isFinite(bytes) ||
    !Number.isFinite(totalBytes) ||
    bytes < 0 ||
    totalBytes <= 0
  ) {
    return null;
  }
  return Math.min(100, Math.floor((bytes * 100) / totalBytes));
}

/**
 * X-P2-10: true when a download failure is the user cancelling (the
 * native plugin rejects the downloadApk call with code
 * DOWNLOAD_CANCELLED). The card uses this to show "cancelled, retry when
 * you like" instead of the generic download-failed error.
 */
export function isDownloadCancelledError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (code === 'DOWNLOAD_CANCELLED') return true;
  const message = (err as { message?: unknown }).message;
  return typeof message === 'string' && message.includes('DOWNLOAD_CANCELLED');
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
export const APK_ASSET_SIZE_TIMEOUT_MS = 10000;

export async function fetchApkAssetSize(
  tag: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = APK_ASSET_SIZE_TIMEOUT_MS
): Promise<number | null> {
  // FIX165-F (review08 P3-1): the size is optional (latest.sizeBytes
  // already exists), so a hung connection must never wedge the card
  // in "downloading" with a dead Cancel — abort after ~10s and
  // return null, like checkForAppUpdate's timeout.
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    if (typeof AbortController !== 'undefined') {
      controller = new AbortController();
      timer = setTimeout(() => controller!.abort(), timeoutMs);
    }
    // R20-syncfix: query the release BY TAG. The old list fetch read
    // only page 1 (100 releases); once the repo passed 100 releases
    // the target tag fell off the page, size came back null, and the
    // truncation/ready-record size binding silently turned off.
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(tag)) return null;
    const res = await fetchImpl(
      `${GITHUB_RELEASES_API_BASE_URL}/tags/${encodeURIComponent(tag)}`,
      {
        headers: { Accept: 'application/vnd.github+json' },
        ...(controller ? { signal: controller.signal } : {})
      }
    );
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const release = data as { tag_name?: unknown; assets?: unknown };
    if (release.tag_name !== tag || !Array.isArray(release.assets)) return null;
    const apk = release.assets.find(
      (a): a is { name?: unknown; size?: unknown } =>
        !!a && typeof a === 'object' && (a as { name?: unknown }).name === APK_ASSET_NAME
    );
    const size = apk?.size;
    return typeof size === 'number' && Number.isFinite(size) && size > 0 ? size : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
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
 * 'unknown'). P3-43 (2026-12-15): Wi-Fi-only must block anything that is
 * not positively Wi-Fi/ethernet — 'other'/'unknown' (VPN, tethering,
 * native plugin reporting unknown while connected) bypassed the gate
 * and burned mobile data. The escape hatch is the visible Wi-Fi-only
 * toggle / one-time override, not a silent bypass.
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
 * True when Wi-Fi-only is on AND the connection is not positively
 * Wi-Fi or ethernet (P3-43: cellular, other and unknown all wait).
 */
export function shouldWaitForWifi(wifiOnly: boolean, connectionType: UpdateConnectionType): boolean {
  return wifiOnly === true && connectionType !== 'wifi' && connectionType !== 'ethernet';
}

/**
 * Real connection type via Capacitor Network (2026-12-14): the Android
 * WebView does not expose navigator.connection.type, so the sync check
 * always read 'unknown' and Wi-Fi-only never blocked mobile data.
 * Native plugin reports wifi/cellular/none reliably. Falls back to the
 * web API off-native or if the plugin is missing (older APK).
 */
export async function getNativeConnectionType(): Promise<UpdateConnectionType> {
  try {
    if (Capacitor.isNativePlatform()) {
      const status = await Network.getStatus();
      if (!status.connected) return 'unknown';
      const t = String(status.connectionType || '').toLowerCase();
      if (t === 'wifi') return 'wifi';
      if (t === 'cellular') return 'cellular';
      if (t === 'none') return 'unknown';
      return 'other';
    }
  } catch { /* older APK without plugin: fall through */ }
  return getUpdateConnectionType();
}

/**
 * Run cb once when Wi-Fi connects (resume a Wi-Fi-waiting download).
 * Problem 14 (2026-12-14): every Wi-Fi-wait registered ANOTHER native
 * listener, so they accumulated and all fired together. Exactly one
 * listener is ever registered; a repeat call replaces the pending
 * callback (latest waiter wins) instead of stacking.
 */
let wifiWaitCallback: (() => void) | null = null;
let wifiWaitListenerRegistered = false;
export async function onWifiConnected(cb: () => void): Promise<void> {
  wifiWaitCallback = cb;
  if (wifiWaitListenerRegistered) return;
  wifiWaitListenerRegistered = true;
  try {
    const fire = () => {
      wifiWaitListenerRegistered = false;
      const pending = wifiWaitCallback;
      wifiWaitCallback = null;
      pending?.();
    };
    const handle = await Network.addListener('networkStatusChange', (status) => {
      if (status.connected && (status.connectionType === 'wifi' || String(status.connectionType) === 'ethernet')) {
        void handle.remove();
        fire();
      }
    });
    // P3-43 missed transition: Wi-Fi may have connected between the
    // caller's gate check and this listener registration — no further
    // networkStatusChange would ever fire, stranding the download in
    // wifi-wait forever. Re-read the current status once registered.
    try {
      const status = await Network.getStatus();
      if (status.connected && (status.connectionType === 'wifi' || String(status.connectionType) === 'ethernet')) {
        void handle.remove();
        fire();
      }
    } catch { /* status unreadable: the listener still covers transitions */ }
  } catch {
    wifiWaitListenerRegistered = false;
    /* plugin missing: next manual/boot check retries */
  }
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

// R20-sync7: session value wins over storage. With localStorage full
// the write silently failed, the card showed ON, and OTA re-reading
// storage saw the old 'false' and downloaded on cellular. The memory
// copy makes every reader (card + OTA) agree for the session; the
// boolean return lets the card warn it may not survive restart.
let wifiOnlyMemory: boolean | null = null;
export function readWifiOnlyUpdateSetting(
  storage: Pick<Storage, 'getItem'> | null | undefined = typeof localStorage !== 'undefined' ? localStorage : null
): boolean {
  if (wifiOnlyMemory !== null) return wifiOnlyMemory;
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
): boolean {
  wifiOnlyMemory = enabled;
  // Review21: a download already running must honour the new value.
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(WIFI_ONLY_CHANGED_EVENT, { detail: { enabled } }));
    }
  } catch { /* watch re-reads on network change anyway */ }
  try {
    if (!storage) return false;
    storage.setItem(UPDATE_WIFI_ONLY_STORAGE_KEY, enabled ? 'true' : 'false');
    return true;
  } catch {
    // R20-syncfix: localStorage-full silently reverted the toggle on
    // restart (ON in-session, old 'false' after relaunch = cellular
    // downloads). Evict dead Firestore keys and retry once, like the
    // ready-APK record; the boolean still reports honest failure.
    try {
      evictDeadFirestoreKeys(storage as Storage);
      storage.setItem(UPDATE_WIFI_ONLY_STORAGE_KEY, enabled ? 'true' : 'false');
      return true;
    } catch {
      return false;
    }
  }
}

/** R15-10: native installApk rejects FILE_MISSING / FILE_MISMATCH
 * when the cached APK was deleted (cache cleared) or changed. That
 * is not a transient failure: the ready record must be dropped so
 * the next tap downloads again instead of looping install->fail. */
export function isReadyApkFileGoneError(err: unknown): boolean {
  const code = String((err as any)?.code || '');
  if (code === 'FILE_MISSING' || code === 'FILE_MISMATCH') return true;
  const msg = String((err as Error)?.message || err || '').toLowerCase();
  return msg.includes('downloaded apk not found')
    || msg.includes('downloaded apk size changed')
    || msg.includes('downloaded apk hash changed')
    || msg.includes('could not verify the downloaded apk');
}

/** Open the Android install intent for the downloaded APK, verifying
 * it is still the exact file downloaded for this release (R14-42). */
export async function installDownloadedApk(
  expected?: { bytes?: number | null; sha256?: string | null }
): Promise<{
  started: boolean;
  needsUnknownSourcesPermission: boolean;
}> {
  return NativeAppUpdateInstaller.installApk({
    fileName: APK_FILE_NAME,
    ...(expected?.bytes && expected.bytes > 0 ? { expectedBytes: expected.bytes } : {}),
    ...(expected?.sha256 ? { expectedSha256: expected.sha256 } : {})
  });
}

/** Open the system "install unknown apps" screen for this app (API 26+). */
export async function openUnknownSourcesSettings(): Promise<{ opened: boolean }> {
  return NativeAppUpdateInstaller.openUnknownSourcesSettings();
}
