/**
 * In-app updater tests (2026-11-28).
 *
 * Pure-function tests (node:assert, tsx) for src/shared/appUpdate.ts:
 * - AU-01: parseApkReleaseNumber — only `apk-<number>` tags parse.
 * - AU-02: findLatestApkRelease — picks the highest apk-<number> release
 *   that carries app-release.apk; the `apk-latest` tag is never used for the
 *   number, and neither is the release NAME (a renamed release cannot fool
 *   it); releases without the asset or with a bad URL are ignored.
 * - AU-03: validateApkDownloadUrl — only this repo's own release downloads
 *   on github.com pass.
 * - AU-04: isUpdateAvailable — strictly-newer build only.
 * - AU-05: checkForAppUpdate with a stub fetch — update-available,
 *   up-to-date, HTTP error, network throw, and malformed body.
 * - AU-06: structural pins — the native bridge exists and is wired:
 *   REQUEST_INSTALL_PACKAGES in AndroidManifest, plugin registered in
 *   MainActivity, the Java plugin validates the GitHub URL and uses the
 *   FileProvider install intent, and Settings renders AppUpdateCard in the
 *   About section.
 *
 * The native install itself cannot run under tsx/jsdom — it is kept thin
 * (download + intent only) and is verified on a real device only.
 *
 * Run: tsx src/tests/appUpdate.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  APK_ASSET_NAME,
  checkForAppUpdate,
  findLatestApkRelease,
  isUpdateAvailable,
  parseApkReleaseNumber,
  validateApkDownloadUrl,
  VERSION_CODE_BASE,
  type GitHubRelease
} from '../shared/appUpdate';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');

function release(
  tag: string,
  overrides: Partial<GitHubRelease> = {}
): GitHubRelease {
  return {
    tag_name: tag,
    prerelease: true,
    published_at: '2026-11-28T20:00:00Z',
    assets: [
      {
        name: APK_ASSET_NAME,
        browser_download_url: `https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/${tag}/${APK_ASSET_NAME}`
      }
    ],
    ...overrides
  };
}

async function runAppUpdateTests() {
  console.log('================================================================================');
  console.log('TEST SUITE: IN-APP UPDATER (GitHub releases)');
  console.log('================================================================================');

  // AU-01: tag parsing.
  console.log('Testing [AU-01] parseApkReleaseNumber...');
  assert.equal(parseApkReleaseNumber('apk-447'), 447);
  assert.equal(parseApkReleaseNumber('apk-1'), 1);
  assert.equal(parseApkReleaseNumber('apk-latest'), null);
  assert.equal(parseApkReleaseNumber('v1.0'), null);
  assert.equal(parseApkReleaseNumber('apk-abc'), null);
  assert.equal(parseApkReleaseNumber('apk-'), null);
  assert.equal(parseApkReleaseNumber(''), null);
  assert.equal(parseApkReleaseNumber('apk-0447'), 447);
  console.log('✅ [AU-01] Only apk-<number> tags parse');

  // AU-02: latest release selection.
  console.log('Testing [AU-02] findLatestApkRelease...');
  const releases: GitHubRelease[] = [
    // apk-latest carries a HIGHER build number in its NAME — it must never
    // be used for the number (only tags count).
    release('apk-latest', {
      prerelease: false,
      tag_name: 'apk-latest',
      assets: [
        {
          name: APK_ASSET_NAME,
          browser_download_url:
            'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/apk-latest/app-release.apk'
        }
      ]
    }),
    release('apk-440'),
    release('apk-443'),
    release('apk-447'),
    // No APK asset at all — ignored.
    release('apk-450', { assets: [] }),
    // APK asset with a foreign download URL — ignored.
    release('apk-999', {
      assets: [
        {
          name: APK_ASSET_NAME,
          browser_download_url: 'https://evil.example.com/app-release.apk'
        }
      ]
    }),
    // Not an apk tag at all — ignored.
    release('v3.0.0')
  ];
  const latest = findLatestApkRelease(releases);
  assert.ok(latest, 'a latest release must be found');
  assert.equal(latest.runNumber, 447);
  assert.equal(latest.tag, 'apk-447');
  assert.equal(latest.versionCode, VERSION_CODE_BASE + 447);
  assert.equal(
    latest.downloadUrl,
    'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/apk-447/app-release.apk'
  );
  assert.equal(findLatestApkRelease([]), null);
  assert.equal(findLatestApkRelease(null), null);
  assert.equal(findLatestApkRelease('nope'), null);
  console.log('✅ [AU-02] Highest apk-<number> with a valid APK asset wins');

  // AU-03: download URL validation.
  console.log('Testing [AU-03] validateApkDownloadUrl...');
  assert.equal(
    validateApkDownloadUrl(
      'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/apk-447/app-release.apk'
    ),
    true
  );
  assert.equal(validateApkDownloadUrl('http://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/apk-447/app-release.apk'), false);
  assert.equal(validateApkDownloadUrl('https://objects.githubusercontent.com/foo/app-release.apk'), false);
  assert.equal(validateApkDownloadUrl('https://github.com/other/repo/releases/download/apk-447/app-release.apk'), false);
  assert.equal(validateApkDownloadUrl('https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/apk-447/other.apk'), false);
  assert.equal(validateApkDownloadUrl('not a url'), false);
  console.log('✅ [AU-03] Only this repo’s own release downloads pass');

  // AU-04: version comparison.
  console.log('Testing [AU-04] isUpdateAvailable...');
  assert.equal(isUpdateAvailable(743, 747), true);
  assert.equal(isUpdateAvailable(747, 747), false);
  assert.equal(isUpdateAvailable(750, 747), false);
  assert.equal(isUpdateAvailable(Number.NaN, 747), false);
  console.log('✅ [AU-04] Strictly-newer build only');

  // AU-05: check flow with a stub fetch.
  console.log('Testing [AU-05] checkForAppUpdate (stub fetch)...');
  const stubFetch = (data: unknown, ok = true) =>
    (async () => ({ ok, status: ok ? 200 : 500, json: async () => data })) as never;
  const withReleases = await checkForAppUpdate(743, stubFetch([release('apk-440'), release('apk-447')]));
  assert.equal(withReleases.status, 'update-available');
  if (withReleases.status === 'update-available') {
    assert.equal(withReleases.latest.versionCode, VERSION_CODE_BASE + 447);
  }
  const upToDate = await checkForAppUpdate(747, stubFetch([release('apk-440'), release('apk-447')]));
  assert.equal(upToDate.status, 'up-to-date');
  const httpError = await checkForAppUpdate(743, stubFetch([], false));
  assert.deepEqual(httpError, { status: 'error', message: 'network' });
  const throws = await checkForAppUpdate(743, (async () => {
    throw new Error('offline');
  }) as never);
  assert.deepEqual(throws, { status: 'error', message: 'network' });
  const malformed = await checkForAppUpdate(743, stubFetch({ not: 'an array' }));
  assert.deepEqual(malformed, { status: 'error', message: 'bad-response' });
  const empty = await checkForAppUpdate(743, stubFetch([]));
  assert.equal(empty.status, 'up-to-date');
  console.log('✅ [AU-05] Check flow handles success, HTTP errors, throws, malformed bodies');

  // AU-06: structural pins — native bridge wiring.
  console.log('Testing [AU-06] native bridge wiring...');
  const manifest = readFileSync(join(repoRoot, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  assert.ok(
    manifest.includes('android.permission.REQUEST_INSTALL_PACKAGES'),
    'AndroidManifest must declare REQUEST_INSTALL_PACKAGES'
  );
  const mainActivity = readFileSync(
    join(repoRoot, 'android', 'app', 'src', 'main', 'java', 'com', 'glueck', 'app', 'MainActivity.java'),
    'utf8'
  );
  assert.ok(
    mainActivity.includes('registerPlugin(AppUpdateInstallerPlugin.class)'),
    'MainActivity must register AppUpdateInstallerPlugin'
  );
  const javaPlugin = readFileSync(
    join(repoRoot, 'android', 'app', 'src', 'main', 'java', 'com', 'glueck', 'app', 'AppUpdateInstallerPlugin.java'),
    'utf8'
  );
  assert.ok(javaPlugin.includes('https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/'), 'plugin allows only this repo’s release downloads');
  assert.ok(javaPlugin.includes('FileProvider.getUriForFile'), 'plugin opens the APK via FileProvider');
  assert.ok(javaPlugin.includes('canRequestPackageInstalls'), 'plugin checks the unknown-sources gate (API 26+)');
  assert.ok(javaPlugin.includes('ACTION_MANAGE_UNKNOWN_APP_SOURCES'), 'plugin can open the unknown-sources settings');
  assert.ok(javaPlugin.includes('application/vnd.android.package-archive'), 'plugin uses the APK mime type');
  const settingsSrc = readFileSync(join(repoRoot, 'src', 'components', 'SettingsView.tsx'), 'utf8');
  assert.ok(settingsSrc.includes("import AppUpdateCard from './AppUpdateCard'"), 'Settings imports AppUpdateCard');
  assert.ok(settingsSrc.includes('<AppUpdateCard />'), 'Settings renders AppUpdateCard in the About section');
  const cardSrc = readFileSync(join(repoRoot, 'src', 'components', 'AppUpdateCard.tsx'), 'utf8');
  assert.ok(cardSrc.includes('تأكيد التثبيت'), 'card tells the user Android will ask for install confirmation');
  assert.ok(cardSrc.includes('checkForAppUpdate'), 'card uses the release check');
  assert.ok(cardSrc.includes('downloadApkFile'), 'card uses the native download');
  assert.ok(cardSrc.includes('installDownloadedApk'), 'card uses the native install');
  console.log('✅ [AU-06] Manifest, MainActivity, plugin, and Settings are wired');

  console.log('================================================================================');
  console.log('🎉 ALL IN-APP UPDATER TESTS PASSED!');
  console.log('================================================================================');
}

runAppUpdateTests().catch((err) => {
  console.error('App updater test failed:', err);
  process.exit(1);
});
