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
 * - AU-07 (Abdo 2026-12-12, supersedes X-P2-9): ONE build number
 *   everywhere — the update-available message shows Build # as the
 *   versionCode number (latest.versionCode), same as Settings.
 * - AU-08 (X-P2-10): fetchApkAssetSize reads the APK size from the release
 *   metadata (stub fetch) and formatDownloadSize renders it; the card shows
 *   the size + elapsed seconds while downloading. Live progress % and cancel
 *   are implemented by the Java change (AppUpdateInstallerPlugin.java emits
 *   downloadProgress events and exposes cancelDownload) — wired through
 *   subscribeApkDownloadProgress / cancelApkDownload in the TS wrapper and
 *   a % bar + Cancel button in the card; isDownloadCancelledError lets the
 *   card tell a user cancel apart from a real failure. The native download
 *   itself cannot run under tsx — it is verified on a real device only.
 * - AU-09: structural pin — Lernstudio renders an "open course in the browser"
 *   icon button in the hub action row (standalone portal URL, window.open
 *   _blank). The button lives in the games/learning hub, NOT in Settings.
 * - AU-09 (update alert, 2026-12-01): once-per-version notify/dismiss
 *   state + the 5-minute check throttle (pure helpers, fake storage), and
 *   structural pins — the App.tsx watcher reuses checkForAppUpdate on
 *   start + foreground, the Home banner + Settings badge exist, and the
 *   notification tap opens Settings → About & Version.
 * - AU-10 (X-P2-10 progress bar, 2026-12-01, Abdo: "البار بتاع التحميل
 *   مش بيظهر ولا حمل كام من حجم الملف"): resolveDownloadTotal /
 *   computeDownloadPercent (pure), the card keeps the native event total
 *   and always renders a bar (determinate with "X of Y · N%", indeterminate
 *   when the total is genuinely unknown), and the Java request sends
 *   `Accept-Encoding: identity` so transparent gzip cannot strip the
 *   Content-Length.
 * - AU-12 (P2-25, 2026-12-02, Abdo: "تذكير بعد 7 أيام"): dismissing the
 *   banner is quiet for 7 days, then one gentle reminder (banner + badge
 *   come back once); re-dismissing restarts the 7-day clock; the OS
 *   notification still fires at most once per version.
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
import {
  computeDownloadPercent,
  fetchApkAssetSize,
  formatDownloadSize,
  isDownloadCancelledError,
  resolveDownloadTotal
} from '../shared/appUpdateInstallerPlugin';
import {
  UPDATE_ALERT_CHECK_ERROR_RETRY_MS,
  UPDATE_ALERT_CHECK_THROTTLE_MS,
  UPDATE_ALERT_LAST_CHECK_ERROR_KEY,
  UPDATE_ALERT_LAST_CHECK_KEY,
  UPDATE_ALERT_REMINDER_DELAY_MS,
  getUpdateAlertDismissedAt,
  isUpdateAlertDismissed,
  markUpdateAlertDismissed,
  markUpdateAlertNotified,
  markUpdateCheckErrored,
  markUpdateCheckRan,
  shouldNotifyForVersion,
  shouldRunUpdateCheck,
  updateAlertDismissedAtKey,
  updateAlertDismissedKey,
  updateAlertNotifiedKey,
  wasUpdateAlertNotified
} from '../shared/appUpdateAlert';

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
  // AU-09: the standalone Herr Abdul-rahman course opens in the browser from
  // the Lernstudio hub action row (games/learning — in-app course removed
  // 2026-12-04; the parent portal stays as-is; NOT in Settings).
  const lernstudioSrc = readFileSync(join(repoRoot, 'src', 'shared', 'components', 'LernstudioView.tsx'), 'utf8');
  assert.ok(
    lernstudioSrc.includes("const COURSE_PORTAL_URL = 'https://herr-abdul-rahman.vercel.app'"),
    'Lernstudio defines the standalone course portal URL'
  );
  assert.ok(
    lernstudioSrc.includes("window.open(COURSE_PORTAL_URL, '_blank')"),
    'Lernstudio opens the course portal in the browser'
  );
  assert.ok(
    lernstudioSrc.includes('افتح كورس Herr Abdul-rahman في المتصفح'),
    'Lernstudio labels the course button in Arabic'
  );
  const hubRowAt = lernstudioSrc.indexOf('Action Buttons in ONE Single Row');
  const courseButtonAt = lernstudioSrc.indexOf('COURSE_PORTAL_URL, ');
  assert.ok(
    hubRowAt !== -1 && courseButtonAt > hubRowAt,
    'course button lives in the Lernstudio hub action row'
  );
  assert.ok(
    !settingsSrc.includes('COURSE_PORTAL_URL'),
    'course button is NOT in Settings'
  );
  const cardSrc = readFileSync(join(repoRoot, 'src', 'components', 'AppUpdateCard.tsx'), 'utf8');
  // Two-button design (Abdo 2026-12-12): Online-Update + APK-Update only,
  // rest plain info, no Diagnose.
  assert.ok(cardSrc.includes('Online-Update') && cardSrc.includes('APK-Update'), 'card has exactly the two update buttons');
  assert.ok(!cardSrc.includes('diagExport') && !cardSrc.includes('handleDiagExport'), 'card has no Diagnose button');
  assert.ok(cardSrc.includes('checkForAppUpdate'), 'card uses the release check');
  assert.ok(cardSrc.includes('downloadApkFile'), 'card uses the native download');
  assert.ok(cardSrc.includes('installDownloadedApk'), 'card uses the native install');
  console.log('✅ [AU-06] Manifest, MainActivity, plugin, and Settings are wired');

  // AU-07 (Abdo 2026-12-12 "خليها رقم واحد", supersedes X-P2-9): one
  // build number everywhere — Build # is the versionCode number
  // (e.g. 961), the same number Settings shows; never the apk run
  // number (661) as a second, conflicting Build #.
  console.log('Testing [AU-07] update-available message shows the one Build # number...');
  assert.ok(
    cardSrc.includes('latest.versionCode'),
    'card must show latest.versionCode as Build # in the update-available message'
  );
  assert.ok(
    !cardSrc.includes('latest.runNumber'),
    'card must never display latest.runNumber as "Build #"'
  );
  console.log('✅ [AU-07] Update-available message shows the one Build # number');

  // AU-08 (X-P2-10): download size from the release metadata + live
  // download feedback — real progress % bar + Cancel (Java change
  // 2026-12-01), bytes + elapsed seconds while the total is unknown.
  console.log('Testing [AU-08] download size from release metadata...');
  const sizedFetch = (data: unknown, ok = true) =>
    (async () => ({ ok, status: ok ? 200 : 500, json: async () => data })) as never;
  // R20-syncfix: fetchApkAssetSize queries /releases/tags/<tag>
  // (single release object), not page 1 of the releases list.
  const sizedRelease = release('apk-462', {
    assets: [
      {
        name: APK_ASSET_NAME,
        browser_download_url:
          'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/apk-462/app-release.apk',
        size: 8743346
      } as never
    ]
  });
  assert.equal(await fetchApkAssetSize('apk-462', sizedFetch(sizedRelease)), 8743346);
  assert.equal(await fetchApkAssetSize('apk-447', sizedFetch(sizedRelease)), null);
  assert.equal(await fetchApkAssetSize('apk-999', sizedFetch(sizedRelease)), null);
  assert.equal(await fetchApkAssetSize('apk-462', sizedFetch(sizedRelease, false)), null);
  assert.equal(await fetchApkAssetSize('apk-462', sizedFetch([{ not: 'an object' }])), null);
  assert.equal(
    await fetchApkAssetSize('apk-462', (async () => {
      throw new Error('offline');
    }) as never),
    null
  );
  assert.equal(formatDownloadSize(8743346), '8.3 MB');
  assert.equal(formatDownloadSize(2048), '2 KB');
  assert.equal(formatDownloadSize(512), '512 B');
  assert.equal(formatDownloadSize(null), null);
  assert.equal(formatDownloadSize(0), null);
  assert.equal(formatDownloadSize(-5), null);
  assert.equal(formatDownloadSize(Number.NaN), null);
  // Card wiring: size shown in the update-available message and while
  // downloading, plus an elapsed-seconds ticker (honest live feedback —
  // the native plugin reports no progress, so no % bar is faked).
  assert.ok(cardSrc.includes('fetchApkAssetSize'), 'card fetches the APK size from release metadata');
  assert.ok(cardSrc.includes('formatDownloadSize'), 'card formats the APK size for display');
  assert.ok(cardSrc.includes('downloadSeconds'), 'card shows elapsed seconds while downloading');
  assert.ok(cardSrc.includes('downloadSizeLabel'), 'card shows the size in the update/download UI');
  // X-P2-10 (Java change 2026-12-01): live progress % + cancel — the
  // native plugin emits downloadProgress and exposes cancelDownload; the
  // wrapper subscribes/cancels; the card shows a % bar and a Cancel
  // button, and tells a user cancel apart from a real failure.
  const javaSrc = readFileSync(join(repoRoot, 'android', 'app', 'src', 'main', 'java', 'com', 'glueck', 'app', 'AppUpdateInstallerPlugin.java'), 'utf8');
  assert.ok(javaSrc.includes('notifyListeners("downloadProgress"'), 'native plugin emits downloadProgress events');
  assert.ok(javaSrc.includes('cancelDownload'), 'native plugin exposes cancelDownload');
  assert.ok(javaSrc.includes('DOWNLOAD_CANCELLED'), 'native plugin reports cancellation distinctly');
  assert.ok(javaSrc.includes('getContentLengthLong'), 'native plugin reads the total for the %');
  assert.ok(javaSrc.includes('state.cancelled'), 'native plugin tracks the per-download cancel flag (R16-33)');
  const wrapperSrc = readFileSync(join(repoRoot, 'src', 'shared', 'appUpdateInstallerPlugin.ts'), 'utf8');
  assert.ok(wrapperSrc.includes('cancelApkDownload'), 'wrapper exposes cancelApkDownload');
  assert.ok(wrapperSrc.includes('subscribeApkDownloadProgress'), 'wrapper exposes subscribeApkDownloadProgress');
  assert.ok(wrapperSrc.includes('isDownloadCancelledError'), 'wrapper exposes isDownloadCancelledError');
  assert.ok(wrapperSrc.includes("'downloadProgress'"), 'wrapper listens for the downloadProgress event');
  assert.ok(cardSrc.includes('subscribeApkDownloadProgress'), 'card subscribes to live progress');
  assert.ok(cardSrc.includes('downloadProgress'), 'card renders the live progress state');
  assert.ok(cardSrc.includes('handleCancelDownload'), 'card has a cancel handler');
  assert.ok(cardSrc.includes('إلغاء التنزيل'), 'card shows a Cancel button');
  assert.ok(cardSrc.includes('isDownloadCancelledError'), 'card distinguishes a user cancel from a failure');
  assert.ok(cardSrc.includes('downloadCancelledNote'), 'card shows a cancelled note, not an error');
  assert.ok(cardSrc.includes('role="progressbar"'), 'progress bar is labelled for accessibility');
  // isDownloadCancelledError, behaviourally: the native reject carries
  // code DOWNLOAD_CANCELLED; anything else is a real failure.
  assert.equal(isDownloadCancelledError({ code: 'DOWNLOAD_CANCELLED' }), true);
  assert.equal(isDownloadCancelledError({ code: 'DOWNLOAD_CANCELLED', message: 'Download cancelled by the user.' }), true);
  assert.equal(isDownloadCancelledError(new Error('DOWNLOAD_CANCELLED: aborted')), true, 'message fallback covers older bridges');
  assert.equal(isDownloadCancelledError({ code: 'DOWNLOAD_FAILED' }), false);
  assert.equal(isDownloadCancelledError(new Error('Network error')), false);
  assert.equal(isDownloadCancelledError(null), false);
  assert.equal(isDownloadCancelledError(undefined), false);
  assert.equal(isDownloadCancelledError('DOWNLOAD_CANCELLED'), false, 'a bare string is not an error object');
  console.log('✅ [AU-08] APK size comes from release metadata; card shows live % + Cancel while downloading');

  // AU-09 (update alert, 2026-12-01): once per available version, never
  // nag. Pure helpers with a fake storage — no real localStorage under tsx.
  console.log('Testing [AU-09] update alert — once per version + 5-minute throttle...');
  const fakeStorage = () => {
    const map = new Map<string, string>();
    return {
      getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      }
    };
  };
  const store = fakeStorage();
  // Fresh version: notify + not dismissed.
  assert.equal(shouldNotifyForVersion(770, store), true);
  assert.equal(isUpdateAlertDismissed(770, store), false);
  assert.equal(wasUpdateAlertNotified(770, store), false);
  // Notified once: never fires again for the same version.
  markUpdateAlertNotified(770, store);
  assert.equal(wasUpdateAlertNotified(770, store), true);
  assert.equal(shouldNotifyForVersion(770, store), false);
  // A newer version is unaffected by the old one's notified flag.
  assert.equal(shouldNotifyForVersion(771, store), true);
  // Dismissed ("later"): silenced for that version only.
  markUpdateAlertDismissed(771, store);
  assert.equal(isUpdateAlertDismissed(771, store), true);
  assert.equal(shouldNotifyForVersion(771, store), false);
  assert.equal(shouldNotifyForVersion(772, store), true);
  // Keys are per-version — no cross-talk.
  assert.ok(updateAlertNotifiedKey(770) !== updateAlertNotifiedKey(771), 'notified keys are per-version');
  assert.ok(updateAlertDismissedKey(770) !== updateAlertDismissedKey(771), 'dismissed keys are per-version');
  assert.ok(updateAlertNotifiedKey(770).includes('770'), 'notified key names the version');
  // Invalid versions never notify.
  assert.equal(shouldNotifyForVersion(0, store), false);
  assert.equal(shouldNotifyForVersion(-1, store), false);
  assert.equal(shouldNotifyForVersion(Number.NaN, store), false);
  // Throttle: first check runs, then at most once every 5 minutes.
  const store2 = fakeStorage();
  assert.equal(shouldRunUpdateCheck(1_000_000, store2), true, 'no previous check → run');
  markUpdateCheckRan(1_000_000, store2);
  assert.equal(store2.getItem(UPDATE_ALERT_LAST_CHECK_KEY), '1000000');
  assert.equal(shouldRunUpdateCheck(1_000_000 + 4 * 60 * 1000, store2), false, '4 min later → skip');
  assert.equal(shouldRunUpdateCheck(1_000_000 + 6 * 60 * 1000, store2), true, '6 min later → run again');
  assert.equal(
    shouldRunUpdateCheck(1_000_000 + UPDATE_ALERT_CHECK_THROTTLE_MS, store2),
    true,
    '5 min later → run again'
  );
  // Structural pins: the watcher, banner, badge and tap-to-updater.
  const appSrc = readFileSync(join(repoRoot, 'src', 'App.tsx'), 'utf8');
  assert.ok(appSrc.includes('checkForAppUpdate'), 'App.tsx watcher reuses the existing update check');
  assert.ok(appSrc.includes('appStateChange'), 'watcher re-runs when the app returns to the foreground');
  assert.ok(appSrc.includes('shouldRunUpdateCheck'), 'watcher throttles the automatic check');
  assert.ok(appSrc.includes('fireAppUpdateNotification'), 'watcher fires the local notification');
  assert.ok(appSrc.includes('localNotificationActionPerformed'), 'watcher listens for notification taps');
  assert.ok(appSrc.includes('openUpdater'), 'notification tap opens the updater');
  assert.ok(appSrc.includes('<AppUpdateBanner />'), 'Home renders the update banner');
  const bannerSrc = readFileSync(join(repoRoot, 'src', 'components', 'AppUpdateBanner.tsx'), 'utf8');
  assert.ok(bannerSrc.includes('usePendingUpdateAlert'), 'banner shows only while an update is pending');
  assert.ok(bannerSrc.includes('markUpdateAlertDismissed'), 'banner dismiss marks the version dismissed');
  assert.ok(bannerSrc.includes('requestOpenUpdater'), 'banner Update action opens the updater');
  const bottomNavSrc = readFileSync(join(repoRoot, 'src', 'components', 'BottomNav.tsx'), 'utf8');
  assert.ok(bottomNavSrc.includes('usePendingUpdateAlert'), 'bottom nav reads the pending update');
  assert.ok(bottomNavSrc.includes('pendingUpdate ? 1 : null'), 'Settings tab gets a badge while an update is pending');
  const settingsViewSrc = readFileSync(join(repoRoot, 'src', 'components', 'SettingsView.tsx'), 'utf8');
  assert.ok(settingsViewSrc.includes('glueck:open-updater'), 'SettingsView handles the open-updater deep-link');
  assert.ok(settingsViewSrc.includes("setActiveCategory('about')"), 'deep-link opens the About & Version category');
  const alertSrc = readFileSync(join(repoRoot, 'src', 'shared', 'appUpdateAlert.ts'), 'utf8');
  assert.ok(alertSrc.includes('LocalNotifications'), 'alert fires a real local notification');
  assert.ok(alertSrc.includes('app_updates'), 'alert uses its own notification channel');
  assert.ok(!alertSrc.includes('sendSystemNotification'), 'alert does not reuse the lesson/payment notification path');
  assert.ok(alertSrc.includes('requestPermissions'), 'alert requests the Android 13+ notification permission');
  console.log('✅ [AU-09] Update alert fires once per version; banner + badge + notification tap wired');

  // AU-10 (X-P2-10 progress bar, 2026-12-01): the bar must appear with
  // "X MB of Y MB · N%". The card used to drop event.total and keep only
  // the asset-size lookup — when that lookup failed (rate limit, offline
  // API) the bar never rendered even though bytes counted up.
  console.log('Testing [AU-10] download progress bar — total from either source, always visible...');
  // resolveDownloadTotal: native Content-Length wins, asset size is the fallback.
  assert.equal(resolveDownloadTotal(45000000, 47000000), 45000000, 'native total wins');
  assert.equal(resolveDownloadTotal(-1, 47000000), 47000000, 'unknown native total → asset size');
  assert.equal(resolveDownloadTotal(0, 47000000), 47000000, 'zero native total → asset size');
  assert.equal(resolveDownloadTotal(null, 47000000), 47000000, 'null native total → asset size');
  assert.equal(resolveDownloadTotal(-1, null), null, 'both unknown → null');
  assert.equal(resolveDownloadTotal(-1, 0), null, 'zero asset size is not a total');
  assert.equal(resolveDownloadTotal(undefined, undefined), null);
  // computeDownloadPercent: whole-number %, never > 100, null without a total.
  assert.equal(computeDownloadPercent(8400000, 45000000), 18, '8.4 of 45 MB → 18%');
  assert.equal(computeDownloadPercent(0, 45000000), 0);
  assert.equal(computeDownloadPercent(45000000, 45000000), 100);
  assert.equal(computeDownloadPercent(50000000, 45000000), 100, 'overshoot clamps to 100');
  assert.equal(computeDownloadPercent(8400000, -1), null);
  assert.equal(computeDownloadPercent(8400000, 0), null);
  assert.equal(computeDownloadPercent(8400000, null), null);
  assert.equal(computeDownloadPercent(-5, 45000000), null);
  assert.equal(computeDownloadPercent(null, 45000000), null);
  // Card wiring: the native event total is kept, the bar always renders.
  assert.ok(cardSrc.includes('total: event.total'), 'card keeps the native event total');
  assert.ok(cardSrc.includes('resolveDownloadTotal'), 'card resolves the total from either source');
  assert.ok(cardSrc.includes('computeDownloadPercent'), 'card computes the % from bytes + total');
  assert.ok(cardSrc.includes('downloadPercent !== null'), 'card branches on known vs unknown total');
  assert.ok(cardSrc.includes('animate-pulse'), 'card shows an indeterminate bar when the total is unknown');
  assert.ok(cardSrc.includes('${downloadedLabel} / ${effectiveTotalLabel}'), 'card shows "X / Y" progress');
  // The downloading section must contain exactly one progressbar role and
  // one Cancel button — the bar is not duplicated per branch.
  const downloadingAt = cardSrc.indexOf("{phase === 'downloading' && (");
  const downloadingSection = cardSrc.slice(downloadingAt, cardSrc.indexOf("{phase === 'waiting-wifi' && (", downloadingAt));
  assert.equal(
    downloadingSection.split('role="progressbar"').length - 1,
    1,
    'exactly one progress bar in the downloading section'
  );
  assert.ok(downloadingSection.includes('handleCancelDownload'), 'Cancel stays in the downloading section');
  // Java: identity encoding keeps the Content-Length (transparent gzip
  // used to strip it, so the total came back -1 and the bar never showed).
  assert.ok(javaSrc.includes('Accept-Encoding'), 'native request sets Accept-Encoding');
  assert.ok(javaSrc.includes('"identity"'), 'native request asks for identity encoding');
  console.log('✅ [AU-10] Progress bar always shows: "X of Y · N%" when known, indeterminate + MB when not');

  // AU-11 (P2-9 Java edges + P2-10 throttle-on-error, review 2026-12-02).
  console.log('Testing [AU-11] Java updater edges + failed check must not burn the throttle...');
  // P2-10, behaviourally: a failed check retries after minutes.
  const storeG1a = fakeStorage();
  const t0G1 = 2_000_000;
  assert.equal(shouldRunUpdateCheck(t0G1, storeG1a), true, 'no previous check → run');
  markUpdateCheckErrored(t0G1, storeG1a);
  assert.equal(storeG1a.getItem(UPDATE_ALERT_LAST_CHECK_ERROR_KEY), '2000000');
  assert.equal(
    shouldRunUpdateCheck(t0G1 + 60 * 1000, storeG1a),
    false,
    '1 min after a failed check → still cooling down'
  );
  assert.equal(
    shouldRunUpdateCheck(t0G1 + UPDATE_ALERT_CHECK_ERROR_RETRY_MS, storeG1a),
    true,
    '5 min after a failed check → retry'
  );
  // A recent error still blocks even once the success gate has expired.
  const storeG1b = fakeStorage();
  markUpdateCheckRan(t0G1, storeG1b);
  markUpdateCheckErrored(t0G1 + 10 * 60 * 1000, storeG1b);
  assert.equal(
    shouldRunUpdateCheck(t0G1 + 12 * 60 * 1000, storeG1b),
    false,
    'error 2 min ago still blocks (success 12 min old is past the throttle)'
  );
  assert.equal(
    shouldRunUpdateCheck(t0G1 + 15 * 60 * 1000, storeG1b),
    true,
    'error window passed and success 15 min old → run again'
  );
  // P2-10, watcher wiring (structural pins on App.tsx): the throttle mark is
  // only written AFTER a successful check, a failed check records the
  // short retry, and parallel checks are guarded.
  const appSrc2 = readFileSync(join(repoRoot, 'src', 'App.tsx'), 'utf8');
  assert.ok(appSrc2.includes('markUpdateCheckErrored'), 'watcher records a failed check for the short retry');
  assert.ok(appSrc2.includes('checkInFlight'), 'watcher guards against parallel checks');
  assert.ok(
    appSrc2.indexOf('checkForAppUpdate(currentBuild)') <
      appSrc2.indexOf('markUpdateCheckRan()'),
    'the throttle mark is written only after the check succeeded, never before it'
  );
  // P2-9, Java edges (structural pins — no javac on this box, CI verifies
  // the compile): stale APK deleted on non-200, atomic one-download
  // guard, Activity captured once, late cancel cannot delete a finished
  // APK, and the failure path never deletes a finished APK.
  assert.ok(javaSrc.includes('AtomicBoolean'), 'one-download guard is atomic');
  assert.ok(javaSrc.includes('activeDownload.compareAndSet(null, state)'), 'guard is a single atomic check-and-set (R16-33)');
  assert.ok(javaSrc.includes('activeDownload.get()'), 'cancel path reads the atomic guard (R16-33)');
  assert.ok(javaSrc.includes('Activity activity = getActivity()'), 'progress emit captures the Activity once');
  assert.ok(javaSrc.includes('state.completed'), 'download tracks completion for the late-cancel race (R16-33)');
  assert.ok(
    javaSrc.includes('Download finished before late cancel'),
    'a cancel after the last chunk is ignored, not treated as a cancel'
  );
  assert.ok(javaSrc.includes('if (!state.completed) tempFile.delete()'), 'failure path never deletes a finished APK (R16-33)');
  // The non-200 branch deletes the stale file: the delete must sit in the
  // same branch as the HTTP-code reject.
  const non200Idx = javaSrc.indexOf('Server returned HTTP');
  assert.ok(non200Idx > 0, 'non-200 branch exists');
  assert.ok(
    javaSrc.lastIndexOf('tempFile.delete()', non200Idx) >
      javaSrc.lastIndexOf('HTTP_OK', non200Idx),
    'non-200 branch deletes the temp file, never the ready APK (R19-23)'
  );
  console.log('✅ [AU-11] Failed check retries after minutes; Java edges pinned (non-200 stale delete, atomic guard, single Activity capture, late cancel ignored)');

  // AU-12 (P2-25, 2026-12-02, Abdo: "تذكير بعد 7 أيام"): dismissing the
  // banner is not forever — one gentle reminder 7 days later. Pure
  // helpers with a fake storage + a fake clock (explicit `now`).
  console.log('Testing [AU-12] dismiss reminder — one gentle reminder after 7 days...');
  const store3 = fakeStorage();
  const T0 = 1_800_000_000_000;
  const DAY = 24 * 60 * 60 * 1000;
  assert.equal(UPDATE_ALERT_REMINDER_DELAY_MS, 7 * DAY, 'reminder delay is 7 days');
  // Fresh version: notify, not dismissed, no timestamp yet.
  assert.equal(shouldNotifyForVersion(780, store3, T0), true);
  assert.equal(isUpdateAlertDismissed(780, store3, T0), false);
  assert.equal(getUpdateAlertDismissedAt(780, store3), null);
  // Dismiss at T0: quiet, timestamp recorded.
  markUpdateAlertDismissed(780, store3, T0);
  assert.equal(isUpdateAlertDismissed(780, store3, T0), true);
  assert.equal(shouldNotifyForVersion(780, store3, T0), false);
  assert.equal(getUpdateAlertDismissedAt(780, store3), T0);
  // Still quiet 6 days later (and 1 ms before the 7-day mark).
  assert.equal(shouldNotifyForVersion(780, store3, T0 + 6 * DAY), false);
  assert.equal(isUpdateAlertDismissed(780, store3, T0 + 7 * DAY - 1), true);
  assert.equal(shouldNotifyForVersion(780, store3, T0 + 7 * DAY - 1), false);
  // At exactly 7 days the dismiss expires: the reminder is due.
  assert.equal(isUpdateAlertDismissed(780, store3, T0 + 7 * DAY), false);
  assert.equal(shouldNotifyForVersion(780, store3, T0 + 7 * DAY), true);
  // Dismiss the reminder again at T0 + 7d: quiet for another 7 days.
  markUpdateAlertDismissed(780, store3, T0 + 7 * DAY);
  assert.equal(getUpdateAlertDismissedAt(780, store3), T0 + 7 * DAY);
  assert.equal(shouldNotifyForVersion(780, store3, T0 + 13 * DAY), false);
  assert.equal(shouldNotifyForVersion(780, store3, T0 + 14 * DAY), true);
  // A notified version never re-notifies even after the reminder is due
  // (the reminder is banner-only in the normal flow).
  markUpdateAlertNotified(780, store3);
  assert.equal(shouldNotifyForVersion(780, store3, T0 + 14 * DAY), false);
  // Legacy dismiss (flag with no timestamp — recorded before this fix):
  // age unknown, so the reminder is due rather than staying silent.
  const store4 = fakeStorage();
  store4.setItem(updateAlertDismissedKey(781), '1');
  assert.equal(getUpdateAlertDismissedAt(781, store4), null);
  assert.equal(isUpdateAlertDismissed(781, store4, T0), false);
  assert.equal(shouldNotifyForVersion(781, store4, T0), true);
  // An invalid timestamp is treated the same as missing.
  store4.setItem(updateAlertDismissedKey(782), '1');
  store4.setItem(updateAlertDismissedAtKey(782), 'not-a-number');
  assert.equal(getUpdateAlertDismissedAt(782, store4), null);
  assert.equal(isUpdateAlertDismissed(782, store4, T0), false);
  // Dismissed-at keys are per-version.
  assert.ok(updateAlertDismissedAtKey(780) !== updateAlertDismissedAtKey(781), 'dismissed-at keys are per-version');
  assert.ok(updateAlertDismissedAtKey(780).includes('780'), 'dismissed-at key names the version');
  // Structural pin: the App.tsx watcher gates the pending alert on the
  // (now time-aware) dismiss check, so the reminder needs no new wiring —
  // the next throttled check re-shows the banner + badge after 7 days.
  assert.ok(appSrc.includes('isUpdateAlertDismissed'), 'watcher gates the pending alert on the dismiss check');
  console.log('✅ [AU-12] Dismiss is quiet for 7 days, then one reminder; re-dismiss restarts the clock');

  // FIX165-F (review08 P3-1): size fetch times out (null, not a wedge),
  // stale size replies are generation-guarded, Wi-Fi watch starts
  // before the size fetch, Cancel during the fetch is honoured.
  {
    let sawSignal = false;
    const hangingFetch = ((_url: string, init?: { signal?: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        sawSignal = !!init?.signal;
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      })) as never;
    const t0 = Date.now();
    assert.equal(await fetchApkAssetSize('apk-462', hangingFetch, 25), null, 'hung size fetch returns null on timeout');
    assert.ok(sawSignal, 'size fetch passes an AbortSignal');
    assert.ok(Date.now() - t0 < 5000, 'size fetch timeout is bounded');
    const card = readFileSync(join(repoRoot, 'src', 'components', 'AppUpdateCard.tsx'), 'utf8');
    assert.ok(card.includes('apkCheckGenRef'), 'stale size reply generation guard');
    assert.ok(card.includes('if (apkCheckGenRef.current === checkGen) setDownloadSizeBytes(size)'));
    const dl = card.slice(card.indexOf('handleDownloadAndInstallInner'));
    assert.ok(
      dl.indexOf('watchWifiOnlyDuringDownload') < dl.indexOf('await fetchApkAssetSize(latest.tag)'),
      'Wi-Fi watch starts before the size fetch'
    );
    assert.ok(card.includes('apkCancelRef'), 'cancel during size fetch honoured');
  }
  console.log('✅ [FIX165-F] APK size timeout + stale-size/Wi-Fi/cancel guards');

  console.log('================================================================================');
  console.log('🎉 ALL IN-APP UPDATER TESTS PASSED!');
  console.log('================================================================================');
}

runAppUpdateTests().catch((err) => {
  console.error('App updater test failed:', err);
  process.exit(1);
});
