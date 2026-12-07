import assert from 'node:assert/strict';
import { mergeEntities, mergeTeacherSettings, stampFieldTimestamps, mergePurgedTombstones, enforcePurgedTombstonesOnWorkspace } from '../services/sync/mergeEngine';
import { trackLocalMutation } from '../services/sync/mutationTracker';
import { pickAuthoritativeLesson } from '../utils/lessonUtils';
import { SyncableRecord, TeacherSettingsRecord } from '../types';

interface TestEntity extends SyncableRecord {
  id: string;
  name?: string;
  certificateName?: string;
  status?: string;
  groupId?: string;
  version?: number;
}

export function runMergeEngineTests(): { passed: boolean; log: string[] } {
  const log: string[] = [];
  // `passed` stays true only if every node:assert below passes: a failed
  // assert throws and this function never reaches its return.
  let passed = true;

  // 1. Insert new incoming records and count created/deleted accurately
  const initialLocal: TestEntity[] = [
    { id: '1', name: 'Local One', updatedAt: 1000, originRevision: 1 },
  ];
  const incomingNew: TestEntity[] = [
    { id: '2', name: 'Remote Two', updatedAt: 2000, originRevision: 1 },
    { id: '3', name: 'Remote Deleted', updatedAt: 2000, originRevision: 1, deleted: true },
  ];
  const res1 = mergeEntities(initialLocal, incomingNew, 'student');
  assert.equal(res1.createdCount, 1);
  assert.equal(res1.deletedCount, 1);
  assert.equal(res1.merged.length, 3);
  log.push('[PASS] mergeEntities inserts unseen remote entities and tracks created vs deleted counts');

  // 2. Last-Write-Wins (LWW) & preserving local certificateName when remote is newer but missing certificateName
  const localStudent: TestEntity[] = [
    { id: 's1', name: 'أحمد', certificateName: 'Ahmed Mohamed', updatedAt: 1000, originRevision: 1 },
  ];
  const incomingStudent: TestEntity[] = [
    { id: 's1', name: 'أحمد محمد', certificateName: '', updatedAt: 2000, originRevision: 2 },
  ];
  const res2 = mergeEntities(localStudent, incomingStudent, 'student');
  assert.equal(res2.updatedCount, 1);
  assert.equal(res2.merged[0].name, 'أحمد محمد');
  assert.equal(res2.merged[0].certificateName, 'Ahmed Mohamed');
  assert.equal(res2.conflicts[0].winner, 'remote');
  log.push('[PASS] mergeEntities resolves LWW in favor of newer remote while preserving local non-empty certificateName');

  // 3. Preserve local deletion tombstone against older or slightly drifted non-deleted remote item
  const localDeleted: TestEntity[] = [
    { id: 'l1', name: 'Deleted Lesson', deleted: true, updatedAt: 5000, version: 2 },
  ];
  const remoteActiveDrifted: TestEntity[] = [
    { id: 'l1', name: 'Deleted Lesson', deleted: false, updatedAt: 5500, version: 2 },
  ];
  const res3 = mergeEntities(localDeleted, remoteActiveDrifted, 'lesson');
  assert.equal(res3.merged[0].deleted, true);
  assert.equal(res3.conflicts[0].winner, 'local');
  log.push('[PASS] mergeEntities preserves local deletion tombstone against drifted remote non-deleted record');

  // 4. Deterministic tie-breaker when timestamps are equal
  const localTie: TestEntity[] = [
    { id: 't1', name: 'Local', updatedAt: 3000, originRevision: 2, updatedByDeviceId: 'dev_A' },
  ];
  const remoteTie: TestEntity[] = [
    { id: 't1', name: 'Remote', updatedAt: 3000, originRevision: 3, updatedByDeviceId: 'dev_B' },
  ];
  const res4 = mergeEntities(localTie, remoteTie, 'group');
  assert.equal(res4.merged[0].name, 'Remote');
  assert.equal(res4.conflicts[0].resolutionStrategy, 'TIE_BREAKER');
  log.push('[PASS] mergeEntities uses originRevision/deviceId tie-breaker when updatedAt timestamps match');

  // 5. mergeTeacherSettings merges nested schoolSettings arrays by ID without losing local items
  const localSettings: TeacherSettingsRecord = {
    id: 'singleton_teacher_settings',
    updatedAt: 1000,
    profile: {
      displayName: 'Herr Ali',
      schoolSettings: {
        teachers: [{ id: 't1', name: 'Teacher 1', isActive: true }],
      } as any,
    } as any,
    schedulingPreferences: { defaultLessonDuration: 60, bufferBetweenLessonsMins: 15, autoAlertMinutes: 30 },
  };
  const remoteSettings: TeacherSettingsRecord = {
    id: 'singleton_teacher_settings',
    updatedAt: 2000,
    profile: {
      displayName: 'Herr Ali Updated',
      schoolSettings: {
        teachers: [{ id: 't2', name: 'Teacher 2', isActive: true }],
      } as any,
    } as any,
    schedulingPreferences: { defaultLessonDuration: 45, bufferBetweenLessonsMins: 15, autoAlertMinutes: 30 },
  };
  const mergedSettings = mergeTeacherSettings(localSettings, remoteSettings);
  assert.equal(mergedSettings.profile.displayName, 'Herr Ali Updated');
  assert.equal(mergedSettings.profile.schoolSettings?.teachers?.length, 2);
  log.push('[PASS] mergeTeacherSettings merges nested schoolSettings arrays by ID without wiping fallback items');

  // 6. Intentional status progression and reversion back to 'scheduled' sync across devices
  const completedBase = stampFieldTimestamps(
    null,
    {
      id: 'les_status_1',
      status: 'completed',
      updatedAt: 2000,
      version: 2,
      originRevision: 2,
      isAutoGenerated: false,
    } as any,
    2000
  );
  const trackedRevert = trackLocalMutation(
    { ...completedBase, status: 'scheduled', isAutoGenerated: false },
    'dev_android',
    3
  );
  // Ensure timestamp on revert is strictly newer than base
  const revertedRemote = stampFieldTimestamps(
    completedBase,
    { ...trackedRevert, updatedAt: 5000 },
    5000
  );
  // Device B still has 'completed' -> incoming intentional revert to 'scheduled' must win
  const revertForward = mergeEntities([completedBase], [revertedRemote], 'lesson');
  assert.equal(revertForward.merged[0].status, 'scheduled');
  // Device A has intentional revert 'scheduled' and receives older 'completed' -> must stay 'scheduled'
  const revertKeep = mergeEntities([revertedRemote], [completedBase], 'lesson');
  assert.equal(revertKeep.merged[0].status, 'scheduled');

  // 7. Auto-generated 'scheduled' placeholder with newer clock must NOT overwrite older 'completed'/'cancelled'/'in_progress'
  const olderCancelled: any = {
    id: 'l_auto_g1_2026-11-13_1800',
    status: 'cancelled',
    updatedAt: 2000,
    version: 2,
    isAutoGenerated: false,
  };
  const newerAutoScheduled: any = {
    id: 'l_auto_g1_2026-11-13_1800',
    status: 'scheduled',
    updatedAt: 9000,
    version: 1,
    isAutoGenerated: true,
  };
  const autoMerge = mergeEntities([newerAutoScheduled], [olderCancelled], 'lesson');
  assert.equal(autoMerge.merged[0].status, 'cancelled');

  // 8. pickAuthoritativeLesson preserves cancelled and pending_action over duplicate scheduled
  const cancelledWinner = pickAuthoritativeLesson(
    { id: 'l_sched', status: 'scheduled', updatedAt: 5000 },
    { id: 'l_canc', status: 'cancelled', updatedAt: 4000 }
  );
  assert.equal(cancelledWinner.survivor.status, 'cancelled');
  const pendingWinner = pickAuthoritativeLesson(
    { id: 'l_sched2', status: 'scheduled', updatedAt: 5000 },
    { id: 'l_pend', status: 'pending_action', updatedAt: 4000 }
  );
  assert.equal(pendingWinner.survivor.status, 'pending_action');

  // 9. Completed/cancelled lesson on Android beats background-resequenced 'scheduled' lesson on Vercel even when Vercel has newer updatedAt & higher version
  const androidCompleted: any = {
    id: 'l_auto_g1_2026-11-13_1600',
    groupId: 'g1',
    date: '2026-11-13',
    time: '16:00',
    status: 'completed',
    sessionNumber: 2,
    updatedAt: 3000,
    version: 2,
    originRevision: 2,
    isAutoGenerated: false,
    report: { attendanceStatus: 'present', completedAt: '2026-11-13T16:00:00.000Z' },
  };
  const vercelResequencedScheduled: any = {
    id: 'l_auto_g1_2026-11-13_1600',
    groupId: 'g1',
    date: '2026-11-13',
    time: '16:00',
    status: 'scheduled',
    sessionNumber: 3,
    updatedAt: 8000, // Newer wall-clock from background resequenceScheduledLessonsAfterChange
    version: 5,      // Higher version from wrapMutation
    originRevision: 5,
    isAutoGenerated: false,
  };
  const mergeOnVercel = mergeEntities([vercelResequencedScheduled], [androidCompleted], 'lesson');
  assert.equal(mergeOnVercel.merged[0].status, 'completed');
  assert.equal(mergeOnVercel.merged[0].report?.attendanceStatus, 'present');

  const mergeOnAndroid = mergeEntities([androidCompleted], [vercelResequencedScheduled], 'lesson');
  assert.equal(mergeOnAndroid.merged[0].status, 'completed');
  assert.equal(mergeOnAndroid.merged[0].report?.attendanceStatus, 'present');

  // 10. Different lesson IDs for the exact same (groupId, date, time) slot reconcile to 1 authoritative completed lesson
  const androidSlotCompleted: any = {
    id: 'l_1700000001_abc',
    groupId: 'g_alpha',
    date: '2026-11-13',
    time: '5:00 PM',
    status: 'completed',
    updatedAt: 4000,
    version: 2,
  };
  const vercelSlotDuplicateScheduled: any = {
    id: 'l_auto_g_alpha_2026-11-13_1700',
    groupId: 'g_alpha',
    date: '2026-11-13',
    time: '17:00',
    status: 'scheduled',
    updatedAt: 9500,
    version: 4,
  };
  const slotReconciled = mergeEntities([vercelSlotDuplicateScheduled], [androidSlotCompleted], 'lesson');
  const activeSlotLessons = slotReconciled.merged.filter((l: any) => !l.deleted);
  assert.equal(activeSlotLessons.length, 1);
  assert.equal(activeSlotLessons[0].status, 'completed');

  log.push('[PASS] Lesson status sync preserves progressions, intentional reverts to scheduled, cancelled/pending_action priority, and slot deduplication');

  // L6: an unknown tombstone type is kept as-is (never silently re-typed
  // as 'student'), the record itself is still purged by id, and the
  // cascade stays silent (fail-closed).
  const unknownTomb = { id: 'st_l6', type: 'mysteryType', purgedAt: '2026-01-01T00:00:00.000Z', updatedAt: 1000 } as any;
  const mergedTombs = mergePurgedTombstones([], [unknownTomb]);
  assert.equal(mergedTombs.length, 1);
  assert.equal(mergedTombs[0].type, 'mysteryType', 'L6: unknown tombstone type must not be re-typed as student');
  const unknownGroupTomb = { id: 'g_l6', type: 'mysteryType', purgedAt: '2026-01-01T00:00:00.000Z', updatedAt: 1000 } as any;
  const wsL6 = enforcePurgedTombstonesOnWorkspace({
    groups: [{ id: 'g_l6', name: 'L6 Group' }],
    students: [
      { id: 'st_l6', name: 'L6 Student' },
      { id: 'st_l6_member', name: 'Member of g_l6', groupId: 'g_l6' }
    ],
    lessons: [],
    recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [unknownTomb, unknownGroupTomb] }
  } as any);
  assert.equal(wsL6.students.some((s: any) => s.id === 'st_l6'), false, 'L6: the tombstoned record itself is still purged by id');
  assert.equal(wsL6.groups.some((g: any) => g.id === 'g_l6'), false, 'L6: the unknown-typed group tombstone still purges the group by id');
  assert.equal(wsL6.students.some((s: any) => s.id === 'st_l6_member'), true, 'L6: an unknown type must not cascade-purge the group members');
  log.push('[PASS] L6. Unknown tombstone types are kept as-is, purge by id, and never cascade');

  // L8: settings merge must not re-stamp updatedAt to now on every sync,
  // and nav order merges as a union (winner first, loser unique ids appended).
  const localSettingsL8 = {
    id: 'singleton_teacher_settings',
    updatedAt: 5000,
    mobileBottomNavOrder: ['home', 'lessons', 'finance'],
    sidebarNavOrder: ['a', 'b']
  } as unknown as TeacherSettingsRecord;
  const incomingSettingsL8 = {
    id: 'singleton_teacher_settings',
    updatedAt: 8000,
    mobileBottomNavOrder: ['finance', 'home', 'games'],
    sidebarNavOrder: ['b', 'c']
  } as unknown as TeacherSettingsRecord;
  const mergedSettingsL8 = mergeTeacherSettings(localSettingsL8, incomingSettingsL8);
  assert.equal(mergedSettingsL8.updatedAt, 8000, 'L8: updatedAt is the max of the two sides, not a fresh now() stamp');
  assert.ok((mergedSettingsL8.updatedAt as number) < Date.now(), 'L8: updatedAt must not be re-stamped to now');
  assert.deepEqual(mergedSettingsL8.mobileBottomNavOrder, ['finance', 'home', 'games', 'lessons']);
  assert.deepEqual(mergedSettingsL8.sidebarNavOrder, ['b', 'c', 'a']);
  log.push('[PASS] L8. Settings merge keeps the max updatedAt and unions nav orders instead of winner-takes-all');

  return { passed, log };
}

const result = runMergeEngineTests();
result.log.forEach(line => console.log(line));
process.exit(result.passed ? 0 : 1);

