import { 
  SyncStateMetadata, 
  PairedPeer, 
  SyncableRecord, 
  SyncDeltaPayload, 
  SyncCycleReport, 
  SyncEntityDiff, 
  SyncConflictRecord,
  SyncTriggerSource,
  FinanceAccount,
  FinanceTransaction,
  DEFAULT_CAPABILITIES,
  CURRENT_SYNC_PROTOCOL_VERSION,
  PurgedRecordTombstone,
  PeerWatermarkTable,
  TeacherSettingsRecord
} from '../../types';
import { exchangeDeltas, fetchPeerPageImageManifest, fetchPeerPageImageChunk } from './syncClient';
import { buildOutboundDelta, updateWatermarks, resetWatermarksForPeer, isDangerousWatermarkKey, safeRevision, preloadSyncDeltaModules } from './deltaBuilder';
// Bundle team E: mergeEngine loads on demand; async sync entry
// points await preloadMergeEngine() before merging (exact), sync
// helpers fail closed until it lands.
type MergeEngineModule = typeof import('./mergeEngine');
let mergeEngineModule: MergeEngineModule | null = null;
let mergeEnginePromise: Promise<MergeEngineModule> | null = null;
const preloadMergeEngine = (): Promise<MergeEngineModule> => {
  if (!mergeEnginePromise) {
    mergeEnginePromise = import('./mergeEngine')
      .then((m) => { mergeEngineModule = m; return m; })
      .catch((err) => { mergeEnginePromise = null; throw err; });
  }
  return mergeEnginePromise;
};
const isDeletedSyncRecord = (item: any): boolean => {
  if (mergeEngineModule) return mergeEngineModule.isDeletedSyncRecord(item);
  void preloadMergeEngine().catch(() => undefined);
  if (!item || typeof item !== 'object') return false;
  const status = typeof item.status === 'string' ? item.status.trim().toLowerCase() : '';
  return item.deleted === true || item.isDeleted === true || item.deletedFlag === true
    || status === 'deleted' || status === 'archived';
};
const mergeEntities: MergeEngineModule['mergeEntities'] = ((local: any[], incoming: any[], opts?: any) => {
  if (!mergeEngineModule) throw new Error('mergeEngine chunk not loaded yet; sync merge deferred');
  return (mergeEngineModule.mergeEntities as any)(local, incoming, opts);
}) as MergeEngineModule['mergeEntities'];
const mergePurgedTombstones: MergeEngineModule['mergePurgedTombstones'] = (local, incoming) => {
  if (!mergeEngineModule) throw new Error('mergeEngine chunk not loaded yet; sync merge deferred');
  return mergeEngineModule.mergePurgedTombstones(local, incoming);
};
const mergeRecentlyDeleted: MergeEngineModule['mergeRecentlyDeleted'] = (local, incoming) => {
  if (!mergeEngineModule) throw new Error('mergeEngine chunk not loaded yet; sync merge deferred');
  return mergeEngineModule.mergeRecentlyDeleted(local, incoming);
};
import { syncHistoryService } from './syncHistoryService';
import { negotiateProtocol, adaptOutboundPayloadForPeer } from './protocolNegotiator';
import { syncEventQueue, normalizeSyncEventType, parseSyncEventTimestampMs } from './syncEventQueue'; // R38 variant inbound events
import { recalculateAllAccountBalances } from '../financeService';
import { storage } from '../storageService';
import { isLegacyLanOnlyPeer, sanitizeSyncStateForStorage } from './syncMigration';
import {
  DEFAULT_PAGE_IMAGE_CHUNK_SIZE,
  GrammarPageImageChunk,
  MAX_PAGE_IMAGE_BASE64_CHARS,
  MAX_PAGE_IMAGES_BUNDLE_CHARS,
  MAX_PAGE_IMAGES_PER_BUNDLE,
  PageImageChunkAssembler,
  computePageImageChecksum,
  getAllStoredPageImageRecords,
  getPageImageRecord,
  hasPageImageRecord,
  listStoredPageImageIds,
  savePageImageRecord,
  splitPageImageIntoChunks
} from '../../shared/lernstudioPageImageStore';

/**
 * S8-8: ONE merge queue for both directions. The outbound lock in
 * autoSyncEngine never covered inbound exchanges, so an inbound merge
 * could race an outbound merge (both read-modify-write the same
 * collections). The queue wraps only the merge/persist phase — never
 * the network wait — so two devices syncing to each other cannot
 * deadlock: each inbound handler runs while the other's outbound is
 * still waiting for its response.
 */
let syncMergeQueue: Promise<unknown> = Promise.resolve();
// Round26: synced/imported status spellings (' Cancelled ', ' Archived ')
// classify like the canonical token, as lessons-domain normToken does.
// Round30: separator spellings ('needs-update', 'in progress') and US
// 'canceled' canonicalize like backupEngine does for imported rows.
const normStatusTok = (v: unknown): string => {
  const t = typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '') : '';
  return t === 'canceled' ? 'cancelled' : t;
};

// R40: exchange/authority flags carried variant spellings ('نعم'/1/
// fullwidth) from synced/backup peers; ===true pre-booleanised them
// away before deltaBuilder's R39 reader ever saw them.
const boolishExchange40 = (v: unknown): boolean =>
  v === true || v === 1 || (typeof v === 'string' &&
    ['true','yes','on','y','1','١','نعم','أيوه','ايوه']
      .includes(v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()));
// R42: page-image/peer numerics round-trip as Arabic/string shapes.
const numShape42 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFKC').trim()
    .replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) =>
      String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0xFF10 ? 0xFF10 : d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
const trimPeerId40 = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';

export function runSyncMergeExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = syncMergeQueue.then(fn, fn);
  syncMergeQueue = run.then(() => undefined, () => undefined);
  return run;
}
async function acquireSyncMergeLock(): Promise<() => void> {
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const prev = syncMergeQueue;
  syncMergeQueue = prev.then(() => held, () => held);
  await prev.catch(() => undefined);
  let released = false;
  return () => { if (!released) { released = true; release(); } };
}

export interface SyncDataSource {
  getLocalData: () => Record<string, SyncableRecord[]>;
  getSyncState: () => SyncStateMetadata & { pairedPeers?: PairedPeer[] };
  saveMergedData: (key: string, data: SyncableRecord[]) => Promise<void>;
  updateSyncState: (newState: SyncStateMetadata & { pairedPeers?: PairedPeer[] }) => Promise<void>;
}

/**
 * Saves a sync cycle report to the persistent history log.
 */
async function recordSyncHistory(
  report: SyncCycleReport,
  trigger: SyncTriggerSource = 'Manual Sync',
  uploadedCount: number = 0,
  downloadedCount: number = 0
): Promise<void> {
  try {
    await syncHistoryService.addEntry(report, trigger, uploadedCount, downloadedCount);
  } catch (err) {
    console.warn('Failed to record sync history:', err);
  }
}

/**
 * H15/M1 — per-peer protocol state that only ever travels on a confirmed
 * exchange. The initiator builds its outbound before the exchange, but the
 * acks/deferrals it owes the peer are only known after processing the
 * previous response — so they wait here until the next outbound is built,
 * and are dropped only once that outbound was actually delivered AND the
 * inbound merge succeeded (G9: dropping on exchange success alone lost
 * them whenever the merge afterwards threw). A failed exchange or a failed
 * merge keeps them for the retry. The map is also persisted (see
 * persistPendingPeerExtras) so an app restart does not drop it either.
 */
interface PendingPeerExtras {
  /** Sync-event ids this device applied from the peer: the peer may clear them. */
  appliedEventIds: string[];
  /** Record ids this device deferred (M1): the peer must re-send them. */
  deferredByMe: string[];
  /** Record ids the peer deferred (M1): force-include them next time. */
  deferredByPeer: string[];
}
const pendingPeerExtras = new Map<string, PendingPeerExtras>();

function peekPendingPeerExtras(peerId: string): PendingPeerExtras {
  const existing = pendingPeerExtras.get(peerId);
  return existing
    ? { appliedEventIds: [...existing.appliedEventIds], deferredByMe: [...existing.deferredByMe], deferredByPeer: [...existing.deferredByPeer] }
    : { appliedEventIds: [], deferredByMe: [], deferredByPeer: [] };
}

// R17-35: peers whose extras were cleared this session. If the clear's
// persist fails, the stored snapshot still holds the old extras and
// the next restore unioned them back (stale acks, repeated resends).
// The restore now skips cleared peers and re-persists to heal storage.
const clearedPendingPeerExtras = new Map<string, Set<string>>();

function rememberPendingPeerExtras(peerId: string, extras: Partial<PendingPeerExtras>): void {
  if (!peerId) return;
  const existing = pendingPeerExtras.get(peerId) || { appliedEventIds: [], deferredByMe: [], deferredByPeer: [] };
  // Round2-D: non-string ids from a corrupt snapshot/peer payload
  // unioned and persisted forever; cap each list like the cleared
  // set so a hostile/buggy peer cannot grow storage unboundedly.
  const mergeIds = (a: string[], b?: string[]) =>
    Array.from(new Set([...a, ...(b || [])].filter(id => typeof id === 'string' && id))).slice(-5000);
  pendingPeerExtras.set(peerId, {
    appliedEventIds: mergeIds(existing.appliedEventIds, extras.appliedEventIds),
    deferredByMe: mergeIds(existing.deferredByMe, extras.deferredByMe),
    deferredByPeer: mergeIds(existing.deferredByPeer, extras.deferredByPeer)
  });
  persistPendingPeerExtras();
}

function clearPendingPeerExtras(peerId: string): void {
  const existing = pendingPeerExtras.get(peerId);
  let clearedIds = clearedPendingPeerExtras.get(peerId) || new Set<string>();
  // Bound the session tombstone set; the newest clear is what a stale
  // snapshot could resurrect, ancient ids are long healed in storage.
  if (clearedIds.size > 5000) clearedIds = new Set<string>();
  if (existing) {
    [...existing.appliedEventIds, ...existing.deferredByMe, ...existing.deferredByPeer]
      .forEach(id => clearedIds.add(id));
  }
  clearedPendingPeerExtras.set(peerId, clearedIds);
  pendingPeerExtras.delete(peerId);
  persistPendingPeerExtras();
}

/**
 * G9 (sixth-pass 2026-12-07): the extras map used to live in memory only,
 * so an app restart between receiving a deferred list and the next
 * exchange dropped it the same way a merge failure did (the M1
 * force-include list — `deferredByPeer` — could then let a deferred record
 * be shadowed forever). The map is now persisted on every remember/clear
 * (small: a few id lists) and restored at the start of each runSyncCycle,
 * so a restart no longer loses what this device owes the peer. The write
 * is fire-and-forget — a storage failure must never fail a sync cycle —
 * and the in-memory map stays the live store; `__flush…ForTests` lets
 * tests await the durable write.
 */
const PENDING_PEER_EXTRAS_STORAGE_KEY = 'dl_pending_peer_extras_v1';
let pendingPeerExtrasPersistPromise: Promise<void> = Promise.resolve();

function persistPendingPeerExtras(): void {
  try {
    const snapshot: Record<string, PendingPeerExtras> = {};
    pendingPeerExtras.forEach((extras, peer) => {
      if (peer === '__proto__' || peer === 'constructor' || peer === 'prototype') return;
      snapshot[peer] = {
        appliedEventIds: [...extras.appliedEventIds],
        deferredByMe: [...extras.deferredByMe],
        deferredByPeer: [...extras.deferredByPeer]
      };
    });
    // R17-35: serialize writes — a slow earlier snapshot landing after
    // a later clear resurrects the cleared extras the same way a
    // failed clear-write does. Each write snapshots at call time and
    // runs after the previous one settles; a failure leaves the
    // in-memory map + cleared set authoritative for the next restore,
    // which re-persists (heals) instead of unioning the stale copy.
    const write = () => storage.setItem(PENDING_PEER_EXTRAS_STORAGE_KEY, snapshot);
    pendingPeerExtrasPersistPromise = pendingPeerExtrasPersistPromise
      .then(write, write)
      .catch(() => {});
  } catch {
    // In-memory only from here on; sync must never fail on persistence.
  }
}

async function restorePendingPeerExtrasFromStorage(): Promise<void> {
  try {
    const snapshot = await storage.getItem<Record<string, PendingPeerExtras>>(
      PENDING_PEER_EXTRAS_STORAGE_KEY
    );
    if (!snapshot || typeof snapshot !== 'object') return;
    let skippedCleared = false;
    for (const [peer, extras] of Object.entries(snapshot)) {
      if (!extras || typeof extras !== 'object') continue;
      // R17-35: never resurrect extras cleared this session (their
      // clear-write may have failed, leaving this stale snapshot).
      // Ids remembered again since the clear live in the in-memory
      // map already; filtering the stored copy cannot drop them.
      const clearedIds = clearedPendingPeerExtras.get(peer);
      const fresh = (ids: unknown): string[] =>
        (Array.isArray(ids) ? ids : []).filter(id => !clearedIds?.has(id));
      if (clearedIds && fresh(extras.appliedEventIds).length !== (extras.appliedEventIds?.length || 0)) skippedCleared = true;
      // remember() unions with whatever is already in memory, so a
      // restore never clobbers extras remembered since the last persist.
      const restored = {
        appliedEventIds: fresh(extras.appliedEventIds),
        deferredByMe: fresh(extras.deferredByMe),
        deferredByPeer: fresh(extras.deferredByPeer)
      };
      if (restored.appliedEventIds.length || restored.deferredByMe.length || restored.deferredByPeer.length) {
        rememberPendingPeerExtras(peer, restored);
      } else if (clearedIds) {
        skippedCleared = true;
      }
    }
    // Heal storage so the stale cleared extras do not survive a restart.
    if (skippedCleared) persistPendingPeerExtras();
  } catch {
    // Missing/corrupt snapshot: keep the in-memory map as-is.
  }
}

/** Test hook: clears in-memory pending peer extras (and the persisted copy). */
export function __resetPendingPeerExtrasForTests(): void {
  pendingPeerExtras.clear();
  clearedPendingPeerExtras.clear();
  try {
    const remove = () => storage.removeItem(PENDING_PEER_EXTRAS_STORAGE_KEY);
    pendingPeerExtrasPersistPromise = pendingPeerExtrasPersistPromise
      .then(remove, remove)
      .catch(() => {});
  } catch {
    // Ignore — the in-memory map is already cleared.
  }
}

/** Test hook: await the last durable write of the extras map. */
export async function __flushPendingPeerExtrasForTests(): Promise<void> {
  await pendingPeerExtrasPersistPromise;
}

/**
 * Test hook: simulates an app restart for the extras map — drops ONLY the
 * in-memory copy, leaving the persisted snapshot intact, so a test can
 * prove the next runSyncCycle restores what was owed.
 */
export function __simulatePendingPeerExtrasRestartForTests(): void {
  pendingPeerExtras.clear();
  clearedPendingPeerExtras.clear();
}

/** Round4: drop dangerous origins / unsafe revisions already sitting
 * in a persisted bucket, not only the incoming ones. */
function cleanWatermarkBucket(bucket: Record<string, number> | undefined): void {
  if (!bucket || typeof bucket !== 'object') return;
  for (const originId of Object.keys(bucket)) {
    const safe = isDangerousWatermarkKey(originId) ? 0 : safeRevision(bucket[originId]);
    if (safe) bucket[originId] = safe; else delete bucket[originId];
  }
}

/**
 * H15 — folds the peer's watermark report into our table for that peer.
 * `inboundPeerWatermarks[ourDeviceId][origin]` is the highest revision of
 * origin's records the peer has exchanged with us: it only advances when
 * the peer received records from us (its received-advance) or sent records
 * to us after a successful exchange (its sent-advance, which implies we
 * responded, i.e. we received them). Either way the revision genuinely
 * crossed this pairing, so it is a confirmed delivery ack for our sends —
 * unlike the old code, which advanced our sent watermark the moment the
 * response was built, before the peer ever saw it.
 */
export function foldPeerWatermarkAck(
  currentTable: PeerWatermarkTable,
  peerId: string,
  inboundPeerWatermarks: PeerWatermarkTable | undefined,
  localDeviceId: string
): { table: PeerWatermarkTable; advanced: boolean } {
  const newTable: PeerWatermarkTable = JSON.parse(JSON.stringify(currentTable || {}));
  let advanced = false;
  // Review23 round4: '__proto__' peer/origin ids polluted
  // Object.prototype through this two-level assignment (see
  // deltaBuilder), and fractional/unsafe ack revisions (9.7, 1e308)
  // persisted verbatim while every other watermark path floors and
  // safe-integer-checks them.
  for (const tablePeerId of Object.keys(newTable)) {
    if (isDangerousWatermarkKey(tablePeerId)) delete newTable[tablePeerId];
  }
  if (isDangerousWatermarkKey(peerId) || isDangerousWatermarkKey(localDeviceId)) {
    return { table: newTable, advanced };
  }
  const acked = inboundPeerWatermarks?.[localDeviceId];
  if (!acked || typeof acked !== 'object') return { table: newTable, advanced };
  if (!newTable[peerId]) newTable[peerId] = {};
  cleanWatermarkBucket(newTable[peerId]);
  for (const [originId, rev] of Object.entries(acked)) {
    if (!originId || isDangerousWatermarkKey(originId)) continue;
    const safeRev = safeRevision(rev);
    if (!safeRev) continue;
    const current = safeRevision(newTable[peerId][originId]);
    if (safeRev > current) {
      newTable[peerId][originId] = safeRev;
      advanced = true;
    }
  }
  return { table: newTable, advanced };
}

/**
 * S7-45: completion writes re-read the CURRENT sync state and merge only
 * this cycle's watermark/presence fields into it. Writing
 * {...snapshotFromCycleStart, pairedPeers} resurrected a peer unpaired
 * during a long exchange (with its token) and clobbered any other state
 * change made meanwhile. If the peer is no longer paired, its presence
 * patch and watermark entry are dropped — never re-added.
 */
async function writeSyncStateAfterExchange(
  dataSource: SyncDataSource,
  peerId: string,
  opts: {
    peerPatch?: Partial<PairedPeer>;
    watermarks?: PeerWatermarkTable;
    sanitize?: boolean;
  }
): Promise<void> {
  const fresh = dataSource.getSyncState();
  const pairedPeers = [...(fresh.pairedPeers || [])];
  const peerIndex = pairedPeers.findIndex((p) => p.deviceId === peerId);
  if (peerIndex !== -1 && opts.peerPatch) {
    pairedPeers[peerIndex] = { ...pairedPeers[peerIndex], ...opts.peerPatch };
  }
  let peerWatermarkTable = fresh.peerWatermarkTable || {};
  if (opts.watermarks) {
    const merged: PeerWatermarkTable = JSON.parse(JSON.stringify(peerWatermarkTable));
    for (const existingPeerId of Object.keys(merged)) {
      if (isDangerousWatermarkKey(existingPeerId)) delete merged[existingPeerId];
      else cleanWatermarkBucket(merged[existingPeerId]);
    }
    for (const [tablePeerId, origins] of Object.entries(opts.watermarks)) {
      if (tablePeerId === peerId && peerIndex === -1) continue;
      // Round4: same prototype-pollution / unsafe-revision guard as
      // foldPeerWatermarkAck — this merge writes the persisted table.
      if (isDangerousWatermarkKey(tablePeerId)) continue;
      if (!origins || typeof origins !== 'object') continue;
      if (!merged[tablePeerId]) merged[tablePeerId] = {};
      for (const [originId, rev] of Object.entries(origins)) {
        if (isDangerousWatermarkKey(originId)) continue;
        const safeRev = safeRevision(rev);
        if (!safeRev) continue;
        merged[tablePeerId][originId] = Math.max(safeRevision(merged[tablePeerId][originId]), safeRev);
      }
    }
    peerWatermarkTable = merged;
  }
  const next = { ...fresh, pairedPeers, peerWatermarkTable };
  await dataSource.updateSyncState(opts.sanitize ? sanitizeSyncStateForStorage(next) : next);
}

/**
 * Extracts authoritative PurgedRecordTombstones from both local data and an inbound P2P delta,
 * merges them into local `settings[0].recentlyDeleted`, and sweeps all local collections
 * (`groups`, `students`, `lessons`, `schoolNotes`, `notifications`) so incoming tombstones
 * remove already-existing active records even when the peer delta omits those entity arrays.
 */
async function ingestAndSweepPurgedTombstonesOnDataSource(
  localData: Record<string, SyncableRecord[]>,
  inboundDelta: SyncDeltaPayload,
  dataSource: SyncDataSource,
  entityDiffs?: Record<string, SyncEntityDiff>
): Promise<{
  activePurgedRecords: PurgedRecordTombstone[];
  hasAuthoritativeTombstones: boolean;
}> {
  const localSettings = Array.isArray(localData['settings']) ? (localData['settings'] as TeacherSettingsRecord[]) : [];
  const localTeacherSettings = localSettings.find(s => s && s.id === 'singleton_teacher_settings');

  const inboundSettings = Array.isArray(inboundDelta.records?.['settings'])
    ? (inboundDelta.records['settings'] as TeacherSettingsRecord[])
    : [];
  const inboundTeacherSettings = inboundSettings.find(s => s && s.id === 'singleton_teacher_settings');

  const hasInboundSettingsTombstones = Boolean(
    inboundTeacherSettings &&
    inboundTeacherSettings.recentlyDeleted &&
    Array.isArray(inboundTeacherSettings.recentlyDeleted.purgedRecords)
  );
  const hasTopLevelTombstones = Array.isArray(inboundDelta.purgedRecords);
  // M1: an empty purgedRecords array is NOT evidence of anything — the
  // sender may simply never have learned of deletions made elsewhere — so
  // it must not count as authoritative, and neither does a bare flag. The
  // sender's claim is trusted only when it is backed by evidence the
  // receiver can check: a non-empty purge list travelling with this delta,
  // or a prior completed exchange with this sender (its tombstones have
  // already flowed to us once). Otherwise unknown active records are
  // deferred until the next cycle, when the exchange exists.
  const inboundPurgedCount =
    (Array.isArray(inboundDelta.purgedRecords) ? inboundDelta.purgedRecords.length : 0) +
    (Array.isArray(inboundTeacherSettings?.recentlyDeleted?.purgedRecords)
      ? inboundTeacherSettings.recentlyDeleted.purgedRecords.length
      : 0);
  let hasPriorSyncWithSender = false;
  try {
    const receiverState = dataSource.getSyncState();
    const senderPeer = (receiverState.pairedPeers || []).find(p => trimPeerId40(p.deviceId) === trimPeerId40(inboundDelta.senderDeviceId)); // R40 padded id
    // S8-34: explicit completed-exchange marker (or watermarks, which
    // only a completed exchange produces) — pairing/heartbeat stamps
    // are set before any exchange and prove nothing.
    hasPriorSyncWithSender =
      boolishExchange40(senderPeer?.hasCompletedExchange) ||
      Object.keys(receiverState.peerWatermarkTable?.[trimPeerId40(inboundDelta.senderDeviceId)] || receiverState.peerWatermarkTable?.[inboundDelta.senderDeviceId] || {}).length > 0;
  } catch {
    // No prior-sync evidence: the claim stays untrusted.
  }
  const hasAuthoritativeTombstones = Boolean(
    boolishExchange40(inboundDelta.hasAuthoritativeTombstones) &&
    (inboundPurgedCount > 0 || hasPriorSyncWithSender)
  );

  let activePurgedRecords = mergePurgedTombstones(
    localTeacherSettings?.recentlyDeleted?.purgedRecords,
    mergePurgedTombstones(
      inboundTeacherSettings?.recentlyDeleted?.purgedRecords,
      inboundDelta.purgedRecords
    )
  );

  // Discover cascade tombstones from local/inbound students and lessons belonging to purged groups/students
  const purgedGroupIds = new Set(activePurgedRecords.filter(p => p.type === 'group').map(p => p.id.trim()));
  const purgedStudentIds = new Set(activePurgedRecords.filter(p => p.type === 'student').map(p => p.id.trim()));
  const nowStr = new Date().toISOString();
  const nowMs = Date.now();
  const derivedCascade: PurgedRecordTombstone[] = [];

  const allKnownStudents: any[] = [
    ...(Array.isArray(localData['students']) ? localData['students'] : []),
    ...(Array.isArray(inboundDelta.records?.['students']) ? inboundDelta.records['students']! : []),
    ...(localTeacherSettings?.recentlyDeleted?.students?.map(d => d.item) || []),
    ...(inboundTeacherSettings?.recentlyDeleted?.students?.map(d => d.item) || [])
  ];
  for (const s of allKnownStudents) {
    if (!s || !s.id) continue;
    const grpId = (s.groupId || s.archivedGroupId || '').trim();
    if (grpId && purgedGroupIds.has(grpId) && !purgedStudentIds.has(s.id.trim())) {
      purgedStudentIds.add(s.id.trim());
      derivedCascade.push({ id: s.id.trim(), type: 'student', purgedAt: nowStr, updatedAt: nowMs, originRevision: 1 });
    }
  }

  const allKnownLessons: any[] = [
    ...(Array.isArray(localData['lessons']) ? localData['lessons'] : []),
    ...(Array.isArray(inboundDelta.records?.['lessons']) ? inboundDelta.records['lessons']! : []),
    ...(localTeacherSettings?.recentlyDeleted?.lessons?.map(d => d.item) || []),
    ...(inboundTeacherSettings?.recentlyDeleted?.lessons?.map(d => d.item) || [])
  ];
  for (const l of allKnownLessons) {
    if (!l || !l.id) continue;
    const grpId = (l.groupId || '').trim();
    const stId = (l.studentId || '').trim();
    if ((grpId && purgedGroupIds.has(grpId)) || (stId && purgedStudentIds.has(stId))) {
      derivedCascade.push({ id: l.id.trim(), type: 'lesson', purgedAt: nowStr, updatedAt: nowMs, originRevision: 1 });
    }
  }

  if (derivedCascade.length > 0) {
    activePurgedRecords = mergePurgedTombstones(activePurgedRecords, derivedCascade);
  }

  // Persist merged tombstones into local settings even if inboundDelta didn't send a full settings record
  if (localTeacherSettings && activePurgedRecords.length > 0) {
    const mergedRec = mergeRecentlyDeleted(
      localTeacherSettings.recentlyDeleted,
      {
        students: inboundTeacherSettings?.recentlyDeleted?.students || [],
        groups: inboundTeacherSettings?.recentlyDeleted?.groups || [],
        lessons: inboundTeacherSettings?.recentlyDeleted?.lessons || [],
        purgedRecords: activePurgedRecords
      }
    );
    const updatedSettingsRecord: TeacherSettingsRecord = {
      ...localTeacherSettings,
      recentlyDeleted: mergedRec
    };
    const nextSettingsArr = localSettings.map(s =>
      s && s.id === 'singleton_teacher_settings' ? updatedSettingsRecord : s
    );
    localData['settings'] = nextSettingsArr;
    await dataSource.saveMergedData('settings', nextSettingsArr);
  }

  // Sweep existing local collections against activePurgedRecords even if inboundDelta omitted those collections
  if (activePurgedRecords.length > 0) {
    const collectionsToSweep = [
      'groups',
      'students',
      'lessons',
      // R17-14: payments + finance were missing — a payment tombstone
      // arriving in a delta with no finance records left the deleted
      // record (and its balance) in place until some later delta.
      // financeTransactions first: its save recalculates account
      // balances, so the swept transaction's money leaves the balance.
      'payments',
      'financeTransactions',
      'financeAccounts',
      'financeCategories',
      'financeRecurring',
      'financeInstallments',
      'financeNotifications',
      'schoolNotes',
      'notifications',
      'certificates',
      'hodStudents',
      'hodComplaints',
      'hodActionPlans',
      'hodVisits',
      'customAiBackgrounds',
      'homeworkAssignments',
      'homeworkSubmissions',
      'lernstudioSets'
    ];
    for (const colKey of collectionsToSweep) {
      const currentLocalRecords = Array.isArray(localData[colKey]) ? localData[colKey] : [];
      if (currentLocalRecords.length === 0) continue;
      const incomingForCol = (inboundDelta.records as any)?.[colKey];
      if (!Array.isArray(incomingForCol) || incomingForCol.length === 0) {
        const sweepRes = mergeEntities(currentLocalRecords, [], {
          entityTypeName: colKey,
          purgedRecords: activePurgedRecords
        });
        if (sweepRes.deletedCount > 0 || sweepRes.merged.length !== currentLocalRecords.length) {
          localData[colKey] = sweepRes.merged;
          if (entityDiffs) {
            entityDiffs[colKey] = sweepRes.diff;
          }
          await dataSource.saveMergedData(colKey, sweepRes.merged);
        }
      }
    }
  }

  return {
    activePurgedRecords,
    hasAuthoritativeTombstones
  };
}

/**
 * R17-11: apply an inbound `session_cancelled` event to the local
 * lessons — but only when the event is not stale. Cancel-then-restore
 * (or cancel-then-complete) before syncing left the queued cancel
 * event behind; applying it unconditionally cancelled the restored /
 * completed lesson here, stamped `updatedAt: Date.now()`, and that
 * fresh stamp then won the record merge that followed. Guards:
 *  - a completed / in-progress / pending-action lesson is never
 *    cancelled by an event (a genuine cancel of such a lesson travels
 *    as the lesson record itself and the merge decides);
 *  - a lesson edited after the event's timestamp (restore stamps
 *    `_fieldUpdatedAt.status`, any edit bumps `updatedAt`) is newer
 *    than the cancel — the record merge carries the true state;
 *  - when applied, stamps carry the EVENT time, not now, so a newer
 *    restored record still wins the merge afterwards.
 * Returns the updated array, or null when nothing changed. The event
 * is acked either way by the caller: a stale cancel must not be
 * re-sent forever.
 */
export function applySessionCancelledEvent(
  lessons: any[],
  lessonId: string,
  eventTimestamp: number
): any[] | null {
  // R42: event/lesson stamps arrive ISO/Arabic/{seconds}; typeof-
  // number-only ignored the event and let a stale cancel beat a
  // newer restored lesson whose stamp was not a bare number.
  const eventTs42 = parseSyncEventTimestampMs(eventTimestamp as unknown);
  // Round2-D: Infinity / far-future event time stamped the lesson
  // updatedAt=Infinity (merge poison) and cancelled over any newer
  // restore. An untrustworthy stamp applies nothing; the caller
  // still acks the event so it is not re-sent forever.
  const evtTs = eventTs42 > 0 && eventTs42 <= Date.now() + 5 * 60 * 1000
    ? eventTs42 : 0;
  if (eventTimestamp && !evtTs) return null;
  let updated = false;
  const next = (lessons || []).map((l: any) => {
    if (!l || l.id !== lessonId || normStatusTok(l.status) === 'cancelled' || isDeletedSyncRecord(l)) return l; // Round33
    if (normStatusTok(l.status) === 'completed' || normStatusTok(l.status) === 'in_progress' || normStatusTok(l.status) === 'pending_action') return l;
    if (evtTs > 0) {
      const statusTs = parseSyncEventTimestampMs(l._fieldUpdatedAt?.status);
      const updatedAt = parseSyncEventTimestampMs(l.updatedAt);
      if (statusTs > evtTs || updatedAt > evtTs) return l;
    }
    updated = true;
    const stamp = evtTs || Date.now();
    return {
      ...l,
      status: 'cancelled',
      updatedAt: Math.max(parseSyncEventTimestampMs(l.updatedAt), stamp), // R42
      _fieldUpdatedAt: { ...(l._fieldUpdatedAt || {}), status: stamp }
      // No version bump: applying a peer's event is not a new local
      // edit, and a bumped version could win a merge tie-break over
      // the peer's newer restored record.
    };
  });
  return updated ? next : null;
}

export async function runSyncCycle(
  peerId: string,
  dataSource: SyncDataSource,
  trigger: SyncTriggerSource = 'Manual Sync',
  customExchangeDeltasFn?: (outboundDelta: SyncDeltaPayload) => Promise<SyncDeltaPayload | null>,
  options?: { forceFull?: boolean }
): Promise<{ success: boolean; report: SyncCycleReport }> {
  await Promise.all([preloadMergeEngine(), preloadSyncDeltaModules()]);
  const startTime = Date.now();
  const cycleId = 'sync_' + startTime + '_' + Math.random().toString(36).slice(2, 7);
  const entityDiffs: Record<string, SyncEntityDiff> = {};
  const allConflicts: SyncConflictRecord[] = [];
  let totalTransferred = 0;
  let sentCount = 0;
  let receivedCount = 0;

  const emptyReport: SyncCycleReport = {
    id: cycleId,
    timestamp: startTime,
    peerId,
    peerName: 'Unknown Peer',
    direction: 'bidirectional',
    status: 'failed',
    entities: {},
    totalRecordsTransferred: 0,
    conflictsResolved: 0,
    durationMs: 0
  };

  // G9: the acks/deferrals owed to this peer, as attached to this cycle's
  // outbound (a copy of the map at peek time). The catch path re-remembers
  // them, so a failure anywhere after the exchange can never silently
  // drop what the peer is owed.
  let pendingExtrasOwed: PendingPeerExtras | null = null;
  let releaseMergeLock: (() => void) | null = null;

  try {
    // G9: restore any extras persisted by an earlier cycle (or before an
    // app restart) before building the outbound — the in-memory map is
    // empty after a restart, and the peek below is the only read.
    await restorePendingPeerExtrasFromStorage().catch(() => {});
    // 1. Get the SyncStateMetadata and find the specific PairedPeer
    const syncState = dataSource.getSyncState();
    const pairedPeers = syncState.pairedPeers || [];
    const peerIndex = pairedPeers.findIndex(p => p.deviceId === peerId);

    if (peerIndex === -1) {
      console.warn(`Sync aborted: PairedPeer ${peerId} not found.`);
      emptyReport.errorMessage = `Paired peer ${peerId} not found.`;
      await recordSyncHistory(emptyReport, trigger, 0, 0);
      return { success: false, report: emptyReport };
    }

    const peer = pairedPeers[peerIndex];
    emptyReport.peerName = peer.deviceName || 'Peer Device';

    if (isLegacyLanOnlyPeer(peer) && !customExchangeDeltasFn) {
      peer.isOnline = false;
      peer.requiresRePairing = true;
      peer.lastErrorCode = 'UNAUTHORIZED_DEVICE';
      peer.lastErrorMessage = 'Legacy LAN pairing requires re-pairing over P2P WebRTC.';
      await writeSyncStateAfterExchange(dataSource, peerId, {
        peerPatch: {
          isOnline: false,
          requiresRePairing: true,
          lastErrorCode: 'UNAUTHORIZED_DEVICE',
          lastErrorMessage: peer.lastErrorMessage
        },
        sanitize: true
      });
      emptyReport.errorMessage = peer.lastErrorMessage;
      await recordSyncHistory(emptyReport, trigger, 0, 0);
      return { success: false, report: emptyReport };
    }

    const workingPeer: PairedPeer = customExchangeDeltasFn
      ? { ...peer }
      : {
          ...peer,
          lastKnownIp: 'P2P (WebRTC)',
          port: 0
        };

    // 3. Negotiate capabilities and build the outbound delta payload
    let localData = dataSource.getLocalData();
    const localDevice = { id: syncState.localDeviceId, name: syncState.localDeviceName };
    let pendingEvents: any[] = [];
    try {
      pendingEvents = await syncEventQueue.getPendingEvents();
    } catch {
      pendingEvents = [];
    }
    // H15/M1: acks and deferrals owed to this peer from the previous
    // exchange travel on this outbound. They are dropped only after the
    // merge succeeds (below) — a failed exchange keeps them for retry.
    // (G9: the old code cleared them right after the exchange, before the
    // merge — a save failure in between lost them with no new ones
    // remembered.)
    const pendingExtras = peekPendingPeerExtras(peerId);
    pendingExtrasOwed = pendingExtras;
    const rawOutboundDelta = buildOutboundDelta(
      peerId,
      syncState.peerWatermarkTable,
      localData,
      localDevice,
      {
        // S8-37: force-full sends everything AND asks for everything back.
        ...(options?.forceFull ? { forceFull: true } : {}),
        peerLastSynced: workingPeer.lastSyncedTimestamp,
        peerLastHeartbeat: workingPeer.lastHeartbeat,
        peerHasCompletedExchange: boolishExchange40(workingPeer.hasCompletedExchange),
        ...(pendingExtras.deferredByPeer.length > 0
          ? { forceIncludeIds: new Set(pendingExtras.deferredByPeer) }
          : {})
      }
    );
    if (options?.forceFull) rawOutboundDelta.requestFullSync = true;
    if (pendingEvents.length > 0) {
      rawOutboundDelta.syncEvents = pendingEvents;
    }
    if (pendingExtras.appliedEventIds.length > 0) {
      rawOutboundDelta.appliedEventIds = pendingExtras.appliedEventIds;
    }
    if (pendingExtras.deferredByMe.length > 0) {
      rawOutboundDelta.deferredRecordIds = pendingExtras.deferredByMe;
    }

    const agreedCapabilities = (workingPeer.capabilities && workingPeer.capabilities.length > 0)
      ? workingPeer.capabilities
      : DEFAULT_CAPABILITIES;
    const negotiatedVersion = workingPeer.protocolVersion || CURRENT_SYNC_PROTOCOL_VERSION;
    const outboundDelta = adaptOutboundPayloadForPeer(rawOutboundDelta, negotiatedVersion, agreedCapabilities);

    sentCount = Object.values(outboundDelta.records).reduce((acc, curr) => acc + (curr ? curr.length : 0), 0);
    totalTransferred += sentCount;

    // 4. Exchange deltas with the peer over direct WebRTC P2P
    let inboundDelta: SyncDeltaPayload | null = null;
    if (customExchangeDeltasFn) {
      inboundDelta = await customExchangeDeltasFn(outboundDelta);
      if (!inboundDelta || !inboundDelta.records) {
        emptyReport.errorMessage = 'Peer rejected or failed to answer exchange request.';
        await recordSyncHistory(emptyReport, trigger, sentCount, 0);
        return { success: false, report: emptyReport };
      }
    } else {
      const exchangeRes = await exchangeDeltas(workingPeer, outboundDelta);
      if (!exchangeRes.ok || !exchangeRes.delta || !exchangeRes.delta.records) {
        const errCode = exchangeRes.errorCode || 'PEER_OFFLINE';
        const errMsg = exchangeRes.message || `P2P exchange failed (${errCode})`;
        workingPeer.isOnline =
          errCode !== 'PEER_OFFLINE' &&
          errCode !== 'BROKER_DOWN' &&
          errCode !== 'ICE_FAILED' &&
          errCode !== 'TIMEOUT';
        workingPeer.lastErrorCode = errCode;
        workingPeer.lastErrorMessage = errMsg;
        // Device-bug fix: only a RESPONDER rejection ("not paired
        // or access was revoked" / invalid token) proves the
        // pairing is dead on the other side. A local fail-closed
        // "connection is not authenticated" (connection dropped or
        // was replaced mid-exchange) is transient — marking
        // requiresRePairing for it created a revoked zombie record
        // that blocked every later sync until manual re-pair.
        if (
          errCode === 'UNAUTHORIZED_DEVICE' &&
          !/connection is not authenticated/i.test(errMsg)
        ) {
          workingPeer.requiresRePairing = true;
        }
        await writeSyncStateAfterExchange(dataSource, peerId, {
          peerPatch: {
            isOnline: workingPeer.isOnline,
            lastErrorCode: workingPeer.lastErrorCode,
            lastErrorMessage: workingPeer.lastErrorMessage,
            ...(workingPeer.requiresRePairing ? { requiresRePairing: true } : {})
          },
          sanitize: true
        });
        emptyReport.errorMessage = errMsg;
        await recordSyncHistory(emptyReport, trigger, sentCount, 0);
        return { success: false, report: emptyReport };
      }
      inboundDelta = exchangeRes.delta;
      workingPeer.lastKnownIp = 'P2P (WebRTC)';
      workingPeer.port = 0;
      if (exchangeRes.iceCandidateType) workingPeer.iceCandidateType = exchangeRes.iceCandidateType;
      const lat42 = numShape42((exchangeRes as any).latencyMs); // R42
      if (lat42 !== null) workingPeer.latencyMs = lat42;
    }

    // G9 (moved): the exchange succeeded, but the acks/deferrals attached
    // to our outbound are dropped ONLY once the merge below succeeds
    // (next to rememberPendingPeerExtras) — clearing here, before the
    // tombstone ingest / event handling / merge, lost them whenever any
    // of those steps threw, with no new extras remembered to replace them.

    // S8-8: merge phase under the shared queue (network wait is over).
    releaseMergeLock = await acquireSyncMergeLock();
    // P2-29: localData here was the outbound snapshot from BEFORE the
    // exchange — ingest/event saves computed from it overwrote edits
    // made while the exchange was in flight. Re-read fresh first.
    localData = dataSource.getLocalData();
    // 5. Ingest and sweep authoritative tombstones FIRST (before session events or entity merges)
    const { activePurgedRecords, hasAuthoritativeTombstones } = await ingestAndSweepPurgedTombstonesOnDataSource(
      localData,
      inboundDelta,
      dataSource,
      entityDiffs
    );
    const purgedIdSet = new Set(activePurgedRecords.map(p => p.id.trim()));

    // Process incoming sync events (e.g. session cancellations), ignoring events for permanently purged lessons
    // H15: collect the ids we actually applied so the peer can clear them
    // from its outgoing queue on our next outbound (appliedEventIds).
    const appliedInboundEventIds: string[] = [];
    if (inboundDelta.syncEvents && Array.isArray(inboundDelta.syncEvents)) {
      for (const evt of inboundDelta.syncEvents) {
        if (normalizeSyncEventType(evt.type) === 'session_cancelled' && evt.payload?.lessonId) {
          const lessonId = String(evt.payload.lessonId).trim();
          // R18-31: ack even when the lesson is permanently purged —
          // skipping the ack left the event in the sender's queue,
          // resent on every sync forever.
          if (purgedIdSet.has(lessonId)) {
            appliedInboundEventIds.push(String(evt.id || ''));
            continue;
          }
          appliedInboundEventIds.push(String(evt.id || ''));
          // P2-29: fresh lessons, not the pre-exchange snapshot.
          // R17-11: guarded apply — a stale cancel never overrides a
          // restored/completed lesson (see applySessionCancelledEvent).
          const lessons = dataSource.getLocalData()['lessons'] || [];
          const updatedLessons = applySessionCancelledEvent(
            lessons,
            lessonId,
            parseSyncEventTimestampMs(evt.payload?.timestamp) || parseSyncEventTimestampMs(evt.timestamp)
          );
          if (updatedLessons) {
            localData['lessons'] = updatedLessons;
            await dataSource.saveMergedData('lessons', updatedLessons);
          }
        }
      }
    }

    // Clear sent outgoing sync events
    if (pendingEvents.length > 0) {
      await syncEventQueue.clearEvents(pendingEvents.map(e => e.id));
    }

    // C2: re-read fresh local data immediately before the merge — a lesson
    // completed locally during the exchange (after the outbound snapshot in
    // step 3) must be visible to the merge, or the incoming stale snapshot
    // overwrites the completion. Step 5 changes were already persisted via
    // saveMergedData, so the fresh read includes them.
    localData = dataSource.getLocalData();

    // 6. Ingestion Phase: Merge received records into local storage with diff tracking & deferral guard
    const deferredRecordIds = new Set<string>();
    const orderedKeys = Object.keys(inboundDelta.records).sort((a, b) => {
      if (a === 'settings') return -1;
      if (b === 'settings') return 1;
      return 0;
    });

    for (const key of orderedKeys) {
      const incomingRecords = (inboundDelta.records as any)[key];
      if (Array.isArray(incomingRecords) && incomingRecords.length > 0) {
        receivedCount += incomingRecords.length;
        totalTransferred += incomingRecords.length;
        // P2-29: re-read THIS key fresh — the snapshot from before the
        // loop is stale by every previous key's save await, and merging
        // against it overwrote local edits made during the merge.
        const currentLocalRecords = dataSource.getLocalData()[key] || [];
        const knownLocalIds = new Set(currentLocalRecords.filter(r => r && r.id).map(r => r.id.trim()));
        const shouldDeferUnknown = !hasAuthoritativeTombstones && (key === 'groups' || key === 'students' || key === 'lessons' || key === 'lernstudioSets');

        const mergeResult = mergeEntities(currentLocalRecords, incomingRecords, {
          entityTypeName: key,
          purgedRecords: activePurgedRecords,
          deferUnknownActiveIds: shouldDeferUnknown,
          knownLocalIds,
          // runSyncCycle exchanges only with a paired peer (the transport
          // authenticates it), so the peer's deviceId is the authenticated
          // sender for owner-wins origin checks. Known devices: this peer
          // plus every other paired peer (relayed records) and ourselves.
          authenticatedPeerDeviceId: peerId,
          knownPeerDeviceIds: [
            ...((syncState.pairedPeers || []).map((p: any) => String(p?.deviceId || '')).filter(Boolean)),
            String(syncState.localDeviceId || '')
          ]
        });

        if (mergeResult.deferredIds && mergeResult.deferredIds.length > 0) {
          mergeResult.deferredIds.forEach(id => deferredRecordIds.add(id));
        }

        entityDiffs[key] = mergeResult.diff;
        if (mergeResult.conflicts.length > 0) {
          allConflicts.push(...mergeResult.conflicts);
        }

        // Home long-task fix 2026-12-23: a no-op merge (echo of our
        // own records) used to saveMergedData anyway — new array
        // identity churned every memo/effect and re-persisted the
        // whole collection. Keep local identity, skip the save.
        if (mergeResult.diff.created === 0 && mergeResult.diff.updated === 0
          && mergeResult.diff.deleted === 0
          && !(mergeResult.deferredIds && mergeResult.deferredIds.length > 0)
          && mergeResult.merged.length === currentLocalRecords.length
          && mergeResult.merged.every((r: any, i: number) => r === currentLocalRecords[i])) {
          localData[key] = currentLocalRecords;
        } else {
          localData[key] = mergeResult.merged;
          await dataSource.saveMergedData(key, mergeResult.merged);
        }
      }
    }

    // G9: the merge above succeeded, so — and only now — the extras this
    // cycle's outbound delivered can be dropped. Clearing them first and
    // then remembering the new ones keeps exactly the new set owed.
    clearPendingPeerExtras(peerId);

    // H15/M1: remember what this cycle owes the peer on the next outbound —
    // the events we applied (so the peer can clear them), the records we
    // deferred (so the peer re-sends them), and the records the peer
    // deferred (so we force-include them next time).
    rememberPendingPeerExtras(peerId, {
      appliedEventIds: appliedInboundEventIds.filter(Boolean),
      deferredByMe: Array.from(deferredRecordIds),
      deferredByPeer: Array.isArray(inboundDelta.deferredRecordIds) ? inboundDelta.deferredRecordIds : []
    });

    // 7. Update Watermarks (excluding any deferred records so they will be re-requested once tombstones are known)
    let newWatermarks = syncState.peerWatermarkTable || {};
    
    // Acknowledge what we just sent successfully
    const sentRecords = Object.values(outboundDelta.records).flat().filter(Boolean) as SyncableRecord[];
    newWatermarks = updateWatermarks(newWatermarks, peerId, sentRecords);

    // Acknowledge what we just received and processed (excluding deferred records)
    const receivedRecords = (Object.values(inboundDelta.records).flat().filter(Boolean) as SyncableRecord[])
      .filter(r => r && r.id && !deferredRecordIds.has(r.id.trim()));
    newWatermarks = updateWatermarks(newWatermarks, inboundDelta.senderDeviceId || peerId, receivedRecords);

    // 8. Update SyncStateMetadata and Peer Presence (strip any legacy plaintext tokens)
    // S7-45: merge into freshly-read state (see writeSyncStateAfterExchange).
    workingPeer.lastSyncedTimestamp = Date.now();
    workingPeer.isOnline = true;
    workingPeer.lastHeartbeat = Date.now();
    workingPeer.lastErrorCode = undefined;
    workingPeer.lastErrorMessage = undefined;

    await writeSyncStateAfterExchange(dataSource, peerId, {
      peerPatch: {
        hasCompletedExchange: true,
        lastSyncedTimestamp: workingPeer.lastSyncedTimestamp,
        isOnline: true,
        lastHeartbeat: workingPeer.lastHeartbeat,
        lastErrorCode: undefined,
        lastErrorMessage: undefined,
        lastKnownIp: workingPeer.lastKnownIp,
        port: workingPeer.port,
        ...(workingPeer.iceCandidateType ? { iceCandidateType: workingPeer.iceCandidateType } : {}),
        ...(numShape42(workingPeer.latencyMs as unknown) !== null ? { latencyMs: numShape42(workingPeer.latencyMs as unknown)! } : {}) // R42
      },
      watermarks: newWatermarks,
      sanitize: true
    });

    const finalReport: SyncCycleReport = {
      id: cycleId,
      timestamp: Date.now(),
      peerId,
      peerName: workingPeer.deviceName,
      direction: 'bidirectional',
      status: 'success',
      entities: entityDiffs,
      totalRecordsTransferred: totalTransferred,
      conflictsResolved: allConflicts.length,
      conflictDetails: allConflicts,
      durationMs: Date.now() - startTime
    };

    await recordSyncHistory(finalReport, trigger, sentCount, receivedCount);

    // Non-blocking background transfer of any missing grammar textbook page images
    if (!customExchangeDeltasFn) {
      void syncMissingPageImagesWithPeer({ peer: workingPeer, dataSource }).catch(() => {});
    }

    releaseMergeLock?.();
    releaseMergeLock = null;
    return { success: true, report: finalReport };
  } catch (error: any) {
    releaseMergeLock?.();
    releaseMergeLock = null;
    console.error(`Sync cycle failed for peer ${peerId}:`, error);
    // G9: a failure after the exchange must not lose the acks/deferrals
    // this cycle's outbound already delivered. The map still holds them
    // in the normal case (the clear now runs only after a successful
    // merge), but re-remember the peeked snapshot anyway — it is a union,
    // so it can never duplicate or clobber, and it covers any path where
    // the map was cleared before the throw.
    if (pendingExtrasOwed) {
      rememberPendingPeerExtras(peerId, pendingExtrasOwed);
    }
    emptyReport.errorMessage = error?.message || 'Unexpected sync error.';
    emptyReport.durationMs = Date.now() - startTime;
    await recordSyncHistory(emptyReport, trigger, sentCount, receivedCount);
    return { success: false, report: emptyReport };
  }
}

export async function handleInboundExchange(
  inboundDelta: SyncDeltaPayload,
  dataSource: SyncDataSource,
  options?: { authenticatedPeerDeviceId?: string }
): Promise<SyncDeltaPayload> {
  // S8-8: inbound merges serialize with outbound merges (see queue note).
  return runSyncMergeExclusive(() => handleInboundExchangeLocked(inboundDelta, dataSource, options));
}

async function handleInboundExchangeLocked(
  inboundDelta: SyncDeltaPayload,
  dataSource: SyncDataSource,
  options?: { authenticatedPeerDeviceId?: string }
): Promise<SyncDeltaPayload> {
  await Promise.all([preloadMergeEngine(), preloadSyncDeltaModules()]);
  const syncState = dataSource.getSyncState();
  let localData = dataSource.getLocalData();
  const peerId = inboundDelta.senderDeviceId;
  // When the caller authenticated the sender (localServer exchange route),
  // owner-wins checks verify record origins against it. Without it (legacy /
  // test callers) the merge falls back to the self-asserted fields only.
  const authenticatedPeerDeviceId = options?.authenticatedPeerDeviceId;

  // H15 — (0) Delivery acks FIRST, before anything is built or cleared:
  // (a) the peer applied some of our previously-sent events — clear
  // exactly those from the outgoing queue. This is the only proof of
  // delivery the protocol has; clearing on send (the old code) lost
  // session_cancelled events whenever WebRTC dropped the response.
  // (b) the peer's watermark report acks revisions it received from us —
  // fold it into our table for this peer. The folded table (not the
  // pre-exchange one) is what the outbound delta is built from, so the
  // M1 authority flag reflects the exchange that just happened.
  let ackAdvanced = false;
  if (Array.isArray(inboundDelta.appliedEventIds) && inboundDelta.appliedEventIds.length > 0) {
    try {
      await syncEventQueue.clearEvents(inboundDelta.appliedEventIds);
      ackAdvanced = true;
    } catch {
      // Ignore in non-browser environment; the events are re-sent (idempotent).
    }
  }
  const foldedAck = foldPeerWatermarkAck(
    syncState.peerWatermarkTable,
    peerId,
    inboundDelta.peerWatermarks,
    syncState.localDeviceId
  );
  ackAdvanced = ackAdvanced || foldedAck.advanced;
  const ackedWatermarks = foldedAck.table;

  // P2-29: ack handling awaited — re-read fresh before ingest saves.
  localData = dataSource.getLocalData();
  // 1. Ingest and sweep authoritative tombstones FIRST
  const { activePurgedRecords, hasAuthoritativeTombstones } = await ingestAndSweepPurgedTombstonesOnDataSource(
    localData,
    inboundDelta,
    dataSource
  );
  const purgedIdSet = new Set(activePurgedRecords.map(p => p.id.trim()));

  // Process incoming sync events (e.g. session cancellations), ignoring purged lessons
  // H15: collect the ids we applied so the peer can clear them on its side.
  const appliedInboundEventIds: string[] = [];
  if (inboundDelta.syncEvents && Array.isArray(inboundDelta.syncEvents)) {
    for (const evt of inboundDelta.syncEvents) {
      if (normalizeSyncEventType(evt.type) === 'session_cancelled' && evt.payload?.lessonId) {
        const lessonId = String(evt.payload.lessonId).trim();
        // R18-31: ack even when the lesson is permanently purged —
        // skipping the ack left the event in the sender's queue,
        // resent on every sync forever.
        if (purgedIdSet.has(lessonId)) {
          appliedInboundEventIds.push(String(evt.id || ''));
          continue;
        }
        appliedInboundEventIds.push(String(evt.id || ''));
        const lessons = dataSource.getLocalData()['lessons'] || [];
        // R17-11: guarded apply (see applySessionCancelledEvent).
        const updatedLessons = applySessionCancelledEvent(
          lessons,
          lessonId,
          parseSyncEventTimestampMs(evt.payload?.timestamp) || parseSyncEventTimestampMs(evt.timestamp)
        );
        if (updatedLessons) {
          localData['lessons'] = updatedLessons;
          await dataSource.saveMergedData('lessons', updatedLessons);
        }
      }
    }
  }

  // C2: re-read fresh local data immediately before the merge — same
  // staleness as runSyncCycle step 6: a local mutation that landed while
  // the tombstone sweep / event handling awaited must be visible to the
  // merge. Step 1 changes were already persisted via saveMergedData.
  localData = dataSource.getLocalData();

  // 2. Ingestion Phase: Merge received records into local storage with centralized tombstone enforcement
  const deferredRecordIds = new Set<string>();
  const orderedKeys = Object.keys(inboundDelta.records || {}).sort((a, b) => {
    if (a === 'settings') return -1;
    if (b === 'settings') return 1;
    return 0;
  });

  for (const key of orderedKeys) {
    const incomingRecords = (inboundDelta.records as any)[key];
    if (Array.isArray(incomingRecords) && incomingRecords.length > 0) {
      // P2-29: per-key fresh re-read (see runSyncCycle merge loop).
      const currentLocalRecords = dataSource.getLocalData()[key] || [];
      const knownLocalIds = new Set(currentLocalRecords.filter(r => r && r.id).map(r => r.id.trim()));
      const shouldDeferUnknown = !hasAuthoritativeTombstones && (key === 'groups' || key === 'students' || key === 'lessons' || key === 'lernstudioSets');

      const mergeResult = mergeEntities(currentLocalRecords, incomingRecords, {
        entityTypeName: key,
        purgedRecords: activePurgedRecords,
        deferUnknownActiveIds: shouldDeferUnknown,
        knownLocalIds,
        ...(authenticatedPeerDeviceId
          ? {
              authenticatedPeerDeviceId,
              knownPeerDeviceIds: [
                ...((syncState.pairedPeers || []).map((p: any) => String(p?.deviceId || '')).filter(Boolean)),
                String(syncState.localDeviceId || '')
              ]
            }
          : {})
      });

      if (mergeResult.deferredIds && mergeResult.deferredIds.length > 0) {
        mergeResult.deferredIds.forEach(id => deferredRecordIds.add(id));
      }

      // No-op merge bailout (see runSyncCycle): keep local identity.
      if (mergeResult.diff.created === 0 && mergeResult.diff.updated === 0
        && mergeResult.diff.deleted === 0
        && !(mergeResult.deferredIds && mergeResult.deferredIds.length > 0)
        && mergeResult.merged.length === currentLocalRecords.length
        && mergeResult.merged.every((r: any, i: number) => r === currentLocalRecords[i])) {
        localData[key] = currentLocalRecords;
      } else {
        await dataSource.saveMergedData(key, mergeResult.merged);
        localData[key] = mergeResult.merged;
      }
    }
  }

  // 3. Build our delta payload to send back (including full DEFAULT_CAPABILITIES when negotiated or supported)
  // H15: our pending events are attached but NOT cleared here — they are
  // cleared only when the peer acks them (appliedEventIds on a later
  // inbound delta). Clearing on send lost them whenever the response
  // never arrived.
  const localDevice = { id: syncState.localDeviceId, name: syncState.localDeviceName };
  let pendingEvents: any[] = [];
  try {
    pendingEvents = await syncEventQueue.getPendingEvents();
  } catch {
    pendingEvents = [];
  }
  const pairedPeer = (syncState.pairedPeers || []).find(p => p.deviceId === peerId);
  const rawOutboundDelta = buildOutboundDelta(
    peerId,
    ackedWatermarks,
    localData,
    localDevice,
    {
      // S8-37: answer a force-full request with a full delta.
      ...(inboundDelta.requestFullSync ? { forceFull: true } : {}),
      peerLastSynced: pairedPeer?.lastSyncedTimestamp,
      peerLastHeartbeat: pairedPeer?.lastHeartbeat,
      peerHasCompletedExchange: boolishExchange40(pairedPeer?.hasCompletedExchange),
      // M1: records the peer deferred in a previous exchange are
      // force-included even when the watermark already passed them.
      ...(Array.isArray(inboundDelta.deferredRecordIds) && inboundDelta.deferredRecordIds.length > 0
        ? { forceIncludeIds: new Set(inboundDelta.deferredRecordIds) }
        : {})
    }
  );
  if (pendingEvents.length > 0) {
    rawOutboundDelta.syncEvents = pendingEvents;
  }
  if (appliedInboundEventIds.filter(Boolean).length > 0) {
    rawOutboundDelta.appliedEventIds = appliedInboundEventIds.filter(Boolean);
  }
  if (deferredRecordIds.size > 0) {
    rawOutboundDelta.deferredRecordIds = Array.from(deferredRecordIds);
  }

  const agreedCapabilities = inboundDelta.header?.capabilities?.length
    ? inboundDelta.header.capabilities
    : (pairedPeer?.capabilities && pairedPeer.capabilities.length > 0 ? pairedPeer.capabilities : DEFAULT_CAPABILITIES);
  const negotiatedVersion = inboundDelta.header?.protocolVersion || pairedPeer?.protocolVersion || CURRENT_SYNC_PROTOCOL_VERSION;
  const outboundDelta = adaptOutboundPayloadForPeer(rawOutboundDelta, negotiatedVersion, agreedCapabilities);

  // 4. Update Watermarks (excluding deferred records).
  // H15: only the RECEIVED advance happens here — we did receive and merge
  // those records. The SENT advance is gone: it used to run before the
  // response was delivered, so a dropped response left the peer believing
  // it had revisions it never got (and the timeNewer fallback stopped
  // firing). Sent revisions advance only via the ack fold at the top of
  // the next exchange from this peer.
  let newWatermarks = ackedWatermarks;

  const receivedRecords = (Object.values(inboundDelta.records || {}).flat().filter(Boolean) as SyncableRecord[])
    .filter(r => r && r.id && !deferredRecordIds.has(r.id.trim()));
  newWatermarks = updateWatermarks(newWatermarks, peerId, receivedRecords);

  // Update paired peer presence. isOnline/lastHeartbeat reflect a receipt
  // that genuinely happened (this inbound delta). lastSyncedTimestamp,
  // however, means "the peer has our latest state" — it is set only when
  // this exchange carried proof of that (a watermark ack or applied-event
  // ack for our previous response); otherwise it keeps its old value and
  // the timeNewer/initial-transfer fallbacks keep re-sending until the
  // peer confirms.
  // S7-45: merge into freshly-read state — an unpair during the inbound
  // merge must not be resurrected by this completion write.
  await writeSyncStateAfterExchange(dataSource, peerId, {
    peerPatch: {
      hasCompletedExchange: true,
      ...(ackAdvanced ? { lastSyncedTimestamp: Date.now() } : {}),
      isOnline: true,
      lastHeartbeat: Date.now()
    },
    watermarks: newWatermarks
  });

  return outboundDelta;
}

/**
 * Resets watermarks for a specific peer and triggers a complete bidirectional synchronization.
 */
export async function forceFullSync(
  peerId: string, 
  dataSource: SyncDataSource,
  trigger: SyncTriggerSource = 'Force Full Sync'
): Promise<{ success: boolean; report: SyncCycleReport }> {
  const syncState = dataSource.getSyncState();
  const updatedWatermarks = resetWatermarksForPeer(syncState.peerWatermarkTable, peerId);

  await dataSource.updateSyncState({
    ...dataSource.getSyncState(),
    peerWatermarkTable: updatedWatermarks
  });

  return runSyncCycle(peerId, dataSource, trigger, undefined, { forceFull: true });
}

export interface PageImageManifestEntry {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  createdAt: number;
  checksum: string;
  totalChunks: number;
}

export interface PageImageSyncTransport {
  fetchManifest: (params: {
    requestedImageIds: string[];
    existingImageIds: string[];
  }) => Promise<{ availableImages: PageImageManifestEntry[] } | null>;
  fetchChunk: (params: {
    imageId: string;
    chunkIndex: number;
    chunkSizeChars?: number;
  }) => Promise<GrammarPageImageChunk | null>;
}

/**
 * Collects unique referenced textbook page image IDs from local Lernstudio sets & homework assignments.
 */
export function collectReferencedPageImageIds(localData: Record<string, any>): string[] {
  const ids = new Set<string>();
  const sets = Array.isArray(localData?.lernstudioSets) ? localData.lernstudioSets : [];
  for (const s of sets) {
    const refs = s?.grammarContent?.pageImageRefs;
    if (!Array.isArray(refs)) continue;
    for (const r of refs) {
      const id = String(r?.id || r?.localStorageKey || '').trim();
      if (id) ids.add(id);
    }
  }
  const homeworks = Array.isArray(localData?.homeworkAssignments) ? localData.homeworkAssignments : [];
  for (const hw of homeworks) {
    const refs = hw?.setSnapshot?.grammarContent?.pageImageRefs;
    if (!Array.isArray(refs)) continue;
    for (const r of refs) {
      const id = String(r?.id || r?.localStorageKey || '').trim();
      if (id) ids.add(id);
    }
  }
  return Array.from(ids);
}

export async function buildLocalPageImageManifest(params?: {
  requestedImageIds?: string[];
  existingImageIds?: string[];
  chunkSizeChars?: number;
}): Promise<{ availableImages: PageImageManifestEntry[] }> {
  const chunkSize = Math.max(1024, params?.chunkSizeChars || DEFAULT_PAGE_IMAGE_CHUNK_SIZE);
  const existingSet = new Set(
    (Array.isArray(params?.existingImageIds) ? params.existingImageIds : []).map((x) => String(x || '').trim())
  );
  const requestedSet =
    Array.isArray(params?.requestedImageIds) && params.requestedImageIds.length > 0
      ? new Set(params.requestedImageIds.map((x) => String(x || '').trim()).filter(Boolean))
      : null;

  const allLocal = await getAllStoredPageImageRecords();
  const availableImages: PageImageManifestEntry[] = [];
  for (const rec of allLocal) {
    if (!rec?.id) continue;
    if (existingSet.has(rec.id)) continue;
    if (requestedSet && !requestedSet.has(rec.id)) continue;
    const checksum = rec.checksum || computePageImageChecksum(rec.base64Data);
    const totalChunks = Math.max(1, Math.ceil((rec.base64Data || '').length / chunkSize));
    availableImages.push({
      id: rec.id,
      fileName: rec.fileName,
      mimeType: rec.mimeType || 'image/jpeg',
      sizeBytes: numShape42(rec.sizeBytes as unknown) ?? rec.sizeBytes, // R42
      ...(numShape42(rec.width as unknown) !== null ? { width: numShape42(rec.width as unknown)! } : {}),
      ...(numShape42(rec.height as unknown) !== null ? { height: numShape42(rec.height as unknown)! } : {}),
      createdAt: rec.createdAt || Date.now(),
      checksum,
      totalChunks
    });
  }
  return { availableImages };
}

export async function getLocalPageImageChunk(params: {
  imageId: string;
  chunkIndex: number;
  chunkSizeChars?: number;
}): Promise<GrammarPageImageChunk> {
  const imageId = String(params.imageId || '').trim();
  const rec = await getPageImageRecord(imageId);
  if (!rec) {
    throw new Error(`Page image ${imageId} not found on peer.`);
  }
  const chunks = splitPageImageIntoChunks(rec, params.chunkSizeChars || DEFAULT_PAGE_IMAGE_CHUNK_SIZE);
  const chunkIdxRaw41 = (params as any).chunkIndex; // R41 Arabic/string chunk index
  const chunkIdx = typeof chunkIdxRaw41 === 'number' ? chunkIdxRaw41
    : typeof chunkIdxRaw41 === 'string'
      && /^\d+$/.test(chunkIdxRaw41.normalize('NFKC')
        .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
          (d: string) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))).trim())
      ? Number(chunkIdxRaw41.normalize('NFKC')
        .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
          (d: string) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))).trim())
      : NaN;
  if (!Number.isInteger(chunkIdx) || chunkIdx < 0 || chunkIdx >= chunks.length) {
    throw new Error(`Chunk index ${chunkIdx} out of range for ${imageId}.`);
  }
  return chunks[chunkIdx];
}

/**
 * Transfers any missing grammar textbook page images from a paired peer in bounded chunks,
 * skipping duplicates, retrying interrupted chunks, and validating checksums prior to saving.
 * Never throws: failures are reported cleanly without disturbing P2P delta sync.
 */
// R20-syncfix (army15 #2): per-peer in-flight guard. This fired
// fire-and-forget on EVERY inbound exchange chunk, so a chunked sync
// launched N parallel copies of the same image transfer over the
// connection the exchange itself was using. Concurrent calls for the
// same peer join the running transfer instead.
const pageImageSyncInFlight = new Map<string, Promise<{
  transferredIds: string[];
  skippedExistingIds: string[];
  failedIds: string[];
  error?: string;
}>>();

export function syncMissingPageImagesWithPeer(params: {
  peer: Pick<PairedPeer, 'deviceId'> & Partial<PairedPeer>;
  dataSource: SyncDataSource;
  transport?: PageImageSyncTransport;
  chunkSizeChars?: number;
  maxRetriesPerChunk?: number;
}): Promise<{
  transferredIds: string[];
  skippedExistingIds: string[];
  failedIds: string[];
  error?: string;
}> {
  const peerKey = trimPeerId40(params.peer?.deviceId); // R41 padded peer ran twice
  const running = pageImageSyncInFlight.get(peerKey);
  if (running) return running;
  const run = syncMissingPageImagesWithPeerLocked(params).finally(() => {
    if (pageImageSyncInFlight.get(peerKey) === run) {
      pageImageSyncInFlight.delete(peerKey);
    }
  });
  pageImageSyncInFlight.set(peerKey, run);
  return run;
}

async function syncMissingPageImagesWithPeerLocked(params: {
  peer: Pick<PairedPeer, 'deviceId'> & Partial<PairedPeer>;
  dataSource: SyncDataSource;
  transport?: PageImageSyncTransport;
  chunkSizeChars?: number;
  maxRetriesPerChunk?: number;
}): Promise<{
  transferredIds: string[];
  skippedExistingIds: string[];
  failedIds: string[];
  error?: string;
}> {
  const transferredIds: string[] = [];
  const skippedExistingIds: string[] = [];
  const failedIds: string[] = [];
  const chunkSizeChars = Math.max(1024, params.chunkSizeChars || DEFAULT_PAGE_IMAGE_CHUNK_SIZE);
  const maxRetries = Math.max(1, params.maxRetriesPerChunk ?? 3);

  try {
    const localData = params.dataSource.getLocalData();
    const referencedIds = collectReferencedPageImageIds(localData);
    if (referencedIds.length === 0) {
      return { transferredIds, skippedExistingIds, failedIds };
    }

    const existingIds = await listStoredPageImageIds();
    const existingSet = new Set(existingIds);
    const missingIds: string[] = [];
    for (const id of referencedIds) {
      if (existingSet.has(id) || (await hasPageImageRecord(id))) {
        skippedExistingIds.push(id);
      } else {
        missingIds.push(id);
      }
    }

    if (missingIds.length === 0) {
      return { transferredIds, skippedExistingIds, failedIds };
    }

    const fullPeer: PairedPeer = {
      deviceId: params.peer.deviceId,
      deviceName: params.peer.deviceName || 'Peer Device',
      lastKnownIp: params.peer.lastKnownIp || 'P2P (WebRTC)',
      port: numShape42(params.peer.port as unknown) ?? 0, // R42 Arabic port
      pairingToken: params.peer.pairingToken,
      hasStoredAuthToken: params.peer.hasStoredAuthToken,
      lastSyncedTimestamp: params.peer.lastSyncedTimestamp || 0,
      isOnline: params.peer.isOnline ?? true
    };

    const transport: PageImageSyncTransport = params.transport || {
      fetchManifest: ({ requestedImageIds, existingImageIds }) =>
        fetchPeerPageImageManifest(fullPeer, requestedImageIds, existingImageIds),
      fetchChunk: ({ imageId, chunkIndex, chunkSizeChars: sz }) =>
        fetchPeerPageImageChunk(fullPeer, imageId, chunkIndex, sz)
    };

    const manifestResp = await transport.fetchManifest({
      requestedImageIds: missingIds,
      existingImageIds: existingIds
    });
    const manifestImages = Array.isArray(manifestResp?.availableImages) ? manifestResp.availableImages : [];
    // R16-11: only images we actually requested (referenced locally
    // and missing), deduped, capped per sync — a peer manifest could
    // otherwise push unreferenced images until IndexedDB filled.
    // Anything over the caps stays missing and is retried next sync,
    // so a legitimately large library still converges in batches.
    const requestedMissing = new Set(missingIds);
    const seenManifestIds = new Set<string>();
    const availableImages = manifestImages.filter((meta: any) => {
      if (!meta?.id || !requestedMissing.has(meta.id) || seenManifestIds.has(meta.id)) return false;
      seenManifestIds.add(meta.id);
      return true;
    }).slice(0, MAX_PAGE_IMAGES_PER_BUNDLE);
    if (availableImages.length === 0) {
      return { transferredIds, skippedExistingIds, failedIds };
    }

    let transferredCharsThisSync = 0;
    for (const meta of availableImages) {
      if (!meta?.id) continue;
      // R16-11: declared-size and cumulative caps before fetching a
      // single chunk (the assembler enforces the actual payload).
      // R42: string/Arabic declared size bypassed the cap entirely.
      const metaSize42 = numShape42(meta.sizeBytes as unknown);
      if (metaSize42 !== null
        && metaSize42 > (MAX_PAGE_IMAGE_BASE64_CHARS * 3) / 4) {
        failedIds.push(meta.id);
        continue;
      }
      if (transferredCharsThisSync >= MAX_PAGE_IMAGES_BUNDLE_CHARS) {
        failedIds.push(meta.id);
        continue;
      }
      if (await hasPageImageRecord(meta.id)) {
        skippedExistingIds.push(meta.id);
        continue;
      }

      const assembler = new PageImageChunkAssembler({
        imageId: meta.id,
        fileName: meta.fileName,
        mimeType: meta.mimeType,
        sizeBytes: metaSize42 ?? meta.sizeBytes, // R42 canonical
        width: numShape42(meta.width as unknown) ?? meta.width,
        height: numShape42(meta.height as unknown) ?? meta.height,
        createdAt: meta.createdAt,
        checksum: meta.checksum,
        totalChunks: meta.totalChunks
      });

      // Bounded resume loop: retries any missing chunks up to maxRetries attempts
      for (let round = 0; round < maxRetries; round++) {
        const missingChunkIndices = assembler.getMissingChunkIndices();
        if (missingChunkIndices.length === 0) break;

        for (const chunkIdx of missingChunkIndices) {
          try {
            const chunk = await transport.fetchChunk({
              imageId: meta.id,
              chunkIndex: chunkIdx,
              chunkSizeChars
            });
            if (chunk) {
              assembler.addChunk(chunk);
            }
          } catch {
            // Retry on next round
          }
        }
      }

      const finalized = assembler.finalizeRecord();
      if (!finalized.ok) {
        failedIds.push(meta.id);
        continue;
      }

      // R16-11: actual payload counts toward the per-sync total,
      // whatever the manifest declared.
      if (transferredCharsThisSync + finalized.record.base64Data.length > MAX_PAGE_IMAGES_BUNDLE_CHARS) {
        failedIds.push(meta.id);
        continue;
      }
      try {
        await savePageImageRecord(finalized.record);
      } catch {
        failedIds.push(meta.id); // R14-14: unsaved is not transferred
        continue;
      }
      transferredCharsThisSync += finalized.record.base64Data.length;
      transferredIds.push(meta.id);
    }

    return { transferredIds, skippedExistingIds, failedIds };
  } catch (err: any) {
    return {
      transferredIds,
      skippedExistingIds,
      failedIds,
      error: err?.message || 'Page image P2P transfer failed'
    };
  }
}

