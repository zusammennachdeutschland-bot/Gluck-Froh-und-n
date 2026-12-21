// Review20 pass11 (students/groups): shared pure guards so move /
// add-existing / restore paths enforce the same duplicate-name-in-group
// invariant add + rename already enforced, and group archive/delete
// restore only revives the batch that operation actually took.
// Names are compared whole — never merged by first name; same name in
// a different group is a different student. Discovery A3 2026-12-21:
// comparison uses the existing uniqueness normalizer (Arabic letter
// variants أ/ا, ة/ه, ى/ي, diacritics, repeated spaces), so the same
// full name respelled cannot slip in as a second ambiguous student
// in the same group — distinct full names (the three Judys) still
// never collide.

import { normalizeStudentNameForUniqueness } from './nameUtils.js'; // Round33: server graph (parentPortalToken) NodeNext

export interface GuardStudent {
  id: string;
  name?: string;
  groupId?: string;
  status?: string;
  /** Legacy archived marker (round-6/7): archived:true with status
   *  'active'/unset is archived everywhere. */
  archived?: boolean;
  deleted?: boolean;
  isDeleted?: boolean;
  isArchived?: boolean;
  deletedAt?: number | string;
  archivedGroupId?: string;
  archivedWithGroupId?: string;
  archivedWithGroupAt?: number | string;
}

export const normalizeStudentNameForGuard = (name?: string | null): string =>
  normalizeStudentNameForUniqueness(name);

/**
 * A WhatsApp username exactly as typed (optional leading @, then only
 * letters/digits/dot/underscore). Anything else — spaces, punctuation
 * — must be rejected, never silently cleaned into a DIFFERENT
 * username that may belong to someone else (Discovery A3 2026-12-21:
 * "@ahmed.ali!" used to save as "@ahmed.ali", "ahmed ali" as
 * "@ahmedali").
 */
export function isStrictWhatsAppUsernameInput(raw?: string | null): boolean {
  const trimmed = (raw || '').trim();
  return /^@?[A-Za-z0-9._]+$/.test(trimmed);
}

// R23R23: variant flag spellings (archived:'true', status:' Archived ',
// isDeleted/deletedAt) leaked into active lists, while deleted:'false'
// (truthy string) hid live students/groups. One shared reading.
const boolishGuard = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
const normGuard = (v: unknown): string => typeof v === 'string' ? v.trim().toLowerCase() : '';
export function isDeletedRecord(x: any): boolean {
  return !!x && (boolishGuard(x.deleted) || boolishGuard(x.isDeleted)
    || (typeof x.deletedAt === 'number' && x.deletedAt > 0)
    || (typeof x.deletedAt === 'string' && x.deletedAt.trim() !== ''
      && !['0', 'false', 'null', 'no', 'لا'].includes(x.deletedAt.trim().toLowerCase())) // R33 'no' stamp live
    || ['deleted', 'محذوف'].includes(normGuard(x.status)));
}
export function isArchivedRecord(x: any): boolean {
  return !!x && !isDeletedRecord(x)
    && (['archived', 'مؤرشف'].includes(normGuard(x.status)) || boolishGuard(x.archived) || boolishGuard(x.isArchived)
      || (typeof x.archivedAt === 'number' && x.archivedAt > 0)
      || (typeof x.archivedAt === 'string' && x.archivedAt.trim() !== ''
        && !['0', 'false', 'null', 'no', 'لا'].includes(x.archivedAt.trim().toLowerCase()))); // R32 archivedAt/Arabic, R33 لا
}
// Round-7: legacy archived:true is not live-active — it must not
// block a duplicate name nor move as if active.
export function isLiveActiveRecord(x: any): boolean {
  return !!x && !isDeletedRecord(x) && !isArchivedRecord(x);
}
const isLiveActive = (s: GuardStudent): boolean => isLiveActiveRecord(s);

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
  // R33: padded ids (' g1 ', ' s1 ') slipped the collision check —
  // a second same-name student landed in the same group.
  const excluded = new Set([...excludeIds].map((id) => String(id || '').trim()));
  return (students || []).find(
    (s) =>
      isLiveActive(s) &&
      !excluded.has(String(s.id || '').trim()) &&
      String(s.groupId || '').trim() === String(groupId || '').trim() &&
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
  const moving = new Set(movingIds.map((id) => String(id || '').trim())); // R33 padded
  const seenMovingNames = new Map<string, GuardStudent>();
  for (const id of movingIds) {
    const student = all.find((s) => String(s.id || '').trim() === String(id || '').trim());
    if (!student || !isLiveActive(student)) continue;
    if (String(student.groupId || '').trim() === String(targetGroupId || '').trim()) continue;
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
  // Round-7: a batch member carrying only the legacy archived:true
  // flag (status 'active') is still part of the batch to revive;
  // restore payloads clear the flag (archived:false).
  // R33: padded archivedGroupId stranded the batch archived forever.
  const gid = String(group.id || '').trim();
  const archived = (students || []).filter(
    (s) => isArchivedRecord(s) && String(s.archivedGroupId || '').trim() === gid // R23R23 variants
  );
  // R23R23: a numeric-string batch stamp is the same stamp.
  // R33: Arabic-Indic digits too ('١٧٦٦…').
  const stamp = (v: unknown): number => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v !== 'string' || !v.trim()) return 0;
    const digits = v.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
    return Number.isFinite(Number(digits)) ? Number(digits) : 0;
  };
  if (!stamp(group.archivedBatchAt)) return archived;
  return archived.filter(
    (s) => String(s.archivedWithGroupId || '').trim() === gid && stamp(s.archivedWithGroupAt) === stamp(group.archivedBatchAt)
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
