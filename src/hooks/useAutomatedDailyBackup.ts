import { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { formatLocalDate } from '../utils/timeUtils';
import { storage } from '../services/storageService';

/**
 * Automated Daily & Scheduled In-Storage Data Backup Engine
 * Performs silent background backups to persistent local storage (IndexedDB/Storage)
 * keeping up to the configured retention count (e.g. 10 snapshots).
 */

// P2-21 (review 2026-12-02): retention was capped by COUNT only — 10
// full snapshots with no size cap, all on the same device. The total cap
// below (20 MB) is the binding constraint: snapshots are dropped oldest
// first until both the count and the size cap hold. Sizes are UTF-8 byte
// estimates (TextEncoder), not string lengths.
export const AUTO_BACKUP_MAX_TOTAL_BYTES = 20 * 1024 * 1024; // 20 MB
export const AUTO_BACKUP_EXPORT_REMINDER_DAYS = 30;
export const AUTO_BACKUP_LAST_FAILURE_KEY = 'dl_auto_backup_last_failure';
export const AUTO_BACKUP_LAST_EXTERNAL_EXPORT_KEY = 'dl_last_external_backup_export';
export const AUTO_BACKUP_EXPORT_REMINDER_DUE_KEY = 'dl_backup_export_reminder_due';

export type AutoBackupSnapshot = { date: string; timestamp: string; data: string };

export function autoBackupSnapshotByteSize(snapshot: AutoBackupSnapshot): number {
  try {
    return new TextEncoder().encode(snapshot.data || '').length;
  } catch {
    return (snapshot.data || '').length;
  }
}

/** Newest first. Keeps at most maxCount AND at most maxTotalBytes — drops the oldest first. Always keeps at least one snapshot. */
export function pruneAutoBackupSnapshots(
  snapshots: AutoBackupSnapshot[],
  maxCount: number,
  maxTotalBytes: number = AUTO_BACKUP_MAX_TOTAL_BYTES
): AutoBackupSnapshot[] {
  const kept = snapshots.slice(0, Math.max(1, maxCount));
  let total = kept.reduce((sum, s) => sum + autoBackupSnapshotByteSize(s), 0);
  while (kept.length > 1 && total > maxTotalBytes) {
    const dropped = kept.pop();
    total -= dropped ? autoBackupSnapshotByteSize(dropped) : 0;
  }
  return kept;
}

/** True when no external (off-device) export exists, or the last one is older than 30 days. */
export function isExternalBackupExportOverdue(lastExportIso: string | null, nowMs: number = Date.now()): boolean {
  if (!lastExportIso) return true;
  const last = Date.parse(lastExportIso);
  if (Number.isNaN(last)) return true;
  return nowMs - last > AUTO_BACKUP_EXPORT_REMINDER_DAYS * 24 * 60 * 60 * 1000;
}

export function shouldRunAutomatedBackup(params: {
  todayStr: string;
  lastAutoBackupDate?: string | null;
  isDailyEnabled: boolean;
  isWeeklyEnabled: boolean;
  isMonthlyEnabled: boolean;
}): boolean {
  const { todayStr, lastAutoBackupDate, isDailyEnabled, isWeeklyEnabled, isMonthlyEnabled } = params;
  if (!isDailyEnabled && !isWeeklyEnabled && !isMonthlyEnabled) return false;
  if (!lastAutoBackupDate) return true;
  if (lastAutoBackupDate === todayStr) return false;

  if (isDailyEnabled) {
    return true;
  }

  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  const lastMs = Date.parse(`${lastAutoBackupDate}T00:00:00Z`);
  const diffDays = Number.isFinite(todayMs) && Number.isFinite(lastMs)
    ? Math.floor((todayMs - lastMs) / (24 * 60 * 60 * 1000))
    : 999;

  if (isWeeklyEnabled && diffDays >= 7) {
    return true;
  }

  if (isMonthlyEnabled) {
    const differentMonth = todayStr.slice(0, 7) !== lastAutoBackupDate.slice(0, 7);
    if (diffDays >= 30 || differentMonth) {
      return true;
    }
  }

  return false;
}

export const useAutomatedDailyBackup = () => {
  const { performBackup, profile } = useApp();
  const performBackupRef = useRef(performBackup);
  performBackupRef.current = performBackup;

  useEffect(() => {
    if (!profile) return;

    const runAutomatedBackupCheck = async () => {
      try {
        const todayStr = formatLocalDate();
        const lastAutoBackupDate = await storage.getItem<string>('dl_last_auto_backup_date');

        const isDailyEnabled = localStorage.getItem('dl_auto_backup_daily') !== 'false'; // Default enabled
        const isWeeklyEnabled = localStorage.getItem('dl_auto_backup_weekly') !== 'false';
        const isMonthlyEnabled = localStorage.getItem('dl_auto_backup_monthly') === 'true';

        if (
          shouldRunAutomatedBackup({
            todayStr,
            lastAutoBackupDate,
            isDailyEnabled,
            isWeeklyEnabled,
            isMonthlyEnabled
          })
        ) {
          console.log('[Auto Daily Backup] Executing scheduled in-storage data backup...');
          
          // 1. Perform latest state snapshot and await JSON string
          const snapshotJson = await performBackupRef.current();

          if (snapshotJson) {
            const retentionCount = Number(localStorage.getItem('dl_backup_retention')) || 10;
            const historySnapshotsRaw = await storage.getItem('dl_auto_backup_history_snapshots');
            let historySnapshots: Array<{ date: string; timestamp: string; data: string }> = [];

            if (historySnapshotsRaw) {
              if (typeof historySnapshotsRaw === 'string') {
                try {
                  historySnapshots = JSON.parse(historySnapshotsRaw);
                } catch {
                  historySnapshots = [];
                }
              } else if (Array.isArray(historySnapshotsRaw)) {
                historySnapshots = historySnapshotsRaw;
              }
            }

            // Remove existing snapshot for today if present
            historySnapshots = historySnapshots.filter(s => s.date !== todayStr);

            // Add new snapshot at top
            const dataStr = typeof snapshotJson === 'string' ? snapshotJson : JSON.stringify(snapshotJson);
            historySnapshots.unshift({
              date: todayStr,
              timestamp: new Date().toISOString(),
              data: dataStr
            });

            // Enforce retention limit: the user-configured count AND the
            // 20 MB total size cap (P2-21) — oldest snapshots drop first.
            historySnapshots = pruneAutoBackupSnapshots(historySnapshots, retentionCount);

            await storage.setItem('dl_auto_backup_history_snapshots', JSON.stringify(historySnapshots));
          }

          // 3. Update last auto backup date marker
          await storage.setItem('dl_last_auto_backup_date', todayStr);
          // A backup succeeded — any earlier failure flag is stale.
          await storage.removeItem(AUTO_BACKUP_LAST_FAILURE_KEY).catch(() => {});
          // Auto backups live on this device only — flag a reminder to
          // export a copy outside the device if none in 30 days (P2-21).
          try {
            if (isExternalBackupExportOverdue(localStorage.getItem(AUTO_BACKUP_LAST_EXTERNAL_EXPORT_KEY))) {
              localStorage.setItem(AUTO_BACKUP_EXPORT_REMINDER_DUE_KEY, 'true');
            }
          } catch {}
          console.log('[Auto Daily Backup] Backup completed and saved to in-storage retention queue.');
        }
      } catch (err) {
        console.warn('[Auto Daily Backup] Failed to execute background backup:', err);
        // P2-21: a failed backup used to fail silently (console.warn
        // only) — record it so the Data Health Center can show it.
        try {
          await storage.setItem(
            AUTO_BACKUP_LAST_FAILURE_KEY,
            JSON.stringify({
              at: new Date().toISOString(),
              reason: err instanceof Error ? err.message : String(err)
            })
          );
        } catch {}
      }
    };

    // Run check after initial app hydration (3 seconds after startup)
    const initialTimer = setTimeout(() => {
      runAutomatedBackupCheck();
    }, 3000);

    // Periodic check every 4 hours in case app stays open across midnight
    const interval = setInterval(runAutomatedBackupCheck, 4 * 60 * 60 * 1000);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [profile]);
};
