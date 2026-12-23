import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  findDuplicateNameInGroup,
  findMoveDuplicateConflict,
  selectGroupArchiveRestoreBatch,
  hasTrashBatchStamp,
  filterTrashBatch,
} from '../utils/studentGroupGuards';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
let n = 0;
const ok = (name: string) => { n++; console.log(`✓ ${name}`); };

const S = (id: string, name: string, groupId: string, extra: any = {}) =>
  ({ id, name, groupId, status: 'active', ...extra });

// P2-3 duplicate guard: scoped to group, whole name, archived excluded
{
  const students = [
    S('1', 'Omar Samy', 'g1'),
    S('2', 'Omar Samy', 'g2'),
    S('3', 'Omar', 'g1'),
    S('4', 'Layla', '', { status: 'archived', archivedGroupId: 'g1' }),
  ];
  assert.equal(findDuplicateNameInGroup(students, ' omar samy ', 'g1')?.id, '1');
  assert.equal(findDuplicateNameInGroup(students, 'Omar Samy', 'g3'), undefined, 'same name other group is a different student');
  assert.equal(findDuplicateNameInGroup(students, 'Omar', 'g2'), undefined, 'never merge by first name');
  assert.equal(findDuplicateNameInGroup(students, 'Layla', ''), undefined, 'archived does not block');
  assert.equal(findDuplicateNameInGroup(students, 'Omar Samy', 'g1', new Set(['1'])), undefined);
  ok('P2-3 duplicate-name guard scope');
}

// P2-3 move conflict: target member + within bulk set
{
  const students = [S('1', 'Omar', 'g1'), S('2', 'Omar', 'g2'), S('3', 'Omar', 'g3'), S('4', 'Ali', 'g2')];
  assert.equal(findMoveDuplicateConflict(students, ['2'], 'g1')?.studentId, '2');
  assert.equal(findMoveDuplicateConflict(students, ['4'], 'g1'), null);
  assert.equal(findMoveDuplicateConflict(students, ['2', '3'], 'g9')?.studentId, '3', 'bulk same-name together');
  assert.equal(findMoveDuplicateConflict(students, ['1'], 'g1'), null, 'already there');
  assert.equal(findMoveDuplicateConflict([S('5', 'Omar', '', { status: 'archived' }), S('1', 'Omar', 'g1')], ['5'], 'g1'), null, 'archived mover skipped by guard (context refuses)');
  ok('P2-3 move duplicate conflict');
}

// P2-2 archive batch: only stamped batch revives; legacy fallback
{
  const students = [
    S('1', '', '', { status: 'archived', archivedGroupId: 'g1', archivedWithGroupId: 'g1', archivedWithGroupAt: 100 }),
    S('2', '', '', { status: 'archived', archivedGroupId: 'g1' }), // archived individually before
    S('3', '', '', { status: 'archived', archivedGroupId: 'g1', archivedWithGroupId: 'g1', archivedWithGroupAt: 50 }), // earlier batch
    S('4', '', '', { status: 'archived', archivedGroupId: 'g2', archivedWithGroupId: 'g2', archivedWithGroupAt: 100 }),
  ];
  assert.deepEqual(selectGroupArchiveRestoreBatch(students, { id: 'g1', archivedBatchAt: 100 }).map(s => s.id), ['1']);
  assert.deepEqual(selectGroupArchiveRestoreBatch(students, { id: 'g1' }).map(s => s.id), ['1', '2', '3'], 'legacy linkage fallback');
  ok('P2-2 group-archive restore batch');
}

// P2-2 trash batch stamp filtering
{
  assert.equal(hasTrashBatchStamp({ cascadeStudentIds: [] }), true);
  assert.equal(hasTrashBatchStamp({}), false);
  assert.equal(hasTrashBatchStamp(undefined), false);
  const entries = [{ item: { id: 'a' } }, { item: { id: 'b' } }];
  assert.deepEqual(filterTrashBatch(entries, ['b']).map(e => e.item.id), ['b']);
  assert.deepEqual(filterTrashBatch(entries, []), []);
  ok('P2-2 trash batch filter');
}

// Source pins for wiring that pure helpers cannot prove
{
  const ctx = src('../context/AppContext.tsx');
  const sv = src('../components/StudentsView.tsx');
  const cascadeModal = src('../components/CascadeDeleteGroupModal.tsx');
  const contacts = src('../services/contactsSyncService.ts');
  const unify = src('../components/ContactsUnificationModal.tsx');
  const newGroup = src('../components/NewGroupContactsPromptModal.tsx');
  const phoneSync = src('../components/StudentPhoneSyncModal.tsx');
  const profile = src('../components/StudentProfileModal.tsx');
  const groupProfile = src('../components/GroupProfileModal.tsx');

  // P2-1 defaults + context guard
  assert.ok(!sv.includes('groups[0]?.id'), 'move modals never default to groups[0]');
  assert.ok(sv.includes('activeGroups[0]?.id'));
  assert.ok(ctx.includes('!isSelectableGroup(targetGroup)'), 'move target guard');
  // P2-4 full-storage cascade + modal count
  // Stale pin: Team2 widened the cascade to future quick lessons of
  // the cascade students (name-only/quick_group orphans) — still
  // full-storage and still !l.deleted, stronger.
  assert.ok(ctx.includes('const groupLessons = (fullLessonsRef.current || []).filter(l => !l.deleted'));
  assert.ok(ctx.includes('|| isFutureLessonOfDeletedStudent(l, groupStudentIds,'));
  // Stale pin updated: count moved to computeCascadeDeleteCounts fed
  // the FULL snapshot; inside, trimmed groupId and
  // !isDeletedRecord && !isArchivedRecord (variant spellings) — stronger.
  assert.ok(cascadeModal.includes('computeCascadeDeleteCounts(students, getFullLessonsSnapshot(), payments, groupId)'));
  assert.ok(cascadeModal.includes('trim35(l?.groupId) === gid35 && !isDeletedRecord(l) && !isArchivedRecord(l)'));
  // P2-2 stamps
  assert.ok(ctx.includes('cascadeStudentIds: groupStudents.map(s => s.id)'));
  assert.ok(ctx.includes('cascadeStudentIds: [], cascadeLessonIds: futureLessonsToTrash.map(l => l.id), cascadePaymentIds: []'));
  assert.ok(ctx.includes('archivedWithGroupAt: archivedBatchAt'));
  assert.ok(sv.includes('selectGroupArchiveRestoreBatch(students, group)'));
  // P3-5 honest save
  assert.ok(ctx.includes('duplicateScopeGroupId'));
  assert.ok(profile.includes('if (!saved) return;'));
  assert.ok(groupProfile.includes('if (!moveStudent(studentId, group.id)) return;'));
  // P3-6 open payments trashed
  assert.ok(ctx.includes('payments: [...openRecords.map(item => ({ item, deletedAt: new Date().toISOString() })), ...(prev.payments || [])]'));
  // P3-7 contacts audit
  assert.ok(contacts.includes("isWhatsAppUsername(phone) || s.parentContactType === 'username'"));
  assert.ok(contacts.includes('isMultiFamilyContact'));
  assert.ok(contacts.includes('!list.some(c => c.id === contact.id)'));
  // P3-8 partial batch
  assert.ok(newGroup.includes('res.failedCount === 0 && res.createdCount >= uncreated.length'));
  assert.ok(newGroup.includes('res.failedCount === 0 && res.updatedCount >= unupdated.length'));
  // P3-9 report survives rescan + full selection
  assert.ok(unify.includes('executeScan(true)'));
  assert.ok(unify.includes('(auditResult?.missingStudents || []).filter(m => selectedMissingPhones.has(m.phone))'));
  // P3-10 phone sync
  assert.ok(phoneSync.includes('batchSavingRef'));
  assert.ok(phoneSync.includes('failedNames.push(student.name)'));
  assert.ok(phoneSync.includes("const raw = (student.studentPhone || '').trim();"), 'category by stored phone');
  assert.ok(!phoneSync.includes('}, [activeStudents]);'), 'no rescan on students identity');
  // P3-11 selection prune
  assert.ok(sv.includes('const pruned = prev.filter(id => activeIds.has(id));'));
  // P3-12 stats bounds
  assert.ok(sv.includes('isLessonBeforeStudentJoinedGroup(l, member, l.groupId)'));
  assert.ok(!sv.includes("|| 'present';\n        if (att"), 'missing attendance is not present');
  ok('source wiring pins P2-1..P3-12');
}

console.log(`review20Students: ${n} groups passed`);
