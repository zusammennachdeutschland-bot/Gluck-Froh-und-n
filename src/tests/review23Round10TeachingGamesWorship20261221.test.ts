// Review23 ROUND10 teaching/games/homework/sets+worship — 2026-12-21.
// Legacy archived:true / deleted-status sweep: records archived or
// deleted under an older shape must stay gone in every filter here.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo tsx src/tests/review23Round10TeachingGamesWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import {
  detectCurrentScheduledGroup,
  filterGroupsByDayAndTime,
  getStudentsForGroup
} from '../utils/groupScheduleUtils';
import {
  buildSeparatedHomeworkTrackingLists,
  getPendingHomeworkFollowUps
} from '../utils/homeworkFollowUpUtils';
import {
  evaluateOnlineHomeworkFollowUp,
  resolveStudentPersonalOnlineHomeworkResult
} from '../utils/lessonHomeworkLinkUtils';
import {
  pickLatestStudentCertificate,
  validateCertificateForm
} from '../utils/certificateUtils';
import { buildSelectableHomeworkSets } from '../shared/lernstudioTranslations';
import {
  getAuthorizedGroupStudentsForAssignment,
  resolveUrlFallbackSet
} from '../shared/homeworkStorageSync';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

const legacyGroup = {
  id: 'g-arch', name: 'Legacy', status: 'active', archived: true,
  schedules: [{ day: 'Monday', time: '10:00' }]
} as any;
const liveGroup = {
  id: 'g-live', name: 'Live', status: 'active',
  schedules: [{ day: 'Monday', time: '10:00' }]
} as any;

check('games roster: legacy archived:true group/student never selectable', () => {
  assert.deepEqual(
    filterGroupsByDayAndTime([legacyGroup, liveGroup], 'monday', 'all').map((g) => g.id),
    ['g-live']
  );
  // 2026-12-21 is a Monday; 10:10 is inside the 10:00 slot window.
  const current = detectCurrentScheduledGroup(
    [legacyGroup], new Date('2026-12-21T10:10:00')
  );
  assert.equal(current.group, null);
  const students = [
    { id: 's1', name: 'Live', groupId: 'g-live', status: 'active' },
    { id: 's2', name: 'Legacy', groupId: 'g-live', status: 'active', archived: true },
    { id: 's3', name: 'Gone', groupId: 'g-live', status: 'active', deleted: true }
  ] as any;
  assert.deepEqual(getStudentsForGroup(students, 'g-live').map((s) => s.id), ['s1']);
});

check('homework follow-up: legacy archived:true group yields no item', () => {
  const now = new Date('2026-12-21T12:00:00');
  const lessons = [
    { id: 'prev', groupId: 'g-arch', status: 'completed', date: '2026-12-20', time: '10:00' },
    { id: 'next', groupId: 'g-arch', status: 'scheduled', date: '2026-12-22', time: '10:00' },
    { id: 'prev2', groupId: 'g-live', status: 'completed', date: '2026-12-20', time: '10:00' },
    { id: 'next2', groupId: 'g-live', status: 'scheduled', date: '2026-12-22', time: '10:00' }
  ] as any;
  const out = getPendingHomeworkFollowUps(lessons, [legacyGroup, liveGroup], now);
  assert.deepEqual(out.map((i) => i.groupId), ['g-live']);

  // Standalone online assignment owned by the legacy-archived group
  // must not resurface as a nameless follow-up either.
  const separated = buildSeparatedHomeworkTrackingLists({
    lessons: [],
    groups: [legacyGroup],
    students: [],
    assignments: [{
      id: 'hw1', title: 'HW', groupId: 'g-arch', status: 'active',
      createdAt: '2026-12-21T09:00:00', shortId: 'abc123',
      audienceMode: 'group'
    }] as any,
    submissions: [],
    now,
    ignoreBrowserLocalFlags: true
  });
  assert.deepEqual(separated.onlineFollowUps, []);
});

check('homework evaluation: legacy archived:true student is not tracked', () => {
  const assignment = {
    id: 'hw1', title: 'HW', status: 'active', audienceMode: 'open'
  } as any;
  const roster = [
    { id: 's2', name: 'Legacy', groupId: 'quick_group', status: 'active', archived: true }
  ] as any;
  const lesson = {
    id: 'l1', groupId: 'quick_group', studentId: 's2', studentName: 'Legacy',
    status: 'completed', date: '2026-12-20', time: '10:00'
  } as any;
  const summary = evaluateOnlineHomeworkFollowUp(assignment, [], roster, lesson);
  assert.equal(summary.totalTrackedCount, 0);
  assert.deepEqual(summary.studentResults, []);

  const personal = resolveStudentPersonalOnlineHomeworkResult(
    assignment, [], roster[0], lesson
  );
  assert.equal(personal, null);
});

check('certificates: legacy archived/deleted student + deleted-status cert', () => {
  const base = {
    language: 'ar' as const, recipientName: 'Omar',
    issueDate: '2026-12-20', today: '2026-12-21'
  };
  assert.equal(
    validateCertificateForm({ ...base, student: { status: 'active', archived: true } as any }),
    'student_archived'
  );
  assert.equal(
    validateCertificateForm({ ...base, student: { status: 'active', deleted: true } as any }),
    'student_archived'
  );
  assert.equal(
    validateCertificateForm({ ...base, student: { status: 'active' } }),
    null
  );
  const certs = [
    { studentId: 's1', createdAt: 1000, status: 'deleted' },
    { studentId: 's1', createdAt: 900, archived: true },
    { studentId: 's1', createdAt: 800 }
  ] as any;
  assert.equal(pickLatestStudentCertificate(certs, 's1')?.createdAt, 800);
});

check('sets: legacy archived/status-deleted sets are not assignable', () => {
  const sets = [
    { id: 'live', items: [{ german: 'der Hund', arabic: 'كلب' }] },
    { id: 'legacy-arch', archived: true, items: [{ german: 'die Katze', arabic: 'قطة' }] },
    { id: 'status-arch', status: 'archived', items: [{ german: 'das Haus', arabic: 'بيت' }] },
    { id: 'status-del', status: 'deleted', items: [{ german: 'der Baum', arabic: 'شجرة' }] },
    { id: 'is-arch', isArchived: true, items: [] },
    { id: 'del', deleted: true, items: [] }
  ] as any;
  assert.deepEqual(
    buildSelectableHomeworkSets(sets, 'vocab').map((s) => s.id),
    ['live']
  );
});

check('homework access: status-deleted set / gone snapshot entry excluded', () => {
  assert.equal(
    resolveUrlFallbackSet('s1', [{ id: 's1', status: 'deleted' }] as any, []),
    null
  );
  // Archived (not deleted) sets stay readable for old assignments.
  assert.equal(
    resolveUrlFallbackSet('s1', [{ id: 's1', isArchived: true }] as any, [])?.id,
    's1'
  );
  const authorized = getAuthorizedGroupStudentsForAssignment(
    {
      audienceMode: 'group', groupId: 'g1',
      assignedStudents: [
        { id: 'a', name: 'Live', groupId: 'g1' },
        { id: 'b', name: 'Gone', groupId: 'g1', archived: true },
        { id: 'c', name: 'Dead', groupId: 'g1', status: 'deleted' }
      ]
    } as any,
    []
  );
  assert.deepEqual(authorized.map((s) => s.id), ['a']);
});

console.log(`\n${passed} checks passed`);
