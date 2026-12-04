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
 * APK-size work (2026-12-04, Option A + B): the same two layers also
 * exclude the course-only images (32 files in apk-502 + the 2 emoji
 * 23f1/270f — all referenced only from src/course/*, hashed vite
 * names matched by basename prefix) and the dead game image
 * magic_chest_closed.webp (unreferenced; source deleted). The prune
 * script derives the image prefixes from the course source dirs
 * (src/course/img/, src/course/emo/, src/course/logo.png) with
 * t-day.jpg kept (teacher dashboard image); a guard below fails if
 * any teacher-app code ever references a dead course image.
 *
 * Structural test (node:assert, tsx). No jsdom.
 *
 * Run: tsx src/tests/courseCsp.test.ts
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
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

  // APK size (Option A + B, 2026-12-04): the course-only images are
  // hashed vite assets, so the aapt layer matches them by basename
  // wildcard (same fnmatch-style `*` as the existing !*.scc / !*~).
  // t-day is intentionally NOT listed (teacher dashboard image).
  const courseImagePatterns = [
    '!scene-meet-*.jpg',
    '!scene-family-*.png',
    '!scene-food-*.png',
    '!t-morning-*.jpg',
    '!t-evening-*.jpg',
    '!t-col-*.jpg',
    '!t-food-*.png',
    '!logo-*.png',
    '!1f*.png',
    '!23f1-*.png',
    '!270f-*.png',
    '!magic_chest_closed.webp',
  ];
  for (const entry of courseImagePatterns) {
    assert.ok(
      pattern.includes(entry),
      `ignoreAssetsPattern must exclude ${entry} (course-only / dead image, portal-web-only or unreferenced)`
    );
  }
  assert.ok(
    !pattern.includes('!t-day'),
    'ignoreAssetsPattern must NOT exclude t-day (teacher dashboard image stays in the APK)'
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
  assert.ok(
    pruneScript.includes("path.join('assets', 'games', 'magic_chest_closed.webp')"),
    'scripts/prune_android_web_assets.cjs must list assets/games/magic_chest_closed.webp as prunable (dead game art — keeps it out even if the generator recreates it)'
  );
  console.log('✓ [course-APK] ignoreAssetsPattern excludes verb-img + voices.json + course-app.js/css from the teacher APK; vite emits the stable course-app.js/css names; prune script lists them too');
}

function testCourseImagesExcludedFromApk(): void {
  console.log('--- [course-IMG] course-only images pruned from the teacher APK ---');
  const require = createRequire(import.meta.url);
  const pruneModule = require(join(repoRoot, 'scripts', 'prune_android_web_assets.cjs'));
  const { pruneAndroidWebAssets, COURSE_IMAGE_BASENAME_PREFIXES } = pruneModule;
  assert.ok(
    Array.isArray(COURSE_IMAGE_BASENAME_PREFIXES) && COURSE_IMAGE_BASENAME_PREFIXES.length > 0,
    'prune script must export the derived COURSE_IMAGE_BASENAME_PREFIXES'
  );
  // t-day.jpg is kept (teacher dashboard image) — its prefix must never
  // be derived.
  assert.ok(
    !COURSE_IMAGE_BASENAME_PREFIXES.some((p: string) => p.startsWith('t-day')),
    'prune prefixes must not include t-day (teacher dashboard image stays in the APK)'
  );
  for (const prefix of ['scene-meet-', 't-morning-', 't-col-blau-', 't-food-apfel-', 'logo-', '1f648-', '23f1-', '270f-']) {
    assert.ok(
      COURSE_IMAGE_BASENAME_PREFIXES.includes(prefix),
      `prune prefixes must include ${prefix} (derived from the course source images)`
    );
  }

  // Behavioural proof: run the real prune against a fixture mimicking
  // the synced Android assets (hashed vite names, synthetic hashes).
  const fixture = mkdtempSync(join(tmpdir(), 'prune-course-'));
  try {
    const removed = [
      'assets/scene-meet-ABC1234.jpg',
      'assets/scene-family-DEF5678.png',
      'assets/scene-food--GHI9012.png',
      'assets/t-morning-JKL3456.jpg',
      'assets/t-evening-MNO7890.jpg',
      'assets/t-col-blau-PQR1234.jpg',
      'assets/t-food-apfel-STU5678.png',
      'assets/logo-VWX9012.png',
      'assets/1f648-YZA3456.png',
      'assets/1f468-200d-1f469-200d-1f467-BCD7890.png',
      'assets/23f1-EFG1234.png',
      'assets/270f-HIJ5678.png',
      'assets/games/magic_chest_closed.webp',
    ];
    const kept = [
      'assets/t-day-KLM9012.jpg',
      'assets/main-NOP3456.js',
      'assets/teacher-crest-logo.webp',
      'assets/games/magic_chest_open.webp',
    ];
    for (const rel of [...removed, ...kept]) {
      const full = join(fixture, rel);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, 'x');
    }
    const result = pruneAndroidWebAssets(fixture);
    assert.ok(result.removedCount >= removed.length, `prune must remove at least the ${removed.length} fixture course/dead files (got ${result.removedCount})`);
    for (const rel of removed) {
      assert.ok(!existsSync(join(fixture, rel)), `prune must remove ${rel} from the Android assets`);
    }
    for (const rel of kept) {
      assert.ok(existsSync(join(fixture, rel)), `prune must keep ${rel} in the Android assets`);
    }
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }

  // Dead-reference guard: no teacher-app code (anything under src/
  // outside src/course/ and src/tests/) may reference a dead course
  // image — if it ever does, the image is live and must be un-pruned.
  const deadStems = [
    'scene-meet', 'scene-family', 'scene-food',
    't-morning', 't-evening', 't-col-', 't-food-',
    'course/emo', 'course/img', './logo.png',
    'magic_chest_closed',
    '1f648', '1f468-200d-1f469-200d-1f467', '1f30d', '1f441', '1f44b',
    '1f4a1', '1f4c5', '1f522', '1f467', '1f51f', '1f466', '1f3a8',
    '1f3e0', '1f50a', '23f1', '270f',
  ];
  const srcRoot = join(repoRoot, 'src');
  const hits: string[] = [];
  const walkSrc = (dir: string): void => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        if (entry === 'tests' || entry === 'course') continue;
        walkSrc(full);
      } else if (/\.(ts|tsx)$/.test(entry)) {
        const text = readFileSync(full, 'utf8');
        for (const stem of deadStems) {
          if (text.includes(stem)) hits.push(`${full} mentions ${stem}`);
        }
      }
    }
  };
  walkSrc(srcRoot);
  assert.deepEqual(hits, [], `no teacher-app code may reference a dead course image (got: ${hits.join('; ')})`);

  // The dead game image source is gone (deleted); the generator script
  // can recreate it on demand, and the prune entry keeps it out of the
  // APK if it ever comes back.
  assert.ok(
    !existsSync(join(repoRoot, 'public', 'assets', 'games', 'magic_chest_closed.webp')),
    'public/assets/games/magic_chest_closed.webp must not exist (dead game art, source deleted)'
  );
  console.log('✓ [course-IMG] prune removes the hashed course images + dead chest from a fixture, keeps t-day + live files, and no teacher code references a dead course image');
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
  testCourseImagesExcludedFromApk();
  testNoTeacherImportOfCourse();
  console.log('================================================================================');
  console.log('🎉 ALL COURSE-CSP TESTS PASSED!');
  console.log('================================================================================');
}

runCourseCspTests();
