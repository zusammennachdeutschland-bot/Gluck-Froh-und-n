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
/**
 * Releases list endpoint (no query string). The update check pages through
 * it below; `fetchApkAssetSize` (appUpdateInstallerPlugin.ts) fetches the
 * first page only, via GITHUB_RELEASES_API_URL.
 */
export const GITHUB_RELEASES_API_BASE_URL =
  `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
/** GitHub's per-page maximum — the old `per_page=10` could not see any
 * build older than the latest 10 releases (OLD-C6, 2026-12-01). */
export const RELEASES_PAGE_SIZE = 100;
/** First page of the releases list, at the maximum page size. */
export const GITHUB_RELEASES_API_URL =
  `${GITHUB_RELEASES_API_BASE_URL}?per_page=${RELEASES_PAGE_SIZE}`;
/**
 * Paging cap for the update check: 10 pages x 100 releases = 1,000
 * releases, far beyond one build per CI run. The loop stops as soon
 * as a build NEWER than the running one is found, on a short page
 * (GitHub pagination: fewer than per_page = last page), or on an
 * empty page. R20-fix3 (broad-sync #8): it no longer stops at the
 * first page holding any usable release — a re-created old release
 * lands on page 1 and used to shadow a higher build on page 2,
 * reporting up-to-date while a newer APK existed.
 */
export const MAX_RELEASE_PAGES = 10;
export const APK_ASSET_NAME = 'app-release.apk';
/** Android versionCode = VERSION_CODE_BASE + GitHub run number. */
export const VERSION_CODE_BASE = 300;

export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size?: number;
  /** GitHub asset digest, e.g. "sha256:<hex>" (newer API responses). */
  digest?: string;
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
  /** R14-42: asset size + sha256 (when GitHub reports them) so the
   * downloaded file can be bound to this exact release. */
  sizeBytes?: number | null;
  sha256?: string | null;
}

/** "sha256:<hex>" -> "<hex>", anything else -> null. */
export function parseAssetSha256(digest: unknown): string | null {
  if (typeof digest !== 'string') return null;
  const m = /^sha256:([a-f0-9]{64})$/i.exec(digest.trim());
  return m ? m[1].toLowerCase() : null;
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
        publishedAt: typeof r.published_at === 'string' ? r.published_at : null,
        sizeBytes: typeof apk.size === 'number' && apk.size > 0 ? apk.size : null,
        sha256: parseAssetSha256(apk.digest)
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
  // Cross-fix P3-8: the page cap was exhausted on full pages with no
  // newer build found — that is NOT proof of up-to-date (a newer
  // build could sit past the cap), so it is distinguishable and
  // callers must not claim "latest version" or consume the throttle.
  | { status: 'check-incomplete'; latest: ApkReleaseInfo | null }
  | { status: 'error'; message: 'network' | 'bad-response' | 'rate-limit' };

type FetchLike = (
  input: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal }
) => Promise<{ ok: boolean; status: number; headers?: { get(name: string): string | null }; json(): Promise<unknown> }>;

/**
 * Query the public GitHub Releases API (no auth — the repo is public) and
 * decide whether a newer build exists. User-initiated only: callers must
 * invoke this from the update button, never in the background. Any network
 * failure, HTTP error or malformed body becomes a plain `error` result —
 * never a throw — so the UI can show a short Arabic message instead.
 *
 * Pages through the releases list (100 per page, newest first) instead of
 * reading only the first 10 (OLD-C6): CI publishes one release per build,
 * so the newest usable APK build can sit well past page 1 once the repo
 * has more than 10 releases. Keeps the best build across pages until an
 * update is found or the list ends (short/empty page) — a re-published
 * old release on page 1 must not shadow a newer build behind it
 * (broad-sync #8). Normal case stays one request: page 1 is short or
 * already holds a newer build. The single timeout covers the walk.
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
    const init = {
      headers: { Accept: 'application/vnd.github+json' },
      ...(controller ? { signal: controller.signal } : {})
    };
    let best: ApkReleaseInfo | null = null;
    let reachedListEnd = false;
    for (let page = 1; page <= MAX_RELEASE_PAGES; page++) {
      const res = await fetchImpl(
        `${GITHUB_RELEASES_API_BASE_URL}?per_page=${RELEASES_PAGE_SIZE}&page=${page}`,
        init
      );
      if (!res.ok) {
        // GitHub unauthenticated API: 60 req/hour/IP. A 403/429 with
        // remaining=0 is NOT "no internet" — say so honestly.
        const remaining = res.headers?.get?.('x-ratelimit-remaining');
        if ((res.status === 403 || res.status === 429) && (remaining === '0' || remaining == null))
          return { status: 'error', message: 'rate-limit' };
        return { status: 'error', message: 'network' };
      }
      const data = await res.json();
      if (!Array.isArray(data)) return { status: 'error', message: 'bad-response' };
      if (data.length === 0) { reachedListEnd = true; break; }
      const latest = findLatestApkRelease(data);
      if (latest && (!best || latest.versionCode > best.versionCode)) best = latest;
      // An update exists — report it now; a possibly even newer
      // build on a later page is found by the next check after
      // installing, and walking on would burn rate-limit budget.
      if (best && isUpdateAvailable(currentBuildNumber, best.versionCode)) {
        return { status: 'update-available', latest: best };
      }
      // R20-fix3 (broad-sync #8): best <= running build is NOT proof
      // of up-to-date while full pages remain — a higher build can
      // sit behind re-created old releases. A short page IS the
      // last page (GitHub pagination contract), so stop there;
      // that keeps the normal up-to-date check at one request.
      if (data.length < RELEASES_PAGE_SIZE) { reachedListEnd = true; break; }
    }
    // Cross-fix P3-8: cap exhausted on full pages = unproven.
    if (!reachedListEnd) return { status: 'check-incomplete', latest: best };
    return { status: 'up-to-date', latest: best };
  } catch {
    return { status: 'error', message: 'network' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
