import { SyncDataSource, runSyncCycle, forceFullSync } from './syncOrchestrator';
import { isPeerRePairingRequired } from './deltaBuilder';
import { SyncTriggerSource, SyncCycleReport } from '../../types';
import { connectivityEngine } from './connectivityEngine';
import { syncHistoryService } from './syncHistoryService';
import { presenceService } from './presenceService';

const DEBOUNCE_DELAY_MS = 2500;
const BACKGROUND_SYNC_INTERVAL_MS = 60000;
const LOCK_TIMEOUT_MS = 25000;
const MAX_FAILURES_BEFORE_QUARANTINE = 3;
const QUARANTINE_DURATION_MS = 5 * 60 * 1000; // 5 minutes

/** CROSS165-X3: user-initiated triggers. FIX165-E (07-5) exempted only
 * 'Manual Sync' from quarantine, but 'Force Full Sync' (RecoveryTools /
 * LinkedDevicesHub) and 'Repair Sync' are equally explicit teacher
 * actions: quarantine must neither block them (recovery is exactly when
 * the teacher forces a sync) nor be fed by their failures. */

// R40: success variant spellings + padded peer ids.
const boolishSuccess40 = (v: unknown): boolean | undefined => {
  if (typeof v === 'boolean') return v;
  if (v === 1) return true;
  if (v === 0) return false;
  const s = typeof v === 'string' ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase() : '';
  if (['true','yes','on','y','1','١','نعم','أيوه','ايوه'].includes(s)) return true;
  if (['false','no','off','n','0','٠','لا'].includes(s)) return false;
  return undefined;
};

export function isManualSyncTrigger(trigger: SyncTriggerSource): boolean {
  const t45 = String(trigger ?? '').normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase().replace(/[\s_-]+/g, ' '); // R45
  return t45 === 'manual sync' || t45 === 'force full sync' || t45 === 'repair sync';
}

/** CROSS165-X3: RecoveryTools "force full sync against all connected
 * devices" called the per-peer forceSyncPeer with NO peer id, so it
 * always failed ("Paired peer undefined not found", after resetting a
 * watermark bucket for "undefined") while the UI reported success.
 * Run every paired peer SEQUENTIALLY (executeSync holds one lock;
 * parallel calls would busy-fail) and collect per-peer failures —
 * a resolved { success: false } is a failure, not a success. */
export async function runForceFullSyncForPeers(
  peerIds: string[],
  runOne: (peerId: string) => Promise<{ success: boolean; report?: { errorMessage?: string } } | unknown>
): Promise<{ syncedPeerIds: string[]; failures: { peerId: string; error: string }[] }> {
  const syncedPeerIds: string[] = [];
  const failures: { peerId: string; error: string }[] = [];
  // Review23 round5: duplicate paired-peer rows ran the same peer's
  // force-full sync twice (and reported it twice); whitespace ids
  // were dialed as peers. One run per real peer id.
  const seenPeerIds = new Set<string>();
  for (const rawPeerId of (Array.isArray(peerIds) ? peerIds : [peerIds])) {
    const peerId = typeof rawPeerId === 'string' || typeof rawPeerId === 'number'
      ? String(rawPeerId).trim() : ''; // R45 numeric id crashed .trim
    if (!peerId || seenPeerIds.has(peerId)) continue;
    seenPeerIds.add(peerId);
    try {
      const res: any = await runOne(peerId);
      const status45 = String(res?.status ?? '').normalize('NFKC').trim().toLowerCase()
        .replace(/[\s-]+/g, '_');
      if (res && (boolishSuccess40(res.success) === false
        || status45 === 'failed' || status45 === 'error')) { // R45 status-only failure
        failures.push({ peerId, error: String(res.report?.errorMessage || res.errorMessage || 'Sync failed.') });
      } else {
        syncedPeerIds.push(peerId);
      }
    } catch (err: any) {
      failures.push({ peerId, error: err?.message || String(err) });
    }
  }
  return { syncedPeerIds, failures };
}

/**
 * Hang fix (2026-12-22): auto/background sync must never dial a
 * peer flagged requiresRePairing. Every attempt first built the
 * FULL outbound delta (getLocalData + buildOutboundDelta over
 * thousands of records, ~3 MB at 4506 records) and only then
 * failed auth — repeated on the 60 s background tick and after
 * every mutation debounce, quarantine (3 fails / 5 min) merely
 * spacing the full-delta builds out forever. Manual/force sync
 * (executeSync) is unchanged: the teacher's explicit tap still
 * attempts and reports the real error.
 */
export function isAutoSyncEligiblePeer(
  peer: unknown,
  presence: { isOnline?: unknown } | undefined | null,
  quarantined: boolean
): boolean {
  if (!peer || typeof peer !== 'object') return false;
  if (isPeerRePairingRequired(peer)) return false;
  if (quarantined) return false;
  return presence?.isOnline === true;
}

interface PeerFailureRecord {
  consecutiveFailures: number;
  lastFailureAt: number;
  quarantinedUntil: number;
}

class AutoSyncEngine {
  private syncLock: { isLocked: boolean; owner: string | null; lockedAt: number } = {
    isLocked: false,
    owner: null,
    lockedAt: 0
  };

  private debounceTimer: any = null;
  private backgroundInterval: any = null;
  private isAutoSyncEnabled: boolean = true;
  private pendingPeersToSync: Set<string> = new Set();
  private dataSource: SyncDataSource | null = null;
  private failureTracker: Map<string, PeerFailureRecord> = new Map();

  public init(dataSource: SyncDataSource) {
    this.dataSource = dataSource;
    this.startBackgroundSchedule();
  }

  public setEnabled(enabled: boolean) {
    enabled = boolishSuccess40(enabled) ?? false; // R45 'false'
    this.isAutoSyncEnabled = enabled;
    if (!enabled) {
      this.cancelPendingDebounce();
    }
  }

  public isQuarantined(peerId: string): boolean {
    const record = this.failureTracker.get(String(peerId ?? '').trim()); // R45 padded
    if (!record) return false;
    if (record.quarantinedUntil > Date.now()) {
      return true;
    }
    // Expired quarantine, reset back to 0
    if (record.quarantinedUntil > 0 && record.quarantinedUntil <= Date.now()) {
      record.quarantinedUntil = 0;
      record.consecutiveFailures = 0;
    }
    return false;
  }

  /** Device-bug fix: a fresh (re-)pairing heals the peer — failures
   * recorded against the old revoked/half-paired state must not
   * quarantine the initial sync that drains the outbox. */
  public clearQuarantine(peerId: string): void {
    this.failureTracker.delete(String(peerId ?? '').trim());
  }

  public getQuarantineInfo(peerId: string): { isQuarantined: boolean; remainingSeconds: number } {
    const record = this.failureTracker.get(String(peerId ?? '').trim()); // R45 padded
    if (!record || record.quarantinedUntil <= Date.now()) {
      return { isQuarantined: false, remainingSeconds: 0 };
    }
    const remainingSeconds = Math.ceil((record.quarantinedUntil - Date.now()) / 1000);
    return { isQuarantined: true, remainingSeconds };
  }

  private recordFailure(peerId: string) {
    const now = Date.now();
    const existing = this.failureTracker.get(peerId) || {
      consecutiveFailures: 0,
      lastFailureAt: 0,
      quarantinedUntil: 0
    };

    existing.consecutiveFailures += 1;
    existing.lastFailureAt = now;

    if (existing.consecutiveFailures >= MAX_FAILURES_BEFORE_QUARANTINE) {
      existing.quarantinedUntil = now + QUARANTINE_DURATION_MS;
      console.warn(`[AutoSyncEngine] Peer ${peerId} placed in auto-sync quarantine for 5 minutes after ${existing.consecutiveFailures} consecutive failures`);
    }

    this.failureTracker.set(peerId, existing);
  }

  private recordSuccess(peerId: string) {
    this.failureTracker.delete(String(peerId ?? '').trim());
  }

  /**
   * Called by AppContext whenever a local mutation occurs.
   * Debounces the sync trigger and coalesces rapid edits into a single sync run.
   */
  public notifyLocalMutation(_entityType?: string, _entityId?: string) {
    if (!this.isAutoSyncEnabled || !this.dataSource) return;

    const syncState = this.dataSource.getSyncState();
    const livePresences = presenceService.getPresences();

    // Check live presence status instead of stale storage.
    // Hang fix: requiresRePairing peers are never auto-dialed.
    const onlinePeers = (syncState.pairedPeers || []).filter(p =>
      isAutoSyncEligiblePeer(p, livePresences.get(p.deviceId), this.isQuarantined(p.deviceId))
    );

    if (onlinePeers.length === 0) return;

    for (const peer of onlinePeers) {
      this.pendingPeersToSync.add(peer.deviceId);
    }

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }

    this.debounceTimer = setTimeout(() => {
      this.flushPendingSyncs('Auto Sync');
    }, DEBOUNCE_DELAY_MS);
  }

  public notifyMutation(_entityType?: string, _entityId?: string) {
    this.notifyLocalMutation(_entityType, _entityId);
  }

  /**
   * Acquires the synchronization lock.
   * If an existing lock is older than LOCK_TIMEOUT_MS, it is forcefully broken to prevent deadlocks.
   */
  public acquireLock(owner: string): boolean {
    const now = Date.now();
    if (this.syncLock.isLocked) {
      if (now - this.syncLock.lockedAt > LOCK_TIMEOUT_MS) {
        console.warn(`[AutoSyncEngine] Breaking stale sync lock held by ${this.syncLock.owner}`);
        this.releaseLock(this.syncLock.owner || 'timeout');
      } else {
        return false;
      }
    }

    this.syncLock = {
      isLocked: true,
      owner,
      lockedAt: now
    };
    connectivityEngine.setSyncing(true);
    return true;
  }

  /**
   * S7-43: heartbeat renewal by the lock owner. A chunked exchange can
   * legitimately run far past LOCK_TIMEOUT_MS (one 25 s budget per chunk,
   * plus page images); without renewal a second cycle broke the "stale"
   * lock mid-merge and both cycles raced. Only the owner can renew, so a
   * genuinely dead holder still times out and gets broken as before.
   */
  public renewLock(owner: string): boolean {
    if (!this.syncLock.isLocked || this.syncLock.owner !== owner) return false;
    this.syncLock.lockedAt = Date.now();
    return true;
  }

  public releaseLock(owner: string) {
    if (this.syncLock.owner === owner || owner === 'timeout' || owner === 'force') {
      this.syncLock = {
        isLocked: false,
        owner: null,
        lockedAt: 0
      };
      connectivityEngine.setSyncing(false);
    }
  }

  public isLocked(): boolean {
    const now = Date.now();
    if (this.syncLock.isLocked && (now - this.syncLock.lockedAt > LOCK_TIMEOUT_MS)) {
      this.releaseLock('timeout');
      return false;
    }
    return this.syncLock.isLocked;
  }

  /**
   * Executes a synchronized cycle with a specific peer with mutex protection.
   */
  public async executeSync(
    peerId: string,
    trigger: SyncTriggerSource = 'Manual Sync',
    isForceFull: boolean = false
  ): Promise<{ success: boolean; report: SyncCycleReport }> {
    if (!this.dataSource) {
      throw new Error('Sync engine not initialized with data source');
    }

    // If automatic trigger and peer is quarantined, skip silently
    if (!isManualSyncTrigger(trigger) && this.isQuarantined(peerId)) {
      const skipReport: SyncCycleReport = {
        id: 'sync_quarantine_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        timestamp: Date.now(),
        peerId,
        peerName: 'Peer',
        direction: 'bidirectional',
        status: 'failed',
        entities: {},
        totalRecordsTransferred: 0,
        conflictsResolved: 0,
        durationMs: 0,
        errorMessage: 'Peer is temporarily quarantined due to consecutive connection failures.'
      };
      return { success: false, report: skipReport };
    }

    const lockKey = `sync_${peerId}_${Date.now()}`;
    const acquired = this.acquireLock(lockKey);
    if (!acquired) {
      console.warn(`[AutoSyncEngine] Sync skipped: lock is currently held by ${this.syncLock.owner}`);
      const busyReport: SyncCycleReport = {
        id: 'sync_busy_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        timestamp: Date.now(),
        peerId,
        peerName: 'Peer',
        direction: 'bidirectional',
        status: 'failed',
        entities: {},
        totalRecordsTransferred: 0,
        conflictsResolved: 0,
        durationMs: 0,
        errorMessage: 'Another synchronization cycle is currently active.'
      };
      return { success: false, report: busyReport };
    }

    // S7-43: renew the lock for as long as this cycle runs.
    const lockHeartbeat = setInterval(() => {
      this.renewLock(lockKey);
    }, Math.max(1000, Math.floor(LOCK_TIMEOUT_MS / 5)));
    try {
      let result: { success: boolean; report: SyncCycleReport };
      if (isForceFull) {
        result = await forceFullSync(peerId, this.dataSource, trigger);
      } else {
        result = await runSyncCycle(peerId, this.dataSource, trigger);
      }

      if (result.success) {
        this.recordSuccess(peerId);
        presenceService.updatePresenceManually(peerId, true);
      } else {
        // FIX165-E (07-5): manual attempts must not quarantine
        // auto-sync — quarantine only gates non-manual triggers, so
        // counting manual failures punished auto-sync for the
        // teacher retrying while the peer was offline.
        if (!isManualSyncTrigger(trigger)) this.recordFailure(peerId);
        if (result.report.errorMessage) {
          connectivityEngine.setSyncError(result.report.errorMessage);
        }
      }

      return result;
    } catch (err: any) {
      if (!isManualSyncTrigger(trigger)) this.recordFailure(peerId); // FIX165-E (07-5)
      const errorReport: SyncCycleReport = {
        id: 'sync_err_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        timestamp: Date.now(),
        peerId,
        peerName: 'Peer',
        direction: 'bidirectional',
        status: 'failed',
        entities: {},
        totalRecordsTransferred: 0,
        conflictsResolved: 0,
        durationMs: 0,
        errorMessage: err?.message || 'Sync execution failed.'
      };
      await syncHistoryService.addEntry(errorReport, trigger);
      connectivityEngine.setSyncError(errorReport.errorMessage || 'Error');
      return { success: false, report: errorReport };
    } finally {
      clearInterval(lockHeartbeat);
      this.releaseLock(lockKey);
    }
  }

  private async flushPendingSyncs(trigger: SyncTriggerSource) {
    // Review23 round5: disabling auto-sync only cancelled the pending
    // debounce — a flush already in flight kept syncing every
    // remaining peer, and its busy-requeue timer fired after the
    // toggle-off. The toggle must stop the loop, not just the timer.
    if (!this.isAutoSyncEnabled) {
      this.pendingPeersToSync.clear();
      return;
    }
    if (!this.dataSource || this.pendingPeersToSync.size === 0) return;
    if (this.isLocked()) {
      // Retry in 3 seconds if locked
      this.debounceTimer = setTimeout(() => {
        this.flushPendingSyncs(trigger);
      }, 3000);
      return;
    }

    const peerIds = Array.from(this.pendingPeersToSync);
    this.pendingPeersToSync.clear();

    for (const peerId of peerIds) {
      if (!this.isAutoSyncEnabled) {
        this.pendingPeersToSync.clear();
        return;
      }
      const { report } = await this.executeSync(peerId, trigger, false);
      if (!this.isAutoSyncEnabled) {
        this.pendingPeersToSync.clear();
        return;
      }
      // FIX165-E (07-5): the queue was cleared up front, so a peer
      // that lost the lock to a manual/background cycle between
      // peers was silently dropped. Re-queue busy peers + retry.
      if (report.id.startsWith('sync_busy_')) {
        this.pendingPeersToSync.add(peerId);
      }
    }
    if (this.pendingPeersToSync.size > 0) {
      if (this.debounceTimer) clearTimeout(this.debounceTimer);
      this.debounceTimer = setTimeout(() => {
        this.flushPendingSyncs(trigger);
      }, 3000);
    }
  }

  private backgroundSyncRunning = false;

  /**
   * S7-44: one background pass over every online, non-quarantined peer,
   * SEQUENTIALLY. The old loop fired executeSync for all peers at once:
   * the first took the lock, the rest got "busy" — the same first peer
   * won every minute and a third device never background-synced.
   */
  public async runBackgroundSyncOnce(): Promise<void> {
    if (!this.isAutoSyncEnabled || !this.dataSource || this.backgroundSyncRunning) return;
    this.backgroundSyncRunning = true;
    try {
      const syncState = this.dataSource.getSyncState();
      const livePresences = presenceService.getPresences();
      const onlinePeers = (syncState.pairedPeers || []).filter(p =>
        isAutoSyncEligiblePeer(p, livePresences.get(p.deviceId), this.isQuarantined(p.deviceId))
      );
      for (const peer of onlinePeers) {
        // Review23 round5: same toggle-off rule as flushPendingSyncs —
        // a background pass must not keep going peer after peer once
        // the teacher disabled auto-sync mid-pass.
        if (!this.isAutoSyncEnabled) break;
        try {
          await this.executeSync(peer.deviceId, 'Background Sync', false);
        } catch (err) {
          console.warn('[AutoSyncEngine] Background sync notice:', err);
        }
      }
    } finally {
      this.backgroundSyncRunning = false;
    }
  }

  private lastVisibleAt = 0;
  private resumeDeferTimer: any = null;

  private startBackgroundSchedule() {
    if (this.backgroundInterval) {
      clearInterval(this.backgroundInterval);
    }

    if (typeof window !== 'undefined') {
      // Hang hunt 2026-12-24 (resume burst): timers freeze/throttle
      // in background, so the 60s background tick, presence pulse,
      // rediscovery probe, connectivity check and notification
      // rebuild all land in the first second after resume — and a
      // background sync cycle (getLocalData + delta + merge over
      // thousands of records) stacked on top froze first taps.
      // Catch-up still runs, just a few seconds after wake.
      if (typeof document !== 'undefined' && !this.resumeListenerAttached) {
        this.resumeListenerAttached = true;
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            this.lastVisibleAt = Date.now();
          }
        });
      }
      this.backgroundInterval = setInterval(() => {
        if (!this.isAutoSyncEnabled || !this.dataSource || this.isLocked()) return;
        const sinceVisible = Date.now() - this.lastVisibleAt;
        if (this.lastVisibleAt > 0 && sinceVisible < 4000) {
          if (this.resumeDeferTimer) clearTimeout(this.resumeDeferTimer);
          this.resumeDeferTimer = setTimeout(() => {
            this.resumeDeferTimer = null;
            if (!this.isAutoSyncEnabled || !this.dataSource || this.isLocked()) return;
            void this.runBackgroundSyncOnce();
          }, 4000 - sinceVisible);
          return;
        }
        void this.runBackgroundSyncOnce();
      }, BACKGROUND_SYNC_INTERVAL_MS);
    }
  }

  private resumeListenerAttached = false;

  private cancelPendingDebounce() {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.pendingPeersToSync.clear();
  }

  public destroy() {
    if (this.resumeDeferTimer) {
      clearTimeout(this.resumeDeferTimer);
      this.resumeDeferTimer = null;
    }
    this.cancelPendingDebounce();
    if (this.backgroundInterval) {
      clearInterval(this.backgroundInterval);
      this.backgroundInterval = null;
    }
    this.releaseLock('force');
    this.failureTracker.clear();
  }
}

export const autoSyncEngine = new AutoSyncEngine();
