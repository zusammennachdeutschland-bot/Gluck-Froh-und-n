import assert from 'node:assert/strict';
import {
  InMemoryAdminFirestore,
  listSubmissionsByStudentId,
  resetAdminFirestoreForTesting,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';
import {
  stripAbsentStudentGradesFromReport,
  isLessonTopicLeakedFromTeacherNotes
} from '../utils/lessonUtils';

(globalThis as any).__TEST_ENV__ = true;

// PORTAL P2 FIXES — re-review 2026-12-01:
// - P2-12: bypass saves (parent-report modal's onSaveReport, history view,
//   blur-saves, StartLessonNow, timeline) called saveLessonReport directly
//   and persisted unstripped absent-student grades. The strip now lives in
//   saveLessonReport (single choke point); these tests lock the pure helper.
// - P2-13: lessons saved before the X-P1-2 fix may carry a topic copied
//   verbatim from the teacher-private teacherNotes. The publisher suppresses
//   such a topic at publish time; these tests lock the leak detector.
// - P2-8 (review 2026-12-02): listSubmissionsByStudentId paged up to 500
//   docs instead of 100 — no-opts callers scanned 5 pages, and with no
//   sinceIso an assignment without an attempt made every portal visit scan
//   all 5 pages. The async section below locks the caps (in-memory
//   Firestore mock; live Firestore cost still needs a live measurement).
// Run with:
//   npx tsx src/tests/portalP2Fixes.test.ts

console.log('--- Running Portal P2 Fixes Tests ---');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  process.stdout.write(`✓ ${name}\n`);
}

// --- P2-12: stripAbsentStudentGradesFromReport -----------------------------

const baseReport = (): any => ({
  arabicTopicsExplained: 'شرحنا الجمع',
  studentAttendance: { s_absent: 'absent', s_present: 'present' },
  studentHomeworkDone: { s_absent: 'yes', s_present: 'yes' },
  studentDictationGrade: { s_absent: 8, s_present: 9 },
  studentExamGrade: { s_absent: 7, s_present: 10 },
  studentHomeworkGrade: { s_absent: 6, s_present: 8 },
  studentPerformance: {
    s_absent: { level: 'good' },
    s_present: { level: 'excellent' }
  }
});

check('P2-12: absent student loses grades/performance/homework-done', () => {
  const stripped = stripAbsentStudentGradesFromReport(baseReport());
  assert.equal(stripped.studentHomeworkDone.s_absent, undefined);
  assert.equal(stripped.studentDictationGrade.s_absent, undefined);
  assert.equal(stripped.studentExamGrade.s_absent, undefined);
  assert.equal(stripped.studentHomeworkGrade.s_absent, undefined);
  assert.equal(stripped.studentPerformance.s_absent, undefined);
});

check('P2-12: present student keeps everything', () => {
  const stripped = stripAbsentStudentGradesFromReport(baseReport());
  assert.equal(stripped.studentHomeworkDone.s_present, 'yes');
  assert.equal(stripped.studentDictationGrade.s_present, 9);
  assert.equal(stripped.studentExamGrade.s_present, 10);
  assert.equal(stripped.studentHomeworkGrade.s_present, 8);
  assert.equal(stripped.studentPerformance.s_present.level, 'excellent');
  assert.equal(stripped.arabicTopicsExplained, 'شرحنا الجمع');
});

check('P2-12: no absent students returns the report unchanged', () => {
  const report = baseReport();
  report.studentAttendance = { s_present: 'present' };
  assert.strictEqual(stripAbsentStudentGradesFromReport(report), report);
});

check('P2-12: report without any attendance map is returned unchanged', () => {
  const report = baseReport();
  delete report.studentAttendance;
  assert.strictEqual(stripAbsentStudentGradesFromReport(report), report);
});

check('P2-12: student with no attendance entry keeps their grades', () => {
  const report = baseReport();
  report.studentHomeworkDone.s_unrecorded = 'yes';
  report.studentDictationGrade.s_unrecorded = 5;
  const stripped = stripAbsentStudentGradesFromReport(report);
  assert.equal(stripped.studentHomeworkDone.s_unrecorded, 'yes');
  assert.equal(stripped.studentDictationGrade.s_unrecorded, 5);
});

check('P2-12: input report is not mutated', () => {
  const report = baseReport();
  const before = JSON.stringify(report);
  stripAbsentStudentGradesFromReport(report);
  assert.equal(JSON.stringify(report), before);
});

check('P2-12: stripping is idempotent', () => {
  const once = stripAbsentStudentGradesFromReport(baseReport());
  const twice = stripAbsentStudentGradesFromReport(once);
  assert.deepEqual(twice, once);
});

// --- P2-13: isLessonTopicLeakedFromTeacherNotes ----------------------------

const leakedLesson = (topic: string, notes: string): any => ({
  topic,
  report: { teacherNotes: notes }
});

check('P2-13: topic identical to the private notes is a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('ملاحظة سرية عن الطالب', 'ملاحظة سرية عن الطالب')
    ),
    true
  );
});

check('P2-13: whitespace differences do not hide the leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('ملاحظة  سرية\nعن الطالب', 'ملاحظة سرية عن الطالب')
    ),
    true
  );
});

check('P2-13: long verbatim topic passage from the notes is a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson(
        'شرحنا قاعدة الجمع بالتفصيل مع أمثلة كثيرة',
        'شرحنا قاعدة الجمع بالتفصيل مع أمثلة كثيرة وكان الطالب ممتاز'
      )
    ),
    true
  );
});

check('P2-13: long notes fully inside the topic are a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson(
        'شرحنا قاعدة الجمع بالتفصيل وكان الطالب ممتاز جدا اليوم',
        'شرحنا قاعدة الجمع بالتفصيل'
      )
    ),
    true
  );
});

check('P2-13: genuine different topic is not a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('الأفعال المنفصلة', 'ملاحظة مختلفة تماما')
    ),
    false
  );
});

check('P2-13: short shared word is not a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('Verben', 'راجعنا اليوم Verben مع الطالب وكان ضعيفا فيها')
    ),
    false
  );
});

check('P2-13: missing topic or missing notes is not a leak', () => {
  assert.equal(isLessonTopicLeakedFromTeacherNotes({ topic: 'الجمع' } as any), false);
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes({
      report: { teacherNotes: 'ملاحظة' }
    } as any),
    false
  );
  assert.equal(isLessonTopicLeakedFromTeacherNotes(null), false);
  assert.equal(isLessonTopicLeakedFromTeacherNotes(undefined), false);
});

// --- P2-8: listSubmissionsByStudentId paging caps (async) -----------------

const P28_OWNER = 'teacher-p28';
const P28_TARGET = 'student-p28';
const P28_OTHER = 'student-p28-other';

async function seedP28(
  db: InMemoryAdminFirestore,
  rows: Array<{ id: string; studentId: string; assignmentId: string; completedAt: string }>
): Promise<void> {
  for (const r of rows) {
    await db
      .collection('homework_submissions')
      .doc(r.id)
      .set({
        id: r.id,
        ownerUid: P28_OWNER,
        studentId: r.studentId,
        assignmentId: r.assignmentId,
        status: 'completed',
        completedAt: r.completedAt
      });
  }
}

function othersP28(count: number, completedAt: string, start: number): Array<{ id: string; studentId: string; assignmentId: string; completedAt: string }> {
  return Array.from({ length: count }, (_, i) => ({
    id: `other-${String(start + i).padStart(4, '0')}`,
    studentId: P28_OTHER,
    assignmentId: `other-hw-${start + i}`,
    completedAt
  }));
}

async function checkAsync(name: string, fn: () => Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  process.stdout.write(`✓ ${name}\n`);
}

async function runP28Checks(): Promise<void> {
  await checkAsync('P2-8: no opts → ONE page (target docs past page 1 are not read)', async () => {
    const db = new InMemoryAdminFirestore();
    setAdminFirestoreOverrideForTesting(db);
    try {
      await seedP28(db, [
        ...othersP28(150, '2026-11-20T10:00:00.000Z', 1),
        ...Array.from({ length: 100 }, (_, i) => ({
          id: `target-${String(i).padStart(3, '0')}`,
          studentId: P28_TARGET,
          assignmentId: `target-hw-${i}`,
          completedAt: '2026-11-01T10:00:00.000Z'
        }))
      ]);
      const out = await listSubmissionsByStudentId(P28_OWNER, P28_TARGET);
      assert.equal(
        out.length,
        0,
        'without opts the lookup must stop after page 1 — the 100 target docs on later pages are never read'
      );
    } finally {
      resetAdminFirestoreForTesting();
    }
  });

  await checkAsync('P2-8: no sinceIso + uncovered target → stops at the first student-empty page', async () => {
    const db = new InMemoryAdminFirestore();
    setAdminFirestoreOverrideForTesting(db);
    try {
      await seedP28(db, [
        ...othersP28(99, '2026-11-20T10:00:00.000Z', 1),
        { id: 'target-A1', studentId: P28_TARGET, assignmentId: 'A1', completedAt: '2026-11-19T10:00:00.000Z' },
        ...othersP28(250, '2026-11-18T10:00:00.000Z', 1001),
        { id: 'target-A3', studentId: P28_TARGET, assignmentId: 'A3', completedAt: '2026-11-01T10:00:00.000Z' }
      ]);
      // A2 has no attempt at all — without the cap this scans all 5 pages
      // on every portal visit; with it, page 2 (no doc of this student)
      // ends the scan, so the page-4 A3 doc is never read.
      const out = await listSubmissionsByStudentId(P28_OWNER, P28_TARGET, {
        assignmentIds: ['A1', 'A2']
      });
      assert.equal(out.length, 1, 'only the page-1 attempt is returned');
      assert.equal(out[0].assignmentId, 'A1');
    } finally {
      resetAdminFirestoreForTesting();
    }
  });

  await checkAsync('P2-8 (P2-14 guard): opts + sinceIso still page past the 100-doc crowd', async () => {
    const db = new InMemoryAdminFirestore();
    setAdminFirestoreOverrideForTesting(db);
    try {
      await seedP28(db, [
        ...othersP28(150, '2026-11-20T10:00:00.000Z', 1),
        { id: 'target-A1', studentId: P28_TARGET, assignmentId: 'A1', completedAt: '2026-11-19T10:00:00.000Z' }
      ]);
      const out = await listSubmissionsByStudentId(P28_OWNER, P28_TARGET, {
        assignmentIds: ['A1'],
        sinceIso: '2026-11-15'
      });
      assert.equal(out.length, 1, 'the crowded-out attempt on page 2 is still found');
      assert.equal(out[0].assignmentId, 'A1');
    } finally {
      resetAdminFirestoreForTesting();
    }
  });

  await checkAsync('P2-8 (date-bound guard): a page older than sinceIso stops the scan', async () => {
    const db = new InMemoryAdminFirestore();
    setAdminFirestoreOverrideForTesting(db);
    try {
      await seedP28(db, [
        ...othersP28(100, '2026-11-27T10:00:00.000Z', 1),
        { id: 'target-A1', studentId: P28_TARGET, assignmentId: 'A1', completedAt: '2026-11-20T10:00:00.000Z' }
      ]);
      // The A1 submission predates its assignment (created 2026-11-28),
      // so per the documented rule it cannot belong to A1 — the scan must
      // stop at the page whose oldest date (2026-11-27) is before sinceIso.
      const out = await listSubmissionsByStudentId(P28_OWNER, P28_TARGET, {
        assignmentIds: ['A1'],
        sinceIso: '2026-11-28'
      });
      assert.equal(out.length, 0, 'page older than the oldest assignment ends the scan');
    } finally {
      resetAdminFirestoreForTesting();
    }
  });
}

runP28Checks()
  .then(() => {
    console.log(`--- All Portal P2 Fixes Tests passed (${passed} checks) ---`);
  })
  .catch((err) => {
    console.error('Portal P2 Fixes Tests failed:', err);
    process.exit(1);
  });
