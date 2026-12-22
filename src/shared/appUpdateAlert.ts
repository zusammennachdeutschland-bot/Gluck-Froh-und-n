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
 *   (App.tsx watcher), throttled to at most once every 5 minutes
 *   (2026-12-02, Abdo: "كل لما افتح البرنامج يعمل تشيك أوتوماتيك"):
 *   a release published minutes ago is found on the next open, while
 *   rapid re-opens still cannot hammer the GitHub API (max ~12
 *   checks/hour, far under the unauthenticated limit).
 * - When a newer versionCode exists: a persistent in-app banner appears at
 *   the top of Home (AppUpdateBanner) with an Update action + a "later"
 *   dismiss, and the Settings tab gets a badge dot.
 * - A real Android local notification fires once per available version.
 *   Tapping it opens Settings → About & Version (the updater card).
 * - Never nag: dismissing ("later") or already having been notified for a
 *   versionCode silences that version for good; a NEWER version alerts
 *   again. Up-to-date installs clear any stale pending alert.
 * - One gentle reminder (2026-12-02, P2-25, Abdo: "تذكير بعد 7 أيام"):
 *   a dismiss is NOT forever — 7 days after the dismiss the banner (and
 *   the Settings badge) come back once. Dismissing the reminder starts a
 *   fresh 7-day clock; the OS notification still fires at most once per
 *   version, so the reminder is banner-only in the normal flow. A dismiss
 *   recorded before this feature (flag with no timestamp) is treated as
 *   due: its age is unknown, and silently leaving the teacher on an old
 *   build is exactly what the reminder exists to prevent.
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
/**
 * Automatic checks run at most once every 5 minutes (foreground
 * returns) — every app open re-checks unless one ran in the last
 * 5 minutes. Rapid re-opens stay cheap (max ~12 checks/hour, well
 * under the unauthenticated GitHub API limit) while a release
 * published minutes ago is found on the next open.
 */
export const UPDATE_ALERT_CHECK_THROTTLE_MS = 5 * 60 * 1000;
/**
 * P2-10 (review 2026-12-02): a FAILED check (offline / GitHub unreachable)
 * retries after minutes — the 5-minute throttle is only ever consumed
 * by a SUCCESSFUL check (see markUpdateCheckRan).
 */
export const UPDATE_ALERT_CHECK_ERROR_RETRY_MS = 5 * 60 * 1000;
export const UPDATE_ALERT_LAST_CHECK_ERROR_KEY = 'gluck_update_alert_last_check_error';
/** One gentle reminder 7 days after a dismiss (P2-25, 2026-12-02). */
export const UPDATE_ALERT_REMINDER_DELAY_MS = 7 * 24 * 60 * 60 * 1000;
export const UPDATE_ALERT_LAST_CHECK_KEY = 'gluck_update_alert_last_check';

export const updateAlertNotifiedKey = (versionCode: number): string =>
  `gluck_update_alert_notified_${versionCode}`;
export const updateAlertDismissedKey = (versionCode: number): string =>
  `gluck_update_alert_dismissed_${versionCode}`;
export const updateAlertDismissedAtKey = (versionCode: number): string =>
  `gluck_update_alert_dismissed_at_${versionCode}`;

/** Round8: NaN/fractional/huge versionCodes minted un-prunable
 * keys (`..._NaN`, `..._1e+21` never match the prune regex) and a
 * NaN current version pruned EVERY version's keys. Only a real
 * positive integer build number may touch storage. */
function isValidAlertVersionCode(versionCode: number): boolean {
  return Number.isSafeInteger(versionCode) && versionCode > 0;
}
// R41: stored flag/stamp shapes ('true'/1 flags, Arabic/ISO/epoch-s/
// {seconds} stamps) read never-dismissed/never-checked — banner
// nagged and the 5-minute throttle was lost.
const alertFlag41 = (v: unknown): boolean =>
  v === '1' || v === 1 || v === true || (typeof v === 'string' &&
    ['true','yes','on','y','١','نعم','أيوه','ايوه']
      .includes(v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()));
const alertStampMs41 = (v: unknown): number => {
  const fold = (s: string) => s.normalize('NFKC').replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  const asNum = (x: unknown): number | null =>
    typeof x === 'number' && Number.isFinite(x) ? x
    : typeof x === 'string' && /^\d+(\.\d+)?$/.test(fold(x.trim())) ? Number(fold(x.trim())) : null;
  const norm = (n: number): number => !Number.isFinite(n) || n <= 0 ? 0
    : n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
  const direct = asNum(v);
  if (direct !== null) return norm(direct);
  if (typeof v === 'string' && v.trim()) {
    const ms = Date.parse(fold(v.trim()));
    return Number.isFinite(ms) ? norm(ms) : 0;
  }
  if (v && typeof v === 'object') {
    const sec = asNum((v as any).seconds) ?? asNum((v as any)._seconds);
    if (sec !== null && sec > 0) return norm(sec * 1000);
  }
  return 0;
};
function saneAlertNow(now: number): number {
  return Number.isFinite(now) && now > 0 ? now : Date.now();
}

export type AlertStorage =
  | (Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> &
      Partial<Pick<Storage, 'length' | 'key'>>)
  | null
  | undefined;

/** R14-46: per-version notified/dismissed keys accumulated forever in
 * the nearly-full localStorage. Keep only the current version's keys. */
export function pruneUpdateAlertKeys(
  currentVersionCode: number,
  storage: AlertStorage = defaultStorage()
): void {
  try {
    if (!isValidAlertVersionCode(currentVersionCode)) return;
    if (!storage || typeof storage.length !== 'number' || typeof storage.key !== 'function') return;
    const stale: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (!k) continue;
      const m = /^gluck_update_alert_(?:notified|dismissed|dismissed_at)_(\d+)$/.exec(k);
      if (m && Number(m[1]) !== currentVersionCode) stale.push(k);
    }
    stale.forEach((k) => { try { storage.removeItem(k); } catch {} });
  } catch {}
}

const defaultStorage = (): AlertStorage => {
  // Round14: merely touching localStorage throws in denied-storage
  // WebViews, and default parameters evaluate before the try blocks
  // inside each helper — the watcher crashed instead of checking.
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

function readFlag(key: string, storage: AlertStorage): boolean {
  try {
    return alertFlag41(storage?.getItem(key)); // R41
  } catch {
    return false;
  }
}

function writeFlag(key: string, storage: AlertStorage): boolean {
  try {
    if (!storage) return false;
    storage.setItem(key, '1');
    return true;
  } catch { return false; }
}

/** When the teacher dismissed ("later") this version's banner, in ms since epoch — null when never dismissed or the stored value is invalid. */
export function getUpdateAlertDismissedAt(
  versionCode: number,
  storage: AlertStorage = defaultStorage()
): number | null {
  if (!isValidAlertVersionCode(versionCode)) return null;
  try {
    const raw = storage?.getItem(updateAlertDismissedAtKey(versionCode));
    const at = alertStampMs41(raw); // R41
    return Number.isFinite(at) && at > 0 ? at : null;
  } catch {
    return null;
  }
}

/**
 * True while the teacher's dismiss ("later") for this version is still in
 * force: dismissed AND less than 7 days have passed since the dismiss.
 * Once 7 days pass the dismiss expires and the banner/badge come back
 * once (P2-25) — dismissing the reminder starts a fresh 7-day clock.
 * A dismiss recorded before the reminder feature (flag with no
 * timestamp) counts as expired: its age is unknown, and the reminder is
 * due rather than the teacher silently staying on an old build.
 */
export function isUpdateAlertDismissed(
  versionCode: number,
  storage: AlertStorage = defaultStorage(),
  now: number = Date.now()
): boolean {
  if (!isValidAlertVersionCode(versionCode)) return false;
  now = saneAlertNow(now);
  if (!readFlag(updateAlertDismissedKey(versionCode), storage)) return false;
  const dismissedAt = getUpdateAlertDismissedAt(versionCode, storage);
  if (dismissedAt === null) return false;
  if (dismissedAt > now) return false; // R14-41: future stamp = expired
  return now - dismissedAt < UPDATE_ALERT_REMINDER_DELAY_MS;
}

export function markUpdateAlertDismissed(
  versionCode: number,
  storage: AlertStorage = defaultStorage(),
  now: number = Date.now()
): void {
  if (!isValidAlertVersionCode(versionCode)) return;
  pruneUpdateAlertKeys(versionCode, storage);
  // Round14: write the timestamp FIRST. Flag-first with a quota-
  // failed timestamp left an orphan flag that read as an expired
  // dismiss — the banner nagged again immediately. If either write
  // fails, leave neither behind.
  try {
    // Round8: NaN/Infinity now wrote a stamp that read back as
    // expired — the reminder nagged immediately instead of in 7 days.
    storage?.setItem(updateAlertDismissedAtKey(versionCode), String(saneAlertNow(now)));
  } catch {
    return;
  }
  if (!writeFlag(updateAlertDismissedKey(versionCode), storage)) {
    try { storage?.removeItem(updateAlertDismissedAtKey(versionCode)); } catch {}
  }
}

/** True once the OS notification already fired for this version. */
export function wasUpdateAlertNotified(
  versionCode: number,
  storage: AlertStorage = defaultStorage()
): boolean {
  return isValidAlertVersionCode(versionCode) && readFlag(updateAlertNotifiedKey(versionCode), storage);
}

export function markUpdateAlertNotified(
  versionCode: number,
  storage: AlertStorage = defaultStorage()
): void {
  if (!isValidAlertVersionCode(versionCode)) return;
  pruneUpdateAlertKeys(versionCode, storage);
  writeFlag(updateAlertNotifiedKey(versionCode), storage);
}

/**
 * The OS notification may fire for this version only when the teacher
 * neither dismissed it (dismiss still in force — see
 * isUpdateAlertDismissed) nor was already notified about it.
 */
export function shouldNotifyForVersion(
  versionCode: number,
  storage: AlertStorage = defaultStorage(),
  now: number = Date.now()
): boolean {
  if (!isValidAlertVersionCode(versionCode)) return false;
  return !isUpdateAlertDismissed(versionCode, storage, now) && !wasUpdateAlertNotified(versionCode, storage);
}

/**
 * Throttle: automatic checks run at most once every 5 minutes — but a
 * FAILED check (offline / GitHub unreachable) must NOT burn that window:
 * it retries after UPDATE_ALERT_CHECK_ERROR_RETRY_MS (P2-10, review
 * 2026-12-02). A successful check still gates the next run for the full
 * 5 minutes. The two gates compose: a recent error blocks for minutes,
 * a recent success blocks for 5 minutes, and either one passing alone is
 * not enough to run while the other still blocks.
 */
export function shouldRunUpdateCheck(
  now: number = Date.now(),
  storage: AlertStorage = defaultStorage()
): boolean {
  now = saneAlertNow(now);
  try {
    const rawErr = storage?.getItem(UPDATE_ALERT_LAST_CHECK_ERROR_KEY);
    const lastErr = alertStampMs41(rawErr); // R41
    if (
      Number.isFinite(lastErr) &&
      lastErr > 0 &&
      lastErr <= now &&
      now - lastErr < UPDATE_ALERT_CHECK_ERROR_RETRY_MS
    ) {
      return false;
    }
    const raw = storage?.getItem(UPDATE_ALERT_LAST_CHECK_KEY);
    const last = alertStampMs41(raw); // R41
    if (!Number.isFinite(last) || last <= 0) return true;
    if (last > now) return true; // R14-41: future stamp must not block checks
    return now - last >= UPDATE_ALERT_CHECK_THROTTLE_MS;
  } catch {
    return true;
  }
}

/**
 * Record a SUCCESSFUL check (update-available or up-to-date) — ONLY this
 * consumes the 5-minute throttle. Callers must NOT call this before the
 * check runs: a failed check that marked itself ran would push the next
 * retry a full 5 minutes out (P2-10).
 */
export function markUpdateCheckRan(
  now: number = Date.now(),
  storage: AlertStorage = defaultStorage()
): void {
  try {
    storage?.setItem(UPDATE_ALERT_LAST_CHECK_KEY, String(saneAlertNow(now)));
  } catch {}
}

/** Record a FAILED check (offline / GitHub unreachable / thrown error). */
export function markUpdateCheckErrored(
  now: number = Date.now(),
  storage: AlertStorage = defaultStorage()
): void {
  try {
    storage?.setItem(UPDATE_ALERT_LAST_CHECK_ERROR_KEY, String(saneAlertNow(now)));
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
          body: `في تحديث جديد (Build #${latest.versionCode}) — دوس هنا للتحديث.`,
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
