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
 *
 * Run: tsx src/tests/parentPortalSubPages.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  buildParentPortalSnapshotForStudent,
  filterPortalHomeworkRows
} from '../services/parentPortalSnapshotPublisher';
import {
  extractParentPortalSubPage,
  extractParentPortalTokenFromLocation,
  findSiblingGroups,
  isPortalSnapshotStale
} from '../shared/parentPortalToken';
import { isGroupMissingPricing } from '../utils/paymentUtils';
import { findStudentsMissingGrades } from '../utils/lessonUtils';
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

// --- 4. Home attendance card vs attendance page ---------------------------
check('PP-S7: home shows the attendance summary card only; details live on the attendance page', () => {
  const pageSrc = readFileSync(
    fileURLToPath(new URL('../pages/ParentPortalPage.tsx', import.meta.url)),
    'utf8'
  );
  // The summary fragment (ring + percent + counts) exists…
  const summaryAt = pageSrc.indexOf('const attendanceSummary = (');
  assert.ok(summaryAt > 0, 'attendanceSummary fragment exists');
  // …and the full section (summary + last-5 lesson list) is the ONLY place
  // att.last renders.
  const sectionAt = pageSrc.indexOf('const attendanceSection = (');
  assert.ok(sectionAt > summaryAt, 'attendanceSection defined after attendanceSummary');
  const sectionSrc = pageSrc.slice(
    sectionAt,
    pageSrc.indexOf('const recordingsSection')
  );
  assert.ok(
    sectionSrc.includes('att.last.map'),
    'attendance page renders the last-5 lesson list'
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

check('PP-U4: filled accent buttons pass dark-mode contrast via --pp-on-accent', () => {
  assert.ok(PAGE_SRC.includes('--pp-on-accent:#fff'), 'light theme: white text on accent');
  assert.ok(PAGE_SRC.includes('--pp-on-accent:#052e1d'), 'dark theme: dark text on light accent');
  assert.ok(
    PAGE_SRC.includes('.pp-btn {') && PAGE_SRC.includes('color:var(--pp-on-accent)'),
    'primary buttons use --pp-on-accent'
  );
  assert.ok(
    PAGE_SRC.includes('.pp-lswitch button.on { background:var(--pp-accent); color:var(--pp-on-accent);'),
    'active language switch uses --pp-on-accent'
  );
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
  const barAt = PAGE_SRC.indexOf('.pp-bar {');
  assert.ok(barAt > 0, 'bottom bar rule exists');
  const barRule = PAGE_SRC.slice(barAt, PAGE_SRC.indexOf('}', barAt) + 1);
  assert.ok(barRule.includes('position:fixed'), 'bar is fixed, not sticky');
  assert.ok(!barRule.includes('position:sticky'), 'no sticky positioning left');
  assert.ok(barRule.includes('bottom:0'), 'bar pinned to the viewport bottom');
  assert.ok(barRule.includes('max-width:640px'), 'bar stays inside the content column');
  assert.ok(barRule.includes('env(safe-area-inset-bottom'), 'bar respects the safe area');
  // Content clearance so the fixed bar never covers the footer / last card.
  assert.ok(
    PAGE_SRC.includes('padding:24px 16px calc(80px + env(safe-area-inset-bottom, 0px))'),
    'page content clears the fixed bar'
  );
  // Active tab is unmistakable: accent text, heavier weight, stronger fill,
  // 2px accent rule on top — not a faint tint.
  const onRule = PAGE_SRC.slice(
    PAGE_SRC.indexOf('.pp-bar button.on {'),
    PAGE_SRC.indexOf('}', PAGE_SRC.indexOf('.pp-bar button.on {')) + 1
  );
  assert.ok(onRule.includes('color:var(--pp-accent)'), 'active tab uses the accent');
  assert.ok(onRule.includes('font-weight:600'), 'active tab is heavier');
  assert.ok(onRule.includes('box-shadow:inset 0 2px 0 var(--pp-accent)'), 'active tab has a top accent rule');
  assert.ok(onRule.includes('background:var(--pp-accent-soft)'), 'active tab has a soft fill');
  // Entrance is opacity-only: a transform on the wrapping ancestor would
  // re-parent the fixed bar mid-animation and make it jump on load.
  assert.ok(!PAGE_SRC.includes('transform:translateY(6px)'), 'no rise transform on the entrance');
  // All five tabs still exist, in order, with the same routing.
  for (const tab of ['home', 'recordings', 'homework', 'grades', 'attendance']) {
    assert.ok(PAGE_SRC.includes(`goToTab('${tab}')`), `tab ${tab} still routes`);
    assert.ok(PAGE_SRC.includes(`aria-current={activeTab === '${tab}' ? 'page' : undefined}`), `tab ${tab} marks aria-current`);
  }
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
  assert.equal(snap.payment.status, 'pending', 'the new cycle is unpaid');
  assert.equal(snap.payment.amountDue, 200, 'one lesson slice from current pricing — never the 160 split share');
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

check('PP-F5: home shows exactly one next lesson', () => {
  assert.ok(
    PAGE_SRC.includes('dto.nextLessons.slice(0, 1)'),
    'home renders only the first upcoming lesson'
  );
  assert.ok(
    !PAGE_SRC.includes('dto.nextLessons.slice(0, 3)'),
    'no three-lesson slice left on the home page'
  );
});

check('PP-F6: home order is level first and payment last', () => {
  const homeAt = PAGE_SRC.indexOf("activeTab === 'home'");
  assert.ok(homeAt > 0, 'home branch exists');
  const home = PAGE_SRC.slice(homeAt, homeAt + 1200);
  const order = [
    '{childCard}',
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
  assert.equal(isPortalSnapshotStale(null, now), false, 'missing timestamp never shows a banner');
  assert.equal(isPortalSnapshotStale('not-a-date', now), false, 'unparseable timestamp never shows a banner');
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

check('PP-P8: portal page has retry/refresh + stale banner + homework dates; alerts + sibling card + nudge exist', () => {
  // Retry on the error and no_snapshot states, refresh on the ready page.
  assert.ok(PAGE_SRC.includes('حاول مرة أخرى'), 'retry button text exists (ar)');
  assert.ok(PAGE_SRC.includes('Erneut versuchen'), 'retry button text exists (de)');
  assert.ok(PAGE_SRC.includes('Try again'), 'retry button text exists (en)');
  assert.ok(
    PAGE_SRC.includes('onClick={() => void resolve()}'),
    'retry re-runs the resolve'
  );
  assert.ok(PAGE_SRC.includes('isPortalSnapshotStale'), 'page imports the stale check');
  assert.ok(PAGE_SRC.includes('pp-stale'), 'stale banner renders');
  assert.ok(PAGE_SRC.includes('البيانات دي من يوم'), 'stale banner text exists (ar)');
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
  assert.ok(modalSrc.includes('findStudentsMissingGrades'), 'modal uses the nudge predicate');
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

console.log(`\n🎉 ALL PARENT PORTAL SUB-PAGE TESTS PASSED (${passed} checks)!`);
