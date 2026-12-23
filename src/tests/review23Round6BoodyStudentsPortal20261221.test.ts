/**
 * Review23 ROUND6 — Boody + students/portal. NEW findings only,
 * cross-reviewing the round-1..5 fixes. Own file, NOT wired into
 * package.json (integrator wires it).
 * 1) Boody archive/delete student + revoke their portal link in one
 *    request: the same-target conflict filter dropped one of the two
 *    (revoke after archive => archived student's link stayed live;
 *    archive after revoke => student silently stayed active), and the
 *    executor's batchGone guard would have blocked the revoke anyway.
 * 2) Legacy archived:true with status:'active': Boody and sibling
 *    grouping already treated it as archived, but the portal
 *    publisher sweep, force-publish guard, management page, student
 *    profile and StudentsView lists checked status only — so its
 *    snapshot kept publishing behind a live link while Boody called
 *    the student archived. Restore also never cleared the flag.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAssistantSnapshot, parseAssistantReply } from '../utils/aiAssistant';

const snap = buildAssistantSnapshot({
  students: [{ id: 's1', name: 'جودي', groupId: 'g1' }],
  groups: [{ id: 'g1', name: 'Judy' }],
  lessons: [], payments: [], todos: [],
} as any, new Date(2026, 11, 19, 12, 0));
const parse = (actions: any[], q: string) =>
  parseAssistantReply(JSON.stringify({ reply: 'x', actions }), snap, q)
    .actions?.map((a: any) => `${a.type}:${a.op || ''}`);

// 1) Revoke pairs with archive/delete in either order; nothing else does.
assert.deepEqual(parse([
  { type: 'archive_student', studentId: 's1', label: 'x' },
  { type: 'portal_link', op: 'revoke', studentId: 's1', label: 'y' },
], 'أرشف جودي ووقف رابط البوابة بتاعها'),
  ['archive_student:', 'portal_link:revoke'], 'archive + revoke both survive');
assert.deepEqual(parse([
  { type: 'portal_link', op: 'revoke', studentId: 's1', label: 'y' },
  { type: 'delete_student', studentId: 's1', label: 'x' },
], 'وقف رابط بوابة جودي وامسحها'),
  ['portal_link:revoke', 'delete_student:'], 'revoke + delete both survive');
assert.deepEqual(parse([
  { type: 'archive_student', studentId: 's1', label: 'x' },
  { type: 'portal_link', op: 'create', studentId: 's1', label: 'y' },
], 'أرشف جودي واعملها رابط بوابة'),
  ['archive_student:'], 'archive + create still conflicts');
assert.deepEqual(parse([
  { type: 'portal_link', op: 'revoke', studentId: 's1', label: 'y' },
  { type: 'archive_student', studentId: 's1', label: 'x' },
  { type: 'delete_student', studentId: 's1', label: 'z' },
], 'وقف رابط بوابة جودي وأرشفها وامسحها'),
  ['portal_link:revoke', 'archive_student:'],
  'companion pairing is used once — archive+delete never both run');
console.log('ok boody archive/delete + portal revoke companion');

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
{
  const view = read('../components/AiAssistantView.tsx');
  assert.ok(view.includes("!(a.type==='portal_link'&&a.op==='revoke')"),
    'executor batchGone guard exempts portal revoke after archive/delete');
  console.log('ok executor revoke-after-archive');
}

// 2) Legacy archived:true honoured across students/portal surfaces.
{
  const hook = read('../hooks/useParentPortalSnapshotPublisher.ts');
  // Pin updated (R38): isPortalStudentGoneRecord covers deleted +
  // status-archived + legacy archived flag in every spelling,
  // stronger than the three raw comparisons it replaced.
  assert.ok(hook.includes("if (isPortalStudentGoneRecord(student))"),
    'publisher sweep revokes legacy-archived students');
  assert.ok(hook.includes("isPortalStudentGoneRecord(currentStudent)"),
    'mid-pass recheck honours legacy flag');
  const svc = read('../services/parentPortalSnapshotPublisher.ts');
  // Pin updated (Round34): archivedFlag34/goneFlag34 cover every
  // archived/deleted spelling, stronger than archived===true alone.
  assert.ok(svc.includes("if (archivedFlag34(student) || goneFlag34(student))"),
    'force-publish guard honours legacy flag');
  const mgmt = read('../pages/ParentPortalManagementPage.tsx');
  // Stale pins: canonical isLiveActiveRecord/isArchivedRecord
  // (deleted + archived, every spelling incl. legacy flag) — stronger.
  assert.ok(mgmt.includes('filter((s) => isLiveActiveRecord(s))'),
    'management active list excludes legacy-archived');
  assert.ok(mgmt.includes('filter((s) => !isDeletedRecord(s) && isArchivedRecord(s))'),
    'management archived list includes legacy-archived (revoke UI reachable)');
  assert.ok(mgmt.includes('if (!student || !isLiveActiveRecord(student) || !uid)'),
    'management publish guard honours legacy flag');
  const profile = read('../components/StudentProfileModal.tsx');
  assert.ok(profile.includes("isStudentProfilePortalArchived(currentStudent)"), // Round26
    'profile portal section honours legacy flag');
  // Integrator finisher: StudentsView routed through isLiveActiveRecord/
// isArchivedRecord (deleted + status-archived + legacy/boolish archived flags).
const students = read('../components/StudentsView.tsx');
  assert.ok(students.includes("students.filter(s => isLiveActiveRecord(s))"),
    'StudentsView active list excludes legacy-archived');
  assert.ok(students.includes("students.filter(s => isArchivedRecord(s))"),
    'StudentsView archived list includes legacy-archived');
  assert.ok((students.match(/archived: false/g) || []).length >= 2,
    'student and group-batch restore both clear the legacy flag');
  console.log('ok legacy archived:true across students/portal');
}

console.log('review23Round6BoodyStudentsPortal20261221: all passed');
