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
  'alsunLogo.svg',
  path.join('assets', 'games', 'asset_provenance.json'),
  // NOTE: 'icon.png', 'pwa-192x192.png', 'pwa-512x512.png' and
  // 'assets/brand/teacher-crest-logo.png' are intentionally NOT pruned:
  // notificationService.ts (icon: '/icon.png'), alarmAudioService.ts /
  // notificationService.ts (MediaSession artwork 192/512) and
  // reportCardImage.ts / TeacherCrestLogo.tsx (crest png) reference them,
  // and on Android those paths would 404. build.gradle's
  // ignoreAssetsPattern must likewise NOT list them (review20).
  'icon.ico',
  'fg.png',
  'bg.png',
  'apple-touch-icon.png',
  'pwa-maskable-512x512.png',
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

function getPathBytes(targetPath) {
  // Round18: lstat — never follow symlinks (a loop inside icons/
  // recursed until stack overflow; a linked file outside counted
  // bytes that were never in the APK).
  let stat;
  try { stat = fs.lstatSync(targetPath); } catch { return 0; }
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
  let baseStat;
  try { baseStat = fs.lstatSync(baseDir); } catch { return { removedCount: 0, savedBytes: 0 }; }
  if (!baseStat.isDirectory()) return { removedCount: 0, savedBytes: 0 };

  let removedCount = 0;
  let savedBytes = 0;

  for (const relFile of PRUNABLE_FILES) {
    const full = path.join(baseDir, relFile);
    let fileStat = null;
    try { fileStat = fs.lstatSync(full); } catch { fileStat = null; }
    if (fileStat && (fileStat.isFile() || fileStat.isSymbolicLink())) {
      savedBytes += fileStat.isFile() ? fileStat.size : 0;
      fs.unlinkSync(full);
      removedCount += 1;
    }
  }

  for (const relDir of PRUNABLE_DIRS) {
    const full = path.join(baseDir, relDir);
    let dirStat = null;
    try { dirStat = fs.lstatSync(full); } catch { dirStat = null; }
    if (dirStat && (dirStat.isDirectory() || dirStat.isSymbolicLink())) {
      savedBytes += getPathBytes(full);
      fs.rmSync(full, { recursive: true, force: true });
      removedCount += 1;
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
};
