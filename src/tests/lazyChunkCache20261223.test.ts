/**
 * Lazy chunk caching (2026-12-23): Abdo — every page loads separately
 * long, not cached, reloads every entry.
 *
 * Cause pinned here: Capacitor's WebViewLocalServer serves bundled /
 * OTA files (https://localhost/assets/<name>-<hash>.js, read from the
 * APK or the Capgo OTA bundle dir — local files, never network/blob)
 * with `Cache-Control: no-cache` and no validators, and public/sw.js
 * cached nothing, so no HTTP/code cache persisted across launches;
 * each launch the first tap on a tab re-fetched + re-parsed its
 * React.lazy chunk (Schedule 219 KB, Students 234 KB, Worship 306 KB,
 * Settings 543 KB, Reports 605 KB, Lernstudio 766 KB, HodHub 869 KB,
 * Finance 1.52 MB in the 2026-12-23 dist; entry main ~11.25 MB).
 * Within a session React.lazy + the ES module map already cache, so
 * re-entry cost there is remount/recompute, not refetch. On Vercel
 * the same hashed assets already carry immutable 1y headers.
 *
 * Fix: sw.js cache-firsts ONLY content-hashed /assets/<name>-<hash>
 * .(js|css) (immutable by construction), never index/sw/manifest/API,
 * synthesises an immutable header so the WebView HTTP/V8 code cache
 * may retain parsed chunks, and purges older build caches on
 * activate (per-build stamp from vite.config) so storage stays
 * bounded to ~one build. Complements idleTabPrefetch (warm-up) and
 * tabKeepAlive (remount) from the same 2026-12-23 round.
 *
 * Run: tsx src/tests/lazyChunkCache20261223.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks += 1;
  console.log(`ok - ${name}`);
};

// The exact matcher shipped in public/sw.js.
const HASHED_ASSET_PATH_RE = /^\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.(?:js|css)$/;

check('hashed-asset matcher accepts only versioned js/css assets', () => {
  assert.ok(HASHED_ASSET_PATH_RE.test('/assets/FinanceView-22GhVbZM.js'));
  assert.ok(HASHED_ASSET_PATH_RE.test('/assets/index-CBupdyC4.css'));
  assert.ok(HASHED_ASSET_PATH_RE.test('/assets/driver.js-DBEDlzZA.js'));
  assert.ok(!HASHED_ASSET_PATH_RE.test('/index.html'));
  assert.ok(!HASHED_ASSET_PATH_RE.test('/sw.js'));
  assert.ok(!HASHED_ASSET_PATH_RE.test('/manifest.webmanifest'));
  assert.ok(!HASHED_ASSET_PATH_RE.test('/assets/games/game_stage.webp'));
  assert.ok(!HASHED_ASSET_PATH_RE.test('/assets/main.js'), 'unhashed js never cached');
  assert.ok(!HASHED_ASSET_PATH_RE.test('/api/mcp'));
  assert.ok(!HASHED_ASSET_PATH_RE.test('/ota/bundle.zip'));
});

check('sw.js cache-firsts hashed assets only, purges old builds', () => {
  const sw = read('public/sw.js');
  assert.ok(
    sw.includes(String(HASHED_ASSET_PATH_RE)),
    'shipped matcher is the tested matcher',
  );
  assert.ok(sw.includes("addEventListener('fetch'"), 'fetch handler present');
  assert.ok(sw.includes("request.method !== 'GET'"), 'non-GET untouched');
  assert.ok(sw.includes('url.origin !== self.location.origin'), 'cross-origin untouched');
  assert.ok(sw.includes('caches.open(ASSET_CACHE)'), 'asset cache opened');
  assert.ok(sw.includes('cache.match(request)'), 'cache-first lookup');
  assert.ok(sw.includes('max-age=31536000, immutable'), 'immutable header synthesised');
  assert.ok(sw.includes('__GLUCK_BUILD__'), 'per-build cache stamp placeholder');
  assert.ok(sw.includes("name.startsWith('gluck-assets-')"), 'old build caches purged');
  assert.ok(sw.includes('notificationclick'), 'notification behaviour kept');
  assert.ok(!/cache\.put\([^)]*index\.html/.test(sw), 'index.html never stored');
});

check('vite stamps the SW build id and chunks stay hashed', () => {
  const vite = read('vite.config.ts');
  assert.ok(vite.includes('stampServiceWorkerBuildPlugin'), 'stamp plugin present');
  assert.ok(vite.includes("'assets/[name]-[hash].js'"), 'hashed chunk filenames');
  assert.ok(vite.includes('stampServiceWorkerBuildPlugin('), 'stamp plugin wired');
  const vercel = read('vercel.json');
  assert.ok(vercel.includes('max-age=31536000, immutable'), 'web assets immutable');
});

check('main tabs are module-level lazy (in-session module cache)', () => {
  const app = read('src/App.tsx');
  for (const name of ['ScheduleView', 'StudentsView', 'FinanceView', 'ReportsView', 'SettingsView']) {
    assert.ok(
      new RegExp(`const ${name} = React\\.lazy\\(`).test(app),
      `${name} lazy factory is module-level, resolved once per session`,
    );
  }
});

console.log(`lazyChunkCache20261223: ${checks} checks passed`);
