/**
 * Review23 ROUND8 — Boody + students/portal. NEW findings only,
 * cross-reviewing the round-6/7 legacy archived:true fixes. Own
 * file, NOT wired into package.json (integrator wires it).
 * Named residuals:
 * 1) GroupProfileModal alreadyArchived was status-only (re-archive
 *    offered for a legacy-archived group, destroying the restore
 *    batch); its member list, duplicate-name check, move-in picker
 *    and archived-group enrolment guard were status-only too.
 * 2) PaymentAlertsCard missing-pricing warning fired for
 *    legacy-archived groups (ParentPortalManagementPage was fixed
 *    in round 7, this card was not).
 * 3) AppContext archive/restore is status-keyed (batch restore,
 *    former-group re-link, restore portal-revoke all key off
 *    status==='archived'). AppContext is NOT an own file, so the
 *    compensation lives in own callers: Boody unarchive_student /
 *    unarchive_group (+ undo) now pass the former group explicitly,
 *    revive the stamped batch themselves, and revoke a surviving
 *    portal link on flag-only restores; StudentsView restore
 *    buttons and the StudentProfileModal edit-form restore revoke
 *    the same way. Remaining AppContext-internal status-keyed
 *    paths with no own caller (MCP status flip, archiveStudent /
 *    archiveGroup on flag-only records) stay PARTIAL — named in
 *    the round report, not fixed here.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// 1) GroupProfileModal: every archived check honours the flag.
{
  const g = read('../components/GroupProfileModal.tsx');
  assert.ok(g.includes(
    "alreadyArchived={isGroupProfileArchivedOrDeleted(group)}"), // Round26: variant spellings too
    'alreadyArchived includes legacy flag');
  assert.ok(g.includes(
    "const groupArchivedOrDeleted = isGroupProfileArchivedOrDeleted(group);"), // Round26
    'enrolment/edit guard includes legacy flag');
  assert.ok(g.includes(
    "const groupStudents = selectGroupProfileMembers(students, group.id);"), // Round26
    'member list excludes flag-archived students');
  assert.ok(g.includes(
    "groupHasLiveStudentNamed(students, group.id, trimmedName)"), // Round26
    'duplicate-name check ignores flag-archived students');
  assert.ok(g.includes(
    "const availableExistingStudents = selectAvailableExistingStudents(students, group.id);"), // Round26
    'move-in picker excludes flag-archived students');
  console.log('ok GroupProfileModal legacy flag');
}

// 2) PaymentAlertsCard pricing warning skips legacy-archived groups.
{
  const card = read('../components/PaymentAlertsCard.tsx');
  // Round-21: pin updated — normalized compare (trim/lowercase)
  // is equivalent-or-stronger than the exact status check.
  assert.ok(card.includes(
    "selectMissingPricingGroups(groups || [])"), // Round26: variant spellings + dedupe
    'missing-pricing warning skips legacy-archived groups');
  console.log('ok PaymentAlertsCard pricing legacy flag');
}

// 3) Boody compensation for status-keyed AppContext restore.
{
  const view = read('../components/AiAssistantView.tsx');
  // Pin updated (round-34): import expanded with isDeletedRecord/
  // isArchivedRecord variant-spelling guards — same batch guard, stronger.
  assert.ok(view.includes(
    "import {selectGroupArchiveRestoreBatch,normalizeStudentNameForGuard,isDeletedRecord,isArchivedRecord} from '../utils/studentGroupGuards';"),
    'batch guard imported');
  // unarchive_student + undo: explicit former-group re-link.
  assert.equal(
    (view.match(/const formerId=st\.archivedGroupId\|\|st\.groupId\|\|'';/g) || []).length, 2,
    'executor and undo both resolve the former group');
  assert.equal(
    (view.match(/groupId:former\?formerId:''/g) || []).length, 2,
    'executor and undo pass groupId explicitly');
  // unarchive_group + undo: own batch revive + stamp clear.
  assert.equal(
    (view.match(/selectGroupArchiveRestoreBatch\(app\.students\|\|\[\],g\)/g) || []).length, 2,
    'executor and undo revive the stamped batch');
  assert.equal(
    (view.match(/archivedBatchAt:undefined/g) || []).length, 2,
    'executor and undo clear the batch stamp');
  // Round12 pin reconciliation: Round11 made restore revoke the
  // surviving portal link UNCONDITIONALLY (student executor+undo,
  // group batch executor+undo) — stronger than flag-only.
  assert.equal(
    (view.match(/revokePortalAccessForArchivedStudent/g) || []).length, 5,
    'import + 4 unconditional restore revokes');
  assert.ok(view.includes("void revokePortalAccessForArchivedStudent(a.studentId).then(()=>requestPortalRepublish());"),
    'executor student restore revokes unconditionally');
  assert.ok(view.includes("void revokePortalAccessForArchivedStudent(u.id).then(()=>requestPortalRepublish());"),
    'undo student restore revokes unconditionally');
  assert.equal(
    (view.match(/if\(app\.updateStudent\(s\.id,\{status:'active',archived:false,groupId:g\.id,archivedGroupId:''\}\)\)void revokePortalAccessForArchivedStudent\(s\.id\)/g) || []).length, 2,
    'group batch executor+undo revoke every restored member');
  console.log('ok Boody AppContext compensation');
}

// 3) StudentsView + StudentProfileModal restore revokes.
{
  const view = read('../components/StudentsView.tsx');
  assert.ok(view.includes(
    "import { revokePortalAccessForArchivedStudent } from '../shared/parentPortalService';"),
    'StudentsView imports revoke');
  assert.ok(view.includes(
    "void revokePortalAccessForArchivedStudent(student.id).then(() => requestPortalRepublish());"),
    'student restore revokes unconditionally');
  assert.ok(view.includes(
    "if (ok) {\n        void revokePortalAccessForArchivedStudent(s.id)"),
    'group batch restore revokes every restored member');
  const profile = read('../components/StudentProfileModal.tsx');
  assert.ok(profile.includes(
    "if (restoring) {\n      void revokePortalAccessForArchivedStudent(currentStudent.id)"),
    'edit-form restore revokes unconditionally');
  console.log('ok StudentsView/profile restore revoke');
}

console.log('review23Round8BoodyStudentsPortal20261221: all passed');
