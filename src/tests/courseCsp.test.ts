/**
 * Phase 1 — Herr Abdul-rahman portal course integration (CSP worker W4).
 *
 * Pins the Content-Security-Policy additions the portal course needs, and
 * pins the pre-existing entries so a later CSP edit cannot silently drop
 * them (additive-only rule: new hosts are appended, nothing is removed).
 *
 * - Audio host https://dme-course.pages.dev must be in BOTH media-src
 *   (playback) and connect-src (the course fetches audio for caching).
 * - Embedded video/games iframes (worker W1): frame-src must allow
 *   https://www.youtube-nocookie.com (YouTube privacy-enhanced embeds)
 *   and https://learningapps.org (LearningApps embeds).
 * - Pre-existing entries must survive: frame-src 'self' + google.com
 *   (reCAPTCHA challenge iframe), media-src 'self' blob: data:,
 *   object-src 'none', frame-ancestors 'self'.
 *
 * Also pins the teacher-APK exclusion: the course's named public assets
 * (verb-img/, voices.json) must stay in android/app/build.gradle's
 * aaptOptions.ignoreAssetsPattern so Capacitor does not ship them in the
 * teacher APK — the portal is web-only and the Learn route is hidden
 * from the teacher app. The course JS chunk and its CSS are pinned the
 * same way: vite.config.ts must emit them under the stable names
 * 'assets/course-app.js' and 'assets/course-app.css' (chunkFileNames +
 * assetFileNames + manualChunks 'course-app') and ignoreAssetsPattern
 * must exclude '!course-app.js' and '!course-app.css'; both files are
 * also listed in scripts/prune_android_web_assets.cjs as a second,
 * deterministic layer.
 *
 * Structural test (node:assert, tsx). No jsdom.
 *
 * Run: tsx src/tests/courseCsp.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');

function cspDirective(csp: string, name: string): string {
  const m = new RegExp(`(?:^|;\\s*)${name}\\s+([^;]+)`).exec(csp);
  assert.ok(m, `CSP must define ${name}`);
  return m[1];
}

function testCourseCsp(): void {
  console.log('--- [course-CSP] vercel.json allows the portal course hosts ---');
  const vercelJson = JSON.parse(readFileSync(join(repoRoot, 'vercel.json'), 'utf8'));
  const allHeaders = vercelJson.headers.flatMap((entry: any) => entry.headers || []);
  const byKey = new Map(allHeaders.map((h: any) => [h.key, h.value]));
  const csp = String(byKey.get('Content-Security-Policy') || '');
  assert.ok(csp.length > 0, 'vercel.json must define a Content-Security-Policy');

  // Audio host: playback (media-src) + fetch-for-cache (connect-src).
  const mediaSrc = cspDirective(csp, 'media-src');
  assert.ok(
    mediaSrc.includes('https://dme-course.pages.dev'),
    'media-src must allow https://dme-course.pages.dev (course audio playback)'
  );
  const connectSrc = cspDirective(csp, 'connect-src');
  assert.ok(
    connectSrc.includes('https://dme-course.pages.dev'),
    'connect-src must allow https://dme-course.pages.dev (course audio fetch for caching)'
  );

  // Embedded iframes (W1): YouTube privacy-enhanced embeds + LearningApps.
  const frameSrc = cspDirective(csp, 'frame-src');
  assert.ok(
    frameSrc.includes('https://www.youtube-nocookie.com'),
    'frame-src must allow https://www.youtube-nocookie.com (YouTube privacy-enhanced embeds)'
  );
  assert.ok(
    frameSrc.includes('https://learningapps.org'),
    'frame-src must allow https://learningapps.org (LearningApps embeds)'
  );

  // Pre-existing entries must survive the edit (additive-only).
  assert.ok(frameSrc.includes("'self'"), "frame-src must still contain 'self'");
  assert.ok(
    frameSrc.includes('https://www.google.com'),
    'frame-src must still allow https://www.google.com (reCAPTCHA challenge iframe)'
  );
  assert.ok(mediaSrc.includes("'self'"), "media-src must still contain 'self'");
  assert.ok(mediaSrc.includes('blob:'), 'media-src must still contain blob:');
  assert.ok(mediaSrc.includes('data:'), 'media-src must still contain data:');
  assert.ok(csp.includes("object-src 'none'"), "object-src must still be 'none'");
  assert.ok(csp.includes("frame-ancestors 'self'"), "frame-ancestors must still be 'self'");

  console.log('✓ [course-CSP] media/connect allow dme-course.pages.dev; frame-src allows youtube-nocookie + learningapps; pre-existing entries intact');
}

function testCourseAssetsExcludedFromApk(): void {
  console.log('--- [course-APK] course public assets excluded from the teacher APK ---');
  const buildGradle = readFileSync(join(repoRoot, 'android', 'app', 'build.gradle'), 'utf8');
  const m = /ignoreAssetsPattern\s*=\s*'([^']+)'/.exec(buildGradle);
  assert.ok(m, 'android/app/build.gradle must define aaptOptions ignoreAssetsPattern');
  const pattern = m[1];
  assert.ok(
    pattern.includes('!verb-img'),
    'ignoreAssetsPattern must exclude !verb-img (course verb images are portal-web-only)'
  );
  assert.ok(
    pattern.includes('!voices.json'),
    'ignoreAssetsPattern must exclude !voices.json (course voice manifest is portal-web-only)'
  );
  assert.ok(
    pattern.includes('!course-app.js'),
    'ignoreAssetsPattern must exclude !course-app.js (course lazy chunk is portal-web-only)'
  );
  assert.ok(
    pattern.includes('!course-app.css'),
    'ignoreAssetsPattern must exclude !course-app.css (course chunk CSS is portal-web-only)'
  );

  // Stable chunk filenames: the aapt pattern above can only match the chunk
  // by exact name, so vite must emit it as assets/course-app.js (no hash)
  // and its CSS as assets/course-app.css.
  const viteConfig = readFileSync(join(repoRoot, 'vite.config.ts'), 'utf8');
  assert.ok(
    viteConfig.includes("chunkInfo.name === 'course-app'") &&
      viteConfig.includes("'assets/course-app.js'"),
    'vite.config.ts chunkFileNames must emit the course-app chunk as assets/course-app.js (stable name, no hash)'
  );
  assert.ok(
    viteConfig.includes("assetInfo.name === 'course-app.css'") &&
      viteConfig.includes("'assets/course-app.css'"),
    'vite.config.ts assetFileNames must emit the course-app CSS as assets/course-app.css (stable name, no hash)'
  );
  assert.ok(
    /return\s+'course-app'/.test(viteConfig) &&
      viteConfig.includes("'/src/course/'"),
    "vite.config.ts manualChunks must route '/src/course/' modules into the 'course-app' chunk"
  );

  // Second layer: the CI prune script must list both files so they are
  // deleted from the synced Android assets even if the aapt pattern is
  // ever misread.
  const pruneScript = readFileSync(
    join(repoRoot, 'scripts', 'prune_android_web_assets.cjs'),
    'utf8'
  );
  assert.ok(
    pruneScript.includes("path.join('assets', 'course-app.js')"),
    'scripts/prune_android_web_assets.cjs must list assets/course-app.js as prunable'
  );
  assert.ok(
    pruneScript.includes("path.join('assets', 'course-app.css')"),
    'scripts/prune_android_web_assets.cjs must list assets/course-app.css as prunable'
  );
  console.log('✓ [course-APK] ignoreAssetsPattern excludes verb-img + voices.json + course-app.js/css from the teacher APK; vite emits the stable course-app.js/css names; prune script lists them too');
}

function testNoTeacherImportOfCourse(): void {
  console.log('--- [course-IMPORT] no teacher-app code imports the course ---');
  // The course does not exist in this tree yet (worker W1 owns the lazy
  // route); this guards the boundary now and after W1 lands: the only
  // import of the course must be the portal wrapper, never a teacher flow.
  // Until W1 lands there is nothing to import — assert the absence so a
  // stray import added by any other worker fails loudly here.
  const srcRoot = join(repoRoot, 'src');
  const hits: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        if (entry === 'tests') continue;
        walk(full);
      } else if (/\.(ts|tsx)$/.test(entry)) {
        const text = readFileSync(full, 'utf8');
        if (/from\s+['"]\.\.\/course\/CourseApp['"]/.test(text)) hits.push(full);
      }
    }
  };
  walk(srcRoot);
  assert.deepEqual(hits, [], `no src file outside the portal wrapper may import ../course/CourseApp (got: ${hits.join(', ')})`);
  console.log('✓ [course-IMPORT] no teacher-app code path imports ../course/CourseApp');
}

function runCourseCspTests(): void {
  console.log('================================================================================');
  console.log('TEST SUITE: PHASE 1 COURSE CSP + APK EXCLUSION (W4)');
  console.log('================================================================================');
  testCourseCsp();
  testCourseAssetsExcludedFromApk();
  testNoTeacherImportOfCourse();
  console.log('================================================================================');
  console.log('🎉 ALL COURSE-CSP TESTS PASSED!');
  console.log('================================================================================');
}

runCourseCspTests();
