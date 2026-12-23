import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normalizeParentPortalDto,
  normalizeParentPortalFamilyList
} from '../shared/parentPortalTypes.js';

// Discovery 2026-12-21 (students/portal) — own targeted test, unwired.

const TOKEN = 'AbCdEfGhJkMn';

// 1) Family picker: a nameless child (no snapshot yet / snapshot
// deleted on archive while family cleanup is pending) must not render
// as a blank pickable row; named siblings stay.
{
  const list = normalizeParentPortalFamilyList([
    { studentId: 's1', name: 'Kinda', groupName: 'Kinda and Judy' },
    { studentId: 's2', name: '', groupName: '' },
    { studentId: 's3', name: '', nameAr: 'جودي', groupName: 'Kinda and Judy' },
    { studentId: 's1', name: 'Duplicate', groupName: '' }
  ]);
  assert.deepEqual(list.map((s) => s.studentId), ['s1', 's3']);
  console.log('ok family picker drops nameless child');
}

// 2) Course guest key: never the raw portal token, not even embedded
// in a longer string (it would leak into the course URL).
{
  const base = { student: { name: 'Kinda', groupName: 'Kinda and Judy' } };
  const exact = normalizeParentPortalDto({ ...base, courseGuestKey: TOKEN }, TOKEN);
  assert.equal(exact?.courseGuestKey, undefined);
  const embedded = normalizeParentPortalDto(
    { ...base, courseGuestKey: `x${TOKEN}y` },
    TOKEN
  );
  assert.equal(embedded?.courseGuestKey, undefined);
  const opaque = normalizeParentPortalDto(
    { ...base, courseGuestKey: 's0123456789abcdef0123456789abcdef' },
    TOKEN
  );
  assert.equal(opaque?.courseGuestKey, 's0123456789abcdef0123456789abcdef');
  console.log('ok guest key never carries the raw token');
}

// 3) Source pins for the guard fixes in the teacher surfaces.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

{
  const mgmt = read('../pages/ParentPortalManagementPage.tsx');
  // Sibling-merge publish: archived/deleted skipped, stamp token must
  // actually cover the child (family token only once a merge landed).
  assert.ok(mgmt.includes('familyMergeLanded'), 'merge-landed tracking present');
  assert.ok(
    // Stale pin: canonical isLiveActiveRecord (deleted + archived,
    // every spelling incl. legacy archived:true) — stronger.
    mgmt.includes('if (!student || !isLiveActiveRecord(student)) continue;'),
    'merge publish skips archived/deleted'
  );
  assert.ok(mgmt.includes('const stampToken ='), 'stamp token chosen per child');
  // Create/regenerate pass the student's status into the service guard.
  assert.ok(mgmt.includes('createFor(studentId,'), 'create passes status');
  assert.ok(mgmt.includes('regenerateFor(studentId,'), 'regenerate passes status');
  assert.ok(mgmt.includes('createFor(s.id, currentStudent(s.id)?.status'), 'create-all passes current status (Team30 re-check)');
  console.log('ok management merge publish + status guards');
}

{
  const queue = read('../components/WhatsAppDispatchQueueModal.tsx');
  assert.ok(
    // Round33 pin reconciliation: the guard moved behind
    // isDispatchQueueStudentLive/isGone26 — STRONGER than the old
    // inline deleted/status/archived===true check: variant flags
    // ('yes'/'on'/'1'/نعم), isDeleted/isArchived, deletedAt/
    // archivedAt stamps, Arabic status (مؤرشف/محذوف), deleted:'false'
    // stays live, and the student lookup trims padded ids.
    queue.includes('if (known && !isDispatchQueueStudentLive(known)) return null;')
      && queue.includes('flag26(e.deleted) || flag26(e.isDeleted)')
      && queue.includes("['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok26(e.status))")
      && queue.includes('trimId26(s.id) === trimId26(studentId)'),
    'dispatch resolver nulls archived/deleted portal token'
  );
  console.log('ok dispatch archived guard');
}

{
  const profile = read('../components/StudentProfileModal.tsx');
  assert.ok(
    // Round33 pin reconciliation: opts hoisted to portalGuardOpts —
    // STRONGER: effective archived (variant flags/stamps/Arabic
    // status) forces studentStatus 'archived', variant deleted via
    // isDeleted26, and create/regenerate early-return when
    // portalArchived before any token call.
    profile.includes('createParentPortalToken(currentStudent.id, portalGuardOpts)')
      && profile.includes("studentStatus: wasArchived ? 'archived' : currentStudent.status")
      && profile.includes('studentDeleted: isDeleted26(currentStudent)')
      && profile.includes('studentArchived: wasArchived')
      && profile.includes('if (portalArchived) return;'),
    'profile create passes status+deleted+archived'
  );
  assert.ok(
    profile.includes('regenerateParentPortalToken(currentStudent.id, portalGuardOpts)'),
    'profile regenerate passes status'
  );
  assert.ok(
    // Integrator: effective-archived wasArchived replaces status-only.
    profile.includes("if (!wasArchived && editStatus === 'archived')"),
    'edit-form archive arms the revoke-retry sweep'
  );
  console.log('ok profile status + archive republish');
}

{
  const add = read('../components/AddStudentModal.tsx');
  assert.ok(add.includes('draft.gender'), 'draft restores gender');
  assert.ok(add.includes('gender, hasManualGender,'), 'draft saves gender');
  assert.ok(add.includes('draftTouchedRef'), 'typing before draft load is not overwritten');
  console.log('ok add-student draft gender/race');
}

console.log('studentsPortalDiscovery20261221: all passed');
