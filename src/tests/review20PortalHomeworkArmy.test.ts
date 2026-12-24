/**
 * Review20 army18 (portal) + army19 (homework) fix tests.
 * Run: tsx src/tests/review20PortalHomeworkArmy.test.ts
 * (Not registered in package.json — integrator owns that.)
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyPortalTokenMutation,
  buildTokensByStudentMap,
  getFamilyStudentIds,
  isPortalSnapshotStale,
  pickReusableParentPortalToken,
  type ParentPortalTokenDoc
} from '../shared/parentPortalToken';
import {
  normalizeParentPortalDto,
  normalizeParentPortalFamilyList
} from '../shared/parentPortalTypes';
import { classifyParentConfirmPaymentResponse } from '../shared/parentPortalPaymentPresentation';
import { hashParentPortalSnapshot } from '../shared/parentPortalService';
import {
  advanceGamificationTimerBySeconds,
  computeHomeworkContentFingerprint,
  createInitialGamificationState,
  matchesHomeworkContentFingerprint
} from '../shared/homeworkGamification';
import { buildSeparatedHomeworkTrackingLists } from '../utils/homeworkFollowUpUtils';
import { preloadHomeworkLinkModule } from '../utils/lessonHomeworkLinkUtils';
await preloadHomeworkLinkModule(); // Bundle E: homework chunk on demand
import {
  clearPendingExitCheckpointIfUnchanged,
  resetExitCheckpointDedupeForTesting,
  sendExitProgressCheckpointKeepalive,
  storePendingExitCheckpoint
} from '../shared/homeworkCheckpointSync';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
let passed = 0;
function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve(fn()).then(() => {
    passed += 1;
    console.log(`  ✓ ${name}`);
  });
}

const doc = (over: Partial<ParentPortalTokenDoc>): ParentPortalTokenDoc => ({
  token: 'AbCdEfGhJkMn',
  studentId: 's1',
  ownerUid: 'u1',
  createdAt: '2026-12-01T00:00:00.000Z',
  revoked: false,
  lastSnapshotAt: null,
  ...over
});

async function main(): Promise<void> {
  await check('duplicate token pick is deterministic regardless of doc order', () => {
    const a = doc({ token: 'ZZZZZZZZZZZZ' });
    const b = doc({ token: 'AAAAAAAAAAAA' });
    // Both tokens use alphabet chars? A/Z are in alphabet, 12 chars.
    const p1 = pickReusableParentPortalToken([a, b], 's1');
    const p2 = pickReusableParentPortalToken([b, a], 's1');
    assert.equal(p1?.reuse.token, p2?.reuse.token);
    const map1 = buildTokensByStudentMap([a, b]);
    const map2 = buildTokensByStudentMap([b, a]);
    assert.equal(map1.get('s1')?.token, map2.get('s1')?.token);
    assert.equal(map1.get('s1')?.token, p1?.reuse.token, 'map pick == reuse pick');
  });

  await check('family ids dedupe, trim, primary first/included', () => {
    assert.deepEqual(
      getFamilyStudentIds(doc({ studentId: 's1', studentIds: ['s2', ' s2 ', '', 's3'] })),
      ['s1', 's2', 's3']
    );
    assert.deepEqual(getFamilyStudentIds(doc({ studentId: ' s1 ', studentIds: [] })), ['s1']);
  });

  await check('stale warning: far-future stamp is stale, small skew is fresh', () => {
    const now = Date.parse('2026-12-18T10:00:00.000Z');
    assert.equal(isPortalSnapshotStale(new Date(now + 60 * 60 * 1000).toISOString(), now), true);
    assert.equal(isPortalSnapshotStale(new Date(now + 60 * 1000).toISOString(), now), false);
    assert.equal(isPortalSnapshotStale(null, now), true);
  });

  await check('stale token after rotate: optimistic mutation detaches old, adds new', () => {
    const docs = [
      doc({ token: 'AAAAAAAAAAAA', studentId: 's1' }),
      doc({ token: 'BBBBBBBBBBBB', studentId: 's2', studentIds: ['s2', 's1'] })
    ];
    const next = applyPortalTokenMutation(docs, {
      kind: 'regenerated',
      studentId: 's1',
      token: 'CCCCCCCCCCCC',
      ownerUid: 'u1'
    });
    assert.equal(next.find((d) => d.token === 'AAAAAAAAAAAA')?.revoked, true, 'solo old revoked');
    const fam = next.find((d) => d.token === 'BBBBBBBBBBBB');
    assert.equal(fam?.revoked, false, 'family link survives for sibling');
    assert.deepEqual(fam?.studentIds, ['s2']);
    assert.equal(buildTokensByStudentMap(next).get('s1')?.token, 'CCCCCCCCCCCC');
    assert.equal(buildTokensByStudentMap(next).get('s2')?.token, 'BBBBBBBBBBBB');
    const revoked = applyPortalTokenMutation(next, { kind: 'revoked', studentId: 's1' });
    assert.equal(buildTokensByStudentMap(revoked).get('s1')?.revoked, true);
  });

  await check('malformed DTO normalizes, guest key never echoes raw token', () => {
    assert.equal(normalizeParentPortalDto(null), null);
    assert.equal(normalizeParentPortalDto({ student: { name: '' } }), null);
    assert.equal(normalizeParentPortalDto('x'), null);
    const dto = normalizeParentPortalDto(
      {
        student: { name: 'Kid', groupName: 5, avatarUrl: 'javascript:alert(1)' },
        homework: 'nope',
        attendance: null,
        payment: { status: 3, amountDue: 'abc' },
        cycle: { current: 'x', total: 0 },
        recordings: [{ url: '' }, { url: 'https://youtu.be/x', title: 't' }, 'junk'],
        courseGuestKey: 'AbCdEfGhJkMn',
        lastUpdatedAt: 123
      },
      'AbCdEfGhJkMn'
    );
    assert.ok(dto);
    assert.deepEqual(dto.homework, []);
    assert.equal(dto.payment.amountDue, 0);
    assert.equal(dto.cycle, null);
    assert.equal(dto.recordings?.length, 1);
    assert.equal(dto.courseGuestKey, undefined, 'raw token rejected as guest key');
    assert.equal(dto.student.avatarUrl, undefined);
    const ok = normalizeParentPortalDto(
      { student: { name: 'Kid' }, courseGuestKey: 'opaque-key-123' },
      'AbCdEfGhJkMn'
    );
    assert.equal(ok?.courseGuestKey, 'opaque-key-123');
    assert.deepEqual(
      normalizeParentPortalFamilyList([
        { studentId: 'a', name: 'A' },
        { studentId: 'a', name: 'dup' },
        { name: 'no id' },
        'junk',
        { studentId: ' b ', name: 'B' }
      ]).map((s) => s.studentId),
      ['a', 'b']
    );
  });

  await check("'I paid' 409 contract classification", () => {
    assert.equal(classifyParentConfirmPaymentResponse(200, { success: true }), 'sent');
    assert.equal(
      classifyParentConfirmPaymentResponse(409, { success: false, code: 'nothing_due' }),
      'nothing_due'
    );
    assert.equal(classifyParentConfirmPaymentResponse(409, { success: false }), 'error');
    assert.equal(classifyParentConfirmPaymentResponse(500, null), 'error');
    assert.equal(classifyParentConfirmPaymentResponse(200, { success: false }), 'error');
    const express = read('src/api/expressApp.ts');
    assert.ok(express.includes("code: 'nothing_due'"), 'server sends the code');
  });

  await check('malformed hash DTO: NaN != null, BigInt/circular do not throw', () => {
    const base: any = { studentId: 's1', lastUpdatedAt: 'x', payment: { amountDue: null } };
    const nan: any = { studentId: 's1', lastUpdatedAt: 'y', payment: { amountDue: NaN } };
    assert.notEqual(hashParentPortalSnapshot(base), hashParentPortalSnapshot(nan));
    const circ: any = { studentId: 's1', lastUpdatedAt: 'x' };
    circ.self = circ;
    circ.big = BigInt(7);
    assert.ok(hashParentPortalSnapshot(circ).startsWith('fnv1a:'));
  });

  await check('archived sweep not gated on local map; bulk single-flight (source)', () => {
    const hook = read('src/hooks/useParentPortalSnapshotPublisher.ts');
    assert.ok(hook.includes('archivedCleanRef'), 'server-confirmed clean set');
    assert.ok(!hook.includes('Gated on a local'), 'old local-map gate gone');
    assert.ok(hook.includes('pickReusableParentPortalToken(docs, student.id)'), 'duplicate pick');
    const mgmt = read('src/pages/ParentPortalManagementPage.tsx');
    assert.ok(mgmt.includes('bulkRunningRef'), 'bulk single-flight guard');
    assert.ok(mgmt.includes('buildTokensByStudentMap(tokens'), 'shared map pick');
    assert.ok(mgmt.includes('لا بيانات منشورة'), 'no-snapshot stale warning');
    const svc = read('src/shared/parentPortalService.ts');
    assert.ok(svc.includes('tokenRefreshInFlight'), 'token refresh single-flight');
  });

  await check('follow-up widget count: old/closed/archived-group/dup assignments excluded', () => {
    const now = new Date('2026-12-18T10:00:00');
    const mkHw = (over: any): any => ({
      id: 'hw1',
      title: 'HW',
      ownerUid: 'u1',
      status: 'active',
      createdAt: '2026-12-17T10:00:00.000Z',
      groupId: 'all',
      ...over
    });
    const lists = buildSeparatedHomeworkTrackingLists({
      lessons: [],
      groups: [{ id: 'gArch', name: 'Arch', status: 'archived' } as any],
      students: [],
      assignments: [
        mkHw({ id: 'hwFresh' }),
        mkHw({ id: 'hwOld', createdAt: '2026-11-01T10:00:00.000Z' }),
        mkHw({ id: 'hwClosed', status: 'closed' }),
        mkHw({ id: 'hwArchGroup', groupId: 'gArch' })
      ],
      submissions: [],
      currentOwnerUid: 'u1',
      now
    });
    assert.deepEqual(
      lists.onlineFollowUps.map((i) => i.assignmentId),
      ['hwFresh']
    );
    assert.equal(lists.normalFollowUps.length, 0);
  });

  await check('resume fingerprint covers prompt/type edits; legacy still matches', () => {
    const q1 = [{ id: 'a', correctAnswer: 'x', options: ['x', 'y'], promptMainText: 'P1', type: 'mcq' }];
    const q2 = [{ id: 'a', correctAnswer: 'x', options: ['x', 'y'], promptMainText: 'P2', type: 'mcq' }];
    assert.notEqual(computeHomeworkContentFingerprint(q1), computeHomeworkContentFingerprint(q2));
    assert.equal(matchesHomeworkContentFingerprint(computeHomeworkContentFingerprint(q1), q1), true);
    assert.equal(matchesHomeworkContentFingerprint(computeHomeworkContentFingerprint(q1), q2), false);
    // Legacy material (id+answer+options) from pre-army19 saves.
    const legacyMaterial = 'a=x[x|y]';
    let h = 5381;
    for (let i = 0; i < legacyMaterial.length; i++) h = ((h << 5) + h + legacyMaterial.charCodeAt(i)) >>> 0;
    const legacy = `fp_${legacyMaterial.length}_${h.toString(36)}`;
    assert.equal(matchesHomeworkContentFingerprint(legacy, q1), true);
  });

  await check('quiz timer throttling: wall-clock advance deducts hidden time', () => {
    const state = createInitialGamificationState(10, 10); // 600s
    const start = state.timeRemainingSeconds;
    const next = advanceGamificationTimerBySeconds(state, 65);
    assert.equal(next.timeRemainingSeconds, start - 65, '65 hidden seconds deducted at once');
    const frozen = { ...state, freezeRemainingSeconds: 5 };
    const afterFreeze = advanceGamificationTimerBySeconds(frozen, 8);
    assert.equal(afterFreeze.freezeRemainingSeconds, 0);
    assert.equal(afterFreeze.timeRemainingSeconds, start - 3, 'freeze seconds do not deduct');
    const player = read('src/pages/HomeworkPlayerPage.tsx');
    assert.ok(player.includes('advanceGamificationTimerBySeconds(prev, elapsedSeconds'), 'player uses wall clock');
  });

  await check('checkpoint race: compare-and-clear protects newer pending body', async () => {
    const store = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() {
        return store.size;
      }
    };
    storePendingExitCheckpoint('sub1', 'newer-body');
    clearPendingExitCheckpointIfUnchanged('sub1', 'older-body');
    assert.ok(store.size === 1, 'newer pending survives older clear');
    clearPendingExitCheckpointIfUnchanged('sub1', 'newer-body');
    assert.equal(store.size, 0, 'matching body clears');

    // Serialized sends: second (newer) checkpoint is not dropped while
    // the first is in flight, and lands after it.
    resetExitCheckpointDedupeForTesting();
    const order: string[] = [];
    let releaseFirst: () => void = () => {};
    (globalThis as any).fetch = (_url: string, init: any) => {
      const body = JSON.parse(init.body);
      order.push(`start:${body.responses.length}`);
      if (body.responses.length === 1) {
        return new Promise((resolve) => {
          releaseFirst = () => {
            order.push('end:1');
            resolve({ ok: true, status: 200 });
          };
        });
      }
      order.push(`end:${body.responses.length}`);
      return Promise.resolve({ ok: true, status: 200 });
    };
    const mkSub = (n: number): any => ({
      id: 'subRace',
      assignmentId: 'hw1',
      status: 'in_progress',
      totalQuestions: 10,
      responses: Array.from({ length: n }, (_, i) => ({
        questionId: `q${i}`,
        studentAnswer: 'x',
        isCorrect: true
      }))
    });
    const first = sendExitProgressCheckpointKeepalive(mkSub(1));
    const second = sendExitProgressCheckpointKeepalive(mkSub(2));
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(order, ['start:1'], 'newer send waits for older (no overwrite race)');
    releaseFirst();
    assert.equal(await first, true);
    assert.equal(await second, true, 'newer checkpoint not dropped');
    assert.deepEqual(order, ['start:1', 'end:1', 'start:2', 'end:2']);
    delete (globalThis as any).localStorage;
    delete (globalThis as any).fetch;
  });

  console.log(`\nreview20PortalHomeworkArmy: ${passed} checks passed`);
}

void main();
