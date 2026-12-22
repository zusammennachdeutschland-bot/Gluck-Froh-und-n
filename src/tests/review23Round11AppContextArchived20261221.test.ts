/**
 * Review23 ROUND11 — AppContext archived sweep. Own file, NOT wired
 * into package.json (integrator wires it).
 * Legacy archived:true with status 'active'/unset = archived =
 * does not exist. AppContext derived archived-ness from status
 * alone at ~50 sites (zoom sync, lesson generation, updateGroup/
 * updateStudent guards + restore, archive/delete/move, trash
 * restore, addLesson choke point, payment rosters), and its
 * archive/restore writes set status without the flag (or cleared
 * neither), so a legacy record could be edited, moved, billed,
 * given lessons, and its portal link could revive on restore.
 * Archive/restore now write BOTH markers; portal revoke fires on
 * archive and on restore (old link never revives).
 * Same sweep for the remaining sites in AiAssistantView /
 * StudentsView / StudentProfileModal (status-keyed restore-revoke
 * compensations), DesktopSidebar, contactsSyncService, nameUtils,
 * reportCardShare and boodyParity (flag-only filters that let
 * status-archived records through).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { englishizeGroupNames, findDuplicateStudentByName } from '../utils/nameUtils';
import { validateParityAction, parityLabel } from '../utils/boodyParity';
import { normalizeRecordedToken } from '../utils/paymentUtils';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const app = read('../context/AppContext.tsx');

// 1) Helper exists and behaves: legacy flag counts, unset = active.
{
  const m = app.match(/const isArchivedRecord = \([^)]*\)[^=]*=>[^;]+;/);
  assert.ok(m, 'AppContext isArchivedRecord helper exists');
  // R38: helper reads status via imported normalizeRecordedToken
  // (variant/Arabic spellings) — inject the real function.
  const isArchivedRecord = new Function('normalizeRecordedToken', `${m![0].replace('const isArchivedRecord =', 'return').replace(/: any/g, '').replace(/: boolean/g, '')}`)(normalizeRecordedToken) as (x: any) => boolean;
  assert.equal(isArchivedRecord({ status: 'active', archived: true }), true, 'legacy flag archived');
  assert.equal(isArchivedRecord({ archived: true }), true, 'flag only, status unset');
  assert.equal(isArchivedRecord({ status: 'archived' }), true, 'status only');
  assert.equal(isArchivedRecord({ status: 'archived', archived: false }), true, 'status wins over cleared flag');
  assert.equal(isArchivedRecord({ status: 'active', archived: false }), false, 'live');
  assert.equal(isArchivedRecord({}), false, 'unset = active');
  assert.equal(isArchivedRecord(null), false, 'null safe');
  assert.equal(isArchivedRecord(undefined), false, 'undefined safe');
  console.log('ok isArchivedRecord helper');
}

// 2) No status-only archived check on a RECORD left in AppContext.
//    Requested-transition comparisons (updates/effectiveUpdates/
//    nextUpdates/resultingStatus) are about the incoming write,
//    not the stored record, and stay.
{
  const stripped = app
    .replace(/const isArchivedRecord = \([^)]*\)[^=]*=>[^;]+;/, '')
    .split('\n')
    .filter((l) => !/updates\.status|effectiveUpdates\.status|nextUpdates\.status|resultingStatus/.test(l))
    .join('\n');
  const leftovers = stripped.match(/.*\.status [!=]== 'archived'.*/g) || [];
  assert.deepEqual(leftovers, [], `status-only archived checks left:\n${leftovers.join('\n')}`);
  console.log('ok AppContext no status-only archived checks');
}

// 3) Archive/restore writes set/clear BOTH markers.
{
  for (const snippet of [
    "status: 'archived', archived: true, archivedBatchAt", // archiveGroup group write
    'archived: true,\n            archivedGroupId: id,', // archiveGroup batch students
    'archived: true,\n          archivedGroupId: id,', // cascadeDeleteGroup students
    "status: 'active' as const,\n              archived: false,", // group-restore batch
    'archived: false,\n      archivedBatchAt: undefined,', // duplicateGroup copy is live
  ]) {
    assert.ok(app.includes(snippet), `both-markers write missing: ${JSON.stringify(snippet)}`);
  }
  // deleteStudent / bulk / byGroup / archiveStudent tombstone writes.
  const tombstones = app.match(/status: 'archived' as const,\n\s+archived: true,/g) || [];
  assert.ok(tombstones.length >= 3, `delete tombstones set flag too (${tombstones.length})`);
  assert.ok(app.includes("status: 'archived',\n            archived: true,"), 'archiveStudent sets flag too');
  // updateStudent/updateGroup choke-point normalization both ways.
  assert.ok(app.includes('normalizeArchivedUpdate'), 'update normalization helper used');
  console.log('ok archive/restore write both markers');
}

// 4) Restore never revives the portal link; archive revokes —
//    keyed on effective archived state, not status alone.
{
  assert.ok(!app.includes("existingStudent?.status === 'archived' && updates.status === 'active'"),
    'restore-revoke not status-keyed');
  assert.ok(app.includes('isArchivedRecord(existingStudent) && updates.status === \'active\''),
    'restore-revoke keyed on effective state');
  assert.ok(app.includes('isArchivedRecord(existingGroup) && updates.status === \'active\''),
    'group-restore keyed on effective state');
  console.log('ok portal revoke on archive/restore effective state');
}

// 5) Remaining listed files: no status-only / flag-only sites.
{
  const sidebar = read('../components/desktop/DesktopSidebar.tsx');
  // Stale-pin update (checkpoint fix): R32 counts both rosters via
  // countLive32/isGone32 — same rule, stronger (variant flags,
  // stamps, Arabic status; deleted:'false' stays counted).
  assert.ok(!/\.status !== 'archived'\)/.test(sidebar),
    'DesktopSidebar counts exclude legacy-archived');
  assert.ok(sidebar.includes('countLive32(students)') && sidebar.includes('countLive32(groups)')
    && sidebar.includes('flag32(x.archived)'), 'DesktopSidebar both counts flag-aware');

  const contacts = read('../services/contactsSyncService.ts');
  assert.ok(!contacts.split('\n').some((l) => l.includes("status !== 'archived'") && !l.includes('archived !== true')),
    'contactsSyncService filters flag-aware');

  const share = read('../utils/reportCardShare.ts');
  // Stale-pin update: R31 roster filter is isGoneEntityRow (stronger).
  assert.ok(share.includes('isGoneEntityRow(st)'), 'reportCardShare roster flag-aware');

  const names = read('../utils/nameUtils.ts');
  const nameLines = names.split('\n');
  assert.ok(!nameLines.some((l, i) => /\.status [!=]== 'archived'/.test(l) && !l.includes('archived ===') && !(nameLines[i + 1] || '').includes('archived !== true')),
    'nameUtils archived checks flag-aware');

  // Restore-revoke compensations keyed on status alone are gone
  // (AppContext now revokes on every effective restore; the call
  // sites revoke unconditionally as belt-and-braces).
  for (const [label, src] of [
    ['AiAssistantView', read('../components/AiAssistantView.tsx')],
    ['StudentsView', read('../components/StudentsView.tsx')],
    ['StudentProfileModal', read('../components/StudentProfileModal.tsx')],
  ] as const) {
    assert.ok(!src.includes("if(st.status!=='archived')void revokePortalAccessForArchivedStudent"), `${label} no status-keyed restore revoke`);
    assert.ok(!src.includes("if (student.status !== 'archived') {"), `${label} no status-keyed restore revoke`);
    assert.ok(!src.includes("!(group.status === 'archived' && s.status === 'archived')"), `${label} no status-keyed batch revoke`);
    assert.ok(!src.includes("!(g.status==='archived'&&s.status==='archived')"), `${label} no status-keyed batch revoke`);
    assert.ok(!src.includes("if (restoring && currentStudent.status !== 'archived')"), `${label} no status-keyed restore revoke`);
  }
  console.log('ok listed files swept');
}

// 6) nameUtils behaviour: legacy-archived group neither reserves a
//    name nor suffixes; legacy-archived student never blocks a name.
{
  const { groups } = englishizeGroupNames([
    { id: 'legacy', name: 'Judy', status: 'active', archived: true } as any,
    { id: 'live', name: 'جودي', status: 'active' } as any,
  ], [{ name: 'Judy', certificateName: 'Judy' }]);
  assert.equal(groups.find((g) => g.id === 'live')!.name, 'Judy',
    'legacy-archived group does not reserve its name');
  const dup = findDuplicateStudentByName([
    { id: 'a', name: 'Omar', groupId: 'g1', status: 'active', archived: true } as any,
  ], 'Omar', 'g1');
  assert.equal(dup, undefined, 'legacy-archived student does not block the name');
  console.log('ok nameUtils legacy behaviour');
}

// 7) boodyParity: status-archived AND legacy-archived targets are
//    rejected by validation; promote label counts live only.
{
  const snap = {
    today: '2026-12-21',
    students: [
      { id: 'live', name: 'Live', status: 'active' },
      { id: 'legacy', name: 'Legacy', status: 'active', archived: true },
      { id: 'statusArch', name: 'StatusArch', status: 'archived' },
    ],
    groups: [
      { id: 'glive', name: 'GLive', status: 'active' },
      { id: 'glegacy', name: 'GLegacy', status: 'active', archived: true },
      { id: 'gstatus', name: 'GStatus', status: 'archived' },
    ],
  } as any;
  const cert = (studentId: string) => validateParityAction(
    { type: 'app_command', op: 'generate_certificate', studentId }, snap, '');
  assert.ok(cert('live'), 'live student validates');
  assert.equal(cert('legacy'), null, 'legacy-archived student rejected');
  assert.equal(cert('statusArch'), null, 'status-archived student rejected');
  const move = (groupId: string) => validateParityAction(
    { type: 'app_command', op: 'bulk_move_students', studentIds: ['live'], groupId }, snap, '');
  assert.ok(move('glive'), 'live group validates');
  assert.equal(move('glegacy'), null, 'legacy-archived group rejected');
  assert.equal(move('gstatus'), null, 'status-archived group rejected');
  assert.ok(parityLabel({ op: 'promote_students' }, snap).includes('(1 طالب)'),
    'promote label counts live students only');
  console.log('ok boodyParity archived validation');
}

console.log('review23Round11AppContextArchived20261221: all ok');
