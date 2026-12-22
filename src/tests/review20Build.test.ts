/**
 * Review 20 (build/config/electron): CSP must allow the Quran hosts and
 * the three inline pre-paint scripts (by exact sha256 hash, never
 * 'unsafe-inline'), Electron must not trust localhost when packaged and
 * must gate device permissions, APK/OTA asset pruning must not delete
 * referenced icons, the build number must not come from publish-ota's
 * run counter, and the test-coverage guard must prove execution.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { wirePrintWindow } from '../utils/printWindow';

const require = createRequire(import.meta.url);
let n = 0;
const check = (name: string, fn: () => void) => {
  fn();
  n += 1;
  console.log(`ok ${n} - ${name}`);
};
const read = (p: string) => readFileSync(p, 'utf8');

const vercel = JSON.parse(read('vercel.json'));
const csp: string = vercel.headers
  .flatMap((b: any) => b.headers)
  .find((h: any) => h.key === 'Content-Security-Policy').value;
const directive = (name: string) =>
  csp.split(';').map((s) => s.trim()).find((s) => s.startsWith(name + ' ')) || '';

check('CSP connect-src allows Quran text API, media-src allows ayah audio CDN', () => {
  assert.ok(directive('connect-src').includes('https://api.alquran.cloud'));
  assert.ok(directive('media-src').includes('https://cdn.islamic.network'));
});

check('CSP script-src carries exact sha256 hashes of all inline index.html scripts', () => {
  const html = read('index.html');
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  // 2026-12-22 boot watchdog is the third inline script; the loop
  // below hash-pins every one of them against script-src.
  assert.equal(inline.length, 3, 'expected the zoom + theme + boot-watchdog inline scripts');
  for (const body of inline) {
    const hash = 'sha256-' + createHash('sha256').update(body).digest('base64');
    assert.ok(
      directive('script-src').includes(`'${hash}'`),
      `script-src missing hash for inline script (recompute after editing index.html): ${hash}`,
    );
  }
  assert.ok(!directive('script-src').includes("'unsafe-inline'"));
});

check('vercel redirects /server.cjs away (not served as a static file)', () => {
  const sources = (vercel.redirects || []).map((r: any) => r.source);
  assert.ok(sources.includes('/server.cjs'));
  assert.ok(sources.includes('/server.cjs.map'));
});

check('Electron: localhost trust is unpackaged-dev only, permissions are gated', () => {
  const main = read('electron/main.cjs');
  const devFn = /function isLocalDevUrl\(rawUrl\) \{([\s\S]*?)\n\}/.exec(main);
  assert.ok(devFn, 'isLocalDevUrl present');
  assert.ok(devFn![1].includes('if (app.isPackaged) return false;'));
  assert.ok(main.includes('setPermissionRequestHandler'));
  assert.ok(main.includes('setPermissionCheckHandler'));
  assert.ok(main.includes("'clipboard-read'") && main.includes("'fullscreen'"));
});

check('electron-builder files exclude server bundle and OTA zip', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.build.files.includes('!dist/server.cjs'));
  assert.ok(pkg.build.files.includes('!dist/ota/**'));
});

check('APK keeps referenced icons/crest: gradle pattern + prune list agree', () => {
  const gradle = read('android/app/build.gradle');
  const pattern = /ignoreAssetsPattern\s*=\s*'([^']+)'/.exec(gradle)![1];
  for (const kept of ['icon.png', 'pwa-512x512.png', 'teacher-crest-logo.png']) {
    assert.ok(!pattern.includes('!' + kept), `aapt must not drop ${kept}`);
  }
  const prune = require('../../scripts/prune_android_web_assets.cjs');
  const prunable: string[] = prune.PRUNABLE_FILES.map((f: string) => f.split(/[\\/]/).join('/'));
  for (const kept of ['icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'assets/brand/teacher-crest-logo.png']) {
    assert.ok(!prunable.includes(kept), `prune must keep ${kept}`);
  }
  // Dead weight still pruned.
  for (const dead of ['logo.png', 'pwa-maskable-512x512.png', 'apple-touch-icon.png', 'server.cjs']) {
    assert.ok(prunable.includes(dead), `prune must still drop ${dead}`);
  }
});

check('OTA bundle skips Android-unused logo/PWA assets but keeps pwa-192', () => {
  const ota = read('scripts/make-ota-bundle.mjs');
  for (const skipped of ['logo.png', 'pwa-maskable-512x512.png', 'apple-touch-icon.png']) {
    assert.ok(ota.includes(`rel === '${skipped}'`), `OTA SKIP missing ${skipped}`);
  }
  assert.ok(!ota.includes("rel === 'pwa-192x192.png'"), 'pwa-192 is MediaSession artwork, keep in OTA');
  assert.ok(!ota.includes("rel === 'icon.png'"));
});

check('vite build number: run counter only from the APK workflow', () => {
  const vite = read('vite.config.ts');
  assert.ok(vite.includes("process.env.GITHUB_WORKFLOW === 'Build Android APK'"));
  assert.ok(vite.includes('process.env.APP_BUILD_NUMBER'));
});

check('package.json pins engines/packageManager and test chain runs games-qa + telegram', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.engines?.node, '22.x');
  assert.match(pkg.packageManager || '', /^npm@/);
  assert.equal(pkg.scripts['test:telegram'], 'python3 scripts/test_telegram_mirror.py');
  const commands = pkg.scripts.test.split('&&').map((c: string) => c.trim());
  assert.equal(commands.filter((c: string) => c === 'npm run test:games-qa').length, 1);
  assert.equal(commands.filter((c: string) => c === 'npm run test:telegram').length, 1);
  assert.ok(commands.includes('tsx src/tests/review20Build.test.ts'));
});

check('coverage guard passes and proves exact execution (no substring pass)', () => {
  const out = execFileSync('node', ['scripts/check_test_coverage.cjs'], { encoding: 'utf8' });
  assert.match(out, /executed exactly once/);
  const guard = read('scripts/check_test_coverage.cjs');
  assert.ok(!guard.includes("testScript.includes(`src/tests/"), 'substring check must be gone');
});

check('hlc suite has no fake PASS lines', () => {
  const hlc = read('src/tests/hlcAndBackpressure.test.ts');
  assert.ok(!hlc.includes('retransmission protocol verified'));
  assert.ok(!hlc.includes('chunking verified'));
  assert.ok(!hlc.includes('recovery simulation verified'));
  assert.ok(hlc.includes('assessChunkedResponseCompleteness'));
  assert.ok(hlc.includes('splitDeltaByEntityType'));
});

check('CSP connect-src covers every client fetch host (AI/fonts/ping/OTA)', () => {
  const connect = directive('connect-src');
  for (const host of [
    'https://firebasevertexai.googleapis.com', // Firebase AI (GoogleAIBackend)
    'https://fonts.googleapis.com', // report-card font CSS fetch
    'https://fonts.gstatic.com', // report-card font file fetch
    'https://connectivitycheck.gstatic.com', // network ping
    'https://1.1.1.1', // network ping
    'https://dns.google', // network ping
    'https://github.com', // OTA manifest asset
    'https://api.github.com', // OTA/APK fallback
    'https://gluck-froh-und-n-br5l.vercel.app', // homework API / OTA fallback
    'https://firestore.googleapis.com',
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
    'https://www.googleapis.com', // Calendar
    'https://api.alquran.cloud',
    'https://er4-race.er4-mgr.workers.dev',
    'https://0.peerjs.com',
    'wss://0.peerjs.com',
  ]) {
    assert.ok(connect.includes(host), `connect-src missing ${host}`);
  }
  assert.ok(
    directive('frame-src').includes('https://glueck-c8621.firebaseapp.com'),
    'frame-src must allow the Firebase Auth handler iframe',
  );
});

check('Electron permission logic: camera-only media, clipboard/fullscreen for app page', () => {
  const main = read('electron/main.cjs');
  const start = main.indexOf('const ALLOWED_PERMISSIONS');
  const end = main.indexOf('session.defaultSession.setPermissionRequestHandler');
  assert.ok(start > 0 && end > start, 'permission block found');
  const block = main.slice(start, end).replace(
    /const isAppPermissionRequest[\s\S]*?;\n/,
    '',
  );
  const isAllowed = new Function(`${block}; return isAllowedPermission;`)();
  assert.equal(isAllowed('media', { mediaTypes: ['video'] }), true, 'camera allowed');
  assert.equal(isAllowed('media', { mediaTypes: ['audio'] }), true, 'mic-only allowed (Boody voice)');
  assert.equal(isAllowed('media', { mediaTypes: ['video', 'audio'] }), false, 'camera+mic denied');
  assert.equal(isAllowed('media', {}), false, 'unknown media denied');
  assert.equal(isAllowed('clipboard-read', {}), true);
  assert.equal(isAllowed('fullscreen', {}), true);
  assert.equal(isAllowed('notifications', {}), true);
  assert.equal(isAllowed('geolocation', {}), false);
  assert.equal(isAllowed('display-capture', {}), false);
});

check('print documents carry no inline script/handlers (CSP would block them)', () => {
  for (const f of [
    'src/utils/weeklyPlanPrintUtils.ts',
    'src/utils/printComplaintUtils.ts',
    'src/utils/printObservationUtils.ts',
    'src/services/schoolScheduleExportService.ts',
    'src/services/downloadedFilesService.ts',
    'src/components/DetailedStaffAttendanceModal.tsx',
  ]) {
    const s = read(f);
    assert.ok(!s.includes('onclick="window.'), `${f}: inline onclick left`);
    assert.ok(!s.includes('onload="window.'), `${f}: inline onload left`);
    assert.ok(!/<script>\s*window\.onload/.test(s), `${f}: inline print script left`);
    assert.ok(s.includes('wirePrintWindow('), `${f}: opener must wire the print window`);
  }
});

// Behavioural: wirePrintWindow actually prints, wires buttons, closes.
{
  const listeners: Record<string, Array<() => void>> = {};
  const buttonListeners: Record<string, () => void> = {};
  let prints = 0;
  let closes = 0;
  const fakeButton = (action: string) => ({
    dataset: { printAction: action },
    classList: { contains: () => false },
    addEventListener: (_t: string, fn: () => void) => { buttonListeners[action] = fn; },
  });
  wirePrintWindow(
    {
      document: {
        readyState: 'complete',
        body: { dataset: { printAuto: 'true', printCloseAfter: 'true' } },
        querySelectorAll: () => [fakeButton('print'), fakeButton('close')],
      },
      focus: () => {},
      print: () => { prints += 1; },
      close: () => { closes += 1; },
      addEventListener: (t: string, fn: () => void) => { (listeners[t] ||= []).push(fn); },
    } as any,
    { delayMs: 1 },
  );
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(prints, 1, 'auto-print fired from opener');
  buttonListeners.print();
  assert.equal(prints, 2, 'print button wired');
  listeners.afterprint.forEach((fn) => fn());
  assert.equal(closes, 1, 'close-after-print wired');
  buttonListeners.close();
  assert.equal(closes, 2, 'close button wired');
  n += 1;
  console.log(`ok ${n} - wirePrintWindow behaviour (auto-print/buttons/close)`);
}


check('CSP mirrors: vercel == server.ts == build meta (mod frame-ancestors), release-assets allowed', () => {
  assert.ok(directive('connect-src').includes('https://release-assets.githubusercontent.com'),
    'OTA bundle download redirects github.com -> release-assets; connect-src must allow it');
  const server = read('server.ts');
  const serverCsp = /setHeader\('Content-Security-Policy',\s*"([^"]+)"\)/.exec(server)![1];
  assert.equal(serverCsp, csp, 'server.ts CSP must mirror vercel.json exactly');
  const vite = read('vite.config.ts');
  const metaCsp = /const META_CSP =\s*"([^"]+)"/.exec(vite)![1];
  assert.equal(metaCsp, csp.replace("frame-ancestors 'self'; ", ''),
    'build-time meta CSP (Android/Electron) must mirror vercel minus frame-ancestors');
  assert.ok(vite.includes("apply: 'build'"), 'meta CSP is build-only so dev/HMR still works');
  assert.ok(vite.includes('http-equiv="Content-Security-Policy"'));
});

check('cache headers: hashed assets immutable, entry/sw/manifest no-cache (vercel + server)', () => {
  const bySource = new Map(vercel.headers.map((b: any) => [b.source,
    Object.fromEntries(b.headers.map((h: any) => [h.key, h.value]))]));
  assert.match(bySource.get('/assets/(.*).js')['Cache-Control'], /immutable/);
  assert.match(bySource.get('/assets/(.*).css')['Cache-Control'], /immutable/);
  for (const src of ['/index.html', '/sw.js', '/manifest.webmanifest']) {
    assert.equal(bySource.get(src)['Cache-Control'], 'no-cache', src);
  }
  const server = read('server.ts');
  assert.ok(server.includes('max-age=31536000, immutable'));
  assert.ok(server.includes("app.get(['/server.cjs', '/server.cjs.map']"),
    'self-hosted server must not serve its own bundle from dist');
});

check('dist/server.cjs does not statically require the vite devDependency', () => {
  const server = read('server.ts');
  assert.ok(!/^import .* from 'vite';/m.test(server), 'static vite import breaks prod-only install');
  assert.ok(server.includes("await import('vite')"), 'vite loaded lazily in the dev branch only');
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.devDependencies.vite && !pkg.dependencies.vite);
});

check('dead public assets stripped from dist/OTA/APK/Electron', () => {
  const vite = read('vite.config.ts');
  for (const dead of ['logo.svg', 'alsunLogo.svg', 'asset_provenance.json']) {
    assert.ok(vite.includes(dead), `vite strip list missing ${dead}`);
  }
  const ota = read('scripts/make-ota-bundle.mjs');
  assert.ok(ota.includes("rel === 'alsunLogo.svg'"));
  assert.ok(ota.includes("rel === 'assets/games/asset_provenance.json'"));
  const pkg = JSON.parse(read('package.json'));
  for (const excl of ['!dist/logo.svg', '!dist/alsunLogo.svg', '!dist/assets/games/asset_provenance.json']) {
    assert.ok(pkg.build.files.includes(excl), `electron-builder files missing ${excl}`);
  }
  // APK #688: verify script must not require stripped provenance in
  // dist/android (only in source public/), else Build Web fails.
  const verify = read('scripts/verify_no_aistudio_attachments.cjs');
  assert.ok(verify.includes("f !== 'asset_provenance.json'"), 'verify must exclude provenance from build outputs');
  assert.ok(verify.includes('BUILD_GAME_FILES'), 'verify build/android checks use BUILD_GAME_FILES');
});


check('Electron: GPU flags, atomic vault, bounded bodies, load failure, notification hang', () => {
  const main = read('electron/main.cjs');
  assert.ok(!main.includes("appendSwitch('ignore-gpu-blocklist')"), 'must respect GPU blocklist');
  assert.ok(main.includes('GLUCK_DISABLE_GPU'));
  assert.ok(main.includes("process.platform === 'linux'"), 'VAAPI/Ozone gated to Linux');
  assert.ok(main.includes('setAppUserModelId'));
  // Atomic vault: both saves go through tmp+fsync+rename, no direct write.
  assert.ok(main.includes('writeVaultFileAtomic(vaultPath, encryptedBuf)'));
  assert.ok(main.includes('writeVaultFileAtomic(getZoomEncryptedVaultPath(), encryptedBuf)'));
  assert.ok(main.includes('fs.renameSync(tmpPath, vaultPath)'));
  assert.ok(!/writeFileSync\((vaultPath|getZoomEncryptedVaultPath\(\))/.test(main));
  // Bounded upstream bodies on both Grain and Zoom paths.
  assert.ok(main.includes('readBoundedResponseText(response)'));
  assert.ok(main.includes('readBoundedResponseText(resp)'));
  assert.equal(main.split('await response.text()').length - 1, 1, 'only the bounded helper fallback may call .text()');
  assert.ok(!main.includes('await resp.text()'));
  assert.ok(main.includes('RESPONSE_TOO_LARGE'));
  // Load failure surfaces instead of a hidden window; show fallback exists.
  assert.ok(main.includes("on('did-fail-load'"));
  assert.ok(main.includes('setTimeout(showMainWindow, 10000)'));
  // serviceWorker.ready bound so the Notification fallback can run on file://.
  assert.ok(main.includes('__gluckReadyBounded'));
  assert.ok(main.includes('serviceWorker.ready timeout'));
});

check('FIX165-F: Electron win icon exists, OTA skips it, firebase.json targets named DB', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.build.win.icon, 'public/icon.ico');
  // Binary icon.ico cannot ride the text-only connector push; it is
  // generated from icon.png by scripts/ensure_icon_ico.cjs (prepare).
  execFileSync('node', ['scripts/ensure_icon_ico.cjs'], { encoding: 'utf8' });
  const ico = readFileSync('public/icon.ico');
  assert.ok(ico.length > 1000, 'icon.ico is a real file');
  assert.equal(ico.readUInt16LE(0), 0, 'ICO reserved field');
  assert.equal(ico.readUInt16LE(2), 1, 'ICO type = icon');
  assert.ok(ico.readUInt16LE(4) >= 1, 'ICO has entries');
  const ota = read('scripts/make-ota-bundle.mjs');
  assert.ok(ota.includes("rel === 'icon.ico'"), 'OTA bundle skips Windows icon');
  const fb = JSON.parse(read('firebase.json'));
  assert.ok(Array.isArray(fb.firestore), 'firebase.json firestore is a database array');
  const cfg = read('src/shared/firebaseConfig.ts');
  const dbId = cfg.match(/firestoreDatabaseId:\s*'([^']+)'/)?.[1];
  assert.ok(dbId, 'named database id in firebaseConfig');
  assert.equal(fb.firestore[0].database, dbId, 'firebase.json deploys rules to the named database the app uses');
});

console.log(`review20Build: ${n} checks passed`);
