// Review20 pass11 (students/groups): shared pure guards so move /
// add-existing / restore paths enforce the same duplicate-name-in-group
// invariant add + rename already enforced, and group archive/delete
// restore only revives the batch that operation actually took.
// Names are compared whole (trim + casefold) — never merged by first
// name; same name in a different group is a different student.

export interface GuardStudent {
  id: string;
  name?: string;
  groupId?: string;
  status?: string;
  deleted?: boolean;
  archivedGroupId?: string;
  archivedWithGroupId?: string;
  archivedWithGroupAt?: number;
}

export const normalizeStudentNameForGuard = (name?: string | null): string =>
  (name || '').trim().toLowerCase();

const isLiveActive = (s: GuardStudent): boolean => !s.deleted && s.status !== 'archived';

/** A live, active student (not in `excludeIds`) already carrying `name`
 *  in `groupId`, if any. Archived students do not exist for this check:
 *  they hold no groupId and must not block a name. */
export function findDuplicateNameInGroup<T extends GuardStudent>(
  students: T[] | null | undefined,
  name: string | null | undefined,
  groupId: string,
  excludeIds: ReadonlySet<string> = new Set()
): T | undefined {
  const key = normalizeStudentNameForGuard(name);
  if (!key) return undefined;
  return (students || []).find(
    (s) =>
      isLiveActive(s) &&
      !excludeIds.has(s.id) &&
      (s.groupId || '') === (groupId || '') &&
      normalizeStudentNameForGuard(s.name) === key
  );
}

export interface MoveDuplicateConflict {
  /** The student who would collide. */
  studentId: string;
  studentName: string;
  /** Name of the student already in (or also moving into) the target. */
  conflictName: string;
}

/**
 * First duplicate-name collision a move of `movingIds` into
 * `targetGroupId` would create: against live members already there,
 * and within the moving set itself (two same-name students from
 * different groups bulk-moved together). Students already in the
 * target group are not collisions with themselves/each other beyond
 * what already exists there.
 */
export function findMoveDuplicateConflict(
  students: GuardStudent[] | null | undefined,
  movingIds: string[],
  targetGroupId: string
): MoveDuplicateConflict | null {
  const all = students || [];
  const moving = new Set(movingIds);
  const seenMovingNames = new Map<string, GuardStudent>();
  for (const id of movingIds) {
    const student = all.find((s) => s.id === id);
    if (!student || !isLiveActive(student)) continue;
    if ((student.groupId || '') === (targetGroupId || '')) continue;
    const key = normalizeStudentNameForGuard(student.name);
    if (!key) continue;
    const existing = findDuplicateNameInGroup(all, student.name, targetGroupId, moving);
    if (existing) {
      return { studentId: student.id, studentName: student.name || '', conflictName: existing.name || '' };
    }
    const peer = seenMovingNames.get(key);
    if (peer) {
      return { studentId: student.id, studentName: student.name || '', conflictName: peer.name || '' };
    }
    seenMovingNames.set(key, student);
  }
  return null;
}

/**
 * Students a group-archive restore may revive: only the batch that
 * archive took (stamped archivedWithGroupId/At by archiveGroup).
 * A student archived individually has no stamp (archiveStudent and
 * updateStudent clear it) and stays archived. Legacy groups archived
 * before stamping (no archivedBatchAt on the group) fall back to the
 * old archivedGroupId linkage so their students are not stranded.
 */
export function selectGroupArchiveRestoreBatch<T extends GuardStudent>(
  students: T[] | null | undefined,
  group: { id: string; archivedBatchAt?: number }
): T[] {
  const archived = (students || []).filter(
    (s) => !s.deleted && s.status === 'archived' && s.archivedGroupId === group.id
  );
  if (!group.archivedBatchAt) return archived;
  return archived.filter(
    (s) => s.archivedWithGroupId === group.id && s.archivedWithGroupAt === group.archivedBatchAt
  );
}

export interface TrashBatchEntry {
  cascadeStudentIds?: string[];
  cascadeLessonIds?: string[];
  cascadePaymentIds?: string[];
}

/** True when a group trash entry carries an explicit batch stamp
 *  (cascade delete, or plain delete which stamps an empty student/
 *  payment batch + its future lessons). Legacy entries have none and
 *  restore by linkage as before. */
export function hasTrashBatchStamp(entry: TrashBatchEntry | null | undefined): boolean {
  return Boolean(
    entry &&
      (Array.isArray(entry.cascadeStudentIds) ||
        Array.isArray(entry.cascadeLessonIds) ||
        Array.isArray(entry.cascadePaymentIds))
  );
}

/** Keep only trash entries whose item id is in the stamped batch. */
export function filterTrashBatch<T extends { item: { id: string } }>(
  entries: T[],
  batchIds: string[] | undefined
): T[] {
  const ids = new Set((batchIds || []).map((id) => (id || '').trim()).filter(Boolean));
  return entries.filter((d) => ids.has((d.item.id || '').trim()));
}
