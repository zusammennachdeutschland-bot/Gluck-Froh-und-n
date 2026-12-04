#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Removes Web/PWA/Electron/Node-only duplicate assets from Android's synced
 * Capacitor web assets directory (`android/app/src/main/assets/public`) without
 * touching `public/` or `dist/` (so Web, PWA, and Electron remain 100% intact).
 */
const ANDROID_PUBLIC_DIR = path.resolve(
  __dirname,
  '../android/app/src/main/assets/public'
);

const PRUNABLE_FILES = [
  'server.cjs',
  'server.cjs.map',
  'logo.svg',
  'logo.png',
  // NOTE: 'icon.png' and 'pwa-512x512.png' are intentionally NOT pruned:
  // notificationService.ts (icon: '/icon.png') and alarmAudioService.ts /
  // notificationService.ts (MediaSession '/pwa-512x512.png') still reference
  // them, and on Android those paths would 404 (no icon / no media art).
  'icon.ico',
  'fg.png',
  'bg.png',
  'apple-touch-icon.png',
  'pwa-192x192.png',
  'pwa-maskable-512x512.png',
  path.join('assets', 'brand', 'teacher-crest-logo.png'),
  // Phase 1 (portal course): the course lazy chunk is portal-only (the
  // "تعلّم" route is hidden from the teacher app) — keep it out of the APK.
  // Mirrors the ':!course-app.js:!course-app.css' entries in
  // android/app/build.gradle's aaptOptions.ignoreAssetsPattern; the web
  // build in dist/ is untouched.
  path.join('assets', 'course-app.js'),
  path.join('assets', 'course-app.css'),
  // Dead game art: magic_chest_closed.webp is unreferenced anywhere in
  // src/ (only magic_chest_open is used, in LernstudioClassroomBoard.tsx)
  // and has 0 mentions in asset_provenance.json. The source file was
  // deleted and the entry was removed from REQUIRED_GAME_FILES in
  // scripts/verify_no_aistudio_attachments.cjs; this entry keeps it out
  // of the APK even if the generator script
  // (scripts/generate_nano_bear_magic_assets.mjs) recreates it.
  path.join('assets', 'games', 'magic_chest_closed.webp'),
];

const PRUNABLE_DIRS = ['icons'];

// Course-only images (portal course; the course never runs in the APK):
// vite emits imported images as hashed files (assets/[name]-[hash].[ext]),
// so exact names cannot be listed — match by basename prefix instead.
// The prefixes are derived from the course source files themselves, so a
// future course image is pruned automatically:
//   - src/course/img/*  (scene-*, t-morning, t-evening, t-day, t-col-*, t-food-*)
//   - src/course/emo/*  (all emoji pngs, e.g. 1f50a, 23f1, 270f)
//   - src/course/logo.png
// `t-day.jpg` is pruned too (2026-12-04): verified course-only — the only
// reference is the course's own `src/course/App.tsx:10` import. The
// earlier "teacher dashboard image" claim was a false positive (a
// "last-day" comment in dashboardStatsUtils.ts). If a course image ever
// becomes used by teacher-app code, src/tests/courseCsp.test.ts fails
// loudly (dead-reference guard) — add it to a keep set instead of
// silently shipping it.
const COURSE_IMAGE_SOURCE_DIRS = [
  path.join(__dirname, '../src/course/img'),
  path.join(__dirname, '../src/course/emo'),
];
const COURSE_IMAGE_EXTRA_FILES = [path.join(__dirname, '../src/course/logo.png')];

function getCourseImageBasenamePrefixes() {
  const prefixes = new Set();
  for (const dir of COURSE_IMAGE_SOURCE_DIRS) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir)) {
      const ext = path.extname(entry);
      if (!ext) continue;
      prefixes.add(`${path.basename(entry, ext)}-`);
    }
  }
  for (const file of COURSE_IMAGE_EXTRA_FILES) {
    const base = path.basename(file);
    prefixes.add(`${path.basename(base, path.extname(base))}-`);
  }
  return [...prefixes].sort();
}

const COURSE_IMAGE_BASENAME_PREFIXES = getCourseImageBasenamePrefixes();

function getPathBytes(targetPath) {
  if (!fs.existsSync(targetPath)) return 0;
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) return stat.size;
  if (stat.isDirectory()) {
    return fs.readdirSync(targetPath).reduce(
      (sum, entry) => sum + getPathBytes(path.join(targetPath, entry)),
      0
    );
  }
  return 0;
}

function pruneAndroidWebAssets(baseDir = ANDROID_PUBLIC_DIR) {
  if (!fs.existsSync(baseDir)) {
    return { removedCount: 0, savedBytes: 0 };
  }

  let removedCount = 0;
  let savedBytes = 0;

  for (const relFile of PRUNABLE_FILES) {
    const full = path.join(baseDir, relFile);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      savedBytes += fs.statSync(full).size;
      fs.unlinkSync(full);
      removedCount += 1;
    }
  }

  for (const relDir of PRUNABLE_DIRS) {
    const full = path.join(baseDir, relDir);
    if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
      savedBytes += getPathBytes(full);
      fs.rmSync(full, { recursive: true, force: true });
      removedCount += 1;
    }
  }

  // Hashed course-only images: delete emitted files directly under
  // assets/ whose basename starts with a course source-image prefix
  // (see COURSE_IMAGE_BASENAME_PREFIXES above). Flat scan only — the
  // emitted images land flat in assets/; nested dirs are untouched.
  const assetsDir = path.join(baseDir, 'assets');
  if (fs.existsSync(assetsDir) && fs.statSync(assetsDir).isDirectory()) {
    for (const entry of fs.readdirSync(assetsDir)) {
      const full = path.join(assetsDir, entry);
      if (!fs.statSync(full).isFile()) continue;
      if (COURSE_IMAGE_BASENAME_PREFIXES.some((prefix) => entry.startsWith(prefix))) {
        savedBytes += fs.statSync(full).size;
        fs.unlinkSync(full);
        removedCount += 1;
      }
    }
  }

  return { removedCount, savedBytes };
}

if (require.main === module) {
  const { removedCount, savedBytes } = pruneAndroidWebAssets();
  const savedMb = (savedBytes / (1024 * 1024)).toFixed(2);
  console.log(
    `✅ Pruned ${removedCount} Web/PWA/Server-only asset entries from Android public assets (saved ${savedMb} MB).`
  );
}

module.exports = {
  pruneAndroidWebAssets,
  PRUNABLE_FILES,
  PRUNABLE_DIRS,
  COURSE_IMAGE_BASENAME_PREFIXES,
  getCourseImageBasenamePrefixes,
};
