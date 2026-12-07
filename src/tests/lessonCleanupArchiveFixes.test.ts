import assert from 'node:assert/strict';
import type { Group, Lesson, Student } from '../types';
import {
  analyzeLessonCleanup,
  executeLessonCleanup,
  hasLessonUserContent,
  PRUNED_LESSONS_BACKUP_KEY
} from '../services/lessonCleanupService';
import {
  storage,
  __setSimulatePrimaryDbForTests
} from '../services/storageService';

// M15 + L5 (review 2026-12-06):
// - M15: the lesson-cleanup archive silently dropped old lessons at 1,000
//   items (combinedArchive.slice(-1000)).
// - L5: the "future bloat" check ignored attendance/recording/homework/notes,
//   and dateless lessons sorted as historical ('' < any date) and could be pruned.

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

const refToday = new Date(2026, 10, 22, 10, 0, 0); // 2026-11-22
const oldDate = '2026-09-06'; // > 30 days before refToday
const futureDate = '2026-12-12'; // 20 days ahead -> future bloat window

const groupG1 = { id: 'g1', name: 'Group 1', status: 'active' } as Group;
const studentS1 = { id: 's1', name: 'Omar', groupId: 'g1', status: 'active' } as Student;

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

function futureAutoLesson(overrides: Partial<Lesson>): Lesson {
  return baseLesson({
    id: 'l_auto_g1_2026-12-12_1800',
    title: 'Future Auto Lesson',
    date: futureDate,
    status: 'scheduled',
    paymentStatus: 'pending',
    amountPaid: 0,
    ...overrides
  });
}

async function runTests() {
  console.log('--- Running Lesson Cleanup Archive (M15) + Analysis (L5) Tests ---');

  // M15: an archive that already holds 1,005 lessons keeps ALL of them
  // after another cleanup run (the old .slice(-1000) silently dropped the
  // oldest 10).
  const existingArchive = Array.from({ length: 1005 }, (_, i) => ({ id: `arch_${i}` }));
  await fastSet(PRUNED_LESSONS_BACKUP_KEY, existingArchive);
  const prunable = Array.from({ length: 5 }, (_, i) =>
    baseLesson({ id: `l_old_${i}` })
  );
  const m15Analysis = analyzeLessonCleanup(prunable, [groupG1], [studentS1], [], [], refToday);
  assert.equal(m15Analysis.totalToPrune, 5, 'M15: the 5 old settled lessons are prunable');
  await executeLessonCleanup(prunable, m15Analysis);
  const archiveAfter = (await storage.getItem<Lesson[]>(PRUNED_LESSONS_BACKUP_KEY)) || [];
  assert.equal(archiveAfter.length, 1010, 'M15: archive keeps all 1,010 lessons (no silent 1,000 cap)');
  assert.ok(archiveAfter.some((l) => l.id === 'arch_0'), 'M15: the oldest archived lesson survives');
  assert.ok(archiveAfter.some((l) => l.id === 'l_old_4'), 'M15: the newly pruned lessons are archived');
  console.log('✓ M15 archive no longer drops old lessons at 1,000 items');

  // L5-01: dateless lessons are protected, never pruned as "historical".
  const dateless = [
    baseLesson({ id: 'l_no_date', date: '' as any }),
    baseLesson({ id: 'l_undef_date', date: undefined as any }),
    baseLesson({ id: 'l_garbage_date', date: 'not-a-date' as any })
  ];
  const l5a = analyzeLessonCleanup(dateless, [groupG1], [studentS1], [], [], refToday);
  assert.equal(l5a.datelessProtectedCount, 3, 'L5-01: all 3 dateless lessons are protected');
  assert.equal(l5a.totalToPrune, 0, 'L5-01: no dateless lesson is prunable');
  console.log('✓ L5-01 dateless lessons are protected, not sorted as historical');

  // L5-02: a pristine future auto lesson is still prunable (control), but
  // one the teacher already worked on is not bloat.
  const pristine = futureAutoLesson({});
  const withHomework = futureAutoLesson({ id: 'l_auto_hw', homeworkTitle: 'Hausaufgabe 5' });
  const withRecording = futureAutoLesson({ id: 'l_auto_rec', recordingLink: 'https://grain.example/r1' });
  const withNotes = futureAutoLesson({ id: 'l_auto_notes', notes: 'Wiederholung: Akkusativ' });
  const withAttendance = futureAutoLesson({ id: 'l_auto_att', attendance: { s1: 'present' } as any });
  const l5b = analyzeLessonCleanup(
    [pristine, withHomework, withRecording, withNotes, withAttendance],
    [groupG1],
    [studentS1],
    [],
    [],
    refToday
  );
  assert.deepEqual(
    l5b.futureBloatToPrune.map((l) => l.id),
    ['l_auto_g1_2026-12-12_1800'],
    'L5-02: ONLY the pristine future auto lesson is bloat'
  );
  assert.equal(l5b.futureProtectedCount, 4, 'L5-02: homework/recording/notes/attendance protect the other four');
  console.log('✓ L5-02 future-bloat check protects lessons with homework/recording/notes/attendance');

  // L5-03: hasLessonUserContent unit checks.
  assert.equal(hasLessonUserContent(futureAutoLesson({})), false, 'L5-03: pristine lesson has no user content');
  assert.equal(hasLessonUserContent(futureAutoLesson({ recordingLink2: 'https://x/y' })), true, 'L5-03: second recording link counts');
  assert.equal(hasLessonUserContent(futureAutoLesson({ grainMeta: { recordingId: 'r1' } as any })), true, 'L5-03: Grain metadata counts');
  assert.equal(hasLessonUserContent(futureAutoLesson({ homeworkDescription: 'Übung 3' })), true, 'L5-03: homework description counts');
  assert.equal(hasLessonUserContent(futureAutoLesson({ whatWasTaught: 'Verben' })), true, 'L5-03: what-was-taught counts');
  assert.equal(hasLessonUserContent(futureAutoLesson({ topic: 'Familie' })), true, 'L5-03: topic counts');
  console.log('✓ L5-03 hasLessonUserContent covers recording/homework/notes/topic');

  __setSimulatePrimaryDbForTests(false);
  console.log('✅ All Lesson Cleanup Archive (M15) + Analysis (L5) Tests Passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
