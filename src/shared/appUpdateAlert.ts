/**
 * App-update alert (2026-12-01, Abdo: "عايز البرنامج يبعت اشعار لو في تحديث").
 *
 * LOCAL, on-device, teacher-only alert — NOT the web-push portal
 * notifications he cancelled on 2026-11-28. Nothing here touches the
 * portal push code (notificationService's scheduled lesson/payment
 * notifications are untouched; this module only uses LocalNotifications
 * directly for one immediate "new version" notice).
 *
 * It REUSES the existing update check (checkForAppUpdate in appUpdate.ts —
 * GitHub releases, versionCode comparison). No duplicate version-check
 * logic: the watcher in App.tsx calls checkForAppUpdate and this module
 * only decides whether to show / notify for the version it found.
 *
 * Behaviour:
 * - The check runs on app start and when the app returns to the foreground
 *   (App.tsx watcher), throttled to at most once an hour so it never
 *   hammers the GitHub API.
 * - When a newer versionCode exists: a persistent in-app banner appears at
 *   the top of Home (AppUpdateBanner) with an Update action + a "later"
 *   dismiss, and the Settings tab gets a badge dot.
 * - A real Android local notification fires once per available version.
 *   Tapping it opens Settings → About & Version (the updater card).
 * - Never nag: dismissing ("later") or already having been notified for a
 *   versionCode silences that version for good; a NEWER version alerts
 *   again. Up-to-date installs clear any stale pending alert.
 *
 * Pure state helpers take an injectable storage (like
 * readWifiOnlyUpdateSetting) so they are unit-testable under tsx.
 */
import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications, Importance } from '@capacitor/local-notifications';
import type { ApkReleaseInfo } from './appUpdate';

/** Dedicated Android channel for update notices (created on first use). */
export const UPDATE_ALERT_CHANNEL_ID = 'app_updates';
/** Fixed notification id, so a re-fire replaces the old notice. */
export const UPDATE_ALERT_NOTIFICATION_ID = 777001;
/** Automatic checks run at most once an hour (foreground returns). */
export const UPDATE_ALERT_CHECK_THROTTLE_MS = 60 * 60 * 1000;
export const UPDATE_ALERT_LAST_CHECK_KEY = 'gluck_update_alert_last_check';

export const updateAlertNotifiedKey = (versionCode: number): string =>
  `gluck_update_alert_notified_${versionCode}`;
export const updateAlertDismissedKey = (versionCode: number): string =>
  `gluck_update_alert_dismissed_${versionCode}`;

export type AlertStorage =
  | Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  | null
  | undefined;

const defaultStorage = (): AlertStorage =>
  typeof localStorage !== 'undefined' ? localStorage : null;

function readFlag(key: string, storage: AlertStorage): boolean {
  try {
    return storage?.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string, storage: AlertStorage): void {
  try {
    storage?.setItem(key, '1');
  } catch {}
}

/** True once the teacher dismissed ("later") this version's banner. */
export function isUpdateAlertDismissed(
  versionCode: number,
  storage: AlertStorage = defaultStorage()
): boolean {
  return readFlag(updateAlertDismissedKey(versionCode), storage);
}

export function markUpdateAlertDismissed(
  versionCode: number,
  storage: AlertStorage = defaultStorage()
): void {
  writeFlag(updateAlertDismissedKey(versionCode), storage);
}

/** True once the OS notification already fired for this version. */
export function wasUpdateAlertNotified(
  versionCode: number,
  storage: AlertStorage = defaultStorage()
): boolean {
  return readFlag(updateAlertNotifiedKey(versionCode), storage);
}

export function markUpdateAlertNotified(
  versionCode: number,
  storage: AlertStorage = defaultStorage()
): void {
  writeFlag(updateAlertNotifiedKey(versionCode), storage);
}

/**
 * The OS notification may fire for this version only when the teacher
 * neither dismissed it nor was already notified about it.
 */
export function shouldNotifyForVersion(
  versionCode: number,
  storage: AlertStorage = defaultStorage()
): boolean {
  if (!Number.isFinite(versionCode) || versionCode <= 0) return false;
  return !isUpdateAlertDismissed(versionCode, storage) && !wasUpdateAlertNotified(versionCode, storage);
}

/** Throttle: automatic checks run at most once an hour. */
export function shouldRunUpdateCheck(
  now: number = Date.now(),
  storage: AlertStorage = defaultStorage()
): boolean {
  try {
    const raw = storage?.getItem(UPDATE_ALERT_LAST_CHECK_KEY);
    const last = raw ? Number(raw) : 0;
    if (!Number.isFinite(last) || last <= 0) return true;
    return now - last >= UPDATE_ALERT_CHECK_THROTTLE_MS;
  } catch {
    return true;
  }
}

export function markUpdateCheckRan(
  now: number = Date.now(),
  storage: AlertStorage = defaultStorage()
): void {
  try {
    storage?.setItem(UPDATE_ALERT_LAST_CHECK_KEY, String(now));
  } catch {}
}

// --- In-memory pending alert + subscription (banner + nav badge) --------

let pendingUpdate: ApkReleaseInfo | null = null;
const pendingListeners = new Set<(info: ApkReleaseInfo | null) => void>();

export function getPendingUpdateAlert(): ApkReleaseInfo | null {
  return pendingUpdate;
}

export function setPendingUpdateAlert(info: ApkReleaseInfo | null): void {
  pendingUpdate = info;
  pendingListeners.forEach((fn) => {
    try {
      fn(info);
    } catch {}
  });
}

export function subscribeUpdateAlert(
  listener: (info: ApkReleaseInfo | null) => void
): () => void {
  pendingListeners.add(listener);
  return () => {
    pendingListeners.delete(listener);
  };
}

/** React hook for the banner and the Settings badge. */
export function usePendingUpdateAlert(): ApkReleaseInfo | null {
  const [pending, setPending] = useState<ApkReleaseInfo | null>(() => getPendingUpdateAlert());
  useEffect(() => subscribeUpdateAlert(setPending), []);
  return pending;
}

// --- Opening the updater (Settings → About & Version) --------------------

/**
 * Deep-link to the updater card: mirrors the existing
 * `__glueckPendingSettingsCategory` + `glueck:open-integrations` pattern
 * (App.tsx / SettingsView). The flag covers a SettingsView that mounts
 * after this call; the event covers one that is already mounted. Callers
 * also switch the tab to 'settings'.
 */
export function requestOpenUpdater(): void {
  try {
    (window as any).__glueckPendingSettingsCategory = 'about';
  } catch {}
  try {
    window.dispatchEvent(new CustomEvent('glueck:open-updater'));
  } catch {}
}

// --- The Android local notification ---------------------------------------

let updateChannelCreated = false;

async function ensureUpdateChannel(): Promise<void> {
  if (updateChannelCreated) return;
  await LocalNotifications.createChannel({
    id: UPDATE_ALERT_CHANNEL_ID,
    name: 'تحديثات البرنامج (App Updates)',
    description: 'تنبيه عند توفر نسخة جديدة من البرنامج',
    importance: 4 as Importance,
    visibility: 1 as any,
    vibration: true,
    lights: true,
    lightColor: '#3B82F6',
    sound: undefined
  });
  updateChannelCreated = true;
}

/**
 * Fire the one-off Android local notification for a newer build.
 * Native only; requests the Android 13+ notification permission when it
 * is still in 'prompt' state; silently returns false when permission is
 * denied (the in-app banner still shows). Marks the version notified so
 * it never fires twice. Never throws.
 */
export async function fireAppUpdateNotification(
  latest: ApkReleaseInfo,
  storage: AlertStorage = defaultStorage()
): Promise<boolean> {
  try {
    if (!Capacitor.isNativePlatform()) return false;
    if (!shouldNotifyForVersion(latest.versionCode, storage)) return false;
    let perm: string = 'prompt';
    try {
      perm = (await LocalNotifications.checkPermissions()).display;
    } catch {}
    if (perm !== 'granted') {
      try {
        perm = (await LocalNotifications.requestPermissions()).display;
      } catch {
        return false;
      }
      if (perm !== 'granted') return false;
    }
    await ensureUpdateChannel();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: UPDATE_ALERT_NOTIFICATION_ID,
          title: 'تحديث جديد للبرنامج 🇩🇪',
          body: `في نسخة جديدة من البرنامج (Build #${latest.runNumber}) — دوس هنا للتحديث.`,
          channelId: UPDATE_ALERT_CHANNEL_ID,
          smallIcon: 'ic_stat_glueck',
          largeIcon: 'ic_notif_large',
          iconColor: '#D4AF37',
          schedule: { at: new Date(Date.now() + 100) },
          extra: { openUpdater: true, versionCode: latest.versionCode },
          autoCancel: true,
          ongoing: false
        }
      ]
    });
    markUpdateAlertNotified(latest.versionCode, storage);
    return true;
  } catch (err) {
    console.warn('App-update notification failed:', err);
    return false;
  }
}
