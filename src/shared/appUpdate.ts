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

// R41: release shapes (Arabic/fullwidth tag digits, draft:'true',
// padded asset name, Arabic size, epoch/{seconds} published_at) —
// raw reads missed the update or offered a draft.
const fold41 = (s: string): string => s.normalize('NFKC')
  .replace(/[\u200b-\u200f\ufeff]/g, '')
  .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
const num41 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = fold41(v.trim());
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
const bool41 = (v: unknown): boolean =>
  v === true || v === 1 || (typeof v === 'string' &&
    ['true','yes','on','y','1','١','نعم','أيوه','ايوه'].includes(fold41(v.trim()).toLowerCase()));
const stampIso41 = (v: unknown): string | null => {
  const norm = (n: number): number | null => !Number.isFinite(n) || n <= 0 ? null
    : n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
  let ms = norm(num41(v) ?? NaN);
  if (ms === null && typeof v === 'string' && v.trim() && v.length <= 64) {
    const t = Date.parse(fold41(v.trim()));
    ms = Number.isFinite(t) ? t : null;
  }
  if (ms === null && v && typeof v === 'object') {
    const sec = num41((v as any).seconds) ?? num41((v as any)._seconds);
    if (sec !== null && sec > 0) ms = norm(sec * 1000);
  }
  return ms !== null && ms > 0 ? new Date(ms).toISOString() : null;
};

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
  draft?: boolean;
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
  const m = /^apk-(\d+)$/.exec(fold41(String(tag || '')).trim().toLowerCase()); // R41
  if (!m) return null;
  const n = Number(m[1]);
  // Review23 round7: apk-9007199254740991 parsed "valid" and its
  // versionCode (base + n) left safe-integer range — every later
  // build compared equal to it. Android versionCode caps at
  // 2_100_000_000; a run number past that is not a real release.
  return Number.isSafeInteger(n) && n > 0 && VERSION_CODE_BASE + n <= 2_100_000_000 ? n : null;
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
    // Review23 round6: userinfo/query/fragment have no place in a
    // release-asset URL (userinfo disguises the real host in logs/UI).
    return (
      u.protocol === 'https:' &&
      u.hostname === 'github.com' &&
      // Round7: an explicit non-default port (github.com:8443) is not
      // GitHub's release download endpoint; URL normalizes :443 away.
      !u.port &&
      !u.username && !u.password && !u.search && !u.hash &&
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
    // Integrator: draft releases are never offered, but prerelease MUST
    // stay eligible — build-apk.yml publishes every apk-N release with
    // prerelease:true (only apk-latest is prerelease:false, and its tag
    // does not parse), so skipping prereleases finds no update ever.
    if (bool41((r as any).draft)) continue; // R41
    const runNumber = parseApkReleaseNumber(r.tag_name);
    if (runNumber === null) continue;
    const assets = Array.isArray(r.assets) ? r.assets : [];
    // Review23 round6: the asset URL must name THIS release's tag.
    // A apk-999 release whose asset URL pointed at apk-1's file was
    // offered as build 999 and installed the old APK (downgrade loop
    // when GitHub reported no digest to catch the mismatch).
    // Round13: pick the first asset row that is actually usable — a
    // junk duplicate row first used to hide the real asset.
    const apk = assets.find(
      (a) => a && fold41(String(a.name || '')).trim().toLowerCase() === APK_ASSET_NAME && typeof a.browser_download_url === 'string' // R41
        && validateApkDownloadUrl(a.browser_download_url)
        && a.browser_download_url.includes(`/releases/download/${fold41(r.tag_name).trim().toLowerCase()}/${APK_ASSET_NAME}`) // R41
    );
    if (!apk) continue;
    const versionCode = VERSION_CODE_BASE + runNumber;
    if (!best || versionCode > best.versionCode) {
      best = {
        runNumber,
        versionCode,
        tag: r.tag_name,
        downloadUrl: apk.browser_download_url,
        // Round7: an unparseable/unbounded published_at rode into the
        // update UI verbatim; only a real timestamp is displayable.
        publishedAt: stampIso41((r as any).published_at), // R41
        // Review23 round6: Infinity (JSON 1e999) / fractional sizes
        // poisoned progress + size binding; real assets are bytes.
        sizeBytes: (num41(apk.size) ?? 0) > 0 && (num41(apk.size) ?? 0) <= 512 * 1024 * 1024 // R41
          ? Math.floor(num41(apk.size) as number) : null,
        sha256: parseAssetSha256(apk.digest)
      };
    }
  }
  return best;
}

/** An update exists only when the newest release build is strictly newer. */
export function isUpdateAvailable(currentBuildNumber: number, latestVersionCode: number): boolean {
  // Round7: fractional/negative build numbers compared as real
  // builds (999.5 "newer" than 999 offered a phantom update).
  if (!Number.isSafeInteger(currentBuildNumber) || !Number.isSafeInteger(latestVersionCode)) return false;
  if (currentBuildNumber < 0 || latestVersionCode <= 0) return false;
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
  // Round13: a NaN/negative build number compared "not newer"
  // against everything and the check reported up-to-date; a NaN
  // timeout aborted every fetch instantly. Fail honestly, free.
  if (!Number.isSafeInteger(currentBuildNumber) || currentBuildNumber < 0) {
    return { status: 'error', message: 'bad-response' };
  }
  const safeTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0
    ? Math.min(timeoutMs, 120000) : 20000;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    if (typeof AbortController !== 'undefined') {
      controller = new AbortController();
      timer = setTimeout(() => controller!.abort(), safeTimeoutMs);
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
