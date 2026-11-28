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
  extractParentPortalTokenFromLocation
} from '../shared/parentPortalToken';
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

console.log(`\n🎉 ALL PARENT PORTAL SUB-PAGE TESTS PASSED (${passed} checks)!`);
