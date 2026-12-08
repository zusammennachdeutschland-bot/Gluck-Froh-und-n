import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HomeworkAssignment, HomeworkSubmission } from '../shared/homeworkTypes';
import {
  getLocalSubmissions,
  isTerminalSubmissionRejection,
  saveLocalAssignment,
  syncAndFetchTeacherAssignments,
  __setHomeworkAuthUserForTests,
  __setHomeworkSyncTransportForTests
} from '../shared/homeworkStorageSync';
import { saveSubmissionToFirestoreWithDetails } from '../shared/firebaseCloudSync';
import {
  HOMEWORK_MODAL_POLL_INTERVAL_MS,
  HOMEWORK_MODAL_POLL_MIN_STALE_MS,
  shouldPollHomeworkNow
} from '../hooks/useSyncedHomeworkData';

// Regression suite (2026-12-08): "الهومورك بيتأخر و الرد بتاع تسجيل الولد
// فيه مش بيجي" — homework submission return was delayed / never arrived.
// Causes pinned here:
//  1. A transient submit failure (network/5xx) was marked `rejected`,
//     which the player treats as terminal, so auto-retry never fired.
//  2. Report/lesson/dispatch surfaces only pulled on mount (stale >60s);
//     a submission landing while the modal was open never arrived.
//  3. A forced refresh joining an in-flight sync returned pre-request data.
//  4. The teacher sync notified open surfaces only after its sequential
//     push-back loops finished.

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
  location: { origin: 'https://glueck.example.com', search: '', pathname: '/' },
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

const OWNER = 'uid_teacher_delay_1';
__setHomeworkAuthUserForTests({ uid: OWNER, email: 'teacher@example.com' });

function readSrc(rel: string): string {
  return readFileSync(new URL(rel, import.meta.url), 'utf8');
}

async function run(): Promise<void> {
  // 1. Terminal-rejection classification: only authoritative 4xx.
  assert.equal(isTerminalSubmissionRejection({ rejected: true, status: 503 }), false);
  assert.equal(isTerminalSubmissionRejection({ rejected: true, status: 500 }), false);
  assert.equal(isTerminalSubmissionRejection({ status: 409 }), true);
  assert.equal(isTerminalSubmissionRejection({ status: 403 }), true);
  assert.equal(isTerminalSubmissionRejection({ status: 404 }), true);
  assert.equal(isTerminalSubmissionRejection({ rejected: true, status: 400 }), true);
  assert.equal(isTerminalSubmissionRejection(new Error('network')), false);
  assert.equal(isTerminalSubmissionRejection(null), false);
  console.log('✅ [DELAY-01] Transient 5xx is retryable, authoritative 4xx is terminal');

  // 2. Submit transport: 503 / network throw => not rejected; 409 => rejected.
  const baseSub = {
    assignmentId: 'hw_delay_1',
    ownerUid: OWNER,
    studentName: 'Student',
    status: 'completed',
    completedAt: '2026-12-08T17:00:00.000Z',
    startedAt: '2026-12-08T16:50:00.000Z',
    responses: []
  } as unknown as HomeworkSubmission;

  (globalThis as any).fetch = async () =>
    new Response(JSON.stringify({ error: 'upstream' }), { status: 503 });
  const res503 = await saveSubmissionToFirestoreWithDetails({ ...baseSub, id: 'sub_delay_503' });
  assert.equal(res503.synced, false);
  assert.equal(res503.rejected, false, '503 must not be marked rejected (kills auto-retry)');
  assert.equal(res503.status, 503);

  (globalThis as any).fetch = async () => {
    throw new Error('offline');
  };
  const resNet = await saveSubmissionToFirestoreWithDetails({ ...baseSub, id: 'sub_delay_net' });
  assert.equal(resNet.synced, false);
  assert.equal(resNet.rejected, false, 'network failure must stay retryable');

  (globalThis as any).fetch = async () =>
    new Response(JSON.stringify({ error: 'conflict' }), { status: 409 });
  const res409 = await saveSubmissionToFirestoreWithDetails({ ...baseSub, id: 'sub_delay_409' });
  assert.equal(res409.synced, false);
  assert.equal(res409.rejected, true, 'authoritative 409 stays a rejection');
  console.log('✅ [DELAY-02] Submit 503/network stays pending-retry; 409 stays rejected');

  // Player must use the shared classifier in both finish and manual retry.
  const player = readSrc('../pages/HomeworkPlayerPage.tsx');
  assert.equal(
    (player.match(/isTerminalSubmissionRejection\(err\)/g) || []).length,
    2,
    'finish + manual-retry paths must both use isTerminalSubmissionRejection'
  );
  assert.ok(!player.includes('err?.rejected ||'), 'no raw rejected-terminal check left');
  console.log('✅ [DELAY-03] Player finish/retry use the terminal-rejection classifier');

  // 3. Modal polling rule + opt-ins (widgets must not poll: quota).
  assert.equal(HOMEWORK_MODAL_POLL_INTERVAL_MS, 30_000);
  assert.equal(HOMEWORK_MODAL_POLL_MIN_STALE_MS, 25_000);
  const now = 1_000_000;
  assert.equal(shouldPollHomeworkNow(0, now, false), true, 'never synced -> poll');
  assert.equal(shouldPollHomeworkNow(now - 24_000, now, false), false, 'fresh -> skip tick');
  assert.equal(shouldPollHomeworkNow(now - 25_000, now, false), true, 'stale enough -> pull');
  assert.equal(shouldPollHomeworkNow(0, now, true), false, 'hidden tab -> no pull');

  const hook = readSrc('../hooks/useSyncedHomeworkData.ts');
  assert.ok(hook.includes('pollWhileOpen'), 'hook exposes opt-in polling');
  assert.ok(
    readSrc('../components/LessonControlModal.tsx').includes('pollWhileOpen: true'),
    'lesson modal polls while open'
  );
  assert.ok(
    readSrc('../components/ArabicParentReportModal.tsx').includes('pollWhileOpen: true'),
    'parent report modal polls while open'
  );
  assert.ok(
    readSrc('../components/WhatsAppDispatchQueueModal.tsx').includes('pollWhileOpen: isOpen'),
    'dispatch queue polls only while open'
  );
  for (const widget of [
    '../components/HomeworkFollowUpWidget.tsx',
    '../components/SmartDailySummaryWidget.tsx',
    '../components/TomorrowsLessonsWidget.tsx'
  ]) {
    assert.ok(!readSrc(widget).includes('pollWhileOpen'), `${widget} must not poll (always mounted)`);
  }
  const lernstudioModal = readSrc('../shared/components/LernstudioHomeworkModal.tsx');
  assert.ok(lernstudioModal.includes('}, 30_000);'), 'homework modal polls every 30s');
  assert.ok(
    lernstudioModal.includes("getHomeworkLastRefreshTimestamp('assignments') < 25_000"),
    'homework modal poll gate is 25s (was 45s + 60s interval = up to ~105s delay)'
  );
  console.log('✅ [DELAY-04] Modal surfaces poll bounded/visible-only; widgets do not');

  // 4. Forced refresh joining an in-flight sync runs a follow-up fetch.
  const storageSync = readSrc('../shared/homeworkStorageSync.ts');
  assert.ok(
    storageSync.includes('if (existingInFlight && options?.force)'),
    'forced refresh must not settle for a sync started before the request'
  );
  console.log('✅ [DELAY-05] Forced refresh runs a post-request follow-up fetch');

  // 5. Early notify: cloud submission is announced before push-back loops.
  memStorage.clear();
  dispatchedEvents.length = 0;
  const hwCloud = {
    id: 'hw_delay_cloud',
    ownerUid: OWNER,
    shortId: 'Ab3x9Kp',
    title: 'Online-Hausaufgabe',
    createdAt: '2026-12-08T10:00:00.000Z',
    isActive: true,
    status: 'active',
    cloudSynced: true,
    audienceMode: 'open',
    setSnapshot: { id: 'set_1', items: [{ id: 'w1', german: 'das Buch', arabic: 'الكتاب' }] },
    allowedGameModes: ['classic_quiz'],
    questionCount: 10,
    maxAttempts: 3
  } as unknown as HomeworkAssignment;
  const hwPending = {
    ...hwCloud,
    id: 'hw_delay_pending',
    shortId: 'Zz9y8Xw',
    cloudSynced: false,
    cloudCreatePending: true
  } as unknown as HomeworkAssignment;
  saveLocalAssignment(hwPending, false);

  const completedSub = {
    id: 'sub_delay_done',
    assignmentId: hwCloud.id,
    ownerUid: OWNER,
    studentName: 'Student',
    status: 'completed',
    completedAt: '2026-12-08T17:05:00.000Z',
    startedAt: '2026-12-08T16:55:00.000Z',
    updatedAt: '2026-12-08T17:05:00.000Z',
    score: 8,
    correctAnswersCount: 8,
    totalQuestions: 10,
    accuracyPercent: 80,
    cloudSynced: true,
    responses: []
  } as unknown as HomeworkSubmission;

  let releasePush!: () => void;
  let signalPushEntered!: () => void;
  const pushEntered = new Promise<void>((r) => (signalPushEntered = r));
  const pushGate = new Promise<void>((r) => (releasePush = r));
  __setHomeworkSyncTransportForTests({
    fetchAllAssignments: async () => [hwCloud],
    fetchAllSubmissions: async () => [completedSub],
    fetchSubmissionsForAssignment: async () => [],
    saveAssignment: async () => {
      signalPushEntered();
      await pushGate;
      return true;
    },
    saveSubmission: async () => true
  });

  const syncPromise = syncAndFetchTeacherAssignments(undefined, { force: true });
  await pushEntered;
  // Push-back loop is still blocked, yet the landed submission must
  // already be local and announced to open teacher surfaces.
  assert.ok(
    getLocalSubmissions(OWNER).some((s) => s.id === completedSub.id && s.status === 'completed'),
    'cloud submission applied locally before push-back finishes'
  );
  assert.ok(
    dispatchedEvents.some(
      (e) => e.type === 'glueck-homework-sync-updated' && e.detail?.submissionsChanged === true
    ),
    'submissionsChanged notified before push-back loops finish'
  );
  releasePush();
  await syncPromise;
  __setHomeworkSyncTransportForTests(null);
  console.log('✅ [DELAY-06] Landed submission notified before sequential push-back');

  console.log('homeworkSubmissionReturnDelay: all checks passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
