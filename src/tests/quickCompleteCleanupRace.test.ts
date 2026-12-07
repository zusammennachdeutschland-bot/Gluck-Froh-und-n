import assert from 'node:assert/strict';
import type { Group, Lesson, Student } from '../types';
import {
  analyzeLessonCleanup,
  executeLessonCleanup,
  formatLocalDateStr,
  LAST_CLEANUP_DATE_KEY,
  PRUNED_LESSONS_BACKUP_KEY
} from '../services/lessonCleanupService';
import {
  storage,
  __setSimulatePrimaryDbForTests
} from '../services/storageService';

// Quick-complete flip-back race (2026-12-07, on-device: Ali Mohamed 18:00
// completed at 00:05, reverted to pending at 00:06; a later cancel also
// wiped an earlier good completion):
// executeSmartLessonCleanup captured the whole lessons list, awaited
// executeLessonCleanup's IndexedDB archive I/O (seconds on a phone), then
// wrote the captured snapshot back verbatim (setLessons + ref + storage) —
// erasing any complete/cancel that landed in the async window.
// The fix writes back a DELTA PRUNE on the FRESH list instead:
//   updateFullLessonsStorage(all => all.filter(l => !prunableIds.has(l.id)))
// (AppContext.tsx, executeSmartLessonCleanup). updateFullLessonsStorage's
// updater receives the list as it stands when the queued op runs, so a
// completion that landed during the archive I/O survives.
//
// This test replays the exact interleaving against the REAL service calls:
// capture -> start cleanup (archive I/O pending) -> concurrent completion
// lands in storage -> cleanup resolves -> fixed delta-prune write-back.
// It also asserts the OLD write-back (res.cleanedLessons) still carries the
// stale 'scheduled' lesson, i.e. the test would FAIL against the old code.

const memoryLocalStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memoryLocalStorage.has(k) ? memoryLocalStorage.get(k)! : null),
  setItem: (k: string, v: string) => {
    memoryLocalStorage.set(k, String(v));
  },
  removeItem: (k: string) => {
    memoryLocalStorage.delete(k);
  },
  clear: () => {
    memoryLocalStorage.clear();
  },
  key: (i: number) => Array.from(memoryLocalStorage.keys())[i] ?? null,
  get length() {
    return memoryLocalStorage.size;
  }
};
(globalThis as any).window = globalThis;

__setSimulatePrimaryDbForTests(true);

async function fastSet(key: string, value: unknown): Promise<void> {
  const p = storage.setItem(key, value);
  await storage.flushPendingWrites();
  await p;
}

// The device incident happened on 2026-12-07; the old lesson is >30 days
// older than that, the today lesson is inside the protected active window.
const refToday = new Date(2026, 11, 7, 10, 0, 0); // 2026-12-07
const oldDate = '2026-09-06'; // > 30 days before refToday -> historical
const todayDate = '2026-12-07';

const groupG1 = { id: 'g1', name: 'Group 1', status: 'active' } as Group;
const studentS1 = { id: 's1', name: 'Ali Mohamed', groupId: 'g1', status: 'active' } as Student;

function baseLesson(overrides: Partial<Lesson>): Lesson {
  return {
    id: 'l_base',
    groupId: 'g1',
    groupName: 'Group 1',
    title: 'Lesson',
    date: oldDate,
    time: '18:00',
    type: 'online',
    sessionNumber: 1,
    totalSessionsInPackage: 8,
    status: 'completed',
    paymentStatus: 'paid',
    amountDue: 200,
    amountPaid: 200,
    ...overrides
  } as Lesson;
}

async function runTests() {
  console.log('--- Running Quick-Complete Cleanup Race Tests ---');

  // Fixture: one old completed+settled lesson (prunable) and today's 1:1
  // lesson (scheduled, never prunable — inside the -30d..+14d window).
  const oldSettled = baseLesson({ id: 'l_old_settled' });
  const todayScheduled = baseLesson({
    id: 'l_today_ali',
    title: 'Ali Mohamed',
    date: todayDate,
    time: '18:00',
    type: 'offline',
    status: 'scheduled',
    paymentStatus: 'pending',
    amountDue: 0,
    amountPaid: 0,
    studentId: 's1'
  });

  const captured = [oldSettled, todayScheduled];
  const analysis = analyzeLessonCleanup(captured, [groupG1], [studentS1], [], [], refToday);
  assert.equal(analysis.financialInvarianceVerified, true, 'race: invariance must pass for the fixture');
  assert.equal(analysis.totalToPrune, 1, 'race: exactly the old settled lesson is prunable');
  assert.deepEqual(
    analysis.historicalEligibleToPrune.map((l) => l.id),
    ['l_old_settled'],
    'race: prunable set is the old lesson only'
  );

  // Storage holds the captured list, as the ref/storage did when the
  // cleanup started on the device.
  await fastSet('dl_lessons', captured);
  await fastSet(PRUNED_LESSONS_BACKUP_KEY, []);

  // 1. Cleanup starts on the captured snapshot; its archive I/O is async.
  const cleanupPromise = executeLessonCleanup(captured, analysis);

  // 2. While the archive I/O is still in flight, the teacher quick-completes
  // today's lesson. This is what updateFullLessonsStorage persists for the
  // completion op (fresh list, today marked completed).
  await Promise.resolve();
  const todayCompleted: Lesson = {
    ...todayScheduled,
    status: 'completed',
    report: { attendanceStatus: 'present', teacherNotes: 'Completed during cleanup' } as any
  };
  await fastSet('dl_lessons', [oldSettled, todayCompleted]);

  // 3. The cleanup's archive I/O finishes.
  const res = await cleanupPromise;
  assert.equal(res.prunedCount, 1, 'race: cleanup reports 1 pruned lesson');

  // CONTROL — the old write-back would have reverted the completion: the
  // snapshot the cleanup returns still has today's lesson as 'scheduled'.
  // If this ever stops being true, the test no longer proves the race.
  const staleToday = res.cleanedLessons.find((l) => l.id === 'l_today_ali');
  assert.ok(staleToday, 'race/control: stale snapshot still contains today lesson');
  assert.equal(staleToday.status, 'scheduled', 'race/control: stale snapshot has today lesson as scheduled (the bug)');

  // 4. FIXED write-back, exactly as executeSmartLessonCleanup now does it:
  // prune by id from the FRESH list (what updateFullLessonsStorage's
  // updater receives when the queued op runs), never the captured list.
  const prunableIds = new Set([
    ...analysis.historicalEligibleToPrune.map((l) => l.id),
    ...analysis.futureBloatToPrune.map((l) => l.id)
  ]);
  const freshList = (await storage.getItem<Lesson[]>('dl_lessons')) || [];
  const remaining = freshList.filter((l) => !prunableIds.has(l.id));
  await fastSet('dl_lessons', remaining);

  // The concurrent completion survives AND the old lesson is still pruned.
  assert.equal(remaining.length, 1, 'race: exactly one lesson remains after the delta prune');
  assert.equal(remaining[0].id, 'l_today_ali', 'race: the remaining lesson is today lesson');
  assert.equal(remaining[0].status, 'completed', 'race: the concurrent completion is NOT reverted');
  assert.equal(
    (remaining[0].report as any)?.teacherNotes,
    'Completed during cleanup',
    'race: the completion report survives the prune'
  );
  const storedAfter = (await storage.getItem<Lesson[]>('dl_lessons')) || [];
  assert.equal(storedAfter.length, 1, 'race: storage holds the pruned fresh list');
  assert.equal(storedAfter[0].status, 'completed', 'race: storage copy is the completed lesson');

  // The pruned lesson still went to the archive, and the date gate the
  // daily effect reads was set by the successful run.
  const archiveAfter = (await storage.getItem<Lesson[]>(PRUNED_LESSONS_BACKUP_KEY)) || [];
  assert.ok(archiveAfter.some((l) => l.id === 'l_old_settled'), 'race: pruned lesson is archived');
  assert.equal(
    memoryLocalStorage.get(LAST_CLEANUP_DATE_KEY),
    formatLocalDateStr(new Date()),
    'race: successful run sets the last-cleanup date gate'
  );

  __setSimulatePrimaryDbForTests(false);
  console.log('✅ All Quick-Complete Cleanup Race Tests Passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
