import { SyncHistoryEntry, SyncCycleReport, SyncTriggerSource } from '../../types';
import { storage } from '../storageService';

const SYNC_HISTORY_STORAGE_KEY = 'dl_sync_history_v2';
const MAX_HISTORY_RECORDS = 100;
const RETENTION_PERIOD_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

/** Round34: stored-row shape parity — ISO/epoch-s/Arabic timestamps were
 * pruned as corrupt, string/Arabic counts zeroed, boolean counts could
 * invent, status ' Failed ' read back as success, padded duplicate ids
 * both survived. Same spellings as the other sync readers. */
const foldHistDigits = (t: string): string => t.replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) => {
  const c = d.charCodeAt(0);
  return String(c - (c >= 0xFF10 ? 0xFF10 : c >= 0x06F0 ? 0x06F0 : 0x0660));
});
const histNum = (v: unknown): number | undefined => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v !== 'string' || !v.trim()) return undefined;
  const t = foldHistDigits(v.trim()).replace(/[,\s]/g, '');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : undefined;
};
const histCount = (v: unknown): number => {
  const n = histNum(v);
  return n !== undefined && n > 0 ? Math.floor(n) : 0;
};
const histTs = (v: unknown): number => {
  const n = histNum(v);
  if (n !== undefined && n > 0) return n < 1e11 ? n * 1000 : n;
  if (typeof v === 'string' && v.trim()) {
    const parsed = Date.parse(foldHistDigits(v.trim()));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (v && typeof v === 'object') {
    const sec = histNum((v as any).seconds ?? (v as any)._seconds);
    if (sec !== undefined && sec > 0) return sec * 1000;
  }
  return 0;
};
const histStatus = (v: unknown): SyncHistoryEntry['status'] => {
  const t = typeof v === 'string' ? v.normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  if (['failed','failure','error','فشل','فاشلة','فاشل'].includes(t)) return 'failed'; // R45 Arabic
  if (['partial','partially','جزئي','جزئية'].includes(t)) return 'partial';
  return 'success';
};
const histId45 = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const histId = histId45;
const histTrigger45 = (v: unknown): SyncTriggerSource => {
  const t = typeof v === 'string' ? v.normalize('NFKC').trim().toLowerCase()
    .replace(/[\s_-]+/g, ' ') : '';
  const map: Record<string, SyncTriggerSource> = {
    'manual sync': 'Manual Sync', 'force full sync': 'Force Full Sync',
    'repair sync': 'Repair Sync', 'auto sync': 'Auto Sync' as SyncTriggerSource,
    'background sync': 'Background Sync' as SyncTriggerSource,
  };
  return map[t] || (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) as SyncTriggerSource : 'Manual Sync');
};

class SyncHistoryService {
  private inMemoryCache: SyncHistoryEntry[] | null = null;
  // R21-sync: a failed load must never let addEntry persist its
  // single-entry view over the unread stored history (same fail-closed
  // rule as the outgoing event queue, R19-19).
  private loadFailed = false;
  // Review23 round12: entries added while the stored history was
  // unread were returned to the caller but kept NOWHERE — the next
  // successful load silently dropped them. Retain them here and
  // merge + persist on the first successful load.
  private pendingEntries: SyncHistoryEntry[] = [];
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
          records = legacyRecords.filter((r: any) => r && typeof r === 'object').map((r: any) => ({
            id: histId45(r.id) || 'hist_' + (histTs(r.timestamp) || Date.now()),
            timestamp: r.timestamp || Date.now(),
            trigger: histTrigger45(r.trigger),
            peerId: histId45(r.peerId) || 'unknown',
            peerName: typeof r.peerName === 'string' && r.peerName.trim() ? r.peerName : 'Peer Device',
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

      // Review23 round6: a non-array stored value (corrupt/imported)
      // crashed pruneRecords, marked loadFailed, and history could
      // never persist again. It is empty history, not a load failure.
      if (!Array.isArray(records)) records = [];
      const pending = this.pendingEntries;
      const pruned = this.pruneRecords([...pending, ...records]);
      this.inMemoryCache = pruned;
      this.loadFailed = false;
      if (pending.length > 0) {
        this.pendingEntries = [];
        try {
          await storage.setItem(SYNC_HISTORY_STORAGE_KEY, pruned);
        } catch (err) {
          console.warn('[SyncHistoryService] Failed to persist merged history:', err);
        }
      }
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
    report = (report && typeof report === 'object' ? report : {}) as SyncCycleReport;
    const entryId = histId45(report.id)
      || ('hist_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));

    // Check if an entry for the same report ID or identical peer + timestamp window already exists (#18)
    const duplicateExisting = [...this.pendingEntries, ...existing].find(
      item =>
        histId45(item.id) === entryId ||
        (histId45(item.peerId) === histId45(report.peerId) &&
          histStatus(item.status) === histStatus(report.status) &&
          Math.abs(histTs(item.timestamp) - histTs(report.timestamp)) < 1500 &&
          histCount(item.transferredCount) === histCount(report.totalRecordsTransferred))
    );

    const effectiveId = duplicateExisting ? duplicateExisting.id : entryId;
    const trigger45 = histTrigger45(trigger);
    const effectiveTrigger = trigger45 !== 'Manual Sync'
      ? trigger45 : duplicateExisting?.trigger || trigger45;

    // Round12: a far-future / long-expired report stamp was pruned
    // out of the very history addEntry claimed to have written.
    // The cycle just ran — an out-of-retention stamp is a bad clock,
    // so record it at now instead of dropping it.
    const rawTs = histTs(report.timestamp);
    const entryTs = rawTs >= Date.now() - RETENTION_PERIOD_MS
      && rawTs <= Date.now() + 5 * 60 * 1000 && rawTs > 0 ? rawTs : Date.now();
    const newEntry: SyncHistoryEntry = {
      id: effectiveId,
      timestamp: entryTs,
      trigger: effectiveTrigger,
      peerId: histId45(report.peerId) || 'unknown',
      peerName: typeof report.peerName === 'string' && report.peerName.trim() ? report.peerName.trim().slice(0, 120) : 'Peer Device',
      durationMs: histCount(report.durationMs),
      uploadedCount: histCount(uploadedCount) || duplicateExisting?.uploadedCount || 0,
      downloadedCount: histCount(downloadedCount) || duplicateExisting?.downloadedCount || 0,
      conflictCount: histCount(report.conflictsResolved),
      status: histStatus(report.status),
      summary: histStatus(report.status) === 'failed'
        ? `Failed: ${typeof report.errorMessage === 'string' && report.errorMessage.trim() ? report.errorMessage.trim().slice(0, 200) : 'Unknown error'}`
        : `${histCount(report.totalRecordsTransferred)} records synced (${histCount(report.conflictsResolved)} conflicts)`,
      transferredCount: histCount(report.totalRecordsTransferred),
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
      this.pendingEntries = [
        newEntry,
        ...this.pendingEntries.filter((e) => e.id !== newEntry.id),
      ];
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
      this.pendingEntries = [];
    });
  }

  private pruneRecords(records: SyncHistoryEntry[]): SyncHistoryEntry[] {
    const now = Date.now();
    const cutoffTime = now - RETENTION_PERIOD_MS;
    const seenIds = new Set<string>();

    // Filter valid records, deduplicate by ID, sort by descending timestamp, and cap at MAX_HISTORY_RECORDS
    return (Array.isArray(records) ? records : [])
      .map(r => (r && typeof r === 'object' ? { ...r, timestamp: histTs((r as any).timestamp) } : r))
      .filter(r => {
        // R21-sync: NaN timestamps passed `timestamp < cutoff` (false)
        // and poisoned the sort; Infinity never aged out.
        // CROSS A: a far-future timestamp never ages out and pins
        // itself at the top of the history forever.
        if (!r || !r.timestamp
          || r.timestamp < cutoffTime || r.timestamp > now + 5 * 60 * 1000) {
          return false;
        }
        const recordId = histId(r.id) || `hist_${r.timestamp}`;
        if (seenIds.has(recordId)) {
          return false;
        }
        seenIds.add(recordId);
        return true;
      })
      // Review23 round6: object/NaN fields from corrupt stored rows
      // reached the history UI (React object-child crash, NaN counts).
      .map(r => ({
        ...r,
        id: histId(r.id) || `hist_${r.timestamp}`,
        peerId: histId(r.peerId) || 'unknown',
        peerName: typeof r.peerName === 'string' && r.peerName.trim() ? r.peerName.trim().slice(0, 120) : 'Peer Device',
        summary: typeof r.summary === 'string' ? r.summary.slice(0, 300) : 'Synced records',
        status: histStatus(r.status),
        durationMs: histCount(r.durationMs),
        uploadedCount: histCount(r.uploadedCount),
        downloadedCount: histCount(r.downloadedCount),
        conflictCount: histCount(r.conflictCount),
        transferredCount: histCount(r.transferredCount),
        trigger: histTrigger45((r as any).trigger), // R45 object trigger reached UI
      }))
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, MAX_HISTORY_RECORDS);
  }
}

export const syncHistoryService = new SyncHistoryService();
