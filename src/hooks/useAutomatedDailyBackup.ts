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
  saveAutoBackupSnapshot
} from '../services/autoBackupSnapshots';

export type AutoBackupSnapshot = { date: string; timestamp: string; data: string };

export function autoBackupSnapshotByteSize(snapshot: AutoBackupSnapshot): number {
  // Round15: junk snapshot/data crashed pruning or measured as
  // '[object Object]' (15 bytes) however large the payload was.
  const data: unknown = (snapshot as any)?.data;
  const text = typeof data === 'string'
    ? data
    : data === null || data === undefined
      ? ''
      : (() => { try { return JSON.stringify(data) || ''; } catch { return ''; } })();
  try {
    return new TextEncoder().encode(text).length;
  } catch {
    return text.length;
  }
}

function isRealIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

/** Newest first. Keeps at most maxCount AND at most maxTotalBytes — drops the oldest first. Always keeps at least one snapshot. */
export function pruneAutoBackupSnapshots(
  snapshots: AutoBackupSnapshot[],
  maxCount: number,
  maxTotalBytes: number = AUTO_BACKUP_MAX_TOTAL_BYTES
): AutoBackupSnapshot[] {
  // Same NaN/Infinity guard the metadata twin got (R20-syncfix):
  // Math.max(1, NaN) is NaN and slice(0, NaN) dropped EVERY snapshot;
  // a NaN byte cap silently disabled size pruning.
  const safeMaxCount = Number.isFinite(maxCount) ? Math.max(1, Math.floor(maxCount)) : 1;
  const safeMaxBytes = Number.isFinite(maxTotalBytes) && maxTotalBytes > 0
    ? maxTotalBytes
    : AUTO_BACKUP_MAX_TOTAL_BYTES;
  // Team25: newest-first is an assumption, not a guarantee —
  // sort before slicing or pruning drops the newest snapshots.
  const kept = (Array.isArray(snapshots) ? [...snapshots] : [])
    .filter((snap) => snap && typeof snap === 'object')
    .sort((a, b) => {
      // Round15: an invalid date ('9999-99-99') sorted newest and
      // evicted real snapshots; same-day order was arbitrary.
      const aDate = isRealIsoDate(a.date) ? a.date : '';
      const bDate = isRealIsoDate(b.date) ? b.date : '';
      if (aDate !== bDate) return bDate.localeCompare(aDate);
      return String(b?.timestamp || '').localeCompare(String(a?.timestamp || ''));
    })
    .slice(0, safeMaxCount);
  let total = kept.reduce((sum, s) => sum + autoBackupSnapshotByteSize(s), 0);
  while (kept.length > 1 && total > safeMaxBytes) {
    const dropped = kept.pop();
    total -= dropped ? autoBackupSnapshotByteSize(dropped) : 0;
  }
  return kept;
}

/**
 * Backup-integrity guard: an empty / non-object / unparseable payload
 * must NEVER be stored as today's snapshot (it would overwrite a good
 * same-day snapshot under the same per-date key) and must never be
 * reported as a successful backup. Throws so the failure flag is
 * recorded and the next check retries instead of marking the day done.
 */
export function assertUsableAutoBackupSnapshot(dataStr: string): void {
  if (typeof dataStr !== 'string' || !dataStr.trim()) {
    throw new Error('Auto-backup produced an empty snapshot — not saved, will retry.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(dataStr);
  } catch {
    throw new Error('Auto-backup produced an unparseable snapshot — not saved, will retry.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)
    || Object.keys(parsed as Record<string, unknown>).length === 0) {
    throw new Error('Auto-backup produced an empty snapshot object — not saved, will retry.');
  }
  // Team25: {foo:1} / {students:'corrupt'} passed the shape check
  // and overwrote the good same-day snapshot with an unrestorable
  // payload. Require a known section, and core collections that
  // are present must be arrays (the validator's own rule).
  const root = (parsed as Record<string, unknown>).data &&
      typeof (parsed as Record<string, unknown>).data === 'object' &&
      !Array.isArray((parsed as Record<string, unknown>).data)
    ? (parsed as Record<string, unknown>).data as Record<string, unknown>
    : parsed as Record<string, unknown>;
  const sections = ['students', 'groups', 'lessons', 'payments', 'profile',
    'notifications', 'certificates', 'schoolNotes', 'lernstudioSets',
    'financeAccounts', 'homeworkAssignments', 'recentlyDeleted'];
  // Round15: {profile:{}} / {notifications:'junk'} passed as a
  // usable snapshot and overwrote the good same-day backup. A
  // section counts only with a plausible type, and an object
  // section must be non-empty.
  const usableSection = (key: string): boolean => {
    const value = root[key];
    if (Array.isArray(value)) return true;
    return Boolean(value) && typeof value === 'object'
      && Object.keys(value as Record<string, unknown>).length > 0;
  };
  // A present-but-wrong-typed collection is corruption, reported as
  // such even when it is the only section (team25 message contract).
  for (const key of sections) {
    if (key !== 'profile' && key !== 'recentlyDeleted'
      && root[key] !== undefined && !Array.isArray(root[key])) {
      throw new Error(`Auto-backup snapshot section '${key}' is corrupted — not saved, will retry.`);
    }
  }
  if (!sections.some(usableSection)) {
    throw new Error('Auto-backup produced a snapshot with no backup sections — not saved, will retry.');
  }
  for (const key of sections) {
    if (root[key] !== undefined && !usableSection(key)
      && !(root[key] && typeof root[key] === 'object' && !Array.isArray(root[key]))) {
      throw new Error(`Auto-backup snapshot section '${key}' is corrupted — not saved, will retry.`);
    }
  }
  for (const key of ['students', 'groups', 'lessons', 'payments']) {
    if (root[key] !== undefined && !Array.isArray(root[key])) {
      throw new Error(`Auto-backup snapshot section '${key}' is corrupted — not saved, will retry.`);
    }
  }
}

/** True when no external (off-device) export exists, or the last one is older than 30 days. */
export function isExternalBackupExportOverdue(lastExportIso: string | null, nowMs: number = Date.now()): boolean {
  if (typeof lastExportIso !== 'string' || !lastExportIso) return true;
  // Round15: a NaN clock made every comparison false = never remind.
  if (!Number.isFinite(nowMs)) return true;
  const last = Date.parse(lastExportIso);
  if (Number.isNaN(last)) return true;
  // Team25: a far-future marker (clock moved / corrupt) suppressed
  // the export reminder forever. Small skew is tolerated.
  if (last - nowMs > AUTO_BACKUP_EXPORT_REMINDER_DAYS * 24 * 60 * 60 * 1000) return true;
  return nowMs - last > AUTO_BACKUP_EXPORT_REMINDER_DAYS * 24 * 60 * 60 * 1000;
}

export function shouldRunAutomatedBackup(params: {
  todayStr: string;
  lastAutoBackupDate?: string | null;
  isDailyEnabled: boolean;
  isWeeklyEnabled: boolean;
  isMonthlyEnabled: boolean;
}): boolean {
  if (!params || !isRealIsoDate(params.todayStr)) return false;
  const { todayStr, isDailyEnabled, isWeeklyEnabled, isMonthlyEnabled } = params;
  const lastAutoBackupDate = typeof params.lastAutoBackupDate === 'string'
    ? params.lastAutoBackupDate
    : null;
  if (!isDailyEnabled && !isWeeklyEnabled && !isMonthlyEnabled) return false;
  if (!lastAutoBackupDate) return true;
  if (lastAutoBackupDate === todayStr) return false;
  // Team25: a future last-backup marker (clock moved back / corrupt
  // value) made weekly/monthly schedules skip for years. A marker
  // ahead of today proves nothing — run.
  if (/^\d{4}-\d{2}-\d{2}$/.test(lastAutoBackupDate) && lastAutoBackupDate > todayStr) return true;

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
    const differentMonth = isRealIsoDate(lastAutoBackupDate)
      && todayStr.slice(0, 7) !== lastAutoBackupDate.slice(0, 7);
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

          {
            const rawRetention = Number(localStorage.getItem('dl_backup_retention'));
            const retentionCount = Number.isFinite(rawRetention) && rawRetention > 0
              ? Math.min(50, Math.floor(rawRetention))
              : 10;
            const dataStr = typeof snapshotJson === 'string' ? snapshotJson : JSON.stringify(snapshotJson);
            // Integrity: an empty/unusable payload used to fall through
            // to the success marker below — the day was marked backed
            // up, the failure flag cleared, and no retry happened.
            assertUsableAutoBackupSnapshot(dataStr);
            // S8-114: never store a snapshot restore would refuse
            // (>25MB import cap). Fail loudly via the failure flag
            // instead of keeping an unrestorable "backup".
            const snapshotBytes = autoBackupSnapshotByteSize({ date: todayStr, timestamp: '', data: dataStr });
            if (snapshotBytes > AUTO_BACKUP_MAX_SNAPSHOT_BYTES) {
              throw new Error(
                `Auto-backup snapshot is ${(snapshotBytes / (1024 * 1024)).toFixed(1)}MB, over the 25MB restore limit — snapshot not saved. Export a partial backup and trim large data.`
              );
            }

            // R20-fix3 (broad-sync #7): the whole index
            // read-modify-write (corrupt refusal, data key, prune,
            // index write, dropped deletion — R12-11/R19-43
            // ordering) runs under the shared index lock in
            // saveAutoBackupSnapshot, so a Backup Center delete
            // during this startup backup can no longer unlist or
            // re-list snapshots. Throws on corrupt index.
            await saveAutoBackupSnapshot({
              date: todayStr,
              timestamp: new Date().toISOString(),
              data: dataStr,
              retentionCount
            });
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

    // Hang hunt 2026-12-22: the daily snapshot (full-dataset
    // stringify + parse-assert + TextEncoder + multi-MB IndexedDB
    // put) fired 3 s after startup, squarely in Abdo's first taps
    // on the first open of the day. Defer to idle (20 s cap); the
    // date marker only advances on success, so a short session
    // simply retries next open.
    let idleId: number | undefined;
    const ric = typeof window !== 'undefined'
      ? (window as any).requestIdleCallback as
        | ((cb: () => void, opts?: { timeout: number }) => number) | undefined
      : undefined;
    const initialTimer = typeof ric === 'function'
      ? undefined
      : setTimeout(() => { runAutomatedBackupCheck(); }, 15000);
    if (typeof ric === 'function') {
      idleId = ric(() => { runAutomatedBackupCheck(); }, { timeout: 20000 });
    }

    // Periodic check every 4 hours in case app stays open across midnight
    const interval = setInterval(runAutomatedBackupCheck, 4 * 60 * 60 * 1000);

    return () => {
      cancelled = true;
      if (initialTimer !== undefined) clearTimeout(initialTimer);
      if (idleId !== undefined && typeof window !== 'undefined') {
        (window as any).cancelIdleCallback?.(idleId);
      }
      clearInterval(interval);
    };
  }, [hasProfile]);
};
