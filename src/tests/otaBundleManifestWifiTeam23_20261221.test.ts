/**
 * Team 23/40 (2026-12-21): OTA bundle / manifest / Wi-Fi-only only.
 * 1) 'bundled'/path-y manifest versions are shape-invalid (no stuck OTA).
 * 2) A malformed manifest hit no longer shadows a valid fallback;
 *    future builtAt cannot win the manifest choice; size is finite.
 * 3) Bundle URL validation rejects backslash/query smuggling.
 * 4) Progress events for another bundle version are ignored.
 * 5) OTA-ready: en/de error fallback + shell-around-skeleton not ready.
 * 6) make-ota-bundle.mjs refuses bad version / missing index / missing
 *    referenced asset / symlink, and publishes a bootable bundle.
 * 7) Wi-Fi resume is not a manual tap (structural pins): resume calls
 *    initOtaUpdates(false, true), throttle stamp only after a manifest
 *    arrived, toggle-off resumes wifi-wait, attempt-2 fetch wifi-gated.
 * 8) publish-ota monotonic guard uses ancestry (compare), not dates.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  chooseOtaManifestHit, isOtaManifestShapeValid, isOtaProgressForVersion,
  isValidOtaBundleUrl, otaManifestSizeBytes, resolveOtaBundleUrl,
  shouldApplyOta, OTA_GITHUB_BUNDLE_URL, type OtaManifestHit,
} from '../shared/otaUpdate';
import { isOtaErrorFallbackText, isOtaRootReady } from '../shared/otaReady';

const sum = 'a'.repeat(64);
const read = (p: string) => readFileSync(p, 'utf8');

// 1) version shape
assert.equal(isOtaManifestShapeValid({ version: 'bundled', checksum: sum }), false, 'bundled never a manifest version');
assert.equal(isOtaManifestShapeValid({ version: '../evil', checksum: sum }), false);
assert.equal(isOtaManifestShapeValid({ version: 'a/b', checksum: sum }), false);
assert.equal(isOtaManifestShapeValid({ version: ' abc ', checksum: sum }), true, 'R38/R44: padded version canonicalizes (otaVersionKey), stale pin');
assert.equal(isOtaManifestShapeValid({ version: 'bfcd9e6a'.repeat(5), checksum: sum.toUpperCase() }), true);
assert.equal(shouldApplyOta({ version: 'bundled', checksum: sum }, 'some-sha', null), false, 'bundled manifest not applied over a real bundle');

// 2) manifest choice
const hit = (version: string, builtAt: string, source: 'github' | 'vercel', checksum = sum): OtaManifestHit => ({
  manifest: { version, checksum, builtAt }, bundleUrl: OTA_GITHUB_BUNDLE_URL, sizeBytes: 10, source,
});
const now = Date.parse('2026-12-21T10:00:00Z');
assert.equal(
  chooseOtaManifestHit([hit('newsha', '2026-12-21T09:00:00Z', 'github', 'nope'), hit('othersha', '2026-12-21T08:00:00Z', 'vercel')], 'runsha', now)?.manifest.version,
  'othersha', 'malformed github hit does not shadow valid vercel hit');
assert.equal(
  chooseOtaManifestHit([hit('runsha', '2026-12-21T09:00:00Z', 'github'), hit('futuresha', '2027-12-21T09:00:00Z', 'vercel')], 'runsha', now)?.manifest.version,
  'runsha', 'future builtAt cannot condemn up-to-date');
assert.equal(
  chooseOtaManifestHit([hit('runsha', '2027-12-21T09:00:00Z', 'github'), hit('newsha', '2026-12-21T09:30:00Z', 'vercel')], 'runsha', now)?.manifest.version,
  'newsha', 'future running-manifest builtAt does not raise the floor');
assert.equal(otaManifestSizeBytes(Infinity), null);
assert.equal(otaManifestSizeBytes(NaN), null);
assert.equal(otaManifestSizeBytes(-5), null);
assert.equal(otaManifestSizeBytes(123.9), 123);

// 3) bundle URL
const prefix = 'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/ota-latest/';
assert.equal(isValidOtaBundleUrl(`${prefix}bundle-abc.zip`), true);
assert.equal(isValidOtaBundleUrl(`${prefix}..\\bundle.zip`), false, 'backslash smuggling rejected');
assert.equal(isValidOtaBundleUrl(`${prefix}bundle.zip?x=1`), false);
assert.equal(isValidOtaBundleUrl(`${prefix}sub/bundle.zip`), false);
assert.equal(resolveOtaBundleUrl({ url: `${prefix}..\\evil.zip` }), OTA_GITHUB_BUNDLE_URL);

// 4) progress version filter
assert.equal(isOtaProgressForVersion({ percent: 50, bundle: { version: 'old' } }, 'new'), false);
assert.equal(isOtaProgressForVersion({ percent: 50, bundle: { version: 'new' } }, 'new'), true);
assert.equal(isOtaProgressForVersion({ percent: 50 }, 'new'), true, 'versionless legacy event counts');

// 5) OTA-ready gate
assert.equal(isOtaErrorFallbackText('Something went wrong while loading your data'), true);
assert.equal(isOtaErrorFallbackText('Ein Fehler ist aufgetreten'), true);
assert.equal(isOtaErrorFallbackText('حدث خطأ غير متوقع'), true);
assert.equal(isOtaErrorFallbackText('الرئيسية'), false);
const shellSkeleton = {
  childElementCount: 2, textContent: 'الرئيسية الإعدادات',
  querySelector: (sel: string) => (sel.includes('data-loading-screen') ? {} : null),
};
assert.equal(isOtaRootReady(shellSkeleton as any), false, 'shell text around a stuck skeleton is not ready');
assert.equal(isOtaRootReady({ childElementCount: 1, textContent: 'Something went wrong', querySelector: () => ({}) } as any), false);
assert.equal(isOtaRootReady({ childElementCount: 1, textContent: 'الرئيسية', querySelector: () => null } as any), true);

// 6) bundle script functional runs in a temp tree
function runBundle(setup: (root: string) => void, env: Record<string, string> = {}): { ok: boolean; out: string; root: string } {
  const root = mkdtempSync(join(tmpdir(), 'ota-team23-'));
  mkdirSync(join(root, 'scripts'), { recursive: true });
  mkdirSync(join(root, 'dist', 'assets'), { recursive: true });
  writeFileSync(join(root, 'scripts', 'make-ota-bundle.mjs'), read('scripts/make-ota-bundle.mjs'));
  setup(root);
  try {
    const out = execFileSync('node', [join(root, 'scripts', 'make-ota-bundle.mjs')], {
      encoding: 'utf8', env: { ...process.env, OTA_FORCE: '1', OTA_VERSION: 'a'.repeat(40), ...env },
    });
    return { ok: true, out, root };
  } catch (e: any) {
    return { ok: false, out: String(e.stdout || '') + String(e.stderr || ''), root };
  }
}
const goodDist = (root: string) => {
  writeFileSync(join(root, 'dist', 'index.html'), '<div id="root"></div><script src="/assets/main-x.js"></script>');
  writeFileSync(join(root, 'dist', 'assets', 'main-x.js'), 'console.log(1)');
};
{
  const r = runBundle(goodDist);
  assert.equal(r.ok, true, `good dist publishes: ${r.out}`);
  const manifest = JSON.parse(read(join(r.root, 'dist', 'ota', 'manifest.json')));
  assert.equal(manifest.version, 'a'.repeat(40));
  assert.match(manifest.checksum, /^[a-f0-9]{64}$/);
  assert.ok(existsSync(join(r.root, 'dist', 'ota', 'bundle.zip')));
}
assert.equal(runBundle(goodDist, { OTA_VERSION: 'bundled' }).ok, false, 'bundled version refused');
assert.equal(runBundle(goodDist, { OTA_VERSION: '' }).ok, false, 'empty version refused');
assert.equal(runBundle((root) => { writeFileSync(join(root, 'dist', 'assets', 'main-x.js'), 'x'); }).ok, false, 'missing index.html refused');
assert.equal(runBundle((root) => {
  writeFileSync(join(root, 'dist', 'index.html'), '<div id="root"></div><script src="/assets/gone.js"></script>');
}).ok, false, 'index referencing a missing asset refused');
assert.equal(runBundle((root) => {
  goodDist(root);
  writeFileSync(join(root, 'secret.txt'), 'secret');
  symlinkSync(join(root, 'secret.txt'), join(root, 'dist', 'assets', 'link.txt'));
}).ok, false, 'symlink into the bundle refused');

// 7) Wi-Fi resume structural pins
const ota = read('src/shared/otaUpdate.ts');
assert.ok(!ota.includes('onWifiConnected(() => { void initOtaUpdates(true); })'), 'wifi resume is never a manual tap');
assert.equal((ota.match(/initOtaUpdates\(false, true\)/g) || []).length >= 4, true, 'all wifi resumes use resume mode');
assert.ok(ota.includes('shouldThrottleOtaCheck(manual || wifiResume'), 'resume bypasses throttle only');
assert.ok(ota.indexOf('const fetched = await fetchOtaManifest();') < ota.indexOf("storageSet(LAST_CHECK_KEY, String(Date.now()));"),
  'throttle stamp only after a manifest arrived');
assert.ok(ota.includes('WIFI_ONLY_CHANGED_EVENT') && ota.includes('ensureWifiOnlyOffResume'), 'toggle-off resumes wifi-wait');
const attempt2 = ota.slice(ota.indexOf("attempt === 2 && fetched.source === 'github'"));
assert.ok(attempt2.indexOf('shouldWaitForWifi') < attempt2.indexOf('fetch(otaManifestCacheBustUrl(OTA_MANIFEST_URL'),
  'attempt-2 manifest fetch is wifi-gated before it runs');
assert.ok(attempt2.includes('isOtaManifestShapeValid(vm)'), 'attempt-2 checksum switch needs a shape-valid manifest');

// 8) publish workflow ancestry guard
const wf = read('.github/workflows/publish-ota.yml');
assert.ok(wf.includes('/compare/${LIVE_SHA}...${OTA_SHA}'), 'monotonic guard compares ancestry');
assert.ok(wf.includes('"$COMPARE" = "behind"'), 'only a behind run is skipped by ancestry');

console.log('otaBundleManifestWifiTeam23_20261221: all assertions passed');
