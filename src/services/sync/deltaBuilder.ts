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
// Bundle team E (2026-12-23): grainService + mergeEngine load on
// demand instead of sitting in the entry chunk. Async sync entry
// points await preloadSyncDeltaModules() first, so the wrappers
// below delegate exactly; before that they fail closed — the Grain
// privacy sanitizer throws (a delta is never built unsanitized).
type GrainServiceModule = typeof import('../grainService');
type MergeEngineModule = typeof import('./mergeEngine');
let grainServiceModule: GrainServiceModule | null = null;
let mergeEngineModule: MergeEngineModule | null = null;
let syncDeltaModulesPromise: Promise<void> | null = null;
export const preloadSyncDeltaModules = (): Promise<void> => {
  if (!syncDeltaModulesPromise) {
    syncDeltaModulesPromise = Promise.all([
      import('../grainService').then((m) => { grainServiceModule = m; }),
      import('./mergeEngine').then((m) => { mergeEngineModule = m; }),
    ]).then(() => undefined).catch((err) => {
      syncDeltaModulesPromise = null;
      throw err;
    });
  }
  return syncDeltaModulesPromise;
};
const warmSyncDeltaModules = (): void => {
  void preloadSyncDeltaModules().catch(() => undefined);
};
const sanitizeEntityForGrainPrivacy = <T,>(record: T): T => {
  if (!grainServiceModule) {
    warmSyncDeltaModules();
    throw new Error('grainService chunk not loaded yet; delta build deferred');
  }
  return grainServiceModule.sanitizeEntityForGrainPrivacy(record);
};
const parseTimestampMs = (val: any): number => {
  if (mergeEngineModule) return mergeEngineModule.parseTimestampMs(val);
  warmSyncDeltaModules();
  return 0;
};
const foldSyncedDigits = (value: string): string => {
  if (mergeEngineModule) return mergeEngineModule.foldSyncedDigits(value);
  warmSyncDeltaModules();
  return value.replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c - (c >= 0xFF10 ? 0xFF10 : c >= 0x06F0 ? 0x06F0 : 0x0660));
  });
};
const isDeletedSyncRecord = (item: any): boolean => {
  if (mergeEngineModule) return mergeEngineModule.isDeletedSyncRecord(item);
  warmSyncDeltaModules();
  if (!item || typeof item !== 'object') return false;
  const status = typeof item.status === 'string' ? item.status.trim().toLowerCase() : '';
  return item.deleted === true || item.isDeleted === true || item.deletedFlag === true
    || status === 'deleted' || status === 'archived';
};

// CROSS A: a huge-but-finite revision (1e308) poisoned watermarks
// exactly like Infinity did, and a fractional revision (9.7) stayed
// forever above its floored watermark (9). Only safe-integer
// revisions count; fractional ones floor.
// Round26: synced/imported status spellings (' Cancelled ', ' Archived ')
// classify like the canonical token, as lessons-domain normToken does.
// Round30: separator spellings ('needs-update', 'in progress') and US
// 'canceled' canonicalize like backupEngine does for imported rows.
const normStatusTok = (v: unknown): string => {
  // Perf (2026-12-22): already-canonical token fast path (see
  // syncStatusKey in mergeEngine); full normalization otherwise.
  if (typeof v === 'string' && /^[a-z0-9]+(_[a-z0-9]+)*$/.test(v)) {
    return v === 'canceled' ? 'cancelled' : v;
  }
  const t = typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '')
    : '';
  return t === 'canceled' ? 'cancelled' : t;
};
// R39: authority flags round-trip as 'نعم'/1/'true' (integration sync
// parity) — ===true dropped tombstone authority / completed exchange.
const boolish39 = (v: unknown): boolean =>
  v === true || v === 1 || (typeof v === 'string' &&
    ['true','yes','on','y','1','١','نعم','أيوه','ايوه']
      .includes(v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()));
// R46: id/stamp shapes at the delta boundary.
const id46 = (v: unknown): string =>
  typeof v === 'string' ? v.trim()
  : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const stamp46 = (v: unknown): number => parseTimestampMs(v);
// R47: entity-key case/padding ('Lessons', ' FinanceAccounts ') split
// one collection into two buckets — the capital bucket is unknown to
// mergeEngine and its records never applied. Canonicalise known keys
// case-insensitively; unknown keys ride as-is (forward compat).
const ENTITY_KEYS47 = ['groups','students','lessons','payments','notifications',
  'todos','settings','certificates','hodStudents','hodComplaints','hodActionPlans',
  'hodVisits','schoolNotes','financeAccounts','financeCategories',
  'financeTransactions','financeRecurring','financeInstallments',
  'financeNotifications','customAiBackgrounds','lernstudioSets',
  'lernstudioGameResults','downloadedFiles','homeworkAssignments',
  'homeworkSubmissions','customVerbGroups','groupWeeklySessions',
  'zoomMeetingRecords','zoomMeetingHistory','grainRecordingMatches'];
const entityKey47 = (key: unknown): string => {
  const raw = typeof key === 'string' ? key.trim() : '';
  return ENTITY_KEYS47.find((k) => k.toLowerCase() === raw.toLowerCase()) || raw;
};

export function safeRevision(v: any): number {
  // R29: numeric-string / Arabic-digit revision read 0, making the
  // record unsendable by revision (same round-trip as timestamps).
  const n = typeof v === 'string' && /^\d+(\.\d+)?$/.test(foldSyncedDigits(v.trim()))
    ? Number(foldSyncedDigits(v.trim())) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return 0;
  const floored = Math.floor(n);
  return Number.isSafeInteger(floored) ? floored : 0;
}

// Review23 round4: watermark tables are two-level maps keyed by
// peer/origin ids that arrive inside a peer payload. A crafted
// {peerWatermarks:{__proto__:{x:5}}} polluted Object.prototype:
// table['__proto__'] is the inherited prototype (truthy, so no fresh
// bucket was created) and the origin assignment landed on it.
// 'constructor'/'prototype' buckets pollute the same way one level
// down. Real device ids are generated tokens, never these names.
export function isDangerousWatermarkKey(key: unknown): boolean {
  return key === '__proto__' || key === 'constructor' || key === 'prototype';
}

function parseRecordTimestampMs(record: any): number {
  if (!record || typeof record !== 'object') return 0;
  // R20-syncfix: same parsing as mergeEngine.parseTimestampMs —
  // numeric-string / seconds-epoch stamps read as 0 here made the
  // record unsendable (originRev fallback + timeNewer both dead).
  return parseTimestampMs(record.updatedAt ?? record.completedAt ?? record.createdAt);
}

function isUnmodifiedBuiltinCurriculumSet(entityKey: string, record: any): boolean {
  if (entityKey !== 'lernstudioSets' || !record || typeof record.id !== 'string') return false;
  const isBuiltinId = record.id.startsWith('curric_') || record.id.startsWith('set_def_');
  if (!isBuiltinId) return false;
  return !record.originRevision && !record.updatedByDeviceId && !record.createdByTeacherName && !isDeletedSyncRecord(record);
}

export interface RecordSendabilityInput {
  /** Entity collection key (for the unmodified-builtin-curriculum skip). */
  entityKey?: string;
  watermarkTable: PeerWatermarkTable;
  targetPeerId: string;
  /** Falls back to 'unknown' when the record has no originDeviceId. */
  localDeviceId?: string;
  peerLastSynced?: number;
  forceFull?: boolean;
  forceIncludeIds?: Set<string>;
  /**
   * Perf (2026-12-22): peer-invariant parts resolved ONCE per scan by
   * prepareSendabilityPeerContext. Without this every record re-ran
   * the watermark-bucket Object.entries fallback search, the
   * last-synced stamp parse and Date.now() — thousands of times per
   * outbox-badge render / delta build. Semantics identical.
   */
  preparedPeer?: PreparedSendabilityPeer;
  /** Perf: caller already parsed the record timestamp; reuse it. */
  recordTimeMs?: number;
}

export interface PreparedSendabilityPeer {
  peerLastSynced: number;
  peerBucket: Record<string, number> | undefined;
  /** originId -> seen revision, resolved lazily once per origin. */
  seenRevisionByOrigin: Map<string, number>;
}

export function prepareSendabilityPeerContext(
  watermarkTable: PeerWatermarkTable,
  targetPeerId: string,
  peerLastSyncedInput?: number
): PreparedSendabilityPeer {
  const rawPeerLastSynced = Math.max(0, stamp46(peerLastSyncedInput));
  const peerLastSynced = rawPeerLastSynced > Date.now() + 5 * 60 * 1000 ? 0 : rawPeerLastSynced;
  const targetPeer46 = id46(targetPeerId);
  const peerBucket = watermarkTable?.[targetPeer46]
    || Object.entries(watermarkTable || {}).find(([k]) => id46(k) === targetPeer46)?.[1];
  return { peerLastSynced, peerBucket, seenRevisionByOrigin: new Map() };
}

/**
 * N9-S9: the SINGLE sendability predicate shared by buildOutboundDelta and
 * calculatePendingOutbox, so the two can never disagree about a record.
 * Before this, the outbox used its own rule — and `parseRecordTimestampMs
 * (record) || Date.now()` made a record with no originRevision and no
 * timestamp look newly-updated forever (`originRev === 0 && timeNewer`
 * always true), so it showed as permanently "pending" after every
 * successful sync while the delta builder never sent it (it matched none
 * of revHigher / timeNewer / initialPeerTransfer / isRecentTombstone).
 *
 * Two changes close the trap:
 * 1. First contact sends every record (not just stamped ones), so a legacy
 *    record that lost all stamps still reaches a new peer once.
 * 2. The outbox below uses this same predicate, so an unsendable record is
 *    never listed as pending.
 * Write-time stamping already exists (trackLocalMutation stamps updatedAt
 * + originRevision on every mutation), so a fully unstamped record can only
 * come from a legacy import — this is defense-in-depth for those.
 */
export function isRecordSendableToPeer(
  record: any,
  input: RecordSendabilityInput
): boolean {
  if (!record || !record.id) return false;
  if (input.entityKey && isUnmodifiedBuiltinCurriculumSet(input.entityKey, record)) {
    return false;
  }
  // M1: a record the peer explicitly deferred must be re-sent even when the
  // per-origin watermark already passed its revision.
  if (input.forceIncludeIds?.has(record.id) || input.forceIncludeIds?.has(id46(record.id))) return true;
  if (boolish39(input.forceFull)) return true; // R46 'false' forced full

  const originId = id46(record.originDeviceId) || id46(input.localDeviceId) || 'unknown';
  const recordTimeMs = input.recordTimeMs ?? parseRecordTimestampMs(record);
  // R21-sync: an Infinity/NaN originRevision (corrupt import) read as
  // forever-newer (permanent pending) and an Infinity watermark made
  // revHigher permanently false. Only finite revisions count.
  const originRev = safeRevision(record.originRevision) || (recordTimeMs > 0 ? 1 : 0);
  // Team7 2026-12-21: negative lastSynced made timeNewer always true.
  // Review23 round2: a FUTURE lastSynced (corrupt import / peer clock
  // far ahead) made timeNewer permanently false, so records whose
  // revision the watermark had passed never re-sent. Treat it like
  // no sync yet: one full transfer, then the stamp is rewritten.
  const prepared = input.preparedPeer
    ?? prepareSendabilityPeerContext(input.watermarkTable, input.targetPeerId, input.peerLastSynced);
  const peerLastSynced = prepared.peerLastSynced;
  let seenRevision = prepared.seenRevisionByOrigin.get(originId);
  if (seenRevision === undefined) {
    seenRevision = safeRevision(prepared.peerBucket?.[originId]
      ?? Object.entries(prepared.peerBucket || {}).find(([k]) => id46(k) === originId)?.[1]);
    prepared.seenRevisionByOrigin.set(originId, seenRevision);
  }

  // Multi-layer change detection to prevent missed sync:
  // 1. Revision is higher than last seen watermark for origin
  const revHigher = originRev > seenRevision;
  // 2. Or record was updated after peer's last known sync timestamp (with 3-sec clock skew tolerance)
  const timeNewer = peerLastSynced > 0 && recordTimeMs > (peerLastSynced - 3000);
  // 3. Or peer has never synced yet — first contact sends everything,
  //    including legacy records that lost all stamps (N9-S9).
  const initialPeerTransfer = peerLastSynced === 0;
  // Perf (2026-12-22): short-circuit BEFORE the tombstone check —
  // isDeletedSyncRecord + status normalization ran for every record
  // even when rev/time/first-contact already decided sendable.
  if (revHigher || timeNewer || initialPeerTransfer) return true;
  // 4. Or tombstone / cancellation modified recently
  return (isDeletedSyncRecord(record) || normStatusTok((record as any).status) === 'cancelled') &&
    (peerLastSynced === 0 || recordTimeMs > (peerLastSynced - 60000));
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
    /** S8-34: explicit completed-exchange proof (pairing stamps don't count). */
    peerHasCompletedExchange?: boolean;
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
  const isForceFull = boolish39(options?.forceFull); // R46
  const peerLastSynced = stamp46(options?.peerLastSynced);
  const preparedPeer = prepareSendabilityPeerContext(watermarkTable, targetPeerId, peerLastSynced);

  for (const [key, items] of Object.entries(localData || {})) {
    // Round8: a '__proto__' entity key assigned onto records set
    // its prototype — totalCount counted records JSON never sent.
    if (!Array.isArray(items) || isDangerousWatermarkKey(key)) continue;

    const filteredItems = items.filter((record) => {
      if (!record || !record.id) return false;
      // N9-S9: sendability is decided by the shared predicate (same rule
      // the outbox uses), not a local copy of it.
      return isRecordSendableToPeer(record, {
        entityKey: key,
        watermarkTable,
        targetPeerId,
        localDeviceId: localDevice.id,
        peerLastSynced,
        forceFull: isForceFull,
        forceIncludeIds: options?.forceIncludeIds,
        preparedPeer
      });
    });

    if (filteredItems.length > 0) {
      // Team22: duplicate local ids rode the delta twice (and counted
      // twice); keep the newer copy per trimmed id.
      const byId = new Map<string, any>();
      for (const item of filteredItems) {
        if (!id46(item.id)) continue;
        const rid = id46(item.id);
        const existing = byId.get(rid);
        if (!existing
          || parseRecordTimestampMs(item) > parseRecordTimestampMs(existing)
          || (parseRecordTimestampMs(item) === parseRecordTimestampMs(existing)
            && safeRevision((item as any).originRevision) >= safeRevision((existing as any).originRevision))) {
          byId.set(rid, item);
        }
      }
      const deduped = Array.from(byId.values());
      (records as any)[key] = deduped.map((item) => sanitizeEntityForGrainPrivacy(item));
      totalCount += deduped.length;
    }
  }

  const settingsList = Array.isArray(localData?.['settings']) ? (localData['settings'] as TeacherSettingsRecord[]) : [];
  const teacherSettings = settingsList.find(s => s && id46(s.id) === 'singleton_teacher_settings'); // R46 padded singleton
  // Team22: invalid tombstone entries ({id:''}) were sent as-is and
  // counted as authority evidence below.
  const purgedRecords = (Array.isArray(teacherSettings?.recentlyDeleted?.purgedRecords)
    ? teacherSettings!.recentlyDeleted!.purgedRecords!
    : []).filter((t: any) => t && id46(t.id)).map((t: any) => ({ ...t, id: id46(t.id) })); // R46 numeric tombstone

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
  // S8-34: only an explicit completed exchange (or a watermark table,
  // which only a completed exchange can produce) proves authority.
  // Pairing/heartbeat stamps are set before any exchange and must not.
  const hasPriorExchangeWithPeer =
    boolish39(options?.peerHasCompletedExchange) ||
    // Team22: a watermark table holding only poisoned values (Infinity/
    // null from a corrupt import) is not exchange evidence.
    Object.values(watermarkTable?.[id46(targetPeerId)] || {}).some((v) => safeRevision(v) > 0);
  const hasAuthoritativeTombstones = purgedRecords.length > 0 || hasPriorExchangeWithPeer;

  return {
    header: createProtocolHeader(),
    senderDeviceId: id46(localDevice?.id),
    senderDeviceName: typeof localDevice?.name === 'string' ? localDevice.name : '',
    peerWatermarks: JSON.parse(JSON.stringify(watermarkTable || {})), // Pass a safe copy
    records,
    purgedRecords,
    hasAuthoritativeTombstones,
    metadata: {
      totalEntitiesCount: totalCount
    }
  };
}

/**
 * F24 (fourth pass): force-full sync used to be a single unchunked
 * request with a 25 s budget and no resume — a large dataset could never
 * complete it. The smallest safe form is pagination by entity type:
 * split an outbound delta into one chunk per non-empty entity-type key
 * ('settings' first, mirroring the receiver's merge order), each chunk a
 * valid standalone exchange with its own 25 s budget. The H15 extras
 * (syncEvents, appliedEventIds, deferredRecordIds, peerWatermarks) ride
 * on the FIRST chunk only — the peer folds the watermark ack and clears
 * the events once, and later chunks carry no duplicates.
 */
export const SYNC_CHUNK_MAX_RECORDS = 250;
export const SYNC_CHUNK_MAX_BYTES = 512 * 1024;

export function splitDeltaByEntityType(delta: SyncDeltaPayload): SyncDeltaPayload[] {
  // R47: fold case-variant buckets into the canonical entity key.
  const byKey47 = new Map<string, any[]>();
  for (const [rawKey, items] of Object.entries(delta?.records || {})) {
    const key = entityKey47(rawKey);
    if (!key || isDangerousWatermarkKey(key) || !Array.isArray(items) || !items.length) continue;
    byKey47.set(key, [...(byKey47.get(key) || []), ...items]);
  }
  const keys = [...byKey47.keys()];
  keys.sort((a, b) => {
    if (a === 'settings') return -1;
    if (b === 'settings') return 1;
    return 0;
  });
  // S8-38: cap WITHIN a type too — one huge collection (lessons) used
  // to ride as a single request under one 25 s budget. Slice by record
  // count and approximate JSON bytes; a single oversized record still
  // travels alone rather than being dropped.
  const slices: Array<{ key: string; items: any[] }> = [];
  for (const key of keys) {
    const items = byKey47.get(key) as any[]; // R47
    let current: any[] = [];
    let currentBytes = 0;
    for (const item of items) {
      let itemBytes = 0;
      // Round2-D: JSON .length counts UTF-16 code units — Arabic
      // names/text are 2 bytes each in UTF-8, so chunks blew past
      // the byte cap on the wire. Count real bytes.
      try { itemBytes = utf8ByteLength(JSON.stringify(item) || ''); } catch { itemBytes = 0; }
      if (
        current.length > 0 &&
        (current.length >= SYNC_CHUNK_MAX_RECORDS || currentBytes + itemBytes > SYNC_CHUNK_MAX_BYTES)
      ) {
        slices.push({ key, items: current });
        current = [];
        currentBytes = 0;
      }
      current.push(item);
      currentBytes += itemBytes;
    }
    if (current.length > 0) slices.push({ key, items: current });
  }
  // R46: no records but events/tombstones/acks still must travel —
  // an empty chunk list silently dropped a session_cancelled.
  if (slices.length === 0) {
    const hasExtras46 = [delta?.syncEvents, delta?.purgedRecords,
      delta?.appliedEventIds, delta?.deferredRecordIds]
      .some((v: any) => Array.isArray(v) && v.length > 0) || boolish39((delta as any)?.requestFullSync);
    if (!hasExtras46) return [];
    return [{ ...delta, records: {}, chunk: { index: 0, total: 1 },
      metadata: { ...(delta.metadata || {}), totalEntitiesCount: 0 } }];
  }
  const total = slices.length;
  return slices.map(({ key, items }, index) => {
    const chunk: SyncDeltaPayload = {
      ...delta,
      records: { [key]: items } as SyncDeltaPayload['records'],
      chunk: { index, total },
      metadata: {
        ...(delta.metadata || {}),
        totalEntitiesCount: items.length,
      },
    };
    if (index > 0) {
      delete (chunk as any).syncEvents;
      delete (chunk as any).appliedEventIds;
      delete (chunk as any).deferredRecordIds;
      // S8-37: full-response request rides the first chunk only.
      delete (chunk as any).requestFullSync;
      // R14-50: tombstones + watermark acks ride the first chunk only —
      // repeating them in every slice defeated the byte cap.
      chunk.purgedRecords = [];
      chunk.peerWatermarks = {};
    }
    return chunk;
  });
}

/**
 * F24: merges the per-chunk response deltas of a chunked exchange back
 * into one delta for the caller (runSyncCycle applies it exactly like a
 * single exchange's response). Records union by (entity key, id) with
 * later chunks winning; acks/deferrals union across chunks.
 */
export function mergeResponseDeltas(deltas: SyncDeltaPayload[]): SyncDeltaPayload {
  deltas = Array.isArray(deltas) ? deltas : [];
  const merged: SyncDeltaPayload = {
    ...(deltas[0] || {}),
    records: {},
  } as SyncDeltaPayload;
  const appliedEventIds: string[] = [];
  const deferredRecordIds: string[] = [];
  // S7-50: tombstones / sync events / watermark acks union across chunks.
  // Keeping only the first chunk's (via the spread above) dropped
  // deletions that landed in later chunks until the next cycle.
  const purgedByKey = new Map<string, any>();
  const syncEventById = new Map<string, any>();
  const mergedWatermarks: Record<string, Record<string, number>> = {};
  let hasAuthoritativeTombstones = false;
  for (const d of deltas) {
    if (!d) continue;
    for (const [rawKey47, items] of Object.entries(d.records || {})) {
      const key = entityKey47(rawKey47); // R47 case-variant bucket
      // Round4: a '__proto__' entity key set merged.records' prototype
      // instead of a bucket — the records vanished from every later
      // Object.values/JSON pass. Entity keys are a fixed app list.
      if (isDangerousWatermarkKey(key)) continue;
      if (!Array.isArray(items)) continue;
      const byId = new Map<string, any>();
      for (const existing of ((merged.records as any)[key] || [])) {
        if (existing && id46(existing.id)) byId.set(id46(existing.id), existing);
      }
      for (const item of items) {
        if (!item || !id46(item.id)) continue; // R46 numeric record id
        const rid = id46(item.id);
        // CROSS A: chunk order is not version order — an older copy
        // in a later chunk must not overwrite a newer record.
        const existing = byId.get(rid);
        if (!existing) { byId.set(rid, item); continue; }
        const itemTime = parseRecordTimestampMs(item);
        const existingTime = parseRecordTimestampMs(existing);
        const itemRev = safeRevision(item.originRevision);
        const existingRev = safeRevision(existing.originRevision);
        // Team22: on an exact time+revision tie a soft-deleted copy
        // must beat a live one (chunk order decided before, so a
        // deletion could resurrect depending on slice order).
        const deletedWinsTie = itemTime === existingTime && itemRev === existingRev
          && isDeletedSyncRecord(item) && !isDeletedSyncRecord(existing);
        const liveLosesTie = itemTime === existingTime && itemRev === existingRev
          && !isDeletedSyncRecord(item) && isDeletedSyncRecord(existing);
        if (!liveLosesTie && (deletedWinsTie || itemTime > existingTime
          || (itemTime === existingTime && itemRev > existingRev)
          || (itemTime === existingTime && itemRev === existingRev && isDeletedSyncRecord(item) === isDeletedSyncRecord(existing)))) {
          byId.set(rid, item);
        }
      }
      (merged.records as any)[key] = Array.from(byId.values());
    }
    // Round8: object/number ack ids rode into the merged delta and
    // never matched a real event/record id downstream.
    if (Array.isArray(d.appliedEventIds)) appliedEventIds.push(...d.appliedEventIds.map(id46).filter(Boolean));
    if (Array.isArray(d.deferredRecordIds)) deferredRecordIds.push(...d.deferredRecordIds.map(id46).filter(Boolean));
    if (Array.isArray(d.purgedRecords)) {
      for (const tombstone of d.purgedRecords) {
        if (!tombstone || !id46(tombstone.id)) continue;
        const key = `${normStatusTok(tombstone.type)}:${id46(tombstone.id)}`;
        const existing = purgedByKey.get(key);
        // R21-sync: numeric-string / seconds-epoch stamps Date.parse
        // to NaN here, so a NEWER tombstone lost to an older chunk's.
        const tombstoneTime = Math.max(
          parseTimestampMs(tombstone.purgedAt),
          parseTimestampMs(tombstone.updatedAt)
        );
        const existingTime = existing
          ? Math.max(parseTimestampMs(existing.purgedAt), parseTimestampMs(existing.updatedAt))
          : -1;
        if (!existing || tombstoneTime >= existingTime) purgedByKey.set(key, { ...tombstone, id: id46(tombstone.id) });
      }
    }
    if (Array.isArray(d.syncEvents)) {
      for (const evt of d.syncEvents) {
        if (evt && id46(evt.id) && !syncEventById.has(id46(evt.id))) syncEventById.set(id46(evt.id), { ...evt, id: id46(evt.id) });
      }
    }
    if (boolish39(d.hasAuthoritativeTombstones)) hasAuthoritativeTombstones = true; // R39
    if (d.peerWatermarks && typeof d.peerWatermarks === 'object') {
      for (const [peerId, origins] of Object.entries(d.peerWatermarks)) {
        if (isDangerousWatermarkKey(peerId)) continue;
        if (!origins || typeof origins !== 'object') continue;
        if (!mergedWatermarks[peerId]) mergedWatermarks[peerId] = {};
        for (const [originId, rev] of Object.entries(origins as Record<string, number>)) {
          if (isDangerousWatermarkKey(originId)) continue;
          const safeRev = safeRevision(rev);
          if (!safeRev) continue;
          mergedWatermarks[peerId][originId] = Math.max(mergedWatermarks[peerId][originId] || 0, safeRev);
        }
      }
    }
  }
  // R46: always overwrite with the cleaned unions — inheriting the
  // first chunk's raw arrays kept numeric/junk ids alive.
  merged.purgedRecords = Array.from(purgedByKey.values());
  merged.syncEvents = Array.from(syncEventById.values());
  merged.hasAuthoritativeTombstones = hasAuthoritativeTombstones;
  merged.peerWatermarks = mergedWatermarks;
  merged.appliedEventIds = Array.from(new Set(appliedEventIds));
  merged.deferredRecordIds = Array.from(new Set(deferredRecordIds));
  delete (merged as any).chunk;
  // Team22: metadata kept the FIRST chunk's count, under-reporting
  // every chunked exchange. Report the actual merged record count.
  merged.metadata = {
    ...(merged.metadata || {}),
    totalEntitiesCount: countDeltaRecords(merged)
  };
  return merged;
}

/** R16-28: hard cap on response slices per exchange. */
export const MAX_SYNC_RESPONSE_SLICES = 200;

export interface ChunkedResponseCompleteness {
  complete: boolean;
  /** Agreed slice total, or null when no chunk metadata / inconsistent. */
  total: number | null;
  missingIndices: number[];
  inconsistent: boolean;
}

/**
 * R16-28: is a set of chunked response slices actually complete?
 * Every slice must agree on one integer total within the cap, carry
 * an in-range integer index, and together cover 0..total-1. The old
 * fetch loop truncated total at 200 and counted a returned slice as
 * fetched without checking its index, so a partial response merged
 * as silent success and watermarks advanced past unreceived records.
 */
export function assessChunkedResponseCompleteness(
  deltas: SyncDeltaPayload[]
): ChunkedResponseCompleteness {
  const chunked = (Array.isArray(deltas) ? deltas : []).filter((d) => d && d.chunk);
  if (chunked.length === 0) {
    return { complete: true, total: null, missingIndices: [], inconsistent: false };
  }
  // Mixed chunked + unchunked responses cannot be trusted as one set.
  if (chunked.length !== deltas.length) {
    return { complete: false, total: null, missingIndices: [], inconsistent: true };
  }
  // R19-17: slices from two different exchanges (same peer,
  // overlapping calls) are not one set, however well their indices
  // line up. Old-build slices carry no exchangeId; a set where
  // only some slices carry one is likewise mixed.
  const exchangeIds = new Set(chunked.map((d) => id46(d.exchangeId))); // R46 padded exchange
  if (exchangeIds.size > 1) {
    return { complete: false, total: null, missingIndices: [], inconsistent: true };
  }
  // R42: chunk index/total round-trip as string/Arabic shapes; raw
  // integer checks read every such exchange inconsistent forever.
  const chunkNum42 = (v: unknown): number | null => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v !== 'string') return null;
    const t = foldSyncedDigits(v.normalize('NFKC').trim());
    return /^\d+$/.test(t) ? Number(t) : null;
  };
  const totals = new Set(chunked.map((d) => chunkNum42(d.chunk!.total)));
  const total = chunkNum42(chunked[0].chunk!.total);
  if (totals.size !== 1 || total === null || !Number.isInteger(total) || total < 1 || total > MAX_SYNC_RESPONSE_SLICES) {
    return { complete: false, total: null, missingIndices: [], inconsistent: true };
  }
  const indices = new Set<number>();
  for (const d of chunked) {
    const idx = chunkNum42(d.chunk!.index);
    if (idx === null || !Number.isInteger(idx) || idx < 0 || idx >= total) {
      return { complete: false, total, missingIndices: [], inconsistent: true };
    }
    indices.add(idx);
  }
  const missingIndices: number[] = [];
  for (let i = 0; i < total; i++) {
    if (!indices.has(i)) missingIndices.push(i);
  }
  // Round8: more slices than the agreed total (a duplicated index
  // alongside full coverage) is two sets interleaved, not complete.
  if (chunked.length > total) {
    return { complete: false, total, missingIndices, inconsistent: true };
  }
  return { complete: missingIndices.length === 0, total, missingIndices, inconsistent: false };
}

/**
 * F24: an exchange is chunked by entity type once the outbound delta
 * passes this many records. Below it the single-request path is
 * unchanged (normal incremental syncs stay one round-trip); above it —
 * the force-full case (hundreds of lessons) — each entity type gets its
 * own 25 s budget instead of sharing one.
 */
export const SYNC_EXCHANGE_CHUNK_RECORD_THRESHOLD = 250;

/** Approximate JSON size of a delta's payload parts. */
const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
function utf8ByteLength(text: string): number {
  if (utf8Encoder) return utf8Encoder.encode(text).length;
  // Fallback: 2 bytes per non-ASCII code unit is a safe over-estimate
  // for chunking purposes (never under-counts Arabic).
  let n = 0;
  for (let i = 0; i < text.length; i++) n += text.charCodeAt(i) < 128 ? 1 : 2;
  return n;
}

export function estimateDeltaBytes(delta: SyncDeltaPayload): number {
  let bytes = 0;
  const add = (v: unknown) => {
    try { bytes += utf8ByteLength(JSON.stringify(v) || ''); } catch { /* unserializable: ignore */ }
  };
  for (const items of Object.values(delta?.records || {})) {
    if (Array.isArray(items)) items.forEach(add);
  }
  add(delta?.purgedRecords || []);
  add(delta?.syncEvents || []);
  return bytes;
}

/** R14-50: chunk by SIZE as well as count — a few huge records (sets
 * with embedded data) used to ride one 25s request unchunked. */
export function shouldChunkDelta(delta: SyncDeltaPayload): boolean {
  return countDeltaRecords(delta) > SYNC_EXCHANGE_CHUNK_RECORD_THRESHOLD ||
    estimateDeltaBytes(delta) > SYNC_CHUNK_MAX_BYTES;
}

export function countDeltaRecords(delta: SyncDeltaPayload): number {
  return Object.values(delta.records || {}).reduce(
    (acc, curr) => acc + (Array.isArray(curr) ? curr.length : 0),
    0
  );
}

export function updateWatermarks(
  currentTable: PeerWatermarkTable,
  targetPeerId: string,
  syncedRecords: SyncableRecord[]
): PeerWatermarkTable {
  // Deep clone to avoid mutating state directly
  const newTable: PeerWatermarkTable = JSON.parse(JSON.stringify(currentTable || {}));
  // CROSS A: sanitize pre-existing poisoned watermarks too (JSON
  // round-trip turns Infinity into null, huge finite stays huge).
  for (const [peerId, peer] of Object.entries(newTable)) {
    // Round4: strip pre-poisoned dangerous buckets/origins too — a
    // persisted '__proto__' bucket re-armed the pollution on the
    // next two-level assignment.
    if (isDangerousWatermarkKey(peerId)) { delete newTable[peerId]; continue; }
    if (!peer || typeof peer !== 'object') continue;
    for (const originId of Object.keys(peer)) {
      if (isDangerousWatermarkKey(originId)) { delete (peer as any)[originId]; continue; }
      const safe = safeRevision((peer as any)[originId]);
      if (safe) (peer as any)[originId] = safe; else delete (peer as any)[originId];
    }
  }
  // R47: a persisted padded bucket (' peer ':{' dev ':5}) never
  // advanced — updates landed in a second canonical bucket while
  // sendability kept reading the stale padded one. Fold padded
  // peer/origin keys into canonical, keeping the max revision.
  for (const [peerId, peer] of Object.entries(newTable)) {
    const canonPeer = id46(peerId);
    if (!canonPeer || isDangerousWatermarkKey(canonPeer)) { delete newTable[peerId]; continue; }
    if (!peer || typeof peer !== 'object') { delete newTable[peerId]; continue; }
    const target = (newTable[canonPeer] && canonPeer !== peerId
      ? newTable[canonPeer] : {}) as Record<string, number>;
    for (const [originId, rev] of Object.entries(peer)) {
      const canonOrigin = id46(originId);
      if (!canonOrigin || isDangerousWatermarkKey(canonOrigin)) continue;
      const safe = safeRevision(rev);
      if (safe) target[canonOrigin] = Math.max(safeRevision(target[canonOrigin]), safe);
    }
    if (canonPeer !== peerId) delete newTable[peerId];
    newTable[canonPeer] = target;
  }

  targetPeerId = id46(targetPeerId);
  if (!targetPeerId || isDangerousWatermarkKey(targetPeerId)) return newTable;
  if (!newTable[targetPeerId]) {
    newTable[targetPeerId] = {};
  }

  for (const record of Array.isArray(syncedRecords) ? syncedRecords : []) {
    if (!record) continue;
    const originId = id46(record.originDeviceId);
    const originRev = record.originRevision;

    // R21-sync: never persist an Infinity/NaN watermark — it made
    // every later record from that origin unsendable by revision.
    const safeRev = safeRevision(originRev);
    if (originId && !isDangerousWatermarkKey(originId) && safeRev) {
      const currentValue = safeRevision(newTable[targetPeerId][originId]);
      newTable[targetPeerId][originId] = Math.max(currentValue, safeRev);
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
  for (const peerId of Object.keys(newTable)) {
    if (isDangerousWatermarkKey(peerId)) delete newTable[peerId];
  }
  if (id46(targetPeerId) && !isDangerousWatermarkKey(id46(targetPeerId))) newTable[id46(targetPeerId)] = {};
  return newTable;
}

/**
 * Hang fix (2026-12-22, badge stuck at 4506): a peer flagged
 * requiresRePairing (revoked / legacy LAN / token wiped) can never
 * receive a delta until the teacher re-pairs it — the orchestrator
 * refuses it and findAuthenticatedPeer excludes it. Counting it in
 * the outbox made EVERY record "pending" forever (its
 * lastSyncedTimestamp stays 0, so initialPeerTransfer is always
 * true) even after the real peer had synced everything, and the
 * badge scan paid per-record sendability for that dead peer on
 * every mutation. Such peers are excluded from the pending count
 * and from auto-sync eligibility; nothing is dropped — records and
 * watermarks are untouched, and re-pairing replaces the peer row
 * (lastSynced 0), so the full count returns and the initial sync
 * drains it. If EVERY paired peer needs re-pairing the count falls
 * back to the no-peer rule (all stamped records), because then
 * genuinely nothing has synced anywhere.
 */
export function isPeerRePairingRequired(peer: unknown): boolean {
  return !!peer && typeof peer === 'object' && boolish39((peer as any).requiresRePairing);
}

/**
 * Computes an outbox summary of all local changes that have not yet been synchronized to all paired peers.
 *
 * options.summaryOnly (hang fix 2026-12-22): the header badge only
 * needs totalCount/byEntity/oldestPendingTimestamp, but the full
 * form builds a title string + item object for every pending
 * record (4506 of them) and sorts the list — on every mutation,
 * because wrapMutation bumps syncState and the badge memo re-runs.
 * Summary mode skips item/title/sort entirely; counts are identical.
 */
export function calculatePendingOutbox(
  watermarkTable: PeerWatermarkTable,
  localData: Record<string, SyncableRecord[]>,
  pairedPeers: PairedPeer[] = [],
  // R20-fix3 (broad-sync #6): the REAL local device id, exactly as
  // buildOutboundDelta passes it. Hardcoding 'unknown' here made a
  // record with originRevision but no originDeviceId look up a
  // different watermark bucket than the delta builder — permanently
  // "pending" in the UI although sync would never send it again.
  localDeviceId?: string,
  options?: { summaryOnly?: boolean }
): PendingOutboxSummary {
  const summaryOnly = options?.summaryOnly === true;
  const byEntity: Record<string, number> = {};
  const pendingItems: PendingEntityItem[] = [];
  let totalPendingCount = 0;
  let oldestPendingTimestamp: number | null = null;

  const allPeers = Array.isArray(pairedPeers) ? pairedPeers : [];
  const reachablePeers = allPeers.filter((peer) => !isPeerRePairingRequired(peer));
  // All peers dead = nothing synced anywhere: keep the honest
  // no-peer count instead of reporting a clean outbox.
  const activePeers = reachablePeers.length > 0 ? reachablePeers : [];
  // Perf (2026-12-22): resolve each peer's watermark bucket /
  // last-synced once for the whole scan, not once per record.
  const preparedPeers = activePeers.map((peer) => ({
    peer,
    prepared: prepareSendabilityPeerContext(
      watermarkTable, id46(peer?.deviceId), stamp46(peer?.lastSyncedTimestamp))
  }));

  for (const [entityType, items] of Object.entries(localData || {})) {
    if (!Array.isArray(items)) continue;
    let entityPendingCount = 0;
    // Hang fix (2026-12-22): buildOutboundDelta dedupes duplicate
    // ids per entity (one copy travels), but the outbox counted
    // every duplicate row — a collection carrying duplicated ids
    // inflated the badge past what any sync could ever drain.
    // Count each id once; a copy still counts when ANY copy is
    // sendable, exactly matching the delta builder's filter-then-
    // dedupe order.
    const countedPendingIds = new Set<string>();

    for (const record of items) {
      if (!record || !record.id) continue;
      if (isUnmodifiedBuiltinCurriculumSet(entityType, record)) continue;

      const originRev = safeRevision(record.originRevision);
      const recordTimeMs = parseRecordTimestampMs(record);
      const updatedAt = recordTimeMs || Date.now();

      // Check if ANY paired peer has not seen this revision.
      // N9-S9: use the SAME sendability predicate as buildOutboundDelta —
      // the old local rule (`originRev === 0 && timeNewer` with the
      // Date.now() fallback above) listed a fully unstamped record as
      // pending forever even though the delta builder never sent it.
      let isUnsynced = false;
      if (activePeers.length === 0) {
        // If no paired peers yet, any local change with revision > 0 is pending
        isUnsynced = originRev > 0;
      } else {
        isUnsynced = preparedPeers.some(({ peer, prepared }) =>
          isRecordSendableToPeer(record, {
            entityKey: entityType,
            watermarkTable,
            targetPeerId: id46(peer?.deviceId),
            localDeviceId: localDeviceId || 'unknown',
            peerLastSynced: stamp46(peer?.lastSyncedTimestamp),
            preparedPeer: prepared,
            recordTimeMs
          })
        );
      }

      if (isUnsynced) {
        const dedupeKey = id46(record.id) || String(record.id);
        if (countedPendingIds.has(dedupeKey)) continue;
        countedPendingIds.add(dedupeKey);
        entityPendingCount++;
        totalPendingCount++;
        if (oldestPendingTimestamp === null || updatedAt < oldestPendingTimestamp) {
          oldestPendingTimestamp = updatedAt;
        }
        // Summary mode: no title/item/sort work for the badge.
        if (summaryOnly) continue;

        const safeTitleText = (v: any): string => (typeof v === 'string' ? v : '');
        let title = safeTitleText((record as any).name) || safeTitleText((record as any).title) || String((record as any).id || 'Record');
        if (entityType === 'settings') {
          title = 'Teacher Profile & Settings';
        } else if (entityType === 'todos') {
          const todo = record as any;
          const todoText = typeof todo.text === 'string' ? todo.text : '';
          title = `Task: ${todoText ? (todoText.length > 30 ? todoText.substring(0, 30) + '...' : todoText) : (todo.id || 'Todo')}`;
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
          title = `Note (${noteType} - ${target}): ${(typeof (record as any).text === 'string' ? (record as any).text : '').substring(0, 25)}`;
        } else if (entityType === 'lessons') {
          const lesson = record as any;
          const lTitle = lesson.groupName || lesson.subjectName || lesson.studentName || 'Lesson';
          const isCancelled = normStatusTok(lesson.status) === 'cancelled';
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
          isDeleted: isDeletedSyncRecord(record)
        });
      }
    }

    if (entityPendingCount > 0) {
      byEntity[entityType] = entityPendingCount;
    }
  }

  return {
    totalCount: totalPendingCount,
    byEntity,
    items: summaryOnly ? [] : pendingItems.sort((a, b) => b.updatedAt - a.updatedAt),
    oldestPendingTimestamp
  };
}

