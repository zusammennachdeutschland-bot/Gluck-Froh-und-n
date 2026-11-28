/**
 * In-app update check for the Android app (Gluck-Froh-und-n).
 *
 * The app is sideloaded from the repo's own GitHub releases — it is NOT on
 * Google Play, so Play's in-app-update API does not apply. CI
 * (.github/workflows/build-apk.yml) publishes one release per build tagged
 * `apk-<run_number>` (asset `app-release.apk`) and also moves the
 * `apk-latest` tag to the same build. Android versionCode is
 * `300 + run_number` (android/app/build.gradle), so the newest build is the
 * highest `apk-<number>` tag — never the `apk-latest` tag itself.
 *
 * Pure logic only — no Capacitor imports, so it is unit-testable under tsx.
 * The native side (download + install intent) lives in the
 * AppUpdateInstaller Capacitor plugin (android/.../AppUpdateInstallerPlugin.java).
 */

export const GITHUB_OWNER = 'zusammennachdeutschland-bot';
export const GITHUB_REPO = 'Gluck-Froh-und-n';
export const GITHUB_RELEASES_API_URL =
  `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases?per_page=10`;
export const APK_ASSET_NAME = 'app-release.apk';
/** Android versionCode = VERSION_CODE_BASE + GitHub run number. */
export const VERSION_CODE_BASE = 300;

export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
}

export interface GitHubRelease {
  tag_name: string;
  prerelease?: boolean;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

export interface ApkReleaseInfo {
  runNumber: number;
  versionCode: number;
  tag: string;
  downloadUrl: string;
  publishedAt: string | null;
}

/**
 * `apk-447` -> 447. Anything else (`apk-latest`, `v1.0`, `apk-abc`) -> null.
 * The number is parsed from the TAG only — never from the release name
 * ("Android APK Latest (Build #447)"), so a renamed release cannot fool it.
 */
export function parseApkReleaseNumber(tag: string): number | null {
  const m = /^apk-(\d+)$/.exec((tag || '').trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/**
 * The APK may only ever come from this repo's own release downloads on
 * github.com — never another host, never http, never another file name.
 * (GitHub redirects the download to its own CDN; the initial URL we fetch
 * is always the github.com one, which is what is validated here.)
 */
export function validateApkDownloadUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === 'https:' &&
      u.hostname === 'github.com' &&
      u.pathname.startsWith(`/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/`) &&
      u.pathname.endsWith(`/${APK_ASSET_NAME}`)
    );
  } catch {
    return false;
  }
}

/**
 * Pick the newest APK release from a GitHub Releases API response:
 * highest `apk-<number>` tag that carries an `app-release.apk` asset with a
 * valid download URL. Releases without the asset (or with a bad URL) are
 * ignored. Returns null when there is no usable APK release.
 */
export function findLatestApkRelease(releases: unknown): ApkReleaseInfo | null {
  if (!Array.isArray(releases)) return null;
  let best: ApkReleaseInfo | null = null;
  for (const r of releases as GitHubRelease[]) {
    if (!r || typeof r.tag_name !== 'string') continue;
    const runNumber = parseApkReleaseNumber(r.tag_name);
    if (runNumber === null) continue;
    const assets = Array.isArray(r.assets) ? r.assets : [];
    const apk = assets.find(
      (a) => a && a.name === APK_ASSET_NAME && typeof a.browser_download_url === 'string'
    );
    if (!apk) continue;
    if (!validateApkDownloadUrl(apk.browser_download_url)) continue;
    const versionCode = VERSION_CODE_BASE + runNumber;
    if (!best || versionCode > best.versionCode) {
      best = {
        runNumber,
        versionCode,
        tag: r.tag_name,
        downloadUrl: apk.browser_download_url,
        publishedAt: typeof r.published_at === 'string' ? r.published_at : null
      };
    }
  }
  return best;
}

/** An update exists only when the newest release build is strictly newer. */
export function isUpdateAvailable(currentBuildNumber: number, latestVersionCode: number): boolean {
  if (!Number.isFinite(currentBuildNumber) || !Number.isFinite(latestVersionCode)) return false;
  return latestVersionCode > currentBuildNumber;
}

export type UpdateCheckResult =
  | { status: 'update-available'; latest: ApkReleaseInfo }
  | { status: 'up-to-date'; latest: ApkReleaseInfo | null }
  | { status: 'error'; message: 'network' | 'bad-response' };

type FetchLike = (
  input: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal }
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/**
 * Query the public GitHub Releases API (no auth — the repo is public) and
 * decide whether a newer build exists. User-initiated only: callers must
 * invoke this from the update button, never in the background. Any network
 * failure, HTTP error or malformed body becomes a plain `error` result —
 * never a throw — so the UI can show a short Arabic message instead.
 */
export async function checkForAppUpdate(
  currentBuildNumber: number,
  fetchImpl: FetchLike = fetch,
  timeoutMs = 20000
): Promise<UpdateCheckResult> {
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    if (typeof AbortController !== 'undefined') {
      controller = new AbortController();
      timer = setTimeout(() => controller!.abort(), timeoutMs);
    }
    const res = await fetchImpl(GITHUB_RELEASES_API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      ...(controller ? { signal: controller.signal } : {})
    });
    if (!res.ok) return { status: 'error', message: 'network' };
    const data = await res.json();
    if (!Array.isArray(data)) return { status: 'error', message: 'bad-response' };
    const latest = findLatestApkRelease(data);
    if (!latest) return { status: 'up-to-date', latest: null };
    return isUpdateAvailable(currentBuildNumber, latest.versionCode)
      ? { status: 'update-available', latest }
      : { status: 'up-to-date', latest };
  } catch {
    return { status: 'error', message: 'network' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
