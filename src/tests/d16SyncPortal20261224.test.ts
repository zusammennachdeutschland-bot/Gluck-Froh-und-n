import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergeEntities } from '../services/sync/mergeEngine';
import { buildOutboundDelta } from '../services/sync/deltaBuilder';
import { trackLocalDeletion, trackLocalMutation } from '../services/sync/mutationTracker';
import { mergeLessonRecordMonotonically } from '../services/lessonPersistenceEngine';
import {
  deduplicateLessonsById,
  isProtectedLessonRecord,
  lessonTombstoneAt,
} from '../utils/lessonUtils';
import {
  hasPortalRepublishScope,
  resolvePortalDirtyStudentIds,
} from '../shared/portalPublishEvents';

/**
 * D16 (2026-12-24):
 * (6) lesson deleted on PC resurrects from phone — the deletion
 *     tombstone (deletedAt) travels with sync ON the lesson itself and
 *     beats a stale active copy touched later.
 * (9) a sync delete must not erase a completed/paid/report lesson
 *     from the other device — rejected with a recorded conflict.
 * (14) portal publish rebuilt all ~71 snapshots per save — scoped
 *     dirty tracking rebuilds only the changed student(s).
 * Run: npx tsx src/tests/d16SyncPortal20261224.test.ts
 */
let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log('ok -', name); };

const T = 1_800_000_000_000;
const lesson = (over: Record<string, unknown> = {}) => ({
  id: 'les_1',
  groupId: 'grp_1',
  groupName: 'Group 1',
  title: 'Lektion',
  date: '2026-12-28',
  time: '17:00',
  status: 'scheduled',
  paymentStatus: 'pending',
  amountDue: 100,
  amountPaid: 0,
  updatedAt: T,
  originDeviceId: 'pc',
  originRevision: 5,
  version: 2,
  ...over,
}) as any;

// ---- (6) tombstone stamp on the lesson itself -----------------------

check('trackLocalDeletion stamps deletedAt on the record; live mutation clears it', () => {
  const deleted = trackLocalDeletion(lesson(), 'pc', 6);
  assert.equal(deleted.deleted, true);
  assert.equal(typeof deleted.deletedAt, 'number');
  assert.equal(deleted.deletedAt, deleted.updatedAt);
  const restored = trackLocalMutation({ ...deleted, deleted: false, restoredAt: Date.now() }, 'pc', 7);
  assert.equal(restored.deletedAt, undefined);
  // A mutation OF a still-deleted record keeps the stamp.
  const touchedDeleted = trackLocalMutation(deleted, 'pc', 8);
  assert.equal(touchedDeleted.deletedAt, deleted.deletedAt);
});

check('tombstone travels in the outbound delta on the lesson record', () => {
  const deleted = lesson({ deleted: true, deletedAt: T + 1000, updatedAt: T + 1000, originRevision: 6 });
  const delta = buildOutboundDelta('phone', {}, { lessons: [deleted] }, { id: 'pc', name: 'PC' }, { peerLastSynced: T });
  const sent = (delta.records as any).lessons?.[0];
  assert.ok(sent, 'deleted lesson is sendable');
  assert.equal(sent.deleted, true);
  assert.equal(sent.deletedAt, T + 1000);
});

check('(6) PC tombstone beats phone active copy touched much later (no resurrection)', () => {
  // Phone copy: same lesson, still scheduled, touched an hour AFTER
  // the PC delete (resequence/pull-refresh/clock skew) — the old 10s
  // rule let this win and resurrect the lesson on the PC.
  const pcTombstone = lesson({ deleted: true, deletedAt: T + 1000, updatedAt: T + 1000, originRevision: 6 });
  const phoneStale = lesson({ updatedAt: T + 3_600_000, originDeviceId: 'phone', originRevision: 99, version: 9 });
  const res = mergeEntities([pcTombstone], [phoneStale], 'lessons');
  assert.equal(res.merged[0].deleted, true);
  assert.equal(lessonTombstoneAt(res.merged[0]), T + 1000);
  assert.ok(res.conflicts.some((c) => c.winner === 'local' && c.reason === 'lesson-tombstone'));
});

check('(6) incoming PC tombstone deletes phone scheduled copy edited later', () => {
  const phoneLocal = lesson({ updatedAt: T + 3_600_000, originDeviceId: 'phone', originRevision: 99 });
  const pcTombstone = lesson({ deleted: true, deletedAt: T + 1000, updatedAt: T + 1000, originRevision: 6 });
  const res = mergeEntities([phoneLocal], [pcTombstone], 'lessons');
  assert.equal(res.merged[0].deleted, true);
  assert.equal(res.deletedCount, 1);
});

check('(6) explicit restore after the delete revives; restore before it does not', () => {
  const tombstone = lesson({ deleted: true, deletedAt: T + 1000, updatedAt: T + 1000 });
  const restoredAfter = lesson({ restoredAt: T + 2000, updatedAt: T + 2000, originDeviceId: 'phone' });
  const res1 = mergeEntities([tombstone], [restoredAfter], 'lessons');
  assert.ok(!res1.merged[0].deleted);
  assert.equal((res1.merged[0] as any).deletedAt, undefined);

  const restoredBefore = lesson({ restoredAt: T + 500, updatedAt: T + 3_600_000, originDeviceId: 'phone' });
  const res2 = mergeEntities([tombstone], [restoredBefore], 'lessons');
  assert.equal(res2.merged[0].deleted, true);
});

check('(6) dedupe + persistence merge keep the tombstone over a newer stale copy', () => {
  const tombstone = lesson({ deleted: true, deletedAt: T + 1000, updatedAt: T + 1000 });
  const stale = lesson({ updatedAt: T + 3_600_000 });
  assert.equal(deduplicateLessonsById([stale, tombstone])[0].deleted, true);
  assert.equal(deduplicateLessonsById([tombstone, stale])[0].deleted, true);
  assert.equal(mergeLessonRecordMonotonically(tombstone, stale, 'cloud_sync').deleted, true);
  assert.equal(mergeLessonRecordMonotonically(stale, tombstone, 'cloud_sync').deleted, true);
});

check('(6) legacy deleted:true without stamp keeps the old 10s rule', () => {
  const legacyDeleted = lesson({ deleted: true, updatedAt: T, originDeviceId: 'dev_A' });
  const remoteAfter10s = lesson({ updatedAt: T + 15000, originDeviceId: 'dev_B' });
  const res = mergeEntities([legacyDeleted], [remoteAfter10s], 'lessons');
  assert.ok(!res.merged[0].deleted);
});

// ---- (9) protected lesson vs sync delete ----------------------------

const completedPaid = (over: Record<string, unknown> = {}) => lesson({
  status: 'completed',
  paymentStatus: 'paid',
  amountPaid: 100,
  report: { attendanceStatus: 'present', teacherNotes: 'Gut gemacht', paymentStatus: 'paid', amountPaid: 100 },
  studentPayments: { stu_1: { studentId: 'stu_1', paymentStatus: 'paid', amountPaid: 100, amountDue: 100 } },
  ...over,
});

check('(9) isProtectedLessonRecord: completed/paid/report yes, scheduled/cancelled draft no', () => {
  assert.equal(isProtectedLessonRecord(completedPaid()), true);
  assert.equal(isProtectedLessonRecord(lesson({ status: 'completed' })), true);
  assert.equal(isProtectedLessonRecord(lesson({ amountPaid: 50 })), true);
  assert.equal(isProtectedLessonRecord(lesson({
    studentPayments: { stu_1: { paymentStatus: 'paid', amountPaid: 50 } },
  })), true);
  assert.equal(isProtectedLessonRecord(lesson({
    status: 'in_progress', report: { teacherNotes: 'halb fertig' },
  })), true);
  assert.equal(isProtectedLessonRecord(lesson()), false);
  assert.equal(isProtectedLessonRecord(lesson({ report: {} })), false);
  assert.equal(isProtectedLessonRecord(lesson({
    status: 'cancelled', report: { teacherNotes: 'abgesagt' },
  })), false);
  // 0 is never paid.
  assert.equal(isProtectedLessonRecord(lesson({
    paymentStatus: 'paid', amountPaid: 0,
    studentPayments: { stu_1: { paymentStatus: 'paid', amountPaid: 0 } },
  })), false);
});

check('(9) incoming sync delete is rejected over a local completed/paid/report lesson', () => {
  const local = completedPaid({ updatedAt: T, originDeviceId: 'phone' });
  const incomingDelete = lesson({ deleted: true, deletedAt: T + 5000, updatedAt: T + 5000, originRevision: 9 });
  const res = mergeEntities([local], [incomingDelete], 'lessons');
  assert.ok(!res.merged[0].deleted);
  assert.equal(res.merged[0].status, 'completed');
  assert.equal((res.merged[0] as any).amountPaid, 100);
  assert.equal(res.deletedCount, 0);
  assert.ok(res.conflicts.some(
    (c) => c.winner === 'local' && c.reason === 'protected-lesson-delete-rejected'
  ), 'conflict recorded instead of silent delete');
});

check('(9) local tombstone loses to incoming completed/paid lesson from other device', () => {
  const localTombstone = lesson({ deleted: true, deletedAt: T + 5000, updatedAt: T + 5000 });
  const incomingCompleted = completedPaid({ updatedAt: T + 1000, originDeviceId: 'phone' });
  const res = mergeEntities([localTombstone], [incomingCompleted], 'lessons');
  assert.ok(!res.merged[0].deleted);
  assert.equal(res.merged[0].status, 'completed');
  assert.equal((res.merged[0] as any).deletedAt, undefined);
  assert.ok(res.conflicts.some(
    (c) => c.winner === 'remote' && c.reason === 'protected-lesson-delete-rejected'
  ));
});

check('(9) legacy (unstamped) sync delete also cannot erase a protected lesson', () => {
  const local = completedPaid({ updatedAt: T });
  const incomingDelete = lesson({ deleted: true, updatedAt: T + 5000 });
  const res = mergeEntities([local], [incomingDelete], 'lessons');
  assert.ok(!res.merged[0].deleted);
  assert.equal(res.merged[0].status, 'completed');
});

check('(9) persistence merge + dedupe keep the protected copy over a tombstone', () => {
  const tombstone = lesson({ deleted: true, deletedAt: T + 5000, updatedAt: T + 5000 });
  const protectedCopy = completedPaid({ updatedAt: T });
  assert.ok(!mergeLessonRecordMonotonically(protectedCopy, tombstone, 'cloud_sync').deleted);
  assert.ok(!mergeLessonRecordMonotonically(tombstone, protectedCopy, 'cloud_sync').deleted);
  assert.ok(!deduplicateLessonsById([tombstone, protectedCopy])[0].deleted);
});

check('(9) slot-dedup loser tombstone still applies when a same-slot winner lives', () => {
  const winner = completedPaid({ id: 'les_winner', updatedAt: T });
  const loserLocal = completedPaid({ id: 'les_loser', updatedAt: T });
  const loserDelete = lesson({
    id: 'les_loser', deleted: true, deletedAt: T + 5000, updatedAt: T + 5000,
  });
  const res = mergeEntities([winner, loserLocal], [loserDelete], 'lessons');
  const loser = res.merged.find((l: any) => l.id === 'les_loser');
  assert.equal(loser?.deleted, true, 'duplicate converges instead of living forever');
});

// ---- (14) portal dirty tracking -------------------------------------

const students = [
  { id: 'stu_1', groupId: 'grp_1' },
  { id: 'stu_2', groupId: 'grp_1' },
  { id: 'stu_3', groupId: 'grp_2' },
  { id: 'stu_4', groupId: '' },
];
const lessons = [
  { id: 'les_g1', groupId: 'grp_1' },
  { id: 'les_1to1', groupId: 'quick_group', studentId: 'stu_4' },
  {
    id: 'les_pay', groupId: 'grp_2',
    studentPayments: { stu_1: {} },
    report: { studentAttendance: { stu_2: 'present' } },
  },
];

check('(14) no scope / empty scope resolves to full pass (null)', () => {
  assert.equal(hasPortalRepublishScope(undefined), false);
  assert.equal(hasPortalRepublishScope({ studentIds: [] }), false);
  assert.equal(resolvePortalDirtyStudentIds(undefined, students, lessons), null);
  assert.equal(resolvePortalDirtyStudentIds({}, students, lessons), null);
});

check('(14) studentIds scope is exactly those students', () => {
  assert.deepEqual(
    Array.from(resolvePortalDirtyStudentIds({ studentIds: ['stu_3'] }, students, lessons)!),
    ['stu_3']
  );
});

check('(14) groupIds scope is exactly the group members', () => {
  assert.deepEqual(
    Array.from(resolvePortalDirtyStudentIds({ groupIds: ['grp_1'] }, students, lessons)!).sort(),
    ['stu_1', 'stu_2']
  );
  // Emptied / quick group contributes nobody, not a full pass.
  assert.equal(resolvePortalDirtyStudentIds({ groupIds: ['quick_group'] }, students, lessons)!.size, 0);
});

check('(14) group lesson touches its group; 1:1 lesson touches only its student', () => {
  assert.deepEqual(
    Array.from(resolvePortalDirtyStudentIds({ lessonIds: ['les_g1'] }, students, lessons)!).sort(),
    ['stu_1', 'stu_2']
  );
  assert.deepEqual(
    Array.from(resolvePortalDirtyStudentIds({ lessonIds: ['les_1to1'] }, students, lessons)!),
    ['stu_4']
  );
});

check('(14) lesson payment/attendance keys are included in the scope', () => {
  assert.deepEqual(
    Array.from(resolvePortalDirtyStudentIds({ lessonIds: ['les_pay'] }, students, lessons)!).sort(),
    ['stu_1', 'stu_2', 'stu_3']
  );
});

check('(14) unknown lesson or unknown student falls back to full pass', () => {
  assert.equal(resolvePortalDirtyStudentIds({ lessonIds: ['les_gone'] }, students, lessons), null);
  assert.equal(resolvePortalDirtyStudentIds({ studentIds: ['stu_gone'] }, students, lessons), null);
});

check('(14) publisher hook rebuilds only scoped students and retries only failures', () => {
  const hook = readFileSync(new URL('../hooks/useParentPortalSnapshotPublisher.ts', import.meta.url), 'utf8');
  assert.ok(hook.includes('resolvePortalDirtyStudentIds'), 'hook resolves dirty scope');
  assert.ok(hook.includes('if (scope && scope.has(student.id)) continue;') === false
    && hook.includes('if (scope && !scope.has(student.id)) continue;'),
    'loop skips non-dirty students before snapshot build/mirror reads');
  assert.ok(hook.includes('retryStudentIds.add(student.id)'), 'failures enter the scoped retry set');
  assert.ok(hook.includes('addPendingDetail((event as CustomEvent<PortalRepublishDetail>).detail)'),
    'event detail is carried into the pass');
  const ctx = readFileSync(new URL('../context/AppContext.tsx', import.meta.url), 'utf8');
  assert.equal(ctx.split('requestPortalRepublish()').length - 1, 1,
    'only the unattributable-payment-change fallback is unscoped in AppContext');
  assert.ok(ctx.includes('requestPortalRepublish({ studentIds: Array.from(dirtyStudentIds) })'),
    'payment save scopes to changed-payment students');
});

console.log(`\n${passed} checks passed`);
