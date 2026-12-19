import { SyncHistoryEntry, SyncCycleReport, SyncTriggerSource } from '../../types';
import { storage } from '../storageService';

const SYNC_HISTORY_STORAGE_KEY = 'dl_sync_history_v2';
const MAX_HISTORY_RECORDS = 100;
const RETENTION_PERIOD_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

class SyncHistoryService {
  private inMemoryCache: SyncHistoryEntry[] | null = null;
  // R21-sync: a failed load must never let addEntry persist its
  // single-entry view over the unread stored history (same fail-closed
  // rule as the outgoing event queue, R19-19).
  private loadFailed = false;
  // R17-36: every read-modify-write runs through one chain. Two
  // concurrent cycles both computed `updated` from the same snapshot
  // and the second write silently dropped the first entry; a clear
  // racing an add resurrected the cleared log the same way.
  private chain: Promise<unknown> = Promise.resolve();
  private runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.then(() => undefined, () => undefined);
    return run;
  }

  public async getHistory(): Promise<SyncHistoryEntry[]> {
    return this.runExclusive(async () => [...(await this.getHistoryLocked())]);
  }

  private async getHistoryLocked(): Promise<SyncHistoryEntry[]> {
    if (this.inMemoryCache !== null) {
      return this.inMemoryCache;
    }

    try {
      // Check v2 key first, then migrate legacy v1 history if needed
      let records = await storage.getItem<SyncHistoryEntry[]>(SYNC_HISTORY_STORAGE_KEY);
      if (!records) {
        const legacyRecords = await storage.getItem<any[]>('dl_sync_history');
        if (legacyRecords && Array.isArray(legacyRecords)) {
          records = legacyRecords.map((r: any) => ({
            id: r.id || 'hist_' + (r.timestamp || Date.now()),
            timestamp: r.timestamp || Date.now(),
            trigger: (r.trigger as SyncTriggerSource) || 'Manual Sync',
            peerId: r.peerId || 'unknown',
            peerName: r.peerName || 'Peer Device',
            durationMs: r.durationMs || (r.report?.durationMs) || 0,
            uploadedCount: r.uploadedCount || 0,
            downloadedCount: r.downloadedCount || 0,
            conflictCount: r.conflictCount || (r.report?.conflictsResolved) || 0,
            status: r.status || 'success',
            summary: r.summary || 'Synced records',
            transferredCount: r.transferredCount || 0,
            report: r.report
          }));
        }
      }

      records = records || [];
      const pruned = this.pruneRecords(records);
      this.inMemoryCache = pruned;
      this.loadFailed = false;
      return pruned;
    } catch (err) {
      console.warn('[SyncHistoryService] Failed to load history:', err);
      this.loadFailed = true;
      return [];
    }
  }

  public async addEntry(
    report: SyncCycleReport,
    trigger: SyncTriggerSource = 'Manual Sync',
    uploadedCount: number = 0,
    downloadedCount: number = 0
  ): Promise<SyncHistoryEntry> {
    return this.runExclusive(() => this.addEntryLocked(report, trigger, uploadedCount, downloadedCount));
  }

  private async addEntryLocked(
    report: SyncCycleReport,
    trigger: SyncTriggerSource = 'Manual Sync',
    uploadedCount: number = 0,
    downloadedCount: number = 0
  ): Promise<SyncHistoryEntry> {
    const existing = await this.getHistoryLocked();
    const entryId = report.id || ('hist_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));

    // Check if an entry for the same report ID or identical peer + timestamp window already exists (#18)
    const duplicateExisting = existing.find(
      item =>
        item.id === entryId ||
        (item.peerId === report.peerId &&
          item.status === report.status &&
          Math.abs((item.timestamp || 0) - (report.timestamp || 0)) < 1500 &&
          item.transferredCount === report.totalRecordsTransferred)
    );

    const effectiveId = duplicateExisting ? duplicateExisting.id : entryId;
    const effectiveTrigger =
      trigger !== 'Manual Sync'
        ? trigger
        : duplicateExisting?.trigger || trigger;

    const newEntry: SyncHistoryEntry = {
      id: effectiveId,
      timestamp: report.timestamp || Date.now(),
      trigger: effectiveTrigger,
      peerId: report.peerId,
      peerName: report.peerName,
      durationMs: report.durationMs || 0,
      uploadedCount: uploadedCount || duplicateExisting?.uploadedCount || 0,
      downloadedCount: downloadedCount || duplicateExisting?.downloadedCount || 0,
      conflictCount: report.conflictsResolved || 0,
      status: report.status,
      summary: report.status === 'failed' 
        ? `Failed: ${report.errorMessage || 'Unknown error'}`
        : `${report.totalRecordsTransferred} records synced (${report.conflictsResolved} conflicts)`,
      transferredCount: report.totalRecordsTransferred,
      report
    };

    // Replace if same ID already exists, otherwise prepend
    const existingFiltered = existing.filter(item => item.id !== newEntry.id);
    const updated = [newEntry, ...existingFiltered];
    const pruned = this.pruneRecords(updated);
    if (this.loadFailed) {
      // Stored history unread — keep the new entry in memory only;
      // persisting now would erase every stored entry. Next load
      // retries (cache stays null).
      console.warn('[SyncHistoryService] History unread; entry kept in memory, stored history untouched.');
      return newEntry;
    }
    this.inMemoryCache = pruned;

    try {
      await storage.setItem(SYNC_HISTORY_STORAGE_KEY, pruned);
    } catch (err) {
      console.warn('[SyncHistoryService] Failed to persist entry:', err);
    }

    return newEntry;
  }

  public async clearHistory(): Promise<void> {
    return this.runExclusive(async () => {
      // CROSS A: fail-closed like addEntry — if the remove fails,
      // the stored history is still there, so the cache must not
      // pretend it is empty (the next add would persist its
      // single-entry view over the unread stored history).
      try {
        await storage.removeItem(SYNC_HISTORY_STORAGE_KEY);
        await storage.removeItem('dl_sync_history');
      } catch (err) {
        this.inMemoryCache = null;
        this.loadFailed = true;
        throw err;
      }
      this.inMemoryCache = [];
      this.loadFailed = false;
    });
  }

  private pruneRecords(records: SyncHistoryEntry[]): SyncHistoryEntry[] {
    const now = Date.now();
    const cutoffTime = now - RETENTION_PERIOD_MS;
    const seenIds = new Set<string>();

    // Filter valid records, deduplicate by ID, sort by descending timestamp, and cap at MAX_HISTORY_RECORDS
    return records
      .filter(r => {
        // R21-sync: NaN timestamps passed `timestamp < cutoff` (false)
        // and poisoned the sort; Infinity never aged out.
        // CROSS A: a far-future timestamp never ages out and pins
        // itself at the top of the history forever.
        if (!r || typeof r.timestamp !== 'number' || !Number.isFinite(r.timestamp)
          || r.timestamp < cutoffTime || r.timestamp > now + 5 * 60 * 1000) {
          return false;
        }
        const recordId = r.id || `hist_${r.timestamp}`;
        if (seenIds.has(recordId)) {
          return false;
        }
        seenIds.add(recordId);
        return true;
      })
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, MAX_HISTORY_RECORDS);
  }
}

export const syncHistoryService = new SyncHistoryService();
