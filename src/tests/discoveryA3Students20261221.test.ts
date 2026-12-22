import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  findDuplicateNameInGroup,
  findMoveDuplicateConflict,
  isStrictWhatsAppUsernameInput,
  normalizeStudentNameForGuard,
  selectGroupArchiveRestoreBatch,
} from '../utils/studentGroupGuards';
import { withLevelSkillScores } from '../utils/lessonUtils';
import { isPlausiblePhoneNumber } from '../utils/contactsStandardizer';

// Discovery A3 2026-12-21 — students logic. Own targeted test, unwired
// (parent wires into package.json).

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
let n = 0;
const ok = (name: string) => { n++; console.log(`✓ ${name}`); };

const S = (id: string, name: string, extra: any = {}) =>
  ({ id, name, groupId: 'g1', status: 'active', ...extra });

// --- Duplicate guard: same full name, Arabic respelling --------------
{
  const roster = [S('1', 'جودي محمد سيد'), S('2', 'جودي حسام الدين'), S('3', 'جودي محمود')];
  // Distinct full names (the three Judys) never collide.
  assert.equal(findDuplicateNameInGroup(roster, 'جودي محمد سيد', 'g2'), undefined,
    'same full name in a DIFFERENT group is a different student');
  assert.equal(findDuplicateNameInGroup(roster, 'جودي حسام الدين', 'g1')?.id, '2');
  // Respellings of the SAME full name in the SAME group are duplicates:
  // ى/ي, double spaces, diacritics, ة/ه, أ/ا.
  assert.equal(findDuplicateNameInGroup(roster, 'جودى محمد سيد', 'g1')?.id, '1', 'ى/ي respelling');
  assert.equal(findDuplicateNameInGroup(roster, 'جودي  محمد   سيد', 'g1')?.id, '1', 'double spaces');
  assert.equal(findDuplicateNameInGroup(roster, 'جودي محمّد سيد', 'g1')?.id, '1', 'diacritics');
  assert.equal(
    findDuplicateNameInGroup([S('4', 'فاطمة أحمد')], 'فاطمه احمد', 'g1')?.id, '4', 'ة/ه + أ/ا respelling');
  assert.equal(normalizeStudentNameForGuard('  Judy   Mohamed '), 'judy mohamed');
  // Archived / deleted never block a name (archived = doesn't exist).
  const archived = [S('5', 'جودي محمد سيد', { status: 'archived', groupId: '' })];
  assert.equal(findDuplicateNameInGroup(archived, 'جودي محمد سيد', ''), undefined,
    'archived student holds no name');
  const deleted = [S('6', 'جودي محمد سيد', { deleted: true })];
  assert.equal(findDuplicateNameInGroup(deleted, 'جودي محمد سيد', 'g1'), undefined);
  // Self is excluded on rename/restore.
  assert.equal(
    findDuplicateNameInGroup(roster, 'جودي محمد سيد', 'g1', new Set(['1'])), undefined);
  ok('duplicate guard Arabic respelling / archived / Judys');
}

// --- Move conflict uses the same normalization ------------------------
{
  const roster = [
    S('1', 'جودي محمد سيد'),
    S('2', 'جودى محمد سيد', { groupId: 'g2' }),
    S('3', 'جودي حسام الدين', { groupId: 'g2' }),
  ];
  const conflict = findMoveDuplicateConflict(roster, ['2'], 'g1');
  assert.equal(conflict?.studentId, '2', 'respelled same name cannot move into the group');
  assert.equal(findMoveDuplicateConflict(roster, ['3'], 'g1'), null,
    'a different Judy moves freely');
  ok('move duplicate conflict normalization');
}

// --- Group-archive restore batch stays batch-only ---------------------
{
  const batch = [
    S('1', 'أ', { status: 'archived', groupId: '', archivedGroupId: 'g1', archivedWithGroupId: 'g1', archivedWithGroupAt: 100 }),
    S('2', 'ب', { status: 'archived', groupId: '', archivedGroupId: 'g1' }), // individual archive
    S('3', 'ج', { status: 'archived', groupId: '', archivedGroupId: 'g1', archivedWithGroupId: 'g1', archivedWithGroupAt: 50 }),
  ];
  const picked = selectGroupArchiveRestoreBatch(batch, { id: 'g1', archivedBatchAt: 100 });
  assert.deepEqual(picked.map((s) => s.id), ['1'],
    'only the batch that archive took revives; individual/older stays archived');
  ok('group restore batch only');
}

// --- Username input is never silently cleaned into someone else -------
{
  assert.equal(isStrictWhatsAppUsernameInput('@ahmed_ali'), true);
  assert.equal(isStrictWhatsAppUsernameInput('ahmed.ali99'), true);
  assert.equal(isStrictWhatsAppUsernameInput('@ahmed.ali!'), false, 'punctuation rejected, not stripped');
  assert.equal(isStrictWhatsAppUsernameInput('ahmed ali'), false, 'space rejected, not merged');
  assert.equal(isStrictWhatsAppUsernameInput('@'), false);
  assert.equal(isStrictWhatsAppUsernameInput(''), false);
  assert.equal(isStrictWhatsAppUsernameInput('@ahmed-ali'), false, 'hyphen rejected, not stripped');
  // A plausible mobile is a phone, whatever a stale toggle says.
  assert.equal(isPlausiblePhoneNumber('01012345678'), true);
  ok('strict username input');
}

// --- Level change moves all 8 skill grades to the band ----------------
{
  const before: any = {
    level: 'excellent',
    participation: 'active', participationScore: 10,
    understandingScore: 9, speakingScore: 10, readingScore: 8,
    writingScore: 10, focusScore: 9, memorizationScore: 10, listeningScore: 7,
  };
  const after: any = withLevelSkillScores({ ...before, level: 'developing' });
  for (const key of [
    'participationScore', 'understandingScore', 'speakingScore', 'readingScore',
    'writingScore', 'focusScore', 'memorizationScore', 'listeningScore',
  ]) {
    assert.equal(after[key], 4, `${key} moved to developing band`);
  }
  assert.equal(after.participation, undefined, 'legacy qualitative dropped on level change');
  ok('level change moves 8 skill grades');
}

// --- Source pins for the component wiring -----------------------------
{
  const add = src('../components/AddStudentModal.tsx');
  assert.ok(add.includes('findDuplicateNameInGroup(students, name, groupId'),
    'add uses shared duplicate guard');
  assert.ok(add.includes('!isPlausiblePhoneNumber(parentPhone)'),
    'add: plausible mobile never saved as username');
  assert.ok(add.includes('isStrictWhatsAppUsernameInput(parentPhone)'),
    'add: username validated exactly as typed');
  assert.ok(add.includes('draft.certificateName === transliterateArabicNameToEnglish(draft.name)'),
    'add: restored auto certificate name stays auto');

  const profile = src('../components/StudentProfileModal.tsx');
  assert.ok(profile.includes('findDuplicateNameInGroup(students, editName,'),
    'profile edit uses shared duplicate guard');
  assert.ok(profile.includes('!isPlausiblePhoneNumber(editParentPhone)'),
    'profile: plausible mobile never saved as username');
  assert.ok(profile.includes('isStrictWhatsAppUsernameInput(editParentPhone)'),
    'profile: username validated exactly as typed');
  assert.ok(profile.includes('const targetPhone = currentStudent.studentPhone'),
    'profile: recording share uses live contact, not prop snapshot');
  assert.ok(!profile.includes('shareCertificateWhatsApp(cert, student.parentPhone'),
    'profile: certificate share uses live contact');

  // Integrator finisher: pin updated to sanitised/normalised form; rule unchanged.
const view = src('../components/StudentsView.tsx');
  assert.ok(view.includes('normalizeStudentNameForGuard(s.name)'),
    'group restore collision check uses guard normalization');
  // Pin updated: sort stats extracted pure (R23R24); same rule as
  // an early-return guard — deleted / non-completed / report-less out.
  assert.ok(view.includes("if (!l || isDeletedRecord(l) || normTok24(l.status) !== 'completed' || !l.report) return false;"),
    'sort stats exclude deleted lessons');

  const selector = src('../components/StudentSessionPerformanceSelector.tsx');
  assert.ok(selector.includes('{ [s.scoreKey]: undefined, [s.key]: undefined }'),
    'clearing a skill rating also clears the legacy value');
  assert.ok(selector.includes('{ [s.scoreKey]: Number(e.target.value), [s.key]: undefined }'),
    'moving a skill slider drops the legacy value');
  ok('component wiring pins');
}

console.log(`\ndiscoveryA3Students20261221: ${n} groups passed`);
