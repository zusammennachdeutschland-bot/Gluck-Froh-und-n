import assert from 'node:assert/strict';
import {
  createLessonPersistenceController,
  filterActiveLessonsList,
  LessonStorageAdapter,
  mergeLessonListsMonotonically
} from '../services/lessonPersistenceEngine';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
import type { Group, Lesson, LessonReport, Student } from '../types';

// Lesson flip-back — merge-drop guard (2026-12-08).
// SMOKING GUN from Abdo's Build #855 diagnostic log (exported 05:18 EET):
//   +30140ms WRITE cancelLesson in=500 out=501 ok
//   +30140ms REF storage:cancelLesson n=501 today[1]=Ziad Ahmed Mohamed@16:00:cancelled
//   +30740ms CANCEL-DONE status=cancelled            <- the cancel LANDED
//   +30742ms MERGE react_sync id=…6iw7_2026-12-08_1600 ex=cancelled@1796699789359
//            inc=cancelled@1796699789359 branch=equal merged=MISSING
//   +30744ms REF lessons-effect DROP id=…6iw7_2026-12-08_1600 was=cancelled
//            now=MISSING n=500                      <- the [lessons]-effect merge dropped it
// The same DROP already happened at +24966ms, before the cancel: the merge
// drops this lesson EVERY time it runs. Timing fits the ~1 s flip exactly:
// save renders -> merge fires on the state change (~600ms) -> drop ->
// next render shows the projector's fresh scheduled copy (no data).
//
// ROOT CAUSE (verified by reading mergeLessonListsMonotonically,
// lessonPersistenceEngine.ts:274-315): the merge skips ANY id in the
// `prunedIds` tombstone set, on BOTH sides:
//   incoming loop: `if (item && item.id && !prunedIds.has(item.id))`
//   existing loop: `if (!existing || !existing.id || prunedIds.has(existing.id)) continue;`
// The tombstone set is the cleanup's PERMANENT kill-list
// (dl_pruned_lesson_ids): the 14-day cleanup tombstones future l_auto_ ids
// as bloat — but the SAME deterministic id (l_auto_<group>_<date>_<time>)
// denotes the LIVE lesson once its date arrives. The projector keeps
// showing it, the teacher saves/cancels it, and the merge drops it again
// on every state change. A tombstoned id that both sides agree on is live
// data, not a stale resurrection.
//
// Abdo's refinements (05:21 EET):
//   "ما هو مش مسح بس — مسح و تسجيل الحصة نفسها" — it is not JUST a deletion;
//   after the merge drops the lesson, the projector re-creates it fresh as a
//   scheduled lesson with no data. M3 below covers the FULL cycle: the
//   lesson must survive the merge AND still show cancelled/completed after
//   getLessonsForDate re-derives the day (no fresh scheduled copy).
//   "و إن وآحده بس بتتحفظ" — only ONE lesson gets saved. M4 covers it: two
//   different projected lessons saved in sequence, with a merge run after
//   EACH save (as the [lessons]-effect does on every state change) — BOTH
//   must still be present with their statuses afterwards.
//
// The tests below FAIL against the unfixed merge (M1/M2/M3/M4/M6 drop the
// lesson; M5 passes on old code too — it guards the genuine prune
// semantics we must NOT break).

function makeInMemoryStorage(): {
  adapter: LessonStorageAdapter;
  store: Map<string, string>;
} {
  const store = new Map<string, string>();
  const adapter: LessonStorageAdapter = {
    getItem: async <T>(key: string): Promise<T | null> => {
      const raw = store.get(key);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    },
    setItem: async (key: string, value: any): Promise<void> => {
      store.set(key, JSON.stringify(value));
    }
  };
  return { adapter, store };
}

function makeReport(overrides: Partial<LessonReport> = {}): LessonReport {
  return {
    attendanceStatus: 'present',
    homeworkStatus: 'done',
    teacherNotes: 'Completed unit exercises',
    arabicTopicsExplained: 'تم شرح القواعد',
    paymentStatus: 'paid',
    amountPaid: 250,
    savedAt: '18:30',
    ...overrides
  } as LessonReport;
}

function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(base: Date, n: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + n);
  return d;
}

// The real incident: Tuesday 2026-12-08, Ziad Ahmed Mohamed 16:00,
// Omar Mohamed 17:00 (both 1:1, solo groups with a Tuesday slot).
const TODAY = '2026-12-08';

const groups: Group[] = [
  { id: 'g_ziad', name: 'Ziad Ahmed Mohamed', type: 'offline', status: 'active', sessionCount: 4, lessonDurationMinutes: 60, paymentType: 'package', schedules: [{ day: 'Di', time: '16:00' }] } as unknown as Group,
  { id: 'g_omar', name: 'Omar Mohamed', type: 'offline', status: 'active', sessionCount: 4, lessonDurationMinutes: 60, paymentType: 'package', schedules: [{ day: 'Di', time: '17:00' }] } as unknown as Group
];

const students: Student[] = [
  { id: 's_ziad', name: 'Ziad Ahmed Mohamed', groupId: 'g_ziad', paymentType: 'package', lessonFee: 250 } as unknown as Student,
  { id: 's_omar', name: 'Omar Mohamed', groupId: 'g_omar', paymentType: 'package', lessonFee: 250 } as unknown as Student
];

function baseLesson(overrides: Partial<Lesson>): Lesson {
  return {
    id: 'l_base',
    groupId: 'g_ziad',
    groupName: 'Ziad Ahmed Mohamed',
    title: 'Ziad Ahmed Mohamed',
    date: TODAY,
    time: '16:00',
    durationMinutes: 60,
    type: 'offline',
    sessionNumber: 1,
    totalSessionsInPackage: 4,
    status: 'scheduled',
    paymentStatus: 'pending',
    amountDue: 250,
    amountPaid: 0,
    studentId: 's_ziad',
    studentName: 'Ziad Ahmed Mohamed',
    updatedAt: 100,
    ...overrides
  } as Lesson;
}

// Projected l_auto_ lesson, exactly as getProjectedLessonsForRange builds
// one when no stored lesson covers the slot.
function projectedLesson(groupId: string, name: string, time: string, studentId: string, date = TODAY): Lesson {
  const hhmm = time.replace(':', '');
  return baseLesson({
    id: `l_auto_${groupId}_${date}_${hhmm}`,
    groupId,
    groupName: name,
    title: `${name} Lektion`,
    date,
    time,
    status: 'scheduled',
    isAutoGenerated: true,
    studentId,
    studentName: name
  });
}

async function runTests() {
  console.log('--- Running Lesson Merge Drop Guard Tests (M-G1/M-G2) ---');

  let logicalClock = 1_796_699_000_000;
  const wrapMutation = <T extends Record<string, any>>(item: T): T => {
    logicalClock += 10;
    return { ...item, updatedAt: logicalClock };
  };
  const stampFieldTimestamps = <T extends Record<string, any>>(prev: T | undefined, next: T): T => {
    const prevTs = (prev as any)?.fieldTimestamps || {};
    const fieldTimestamps = { ...prevTs };
    const ts = Number((next as any).updatedAt || Date.now());
    for (const k of Object.keys(next)) {
      if (k === 'fieldTimestamps' || k === 'updatedAt') continue;
      if (!prev || JSON.stringify(prev[k]) !== JSON.stringify(next[k])) {
        fieldTimestamps[k] = ts;
      }
    }
    return { ...next, fieldTimestamps };
  };

  // The tombstone set, as on Abdo's phone: the cleanup tombstoned these
  // future l_auto_ ids as bloat long ago; their dates have now arrived.
  const ziadProj = projectedLesson('g_ziad', 'Ziad Ahmed Mohamed', '16:00', 's_ziad');
  const omarProj = projectedLesson('g_omar', 'Omar Mohamed', '17:00', 's_omar');
  const pruned = new Set<string>([ziadProj.id, omarProj.id]);

  const makeController = (adapter: LessonStorageAdapter) =>
    createLessonPersistenceController({
      storage: adapter,
      getGroups: () => groups,
      getStudents: () => students,
      getPrunedLessonIds: () => pruned,
      wrapMutation,
      stampFieldTimestamps
    });

  // -------------------------------------------------------------------------
  // M1. Log replay (cancelled): existing=cancelled + incoming=cancelled,
  // equal timestamps, same id, tombstoned -> the merge MUST keep it.
  // -------------------------------------------------------------------------
  console.log('M1. Log replay: cancelled + cancelled, equal timestamps, tombstoned id survives the merge...');
  {
    const T = 1796699789359;
    const ex = baseLesson({
      id: ziadProj.id,
      status: 'cancelled',
      isAutoGenerated: false,
      report: {
        homeworkStatus: 'not_completed',
        paymentStatus: 'pending',
        teacherNotes: 'Lektion abgesagt',
        savedAt: '05:30'
      },
      updatedAt: T
    });
    const inc = baseLesson({
      id: ziadProj.id,
      status: 'cancelled',
      isAutoGenerated: false,
      report: {
        homeworkStatus: 'not_completed',
        paymentStatus: 'pending',
        teacherNotes: 'Lektion abgesagt',
        savedAt: '05:30'
      },
      updatedAt: T
    });
    const merged = mergeLessonListsMonotonically([ex], [inc], pruned, 'react_sync');
    assert.equal(merged.length, 1, 'M1: both-sides lesson must survive the merge (old code: merged=MISSING)');
    assert.equal(merged[0].id, ziadProj.id, 'M1: survivor keeps the id');
    assert.equal(merged[0].status, 'cancelled', 'M1: cancelled status must survive the merge');
  }

  // -------------------------------------------------------------------------
  // M2. Completed variant: existing=completed + report, incoming identical,
  // tombstoned -> survives completed WITH its report.
  // -------------------------------------------------------------------------
  console.log('M2. Completed variant: completed + report, equal timestamps, tombstoned id survives completed...');
  {
    const T = 1796699789359;
    const ex = baseLesson({
      id: omarProj.id,
      groupId: 'g_omar',
      groupName: 'Omar Mohamed',
      title: 'Omar Mohamed',
      time: '17:00',
      status: 'completed',
      isAutoGenerated: false,
      report: makeReport({ teacherNotes: 'Omar done' }),
      amountPaid: 250,
      paymentStatus: 'paid',
      studentId: 's_omar',
      studentName: 'Omar Mohamed',
      updatedAt: T
    });
    const inc = baseLesson({
      id: omarProj.id,
      groupId: 'g_omar',
      groupName: 'Omar Mohamed',
      title: 'Omar Mohamed',
      time: '17:00',
      status: 'completed',
      isAutoGenerated: false,
      report: makeReport({ teacherNotes: 'Omar done' }),
      amountPaid: 250,
      paymentStatus: 'paid',
      studentId: 's_omar',
      studentName: 'Omar Mohamed',
      updatedAt: T
    });
    const merged = mergeLessonListsMonotonically([ex], [inc], pruned, 'react_sync');
    assert.equal(merged.length, 1, 'M2: both-sides completed lesson must survive the merge');
    assert.equal(merged[0].status, 'completed', 'M2: completed status must survive');
    assert.equal(merged[0].report?.teacherNotes, 'Omar done', 'M2: report must survive');
  }

  // -------------------------------------------------------------------------
  // M3. FULL CYCLE (Abdo: "مسح و تسجيل الحصة نفسها"): after the merge, the
  // day is re-derived with getLessonsForDate. The lesson must still show
  // cancelled — the projector must NOT re-create a fresh scheduled copy.
  // -------------------------------------------------------------------------
  console.log('M3. Full cycle: merge keeps the cancelled lesson, projector does NOT re-record it scheduled...');
  {
    const T = 1796699789359;
    const ex = baseLesson({
      id: ziadProj.id,
      status: 'cancelled',
      isAutoGenerated: false,
      report: {
        homeworkStatus: 'not_completed',
        paymentStatus: 'pending',
        teacherNotes: 'Lektion abgesagt',
        savedAt: '05:30'
      },
      updatedAt: T
    });
    const inc = baseLesson({
      id: ziadProj.id,
      status: 'cancelled',
      isAutoGenerated: false,
      report: {
        homeworkStatus: 'not_completed',
        paymentStatus: 'pending',
        teacherNotes: 'Lektion abgesagt',
        savedAt: '05:30'
      },
      updatedAt: T
    });
    const merged = mergeLessonListsMonotonically([ex], [inc], pruned, 'react_sync');

    // With cancelled lessons included: exactly ONE Ziad 16:00 lesson, cancelled.
    const withCancelled = getLessonsForDate(TODAY, merged, [groups[0]], undefined, { includeCancelled: true, students });
    const ziadRows = withCancelled.filter((l) => l.id === ziadProj.id);
    assert.equal(ziadRows.length, 1, 'M3: exactly one Ziad 16:00 lesson after re-derivation (old code: merge dropped it, projector made a fresh one)');
    assert.equal(ziadRows[0].status, 'cancelled', 'M3: re-derived lesson must still show cancelled, not scheduled');

    // Default timeline view (cancelled hidden): NO fresh scheduled copy for
    // the slot — the lesson must not come back as a fresh pending lesson.
    const timeline = getLessonsForDate(TODAY, merged, [groups[0]], undefined, { students });
    const freshScheduled = timeline.filter(
      (l) => l.groupId === 'g_ziad' && l.time === '16:00' && l.status === 'scheduled'
    );
    assert.equal(freshScheduled.length, 0, 'M3: no fresh scheduled re-record of the cancelled lesson on the timeline');
  }

  // -------------------------------------------------------------------------
  // M4. "و إن وآحده بس بتتحفظ" — TWO lessons saved in sequence, with the
  // [lessons]-effect merge (controller.syncActiveSnapshot) run after EACH
  // save. BOTH must still be present with their statuses afterwards.
  // -------------------------------------------------------------------------
  console.log('M4. Two lessons saved in sequence, merge after each save: BOTH stick...');
  {
    const { adapter } = makeInMemoryStorage();
    const controller = makeController(adapter);

    // Save 1: cancel Ziad (projected lesson -> cancelled twin).
    await controller.updateLesson({
      lessonId: ziadProj.id,
      updates: { status: 'cancelled' },
      lessonSnapshot: ziadProj
    });
    let full = controller.getFullLessons();
    assert.equal(full.find((l) => l.id === ziadProj.id)?.status, 'cancelled', 'M4/save1: Ziad cancelled after save 1');
    // The [lessons]-effect merge fires on the state change.
    await controller.syncActiveSnapshot(filterActiveLessonsList(full, students, groups));
    full = controller.getFullLessons();
    assert.equal(full.find((l) => l.id === ziadProj.id)?.status, 'cancelled', 'M4/merge1: Ziad still cancelled after the first merge (old code: dropped here)');

    // Save 2: complete Omar (projected lesson -> completed twin).
    await controller.saveLessonReport({
      lessonId: omarProj.id,
      report: makeReport({ teacherNotes: 'Omar done' }),
      lessonSnapshot: omarProj
    });
    full = controller.getFullLessons();
    assert.equal(full.find((l) => l.id === omarProj.id)?.status, 'completed', 'M4/save2: Omar completed after save 2');
    // The merge fires again — the FIRST lesson must survive it too.
    await controller.syncActiveSnapshot(filterActiveLessonsList(full, students, groups));
    full = controller.getFullLessons();
    assert.equal(full.find((l) => l.id === ziadProj.id)?.status, 'cancelled', 'M4/merge2: Ziad STILL cancelled after the second save + merge (old code: only the last one sticks)');
    assert.equal(full.find((l) => l.id === omarProj.id)?.status, 'completed', 'M4/merge2: Omar still completed after the second merge');
    assert.equal(full.find((l) => l.id === omarProj.id)?.report?.teacherNotes, 'Omar done', 'M4/merge2: Omar report survives');
  }

  // -------------------------------------------------------------------------
  // M5. Genuine prune semantics MUST survive: a tombstoned id present on
  // ONE side only is still suppressed (a stale snapshot must not resurrect
  // pruned bloat/history).
  // -------------------------------------------------------------------------
  console.log('M5. Tombstone still works: one-sided pruned ids stay suppressed...');
  {
    const staleIncomingOnly = baseLesson({
      id: 'l_auto_g_ziad_2026-12-30_1600',
      date: '2026-12-30',
      status: 'scheduled',
      isAutoGenerated: true,
      updatedAt: 100
    });
    const prunedWithStale = new Set<string>([staleIncomingOnly.id]);
    // Incoming-only (stale snapshot resurrecting pruned bloat): dropped.
    const mergedA = mergeLessonListsMonotonically([], [staleIncomingOnly], prunedWithStale, 'react_sync');
    assert.equal(mergedA.find((l) => l.id === staleIncomingOnly.id), undefined, 'M5: incoming-only pruned id must stay suppressed');
    // Existing-only scheduled future bloat: dropped.
    const mergedB = mergeLessonListsMonotonically([staleIncomingOnly], [], prunedWithStale, 'react_sync');
    assert.equal(mergedB.find((l) => l.id === staleIncomingOnly.id), undefined, 'M5: existing-only pruned future bloat must stay suppressed');
    // Cloud mode: same rule for one-sided ids.
    const mergedC = mergeLessonListsMonotonically([], [staleIncomingOnly], prunedWithStale, 'cloud_sync');
    assert.equal(mergedC.find((l) => l.id === staleIncomingOnly.id), undefined, 'M5: cloud incoming-only pruned id must stay suppressed');
  }

  // -------------------------------------------------------------------------
  // M6. Restart path (M-G2): a tombstoned-but-live lesson persisted in
  // storage must LOAD again (the startup filter dropped it before, so after
  // reopen it came back empty); genuine future bloat must still NOT load.
  // Dates are relative to the real today so the test holds whenever it runs.
  // -------------------------------------------------------------------------
  console.log('M6. Restart path: tombstoned live lesson loads from storage, genuine future bloat does not...');
  {
    const now = new Date();
    const todayStr = formatLocalDate(now);
    const bloatDateStr = formatLocalDate(addDays(now, 20));
    const bloatId = `l_auto_g_ziad_${bloatDateStr}_1600`;
    const liveTwin = baseLesson({
      id: ziadProj.id,
      date: todayStr,
      status: 'cancelled',
      isAutoGenerated: false,
      report: {
        homeworkStatus: 'not_completed',
        paymentStatus: 'pending',
        teacherNotes: 'Lektion abgesagt',
        savedAt: '05:30'
      },
      updatedAt: 1796699789359
    });
    const bloat = baseLesson({
      id: bloatId,
      date: bloatDateStr,
      status: 'scheduled',
      isAutoGenerated: true,
      report: undefined,
      studentPayments: undefined,
      topic: undefined,
      updatedAt: 100
    });
    const prunedM6 = new Set<string>([ziadProj.id, bloatId]);
    const { adapter, store } = makeInMemoryStorage();
    store.set('dl_lessons', JSON.stringify([liveTwin, bloat]));
    const controller = createLessonPersistenceController({
      storage: adapter,
      getGroups: () => groups,
      getStudents: () => students,
      getPrunedLessonIds: () => prunedM6,
      wrapMutation,
      stampFieldTimestamps
    });
    const { full } = await controller.hydrateFromStorage();
    assert.equal(full.find((l) => l.id === ziadProj.id)?.status, 'cancelled', 'M6: tombstoned-but-live cancelled lesson must LOAD from storage (old code: dropped at startup, came back empty after reopen)');
    assert.equal(full.find((l) => l.id === bloatId), undefined, 'M6: genuine future bloat (>14d, scheduled, unmodified) must still NOT load');
  }

  console.log('✅ All Lesson Merge Drop Guard Tests Passed!');
}

runTests().catch((err) => {
  console.error('Lesson merge drop guard tests failed:', err);
  process.exit(1);
});
