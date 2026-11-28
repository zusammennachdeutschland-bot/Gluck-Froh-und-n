/**
 * TypeScript wrapper for the AppUpdateInstaller Capacitor plugin
 * (android/app/src/main/java/com/glueck/app/AppUpdateInstallerPlugin.java).
 *
 * The plugin does two native-only jobs:
 *  1. downloadApk — streams the release APK into the app cache dir.
 *  2. installApk — opens the Android system install intent for that file.
 *
 * Android always shows its own install confirmation ("هل تريد تثبيت هذا
 * التطبيق؟") and, on first use, the "allow installs from this app" system
 * screen — a fully silent self-update is impossible for a sideloaded app.
 * The Settings UI states this in Arabic; this wrapper only reports what the
 * system asked for (needsUnknownSourcesPermission) so the UI can guide the
 * user. No auto-check or auto-download happens anywhere — every call here
 * is triggered by the user tapping the update button in Settings.
 */
import { registerPlugin } from '@capacitor/core';

export const APK_FILE_NAME = 'app-release.apk';

export interface AppUpdateInstallerPlugin {
  downloadApk(options: { url: string; fileName: string }): Promise<{
    fileName: string;
    bytes: number;
  }>;
  installApk(options: { fileName: string }): Promise<{
    started: boolean;
    needsUnknownSourcesPermission: boolean;
  }>;
  openUnknownSourcesSettings(): Promise<{ opened: boolean }>;
}

const NativeAppUpdateInstaller =
  registerPlugin<AppUpdateInstallerPlugin>('AppUpdateInstaller');

/** Download the release APK (URL already validated by appUpdate.ts) to cache. */
export async function downloadApkFile(url: string): Promise<{ fileName: string; bytes: number }> {
  return NativeAppUpdateInstaller.downloadApk({ url, fileName: APK_FILE_NAME });
}

/** Open the Android install intent for the downloaded APK. */
export async function installDownloadedApk(): Promise<{
  started: boolean;
  needsUnknownSourcesPermission: boolean;
}> {
  return NativeAppUpdateInstaller.installApk({ fileName: APK_FILE_NAME });
}

/** Open the system "install unknown apps" screen for this app (API 26+). */
export async function openUnknownSourcesSettings(): Promise<{ opened: boolean }> {
  return NativeAppUpdateInstaller.openUnknownSourcesSettings();
}
