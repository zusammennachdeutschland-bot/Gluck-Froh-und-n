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
/** Pure (R16-9): count a rollback only if this apply attempt has not
 * been counted yet. No attempt record (marker written by an older
 * build) counts once, then the caller records it as counted. */
export function shouldCountOtaRollback(
  attempt: OtaApplyAttempt | null,
  pendingVersion: string | null,
): boolean {
  if (!pendingVersion) return false;
  if (attempt && attempt.version === pendingVersion && attempt.counted) return false;
  return true;
}
function readOtaApplyAttempt(): OtaApplyAttempt | null {
  try {
    const raw = storageGet(APPLY_ATTEMPT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.version === 'string' && typeof parsed.id === 'string') {
      return { version: parsed.version, id: parsed.id, counted: parsed.counted === true };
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
  if (!pendingVersion || pendingVersion === runningVersion) {
    return { attempts: null, failedVersion: null, rolledBack: false };
  }
  // Review23 round7: a NaN/Infinity/fractional prev.count (the pure
  // decision's own input, not just the stored copy the caller
  // sanitizes) made count NaN — the cap check never fired and a
  // crashing bundle was re-offered forever.
  const prevCount = prev && prev.version === pendingVersion
    && Number.isSafeInteger(prev.count) && prev.count > 0 ? prev.count : 0;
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
  const pendingMarker = storageGet(PENDING_KEY);
  if (!pendingMarker || pendingMarker === running) {
    if (pendingMarker === running) {
      storageSet(ROLLBACK_ATTEMPTS_KEY, null);
      writeOtaApplyAttempt(null);
    }
    return;
  }
  if (manual) {
    // Explicit manual check = retry override for this version.
    if (storageGet(FAILED_KEY) === pendingMarker) storageSet(FAILED_KEY, null);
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
    id: attempt?.version === pendingMarker ? attempt.id : `legacy-${pendingMarker}`,
    counted: true,
  });
  let prevAttempts: { version: string; count: number } | null = null;
  try {
    const parsed = JSON.parse(storageGet(ROLLBACK_ATTEMPTS_KEY) || 'null');
    // Round2-D: corrupt count ('x' / Infinity via 1e999) made
    // count+1 a string/Infinity that never reached the cap check
    // cleanly — a crashing bundle could be re-offered forever.
    if (parsed && typeof parsed.version === 'string'
      && typeof parsed.count === 'number' && Number.isFinite(parsed.count) && parsed.count >= 0) {
      prevAttempts = { version: parsed.version, count: Math.floor(parsed.count) };
    }
  } catch {}
  const rollback = nextOtaRollbackState(prevAttempts, pendingMarker, running);
  if (rollback.attempts) storageSet(ROLLBACK_ATTEMPTS_KEY, JSON.stringify(rollback.attempts));
  if (rollback.failedVersion) {
    storageSet(FAILED_KEY, rollback.failedVersion);
    const parkedFailed = getPendingOta();
    if (parkedFailed?.version === rollback.failedVersion) {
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
  if (manual || !lastCheckAt || !Number.isFinite(lastCheckAt)) return false;
  // R14-41: a future last-check stamp (device clock was ahead, then
  // corrected) throttled auto-checks for the whole skew. Future = expired.
  if (lastCheckAt > now) return false;
  return now - lastCheckAt < OTA_AUTO_CHECK_MIN_INTERVAL_MS;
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
  return typeof v !== 'string' || !v || v === version;
}
export function clampOtaPercent(v: unknown): number | null {
  // Round7: Number(null)/Number('')/Number([]) are 0 and Number([50])
  // is 50 — a progress event with no percent painted 0%/50% instead
  // of "unknown". Only a real number or numeric string counts.
  const n = typeof v === 'number' ? v
    : typeof v === 'string' && v.trim() ? Number(v) : NaN;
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
  // Round7: NaN fell through every comparison to 'finishing'.
  if (percent === null || !Number.isFinite(percent) || percent < 70) return 'downloading';
  if (percent < 75) return 'downloading-tail';
  if (percent <= 90) return 'unpacking';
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
    && manifest.version.length <= 128
    && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(manifest.version)
    && manifest.version !== 'bundled'
    && typeof manifest.checksum === 'string'
    && /^[a-f0-9]{64}$/i.test(manifest.checksum);
}

/** Manifest size is display/progress only, but Infinity/NaN from a
 * crafted manifest (JSON 1e999) poisoned otaState bytes. Finite
 * positive or null. */
export function otaManifestSizeBytes(size: unknown): number | null {
  const n = typeof size === 'number' ? size : Number(size);
  // Review23 round6: a finite-but-absurd size (1e308) passed and
  // poisoned progress bytes; the bundle is ~5 MB, cap far above it.
  return Number.isFinite(n) && n > 0 && n <= 512 * 1024 * 1024 ? Math.floor(n) : null;
}
export function shouldPrunePendingOtaForManifest(
  manifest: Partial<OtaManifest> | null | undefined,
  manifestIsDowngrade: boolean
): boolean {
  return !manifestIsDowngrade && isOtaManifestShapeValid(manifest);
}

export function shouldApplyOta(
  manifest: Partial<OtaManifest> | null | undefined,
  runningVersion: string,
  failedVersion: string | null,
): manifest is OtaManifest {
  if (!isOtaManifestShapeValid(manifest)) return false;
  if (manifest.version === runningVersion) return false;
  if (failedVersion && manifest.version === failedVersion) return false;
  return true;
}


export type OtaManifestSource = 'github' | 'vercel';

/** Parse a manifest builtAt to epoch ms; null when absent/unparseable.
 * Round8: bare Date.parse accepted "Jan 5 2026" / "2026/01/05" and
 * rolled 2026-02-31 over to Mar 3 — a mangled builtAt could outrank
 * the running build and pass the downgrade guard. Only the real
 * ISO-8601 shape the publisher emits (toISOString) counts. */
export function parseOtaBuiltAt(value: unknown): number | null {
  if (typeof value !== 'string' || !value) return null;
  const trimmed = value.trim();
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
  if (!manifest?.version) return false;
  const builtAtMs = parseOtaBuiltAt(manifest.builtAt);
  if (builtAtMs === null) return source === 'vercel';
  // Round8: a Vercel manifest stamped far in the future outranked
  // every floor and passed as fresh — a lagging/poisoned fallback
  // naming an OLD version was offered as an update (silent
  // downgrade). Future builtAt from the fallback proves nothing.
  // GitHub stays authoritative (its publish clock is the source).
  if (source === 'vercel' && builtAtMs > Date.now() + OTA_BUILT_AT_MAX_FUTURE_MS) return true;
  if (knownNewestBuiltAtMs !== null && builtAtMs < knownNewestBuiltAtMs) return true;
  // P2-26: an APK newer than the manifest (md-only push skipped OTA
  // publish, or publish failed) — the manifest is an older commit than
  // the running bundle, but no manifest for the running version was
  // ever seen, so knownNewest never learned it. The running bundle's
  // own baked build time is the floor: a manifest built before it is
  // a downgrade. (A newer manifest is always built after the running
  // bundle was built.)
  if (runningBuiltAtMs !== null && builtAtMs < runningBuiltAtMs) return true;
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
  const msg = String((err as Error)?.message || err || '').toLowerCase();
  return msg.includes('checksum');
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
  if (ms === null || !Number.isFinite(ms) || ms <= 0) return null;
  if (ms > now + OTA_BUILT_AT_MAX_FUTURE_MS) return null;
  return ms;
}

function readKnownNewestBuiltAt(): number | null {
  return sanitizeKnownNewestBuiltAt(Number(storageGet(NEWEST_BUILT_AT_KEY)) || null, Date.now());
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
  if (!isOtaManifestShapeValid(manifest) || manifest?.version !== runningVersion) return false;
  if (isOtaDowngrade(manifest, source, knownNewestBuiltAtMs, runningBuiltAtMs)) return false;
  const builtAtMs = parseOtaBuiltAt(manifest?.builtAt);
  if (manifest?.builtAt && builtAtMs === null) return false;
  if (builtAtMs !== null && builtAtMs > nowMs + OTA_BUILT_AT_MAX_FUTURE_MS) return false;
  if (source === 'github') return true;
  const floors = [knownNewestBuiltAtMs, runningBuiltAtMs].filter((v): v is number => v !== null);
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
  const prefix = 'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/ota-latest/';
  const rest = url.startsWith(prefix) ? url.slice(prefix.length) : '';
  // Round7: '.zip' alone and control characters in the asset name
  // passed; a real bundle asset is a plain bounded file name.
  return rest.length > 4 && rest.length <= 128
    && /^[A-Za-z0-9][A-Za-z0-9._-]*\.zip$/.test(rest) && !rest.includes('..');
}
export function resolveOtaBundleUrl(manifest: Partial<OtaManifest> | null | undefined): string {
  const url = manifest?.url;
  return isValidOtaBundleUrl(url) ? url : OTA_GITHUB_BUNDLE_URL;
}
function manifestResult(manifest: Partial<OtaManifest> | null | undefined) {
  // Team23: a malformed manifest is NO hit at all — it used to shadow
  // a valid fallback source and end the check as manifest-error.
  if (!isOtaManifestShapeValid(manifest)) return null;
  const normalized = { ...manifest, checksum: manifest.checksum.toLowerCase() };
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
  const stamp = Number.isFinite(now) && now > 0 ? Math.floor(now) : Date.now();
  const hashAt = url.indexOf('#');
  const base = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const frag = hashAt >= 0 ? url.slice(hashAt) : '';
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
  const valid = hits.filter((h): h is OtaManifestHit => isOtaManifestShapeValid(h?.manifest));
  if (!valid.length) return null;
  const githubDifferent = valid.find((h) => h.source === 'github' && h.manifest.version !== runningVersion);
  if (githubDifferent) return githubDifferent;
  // Team23: a future builtAt is poison, not freshness — it must not
  // raise the running floor nor let a different-version hit win.
  const saneBuiltAt = (h: OtaManifestHit): number | null => {
    const ms = parseOtaBuiltAt(h.manifest.builtAt);
    return ms !== null && ms <= nowMs + OTA_BUILT_AT_MAX_FUTURE_MS ? ms : null;
  };
  const runningBuiltAts = valid
    .filter((h) => h.manifest.version === runningVersion)
    .map(saneBuiltAt)
    .filter((ms): ms is number => ms !== null);
  const runningFloor = runningBuiltAts.length ? Math.max(...runningBuiltAts) : null;
  const fresherDifferent = valid
    .filter((h) => h.manifest.version !== runningVersion)
    .filter((h) => {
      const builtAt = saneBuiltAt(h);
      return builtAt !== null && (runningFloor === null || builtAt > runningFloor);
    })
    .sort((a, b) => (saneBuiltAt(b) ?? 0) - (saneBuiltAt(a) ?? 0))[0];
  if (fresherDifferent) return fresherDifferent;
  return valid.find((h) => h.source === 'github') ?? valid[0];
}

/** Per-source manifest fetch cap. Without it a hung connection blocked
 * the in-flight check (and everything queued behind it, incl. apply's
 * freshness fetch) forever. */
export const OTA_MANIFEST_TIMEOUT_MS = 10000;

export function withOtaTimeout<T>(promise: Promise<T>, ms: number, message = 'ota manifest fetch timeout'): Promise<T> {
  // Round7: NaN/Infinity/negative ms made setTimeout fire ~immediately
  // (or overflow to 1ms) — every fetch "timed out" instantly.
  const safeMs = Number.isFinite(ms) && ms > 0 ? Math.min(ms, 10 * 60 * 1000) : OTA_MANIFEST_TIMEOUT_MS;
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
  return String((err as Error)?.message || err || '').includes(OTA_WIFI_LOST_MESSAGE);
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
      (b: any) => b?.version === version && b?.id && b?.status === 'downloading'
    );
    if (downloading?.id) {
      await CapacitorUpdater.delete({ id: downloading.id });
    }
  } catch { /* best-effort: wifi-wait + reconcile still protect data */ }
}

export function isOtaDownloadTimeoutError(err: unknown): boolean {
  return String((err as Error)?.message || err || '').includes('ota download timeout');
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
        const normalized = { ...manifest, checksum: manifest.checksum.toLowerCase() };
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
    if (res.ok) { const manifest = (await res.json()) as Partial<OtaManifest>; if (isOtaManifestShapeValid(manifest)) hits.push({ manifest: { ...manifest, checksum: manifest.checksum.toLowerCase() }, bundleUrl: OTA_BUNDLE_URL, sizeBytes: otaManifestSizeBytes(manifest.size), source: 'vercel' as OtaManifestSource }); }
  } catch { /* offline */ }
  return chooseOtaManifestHit(hits, running);
}

function storageGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // localStorage full (2026-12-15 quota crash): the ready record
    // silently never persisted, so Apply fell through to a fresh
    // check and redownloaded the same bundle. On native, evict dead
    // legacy Firestore multi-tab keys and retry once.
    if (value === null || !Capacitor.isNativePlatform()) return;
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && /^(firestore_clients_|firestore_targets_|firestore_mutations_|firestore_online_state_|firestore_sequence_number_|firestore_zombie_)/.test(k)) localStorage.removeItem(k);
      }
      localStorage.setItem(key, value);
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
    discardedMemory = Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : [];
  } catch { discardedMemory = []; }
  return discardedMemory;
}
function rememberDiscardedVersion(version: string): void {
  const next = [version, ...readDiscardedVersions().filter((v) => v !== version)].slice(0, 5);
  discardedMemory = next;
  storageSet(DISCARDED_KEY, JSON.stringify(next));
}
function clearDiscardedVersion(version: string): void {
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
    pendingMemory = { id: j.id, version: j.version, sizeBytes: Number.isFinite(Number(j.sizeBytes)) && Number(j.sizeBytes) > 0 ? Math.floor(Number(j.sizeBytes)) : null, builtAt: typeof j.builtAt === 'string' ? j.builtAt : null, verified: j.verified === true || (j.verified === undefined && typeof j.builtAt === 'string' && !!j.builtAt) };
    return pendingMemory;
  } catch { return null; }
}
export function getPendingOta(): PendingOta | null {
  const pending = readPendingOtaRaw();
  if (!pending) return null;
  if (pending.version === currentOtaVersion()) {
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
  if (!pendingVersion) return false;
  if (pendingVersion === runningVersion) return true;
  if (!manifestVersion) return false;
  if (pendingVersion === manifestVersion) return false;
  if (manifestSource === 'vercel') return false;
  return true;
}

/** True/false when the plugin answered; null when unknown (never discard on unknown). */
async function bundleExistsOnDevice(id: string, version?: string): Promise<boolean | null> {
  try {
    const { bundles } = await CapacitorUpdater.list();
    const usable = (b: any) => b?.status !== 'deleted' && b?.status !== 'deleting' && b?.status !== 'error' && b?.status !== 'downloading';
    const hit = (bundles || []).find((b: any) => b?.id === id);
    if (hit) return usable(hit);
    // Id mismatch must never condemn a ready bundle: the same version
    // on device under another id IS the downloaded update (video
    // 2026-12-15: ready -> apply/check discarded it -> redownloaded
    // the same 44c97fe6 from 0%). Re-park the device id.
    if (version) {
      const byVersion = (bundles || []).find((b: any) => b?.version === version && b?.id && b.id !== 'builtin' && usable(b));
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
  if (!manifest?.version || manifest.version === pending.version) return false;
  if (source === 'github') return true;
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
  const usable = (bundles || []).filter((b) => {
    const id = typeof b?.id === 'string' ? b.id : '';
    const version = typeof b?.version === 'string' ? b.version : '';
    const status = typeof b?.status === 'string' ? b.status : '';
    if (!id || id === 'builtin' || !version || version === runningVersion) return false;
    if (expectedVersion && version !== expectedVersion) return false;
    // R19-20: excluded wins even when expected — the 100% timers
    // reconcile with expectedVersion seconds after completion, and
    // a discard landing in between was undone by the timer parking
    // the bundle again (and clearing its exclusion). A manifest
    // naming the version again clears the exclusion BEFORE the
    // download/reuse paths, so legitimate re-offers still park.
    if (excludedVersions?.includes(version)) return false;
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
  usable.sort((a, b) => (Date.parse(String(b.downloaded || '')) || 0) - (Date.parse(String(a.downloaded || '')) || 0));
  return { id: String(usable[0].id), version: String(usable[0].version) };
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
    const lastCheckAt = Number(storageGet(LAST_CHECK_KEY)) || null;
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
      const hit = (bundles || []).find((b: any) => b?.version === manifest.version && b?.id && b.id !== 'builtin' && b?.status !== 'deleted' && b?.status !== 'deleting' && b?.status !== 'error' && b?.status !== 'downloading');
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
        if (f?.version === manifest.version && Number(f.at) <= Date.now() && Date.now() - Number(f.at) < 30*60*1000) { setOtaState({ phase: 'error', version: manifest.version, percent: null }); recordStatus('فشل تنزيل التحديث قبل كده — دوس فحص للمحاولة تاني'); return 'download-cooldown'; }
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
                if (isOtaManifestShapeValid(vm) && vm.version === manifest.version) { url = OTA_BUNDLE_URL; checksum = vm.checksum.toLowerCase(); }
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
