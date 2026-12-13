// FIRST import in main.tsx (2026-12-13): confirm bundle readiness before
// any heavy app code loads, so a freshly applied OTA bundle is never
// rolled back for missing the plugin's app-ready timeout.
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
if (Capacitor.isNativePlatform()) {
  void CapacitorUpdater.notifyAppReady().catch(() => {});
}
export {};
