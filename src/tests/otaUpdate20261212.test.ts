import assert from 'node:assert';
// @ts-ignore - pure helper only; plugin import is side-effect free under tsx
import { shouldApplyOta, clampOtaPercent, otaProgressStage, OTA_GITHUB_API_URL, OTA_GITHUB_BUNDLE_URL, OTA_GITHUB_MANIFEST_URL, shouldThrottleOtaCheck, otaManifestCacheBustUrl, chooseOtaManifestHit } from '../shared/otaUpdate';

const sum = 'a'.repeat(64);
assert.equal(shouldApplyOta({ version: 'abc', url: '/ota/bundle.zip', checksum: sum }, 'bundled', null), true);
assert.equal(shouldApplyOta({ version: 'abc', url: '/ota/bundle.zip', checksum: sum }, 'abc', null), false, 'same version skipped');
assert.equal(shouldApplyOta({ version: 'abc', url: '/ota/bundle.zip', checksum: sum }, 'bundled', 'abc'), false, 'failed version not retried');
assert.equal(shouldApplyOta({ version: 'abc', url: '/ota/bundle.zip', checksum: 'nope' }, 'bundled', null), false, 'bad checksum rejected');
assert.equal(shouldApplyOta(null, 'bundled', null), false);
assert.equal(shouldApplyOta({}, 'bundled', null), false);
// Regression 2026-12-12: OTA diagnostic hooks were AFTER
// `if (!isNative) return null` in AppUpdateCard — hook count changed
// when isNative flipped, crashing Settings -> About on device.
import { readFileSync } from 'node:fs';
const card = readFileSync(new URL('../components/AppUpdateCard.tsx', import.meta.url), 'utf8');
const earlyReturn = card.indexOf('if (isNative === null) return null;');
assert.ok(earlyReturn > 0, 'early return present');
const after = card.slice(earlyReturn);
assert.ok(!/\buse(State|Effect|Memo|Ref|Callback)\s*\(/.test(after), 'no hooks after early return in AppUpdateCard');
const otaSrc = readFileSync(new URL('../shared/otaUpdate.ts', import.meta.url), 'utf8');
assert.ok(OTA_GITHUB_API_URL.includes('api.github.com') && OTA_GITHUB_API_URL.endsWith('/releases/tags/ota-latest'), 'OTA API fallback kept');
// 2026-12-12: api.github.com 60/hr cap blocked the check and the stale
// Vercel fallback said "up to date" — manifest asset direct URL first.
assert.ok(OTA_GITHUB_MANIFEST_URL.endsWith('/releases/download/ota-latest/manifest.json'), 'OTA manifest asset direct URL');
assert.ok(otaSrc.indexOf('OTA_GITHUB_MANIFEST_URL') < otaSrc.indexOf('fetch(OTA_GITHUB_API_URL'), 'manifest asset tried before rate-limited API');
assert.ok(otaSrc.includes('CapacitorHttp.get'), 'native HTTP bypasses release-assets CORS');
assert.equal(shouldThrottleOtaCheck(false, 1000, 1000 + 60_000), true, 'auto check throttled <5min');
assert.equal(shouldThrottleOtaCheck(false, 1000, 1000 + 6 * 60_000), false, 'auto check allowed after 5min');
assert.equal(shouldThrottleOtaCheck(true, 1000, 1000), false, 'manual check never throttled');
assert.ok(OTA_GITHUB_BUNDLE_URL.endsWith('/releases/download/ota-latest/bundle.zip'), 'OTA bundle from GitHub release');
// Approval gate (Abdo 2026-12-12): download parks the bundle and
// prompts; applying happens only inside applyPendingOta.
// 2026-12-13: next()+reload() rolled back silently ("downloads then
// nothing happens") — apply uses set(), keeps the bundle for retry,
// and a rolled-back attempt no longer poisons the version.
const applyFn = otaSrc.slice(otaSrc.indexOf('export async function applyPendingOta'));
const applyBody = applyFn.slice(0, applyFn.indexOf('\n}\n'));
assert.ok(applyBody.includes('CapacitorUpdater.set('), 'apply does set() immediate swap');
assert.ok(!applyBody.includes('storageSet(READY_KEY, null);\n    recordStatus(`فشل'), 'failed apply keeps bundle parked for retry');
const initFn = otaSrc.slice(otaSrc.indexOf('export async function initOtaUpdates'));
assert.ok(!initFn.includes('CapacitorUpdater.set(') && !initFn.includes('CapacitorUpdater.next') && !initFn.includes('CapacitorUpdater.reload'), 'init never applies without approval');
assert.ok(!initFn.includes("return 'failed-previous'"), 'rolled-back apply does not poison the version');
assert.ok(initFn.includes("'awaiting-approval'"), 'init parks update awaiting approval');
assert.equal(clampOtaPercent(42.6), 43);
assert.equal(clampOtaPercent(150), 100);
assert.equal(clampOtaPercent(-1), null);
assert.equal(clampOtaPercent('x'), null);
assert.ok(otaSrc.includes("addListener('download'"), 'OTA download progress listener wired');
assert.ok(card.includes('role="switch"') && card.includes('writeWifiOnlyUpdateSetting'), 'Wi-Fi-only toggle in update section');
assert.ok(card.includes('otaDl.percent'), 'OTA progress bar in update card');
// One online line in About, apply only there; dashboard banner is
// notification-only and never applies (Abdo 2026-12-12).
assert.ok(!card.includes('Online-Update bereit — wartet'), 'no duplicate lower online line in About');
assert.ok(card.includes('const otaLine ='), 'single online info line in About');
const banner = readFileSync(new URL('../components/OtaApprovalBanner.tsx', import.meta.url), 'utf8');
assert.ok(!banner.includes('applyPendingOta'), 'dashboard banner never applies the update');
assert.ok(banner.includes('requestOpenUpdater'), 'dashboard banner only opens About');
const appSrc = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
assert.ok(appSrc.includes("{activeTab === 'home' && <React.Suspense fallback={null}><OtaApprovalBanner /></React.Suspense>}"), 'OTA notification on dashboard only');
// APK-needed fixes 2026-12-13: 30s ready timeout synced into the
// Android asset config, readiness confirmed by the first import in
// main.tsx, apply button reads the persisted ready bundle, and a
// failed apply shows a clear message instead of silence.
const androidCfg = readFileSync(new URL('../../android/app/src/main/assets/capacitor.config.json', import.meta.url), 'utf8');
assert.ok(androidCfg.includes('"appReadyTimeout": 30000'), 'android config appReadyTimeout 30000');
const mainSrc = readFileSync(new URL('../main.tsx', import.meta.url), 'utf8');
assert.ok(mainSrc.startsWith("import './shared/otaReady';"), 'otaReady is first import in main.tsx');
const readySrc = readFileSync(new URL('../shared/otaReady.ts', import.meta.url), 'utf8');
assert.ok(readySrc.includes('notifyAppReady'), 'early readiness confirm');
assert.ok(card.includes('useState(() => getPendingOta())'), 'apply button reads persisted ready bundle');
assert.ok(card.includes('otaApplyError'), 'clear apply failure message');
assert.ok(otaSrc.includes('attempt <= 3'), 'bundle download retries 3 attempts on disconnect');
console.log('otaUpdate20261212: all assertions passed');

// Stale parked bundle (2026-12-14 screenshot): Build #981 running
// online 46ca8faf kept offering pre-APK bundle 1990e3d7; installing
// the newer APK deleted it natively (resetWhenUpdate) while the
// localStorage record survived, so set() failed on every tap forever.
import { isPendingOtaStale } from '../shared/otaUpdate';
assert.equal(isPendingOtaStale('1990e3d7', '46ca8faf', '46ca8faf', 'github'), true, 'screenshot case: older parked bundle, running is latest');
assert.equal(isPendingOtaStale('1990e3d7', '46ca8faf', '46ca8faf', 'vercel'), false, 'lagging Vercel manifest cannot condemn a parked bundle');
assert.equal(isPendingOtaStale('abc', 'abc', 'xyz', 'github'), true, 'pending already running');
assert.equal(isPendingOtaStale('xyz', 'abc', 'xyz', 'github'), false, 'pending is the manifest latest');
assert.equal(isPendingOtaStale('old', 'abc', 'xyz', 'github'), true, 'pending superseded by newer manifest');
assert.equal(isPendingOtaStale('xyz', 'abc', null, null), false, 'no manifest, no verdict');
assert.equal(isPendingOtaStale(null, 'abc', 'xyz', 'github'), false, 'nothing parked');
assert.ok(otaSrc.includes('CapacitorUpdater.list()'), 'bundle existence checked on device');
assert.ok(otaSrc.includes('pruneStalePendingOta'), 'stale bundle pruning wired');
const initBody = otaSrc.slice(otaSrc.indexOf('export async function initOtaUpdates'));
assert.ok(initBody.indexOf('pruneStalePendingOta()') < initBody.indexOf('shouldWaitForWifi'), 'stale prune runs before Wi-Fi gate (heals on mobile data)');
assert.ok(initBody.includes('pruneStalePendingOta(manifest.version, fetched.source)'), 'manifest-authoritative prune after fetch');
assert.ok(applyBody.includes('pruneStalePendingOta()'), 'apply prunes dead bundle instead of looping');
assert.ok(card.includes('الحزمة القديمة اتشالت'), 'card explains stale bundle removal, no retry loop');
console.log('otaUpdate20261212 stale-bundle: all assertions passed');

// Ready-state reconciliation (2026-12-15): download reaches 100%
// (bundle saved on device by plugin) but install button never
// appears because ready record depended on download() resolving.
import { pickReadyBundleFromDevice } from '../shared/otaUpdate';
assert.equal(pickReadyBundleFromDevice([{ id: 'x1', version: 'newsha', status: 'pending', downloaded: '2026-12-15T04:00:00Z' }], 'oldsha')?.id, 'x1', 'pending bundle on device is ready');
assert.equal(pickReadyBundleFromDevice([{ id: 'x1', version: 'oldsha', status: 'success' }], 'oldsha'), null, 'running bundle never re-offered');
assert.equal(pickReadyBundleFromDevice([{ id: 'x1', version: 'newsha', status: 'error' }], 'oldsha'), null, 'error bundle not ready');
assert.equal(pickReadyBundleFromDevice([{ id: 'x1', version: 'newsha', status: 'downloading' }], 'oldsha'), null, 'still-downloading bundle not ready');
assert.equal(pickReadyBundleFromDevice([{ id: 'builtin', version: '3.0.0', status: 'success' }], 'oldsha'), null, 'builtin never parked');
assert.equal(pickReadyBundleFromDevice([
  { id: 'a', version: 'sha-a', status: 'pending', downloaded: '2026-12-14T00:00:00Z' },
  { id: 'b', version: 'sha-b', status: 'pending', downloaded: '2026-12-15T00:00:00Z' },
], 'oldsha')?.id, 'b', 'newest downloaded bundle wins');
assert.equal(pickReadyBundleFromDevice([{ id: 'a', version: 'sha-a', status: 'pending' }], 'oldsha', 'sha-b'), null, 'expected-version filter honoured');
assert.ok(otaSrc.includes('reconcilePendingOtaFromDeviceInner(manifest.version'), '100%/failed-promise path reconciles from device (FIX165-F inner, unqueued)');
assert.ok(card.includes('reconcilePendingOtaFromDevice'), 'About card reconciles ready state on mount/100%');
assert.ok(banner.includes('reconcilePendingOtaFromDevice'), 'dashboard banner reconciles ready state');
// Never redownload a ready bundle (video 2026-12-15: ready Apply ->
// queued check -> same version redownloaded 0%->30%): check returns
// awaiting-approval before any manifest fetch/download, reuse parks
// unconditionally, and existence is version-aware (id mismatch
// re-parks instead of discarding + deleting the ready bundle).
const readyGate = initBody.indexOf('const parkedReady = getPendingOta()');
assert.ok(readyGate > -1 && readyGate < initBody.indexOf('fetchOtaManifest()'), 'ready bundle short-circuits check before manifest fetch');
assert.ok(initBody.includes("return 'awaiting-approval';\n    }\n    if (shouldWaitForWifi"), 'ready gate returns before Wi-Fi/download path');
assert.ok(otaSrc.includes('if (hit?.id) writePendingOta'), 'device bundle reuse parks unconditionally');
assert.ok(!otaSrc.includes('hit?.id && !getPendingOta()'), 'stale record cannot block reuse');
assert.ok(otaSrc.includes('bundleExistsOnDevice(pending.id, pending.version)'), 'existence check is version-aware');
assert.ok(otaSrc.includes('let pendingMemory'), 'ready record held in memory when localStorage full');
assert.ok(otaSrc.includes('if (pendingMemory) return pendingMemory'), 'getPending reads memory first');
// Stage wording (Abdo 2026-12-16): plugin clamps download at 70%
// while the last part downloads, unzips 75–90% — the card names the
// stage so 70% does not look stuck at "3.x of 4 MB".
assert.equal(otaProgressStage(null), 'downloading');
assert.equal(otaProgressStage(0), 'downloading');
assert.equal(otaProgressStage(69), 'downloading');
assert.equal(otaProgressStage(70), 'downloading-tail');
assert.equal(otaProgressStage(74), 'downloading-tail');
assert.equal(otaProgressStage(75), 'unpacking');
assert.equal(otaProgressStage(90), 'unpacking');
assert.equal(otaProgressStage(91), 'finishing');
assert.equal(otaProgressStage(100), 'finishing');
assert.ok(card.includes('otaProgressStage(otaDl.percent)'), 'update card names the OTA stage');
assert.ok(card.includes('النسبة بتقف عند 70%'), 'card explains the 70% plateau');
assert.ok(card.includes('بيفك التحديث ويثبّته'), 'card says unpacking/installing after download');
console.log('otaUpdate20261212 ready-state: all assertions passed');

// FIX165-F (review08 P3-3): external reconcile is queued with
// check/download/apply; in-queue callers + 100% timers use Inner
// (queueing from inside would deadlock / wait out the download
// timeout), and Inner never announces a different parked bundle
// while another version downloads.
assert.ok(otaSrc.includes('return enqueueOta(() => reconcilePendingOtaFromDeviceInner('), 'external reconcile goes through OTA queue');
assert.ok(otaSrc.includes('async function reconcilePendingOtaFromDeviceInner('), 'inner reconcile impl exists');
assert.ok(otaSrc.includes('void reconcilePendingOtaFromDeviceInner(manifest.version'), '100% timer uses inner reconcile');
assert.ok(!otaSrc.includes('void reconcilePendingOtaFromDevice(manifest.version'), '100% timer must not queue behind download');
assert.ok(otaSrc.includes('existing.version !== otaState.version'), 'reconcile cannot announce superseded bundle mid-download');
console.log('FIX165-F ota reconcile queue: assertions passed');

// 2026-12-19 false "up to date": online bfcd9e6a published, device on
// e70ba4a9 said latest. Native manifest fetch had no cache-bust (web
// fetch did), and the first hit naming the running version returned
// without cross-checking any other source.
assert.equal(otaManifestCacheBustUrl('https://x/manifest.json', 123), 'https://x/manifest.json?t=123');
assert.equal(otaManifestCacheBustUrl('https://x/manifest.json?a=1', 123), 'https://x/manifest.json?a=1&t=123');
assert.ok(otaSrc.includes('CapacitorHttp.get({ url: otaManifestCacheBustUrl(OTA_GITHUB_MANIFEST_URL'), 'native manifest fetch cache-busted');
assert.ok(otaSrc.includes("'Cache-Control': 'no-cache'"), 'native manifest fetch sends no-cache');
const hit = (version: string, builtAt: string, source: 'github' | 'vercel') => ({ manifest: { version, checksum: sum, builtAt }, bundleUrl: 'u', sizeBytes: 1, source });
const staleRunning = hit('e70ba4a9', '2026-12-18T21:15:55.372Z', 'github');
const freshVercel = hit('bfcd9e6a', '2026-12-19T06:24:00.579Z', 'vercel');
assert.equal(chooseOtaManifestHit([staleRunning, freshVercel], 'e70ba4a9')?.manifest.version, 'bfcd9e6a', 'fresher different-version hit beats cached up-to-date');
assert.equal(chooseOtaManifestHit([staleRunning, hit('bfcd9e6a', '2026-12-19T06:23:38.851Z', 'github')], 'e70ba4a9')?.manifest.version, 'bfcd9e6a', 'API cross-check beats cached asset');
assert.equal(chooseOtaManifestHit([hit('bfcd9e6a', '2026-12-19T06:23:38.851Z', 'github'), staleRunning], 'e70ba4a9')?.manifest.version, 'bfcd9e6a', 'github different-version authoritative');
const laggingVercel = hit('oldver01', '2026-12-18T20:00:00.000Z', 'vercel');
assert.equal(chooseOtaManifestHit([staleRunning, laggingVercel], 'e70ba4a9')?.manifest.version, 'e70ba4a9', 'lagging vercel cannot condemn up-to-date');
assert.equal(chooseOtaManifestHit([staleRunning], 'e70ba4a9')?.manifest.version, 'e70ba4a9', 'confirmed up-to-date stands');
assert.equal(chooseOtaManifestHit([], 'e70ba4a9'), null);
assert.ok(card.includes('النسخة الشغالة'), 'About line names the RUNNING version, not online');
assert.ok(card.includes('نسخة APK هي الأحدث'), 'APK up-to-date line does not claim overall latest');
console.log('ota false-up-to-date 20261219: assertions passed');
