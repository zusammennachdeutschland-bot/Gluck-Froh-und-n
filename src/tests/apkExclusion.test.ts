/**
 * APK exclusion + CSP baseline pins (replaces src/tests/courseCsp.test.ts).
 *
 * The in-app Herr Abdul-rahman course was REMOVED 2026-12-04 (Abdo:
 * "شيله خالص بقا" — the course opens in the browser instead). This file
 * keeps the NON-course pins the old courseCsp test carried, so the
 * removal cannot silently drop them:
 *
 * - CSP baseline: the pre-existing entries must survive (frame-src
 *   'self' + google.com for the reCAPTCHA iframe, media-src 'self'
 *   blob: data:, object-src 'none', frame-ancestors 'self') — and the
 *   removed course hosts (dme-course.pages.dev, youtube-nocookie,
 *   learningapps.org) must NOT come back.
 * - APK exclusion: android/app/build.gradle's ignoreAssetsPattern must
 *   still exclude the dead game image magic_chest_closed.webp, and must
 *   NOT contain any course entry anymore (!verb-img, !voices.json,
 *   !course-app.js/css, !scene-*, !t-*, !logo-*.png, !1f*.png, ...).
 * - vite.config.ts must not emit (or route anything into) a
 *   'course-app' chunk anymore.
 * - scripts/prune_android_web_assets.cjs must still list the dead chest
 *   as prunable, and must not list course-app.js/css or export the
 *   course-image prefix derivation anymore.
 * - Behavioural proof: the real prune removes the chest from a fixture
 *   and keeps live files.
 * - Removal guard: no src file (outside src/tests/) imports from a
 *   course/ path anymore.
 *
 * Structural test (node:assert, tsx). No jsdom.
 *
 * Run: tsx src/tests/apkExclusion.test.ts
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

function testCspBaseline(): void {
  console.log('--- [apk-CSP] vercel.json CSP baseline (no course hosts) ---');
  const vercelJson = JSON.parse(readFileSync(join(repoRoot, 'vercel.json'), 'utf8'));
  const allHeaders = vercelJson.headers.flatMap((entry: any) => entry.headers || []);
  const byKey = new Map(allHeaders.map((h: any) => [h.key, h.value]));
  const csp = String(byKey.get('Content-Security-Policy') || '');
  assert.ok(csp.length > 0, 'vercel.json must define a Content-Security-Policy');

  // The removed course hosts must not come back.
  // youtube-nocookie re-added S8-138 for in-app recording player
  for (const host of ['dme-course.pages.dev', 'learningapps.org']) {
    assert.ok(!csp.includes(host), `CSP must not contain the removed course host ${host}`);
  }

  // Pre-existing entries must survive (additive-only rule).
  const frameSrc = cspDirective(csp, 'frame-src');
  const mediaSrc = cspDirective(csp, 'media-src');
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

  console.log('✓ [apk-CSP] CSP baseline intact, no course hosts');
}

function testApkExclusion(): void {
  console.log('--- [apk-EXCL] teacher APK exclusion (dead chest only) ---');
  const buildGradle = readFileSync(join(repoRoot, 'android', 'app', 'build.gradle'), 'utf8');
  const m = /ignoreAssetsPattern\s*=\s*'([^']+)'/.exec(buildGradle);
  assert.ok(m, 'android/app/build.gradle must define aaptOptions ignoreAssetsPattern');
  const pattern = m[1];
  assert.ok(
    pattern.includes('!magic_chest_closed.webp'),
    'ignoreAssetsPattern must still exclude !magic_chest_closed.webp (dead game art)'
  );
  // No course entry may survive the removal.
  for (const entry of [
    '!verb-img', '!voices.json', '!course-app.js', '!course-app.css',
    '!scene-meet-', '!scene-family-', '!scene-food-',
    '!t-morning-', '!t-evening-', '!t-col-', '!t-food-',
    '!logo-*.png', '!1f*.png', '!23f1-', '!270f-', '!t-day-'
  ]) {
    assert.ok(!pattern.includes(entry), `ignoreAssetsPattern must not contain the removed course entry ${entry}`);
  }

  // vite must not emit or route a 'course-app' chunk anymore.
  const viteConfig = readFileSync(join(repoRoot, 'vite.config.ts'), 'utf8');
  assert.ok(!viteConfig.includes('course-app'), 'vite.config.ts must not mention course-app anymore');
  assert.ok(!viteConfig.includes('/src/course/'), 'vite.config.ts must not route /src/course/ anymore');

  // The prune script keeps the chest entry, drops the course entries.
  const pruneScript = readFileSync(
    join(repoRoot, 'scripts', 'prune_android_web_assets.cjs'),
    'utf8'
  );
  assert.ok(
    pruneScript.includes("path.join('assets', 'games', 'magic_chest_closed.webp')"),
    'scripts/prune_android_web_assets.cjs must list assets/games/magic_chest_closed.webp as prunable (dead game art — keeps it out even if the generator recreates it)'
  );
  assert.ok(
    !pruneScript.includes("path.join('assets', 'course-app.js')"),
    'prune script must not list assets/course-app.js anymore'
  );
  assert.ok(
    !pruneScript.includes("path.join('assets', 'course-app.css')"),
    'prune script must not list assets/course-app.css anymore'
  );
  assert.ok(
    !pruneScript.includes('COURSE_IMAGE_BASENAME_PREFIXES'),
    'prune script must not export the course-image prefix derivation anymore'
  );
  console.log('✓ [apk-EXCL] aapt + vite + prune carry the dead chest only, no course entries');
}

function testPruneBehaviour(): void {
  console.log('--- [apk-PRUNE] prune removes the dead chest, keeps live files ---');
  const require = createRequire(import.meta.url);
  const pruneModule = require(join(repoRoot, 'scripts', 'prune_android_web_assets.cjs'));
  const { pruneAndroidWebAssets } = pruneModule;
  const fixture = mkdtempSync(join(tmpdir(), 'prune-apk-'));
  try {
    const removed = ['assets/games/magic_chest_closed.webp'];
    const kept = [
      'assets/main-NOP3456.js',
      'assets/teacher-crest-logo.webp',
      'assets/games/magic_chest_open.webp'
    ];
    for (const rel of [...removed, ...kept]) {
      const full = join(fixture, rel);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, 'x');
    }
    const result = pruneAndroidWebAssets(fixture);
    assert.ok(result.removedCount >= removed.length, `prune must remove at least the ${removed.length} fixture dead file (got ${result.removedCount})`);
    for (const rel of removed) {
      assert.ok(!existsSync(join(fixture, rel)), `prune must remove ${rel} from the Android assets`);
    }
    for (const rel of kept) {
      assert.ok(existsSync(join(fixture, rel)), `prune must keep ${rel} in the Android assets`);
    }
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }

  // The dead game image source is gone (deleted); the generator script
  // can recreate it on demand, and the prune entry keeps it out of the
  // APK if it ever comes back.
  assert.ok(
    !existsSync(join(repoRoot, 'public', 'assets', 'games', 'magic_chest_closed.webp')),
    'public/assets/games/magic_chest_closed.webp must not exist (dead game art, source deleted)'
  );
  console.log('✓ [apk-PRUNE] prune removes the dead chest from a fixture, keeps live files');
}

function testNoCourseImport(): void {
  console.log('--- [apk-COURSE] no app code imports the removed course ---');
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
        // Import specifiers pointing at a course/ path (the SETS seed at
        // src/data/curriculum/coursePracticeSets.ts is NOT a course/
        // import — its path has no '/course/' segment).
        const imports = text.match(/from\s+['"][^'"]*\/course\/[^'"]*['"]/g) || [];
        for (const spec of imports) hits.push(`${full}: ${spec}`);
        if (/from\s+['"]\.\.?\/course['"]/.test(text)) hits.push(`${full}: bare course import`);
      }
    }
  };
  walk(srcRoot);
  assert.deepEqual(hits, [], `no src file outside tests may import from a course/ path (got: ${hits.join(', ')})`);
  assert.ok(!existsSync(join(repoRoot, 'src', 'course')), 'src/course/ must not exist');
  assert.ok(!existsSync(join(repoRoot, 'public', 'verb-img')), 'public/verb-img/ must not exist');
  assert.ok(!existsSync(join(repoRoot, 'public', 'voices.json')), 'public/voices.json must not exist');
  console.log('✓ [apk-COURSE] no course imports, no course dirs/files left');
}

function runApkExclusionTests(): void {
  console.log('================================================================================');
  console.log('TEST SUITE: APK EXCLUSION + CSP BASELINE (course removal 2026-12-04)');
  console.log('================================================================================');
  testCspBaseline();
  testApkExclusion();
  testPruneBehaviour();
  testNoCourseImport();
  console.log('================================================================================');
  console.log('🎉 ALL APK-EXCLUSION TESTS PASSED!');
  console.log('================================================================================');
}

runApkExclusionTests();
