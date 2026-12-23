/**
 * Student-in-two-groups (2026-12-22): a student has ONE primary group
 * (`groupId` — money/cycle/portal logic stays keyed to it) plus any
 * number of additional groups (`extraGroupIds`) they also attend.
 * Membership checks that mean "is this student in this group" (group
 * rosters, lesson attendance lists, duplicate-name guard) must use
 * studentBelongsToGroup so the second group is real, not decorative.
 */
export interface StudentGroupMembership {
  groupId?: string | null;
  extraGroupIds?: readonly string[] | null;
}

const trimId = (v: unknown): string => String(v ?? '').trim();

/** Clean extra list: trimmed, non-empty, deduped, never the primary. */
export function normalizeExtraGroupIds(
  extra: readonly unknown[] | null | undefined,
  primaryGroupId?: string | null,
): string[] {
  const primary = trimId(primaryGroupId);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of Array.isArray(extra) ? extra : []) {
    const id = trimId(raw);
    if (!id || id === primary || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** All groups the student belongs to, primary first. */
export function getStudentGroupIds(student: StudentGroupMembership | null | undefined): string[] {
  if (!student) return [];
  const primary = trimId(student.groupId);
  return [...(primary ? [primary] : []), ...normalizeExtraGroupIds(student.extraGroupIds, primary)];
}

export function studentBelongsToGroup(
  student: StudentGroupMembership | null | undefined,
  groupId: unknown,
): boolean {
  const gid = trimId(groupId);
  if (!student || !gid) return false;
  return getStudentGroupIds(student).includes(gid);
}

/**
 * Team2 2026-12-22: the student's PRIMARY group is archived/deleted
 * but they still belong to another live group — they must not be
 * archived/unlinked into invisibility with it. Promote the first
 * live extra group to primary; the lost group stays in the extra
 * list so restoring it revives the membership automatically.
 * Returns null when no live extra group remains (the caller then
 * archives/unlinks exactly as before).
 */
export function promoteExtraGroupAfterPrimaryLoss(
  student: StudentGroupMembership | null | undefined,
  losingGroupId: unknown,
  liveGroupIds: ReadonlySet<string> | readonly string[],
): { groupId: string; extraGroupIds: string[] } | null {
  if (!student) return null;
  const losing = trimId(losingGroupId);
  if (!losing || trimId(student.groupId) !== losing) return null;
  const live = liveGroupIds instanceof Set ? liveGroupIds : new Set(liveGroupIds || []);
  const extras = normalizeExtraGroupIds(student.extraGroupIds, losing);
  const promoted = extras.find((id) => id !== losing && live.has(id));
  if (!promoted) return null;
  return {
    groupId: promoted,
    extraGroupIds: normalizeExtraGroupIds([...extras, losing], promoted),
  };
}

/** Toggle one extra group (primary can never be toggled as extra). */
export function toggleExtraGroupId(
  extra: readonly string[] | null | undefined,
  groupId: string,
  primaryGroupId?: string | null,
): string[] {
  const gid = trimId(groupId);
  const current = normalizeExtraGroupIds(extra, primaryGroupId);
  if (!gid || gid === trimId(primaryGroupId)) return current;
  return current.includes(gid) ? current.filter((id) => id !== gid) : [...current, gid];
}
