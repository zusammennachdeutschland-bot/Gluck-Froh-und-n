/**
 * Review21 team04 reports/whatsapp/portal.
 * Root bug: a 1:1 lesson carries the student's groupId
 * (StartLessonNowModal sets both), and several report/queue paths
 * expanded groupId first — every classmate's parent entered the
 * morning queue / dispatch queue / report tabs, and marking the
 * private lesson paid billed the whole group. studentId wins.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review21ReportsPortal.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

if (typeof localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => store[k] || null,
    setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; },
  };
}

const {
  buildMorningReminderMessage,
  buildQueueMessageForStudent,
  getMorningRemainingCount,
} = await import('../utils/whatsappQueueUtils.js');
const { appendParentPortalLinkLine } = await import('../shared/parentPortalService.js');
const { findArabicReportPreviousHomework } = await import('../components/ArabicParentReportModal.js');
const { findLatestEligiblePreviousLesson } = await import('../utils/lessonHomeworkLinkUtils.js');
const { findReminderPreviousHomework } = await import('../components/LessonReminderModal.js');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed += 1; console.log(`  ✓ ${name}`); };

const profile = { displayName: 'أحمد سعيد', currency: 'EGP', email: 't@example.com' } as any;
const mkStudent = (id: string, name: string, phone: string) => ({
  id, name, groupId: 'grp_1', grade: 'Grade 10', parentName: 'ولي أمر',
  parentPhone: phone, studentPhone: '', joinedDate: '2026-09-01', documents: [],
}) as any;
const priv = mkStudent('st_priv', 'طالب خاص', '01011111111');
const mate = mkStudent('st_mate', 'زميل المجموعة', '01022222222');
const group = { id: 'grp_1', name: 'مجموعة', grade: 'Grade 10', type: 'offline' } as any;
// The StartLessonNowModal shape: BOTH studentId and groupId set.
const privateLesson = {
  id: 'les_priv', title: 'Einzelunterricht - طالب خاص', groupId: 'grp_1',
  studentId: 'st_priv', studentName: 'طالب خاص', date: '2026-12-19',
  time: '16:00', type: 'offline', status: 'scheduled',
} as any;
const groupLesson = { ...privateLesson, id: 'les_grp', studentId: undefined, studentName: undefined, title: 'مجموعة' } as any;

check('morning count: private lesson counts ONE parent, not the group', () => {
  assert.equal(getMorningRemainingCount([privateLesson], [priv, mate], {}), 1);
  assert.equal(getMorningRemainingCount([groupLesson], [priv, mate], {}), 2);
});

check('morning message: duplicate (student, lesson) entry prints one block', () => {
  const entry = { student: priv, lesson: privateLesson, group };
  const msg = buildMorningReminderMessage([entry, entry], profile, { includePortalLinks: false });
  assert.equal(msg.split('طالب خاص').length - 1, 1, msg);
  assert.ok(msg.includes('حصة ألماني'), msg);
});

check('streamlined report warns on absence/late like the other templates', () => {
  const absent = {
    ...privateLesson, status: 'completed',
    report: { studentAttendance: { st_priv: 'absent' }, arabicTopicsExplained: 'Perfekt', arabicHomeworkRequired: 'حل ص 1' },
  } as any;
  const msg = buildQueueMessageForStudent(priv, absent, profile, { templateType: 'streamlined' });
  assert.ok(msg.includes('غياب'), msg);
  const late = { ...absent, report: { ...absent.report, studentAttendance: { st_priv: 'late' } } } as any;
  assert.ok(buildQueueMessageForStudent(priv, late, profile, { templateType: 'streamlined' }).includes('متأخر'));
});

check('previous homework never comes from a classmate private lesson', () => {
  const matePrivate = {
    id: 'les_mate_priv', groupId: 'grp_1', studentId: 'st_mate', date: '2026-12-17',
    time: '16:00', status: 'completed',
    report: { arabicHomeworkRequired: 'واجب الزميل الخاص' },
  } as any;
  const groupPrev = {
    id: 'les_grp_prev', groupId: 'grp_1', date: '2026-12-16', time: '16:00',
    status: 'completed', report: { arabicHomeworkRequired: 'واجب المجموعة' },
  } as any;
  const current = { ...privateLesson, id: 'les_cur', date: '2026-12-19' } as any;
  assert.equal(
    findArabicReportPreviousHomework([matePrivate, groupPrev], current, 'grp_1', 'st_priv', 'طالب خاص'),
    'واجب المجموعة'
  );
  // Own earlier private lesson still counts.
  const ownPrivate = { ...matePrivate, id: 'les_own', studentId: 'st_priv', date: '2026-12-18', report: { arabicHomeworkRequired: 'واجبي الخاص' } } as any;
  assert.equal(
    findArabicReportPreviousHomework([ownPrivate, groupPrev], current, 'grp_1', 'st_priv', 'طالب خاص'),
    'واجبي الخاص'
  );
});

check('appendParentPortalLinkLine never duplicates an existing link', () => {
  const token = 'AbCdEfGhJkMn';
  const once = appendParentPortalLinkLine('نص', 'st_priv', token);
  assert.ok(once.includes('رابط المتابعة:'));
  assert.equal(appendParentPortalLinkLine(once, 'st_priv', token), once);
});

check('component pins: studentId wins in queue/report/pay paths', () => {
  const queue = read('src/components/WhatsAppDispatchQueueModal.tsx');
  // Stale pin 2026-12-21: guard strengthened (live-student + trimmed ids).
  assert.ok(queue.includes('if (ls.studentId) {\n          const st = (students || []).find(s => isDispatchQueueStudentLive(s) && trimId26(s.id) === trimId26(ls.studentId))'));
  assert.ok(queue.includes('activeStudentLesson.studentId) return []'), 'no group send for private lesson');
  assert.ok(queue.includes('!ls.studentId && ls.groupId === gid'), 'classmate private slot excluded');
  const modal = read('src/components/ArabicParentReportModal.tsx');
  assert.ok(modal.includes('s.id === lesson.studentId'), 'report tabs = named student only');
  assert.ok(modal.includes('!l.studentId && !lesson.studentId && lesson.groupId'), 'candidate lessons exclude private');
  const reports = read('src/components/ReportsView.tsx');
  assert.ok(reports.includes('if (lesson.groupId && !lesson.studentId)'), 'mark-paid bills group only for group lessons');
});

check('CrossB: same-named classmate private homework never leaks by name', () => {
  const judyMatePrivate = {
    id: 'les_judy_mate', groupId: 'grp_1', studentId: 'st_judy2', studentName: 'جودي',
    date: '2026-12-18', time: '16:00', status: 'completed',
    report: { arabicHomeworkRequired: 'واجب جودي التانية الخاص' },
  } as any;
  const groupPrev = {
    id: 'les_grp_prev2', groupId: 'grp_1', date: '2026-12-16', time: '16:00',
    status: 'completed', report: { arabicHomeworkRequired: 'واجب المجموعة' },
  } as any;
  const current = { ...privateLesson, id: 'les_cur2', studentId: 'st_judy1', studentName: 'جودي', date: '2026-12-19' } as any;
  assert.equal(
    findArabicReportPreviousHomework([judyMatePrivate, groupPrev], current, 'grp_1', 'st_judy1', 'جودي'),
    'واجب المجموعة'
  );
});

check('CrossB pins: private lessons filtered from latest-lesson lookups, deleted candidates out', () => {
  const queue = read('src/components/WhatsAppDispatchQueueModal.tsx');
  assert.ok(queue.includes('!l.studentId || l.studentId === st.id'), 'queue all-mode/prev lookup excludes classmate private');
  const modal = read('src/components/ArabicParentReportModal.tsx');
  // Integrator: normalized status token.
  // Stale pin 2026-12-21: isGone21 covers deleted variants + status, stronger.
  assert.ok(modal.includes("if (isGone21(l)) return false;"), 'deleted/cancelled not multi-lesson candidates');
  assert.ok(modal.includes("if (normTok21(l.status) === 'cancelled') return false;"), 'cancelled not multi-lesson candidates');
  assert.ok(modal.includes('activeStudent?.id ?? lesson.studentId'), 'prev-homework lookup excludes classmate private');
});

// Integrator partial (CrossB): the utils THEMSELVES must exclude a
// classmate's private lesson (studentId+groupId) — no call-site
// pre-filter. Group previous = group lessons without studentId (or
// the specified student's own private); private previous = same
// student only (plus shared group lessons of that group).
check('integrator CrossB: findLatestEligiblePreviousLesson never returns classmate private', () => {
  const mk = (id: string, date: string, extra: any = {}) => ({
    id, groupId: 'grp_1', date, time: '16:00', status: 'completed',
    report: { studentAttendance: {}, arabicHomeworkRequired: `hw_${id}` }, ...extra,
  }) as any;
  const matePriv = mk('mate_priv', '2026-12-18', { studentId: 'st_mate', studentName: 'زميل المجموعة' });
  const ownPriv = mk('own_priv', '2026-12-17', { studentId: 'st_priv', studentName: 'طالب خاص' });
  const grpPrev = mk('grp_prev', '2026-12-16');
  const all = [matePriv, ownPriv, grpPrev];
  const opts = { requireCompletedOrReported: true };

  // Group lesson, no student specified (TomorrowsLessonsWidget shape):
  // group lessons without studentId only.
  const grpTarget = { ...groupLesson, id: 't_grp', date: '2026-12-19' } as any;
  assert.equal(findLatestEligiblePreviousLesson(grpTarget, all, opts)?.id, 'grp_prev');
  assert.equal(findLatestEligiblePreviousLesson(grpTarget, [matePriv], opts), null);

  // Private lesson carrying groupId (StartLessonNow shape): own
  // private counts, classmate's never; shared group lesson is the
  // fallback when no own private exists.
  const privTarget = { ...privateLesson, id: 't_priv', date: '2026-12-19' } as any;
  assert.equal(findLatestEligiblePreviousLesson(privTarget, all, opts)?.id, 'own_priv');
  assert.equal(findLatestEligiblePreviousLesson(privTarget, [matePriv, grpPrev], opts)?.id, 'grp_prev');
  assert.equal(findLatestEligiblePreviousLesson(privTarget, [matePriv], opts), null);

  // Group lesson with a student specified (teacherCommandExecutors /
  // queue report shape {...lesson, studentId}): same rule.
  const grpForStudent = { ...grpTarget, id: 't_grp_st', studentId: 'st_priv', studentName: 'طالب خاص' } as any;
  assert.equal(findLatestEligiblePreviousLesson(grpForStudent, all, opts)?.id, 'own_priv');
  assert.equal(findLatestEligiblePreviousLesson(grpForStudent, [matePriv, grpPrev], opts)?.id, 'grp_prev');

  // Private lesson without groupId: same student only — including
  // that student's private lesson that carries the groupId, never a
  // classmate's (even same-named).
  const soloTarget = { ...privTarget, id: 't_solo', groupId: undefined } as any;
  assert.equal(findLatestEligiblePreviousLesson(soloTarget, all, opts)?.id, 'own_priv');
  const sameNameMate = mk('mate_same_name', '2026-12-18', { studentId: 'st_mate', studentName: 'طالب خاص' });
  assert.equal(findLatestEligiblePreviousLesson(soloTarget, [sameNameMate], opts), null);
  // Name-only target cannot claim a candidate that carries a studentId.
  const nameOnlyTarget = { ...privTarget, id: 't_name', studentId: undefined } as any;
  assert.equal(findLatestEligiblePreviousLesson(nameOnlyTarget, [ownPriv, grpPrev], opts)?.id, 'grp_prev');
});

check('integrator CrossB: findReminderPreviousHomework never returns classmate private homework', () => {
  const mk = (id: string, date: string, hw: string, extra: any = {}) => ({
    id, groupId: 'grp_1', date, time: '16:00', status: 'completed',
    report: { arabicHomeworkRequired: hw }, ...extra,
  }) as any;
  const matePriv = mk('r_mate', '2026-12-18', 'واجب الزميل الخاص', { studentId: 'st_mate' });
  const ownPriv = mk('r_own', '2026-12-17', 'واجبي الخاص', { studentId: 'st_priv' });
  const grpPrev = mk('r_grp', '2026-12-16', 'واجب المجموعة');
  const current = { ...privateLesson, id: 'r_cur', date: '2026-12-19' } as any;

  // Group + student (LessonReminderModal / queue morning shape).
  assert.equal(findReminderPreviousHomework([matePriv, grpPrev], current, 'grp_1', 'st_priv'), 'واجب المجموعة');
  assert.equal(findReminderPreviousHomework([matePriv, ownPriv, grpPrev], current, 'grp_1', 'st_priv'), 'واجبي الخاص');
  assert.equal(findReminderPreviousHomework([matePriv], current, 'grp_1', 'st_priv'), '');
  // Group only (group-send shape): private homework never goes to the group.
  const grpCurrent = { ...groupLesson, id: 'r_cur_grp', date: '2026-12-19' } as any;
  assert.equal(findReminderPreviousHomework([matePriv, ownPriv, grpPrev], grpCurrent, 'grp_1', undefined), 'واجب المجموعة');
  assert.equal(findReminderPreviousHomework([matePriv], grpCurrent, 'grp_1', undefined), '');
  // Student only: a classmate private lesson stays out even if its
  // attendance map (corruptly) names this student.
  const mateWithAttendance = mk('r_mate_att', '2026-12-18', 'واجب الزميل الخاص', {
    studentId: 'st_mate',
    report: { arabicHomeworkRequired: 'واجب الزميل الخاص', studentAttendance: { st_priv: 'present' } },
  });
  assert.equal(findReminderPreviousHomework([mateWithAttendance], current, undefined, 'st_priv'), '');
  assert.equal(findReminderPreviousHomework([ownPriv], current, undefined, 'st_priv'), 'واجبي الخاص');
  // Mismatched explicit student vs current private lesson: neither
  // student's private homework leaks into the other's reminder.
  assert.equal(findReminderPreviousHomework([ownPriv, grpPrev], current, 'grp_1', 'st_mate'), 'واجب المجموعة');
});

console.log(`review21ReportsPortal: ${passed} passed`);
