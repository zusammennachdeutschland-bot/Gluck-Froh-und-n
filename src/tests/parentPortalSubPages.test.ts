/**
 * Parent portal sub-pages tests — cycle-level payment, page-side placeholder
 * filter, and sub-page routing (2026-11-28).
 *
 * Pure-function tests (node:assert, tsx):
 * - PP-S1..S4: buildParentPortalSnapshotForStudent payment amounts —
 *   a 4-lesson cycle student owes the whole cycle (1200, not one lesson's
 *   300 slice); a partial payment nets off; a per-lesson student still
 *   owes one lesson (100); mid-cycle with nothing billed falls back to
 *   the latest lesson's amount.
 * - PP-S5: filterPortalHomeworkRows drops placeholder rows from a DTO.
 * - PP-S6: sub-page hashes extract the token + page (or home by default).
 * - PP-S7: home renders the attendance summary card only (ring + percent +
 *   counts) — the per-lesson list lives only on the attendance page.
 *   Structural pin (no DOM harness in the repo): it reads the page source
 *   and asserts the home branch never references att.last.
 * - PP-U1..U6 (unslop pass 2026-11-28): no uppercase tracked labels, no
 *   pill chip, one digit system (numberingSystem 'latn'), filled accent
 *   buttons use --pp-on-accent, no trailing periods on short interface
 *   strings, trend bars neutral except the latest (accent).
 * - PP-U7 (user feedback 2026-11-28): the bottom bar is fixed to the
 *   viewport bottom on every sub-page, with content clearance and an
 *   unmistakable active-tab state.
 * - PP-F1..F7 (2026-11-28 fixes): cancelled lessons are excluded from
 *   attendance counts and the last-list and counted separately
 *   (PP-F1); the Adam payment case — 7 completed lessons, one 800
 *   payment recorded covering the first 5, split details of 160 on the
 *   lessons — no longer leaks "Paid · 160" (PP-F2); 8 completed lessons
 *   with the first cycle paid leaves only the remaining cycle due
 *   (PP-F3); a fully-paid cycle shows paid with amount 0 (PP-F4); home
 *   shows exactly one next lesson (PP-F5); home order is level first
 *   and payment last (PP-F6); the cancelled line renders only when
 *   cancelled > 0 (PP-F7).
 * - PP-F8 (review P1-1, 2026-11-29): teacherNotes alone never reaches the
 *   parent snapshot `taught` field — the publisher uses
 *   resolveTaughtTodayTopic as its single source of truth.
 * - PP-A1..A7 (app-design re-skin + accent picker, 2026-11-29): the
 *   palette is the app's 18 AccentColor keys with exact hexes (PP-A1);
 *   no saved choice defaults to blue (PP-A2); unknown keys fall back
 *   to blue (PP-A3); the choice persists in localStorage under
 *   'parent-portal-accent' and reloads (PP-A4); resolved vars cover
 *   light + dark with readable contrast (PP-A5); the page wires the
 *   vars, the first-visit color row and the header palette control
 *   (PP-A6); the page uses the teacher app's design tokens (PP-A7).
 * - PP-C1 (review P1-2, 2026-11-29): every accent passes WCAG AA 4.5:1
 *   in light + dark, on filled buttons and on accent text (checked with
 *   independent ratio math, against the strictest background each text
 *   actually sits on).
 * - PP-D1 (dark bar fix, 2026-11-29): the dark-mode .pp-bar override
 *   comes after the base .pp-bar rule — before that it was dead code
 *   (same specificity, later rule wins) and the bar showed as a light
 *   slab on the dark page.
 * - PP-COURSE (2026-12-05): the dock carries a sixth item — the standalone
 *   course, opened in the browser as this student's own local guest
 *   profile (?guest= only since R1-27, 2026-12-06 — the full name no
 *   longer travels in the URL), so the guest's lessons save locally per
 *   student. It is NOT a sub-page route, and the raw portal token never
 *   enters the course URL (the fallback key is a hash of the token).
 * - PP-T1..T9 (W2, payment-due timing flag, 2026-12-04): the snapshot
 *   emits dueTiming + cycleDue inside payment — default 'on_completion',
 *   cycle-complete → due, mid-cycle on_completion → NOT due (even though
 *   status is 'pending' with a one-slice amountDue), mid-cycle upfront →
 *   due, per-lesson → due, nothing taken yet → not due (either timing),
 *   fully-paid cycle → not due, and clampSnapshotToRules keeps the new
 *   fields. status/amountDue themselves are unchanged in every case.
 * - PP-TD1..TD8 (W2, DTO via POST /api/parent/resolve): new snapshots
 *   pass dueTiming/cycleDue through verbatim; old snapshots (no fields)
 *   default to dueTiming 'on_completion' and cycleDue derived from
 *   status/amountDue (due iff amountDue > 0 and status neither 'paid'
 *   nor 'exempted') — so old snapshots render EXACTLY as today. Each
 *   field defaults independently when only one is present.
 *
 * Run: tsx src/tests/parentPortalSubPages.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  buildParentPortalSnapshotForStudent,
  clampSnapshotToRules,
  filterPortalHomeworkRows,
  stripFeedbackGreeting
} from '../services/parentPortalSnapshotPublisher';
import expressApp from '../api/expressApp';
import {
  getInMemoryAdminFirestore,
  resetAdminFirestoreForTesting,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';

// Set test environment flag for the test runner (same as parentPortalResolve.test.ts)
(globalThis as any).__TEST_ENV__ = true;
import {
  extractParentPortalSubPage,
  extractParentPortalTokenFromLocation,
  findSiblingGroups,
  isPortalSnapshotStale,
  planArchivedStudentTokenCleanup
} from '../shared/parentPortalToken';
import { isGroupMissingPricing } from '../utils/paymentUtils';
import { findStudentsMissingGrades } from '../utils/lessonUtils';
import { runBulkPublish } from '../shared/bulkPublish';
import {
  buildNoticePaymentInput,
  getLocalParentPortalToken,
  groupPaymentHistoryRows,
  hasSameDayPaidRecord,
  publishParentPortalSnapshot,
  publishParentPortalSnapshotWithWrites,
  revokeParentPortalToken,
  revokePortalAccessForArchivedStudent,
  setLocalParentPortalToken,
  syncLocalParentPortalTokens
} from '../shared/parentPortalService';
import {
  clearFirestoreWriteQuotaFlag,
  isFirestoreWriteQuotaExhaustedToday,
  markFirestoreWriteQuotaExhaustedToday
} from '../shared/firebaseCloudSync';
import type { ParentPortalTokenDoc } from '../shared/parentPortalToken';
import {
  PORTAL_ACCENT_KEY,
  PORTAL_ACCENTS,
  loadSavedPortalAccent,
  resolvePortalAccentVars,
  resolveRecordingServerButtons,
  savePortalAccent
} from '../pages/ParentPortalPage';
import type { Group, Lesson, PaymentRecord, Student } from '../types';

const STUDENT_ID = 'stu_subpages';
const TOKEN = 'AbCdEfGhJjKm'; // 12 chars, valid portal-token alphabet

const makeStudent = (overrides?: Partial<Student>): Student =>
  ({
    id: STUDENT_ID,
    name: 'Judy Test',
    groupId: 'grp_subpages',
    status: 'active',
    ...overrides
  }) as Student;

const makeCycleGroup = (overrides?: Partial<Group>): Group =>
  ({
    id: 'grp_subpages',
    name: 'Kinda und Judy',
    grade: 'Grade 5',
    type: 'online',
    sessionCount: 4,
    startingSessionNumber: 1,
    monthlyPackagePrice: 1200,
    pricePerSession: 300,
    paymentCycle: 'monthly',
    paymentModel: 'package',
    ...overrides
  }) as Group;

const makePerLessonGroup = (overrides?: Partial<Group>): Group =>
  ({
    id: 'grp_perlesson',
    name: 'Private',
    grade: 'Grade 5',
    type: 'online',
    sessionCount: 1,
    startingSessionNumber: 1,
    pricePerSession: 100,
    paymentCycle: 'per_lesson',
    paymentModel: 'per_session',
    ...overrides
  }) as Group;

const makeLesson = (
  overrides: Partial<Lesson> & { id: string; date: string }
): Lesson =>
  ({
    groupId: 'grp_subpages',
    groupName: 'Kinda und Judy',
    title: 'Kinda und Judy Lektion',
    time: '09:00',
    durationMinutes: 60,
    type: 'online',
    status: 'completed',
    ...overrides
  }) as Lesson;

// Four completed lessons of one 4-lesson cycle; each lesson carries one
// lesson's slice (300) — exactly what AddLessonModal stores.
const fourCycleLessons = (amountDuePerLesson = 300): Lesson[] =>
  [7, 14, 21, 28].map((day, i) =>
    makeLesson({
      id: `l-cycle-${day}`,
      date: `2026-11-${String(day).padStart(2, '0')}`,
      sessionNumber: i + 1,
      amountDue: amountDuePerLesson,
      report: {} as any
    })
  );

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

async function checkAsync(name: string, fn: () => Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const student = makeStudent();
const cycleGroup = makeCycleGroup();

// --- 1. Cycle-level payment -----------------------------------------------
check('PP-S1: 4-lesson cycle student owes the whole cycle (1200, not 300)', () => {
  const snap = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    fourCycleLessons(),
    [cycleGroup],
    [],
    []
  );
  assert.equal(snap.payment.amountDue, 1200);
  assert.equal(snap.payment.status, 'pending');
});

check('PP-S2: per-lesson student still owes one lesson (100)', () => {
  const perLessonStudent = makeStudent({ groupId: 'grp_perlesson' });
  const perLessonGroup = makePerLessonGroup();
  const lessons = [
    makeLesson({
      id: 'l-pl-1',
      date: '2026-11-28',
      groupId: 'grp_perlesson',
      amountDue: 100,
      report: {} as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(
    perLessonStudent,
    perLessonGroup,
    lessons,
    [perLessonGroup],
    [],
    []
  );
  assert.equal(snap.payment.amountDue, 100);
  assert.equal(snap.payment.status, 'pending');
  assert.equal(snap.cycle, null);
});

check('PP-S3: partial payment nets off the cycle amount (1200 - 300 = 900)', () => {
  const lessons = fourCycleLessons();
  const partialRec = {
    id: 'pay-partial-1',
    studentId: STUDENT_ID,
    studentName: 'Judy Test',
    groupId: 'grp_subpages',
    groupName: 'Kinda und Judy',
    lessonIds: lessons.map((l) => l.id),
    amountDue: 1200,
    amountPaid: 300,
    dueDate: '2026-11-28',
    status: 'partial'
  } as PaymentRecord;
  const snap = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    lessons,
    [cycleGroup],
    [],
    [partialRec]
  );
  assert.equal(snap.payment.amountDue, 900);
  assert.equal(snap.payment.status, 'partial');
});

check('PP-S4: mid-cycle with nothing billed falls back to the latest lesson slice', () => {
  const lessons = fourCycleLessons().slice(0, 2);
  const snap = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    lessons,
    [cycleGroup],
    [],
    []
  );
  assert.equal(snap.payment.amountDue, 300);
  assert.equal(snap.payment.status, 'pending');
});

// --- 1b. Payment-due timing flag (W2) --------------------------------------
// W2 helper: the Student type does not carry paymentDueTiming yet (W1
// owns it) — the publisher reads it through a narrow cast, so the test
// sets it the same way.
const withTiming = (timing: string): Student => {
  const s = makeStudent();
  (s as any).paymentDueTiming = timing;
  return s;
};

check('PP-T1: default timing is on_completion; cycle-complete → due', () => {
  const snap = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    fourCycleLessons(),
    [cycleGroup],
    [],
    []
  );
  assert.equal(snap.payment.dueTiming, 'on_completion', 'absent timing defaults to on_completion');
  assert.equal(snap.payment.cycleDue, true, 'a complete cycle is due');
  assert.equal(snap.payment.amountDue, 1200, 'status/amountDue unchanged');
  assert.equal(snap.payment.status, 'pending');
});

check('PP-T2: upfront timing is emitted; cycle-complete → due', () => {
  const snap = buildParentPortalSnapshotForStudent(
    withTiming('upfront'),
    cycleGroup,
    fourCycleLessons(),
    [cycleGroup],
    [],
    []
  );
  assert.equal(snap.payment.dueTiming, 'upfront');
  assert.equal(snap.payment.cycleDue, true, 'a complete cycle is due under either timing');
  assert.equal(snap.payment.amountDue, 1200, 'status/amountDue unchanged');
  assert.equal(snap.payment.status, 'pending');
});

check('PP-T3: mid-cycle on_completion → NOT due (pending + one slice, but not due now)', () => {
  const lessons = fourCycleLessons().slice(0, 2);
  const snap = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    lessons,
    [cycleGroup],
    [],
    []
  );
  assert.equal(snap.payment.dueTiming, 'on_completion');
  assert.equal(snap.payment.cycleDue, false, 'mid-cycle on_completion is not due yet');
  assert.equal(snap.payment.status, 'pending', 'status still pending');
  assert.equal(snap.payment.amountDue, 300, 'amountDue still one slice — only cycleDue differs');
});

check('PP-T4: mid-cycle upfront → due (cycle started, unpaid lessons)', () => {
  const lessons = fourCycleLessons().slice(0, 2);
  const snap = buildParentPortalSnapshotForStudent(
    withTiming('upfront'),
    cycleGroup,
    lessons,
    [cycleGroup],
    [],
    []
  );
  assert.equal(snap.payment.dueTiming, 'upfront');
  assert.equal(snap.payment.cycleDue, true, 'upfront + started cycle is due now');
  assert.equal(snap.payment.status, 'pending', 'status still pending');
  assert.equal(snap.payment.amountDue, 1200, 'P2-11 (2026-12-15): upfront mid-cycle owes the whole cycle remaining, not one slice');
});

check('PP-T5: per-lesson student → due (each lesson is its own cycle)', () => {
  const perLessonStudent = makeStudent({ groupId: 'grp_perlesson' });
  const perLessonGroup = makePerLessonGroup();
  const lessons = [
    makeLesson({
      id: 'l-pl-1',
      date: '2026-11-28',
      groupId: 'grp_perlesson',
      amountDue: 100,
      report: {} as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(
    perLessonStudent,
    perLessonGroup,
    lessons,
    [perLessonGroup],
    [],
    []
  );
  assert.equal(snap.cycle, null, 'per-lesson has no cycle');
  assert.equal(snap.payment.dueTiming, 'on_completion', 'default timing');
  assert.equal(snap.payment.cycleDue, true, 'per-lesson is due');
  assert.equal(snap.payment.amountDue, 100, 'status/amountDue unchanged');
  assert.equal(snap.payment.status, 'pending');
});

check('PP-T6: nothing taken yet → NOT due (on_completion)', () => {
  const snap = buildParentPortalSnapshotForStudent(student, cycleGroup, [], [cycleGroup], [], []);
  assert.notEqual(snap.cycle, null, 'a cycle student with no lessons still has a cycle position');
  assert.equal(snap.payment.dueTiming, 'on_completion');
  assert.equal(snap.payment.cycleDue, false, 'no due cycle and no billable lesson → not due');
  assert.equal(snap.payment.amountDue, 0, 'nothing owed yet');
});

check('PP-T7: nothing taken yet → NOT due (upfront — cycle not started)', () => {
  const snap = buildParentPortalSnapshotForStudent(
    withTiming('upfront'),
    cycleGroup,
    [],
    [cycleGroup],
    [],
    []
  );
  assert.equal(snap.payment.dueTiming, 'upfront');
  assert.equal(snap.payment.cycleDue, false, 'upfront needs a started cycle to be due');
  assert.equal(snap.payment.amountDue, 0, 'nothing owed yet');
});

check('PP-T8: fully-paid cycle → NOT due', () => {
  const lessons = fourCycleLessons();
  lessons.forEach((l: any) => {
    l.studentPayments = {
      [STUDENT_ID]: {
        studentId: STUDENT_ID,
        studentName: 'Judy Test',
        paymentStatus: 'paid',
        amountPaid: 300,
        amountDue: 300
      }
    };
  });
  const paidRec = {
    id: 'pay-full-1',
    studentId: STUDENT_ID,
    studentName: 'Judy Test',
    groupId: 'grp_subpages',
    groupName: 'Kinda und Judy',
    lessonIds: lessons.map((l) => l.id),
    amountDue: 1200,
    amountPaid: 1200,
    dueDate: '2026-11-28',
    status: 'paid'
  } as PaymentRecord;
  const snap = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    lessons,
    [cycleGroup],
    [],
    [paidRec]
  );
  assert.equal(snap.payment.status, 'paid');
  assert.equal(snap.payment.amountDue, 0);
  assert.equal(snap.payment.cycleDue, false, 'a paid cycle is not due');
});

check('PP-T9: clampSnapshotToRules keeps dueTiming + cycleDue', () => {
  const snap = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    fourCycleLessons(),
    [cycleGroup],
    [],
    []
  );
  const clamped = clampSnapshotToRules(snap);
  assert.deepEqual(clamped.payment, {
    status: 'pending',
    amountDue: 1200,
    dueTiming: 'on_completion',
    cycleDue: true,
    // A3 (sixth-pass W3 2026-12-07): full cycle fee + paid-so-far ride
    // the payment map whenever a real cycle price exists.
    cycleTotal: 1200,
    cyclePaid: 0,
    // R19-35: discount rides along so portal numbers add up.
    cycleDiscount: 0
  });
});

// --- 2. Page-side placeholder filter ---------------------------------------
check('PP-S5: DTO placeholder rows are filtered out, real rows kept', () => {
  const dtoHomework = [
    {
      assignmentId: null,
      title: 'Keine Hausaufgabe',
      writtenText: 'لا يوجد واجب',
      deadline: null,
      done: false,
      scorePercent: null,
      attempts: 0,
      completedAt: null,
      shortId: null
    },
    {
      assignmentId: 'a-1',
      title: 'حفظ أدوات المدرسة و haben و sein',
      writtenText: 'حفظ أدوات المدرسة و haben و sein',
      deadline: null,
      done: false,
      scorePercent: null,
      attempts: 0,
      completedAt: null,
      shortId: null
    },
    {
      assignmentId: null,
      title: 'None assigned',
      writtenText: 'لا يوجد واجب',
      deadline: null,
      done: false,
      scorePercent: null,
      attempts: 0,
      completedAt: null,
      shortId: null
    },
    {
      assignmentId: 'a-2',
      title: 'مراجعة وحل التدريبات',
      writtenText: 'مراجعة وحل التدريبات',
      deadline: null,
      done: true,
      scorePercent: 90,
      attempts: 1,
      completedAt: '2026-11-27',
      shortId: null
    }
  ];
  const visible = filterPortalHomeworkRows(dtoHomework);
  assert.equal(visible.length, 2);
  assert.deepEqual(
    visible.map((r) => r.title),
    ['حفظ أدوات المدرسة و haben و sein', 'مراجعة وحل التدريبات']
  );
  assert.ok(!JSON.stringify(visible).includes('Keine Hausaufgabe'));
  assert.ok(!JSON.stringify(visible).includes('None assigned'));
});

// Push 17 — display-only grouping for the portal's "latest payments" list:
// identical rows (same amount AND same date) fold into ONE line with a
// count ("400 × 2"). Stored records are NOT changed.
check('PP-S7: identical payment rows group into one "400 × 2" line', () => {
  const rows = groupPaymentHistoryRows([
    { date: '2026-11-30', amount: 400 },
    { date: '2026-11-30', amount: 400 },
    { date: '2026-11-23', amount: 400 }
  ]);
  assert.deepEqual(rows, [
    { date: '2026-11-30', amount: 400, count: 2 },
    { date: '2026-11-23', amount: 400, count: 1 }
  ]);
});

check('PP-S8: different amounts or dates stay separate lines, order kept', () => {
  const rows = groupPaymentHistoryRows([
    { date: '2026-11-30', amount: 400 },
    { date: '2026-11-30', amount: 200 },
    { date: '2026-11-23', amount: 400 },
    { date: '2026-11-23', amount: 400 }
  ]);
  assert.deepEqual(rows, [
    { date: '2026-11-30', amount: 400, count: 1 },
    { date: '2026-11-30', amount: 200, count: 1 },
    { date: '2026-11-23', amount: 400, count: 2 }
  ]);
  assert.deepEqual(groupPaymentHistoryRows([]), []);
  assert.deepEqual(groupPaymentHistoryRows(undefined), []);
});

check('PP-S9: portal page renders grouped rows with the × count (source)', () => {
  const page = readFileSync(
    fileURLToPath(new URL('../pages/ParentPortalPage.tsx', import.meta.url)),
    'utf8'
  );
  assert.ok(page.includes('groupPaymentHistoryRows(dto.paymentHistory)'), 'page must group the history before rendering');
  assert.ok(page.includes("` × ${row.count}`"), 'grouped rows must show the × N count');
});

// --- 3. Sub-page routing ----------------------------------------------------
check('PP-S6: sub-page hashes extract the token + page (home by default)', () => {
  assert.equal(
    extractParentPortalTokenFromLocation('', `#/parent/${TOKEN}/grades`),
    TOKEN
  );
  assert.equal(extractParentPortalSubPage('', `#/parent/${TOKEN}/grades`), 'grades');
  assert.equal(extractParentPortalSubPage('', `#/parent/${TOKEN}/homework`), 'homework');
  assert.equal(extractParentPortalSubPage('', `#/parent/${TOKEN}/recordings`), 'recordings');
  assert.equal(extractParentPortalSubPage('', `#/parent/${TOKEN}/attendance`), 'attendance');
  assert.equal(extractParentPortalSubPage('', `#/parent/${TOKEN}`), 'home');
  assert.equal(extractParentPortalSubPage('', `#/parent/${TOKEN}/`), 'home');
  // Unknown segment falls back to home, token still extracts.
  assert.equal(extractParentPortalSubPage('', `#/parent/${TOKEN}/nope`), 'home');
  assert.equal(
    extractParentPortalTokenFromLocation('', `#/parent/${TOKEN}/nope`),
    TOKEN
  );
  // Invalid token → null, page → home.
  assert.equal(extractParentPortalTokenFromLocation('', '#/parent/bad/grades'), null);
  assert.equal(extractParentPortalSubPage('', '#/parent/bad/grades'), 'home');
});

// --- 3b. Query-tolerant sub-page routing --------------------------------
check('PP-S8: query-tolerant routing (#/parent/<token>/grades?foo=1)', () => {
  // A query after any other segment is tolerated too.
  assert.equal(
    extractParentPortalSubPage('', `#/parent/${TOKEN}/grades?foo=1`),
    'grades'
  );
  assert.equal(
    extractParentPortalTokenFromLocation('', `#/parent/${TOKEN}/grades?foo=1`),
    TOKEN
  );
  // Unknown segment still falls back to home, even with a query.
  assert.equal(
    extractParentPortalSubPage('', `#/parent/${TOKEN}/nope?foo=1`),
    'home'
  );
  assert.equal(
    extractParentPortalTokenFromLocation('', `#/parent/${TOKEN}/nope?foo=1`),
    TOKEN
  );
});

// --- 4. Home attendance card vs attendance page ---------------------------
check('PP-S7: home shows the attendance summary card only; details live on the attendance page', () => {
  const pageSrc = readFileSync(
    fileURLToPath(new URL('../pages/ParentPortalPage.tsx', import.meta.url)),
    'utf8'
  );
  // The summary fragment (ring + percent + counts, or the no-lessons
  // note since R1-17) exists…
  const summaryAt = pageSrc.indexOf('const attendanceSummary =');
  assert.ok(summaryAt > 0, 'attendanceSummary fragment exists');
  // …and the full section (summary + last-lessons list, newest 5 +
  // show-all up to 20 since A7, sixth-pass W3) is the ONLY place
  // att.last renders.
  const sectionAt = pageSrc.indexOf('const attendanceSection = (');
  assert.ok(sectionAt > summaryAt, 'attendanceSection defined after attendanceSummary');
  const sectionSrc = pageSrc.slice(
    sectionAt,
    pageSrc.indexOf('const recordingsSection')
  );
  assert.ok(
    sectionSrc.includes('(showAllAtt ? att.last : att.last.slice(0, 5)).map'),
    'attendance page renders the last-lessons list (newest 5 + show-all)'
  );
  assert.ok(
    sectionSrc.includes('{attendanceSummary}'),
    'attendance page keeps the summary on top'
  );
  // Home renders the summary card and nothing else from attendance.
  const homeAt = pageSrc.indexOf("activeTab === 'home' ? (");
  assert.ok(homeAt > 0, 'home branch exists');
  const homeSrc = pageSrc.slice(
    homeAt,
    pageSrc.indexOf("activeTab === 'attendance'")
  );
  assert.ok(
    homeSrc.includes('{attendanceSummary}'),
    'home renders the attendance summary card'
  );
  assert.ok(
    !homeSrc.includes('att.last'),
    'home never renders the per-lesson attendance list'
  );
  assert.ok(
    !homeSrc.includes('attendanceSection'),
    'home never renders the full attendance section'
  );
  // The full section is rendered only on the attendance tab.
  assert.ok(
    pageSrc.includes("{activeTab === 'attendance' ? attendanceSection : null}"),
    'attendance section renders only on the attendance tab'
  );
});

// --- 5. Unslop pins -------------------------------------------------------
const PAGE_SRC = readFileSync(
  fileURLToPath(new URL('../pages/ParentPortalPage.tsx', import.meta.url)),
  'utf8'
);

check('PP-U1: no uppercase tracked labels anywhere on the page', () => {
  assert.ok(!PAGE_SRC.includes('text-transform:uppercase'), 'no uppercase transform');
  assert.ok(!PAGE_SRC.includes('letter-spacing:.4px'), 'no tracked label spacing');
  assert.ok(!PAGE_SRC.includes('letter-spacing:0.4px'), 'no tracked label spacing (alt form)');
});

check('PP-U2: no pill chip — the cycle position is quiet text', () => {
  assert.ok(!PAGE_SRC.includes('pp-chip'), 'no pp-chip class anywhere');
  assert.ok(!PAGE_SRC.includes('border-radius:20px'), 'no pill radius');
  assert.ok(
    PAGE_SRC.includes('<span className="pp-muted">{t.cycle}'),
    'cycle position renders as quiet muted text'
  );
});

check('PP-U3: one digit system — dates use Western digits like the counts', () => {
  const hits = PAGE_SRC.match(/numberingSystem: 'latn'/g) || [];
  assert.equal(hits.length, 3, 'all three date formatters pin numberingSystem latn');
});

// --- Independent WCAG contrast math for the accent tests (PP-U4/PP-C1).
// Deliberately NOT imported from the page: the test must verify the
// resolver with its own luminance formula, or it would only re-run the
// production code instead of checking it.
const testHexToRgb = (hex: string): [number, number, number] => {
  const h = hex.replace(/^#/, '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const testLuminance = (hex: string): number => {
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const [r, g, b] = testHexToRgb(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const testContrast = (fg: string, bg: string): number => {
  const l1 = testLuminance(fg);
  const l2 = testLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};
const testBlendOver = (hex: string, alpha: number, bgHex: string): string => {
  const [fr, fg, fb] = testHexToRgb(hex);
  const [br, bg, bb] = testHexToRgb(bgHex);
  const mix = (f: number, b: number) => Math.round(alpha * f + (1 - alpha) * b);
  const to2 = (v: number) => v.toString(16).padStart(2, '0');
  return `#${to2(mix(fr, br))}${to2(mix(fg, bg))}${to2(mix(fb, bb))}`;
};

check('PP-U4: filled accent buttons pass WCAG AA contrast via --pp-on-accent', () => {
  // The on-accent color is no longer a fixed literal: it comes from the
  // parent's chosen accent (light + dark variants via --pp-acc-on-*),
  // so the contrast guarantee is checked on the resolver for every
  // palette entry instead of two hard-coded values.
  assert.ok(
    PAGE_SRC.includes('--pp-on-accent:var(--pp-acc-on-l)'),
    'light theme: on-accent comes from the chosen accent'
  );
  assert.ok(
    PAGE_SRC.includes('--pp-on-accent:var(--pp-acc-on-d)'),
    'dark theme: on-accent comes from the chosen accent (dark variant)'
  );
  assert.ok(
    PAGE_SRC.includes('.pp-btn {') && PAGE_SRC.includes('color:var(--pp-on-accent)'),
    'primary buttons use --pp-on-accent'
  );
  assert.ok(
    PAGE_SRC.includes('.pp-lswitch button.on { background:var(--pp-accent); color:var(--pp-on-accent);'),
    'active language switch uses --pp-on-accent'
  );
  // Review P1-2 (2026-11-29): the old test only asserted the on-color
  // was black-or-white — it never computed a ratio, so white text on
  // the default blue (3.68:1) passed the test while failing WCAG AA.
  // The resolver now picks black/white by the real ratio, so assert
  // the ratio itself, light + dark, for every accent — and that the
  // resolver picked the better of the two options.
  for (const a of PORTAL_ACCENTS) {
    const vars = resolvePortalAccentVars(a.key);
    const lightRatio = testContrast(vars['--pp-acc-on-l'], vars['--pp-acc-l']);
    assert.ok(
      lightRatio >= 4.5,
      `${a.key}: light button ${lightRatio.toFixed(2)}:1 < 4.5:1`
    );
    const darkRatio = testContrast(vars['--pp-acc-on-d'], vars['--pp-acc-d']);
    assert.ok(
      darkRatio >= 4.5,
      `${a.key}: dark button ${darkRatio.toFixed(2)}:1 < 4.5:1`
    );
    const best = Math.max(
      testContrast('#ffffff', vars['--pp-acc-l']),
      testContrast('#000000', vars['--pp-acc-l'])
    );
    assert.ok(
      Math.abs(lightRatio - best) < 0.01,
      `${a.key}: light on-color is the higher-contrast choice`
    );
  }
});

check('PP-U5: no trailing periods on short interface strings (ar/de/en)', () => {
  const withPeriod = [
    'لا توجد درجات بعد.',
    'لا يوجد هومورك حالياً.',
    'لا توجد تسجيلات بعد.',
    'لا توجد حصة قادمة مجدولة.',
    'لا توجد ملاحظة بعد.',
    'اطلب رابط جديد من المعلم.',
    'Keine Noten.',
    'Keine Hausaufgaben.',
    'Keine Aufzeichnungen.',
    'Keine Stunde geplant.',
    'Keine Notiz.',
    'No grades yet.',
    'No homework right now.',
    'No recordings yet.',
    'No lesson scheduled.',
    'No note yet.'
  ];
  for (const s of withPeriod) {
    assert.ok(!PAGE_SRC.includes(`'${s}'`), `no trailing period: ${s}`);
  }
  const withoutPeriod = [
    'لا توجد درجات بعد',
    'لا يوجد هومورك حالياً',
    'Keine Noten',
    'No grades yet'
  ];
  for (const s of withoutPeriod) {
    assert.ok(PAGE_SRC.includes(`'${s}'`), `string kept without period: ${s}`);
  }
});

check('PP-U6: trend bars are neutral except the latest, which gets the accent', () => {
  assert.ok(
    PAGE_SRC.includes('i === dto.level.trend.length - 1'),
    'latest trend bar is singled out'
  );
  assert.ok(PAGE_SRC.includes("'var(--pp-accent)'"), 'latest bar uses the accent');
  assert.ok(PAGE_SRC.includes("'var(--pp-muted)'"), 'older bars use the muted role');
  assert.ok(
    !PAGE_SRC.includes('rgba(22,163,74,'),
    'no green-opacity ramp left on the trend bars'
  );
});

check('PP-U7: bottom bar is fixed to the viewport bottom with a clear active state', () => {
  // App-design re-skin (2026-11-29): the flat full-width bar is now the
  // app's floating glass dock — still fixed, floating 12px above the
  // viewport bottom, active tab an accent pill instead of a top rule.
  // The dark-mode override also contains ".pp-bar {" — match the main rule
  // at line start, not the media-query override.
  const barAt = PAGE_SRC.indexOf('\n        .pp-bar {');
  assert.ok(barAt > 0, 'bottom bar rule exists');
  const barRule = PAGE_SRC.slice(barAt, PAGE_SRC.indexOf('}', barAt) + 1);
  assert.ok(barRule.includes('position:fixed'), 'bar is fixed, not sticky');
  assert.ok(!barRule.includes('position:sticky'), 'no sticky positioning left');
  assert.ok(
    barRule.includes('bottom:calc(12px + env(safe-area-inset-bottom,0px))'),
    'dock floats 12px above the viewport bottom'
  );
  assert.ok(barRule.includes('min(640px'), 'bar stays inside the content column');
  assert.ok(barRule.includes('env(safe-area-inset-bottom'), 'bar respects the safe area');
  assert.ok(barRule.includes('border-radius:26px'), 'dock has the app 26px radius');
  assert.ok(barRule.includes('backdrop-filter:blur(6px)'), 'dock is floating glass');
  // Content clearance so the floating dock never covers the footer / last card.
  assert.ok(
    PAGE_SRC.includes('padding:24px 16px calc(96px + env(safe-area-inset-bottom, 0px))'),
    'page content clears the floating dock'
  );
  // Active tab is unmistakable: readable accent text, heavier weight,
  // soft fill + accent border pill — not a faint tint.
  const onRule = PAGE_SRC.slice(
    PAGE_SRC.indexOf('.pp-bar button.on {'),
    PAGE_SRC.indexOf('}', PAGE_SRC.indexOf('.pp-bar button.on {')) + 1
  );
  assert.ok(onRule.includes('color:var(--pp-accent-text)'), 'active tab uses readable accent text');
  assert.ok(onRule.includes('font-weight:700'), 'active tab is heavier');
  assert.ok(onRule.includes('background:var(--pp-accent-soft)'), 'active tab has a soft fill');
  assert.ok(onRule.includes('border-color:var(--pp-accent-border)'), 'active tab is a pill');
  // Entrance is opacity-only: a transform on the wrapping ancestor would
  // re-parent the fixed bar mid-animation and make it jump on load.
  assert.ok(!PAGE_SRC.includes('transform:translateY(6px)'), 'no rise transform on the entrance');
  // All five tabs still exist, in order, with the same routing.
  for (const tab of ['home', 'recordings', 'homework', 'grades', 'attendance']) {
    assert.ok(PAGE_SRC.includes(`goToTab('${tab}')`), `tab ${tab} still routes`);
    assert.ok(PAGE_SRC.includes(`aria-current={activeTab === '${tab}' ? 'page' : undefined}`), `tab ${tab} marks aria-current`);
  }
});

check('PP-COURSE: dock carries the course — opens in the browser as the guest\'s own local profile', () => {
  // Labels in all three languages.
  assert.ok(PAGE_SRC.includes("navCourse: 'الكورس'"), 'course dock label in Arabic');
  assert.ok(PAGE_SRC.includes("navCourse: 'Kurs'"), 'course dock label in German');
  assert.ok(PAGE_SRC.includes("navCourse: 'Course'"), 'course dock label in English');
  // The dock button opens the course; it is NOT a sub-page route.
  assert.ok(PAGE_SRC.includes('onClick={openCourse}'), 'dock has a course button');
  assert.ok(!PAGE_SRC.includes("goToTab('course')"), 'course is not a sub-page route');
  // The link carries the per-student guest key, so the course saves
  // the guest's lessons locally, per student, with no login and no picker.
  // R1-27 (2026-12-06): the child's name no longer travels in the URL.
  assert.ok(PAGE_SRC.includes("q.set('guest', key)"), 'course link carries the guest key');
  assert.ok(!PAGE_SRC.includes("q.set('name'"), 'course link never carries the student name');
  assert.ok(PAGE_SRC.includes('courseGuestKey(currentStudentIdRef.current, token)'), 'key comes from the guest-key helper');
  // The raw portal token never enters the course URL: the fallback is a hash.
  assert.ok(PAGE_SRC.includes('return `t${(h2 >>> 0).toString(16)}${(h1 >>> 0).toString(16)}`'), 'token fallback is a hash, not the token');
});

// ---------------------------------------------------------------------------
// PP-F1..F7 — 2026-11-28 fixes (attendance excludes cancelled, one next
// lesson, payment fallback cycle-scoped, home reorder).
// ---------------------------------------------------------------------------

// Adam Ramy: 4-lesson cycle, 800 EGP per cycle (= 200/lesson), group
// "Adam Ramy und Mohamed Osama". Session numbers cycle 1–4, exactly as the
// app's auto-generation writes them.
const adamStudent = makeStudent({
  id: 'stu_adam',
  name: 'Adam Ramy',
  groupId: 'grp_adam'
});
const adamGroup = makeCycleGroup({
  id: 'grp_adam',
  name: 'Adam Ramy und Mohamed Osama',
  monthlyPackagePrice: 800,
  pricePerSession: 200
});
const adamLesson = (
  id: string,
  date: string,
  sessionNumber: number,
  extra: Partial<Lesson> = {}
): Lesson =>
  makeLesson({
    id,
    date,
    sessionNumber,
    groupId: 'grp_adam',
    groupName: 'Adam Ramy und Mohamed Osama',
    title: 'Adam Ramy und Mohamed Osama Lektion',
    amountDue: 200,
    report: {} as any,
    ...extra
  });
const adamSevenLessons = (): Lesson[] =>
  (
    [
      ['a1', '2026-11-01', 1],
      ['a2', '2026-11-04', 2],
      ['a3', '2026-11-08', 3],
      ['a4', '2026-11-11', 4],
      ['a5', '2026-11-15', 1],
      ['a6', '2026-11-18', 2],
      ['a7', '2026-11-22', 3]
    ] as [string, string, number][]
  ).map(([id, date, n]) => adamLesson(id, date, n));
const adamPaidRecord = (lessonIds: string[]): PaymentRecord =>
  ({
    id: 'pay-adam-1',
    studentId: 'stu_adam',
    studentName: 'Adam Ramy',
    groupId: 'grp_adam',
    groupName: 'Adam Ramy und Mohamed Osama',
    lessonIds,
    amountDue: 800,
    amountPaid: 800,
    dueDate: '2026-11-15',
    status: 'paid'
  }) as PaymentRecord;

check('PP-F1: cancelled lessons are excluded from attendance counts and the last-list', () => {
  const lessons: Lesson[] = [
    makeLesson({
      id: 'att-1',
      date: '2026-11-01',
      sessionNumber: 1,
      report: { studentAttendance: { [STUDENT_ID]: 'present' } } as any
    }),
    makeLesson({
      id: 'att-2',
      date: '2026-11-04',
      sessionNumber: 2,
      report: { studentAttendance: { [STUDENT_ID]: 'late' } } as any
    }),
    makeLesson({
      id: 'att-3',
      date: '2026-11-08',
      sessionNumber: 3,
      report: { studentAttendance: { [STUDENT_ID]: 'present' } } as any
    }),
    makeLesson({ id: 'att-4', date: '2026-11-11', sessionNumber: 4, status: 'cancelled', report: {} as any }),
    makeLesson({ id: 'att-5', date: '2026-11-15', sessionNumber: 1, status: 'cancelled', report: {} as any }),
    makeLesson({ id: 'att-6', date: '2026-11-18', sessionNumber: 2, status: 'cancelled', report: {} as any })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, cycleGroup, lessons, [cycleGroup], [], []);
  assert.equal(snap.attendance.present, 2, 'only the 2 held lessons count as present');
  assert.equal(snap.attendance.absent, 0, 'cancelled lessons are not absences');
  assert.equal(snap.attendance.late, 1, 'late still counts');
  assert.equal(snap.attendance.cancelled, 3, 'cancelled lessons are counted separately');
  assert.equal(snap.attendance.last.length, 3, 'last-list holds only held lessons');
  assert.ok(
    snap.attendance.last.every((e) => e.status !== 'absent'),
    'no cancelled lesson leaks into the last-list as absent'
  );
});

check('PP-F2: Adam — paid previous cycle does not leak "Paid · 160" into the new cycle', () => {
  const lessons = adamSevenLessons();
  // The recorded 800 payment covers the first 5 lessons, and Finance's
  // markCyclePaymentPaid split it into 160-per-lesson details on those
  // lessons (800/5). The current cycle (lessons 6–7) is unpaid.
  lessons.slice(0, 5).forEach((l: any) => {
    l.studentPayments = {
      stu_adam: {
        studentId: 'stu_adam',
        studentName: 'Adam Ramy',
        paymentStatus: 'paid',
        amountPaid: 160,
        amountDue: 160
      }
    };
  });
  const snap = buildParentPortalSnapshotForStudent(
    adamStudent,
    adamGroup,
    lessons,
    [adamGroup],
    [],
    [adamPaidRecord(lessons.slice(0, 5).map((l) => l.id))]
  );
  // P2-11 (2026-12-15): a5 is marked paid inside the current cycle, so
  // this is a mid-cycle partial — status partial and the remaining
  // cycle balance from current pricing (800 - 200), never the 160
  // split share and no longer one slice.
  assert.equal(snap.payment.status, 'partial', 'current cycle has a paid lesson (a5) and unpaid lessons');
  assert.equal(snap.payment.amountDue, 600, 'remaining cycle balance from current pricing — never the 160 split share');
  assert.equal(snap.cycle?.current, 3, 'cycle position still resolves (Lesson 3 of 4)');
});

check('PP-F3: Adam — 8 completed lessons with the first cycle paid leaves only the remaining cycle due', () => {
  const lessons = [...adamSevenLessons(), adamLesson('a8', '2026-11-25', 4)];
  const snap = buildParentPortalSnapshotForStudent(
    adamStudent,
    adamGroup,
    lessons,
    [adamGroup],
    [],
    [adamPaidRecord(lessons.slice(0, 4).map((l) => l.id))]
  );
  assert.equal(snap.payment.status, 'pending', 'the second cycle is unpaid');
  assert.equal(snap.payment.amountDue, 800, 'the remaining cycle only — not 1600 for both cycles');
});

check('PP-F4: a fully-paid cycle shows paid with no amount due', () => {
  const lessons = adamSevenLessons().slice(0, 4);
  lessons.forEach((l: any) => {
    l.studentPayments = {
      stu_adam: {
        studentId: 'stu_adam',
        studentName: 'Adam Ramy',
        paymentStatus: 'paid',
        amountPaid: 200,
        amountDue: 200
      }
    };
  });
  const snap = buildParentPortalSnapshotForStudent(
    adamStudent,
    adamGroup,
    lessons,
    [adamGroup],
    [],
    [adamPaidRecord(lessons.map((l) => l.id))]
  );
  assert.equal(snap.payment.status, 'paid', 'every completed lesson of the cycle is paid');
  assert.equal(snap.payment.amountDue, 0, 'a paid student never shows an amount due');
});

check('PP-F5: home shows exactly ONE upcoming lesson (Abdo 2026-12-10)', () => {
  assert.ok(
    PAGE_SRC.includes('dto.nextLessons.slice(0, 1)'),
    'home slices nextLessons to the first lesson only'
  );
  assert.ok(PAGE_SRC.includes("nextLessons: 'الحصة الجاية'"), 'Arabic heading is singular');
  assert.ok(PAGE_SRC.includes("nextLessons: 'Nächste Stunde'"), 'German heading is singular');
  assert.ok(PAGE_SRC.includes("nextLessons: 'Next Lesson'"), 'English heading is singular');
});

check('PP-HEAD: compact one-line header + segmented language (Abdo 2026-12-10)', () => {
  assert.ok(PAGE_SRC.includes('className="pp-head-title"'), 'title block class exists');
  assert.ok(PAGE_SRC.includes('.pp-head-title { flex:1 1 auto; min-width:0; }'), 'title block flexes');
  assert.ok(
    PAGE_SRC.includes('.pp-head h1 { font-size:15px;') &&
      PAGE_SRC.includes('white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }'),
    'title is one line, no wrap'
  );
  assert.ok(PAGE_SRC.includes('border-radius:999px; background:var(--pp-page); }'), 'segmented control shell');
  assert.ok(PAGE_SRC.includes('min-width:44px; min-height:44px;'), 'language targets are 44x44px (Review20 mobile)');
  assert.ok(PAGE_SRC.includes('.pp-palbtn { width:44px; height:44px;'), 'accent button is a 44px target');
  assert.ok(PAGE_SRC.includes('className="pp-paldot"'), 'accent dot inside the button');
  assert.ok(PAGE_SRC.includes('<TeacherCrestLogo size="xs" />'), 'compact logo in header');
});

check('PP-F6: home order is level first and payment last', () => {
  const homeAt = PAGE_SRC.indexOf("activeTab === 'home'");
  assert.ok(homeAt > 0, 'home branch exists');
  const home = PAGE_SRC.slice(homeAt, homeAt + 1200);
  // Review13 #60: child identity/switch renders above every tab, before home.
  assert.ok(PAGE_SRC.lastIndexOf('{childCard}', homeAt) > 0, 'childCard renders before home branch');
  const order = [
    '{levelCard}',
    '{nextLessonsSection}',
    '{attendanceSummary}',
    '{homeworkPreview}',
    '{recordingsPreview}',
    '{taughtSection}',
    '{feedbackSection}',
    '{paymentSection}'
  ];
  let prev = -1;
  for (const token of order) {
    const at = home.indexOf(token);
    assert.ok(at > prev, `${token} appears in order after the previous section`);
    prev = at;
  }
  assert.ok(
    home.indexOf('{paymentSection}') ===
      Math.max(...order.map((t) => home.indexOf(t))),
    'payment is the last section on home'
  );
});

check('PP-F7: the cancelled line renders only when cancelled > 0', () => {
  assert.ok(
    PAGE_SRC.includes('(att.cancelled ?? 0) > 0'),
    'cancelled line is gated on cancelled > 0'
  );
  assert.ok(
    PAGE_SRC.includes('CANCELLED_LABEL[uiLang](att.cancelled ?? 0)'),
    'cancelled line uses the three-language label'
  );
  assert.ok(
    PAGE_SRC.includes('حصص اتلغوا') && PAGE_SRC.includes('cancelled') && PAGE_SRC.includes('abgesagt'),
    'cancelled label exists in ar, en and de'
  );
});

check('PP-F8: teacherNotes alone never reaches the parent snapshot (P1-1)', () => {
  // Review 2026-11-29: the publisher fell back to the teacher-private
  // report.teacherNotes for the parent-visible `taught` field whenever
  // the taught fields were empty. The canonical helper
  // resolveTaughtTodayTopic never falls back to teacherNotes, and
  // neither may the publisher — a lesson with ONLY teacherNotes set
  // must publish no taught text at all.
  const notesOnly = [
    makeLesson({
      id: 'l-notes-only',
      date: '2026-11-28',
      report: {
        teacherNotes: 'الطالب ده ضعيف في النطق — درّبه أكتر'
      } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    notesOnly,
    [cycleGroup],
    [],
    []
  );
  assert.ok(!snap.taught, 'no taught text from teacherNotes alone');
  // Positive control: the real taught field still flows through, and a
  // private note sitting next to it stays out of the snapshot.
  const taught = [
    makeLesson({
      id: 'l-taught',
      date: '2026-11-28',
      report: {
        arabicTopicsExplained: 'شرحنا قاعدة الجمع',
        teacherNotes: 'ملاحظة خاصة لا تظهر للأهل'
      } as any
    })
  ];
  const snap2 = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    taught,
    [cycleGroup],
    [],
    []
  );
  assert.equal(snap2.taught, 'شرحنا قاعدة الجمع', 'taught field still publishes');
});

check('PP-P2-10: cancelled and pre-join lesson recordings never reach the portal', () => {
  // Re-review 2026-12-01 (P2-10): the recordings loop had no cancelled
  // filter (unlike every other publisher loop) and no join-date filter,
  // so a cancelled lesson's recording — a video of a lesson that never
  // happened — was listed as a past recording for the student.
  const joinedStudent = makeStudent({ joinedDate: '2026-11-20' } as any);
  const lessons = [
    makeLesson({
      id: 'l-rec-kept',
      date: '2026-11-25',
      report: { recordingLink: 'https://zoom.us/rec/kept' } as any
    }),
    makeLesson({
      id: 'l-rec-cancelled',
      date: '2026-11-26',
      status: 'cancelled',
      report: { recordingLink: 'https://zoom.us/rec/cancelled' } as any
    }),
    makeLesson({
      id: 'l-rec-prejoin',
      date: '2026-11-10',
      report: { recordingLink: 'https://zoom.us/rec/prejoin' } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(
    joinedStudent,
    cycleGroup,
    lessons,
    [cycleGroup],
    [],
    []
  );
  assert.equal(snap.recordings.length, 1, 'only the completed post-join recording is listed');
  assert.equal(snap.recordings[0].url, 'https://zoom.us/rec/kept');
  assert.ok(
    !snap.recordings.some((r) => r.url.includes('cancelled') || r.url.includes('prejoin')),
    'no cancelled / pre-join recording leaks through'
  );
});

check('PP-P2-13: pre-fix teacherNotes→topic leak never reaches the portal taught field', () => {
  // Re-review 2026-12-01 (P2-13): lessons saved before the X-P1-2 fix may
  // carry a topic copied verbatim from the teacher-private teacherNotes.
  // At publish time such a topic is suppressed; the stored lesson is not
  // rewritten. Only the topic fallback is suspect — a text from
  // arabicTopicsExplained is parent-facing by design.
  const leakedExact = [
    makeLesson({
      id: 'l-topic-leak-exact',
      date: '2026-11-28',
      report: { teacherNotes: 'ملاحظة سرية عن الطالب لا تظهر' } as any,
      topic: 'ملاحظة سرية عن الطالب لا تظهر'
    } as any)
  ];
  const snapLeaked = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    leakedExact,
    [cycleGroup],
    [],
    []
  );
  assert.ok(!snapLeaked.taught, 'exact topic==teacherNotes copy is suppressed');

  const leakedPassage = [
    makeLesson({
      id: 'l-topic-leak-passage',
      date: '2026-11-28',
      report: {
        teacherNotes: 'شرحنا قاعدة الجمع بالتفصيل مع أمثلة كثيرة وكان الطالب ممتاز'
      } as any,
      topic: 'شرحنا قاعدة الجمع بالتفصيل مع أمثلة كثيرة'
    } as any)
  ];
  const snapPassage = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    leakedPassage,
    [cycleGroup],
    [],
    []
  );
  assert.ok(!snapPassage.taught, 'long verbatim topic passage from the notes is suppressed');

  const genuine = [
    makeLesson({
      id: 'l-topic-genuine',
      date: '2026-11-28',
      report: { teacherNotes: 'ملاحظة مختلفة تماما' } as any,
      topic: 'الأفعال المنفصلة'
    } as any)
  ];
  const snapGenuine = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    genuine,
    [cycleGroup],
    [],
    []
  );
  assert.equal(snapGenuine.taught, 'الأفعال المنفصلة', 'genuine topic still publishes');

  const explainedSameAsNotes = [
    makeLesson({
      id: 'l-topic-explained',
      date: '2026-11-28',
      report: {
        arabicTopicsExplained: 'شرحنا قاعدة الجمع',
        teacherNotes: 'شرحنا قاعدة الجمع'
      } as any,
      topic: 'شرحنا قاعدة الجمع'
    } as any)
  ];
  const snapExplained = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    explainedSameAsNotes,
    [cycleGroup],
    [],
    []
  );
  assert.equal(
    snapExplained.taught,
    'شرحنا قاعدة الجمع',
    'text from arabicTopicsExplained publishes even when it matches the notes'
  );
});

// ---------------------------------------------------------------------------
// PP-P5..PP-P9 — portal "perfect" picks (2026-11-29): stale-data banner,
// pricing alert, sibling detection, retry/refresh + dates on the page, and
// the grades/level save nudge.
// ---------------------------------------------------------------------------

check('PP-P5: stale banner threshold is ~48h', () => {
  const now = Date.parse('2026-11-28T10:00:00.000Z');
  assert.equal(
    isPortalSnapshotStale('2026-11-20T10:00:00.000Z', now),
    true,
    '8 days old is stale'
  );
  assert.equal(
    isPortalSnapshotStale('2026-11-27T10:00:00.000Z', now),
    false,
    '24h old is fresh'
  );
  assert.equal(
    isPortalSnapshotStale('2026-11-26T10:00:00.000Z', now),
    false,
    'exactly 48h old is not yet stale (older than 48h required)'
  );
  assert.equal(
    isPortalSnapshotStale('2026-11-26T09:59:59.000Z', now),
    true,
    'just past 48h is stale'
  );
  // F-P2-9 (2026-12-01): a missing/unparseable timestamp IS stale — the old
  // behaviour (never show a banner) meant the ">48h" badge could never
  // appear for a snapshot without a stamp.
  assert.equal(isPortalSnapshotStale(null, now), true, 'missing timestamp shows the stale banner (F-P2-9)');
  assert.equal(isPortalSnapshotStale('not-a-date', now), true, 'unparseable timestamp shows the stale banner (F-P2-9)');
});

check('PP-P6: a group with no price at all is flagged for the pricing alert', () => {
  assert.equal(isGroupMissingPricing({} as any), true, 'no price fields at all');
  assert.equal(
    isGroupMissingPricing({ monthlyPackagePrice: 0, pricePerSession: 0 } as any),
    true,
    'zero prices count as missing'
  );
  assert.equal(
    isGroupMissingPricing({ monthlyPackagePrice: 1200 } as any),
    false,
    'monthly package price is enough'
  );
  assert.equal(
    isGroupMissingPricing({ pricePerSession: 300 } as any),
    false,
    'per-session price is enough'
  );
});

check('PP-P7: siblings are two active students sharing one parent phone, any format', () => {
  const groups = findSiblingGroups([
    { id: 's_judy', name: 'Judy', parentPhone: '01156435802', status: 'active' },
    { id: 's_adam', name: 'Adam', parentPhone: '+201156435802', status: 'active' },
    { id: 's_omar', name: 'Omar', parentPhone: '01156435802', status: 'archived' },
    { id: 's_kinda', name: 'Kinda', parentPhone: '01001234567', status: 'active' },
    { id: 's_no_phone', name: 'NoPhone', parentPhone: '', status: 'active' }
  ]);
  assert.equal(groups.length, 1, 'exactly one sibling group (archived + singletons excluded)');
  assert.deepEqual(
    groups[0].students.map((s) => s.id).sort(),
    ['s_adam', 's_judy'],
    'local + international forms of the same number match'
  );
  assert.equal(
    findSiblingGroups([
      { id: 'a', name: 'A', parentPhone: '01111111111', status: 'active' },
      { id: 'b', name: 'B', parentPhone: '02222222222', status: 'active' }
    ]).length,
    0,
    'different phones are not siblings'
  );
  assert.equal(
    findSiblingGroups([
      { id: 'a', name: 'A', parentPhone: '01156435802', status: 'active' },
      { id: 'b', name: 'B', parentPhone: '٠١١٥٦٤٣٥٨٠٢', status: 'active' }
    ]).length,
    1,
    'Arabic digits normalize to the same phone'
  );
});

check('PP-P8: portal page has retry/refresh + homework dates; alerts + sibling card + nudge exist (stale banner removed 2026-12-02)', () => {
  // Retry on the error and no_snapshot states, refresh on the ready page.
  assert.ok(PAGE_SRC.includes('حاول مرة أخرى'), 'retry button text exists (ar)');
  assert.ok(PAGE_SRC.includes('Erneut versuchen'), 'retry button text exists (de)');
  assert.ok(PAGE_SRC.includes('Try again'), 'retry button text exists (en)');
  assert.ok(
    PAGE_SRC.includes('onClick={() => void resolve()}'),
    'retry re-runs the resolve'
  );
  // 2026-12-02 (Abdo): the big yellow stale-data banner was removed from the
  // whole portal — the page must no longer import the stale check nor render
  // the banner. (The stalePrefix/staleUnknown strings stay as dead translation
  // properties, so they are not asserted on here.)
  assert.ok(!PAGE_SRC.includes('isPortalSnapshotStale'), 'page no longer imports the stale check');
  assert.ok(!PAGE_SRC.includes('pp-stale'), 'stale banner no longer renders');
  assert.ok(
    PAGE_SRC.includes('formatDate(hw.date, uiLang)'),
    'homework rows render their date'
  );
  assert.ok(
    PAGE_SRC.includes('onClick={() => void resolve(currentStudentIdRef.current || undefined)}'),
    'refresh control re-resolves the current child'
  );
  // Pricing alert in Finance + management page.
  const alertsSrc = readFileSync(
    fileURLToPath(new URL('../components/PaymentAlertsCard.tsx', import.meta.url)),
    'utf8'
  );
  assert.ok(alertsSrc.includes('مجموعات من غير سعر'), 'Finance pricing alert exists');
  assert.ok(alertsSrc.includes('isGroupMissingPricing'), 'alert uses the pricing predicate');
  const mgmtSrc = readFileSync(
    fileURLToPath(new URL('../pages/ParentPortalManagementPage.tsx', import.meta.url)),
    'utf8'
  );
  assert.ok(mgmtSrc.includes('مجموعات من غير سعر'), 'management page shows the pricing alert too');
  // Sibling confirmation card + family badge on the management page.
  assert.ok(mgmtSrc.includes('تأكيد الإخوات'), 'sibling confirmation card exists');
  assert.ok(mgmtSrc.includes('أيوه، إخوات'), 'confirm-siblings button exists');
  assert.ok(mgmtSrc.includes('لا، مش إخوات'), 'decline-siblings button exists');
  assert.ok(mgmtSrc.includes('رابط عائلي'), 'family link badge exists');
  assert.ok(mgmtSrc.includes('findSiblingGroups'), 'management page uses sibling detection');
  // Grades/level nudge in the lesson-report modal.
  const modalSrc = readFileSync(
    fileURLToPath(new URL('../components/LessonControlModal.tsx', import.meta.url)),
    'utf8'
  );
  // OLD-GRADES-NUDGE (2026-12-01): the predicate moved behind the shared
  // helper in src/utils/gradesNudge.ts (which wraps lessonUtils'
  // findStudentsMissingGrades); the modal calls getMissingGradesGaps.
  assert.ok(modalSrc.includes('getMissingGradesGaps'), 'modal uses the nudge predicate');
  assert.ok(modalSrc.includes('تخطي — احفظ من غير درجات'), 'skip button saves without grades');
  assert.ok(modalSrc.includes('gradesNudgeSkippedRef'), 'skip path re-enters the save');
  assert.ok(modalSrc.includes('أضف الدرجات'), 'add-grades button dismisses the banner');
});

check('PP-P9: report-save nudge fires only for present students missing ALL grades + rating', () => {
  const students = [
    { id: 's1', name: 'Judy' },
    { id: 's2', name: 'Adam' },
    { id: 's3', name: 'Omar' },
    { id: 's4', name: 'Kinda' }
  ];
  const gaps = findStudentsMissingGrades(
    students,
    { s1: 'present', s2: 'present', s3: 'absent', s4: 'present' },
    { s2: 8 },
    {},
    { s4: { level: 'good' } }
  );
  assert.deepEqual(
    gaps,
    [{ studentId: 's1', studentName: 'Judy' }],
    'only the present student with nothing at all is flagged (dictation, rating, absent excluded)'
  );
  assert.deepEqual(
    findStudentsMissingGrades(
      [{ id: 's1', name: 'Judy' }],
      { s1: 'present' },
      {},
      { s1: 9 },
      {}
    ),
    [],
    'an exam grade alone clears the nudge'
  );
  assert.deepEqual(
    findStudentsMissingGrades([], {}, {}, {}, {}),
    [],
    'no students, no nudge'
  );
});

// --- 8. Accent picker (app-design re-skin, 2026-11-29) ----------------------
check('PP-A1: accent palette is the app\'s 18 AccentColor keys with exact hexes', () => {
  const expected: Record<string, string> = {
    blue: '#3b82f6',
    green: '#22c55e',
    purple: '#a855f7',
    orange: '#f97316',
    red: '#ef4444',
    teal: '#14b8a6',
    indigo: '#6366f1',
    rose: '#f43f5e',
    amber: '#f59e0b',
    emerald: '#10b981',
    fuchsia: '#d946ef',
    cyan: '#06b6d4',
    violet: '#8b5cf6',
    slate: '#64748b',
    pink: '#ec4899',
    lime: '#84cc16',
    darkblue: '#1e40af',
    white: '#ffffff'
  };
  assert.equal(PORTAL_ACCENTS.length, 18, '18 accent options, like the app');
  for (const [key, hex] of Object.entries(expected)) {
    const found = PORTAL_ACCENTS.find((a) => a.key === key);
    assert.ok(found, `palette has ${key}`);
    assert.equal(found.hex.toLowerCase(), hex, `${key} hex matches the app PRESET_MAP`);
  }
  assert.equal(
    PORTAL_ACCENT_KEY,
    'parent-portal-accent',
    'own localStorage key — never the teacher dl_accent_color'
  );
});

check('PP-A2: no saved choice defaults to blue (#3b82f6)', () => {
  delete (globalThis as any).window;
  assert.equal(loadSavedPortalAccent(), 'blue', 'empty storage -> blue');
  const vars = resolvePortalAccentVars('blue');
  assert.equal(vars['--pp-acc-l'], '#3b82f6', 'light accent is the app default blue');
  assert.equal(vars['--pp-acc-on-l'], '#000000', 'black text on blue buttons (white was only 3.68:1 — P1-2)');
});

check('PP-A3: unknown accent key falls back to blue', () => {
  assert.equal(resolvePortalAccentVars('not-a-color')['--pp-acc-l'], '#3b82f6');
  assert.equal(resolvePortalAccentVars('')['--pp-acc-l'], '#3b82f6');
});

check('PP-A4: choice persists in localStorage and reloads', () => {
  const store = new Map<string, string>();
  (globalThis as any).window = {
    localStorage: {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      }
    }
  };
  try {
    assert.equal(loadSavedPortalAccent(), 'blue', 'empty storage -> blue');
    savePortalAccent('emerald');
    assert.equal(store.get(PORTAL_ACCENT_KEY), 'emerald', 'saved under the portal key');
    assert.equal(loadSavedPortalAccent(), 'emerald', 'reload returns the saved choice');
    savePortalAccent('bogus-key');
    assert.equal(store.get(PORTAL_ACCENT_KEY), 'blue', 'invalid choice saves as blue');
  } finally {
    delete (globalThis as any).window;
  }
});

check('PP-A5: resolved vars cover light + dark with readable contrast', () => {
  const vars = resolvePortalAccentVars('emerald');
  for (const suffix of ['-l', '-d']) {
    for (const part of ['--pp-acc', '--pp-acc-on', '--pp-acc-soft', '--pp-acc-bord', '--pp-acc-text']) {
      assert.ok(vars[`${part}${suffix}`], `${part}${suffix} present`);
    }
  }
  // Amber is bright: dark text on the filled button, darkened text on light bg.
  const amber = resolvePortalAccentVars('amber');
  assert.equal(amber['--pp-acc-on-l'], '#000000', 'amber button text is dark');
  assert.notEqual(
    amber['--pp-acc-text-l'],
    '#f59e0b',
    'amber text variant is darkened for light backgrounds'
  );
  // Darkblue is dark: lightened in dark mode so it still pops on black.
  const navy = resolvePortalAccentVars('darkblue');
  assert.equal(navy['--pp-acc-d'], '#2d60ff', 'darkblue lightened +50% in dark mode');
  // White accent follows the app: dark slate in light mode, white in dark mode.
  const white = resolvePortalAccentVars('white');
  assert.equal(white['--pp-acc-l'], '#0f172a', 'white accent is dark slate in light mode');
  assert.equal(white['--pp-acc-d'], '#ffffff', 'white accent is white in dark mode');
});

check('PP-A6: page wires the accent vars + picker + header palette control', () => {
  assert.ok(
    PAGE_SRC.includes('style={accentVars as React.CSSProperties}'),
    'root carries the accent vars'
  );
  assert.ok(PAGE_SRC.includes('--pp-acc-l'), 'light accent var mapped in CSS');
  assert.ok(PAGE_SRC.includes('--pp-acc-d'), 'dark accent var mapped in CSS');
  assert.ok(
    PAGE_SRC.includes('@media (prefers-color-scheme: dark)'),
    'dark mode still follows the phone'
  );
  assert.ok(PAGE_SRC.includes('pp-pickcolor'), 'first-visit color row exists');
  assert.ok(PAGE_SRC.includes('data-accent={a.key}'), 'dots carry the accent key');
  assert.ok(PAGE_SRC.includes('pp-palbtn'), 'header palette button exists');
  assert.ok(PAGE_SRC.includes('pp-palpanel'), 'header palette panel exists');
  assert.ok(PAGE_SRC.includes('PORTAL_ACCENT_KEY'), 'choice loads from the portal key');
});

check('PP-A7: page uses the teacher app design tokens (light + dark)', () => {
  assert.ok(PAGE_SRC.includes('--pp-page:#f8fafc'), 'light page is the app slate');
  assert.ok(PAGE_SRC.includes('--pp-card:#ffffff'), 'cards are white');
  assert.ok(PAGE_SRC.includes('--pp-border:#e2e8f0'), 'app border color');
  assert.ok(PAGE_SRC.includes('--pp-page:#000000'), 'dark page is the app pitch black');
  assert.ok(PAGE_SRC.includes('--pp-card:#0a0c10'), 'dark surface is the app dark surface');
  assert.ok(PAGE_SRC.includes('border-radius:26px'), 'floating glass dock radius');
  assert.ok(PAGE_SRC.includes('backdrop-filter:blur(6px)'), 'dock glass blur');
  assert.ok(PAGE_SRC.includes('position:sticky'), 'app-style sticky header');
  assert.ok(PAGE_SRC.includes('border-radius:16px'), 'rounded-2xl cards');
  assert.ok(PAGE_SRC.includes('font-weight:900'), 'font-black headings');
  assert.ok(!PAGE_SRC.includes('#f7f4ee'), 'warm paper is gone');
  assert.ok(!PAGE_SRC.includes('#047857'), 'emerald accent is gone');
});

// ---------------------------------------------------------------------------
// PP-D1 — dark bar fix (user report 2026-11-29, live screenshot).
// ---------------------------------------------------------------------------

check('PP-D1: dark-mode bottom bar is the dark glass dock, not the light slab', () => {
  // The dark .pp-bar override was defined BEFORE the base .pp-bar rule
  // with the same specificity, so the light background always won and
  // the bar showed as a light slab on the dark page. The override must
  // come after the base rule for the cascade to apply it in dark mode.
  const baseAt = PAGE_SRC.indexOf('\n        .pp-bar {');
  assert.ok(baseAt > 0, 'base bottom bar rule exists');
  const darkAt = PAGE_SRC.indexOf('@media (prefers-color-scheme: dark) { .pp-bar {');
  assert.ok(darkAt > 0, 'dark bottom bar override exists');
  assert.ok(
    darkAt > baseAt,
    'dark bar override comes after the base bar rule, or it is dead code'
  );
  const darkRule = PAGE_SRC.slice(darkAt, PAGE_SRC.indexOf('}', darkAt) + 1);
  assert.ok(darkRule.includes('background:rgba(10,12,16,.72)'), 'dark bar is dark glass');
  assert.ok(
    darkRule.includes('border-color:rgba(255,255,255,.1)'),
    'dark bar has the white/10% border'
  );
  // Light mode is unchanged: the base rule still carries the light glass.
  const baseRule = PAGE_SRC.slice(baseAt, PAGE_SRC.indexOf('}', baseAt) + 1);
  assert.ok(
    baseRule.includes('background:rgba(255,255,255,.78)'),
    'light bar stays light glass'
  );
});

// ---------------------------------------------------------------------------
// PP-C1 — WCAG AA contrast for every accent (review P1-2, 2026-11-29).
// ---------------------------------------------------------------------------

check('PP-C1: every accent passes 4.5:1 in light + dark, buttons and text', () => {
  // Six surfaces per accent, each checked against the STRICTEST
  // background that text actually sits on:
  // - filled button text (--pp-acc-on-*) on the accent fill;
  // - accent text (--pp-acc-text-*) on the white card (light) / near-black
  //   card (dark) AND on the soft fill of the active bottom-bar tab
  //   (10% accent over white / 20% over #0a0c10) — the soft fill is the
  //   stricter background in both modes (a text color that only passes
  //   on the plain card can still fail on the tab).
  // The ratio math here is independent of the page (own luminance
  // formula, see the helpers above PP-U4) so the test verifies the
  // resolver instead of re-running it.
  let worst = { accent: '', surface: '', ratio: 99 };
  for (const a of PORTAL_ACCENTS) {
    const vars = resolvePortalAccentVars(a.key);
    const lightSoft = testBlendOver(vars['--pp-acc-l'], 0.1, '#ffffff');
    const darkSoft = testBlendOver(vars['--pp-acc-d'], 0.2, '#0a0c10');
    const cases: [string, string, string][] = [
      ['light button', vars['--pp-acc-on-l'], vars['--pp-acc-l']],
      ['light text on card', vars['--pp-acc-text-l'], '#ffffff'],
      ['light text on tab', vars['--pp-acc-text-l'], lightSoft],
      ['dark button', vars['--pp-acc-on-d'], vars['--pp-acc-d']],
      ['dark text on card', vars['--pp-acc-text-d'], '#0a0c10'],
      ['dark text on tab', vars['--pp-acc-text-d'], darkSoft]
    ];
    for (const [surface, fg, bg] of cases) {
      const r = testContrast(fg, bg);
      if (r < worst.ratio) worst = { accent: a.key, surface, ratio: r };
      assert.ok(r >= 4.5, `${a.key}: ${surface} ${r.toFixed(2)}:1 < 4.5:1`);
    }
  }
  // Summary guard: the worst case today is just above 4.5:1, so any
  // future palette change that drops below AA trips this file.
  assert.ok(
    worst.ratio >= 4.5,
    `worst case ${worst.accent} ${worst.surface} ${worst.ratio.toFixed(2)}:1`
  );
});

// --- Bulk publish runner (2026-12-03: 1 of 70 published, 69 failed) ------
// One slow write used to poison the whole "Alle Daten aktualisieren" loop.
// runBulkPublish paces the loop, stops after 3 consecutive failures, and
// keeps the first error so the toast can show the real reason.
await checkAsync('PP-BULK-1: continues past a single failure and finishes all', async () => {
  const seen: string[] = [];
  const result = await runBulkPublish(
    ['a', 'b', 'c', 'd'],
    async (item) => {
      seen.push(item);
      return item !== 'b';
    },
    { sleep: async () => {} }
  );
  assert.deepEqual(seen, ['a', 'b', 'c', 'd']);
  assert.equal(result.done, 3);
  assert.equal(result.failed, 1);
  assert.equal(result.stoppedEarly, false);
  assert.equal(result.firstError, null);
});

await checkAsync('PP-BULK-2: stops after 3 consecutive failures, rest untouched', async () => {
  const seen: string[] = [];
  const result = await runBulkPublish(
    ['a', 'b', 'c', 'd', 'e', 'f'],
    async (item) => {
      seen.push(item);
      return false;
    },
    { sleep: async () => {} }
  );
  assert.deepEqual(seen, ['a', 'b', 'c']);
  assert.equal(result.done, 0);
  assert.equal(result.failed, 3);
  assert.equal(result.stoppedEarly, true);
});

await checkAsync('PP-BULK-3: consecutive counter resets after a success', async () => {
  const plan: Record<string, boolean> = { a: false, b: false, c: true, d: false, e: false, f: true };
  const seen: string[] = [];
  const result = await runBulkPublish(
    ['a', 'b', 'c', 'd', 'e', 'f'],
    async (item) => {
      seen.push(item);
      return plan[item];
    },
    { sleep: async () => {} }
  );
  assert.deepEqual(seen, ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.equal(result.done, 2);
  assert.equal(result.failed, 4);
  assert.equal(result.stoppedEarly, false);
});

await checkAsync('PP-BULK-4: thrown errors count as failures and first error is kept', async () => {
  const result = await runBulkPublish(
    ['a', 'b', 'c', 'd'],
    async (item, onError) => {
      if (item === 'a') throw new Error('Network slow: Firestore write timed out after 20000ms');
      if (item === 'c') {
        onError(new Error('second error'));
        return false;
      }
      return true;
    },
    { sleep: async () => {} }
  );
  assert.equal(result.done, 2);
  assert.equal(result.failed, 2);
  assert.equal(result.stoppedEarly, false);
  assert.equal(result.firstError, 'Network slow: Firestore write timed out after 20000ms');
});

await checkAsync('PP-BULK-5: pauses ~300ms between students (not after the last)', async () => {
  const pauses: number[] = [];
  await runBulkPublish(['a', 'b', 'c'], async () => true, {
    sleep: async (ms) => {
      pauses.push(ms);
    }
  });
  assert.deepEqual(pauses, [300, 300]);
});

// --- Local-token sync (2026-12-03: old-link students fail, Bana works) -----
// publishParentPortalSnapshot refuses to run when the LOCAL token map has
// no entry for the student. syncLocalParentPortalTokens restores the map
// from the already-loaded server docs — no network.
await checkAsync('PP-SYNC-1: sync from server docs re-opens the publish gate', async () => {
  const prevWindow = (globalThis as any).window;
  const prevLocalStorage = (globalThis as any).localStorage;
  const store = new Map<string, string>();
  (globalThis as any).window = globalThis;
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    }
  };
  try {
    // Local map starts empty (old Nov-28 link, map cleared) → gate closed.
    assert.equal(getLocalParentPortalToken('stu_old_link'), null);
    const docs: ParentPortalTokenDoc[] = [
      {
        token: TOKEN,
        studentId: 'stu_old_link',
        ownerUid: 'uid_teacher',
        createdAt: '2026-11-28T08:00:00.000Z',
        revoked: false,
        lastSnapshotAt: null
      }
    ];
    syncLocalParentPortalTokens(docs);
    assert.equal(getLocalParentPortalToken('stu_old_link'), TOKEN);
    // Family expansion: one family doc restores every covered child.
    syncLocalParentPortalTokens([
      {
        token: TOKEN,
        studentId: 'stu_a',
        ownerUid: 'uid_teacher',
        createdAt: '2026-11-28T08:00:00.000Z',
        revoked: false,
        lastSnapshotAt: null,
        studentIds: ['stu_a', 'stu_b']
      }
    ]);
    assert.equal(getLocalParentPortalToken('stu_a'), TOKEN);
    assert.equal(getLocalParentPortalToken('stu_b'), TOKEN);
    // Revoked docs never restore a token.
    syncLocalParentPortalTokens([
      {
        token: TOKEN,
        studentId: 'stu_revoked',
        ownerUid: 'uid_teacher',
        createdAt: '2026-11-28T08:00:00.000Z',
        revoked: true,
        lastSnapshotAt: null
      }
    ]);
    assert.equal(getLocalParentPortalToken('stu_revoked'), null);
  } finally {
    if (prevWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = prevWindow;
    if (prevLocalStorage === undefined) delete (globalThis as any).localStorage;
    else (globalThis as any).localStorage = prevLocalStorage;
  }
});

check('PP-SYNC-2: management page re-syncs local tokens before every publish', () => {
  const pageSrc = readFileSync(
    fileURLToPath(new URL('../pages/ParentPortalManagementPage.tsx', import.meta.url)),
    'utf8'
  );
  const updateNow = pageSrc.split('const handleUpdateNow')[1].split('const handleCreateAll')[0];
  assert.ok(updateNow.includes('syncLocalParentPortalTokens(tokens)'), 'handleUpdateNow syncs');
  assert.ok(
    updateNow.indexOf('syncLocalParentPortalTokens(tokens)') <
      updateNow.indexOf('publishParentPortalSnapshotForStudentNow'),
    'handleUpdateNow syncs BEFORE publishing'
  );
  const updateAll = pageSrc.split('const handleUpdateAll')[1].split('const handleConfirmSiblings')[0];
  assert.ok(updateAll.includes('syncLocalParentPortalTokens(tokens)'), 'handleUpdateAll syncs');
  assert.ok(
    updateAll.indexOf('syncLocalParentPortalTokens(tokens)') < updateAll.indexOf('runBulkPublish('),
    'handleUpdateAll syncs BEFORE the bulk loop'
  );
});

// --- Snapshot poison scan: the client Firestore SDK rejects undefined -----
// (no ignoreUndefinedProperties on the client init) and NaN, so a built
// snapshot carrying either makes setDoc throw for THAT student only —
// which fits "Bana always works, Judy/Arwa always fail" better than a
// flaky timeout. Every built snapshot must be Firestore-clean.
function assertNoFirestorePoison(value: unknown, path = '$'): void {
  assert.notStrictEqual(value, undefined, `undefined value at ${path} — Firestore setDoc rejects it`);
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `non-finite number at ${path} — Firestore rejects NaN`);
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoFirestorePoison(v, `${path}[${i}]`));
  } else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      assertNoFirestorePoison(v, `${path}.${k}`);
    }
  }
}

check('PP-SCAN-1: built snapshots carry no undefined/NaN for any lesson shape', () => {
  const scanStudent = makeStudent({ id: 'stu_scan' });
  const scanGroup = makeCycleGroup();
  const groups = [scanGroup];
  const scan = (label: string, lessons: Lesson[], group: Group | undefined = scanGroup) => {
    const doc = buildParentPortalSnapshotForStudent(
      scanStudent,
      group,
      lessons,
      groups,
      [],
      []
    );
    assertNoFirestorePoison(doc, label);
  };
  // Baseline: titled lessons, no grades.
  scan('baseline', fourCycleLessons());
  // Title-less completed lesson (empty title saved at creation).
  scan('title-less', [
    makeLesson({ id: 'l-notitle', date: '2026-11-07', title: '', report: {} as any })
  ]);
  // Title-less lesson carrying a dictation grade for this student.
  scan('title-less-graded', [
    makeLesson({
      id: 'l-notitle-g',
      date: '2026-11-07',
      title: '',
      report: { studentDictationGrade: { stu_scan: 8 } } as any
    })
  ]);
  // No lessons at all.
  scan('no-lessons', []);
  // Groupless student, title-less lesson.
  scan(
    'groupless-title-less',
    [makeLesson({ id: 'l-notitle-2', date: '2026-11-07', title: '', report: {} as any })],
    undefined
  );
});

// --- Honest publish / revoke (2026-12-03, push 14) ----------------------
// The bulk "Updated 0" run carried no error suffix because the publish
// returned plain false for silent skips, and revoke toasted success while
// the server write had failed. Both now report reality: the publish calls
// onError for silent skips too, and revoke returns false when the server
// write fails (keeping the still-live local token).

/** Install the PP-SYNC-1 localStorage shim; returns a restore function. */
function installPortalLocalStorage(): () => void {
  const prevWindow = (globalThis as any).window;
  const prevLocalStorage = (globalThis as any).localStorage;
  const store = new Map<string, string>();
  (globalThis as any).window = globalThis;
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    }
  };
  return () => {
    if (prevWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = prevWindow;
    if (prevLocalStorage === undefined) delete (globalThis as any).localStorage;
    else (globalThis as any).localStorage = prevLocalStorage;
  };
}

await checkAsync('PP-PUB-1: publish reports "quota cooldown active" when the flag is set', async () => {
  clearFirestoreWriteQuotaFlag();
  markFirestoreWriteQuotaExhaustedToday();
  try {
    assert.equal(isFirestoreWriteQuotaExhaustedToday(), true, 'flag is set for the test');
    const reasons: string[] = [];
    const ok = await publishParentPortalSnapshot(
      { studentId: 'stu_pub_quota' } as any,
      (err) => {
        reasons.push(err instanceof Error ? err.message : String(err));
      }
    );
    assert.equal(ok, false, 'publish is skipped while the cooldown is active');
    assert.deepEqual(reasons, ['quota cooldown active'], 'silent skip reports its reason via onError');
  } finally {
    clearFirestoreWriteQuotaFlag();
  }
  assert.equal(isFirestoreWriteQuotaExhaustedToday(), false, 'flag cleared afterwards');
});

await checkAsync('PP-PUB-2: publish reports "no local token for student" when the map is empty', async () => {
  const restore = installPortalLocalStorage();
  try {
    clearFirestoreWriteQuotaFlag();
    assert.equal(getLocalParentPortalToken('stu_pub_notoken'), null, 'map starts empty');
    const reasons: string[] = [];
    const ok = await publishParentPortalSnapshot(
      { studentId: 'stu_pub_notoken' } as any,
      (err) => {
        reasons.push(err instanceof Error ? err.message : String(err));
      }
    );
    assert.equal(ok, false, 'publish is skipped without a token');
    assert.deepEqual(reasons, ['no local token for student'], 'missing-token skip reports its reason via onError');
  } finally {
    clearFirestoreWriteQuotaFlag();
    restore();
  }
});

await checkAsync('PP-REV-1: revoke returns false when the server write fails and keeps the token', async () => {
  const restore = installPortalLocalStorage();
  try {
    clearFirestoreWriteQuotaFlag();
    setLocalParentPortalToken('stu_revoke', TOKEN);
    assert.equal(getLocalParentPortalToken('stu_revoke'), TOKEN, 'token present before revoke');
    // The quota flag makes executeSafeFirestoreWrite throw immediately
    // (no network): the revoke write fails deterministically here.
    markFirestoreWriteQuotaExhaustedToday();
    const ok = await revokeParentPortalToken('stu_revoke');
    assert.equal(ok, false, 'failed server revoke returns false');
    assert.equal(
      getLocalParentPortalToken('stu_revoke'),
      TOKEN,
      'local token is kept — the link is still live'
    );
  } finally {
    clearFirestoreWriteQuotaFlag();
    restore();
  }
});

check('PP-REV-2: revoke handlers only toast success when the server revoke landed', () => {
  const pageSrc = readFileSync(
    fileURLToPath(new URL('../pages/ParentPortalManagementPage.tsx', import.meta.url)),
    'utf8'
  );
  const revoke = pageSrc.split('const handleRevoke')[1].split('const handleUpdateNow')[0];
  assert.ok(revoke.includes('const ok = await revokeFor(studentId)'), 'handleRevoke reads the revoke result');
  assert.ok(
    revoke.indexOf('const ok = await revokeFor(studentId)') < revoke.indexOf('تم إلغاء الرابط'),
    'success toast comes only after the ok check'
  );
  assert.ok(
    revoke.includes('Link konnte nicht widerrufen werden'),
    'handleRevoke toasts the honest failure message'
  );
  const modalSrc = readFileSync(
    fileURLToPath(new URL('../components/StudentProfileModal.tsx', import.meta.url)),
    'utf8'
  );
  const modalRevoke = modalSrc.split('const handlePortalRevoke')[1].split('const handlePortalCopy')[0];
  assert.ok(
    modalRevoke.includes('const ok = await revokeParentPortalToken'),
    'modal revoke reads the result'
  );
  assert.ok(
    modalRevoke.indexOf('return;') < modalRevoke.indexOf('setPortalToken(null)'),
    'modal keeps the token when the revoke failed'
  );
});

check('PP-REG-1: regenerate aborts (throws) when the old-token revoke fails', () => {
  const svcSrc = readFileSync(
    fileURLToPath(new URL('../shared/parentPortalService.ts', import.meta.url)),
    'utf8'
  );
  const regen = svcSrc
    .split('export async function regenerateParentPortalToken')[1]
    .split('export async function revokeParentPortalToken')[0];
  assert.ok(
    regen.includes("throw new Error('تعذر إيقاف الرابط القديم"),
    'failed old-token revoke throws instead of being swallowed'
  );
  assert.ok(
    regen.indexOf("throw new Error('تعذر إيقاف الرابط القديم") <
      regen.indexOf('createTokenDoc(studentId'),
    'no new token is minted after a failed revoke'
  );
});

check('PP-PUB-3: single-update toast appends the real failure reason', () => {
  const pageSrc = readFileSync(
    fileURLToPath(new URL('../pages/ParentPortalManagementPage.tsx', import.meta.url)),
    'utf8'
  );
  const updateNow = pageSrc.split('const handleUpdateNow')[1].split('const handleCreateAll')[0];
  assert.ok(updateNow.includes('failReason'), 'handleUpdateNow collects the publish reason');
  assert.ok(
    updateNow.includes('${failReason}'),
    'failure toast appends the reason instead of a bare "failed"'
  );
});

// --- Token-map root cause (2026-12-03): the sync looked correct and passed
// in tests, yet the live bulk run failed with "no local token for student"
// while 70 server docs were loaded. The map persists via raw
// localStorage.setItem inside a silent try/catch — on a full WebView
// localStorage (this app has a whole quota-eviction subsystem in
// storageService because quota errors happen) the write throws and is
// swallowed, so the map never persists. The fix routes map writes through
// the quota-safe writer (evict + retry) AND makes publishing use the doc
// token directly, so it no longer depends on the map at all.
await checkAsync('PP-SYNC-3: sync survives a quota-throwing localStorage (evict + retry)', async () => {
  const prevWindow = (globalThis as any).window;
  const prevLocalStorage = (globalThis as any).localStorage;
  const store = new Map<string, string>();
  let setAttempts = 0;
  (globalThis as any).window = globalThis;
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    // First write throws QuotaExceededError (full storage), later writes land
    // (eviction freed space) — exactly the live device behaviour.
    setItem: (k: string, v: string) => {
      setAttempts += 1;
      if (setAttempts === 1) {
        throw Object.assign(new Error('Quota exceeded'), { name: 'QuotaExceededError' });
      }
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    }
  };
  try {
    assert.equal(getLocalParentPortalToken('stu_sync3'), null, 'map starts empty');
    const restored = syncLocalParentPortalTokens([
      {
        token: TOKEN,
        studentId: 'stu_sync3',
        ownerUid: 'uid_teacher',
        createdAt: '2026-11-28T08:00:00.000Z',
        revoked: false,
        lastSnapshotAt: null
      }
    ]);
    assert.equal(restored, 1, 'sync reports the restored entry');
    assert.equal(getLocalParentPortalToken('stu_sync3'), TOKEN, 'token survives a quota error via evict + retry');
    // Family doc restores every covered child and reports the count.
    const restoredFamily = syncLocalParentPortalTokens([
      {
        token: TOKEN,
        studentId: 'stu_fam_a',
        ownerUid: 'uid_teacher',
        createdAt: '2026-11-28T08:00:00.000Z',
        revoked: false,
        lastSnapshotAt: null,
        studentIds: ['stu_fam_a', 'stu_fam_b']
      }
    ]);
    assert.equal(restoredFamily, 2, 'family doc restores both children');
    assert.equal(getLocalParentPortalToken('stu_fam_b'), TOKEN, 'second family child restored');
  } finally {
    if (prevWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = prevWindow;
    if (prevLocalStorage === undefined) delete (globalThis as any).localStorage;
    else (globalThis as any).localStorage = prevLocalStorage;
  }
});

// NOTE: this test lets the Firestore write attempt run — in this sandbox it
// fails fast (no auth) or at the 20s write timeout, so it can take up to
// ~20s. It proves the gate, not the write: with the doc token passed
// directly, publishing must NOT fail as "no local token for student".
await checkAsync('PP-TOKEN-DIRECT-1: publish passes the token gate on the doc token with an empty map', async () => {
  const restore = installPortalLocalStorage();
  try {
    clearFirestoreWriteQuotaFlag();
    assert.equal(getLocalParentPortalToken('stu_direct'), null, 'map starts empty');
    const reasons: string[] = [];
    const ok = await publishParentPortalSnapshot(
      { studentId: 'stu_direct' } as any,
      (err) => {
        reasons.push(err instanceof Error ? err.message : String(err));
      },
      TOKEN
    );
    assert.equal(ok, false, 'write itself cannot succeed without auth — the gate is what matters');
    assert.ok(
      !reasons.includes('no local token for student'),
      'doc-token override gets past the token gate (got: ' + reasons.join(' | ') + ')'
    );
  } finally {
    clearFirestoreWriteQuotaFlag();
    restore();
  }
});

// --- Split publish try/catch (Taleen, 2026-12-03) ------------------------
// Her publish failed with permission-denied and the single try/catch could
// not say WHICH of the two writes failed (snapshot doc vs token update).
// The split names the failing write in the onError message and warns the
// rejected snapshot JSON on the device console.
await checkAsync('PP-SPLIT-1: a snapshot-write failure reports "snapshot" (live permission-denied)', async () => {
  const restore = installPortalLocalStorage();
  try {
    clearFirestoreWriteQuotaFlag();
    const reasons: string[] = [];
    const ok = await publishParentPortalSnapshot(
      { studentId: 'stu_split_snap' } as any,
      (err) => {
        reasons.push(err instanceof Error ? err.message : String(err));
      },
      TOKEN
    );
    assert.equal(ok, false, 'unauthenticated write fails in the test env');
    assert.equal(reasons.length, 1, 'exactly one reason is reported');
    assert.ok(
      reasons[0].includes('snapshot write failed'),
      'failure names the snapshot write (got: ' + reasons[0] + ')'
    );
    assert.ok(
      reasons[0].includes('Missing or insufficient permissions'),
      'the underlying Firestore reason is preserved (got: ' + reasons[0] + ')'
    );
  } finally {
    clearFirestoreWriteQuotaFlag();
    restore();
  }
});

await checkAsync('PP-SPLIT-2: a token-update failure reports "token" (stubbed writes)', async () => {
  clearFirestoreWriteQuotaFlag();
  const reasons: string[] = [];
  const ok = await publishParentPortalSnapshotWithWrites(
    { studentId: 'stu_split_token' } as any,
    (err) => {
      reasons.push(err instanceof Error ? err.message : String(err));
    },
    TOKEN,
    async () => {
      /* snapshot write succeeds */
    },
    async () => {
      throw new Error('7 PERMISSION_DENIED: Missing or insufficient permissions.');
    }
  );
  assert.equal(ok, false, 'token failure fails the publish');
  assert.equal(reasons.length, 1, 'exactly one reason is reported');
  assert.ok(
    reasons[0].includes('token update failed'),
    'failure names the token update (got: ' + reasons[0] + ')'
  );
  assert.ok(
    !reasons[0].includes('snapshot'),
    'a token failure must not be blamed on the snapshot (got: ' + reasons[0] + ')'
  );
});

await checkAsync('PP-SPLIT-3: a stubbed snapshot-write failure reports "snapshot"', async () => {
  clearFirestoreWriteQuotaFlag();
  const reasons: string[] = [];
  const ok = await publishParentPortalSnapshotWithWrites(
    { studentId: 'stu_split_snap2' } as any,
    (err) => {
      reasons.push(err instanceof Error ? err.message : String(err));
    },
    TOKEN,
    async () => {
      throw new Error('7 PERMISSION_DENIED: Missing or insufficient permissions.');
    },
    async () => {
      throw new Error('token write must not run after a snapshot failure');
    }
  );
  assert.equal(ok, false, 'snapshot failure fails the publish');
  assert.equal(reasons.length, 1, 'exactly one reason is reported');
  assert.ok(
    reasons[0].includes('snapshot write failed'),
    'failure names the snapshot write (got: ' + reasons[0] + ')'
  );
});

check('PP-TOKEN-DIRECT-2: management page passes the doc token into both publish calls', () => {
  const pageSrc = readFileSync(
    fileURLToPath(new URL('../pages/ParentPortalManagementPage.tsx', import.meta.url)),
    'utf8'
  );
  const updateNow = pageSrc.split('const handleUpdateNow')[1].split('const handleCreateAll')[0];
  assert.ok(
    updateNow.includes('tokensByStudent.get(studentId)?.token'),
    'handleUpdateNow passes the doc token to the publisher'
  );
  const updateAll = pageSrc.split('const handleUpdateAll')[1].split('const handleConfirmSiblings')[0];
  assert.ok(
    updateAll.includes('tokensByStudent.get(s.id)?.token'),
    'handleUpdateAll passes the doc token to the publisher'
  );
});

check('PP-REPORT-LINK-1: report resolves the portal link from loaded server docs first', () => {
  const modalSrc = readFileSync(
    fileURLToPath(new URL('../components/ArabicParentReportModal.tsx', import.meta.url)),
    'utf8'
  );
  assert.ok(modalSrc.includes('useParentPortalTokens'), 'report modal loads the server token docs');
  assert.ok(modalSrc.includes('portalTokensByStudent'), 'report modal maps docs by student');
  assert.ok(modalSrc.includes('portalTokenForStudent'), 'report modal resolves tokens docs-first');
  assert.ok(
    modalSrc.includes('portalTokenForStudent(activeStudent.id)'),
    'send path passes the docs-first token so the link is appended even with an empty local map'
  );
  assert.ok(
    modalSrc.includes('portalLinkForStudent(activeStudent.id)'),
    'report preview shows the docs-first link'
  );
});

// --- One-tap record from an "I paid" notice (2026-12-03) -----------------
check('PP-NOTICE-1: notice builds the Finance payload from the portal amount', () => {
  const built = buildNoticePaymentInput(
    {
      id: 'n1',
      token: TOKEN,
      ownerUid: 'uid_teacher',
      studentId: 'stu_notice',
      studentName: 'Youssef Test',
      parentName: null,
      amountDue: 400,
      paymentStatus: 'pending',
      createdAt: '2026-12-03T20:00:00.000Z',
      handled: false,
      handledAt: null
    } as any,
    { id: 'stu_notice', name: 'Youssef Test', groupId: 'grp_notice' },
    { id: 'grp_notice', name: 'Youssef Ahmed', defaultFinanceAccountId: 'acc_cash' },
    [{ id: 'acc_cash' }]
  );
  assert.equal(built.ok, true, 'valid notice builds');
  if (built.ok) {
    assert.equal(built.input.amountDue, 400, 'amountDue is the portal amount');
    assert.equal(built.input.amountPaid, 400, 'amountPaid is the portal amount');
    assert.deepEqual(built.input.lessonIds, [], 'no cycle lessons — the notice carries none');
    assert.deepEqual(built.input.lessonDates, [], 'no lesson dates — the notice carries none');
    assert.equal(built.input.accountId, 'acc_cash', 'group default account is used when live');
  }
  const noGroupAccount = buildNoticePaymentInput(
    {
      id: 'n1',
      token: TOKEN,
      ownerUid: 'uid_teacher',
      studentId: 'stu_notice',
      studentName: 'Youssef Test',
      parentName: null,
      amountDue: 400,
      paymentStatus: 'pending',
      createdAt: '2026-12-03T20:00:00.000Z',
      handled: false,
      handledAt: null
    } as any,
    { id: 'stu_notice', name: 'Youssef Test', groupId: 'grp_notice' },
    { id: 'grp_notice', name: 'Youssef Ahmed', defaultFinanceAccountId: 'acc_deleted' },
    [{ id: 'acc_cash' }]
  );
  assert.equal(noGroupAccount.ok, true, 'deleted group account still builds');
  if (noGroupAccount.ok) {
    assert.equal(noGroupAccount.input.accountId, undefined, 'deleted group account falls back to the Finance default');
  }
});

check('PP-NOTICE-2: 0-amount notice never builds a payment (no-price)', () => {
  const zero = buildNoticePaymentInput(
    {
      id: 'n0',
      token: TOKEN,
      ownerUid: 'uid_teacher',
      studentId: 'stu_notice',
      studentName: 'Youssef Test',
      parentName: null,
      amountDue: 0,
      paymentStatus: 'pending',
      createdAt: '2026-12-03T20:00:00.000Z',
      handled: false,
      handledAt: null
    } as any,
    { id: 'stu_notice', name: 'Youssef Test', groupId: 'grp_notice' },
    { id: 'grp_notice', name: 'Youssef Ahmed' },
    []
  );
  assert.deepEqual(zero, { ok: false, reason: 'no-price' }, '0 amount is no price, never a payment');
  const missing = buildNoticePaymentInput(
    {
      id: 'n0',
      token: TOKEN,
      ownerUid: 'uid_teacher',
      studentId: 'stu_gone',
      studentName: 'Gone',
      parentName: null,
      amountDue: 400,
      paymentStatus: 'pending',
      createdAt: '2026-12-03T20:00:00.000Z',
      handled: false,
      handledAt: null
    } as any,
    undefined,
    undefined,
    []
  );
  assert.deepEqual(missing, { ok: false, reason: 'no-student' }, 'missing student never builds a payment');
});

check('PP-NOTICE-3: same-day duplicate guard only matches the same paid record', () => {
  const payments = [
    { studentId: 'stu_notice', status: 'paid', amountPaid: 400, paidDate: '2026-12-03' },
    { studentId: 'stu_notice', status: 'pending', amountPaid: 400, paidDate: '2026-12-03' },
    { studentId: 'stu_other', status: 'paid', amountPaid: 400, paidDate: '2026-12-03' }
  ];
  assert.equal(hasSameDayPaidRecord(payments, 'stu_notice', 400, '2026-12-03'), true, 'same student + amount + day + paid');
  assert.equal(hasSameDayPaidRecord(payments, 'stu_notice', 300, '2026-12-03'), false, 'different amount is not a duplicate');
  assert.equal(hasSameDayPaidRecord(payments, 'stu_notice', 400, '2026-12-02'), false, 'different day is not a duplicate');
  assert.equal(hasSameDayPaidRecord(payments, 'stu_other', 400, '2026-12-03'), true, 'other student with own paid record');
  assert.equal(hasSameDayPaidRecord([], 'stu_notice', 400, '2026-12-03'), false, 'no payments, no duplicate');
});

check('PP-NOTICE-4: notice button records the payment (same Finance path) then dismisses', () => {
  const pageSrc = readFileSync(
    fileURLToPath(new URL('../pages/ParentPortalManagementPage.tsx', import.meta.url)),
    'utf8'
  );
  assert.ok(
    pageSrc.includes('handleRecordNoticePayment(n)'),
    'notice button calls the record handler, not dismiss-only'
  );
  assert.ok(!pageSrc.includes('handleMarkNoticeHandled'), 'dismiss-only handler is gone');
  const handler = pageSrc.split('const handleRecordNoticePayment')[1].split('const activeStudents')[0];
  assert.ok(handler.includes('buildNoticePaymentInput'), 'handler builds the Finance payload from the notice');
  assert.ok(handler.includes('markCyclePaymentPaid(built.input)'), 'handler records through the Finance path');
  assert.ok(
    handler.includes('markParentPaymentNoticeHandled(notice.id)'),
    'handler dismisses the notice after recording'
  );
  assert.ok(
    !pageSrc.includes('ده إشعار بس'),
    'explainer no longer claims the notice is dismiss-only'
  );
});

// --- 12. DTO payment-due timing flag (W2) ---------------------------------
// POST /api/parent/resolve against the in-memory Firestore override (same
// harness as parentPortalResolve.test.ts): new snapshots pass dueTiming /
// cycleDue through verbatim; old snapshots default per field, so they
// render EXACTLY as today until republished.
const tdDb = getInMemoryAdminFirestore();
tdDb.clear();
setAdminFirestoreOverrideForTesting(tdDb as any);

const tdSnapshot = (studentId: string, name: string, payment: any) => ({
  studentId,
  ownerUid: 'teacher_1',
  groupId: 'grp_1',
  student: { name, groupName: 'Kinda and Judy' },
  openHomework: [],
  attendance: { present: 5, absent: 1, late: 0, cancelled: 0, last: [] },
  nextLesson: null,
  payment,
  feedback: null,
  lastUpdatedAt: '2026-11-28T10:05:00.000Z'
});
const tdTokenDoc = (token: string, studentId: string) => ({
  token,
  studentId,
  ownerUid: 'teacher_1',
  createdAt: '2026-11-28T10:00:00.000Z',
  revoked: false,
  lastSnapshotAt: '2026-11-28T10:05:00.000Z'
});

// Tokens are 12 chars from the portal-token alphabet (no I/O/l/0/1).
const TD_TOKENS = {
  newNotDue: 'TDueNewDue34',
  newDue: 'TDueUpfrnt99',
  oldOwed: 'TDueLegacy23',
  oldPaid: 'TDuePaidZero',
  oldZero: 'TDuePendZero',
  oldExempted: 'TDueExempt99',
  timingOnly: 'TDueTimingUp',
  cycleDueOnly: 'TDueCycDue99'
} as const;
tdDb.getPortalTokensMap().set(TD_TOKENS.newNotDue, tdTokenDoc(TD_TOKENS.newNotDue, 'stu_td1'));
tdDb.getPortalTokensMap().set(TD_TOKENS.newDue, tdTokenDoc(TD_TOKENS.newDue, 'stu_td2'));
tdDb.getPortalTokensMap().set(TD_TOKENS.oldOwed, tdTokenDoc(TD_TOKENS.oldOwed, 'stu_td3'));
tdDb.getPortalTokensMap().set(TD_TOKENS.oldPaid, tdTokenDoc(TD_TOKENS.oldPaid, 'stu_td4'));
tdDb.getPortalTokensMap().set(TD_TOKENS.oldZero, tdTokenDoc(TD_TOKENS.oldZero, 'stu_td5'));
tdDb.getPortalTokensMap().set(TD_TOKENS.oldExempted, tdTokenDoc(TD_TOKENS.oldExempted, 'stu_td6'));
tdDb.getPortalTokensMap().set(TD_TOKENS.timingOnly, tdTokenDoc(TD_TOKENS.timingOnly, 'stu_td7'));
tdDb.getPortalTokensMap().set(TD_TOKENS.cycleDueOnly, tdTokenDoc(TD_TOKENS.cycleDueOnly, 'stu_td8'));
tdDb
  .getPortalSnapshotsMap()
  .set('stu_td1', tdSnapshot('stu_td1', 'New NotDue', { status: 'pending', amountDue: 300, dueTiming: 'on_completion', cycleDue: false }));
tdDb
  .getPortalSnapshotsMap()
  .set('stu_td2', tdSnapshot('stu_td2', 'New Due', { status: 'pending', amountDue: 300, dueTiming: 'upfront', cycleDue: true }));
tdDb
  .getPortalSnapshotsMap()
  .set('stu_td3', tdSnapshot('stu_td3', 'Old Owed', { status: 'pending', amountDue: 300 }));
tdDb
  .getPortalSnapshotsMap()
  .set('stu_td4', tdSnapshot('stu_td4', 'Old Paid', { status: 'paid', amountDue: 0 }));
tdDb
  .getPortalSnapshotsMap()
  .set('stu_td5', tdSnapshot('stu_td5', 'Old Zero', { status: 'pending', amountDue: 0 }));
tdDb
  .getPortalSnapshotsMap()
  .set('stu_td6', tdSnapshot('stu_td6', 'Old Exempted', { status: 'exempted', amountDue: 200 }));
tdDb
  .getPortalSnapshotsMap()
  .set('stu_td7', tdSnapshot('stu_td7', 'Timing Only', { status: 'pending', amountDue: 300, dueTiming: 'upfront' }));
tdDb
  .getPortalSnapshotsMap()
  .set('stu_td8', tdSnapshot('stu_td8', 'CycleDue Only', { status: 'pending', amountDue: 300, cycleDue: true }));

// R1-2 / R1-13 (2026-12-06): recordings DTO — mirror fields + live overlay.
// stu_r12: snapshot already carries every mirror field (no grain id) —
// the DTO must pass all six through (the old map dropped four of them).
// stu_r113: snapshot carries ONLY the Grain URL + grainRecordingId — the
// DTO must resolve the live mirror doc (seeded below) at request time.
tdDb.getPortalTokensMap().set('R2DmYtSrv399', tdTokenDoc('R2DmYtSrv399', 'stu_r12'));
tdDb.getPortalTokensMap().set('R2LvMrr999Ab', tdTokenDoc('R2LvMrr999Ab', 'stu_r113'));
tdDb.getPortalSnapshotsMap().set('stu_r12', {
  ...tdSnapshot('stu_r12', 'Mirror Fields', { status: 'paid', amountDue: 0 }),
  recordings: [
    {
      date: '2026-12-05',
      title: 'Lektion',
      url: 'https://www.dailymotion.com/video/k8testid',
      grainUrl: 'https://grain.com/rec/test',
      youtubeUrl: 'https://www.youtube.com/watch?v=test1234567',
      dailymotionUrl: 'https://www.dailymotion.com/video/k8testid',
      dailymotionEmbedUrl: 'https://geo.dailymotion.com/player/x9test.html?video=k8testid',
      telegramUrl: 'https://t.me/c/123456789/42'
    }
  ]
});
tdDb.getPortalSnapshotsMap().set('stu_r113', {
  ...tdSnapshot('stu_r113', 'Live Overlay', { status: 'paid', amountDue: 0 }),
  recordings: [
    {
      date: '2026-12-05',
      title: 'Lektion',
      url: 'https://grain.com/rec/test',
      grainUrl: 'https://grain.com/rec/test',
      grainRecordingId: 'grain-r113'
    }
  ]
});

const tdServer = expressApp.listen(0);
const tdAddress = tdServer.address() as any;
const tdBaseUrl = `http://127.0.0.1:${tdAddress.port}`;
const tdResolvePayment = async (token: string): Promise<any> => {
  const res = await fetch(`${tdBaseUrl}/api/parent/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token })
  });
  assert.equal(res.status, 200, `resolve must succeed for ${token}`);
  const dto: any = await res.json();
  return dto.payment;
};
const tdResolveRecordings = async (token: string): Promise<any[]> => {
  const res = await fetch(`${tdBaseUrl}/api/parent/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token })
  });
  assert.equal(res.status, 200, `resolve must succeed for ${token}`);
  const dto: any = await res.json();
  return dto.recordings || [];
};

// R1-13 live mirror doc: completed AFTER stu_r113's snapshot was
// published (the snapshot has no mirror URLs at all). The DTO must
// still serve them. Seeded via the mock collection API — the mock
// falls back to one shared store for unknown collections, and these
// docs carry no studentId/assignmentId so the submissions lookup in
// the same resolve call ignores them.
await tdDb.collection('recording_mirrors').doc('grain-r113').set({
  ownerUid: 'teacher_1',
  grainRecordingId: 'grain-r113',
  title: 'Lektion',
  part: 1,
  providers: {
    youtube: {
      videoId: 'test1234567',
      url: 'https://www.youtube.com/watch?v=test1234567',
      status: 'complete'
    },
    dailymotion: {
      videoId: 'k8testid',
      url: 'https://www.dailymotion.com/video/k8testid',
      privateId: 'k8testid',
      status: 'complete'
    }
  }
});
await tdDb.collection('mirror_settings').doc('provider').set({
  provider: 'youtube',
  ownerUid: 'teacher_1',
  dailymotionPlayerId: 'x9test'
});

try {
  await checkAsync('PP-TD1: new snapshot (on_completion, not due) passes through verbatim', async () => {
    assert.deepEqual(await tdResolvePayment(TD_TOKENS.newNotDue), {
      status: 'pending',
      amountDue: 300,
      dueTiming: 'on_completion',
      cycleDue: false
    });
  });

  await checkAsync('PP-TD2: new snapshot (upfront, due) passes through verbatim', async () => {
    assert.deepEqual(await tdResolvePayment(TD_TOKENS.newDue), {
      status: 'pending',
      amountDue: 300,
      dueTiming: 'upfront',
      cycleDue: true
    });
  });

  await checkAsync('PP-TD3: old snapshot (pending, 300) defaults to on_completion + due — renders as today', async () => {
    assert.deepEqual(await tdResolvePayment(TD_TOKENS.oldOwed), {
      status: 'pending',
      amountDue: 300,
      dueTiming: 'on_completion',
      cycleDue: true
    });
  });

  await checkAsync('PP-TD4: old snapshot (paid, 0) defaults to on_completion + not due', async () => {
    assert.deepEqual(await tdResolvePayment(TD_TOKENS.oldPaid), {
      status: 'paid',
      amountDue: 0,
      dueTiming: 'on_completion',
      cycleDue: false
    });
  });

  await checkAsync('PP-TD5: old snapshot (pending, 0) defaults to on_completion + not due', async () => {
    assert.deepEqual(await tdResolvePayment(TD_TOKENS.oldZero), {
      status: 'pending',
      amountDue: 0,
      dueTiming: 'on_completion',
      cycleDue: false
    });
  });

  await checkAsync('PP-TD6: old snapshot (exempted) is never due, even with an amount', async () => {
    assert.deepEqual(await tdResolvePayment(TD_TOKENS.oldExempted), {
      status: 'exempted',
      amountDue: 200,
      dueTiming: 'on_completion',
      cycleDue: false
    });
  });

  await checkAsync('PP-TD7: only dueTiming present — timing passes through, cycleDue falls back to derived', async () => {
    assert.deepEqual(await tdResolvePayment(TD_TOKENS.timingOnly), {
      status: 'pending',
      amountDue: 300,
      dueTiming: 'upfront',
      cycleDue: true
    });
  });

  await checkAsync('PP-TD8: only cycleDue present — cycleDue passes through, dueTiming defaults', async () => {
    assert.deepEqual(await tdResolvePayment(TD_TOKENS.cycleDueOnly), {
      status: 'pending',
      amountDue: 300,
      dueTiming: 'on_completion',
      cycleDue: true
    });
  });

  await checkAsync('PP-R12: DTO carries all six recording fields (mirror URLs no longer dropped)', async () => {
    const recs = await tdResolveRecordings('R2DmYtSrv399');
    assert.equal(recs.length, 1);
    assert.equal(recs[0].url, 'https://www.dailymotion.com/video/k8testid');
    assert.equal(recs[0].grainUrl, 'https://grain.com/rec/test');
    assert.equal(recs[0].youtubeUrl, 'https://www.youtube.com/watch?v=test1234567');
    assert.equal(recs[0].dailymotionUrl, 'https://www.dailymotion.com/video/k8testid');
    assert.equal(
      recs[0].dailymotionEmbedUrl,
      'https://geo.dailymotion.com/player/x9test.html?video=k8testid'
    );
    assert.equal(recs[0].telegramUrl, 'https://t.me/c/123456789/42');
    assert.equal(recs[0].grainRecordingId, undefined, 'Grain id is server-side only, never exposed');
  });

  await checkAsync('PP-R113: DTO resolves the live mirror — a recording completed after publish reaches parents with no manual update', async () => {
    const recs = await tdResolveRecordings('R2LvMrr999Ab');
    assert.equal(recs.length, 1);
    assert.equal(
      recs[0].youtubeUrl,
      'https://www.youtube.com/watch?v=test1234567',
      'live YouTube mirror overlays the snapshot'
    );
    assert.equal(recs[0].dailymotionUrl, 'https://www.dailymotion.com/video/k8testid');
    assert.equal(
      recs[0].dailymotionEmbedUrl,
      'https://geo.dailymotion.com/player/x9test.html?video=k8testid',
      'embed built from the live player id'
    );
    assert.equal(
      recs[0].url,
      'https://www.youtube.com/watch?v=test1234567',
      'primary follows live mirror_settings (youtube)'
    );
  });
} finally {
  resetAdminFirestoreForTesting();
  tdDb.clear();
  tdServer.close();
}

// --- Feedback greeting strip (Abdo 2026-12-04: "شيل السلام و التحية من
// راي المعلم في البورتال") -----------------------------------------------
// The generated Arabic feedback always opens with a greeting
// ("السلام عليكم…" + ": ") — the portal note must start at the sentence.
// The WhatsApp report message keeps its greeting (it reads
// generatedFeedback directly, never through the publisher).
check('PP-FB-GREET-1: male opener stripped, sentence kept', () => {
  assert.equal(
    stripFeedbackGreeting(
      'السلام عليكم ورحمة الله وبركاته، حابب أطمن حضرتك على أداء البطل في حصة النهارده: كان ممتازاً في النطق والمشاركة.'
    ),
    'كان ممتازاً في النطق والمشاركة.'
  );
});

check('PP-FB-GREET-2: female opener with parenthetical greeting stripped', () => {
  assert.equal(
    stripFeedbackGreeting(
      'السلام عليكم يا فندم (صباح الخير)، بخصوص حصة النهارده ومستوى الشاطرة: شاركت بشكل رائع.'
    ),
    'شاركت بشكل رائع.'
  );
});

check('PP-FB-GREET-3: text without a greeting is unchanged (de + ar)', () => {
  assert.equal(
    stripFeedbackGreeting('Er war heute sehr aktiv und hat gut mitgemacht.'),
    'Er war heute sehr aktiv und hat gut mitgemacht.'
  );
  assert.equal(
    stripFeedbackGreeting('كان ممتازاً في النطق والمشاركة.'),
    'كان ممتازاً في النطق والمشاركة.'
  );
});

check('PP-FB-GREET-4: opener-only or colon-less text keeps the original', () => {
  const openerOnly = 'السلام عليكم ورحمة الله وبركاته: ';
  assert.equal(stripFeedbackGreeting(openerOnly), openerOnly);
  const noColon = 'السلام عليكم ورحمة الله وبركاته';
  assert.equal(stripFeedbackGreeting(noColon), noColon);
});

check('PP-FB-GREET-5: snapshot feedback text has no greeting (closer kept)', () => {
  const lessons = [
    makeLesson({
      id: 'l-fb-greet',
      date: '2026-12-03',
      report: {
        studentPerformance: {
          [STUDENT_ID]: {
            generatedFeedback: {
              parent:
                'السلام عليكم ورحمة الله وبركاته، حابب أطمن حضرتك على أداء البطل في حصة النهارده: كان ممتازاً في النطق والمشاركة.\nبالتوفيق دائماً.'
            }
          }
        }
      } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    lessons,
    [cycleGroup],
    [],
    []
  );
  assert.equal(
    snap.feedback?.text,
    'كان ممتازاً في النطق والمشاركة.\nبالتوفيق دائماً.'
  );
});

// --- 5. Dailymotion mirror: per-recording server buttons (2026-12-05) -----
// resolveRecordingServerButtons drives renderRecRow: Server 1 (YouTube),
// Server 2 (Dailymotion, in-portal iframe), Grain — the Grain button
// disappears once ANY mirror is complete, and old snapshots (url only)
// keep the single Watch link exactly as before.
const DM_EMBED =
  'https://geo.dailymotion.com/player/x9test.html?video=k8testid';
const DM_URL = 'https://www.dailymotion.com/video/k8testid';
const YT_URL = 'https://www.youtube.com/watch?v=test1234567';
const GRAIN_URL = 'https://grain.com/rec/test';
// R1-23 (2026-12-06): the resolver hides Grain links older than the
// 30-day retention — these fixtures must stay "recent" or they rot.
// Yesterday, computed at run time, never a fixed old date.
const DM_RECENT_DATE = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
// "Today" pinned for the expiry tests below (2026-12-06 noon Cairo).
const DM_NOW = Date.parse('2026-12-06T12:00:00+02:00');

check('PP-DM-1: YouTube only → Server 1 only, Grain hidden', () => {
  const b = resolveRecordingServerButtons({
    date: DM_RECENT_DATE,
    title: 'Lektion',
    url: GRAIN_URL,
    grainUrl: GRAIN_URL,
    youtubeUrl: YT_URL
  } as any);
  assert.equal(b.showYoutube, true);
  assert.equal(b.youtubeUrl, YT_URL);
  assert.equal(b.showDailymotion, false);
  assert.equal(b.showGrain, false, 'Grain hides once any mirror is complete');
  assert.equal(b.showWatch, false);
});

check('PP-DM-2: Dailymotion only → Server 2 only, Grain hidden, embed kept', () => {
  const b = resolveRecordingServerButtons({
    date: DM_RECENT_DATE,
    title: 'Lektion',
    url: GRAIN_URL,
    grainUrl: GRAIN_URL,
    dailymotionUrl: DM_URL,
    dailymotionEmbedUrl: DM_EMBED
  } as any);
  assert.equal(b.showDailymotion, true);
  assert.equal(b.dailymotionUrl, DM_URL);
  assert.equal(
    b.dailymotionEmbedUrl,
    DM_EMBED,
    'iframe src must equal the baked embed URL (Player ID required)'
  );
  assert.equal(b.showYoutube, false);
  assert.equal(b.showGrain, false, 'Grain hides once any mirror is complete');
  assert.equal(b.showWatch, false);
});

check('PP-DM-3: both mirrors → Server 1 + Server 2, no Grain', () => {
  const b = resolveRecordingServerButtons({
    date: DM_RECENT_DATE,
    title: 'Lektion',
    url: GRAIN_URL,
    grainUrl: GRAIN_URL,
    youtubeUrl: YT_URL,
    dailymotionUrl: DM_URL,
    dailymotionEmbedUrl: DM_EMBED
  } as any);
  assert.equal(b.showYoutube, true);
  assert.equal(b.showDailymotion, true);
  assert.equal(b.showGrain, false);
  assert.equal(b.showWatch, false);
});

check('PP-DM-4: no mirror + Grain URL → Grain button to grainUrl', () => {
  const b = resolveRecordingServerButtons({
    date: DM_RECENT_DATE,
    title: 'Lektion',
    url: GRAIN_URL,
    grainUrl: GRAIN_URL
  } as any);
  assert.equal(b.showGrain, true);
  assert.equal(b.grainUrl, GRAIN_URL);
  assert.equal(b.showYoutube, false);
  assert.equal(b.showDailymotion, false);
  assert.equal(b.showWatch, false);
});

check('PP-DM-5: old entry (url only) → single Watch link, nothing else', () => {
  const b = resolveRecordingServerButtons({
    date: DM_RECENT_DATE,
    title: 'Lektion',
    url: GRAIN_URL
  });
  assert.equal(b.showWatch, true);
  assert.equal(b.showYoutube, false);
  assert.equal(b.showDailymotion, false);
  assert.equal(b.showGrain, false);
  assert.equal(b.grainUrl, GRAIN_URL, 'grainUrl falls back to url');
});

check('PP-DM-6: DM without embed URL → no embed, fallback link keeps DM URL', () => {
  const b = resolveRecordingServerButtons({
    date: DM_RECENT_DATE,
    title: 'Lektion',
    url: GRAIN_URL,
    grainUrl: GRAIN_URL,
    dailymotionUrl: DM_URL
  } as any);
  assert.equal(b.showDailymotion, true);
  assert.equal(b.dailymotionEmbedUrl, null, 'no Player ID → no iframe, external link instead');
  assert.equal(b.dailymotionUrl, DM_URL);
  assert.equal(b.showGrain, false);
});

check('PP-R123-1: Grain link older than 30 days is never offered (no mirror)', () => {
  const b = resolveRecordingServerButtons(
    {
      date: '2026-10-01',
      title: 'Lektion',
      url: GRAIN_URL,
      grainUrl: GRAIN_URL
    } as any,
    DM_NOW
  );
  assert.equal(b.showGrain, false, 'expired Grain link must not render as a working button');
  assert.equal(b.showWatch, false, 'expired Grain url must not render as a Watch link either');
  assert.equal(b.showYoutube, false);
  assert.equal(b.showDailymotion, false);
});

check('PP-R123-2: expired Grain link + complete YouTube mirror → Server 1 only', () => {
  const b = resolveRecordingServerButtons(
    {
      date: '2026-10-01',
      title: 'Lektion',
      url: GRAIN_URL,
      grainUrl: GRAIN_URL,
      youtubeUrl: YT_URL
    } as any,
    DM_NOW
  );
  assert.equal(b.showYoutube, true, 'a complete mirror stays watchable past Grain expiry');
  assert.equal(b.showGrain, false);
});

check('PP-R123-3: expired Grain link, teacher-pasted YouTube url stays watchable', () => {
  const b = resolveRecordingServerButtons(
    {
      date: '2026-10-01',
      title: 'Lektion',
      url: YT_URL,
      grainUrl: GRAIN_URL
    } as any,
    DM_NOW
  );
  assert.equal(b.showWatch, true, 'a live non-Grain url is still offered as Watch');
  assert.equal(b.showGrain, false);
});

check('PP-R123-4: 30-day boundary — 29 days alive, 31 days dead', () => {
  const alive = resolveRecordingServerButtons(
    { date: '2026-11-07', title: 'Lektion', url: GRAIN_URL, grainUrl: GRAIN_URL } as any,
    DM_NOW
  );
  assert.equal(alive.showGrain, true, '29 days old is still within retention');
  const dead = resolveRecordingServerButtons(
    { date: '2026-11-05', title: 'Lektion', url: GRAIN_URL, grainUrl: GRAIN_URL } as any,
    DM_NOW
  );
  assert.equal(dead.showGrain, false, '31 days old is past retention');
});

check('PP-DM-7: renderRecRow wires the servers (source pins)', () => {
  const page = readFileSync(
    fileURLToPath(new URL('../pages/ParentPortalPage.tsx', import.meta.url)),
    'utf8'
  );
  // i18n keys in all three languages.
  assert.ok(page.includes("server1: 'سيرفر 1 (يوتيوب)'"), 'ar Server 1');
  assert.ok(page.includes("server2: 'سيرفر 2 (ديليموشن)'"), 'ar Server 2');
  assert.ok(page.includes("serverGrain: 'سيرفر Grain'"), 'ar Grain');
  assert.ok(page.includes("server1: 'Server 1 (YouTube)'"), 'de/en Server 1');
  assert.ok(page.includes("server2: 'Server 2 (Dailymotion)'"), 'de/en Server 2');
  assert.ok(page.includes("serverGrain: 'Grain-Server'"), 'de Grain');
  assert.ok(page.includes("serverGrain: 'Grain server'"), 'en Grain');
  // Row uses the resolver (single source of truth for the buttons).
  assert.ok(page.includes('resolveRecordingServerButtons(rec)'), 'renderRecRow uses the resolver');
  // YouTube is an external link; Grain links grainUrl (|| url via resolver).
  assert.ok(page.includes('href={servers.youtubeUrl}'), 'Server 1 links the YouTube URL');
  assert.ok(page.includes('href={servers.grainUrl}'), 'Grain button links grainUrl');
  // Dailymotion plays INSIDE the portal: iframe src is the baked embed
  // URL, never dailymotion.com; responsive 16:9, fullscreen allowed.
  assert.ok(page.includes('src={servers.dailymotionEmbedUrl}'), 'DM iframe src is the baked embed URL');
  assert.ok(page.includes('allowFullScreen'), 'DM iframe allows fullscreen');
  assert.ok(page.includes('allow="autoplay; fullscreen; picture-in-picture"'), 'DM iframe allow list');
  assert.ok(page.includes('.pp-rec-player { position:relative; aspect-ratio:16 / 9;'), 'DM player is responsive 16:9');
  // No embed URL → external link to the DM URL (never a constructed embed).
  assert.ok(page.includes('href={servers.dailymotionUrl ?? rec.url}'), 'DM fallback links dailymotionUrl');
  assert.ok(!page.includes('geo.dailymotion.com/player'), 'page never constructs an embed URL (it comes baked from the snapshot)');
  // DM player toggles per card; the home preview reuses the same row, so
  // the buttons behave identically there.
  assert.ok(page.includes('expandedDmIdx'), 'DM iframe toggle state exists');
  assert.ok(
    page.includes('dto.recordings.slice(0, 2).map((rec, idx) => renderRecRow(rec, idx))'),
    'home recordings preview reuses renderRecRow'
  );
  // The old single Watch link survives only for the no-mirror old-entry path.
  assert.ok(page.includes('servers.showWatch'), 'Watch link gated on the old-entry path');
});

check('PP-DM-8: library shows YouTube + Dailymotion chips per segment (source pins)', () => {
  const lib = readFileSync(
    fileURLToPath(new URL('../components/GrainRecordingsLibraryView.tsx', import.meta.url)),
    'utf8'
  );
  assert.ok(!lib.includes('YoutubeStatusChips'), 'old one-provider name is gone');
  assert.ok(lib.includes('function MirrorStatusChips'), 'renamed to MirrorStatusChips');
  assert.ok(lib.includes('getRecordingDailymotionStatus'), 'DM status helper is used');
  assert.ok(lib.includes('getRecordingYoutubeStatus'), 'YouTube status helper still used');
  assert.ok(lib.includes("tr('بانتظار ديليموشن', 'Dailymotion pending', 'Dailymotion ausstehend')"), 'DM pending label trilingual');
  assert.ok(lib.includes('href={dmStatus.dailymotionUrl}'), 'uploaded DM chip links the DM URL');
  assert.ok(lib.includes('<Video className="w-3.5 h-3.5 shrink-0" />'), 'DM chip uses a generic Video icon (no brand icon invented)');
  assert.ok(!lib.includes('DailymotionIcon'), 'no invented Dailymotion brand icon');
  const callSites = lib.match(/<MirrorStatusChips /g) || [];
  assert.equal(callSites.length, 2, 'both YoutubeStatusChips call sites renamed');
});

// ---------------------------------------------------------------------------
// Fix batch 2026-12-06 (worker w4): portal / mirror regressions.
// ---------------------------------------------------------------------------

check('PP-R113-PUB: snapshot recording entries carry their Grain id (DTO live overlay key)', () => {
  const lessons = [
    makeLesson({
      id: 'l-rec-1',
      date: '2026-12-05',
      report: {
        recordingLink: 'https://grain.com/rec/test',
        studentHomeworkDone: {},
        studentAttendance: {}
      } as any,
      grainMeta: {
        recordingId: 'grain-r113',
        recordingUrl: 'https://grain.com/rec/test',
        // P8: the publisher gate drops an unverified Grain link.
        shareAccessClassification: 'public_access_verified'
      } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, cycleGroup, lessons, [cycleGroup], [], []);
  assert.equal(snap.recordings?.length, 1);
  assert.equal(snap.recordings?.[0].grainRecordingId, 'grain-r113');
  assert.equal(snap.recordings?.[0].grainUrl, 'https://grain.com/rec/test');
});

check('PP-R128-PUB: snapshot carries 6 recordings, not 5 (cap raised to 20)', () => {
  const lessons = [1, 2, 3, 4, 5, 6].map((day) =>
    makeLesson({
      id: `l-rec-${day}`,
      date: `2026-11-${String(day).padStart(2, '0')}`,
      report: {
        recordingLink: `https://grain.com/rec/test${day}`,
        studentHomeworkDone: {},
        studentAttendance: {}
      } as any,
      // P8: the publisher gate drops an unverified Grain link — the cap
      // test needs verified-public links to reach the recordings list.
      grainMeta: {
        recordingId: `grain-r128-${day}`,
        recordingUrl: `https://grain.com/rec/test${day}`,
        shareAccessClassification: 'public_access_verified'
      } as any
    })
  );
  const snap = buildParentPortalSnapshotForStudent(student, cycleGroup, lessons, [cycleGroup], [], []);
  assert.equal(snap.recordings?.length, 6, 'the 6th (oldest) recording must survive the snapshot cap');
});

check('PP-W4-PINS: page + hook + server carry the fix-batch pins (source pins)', () => {
  const page = readFileSync(
    fileURLToPath(new URL('../pages/ParentPortalPage.tsx', import.meta.url)),
    'utf8'
  );
  const hook = readFileSync(
    fileURLToPath(new URL('../hooks/useParentPortalSnapshotPublisher.ts', import.meta.url)),
    'utf8'
  );
  const server = readFileSync(
    fileURLToPath(new URL('../api/expressApp.ts', import.meta.url)),
    'utf8'
  );
  // R1-15: a response that arrives after a newer link took over is discarded.
  assert.ok(page.includes('superseded by a newer link'), 'stale resolve responses are discarded');
  assert.ok(
    page.includes('setFamilyStudents(null)') && page.includes('tok !== lastTokenRef.current'),
    'a token change drops the previous family before the fetch'
  );
  // R1-16: homework scores are labelled homework, never "Quiz".
  assert.ok(!page.includes('t.quiz'), 'no Quiz label left on the page');
  assert.ok(
    page.includes('R1-16') && page.includes('<div className="pp-gradesub">{t.homeworkGrade}</div>'),
    'scored-homework subheading uses the homework label'
  );
  // R1-17: no lessons yet → no 100% / 0/0.
  assert.ok(page.includes("noAttendance: 'لا توجد حصص بعد'"), 'ar no-lessons-yet string exists');
  assert.ok(page.includes('attPct === null'), 'attendance rate is null (not 100) with no lessons');
  assert.ok(page.includes('attTotal === 0'), 'zero-lesson branch renders instead of counts');
  // R1-18: DTO homework is newest-first (live rows no longer trail snapshot rows).
  assert.ok(
    // CROSS165-X4: parsed-date compare (DD.MM.YYYY no longer beats ISO).
    server.includes('portalLessonYmd(b.date).localeCompare(portalLessonYmd(a.date))'),
    'DTO homework sorts newest-first'
  );
  // R1-27: the course URL carries the guest key only — never the child's name.
  assert.ok(!page.includes("q.set('name'"), 'course URL never carries the child name');
  assert.ok(page.includes("q.set('guest', key)"), 'course URL still carries the guest key');
  // R1-28: recordings tab shows 5 + a show-all toggle (DTO/snapshot carry 20).
  assert.ok(page.includes('showAllRec'), 'recordings show-all state exists');
  assert.ok(page.includes('dto.recordings.slice(0, 5)'), 'recordings tab shows the newest 5 first');
  assert.ok(server.includes('.slice(0, 20)'), 'DTO recordings cap is 20');
  // M29: the auto-publish pass loads the mirror settings like the one-shot path.
  assert.ok(hook.includes('loadMirrorProvider()'), 'auto-pass loads mirror settings');
  assert.ok(
    hook.includes('mirrorPrimaryProvider,') && hook.includes('dailymotionPlayerId'),
    'auto-pass passes provider + player id to the snapshot builder'
  );
  // R1-13: the DTO resolves live mirrors (no manual update needed).
  assert.ok(
    server.includes("loadRecordingMirrorStates(liveMirrorIds"),
    'DTO resolves live mirrors at request time'
  );
  assert.ok(server.includes("collection('mirror_settings')"), 'DTO reads live mirror settings');
});

check('PP-W4-PINS-2: rules + CSP pins (source pins)', () => {
  const rules = readFileSync(
    fileURLToPath(new URL('../../firestore.rules', import.meta.url)),
    'utf8'
  );
  const vercel = readFileSync(
    fileURLToPath(new URL('../../vercel.json', import.meta.url)),
    'utf8'
  );
  // H17: the Dailymotion geo player origin is frameable.
  assert.ok(vercel.includes('https://geo.dailymotion.com'), 'CSP frame-src allows the DM player origin');
  // L23: mirror_settings writes are pinned to the client-writable fields.
  const mirrorBlock = rules.slice(rules.indexOf('match /mirror_settings/{docId}'));
  assert.ok(
    mirrorBlock.includes("incoming().keys().hasOnly(['provider', 'ownerUid', 'updatedAt'])"),
    'mirror_settings create pins the writable fields (player id is runner-owned)'
  );
  // F4 (fourth pass): the update rule must ALSO allow the runner-owned
  // player id to be present in the post-write doc (the runner merges it in
  // on every run), but the diff guard means a client can never add, change
  // or delete it — the old "string must not appear" pin denied every
  // Settings provider switch once the runner had written the player id.
  assert.ok(
    mirrorBlock.includes("incoming().keys().hasOnly(['provider', 'ownerUid', 'updatedAt', 'dailymotionPlayerId', 'telegramEnabled'])"),
    'mirror_settings update allows the runner-owned player id to be present'
  );
  assert.ok(
    mirrorBlock.includes("request.resource.data.diff(resource.data).affectedKeys().hasOnly(['provider', 'ownerUid', 'updatedAt'])"),
    'no rule path lets a client write the player id (diff guard)'
  );
  // L24: /test is signed-in-only now.
  const testBlock = rules.slice(rules.indexOf('match /test/{docId}'), rules.indexOf('match /test/{docId}') + 200);
  assert.ok(testBlock.includes('isSignedIn()'), '/test reads require sign-in');
});

// ---------------------------------------------------------------------------
// PP-26 (review #26, 2026-12-06): archiving a student revokes the portal
// link — an archived student is treated as NOT currently existing.
// ---------------------------------------------------------------------------

const pp26SoloDoc = (): ParentPortalTokenDoc => ({
  token: 'AaSsDdFfGgHh',
  studentId: 'stu_1',
  ownerUid: 'teacher_1',
  createdAt: '2026-11-28T10:00:00.000Z',
  revoked: false,
  lastSnapshotAt: null
});

const pp26FamilyDoc = (): ParentPortalTokenDoc => ({
  token: 'AaSsDdFfGgHh',
  studentId: 'stu_1',
  studentIds: ['stu_1', 'stu_3', 'stu_5'],
  ownerUid: 'teacher_1',
  createdAt: '2026-11-28T10:00:00.000Z',
  revoked: false,
  lastSnapshotAt: null
});

check('PP-26.1: planner revokes a solo token', () => {
  assert.deepEqual(planArchivedStudentTokenCleanup(pp26SoloDoc(), 'stu_1'), {
    action: 'revoke',
    remainingIds: []
  });
});

check('PP-26.2: planner removes one child from a family token, keeping siblings in order', () => {
  assert.deepEqual(planArchivedStudentTokenCleanup(pp26FamilyDoc(), 'stu_3'), {
    action: 'remove-from-family',
    remainingIds: ['stu_1', 'stu_5']
  });
  // Removing the primary re-points to the first remaining sibling.
  assert.deepEqual(planArchivedStudentTokenCleanup(pp26FamilyDoc(), 'stu_1'), {
    action: 'remove-from-family',
    remainingIds: ['stu_3', 'stu_5']
  });
});

check('PP-26.3: planner does nothing for a student the doc does not cover', () => {
  assert.deepEqual(planArchivedStudentTokenCleanup(pp26FamilyDoc(), 'stu_9'), {
    action: 'none',
    remainingIds: ['stu_1', 'stu_3', 'stu_5']
  });
  assert.deepEqual(planArchivedStudentTokenCleanup(pp26FamilyDoc(), ''), {
    action: 'none',
    remainingIds: ['stu_1', 'stu_3', 'stu_5']
  });
});

await checkAsync('PP-26.4: archive revoke without a signed-in teacher fails safe and keeps the token', async () => {
  const restore = installPortalLocalStorage();
  try {
    setLocalParentPortalToken('stu_arch', 'AaSsDdFfGgHh');
    // No auth in this test env (auth.currentUser is null) and no ownerUid
    // passed: the function must return false BEFORE any server call, and
    // the local token stays — the link is still live.
    const ok = await revokePortalAccessForArchivedStudent('stu_arch');
    assert.equal(ok, false, 'no uid → false, no server write attempted');
    assert.equal(
      getLocalParentPortalToken('stu_arch'),
      'AaSsDdFfGgHh',
      'local token is kept — the link is still live'
    );
  } finally {
    restore();
  }
});

check('PP-26.5: every archive path revokes the portal link (source pin)', () => {
  const appSrc = readFileSync(
    fileURLToPath(new URL('../context/AppContext.tsx', import.meta.url)),
    'utf8'
  );
  // Team30 (2026-12-21): bulk paths (archiveGroup, cascade delete,
  // deleteStudentsBulk, deleteStudentsByGroup) now call the one-list
  // bulk helper revokePortalAccessForArchivedStudents; single-student
  // paths keep the singular revoke. Import line also matches the bulk
  // name, so bulk call sites = total bulk matches - 1 import.
  // Integrator: +1 trash-restore single revoke (Team30 #4) = 6.
  assert.equal(
    appSrc.split('void revokePortalAccessForArchivedStudent(').length - 1,
    6,
    'single-student archive paths call revokePortalAccessForArchivedStudent'
  );
  assert.ok(
    appSrc.split('revokePortalAccessForArchivedStudents(').length - 1 >= 5,
    'bulk archive paths call the one-list bulk revoke helper'
  );
  assert.ok(
    appSrc.includes("if (updates.status === 'archived') {\n      void revokePortalAccessForArchivedStudent(id);"),
    'updateStudent revokes only when the update archives the student'
  );
  const hookSrc = readFileSync(
    fileURLToPath(new URL('../hooks/useParentPortalSnapshotPublisher.ts', import.meta.url)),
    'utf8'
  );
  // Review20 army18: sweep is no longer gated on the local token map;
  // both branches await the revoke and remember confirmed-clean ids.
  assert.ok(
    (hookSrc.match(/await revokePortalAccessForArchivedStudent\(student\.id, uid\)/g) || []).length >= 2,
    'publisher sweep retries the revoke for archived students (local-token and server-doc branches)'
  );
  assert.ok(
    !hookSrc.includes('Archived students: kept (snapshot retained), never deleted here.'),
    'hook header no longer claims archived snapshots are kept'
  );
  const pageSrc = readFileSync(
    fileURLToPath(new URL('../pages/ParentPortalManagementPage.tsx', import.meta.url)),
    'utf8'
  );
  assert.ok(!pageSrc.includes('الرابط محتفظ به'), 'archived section never says the link is kept');
  assert.ok(pageSrc.includes('الرابط ملغى'), 'archived section shows the link as revoked');
  const modalSrc = readFileSync(
    fileURLToPath(new URL('../components/WhatsAppDispatchQueueModal.tsx', import.meta.url)),
    'utf8'
  );
  // Integrator: normalized status + legacy archived flag (stronger).
  assert.ok(
    modalSrc.includes("isDispatchQueueStudentLive(s) && trimId26(s.id) === trimId26(ls.studentId)"), // checkpoint: helper form
    'dispatch queue skips archived 1:1 students, like the group branch does'
  );
  const queueSrc = readFileSync(
    fileURLToPath(new URL('../utils/whatsappQueueUtils.ts', import.meta.url)),
    'utf8'
  );
  // Integrator: effective-archived helper (legacy flag too).
  assert.ok(
    // Integrator: deleted check via helper too.
    queueSrc.includes('s.id === ls.studentId && !isDeletedStudent20(s) && !isArchivedStudent20(s)'),
    'morning count skips archived 1:1 students, like the group branch does'
  );
  const dailySrc = readFileSync(
    fileURLToPath(new URL('../utils/dailyLessonUtils.ts', import.meta.url)),
    'utf8'
  );
  assert.ok(
    // CROSS165-X1: shared isPhantomLesson predicate (archived/deleted
    // student check lives in scheduleUtils, pinned by review20Cross165X1).
    dailySrc.includes('options?.students && isPhantomLesson(l, options.students)'),
    'getLessonsForDate drops unstarted 1:1 lessons of archived students when students are passed'
  );
});

console.log(`\n🎉 ALL PARENT PORTAL SUB-PAGE TESTS PASSED (${passed} checks)!`);
