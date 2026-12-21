import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toEnglishGroupName, englishizeGroupNames } from '../utils/nameUtils';
import { selectGroupArchiveRestoreBatch } from '../utils/studentGroupGuards';

/** Team 11/40 (2026-12-21): groups/students CRUD, archive, English names.
 *  Run: npx tsx src/tests/team11GroupsStudents20261221.test.ts */
let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log('ok -', name); };

check('English names: grade ordinals and lesson keywords not mangled', () => {
  assert.equal(toEnglishGroupName('الصف الخامس'), 'Grade 5');
  assert.equal(toEnglishGroupName('الصف الأول'), 'Grade 1');
  assert.equal(toEnglishGroupName('الصف الحادي عشر'), 'Grade 11');
  assert.equal(toEnglishGroupName('الصف الثاني عشر جودي'), 'Grade 12 Judy');
  assert.equal(toEnglishGroupName('حصص جودي'), 'Lessons Judy');
  assert.equal(toEnglishGroupName('كورس كارما'), 'Course Karma');
  // Established conversions unchanged.
  assert.equal(toEnglishGroupName('جودي حسام الدين'), 'Judy Hossam El-Din');
  assert.equal(toEnglishGroupName('مجموعة جودي الصف ٥ أونلاين'), 'Group Judy Grade 5 Online');
});

check('addGroup collision shape: conversion onto a live English group suffixes', () => {
  // The exact candidate pass addGroup now runs.
  const { groups } = englishizeGroupNames([
    { id: 'g1', name: 'Judy Hossam El-Din' },
    { id: '__new_group_candidate__', name: 'جودي حسام الدين' }
  ]);
  assert.equal(groups.find(g => g.id === '__new_group_candidate__')?.name, 'Judy Hossam El-Din (2)');
  // No collision: plain conversion, no suffix.
  const clean = englishizeGroupNames([
    { id: 'g1', name: 'Karma' },
    { id: '__new_group_candidate__', name: 'جودي حسام الدين' }
  ]);
  assert.equal(clean.groups.find(g => g.id === '__new_group_candidate__')?.name, 'Judy Hossam El-Din');
});

check('archive batch selection still only revives the stamped batch', () => {
  const students = [
    { id: 's1', name: 'A', status: 'archived', archivedGroupId: 'g1', archivedWithGroupId: 'g1', archivedWithGroupAt: 100 },
    { id: 's2', name: 'B', status: 'archived', archivedGroupId: 'g1' }, // individually archived
    { id: 's3', name: 'C', status: 'archived', archivedGroupId: 'g1', archivedWithGroupId: 'g1', archivedWithGroupAt: 50 }
  ];
  assert.deepEqual(selectGroupArchiveRestoreBatch(students, { id: 'g1', archivedBatchAt: 100 }).map(s => s.id), ['s1']);
});

const app = readFileSync('src/context/AppContext.tsx', 'utf8');

check('pin: addGroup runs the collision-guarded englishize pass', () => {
  const addGroup = app.slice(app.indexOf('const addGroup ='), app.indexOf('const duplicateGroup ='));
  assert.ok(addGroup.includes('__new_group_candidate__'), 'candidate through englishizeGroupsPreservingOriginal');
  assert.ok(addGroup.includes('englishizeGroupsPreservingOriginal'), 'same pass as rename/duplicate/restore');
});

check('pin: duplicateGroup copy is born live, memberless, no stale batch', () => {
  const dup = app.slice(app.indexOf('const duplicateGroup ='), app.indexOf('const updateGroup ='));
  assert.ok(dup.includes('deleted: false'), 'copy not deleted');
  assert.ok(dup.includes("status: 'active'"), 'copy active');
  assert.ok(dup.includes('archivedBatchAt: undefined'), 'no stale restore batch');
  assert.ok(dup.includes('students: []'), 'copy claims no members');
});

check('pin: updateGroup unarchive restores batch + clears stamp at choke point', () => {
  const upd = app.slice(app.indexOf('const updateGroup ='), app.indexOf('const deleteGroup ='));
  assert.ok(upd.includes('selectGroupArchiveRestoreBatch(students, existingGroup)'), 'batch restored in updateGroup');
  assert.ok(upd.includes('archivedBatchAt: undefined'), 'stamp cleared on unarchive');
  assert.ok(upd.includes('normalizeStudentNameForGuard'), 'duplicate-name members stay archived');
});

check('pin: deleteGroup/cascadeDeleteGroup re-delete and missing are no-ops', () => {
  const del = app.slice(app.indexOf('const deleteGroup ='), app.indexOf('const archiveGroup ='));
  assert.ok(del.includes('if (!targetGroup || targetGroup.deleted) return;'), 'deleteGroup guard');
  const cascade = app.slice(app.indexOf('const cascadeDeleteGroup ='), app.indexOf('const addStudent ='));
  assert.ok(cascade.includes('if (!targetGroup || targetGroup.deleted) return;'), 'cascade guard');
});

check('pin: updateStudent unarchive without groupId re-links live former group', () => {
  const upd = app.slice(app.indexOf('const updateStudent ='), app.indexOf('const cleanupDeletedStudentData ='));
  assert.ok(upd.includes('updates.groupId === undefined'), 'only when caller passed no group');
  assert.ok(upd.includes('isSelectableGroup(formerGroup) ? formerGroupId'), 're-link only a live group');
});

console.log(`\n${passed} checks passed`);
