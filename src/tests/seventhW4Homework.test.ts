import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  __gradeServerHomeworkResponsesForTesting,
  __resolveHomeworkScoreDenominatorForTesting
} from '../api/expressApp';
import {
  InMemoryAdminFirestore,
  setAdminFirestoreOverrideForTesting,
  resetAdminFirestoreForTesting,
  saveAuthoritativeAssignment,
  saveAuthoritativeSubmission,
  deleteAuthoritativeSubmissionsForStudent,
  listAuthoritativeSubmissionsPage
} from '../server/firebaseAdmin';
import {
  applyCloudAssignmentsSnapshot,
  calculateTotalHomeworkQuestions,
  deduplicateSubmissions,
  flushPendingHomeworkCloudWrites,
  getHomeworkAutoCloseAtMs,
  getHomeworkLocalTruncationWarning,
  getLocalAssignments,
  getLocalSubmissions,
  isHomeworkAssignmentOpenForStudents,
  saveLocalAssignment,
  writeLocalAssignmentsForScope,
  writeLocalSubmissionsForScope,
  __setHomeworkAuthUserForTests,
  __setHomeworkSyncTransportForTests
} from '../shared/homeworkStorageSync';
import {
  resetExitCheckpointDedupeForTesting,
  sendExitProgressCheckpointKeepalive,
  serializeKeepaliveCheckpointBody
} from '../shared/homeworkCheckpointSync';
import { serializeSafeFirestorePayload } from '../shared/firebaseCloudSync';

class MemoryStorage implements Storage {
  private store = new Map<string, string>();
  get length(): number { return this.store.size; }
  clear(): void { this.store.clear(); }
  getItem(key: string): string | null { return this.store.get(key) ?? null; }
  key(index: number): string | null { return Array.from(this.store.keys())[index] ?? null; }
  removeItem(key: string): void { this.store.delete(key); }
  setItem(key: string, value: string): void { this.store.set(key, String(value)); }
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
const hwBase = (id: string, ownerUid: string, extra: any = {}): any => ({
  id, ownerUid, shortId: 'AbC1234', title: id, createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: 1000, isActive: true, status: 'active', cloudSynced: true, audienceMode: 'open',
  setSnapshot: { id: 'set1', items: [{ id: 'w1', german: 'die Schule', arabic: 'مدرسة', missingLetterWord: 'Sch_le' }] },
  allowedGameModes: ['classic_quiz'], questionCount: 40, targetQuestionCount: 40,
  maxAttempts: 3, allowReplay: true, ...extra
});

async function run(): Promise<void> {
  process.env.NODE_ENV = 'test';
  const owner = 'teacher_w4';
  __setHomeworkAuthUserForTests({ uid: owner, email: 't@example.com' } as any);

  // S7-28 missing letter / two letters + legacy checkpoint compat.
  // Declared stage counts (as real assignments carry): Review17 #8
  // caps correct answers per canonical question only when counts are
  // absent, and q1/q3 are the same canonical missing question.
  const target = hwBase('hw_grade', owner, {
    questionTypes: ['missing_letter', 'missing_two_letters'],
    questionTypeCounts: { missing_letter: 3, missing_two_letters: 1 }
  });
  let graded = await __gradeServerHomeworkResponsesForTesting(target, [
    { questionId: 'q1', itemId: 'w1', questionType: 'missing_letter', expectedField: 'missingLetterWord', missingIndex: 3, studentAnswer: 'U', isCorrect: true },
    { questionId: 'q2', itemId: 'w1', questionType: 'missing_letter', expectedField: 'missingLetterWord', missingIndex: 3, studentAnswer: 'X', isCorrect: true },
    { questionId: 'q3', itemId: 'w1', questionType: 'missing_two_letters', expectedField: 'missingLetterWord', missingIndices: [2, 3], studentAnswer: 'die Schule', isCorrect: true },
    { questionId: 'q4', itemId: 'w1', questionType: 'missing_letter', expectedField: 'missingLetterWord', studentAnswer: 'U', isCorrect: true }
  ], { requireKnownQuestion: true });
  assert.equal(graded.valid, true, graded.error);
  // Review18 #6 superseded the legacy leg: an index-less missing-letter
  // claim never counts correct (deleting the index minted claimed-
  // correct answers); the client claim survives for the teacher view.
  assert.deepEqual(graded.verifiedResponses.map((r: any) => r.isCorrect), [true, false, true, false], 'S7-28');
  assert.equal(graded.verifiedResponses[3].serverVerified, false, 'S7-28 legacy missingIndex unverifiable');
  assert.equal(graded.verifiedResponses[3].clientIsCorrect, true, 'Review18 #6 client claim preserved');

  // S7-31 duplicate questionId deduped (first wins)
  graded = await __gradeServerHomeworkResponsesForTesting(target, [
    { questionId: 'dup', itemId: 'w1', questionType: 'missing_letter', missingIndex: 3, studentAnswer: 'U', isCorrect: true },
    { questionId: 'dup', itemId: 'w1', questionType: 'missing_letter', missingIndex: 3, studentAnswer: 'U', isCorrect: true },
    { questionId: 'dup', itemId: 'w1', questionType: 'missing_letter', missingIndex: 3, studentAnswer: 'X', isCorrect: false }
  ], { requireKnownQuestion: true });
  assert.equal(graded.verifiedResponses.length, 1, 'S7-31');

  // S7-33 denominator = expected total, not answered
  assert.equal(__resolveHomeworkScoreDenominatorForTesting(target, 1, 1, false), 40, 'S7-33');
  assert.equal(__resolveHomeworkScoreDenominatorForTesting({ questionCount: 0 }, 1, 40, false), 40, 'S7-33 client total fallback');
  assert.equal(__resolveHomeworkScoreDenominatorForTesting(target, 5, 40, true), 40, 'S7-33 in-progress');

  // Server persistence: S7-29 / 33 / 36 / 40 pagination
  const db = new InMemoryAdminFirestore();
  setAdminFirestoreOverrideForTesting(db);
  try {
    const assignment = await saveAuthoritativeAssignment(hwBase('hw_w4', owner, { maxAttempts: 1, allowReplay: false }), owner);
    const sub = (id: string, attempt: number, status: string, startedAt = '2026-12-09T00:00:00.000Z'): any => ({
      id, assignmentId: assignment.id, ownerUid: owner, studentId: 'stu1', studentName: 'Stu',
      attemptNumber: attempt, status, startedAt, completedAt: status === 'completed' ? '2026-12-09T01:00:00.000Z' : '',
      totalQuestions: 1, responses: [{ questionId: 'q1', isCorrect: true }]
    });
    const first = await saveAuthoritativeSubmission(sub('sub_a1', 1, 'completed'), assignment);
    assert.equal(first.submission.totalQuestions, 40, 'S7-33 stored denominator');
    assert.equal(first.submission.scorePercentage, 3, 'S7-33 1/40');
    // checkpoint transition must count toward maxAttempts/allowReplay
    await saveAuthoritativeSubmission(sub('sub_a2', 2, 'in_progress'), assignment);
    await assert.rejects(() => saveAuthoritativeSubmission(sub('sub_a2', 2, 'completed'), assignment),
      (e: any) => e?.status === 403 && e?.code === 'MAX_ATTEMPTS_REACHED', 'S7-29 transition');
    // S7-36 tombstone blocks old re-upload, allows genuinely new attempt
    const del = await deleteAuthoritativeSubmissionsForStudent(owner, assignment.id, { studentId: 'stu1' });
    assert.ok(del.deletedCount >= 1);
    await assert.rejects(() => saveAuthoritativeSubmission(sub('sub_a1', 1, 'completed'), assignment),
      (e: any) => e?.status === 410, 'S7-36 resurrection blocked');
    const fresh = await saveAuthoritativeSubmission(sub('sub_new', 1, 'in_progress', new Date(Date.now() + 1000).toISOString()), assignment);
    assert.equal(fresh.submission.id, 'sub_new', 'S7-36 new attempt after erasure allowed');
    // S7-40 pagination: unknown cursor terminates instead of looping first page
    const page = await listAuthoritativeSubmissionsPage(owner, assignment.id, { limit: 1, cursor: 'missing_cursor_doc' });
    assert.deepEqual(page, { submissions: [], nextCursor: null, hasMore: false }, 'S7-40 pagination cursor');
    // S7-37 reads before writes (source order; in-memory tx cannot enforce Firestore rule)
    const adminSrc = read('src/server/firebaseAdmin.ts');
    const saveFn = adminSrc.slice(adminSrc.indexOf('export async function saveAuthoritativeAssignment'));
    assert.ok(saveFn.indexOf('oldShortSnap') < saveFn.indexOf('transaction.set(docRef'), 'S7-37');
    assert.ok(read('src/shared/components/LernstudioHomeworkModal.tsx').includes('deleteStudentHomeworkData'), 'S7-36 UI wired');
  } finally { resetAdminFirestoreForTesting(); }

  // S7-30 pending local edit survives cloud snapshot + flush pushes it
  mem.clear();
  const localHw = hwBase('hw_pending', owner, { title: 'Edited offline', cloudSynced: false, updatedAt: 5000, status: 'closed', isActive: false });
  saveLocalAssignment(localHw, false);
  applyCloudAssignmentsSnapshot([hwBase('hw_pending', owner, { title: 'Old cloud', updatedAt: 1000 })], owner, owner);
  let stored = getLocalAssignments(owner).find((a: any) => a.id === 'hw_pending') as any;
  assert.equal(stored.title, 'Edited offline', 'S7-30 snapshot preserves pending');
  assert.equal(stored.cloudSynced, false, 'S7-30 pending flag kept');
  const pushed: any[] = [];
  __setHomeworkSyncTransportForTests({ saveAssignment: async (a: any) => { pushed.push(a); return true; } } as any);
  await flushPendingHomeworkCloudWrites();
  assert.equal(pushed.length, 1, 'S7-30 flush pushes edited (not only create-pending)');
  __setHomeworkSyncTransportForTests(null as any);

  // S7-32 winner cloudSynced only
  const deduped = deduplicateSubmissions([
    { id: 's1', assignmentId: 'hw1', studentId: 'st', attemptNumber: 1, status: 'completed', completedAt: '2026-12-09T00:00:00Z', cloudSynced: false, responses: [{ questionId: 'q' }] } as any,
    { id: 's1', assignmentId: 'hw1', studentId: 'st', attemptNumber: 1, status: 'in_progress', cloudSynced: true, responses: [] } as any
  ]);
  assert.equal(deduped[0].status, 'completed');
  assert.equal(deduped[0].cloudSynced, false, 'S7-32');

  // S7-34 deadline hard close at Cairo end-of-day; dueDate +14d grace
  assert.equal(getHomeworkAutoCloseAtMs({ deadline: '2026-12-10' } as any), Date.UTC(2026, 11, 10, 21, 59, 59, 999), 'S7-34 Cairo deadline');
  assert.equal(getHomeworkAutoCloseAtMs({ dueDate: '2026-12-10' } as any), Date.UTC(2026, 11, 24, 21, 59, 59, 999), 'S7-34 due grace');
  assert.equal(isHomeworkAssignmentOpenForStudents({ id: 'x', deadline: '2026-12-10', isActive: true } as any, Date.UTC(2026, 11, 11, 0, 0, 0)), false, 'S7-34 client matches server');

  // S7-35 checkpoint 4xx stored pending; compaction keeps grading ids
  mem.clear(); resetExitCheckpointDedupeForTesting();
  (globalThis as any).fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: 'bad' }) });
  const sent = await sendExitProgressCheckpointKeepalive({
    id: 'sub_cp', assignmentId: 'hw_cp', studentName: 'S', attemptNumber: 1, status: 'in_progress',
    startedAt: '2026-12-09T00:00:00Z', completedAt: '', timeSpentSeconds: 1, totalQuestions: 10,
    correctAnswersCount: 1, scorePercentage: 10, responses: [{ questionId: 'q1', germanWord: 'Schule', studentAnswer: 'U', correctAnswer: 'U', isCorrect: true, timeSpentSeconds: 1 }]
  } as any);
  assert.equal(sent, false);
  assert.ok(mem.getItem('gluck_hw_pending_checkpoint_sub_cp'), 'S7-35 400 kept pending');
  const big = serializeKeepaliveCheckpointBody({ id: 'x', responses: Array.from({ length: 80 }, (_, i) => ({
    questionId: `q${i}`, itemId: `item${i}`, exerciseId: `ex${i}`, verbId: `v${i}`, expectedField: 'german',
    grammarType: 'g', questionType: 'missing_letter', missingIndex: 1, germanWord: 'x'.repeat(900),
    studentAnswer: 'y'.repeat(900), correctAnswer: 'z'.repeat(900), promptText: 'p'.repeat(900), isCorrect: true
  })) });
  const parsedBig = JSON.parse(big);
  assert.equal(parsedBig.responses[0].itemId, 'item0', 'S7-35 itemId kept');
  assert.equal(parsedBig.responses[0].exerciseId, 'ex0', 'S7-35 exerciseId kept');
  assert.equal(parsedBig.responses[0].missingIndex, 1, 'S7-35 missingIndex kept');

  // S7-38 caps exempt pending + warning recorded
  mem.clear(); __setHomeworkAuthUserForTests({ uid: owner } as any);
  const manyHw = Array.from({ length: 160 }, (_, i) => hwBase(`hw_cap_${i}`, owner, { cloudSynced: i !== 159, updatedAt: i }));
  writeLocalAssignmentsForScope(manyHw as any, owner);
  assert.ok(getLocalAssignments(owner).some((a: any) => a.id === 'hw_cap_159'), 'S7-38 pending assignment kept');
  const manySubs = Array.from({ length: 610 }, (_, i) => ({
    id: `sub_cap_${i}`, assignmentId: 'hw_cap_0', ownerUid: owner, studentId: `st${i}`, studentName: 'S',
    attemptNumber: 1, status: 'completed', startedAt: '2026-12-01T00:00:00Z', completedAt: '2026-12-01T01:00:00Z',
    updatedAt: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(), cloudSynced: i !== 0, totalQuestions: 1,
    correctAnswersCount: 1, scorePercentage: 100, timeSpentSeconds: 1, responses: []
  }));
  writeLocalSubmissionsForScope(manySubs as any, owner);
  assert.ok(getLocalSubmissions(owner).some((s: any) => s.id === 'sub_cap_0'), 'S7-38 pending submission kept');
  assert.ok(getHomeworkLocalTruncationWarning(), 'S7-38 truncation warning');

  // S7-39 resume prompt
  const player = read('src/pages/HomeworkPlayerPage.tsx');
  assert.ok(player.includes('pendingResumeSession') && player.includes('لست أنا'), 'S7-39');

  // S7-40 payload / dedupe sig / short-link gate / duplicate types
  const payload = JSON.parse(serializeSafeFirestorePayload({
    id: 'x', responses: Array.from({ length: 200 }, (_, i) => ({ questionId: `q${i}`, itemId: `i${i}`, studentAnswer: 'a', promptText: 'p'.repeat(3000) }))
  }, 440000));
  assert.equal(payload.responses.length, 200, 'S7-40 responses not truncated');
  const cloudSrc = read('src/shared/firebaseCloudSync.ts');
  assert.ok(cloudSrc.includes('itemId: r?.itemId') || cloudSrc.includes('item: (r as any)?.itemId'), 'S7-40 dedupe sig grading ids');
  assert.ok(cloudSrc.includes('if (cleanShortId && firestoreSaved)'), 'S7-40 no orphan short link');
  assert.equal(calculateTotalHomeworkQuestions(2, ['choice_2', 'choice_2'] as any), 2, 'S7-40 duplicate types');
  assert.ok(player.includes('new Set(assignment.questionTypes)'), 'S7-40 player dedupes types');

  console.log('seventhW4Homework: all passed');
}
run().catch((e) => { console.error(e); process.exit(1); });
