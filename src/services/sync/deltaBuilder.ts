import { 
  SyncableRecord, 
  SyncDeltaPayload, 
  PeerWatermarkTable,
  PairedPeer,
  PendingOutboxSummary,
  PendingEntityItem,
  TeacherSettingsRecord
} from '../../types';
import { createProtocolHeader } from './protocolNegotiator';
import { sanitizeEntityForGrainPrivacy } from '../grainService';

function parseRecordTimestampMs(record: any): number {
  if (!record || typeof record !== 'object') return 0;
  const raw = record.updatedAt ?? record.completedAt ?? record.createdAt;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function isUnmodifiedBuiltinCurriculumSet(entityKey: string, record: any): boolean {
  if (entityKey !== 'lernstudioSets' || !record || typeof record.id !== 'string') return false;
  const isBuiltinId = record.id.startsWith('curric_') || record.id.startsWith('set_def_');
  if (!isBuiltinId) return false;
  return !record.originRevision && !record.updatedByDeviceId && !record.createdByTeacherName && !record.deleted;
}

export function buildOutboundDelta(
  targetPeerId: string,
  watermarkTable: PeerWatermarkTable,
  localData: Record<string, SyncableRecord[]>,
  localDevice: { id: string; name: string },
  options?: {
    forceFull?: boolean;
    peerLastSynced?: number;
    peerLastHeartbeat?: number;
    /**
     * M1: record ids the peer deferred in a previous exchange. They are
     * always included, even when the per-origin watermark already passed
     * their revision (a higher-revision sibling from the same origin would
     * otherwise shadow them forever).
     */
    forceIncludeIds?: Set<string>;
  }
): SyncDeltaPayload {
  const records: SyncDeltaPayload['records'] = {};
  let totalCount = 0;
  const isForceFull = !!options?.forceFull;
  const peerLastSynced = options?.peerLastSynced || 0;

  for (const [key, items] of Object.entries(localData)) {
    if (!Array.isArray(items)) continue;

    const filteredItems = items.filter((record) => {
      if (!record || !record.id) return false;
      if (isUnmodifiedBuiltinCurriculumSet(key, record)) return false;
      // M1: a record the peer explicitly deferred must be re-sent even
      // when the per-origin watermark already passed its revision.
      if (options?.forceIncludeIds?.has(record.id)) return true;
      if (isForceFull) return true;

      const originId = record.originDeviceId || localDevice.id || 'unknown';
      const recordTimeMs = parseRecordTimestampMs(record);
      const originRev = record.originRevision || (recordTimeMs > 0 ? 1 : 0);
      const seenRevision = watermarkTable[targetPeerId]?.[originId] || 0;
      
      // Multi-layer change detection to prevent missed sync:
      // 1. Revision is higher than last seen watermark for origin
      const revHigher = originRev > seenRevision;
      // 2. Or record was updated after peer's last known sync timestamp (with 3-sec clock skew tolerance)
      const timeNewer = peerLastSynced > 0 && recordTimeMs > (peerLastSynced - 3000);
      // 3. Or peer has never synced yet and record has valid content/timestamp
      const initialPeerTransfer = peerLastSynced === 0 && (originRev > 0 || recordTimeMs > 0);
      // 4. Or tombstone / cancellation modified recently
      const isRecentTombstone = (record.deleted || (record as any).status === 'cancelled') && 
        (peerLastSynced === 0 || recordTimeMs > (peerLastSynced - 60000));

      return revHigher || timeNewer || initialPeerTransfer || isRecentTombstone;
    });

    if (filteredItems.length > 0) {
      (records as any)[key] = filteredItems.map((item) => sanitizeEntityForGrainPrivacy(item));
      totalCount += filteredItems.length;
    }
  }

  const settingsList = Array.isArray(localData['settings']) ? (localData['settings'] as TeacherSettingsRecord[]) : [];
  const teacherSettings = settingsList.find(s => s && s.id === 'singleton_teacher_settings');
  const purgedRecords = Array.isArray(teacherSettings?.recentlyDeleted?.purgedRecords)
    ? teacherSettings!.recentlyDeleted!.purgedRecords!
    : [];

  // M1: never claim authoritative tombstones without evidence. An empty
  // purge list on first contact proves nothing — this device may simply
  // never have learned of deletions made elsewhere — and a receiver that
  // trusts the claim inserts unknown active records that may already be
  // deleted (resurrection). Authority is claimed only when this device
  // actually carries tombstones, or after at least one completed exchange
  // with this peer (whose tombstones have flowed to us by then — the
  // heartbeat proves we heard from them; the watermark/last-sync prove we
  // exchanged records). The receiver defers unknown records for at most
  // one cycle: the background sync re-sends them once the exchange exists.
  const hasPriorExchangeWithPeer =
    peerLastSynced > 0 ||
    (options?.peerLastHeartbeat || 0) > 0 ||
    Object.keys(watermarkTable[targetPeerId] || {}).length > 0;
  const hasAuthoritativeTombstones = purgedRecords.length > 0 || hasPriorExchangeWithPeer;

  return {
    header: createProtocolHeader(),
    senderDeviceId: localDevice.id,
    senderDeviceName: localDevice.name,
    peerWatermarks: JSON.parse(JSON.stringify(watermarkTable || {})), // Pass a safe copy
    records,
    purgedRecords,
    hasAuthoritativeTombstones,
    metadata: {
      totalEntitiesCount: totalCount
    }
  };
}

export function updateWatermarks(
  currentTable: PeerWatermarkTable,
  targetPeerId: string,
  syncedRecords: SyncableRecord[]
): PeerWatermarkTable {
  // Deep clone to avoid mutating state directly
  const newTable: PeerWatermarkTable = JSON.parse(JSON.stringify(currentTable || {}));

  if (!newTable[targetPeerId]) {
    newTable[targetPeerId] = {};
  }

  for (const record of syncedRecords) {
    if (!record) continue;
    const originId = record.originDeviceId;
    const originRev = record.originRevision;

    if (originId && typeof originRev === 'number') {
      const currentValue = newTable[targetPeerId][originId] || 0;
      newTable[targetPeerId][originId] = Math.max(currentValue, originRev);
    }
  }

  return newTable;
}

/**
 * Resets watermarks for a specific peer to 0, forcing a complete delta re-synchronization.
 */
export function resetWatermarksForPeer(
  currentTable: PeerWatermarkTable,
  targetPeerId: string
): PeerWatermarkTable {
  const newTable: PeerWatermarkTable = JSON.parse(JSON.stringify(currentTable || {}));
  newTable[targetPeerId] = {};
  return newTable;
}

/**
 * Computes an outbox summary of all local changes that have not yet been synchronized to all paired peers.
 */
export function calculatePendingOutbox(
  watermarkTable: PeerWatermarkTable,
  localData: Record<string, SyncableRecord[]>,
  pairedPeers: PairedPeer[] = []
): PendingOutboxSummary {
  const byEntity: Record<string, number> = {};
  const pendingItems: PendingEntityItem[] = [];
  let oldestPendingTimestamp: number | null = null;

  const activePeers = pairedPeers;

  for (const [entityType, items] of Object.entries(localData)) {
    if (!Array.isArray(items)) continue;
    let entityPendingCount = 0;

    for (const record of items) {
      if (!record || !record.id) continue;
      if (isUnmodifiedBuiltinCurriculumSet(entityType, record)) continue;

      const originId = record.originDeviceId || 'unknown';
      const originRev = record.originRevision || 0;
      const updatedAt = parseRecordTimestampMs(record) || Date.now();

      // Check if ANY paired peer has not seen this revision
      let isUnsynced = false;
      if (activePeers.length === 0) {
        // If no paired peers yet, any local change with revision > 0 is pending
        isUnsynced = originRev > 0;
      } else {
        isUnsynced = activePeers.some(peer => {
          const peerSeen = watermarkTable[peer.deviceId]?.[originId] || 0;
          const timeNewer = (peer.lastSyncedTimestamp || 0) > 0 && updatedAt > ((peer.lastSyncedTimestamp || 0) - 3000);
          return originRev > peerSeen || (originRev === 0 && timeNewer);
        });
      }

      if (isUnsynced) {
        entityPendingCount++;
        
        let title = (record as any).name || (record as any).title || (record as any).id || 'Record';
        if (entityType === 'settings') {
          title = 'Teacher Profile & Settings';
        } else if (entityType === 'todos') {
          const todo = record as any;
          title = `Task: ${todo.text ? (todo.text.length > 30 ? todo.text.substring(0, 30) + '...' : todo.text) : (todo.id || 'Todo')}`;
        } else if (entityType === 'hodStudents') {
          title = (record as any).nameAr || (record as any).nameEn || (record as any).name || 'HOD German Student';
        } else if (entityType === 'hodComplaints') {
          title = (record as any).reason ? `${(record as any).studentNameAr || (record as any).teacherName || 'Complaint'}: ${(record as any).reason}` : 'HOD Complaint';
        } else if (entityType === 'hodActionPlans') {
          title = (record as any).studentNameAr ? `Action Plan: ${(record as any).studentNameAr}` : 'HOD Student Action Plan';
        } else if (entityType === 'hodVisits') {
          title = (record as any).teacherName ? `Visit: ${(record as any).teacherName} (${(record as any).className || ''})` : 'HOD Teacher Observation';
        } else if (entityType === 'certificates') {
          title = (record as any).studentName ? `Certificate: ${(record as any).studentName}` : 'Certificate';
        } else if (entityType === 'schoolNotes') {
          const noteType = (record as any).type || 'note';
          const target = (record as any).studentName || (record as any).className || 'Lesson';
          title = `Note (${noteType} - ${target}): ${((record as any).text || '').substring(0, 25)}`;
        } else if (entityType === 'lessons') {
          const lesson = record as any;
          const lTitle = lesson.groupName || lesson.subjectName || lesson.studentName || 'Lesson';
          const isCancelled = lesson.status === 'cancelled';
          const dateStr = lesson.date ? ` (${lesson.date}${lesson.startTime ? ' ' + lesson.startTime : ''})` : '';
          title = isCancelled 
            ? `🚫 Cancelled Session: ${lTitle}${dateStr}` 
            : `📅 Lesson: ${lTitle}${dateStr}`;
        } else if (entityType === 'financeAccounts') {
          title = `Finance Account: ${(record as any).name || (record as any).id}`;
        } else if (entityType === 'financeCategories') {
          title = `Finance Category: ${(record as any).name || (record as any).id}`;
        } else if (entityType === 'financeTransactions') {
          title = `Transaction: ${(record as any).note || (record as any).type || 'Payment'} (${(record as any).amount || 0})`;
        } else if (entityType === 'financeRecurring') {
          title = `Recurring Bill: ${(record as any).name || (record as any).id} (${(record as any).amount || 0})`;
        } else if (entityType === 'financeInstallments') {
          title = `Installment: ${(record as any).name || (record as any).id} (${(record as any).amountPerInstallment || 0})`;
        } else if (entityType === 'homeworkAssignments') {
          title = `Homework Assignment: ${(record as any).title || (record as any).setTitle || (record as any).id}`;
        } else if (entityType === 'homeworkSubmissions') {
          title = `Homework Result: ${(record as any).studentName || (record as any).studentId || (record as any).id}`;
        } else if (entityType === 'lernstudioSets' || entityType === 'customVerbGroups') {
          title = `Lernstudio Set: ${(record as any).title || (record as any).titleDe || (record as any).id}`;
        }

        pendingItems.push({
          id: record.id,
          entityType,
          title,
          originRevision: originRev,
          updatedAt,
          isDeleted: !!record.deleted
        });

        if (oldestPendingTimestamp === null || updatedAt < oldestPendingTimestamp) {
          oldestPendingTimestamp = updatedAt;
        }
      }
    }

    if (entityPendingCount > 0) {
      byEntity[entityType] = entityPendingCount;
    }
  }

  return {
    totalCount: pendingItems.length,
    byEntity,
    items: pendingItems.sort((a, b) => b.updatedAt - a.updatedAt),
    oldestPendingTimestamp
  };
}

