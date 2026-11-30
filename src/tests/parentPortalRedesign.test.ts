/**
 * Parent portal redesign tests — snapshot publisher rules (2026-11-28).
 * Pure-function tests for buildParentPortalSnapshotForStudent:
 * placeholder homework skip, cancelled excluded from attendance, cycle, dictation/exam
 * grades, level + skills, taught, last payment, homework completion,
 * recordings (video links only — never a live join link), next lessons.
 *
 * Run: tsx src/tests/parentPortalRedesign.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import { withDefaultSkillScores } from '../utils/lessonUtils';
import { generateFeedback, arabicMemorizationMale, arabicListeningMale } from '../utils/feedbackGenerator';
import type { Group, Lesson, Student } from '../types';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

const STUDENT_ID = 'stu_redesign';

const makeStudent = (overrides?: Partial<Student>): Student =>
  ({
    id: STUDENT_ID,
    name: 'Judy Test',
    groupId: 'grp_redesign',
    status: 'active',
    ...overrides
  }) as Student;

const makeGroup = (overrides?: Partial<Group>): Group =>
  ({
    id: 'grp_redesign',
    name: 'Kinda und Judy',
    grade: 'Grade 5',
    type: 'online',
    sessionCount: 4,
    startingSessionNumber: 1,
    paymentCycle: 'monthly',
    paymentModel: 'package',
    ...overrides
  }) as Group;

const makeLesson = (overrides: Partial<Lesson> & { id: string; date: string }): Lesson =>
  ({
    groupId: 'grp_redesign',
    groupName: 'Kinda und Judy',
    title: 'Kinda und Judy Lektion',
    time: '09:00',
    durationMinutes: 60,
    type: 'online',
    status: 'completed',
    ...overrides
  }) as Lesson;

function datePlusDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const student = makeStudent();
const group = makeGroup();

// --- 1. Placeholder homework rows are skipped -------------------------------
check('PP-R1: placeholder "no homework" rows never appear as homework', () => {
  const lessons = [
    makeLesson({
      id: 'l-ph-1',
      date: '2026-11-28',
      report: {
        arabicHomeworkRequired: 'لا يوجد واجب',
        homeworkTitle: 'Keine Hausaufgabe'
      } as any
    }),
    makeLesson({
      id: 'l-ph-2',
      date: '2026-11-21',
      report: {
        arabicHomeworkRequired: 'None assigned',
        homeworkTitle: 'None assigned'
      } as any
    }),
    makeLesson({
      id: 'l-real',
      date: '2026-11-14',
      report: {
        arabicHomeworkRequired: 'احفظ الكلمات الجديدة',
        homeworkTitle: 'حفظ الكلمات'
      } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.equal(snap.openHomework.length, 1);
  assert.equal(snap.openHomework[0].title, 'حفظ الكلمات');
});

// --- 2. Cancelled lesson excluded from attendance (Abdo 2026-11-28:
// a cancelled lesson is not an absence) ---------------------------------
check('PP-R2: cancelled lesson is excluded from attendance (not absent)', () => {
  const lessons = [
    makeLesson({
      id: 'l-cancelled',
      date: '2026-11-28',
      status: 'cancelled',
      report: {} as any
    }),
    makeLesson({
      id: 'l-done',
      date: '2026-11-21',
      report: { studentAttendance: { [STUDENT_ID]: 'present' } } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.equal(snap.attendance.present, 1);
  assert.equal(snap.attendance.absent, 0);
  assert.equal(snap.attendance.cancelled, 1);
  assert.equal(snap.attendance.last.length, 1);
  assert.equal(snap.attendance.last[0].status, 'present');
  assert.equal(snap.attendance.last[0].date, '2026-11-21');
});

// --- 3. Cycle position ------------------------------------------------------
check('PP-R3: cycle position from the newest reported lesson', () => {
  const lessons = [7, 14, 21, 28].map((day) =>
    makeLesson({
      id: `l-cycle-${day}`,
      date: `2026-11-${String(day).padStart(2, '0')}`,
      report: {} as any
    })
  );
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.deepEqual(snap.cycle, { current: 4, total: 4 });
});

check('PP-R4: per-lesson group has no cycle', () => {
  const perLessonGroup = makeGroup({ paymentCycle: 'per_lesson', sessionCount: 1 });
  const lessons = [
    makeLesson({ id: 'l-pl-1', date: '2026-11-28', report: {} as any })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, perLessonGroup, lessons, [perLessonGroup], []);
  assert.equal(snap.cycle, null);
});

// --- 4. Dictation / exam grades ---------------------------------------------
check('PP-R5: dictation + exam grades extracted, -1 skipped', () => {
  const lessons = [
    makeLesson({
      id: 'l-g1',
      date: '2026-11-28',
      report: {
        studentDictationGrade: { [STUDENT_ID]: 8 },
        studentExamGrade: { [STUDENT_ID]: 9 }
      } as any
    }),
    makeLesson({
      id: 'l-g2',
      date: '2026-11-21',
      report: {
        studentDictationGrade: { [STUDENT_ID]: -1 },
        studentExamGrade: { [STUDENT_ID]: 7 }
      } as any
    }),
    makeLesson({
      id: 'l-g3',
      date: '2026-11-14',
      report: { studentDictationGrade: { [STUDENT_ID]: 10 } } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.deepEqual(
    snap.dictationGrades.map((g) => g.grade),
    [8, 10]
  );
  assert.deepEqual(
    snap.examGrades.map((g) => g.grade),
    [9, 7]
  );
  assert.equal(snap.dictationGrades[0].date, '2026-11-28');
});

check('PP-R5b: homework grades (/10, latest 3) from done homework', () => {
  const lessons = [
    makeLesson({
      id: 'l-hg1',
      date: '2026-11-28',
      report: {
        studentHomeworkDone: { [STUDENT_ID]: 'yes' },
        studentHomeworkGrade: { [STUDENT_ID]: 8 }
      } as any
    }),
    makeLesson({
      id: 'l-hg2',
      date: '2026-11-21',
      report: {
        studentHomeworkDone: { [STUDENT_ID]: 'yes' },
        studentHomeworkGrade: { [STUDENT_ID]: -1 }
      } as any
    }),
    makeLesson({
      id: 'l-hg3',
      date: '2026-11-14',
      report: {
        studentHomeworkDone: { [STUDENT_ID]: 'yes' },
        studentHomeworkGrade: { [STUDENT_ID]: 10 }
      } as any
    }),
    makeLesson({
      id: 'l-hg4',
      date: '2026-11-07',
      report: {
        studentHomeworkDone: { [STUDENT_ID]: 'no' },
        studentHomeworkGrade: { [STUDENT_ID]: 9 }
      } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  // -1 is not a grade (skipped); the 'no' lesson's stale grade is also
  // skipped by the publisher's done==='yes' guard (the modal strips it at
  // save too — pinned on the modal save path in auditHomeworkPaymentsFixes).
  assert.deepEqual(
    snap.homeworkGrades.map((g) => g.grade),
    [8, 10]
  );
  assert.equal(snap.homeworkGrades[0].date, '2026-11-28');
});

// --- 5. Level + skills -------------------------------------------------------
check('PP-R6: academic level + skill bars from the latest performance', () => {
  const lessons = [
    makeLesson({
      id: 'l-lvl-1',
      date: '2026-11-28',
      report: {
        studentPerformance: {
          [STUDENT_ID]: {
            level: 'very_good',
            speaking: 'confident',
            reading: 'good',
            writing: 'improving',
            understanding: 'excellent',
            participation: 'active',
            focus: 'good'
          }
        }
      } as any
    }),
    makeLesson({
      id: 'l-lvl-2',
      date: '2026-11-21',
      report: {
        studentPerformance: { [STUDENT_ID]: { level: 'good' } }
      } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.equal(snap.level?.current, 'very_good');
  assert.equal(snap.level?.date, '2026-11-28');
  assert.deepEqual(snap.level?.trend, [3, 4]);
  const byKey = new Map((snap.skills || []).map((s) => [s.key, s.value]));
  // Legacy qualitative values are rescaled ×2 onto the 0-10 scale
  // (2026-11-29 skill sliders): 5→10, 4→8, 3→6.
  assert.equal(byKey.get('speaking'), 10);
  assert.equal(byKey.get('reading'), 8);
  assert.equal(byKey.get('writing'), 6);
  assert.equal(byKey.get('understanding'), 10);
  assert.equal(byKey.get('participation'), 10);
  assert.equal(byKey.get('focus'), 8);
});

check('PP-R6b: numeric 0-10 slider scores pass through as-is', () => {
  const lessons = [
    makeLesson({
      id: 'l-lvl-3',
      date: '2026-11-28',
      report: {
        studentPerformance: {
          [STUDENT_ID]: {
            level: 'good',
            speakingScore: 7,
            readingScore: 0,
            writingScore: 10,
            understandingScore: 5,
            participationScore: 9,
            focusScore: 3
          }
        }
      } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  const byKey = new Map((snap.skills || []).map((s) => [s.key, s.value]));
  assert.equal(byKey.get('speaking'), 7);
  assert.equal(byKey.get('reading'), 0);
  assert.equal(byKey.get('writing'), 10);
  assert.equal(byKey.get('understanding'), 5);
  assert.equal(byKey.get('participation'), 9);
  assert.equal(byKey.get('focus'), 3);
});

check('PP-R6c: numeric slider score wins over a legacy qualitative value', () => {
  const lessons = [
    makeLesson({
      id: 'l-lvl-4',
      date: '2026-11-28',
      report: {
        studentPerformance: {
          [STUDENT_ID]: {
            level: 'good',
            speaking: 'confident',
            speakingScore: 6
          }
        }
      } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  const byKey = new Map((snap.skills || []).map((s) => [s.key, s.value]));
  assert.equal(byKey.get('speaking'), 6);
});

check('PP-R6d: skill ratings are 0-10 sliders; level pills unchanged', () => {
  const selector = read('src/components/StudentSessionPerformanceSelector.tsx');
  assert.ok(selector.includes('type="range"'), 'six skills must use range sliders');
  assert.ok(selector.includes('min={0}') && selector.includes('max={10}'), 'sliders must span 0-10');
  for (const key of ['participationScore', 'understandingScore', 'speakingScore', 'readingScore', 'writingScore', 'focusScore']) {
    assert.ok(selector.includes(key), `slider must write ${key}`);
  }
  assert.ok(!selector.includes('participationOpts'), 'qualitative skill pills must be gone');
  assert.ok(selector.includes('levels.map'), 'level pills (Ausgezeichnet..Braucht Förderung) must stay');
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(page.includes('(s.value / 10) * 100'), 'skill bars must scale to 10');
  assert.ok(page.includes('{s.value}/10'), 'skill bars must show x/10');
  const server = read('src/api/expressApp.ts');
  assert.ok(
    server.includes('s.value >= 0 && s.value <= 10'),
    'server DTO filter must accept 0-10 skill values'
  );
});

check('PP-R6e: memorization + listening slider scores pass through (8 skills)', () => {
  const lessons = [
    makeLesson({
      id: 'l-lvl-5',
      date: '2026-11-28',
      report: {
        studentPerformance: {
          [STUDENT_ID]: {
            level: 'good',
            speakingScore: 7,
            readingScore: 0,
            writingScore: 10,
            understandingScore: 5,
            participationScore: 9,
            focusScore: 3,
            memorizationScore: 10,
            listeningScore: 4
          }
        }
      } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  const byKey = new Map((snap.skills || []).map((s) => [s.key, s.value]));
  assert.equal((snap.skills || []).length, 8);
  assert.equal(byKey.get('speaking'), 7);
  assert.equal(byKey.get('reading'), 0);
  assert.equal(byKey.get('writing'), 10);
  assert.equal(byKey.get('understanding'), 5);
  assert.equal(byKey.get('participation'), 9);
  assert.equal(byKey.get('focus'), 3);
  assert.equal(byKey.get('memorization'), 10);
  assert.equal(byKey.get('listening'), 4);
});

check('PP-R6f: fresh skill sliders default to 10; saved numerics + legacy kept', () => {
  // Fresh per-student performance (nothing rated yet) → all 8 skills at 10.
  const fresh = withDefaultSkillScores({ level: 'good' });
  for (const k of ['participationScore', 'understandingScore', 'speakingScore', 'readingScore', 'writingScore', 'focusScore', 'memorizationScore', 'listeningScore']) {
    assert.equal((fresh as any)[k], 10, `fresh default for ${k}`);
  }
  assert.equal(fresh.level, 'good');
  // A saved numeric is preserved as-is, never forced to 10 (incl. 0).
  const saved = withDefaultSkillScores({ level: 'good', speakingScore: 9, readingScore: 0, memorizationScore: 7 });
  assert.equal(saved.speakingScore, 9);
  assert.equal(saved.readingScore, 0);
  assert.equal(saved.memorizationScore, 7);
  assert.equal(saved.listeningScore, 10);
  // Legacy-only: no numeric is invented for that skill (portal still shows
  // it as legacy×2); the other unrated skills still default to 10.
  const legacyOnly = withDefaultSkillScores({ level: 'good', speaking: 'confident' });
  assert.equal((legacyOnly as any).speakingScore, undefined);
  assert.equal(legacyOnly.focusScore, 10);
  assert.equal(legacyOnly.memorizationScore, 10);
  // The selector applies the default exactly once, on first level pick —
  // never on reopen/draft restore (a cleared × stays cleared).
  const selector = read('src/components/StudentSessionPerformanceSelector.tsx');
  assert.ok(selector.includes('withDefaultSkillScores(newPerf)'), 'selector must apply the default-10 helper');
  assert.ok(selector.includes('updates.level !== undefined && !perf.level'), 'default applies only on first level pick');
});

check('PP-R6g: memorization + listening wired through modal, publisher, portal, feedback, server, rules', () => {
  const selector = read('src/components/StudentSessionPerformanceSelector.tsx');
  for (const key of ['memorizationScore', 'listeningScore']) {
    assert.ok(selector.includes(key), `slider must write ${key}`);
  }
  assert.ok(selector.includes("'حفظ الكلمات', 'Memorization', 'Wortschatz'"), 'memorization slider label (ar/en/de)');
  assert.ok(selector.includes("'الاستماع', 'Listening', 'Hören'"), 'listening slider label (ar/en/de)');
  const publisher = read('src/services/parentPortalSnapshotPublisher.ts');
  assert.ok(publisher.includes("'memorization', 'listening'"), 'publisher SKILL_KEYS must include both new skills');
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(page.includes("memorization: 'حفظ الكلمات'"), 'portal ar label for memorization');
  assert.ok(page.includes("listening: 'الاستماع'"), 'portal ar label for listening');
  assert.ok(page.includes("memorization: 'Wortschatz'"), 'portal de label for memorization');
  assert.ok(page.includes("listening: 'Hören'"), 'portal de label for listening');
  assert.ok(page.includes("memorization: 'Memorization'"), 'portal en label for memorization');
  assert.ok(page.includes("listening: 'Listening'"), 'portal en label for listening');
  const gen = read('src/utils/feedbackGenerator.ts');
  for (const pool of ['germanMemorization', 'germanListening', 'englishMemorization', 'englishListening', 'arabicMemorizationMale', 'arabicMemorizationFemale', 'arabicListeningMale', 'arabicListeningFemale']) {
    assert.ok(gen.includes(pool), `feedback pool ${pool} must exist`);
  }
  assert.ok(gen.includes('scoreBand(performance.memorizationScore)'), 'feedback must band memorization by score');
  assert.ok(gen.includes('scoreBand(performance.listeningScore)'), 'feedback must band listening by score');
  const server = read('src/api/expressApp.ts');
  assert.ok(server.includes('.slice(0, 8)'), 'server DTO must pass all 8 skills');
  const rules = read('firestore.rules');
  assert.ok(rules.includes('data.skills.size() <= 8'), 'rules must allow 8 skill entries');
});

check('PP-R6h: feedback text includes memorization + listening sentences by band', () => {
  const { feedback } = generateFeedback(
    { level: 'good', memorizationScore: 10, listeningScore: 3, gender: 'male' } as any,
    'ar',
    undefined,
    'male'
  );
  assert.ok(
    arabicMemorizationMale.excellent.some((s) => feedback.parent.includes(s)),
    'excellent memorization (9-10) sentence must appear in the parent text'
  );
  assert.ok(
    arabicListeningMale.needs_practice.some((s) => feedback.parent.includes(s)),
    'needs-practice listening (0-4) sentence must appear in the parent text'
  );
});

// --- 6. Taught + last payment -------------------------------------------------
check('PP-R7: what was taught + last payment from reports', () => {
  const lessons = [
    makeLesson({
      id: 'l-t1',
      date: '2026-11-28',
      report: {
        arabicTopicsExplained: 'شرح أدوات المدرسة',
        studentPayments: { [STUDENT_ID]: { status: 'paid', amount: 100 } }
      } as any
    }),
    makeLesson({
      id: 'l-t2',
      date: '2026-11-21',
      report: {
        studentPayments: { [STUDENT_ID]: { status: 'pending', amount: 100 } }
      } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.equal(snap.taught, 'شرح أدوات المدرسة');
  assert.deepEqual(snap.lastPayment, { date: '2026-11-28', amount: 100 });
});

// --- 7. Homework completion ----------------------------------------------------
check('PP-R8: homework completion over the last 10 countable lessons', () => {
  const flags: Array<'yes' | 'no' | 'none'> = [
    'yes', 'yes', 'no', 'yes', 'none', 'yes', 'no', 'yes', 'yes', 'no', 'yes', 'yes'
  ];
  const lessons = flags.map((flag, i) =>
    makeLesson({
      id: `l-hw-${i}`,
      date: `2026-10-${String(3 + i).padStart(2, '0')}`,
      report: { studentHomeworkDone: { [STUDENT_ID]: flag } } as any
    })
  );
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  // Newest-first countable (yes/no only): yes,yes,no,yes,yes,no,yes,yes,no,yes → 7/10
  assert.deepEqual(snap.homeworkCompletion, { done: 7, total: 10 });
});

check('PP-R9: no countable homework → completion is null', () => {
  const lessons = [
    makeLesson({
      id: 'l-hw-none',
      date: '2026-11-28',
      report: { studentHomeworkDone: { [STUDENT_ID]: 'none' } } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.equal(snap.homeworkCompletion, null);
});

// --- 8. Recordings -------------------------------------------------------------
check('PP-R10: recordings include video links, never live join links', () => {
  const lessons = [
    makeLesson({
      id: 'l-rec-1',
      date: '2026-11-28',
      report: {
        recordingLink: 'https://zoom.us/rec/share/abc',
        zoomMeetingLink: 'https://zoom.us/j/999999'
      } as any
    }),
    makeLesson({
      id: 'l-rec-2',
      date: '2026-11-21',
      report: { zoomMeetingLink: 'https://zoom.us/j/888888' } as any
    }),
    makeLesson({
      id: 'l-rec-3',
      date: '2026-11-14',
      report: { recordingLink2: 'https://grain.com/rec/xyz' } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.equal(snap.recordings.length, 2);
  assert.equal(snap.recordings[0].url, 'https://zoom.us/rec/share/abc');
  assert.equal(snap.recordings[1].url, 'https://grain.com/rec/xyz');
  assert.ok(!JSON.stringify(snap.recordings).includes('zoom.us/j/'));
});

// --- 9. Next lessons ------------------------------------------------------------
check('PP-R11: next lessons list (up to 3, first = nextLesson)', () => {
  const lessons = [7, 14, 21].map((d) =>
    makeLesson({
      id: `l-next-${d}`,
      date: datePlusDays(d),
      status: 'scheduled'
    })
  );
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.equal(snap.nextLessons.length, 3);
  assert.equal(snap.nextLesson?.date, datePlusDays(7));
  assert.equal(snap.nextLessons[0].date, datePlusDays(7));
  assert.equal(snap.nextLessons[2].date, datePlusDays(21));
});

console.log(`\n🎉 ALL PARENT PORTAL REDESIGN TESTS PASSED (${passed} checks)!`);
