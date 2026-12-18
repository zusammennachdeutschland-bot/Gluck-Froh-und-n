/**
 * Old-review portal-service tests (F-P2-9, OLD-C1, OLD-C4, OLD-C5).
 *
 * Pure-function tests — no Firestore, no browser:
 * - F-P2-9: isPortalSnapshotStale treats a missing/invalid stamp as stale
 *   (the server test in parentPortalResolve.test.ts [PP-FP29] covers the
 *   DTO side: a snapshot without lastUpdatedAt keeps an empty stamp).
 * - OLD-C1: pickReusableParentPortalToken reuses the server token when
 *   the local map was cleared, preferring a family link and healing
 *   single-student duplicates only.
 * - OLD-C4: verifyFamilyMergeTokens checks both token docs before any
 *   revoke happens.
 * - OLD-C5: the portal page's <style> carries a prefers-reduced-motion
 *   block that kills the fade/spin/transitions (source assertion —
 *   the page is a .tsx component, so the CSS is verified by reading it).
 *
 * Run: tsx src/tests/oldPortalService.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PARENT_PORTAL_STALE_AFTER_MS,
  isPortalSnapshotStale,
  pickReusableParentPortalToken,
  verifyFamilyMergeTokens,
  type ParentPortalTokenDoc
} from '../shared/parentPortalToken';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const NOW = new Date('2026-12-01T12:00:00.000Z').getTime();
const HOUR = 60 * 60 * 1000;
const isoAgo = (hours: number): string =>
  new Date(NOW - hours * HOUR).toISOString();

// ---------------------------------------------------------------------------
// F-P2-9 — missing/invalid stamp is stale
// ---------------------------------------------------------------------------

check('F-P2-9.1: missing stamp (null/undefined/empty) is stale', () => {
  assert.equal(isPortalSnapshotStale(null, NOW), true);
  assert.equal(isPortalSnapshotStale(undefined, NOW), true);
  assert.equal(isPortalSnapshotStale('', NOW), true);
});

check('F-P2-9.2: unparseable stamp is stale', () => {
  assert.equal(isPortalSnapshotStale('not-a-date', NOW), true);
  assert.equal(isPortalSnapshotStale('2026-13-99', NOW), true);
});

check('F-P2-9.3: stamp older than 48h is stale, newer is fresh', () => {
  assert.equal(isPortalSnapshotStale(isoAgo(49), NOW), true);
  assert.equal(isPortalSnapshotStale(isoAgo(47), NOW), false);
  assert.equal(isPortalSnapshotStale(isoAgo(0), NOW), false);
  // Review20 army18: far-future stamp is malformed = stale (it used to
  // suppress the stale warning forever); small clock skew stays fresh.
  assert.equal(isPortalSnapshotStale(isoAgo(-1), NOW), true, 'far-future stamp is stale');
  assert.equal(
    isPortalSnapshotStale(new Date(NOW + 60 * 1000).toISOString(), NOW),
    false,
    'small future skew is fresh'
  );
});

check('F-P2-9.4: exactly 48h old is NOT stale (strictly greater)', () => {
  assert.equal(
    isPortalSnapshotStale(new Date(NOW - PARENT_PORTAL_STALE_AFTER_MS).toISOString(), NOW),
    false
  );
  assert.equal(
    isPortalSnapshotStale(new Date(NOW - PARENT_PORTAL_STALE_AFTER_MS - 1).toISOString(), NOW),
    true
  );
});

// ---------------------------------------------------------------------------
// OLD-C1 — reuse the server token instead of minting a second one
// ---------------------------------------------------------------------------

const doc = (overrides: Partial<ParentPortalTokenDoc> & { token: string }): ParentPortalTokenDoc => ({
  studentId: 'stu_1',
  ownerUid: 'teacher_1',
  createdAt: '2026-11-28T10:00:00.000Z',
  revoked: false,
  lastSnapshotAt: null,
  ...overrides
});

check('OLD-C1.1: no docs / only revoked / other student → null', () => {
  assert.equal(pickReusableParentPortalToken([], 'stu_1'), null);
  assert.equal(
    pickReusableParentPortalToken([doc({ token: 'Aaaa7777BBBB', revoked: true })], 'stu_1'),
    null
  );
  assert.equal(
    pickReusableParentPortalToken([doc({ token: 'Aaaa7777BBBB', studentId: 'stu_9' })], 'stu_1'),
    null
  );
});

check('OLD-C1.2: single active token is reused, nothing revoked', () => {
  const out = pickReusableParentPortalToken([doc({ token: 'Aaaa7777BBBB' })], 'stu_1');
  assert.ok(out);
  assert.equal(out.reuse.token, 'Aaaa7777BBBB');
  assert.deepEqual(out.revoke, []);
});

check('OLD-C1.3: two single tokens → reuse newest, revoke older', () => {
  const out = pickReusableParentPortalToken(
    [
      doc({ token: 'Aaaa7777BBBB', createdAt: '2026-11-27T10:00:00.000Z' }),
      doc({ token: 'Cccc2222DDDD', createdAt: '2026-11-28T10:00:00.000Z' })
    ],
    'stu_1'
  );
  assert.ok(out);
  assert.equal(out.reuse.token, 'Cccc2222DDDD');
  assert.deepEqual(out.revoke.map((d) => d.token), ['Aaaa7777BBBB']);
});

check('OLD-C1.4: family token wins over a newer single token; single is revoked', () => {
  const out = pickReusableParentPortalToken(
    [
      doc({
        token: 'Ffff3333GGGG',
        studentId: 'stu_1',
        studentIds: ['stu_1', 'stu_2'],
        createdAt: '2026-11-26T10:00:00.000Z'
      }),
      doc({ token: 'Cccc2222DDDD', createdAt: '2026-11-28T10:00:00.000Z' })
    ],
    'stu_1'
  );
  assert.ok(out);
  assert.equal(out.reuse.token, 'Ffff3333GGGG', 'family link keeps siblings working');
  assert.deepEqual(out.revoke.map((d) => d.token), ['Cccc2222DDDD']);
});

check('OLD-C1.5: two family tokens → reuse newest, revoke NEITHER (siblings)', () => {
  const out = pickReusableParentPortalToken(
    [
      doc({
        token: 'Ffff3333GGGG',
        studentId: 'stu_1',
        studentIds: ['stu_1', 'stu_2'],
        createdAt: '2026-11-27T10:00:00.000Z'
      }),
      doc({
        token: 'Hhhh4444JJJJ',
        studentId: 'stu_1',
        studentIds: ['stu_1', 'stu_3'],
        createdAt: '2026-11-28T10:00:00.000Z'
      })
    ],
    'stu_1'
  );
  assert.ok(out);
  assert.equal(out.reuse.token, 'Hhhh4444JJJJ');
  assert.deepEqual(out.revoke, [], 'revoking a family token would cut off its siblings');
});

check('OLD-C1.6: family token covering another student does not match this one', () => {
  const out = pickReusableParentPortalToken(
    [doc({ token: 'Ffff3333GGGG', studentId: 'stu_2', studentIds: ['stu_2', 'stu_3'] })],
    'stu_1'
  );
  assert.equal(out, null);
});

// ---------------------------------------------------------------------------
// OLD-C4 — verify both token docs before revoking
// ---------------------------------------------------------------------------

const keepDoc = doc({ token: 'Kkkk5555MMMM', studentId: 'stu_1' });
const mergeDoc = doc({ token: 'Mmmm2222NNNN', studentId: 'stu_2' });

check('OLD-C4.1: happy path — both docs valid, merge token revoked', () => {
  const out = verifyFamilyMergeTokens(keepDoc, mergeDoc, 'teacher_1', ['stu_1', 'stu_2']);
  assert.deepEqual(out, { revokeMerge: true });
});

check('OLD-C4.2: kept token missing / revoked / foreign / not covering → throws', () => {
  assert.throws(
    () => verifyFamilyMergeTokens(null, mergeDoc, 'teacher_1', ['stu_1', 'stu_2']),
    /مش موجود/
  );
  assert.throws(
    () =>
      verifyFamilyMergeTokens(
        { ...keepDoc, revoked: true },
        mergeDoc,
        'teacher_1',
        ['stu_1', 'stu_2']
      ),
    /موقوف/
  );
  assert.throws(
    () =>
      verifyFamilyMergeTokens(
        { ...keepDoc, ownerUid: 'teacher_2' },
        mergeDoc,
        'teacher_1',
        ['stu_1', 'stu_2']
      ),
    /مش بتاع حسابك/
  );
  assert.throws(
    () =>
      verifyFamilyMergeTokens(
        { ...keepDoc, studentId: 'stu_9' },
        mergeDoc,
        'teacher_1',
        ['stu_1', 'stu_2']
      ),
    /مش بيغطي/
  );
});

check('OLD-C4.3: merged-away token foreign / not covering / covering an outsider → throws', () => {
  assert.throws(
    () =>
      verifyFamilyMergeTokens(
        keepDoc,
        { ...mergeDoc, ownerUid: 'teacher_2' },
        'teacher_1',
        ['stu_1', 'stu_2']
      ),
    /مش بتاع حسابك/
  );
  assert.throws(
    () =>
      verifyFamilyMergeTokens(
        keepDoc,
        { ...mergeDoc, studentId: 'stu_9' },
        'teacher_1',
        ['stu_1', 'stu_2']
      ),
    /مش بيغطي/
  );
  assert.throws(
    () =>
      verifyFamilyMergeTokens(
        keepDoc,
        { ...mergeDoc, studentId: 'stu_2', studentIds: ['stu_2', 'stu_9'] },
        'teacher_1',
        ['stu_1', 'stu_2']
      ),
    /برّه المجموعة/
  );
});

check('OLD-C4.4: merged-away doc missing or already revoked → no revoke, no throw', () => {
  assert.deepEqual(
    verifyFamilyMergeTokens(keepDoc, null, 'teacher_1', ['stu_1', 'stu_2']),
    { revokeMerge: false }
  );
  assert.deepEqual(
    verifyFamilyMergeTokens(keepDoc, { ...mergeDoc, revoked: true }, 'teacher_1', [
      'stu_1',
      'stu_2'
    ]),
    { revokeMerge: false }
  );
});

// ---------------------------------------------------------------------------
// OLD-C5 — portal page honours prefers-reduced-motion (source check)
// ---------------------------------------------------------------------------

check('OLD-C5.1: portal page has a reduced-motion block disabling its animations', () => {
  const src = read('src/pages/ParentPortalPage.tsx');
  assert.ok(
    src.includes('@media (prefers-reduced-motion: reduce)'),
    'page must carry a prefers-reduced-motion media query'
  );
  const block = src.slice(src.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.ok(block.includes('.pp-wrap { animation:none; }'), 'fade-in must be off');
  assert.ok(block.includes('.pp-spinner { animation:none; }'), 'spinner must stop');
  assert.ok(
    block.includes('.pp-ring .fg, .pp-scorebar i, .pp-skillbar i { transition:none; }'),
    'ring/score/skill transitions must be off'
  );
  assert.ok(block.includes('.pp-lang:active { transform:none; }'), 'press scale must be off');
});

check('OLD-C5.2: no stale banner/strings on parent page; empty stamp not formatted', () => {
  const src = read('src/pages/ParentPortalPage.tsx');
  // Abdo removed the big stale banner 2026-12-02; review20 fix3
  // deleted the dead stalePrefix/staleUnknown strings instead of
  // re-adding the banner. Freshness = the "last update" line only.
  assert.ok(!src.includes('staleUnknown'), 'dead stale strings must stay deleted');
  assert.ok(!src.includes('stalePrefix'), 'dead stale strings must stay deleted');
  assert.ok(
    src.includes("{dto.lastUpdatedAt ? formatDateTime(dto.lastUpdatedAt, uiLang) : '—'}"),
    'updated line must not format an empty stamp'
  );
});

console.log(`\n🎉 ALL OLD PORTAL SERVICE TESTS PASSED (${passed} checks)!`);
