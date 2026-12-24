import { storage } from './storageService';
import { isEmptyBackupPayload, shouldRefuseEmptyBackupOverwrite } from './backupEmptyGuard';

/**
 * On-device automatic-backup snapshot storage (H1, review 2026-12-06).
 *
 * The history key used to hold ALL snapshots in ONE JSON string — one
 * corrupt write lost all 10, and nothing could ever read a snapshot back.
 * Snapshots now live under one IndexedDB key EACH
 * (dl_auto_backup_snapshot_<date>); the history key is only a small
 * metadata index (date/timestamp/size) so a corrupt index costs the list,
 * never the snapshots themselves.
 *
 * Kept in this module (instead of the hook) so the Backup Center and the
 * tests can use it without importing AppContext through the hook.
 */

export const AUTO_BACKUP_HISTORY_INDEX_KEY = 'dl_auto_backup_history_snapshots';
export const AUTO_BACKUP_SNAPSHOT_KEY_PREFIX = 'dl_auto_backup_snapshot_';
export const AUTO_BACKUP_MAX_TOTAL_BYTES = 20 * 1024 * 1024; // 20 MB

export function autoBackupSnapshotKey(date: string): string {
  return `${AUTO_BACKUP_SNAPSHOT_KEY_PREFIX}${date}`;
}

export type AutoBackupSnapshotMeta = { date: string; timestamp: string; byteSize: number };

/** R20-fix3 (broad-sync #7): serialize every index read-modify-write
 * through one chain. deleteAutoBackupSnapshot and the daily-backup
 * hook used to race: a delete during the startup auto-backup could
 * unlist the just-written snapshot (orphan data key) or re-list a
 * deleted one whose data key was gone. Internal helpers below are
 * the UNLOCKED bodies; public entry points take the lock exactly
 * once (never call a public entry point from inside the lock). */
let autoBackupIndexChain: Promise<unknown> = Promise.resolve();
export function withAutoBackupIndexLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = autoBackupIndexChain.then(fn, fn);
  autoBackupIndexChain = run.then(() => {}, () => {});
  return run;
}

function utf8ByteSize(data: string): number {
  try {
    return new TextEncoder().encode(data || '').length;
  } catch {
    return (data || '').length;
  }
}

/** Newest first. Same count+size pruning as the hook's pruneAutoBackupSnapshots, but over the lightweight metadata index. */
/** R19-43: one entry per date (first/newest wins). A duplicated
 * date in the index shared ONE per-date data key: pruning kept one
 * entry and dropped the other, and the caller then deleted the
 * dropped entry's data key — the same key the kept entry lists —
 * leaving a listed-but-unrestorable snapshot. */
export function dedupeAutoBackupSnapshotMetas(
  metas: AutoBackupSnapshotMeta[]
): AutoBackupSnapshotMeta[] {
  const seen = new Set<string>();
  const out: AutoBackupSnapshotMeta[] = [];
  for (const m of metas || []) {
    if (!m || typeof m.date !== 'string' || seen.has(m.date)) continue;
    seen.add(m.date);
    out.push(m);
  }
  return out;
}

// R20-syncfix: a NaN/Infinity/negative byteSize (corrupt or hand-edited
// index) poisoned the running total to NaN, so `total > cap` was never
// true and the 20 MB cap silently stopped pruning. Sanitize every size
// (and the cap/count inputs) to finite non-negative numbers.
export function sanitizeAutoBackupByteSize(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

export function pruneAutoBackupSnapshotMetas(
  metas: AutoBackupSnapshotMeta[],
  maxCount: number,
  maxTotalBytes: number = AUTO_BACKUP_MAX_TOTAL_BYTES
): AutoBackupSnapshotMeta[] {
  const safeMaxCount = Number.isFinite(maxCount) ? Math.max(1, Math.floor(maxCount)) : 1;
  const safeMaxBytes = Number.isFinite(maxTotalBytes) && maxTotalBytes > 0
    ? maxTotalBytes
    : AUTO_BACKUP_MAX_TOTAL_BYTES;
  const kept = dedupeAutoBackupSnapshotMetas(metas)
    .map((m) => ({ ...m, byteSize: sanitizeAutoBackupByteSize(m.byteSize) }))
    .slice(0, safeMaxCount);
  let total = kept.reduce((sum, m) => sum + m.byteSize, 0);
  while (kept.length > 1 && total > safeMaxBytes) {
    const dropped = kept.pop();
    total -= dropped ? dropped.byteSize : 0;
  }
  return kept;
}

/**
 * Reads the snapshot metadata index (newest first). Migrates the legacy
 * format on sight: if any entry still carries its full `data` payload in
 * the single history blob, each snapshot is split out into its own
 * per-date key first, then the index is rewritten metadata-only — so the
 * migration itself is what rescues the old snapshots.
 *
 * F19 (fourth-pass review 2026-12-07): the detailed form also reports
 * whether the stored index is CORRUPT (present but unparseable / not an
 * array). Callers that rewrite the index must tell a corrupt index apart
 * from a genuinely empty one — rewriting a corrupt index as `[]` would
 * unlist every snapshot and orphan their per-date data keys.
 */
async function readAutoBackupSnapshotIndexDetailedUnlocked(): Promise<{
  metas: AutoBackupSnapshotMeta[];
  corrupt: boolean;
}> {
  const raw = await storage.getItem(AUTO_BACKUP_HISTORY_INDEX_KEY);
  if (!raw) return { metas: [], corrupt: false };
  let parsed: unknown = null;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { metas: [], corrupt: true };
    }
  } else if (Array.isArray(raw)) {
    parsed = raw;
  }
  if (!Array.isArray(parsed)) return { metas: [], corrupt: true };

  const hasLegacyPayload = parsed.some(
    (entry: any) => entry && typeof entry.data === 'string'
  );
  if (hasLegacyPayload) {
    const metas: AutoBackupSnapshotMeta[] = [];
    const seenDates = new Set<string>();
    let allPayloadsStored = true;
    for (const entry of parsed as any[]) {
      if (!entry || typeof entry.date !== 'string') continue;
      // Duplicate dates share one per-date key: keep the first (newest)
      // entry only, or a later duplicate would overwrite its payload.
      if (seenDates.has(entry.date)) continue;
      seenDates.add(entry.date);
      // R21-sync: a metadata-only legacy entry (no inline payload)
      // was listed even when no per-date data key existed — a
      // listed-but-unrestorable snapshot. Keep it only when its data
      // key really is stored (partial earlier migration).
      if (typeof entry.data !== 'string') {
        const existingData = await storage.getItem(autoBackupSnapshotKey(entry.date));
        if (typeof existingData !== 'string' || !existingData) continue;
        metas.push({
          date: entry.date,
          timestamp: typeof entry.timestamp === 'string' ? entry.timestamp : '',
          byteSize: utf8ByteSize(existingData)
        });
        continue;
      }
      metas.push({
        date: entry.date,
        timestamp: typeof entry.timestamp === 'string' ? entry.timestamp : '',
        byteSize: utf8ByteSize(entry.data)
      });
      if (typeof entry.data === 'string') {
        try {
          await storage.setItem(autoBackupSnapshotKey(entry.date), entry.data);
          // Read back: a write that silently landed nowhere must not
          // let the index rewrite below destroy the only copy.
          const stored = await storage.getItem(autoBackupSnapshotKey(entry.date));
          if (stored !== entry.data) allPayloadsStored = false;
        } catch {
          allPayloadsStored = false;
        }
      }
    }
    // R14-1: only replace the legacy blob (the sole copy of every
    // payload) with metadata once EVERY payload is verified stored
    // under its own key. On any failure the legacy blob stays intact
    // and migration retries on the next read.
    if (allPayloadsStored) {
      try {
        await storage.setItem(AUTO_BACKUP_HISTORY_INDEX_KEY, JSON.stringify(metas));
      } catch {
        // Per-date keys are written; index rewrite retries next read.
      }
    }
    return { metas, corrupt: false };
  }

  // R19-43: dedupe on read too — a duplicated date must never
  // reach the prune/delete paths as two entries for one data key.
  const deduped = dedupeAutoBackupSnapshotMetas(
    (parsed as any[])
      .filter((entry) => entry && typeof entry.date === 'string')
      .map((entry) => ({
        date: entry.date,
        timestamp: typeof entry.timestamp === 'string' ? entry.timestamp : '',
        byteSize: sanitizeAutoBackupByteSize(entry.byteSize)
      }))
  );
  return { metas: deduped, corrupt: false };
}

export async function readAutoBackupSnapshotIndexDetailed(): Promise<{
  metas: AutoBackupSnapshotMeta[];
  corrupt: boolean;
}> {
  // Locked: the legacy-migration path rewrites the index.
  return withAutoBackupIndexLock(readAutoBackupSnapshotIndexDetailedUnlocked);
}

export async function readAutoBackupSnapshotIndex(): Promise<AutoBackupSnapshotMeta[]> {
  return (await readAutoBackupSnapshotIndexDetailed()).metas;
}

/** R20-fix3 (broad-sync #7): the daily-backup save as one locked
 * index mutation — corrupt-index refusal BEFORE any write, data key
 * before the index points at it, new index before dropped snapshot
 * deletion (R12-11 ordering preserved). Throws on corrupt index /
 * write failure so the hook's failure flag surfaces it. */
export async function saveAutoBackupSnapshot(params: {
  date: string;
  timestamp: string;
  data: string;
  retentionCount: number;
}): Promise<AutoBackupSnapshotMeta[]> {
  return withAutoBackupIndexLock(async () => {
    const { metas: existingMetas, corrupt } =
      await readAutoBackupSnapshotIndexDetailedUnlocked();
    if (corrupt) {
      throw new Error(
        'Auto-backup snapshot index is corrupt — refusing to overwrite it so existing snapshots are not orphaned. Free up storage and try again.'
      );
    }
    // D16-1: never let an empty snapshot (app mounted on failed/
    // empty data) replace or prune away the last good backup. If
    // the new payload holds no core records but an existing
    // snapshot does, refuse BEFORE any write — index and data keys
    // stay exactly as they were.
    if (isEmptyBackupPayload(params.data) && existingMetas.length > 0) {
      for (const meta of existingMetas) {
        const existingData = await storage.getItem(autoBackupSnapshotKey(meta.date));
        if (shouldRefuseEmptyBackupOverwrite(params.data, existingData)) {
          throw new Error(
            'Auto-backup refused: current data is empty but an existing backup holds real records — keeping the good backup untouched.'
          );
        }
      }
    }
    const newMeta: AutoBackupSnapshotMeta = {
      date: params.date,
      timestamp: params.timestamp,
      byteSize: utf8ByteSize(params.data)
    };
    await storage.setItem(autoBackupSnapshotKey(params.date), params.data);
    const mergedMetas = [newMeta, ...existingMetas.filter((m) => m.date !== params.date)];
    const keptMetas = pruneAutoBackupSnapshotMetas(mergedMetas, params.retentionCount);
    // R19-43: never delete a date the kept index still lists.
    const keptDates = new Set(keptMetas.map((m) => m.date));
    const droppedMetas = mergedMetas.filter(
      (m) => !keptMetas.includes(m) && !keptDates.has(m.date)
    );
    await storage.setItem(AUTO_BACKUP_HISTORY_INDEX_KEY, JSON.stringify(keptMetas));
    for (const dropped of droppedMetas) {
      try {
        await storage.removeItem(autoBackupSnapshotKey(dropped.date));
      } catch {
        // A leftover orphan key is harmless; the index no longer lists it.
      }
    }
    return keptMetas;
  });
}

/** The stored backup JSON for one snapshot date (the performBackup() payload), or null. */
export async function readAutoBackupSnapshotData(date: string): Promise<string | null> {
  const val = await storage.getItem(autoBackupSnapshotKey(date));
  if (typeof val === 'string') return val;
  if (val !== null && val !== undefined) return JSON.stringify(val);
  return null;
}

/** Metadata list for the Backup Center UI (newest first). */
export async function listAutoBackupSnapshots(): Promise<AutoBackupSnapshotMeta[]> {
  const metas = await readAutoBackupSnapshotIndex();
  // CROSS A: same listed-but-unrestorable rule as the legacy branch
  // — a metadata entry whose per-date data key is gone (partial
  // delete / quota eviction) must not be listed as a snapshot. The
  // index read itself stays faithful for save/delete accounting.
  const listed: AutoBackupSnapshotMeta[] = [];
  for (const meta of metas) {
    const data = await storage.getItem(autoBackupSnapshotKey(meta.date));
    if (data !== null && data !== undefined && data !== '') listed.push(meta);
  }
  return listed;
}

/**
 * Deletes one snapshot's data key and drops it from the index.
 *
 * F19 (fourth-pass review 2026-12-07): the old order deleted the data
 * key FIRST and then rewrote the index with both failures swallowed, so
 * an index-write failure left a listed-but-unrestorable snapshot — and a
 * corrupt index (read back as `[]`) was rewritten as `[]`, unlisting
 * EVERY snapshot. Now the index is rewritten FIRST, failures are
 * surfaced (the caller must not remove the entry from the UI), a corrupt
 * index refuses the delete outright, and a data-key failure restores the
 * index entry best-effort before throwing.
 */
export async function deleteAutoBackupSnapshot(date: string): Promise<void> {
  return withAutoBackupIndexLock(() => deleteAutoBackupSnapshotUnlocked(date));
}

async function deleteAutoBackupSnapshotUnlocked(date: string): Promise<void> {
  const { metas, corrupt } = await readAutoBackupSnapshotIndexDetailedUnlocked();
  if (corrupt) {
    throw new Error(
      'Auto-backup index is corrupt — refusing to delete the snapshot so no other snapshot is unlisted. Free up storage and try again.'
    );
  }
  const kept = metas.filter((m) => m.date !== date);
  // Index first: if this write fails, the data key is untouched and the
  // snapshot stays listed AND restorable.
  await storage.setItem(AUTO_BACKUP_HISTORY_INDEX_KEY, JSON.stringify(kept));
  try {
    await storage.removeItem(autoBackupSnapshotKey(date));
  } catch (err) {
    // The index already dropped the entry — put it back so the snapshot
    // stays listed (its data is still there), then surface the failure.
    try {
      await storage.setItem(AUTO_BACKUP_HISTORY_INDEX_KEY, JSON.stringify(metas));
    } catch {
      // Best effort only — the throw below still reports the failure.
    }
    throw err;
  }
}
