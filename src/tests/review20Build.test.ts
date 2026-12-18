/**
 * Review 20 (build/config/electron): CSP must allow the Quran hosts and
 * the two inline pre-paint scripts (by exact sha256 hash, never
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

check('CSP script-src carries exact sha256 hashes of both inline index.html scripts', () => {
  const html = read('index.html');
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(inline.length, 2, 'expected the zoom + theme inline scripts');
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
  assert.equal(isAllowed('media', { mediaTypes: ['audio'] }), false, 'mic denied');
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

console.log(`review20Build: ${n} checks passed`);
