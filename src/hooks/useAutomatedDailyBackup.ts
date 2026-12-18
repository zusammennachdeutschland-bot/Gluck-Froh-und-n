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
// (20 MB, in services/autoBackupSnapshots.ts) is the binding constraint:
// snapshots are dropped oldest first until both the count and the size cap
// hold. Sizes are UTF-8 byte estimates (TextEncoder), not string lengths.
export const AUTO_BACKUP_EXPORT_REMINDER_DAYS = 30;
/** Mirrors MAX_BACKUP_FILE_SIZE_BYTES in utils/backupEngine (import cap);
 * duplicated to keep this hook out of the backupEngine import chain. */
export const AUTO_BACKUP_MAX_SNAPSHOT_BYTES = 25 * 1024 * 1024;
export const AUTO_BACKUP_LAST_FAILURE_KEY = 'dl_auto_backup_last_failure';
export const AUTO_BACKUP_LAST_EXTERNAL_EXPORT_KEY = 'dl_last_external_backup_export';
export const AUTO_BACKUP_EXPORT_REMINDER_DUE_KEY = 'dl_backup_export_reminder_due';

// H1 storage lives in services/autoBackupSnapshots.ts (importable without
// AppContext, so the Backup Center and the tests can use it too).
export {
  AUTO_BACKUP_MAX_TOTAL_BYTES,
  AUTO_BACKUP_HISTORY_INDEX_KEY,
  AUTO_BACKUP_SNAPSHOT_KEY_PREFIX,
  autoBackupSnapshotKey,
  pruneAutoBackupSnapshotMetas,
  readAutoBackupSnapshotIndex,
  readAutoBackupSnapshotData,
  listAutoBackupSnapshots,
  deleteAutoBackupSnapshot
} from '../services/autoBackupSnapshots';
export type { AutoBackupSnapshotMeta } from '../services/autoBackupSnapshots';
import {
  AUTO_BACKUP_MAX_TOTAL_BYTES,
  AUTO_BACKUP_HISTORY_INDEX_KEY,
  autoBackupSnapshotKey,
  pruneAutoBackupSnapshotMetas,
  readAutoBackupSnapshotIndexDetailed
} from '../services/autoBackupSnapshots';
import type { AutoBackupSnapshotMeta } from '../services/autoBackupSnapshots';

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
  // R20-sync13: depend on profile EXISTENCE, not identity — a profile
  // change/sync mid-run used to cancel the run after performBackup()
  // and the re-run was skipped (in-flight), losing that day's snapshot.
  const hasProfile = Boolean(profile);
  const performBackupRef = useRef(performBackup);
  performBackupRef.current = performBackup;
  const backupInFlightRef = useRef(false);

  useEffect(() => {
    if (!hasProfile) return;
    let cancelled = false;

    const runAutomatedBackupCheck = async () => {
      // S8-107: never two backup runs at once (timer + interval +
      // profile-change effects used to overlap and race the index).
      if (backupInFlightRef.current) return;
      backupInFlightRef.current = true;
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
          // R20-sync13: even if the effect cleaned up meanwhile, the
          // snapshot is taken — save it; discarding loses the day.

          if (snapshotJson) {
            const retentionCount = Number(localStorage.getItem('dl_backup_retention')) || 10;
            const dataStr = typeof snapshotJson === 'string' ? snapshotJson : JSON.stringify(snapshotJson);
            // S8-114: never store a snapshot restore would refuse
            // (>25MB import cap). Fail loudly via the failure flag
            // instead of keeping an unrestorable "backup".
            const snapshotBytes = autoBackupSnapshotByteSize({ date: todayStr, timestamp: '', data: dataStr });
            if (snapshotBytes > AUTO_BACKUP_MAX_SNAPSHOT_BYTES) {
              throw new Error(
                `Auto-backup snapshot is ${(snapshotBytes / (1024 * 1024)).toFixed(1)}MB, over the 25MB restore limit — snapshot not saved. Export a partial backup and trim large data.`
              );
            }

            // R12-11: read the index FIRST, in its detailed form. A
            // corrupt index reads back as [] — merging into that and
            // rewriting it unlisted EVERY old snapshot, orphaning their
            // per-date data keys (same refusal deleteAutoBackupSnapshot
            // already makes). Write nothing, delete nothing, and throw
            // so the failure flag surfaces it instead of silently
            // losing the whole snapshot history.
            const { metas: existingMetas, corrupt: indexCorrupt } =
              await readAutoBackupSnapshotIndexDetailed();
            if (indexCorrupt) {
              throw new Error(
                'Auto-backup snapshot index is corrupt — refusing to overwrite it so existing snapshots are not orphaned. Free up storage and try again.'
              );
            }

            // H1: one IndexedDB key per snapshot (dl_auto_backup_snapshot_<date>);
            // the history key is only the metadata index. Write the data key
            // BEFORE the index, so the index never points at a missing key.
            const newMeta: AutoBackupSnapshotMeta = {
              date: todayStr,
              timestamp: new Date().toISOString(),
              byteSize: autoBackupSnapshotByteSize({ date: todayStr, timestamp: '', data: dataStr })
            };
            await storage.setItem(autoBackupSnapshotKey(todayStr), dataStr);

            const mergedMetas = [newMeta, ...existingMetas.filter((m) => m.date !== todayStr)];

            // Enforce retention limit: the user-configured count AND the
            // 20 MB total size cap (P2-21) — oldest snapshots drop first.
            const keptMetas = pruneAutoBackupSnapshotMetas(mergedMetas, retentionCount);
            // R19-43: never delete a date the kept index still lists
            // (a duplicated index entry for a kept date shares its
            // data key — deleting it left the kept snapshot listed
            // but unrestorable).
            const keptDates = new Set(keptMetas.map((m) => m.date));
            const droppedMetas = mergedMetas.filter(
              (m) => !keptMetas.includes(m) && !keptDates.has(m.date)
            );
            // R12-11: write the new index BEFORE deleting dropped
            // snapshots. The old order deleted first — an index-write
            // failure then left the old index listing snapshots whose
            // data was already gone (listed but unrestorable). Now an
            // index failure leaves every listed snapshot intact, and a
            // delete failure only leaves a harmless orphan key.
            await storage.setItem(AUTO_BACKUP_HISTORY_INDEX_KEY, JSON.stringify(keptMetas));
            for (const dropped of droppedMetas) {
              try {
                await storage.removeItem(autoBackupSnapshotKey(dropped.date));
              } catch {
                // A leftover orphan key is harmless; the index no longer lists it.
              }
            }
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
        if (cancelled) return;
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
      } finally {
        backupInFlightRef.current = false;
      }
    };

    // Run check after initial app hydration (3 seconds after startup)
    const initialTimer = setTimeout(() => {
      runAutomatedBackupCheck();
    }, 3000);

    // Periodic check every 4 hours in case app stays open across midnight
    const interval = setInterval(runAutomatedBackupCheck, 4 * 60 * 60 * 1000);

    return () => {
      cancelled = true;
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [hasProfile]);
};
