import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import expressApp, { __getWorkspaceRelayStatsForTesting } from '../api/expressApp';
import {
  InMemoryAdminFirestore,
  setAdminFirestoreOverrideForTesting,
  resetAdminFirestoreForTesting,
  saveAuthoritativeAssignment,
  saveAuthoritativeSubmission,
  saveAuthoritativePublishedSet,
  getAuthoritativeShortLink
} from '../server/firebaseAdmin';
import {
  flushPendingHomeworkCloudWrites,
  getLocalAssignments,
  getOrCreateOpenParticipantId,
  getOrCreateStudentAttemptSecret,
  isShortIdRevokedLocally,
  markShortIdRevokedLocally,
  resolveHomeworkShortLink,
  saveLocalAssignment,
  __setHomeworkAuthUserForTests,
  __setHomeworkSyncTransportForTests
} from '../shared/homeworkStorageSync';
import {
  applyAnswerGamification,
  computeHomeworkContentFingerprint,
  createInitialGamificationState,
  dismissPendingBonusRound,
  tickGamificationTimer
} from '../shared/homeworkGamification';
import { splitStringIntoChunks, utf8ByteLength } from '../services/firebaseWorkspaceSync';

class MemoryStorage implements Storage {
  private store = new Map<string, string>();
  failWrites = false;
  get length(): number { return this.store.size; }
  clear(): void { this.store.clear(); }
  getItem(key: string): string | null { return this.store.get(key) ?? null; }
  key(index: number): string | null { return Array.from(this.store.keys())[index] ?? null; }
  removeItem(key: string): void { this.store.delete(key); }
  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('storage blocked');
    this.store.set(key, String(value));
  }
}
const mem = new MemoryStorage();
(globalThis as any).localStorage = mem;
(globalThis as any).window = {
  localStorage: mem,
  location: { origin: 'https://glueck.example.com', search: '', pathname: '/' },
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {}
};
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
if (typeof CustomEvent === 'undefined') {
  (globalThis as any).CustomEvent = class { type: string; detail: any; constructor(type: string, opts?: any) { this.type = type; this.detail = opts?.detail; } };
}
const read = (p: string) => readFileSync(p, 'utf8');
const owner = 'teacher_w5';
const hwBase = (id: string, extra: any = {}): any => ({
  id, ownerUid: owner, shortId: 'AbC1234', title: id, createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: 1000, isActive: true, status: 'active', cloudSynced: true, audienceMode: 'open',
  setSnapshot: { id: 'set1', items: [{ id: 'w1', german: 'die Schule', arabic: 'مدرسة' }] },
  allowedGameModes: ['classic_quiz'], questionCount: 10, targetQuestionCount: 10,
  allowReplay: true, ...extra
});

async function run(): Promise<void> {
  process.env.NODE_ENV = 'test';
  __setHomeworkAuthUserForTests({ uid: owner, email: 't@example.com' } as any);

  // S8-41: reopened homework resolves despite a stale local revoked mark
  mem.clear();
  markShortIdRevokedLocally('AbC1234');
  assert.equal(isShortIdRevokedLocally('AbC1234'), true);
  __setHomeworkSyncTransportForTests({
    fetchShortLink: async () => ({ status: 'resolved', assignment: hwBase('hw_reopened') })
  } as any);
  const reopened = await resolveHomeworkShortLink('AbC1234');
  assert.equal(reopened.status, 'resolved', 'S8-41 server asked before local revoked mark');
  assert.equal(isShortIdRevokedLocally('AbC1234'), false, 'S8-41 mark cleared on success');
  __setHomeworkSyncTransportForTests(null as any);

  // S8-44: one throwing pending assignment does not freeze the rest
  mem.clear();
  saveLocalAssignment(hwBase('hw_throws', { cloudSynced: false, shortId: 'Thr1111' }), false);
  saveLocalAssignment(hwBase('hw_ok', { cloudSynced: false, shortId: 'Ok22222' }), false);
  const pushed: string[] = [];
  __setHomeworkSyncTransportForTests({
    saveAssignment: async (a: any) => {
      if (a.id === 'hw_throws') throw new Error('SHORT_ID_COLLISION');
      pushed.push(a.id);
      return true;
    }
  } as any);
  const flushRes = await flushPendingHomeworkCloudWrites();
  assert.deepEqual(pushed, ['hw_ok'], 'S8-44 later assignments still flush');
  assert.equal(flushRes.syncedAssignments, 1, 'S8-44');
  assert.equal(getLocalAssignments(owner).find((a: any) => a.id === 'hw_ok')?.cloudSynced, true);
  __setHomeworkSyncTransportForTests(null as any);

  // S8-45: byte-accurate chunking with Arabic text
  const arabic = 'مدرسة '.repeat(200000); // 1.2M chars, ~2.2MB UTF-8
  const chunks = splitStringIntoChunks(arabic, 550000);
  assert.ok(chunks.length >= 4, 'S8-45 Arabic payload splits into enough chunks');
  for (const chunk of chunks) {
    assert.ok(utf8ByteLength(chunk) <= 550000, 'S8-45 every chunk within byte cap');
    assert.ok(Buffer.byteLength(chunk, 'utf8') <= 550000, 'S8-45 matches Buffer byte length');
  }
  assert.equal(chunks.join(''), arabic, 'S8-45 chunks reassemble exactly');
  assert.equal(utf8ByteLength('aم😀'), 1 + 2 + 4, 'S8-45 utf8 lengths');

  // S8-46: generation guard is never bypassed on read-quota
  const workspaceSrc = read('src/services/firebaseWorkspaceSync.ts');
  assert.ok(workspaceSrc.includes('SYNC_DEFERRED_READ_QUOTA'), 'S8-46 deferral error exists');
  assert.ok(!workspaceSrc.includes('0-read `setDoc`'), 'S8-46 blind delta write removed');
  const guardedWrite = workspaceSrc.slice(
    workspaceSrc.indexOf('export async function executeGenerationGuardedWrite'),
    workspaceSrc.indexOf('export async function executeGenerationGuardedDelete')
  );
  assert.ok(!guardedWrite.includes('await setDoc(targetDocRef'), 'S8-46 no blind setDoc in guarded write');

  // Server behavior: S8-43 / S8-116 / S8-119 / S8-120
  const db = new InMemoryAdminFirestore();
  setAdminFirestoreOverrideForTesting(db);
  try {
    // S8-43: no maxAttempts -> no full submissions scan on completion
    const unlimited = await saveAuthoritativeAssignment(
      hwBase('hw_unlimited', { shortId: 'Unl1111' }), owner
    );
    const sub = (id: string, extra: any = {}): any => ({
      id, assignmentId: unlimited.id, ownerUid: owner, studentId: 'stu1', studentName: 'Stu',
      attemptNumber: 1, status: 'completed', startedAt: '2026-12-09T00:00:00.000Z',
      completedAt: '2026-12-09T01:00:00.000Z', totalQuestions: 1,
      responses: [{ questionId: 'q1', isCorrect: true }], ...extra
    });
    db.resetReadCounts();
    await saveAuthoritativeSubmission(sub('sub_u1'), unlimited);
    const submissionReads = db.getReadCount('homework_submissions');
    assert.ok(submissionReads <= 3, `S8-43 completion without limit reads ${submissionReads} submission docs (no scan)`);

    // S8-119: in-progress doc cannot move assignment or change identity
    const other = await saveAuthoritativeAssignment(hwBase('hw_other', { shortId: 'Oth2222' }), owner);
    await saveAuthoritativeSubmission(
      sub('sub_move', { status: 'in_progress', completedAt: '' }), unlimited
    );
    await assert.rejects(
      () => saveAuthoritativeSubmission(
        sub('sub_move', { assignmentId: other.id, status: 'in_progress', completedAt: '' }), other
      ),
      (e: any) => e?.status === 403, 'S8-119 assignment move rejected'
    );
    await assert.rejects(
      () => saveAuthoritativeSubmission(
        sub('sub_move', { studentId: 'stu2', studentName: 'Stu', status: 'in_progress', completedAt: '' }), unlimited
      ),
      (e: any) => e?.status === 403, 'S8-119 identity change rejected'
    );

    // S8-120: short-link snapshot does not resolve when the parent is closed
    const linked = await saveAuthoritativeAssignment(hwBase('hw_linked', { shortId: 'Lnk3333' }), owner);
    const resolvedBefore = await getAuthoritativeShortLink('Lnk3333');
    assert.equal(resolvedBefore.status, 'resolved', 'S8-120 open parent resolves');
    // Close ONLY the parent doc, leaving the short-link snapshot untouched.
    const parentDoc = db.getAssignmentsMap().get('hw_linked');
    const parentPayload = JSON.parse(parentDoc.payloadJson);
    parentPayload.isActive = false;
    parentPayload.status = 'closed';
    db.getAssignmentsMap().set('hw_linked', {
      ...parentDoc, isActive: false, payloadJson: JSON.stringify(parentPayload)
    });
    const resolvedAfter = await getAuthoritativeShortLink('Lnk3333');
    assert.equal(resolvedAfter.status, 'revoked', 'S8-120 closed parent revokes snapshot link');
    assert.equal(linked.id, 'hw_linked');

    // S8-116: republish identical set after deletion rewrites it
    const setItem = {
      id: 'custom_set_w5', title: 'W5 Set', published: true,
      items: [{ id: 'i1', german: 'das Haus', arabic: 'المنزل' }]
    };
    const pub1 = await saveAuthoritativePublishedSet(setItem, owner);
    assert.equal(pub1.wrote, true, 'S8-116 first publish writes');
    const pub2 = await saveAuthoritativePublishedSet(setItem, owner);
    assert.equal(pub2.deduplicated, true, 'S8-116 identical republish dedups while doc exists');
    db.getSetsMap().delete('custom_set_w5');
    const pub3 = await saveAuthoritativePublishedSet(setItem, owner);
    assert.equal(pub3.wrote, true, 'S8-116 republish after delete rewrites');
    assert.ok(db.getSetsMap().has('custom_set_w5'), 'S8-116 doc restored');
  } finally {
    resetAdminFirestoreForTesting();
  }
  // S8-116 client: persisted hash cleared on delete + cloud verify on dedup
  const cloudSrc = read('src/shared/firebaseCloudSync.ts');
  assert.ok(cloudSrc.includes('clearPublishedSetHash(safeId)'), 'S8-116 persisted hash cleared');
  assert.ok(cloudSrc.includes('confirmedMissing'), 'S8-116 dedup verifies cloud existence');

  // S8-47: skipping a bonus round unfreezes the timer
  let gam = createInitialGamificationState(20);
  for (let i = 0; i < 10; i++) {
    gam = applyAnswerGamification(gam, { questionId: `q${i}`, questionIndex: i, isCorrect: true }).nextState;
  }
  assert.ok(gam.pendingBonusRound, 'S8-47 bonus round pending at streak 10');
  assert.equal(tickGamificationTimer(gam).timeRemainingSeconds, gam.timeRemainingSeconds, 'timer paused during round');
  const dismissed = dismissPendingBonusRound(gam);
  assert.equal(dismissed.pendingBonusRound, null, 'S8-47 skip clears pending round');
  assert.equal(dismissed.streak, 0, 'S8-47 streak resets');
  assert.ok(dismissed.appliedBonusRoundIds.includes(gam.pendingBonusRound!.roundId), 'S8-47 round recorded');
  assert.equal(
    tickGamificationTimer(dismissed).timeRemainingSeconds,
    dismissed.timeRemainingSeconds - 1,
    'S8-47 timer runs again after skip'
  );

  // S8-51: fingerprint changes with content
  const fp1 = computeHomeworkContentFingerprint([{ id: 'a', correctAnswer: 'x', options: ['x', 'y'] }]);
  const fp2 = computeHomeworkContentFingerprint([{ id: 'a', correctAnswer: 'y', options: ['x', 'y'] }]);
  assert.notEqual(fp1, fp2, 'S8-51 fingerprint tracks answers');

  // S8-125: blocked storage keeps identity values stable within the page
  mem.clear();
  mem.failWrites = true;
  const secret1 = getOrCreateStudentAttemptSecret('sub_blocked_w5');
  const secret2 = getOrCreateStudentAttemptSecret('sub_blocked_w5');
  assert.equal(secret1, secret2, 'S8-125 attempt secret stable when storage blocked');
  const pid1 = getOrCreateOpenParticipantId('hw_blocked', 'Omar');
  const pid2 = getOrCreateOpenParticipantId('hw_blocked', 'Omar');
  assert.equal(pid1, pid2, 'S8-125 participant id stable when storage blocked');
  mem.failWrites = false;

  // Player source pins: S8-48/49/50/51/121/122/123/124/126
  const player = read('src/pages/HomeworkPlayerPage.tsx');
  assert.ok(player.includes('disabled={submitting}'), 'S8-48 replay disabled while submitting');
  assert.ok(player.includes('finishingSubmissionId'), 'S8-48 save bound to attempt');
  assert.ok(player.includes('timerRunning') && player.includes('setUntimedMode(Boolean(saved.untimedMode))'), 'S8-49 timer state persisted/restored');
  assert.ok(player.includes('S8-50: revalidate the saved identity'), 'S8-50 resume revalidation');
  assert.ok(player.includes('contentFingerprint: computeHomeworkContentFingerprint(quizQuestions)'), 'S8-51 fingerprint saved');
  assert.ok(!player.includes('allSubmissions'), 'S8-121 dead cloud state removed');
  assert.ok(player.includes('S8-121: lobby attempt tracking is THIS DEVICE ONLY'), 'S8-121 local-only clarified');
  assert.ok(player.includes('explanationDelayMs'), 'S8-122 explanation reading delay');
  assert.ok(player.includes('whitespace-normal break-words'), 'S8-123 options wrap');
  assert.ok(!player.includes('flex-1 text-center truncate'), 'S8-123 no truncated option span');
  assert.ok(player.includes('normalizeArabicMeaning'), 'S8-124 meaning normalization');
  assert.ok(player.includes('S8-126: closed-homework errors must be visible'), 'S8-126 quiz error banner');

  // Express source pins: S8-115/117/118
  const expressSrc = read('src/api/expressApp.ts');
  assert.ok(expressSrc.includes('const canonicalProbeIds = Array.from('), 'S8-115 probe key from grading identity');
  assert.ok(expressSrc.includes('[body.exerciseId, body.itemId, body.verbId, body.infinitive, body.questionId]'), 'S8-115 canonical probe ids cover every grading identity');
  assert.ok(expressSrc.includes("error: 'Assignment id is required'"), 'S8-117 assignment id required');
  assert.ok(expressSrc.includes("error: 'Submission id is required'"), 'S8-117 submission id required');
  assert.ok(expressSrc.includes('WORKSPACE_RELAY_MAX_TOTAL_BYTES'), 'S8-118 relay global cap');
  assert.ok(expressSrc.includes('WORKSPACE_RELAY_TTL_MS'), 'S8-118 relay TTL');

  // S8-117 behavioral: submission without id -> 400, nothing saved as success
  const db2 = new InMemoryAdminFirestore();
  setAdminFirestoreOverrideForTesting(db2);
  const server = expressApp.listen(0);
  try {
    const assignment = await saveAuthoritativeAssignment(hwBase('hw_noid', { shortId: 'Noid111' }), owner);
    const address = server.address() as any;
    const res = await fetch(`http://127.0.0.1:${address.port}/api/homework/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assignmentId: assignment.id, shortId: 'Noid111', ownerUid: owner,
        studentName: 'Omar', status: 'completed', responses: []
      })
    });
    assert.equal(res.status, 400, 'S8-117 id-less submission rejected');
    const body = await res.json() as any;
    assert.equal(body.success, false, 'S8-117 no fake success');
    assert.equal(db2.getSubmissionsMap().size, 0, 'S8-117 nothing persisted');
    const stats = __getWorkspaceRelayStatsForTesting();
    assert.ok(stats.totalBytes >= 0 && stats.workspaces >= 0, 'S8-118 relay stats bounded');
  } finally {
    server.close();
    resetAdminFirestoreForTesting();
  }

  console.log('✓ eighthW5: all checks passed');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
