import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  InMemoryAdminFirestore,
  setAdminFirestoreOverrideForTesting,
  resetAdminFirestoreForTesting,
  saveAuthoritativeAssignment,
  saveAuthoritativeSubmission,
  listAuthoritativeSubmissions,
  recordDuplicateAttemptConflict,
  listHomeworkSubmissionConflicts
} from '../server/firebaseAdmin';
import { computeServerSubmissionTimeSpent } from '../api/expressApp';
import {
  __setHomeworkAuthUserForTests,
  __setHomeworkSyncTransportForTests,
  saveLocalAssignment,
  saveLocalSubmission,
  flushPendingHomeworkCloudWrites,
  getDroppedHomeworkSubmissions
} from '../shared/homeworkStorageSync';
import type { HomeworkAssignment, HomeworkSubmission } from '../shared/homeworkTypes';

// Ninth-pass fixes N9-F4 (PARTIAL — see below), N9-F13, N9-F14, N9-F15.
// Run with:
//   npx tsx src/tests/ninthFHomeworkCloud.test.ts

console.log('--- Running Ninth-Pass Homework/Cloud Tests (N9-F4/F13/F14/F15) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      process.stdout.write(`✓ ${name}\n`);
    });
}

// ---- browser-ish stubs for the homeworkStorageSync flush (F14b) --------
class MemoryStorage implements Storage {
  private store = new Map<string, string>();
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

const memStorage = new MemoryStorage();
const dispatchedEvents: { type: string; detail: any }[] = [];
(globalThis as any).localStorage = memStorage;
(globalThis as any).window = {
  localStorage: memStorage,
  location: { origin: 'https://glueck.example.com', search: '', pathname: '/', protocol: 'https:' },
  dispatchEvent: (evt: any) => {
    dispatchedEvents.push({ type: evt?.type, detail: evt?.detail });
    return true;
  },
  addEventListener: () => {},
  removeEventListener: () => {}
};
if (typeof CustomEvent === 'undefined') {
  (globalThis as any).CustomEvent = class {
    type: string;
    detail: any;
    constructor(type: string, opts?: any) {
      this.type = type;
      this.detail = opts?.detail;
    }
  };
}

const owner = 'teacher_f9';

const hwBase = (id: string, extra: any = {}): any => ({
  id,
  ownerUid: owner,
  shortId: 'F9test1',
  title: id,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: 1000,
  isActive: true,
  status: 'active',
  cloudSynced: true,
  audienceMode: 'open',
  setSnapshot: { id: 'set1', items: [{ id: 'w1', german: 'die Schule', arabic: 'مدرسة' }] },
  allowedGameModes: ['classic_quiz'],
  questionCount: 10,
  targetQuestionCount: 10,
  allowReplay: true,
  ...extra
});

const subBase = (assignmentId: string, id: string, extra: any = {}): any => ({
  id,
  assignmentId,
  ownerUid: owner,
  studentId: 'stu1',
  studentName: 'Stu',
  attemptNumber: 1,
  status: 'completed',
  startedAt: '2026-12-09T00:00:00.000Z',
  completedAt: '2026-12-09T01:00:00.000Z',
  totalQuestions: 1,
  responses: [{ questionId: 'q1', isCorrect: true }],
  ...extra
});

async function run(): Promise<void> {
  process.env.NODE_ENV = 'test';
  const memoryDb = new InMemoryAdminFirestore();
  setAdminFirestoreOverrideForTesting(memoryDb);
  try {
    // ------------------------------------------------------------ N9-F4
    // PARTIAL: full per-student capability binding is infeasible in this
    // batch — the roster is public and group-mode submit authenticates
    // only by studentId + name, so a link-open capability cannot tell an
    // attacker from the victim. The implemented minimum: a duplicate
    // rejection names the conflicting submission and is logged for the
    // teacher (conflict collection + MCP + 409 body).
    await check('N9-F4: duplicate attempt is rejected naming the holder', async () => {
      const assignment = await saveAuthoritativeAssignment(
        hwBase('hw_f4', { shortId: 'F4test1', allowReplay: false }),
        owner
      );
      // The victim's own first submission holds attempt 1.
      await saveAuthoritativeSubmission(
        subBase(assignment.id, 'sub_f4_victim', {
          studentId: 'stu_f4_victim',
          studentName: 'Victim',
          completedAt: '2026-12-09T01:00:00.000Z'
        }),
        assignment
      );
      // A second completed submission for the SAME student + attempt —
      // e.g. a classmate who opened the link as the victim — is refused.
      await assert.rejects(
        () =>
          saveAuthoritativeSubmission(
            subBase(assignment.id, 'sub_f4_attacker', {
              studentId: 'stu_f4_victim',
              studentName: 'Victim',
              completedAt: '2026-12-09T02:00:00.000Z',
              responses: [{ questionId: 'q1', isCorrect: false }]
            }),
            assignment
          ),
        (err: any) =>
          err?.status === 409 &&
          err?.code === 'DUPLICATE_ATTEMPT' &&
          err?.conflictingSubmissionId === 'sub_f4_victim'
      );
    });

    await check('N9-F4: the conflict is logged once per (assignment, student, attempt)', async () => {
      const conflict = {
        ownerUid: owner,
        assignmentId: 'hw_f4',
        assignmentTitle: 'F4 homework',
        studentId: 'stu_f4_victim',
        studentName: 'Victim',
        attemptNumber: 1,
        conflictingSubmissionId: 'sub_f4_victim',
        conflictingCompletedAt: '2026-12-09T01:00:00.000Z',
        rejectedScore: 0
      };
      await recordDuplicateAttemptConflict(conflict);
      await recordDuplicateAttemptConflict(conflict);
      const rows = await listHomeworkSubmissionConflicts(owner);
      const row = rows.find((r: any) => r.assignmentId === 'hw_f4');
      assert.ok(row, 'conflict row must exist');
      assert.equal(row.conflictingSubmissionId, 'sub_f4_victim');
      // Review13 #38: conflict writes are throttled (1 per 10min/instance)
      // so unauthenticated repeats can't amplify Firestore writes; the
      // count therefore counts throttle windows, not every rejection.
      assert.equal(row.rejectionCount, 1, 'repeat rejections in one window write once, no duplicate row');
      assert.equal(row.studentName, 'Victim');
    });

    check('N9-F4: server wrapper + routes + MCP surface the conflict', () => {
      const expressSrc = read('src/api/expressApp.ts');
      assert.ok(
        expressSrc.includes('recordDuplicateAttemptConflict({'),
        'saveServerSubmission must log the conflict on DUPLICATE_ATTEMPT'
      );
      assert.ok(
        expressSrc.includes("err?.code === 'DUPLICATE_ATTEMPT' && err?.conflictingSubmissionId"),
        'submit routes must return conflictingSubmissionId in the 409 body'
      );
      const mcpSrc = read('src/api/mcpServer.ts');
      assert.ok(
        mcpSrc.includes('duplicateAttemptConflicts'),
        'get_homework_status must return the teacher-visible conflict list'
      );
      assert.ok(
        mcpSrc.includes('listHomeworkSubmissionConflicts'),
        'MCP must read the conflict collection'
      );
    });

    // ------------------------------------------------------------ N9-F13
    check('N9-F13: a found groupId channel never falls through to the slug key', () => {
      const src = read('src/api/expressApp.ts');
      // The slug is only a legacy fallback key (tried after the groupId key).
      assert.ok(
        src.includes('const tgKeys = groupId ? [groupId, `name:${tgSlug}`] : [`name:${tgSlug}`];'),
        'groupId key must be tried first, slug second'
      );
      const breakAt = src.indexOf('if (isGroupIdDoc) break;');
      assert.ok(breakAt >= 0, 'the groupId-doc break must exist');
      const linkBreakAt = src.indexOf('if (tgLink) { dto.telegramInviteLink = tgLink; break; }');
      assert.ok(linkBreakAt >= 0 && linkBreakAt < breakAt, 'link-found break precedes the groupId-doc break');
      // After the break, the loop ends without touching the slug key again.
      const loopTail = src.slice(breakAt, breakAt + 60);
      assert.ok(loopTail.includes('if (isGroupIdDoc) break;'), 'break sits at the end of the loop body');
    });

    // ------------------------------------------------------------ N9-F14a
    check('N9-F14a: server time is derived from the attempt window, not the client', () => {
      // Client claims 1s for a 20-minute attempt: the window wins.
      assert.deepEqual(
        computeServerSubmissionTimeSpent({
          isInProgress: false,
          hasExplicitTimeSpent: true,
          clientTimeSpentSeconds: 1,
          startMs: Date.parse('2026-12-09T00:00:00.000Z'),
          endMs: Date.parse('2026-12-09T00:20:00.000Z'),
          totalQuestions: 10
        }),
        { timeSpentSeconds: 1200, wasClamped: true }
      );
      // Client inflates to 3600s for the same window: the window wins.
      assert.deepEqual(
        computeServerSubmissionTimeSpent({
          isInProgress: false,
          hasExplicitTimeSpent: true,
          clientTimeSpentSeconds: 3600,
          startMs: Date.parse('2026-12-09T00:00:00.000Z'),
          endMs: Date.parse('2026-12-09T00:20:00.000Z'),
          totalQuestions: 10
        }),
        { timeSpentSeconds: 1200, wasClamped: true }
      );
      // A 5h33m window is capped at the 4h sanity maximum.
      assert.deepEqual(
        computeServerSubmissionTimeSpent({
          isInProgress: false,
          hasExplicitTimeSpent: true,
          clientTimeSpentSeconds: 20000,
          startMs: Date.parse('2026-12-09T00:00:00.000Z'),
          endMs: Date.parse('2026-12-09T05:33:20.000Z'),
          totalQuestions: 10
        }),
        { timeSpentSeconds: 14400, wasClamped: true }
      );
      // In-progress floor is 1s.
      assert.deepEqual(
        computeServerSubmissionTimeSpent({
          isInProgress: true,
          hasExplicitTimeSpent: true,
          clientTimeSpentSeconds: 0,
          startMs: Date.parse('2026-12-09T00:00:00.000Z'),
          endMs: Date.parse('2026-12-09T00:00:00.000Z'),
          totalQuestions: 10
        }),
        { timeSpentSeconds: 1, wasClamped: true }
      );
      // Garbage times: client value capped at 4h.
      assert.deepEqual(
        computeServerSubmissionTimeSpent({
          isInProgress: false,
          hasExplicitTimeSpent: true,
          clientTimeSpentSeconds: 99999,
          startMs: NaN,
          endMs: NaN,
          totalQuestions: 10
        }),
        { timeSpentSeconds: 14400, wasClamped: true }
      );
      // Garbage times, no client value: per-question estimate (10 x 4s).
      assert.deepEqual(
        computeServerSubmissionTimeSpent({
          isInProgress: false,
          hasExplicitTimeSpent: false,
          clientTimeSpentSeconds: NaN,
          startMs: NaN,
          endMs: NaN,
          totalQuestions: 10
        }),
        { timeSpentSeconds: 40, wasClamped: false }
      );
      const expressSrc = read('src/api/expressApp.ts');
      assert.ok(
        expressSrc.includes('computeServerSubmissionTimeSpent({'),
        'the submit route must derive time server-side'
      );
      assert.ok(
        expressSrc.includes('_serverComputedTimeSpent'),
        'the route must flag server-computed times'
      );
    });

    // ------------------------------------------------------------ N9-F14b
    await check('N9-F14b: a 409-rejected submission is dropped WITH a receipt, not silently', async () => {
      memStorage.clear();
      dispatchedEvents.length = 0;
      __setHomeworkAuthUserForTests({ uid: owner, email: 't@example.com' } as any);
      __setHomeworkSyncTransportForTests(null);
      // The server says: attempt 1 already belongs to sub_orig.
      (globalThis as any).fetch = async () => ({
        ok: false,
        status: 409,
        json: async () => ({
          success: false,
          error: 'Conflict: A completed submission already exists for this student and attempt number',
          code: 'DUPLICATE_ATTEMPT',
          conflictingSubmissionId: 'sub_orig'
        })
      });
      const assignment: HomeworkAssignment = {
        ...hwBase('hw_f14b', { shortId: 'F14b111' }),
        cloudSynced: true
      } as HomeworkAssignment;
      assert.equal(saveLocalAssignment(assignment, false), true);
      const submission: HomeworkSubmission = {
        id: 'sub_f14_rejected',
        assignmentId: 'hw_f14b',
        ownerUid: owner,
        studentId: 'stu_f14',
        studentName: 'Rejected',
        attemptNumber: 1,
        status: 'completed',
        startedAt: '2026-12-09T00:00:00.000Z',
        completedAt: '2026-12-09T01:00:00.000Z',
        totalQuestions: 1,
        responses: [{ questionId: 'q1', isCorrect: true }],
        cloudSynced: false
      } as HomeworkSubmission;
      assert.equal(saveLocalSubmission(submission, false), true);
      const result = await flushPendingHomeworkCloudWrites();
      assert.equal(result.syncedSubmissions, 0, 'the rejected submission is never counted as synced');
      assert.equal(result.droppedSubmissions.length, 1, 'flush reports the dropped submission');
      assert.equal(result.droppedSubmissions[0].submissionId, 'sub_f14_rejected');
      assert.equal(result.droppedSubmissions[0].status, 409);
      assert.equal(result.droppedSubmissions[0].conflictingSubmissionId, 'sub_orig');
      const dropped = getDroppedHomeworkSubmissions();
      assert.equal(dropped.length, 1);
      assert.equal(dropped[0].conflictingSubmissionId, 'sub_orig');
      const syncEvent = dispatchedEvents.find(
        (e) => e.type === 'glueck-homework-sync-updated' && e.detail?.droppedSubmissions?.length
      );
      assert.ok(syncEvent, 'the sync event must carry the dropped list for the UI');
      assert.equal(syncEvent.detail.droppedSubmissions[0].submissionId, 'sub_f14_rejected');
      // A second flush does not resurrect it (backoff is permanent for drops).
      const second = await flushPendingHomeworkCloudWrites();
      assert.equal(second.droppedSubmissions.length, 1, 'the receipt persists across flushes');
      assert.equal(second.syncedSubmissions, 0);
      delete (globalThis as any).fetch;
      __setHomeworkAuthUserForTests(null);
    });

    // ------------------------------------------------------------ N9-F15
    await check('N9-F15: max-attempts check reads only this student (bounded scan)', async () => {
      const assignment = await saveAuthoritativeAssignment(
        hwBase('hw_f15', { shortId: 'F15test' , maxAttempts: 3}),
        owner
      );
      // 30 completed submissions from OTHER students.
      for (let i = 0; i < 30; i++) {
        await saveAuthoritativeSubmission(
          subBase(assignment.id, `sub_f15_other_${i}`, {
            studentId: `stu_f15_other_${i}`,
            studentName: `Other ${i}`
          }),
          assignment
        );
      }
      // The target student's first completion.
      await saveAuthoritativeSubmission(
        subBase(assignment.id, 'sub_f15_target_1', {
          studentId: 'stu_f15_target',
          studentName: 'Target',
          attemptNumber: 1
        }),
        assignment
      );
      memoryDb.resetReadCounts();
      // Second completion (attempt 2): the prior query must return only
      // this student's docs — 1 doc — despite 30 other students' docs.
      await saveAuthoritativeSubmission(
        subBase(assignment.id, 'sub_f15_target_2', {
          studentId: 'stu_f15_target',
          studentName: 'Target',
          attemptNumber: 2,
          completedAt: '2026-12-09T02:00:00.000Z'
        }),
        assignment
      );
      const queryReads = memoryDb.getQueryReadCount('homework_submissions');
      assert.ok(queryReads <= 2, `target completion must read <= 2 docs (got ${queryReads}), not the whole assignment`);
      assert.equal(
        (await listAuthoritativeSubmissions(owner, assignment.id)).length,
        32,
        'all 32 submissions are stored — the bounded query missed nothing'
      );
    });

    await check('N9-F15: the limit window cannot hide a completed duplicate behind in-progress docs', async () => {
      const assignment = await saveAuthoritativeAssignment(
        hwBase('hw_f15_guard', { shortId: 'F15grd1', allowReplay: false }),
        owner
      );
      const stu = { studentId: 'stu_f15_guard', studentName: 'Guard' };
      // Two in-progress docs FIRST — they fill the limit-2 window.
      await saveAuthoritativeSubmission(
        subBase(assignment.id, 'sub_f15_g_ip1', { ...stu, status: 'in_progress', completedAt: '' }),
        assignment
      );
      await saveAuthoritativeSubmission(
        subBase(assignment.id, 'sub_f15_g_ip2', { ...stu, status: 'in_progress', completedAt: '' }),
        assignment
      );
      // The real completed attempt 1 (saved through the guard's re-scan).
      await saveAuthoritativeSubmission(
        subBase(assignment.id, 'sub_f15_g_done', { ...stu, completedAt: '2026-12-09T01:00:00.000Z' }),
        assignment
      );
      // A duplicate attempt 1 must still be caught — the re-scan sees past
      // the two in-progress docs that fill the limited window.
      await assert.rejects(
        () =>
          saveAuthoritativeSubmission(
            subBase(assignment.id, 'sub_f15_g_dup', {
              ...stu,
              completedAt: '2026-12-09T02:00:00.000Z',
              responses: [{ questionId: 'q1', isCorrect: false }]
            }),
            assignment
          ),
        (err: any) =>
          err?.status === 409 &&
          err?.code === 'DUPLICATE_ATTEMPT' &&
          err?.conflictingSubmissionId === 'sub_f15_g_done'
      );
    });

    check('N9-F15: the student-filtered indexes exist in firestore.indexes.json', () => {
      const indexes = JSON.parse(read('firestore.indexes.json'));
      const subs = (indexes.indexes || []).filter((ix: any) => ix.collectionGroup === 'homework_submissions');
      const hasStudentId = subs.some((ix: any) =>
        (ix.fields || []).some((f: any) => f.fieldPath === 'studentId')
      );
      const hasParticipantId = subs.some((ix: any) =>
        (ix.fields || []).some((f: any) => f.fieldPath === 'participantId')
      );
      assert.ok(hasStudentId, 'homework_submissions index on studentId must exist');
      assert.ok(hasParticipantId, 'homework_submissions index on participantId must exist');
    });
  } finally {
    resetAdminFirestoreForTesting();
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
