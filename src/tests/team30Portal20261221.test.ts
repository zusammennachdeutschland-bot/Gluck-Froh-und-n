/**
 * Team30/40 — parent portal tokens/snapshots/family/archive revoke.
 * Fixes for the 28 findings in
 * ~/workspace/review/zero-problems-20261221/team-30-portal.md.
 * Pure-function tests + source pins (Firestore transactions/rules
 * cannot run here; their shape is pinned). No portal links/tokens
 * from real data — every token below is a synthetic fixture.
 *
 * Run: tsx src/tests/team30Portal20261221.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  comparePortalTokenDocsByCreatedDesc,
  familyChoiceStorageKey,
  findSiblingGroups,
  generateParentPortalToken,
  isParentPortalTokenDoc,
  isValidParentPortalTokenFormat,
  normalizeParentPortalTokenDoc,
  normalizePortalStudentIds,
  pickReusableParentPortalToken,
  portalSnapshotStampForStudent,
  portalTokenDocsToDetach,
  verifyFamilyMergeTokens,
  type ParentPortalTokenDoc
} from '../shared/parentPortalToken';
import {
  appendParentPortalLinkLine,
  assertPortalStudentNotDeleted,
  hashParentPortalSnapshot,
  insertParentPortalLinkLineAtStudentData,
  stripStalePortalLinkLines
} from '../shared/parentPortalService';
import { clampSnapshotToRules } from '../services/parentPortalSnapshotPublisher';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const doc = (
  overrides: Partial<ParentPortalTokenDoc> & { token: string }
): ParentPortalTokenDoc => ({
  studentId: 'stu_1',
  ownerUid: 'teacher_1',
  createdAt: '2026-11-28T10:00:00.000Z',
  revoked: false,
  lastSnapshotAt: null,
  ...overrides
});

// #9 unbiased generation, pinned length
check('#9 generate: always 12 valid chars, length param pinned', () => {
  for (const len of [undefined, 0, -5, 1000] as const) {
    const token =
      len === undefined ? generateParentPortalToken() : generateParentPortalToken(len);
    assert.equal(token.length, 12);
    assert.ok(isValidParentPortalTokenFormat(token));
  }
  const svc = read('src/shared/parentPortalToken.ts');
  assert.ok(svc.includes('byte >= limit'), 'rejection sampling present');
});

// #23 normalization + strict guard + parsed-date pick
check('#23 normalize ids: trim/dedupe/drop blanks', () => {
  assert.deepEqual(normalizePortalStudentIds([' stu_1 ', 'stu_1', '', 'stu_2', 7, null]), [
    'stu_1',
    'stu_2'
  ]);
  assert.deepEqual(normalizePortalStudentIds('stu_1'), []);
});
check('#23 normalize doc: trimmed ids, primary first, malformed -> null', () => {
  const normalized = normalizeParentPortalTokenDoc({
    token: 'Aaaa7777BBBB',
    studentId: ' stu_1 ',
    ownerUid: ' teacher_1 ',
    createdAt: '2026-11-28T10:00:00.000Z',
    revoked: false,
    lastSnapshotAt: null,
    studentIds: [' stu_2 ', 'stu_1', 'stu_2']
  });
  assert.deepEqual(normalized?.studentIds, ['stu_1', 'stu_2']);
  assert.equal(normalized?.studentId, 'stu_1');
  assert.equal(normalizeParentPortalTokenDoc({ token: '', studentId: 's', ownerUid: 'u' }), null);
  assert.equal(
    normalizeParentPortalTokenDoc({ token: 'Aaaa7777BBBB', studentId: '', ownerUid: 'u' }),
    null
  );
});
check('#23 strict isParentPortalTokenDoc', () => {
  assert.equal(isParentPortalTokenDoc(doc({ token: 'Aaaa7777BBBB' })), true);
  assert.equal(isParentPortalTokenDoc(doc({ token: '' })), false);
  assert.equal(isParentPortalTokenDoc(doc({ token: 'Aaaa7777BBBB', studentId: ' ' })), false);
  assert.equal(
    isParentPortalTokenDoc(
      doc({ token: 'Aaaa7777BBBB', studentIds: ['stu_1', 'stu_1'] })
    ),
    false,
    'duplicate studentIds rejected'
  );
  assert.equal(
    isParentPortalTokenDoc(doc({ token: 'Aaaa7777BBBB', lastSnapshotAt: 5 as never })),
    false
  );
});
check('#23 duplicate pick: malformed/future createdAt does not win forever', () => {
  const good = doc({ token: 'Aaaa7777BBBB', createdAt: '2026-11-28T10:00:00.000Z' });
  const malformed = doc({ token: 'Cccc2222DDDD', createdAt: 'zzzz-not-a-date' });
  const future = doc({ token: 'Eeee3333FFFF', createdAt: '2999-01-01T00:00:00.000Z' });
  const now = Date.parse('2026-12-01T00:00:00.000Z');
  assert.ok(comparePortalTokenDocsByCreatedDesc(good, malformed, now) < 0);
  // Future clamps to now: still newest, but bounded — and equal-clamp
  // ties break deterministically by token.
  const pick = pickReusableParentPortalToken([malformed, good], 'stu_1');
  assert.equal(pick?.reuse.token, 'Aaaa7777BBBB');
  assert.ok(comparePortalTokenDocsByCreatedDesc(future, good, now) < 0);
});

// #6 duplicate cleanup set includes family docs
check('#6 portalTokenDocsToDetach: every other live doc, family included', () => {
  const keep = doc({ token: 'Aaaa7777BBBB', studentIds: ['stu_1', 'stu_2'] });
  const dupFamily = doc({
    token: 'Cccc2222DDDD',
    studentIds: ['stu_1', 'stu_3']
  });
  const dupSolo = doc({ token: 'Eeee3333FFFF' });
  const revoked = doc({ token: 'Gggg4444HHHH', revoked: true });
  const other = doc({ token: 'Jjjj5555KKKK', studentId: 'stu_9' });
  const targets = portalTokenDocsToDetach(
    [keep, dupFamily, dupSolo, revoked, other],
    'stu_1',
    keep.token
  );
  assert.deepEqual(
    targets.map((d) => d.token).sort(),
    ['Cccc2222DDDD', 'Eeee3333FFFF']
  );
});

// #23 merge verification: normalized ids + keep outside coverage inside verify
check('#23 verifyFamilyMergeTokens: trim ids, keep outside coverage throws', () => {
  const keep = doc({ token: 'Aaaa7777BBBB' });
  const merge = doc({ token: 'Cccc2222DDDD', studentId: 'stu_2' });
  assert.deepEqual(verifyFamilyMergeTokens(keep, merge, 'teacher_1', [' stu_1 ', 'stu_2']), {
    revokeMerge: true
  });
  const keepOutside = doc({
    token: 'Aaaa7777BBBB',
    studentIds: ['stu_1', 'stu_outside']
  });
  assert.throws(
    () => verifyFamilyMergeTokens(keepOutside, merge, 'teacher_1', ['stu_1', 'stu_2']),
    /برّه مجموعة الدمج/
  );
});

// #24 sibling plausibility + legacy archived
check('#24 findSiblingGroups: short/username phones and archived:true excluded', () => {
  const groups = findSiblingGroups([
    { id: 'a', name: 'A', parentPhone: '01000000000', status: 'active' },
    { id: 'b', name: 'B', parentPhone: '+201000000000', status: 'active' },
    { id: 'c', name: 'C', parentPhone: '12345', status: 'active' },
    { id: 'd', name: 'D', parentPhone: '12345', status: 'active' },
    { id: 'e', name: 'E', parentPhone: '@sameuser', status: 'active' },
    { id: 'f', name: 'F', parentPhone: '@sameuser', status: 'active' },
    { id: 'g', name: 'G', parentPhone: '01000000000', status: 'active', archived: true }
  ]);
  assert.equal(groups.length, 1);
  assert.deepEqual(
    groups[0].students.map((s) => s.id).sort(),
    ['a', 'b']
  );
});

// #5 deleted guard
check('#5 assertPortalStudentNotDeleted', () => {
  assert.throws(() => assertPortalStudentNotDeleted(true), /محذوف/);
  assert.doesNotThrow(() => assertPortalStudentNotDeleted(false));
  assert.doesNotThrow(() => assertPortalStudentNotDeleted(undefined));
  // Pins updated (round-34/26): isDeletedRecord/isStudentProfilePortalArchived
  // cover every deleted spelling (isDeleted/deletedAt/محذوف/…), stronger
  // than the exact deleted===true checks pinned before.
  const boody = read('src/components/AiAssistantView.tsx');
  assert.ok(boody.includes('isDeletedRecord(student)===true'), 'Boody guard checks deleted');
  const profile = read('src/components/StudentProfileModal.tsx');
  assert.ok(profile.includes('isStudentProfilePortalArchived(currentStudent)'), 'profile guard checks deleted');
});

// #18 per-student stamp
check('#18 portalSnapshotStampForStudent: family shared stamp not borrowed', () => {
  const family = doc({
    token: 'Aaaa7777BBBB',
    studentIds: ['stu_1', 'stu_2'],
    lastSnapshotAt: '2026-12-01T10:00:00.000Z',
    lastSnapshotAtByStudent: { stu_2: '2026-12-01T10:00:00.000Z' }
  });
  assert.equal(portalSnapshotStampForStudent(family, 'stu_1'), null);
  assert.equal(
    portalSnapshotStampForStudent(family, 'stu_2'),
    '2026-12-01T10:00:00.000Z'
  );
  const solo = doc({
    token: 'Aaaa7777BBBB',
    lastSnapshotAt: '2026-12-01T09:00:00.000Z'
  });
  assert.equal(portalSnapshotStampForStudent(solo, 'stu_1'), '2026-12-01T09:00:00.000Z');
});

// #16 hash: shared sub-object change visible, circular safe
check('#16 hash: shared reference change changes hash; circular safe', () => {
  const shared = { text: 'one' };
  const base = {
    studentId: 'stu_1',
    feedback: shared,
    taughtHistory: [shared],
    lastUpdatedAt: '2026-12-01T00:00:00.000Z'
  } as never;
  const changedShared = { text: 'two' };
  const changed = {
    studentId: 'stu_1',
    feedback: changedShared,
    taughtHistory: [changedShared],
    lastUpdatedAt: '2026-12-02T00:00:00.000Z'
  } as never;
  assert.notEqual(hashParentPortalSnapshot(base), hashParentPortalSnapshot(changed));
  const circ: Record<string, unknown> = { studentId: 'stu_1' };
  circ.self = circ;
  assert.ok(hashParentPortalSnapshot(circ as never).startsWith('fnv1a:'));
  const hook = read('src/hooks/useParentPortalSnapshotPublisher.ts');
  assert.ok(hook.includes('parentPortalSnapshotExists'), 'existence re-check in hook');
});

// #25 old link stripped
check('#25 append/insert strip stale portal link line', () => {
  const oldLine = 'رابط المتابعة: https://example.test/#/parent/Aaaa7777BBBB';
  const text = `السلام عليكم\n${oldLine}\nنص التقرير`;
  const appended = appendParentPortalLinkLine(text, 'stu_1', 'Cccc2222DDDD');
  assert.ok(!appended.includes('Aaaa7777BBBB'), 'old link gone');
  assert.ok(appended.includes('Cccc2222DDDD'), 'current link present');
  assert.equal(appended.match(/#\/parent\//g)?.length, 1, 'exactly one portal link');
  const inserted = insertParentPortalLinkLineAtStudentData(text, 'stu_1', 'Cccc2222DDDD');
  assert.ok(!inserted.includes('Aaaa7777BBBB'));
  assert.equal(inserted.match(/#\/parent\//g)?.length, 1);
  // Idempotent with the current link.
  assert.equal(appendParentPortalLinkLine(appended, 'stu_1', 'Cccc2222DDDD'), appended);
  assert.equal(stripStalePortalLinkLines('بدون رابط', null), 'بدون رابط');
});

// #19 clamp covers every rules-checked field
check('#19 clampSnapshotToRules: caps/counts/status/ids all clamped', () => {
  const bad = {
    studentId: 's'.repeat(200),
    ownerUid: 'u'.repeat(200),
    groupId: '',
    student: { name: '  ', groupName: 'g'.repeat(300) },
    openHomework: Array.from({ length: 60 }, () => ({})),
    attendance: { present: -3, absent: Number.NaN, late: 2, last: Array.from({ length: 25 }, () => ({})) },
    nextLesson: null,
    payment: { status: 'x'.repeat(50), amountDue: -10 },
    feedback: { text: 'f'.repeat(3000) },
    lastUpdatedAt: '',
    cycle: { current: 0, total: 0 },
    dictationGrades: Array.from({ length: 9 }, () => ({ date: '2026-12-01', grade: 99 })),
    examGrades: Array.from({ length: 9 }, () => ({ date: '2026-12-01', grade: -1 })),
    homeworkGrades: Array.from({ length: 9 }, () => ({ date: '2026-12-01', grade: 5 })),
    level: { current: '', date: '2026-12-01', trend: [1, 2, 3, 4, 5, 6] },
    skills: Array.from({ length: 12 }, () => ({ key: 'k', value: 99 })),
    taught: 't'.repeat(3000),
    nextLessons: Array.from({ length: 9 }, () => ({})),
    lastPayment: { date: '2026-12-01', amount: -5 },
    homeworkCompletion: { done: 99, total: 4 },
    // Pin updated (Round34): recordings are whitelisted and url-less/
    // secret-url rows are dropped, so the cap fixture carries valid
    // https urls — cap-at-20 still pinned, junk-drop is stronger.
    recordings: Array.from({ length: 30 }, () => ({ url: 'https://example.test/v' })),
    paymentHistory: Array.from({ length: 9 }, () => ({ date: '2026-12-01', amount: -1 })),
    portalToken: 'not-a-token!'
  } as never;
  const clamped = clampSnapshotToRules(bad);
  assert.equal(clamped.studentId.length, 128);
  assert.equal(clamped.ownerUid.length, 128);
  assert.equal(clamped.groupId, 'ungrouped');
  assert.equal(clamped.openHomework.length, 50);
  assert.equal(clamped.attendance.present, 0);
  assert.equal(clamped.attendance.absent, 0);
  assert.equal(clamped.attendance.last.length, 20);
  assert.equal(clamped.payment.status.length, 32);
  assert.equal(clamped.payment.amountDue, 0);
  assert.equal(clamped.feedback?.text.length, 2000);
  assert.ok(clamped.lastUpdatedAt.length >= 1);
  assert.equal(clamped.cycle, null);
  assert.equal(clamped.dictationGrades?.length, 3);
  assert.equal(clamped.dictationGrades?.[0].grade, 10);
  assert.equal(clamped.examGrades?.length, 2);
  assert.equal(clamped.homeworkGrades?.length, 3);
  assert.equal(clamped.level, null, 'empty level.current -> null, not rules-rejected ""');
  assert.equal(clamped.skills?.length, 8);
  assert.equal(clamped.skills?.[0].value, 10);
  assert.equal(clamped.nextLessons?.length, 3);
  assert.equal(clamped.lastPayment?.amount, 0);
  assert.deepEqual(clamped.homeworkCompletion, { done: 4, total: 4 });
  assert.equal(clamped.recordings?.length, 20);
  assert.equal(clamped.paymentHistory?.length, 5);
  assert.equal(clamped.paymentHistory?.[0].amount, 0);
  assert.ok(!('portalToken' in clamped), 'malformed portalToken dropped');
});

// #22 hashed family-choice key
check('#22 familyChoiceStorageKey never contains the raw token', () => {
  const key = familyChoiceStorageKey('Aaaa7777BBBB');
  assert.ok(!key.includes('Aaaa7777BBBB'));
  assert.equal(key, familyChoiceStorageKey('Aaaa7777BBBB'), 'stable');
  assert.notEqual(key, familyChoiceStorageKey('Cccc2222DDDD'));
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(!page.includes('FAMILY_CHOICE_KEY}:${tok}'), 'no raw-token storage key');
  assert.ok(page.includes('clearFamilyState(true)'), '404 clears family state');
});

// Source pins: transactions, rules, hook, cache, bulk, owner map
check('#1/#7/#8 service: transactional detach/create/merge + timeout reconcile', () => {
  const svc = read('src/shared/parentPortalService.ts');
  assert.ok(svc.includes('runTransaction(db, async (tx)'), 'transactions used');
  assert.ok(svc.includes('detachStudentsFromTokenDoc'), 'transactional detach');
  assert.ok(svc.includes('writeWithTimeoutReconcile'), 'timeout read-back reconcile');
  assert.ok(svc.includes('revokePortalAccessForArchivedStudents'), 'bulk one-list revoke');
  assert.ok(
    svc.indexOf('const token = await createTokenDoc(studentId, ownerUid);') <
      svc.indexOf('const detachFailed = await detachFromOtherTokenDocs('),
    'regenerate creates first, then detaches'
  );
});
check('#2/#20 rules: snapshot update proof + token transitions + element checks', () => {
  const rules = read('firestore.rules');
  assert.ok(rules.includes('isValidParentPortalTokenTransition'), 'transition guard');
  assert.ok(rules.includes('data.studentIds.toSet().size()'), 'duplicate studentIds rejected');
  assert.ok(rules.includes('data.studentIds[7] is string'), 'element type checks');
  const snapBlock = rules.slice(rules.indexOf('match /parent_portal_snapshots'));
  assert.ok(
    snapBlock.includes('hasPortalTokenProof(studentId, incoming())'),
    'snapshot update requires token proof'
  );
  assert.ok(rules.includes('lastSnapshotAtByStudent'), 'per-student stamp allowed');
});
check('#3/#12/#13/#14/#15/#17 publisher hook guards', () => {
  const hook = read('src/hooks/useParentPortalSnapshotPublisher.ts');
  assert.ok(hook.includes('dataRef.current.students'), 'mid-pass re-check');
  assert.ok(hook.includes('loadServerTokens(true)'), 'fresh validation on failure');
  assert.ok(hook.includes('removeLocalParentPortalToken(student.id)'), 'dead token evicted');
  assert.ok(hook.includes('publish pass student failed'), 'per-student catch');
  assert.ok(
    hook.indexOf('if (passQueued && !cancelled)') <
      hook.indexOf('} else if (cancelAfterPass)'),
    'queued flush runs before cancel'
  );
  assert.ok(hook.includes('30 * 60 * 1000'), 'archived-clean expiry');
  assert.ok(hook.includes('persistHashesOnce'), 'hash map persisted once per pass');
  assert.ok(hook.includes('rosterIds'), 'hash map pruned to roster');
});
check('#10/#11/#26/#28 owner map, fallback, refresh race, bounded list', () => {
  const svc = read('src/shared/parentPortalService.ts');
  assert.ok(svc.includes('PARENT_PORTAL_TOKEN_MAP_OWNER_KEY'), 'owner-scoped map');
  assert.ok(svc.includes('clearLocalParentPortalTokens'), 'logout clear helper');
  assert.ok(svc.includes("where('revoked', '==', false)"), 'activeOnly query');
  const hook = read('src/hooks/useParentPortalTokens.ts');
  assert.ok(hook.includes('refreshSeqRef.current += 1;\n    setTokens'), 'mutation bumps refresh seq');
  assert.ok(hook.includes('docsLoaded'), 'docsLoaded exposed');
  assert.ok(hook.includes('docsStale'), 'stale marking');
  assert.ok(hook.includes('{ limit: 500 }'), 'bounded management list');
  const dispatch = read('src/components/WhatsAppDispatchQueueModal.tsx');
  assert.ok(dispatch.includes('portalDocsLoaded && !portalDocsError'), 'dispatch fallback guard');
  const report = read('src/components/ArabicParentReportModal.tsx');
  assert.ok(report.includes('portalDocsLoaded && !portalDocsError'), 'report fallback guard');
  const auth = read('src/shared/firebaseCloudSync.ts');
  assert.ok(auth.includes("removeItem('dl_parent_portal_tokens')"), 'sign-out clears map');
});
check('#4/#15/#21/#27 restore revoke, orphan UI, cache verify, WhatsApp guard', () => {
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('revokePortalAccessForArchivedStudents(archivedStudentIds)'), 'bulk archive revoke');
  assert.ok(ctx.includes('restore must not revive'), 'restore revoke');
  const mgmt = read('src/pages/ParentPortalManagementPage.tsx');
  assert.ok(mgmt.includes('orphanPortalStudentIds'), 'orphan links surfaced');
  assert.ok(mgmt.includes('formatWhatsAppPhone(phone)'), 'WhatsApp phone guard');
  assert.ok(mgmt.includes('portalSnapshotStampForStudent(doc, student.id)'), 'per-student stamp shown');
  const server = read('src/api/expressApp.ts');
  assert.ok(
    server.indexOf('getParentPortalToken(token)') <
      server.indexOf('const cachedDto = parentPortalDtoCache.get(cacheKey);'),
    'token verified before cached DTO served'
  );
});

console.log(`\nteam30Portal20261221: ${passed} checks passed`);
