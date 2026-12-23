/**
 * Review23 ROUND7 — Boody + students/portal. NEW findings only,
 * cross-reviewing the round-6 legacy archived:true fix. Own file,
 * NOT wired into package.json (integrator wires it).
 * Round-6 made lists/portal honour archived:true (status 'active'),
 * but residuals still derived archived-ness from status alone:
 * 1) StudentProfileModal edit form showed 'active' for such a
 *    student; restoring sent no status/flag change (never landed),
 *    re-saving as archived re-sent status:'archived' (destroying
 *    the group-restore batch), and archiving/restoring never wrote
 *    the archived flag to match.
 * 2) DeleteConfirmModal alreadyArchived at both callers
 *    (StudentsView student+group, StudentProfileModal) was
 *    status-only, so the re-archive option stayed offered.
 * 3) studentGroupGuards isLiveActive counted archived:true as
 *    live-active (blocked duplicate names, moved as active) and
 *    selectGroupArchiveRestoreBatch dropped flag-only batch
 *    members, stranding them on group restore.
 * 4) Group-side StudentsView active/archived lists and group
 *    restore ignored the flag (restore never cleared it), and
 *    ParentPortalManagementPage warned about missing pricing on
 *    legacy-archived groups.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  findDuplicateNameInGroup,
  findMoveDuplicateConflict,
  selectGroupArchiveRestoreBatch,
} from '../utils/studentGroupGuards';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// 3) Guards: legacy archived:true is not live-active.
{
  const legacy = { id: 's1', name: 'Judy Mahmoud', groupId: 'g1', status: 'active', archived: true };
  const live = { id: 's2', name: 'Judy Mahmoud', groupId: 'g1', status: 'active' };
  assert.equal(findDuplicateNameInGroup([legacy], 'Judy Mahmoud', 'g1'), undefined,
    'archived:true student does not block the name in the group');
  assert.equal(findDuplicateNameInGroup([legacy, live], 'Judy Mahmoud', 'g1')?.id, 's2',
    'live same-name student still blocks');
  assert.equal(
    findMoveDuplicateConflict([legacy, { ...live, groupId: 'g2' }], ['s1'], 'g2'),
    null, 'archived:true mover is skipped, not moved as active');
  console.log('ok guards isLiveActive legacy flag');
}

// 3) Restore batch: flag-only batch members revive; individually
// archived (no stamp / other batch) stay archived.
{
  const group = { id: 'g1', archivedBatchAt: 123 };
  const batch = selectGroupArchiveRestoreBatch([
    { id: 'a', status: 'archived', archivedGroupId: 'g1', archivedWithGroupId: 'g1', archivedWithGroupAt: 123 },
    { id: 'b', status: 'active', archived: true, archivedGroupId: 'g1', archivedWithGroupId: 'g1', archivedWithGroupAt: 123 },
    { id: 'c', status: 'active', archived: true, archivedGroupId: 'g1' },
    { id: 'd', status: 'active', archived: true, archivedGroupId: 'g1', archivedWithGroupId: 'g1', archivedWithGroupAt: 999 },
    { id: 'e', status: 'active', archivedGroupId: 'g1', archivedWithGroupId: 'g1', archivedWithGroupAt: 123 },
    { id: 'f', status: 'active', archived: true, deleted: true, archivedGroupId: 'g1', archivedWithGroupId: 'g1', archivedWithGroupAt: 123 },
  ], group).map((s) => s.id);
  assert.deepEqual(batch, ['a', 'b'],
    'status-archived and flag-only batch members revive; unstamped/other-batch/live/deleted do not');
  const legacyGroupBatch = selectGroupArchiveRestoreBatch([
    { id: 'b', status: 'active', archived: true, archivedGroupId: 'g1' },
  ], { id: 'g1' }).map((s) => s.id);
  assert.deepEqual(legacyGroupBatch, ['b'],
    'pre-stamp legacy group fallback also revives flag-only members');
  console.log('ok guards restore batch legacy flag');
}

// 1+2) StudentProfileModal derives wasArchived and writes the flag.
{
  const profile = read('../components/StudentProfileModal.tsx');
  assert.ok(profile.includes(
    "const wasArchived = isStudentProfileArchived(currentStudent);"), // Round26: variant spellings too
    'wasArchived includes legacy flag');
  assert.ok(profile.includes("useState<'active' | 'archived'>(initialEditStatus)"),
    'editStatus initialised from effective archived state');
  assert.ok((profile.match(/setEditStatus\(initialEditStatus\)/g) || []).length >= 3,
    'form sync, reset and revert all use effective status');
  assert.ok(profile.includes('const restoring = wasArchived && editStatus === \'active\';'),
    'restore transition measured from effective state');
  assert.ok((profile.match(/\.\.\.\(wasArchived && editStatus === 'archived'/g) || []).length === 2,
    'unchanged-archived (either marker) omits groupId/archivedGroupId writes');
  assert.ok(profile.includes('...(editStatus !== initialEditStatus ? { status: editStatus } : {}),'),
    'status sent on effective transition only (restore of flag-only student lands; no batch-destroying re-archive)');
  assert.ok(profile.includes('...({ archived: editStatus === \'archived\' } as any),'),
    'payload writes archived flag to match editStatus');
  assert.ok(profile.includes('if (!wasArchived && editStatus === \'archived\')'),
    'portal republish armed on effective archive transition');
  assert.ok(profile.includes('alreadyArchived={wasArchived}'),
    'DeleteConfirmModal caller includes legacy flag');
  assert.ok(!profile.includes("currentStudent.status || 'active'"),
    'no status-only editStatus derivation remains');
  console.log('ok profile wasArchived + payload flag');
}

// Integrator finisher: StudentsView routed through isLiveActiveRecord/
// isArchivedRecord (deleted + status-archived + legacy/boolish archived flags).
// 2+4) StudentsView: delete modal, group lists, group restore.
{
  const view = read('../components/StudentsView.tsx');
  assert.ok(view.includes('return isArchivedRecord(s);'),
    'StudentsView delete modal student alreadyArchived includes flag');
  assert.ok(view.includes('return isArchivedRecord(g);'),
    'StudentsView delete modal group alreadyArchived includes flag');
  assert.ok(view.includes("groups.filter(g => isLiveActiveRecord(g))"),
    'activeGroups excludes legacy-archived groups');
  assert.ok(view.includes("groups.filter(g => isArchivedRecord(g))"),
    'archivedGroups includes legacy-archived groups');
  assert.ok(view.includes("updateGroup(group.id, { status: 'active', archived: false, archivedBatchAt: undefined } as any);"),
    'group restore clears legacy flag');
  assert.ok(view.includes("g.id === student.archivedGroupId && isLiveActiveRecord(g)"),
    'student restore never re-links into a legacy-archived group');
  console.log('ok StudentsView group-side legacy flag');
}

// 4) ParentPortalManagementPage missing-pricing check.
{
  const mgmt = read('../pages/ParentPortalManagementPage.tsx');
  assert.ok(mgmt.includes(
    // Stale pin: canonical isLiveActiveRecord (deleted + archived,
    // every spelling incl. legacy flag) — stronger.
    '(g) => g && isLiveActiveRecord(g) && isGroupMissingPricing(g)'),
    'missing-pricing warning skips legacy-archived groups');
  console.log('ok portal management missing-pricing legacy flag');
}

console.log('review23Round7BoodyStudentsPortal20261221: all passed');
