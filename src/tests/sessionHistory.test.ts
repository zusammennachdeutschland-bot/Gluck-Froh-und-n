import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  resolveHistoryAttendance,
  lessonMatchesEntityFilter,
  refreshHistoryList,
} from '../components/SessionHistoryView';
import type { Lesson, Student } from '../types';

// Session-history regression tests — X-P2-21 / X-P2-22 / X-P2-23
// (REVIEW-2026-12-01-extra-ar.md). The pure decisions live in the exported
// helpers in SessionHistoryView.tsx; the source-level pins below lock the
// wiring around them (row badge, entity filter, report-close refetch) so a
// later edit cannot silently reintroduce the bugs.
// Run with:
//   npx tsx src/tests/sessionHistory.test.ts

console.log('--- Running Session History Tests (X-P2-21 / X-P2-22 / X-P2-23) ---');

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VIEW_SRC = fs.readFileSync(
  path.join(REPO_ROOT, 'src/components/SessionHistoryView.tsx'),
  'utf8'
);

function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      process.stdout.write(`✓ ${name}\n`);
    });
}

function asLesson(partial: Record<string, unknown>): Lesson {
  return partial as unknown as Lesson;
}

function asStudent(partial: Record<string, unknown>): Pick<Student, 'id' | 'groupId' | 'previousGroupIds'> {
  return partial as unknown as Pick<Student, 'id' | 'groupId' | 'previousGroupIds'>;
}

// ---------------------------------------------------------- X-P2-21
// A completed lesson with no report must show 'unrecorded', never 'present'
// (the old inline expression returned 'present' in both branches).
async function testXp221(): Promise<void> {
  await check('completed lesson without a report shows unrecorded, not present', () => {
    const badge = resolveHistoryAttendance(asLesson({ status: 'completed' }));
    assert.equal(badge, 'unrecorded');
    assert.notEqual(badge, 'present');

    // A report that did record attendance is still honoured.
    assert.equal(
      resolveHistoryAttendance(
        asLesson({ status: 'completed', report: { attendanceStatus: 'present' } })
      ),
      'present'
    );
    assert.equal(
      resolveHistoryAttendance(
        asLesson({ status: 'completed', report: { attendanceStatus: 'absent' } })
      ),
      'absent'
    );
    assert.equal(
      resolveHistoryAttendance(
        asLesson({ status: 'completed', report: { attendanceStatus: 'late' } })
      ),
      'late'
    );
    // Cancelled stays cancelled; not-yet-held lessons keep the old display.
    assert.equal(resolveHistoryAttendance(asLesson({ status: 'cancelled' })), 'cancelled');
    assert.equal(resolveHistoryAttendance(asLesson({ status: 'scheduled' })), 'present');
  });

  await check('X-P2-21 wiring: row uses resolveHistoryAttendance, lying expression gone', () => {
    assert.ok(
      VIEW_SRC.includes('resolveHistoryAttendance(lesson)'),
      'history row must resolve its badge through resolveHistoryAttendance'
    );
    assert.ok(
      !VIEW_SRC.includes("(lesson.status === 'completed' ? 'present' : 'present')"),
      'old both-branches-present expression must be gone from the live code'
    );
    assert.ok(
      VIEW_SRC.includes("reportAtt === 'unrecorded'"),
      'row must render an unrecorded branch (badge + text), not fall through to absent/present'
    );
  });
}

// ---------------------------------------------------------- X-P2-22
// A student filter must include group lessons the student attended —
// matching via groupId, not lesson.studentId only (group lessons have no
// studentId, and the old title.includes(studentId) fallback was dead).
async function testXp222(): Promise<void> {
  const students = [
    asStudent({ id: 's1', groupId: 'g1' }),
    asStudent({ id: 's2', groupId: 'g2' }),
    asStudent({ id: 's3', groupId: 'g3', previousGroupIds: ['g1'] }),
  ];
  const groupLessonG1 = asLesson({ groupId: 'g1', title: 'Freitag um 3 Uhr' });
  const groupLessonG2 = asLesson({ groupId: 'g2', title: 'Freitag um 3 Uhr' });
  const soloLessonS1 = asLesson({ studentId: 's1', title: 'Einzelstunde' });
  const soloLessonS2 = asLesson({ studentId: 's2', title: 'Einzelstunde' });

  await check('student filter includes group lessons the student attended', () => {
    // Current member of the group: the group lesson matches.
    assert.equal(lessonMatchesEntityFilter(groupLessonG1, 'student_s1', students), true);
    // A student from another group: the same lesson does not match.
    assert.equal(lessonMatchesEntityFilter(groupLessonG1, 'student_s2', students), false);
    assert.equal(lessonMatchesEntityFilter(groupLessonG2, 'student_s1', students), false);
    // Individual lessons still match by studentId only.
    assert.equal(lessonMatchesEntityFilter(soloLessonS1, 'student_s1', students), true);
    assert.equal(lessonMatchesEntityFilter(soloLessonS2, 'student_s1', students), false);
    // A student who used to be in the group attended its lessons then.
    assert.equal(lessonMatchesEntityFilter(groupLessonG1, 'student_s3', students), true);
    // Per-student attendance in the report is direct evidence of attendance,
    // even for a student who is not a current member of the group.
    const attendedViaReport = asLesson({
      groupId: 'g2',
      report: { studentAttendance: { s1: 'present' } },
    });
    assert.equal(lessonMatchesEntityFilter(attendedViaReport, 'student_s1', students), true);
    // Group filter and 'all' are untouched.
    assert.equal(lessonMatchesEntityFilter(groupLessonG1, 'group_g1', students), true);
    assert.equal(lessonMatchesEntityFilter(groupLessonG1, 'group_g2', students), false);
    assert.equal(lessonMatchesEntityFilter(groupLessonG2, 'all', students), true);
  });

  await check('X-P2-22 wiring: filter uses lessonMatchesEntityFilter, dead fallback gone', () => {
    assert.ok(
      VIEW_SRC.includes('lessonMatchesEntityFilter(lesson, entityFilter, students)'),
      'entity filter must go through lessonMatchesEntityFilter'
    );
    assert.ok(
      !VIEW_SRC.includes('includes(sId.toLowerCase())'),
      'dead title.includes(studentId) fallback must be gone'
    );
  });
}

// ---------------------------------------------------------- X-P2-23
// The list was only loaded at mount; after editing a report from the
// history the rows stayed stale. Refetching must pick up the edited lesson,
// and an empty history must never wipe the list being looked at.
async function testXp223(): Promise<void> {
  await check('history list refreshes after editing a lesson from it', async () => {
    const before = asLesson({ id: 'l1', status: 'completed' });
    const afterEdit = asLesson({
      id: 'l1',
      status: 'completed',
      report: { attendanceStatus: 'present', arabicFullGeneratedReport: 'تقرير محدَّث' },
    });
    let calls = 0;
    const getHistoricalLessons = async (): Promise<Lesson[]> => {
      calls += 1;
      return calls === 1 ? [before] : [afterEdit];
    };
    const seen: Lesson[][] = [];
    await refreshHistoryList(getHistoricalLessons, (lessons) => {
      seen.push(lessons);
    });
    // First refetch (mount-like): the list loads.
    assert.equal(seen.length, 1);
    assert.equal(seen[0][0], before);
    // Second refetch (report closed after an edit): the edited row arrives.
    await refreshHistoryList(getHistoricalLessons, (lessons) => {
      seen.push(lessons);
    });
    assert.equal(seen.length, 2);
    assert.equal(seen[1][0], afterEdit);
    assert.equal(seen[1][0].report?.attendanceStatus, 'present');
  });

  await check('X-P2-23 wiring: report close/save refetches and merges the saved report', () => {
    assert.ok(
      VIEW_SRC.includes('refreshHistoryList(getHistoricalLessons, setLessons)'),
      'report close/save handlers must refetch the history'
    );
    assert.ok(
      VIEW_SRC.includes('report: savedReport'),
      'onSaveReport must merge the saved report into the local list immediately'
    );
  });

  await check('history list refresh keeps the list when storage returns empty', async () => {
    let called = false;
    await refreshHistoryList(
      async () => [],
      () => {
        called = true;
      }
    );
    assert.equal(called, false);
  });
}

async function main(): Promise<void> {
  await testXp221();
  await testXp222();
  await testXp223();
  console.log('ALL SESSION HISTORY TESTS PASSED ✓');
}

// Self-run when executed directly via tsx
if (
  typeof process !== 'undefined' &&
  process.argv &&
  process.argv[1]?.includes('sessionHistory.test')
) {
  main().then(
    () => process.exit(0),
    (err) => {
      console.error('SESSION HISTORY TESTS FAILED ✕');
      console.error(err);
      process.exit(1);
    }
  );
}
