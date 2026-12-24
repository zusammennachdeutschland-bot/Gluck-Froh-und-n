import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  getStudentGroupIds,
  normalizeExtraGroupIds,
  studentBelongsToGroup,
  toggleExtraGroupId,
} from '../utils/studentGroups';
import { findDuplicateNameInGroup, findMoveDuplicateConflict } from '../utils/studentGroupGuards';

/**
 * Student in two groups (2026-12-22): primary groupId (money/cycle)
 * + extraGroupIds membership. Edit modal multi-select, group-profile
 * add-existing must not steal from the first group, lesson rosters
 * include extra members, Boody update_student carries extraGroupIds.
 */
const read = (p: string) => readFileSync(p, 'utf8');

// --- helper semantics
assert.deepEqual(normalizeExtraGroupIds([' g2 ', 'g2', '', 'g1', null as any], 'g1'), ['g2']);
assert.deepEqual(normalizeExtraGroupIds('g2' as any, 'g1'), [], 'non-array extras ignored');
assert.deepEqual(getStudentGroupIds({ groupId: 'g1', extraGroupIds: ['g2', 'g1'] }), ['g1', 'g2']);
assert.deepEqual(getStudentGroupIds({ groupId: '', extraGroupIds: ['g2'] }), ['g2']);
assert.equal(studentBelongsToGroup({ groupId: 'g1', extraGroupIds: ['g2'] }, ' g2 '), true);
assert.equal(studentBelongsToGroup({ groupId: 'g1', extraGroupIds: ['g2'] }, 'g3'), false);
assert.equal(studentBelongsToGroup(null, 'g1'), false);
assert.deepEqual(toggleExtraGroupId(['g2'], 'g3', 'g1'), ['g2', 'g3']);
assert.deepEqual(toggleExtraGroupId(['g2', 'g3'], 'g2', 'g1'), ['g3']);
assert.deepEqual(toggleExtraGroupId([], 'g1', 'g1'), [], 'primary never an extra');

// --- duplicate guard counts extra membership
const students = [
  { id: 's1', name: 'Judy Mahmoud', groupId: 'g1', extraGroupIds: ['g2'] },
  { id: 's2', name: 'Omar Ehab', groupId: 'g2' },
];
assert.equal(findDuplicateNameInGroup(students, 'Judy Mahmoud', 'g2')?.id, 's1',
  'same name already in the extra group blocks');
assert.equal(findDuplicateNameInGroup(students, 'Judy Mahmoud', 'g2', new Set(['s1'])), undefined);
assert.equal(findMoveDuplicateConflict(students, ['s1'], 'g2'), null,
  'already a member via extra group is not a move collision');

// --- source wiring (UI + context + Boody parity)
const modal = read('src/components/StudentProfileModal.tsx');
assert.match(modal, /editExtraGroupIds/, 'edit modal holds extra-group selection');
assert.match(modal, /type="checkbox"[\s\S]{0,200}toggleExtraGroupId/, 'multi-select checkboxes toggle extras');
assert.match(modal, /extraGroupIds: normalizeExtraGroupIds\(editExtraGroupIds/, 'save persists extras');

const groupProfile = read('src/components/GroupProfileModal.tsx');
assert.match(groupProfile, /studentBelongsToGroup\(s, groupId\)/, 'group roster includes extra members');
assert.match(groupProfile, /extraGroupIds: normalizeExtraGroupIds\(\[\.\.\.\(student\.extraGroupIds/, 'add-existing adds extra instead of stealing');

const ctx = read('src/context/AppContext.tsx');
assert.match(ctx, /normalizeExtraGroupIds\(updates\.extraGroupIds, resultingGroupId\)/, 'updateStudent normalizes extras');
assert.match(ctx, /extraGroupIds: normalizeExtraGroupIds\(\(moved as any\)\.extraGroupIds, newGroupId\)/, 'move strips new primary from extras');

for (const f of ['src/components/LessonControlModal.tsx', 'src/components/ScheduleView.tsx', 'src/components/AddLessonModal.tsx']) {
  assert.match(read(f), /studentBelongsToGroup\(s,/, `${f} lesson roster includes extra members`);
}

const ai = read('src/utils/aiAssistantCore.ts');
assert.match(ai, /extraGroupIds\?: string\[\]/, 'Boody update_student type carries extras');
assert.match(ai, /extraGroupIds: z\.array\(zId\)/, 'Boody zod schema carries extras');
assert.match(read('src/components/AiAssistantView.tsx'), /a\.extraGroupIds!==undefined\?\{extraGroupIds:a\.extraGroupIds\}/,
  'Boody executor writes extras');
assert.match(read('src/utils/boodyFeatureRegistry.ts'), /'src\/utils\/studentGroups\.ts'/,
  'feature guard registry covers the new util');

console.log('studentTwoGroups20261222: ok');
