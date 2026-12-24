import { SyncableRecord, SyncConflictRecord, SyncEntityDiff, TeacherSettingsRecord, DeletedItem, RecentlyDeletedData, PurgedRecordTombstone, Student, Group, Lesson, SchoolNote, NotificationItem } from '../../types';
import { HybridLogicalClock, globalHlc } from './hlcClock';
import { mergeDispatchedSentState } from '../../utils/whatsappQueueUtils';
import { mergeIntegrationSyncState } from '../integrationSyncState';
import {
  isProtectedLessonRecord,
  lessonRestoredAfterTombstone,
  lessonTombstoneAt
} from '../../utils/lessonUtils';

export interface MergeResult<T extends SyncableRecord> {
  merged: T[];
  createdCount: number;
  updatedCount: number;
  deletedCount: number;
  conflicts: SyncConflictRecord[];
  diff: SyncEntityDiff;
  deferredIds?: string[];
}

/**
 * Judy re-delete loop (2026-12-18): teacher restored a lesson from
 * trash, but its purge tombstone stayed ("never remove tombstones")
 * and every sync/startup purge sweep deleted it again, terminally,
 * regardless of timestamps. An explicit restore stamps restoredAt;
 * a live record restored AFTER the purge wins over that tombstone.
 * A stale live copy without a restore stamp still loses (terminal
 * purge unchanged for genuine permanent deletes).
 */
export function isExplicitlyRestoredAfterPurge(item: any, purgedTimeMs: number): boolean {
  if (!item || item.deleted) return false;
  const restoredAt = parseTimestampMs(item.restoredAt);
  return restoredAt > 0 && restoredAt > (purgedTimeMs || 0);
}

export function parseTimestampMs(val: any): number {
  // R20-syncfix: numeric strings ('1735689600000' from JSON/CSV/backup
  // round-trips) Date.parse to NaN and read as epoch 0 — the record
  // then lost every merge. Seconds-epoch values (10 digits, e.g. Unix
  // timestamps from other tools) read as 1970 ms. Infinity passed the
  // old !isNaN check and won every comparison forever. Firestore
  // Timestamp shapes ({seconds,nanoseconds} / {_seconds,_nanoseconds})
  // arrive via homework/cloud copies.
  const normalize = (n: number): number => {
    if (!Number.isFinite(n) || n <= 0) return 0;
    // Only the plausible modern seconds range (2001-2103 as seconds;
    // as ms that is Jan/Feb 1970) is converted — small values stay
    // ms so drift tolerances and synthetic stamps keep their scale.
    return n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
  };
  if (typeof val === 'number') return normalize(val);
  if (typeof val === 'string' && val.trim()) {
    const trimmed = val.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) return normalize(Number(trimmed));
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) return parsed > 0 ? parsed : 0;
    return 0;
  }
  if (val && typeof val === 'object') {
    if (val instanceof Date) return normalize(val.getTime());
    const seconds = typeof val.seconds === 'number' ? val.seconds
      : typeof val._seconds === 'number' ? val._seconds : null;
    if (seconds !== null && Number.isFinite(seconds) && seconds > 0) {
      const nanos = typeof val.nanoseconds === 'number' ? val.nanoseconds
        : typeof val._nanoseconds === 'number' ? val._nanoseconds : 0;
      return Math.round(seconds * 1000 + (Number.isFinite(nanos) ? nanos / 1e6 : 0));
    }
    if (typeof val.toMillis === 'function') {
      try { return normalize(val.toMillis()); } catch { return 0; }
    }
  }
  return 0;
}

/**
 * Type-safe merge for DeletedItem<T>[] wrapper objects (e.g. RecentlyDeletedData).
 * Identifies records by entry.item.id, preserves original item and deletedAt, deduplicates,
 * and uses deterministic conflict resolution based on deletion timestamps and item metadata.
 */
export function mergeDeletedItems<T extends { id: string }>(
  localItems: DeletedItem<T>[] | undefined | null,
  incomingItems: DeletedItem<T>[] | undefined | null
): DeletedItem<T>[] {
  const localArr = Array.isArray(localItems) ? localItems : [];
  const incomingArr = Array.isArray(incomingItems) ? incomingItems : [];

  if (localArr.length === 0 && incomingArr.length === 0) return [];

  const map = new Map<string, DeletedItem<T>>();

  for (const entry of localArr) {
    if (!entry || !entry.item || typeof entry.item.id !== 'string' || !entry.item.id.trim()) {
      continue;
    }
    map.set(entry.item.id.trim(), entry);
  }

  for (const incomingEntry of incomingArr) {
    if (!incomingEntry || !incomingEntry.item || typeof incomingEntry.item.id !== 'string' || !incomingEntry.item.id.trim()) {
      continue;
    }

    const id = incomingEntry.item.id.trim();
    const existingEntry = map.get(id);

    if (!existingEntry) {
      map.set(id, incomingEntry);
    } else {
      const existingTime = parseTimestampMs(existingEntry.deletedAt || (existingEntry.item as any)?.updatedAt);
      const incomingTime = parseTimestampMs(incomingEntry.deletedAt || (incomingEntry.item as any)?.updatedAt);

      // R20-syncfix: the rebuilt wrapper used to keep only
      // {deletedAt,item} — unlinkedStudentIds (the students a group
      // delete unlinked, re-linked on restore) was dropped whenever
      // both devices held the trash entry, so restoring the group
      // after a sync left its students unlinked. Union both sides'
      // lists (either delete may have unlinked a different subset)
      // and carry any other wrapper fields from the newer entry.
      const unlinked = Array.from(new Set([
        ...(Array.isArray(existingEntry.unlinkedStudentIds) ? existingEntry.unlinkedStudentIds : []),
        ...(Array.isArray(incomingEntry.unlinkedStudentIds) ? incomingEntry.unlinkedStudentIds : [])
      ].filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim())));
      const unlinkedField = unlinked.length > 0 ? { unlinkedStudentIds: unlinked } : {};
      if (incomingTime > existingTime) {
        map.set(id, {
          ...existingEntry,
          ...incomingEntry,
          ...unlinkedField,
          deletedAt: incomingEntry.deletedAt || existingEntry.deletedAt || new Date().toISOString(),
          item: {
            ...existingEntry.item,
            ...incomingEntry.item
          }
        });
      } else if (existingTime > incomingTime) {
        map.set(id, {
          ...incomingEntry,
          ...existingEntry,
          ...unlinkedField,
          deletedAt: existingEntry.deletedAt || incomingEntry.deletedAt || new Date().toISOString(),
          item: {
            ...incomingEntry.item,
            ...existingEntry.item
          }
        });
      } else {
        map.set(id, {
          ...existingEntry,
          ...incomingEntry,
          ...unlinkedField,
          deletedAt: incomingEntry.deletedAt || existingEntry.deletedAt || new Date().toISOString(),
          item: {
            ...existingEntry.item,
            ...incomingEntry.item
          }
        });
      }
    }
  }

  return Array.from(map.values());
}

/**
 * Merge and deduplicate PurgedRecordTombstone records by item ID.
 * Preserves valid tombstones even when timestamps are missing or clock-skewed.
 */
export function mergePurgedTombstones(
  localPurged: PurgedRecordTombstone[] | undefined | null,
  incomingPurged: PurgedRecordTombstone[] | undefined | null
): PurgedRecordTombstone[] {
  const localArr = Array.isArray(localPurged) ? localPurged : [];
  const incomingArr = Array.isArray(incomingPurged) ? incomingPurged : [];
  if (localArr.length === 0 && incomingArr.length === 0) return [];

  const validTombstoneTypes = new Set<PurgedRecordTombstone['type']>([
    'student',
    'group',
    'lesson',
    'schoolNotes',
    'notifications',
    'homeworkAssignments',
    'homeworkAssignment',
    'homeworkSubmissions',
    'certificates',
    'certificate',
    'hodStudents',
    'hodComplaints',
    'hodActionPlans',
    'hodVisits',
    'customAiBackgrounds',
    'lernstudioSet',
    'lernstudioSets',
    'payment'
  ]);
  const map = new Map<string, PurgedRecordTombstone>();
  for (const t of [...localArr, ...incomingArr]) {
    if (!t || !t.id || typeof t.id !== 'string' || !t.id.trim()) continue;
    const id = t.id.trim();
    // L6: an unknown tombstone type must NEVER be silently re-typed as
    // 'student' — a mis-typed group tombstone re-typed as 'student' would
    // cascade against the wrong entity kind (and the group itself would
    // never cascade its students/lessons). Keep the raw type: the record
    // itself is still purged by id (purgedMap matches on id regardless of
    // type); only the cascade stays silent for unknown types, which is the
    // fail-closed direction. The warning surfaces the mis-typing.
    const validType = t.type as PurgedRecordTombstone['type'];
    if (!validTombstoneTypes.has(t.type as PurgedRecordTombstone['type'])) {
      console.warn(`[sync] Ignoring unknown purge-tombstone type "${String(t.type)}" for record ${id} (kept as-is, no cascade).`);
    }
    const rawTime = Math.max(parseTimestampMs(t.updatedAt), parseTimestampMs(t.purgedAt), 1);
    const normalized: PurgedRecordTombstone = {
      id,
      type: validType,
      purgedAt: typeof t.purgedAt === 'string' && t.purgedAt.trim() ? t.purgedAt : new Date(rawTime).toISOString(),
      updatedAt: rawTime,
      originRevision: typeof t.originRevision === 'number' ? t.originRevision : 1
    };

    // R13-54: key by type+id — an id collision across entity kinds
    // (student X vs group X) used to merge two tombstones into one and
    // silently drop the other kind's purge.
    const mapKey = `${String(validType)}:${id}`;
    const existing = map.get(mapKey);
    if (!existing) {
      map.set(mapKey, normalized);
    } else {
      const existingTime = Math.max(parseTimestampMs(existing.updatedAt), parseTimestampMs(existing.purgedAt), 1);
      const maxTime = Math.max(existingTime, rawTime);
      const maxRev = Math.max(existing.originRevision || 1, normalized.originRevision || 1);
      map.set(mapKey, {
        id,
        // L6: when two tombstones for one id disagree on type, prefer a
        // known type over an unknown one (the unknown one is kept only
        // when neither side has a known type).
        type: validTombstoneTypes.has(normalized.type as PurgedRecordTombstone['type'])
          ? normalized.type
          : (validTombstoneTypes.has(existing.type as PurgedRecordTombstone['type']) ? existing.type : normalized.type),
        purgedAt: rawTime >= existingTime ? normalized.purgedAt : existing.purgedAt,
        updatedAt: maxTime,
        originRevision: maxRev
      });
    }
  }
  return Array.from(map.values());
}

/**
 * Dedicated, type-safe merge for RecentlyDeletedData containing wrapper objects and purged tombstones.
 * Permanent purge tombstones are terminal for their IDs regardless of device clock differences.
 */
export function mergeRecentlyDeleted(
  localRec: RecentlyDeletedData | undefined | null,
  incomingRec: RecentlyDeletedData | undefined | null
): RecentlyDeletedData {
  const local = localRec || { students: [], groups: [], lessons: [], sets: [], purgedRecords: [] };
  const incoming = incomingRec || { students: [], groups: [], lessons: [], sets: [], purgedRecords: [] };

  const mergedPurged = mergePurgedTombstones(local.purgedRecords, incoming.purgedRecords);
  const mergedStudents = mergeDeletedItems(local.students, incoming.students);
  const mergedGroups = mergeDeletedItems(local.groups, incoming.groups);
  const mergedLessons = mergeDeletedItems(local.lessons, incoming.lessons);
  // M42 (2026-12-06): trashed learning sets merge like the other trash types.
  const mergedSets = mergeDeletedItems(local.sets, incoming.sets);
  // H12 (2026-12-06): payment records wiped by a group cascade ride in
  // the trash too — merge them like lessons (older trash objects without
  // the bucket merge as empty).
  const mergedPayments = mergeDeletedItems(local.payments || [], incoming.payments || []);

  // R13-54: purged ids are tracked per entity kind — a student
  // tombstone must not drop a trashed group/lesson/set that happens to
  // share its id. Unknown tombstone types keep the L6 fail-closed
  // behaviour (purge by id in every bucket).
  const purgedIdsByKind: Record<string, Set<string>> = {
    student: new Set(), group: new Set(), lesson: new Set(),
    set: new Set(), payment: new Set(), unknown: new Set()
  };
  const purgedGroupIds = purgedIdsByKind.group;
  const purgedStudentIds = purgedIdsByKind.student;
  const kindForTombstoneType = (type: unknown): string => {
    switch (String(type || '')) {
      case 'student': return 'student';
      case 'group': return 'group';
      case 'lesson': return 'lesson';
      case 'lernstudioSet': case 'lernstudioSets': return 'set';
      case 'payment': return 'payment';
      default: return 'unknown';
    }
  };

  for (const p of mergedPurged) {
    if (p && p.id && typeof p.id === 'string') {
      const pid = p.id.trim();
      if (pid) purgedIdsByKind[kindForTombstoneType(p.type)].add(pid);
    }
  }

  // Cascade: any soft-deleted student belonging to a purged group is also considered purged
  for (const entry of mergedStudents) {
    if (entry && entry.item && entry.item.id) {
      const grpId = (entry.item.groupId || entry.item.archivedGroupId || '').trim();
      if (grpId && purgedGroupIds.has(grpId)) {
        purgedStudentIds.add(entry.item.id.trim());
      }
    }
  }

  // Cascade: any soft-deleted lesson belonging to a purged group or purged student is also considered purged
  for (const entry of mergedLessons) {
    if (entry && entry.item && entry.item.id) {
      const grpId = (entry.item.groupId || '').trim();
      const stId = (entry.item.studentId || '').trim();
      if ((grpId && purgedGroupIds.has(grpId)) || (stId && purgedStudentIds.has(stId))) {
        purgedIdsByKind.lesson.add(entry.item.id.trim());
      }
    }
  }

  // H12 (2026-12-06): cascade for trashed payments — a trashed payment
  // belonging to a purged group, a purged student, or a purged payment
  // tombstone is also purged. (A 'payment' tombstone itself drops the
  // trashed payment whose id matches; the group/student cascades cover
  // the cascade-delete case where the group is purged.)
  for (const entry of mergedPayments) {
    if (entry && entry.item && entry.item.id) {
      const grpId = (entry.item.groupId || '').trim();
      const stId = (entry.item.studentId || '').trim();
      if ((grpId && purgedGroupIds.has(grpId)) || (stId && purgedStudentIds.has(stId))) {
        purgedIdsByKind.payment.add(entry.item.id.trim());
      }
    }
  }

  const filterSoftDeleted = <T extends { id: string }>(items: DeletedItem<T>[], kind: string): DeletedItem<T>[] => {
    return items.filter(entry => {
      if (!entry || !entry.item || !entry.item.id) return false;
      const id = entry.item.id.trim();
      // Terminal tombstone precedence: once an ID is purged for this
      // kind (or by an unknown-type tombstone), it never re-enters
      // soft-deleted trash regardless of timestamps.
      return !purgedIdsByKind[kind].has(id) && !purgedIdsByKind.unknown.has(id);
    });
  };

  // R20-syncfix: a trash bucket this build does not know (added by a
  // newer app version on the peer) was silently dropped by the merge
  // and the watermark ack then told the sender it was delivered.
  // Preserve unknown buckets by merging them like the known ones, so
  // the data survives until this device updates.
  const knownBuckets = new Set(['students', 'groups', 'lessons', 'sets', 'payments', 'purgedRecords']);
  const extraBuckets: Record<string, DeletedItem<any>[]> = {};
  for (const source of [local, incoming]) {
    for (const [bucket, entries] of Object.entries(source as unknown as Record<string, unknown>)) {
      if (knownBuckets.has(bucket) || !Array.isArray(entries)) continue;
      extraBuckets[bucket] = mergeDeletedItems(
        extraBuckets[bucket] || [],
        entries as DeletedItem<any>[]
      );
    }
  }

  return {
    ...extraBuckets,
    students: filterSoftDeleted(mergedStudents, 'student'),
    groups: filterSoftDeleted(mergedGroups, 'group'),
    lessons: filterSoftDeleted(mergedLessons, 'lesson'),
    sets: filterSoftDeleted(mergedSets, 'set'),
    payments: filterSoftDeleted(mergedPayments, 'payment'),
    purgedRecords: mergedPurged
  } as RecentlyDeletedData;
}

/**
 * Deduplicated union-based merge for dismissedDashboardLessons string IDs.
 */
export function mergeDismissedDashboardLessons(
  localDismissed: string[] | undefined | null,
  incomingDismissed: string[] | undefined | null,
  isDelta: boolean = true
): string[] {
  const localArr = Array.isArray(localDismissed)
    ? localDismissed.filter(id => typeof id === 'string' && id.trim())
    : [];

  if (!Array.isArray(incomingDismissed)) {
    return localArr;
  }

  const incomingArr = incomingDismissed.filter(id => typeof id === 'string' && id.trim());

  if (isDelta) {
    return Array.from(new Set([...localArr, ...incomingArr]));
  } else {
    return Array.from(new Set([...localArr, ...incomingArr]));
  }
}

export interface MergeEntitiesOptions<T extends SyncableRecord = any> {
  entityTypeName?: string;
  purgedRecords?: PurgedRecordTombstone[];
  recentlyDeleted?: RecentlyDeletedData;
  deferUnknownActiveIds?: boolean;
  knownLocalIds?: Set<string>;
  baseArray?: T[];
  // DeviceId of the peer whose pairing token was verified for this exchange
  // (passed from localServer.authenticateInboundPeer via handleInboundExchange).
  // The self-asserted lastModifiedBy/origin fields inside the payload are
  // never trusted on their own: a record that claims to originate from a
  // device other than the authenticated sender (or another known paired
  // device, for relayed records) is rejected.
  authenticatedPeerDeviceId?: string;
  // DeviceIds this device trusts (its paired peers + its own local deviceId).
  knownPeerDeviceIds?: string[];
}

const METADATA_KEYS = new Set<string>([
  'id',
  'updatedAt',
  'createdAt',
  'version',
  'originRevision',
  'originDeviceId',
  'updatedByDeviceId',
  'syncedAt',
  'deleted',
  '_fieldUpdatedAt',
  '_baseSnapshot'
]);

function isPlainObject(val: unknown): val is Record<string, any> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function isDeepValueEqual(a: any, b: any): boolean {
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) return a === b;
  if (typeof a !== typeof b) return false;
  if (typeof a !== 'object') return a === b;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/**
 * Stamps per-field modification timestamps by comparing `prevItem` and `nextItem`.
 * Allows field-level conflict resolution when two devices concurrently modify different fields of the same record.
 */
export function stampFieldTimestamps<T extends Record<string, any>>(
  prevItem: T | undefined | null,
  nextItem: T,
  timestampMs?: number
): T {
  if (!nextItem || typeof nextItem !== 'object') return nextItem;
  const nowMs =
    parseTimestampMs((nextItem as any).updatedAt) ||
    (typeof timestampMs === 'number' && timestampMs > 0 ? timestampMs : Date.now());
  const prevFields: Record<string, number> = isPlainObject((prevItem as any)?._fieldUpdatedAt)
    ? { ...(prevItem as any)._fieldUpdatedAt }
    : {};
  const nextFields: Record<string, number> = isPlainObject((nextItem as any)._fieldUpdatedAt)
    ? { ...prevFields, ...(nextItem as any)._fieldUpdatedAt }
    : { ...prevFields };

  if (prevItem && typeof prevItem === 'object') {
    const allKeys = new Set<string>([...Object.keys(prevItem), ...Object.keys(nextItem)]);
    for (const key of allKeys) {
      if (METADATA_KEYS.has(key)) continue;
      if (!isDeepValueEqual((prevItem as any)[key], (nextItem as any)[key])) {
        nextFields[key] = nowMs;
      }
    }
  } else {
    for (const key of Object.keys(nextItem)) {
      if (METADATA_KEYS.has(key)) continue;
      if ((nextItem as any)[key] !== undefined && nextFields[key] === undefined) {
        nextFields[key] = nowMs;
      }
    }
  }

  return {
    ...nextItem,
    _fieldUpdatedAt: nextFields
  };
}

function isIdKeyedArray(val: unknown): val is Array<Record<string, any> & { id: string }> {
  return (
    Array.isArray(val) &&
    val.every((it) => isPlainObject(it) && typeof it.id === 'string' && it.id.length > 0)
  );
}

/**
 * N9-S4: per-item merge for two versions of the same id-keyed array item
 * (e.g. one word of a Lernstudio set). The winner's values stand, except a
 * field the winner left empty is rescued from the loser, and — when a base
 * is available — a field only the loser changed is taken from the loser.
 */
function mergeIdKeyedArrayItem(
  primary: Record<string, any>,
  secondary: Record<string, any>,
  base: Record<string, any> | undefined
): Record<string, any> {
  if (isDeepValueEqual(primary, secondary)) return primary;
  const merged: Record<string, any> = { ...secondary, ...primary };
  const keys = new Set<string>([...Object.keys(primary), ...Object.keys(secondary)]);
  for (const key of keys) {
    if (METADATA_KEYS.has(key)) continue;
    if (base && isPlainObject(base)) {
      const baseVal = base[key];
      const primaryChanged = !isDeepValueEqual(primary[key], baseVal);
      const secondaryChanged = !isDeepValueEqual(secondary[key], baseVal);
      if (secondaryChanged && !primaryChanged) merged[key] = secondary[key];
    } else {
      const pVal = primary[key];
      const sVal = secondary[key];
      if (
        (pVal === undefined || pVal === null || pVal === '') &&
        sVal !== undefined &&
        sVal !== null &&
        sVal !== ''
      ) {
        merged[key] = sVal;
      }
    }
  }
  return merged;
}

/**
 * N9-S4: union merge for id-keyed arrays (a Lernstudio set's `items`, its
 * `customExercises`, ...). The winner's order stands; an item present on
 * only one side is kept (appended), so adding a word on the phone while
 * fixing a word on the tablet no longer discards one device's whole word
 * list — the old whole-array last-write-wins. When a base is available, an
 * item the winner deleted (in base, absent from the winner, unchanged on
 * the loser) stays deleted instead of resurrecting. Without a base the
 * union keeps the loser's items: a silent drop is worse than a possible
 * resurrected delete, mirroring the settings array-union precedent (S7-47).
 * Exported for tests.
 */
export function mergeIdKeyedArrays<T extends { id: string }>(
  localArr: T[],
  incomingArr: T[],
  winner: 'local' | 'remote',
  baseArr?: T[],
  // R13-16: this side's array-field stamp is strictly newer, so its
  // MEMBERSHIP is authoritative — an item only the other side still
  // has was deleted by this side (production never writes
  // _baseSnapshot, so the base branch alone never fired and every
  // deletion, including emptying the list, resurrected). Membership
  // only: shared items still merge with the record winner primary, so
  // the other side's edit to a shared item is not lost (N9-S4).
  membershipSide?: 'local' | 'remote'
): { merged: T[]; changed: boolean } {
  const primary = (winner === 'remote' ? incomingArr : localArr) as Record<string, any>[];
  const secondary = (winner === 'remote' ? localArr : incomingArr) as Record<string, any>[];
  const membership = membershipSide
    ? ((membershipSide === 'remote' ? incomingArr : localArr) as Record<string, any>[])
    : null;
  const primaryById = new Map<string, Record<string, any>>();
  for (const it of primary) {
    if (it && typeof it.id === 'string') primaryById.set(it.id, it);
  }
  const baseById = new Map<string, Record<string, any>>();
  for (const it of Array.isArray(baseArr) ? baseArr : []) {
    if (it && typeof it.id === 'string') baseById.set(it.id, it as Record<string, any>);
  }
  const secondaryById = new Map<string, Record<string, any>>();
  for (const it of secondary) {
    if (it && typeof it.id === 'string') secondaryById.set(it.id, it);
  }

  const result: Record<string, any>[] = [];
  const seen = new Set<string>();
  if (membership) {
    for (const member of membership) {
      if (!member || typeof member.id !== 'string') {
        result.push(member);
        continue;
      }
      if (seen.has(member.id)) continue;
      seen.add(member.id);
      const prim = primaryById.get(member.id);
      const sec = secondaryById.get(member.id);
      result.push(
        prim && sec ? mergeIdKeyedArrayItem(prim, sec, baseById.get(member.id)) : member
      );
    }
    return { merged: result as T[], changed: !isDeepValueEqual(result, primary) };
  }
  for (const item of primary) {
    if (!item || typeof item.id !== 'string') {
      result.push(item);
      continue;
    }
    seen.add(item.id);
    const other = secondaryById.get(item.id);
    result.push(
      other ? mergeIdKeyedArrayItem(item, other, baseById.get(item.id)) : item
    );
  }
  for (const item of secondary) {
    if (!item || typeof item.id !== 'string' || seen.has(item.id)) continue;
    const base = baseById.get(item.id);
    // Winner deleted it (in base, absent from winner, unchanged on loser).
    if (base && !primary.some((p) => p && p.id === item.id) && isDeepValueEqual(item, base)) {
      continue;
    }
    result.push(item);
  }
  return { merged: result as T[], changed: !isDeepValueEqual(result, primary) };
}

export function mergeConcurrentEntityFields<T extends SyncableRecord>(
  localItem: T,
  incomingItem: T,
  winner: 'local' | 'remote',
  baseItem?: T
): { merged: T; usedFieldMerge: boolean } {
  const primary = (winner === 'remote' ? incomingItem : localItem) as Record<string, any>;
  const secondary = (winner === 'remote' ? localItem : incomingItem) as Record<string, any>;
  const effectiveBase: Record<string, any> | undefined =
    (baseItem as any) ||
    (isPlainObject((localItem as any)._baseSnapshot) ? (localItem as any)._baseSnapshot : undefined) ||
    (isPlainObject((incomingItem as any)._baseSnapshot) ? (incomingItem as any)._baseSnapshot : undefined);

  const localFieldTimes: Record<string, number> = isPlainObject((localItem as any)._fieldUpdatedAt)
    ? (localItem as any)._fieldUpdatedAt
    : {};
  const incomingFieldTimes: Record<string, number> = isPlainObject((incomingItem as any)._fieldUpdatedAt)
    ? (incomingItem as any)._fieldUpdatedAt
    : {};
  const hasFieldTimestamps =
    Object.keys(localFieldTimes).length > 0 || Object.keys(incomingFieldTimes).length > 0;

  const result: Record<string, any> = {
    ...secondary,
    ...primary
  };
  let usedFieldMerge = false;

  const domainKeys = new Set<string>([
    ...Object.keys(localItem as any),
    ...Object.keys(incomingItem as any)
  ]);

  for (const key of domainKeys) {
    if (METADATA_KEYS.has(key)) continue;
    const localVal = (localItem as any)[key];
    const incomingVal = (incomingItem as any)[key];

    if (isDeepValueEqual(localVal, incomingVal)) {
      result[key] = primary[key] !== undefined ? primary[key] : secondary[key];
      continue;
    }

    // N9-S4: id-keyed arrays merge by item id BEFORE the per-field
    // timestamp shortcut — `items` is stamped as a single key, so the
    // shortcut would otherwise let the newer whole array win and silently
    // drop the other device's words.
    if (isIdKeyedArray(localVal) && isIdKeyedArray(incomingVal)) {
      const baseArr =
        effectiveBase && Array.isArray(effectiveBase[key])
          ? (effectiveBase[key] as { id: string }[])
          : undefined;
      // R13-16: stampFieldTimestamps stamps this key on every array
      // change (add/delete/empty), so the side with the strictly newer
      // stamp for THIS key owns membership — even when it lost the
      // whole-record merge on another field. Equal/missing stamps keep
      // the legacy union (a concurrent add must not be dropped).
      const localArrTs = typeof localFieldTimes[key] === 'number' ? localFieldTimes[key] : 0;
      const incomingArrTs = typeof incomingFieldTimes[key] === 'number' ? incomingFieldTimes[key] : 0;
      let arrMerge: { merged: { id: string }[]; changed: boolean };
      // R18-11: documents are the exception to the one-sided-stamp
      // union below — deleting the LAST document stamps `documents`
      // on the deleting side, while the stale copy may carry no
      // stamp at all (legacy). A concurrent ADD would stamp too, so
      // a one-sided stamp proves membership for documents.
      if (key === 'documents' && localArrTs !== incomingArrTs && (localArrTs > 0 || incomingArrTs > 0)) {
        const arrWinner = localArrTs > incomingArrTs ? 'local' : 'remote';
        arrMerge = mergeIdKeyedArrays(localVal, incomingVal, winner, baseArr, arrWinner);
        arrMerge = { ...arrMerge, changed: !isDeepValueEqual(arrMerge.merged, winner === 'remote' ? incomingVal : localVal) };
      } else if (localArrTs > 0 && incomingArrTs > 0 && localArrTs !== incomingArrTs) {
        const arrWinner = localArrTs > incomingArrTs ? 'local' : 'remote';
        arrMerge = mergeIdKeyedArrays(localVal, incomingVal, winner, baseArr, arrWinner);
        // Hybrid only when the result actually differs from the record
        // winner's array — identical membership needs no re-stamp.
        arrMerge = { ...arrMerge, changed: !isDeepValueEqual(arrMerge.merged, winner === 'remote' ? incomingVal : localVal) };
      } else {
        // One-sided/missing stamps (legacy records) cannot prove a
        // deletion vs a concurrent add — union, never drop.
        arrMerge = mergeIdKeyedArrays(localVal, incomingVal, winner, baseArr);
      }
      result[key] = arrMerge.merged;
      if (arrMerge.changed) usedFieldMerge = true;
      continue;
    }

    // 1. Explicit per-field timestamp comparison
    const localFieldTs = typeof localFieldTimes[key] === 'number' ? localFieldTimes[key] : 0;
    const incomingFieldTs = typeof incomingFieldTimes[key] === 'number' ? incomingFieldTimes[key] : 0;
    if (localFieldTs > 0 || incomingFieldTs > 0) {
      if (localFieldTs > incomingFieldTs) {
        result[key] = localVal;
        if (winner === 'remote') usedFieldMerge = true;
        continue;
      } else if (incomingFieldTs > localFieldTs) {
        result[key] = incomingVal;
        if (winner === 'local') usedFieldMerge = true;
        continue;
      }
    }

    // 2. Three-way base comparison when baseItem or _baseSnapshot is available
    if (effectiveBase && key in effectiveBase) {
      const baseVal = effectiveBase[key];
      const localChanged = !isDeepValueEqual(localVal, baseVal);
      const incomingChanged = !isDeepValueEqual(incomingVal, baseVal);
      if (localChanged && !incomingChanged) {
        result[key] = localVal;
        if (winner === 'remote') usedFieldMerge = true;
        continue;
      } else if (incomingChanged && !localChanged) {
        result[key] = incomingVal;
        if (winner === 'local') usedFieldMerge = true;
        continue;
      } else if (localChanged && incomingChanged && isPlainObject(localVal) && isPlainObject(incomingVal)) {
        const baseObj = isPlainObject(baseVal) ? baseVal : {};
        const mergedNested: Record<string, any> = { ...secondary[key], ...primary[key] };
        const subKeys = new Set<string>([...Object.keys(localVal), ...Object.keys(incomingVal)]);
        for (const sk of subKeys) {
          const lSubChanged = !isDeepValueEqual(localVal[sk], baseObj[sk]);
          const rSubChanged = !isDeepValueEqual(incomingVal[sk], baseObj[sk]);
          if (lSubChanged && !rSubChanged) {
            mergedNested[sk] = localVal[sk];
            if (winner === 'remote') usedFieldMerge = true;
          } else if (rSubChanged && !lSubChanged) {
            mergedNested[sk] = incomingVal[sk];
            if (winner === 'local') usedFieldMerge = true;
          }
        }
        result[key] = mergedNested;
        continue;
      }
    }

    // 3. Nested plain object merge (e.g. lesson.report) & non-empty field preservation
    if (isPlainObject(localVal) && isPlainObject(incomingVal)) {
      const mergedNested: Record<string, any> = {
        ...(winner === 'remote' ? localVal : incomingVal),
        ...(winner === 'remote' ? incomingVal : localVal)
      };
      const subKeys = new Set<string>([...Object.keys(localVal), ...Object.keys(incomingVal)]);
      for (const sk of subKeys) {
        const pSub = (winner === 'remote' ? incomingVal : localVal)[sk];
        const sSub = (winner === 'remote' ? localVal : incomingVal)[sk];
        if ((pSub === undefined || pSub === null || pSub === '') && sSub !== undefined && sSub !== null && sSub !== '') {
          mergedNested[sk] = sSub;
          usedFieldMerge = true;
        }
      }
      result[key] = mergedNested;
      continue;
    }

    const pVal = primary[key];
    const sVal = secondary[key];
    if ((pVal === undefined || pVal === null || pVal === '') && sVal !== undefined && sVal !== null && sVal !== '') {
      result[key] = sVal;
      usedFieldMerge = true;
    }
  }

  // Ensure active status progression beats stale/auto-generated 'scheduled' when there is no newer explicit status timestamp or 3-way reversion
  const localStatus = (localItem as any).status;
  const incomingStatus = (incomingItem as any).status;
  const localStatusFieldTs = typeof localFieldTimes.status === 'number' ? localFieldTimes.status : 0;
  const incomingStatusFieldTs = typeof incomingFieldTimes.status === 'number' ? incomingFieldTimes.status : 0;
  const isActiveStatus = (s: any) =>
    s === 'completed' || s === 'cancelled' || s === 'in_progress' || s === 'pending_action';
  const localExplicitScheduledRevert =
    (localStatus === 'scheduled' || !localStatus) &&
    isActiveStatus(incomingStatus) &&
    !(localItem as any).isAutoGenerated &&
    localStatusFieldTs > 0 &&
    incomingStatusFieldTs > 0 &&
    localStatusFieldTs > incomingStatusFieldTs;
  const incomingExplicitScheduledRevert =
    (incomingStatus === 'scheduled' || !incomingStatus) &&
    isActiveStatus(localStatus) &&
    !(incomingItem as any).isAutoGenerated &&
    incomingStatusFieldTs > 0 &&
    localStatusFieldTs > 0 &&
    incomingStatusFieldTs > localStatusFieldTs;

  const localStatusChangedFromBase =
    effectiveBase && 'status' in effectiveBase ? !isDeepValueEqual(localStatus, effectiveBase.status) : false;
  const incomingStatusChangedFromBase =
    effectiveBase && 'status' in effectiveBase ? !isDeepValueEqual(incomingStatus, effectiveBase.status) : false;
  const hasThreeWayStatusWinner = localStatusChangedFromBase !== incomingStatusChangedFromBase;

  if (!hasThreeWayStatusWinner) {
    if (isActiveStatus(incomingStatus) && (localStatus === 'scheduled' || !localStatus) && !localExplicitScheduledRevert) {
      if (result.status !== incomingStatus) {
        result.status = incomingStatus;
        usedFieldMerge = true;
      }
      if ((incomingItem as any).report && (!result.report || Object.keys(result.report).length === 0)) {
        result.report = (incomingItem as any).report;
        usedFieldMerge = true;
      }
    } else if (isActiveStatus(localStatus) && (incomingStatus === 'scheduled' || !incomingStatus) && !incomingExplicitScheduledRevert) {
      if (result.status !== localStatus) {
        result.status = localStatus;
        usedFieldMerge = true;
      }
      if ((localItem as any).report && (!result.report || Object.keys(result.report).length === 0)) {
        result.report = (localItem as any).report;
        usedFieldMerge = true;
      }
    }
  }

  if (result.certificateName === undefined || result.certificateName === '') {
    result.certificateName = (localItem as any).certificateName || (incomingItem as any).certificateName || '';
  }
  // R18-11: rescue documents only when the merged record has no
  // documents ARRAY at all (legacy record missing the field). An
  // empty array is a deliberate state — deleting the last document
  // — and the old fallback resurrected it from the stale peer on
  // every sync. (The id-keyed array merge above already unions a
  // non-empty side into an unstamped empty side.)
  if (!Array.isArray(result.documents)) {
    const fallbackDocs =
      Array.isArray((localItem as any).documents) && (localItem as any).documents.length > 0
        ? (localItem as any).documents
        : Array.isArray((incomingItem as any).documents)
        ? (incomingItem as any).documents
        : [];
    if (fallbackDocs.length > 0) {
      result.documents = fallbackDocs;
    }
  }
  // F12 (fourth pass): an archived record must never be resurrected by
  // a concurrent peer edit. The per-field timestamps above already settle
  // the status when either side stamped _fieldUpdatedAt.status (archive
  // paths stamp it now); this backstop covers legacy unstamped records —
  // with no status timestamp on either side, the archive stands.
  // R13-24: symmetric — an INCOMING archive with no status stamps used
  // to lose to a newer local edit and silently un-archive, while a
  // local archive always stood. Either side's unstamped archive stands;
  // a deliberate un-archive proves itself with a newer status stamp
  // (handled by the per-field merge above).
  if (
    (localStatus === 'archived') !== (incomingStatus === 'archived') &&
    localStatusFieldTs === 0 && incomingStatusFieldTs === 0
  ) {
    if (result.status !== 'archived') usedFieldMerge = true;
    result.status = 'archived';
  }

  if (hasFieldTimestamps) {
    const mergedFieldTimes: Record<string, number> = { ...localFieldTimes };
    for (const [k, ts] of Object.entries(incomingFieldTimes)) {
      if (typeof ts === 'number' && ts > (mergedFieldTimes[k] || 0)) {
        mergedFieldTimes[k] = ts;
      }
    }
    result._fieldUpdatedAt = mergedFieldTimes;
  }

  if (usedFieldMerge) {
    // S8-36: a hybrid record (fields from both sides) is a NEW state
    // neither peer holds. Without a fresh stamp deltaBuilder excludes
    // it (watermark/time already passed) and the hybrid never
    // propagates. Stamp updatedAt/version/hlc as a mutation; keep the
    // origin/revision namespace untouched (never forge a revision).
    const stampMs = Math.max(
      Date.now(),
      parseTimestampMs((localItem as any).updatedAt),
      parseTimestampMs((incomingItem as any).updatedAt)
    );
    result.updatedAt = stampMs;
    result.version =
      Math.max(Number((localItem as any).version) || 0, Number((incomingItem as any).version) || 0) + 1;
    try {
      const localHlc = (localItem as any).hlc;
      const incomingHlc = (incomingItem as any).hlc;
      if (incomingHlc) globalHlc.update(incomingHlc);
      if (localHlc) globalHlc.update(localHlc);
      result.hlc = globalHlc.now();
    } catch {}
  }

  return { merged: result as T, usedFieldMerge };
}

function isEntityCascadePurged(
  item: any,
  entityTypeName: string,
  purgedGroupIds: Set<string>,
  purgedStudentIds: Set<string>,
  purgedLessonIds: Set<string>,
  purgedAssignmentIds?: Set<string>
): boolean {
  if (!item || typeof item !== 'object') return false;
  const normType = (entityTypeName || '').toLowerCase();
  const groupId = typeof item.groupId === 'string' ? item.groupId.trim() : '';
  const archivedGroupId = typeof item.archivedGroupId === 'string' ? item.archivedGroupId.trim() : '';
  const studentId = typeof item.studentId === 'string' ? item.studentId.trim() : '';
  const lessonId = typeof item.lessonId === 'string' ? item.lessonId.trim() : '';
  const assignmentId = typeof item.assignmentId === 'string' ? item.assignmentId.trim() : '';

  if (normType === 'student' || normType === 'students') {
    if ((groupId && purgedGroupIds.has(groupId)) || (archivedGroupId && purgedGroupIds.has(archivedGroupId))) {
      return true;
    }
  } else if (normType === 'lesson' || normType === 'lessons') {
    if ((groupId && purgedGroupIds.has(groupId)) || (studentId && purgedStudentIds.has(studentId))) {
      return true;
    }
  } else if (normType === 'schoolnotes' || normType === 'schoolnote') {
    if ((studentId && purgedStudentIds.has(studentId)) || (lessonId && purgedLessonIds.has(lessonId))) {
      return true;
    }
  } else if (
    normType === 'homeworkassignments' ||
    normType === 'homeworkassignment' ||
    normType === 'homeworksubmissions' ||
    normType === 'homeworksubmission'
  ) {
    if (
      (groupId && purgedGroupIds.has(groupId)) ||
      (studentId && purgedStudentIds.has(studentId)) ||
      (lessonId && purgedLessonIds.has(lessonId)) ||
      (assignmentId && purgedAssignmentIds?.has(assignmentId))
    ) {
      return true;
    }
  } else if (normType === 'notifications' || normType === 'notification') {
    if (lessonId && purgedLessonIds.has(lessonId)) {
      return true;
    }
  }
  return false;
}

function normalizeSlotTime(t?: string): string {
  if (!t || typeof t !== 'string') return '';
  const clean = t.trim();
  const ampmMatch = clean.match(/^(\d{1,2}):(\d{2})\s*(am|pm|ص|م)$/i);
  if (ampmMatch) {
    let h = parseInt(ampmMatch[1], 10);
    const m = ampmMatch[2].padStart(2, '0');
    const period = ampmMatch[3].toLowerCase();
    if ((period === 'pm' || period === 'م') && h < 12) h += 12;
    if ((period === 'am' || period === 'ص') && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${m}`;
  }
  const parts = clean.split(':');
  if (parts.length === 2 && /^\d{1,2}$/.test(parts[0].trim()) && /^\d{1,2}$/.test(parts[1].trim())) {
    return `${parts[0].trim().padStart(2, '0')}:${parts[1].trim().padStart(2, '0')}`;
  }
  return clean;
}

function scoreLessonAuthority(l: any): number {
  if (!l || typeof l !== 'object') return 0;
  let score = 0;
  const s = l.status;
  if (s === 'completed') score += 100;
  else if (s === 'cancelled') score += 80;
  else if (s === 'in_progress') score += 60;
  else if (s === 'pending_action') score += 40;
  else if (s === 'scheduled') score += 20;

  if (l.report && Object.keys(l.report).length > 0) score += 50;
  if ((l.amountPaid || 0) > 0) score += 30;
  if (l.paymentStatus === 'paid' || l.report?.paymentStatus === 'paid') score += 80;
  if (l.studentPayments && typeof l.studentPayments === 'object' && Object.keys(l.studentPayments).length > 0) {
    score += 40;
  }
  return score;
}

/** R13-54: does a purge tombstone of `type` apply to entities merged as
 * `entityTypeName`? Kinds are compared singularised/lowercased so
 * 'student' matches 'students', 'lernstudioSet' matches 'lernstudioSets'.
 * Unknown tombstone types match everything (L6 fail-closed: purge by id,
 * no cascade); an unspecified entity kind ('entity') also matches all. */
export function tombstoneMatchesEntityKind(type: unknown, entityTypeName: string): boolean {
  const norm = (v: string) => v.toLowerCase().replace(/s$/, '');
  const kind = norm(String(entityTypeName || ''));
  if (!kind || kind === 'entity' || kind === 'setting') return true;
  const t = norm(String(type || ''));
  const known = new Set([
    'student', 'group', 'lesson', 'schoolnote', 'notification',
    'homeworkassignment', 'homeworksubmission', 'certificate',
    'hodstudent', 'hodcomplaint', 'hodactionplan', 'hodvisit',
    'customaibackground', 'lernstudioset', 'payment'
  ]);
  if (!known.has(t)) return true;
  // Finance collections have no tombstone kind of their own; the
  // id-based payment sweep is their established mechanism (P1-12), so a
  // payment tombstone still sweeps them by id.
  if (t === 'payment' && kind.startsWith('finance')) return true;
  return t === kind;
}

export function mergeEntities<T extends SyncableRecord>(
  localArray: T[],
  incomingArray: T[],
  entityTypeNameOrOptions?: string | MergeEntitiesOptions<T>
): MergeResult<T> {
  const options: MergeEntitiesOptions<T> = typeof entityTypeNameOrOptions === 'string'
    ? { entityTypeName: entityTypeNameOrOptions }
    : (entityTypeNameOrOptions || {});

  const entityTypeName = options.entityTypeName || 'entity';
  const purgedList = mergePurgedTombstones(options.purgedRecords, options.recentlyDeleted?.purgedRecords);

  const baseMap = new Map<string, T>();
  if (Array.isArray(options.baseArray)) {
    for (const b of options.baseArray) {
      if (b && b.id) baseMap.set(b.id.trim(), b);
    }
  }

  const purgedMap = new Map<string, { purgedTime: number; tombstoneRev: number; type: string }>();
  const purgedGroupIds = new Set<string>();
  const purgedStudentIds = new Set<string>();
  const purgedLessonIds = new Set<string>();
  const purgedAssignmentIds = new Set<string>();

  for (const p of purgedList) {
    if (p && p.id && typeof p.id === 'string') {
      const pid = p.id.trim();
      if (!pid) continue;
      // R13-54: a tombstone only purges its own entity kind (aliases
      // singular/plural normalised). Unknown tombstone types and an
      // unspecified entity kind keep the legacy purge-by-id (L6).
      if (!tombstoneMatchesEntityKind(p.type, entityTypeName)) {
        if (p.type === 'group') purgedGroupIds.add(pid);
        if (p.type === 'student') purgedStudentIds.add(pid);
        if (p.type === 'lesson') purgedLessonIds.add(pid);
        if (p.type === 'homeworkAssignments' || p.type === 'homeworkAssignment') purgedAssignmentIds.add(pid);
        continue;
      }
      const pTime = Math.max(parseTimestampMs(p.purgedAt), parseTimestampMs(p.updatedAt), 1);
      const existing = purgedMap.get(pid);
      const maxTime = Math.max(existing?.purgedTime || 0, pTime);
      const maxRev = Math.max(existing?.tombstoneRev || 0, p.originRevision || 1);
      purgedMap.set(pid, { purgedTime: maxTime, tombstoneRev: maxRev, type: p.type });
      if (p.type === 'group') purgedGroupIds.add(pid);
      if (p.type === 'student') purgedStudentIds.add(pid);
      if (p.type === 'lesson') purgedLessonIds.add(pid);
      if (p.type === 'homeworkAssignments' || p.type === 'homeworkAssignment') purgedAssignmentIds.add(pid);
    }
  }

  const entityMap = new Map<string, T>();
  let deletedCount = 0;

  // Populate initial map with local entities, sweeping any local record that matches a purge tombstone or cascade parent!
  const safeLocalArray = Array.isArray(localArray) ? localArray : [];
  for (const localItem of safeLocalArray) {
    if (localItem && localItem.id) {
      const lid = localItem.id.trim();
      if (
        (purgedMap.has(lid) && !isExplicitlyRestoredAfterPurge(localItem, purgedMap.get(lid)!.purgedTime)) ||
        isEntityCascadePurged(localItem, entityTypeName, purgedGroupIds, purgedStudentIds, purgedLessonIds, purgedAssignmentIds)
      ) {
        deletedCount++;
        continue;
      }
      entityMap.set(lid, localItem);
    }
  }

  // If incoming is empty or not an array, return local state (with any newly purged local items removed)
  if (!Array.isArray(incomingArray) || incomingArray.length === 0) {
    return {
      merged: Array.from(entityMap.values()),
      createdCount: 0,
      updatedCount: 0,
      deletedCount,
      conflicts: [],
      diff: { created: 0, updated: 0, deleted: deletedCount, conflicts: 0 },
      deferredIds: []
    };
  }

  let createdCount = 0;
  let updatedCount = 0;
  const conflicts: SyncConflictRecord[] = [];
  const deferredIds: string[] = [];

  for (const incomingItem of incomingArray) {
    if (!incomingItem || !incomingItem.id) continue;
    const id = incomingItem.id.trim();
    // M5: advance the local Hybrid Logical Clock past any incoming stamp
    // BEFORE resolving this record — a later local edit must order after
    // the fastest stamp this device has seen, even when this device's
    // wall clock runs slow. (Seeing a stamp is causal knowledge, whether
    // or not the record itself is ultimately accepted.)
    if ((incomingItem as any).hlc) {
      try {
        globalHlc.update((incomingItem as any).hlc);
      } catch {
        // A malformed stamp must never break a merge.
      }
    }
    const localItem = entityMap.get(id);

    // 1. Authoritative Purge Tombstone & Cascade Suppression Check (Clock-Independent, Terminal)
    const purgedInfo = purgedMap.get(id);
    const isCascadePurged = isEntityCascadePurged(
      incomingItem,
      entityTypeName,
      purgedGroupIds,
      purgedStudentIds,
      purgedLessonIds,
      purgedAssignmentIds
    );
    if ((purgedInfo && !isExplicitlyRestoredAfterPurge(incomingItem, purgedInfo.purgedTime)) || isCascadePurged) {
      const incomingTime = parseTimestampMs(incomingItem.updatedAt);
      const localPurgeTime = purgedInfo?.purgedTime || Date.now();
      conflicts.push({
        entityType: entityTypeName,
        entityId: id,
        localUpdatedAt: localPurgeTime,
        remoteUpdatedAt: incomingTime,
        winner: 'local',
        resolutionStrategy: 'LWW',
        timestamp: Date.now()
      });
      continue;
    }

    // 2. Partial Snapshot / Missing Tombstone Metadata Guard:
    // If deletion metadata is incomplete/unknown, do not insert unknown remote active records until tombstone state is known
    if (!localItem) {
      const isKnownLocally = options.knownLocalIds ? options.knownLocalIds.has(id) : false;
      if (options.deferUnknownActiveIds && !incomingItem.deleted && !isKnownLocally) {
        deferredIds.push(id);
        continue;
      }

      // S7-50: unknown-record insert applies the same owner/origin checks
      // as the update path for Lernstudio sets. Previously a paired peer
      // could inject a brand-new set claiming another owner / an origin
      // device nobody paired with, bypassing owner-wins entirely.
      const insertIsLernstudioSet =
        (entityTypeName || '').toLowerCase() === 'lernstudiosets' ||
        (entityTypeName || '').toLowerCase() === 'lernstudioset';
      if (insertIsLernstudioSet) {
        if (incomingItem.deleted && (id.startsWith('curric_') || id.startsWith('set_def_'))) {
          continue;
        }
        const claimedOwnerUid = String((incomingItem as any)?.createdByUid || '').trim();
        const claimedModifierUid = String((incomingItem as any)?.lastModifiedBy || '').trim();
        if (claimedOwnerUid && claimedModifierUid && claimedModifierUid !== claimedOwnerUid) {
          continue;
        }
        if (options.authenticatedPeerDeviceId) {
          const claimedOriginDevice = String(
            (incomingItem as any)?.updatedByDeviceId || (incomingItem as any)?.originDeviceId || ''
          ).trim();
          if (claimedOriginDevice) {
            const trustedDevices = new Set<string>([
              options.authenticatedPeerDeviceId,
              ...(options.knownPeerDeviceIds || [])
            ]);
            if (!trustedDevices.has(claimedOriginDevice)) {
              continue;
            }
          }
        }
      }

      // Incoming record does not exist locally and is allowed -> insert it
      entityMap.set(id, incomingItem);
      if (incomingItem.deleted) {
        deletedCount++;
      } else {
        createdCount++;
      }
    } else {
      // Conflict resolution based on Last-Write-Wins (LWW) + Android Tie-Breaker + Field-Level Merge
      const incomingTime = parseTimestampMs(
        incomingItem.updatedAt ?? (incomingItem as any).completedAt ?? (incomingItem as any).createdAt
      );
      const localTime = parseTimestampMs(
        localItem.updatedAt ?? (localItem as any).completedAt ?? (localItem as any).createdAt
      );
      const incomingRev = incomingItem.originRevision || 0;
      const localRev = localItem.originRevision || 0;
      // F13 (fourth pass): originRevision / version are PER-DEVICE
      // counters (each device bumps its own on every local mutation), so
      // comparing them across devices is meaningless — the busier device
      // almost always carries the higher number. Revision comparisons
      // below are only meaningful when both records were authored by the
      // SAME device; cross-device conflicts are decided by HLC/time
      // (and the 10 s rule for deletes), never by revision height.
      const sameOrigin =
        Boolean(incomingItem.originDeviceId) &&
        incomingItem.originDeviceId === localItem.originDeviceId;

      // M5: when either side carries an HLC stamp, order by the Hybrid
      // Logical Clock (pt, c, nodeId), not wall-clock updatedAt — a device
      // whose clock runs ahead must not win every conflict, and a
      // slow-clock device's later edit (stamped after seeing the fast
      // stamp) orders after it. Legacy records without stamps keep the
      // exact wall-clock behaviour below.
      const eitherHasHlc = Boolean((incomingItem as any).hlc || (localItem as any).hlc);
      const hlcOrder = eitherHasHlc ? HybridLogicalClock.compare(incomingItem, localItem) : 0;
      const incomingNewer = eitherHasHlc ? hlcOrder > 0 : incomingTime > localTime;
      const timesTied = eitherHasHlc ? hlcOrder === 0 : incomingTime === localTime;

      // Check if this is a specialized TeacherSettingsRecord
      if (incomingItem.id === 'singleton_teacher_settings') {
        const mergedSettings = mergeTeacherSettings(
          localItem as unknown as TeacherSettingsRecord,
          incomingItem as unknown as TeacherSettingsRecord
        );
        entityMap.set(incomingItem.id, mergedSettings as unknown as T);
        updatedCount++;
        const incomingIsAndroid = isAndroidOriginRecord(incomingItem);
        const localIsAndroid = isAndroidOriginRecord(localItem);
        const remoteWins =
          incomingTime > localTime ||
          (incomingTime === localTime && (incomingIsAndroid || !localIsAndroid));
        conflicts.push({
          entityType: 'settings',
          entityId: incomingItem.id,
          localUpdatedAt: localTime,
          remoteUpdatedAt: incomingTime,
          winner: remoteWins ? 'remote' : 'local',
          resolutionStrategy: 'FIELD_MERGE',
          timestamp: Date.now()
        });
        continue;
      }

      // Conflict logic
      let shouldAcceptIncoming = false;
      let resolutionStrategy: 'LWW' | 'TIE_BREAKER' | 'FIELD_MERGE' = 'LWW';

      const incomingVer = (incomingItem as any).version || 0;
      const localVer = (localItem as any).version || 0;

      if (incomingNewer) {
        shouldAcceptIncoming = true;
      } else if (timesTied) {
        // Android is the authoritative tie-breaker when timestamps are equal
        const incomingIsAndroid = isAndroidOriginRecord(incomingItem);
        const localIsAndroid = isAndroidOriginRecord(localItem);

        if (incomingIsAndroid !== localIsAndroid) {
          shouldAcceptIncoming = incomingIsAndroid;
          resolutionStrategy = 'TIE_BREAKER';
        } else if (sameOrigin && incomingVer > localVer) {
          shouldAcceptIncoming = true;
          resolutionStrategy = 'TIE_BREAKER';
        } else if (sameOrigin && incomingRev > localRev) {
          shouldAcceptIncoming = true;
          resolutionStrategy = 'TIE_BREAKER';
        } else if (incomingRev === localRev || !sameOrigin) {
          // F13: when the origins differ, the revision numbers are
          // incomparable — fall through to the deterministic device-id
          // tie-break instead of letting the busier device win the tie.
          const incomingDeviceId = incomingItem.updatedByDeviceId || incomingItem.originDeviceId || '';
          const localDeviceId = localItem.updatedByDeviceId || localItem.originDeviceId || '';

          if (incomingDeviceId > localDeviceId) {
            shouldAcceptIncoming = true;
            resolutionStrategy = 'TIE_BREAKER';
          }
        }
      } else if (sameOrigin && incomingVer > localVer && (incomingTime >= localTime - 5000)) {
        // Higher logical version with minor clock drift — same-origin
        // only (F13): a cross-device version lead proves nothing about
        // which edit is newer.
        shouldAcceptIncoming = true;
        resolutionStrategy = 'TIE_BREAKER';
      } else if (
        (incomingItem.deleted && !localItem.deleted) ||
        (
          (
            (incomingItem as any).status === 'cancelled' ||
            (incomingItem as any).status === 'completed' ||
            (incomingItem as any).status === 'in_progress' ||
            (incomingItem as any).status === 'pending_action'
          ) &&
          ((localItem as any).status === 'scheduled' || !(localItem as any).status)
        )
      ) {
        // Intentional deletion or active progress status update: honor incoming status update unless local has an explicit newer status revert timestamp
        const localStatusFieldTs = isPlainObject((localItem as any)._fieldUpdatedAt)
          ? Number((localItem as any)._fieldUpdatedAt.status || 0)
          : 0;
        const incomingStatusFieldTs = isPlainObject((incomingItem as any)._fieldUpdatedAt)
          ? Number((incomingItem as any)._fieldUpdatedAt.status || 0)
          : 0;
        const localExplicitStatusRevert =
          !incomingItem.deleted &&
          !(localItem as any).isAutoGenerated &&
          localStatusFieldTs > 0 &&
          incomingStatusFieldTs > 0 &&
          localStatusFieldTs > incomingStatusFieldTs;

        // F13: a local edit blocks a stale incoming deletion only when
        // it is genuinely newer than the deletion — at least 10 s after
        // it (the same 10 s rule as the local-deleted guard below). The
        // old version comparison let a busier peer's stale delete win
        // over a newer local edit; within 10 s the edit is treated as
        // concurrent with (not yet aware of) the deletion, so the delete
        // still wins and the two sides converge.
        const isDeletionBlockedByNewerLocal =
          Boolean(incomingItem.deleted) &&
          localTime >= incomingTime + 10000 &&
          !(localItem as any).isAutoGenerated;

        if (!localExplicitStatusRevert && !isDeletionBlockedByNewerLocal) {
          shouldAcceptIncoming = true;
          resolutionStrategy = 'TIE_BREAKER';
        }
      }

      // Symmetric status guard (mirror of the incoming-active rule above):
      // a local terminal/progress status (completed / cancelled /
      // in_progress / pending_action) must never be reverted to 'scheduled'
      // by an incoming record, regardless of updatedAt — unless the incoming
      // carries an explicitly newer status timestamp via
      // _fieldUpdatedAt.status (deliberate revert proof, same mechanism as
      // the rule above). Without this, a newer stale 'scheduled' snapshot
      // from a peer would win the whole record over a lesson completed
      // locally during the sync exchange.
      if (
        shouldAcceptIncoming &&
        !incomingItem.deleted &&
        ['completed', 'cancelled', 'in_progress', 'pending_action'].includes(
          (localItem as any).status
        ) &&
        ((incomingItem as any).status === 'scheduled' || !(incomingItem as any).status)
      ) {
        const localStatusFieldTs = isPlainObject((localItem as any)._fieldUpdatedAt)
          ? Number((localItem as any)._fieldUpdatedAt.status || 0)
          : 0;
        const incomingStatusFieldTs = isPlainObject((incomingItem as any)._fieldUpdatedAt)
          ? Number((incomingItem as any)._fieldUpdatedAt.status || 0)
          : 0;
        const incomingExplicitScheduledRevert =
          !(incomingItem as any).isAutoGenerated &&
          localStatusFieldTs > 0 &&
          incomingStatusFieldTs > 0 &&
          incomingStatusFieldTs > localStatusFieldTs;
        if (!incomingExplicitScheduledRevert) {
          shouldAcceptIncoming = false;
        }
      }

      // F12 (fourth pass): symmetric ARCHIVED guard — same shape as the
      // terminal-status guard above, but for students/groups: a locally
      // archived record must never be resurrected by an incoming active
      // record, regardless of updatedAt. The only way back is a
      // deliberate un-archive (restore), which stamps an explicitly
      // newer _fieldUpdatedAt.status on write — without that proof the
      // archive stands, even for legacy records whose archive never got
      // a status stamp.
      if (
        shouldAcceptIncoming &&
        !incomingItem.deleted &&
        (localItem as any).status === 'archived' &&
        (incomingItem as any).status !== 'archived'
      ) {
        const localStatusFieldTs = isPlainObject((localItem as any)._fieldUpdatedAt)
          ? Number((localItem as any)._fieldUpdatedAt.status || 0)
          : 0;
        const incomingStatusFieldTs = isPlainObject((incomingItem as any)._fieldUpdatedAt)
          ? Number((incomingItem as any)._fieldUpdatedAt.status || 0)
          : 0;
        const incomingExplicitUnarchive =
          !(incomingItem as any).isAutoGenerated &&
          localStatusFieldTs > 0 &&
          incomingStatusFieldTs > 0 &&
          incomingStatusFieldTs > localStatusFieldTs;
        if (!incomingExplicitUnarchive) {
          shouldAcceptIncoming = false;
        }
      }

      // Preserve local soft-deletion tombstones against stale or drifted remote non-deleted items.
      // F13: the bypass fires only for a same-origin newer revision (a
      // later mutation from the device that authored the local record)
      // or for an edit at least 10 s after the delete (the 10 s rule:
      // a genuinely newer post-delete edit). Cross-device revision
      // heights never bypass the guard — the busier peer's higher
      // counter used to silently undo the deletion.
      if (
        localItem.deleted &&
        !incomingItem.deleted &&
        !(
          (sameOrigin && (incomingRev > localRev || incomingVer > localVer)) ||
          incomingTime >= localTime + 10000
        )
      ) {
        shouldAcceptIncoming = false;
      }

      // Owner-Wins Protection for Lernstudio Sets:
      // If a set has an owner (createdByUid), only the owner can mutate or delete it.
      // Non-owner edits or deletions are rejected and the owner's version always wins!
      // The incoming createdByUid / lastModifiedBy fields are self-asserted by the
      // sender, so they are checked against the LOCAL owner (never trusted as
      // proof of identity on their own); when the exchange was authenticated,
      // the record's claimed origin device must also be the authenticated
      // sender or another known paired device.
      const isLernstudioSet = (entityTypeName || '').toLowerCase() === 'lernstudiosets' || (entityTypeName || '').toLowerCase() === 'lernstudioset';
      if (isLernstudioSet) {
        const localOwnerUid = String((localItem as any)?.createdByUid || '').trim();
        const incomingOwnerUid = String((incomingItem as any)?.createdByUid || '').trim();
        const incomingModifierUid = String((incomingItem as any)?.lastModifiedBy || '').trim();
        // An incoming set that claims a different owner than the local set is
        // rejected outright — even when lastModifiedBy was forged to match.
        if (localOwnerUid && incomingOwnerUid && incomingOwnerUid !== localOwnerUid) {
          shouldAcceptIncoming = false;
        }
        if (localOwnerUid && incomingModifierUid && incomingModifierUid !== localOwnerUid) {
          shouldAcceptIncoming = false;
        }
        if (options.authenticatedPeerDeviceId) {
          const claimedOriginDevice = String(
            (incomingItem as any)?.updatedByDeviceId || (incomingItem as any)?.originDeviceId || ''
          ).trim();
          if (claimedOriginDevice) {
            const trustedDevices = new Set<string>([
              options.authenticatedPeerDeviceId,
              ...(options.knownPeerDeviceIds || [])
            ]);
            if (!trustedDevices.has(claimedOriginDevice)) {
              shouldAcceptIncoming = false;
            }
          }
        }
        // Built-in curriculum sets must never be deleted by incoming deletion tombstones
        if (incomingItem.deleted && (id.startsWith('curric_') || id.startsWith('set_def_'))) {
          shouldAcceptIncoming = false;
        }
      }

      // D16 (2026-12-24): lesson deletion tombstone / protected-lesson
      // decision — overrides the generic LWW outcome above for lessons.
      // (6) A stamped tombstone (deletedAt ON the lesson, travelling in
      // the delta with the record) beats a stale active copy from the
      // other device no matter how much later that copy was touched —
      // the 10 s rule / same-origin revision bypass used to resurrect
      // a PC-deleted lesson from the phone. Only an explicit restore
      // stamped after the delete revives it.
      // (9) A sync delete must never silently erase a completed/paid/
      // report lesson from the other device: the delete is rejected,
      // the protected copy stays, and the conflict is recorded with a
      // reason instead of a silent deletion. Symmetric: a local
      // tombstone loses to an incoming protected copy.
      // Exception: a same-slot live winner already present locally
      // (slot-dedup loser tombstone) — the data lives on in the
      // winner, so the loser delete still applies and the two devices
      // converge instead of keeping a duplicate forever.
      let lessonConflictReason: string | undefined;
      const isLessonEntity =
        (entityTypeName || '').toLowerCase() === 'lesson' ||
        (entityTypeName || '').toLowerCase() === 'lessons';
      if (isLessonEntity && Boolean(incomingItem.deleted) !== Boolean(localItem.deleted)) {
        const deletedSide: any = incomingItem.deleted ? incomingItem : localItem;
        const activeSide: any = incomingItem.deleted ? localItem : incomingItem;
        const tombstoneAt = lessonTombstoneAt(deletedSide);
        const activeSlotKey = activeSide.groupId && activeSide.groupId !== 'quick_group'
          && activeSide.date && activeSide.time
          ? `${String(activeSide.groupId).trim()}_${String(activeSide.date).trim()}_${normalizeSlotTime(activeSide.time)}`
          : '';
        const hasSameSlotLiveWinner = Boolean(activeSlotKey) && Array.from(entityMap.values()).some((other: any) =>
          other && other.id !== id && !other.deleted
          && other.groupId && String(other.groupId).trim() === String(activeSide.groupId).trim()
          && String(other.date || '').trim() === String(activeSide.date).trim()
          && normalizeSlotTime(other.time) === normalizeSlotTime(activeSide.time));
        if (isProtectedLessonRecord(activeSide) && !hasSameSlotLiveWinner) {
          // (9) reject the delete, keep the protected lesson.
          shouldAcceptIncoming = !incomingItem.deleted;
          lessonConflictReason = 'protected-lesson-delete-rejected';
        } else if (tombstoneAt && !lessonRestoredAfterTombstone(activeSide, tombstoneAt)) {
          // (6) stamped tombstone wins over the stale active copy.
          shouldAcceptIncoming = Boolean(incomingItem.deleted);
          lessonConflictReason = 'lesson-tombstone';
        } else if (tombstoneAt && lessonRestoredAfterTombstone(activeSide, tombstoneAt)) {
          // Explicit restore after the delete revives the lesson.
          shouldAcceptIncoming = !incomingItem.deleted;
          lessonConflictReason = 'lesson-restored-after-delete';
        }
        // Legacy deleted:true without a deletedAt stamp and without a
        // protected copy keeps the generic outcome above (10 s rule).
      }

      const baseItem = baseMap.get(id);

      if (shouldAcceptIncoming) {
        let finalItem = incomingItem;
        // D16: a live lesson accepted over a tombstone (protected copy
        // or explicit restore) never carries the deletion stamp on.
        if (!finalItem.deleted && (finalItem as any).deletedAt !== undefined) {
          finalItem = { ...finalItem, deletedAt: undefined };
        }
        if (isLernstudioSet && (incomingItem as any).assignedGroupId === undefined && (localItem as any).assignedGroupId) {
          finalItem = { ...finalItem, assignedGroupId: (localItem as any).assignedGroupId };
        }
        if (!incomingItem.deleted && !localItem.deleted) {
          const fieldMergeRes = mergeConcurrentEntityFields(localItem, incomingItem, 'remote', baseItem);
          finalItem = fieldMergeRes.merged;
          if (fieldMergeRes.usedFieldMerge) {
            resolutionStrategy = 'FIELD_MERGE';
          }
        }

        entityMap.set(incomingItem.id, finalItem);
        if (incomingItem.deleted && !localItem.deleted) {
          deletedCount++;
        } else {
          updatedCount++;
        }

        // Protect verified Zoom API bindings from being downgraded by a newer unverified pending placeholder
        const isWeeklySessionCollection =
          (entityTypeName || '').toLowerCase() === 'groupweeklysessions' ||
          (entityTypeName || '').toLowerCase() === 'groupweeklysession';
        if (isWeeklySessionCollection && !localItem.deleted && !incomingItem.deleted) {
          const loc = localItem as any;
          const rawInc = incomingItem as any;
          const inc = entityMap.get(incomingItem.id) as any;
          const localHasVerifiedApi =
            loc.meetingSource === 'zoom_api' &&
            Boolean(loc.zoomMeetingId) &&
            Boolean((loc.zoomJoinUrl || '').trim()) &&
            (loc.syncState === 'synced' || loc.syncState === 'needs_update');
          const incomingIsUnverifiedPending =
            rawInc &&
            rawInc.syncState === 'pending';
          if (localHasVerifiedApi && incomingIsUnverifiedPending && inc) {
            const scheduleChanged =
              loc.weekday !== inc.weekday ||
              normalizeSlotTime(loc.startTime) !== normalizeSlotTime(inc.startTime) ||
              (loc.standardizedTitle || '') !== (inc.standardizedTitle || '');
            entityMap.set(incomingItem.id, {
              ...inc,
              zoomMeetingId: loc.zoomMeetingId,
              zoomJoinUrl: loc.zoomJoinUrl,
              zoomPasscode: loc.zoomPasscode ?? inc.zoomPasscode,
              zoomHostEmail: loc.zoomHostEmail ?? inc.zoomHostEmail,
              meetingSource: 'zoom_api',
              syncState: scheduleChanged ? 'needs_update' : loc.syncState,
              lastSyncedAt: loc.lastSyncedAt ?? inc.lastSyncedAt,
              lastError: undefined,
              googleCalendarEventId: inc.googleCalendarEventId || loc.googleCalendarEventId,
              googleCalendarIcalUid: inc.googleCalendarIcalUid || loc.googleCalendarIcalUid,
              calendarSyncStatus: inc.calendarSyncStatus || loc.calendarSyncStatus
            } as T);
          }
        }

        conflicts.push({
          entityType: entityTypeName,
          entityId: incomingItem.id,
          localUpdatedAt: localTime,
          remoteUpdatedAt: incomingTime,
          winner: 'remote',
          resolutionStrategy,
          timestamp: Date.now(),
          ...(lessonConflictReason ? { reason: lessonConflictReason } : {})
        });
      } else {
        // Local won primary envelope; apply non-conflicting field merge if neither record is deleted
        if (!localItem.deleted && !incomingItem.deleted) {
          const fieldMergeRes = mergeConcurrentEntityFields(localItem, incomingItem, 'local', baseItem);
          let mergedLocalWin = fieldMergeRes.merged;

          const isWeeklySessionCollection =
            (entityTypeName || '').toLowerCase() === 'groupweeklysessions' ||
            (entityTypeName || '').toLowerCase() === 'groupweeklysession';
          if (isWeeklySessionCollection) {
            const rawLoc = localItem as any;
            const loc = mergedLocalWin as any;
            const inc = incomingItem as any;
            const incomingHasVerifiedApi =
              inc.meetingSource === 'zoom_api' &&
              Boolean(inc.zoomMeetingId) &&
              Boolean((inc.zoomJoinUrl || '').trim()) &&
              (inc.syncState === 'synced' || inc.syncState === 'needs_update');
            const localIsUnverifiedPending =
              rawLoc &&
              rawLoc.syncState === 'pending';
            if (incomingHasVerifiedApi && localIsUnverifiedPending) {
              const scheduleChanged =
                loc.weekday !== inc.weekday ||
                normalizeSlotTime(loc.startTime) !== normalizeSlotTime(inc.startTime) ||
                (loc.standardizedTitle || '') !== (inc.standardizedTitle || '');
              mergedLocalWin = {
                ...loc,
                zoomMeetingId: inc.zoomMeetingId,
                zoomJoinUrl: inc.zoomJoinUrl,
                zoomPasscode: inc.zoomPasscode ?? loc.zoomPasscode,
                zoomHostEmail: inc.zoomHostEmail ?? loc.zoomHostEmail,
                meetingSource: 'zoom_api',
                syncState: scheduleChanged ? 'needs_update' : inc.syncState,
                lastSyncedAt: inc.lastSyncedAt ?? loc.lastSyncedAt,
                lastError: undefined,
                googleCalendarEventId: loc.googleCalendarEventId || inc.googleCalendarEventId,
                googleCalendarIcalUid: loc.googleCalendarIcalUid || inc.googleCalendarIcalUid,
                calendarSyncStatus: loc.calendarSyncStatus || inc.calendarSyncStatus
              } as T;
            }
          }

          entityMap.set(localItem.id, mergedLocalWin);
          if (fieldMergeRes.usedFieldMerge) {
            resolutionStrategy = 'FIELD_MERGE';
            updatedCount++;
          }
        }

        if (lessonConflictReason || incomingTime !== localTime || incomingRev !== localRev || resolutionStrategy === 'FIELD_MERGE') {
          conflicts.push({
            entityType: entityTypeName,
            entityId: incomingItem.id,
            localUpdatedAt: localTime,
            remoteUpdatedAt: incomingTime,
            winner: 'local',
            resolutionStrategy,
            timestamp: Date.now(),
            ...(lessonConflictReason ? { reason: lessonConflictReason } : {})
          });
        }
      }
    }
  }

  // Reconcile cross-device duplicate lesson records that represent the exact same recurring group slot (groupId + normalized date + normalized time)
  const normType = (entityTypeName || '').toLowerCase();
  if (normType === 'lesson' || normType === 'lessons') {
    const normalizeSlotDate = (raw?: string): string => {
      if (!raw || typeof raw !== 'string') return '';
      const trimmed = raw.trim();
      const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (isoMatch) {
        return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
      }
      const dmyMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (dmyMatch) {
        return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
      }
      return trimmed;
    };

    const deletedSlotKeys = new Set<string>();
    for (const item of entityMap.values()) {
      const l = item as any;
      if (!l || !l.deleted || !l.groupId || l.groupId === 'quick_group' || !l.date || !l.time) continue;
      deletedSlotKeys.add(`${String(l.groupId).trim()}_${normalizeSlotDate(l.date)}_${normalizeSlotTime(l.time)}`);
    }
    if (Array.isArray(options.recentlyDeleted?.lessons)) {
      for (const entry of options.recentlyDeleted.lessons) {
        const l = (entry as any)?.item || entry;
        if (!l || !l.groupId || l.groupId === 'quick_group' || !l.date || !l.time) continue;
        deletedSlotKeys.add(`${String(l.groupId).trim()}_${normalizeSlotDate(l.date)}_${normalizeSlotTime(l.time)}`);
      }
    }

    const slotWinnerByKey = new Map<string, T>();
    const duplicateIdsToRemove = new Set<string>();
    // F23: dedup losers (unlike auto-generated placeholders suppressed
    // above) get a soft-deleted tombstone, not a silent drop — the peer
    // learns of the dedup from the next delta instead of keeping its
    // duplicate live until its own next local dedup.
    const slotDedupLoserIds = new Set<string>();

    for (const item of entityMap.values()) {
      const l = item as any;
      if (!l || l.deleted || !l.groupId || l.groupId === 'quick_group' || !l.date || !l.time) {
        continue;
      }
      const slotKey = `${String(l.groupId).trim()}_${normalizeSlotDate(l.date)}_${normalizeSlotTime(l.time)}`;

      // Never allow an unstarted auto-generated scheduled lesson to resurrect an explicitly soft-deleted slot
      const isUnstartedAutoScheduled =
        (String(l.id || '').startsWith('l_auto_') || Boolean(l.isAutoGenerated)) &&
        l.status === 'scheduled' &&
        (!l.report || Object.keys(l.report).length === 0) &&
        (!l.studentPayments || Object.keys(l.studentPayments).length === 0);
      // 2026-12-19: an explicitly restored / pull-refresh-healed
      // live row (restoredAt) is teacher intent — a deleted/trash
      // twin at its slot must not silently drop it in sync merge.
      if (isUnstartedAutoScheduled && !(l as any).restoredAt && deletedSlotKeys.has(slotKey)) {
        duplicateIdsToRemove.add(l.id);
        continue;
      }

      const existing = slotWinnerByKey.get(slotKey) as any;
      if (!existing) {
        slotWinnerByKey.set(slotKey, item);
        continue;
      }

      const existingScore = scoreLessonAuthority(existing);
      const candidateScore = scoreLessonAuthority(l);
      const existingTime = parseTimestampMs(existing.updatedAt);
      const candidateTime = parseTimestampMs(l.updatedAt);

      // P5 (fifth-pass 2026-12-07): mirror the N6 rule in the sync
      // path. A cancelled lesson must never be the authoritative twin
      // of a live lesson: device A cancels a slot, device B re-creates
      // it before syncing, and the old scoring (cancelled +80 vs
      // scheduled +20) kept the cancelled record and destroyed the
      // re-created lesson — the exact N6 outcome, via sync. When
      // exactly one twin is cancelled and the other is live
      // (scheduled/in_progress), the live twin wins the slot
      // regardless of score. Two cancelled twins still reconcile by
      // score/time, and completed twins are untouched.
      // Carve-out (coordinator merge-gate fix): an UNSTARTED
      // AUTO-GENERATED live twin never beats a cancelled twin. The
      // pre-existing remainingIssuesRegression pin ("Sync merge
      // preserves cancelled status over incoming scheduled auto
      // lesson") protects exactly that: an auto lesson must not
      // resurrect a deliberately cancelled slot. Only a manually
      // (re-)created live twin wins.
      const existingIsUnstartedAutoScheduled =
        (String(existing.id || '').startsWith('l_auto_') || Boolean(existing.isAutoGenerated)) &&
        existing.status === 'scheduled' &&
        (!existing.report || Object.keys(existing.report).length === 0) &&
        (!existing.studentPayments || Object.keys(existing.studentPayments).length === 0);
      const existingCancelled = existing.status === 'cancelled';
      const candidateCancelled = l.status === 'cancelled';
      const existingLive = existing.status === 'scheduled' || existing.status === 'in_progress';
      const candidateLive = l.status === 'scheduled' || l.status === 'in_progress';
      const liveBeatsCancelled =
        (existingCancelled && candidateLive && !isUnstartedAutoScheduled) ||
        (candidateCancelled && existingLive && !existingIsUnstartedAutoScheduled);
      const candidateWins = liveBeatsCancelled
        ? candidateLive
        : candidateScore > existingScore ||
          (candidateScore === existingScore && candidateTime > existingTime);

      const winner = candidateWins ? l : existing;
      const loser = candidateWins ? existing : l;
      const fieldMerged = mergeConcurrentEntityFields(
        loser as T,
        winner as T,
        'remote'
      ).merged as any;

      // G101 (sixth pass): mergeConcurrentEntityFields merges the
      // _fieldUpdatedAt map by per-field max, but the reconciled record
      // keeps only the WINNER's status — so when the loser was stamped
      // more recently (the normal P5 shape: cancelled twin newer than the
      // re-created live twin), the winner ended up with status 'scheduled'
      // and a status stamp from the loser's cancellation. Reset the
      // status stamp to the winner's own stamp (or drop it when the
      // winner never stamped its status) so stamp and status describe
      // the same event. Other fields' stamps are untouched.
      const winnerStatusStamp = (winner as any)?._fieldUpdatedAt?.status;
      const reconciledFieldTimes: Record<string, number> = {
        ...((fieldMerged as any)?._fieldUpdatedAt || {})
      };
      if (typeof winnerStatusStamp === 'number') {
        reconciledFieldTimes.status = winnerStatusStamp;
      } else {
        delete reconciledFieldTimes.status;
      }

      const reconciled = {
        ...fieldMerged,
        id: winner.id,
        status: winner.status,
        ...(fieldMerged._fieldUpdatedAt ? { _fieldUpdatedAt: reconciledFieldTimes } : {}),
        updatedAt: Math.max(existingTime, candidateTime, parseTimestampMs(fieldMerged.updatedAt)),
        version: Math.max(Number(existing.version) || 0, Number(l.version) || 0, 1),
        // F13: never synthesize originRevision with Math.max — that
        // stamps a revision the winner's device never issued and
        // inflates the receiver's per-origin watermark. The reconciled
        // record carries the WINNER's own revision (loser's as a
        // fallback for legacy records that carry none).
        originRevision: Number((winner as any).originRevision) || Number((loser as any).originRevision) || 1
      } as T;

      entityMap.set(winner.id, reconciled);
      slotDedupLoserIds.add(loser.id);
      slotWinnerByKey.set(slotKey, reconciled);
    }

    // Auto-generated placeholders suppressed above are dropped silently
    // (they were never real lessons); dedup losers are tombstoned below.
    for (const dupId of duplicateIdsToRemove) {
      entityMap.delete(dupId);
    }
    // F23: record each dedup loser as a soft-deleted tombstone so the
    // dedup propagates to the peer on the next delta (deletedCount
    // counts it, and the tombstone's fresh updatedAt makes the peer's
    // merge accept it over its live duplicate). Field merge already
    // preserved the loser's data into the winner, so nothing is lost.
    for (const loserId of slotDedupLoserIds) {
      const loser = entityMap.get(loserId) as any;
      if (loser && !loser.deleted) {
        const dedupDeletedAt = Date.now();
        entityMap.set(loserId, {
          ...loser,
          deleted: true,
          // D16: stamped tombstone on the lesson itself, like a
          // teacher delete — the same-slot-winner exception in the
          // merge above lets it delete a protected duplicate whose
          // data already lives on in the winner.
          deletedAt: dedupDeletedAt,
          updatedAt: dedupDeletedAt,
          version: (Number(loser.version) || 0) + 1,
        } as T);
        deletedCount++;
      }
    }
  }

  // Reconcile cross-device duplicate GroupWeeklySession records for the same (groupId, weekday, startTime) slot
  // so two devices never retain a duplicate pending placeholder alongside a verified synced Zoom API binding.
  if (normType === 'groupweeklysessions' || normType === 'groupweeklysession') {
    const scoreSessionAuthority = (s: any): number => {
      let score = 0;
      const hasIdAndUrl = Boolean(s.zoomMeetingId) && Boolean((s.zoomJoinUrl || '').trim());
      if (s.meetingSource === 'zoom_api' && s.syncState === 'synced' && hasIdAndUrl) score += 1000;
      else if (s.meetingSource === 'zoom_api' && hasIdAndUrl && s.syncState === 'needs_update') score += 700;
      else if (s.meetingSource === 'zoom_api' && hasIdAndUrl) score += 500;
      else if (s.syncState === 'synced') score += 300;
      else if (hasIdAndUrl) score += 150;
      if (s.lastSyncedAt) score += 100;
      if (s.googleCalendarEventId) score += 50;
      return score;
    };

    const slotWinnerByKey = new Map<string, T>();
    const duplicateIdsToRemove = new Set<string>();

    for (const item of entityMap.values()) {
      const s = item as any;
      if (!s || s.deleted || !s.groupId || typeof s.weekday !== 'number' || !s.startTime) {
        continue;
      }
      const slotKey = `${String(s.groupId).trim()}_${s.weekday}_${normalizeSlotTime(s.startTime)}`;
      const existing = slotWinnerByKey.get(slotKey) as any;
      if (!existing) {
        slotWinnerByKey.set(slotKey, item);
        continue;
      }

      const existingScore = scoreSessionAuthority(existing);
      const candidateScore = scoreSessionAuthority(s);
      const existingSyncMs = parseTimestampMs(existing.lastSyncedAt);
      const candidateSyncMs = parseTimestampMs(s.lastSyncedAt);
      const existingTime = parseTimestampMs(existing.updatedAt);
      const candidateTime = parseTimestampMs(s.updatedAt);

      const candidateWins =
        candidateScore > existingScore ||
        (candidateScore === existingScore && candidateSyncMs > existingSyncMs) ||
        (candidateScore === existingScore && candidateSyncMs === existingSyncMs && candidateTime > existingTime) ||
        (candidateScore === existingScore &&
          candidateSyncMs === existingSyncMs &&
          candidateTime === existingTime &&
          String(s.id) < String(existing.id));

      const winner = candidateWins ? s : existing;
      const loser = candidateWins ? existing : s;

      const reconciled = {
        ...loser,
        ...winner,
        id: winner.id,
        sessionCode: winner.sessionCode || loser.sessionCode,
        calendarEventUid: winner.calendarEventUid || loser.calendarEventUid,
        googleCalendarEventId: winner.googleCalendarEventId || loser.googleCalendarEventId,
        googleCalendarIcalUid: winner.googleCalendarIcalUid || loser.googleCalendarIcalUid,
        calendarSyncStatus: winner.googleCalendarEventId
          ? winner.calendarSyncStatus
          : loser.googleCalendarEventId
          ? loser.calendarSyncStatus
          : winner.calendarSyncStatus,
        updatedAt: Math.max(existingTime, candidateTime),
        version: Math.max(Number(existing.version) || 0, Number(s.version) || 0, 1),
        // F13: winner's own revision, never a Math.max synthesis (see
        // the lesson slot reconcile above).
        originRevision: Number((winner as any).originRevision) || Number((loser as any).originRevision) || 1
      } as T;

      entityMap.set(winner.id, reconciled);
      duplicateIdsToRemove.add(loser.id);
      slotWinnerByKey.set(slotKey, reconciled);
    }

    // F23: same as the lesson slot reconcile above — every removal here
    // is a dedup loser, so tombstone it instead of dropping it silently.
    for (const loserId of duplicateIdsToRemove) {
      const loser = entityMap.get(loserId) as any;
      if (loser && !loser.deleted) {
        entityMap.set(loserId, {
          ...loser,
          deleted: true,
          updatedAt: Date.now(),
          version: (Number(loser.version) || 0) + 1,
        } as T);
        deletedCount++;
      } else {
        entityMap.delete(loserId);
      }
    }
  }

  return {
    merged: Array.from(entityMap.values()),
    createdCount,
    updatedCount,
    deletedCount,
    conflicts,
    diff: {
      created: createdCount,
      updated: updatedCount,
      deleted: deletedCount,
      conflicts: conflicts.length
    },
    deferredIds
  };
}

/**
 * S7-47: winner-takes-all for settings arrays (school arrays, inspiration
 * messages, Grain learning records). Union merge resurrected every
 * deletion: an item deleted on the newer side came back from the older
 * side's copy on the next sync. The newer settings record's array now
 * stands; the one rescue is a fallback-only item stamped AFTER the
 * winner's settings timestamp — it was added after the winner's snapshot,
 * so the winner cannot have deleted it (concurrent addition).
 */
function mergeSettingsArrayWinner<T extends { id?: string }>(
  base: T[] | undefined,
  fallback: T[] | undefined,
  baseSettingsTimeMs: number
): T[] {
  if (!Array.isArray(base)) {
    return Array.isArray(fallback) ? [...fallback] : [];
  }
  const fallbackById = new Map<string, T>();
  if (Array.isArray(fallback)) {
    for (const item of fallback) {
      if (item && item.id) fallbackById.set(item.id, item);
    }
  }
  const result: T[] = [];
  const baseIds = new Set<string>();
  for (const item of base) {
    if (!item || !item.id) continue;
    baseIds.add(item.id);
    const fallbackItem = fallbackById.get(item.id);
    result.push(fallbackItem ? { ...fallbackItem, ...item } : item);
  }
  if (baseSettingsTimeMs > 0 && Array.isArray(fallback)) {
    for (const item of fallback) {
      if (!item || !item.id || baseIds.has(item.id)) continue;
      const itemTime = Math.max(
        parseTimestampMs((item as any).createdAt),
        parseTimestampMs((item as any).updatedAt),
        parseTimestampMs((item as any).confirmedAt)
      );
      if (itemTime > baseSettingsTimeMs) {
        result.push(item);
      }
    }
  }
  return result;
}

export function isAndroidOriginRecord(item: any): boolean {
  if (!item || typeof item !== 'object') return false;
  if (item.originPlatform === 'android') return true;
  if (item.originPlatform === 'web') return false;
  const deviceLabel = String(item.updatedByDeviceId || item.originDeviceId || '');
  return /android/i.test(deviceLabel);
}

/**
 * L8: merges two nav-order lists so neither side's custom order is lost.
 * The winner's order stands; ids only the loser has are appended (so a
 * tab added on one device is not dropped by the other's order).
 */
function mergeNavOrder(baseOrder: string[] | undefined, fallbackOrder: string[] | undefined): string[] | undefined {
  if (!Array.isArray(baseOrder) && !Array.isArray(fallbackOrder)) return undefined;
  const base = Array.isArray(baseOrder) ? baseOrder : [];
  const fallback = Array.isArray(fallbackOrder) ? fallbackOrder : [];
  const seen = new Set<string>(base);
  const merged = [...base];
  for (const id of fallback) {
    if (typeof id === 'string' && id && !seen.has(id)) {
      seen.add(id);
      merged.push(id);
    }
  }
  return merged;
}

/**
 * Merges teacher settings with field-level fallbacks so partial remote edits do not wipe local fields.
 */
export function mergeTeacherSettings(
  local: TeacherSettingsRecord,
  incoming: TeacherSettingsRecord
): TeacherSettingsRecord {
  const localTime = parseTimestampMs(local?.updatedAt);
  const incomingTime = parseTimestampMs(incoming?.updatedAt);

  const incomingIsAndroid = isAndroidOriginRecord(incoming);
  const localIsAndroid = isAndroidOriginRecord(local);
  // M5: same HLC ordering as entity conflicts — a fast clock must not win
  // the settings merge either. Legacy settings without stamps keep the
  // wall-clock behaviour.
  const eitherHasHlc = Boolean((incoming as any)?.hlc || (local as any)?.hlc);
  const hlcOrder = eitherHasHlc ? HybridLogicalClock.compare(incoming as any, local as any) : 0;
  const isIncomingNewer = eitherHasHlc
    ? hlcOrder > 0 || (hlcOrder === 0 && (incomingIsAndroid || !localIsAndroid))
    : incomingTime > localTime ||
      (incomingTime === localTime && (incomingIsAndroid || !localIsAndroid));
  const baseRecord = isIncomingNewer ? incoming : local;
  const fallbackRecord = isIncomingNewer ? local : incoming;
  const baseSettingsTimeMs = isIncomingNewer ? incomingTime : localTime;

  const mergedProfile = {
    ...fallbackRecord?.profile,
    ...baseRecord?.profile,
    displayNameEn: baseRecord?.profile?.displayNameEn ?? fallbackRecord?.profile?.displayNameEn,
    displayNameAr: baseRecord?.profile?.displayNameAr ?? fallbackRecord?.profile?.displayNameAr,
    workingHours: {
      ...fallbackRecord?.profile?.workingHours,
      ...baseRecord?.profile?.workingHours
    },
    weeklyWorkingHours: baseRecord?.profile?.weeklyWorkingHours || fallbackRecord?.profile?.weeklyWorkingHours,
    parentMessageTemplates: {
      ...fallbackRecord?.profile?.parentMessageTemplates,
      ...baseRecord?.profile?.parentMessageTemplates
    },
    schoolSettings: baseRecord?.profile?.schoolSettings || fallbackRecord?.profile?.schoolSettings ? {
      ...fallbackRecord?.profile?.schoolSettings,
      ...baseRecord?.profile?.schoolSettings,
      presence: {
        ...fallbackRecord?.profile?.schoolSettings?.presence,
        ...baseRecord?.profile?.schoolSettings?.presence
      },
      periodSettings: {
        ...fallbackRecord?.profile?.schoolSettings?.periodSettings,
        ...baseRecord?.profile?.schoolSettings?.periodSettings,
        customDurations: {
          ...fallbackRecord?.profile?.schoolSettings?.periodSettings?.customDurations,
          ...baseRecord?.profile?.schoolSettings?.periodSettings?.customDurations
        }
      },
      schedule: {
        ...fallbackRecord?.profile?.schoolSettings?.schedule,
        ...baseRecord?.profile?.schoolSettings?.schedule
      },
      teacherSchedules: {
        ...fallbackRecord?.profile?.schoolSettings?.teacherSchedules,
        ...baseRecord?.profile?.schoolSettings?.teacherSchedules
      },
      stageManagers: mergeSettingsArrayWinner(baseRecord?.profile?.schoolSettings?.stageManagers, fallbackRecord?.profile?.schoolSettings?.stageManagers, baseSettingsTimeMs),
      stageSecretaries: mergeSettingsArrayWinner(baseRecord?.profile?.schoolSettings?.stageSecretaries, fallbackRecord?.profile?.schoolSettings?.stageSecretaries, baseSettingsTimeMs),
      visitRecords: mergeSettingsArrayWinner(baseRecord?.profile?.schoolSettings?.visitRecords, fallbackRecord?.profile?.schoolSettings?.visitRecords, baseSettingsTimeMs),
      bookletObservations: mergeSettingsArrayWinner(baseRecord?.profile?.schoolSettings?.bookletObservations, fallbackRecord?.profile?.schoolSettings?.bookletObservations, baseSettingsTimeMs),
      weeklyPlanStatuses: mergeSettingsArrayWinner(baseRecord?.profile?.schoolSettings?.weeklyPlanStatuses, fallbackRecord?.profile?.schoolSettings?.weeklyPlanStatuses, baseSettingsTimeMs),
      stageReports: mergeSettingsArrayWinner(baseRecord?.profile?.schoolSettings?.stageReports, fallbackRecord?.profile?.schoolSettings?.stageReports, baseSettingsTimeMs),
      stageFollowUps: mergeSettingsArrayWinner(baseRecord?.profile?.schoolSettings?.stageFollowUps, fallbackRecord?.profile?.schoolSettings?.stageFollowUps, baseSettingsTimeMs),
      teachers: mergeSettingsArrayWinner(baseRecord?.profile?.schoolSettings?.teachers, fallbackRecord?.profile?.schoolSettings?.teachers, baseSettingsTimeMs),
      complaints: mergeSettingsArrayWinner(baseRecord?.profile?.schoolSettings?.complaints, fallbackRecord?.profile?.schoolSettings?.complaints, baseSettingsTimeMs),
      actionPlans: mergeSettingsArrayWinner(baseRecord?.profile?.schoolSettings?.actionPlans, fallbackRecord?.profile?.schoolSettings?.actionPlans, baseSettingsTimeMs),
      parentComplaints: mergeSettingsArrayWinner(baseRecord?.profile?.schoolSettings?.parentComplaints, fallbackRecord?.profile?.schoolSettings?.parentComplaints, baseSettingsTimeMs),
      staffAttendanceRecords: mergeSettingsArrayWinner(baseRecord?.profile?.schoolSettings?.staffAttendanceRecords, fallbackRecord?.profile?.schoolSettings?.staffAttendanceRecords, baseSettingsTimeMs)
    } : undefined
  };

  // R20-sync11: winner-takes-all (like grainGroupLearningRecords) —
  // union merge resurrected every deleted/cleared picker name from
  // the peer's older copy. An explicit [] (clear-all) on the newer
  // record wins; only a missing field falls back.
  const mergedPickerNames = Array.isArray(baseRecord?.pickerNames)
    ? Array.from(new Set(baseRecord.pickerNames.filter(Boolean)))
    : Array.isArray(fallbackRecord?.pickerNames)
      ? Array.from(new Set(fallbackRecord.pickerNames.filter(Boolean)))
      : undefined;

  const mergedPrunedLessonIds = Array.isArray(baseRecord?.prunedLessonIds) || Array.isArray(fallbackRecord?.prunedLessonIds)
    ? Array.from(new Set([...(baseRecord?.prunedLessonIds || []), ...(fallbackRecord?.prunedLessonIds || [])].filter(Boolean)))
    : undefined;

  // S8 (sixth pass): the "already alerted" map is a union by lesson key —
  // an alert fired on either device must suppress the duplicate on the
  // other. A key is only ever set to true, so union-merge is exact.
  const mergedNotifiedLessonAlerts =
    baseRecord?.notifiedLessonAlerts || fallbackRecord?.notifiedLessonAlerts
      ? { ...(fallbackRecord?.notifiedLessonAlerts || {}), ...(baseRecord?.notifiedLessonAlerts || {}) }
      : undefined;

  // S2 (sixth-pass 2026-12-07): homework delete tombstones + revoked short
  // ids — union-merged exactly like prunedLessonIds, so a delete on either
  // device survives the merge on both.
  const mergedDeletedHomeworkIds = Array.isArray(baseRecord?.deletedHomeworkIds) || Array.isArray(fallbackRecord?.deletedHomeworkIds)
    ? Array.from(new Set([...(baseRecord?.deletedHomeworkIds || []), ...(fallbackRecord?.deletedHomeworkIds || [])].filter(Boolean)))
    : undefined;

  const mergedRevokedShortIds = Array.isArray(baseRecord?.revokedShortIds) || Array.isArray(fallbackRecord?.revokedShortIds)
    ? Array.from(new Set([...(baseRecord?.revokedShortIds || []), ...(fallbackRecord?.revokedShortIds || [])].filter(Boolean)))
    : undefined;

  // S5: dispatch / morning / payment-reminder "sent" markers — the
  // whatsappQueueUtils merge keeps the newer record per key and unions
  // queue progress lists; on an exact timestamp tie the fallback side
  // wins (deterministic per merge direction; a tie needs identical
  // timestamps on both devices for the same key).
  const mergedDispatchedSentState =
    (baseRecord?.dispatchedSentState && typeof baseRecord.dispatchedSentState === 'object') ||
    (fallbackRecord?.dispatchedSentState && typeof fallbackRecord.dispatchedSentState === 'object')
      ? mergeDispatchedSentState(
          (baseRecord?.dispatchedSentState || {}) as Record<string, string>,
          (fallbackRecord?.dispatchedSentState || {}) as Record<string, string>
        )
      : undefined;

  // S6 + review 13 #25: Grain library removal state — per-id
  // last-writer-wins, NOT union. Union could only grow the removed
  // set, so restoring deleted recordings was undone by the next sync.
  // Legacy plain id lists count as removals at time 0.
  const mergedGrainRemovedLibraryState = (() => {
    const state: Record<string, { removed: boolean; at: number }> = {};
    const apply = (id: string, removed: boolean, at: number) => {
      if (!id) return;
      const existing = state[id];
      if (!existing || at > existing.at) state[id] = { removed, at };
    };
    for (const record of [fallbackRecord, baseRecord]) {
      for (const id of record?.grainRemovedLibraryIds || []) apply(String(id || ''), true, 0);
      const map = record?.grainRemovedLibraryState;
      if (map && typeof map === 'object') {
        for (const [id, v] of Object.entries(map)) {
          if (v && typeof v === 'object') apply(id, Boolean((v as any).removed), Number((v as any).at) || 0);
        }
      }
    }
    return Object.keys(state).length > 0 ? state : undefined;
  })();
  const mergedGrainRemovedLibraryIds = mergedGrainRemovedLibraryState
    ? Object.entries(mergedGrainRemovedLibraryState).filter(([, v]) => v.removed).map(([id]) => id)
    : undefined;

  // S6/S7-47: Grain group-learning records — winner-takes-all array
  // (see mergeSettingsArrayWinner); union merge resurrected deletions.
  const mergedGrainGroupLearningRecords =
    Array.isArray(baseRecord?.grainGroupLearningRecords) || Array.isArray(fallbackRecord?.grainGroupLearningRecords)
      ? mergeSettingsArrayWinner(baseRecord?.grainGroupLearningRecords, fallbackRecord?.grainGroupLearningRecords, baseSettingsTimeMs)
      : undefined;

  const localSessionTs = parseTimestampMs(local?.activeLessonSessionState?.updatedAt);
  const incomingSessionTs = parseTimestampMs(incoming?.activeLessonSessionState?.updatedAt);
  const useIncomingSession =
    incoming?.activeLessonSessionState !== undefined &&
    (local?.activeLessonSessionState === undefined ||
      incomingSessionTs > localSessionTs ||
      (incomingSessionTs === localSessionTs &&
        (incomingIsAndroid !== localIsAndroid
          ? incomingIsAndroid
          : Boolean(incoming.activeLessonSessionState.session) && !local.activeLessonSessionState.session)));
  const mergedActiveLessonSessionState =
    useIncomingSession
      ? incoming?.activeLessonSessionState
      : local?.activeLessonSessionState;

  return {
    id: 'singleton_teacher_settings',
    profile: mergedProfile,
    schedulingPreferences: {
      ...fallbackRecord?.schedulingPreferences,
      ...baseRecord?.schedulingPreferences
    },
    notificationSettings: (baseRecord?.notificationSettings || fallbackRecord?.notificationSettings)
      ? {
          ...fallbackRecord?.notificationSettings,
          ...baseRecord?.notificationSettings
        } as any
      : undefined,
    inspirationSettings: (baseRecord?.inspirationSettings || fallbackRecord?.inspirationSettings)
      ? {
          ...fallbackRecord?.inspirationSettings,
          ...baseRecord?.inspirationSettings
        } as any
      : undefined,
    inspirationMessages: Array.isArray(baseRecord?.inspirationMessages) || Array.isArray(fallbackRecord?.inspirationMessages)
      ? mergeSettingsArrayWinner(baseRecord?.inspirationMessages, fallbackRecord?.inspirationMessages, baseSettingsTimeMs)
      : undefined,
    pickerNames: mergedPickerNames,
    prunedLessonIds: mergedPrunedLessonIds,
    deletedHomeworkIds: mergedDeletedHomeworkIds,
    revokedShortIds: mergedRevokedShortIds,
    // S4: mirror provider choice — winner-takes-all by updatedAt, like
    // theme/accentColor. Firestore stays authoritative when reachable;
    // this field is only the offline P2P fallback.
    mirrorProvider: baseRecord?.mirrorProvider ?? fallbackRecord?.mirrorProvider,
    dispatchedSentState: mergedDispatchedSentState,
    grainRemovedLibraryIds: mergedGrainRemovedLibraryIds,
    grainRemovedLibraryState: mergedGrainRemovedLibraryState,
    grainGroupLearningRecords: mergedGrainGroupLearningRecords,
    theme: baseRecord?.theme ?? fallbackRecord?.theme,
    accentColor: baseRecord?.accentColor ?? fallbackRecord?.accentColor,
    reportLanguage: baseRecord?.reportLanguage ?? fallbackRecord?.reportLanguage,
    // S8/S11/S12 (sixth pass): winner-takes-all like theme/reportLanguage —
    // the newer settings record's value wins, the older is the fallback.
    // (notifiedLessonAlerts above is the exception: it union-merges.)
    notifiedLessonAlerts: mergedNotifiedLessonAlerts,
    showAbsentNamesInGroupReport:
      baseRecord?.showAbsentNamesInGroupReport ?? fallbackRecord?.showAbsentNamesInGroupReport,
    autoBackupDaily: baseRecord?.autoBackupDaily ?? fallbackRecord?.autoBackupDaily,
    autoBackupWeekly: baseRecord?.autoBackupWeekly ?? fallbackRecord?.autoBackupWeekly,
    autoBackupMonthly: baseRecord?.autoBackupMonthly ?? fallbackRecord?.autoBackupMonthly,
    autoBackupRetention: baseRecord?.autoBackupRetention ?? fallbackRecord?.autoBackupRetention,
    // Integration config (Google/Zoom/Grain): per-integration LWW by its
    // own updatedAt, sanitized whitelist — secrets never enter the delta.
    integrationSyncState: mergeIntegrationSyncState(
      local?.integrationSyncState,
      incoming?.integrationSyncState
    ),
    mobileBottomNavOrder: mergeNavOrder(baseRecord?.mobileBottomNavOrder, fallbackRecord?.mobileBottomNavOrder),
    sidebarNavOrder: mergeNavOrder(baseRecord?.sidebarNavOrder, fallbackRecord?.sidebarNavOrder),
    activeLessonSessionState: mergedActiveLessonSessionState,
    recentlyDeleted: mergeRecentlyDeleted(local?.recentlyDeleted, incoming?.recentlyDeleted),
    dismissedDashboardLessons: mergeDismissedDashboardLessons(local?.dismissedDashboardLessons, incoming?.dismissedDashboardLessons, true),
    // L8: never re-stamp updatedAt to now on every merge — that made the
    // settings record look changed on every cycle, so it re-synced
    // forever. Keep the newest real timestamp; stamp now only when
    // neither side carries one at all (one-time, then stable).
    updatedAt: Math.max(localTime, incomingTime) > 0 ? Math.max(localTime, incomingTime) : Date.now(),
    updatedByDeviceId: isIncomingNewer ? incoming?.updatedByDeviceId : local?.updatedByDeviceId,
    originDeviceId: isIncomingNewer ? incoming?.originDeviceId : local?.originDeviceId,
    originPlatform: isIncomingNewer ? incoming?.originPlatform : local?.originPlatform,
    // F13: never synthesize originRevision with Math.max — the merged
    // settings carry the WINNER's own revision (the loser's as a
    // fallback), so the receiver's per-origin watermark is never
    // inflated with a revision no device issued.
    originRevision:
      Number(isIncomingNewer ? incoming?.originRevision : local?.originRevision) ||
      Number(isIncomingNewer ? local?.originRevision : incoming?.originRevision) ||
      1,
    // S8-35: carry the winner's HLC/version stamps — dropping them made
    // the merged settings order by wall clock next cycle and could
    // re-lose to the stale side.
    ...(((isIncomingNewer ? (incoming as any)?.hlc : (local as any)?.hlc) ||
      (isIncomingNewer ? (local as any)?.hlc : (incoming as any)?.hlc))
      ? { hlc: (isIncomingNewer ? (incoming as any)?.hlc : (local as any)?.hlc) || (isIncomingNewer ? (local as any)?.hlc : (incoming as any)?.hlc) }
      : {}),
    version:
      Number(isIncomingNewer ? (incoming as any)?.version : (local as any)?.version) ||
      Number(isIncomingNewer ? (local as any)?.version : (incoming as any)?.version) ||
      1,
    deleted: false,
    syncedAt: Date.now()
  };
}

export interface WorkspaceMutableState {
  groups?: Group[];
  students?: Student[];
  lessons?: Lesson[];
  payments?: any[];
  certificates?: any[];
  hodStudents?: any[];
  hodComplaints?: any[];
  hodActionPlans?: any[];
  hodVisits?: any[];
  customAiBackgrounds?: any[];
  lernstudioSets?: any[];
  financeTransactions?: any[];
  schoolNotes?: SchoolNote[];
  homeworkAssignments?: any[];
  homeworkSubmissions?: any[];
  notifications?: NotificationItem[];
  groupWeeklySessions?: any[];
  zoomMeetingRecords?: any[];
  zoomMeetingHistory?: any[];
  grainRecordingMatches?: any[];
  recentlyDeleted?: RecentlyDeletedData;
  settings?: TeacherSettingsRecord[];
  [key: string]: any;
}

/**
 * Centralized reverse-direction tombstone enforcement across an entire workspace object.
 * - Merges all available tombstones from `workspace.recentlyDeleted`, `workspace.settings[0].recentlyDeleted`, and `extraPurgedRecords`.
 * - Sweeps existing active and soft-deleted records in `groups`, `students`, `lessons`, `recentlyDeleted`, `schoolNotes`, `homeworkAssignments`, `homeworkSubmissions`, and `notifications`.
 * - Propagates cascade purge tombstones for any dependent students/lessons referencing a purged group or student.
 * - Preserves `payments` and `financeTransactions` intact for financial audit integrity.
 */
export function enforcePurgedTombstonesOnWorkspace<T extends WorkspaceMutableState>(
  workspace: T,
  extraPurgedRecords?: PurgedRecordTombstone[]
): T {
  if (!workspace || typeof workspace !== 'object') return workspace;

  const settingsRec = Array.isArray(workspace.settings)
    ? workspace.settings.find(s => s && s.id === 'singleton_teacher_settings')
    : undefined;

  let mergedRec = mergeRecentlyDeleted(workspace.recentlyDeleted, settingsRec?.recentlyDeleted);
  if (Array.isArray(extraPurgedRecords) && extraPurgedRecords.length > 0) {
    mergedRec = mergeRecentlyDeleted(mergedRec, {
      students: [],
      groups: [],
      lessons: [],
      purgedRecords: extraPurgedRecords
    });
  }

  const nowStr = new Date().toISOString();
  const nowMs = Date.now();
  const initialPurged = mergedRec.purgedRecords || [];

  const purgedGroupIds = new Set<string>();
  const purgedStudentIds = new Set<string>();
  const purgedLessonIds = new Set<string>();
  // R21-sync: purge time per parent id — a child explicitly restored
  // AFTER its parent's purge must not be re-tombstoned by the cascade
  // derivation below with purgedAt=now (that fresh tombstone then beat
  // the restore forever, the Judy loop for students/lessons).
  const parentPurgedTimeById = new Map<string, number>();
  let maxRev = 1;

  for (const p of initialPurged) {
    if (!p || !p.id) continue;
    const pid = p.id.trim();
    if (p.type === 'group') purgedGroupIds.add(pid);
    if (p.type === 'student') purgedStudentIds.add(pid);
    if (p.type === 'lesson') purgedLessonIds.add(pid);
    if (p.type === 'group' || p.type === 'student') {
      const t = Math.max(parseTimestampMs(p.purgedAt), parseTimestampMs(p.updatedAt));
      parentPurgedTimeById.set(pid, Math.max(parentPurgedTimeById.get(pid) || 0, t));
    }
    if (typeof p.originRevision === 'number' && Number.isFinite(p.originRevision) && p.originRevision > maxRev) {
      maxRev = Math.floor(p.originRevision);
    }
  }

  // CROSS A: a parent that survived its purge via restoredAt is
  // alive, so its UNSTAMPED children must not be cascade-derived /
  // swept either (team08 only exempted notes/homework/etc., while
  // students/lessons of a restored group were re-tombstoned now).
  const ownPurgedTime = (kind: string, id: string): number => {
    let t = 0;
    for (const p of initialPurged) {
      if (p && p.id && p.id.trim() === id && tombstoneMatchesEntityKind(p.type, kind)) {
        t = Math.max(t, parseTimestampMs(p.purgedAt), parseTimestampMs(p.updatedAt), 1);
      }
    }
    return t;
  };
  const restoredSurviving = (arr: any[] | undefined, kind: string): Set<string> => new Set(
    (Array.isArray(arr) ? arr : [])
      .filter((x: any) => x && x.id && isExplicitlyRestoredAfterPurge(x, ownPurgedTime(kind, String(x.id).trim())))
      .map((x: any) => String(x.id).trim())
  );
  const survivingRestoredGroupIds = restoredSurviving(workspace.groups as any[], 'group');
  const survivingRestoredStudentIds = restoredSurviving(workspace.students as any[], 'student');
  // A student with no unbeaten own tombstone under a restored group
  // survives with it, so their lessons are not cascade fodder.
  for (const st of (Array.isArray(workspace.students) ? workspace.students : [])) {
    if (!st || !st.id) continue;
    const grpId = (st.groupId || st.archivedGroupId || '').trim();
    if (grpId && survivingRestoredGroupIds.has(grpId)
      && !purgedStudentIds.has(st.id.trim())) {
      survivingRestoredStudentIds.add(st.id.trim());
    }
  }

  const derivedTombstones: PurgedRecordTombstone[] = [];

  // Discover any active/soft-deleted students belonging to a purged group so they also get explicit tombstones
  const allStudentsToInspect: Student[] = [
    ...(Array.isArray(workspace.students) ? workspace.students : []),
    ...(Array.isArray(mergedRec.students) ? mergedRec.students.map(d => d.item) : [])
  ];
  for (const st of allStudentsToInspect) {
    if (!st || !st.id) continue;
    const sid = st.id.trim();
    const grpId = (st.groupId || st.archivedGroupId || '').trim();
    if (grpId && purgedGroupIds.has(grpId) && !survivingRestoredGroupIds.has(grpId) && !purgedStudentIds.has(sid)
      && !isExplicitlyRestoredAfterPurge(st, parentPurgedTimeById.get(grpId) || 0)) {
      purgedStudentIds.add(sid);
      derivedTombstones.push({
        id: sid,
        type: 'student',
        purgedAt: nowStr,
        updatedAt: nowMs,
        originRevision: maxRev
      });
    }
  }

  // Discover any active/soft-deleted lessons belonging to a purged group or purged student so they also get explicit tombstones
  const allLessonsToInspect: Lesson[] = [
    ...(Array.isArray(workspace.lessons) ? workspace.lessons : []),
    ...(Array.isArray(mergedRec.lessons) ? mergedRec.lessons.map(d => d.item) : [])
  ];
  for (const les of allLessonsToInspect) {
    if (!les || !les.id) continue;
    const lid = les.id.trim();
    const grpId = (les.groupId || '').trim();
    const stId = (les.studentId || '').trim();
    const parentPurgeTime = Math.max(
      grpId ? (parentPurgedTimeById.get(grpId) || 0) : 0,
      stId ? (parentPurgedTimeById.get(stId) || 0) : 0
    );
    if (((grpId && purgedGroupIds.has(grpId) && !survivingRestoredGroupIds.has(grpId))
      || (stId && purgedStudentIds.has(stId) && !survivingRestoredStudentIds.has(stId))) && !purgedLessonIds.has(lid)
      && !isExplicitlyRestoredAfterPurge(les, parentPurgeTime)) {
      purgedLessonIds.add(lid);
      derivedTombstones.push({
        id: lid,
        type: 'lesson',
        purgedAt: nowStr,
        updatedAt: nowMs,
        originRevision: maxRev
      });
    }
  }

  if (derivedTombstones.length > 0) {
    mergedRec = mergeRecentlyDeleted(mergedRec, {
      students: [],
      groups: [],
      lessons: [],
      purgedRecords: derivedTombstones
    });
  }

  const finalPurged = mergedRec.purgedRecords || [];
  // R21-sync: tombstones are typed (R13-54) — the old untyped id set
  // purged ANY collection whose id collided with a tombstone of a
  // different kind (a purged lesson X deleted student X here, while
  // mergeEntities correctly kept it), and restoredAt only saved
  // lessons. One typed predicate for every collection: a record is
  // swept only by a tombstone matching its kind (unknown types still
  // fail closed by id), and an explicit restore after that purge wins.
  const purgedTimeFor = (kind: string, id: string): number => {
    let t = 0;
    for (const p of finalPurged) {
      if (p && p.id && p.id.trim() === id && tombstoneMatchesEntityKind(p.type, kind)) {
        t = Math.max(t, parseTimestampMs(p.purgedAt), parseTimestampMs(p.updatedAt), 1);
      }
    }
    return t;
  };
  const isOwnPurged = (item: any, kind: string): boolean => {
    if (!item || !item.id) return false;
    const t = purgedTimeFor(kind, String(item.id).trim());
    return t > 0 && !isExplicitlyRestoredAfterPurge(item, t);
  };

  if (Array.isArray(workspace.groups)) {
    workspace.groups = workspace.groups.filter(g => g && g.id && !isOwnPurged(g, 'group'));
  }

  if (Array.isArray(workspace.students)) {
    workspace.students = workspace.students.filter(s => {
      if (!s || !s.id) return false;
      const sid = s.id.trim();
      const grpId = (s.groupId || s.archivedGroupId || '').trim();
      return !isOwnPurged(s, 'student') && (!grpId || !purgedGroupIds.has(grpId)
        || survivingRestoredGroupIds.has(grpId)
        || isExplicitlyRestoredAfterPurge(s, parentPurgedTimeById.get(grpId) || 0));
    });
  }

  const lessonPurgedTimeById = new Map<string, number>();
  for (const p of finalPurged) {
    if (p && p.id && p.type === 'lesson') {
      const pid = p.id.trim();
      lessonPurgedTimeById.set(pid, Math.max(lessonPurgedTimeById.get(pid) || 0, parseTimestampMs(p.purgedAt), parseTimestampMs(p.updatedAt)));
    }
  }
  if (Array.isArray(workspace.lessons)) {
    workspace.lessons = workspace.lessons.filter(l => {
      if (!l || !l.id) return false;
      const lid = l.id.trim();
      const grpId = (l.groupId || '').trim();
      const stId = (l.studentId || '').trim();
      const parentPurgeTime = Math.max(
        grpId ? (parentPurgedTimeById.get(grpId) || 0) : 0,
        stId ? (parentPurgedTimeById.get(stId) || 0) : 0
      );
      const restoredWins = isExplicitlyRestoredAfterPurge(l, Math.max(lessonPurgedTimeById.get(lid) || 0, parentPurgeTime));
      const parentSurvives = (grpId && survivingRestoredGroupIds.has(grpId))
        || (stId && survivingRestoredStudentIds.has(stId));
      return (
        !isOwnPurged(l, 'lesson') &&
        (restoredWins || parentSurvives || ((!grpId || !purgedGroupIds.has(grpId)) && (!stId || !purgedStudentIds.has(stId))))
      );
    });
  }

  // R21-sync: a parent that survived via restoredAt is alive — its
  // children (notes/homework/notifications/...) must not be cascade-
  // swept by the parent's old tombstone.
  const survivingGroupIds = new Set((Array.isArray(workspace.groups) ? workspace.groups : []).map(g => g.id.trim()));
  const survivingStudentIds = new Set((Array.isArray(workspace.students) ? workspace.students : []).map(x => x.id.trim()));
  const survivingLessonIds = new Set((Array.isArray(workspace.lessons) ? workspace.lessons : []).map(x => x.id.trim()));
  const cascadeDead = (id: string, purged: Set<string>, surviving: Set<string>): boolean =>
    Boolean(id) && purged.has(id) && !surviving.has(id);

  if (Array.isArray(workspace.schoolNotes)) {
    workspace.schoolNotes = workspace.schoolNotes.filter(n => {
      if (!n || !n.id) return false;
      const stId = (n.studentId || '').trim();
      const lesId = (n.lessonId || '').trim();
      return !isOwnPurged(n, 'schoolNotes') && !cascadeDead(stId, purgedStudentIds, survivingStudentIds) && !cascadeDead(lesId, purgedLessonIds, survivingLessonIds);
    });
  }

  const purgedAssignmentIds = new Set(
    finalPurged
      .filter(p => p && p.id && (p.type === 'homeworkAssignments' || p.type === 'homeworkAssignment'))
      .map(p => p.id.trim())
  );

  if (Array.isArray(workspace.homeworkAssignments)) {
    workspace.homeworkAssignments = workspace.homeworkAssignments.filter((hw: any) => {
      if (!hw || !hw.id) return false;
      const hwId = String(hw.id).trim();
      const grpId = (hw.groupId || '').trim();
      const stId = (hw.studentId || '').trim();
      const lesId = (hw.lessonId || '').trim();
      return (
        !isOwnPurged(hw, 'homeworkAssignments') &&
        !cascadeDead(grpId, purgedGroupIds, survivingGroupIds) &&
        !cascadeDead(stId, purgedStudentIds, survivingStudentIds) &&
        !cascadeDead(lesId, purgedLessonIds, survivingLessonIds)
      );
    });
  }

  // CROSS A: a restored/surviving assignment keeps its submissions
  // (the cascade check only knew the assignment tombstone).
  const survivingAssignmentIds = new Set(
    (Array.isArray(workspace.homeworkAssignments) ? workspace.homeworkAssignments : [])
      .filter((x: any) => x && x.id).map((x: any) => String(x.id).trim())
  );
  if (Array.isArray(workspace.homeworkSubmissions)) {
    workspace.homeworkSubmissions = workspace.homeworkSubmissions.filter((sub: any) => {
      if (!sub || !sub.id) return false;
      const subId = String(sub.id).trim();
      const assignId = (sub.assignmentId || '').trim();
      const grpId = (sub.groupId || '').trim();
      const stId = (sub.studentId || '').trim();
      const lesId = (sub.lessonId || '').trim();
      return (
        !isOwnPurged(sub, 'homeworkSubmissions') &&
        !cascadeDead(assignId, purgedAssignmentIds, survivingAssignmentIds) &&
        !cascadeDead(grpId, purgedGroupIds, survivingGroupIds) &&
        !cascadeDead(stId, purgedStudentIds, survivingStudentIds) &&
        !cascadeDead(lesId, purgedLessonIds, survivingLessonIds)
      );
    });
  }

  if (Array.isArray(workspace.certificates)) {
    workspace.certificates = workspace.certificates.filter((c: any) => c && c.id && !isOwnPurged(c, 'certificate'));
  }
  if (Array.isArray(workspace.hodStudents)) {
    workspace.hodStudents = workspace.hodStudents.filter((s: any) => s && s.id && !isOwnPurged(s, 'hodStudents'));
  }
  if (Array.isArray(workspace.hodComplaints)) {
    workspace.hodComplaints = workspace.hodComplaints.filter((c: any) => c && c.id && !isOwnPurged(c, 'hodComplaints'));
  }
  if (Array.isArray(workspace.hodActionPlans)) {
    workspace.hodActionPlans = workspace.hodActionPlans.filter((p: any) => p && p.id && !isOwnPurged(p, 'hodActionPlans'));
  }
  if (Array.isArray(workspace.hodVisits)) {
    workspace.hodVisits = workspace.hodVisits.filter((v: any) => v && v.id && !isOwnPurged(v, 'hodVisits'));
  }
  if (Array.isArray(workspace.customAiBackgrounds)) {
    workspace.customAiBackgrounds = workspace.customAiBackgrounds.filter((b: any) => b && b.id && !isOwnPurged(b, 'customAiBackgrounds'));
  }
  if (Array.isArray(workspace.lernstudioSets)) {
    workspace.lernstudioSets = workspace.lernstudioSets.filter((s: any) => {
      if (!s || !s.id) return false;
      const sid = String(s.id).trim();
      return !isOwnPurged(s, 'lernstudioSets');
    });
  }
  if (Array.isArray(workspace.groupWeeklySessions)) {
    workspace.groupWeeklySessions = workspace.groupWeeklySessions.filter((s: any) => {
      if (!s || !s.id) return false;
      const sid = String(s.id).trim();
      const gid = (s.groupId || '').trim();
      return !isOwnPurged(s, 'groupWeeklySessions') && !cascadeDead(gid, purgedGroupIds, survivingGroupIds);
    });
  }
  if (Array.isArray(workspace.zoomMeetingRecords)) {
    workspace.zoomMeetingRecords = workspace.zoomMeetingRecords.filter((r: any) => {
      if (!r || !r.id) return false;
      const rid = String(r.id).trim();
      const gid = (r.groupId || '').trim();
      return !isOwnPurged(r, 'zoomMeetingRecords') && !cascadeDead(gid, purgedGroupIds, survivingGroupIds);
    });
  }
  if (Array.isArray(workspace.grainRecordingMatches)) {
    workspace.grainRecordingMatches = workspace.grainRecordingMatches.filter((m: any) => {
      if (!m || !m.id) return false;
      const mid = String(m.id).trim();
      const lid = (m.lessonId || '').trim();
      const gid = (m.groupId || '').trim();
      return !isOwnPurged(m, 'grainRecordingMatches') && !cascadeDead(lid, purgedLessonIds, survivingLessonIds) && !cascadeDead(gid, purgedGroupIds, survivingGroupIds);
    });
  }

  if (Array.isArray(workspace.notifications)) {
    workspace.notifications = workspace.notifications.filter(notif => {
      if (!notif || !notif.id) return false;
      const lesId = (notif.lessonId || '').trim();
      return !isOwnPurged(notif, 'notifications') && !cascadeDead(lesId, purgedLessonIds, survivingLessonIds);
    });
  }

  // Reconcile cross-device restorations: if an item in workspace.{students,groups,lessons} is active (!deleted)
  // and has an updatedAt strictly newer than its soft-deletion timestamp in mergedRec, remove the stale trash entry.
  const activeStudentTimes = new Map<string, number>();
  if (Array.isArray(workspace.students)) {
    for (const s of workspace.students) {
      if (s && s.id && !s.deleted) {
        activeStudentTimes.set(s.id.trim(), parseTimestampMs(s.updatedAt));
      }
    }
  }
  const activeGroupTimes = new Map<string, number>();
  if (Array.isArray(workspace.groups)) {
    for (const g of workspace.groups) {
      if (g && g.id && !g.deleted) {
        activeGroupTimes.set(g.id.trim(), parseTimestampMs(g.updatedAt));
      }
    }
  }
  const activeLessonTimes = new Map<string, number>();
  if (Array.isArray(workspace.lessons)) {
    for (const l of workspace.lessons) {
      if (l && l.id && !l.deleted) {
        activeLessonTimes.set(l.id.trim(), parseTimestampMs(l.updatedAt));
      }
    }
  }

  mergedRec = {
    ...mergedRec,
    students: (mergedRec.students || []).filter(entry => {
      if (!entry?.item?.id) return false;
      const activeTs = activeStudentTimes.get(entry.item.id.trim());
      const deletedTs = Math.max(parseTimestampMs(entry.deletedAt), parseTimestampMs((entry.item as any)?.updatedAt));
      return activeTs === undefined || activeTs <= deletedTs;
    }),
    groups: (mergedRec.groups || []).filter(entry => {
      if (!entry?.item?.id) return false;
      const activeTs = activeGroupTimes.get(entry.item.id.trim());
      const deletedTs = Math.max(parseTimestampMs(entry.deletedAt), parseTimestampMs((entry.item as any)?.updatedAt));
      return activeTs === undefined || activeTs <= deletedTs;
    }),
    lessons: (mergedRec.lessons || []).filter(entry => {
      if (!entry?.item?.id) return false;
      const activeTs = activeLessonTimes.get(entry.item.id.trim());
      const deletedTs = Math.max(parseTimestampMs(entry.deletedAt), parseTimestampMs((entry.item as any)?.updatedAt));
      return activeTs === undefined || activeTs <= deletedTs;
    })
  };

  workspace.recentlyDeleted = mergedRec;

  if (Array.isArray(workspace.settings) && workspace.settings.length > 0) {
    workspace.settings = workspace.settings.map(s =>
      s && s.id === 'singleton_teacher_settings'
        ? { ...s, recentlyDeleted: mergedRec }
        : s
    );
  }

  return workspace;
}


/** R21-sync: an EXPLICIT permanent delete / trash-clear is newer
 * teacher intent than any earlier restore — strip restoredAt from the
 * records being purged so the enforce sweep actually removes them
 * (a restored record otherwise survived its own permanent delete
 * whenever the tombstone time did not exceed the restore stamp,
 * e.g. a future-skewed restore clock). Sync-arriving tombstones
 * still lose to restoredAt; only the local explicit purge strips. */
function stripRestoredAtForExplicitPurge<T extends WorkspaceMutableState>(
  workspace: T,
  tombstones: PurgedRecordTombstone[]
): void {
  // CROSS A: typed, per-record — the untyped id set stripped a
  // same-id student/group when a lesson was purged, and one record's
  // future restoredAt future-dated EVERY tombstone in the batch
  // (beating a later legitimate restore of an unrelated record).
  const collectionsFor = (type: string): any[][] => {
    const rec: any = workspace.recentlyDeleted;
    const trash = (key: string) => (rec && Array.isArray(rec[key])
      ? rec[key].map((d: any) => d?.item).filter(Boolean) : []);
    if (type === 'student') return [workspace.students as any[], trash('students')];
    if (type === 'group') return [workspace.groups as any[], trash('groups')];
    if (type === 'lesson') return [workspace.lessons as any[], trash('lessons')];
    return [];
  };
  for (const t of tombstones) {
    const tid = t.id.trim();
    let maxRestoredAt = 0;
    for (const arr of collectionsFor(t.type)) {
      if (!Array.isArray(arr)) continue;
      for (const item of arr) {
        if (item && item.id && String(item.id).trim() === tid) {
          maxRestoredAt = Math.max(maxRestoredAt, parseTimestampMs(item.restoredAt));
          if (item.restoredAt !== undefined) delete item.restoredAt;
        }
      }
    }
    // The tombstone must also beat THIS record's restore stamp
    // wherever a stale copy carrying it travels (sync/backup).
    const tMs = Math.max(parseTimestampMs(t.purgedAt), parseTimestampMs(t.updatedAt));
    if (maxRestoredAt > 0 && maxRestoredAt >= tMs) {
      t.purgedAt = new Date(maxRestoredAt + 1).toISOString();
      t.updatedAt = maxRestoredAt + 1;
    }
  }
}

/**
 * Executes an authoritative permanent deletion on a workspace state object with full cascade integrity.
 * - Creates terminal PurgedRecordTombstone entries for the target item and all dependent students/lessons.
 * - Sweeps active and soft-deleted collections (`groups`, `students`, `lessons`, `recentlyDeleted`, `schoolNotes`, `homeworkAssignments`, `homeworkSubmissions`, `notifications`).
 * - Preserves `payments` and `financeTransactions` intact.
 */
export function executePermanentDeleteOnWorkspace<T extends WorkspaceMutableState>(
  workspace: T,
  type: 'student' | 'group' | 'lesson',
  id: string,
  nextRevision?: number | (() => number),
  nowMsOverride?: number
): { workspace: T; addedTombstones: PurgedRecordTombstone[]; createdTombstones: PurgedRecordTombstone[] } {
  const targetId = (id || '').trim();
  const nowMs = typeof nowMsOverride === 'number' ? nowMsOverride : Date.now();
  const nowStr = new Date(nowMs).toISOString();
  const resolvedRev = typeof nextRevision === 'function' ? nextRevision() : nextRevision;
  const rev = typeof resolvedRev === 'number' && resolvedRev > 0 ? resolvedRev : 1;

  const newTombstones: PurgedRecordTombstone[] = [
    { id: targetId, type, purgedAt: nowStr, updatedAt: nowMs, originRevision: rev }
  ];

  const currentRec = workspace.recentlyDeleted || { students: [], groups: [], lessons: [], purgedRecords: [] };
  const allStudents: Student[] = [
    ...(Array.isArray(workspace.students) ? workspace.students : []),
    ...(Array.isArray(currentRec.students) ? currentRec.students.map(d => d.item) : [])
  ];
  const allLessons: Lesson[] = [
    ...(Array.isArray(workspace.lessons) ? workspace.lessons : []),
    ...(Array.isArray(currentRec.lessons) ? currentRec.lessons.map(d => d.item) : [])
  ];

  if (type === 'group') {
    const cascadedStudentIds = new Set<string>();
    for (const s of allStudents) {
      if (!s || !s.id) continue;
      if (s.groupId === targetId || s.archivedGroupId === targetId) {
        cascadedStudentIds.add(s.id.trim());
        newTombstones.push({
          id: s.id.trim(),
          type: 'student',
          purgedAt: nowStr,
          updatedAt: nowMs,
          originRevision: rev
        });
      }
    }
    for (const l of allLessons) {
      if (!l || !l.id) continue;
      if (l.groupId === targetId || (l.studentId && cascadedStudentIds.has(l.studentId.trim()))) {
        newTombstones.push({
          id: l.id.trim(),
          type: 'lesson',
          purgedAt: nowStr,
          updatedAt: nowMs,
          originRevision: rev
        });
      }
    }
  } else if (type === 'student') {
    for (const l of allLessons) {
      if (!l || !l.id) continue;
      if (l.studentId === targetId) {
        newTombstones.push({
          id: l.id.trim(),
          type: 'lesson',
          purgedAt: nowStr,
          updatedAt: nowMs,
          originRevision: rev
        });
      }
    }
  }

  stripRestoredAtForExplicitPurge(workspace, newTombstones);
  enforcePurgedTombstonesOnWorkspace(workspace, newTombstones);
  return { workspace, addedTombstones: newTombstones, createdTombstones: newTombstones };
}

/**
 * Executes `clearRecentlyDeleted` across a workspace state object, creating terminal tombstones
 * for all items in `recentlyDeleted` plus any cascade children, and sweeping all active/soft-deleted collections.
 */
export function executeClearRecentlyDeletedOnWorkspace<T extends WorkspaceMutableState>(
  workspace: T,
  nextRevision?: number | (() => number),
  nowMsOverride?: number
): { workspace: T; addedTombstones: PurgedRecordTombstone[]; createdTombstones: PurgedRecordTombstone[] } {
  const nowMs = typeof nowMsOverride === 'number' ? nowMsOverride : Date.now();
  const nowStr = new Date(nowMs).toISOString();
  const resolvedRev = typeof nextRevision === 'function' ? nextRevision() : nextRevision;
  const rev = typeof resolvedRev === 'number' && resolvedRev > 0 ? resolvedRev : 1;
  const currentRec = workspace.recentlyDeleted || { students: [], groups: [], lessons: [], purgedRecords: [] };

  const purgedGroupIds = new Set<string>(
    Array.isArray(currentRec.groups) ? currentRec.groups.filter(g => g?.item?.id).map(g => g.item.id.trim()) : []
  );
  const purgedStudentIds = new Set<string>(
    Array.isArray(currentRec.students) ? currentRec.students.filter(s => s?.item?.id).map(s => s.item.id.trim()) : []
  );

  const allStudents: Student[] = [
    ...(Array.isArray(workspace.students) ? workspace.students : []),
    ...(Array.isArray(currentRec.students) ? currentRec.students.map(d => d.item) : [])
  ];
  for (const s of allStudents) {
    if (!s || !s.id) continue;
    const grpId = (s.groupId || s.archivedGroupId || '').trim();
    if (grpId && purgedGroupIds.has(grpId)) {
      purgedStudentIds.add(s.id.trim());
    }
  }

  const purgedLessonIds = new Set<string>(
    Array.isArray(currentRec.lessons) ? currentRec.lessons.filter(l => l?.item?.id).map(l => l.item.id.trim()) : []
  );
  const allLessons: Lesson[] = [
    ...(Array.isArray(workspace.lessons) ? workspace.lessons : []),
    ...(Array.isArray(currentRec.lessons) ? currentRec.lessons.map(d => d.item) : [])
  ];
  for (const l of allLessons) {
    if (!l || !l.id) continue;
    const grpId = (l.groupId || '').trim();
    const stId = (l.studentId || '').trim();
    if ((grpId && purgedGroupIds.has(grpId)) || (stId && purgedStudentIds.has(stId))) {
      purgedLessonIds.add(l.id.trim());
    }
  }

  const newTombstones: PurgedRecordTombstone[] = [
    ...Array.from(purgedGroupIds).map(gid => ({
      id: gid,
      type: 'group' as const,
      purgedAt: nowStr,
      updatedAt: nowMs,
      originRevision: rev
    })),
    ...Array.from(purgedStudentIds).map(sid => ({
      id: sid,
      type: 'student' as const,
      purgedAt: nowStr,
      updatedAt: nowMs,
      originRevision: rev
    })),
    ...Array.from(purgedLessonIds).map(lid => ({
      id: lid,
      type: 'lesson' as const,
      purgedAt: nowStr,
      updatedAt: nowMs,
      originRevision: rev
    }))
  ];

  workspace.recentlyDeleted = {
    students: [],
    groups: [],
    lessons: [],
    purgedRecords: mergePurgedTombstones(currentRec.purgedRecords, newTombstones)
  };

  stripRestoredAtForExplicitPurge(workspace, newTombstones);
  enforcePurgedTombstonesOnWorkspace(workspace, newTombstones);
  return { workspace, addedTombstones: newTombstones, createdTombstones: newTombstones };
}

/**
 * Executes safe restoration of a soft-deleted item from `recentlyDeleted` on a workspace state object.
 * - Strictly refuses to restore any item whose ID (or parent group/student ID) exists in `recentlyDeleted.purgedRecords`.
 * - NEVER removes any tombstone from `purgedRecords`.
 */
export function executeRestoreItemOnWorkspace<T extends WorkspaceMutableState>(
  workspace: T,
  type: 'student' | 'group' | 'lesson',
  id: string,
  wrapMutationFn?: <R extends SyncableRecord>(item: R) => R
): { workspace: T; restored: boolean } {
  const targetId = (id || '').trim();
  const currentRec = workspace.recentlyDeleted || { students: [], groups: [], lessons: [], purgedRecords: [] };
  const purgedList = Array.isArray(currentRec.purgedRecords) ? currentRec.purgedRecords : [];
  // CROSS A: typed — a purged LESSON x must not block restoring
  // student/group x (same rule enforce learned in team08).
  const purgedIdsFor = (kind: string) => new Set<string>(
    purgedList.filter(p => p && p.id && tombstoneMatchesEntityKind(p.type, kind)).map(p => p.id.trim()));
  const purgedIds = purgedIdsFor(type);
  const purgedGroupIds = new Set<string>(purgedList.filter(p => p && p.id && p.type === 'group').map(p => p.id.trim()));
  const purgedStudentIds = new Set<string>(purgedList.filter(p => p && p.id && p.type === 'student').map(p => p.id.trim()));

  // Terminal Purge Rule: if the item itself is permanently purged, restoration is strictly forbidden
  if (purgedIds.has(targetId)) {
    enforcePurgedTombstonesOnWorkspace(workspace);
    return { workspace, restored: false };
  }

  const mutate = <R extends SyncableRecord>(item: R): R => {
    // R21-sync: every explicit restore stamps restoredAt (students and
    // groups too, not only lessons) so a later purge sweep / sync
    // honours the restore instead of re-deleting the record.
    const restoredAt = Date.now();
    if (wrapMutationFn) {
      const wrapped = wrapMutationFn({ ...item, deleted: false, deletedAt: undefined, restoredAt } as R);
      return { ...wrapped, deleted: false, deletedAt: undefined, restoredAt: (wrapped as any).restoredAt || restoredAt };
    }
    return {
      ...item,
      deleted: false,
      deletedAt: undefined,
      restoredAt,
      updatedAt: Date.now(),
      version: ((item as any).version || 1) + 1,
      originRevision: (item.originRevision || 1) + 1
    };
  };

  if (type === 'student') {
    const target = (currentRec.students || []).find(d => d?.item?.id === targetId);
    if (!target) return { workspace, restored: false };
    const parentGrp = (target.item.groupId || target.item.archivedGroupId || '').trim();
    if (parentGrp && purgedGroupIds.has(parentGrp)) {
      return { workspace, restored: false };
    }

    const restoredStudent = mutate({ ...target.item, deleted: false } as Student);
    const prevStudents = Array.isArray(workspace.students) ? workspace.students : [];
    const exists = prevStudents.some(s => s.id === targetId);
    workspace.students = exists
      ? prevStudents.map(s => (s.id === targetId ? restoredStudent : s))
      : [...prevStudents, restoredStudent];

    workspace.recentlyDeleted = {
      ...currentRec,
      students: (currentRec.students || []).filter(d => d?.item?.id !== targetId),
      purgedRecords: purgedList // NEVER remove tombstones from purgedRecords
    };
    return { workspace, restored: true };
  } else if (type === 'group') {
    const target = (currentRec.groups || []).find(d => d?.item?.id === targetId);
    if (!target) return { workspace, restored: false };

    const restoredGroup = mutate({ ...target.item, deleted: false } as Group);
    const prevGroups = Array.isArray(workspace.groups) ? workspace.groups : [];
    const exists = prevGroups.some(g => g.id === targetId);
    workspace.groups = exists
      ? prevGroups.map(g => (g.id === targetId ? restoredGroup : g))
      : [...prevGroups, restoredGroup];

    // Restore linked non-purged soft-deleted students belonging to this group
    const linkedStudents = (currentRec.students || []).filter(
      d => d?.item && (d.item.groupId === targetId || d.item.archivedGroupId === targetId) && !purgedIdsFor('student').has(d.item.id.trim())
    );
    const linkedStudentIds = new Set(linkedStudents.map(d => d.item.id));
    if (linkedStudents.length > 0) {
      const prevStudents = Array.isArray(workspace.students) ? workspace.students : [];
      const existingIds = new Set(prevStudents.map(s => s.id));
      const newlyRestored = linkedStudents
        .filter(d => !existingIds.has(d.item.id))
        .map(d => mutate({ ...d.item, groupId: targetId, deleted: false } as Student));
      workspace.students = [
        ...prevStudents.map(s =>
          linkedStudentIds.has(s.id) ? mutate({ ...s, groupId: targetId, deleted: false } as Student) : s
        ),
        ...newlyRestored
      ];
    }

    // Restore linked non-purged soft-deleted lessons belonging to this group
    const linkedLessons = (currentRec.lessons || []).filter(
      d =>
        d?.item &&
        d.item.groupId === targetId &&
        !purgedIdsFor('lesson').has(d.item.id.trim()) &&
        (!d.item.studentId || !purgedStudentIds.has(d.item.studentId.trim()))
    );
    const linkedLessonIds = new Set(linkedLessons.map(d => d.item.id));
    if (linkedLessons.length > 0) {
      const prevLessons = Array.isArray(workspace.lessons) ? workspace.lessons : [];
      const existingIds = new Set(prevLessons.map(l => l.id));
      const newlyRestored = linkedLessons
        .filter(d => !existingIds.has(d.item.id))
        .map(d => mutate({ ...d.item, deleted: false } as Lesson));
      workspace.lessons = [
        ...prevLessons.map(l => (linkedLessonIds.has(l.id) ? mutate({ ...l, deleted: false } as Lesson) : l)),
        ...newlyRestored
      ];
    }

    workspace.recentlyDeleted = {
      ...currentRec,
      groups: (currentRec.groups || []).filter(d => d?.item?.id !== targetId),
      students: (currentRec.students || []).filter(d => !linkedStudentIds.has(d?.item?.id)),
      lessons: (currentRec.lessons || []).filter(d => !linkedLessonIds.has(d?.item?.id)),
      purgedRecords: purgedList // NEVER remove tombstones from purgedRecords
    };
    return { workspace, restored: true };
  } else if (type === 'lesson') {
    const target = (currentRec.lessons || []).find(d => d?.item?.id === targetId);
    if (!target) return { workspace, restored: false };
    const parentGrp = (target.item.groupId || '').trim();
    const parentSt = (target.item.studentId || '').trim();
    if ((parentGrp && purgedGroupIds.has(parentGrp)) || (parentSt && purgedStudentIds.has(parentSt))) {
      return { workspace, restored: false };
    }

    const restoredLesson = mutate({ ...target.item, deleted: false } as Lesson);
    const prevLessons = Array.isArray(workspace.lessons) ? workspace.lessons : [];
    const exists = prevLessons.some(l => l.id === targetId);
    workspace.lessons = exists
      ? prevLessons.map(l => (l.id === targetId ? restoredLesson : l))
      : [...prevLessons, restoredLesson];

    workspace.recentlyDeleted = {
      ...currentRec,
      lessons: (currentRec.lessons || []).filter(d => d?.item?.id !== targetId),
      purgedRecords: purgedList // NEVER remove tombstones from purgedRecords
    };
    return { workspace, restored: true };
  }

  return { workspace, restored: false };
}

