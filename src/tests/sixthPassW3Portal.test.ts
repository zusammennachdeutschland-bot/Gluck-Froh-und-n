/**
 * Sixth-pass W3 (2026-12-07): portal additions A1–A10.
 *
 * Pure-function tests for buildParentPortalSnapshotForStudent (+ the
 * clamp + certificate/avatar helpers) and source pins for the parts that
 * only exist in the server DTO / the portal page (DTO copy, page render,
 * firestore.rules allowlist). Nothing here touches Firestore, the
 * network, or Abdo's device.
 *
 * Run: ./node_modules/.bin/tsx src/tests/sixthPassW3Portal.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildParentPortalSnapshotForStudent,
  buildPortalCertificateEntries,
  clampSnapshotToRules,
  isPublishableAvatarUrl
} from '../services/parentPortalSnapshotPublisher';
import { groupPaymentHistoryRows } from '../shared/parentPortalService';
import { portalStudentDisplayName } from '../shared/parentPortalTypes';
import type { CertificateRecord, Group, Lesson, PaymentRecord, Student } from '../types';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const STUDENT_ID = 'stu_w3';
const OTHER_ID = 'stu_w3_other';

const makeStudent = (overrides?: Partial<Student>): Student =>
  ({
    id: STUDENT_ID,
    name: 'Judy Test',
    groupId: 'grp_w3',
    grade: 'Grade 5',
    avatarUrl: 'https://example.com/judy.jpg',
    status: 'active',
    ...overrides
  }) as Student;

const makeGroup = (overrides?: Partial<Group>): Group =>
  ({
    id: 'grp_w3',
    name: 'Kinda und Judy',
    grade: 'Grade 5',
    type: 'online',
    sessionCount: 4,
    monthlyPackagePrice: 1600,
    startingSessionNumber: 1,
    paymentCycle: 'monthly',
    paymentModel: 'package',
    ...overrides
  }) as Group;

const makeLesson = (overrides: Partial<Lesson> & { id: string; date: string }): Lesson =>
  ({
    groupId: 'grp_w3',
    groupName: 'Kinda und Judy',
    title: 'Kinda und Judy Lektion',
    time: '09:00',
    durationMinutes: 60,
    type: 'online',
    status: 'completed',
    ...overrides
  }) as Lesson;

const makeCert = (overrides: Partial<CertificateRecord> & { id: string }): CertificateRecord =>
  ({
    studentId: STUDENT_ID,
    studentName: 'Judy Test',
    recipientName: 'Judy Test',
    certificateType: 'achievement',
    language: 'ar',
    template: 'classic',
    title: 'Certificate',
    subtitle: '',
    description: '',
    issueDate: '2026-12-01',
    createdAt: 1000,
    ...overrides
  }) as CertificateRecord;

// --- A1: snapshot carries 3 upcoming lessons (MCP); portal renders ONE (Abdo 2026-12-10) ---
check('A1: snapshot publishes up to 3 next lessons', () => {
  const future = [1, 2, 3].map((n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return makeLesson({
      id: `l-next-${n}`,
      date: d.toISOString().slice(0, 10),
      time: '15:00',
      status: 'scheduled',
      title: `Lesson ${n}`
    });
  });
  const snap = buildParentPortalSnapshotForStudent(makeStudent(), makeGroup(), future, [makeGroup()], []);
  assert.equal((snap.nextLessons || []).length, 3);
});
check('A1: portal renders exactly one next lesson (Abdo 2026-12-10)', () => {
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(page.includes('dto.nextLessons.slice(0, 1)'), 'page slices nextLessons to 1');
  const express = read('src/api/expressApp.ts');
  // FIX165-G/CROSS165-X4: DTO now goes through pickUpcomingPortalNextLessons
  // (drops stale past rows, earliest upcoming wins, still exactly <=1).
  assert.ok(
    express.includes('dto.nextLessons = pickUpcomingPortalNextLessons(') &&
      express.includes('return candidates.slice(0, 1);'),
    'portal DTO trims nextLessons to 1'
  );
});

check('NAME: portal name follows language en/de Latin, ar Arabic (Abdo 2026-12-10)', () => {
  const snap = buildParentPortalSnapshotForStudent(
    makeStudent({ name: 'طارق محمد', nameAr: 'طارق محمد', certificateName: 'Tarek Mohamed' }),
    makeGroup(), [], [makeGroup()], []
  );
  assert.equal(snap.student.nameAr, 'طارق محمد');
  assert.equal(snap.student.nameEn, 'Tarek Mohamed');
  assert.equal(portalStudentDisplayName(snap.student, 'en'), 'Tarek Mohamed');
  assert.equal(portalStudentDisplayName(snap.student, 'de'), 'Tarek Mohamed');
  assert.equal(portalStudentDisplayName(snap.student, 'ar'), 'طارق محمد');
  // Old snapshot fallback: only base name exists.
  assert.equal(portalStudentDisplayName({ name: 'طارق محمد' }, 'en'), 'طارق محمد');
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(page.includes('portalStudentDisplayName(dto.student, uiLang)'), 'child card uses display name');
  assert.ok(page.includes('portalStudentDisplayName(s, uiLang)'), 'picker uses display name');
  const rules = read('firestore.rules');
  assert.ok(rules.includes("!('nameEn' in data.student)"), 'rules allow optional nameEn');
});

// --- A2: earned certificates list (no download link) ----------------------
check('A2: certificates published newest-first, other students + deleted excluded', () => {
  const certs = [
    makeCert({ id: 'c1', title: 'First', issueDate: '2026-11-01', score: '98/100' }),
    makeCert({ id: 'c2', title: 'Second', certificateType: 'german_excellence', issueDate: '2026-12-05', level: 'A2' }),
    makeCert({ id: 'c3', title: 'Other student', studentId: OTHER_ID, issueDate: '2026-12-06' }),
    makeCert({ id: 'c4', title: 'Deleted', deleted: true, issueDate: '2026-12-06' })
  ];
  const snap = buildParentPortalSnapshotForStudent(
    makeStudent(), makeGroup(), [], [makeGroup()], [], undefined, undefined, undefined, undefined, certs
  );
  assert.equal((snap.certificates || []).length, 2);
  assert.equal(snap.certificates![0].title, 'Second');
  assert.equal(snap.certificates![0].type, 'german_excellence');
  assert.equal(snap.certificates![0].score, 'A2');
  assert.equal(snap.certificates![1].score, '98/100');
  // List only — no download link is ever invented.
  for (const c of snap.certificates!) {
    assert.ok(!('url' in c) && !('pdfUrl' in c) && !('downloadUrl' in c), 'certificate entry must carry no URL');
  }
});
check('A2: certificate entries cap at 5, score falls back to gradeOrScore', () => {
  const certs = Array.from({ length: 7 }, (_, i) =>
    makeCert({ id: `c${i}`, title: `Cert ${i}`, issueDate: `2026-12-0${(i % 9) + 1}`, gradeOrScore: 'Sehr Gut' })
  );
  assert.equal(buildPortalCertificateEntries(certs, STUDENT_ID).length, 5);
  assert.equal(buildPortalCertificateEntries(certs, STUDENT_ID)[0].score, 'Sehr Gut');
  assert.deepEqual(buildPortalCertificateEntries(undefined, STUDENT_ID), []);
});
check('A2: DTO copies certificates + rules allowlist the new key', () => {
  const server = read('src/api/expressApp.ts');
  assert.ok(server.includes('dto.certificates ='), 'DTO must copy certificates');
  const rules = read('firestore.rules');
  assert.ok(rules.includes("'certificates'"), 'rules hasOnly must list certificates');
  assert.ok(/data\.certificates\.size\(\) <= 5/.test(rules), 'rules must cap certificates at 5');
});

// --- A3: cycle fee total + paid-so-far -------------------------------------
check('A3: partial cycle — fee 1600, paid 1200, due 400', () => {
  const group = makeGroup();
  const lessons = [1, 2, 3, 4].map((n) =>
    makeLesson({ id: `l-a3-${n}`, date: `2026-12-0${n}`, report: { studentAttendance: { [STUDENT_ID]: 'present' } } as any })
  );
  const payments: PaymentRecord[] = [
    {
      id: 'pay-a3',
      studentId: STUDENT_ID,
      studentName: 'Judy Test',
      groupId: 'grp_w3',
      groupName: 'Kinda und Judy',
      amountDue: 1600,
      amountPaid: 1200,
      dueDate: '2026-12-01',
      paidDate: '2026-12-02',
      status: 'partial',
      lessonIds: lessons.map((l) => l.id),
      createdAt: '2026-12-02'
    } as PaymentRecord
  ];
  const snap = buildParentPortalSnapshotForStudent(makeStudent(), group, lessons, [group], [], payments);
  assert.equal(snap.payment.cycleTotal, 1600);
  assert.equal(snap.payment.cyclePaid, 1200);
  assert.equal(snap.payment.amountDue, 400);
  assert.equal(snap.payment.status, 'partial');
});
check('A3: unpaid cycle — fee published, paid 0; per-lesson + fee-not-set carry nothing', () => {
  const group = makeGroup();
  const lessons = [
    makeLesson({ id: 'l-a3b', date: '2026-12-01', report: { studentAttendance: { [STUDENT_ID]: 'present' } } as any })
  ];
  const snap = buildParentPortalSnapshotForStudent(makeStudent(), group, lessons, [group], [], []);
  assert.equal(snap.payment.cycleTotal, 1600);
  assert.equal(snap.payment.cyclePaid, 0);
  // Per-lesson student: no cycle price, no fields.
  const perLesson = buildParentPortalSnapshotForStudent(
    makeStudent({ paymentPlan: 'per_lesson', bundleSize: 1, pricePerLesson: 200 }),
    group, lessons, [group], [], []
  );
  assert.ok(perLesson.payment.cycleTotal === undefined, 'per-lesson student must not carry cycleTotal');
  // Fee not set: group with no price at all.
  const noPrice = buildParentPortalSnapshotForStudent(
    makeStudent(), makeGroup({ monthlyPackagePrice: 0, pricePerSession: 0 }),
    lessons, [makeGroup({ monthlyPackagePrice: 0, pricePerSession: 0 })], [], []
  );
  assert.ok(noPrice.payment.cycleTotal === undefined, 'fee-not-set student must not carry cycleTotal');
});
check('A3: DTO passes cycleTotal/cyclePaid through; page renders the line', () => {
  const server = read('src/api/expressApp.ts');
  assert.ok(server.includes('cycleTotal: Number'), 'DTO must pass cycleTotal through');
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(page.includes('dto.payment.cycleTotal'), 'page must read cycleTotal');
  assert.ok(page.includes('t.cycleFee'), 'page must render the cycle-fee line');
});

// --- A4: teacher-note history (last 3, greeting stripped) -----------------
check('A4: feedbackHistory keeps last 3 notes with dates; absent lesson excluded', () => {
  const mk = (id: string, date: string, text: string, att: string) =>
    makeLesson({
      id,
      date,
      report: {
        studentAttendance: { [STUDENT_ID]: att },
        studentPerformance: {
          [STUDENT_ID]: { generatedFeedback: { parent: text } }
        }
      } as any
    });
  const lessons = [
    mk('l-f1', '2026-12-01', 'راجعي الأفعال', 'present'),
    mk('l-f2', '2026-12-03', 'السلام عليكم ورحمة الله: ذاكري المقالات', 'present'),
    mk('l-f3', '2026-12-05', 'أحسنت في الإملاء', 'present'),
    // Absent lesson's praise must never reach parents.
    mk('l-f4', '2026-12-06', 'كنت ممتازة اليوم', 'absent'),
    mk('l-f5', '2026-11-28', 'ملاحظة قديمة', 'present')
  ];
  const snap = buildParentPortalSnapshotForStudent(makeStudent(), makeGroup(), lessons, [makeGroup()], []);
  assert.equal((snap.feedbackHistory || []).length, 3);
  assert.equal(snap.feedbackHistory![0].date, '2026-12-05');
  assert.equal(snap.feedbackHistory![1].date, '2026-12-03');
  assert.equal(snap.feedbackHistory![1].text, 'ذاكري المقالات');
  assert.ok(!snap.feedbackHistory!.some((f) => f.text.includes('السلام')), 'greeting must be stripped');
  assert.equal(snap.feedback?.text, snap.feedbackHistory![0].text);
  const rules = read('firestore.rules');
  assert.ok(rules.includes("'feedbackHistory'"), 'rules hasOnly must list feedbackHistory');
  assert.ok(/data\.feedbackHistory\.size\(\) <= 3/.test(rules), 'rules must cap feedbackHistory at 3');
});

// --- A5: "what was taught" for recent lessons ------------------------------
check('A5: taughtHistory keeps last 5 lessons with dates; taught stays the newest', () => {
  const lessons = [1, 2, 3].map((n) =>
    makeLesson({
      id: `l-t${n}`,
      date: `2026-12-0${n}`,
      title: `Lesson ${n}`,
      report: { arabicTopicsExplained: `Topic ${n}` } as any
    })
  );
  const snap = buildParentPortalSnapshotForStudent(makeStudent(), makeGroup(), lessons, [makeGroup()], []);
  assert.equal((snap.taughtHistory || []).length, 3);
  assert.equal(snap.taughtHistory![0].text, 'Topic 3');
  assert.equal(snap.taught, 'Topic 3');
  assert.equal(snap.taughtHistory![2].title, 'Lesson 1');
  const rules = read('firestore.rules');
  assert.ok(rules.includes("'taughtHistory'"), 'rules hasOnly must list taughtHistory');
  assert.ok(/data\.taughtHistory\.size\(\) <= 5/.test(rules), 'rules must cap taughtHistory at 5');
});

// --- A6: school grade in the header (DTO pass-through) ---------------------
check('A6: grade published in snapshot; DTO copies it; page renders it', () => {
  const snap = buildParentPortalSnapshotForStudent(makeStudent(), makeGroup(), [], [makeGroup()], []);
  assert.equal(snap.student.grade, 'Grade 5');
  const server = read('src/api/expressApp.ts');
  assert.ok(server.includes('snapGrade'), 'DTO must copy student.grade');
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(page.includes('dto.student.grade'), 'page must render the grade');
});

// --- A7: attendance history show-all (cap 5 → 20) -------------------------
check('A7: publisher emits up to 20 attendance entries; DTO + page follow', () => {
  const lessons = Array.from({ length: 8 }, (_, i) =>
    makeLesson({
      id: `l-att-${i}`,
      date: `2026-11-${String(10 + i).padStart(2, '0')}`,
      report: { studentAttendance: { [STUDENT_ID]: 'present' } } as any
    })
  );
  const snap = buildParentPortalSnapshotForStudent(makeStudent(), makeGroup(), lessons, [makeGroup()], []);
  assert.equal(snap.attendance.last.length, 8);
  const server = read('src/api/expressApp.ts');
  assert.ok(/att\.last\.slice\(0, 20\)/.test(server), 'DTO must slice attendance.last to 20');
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(page.includes('showAllAtt'), 'page must have the attendance show-all toggle');
});

// --- A8: partial payments visible in payment history -----------------------
check('A8: partial record (amountPaid > 0) joins history with its marker; 0-amount partial excluded', () => {
  const payments: PaymentRecord[] = [
    {
      id: 'pay-full',
      studentId: STUDENT_ID, studentName: 'Judy Test', groupId: 'grp_w3', groupName: 'Kinda und Judy',
      amountDue: 400, amountPaid: 400, dueDate: '2026-11-01', paidDate: '2026-11-01',
      status: 'paid', lessonIds: ['l-old'], createdAt: '2026-11-01'
    } as PaymentRecord,
    {
      id: 'pay-part',
      studentId: STUDENT_ID, studentName: 'Judy Test', groupId: 'grp_w3', groupName: 'Kinda und Judy',
      amountDue: 1600, amountPaid: 1200, dueDate: '2026-12-01', paidDate: '2026-12-02',
      status: 'partial', lessonIds: ['l-new'], createdAt: '2026-12-02'
    } as PaymentRecord,
    {
      id: 'pay-zero',
      studentId: STUDENT_ID, studentName: 'Judy Test', groupId: 'grp_w3', groupName: 'Kinda und Judy',
      amountDue: 1600, amountPaid: 0, dueDate: '2026-12-03', paidDate: '2026-12-03',
      status: 'partial', lessonIds: ['l-zero'], createdAt: '2026-12-03'
    } as PaymentRecord
  ];
  const snap = buildParentPortalSnapshotForStudent(makeStudent(), makeGroup(), [], [makeGroup()], [], payments);
  assert.equal((snap.paymentHistory || []).length, 2);
  const partial = snap.paymentHistory!.find((e) => e.status === 'partial');
  assert.ok(partial, 'partial record must be in the history');
  assert.equal(partial!.amount, 1200);
  // lastPayment is the newest FULLY-paid entry, never the partial.
  assert.equal(snap.lastPayment?.date, '2026-11-01');
  assert.equal(snap.lastPayment?.amount, 400);
  // The DTO passes the marker through (it used to strip to {date, amount}).
  const server = read('src/api/expressApp.ts');
  // Pin updated: status token is normalised first (case/Arabic variants) — stronger.
  assert.ok(server.includes("normStatusTok(p?.status) === 'partial'"), 'DTO must pass the partial marker through');
});
check('A8: grouped history keeps partials separate from full payments', () => {
  const rows = groupPaymentHistoryRows([
    { date: '2026-12-02', amount: 1200, status: 'partial' },
    { date: '2026-12-02', amount: 1200, status: 'partial' },
    { date: '2026-12-02', amount: 1200 }
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].partial, true);
  assert.equal(rows[0].count, 2);
  assert.equal(rows[1].partial, undefined);
  assert.equal(rows[1].count, 1);
  // A partial never merges with an adjacent full payment of the same
  // date + amount — the marker must survive the grouping.
  const mixed = groupPaymentHistoryRows([
    { date: '2026-12-02', amount: 1200, status: 'partial' },
    { date: '2026-12-02', amount: 1200 }
  ]);
  assert.equal(mixed.length, 2);
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(page.includes('row.partial'), 'page must render the partial marker');
});

// --- A9: grade averages on the Grades tab (pure page computation) ---------
check('A9: page computes + renders an average under each grade group', () => {
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(page.includes('gradeAverage(dto.dictationGrades)'), 'dictation average must render');
  assert.ok(page.includes('gradeAverage(dto.homeworkGrades)'), 'homework average must render');
  assert.ok(page.includes('gradeAverage(dto.examGrades)'), 'exam average must render');
  assert.ok(page.includes('t.dictationAvg'), 'average labels must exist in all languages');
});

// --- A10: student avatar photo ---------------------------------------------
check('A10: http(s) avatar published; data URL never published', () => {
  const snap = buildParentPortalSnapshotForStudent(makeStudent(), makeGroup(), [], [makeGroup()], []);
  assert.equal(snap.student.avatarUrl, 'https://example.com/judy.jpg');
  const dataUrl = buildParentPortalSnapshotForStudent(
    makeStudent({ avatarUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' }),
    makeGroup(), [], [makeGroup()], []
  );
  assert.ok(dataUrl.student.avatarUrl === undefined, 'data-URL avatar must never land in a snapshot');
  assert.equal(isPublishableAvatarUrl('https://x.test/a.png'), true);
  assert.equal(isPublishableAvatarUrl('data:image/png;base64,AAA'), false);
  assert.equal(isPublishableAvatarUrl(''), false);
  const server = read('src/api/expressApp.ts');
  assert.ok(server.includes('snapAvatar'), 'DTO must pass avatarUrl through');
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(page.includes('pp-avatar'), 'page must render the avatar');
  assert.ok(page.includes('pp-picker-avatar'), 'child picker must render the avatar');
});

// --- Rules-guard clamps for the three new top-level keys -------------------
check('clamp: new top-level fields cap to the rules limits; absent stays absent', () => {
  const base = buildParentPortalSnapshotForStudent(makeStudent(), makeGroup(), [], [makeGroup()], []);
  const clamped = clampSnapshotToRules({
    ...base,
    certificates: Array.from({ length: 7 }, (_, i) => ({ title: `C${i}`, type: 'achievement', issueDate: '2026-12-01' })),
    feedbackHistory: Array.from({ length: 5 }, (_, i) => ({ date: '2026-12-01', text: `note ${i}` })),
    taughtHistory: Array.from({ length: 7 }, (_, i) => ({ date: '2026-12-01', text: `taught ${i}` }))
  });
  assert.equal(clamped.certificates!.length, 5);
  assert.equal(clamped.feedbackHistory!.length, 3);
  assert.equal(clamped.taughtHistory!.length, 5);
  const clean = clampSnapshotToRules(base);
  assert.ok(!('certificates' in clean), 'absent certificates must stay absent (no undefined field)');
  assert.ok(!('feedbackHistory' in clean), 'absent feedbackHistory must stay absent');
  assert.ok(!('taughtHistory' in clean), 'absent taughtHistory must stay absent');
});

// --- Backward compatibility: no new params → old snapshot shape -----------
check('compat: builder without certificates keeps the old shape (no new keys)', () => {
  const snap = buildParentPortalSnapshotForStudent(makeStudent(), makeGroup(), [], [makeGroup()], []);
  assert.ok(!('certificates' in snap) || (snap.certificates || []).length === 0);
  assert.ok(snap.payment.cycleTotal === undefined || snap.payment.cycleTotal > 0);
});

console.log(`\nsixthPassW3Portal: ${passed} checks passed`);
