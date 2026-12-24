// Review23 ROUND21 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-20 deduped): variant tokens in
// homeworkFollowUpUtils / lessonHomeworkLinkUtils (archived/cancelled/
// completed/absent/deleted as padded/cased/string variants bypassed
// strict === gates), padded isActive/revoked homework status, and a
// B1 verb-group set hydrated from sync still playable past the A2 cap.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo npx tsx src/tests/review23Round21TeachingWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import {
  buildSeparatedHomeworkTrackingLists,
  getPendingHomeworkFollowUps
} from '../utils/homeworkFollowUpUtils';
import {
  evaluateOnlineHomeworkFollowUp,
  findLatestEligiblePreviousLesson,
  isOnlineHomeworkValid,
  resolveStudentPersonalOnlineHomeworkResult,
  preloadHomeworkLinkModule
} from '../utils/lessonHomeworkLinkUtils';
await preloadHomeworkLinkModule(); // Bundle E: homework chunk on demand
import { isHomeworkAssignmentOpenForStudents } from '../shared/homeworkStorageSync';
import {
  createCustomVerbGroup,
  hydrateVerbGroupSet,
  lernstudioSetToVerbGroup,
  updateCustomVerbGroup,
  verbGroupToLernstudioSet
} from '../shared/verbGroupSync';
import { ALL_VERBS } from '../shared/verbLibrary/verbGroups';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

const now = new Date('2026-12-21T10:00:00');
const group: any = { id: 'g1', name: 'G1' };
const lessons: any[] = [
  { id: 'l1', groupId: 'g1', date: '2026-12-20', time: '10:00', status: 'completed', report: {} },
  { id: 'l2', groupId: 'g1', date: '2026-12-22', time: '10:00', status: 'scheduled' }
];

check('follow-up: archived/deleted variant groups get no follow-up', () => {
  assert.equal(getPendingHomeworkFollowUps(lessons, [group], now).length, 1);
  assert.equal(getPendingHomeworkFollowUps(lessons, [{ ...group, status: ' Archived ' }], now).length, 0);
  assert.equal(getPendingHomeworkFollowUps(lessons, [{ ...group, archived: 'true' }], now).length, 0);
  assert.equal(getPendingHomeworkFollowUps(lessons, [{ ...group, deleted: 'true' }], now).length, 0);
  // deleted:'false' is a live group, not a truthy tombstone.
  assert.equal(getPendingHomeworkFollowUps(lessons, [{ ...group, deleted: 'false' }], now).length, 1);
});

check('follow-up: completed/cancelled lesson variants + padded groupId', () => {
  assert.equal(
    getPendingHomeworkFollowUps([{ ...lessons[0], status: ' Completed ' }, lessons[1]], [group], now).length,
    1
  );
  assert.equal(
    getPendingHomeworkFollowUps([lessons[0], { ...lessons[1], status: ' Cancelled ' }], [group], now).length,
    0
  );
  assert.equal(
    getPendingHomeworkFollowUps(lessons.map((l) => ({ ...l, groupId: ' g1 ' })), [group], now).length,
    1
  );
});

const hw: any = {
  id: 'hw1',
  title: 'HW',
  status: 'active',
  groupId: 'g1',
  audienceMode: 'group',
  questionCount: 10,
  createdAt: '2026-12-20T10:00:00.000Z',
  rosterSnapshot: [{ studentId: 's1', studentName: 'A' }]
};
const students: any[] = [{ id: 's1', name: 'A', groupId: 'g1' }];
const prev: any = {
  id: 'l1',
  groupId: 'g1',
  date: '2026-12-20',
  report: { studentAttendance: { s1: ' Absent ' } }
};

check('link validity: deleted/archived/revoked variants are not active', () => {
  assert.equal(isOnlineHomeworkValid(hw).status, 'active');
  assert.equal(isOnlineHomeworkValid({ ...hw, deleted: 'true' }).status, 'deleted');
  assert.equal(isOnlineHomeworkValid({ ...hw, status: ' Deleted ' }).status, 'deleted');
  assert.notEqual(isOnlineHomeworkValid({ ...hw, archived: 'true' }).status, 'active');
  assert.equal(isOnlineHomeworkValid({ ...hw, revoked: 'true' }).status, 'revoked');
  assert.equal(isHomeworkAssignmentOpenForStudents({ ...hw, isActive: ' false ' }), false);
  assert.equal(isHomeworkAssignmentOpenForStudents({ ...hw, status: 'revoked' }), false);
  assert.equal(isHomeworkAssignmentOpenForStudents(hw), true);
});

check('follow-up evaluation: Completed submission + Absent variants', () => {
  const subs: any[] = [
    {
      id: 'sub1',
      assignmentId: 'hw1',
      studentId: 's1',
      studentName: 'A',
      status: ' Completed ',
      scorePercentage: 80,
      totalQuestions: 10,
      responses: [],
      updatedAt: '2026-12-20T12:00:00Z'
    }
  ];
  assert.equal(evaluateOnlineHomeworkFollowUp(hw, subs, students, prev).solvedCount, 1);
  const absent = evaluateOnlineHomeworkFollowUp(hw, [], students, prev);
  assert.equal(absent.absentCount, 1);
  assert.equal(absent.needsFollowUpCount, 0);
  const paddedKey = evaluateOnlineHomeworkFollowUp(hw, [], students, {
    ...prev,
    report: { studentAttendance: { ' s1 ': 'absent' } }
  });
  assert.equal(paddedKey.absentCount, 1);
});

check('previous lesson: cancelled-variant never counts, padded group matches', () => {
  assert.equal(
    findLatestEligiblePreviousLesson({ id: 'l2', groupId: 'g1', date: '2026-12-22' } as any, [
      {
        id: 'l1',
        groupId: 'g1',
        date: '2026-12-20',
        status: ' Cancelled ',
        report: { onlineHomeworkAssignmentId: 'hw1' }
      }
    ] as any, { requireOnlineHomework: true }),
    null
  );
  assert.equal(
    findLatestEligiblePreviousLesson({ id: 'l2', groupId: ' g1 ', date: '2026-12-22' } as any, [
      { id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed', report: {} }
    ] as any, {})?.id,
    'l1'
  );
});

check('personal result: archived-variant student / deleted-variant hw', () => {
  assert.equal(
    resolveStudentPersonalOnlineHomeworkResult(hw, [], { ...students[0], status: ' Archived ' }, prev),
    null
  );
  assert.equal(
    resolveStudentPersonalOnlineHomeworkResult({ ...hw, deleted: 'true' }, [], students[0], prev)
      ?.isAvailable,
    false
  );
});

check('separated lists: closed-variant hw / archived-variant group hidden', () => {
  assert.equal(
    buildSeparatedHomeworkTrackingLists({
      lessons: [],
      groups: [group],
      students,
      assignments: [{ ...hw, status: ' Closed ' }],
      submissions: [],
      now
    }).onlineFollowUps.length,
    0
  );
  assert.equal(
    buildSeparatedHomeworkTrackingLists({
      lessons: [],
      groups: [{ ...group, status: ' Archived ' }],
      students,
      assignments: [hw],
      submissions: [],
      now
    }).onlineFollowUps.length,
    0
  );
});

const b1 = ALL_VERBS.find((v) => v.level === 'B1')!;
const a2 = ALL_VERBS.find((v) => v.level === 'A2')!;

check('A2 cap: B1 verb-group set hydrated from sync is not playable', () => {
  const mixed: any = {
    id: 'vgrp_custom1',
    setKind: 'verb_group',
    title: 'Mixed',
    level: 'A2',
    verbIds: [a2.id, b1.id],
    items: [{ id: b1.id, verbId: b1.id, german: b1.infinitive, arabic: 'x' }]
  };
  const hydrated = hydrateVerbGroupSet(mixed);
  assert.deepEqual(hydrated.items.map((i: any) => i.id), [a2.id]);
  assert.deepEqual((hydrated as any).verbIds, [a2.id]);

  const b1Only: any = {
    ...mixed,
    id: 'vgrp_builtin_cefr_b1',
    verbIds: [b1.id],
    items: [{ id: b1.id, verbId: b1.id, german: b1.infinitive, arabic: 'x' }]
  };
  assert.equal(hydrateVerbGroupSet(b1Only).items.length, 0);

  const asSet = verbGroupToLernstudioSet({
    id: 'vgrp_x',
    titleDe: 'X',
    titleAr: 'X',
    category: 'custom',
    verbIds: [a2.id, b1.id],
    isBuiltin: false
  } as any);
  assert.equal(asSet.items.length, 1);
  assert.notEqual(asSet.level, 'B1');

  assert.deepEqual(lernstudioSetToVerbGroup(mixed)?.verbIds, [a2.id]);
  assert.equal(lernstudioSetToVerbGroup({ ...mixed, status: ' Archived ' }), null);
  assert.deepEqual(
    createCustomVerbGroup({ titleDe: 'T', verbIds: [a2.id, b1.id], teacherName: 'T' }).verbIds,
    [a2.id]
  );
  assert.deepEqual(
    updateCustomVerbGroup(
      { id: 'vgrp_y', titleDe: 'Y', titleAr: 'Y', category: 'custom', verbIds: [b1.id], isBuiltin: false } as any,
      {}
    ).verbIds,
    []
  );
});

console.log(`\n${passed} checks passed`);
