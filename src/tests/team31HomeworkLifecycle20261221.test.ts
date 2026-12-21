import assert from 'node:assert/strict';
import fs from 'node:fs';

// Team 31 (2026-12-21): online homework lifecycle / grading / guest.
// Storage mock first: identity helpers read window.localStorage.
class MockStorage {
  store = new Map<string, string>();
  failSet = false;
  get length() { return this.store.size; }
  clear() { this.store.clear(); }
  getItem(k: string) { return this.store.has(k) ? this.store.get(k)! : null; }
  key(i: number) { return Array.from(this.store.keys())[i] ?? null; }
  removeItem(k: string) { this.store.delete(k); }
  setItem(k: string, v: string) {
    if (this.failSet) throw new Error('QuotaExceededError');
    this.store.set(k, String(v));
  }
}
const mockStorage = new MockStorage();
(globalThis as any).localStorage = mockStorage;
(globalThis as any).window = {
  localStorage: mockStorage,
  location: { origin: 'https://glueck.example.com', search: '', pathname: '/' },
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {}
};

let checks = 0;
const check = (name: string, fn: () => void | Promise<void>) =>
  Promise.resolve().then(fn).then(() => { checks += 1; console.log(`ok ${name}`); });

async function run(): Promise<void> {
  const hw = await import('../shared/homeworkStorageSync');
  const api = await import('../api/expressApp');
  const admin = await import('../server/firebaseAdmin');

  await check('deleted/revoked assignment is not open for students (client rule matches server)', () => {
    const base: any = { id: 'hw_t31', isActive: true, status: 'active' };
    assert.equal(hw.isHomeworkAssignmentOpenForStudents(base), true);
    assert.equal(hw.isHomeworkAssignmentOpenForStudents({ ...base, status: 'deleted' }), false);
    assert.equal(hw.isHomeworkAssignmentOpenForStudents({ ...base, deleted: true }), false);
    assert.equal(hw.isHomeworkAssignmentOpenForStudents({ ...base, revoked: true }), false);
  });

  await check('guest participant + device identity stay stable when localStorage writes fail (quota)', () => {
    mockStorage.failSet = true;
    try {
      const p1 = hw.getOrCreateOpenParticipantId('hw_t31_quota', 'Guest Kid');
      const p2 = hw.getOrCreateOpenParticipantId('hw_t31_quota', 'Guest Kid');
      assert.equal(p1, p2, 'participant id must not regenerate per call');
      const d1 = hw.getOrCreateStudentDeviceToken('hw_t31_quota', 'student_x');
      const d2 = hw.getOrCreateStudentDeviceToken('hw_t31_quota', 'student_x');
      assert.equal(d1, d2, 'device token must not regenerate per call');
      const other = hw.getOrCreateOpenParticipantId('hw_t31_quota', 'Other Kid');
      assert.notEqual(other, p1, 'different guest names stay separate');
    } finally {
      mockStorage.failSet = false;
    }
  });

  await check('missing_two_letters without valid indices is unverifiable (full word not server-verified)', async () => {
    const targetHw: any = {
      id: 'hw_t31_missing',
      questionTypes: ['missing_two_letters'],
      questionCount: 1,
      targetQuestionCount: 1,
      selectedItemIds: ['it1'],
      setSnapshot: { id: 'set1', items: [{ id: 'it1', german: 'der Hund', arabic: 'كلب' }] }
    };
    const noIdx = await (api as any).__gradeServerHomeworkResponsesForTesting(targetHw, [
      { questionId: 'q1', itemId: 'it1', questionType: 'missing_two_letters', germanWord: 'der Hund', studentAnswer: 'Hund', isCorrect: true }
    ], { requireKnownQuestion: true });
    assert.equal(noIdx.valid, true);
    assert.equal(noIdx.verifiedResponses[0].serverVerified, false);
    assert.equal(noIdx.verifiedResponses[0].isCorrect, false, 'index-less claim must not count correct');
    const badIdx = await (api as any).__gradeServerHomeworkResponsesForTesting(targetHw, [
      { questionId: 'q1', itemId: 'it1', questionType: 'missing_two_letters', germanWord: 'der Hund', missingIndices: [99, -1], studentAnswer: 'Hund', isCorrect: true }
    ], { requireKnownQuestion: true });
    assert.equal(badIdx.verifiedResponses[0].isCorrect, false);
    const withIdx = await (api as any).__gradeServerHomeworkResponsesForTesting(targetHw, [
      { questionId: 'q1', itemId: 'it1', questionType: 'missing_two_letters', germanWord: 'der Hund', missingIndices: [1, 2], studentAnswer: 'un', isCorrect: false }
    ], { requireKnownQuestion: true });
    assert.equal(withIdx.verifiedResponses[0].serverVerified, true);
    assert.equal(withIdx.verifiedResponses[0].isCorrect, true, 'indexed missing-two still grades');
  });

  await check('startedAt never stored after completedAt (independent clamping)', () => {
    const fields = (api as any).pickClientSubmissionFields(
      {
        id: 'sub_t31_time',
        startedAt: new Date(Date.now() + 4 * 60 * 1000).toISOString(),
        completedAt: new Date(Date.now() - 60 * 1000).toISOString()
      },
      false,
      { createdAt: new Date(Date.now() - 86400000).toISOString() }
    );
    assert.ok(Date.parse(fields.startedAt) <= Date.parse(fields.completedAt), `${fields.startedAt} <= ${fields.completedAt}`);
  });

  await check('authoritative save rejects status=deleted / revoked parent assignment', async () => {
    for (const parent of [
      { id: 'hw_t31_del', ownerUid: 'teacher1', isActive: true, status: 'deleted' },
      { id: 'hw_t31_rev', ownerUid: 'teacher1', isActive: true, status: 'active', revoked: true }
    ]) {
      await assert.rejects(
        () => admin.saveAuthoritativeSubmission(
          { id: `sub_${parent.id}`, assignmentId: parent.id, studentName: 'Kid', status: 'completed', completedAt: new Date().toISOString(), responses: [] },
          parent
        ),
        (err: any) => err?.status === 403
      );
    }
  });

  await check('close/reopen toggle cannot resurrect a deleted assignment', async () => {
    const key = hw.getAssignmentsStorageKey(null);
    mockStorage.setItem(key, JSON.stringify([{
      id: 'hw_t31_deleted_local', title: 'Gone', isActive: true, status: 'deleted',
      audienceMode: 'open', allowedGameModes: ['classic_quiz'], questionCount: 1,
      maxAttempts: 1, allowReplay: false, createdAt: new Date().toISOString(),
      createdBy: 'Teacher', setSnapshot: { id: 's', items: [] }
    }]));
    const res = await hw.setHomeworkAssignmentActiveStatus('hw_t31_deleted_local', true);
    assert.equal(res.assignment, null);
    assert.equal(res.cloudSynced, false);
  });

  await check('check-answer probe bucket uses grading type precedence (type before questionType for vocab)', () => {
    const src = fs.readFileSync(new URL('../api/expressApp.ts', import.meta.url), 'utf8');
    assert.ok(src.includes("String(body.type || body.questionType || '')"), 'vocab probe type reads type first like grading');
    assert.ok(src.includes("rawProbeQuestionType === 'verb_sentence'"), 'verb probe keeps questionType precedence');
  });

  console.log(`team31 homework: ${checks} checks passed`);
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
