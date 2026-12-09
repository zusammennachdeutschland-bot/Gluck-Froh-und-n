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
  assert.equal(mergedSettings.profile.schoolSettings?.teachers?.length, 1); // S7-47 winner-takes-all: deletion no longer resurrects
  log.push('[PASS] mergeTeacherSettings winner-takes-all for school arrays (S7-47)');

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
    originRevision: 7,
  };
  const vercelSlotDuplicateScheduled: any = {
    id: 'l_auto_g_alpha_2026-11-13_1700',
    groupId: 'g_alpha',
    date: '2026-11-13',
    time: '17:00',
    status: 'scheduled',
    updatedAt: 9500,
    version: 4,
    originRevision: 9,
  };
  const slotReconciled = mergeEntities([vercelSlotDuplicateScheduled], [androidSlotCompleted], 'lesson');
  const activeSlotLessons = slotReconciled.merged.filter((l: any) => !l.deleted);
  assert.equal(activeSlotLessons.length, 1);
  assert.equal(activeSlotLessons[0].status, 'completed');
  // F13: the reconciled record carries the WINNER's revision (7), not
  // Math.max(7, 9) = 9.
  assert.equal((activeSlotLessons[0] as any).originRevision, 7, 'F13: slot reconcile keeps the winner revision, not Math.max');
  // F23: the dedup loser stays in the merged output as a soft-deleted
  // tombstone so the peer learns of the dedup on the next delta.
  const loserTomb = slotReconciled.merged.find((l: any) => l.id === 'l_auto_g_alpha_2026-11-13_1700');
  assert.ok(loserTomb && (loserTomb as any).deleted === true, 'F23: slot-dedup loser is kept as a soft-deleted tombstone, not dropped');
  assert.ok(slotReconciled.deletedCount >= 1, 'F23: the loser tombstone counts as deleted');

  log.push('[PASS] Lesson status sync preserves progressions, intentional reverts to scheduled, cancelled/pending_action priority, and slot deduplication');

  // F12 (fourth pass): a locally archived student must not be
  // resurrected by a concurrent peer edit with a newer updatedAt.
  const archivedBase = { id: 'st_f12', name: 'Archived', status: 'active', groupId: 'g1', updatedAt: 1000 } as any;
  const archivedLocal = stampFieldTimestamps(archivedBase, { ...archivedBase, status: 'archived', groupId: '', archivedGroupId: 'g1', updatedAt: 2000 } as any, 2000);
  const peerGradeEdit = {
    id: 'st_f12', name: 'Archived Renamed', status: 'active', groupId: 'g1',
    updatedAt: 5000, version: 5, originRevision: 9,
    _fieldUpdatedAt: { name: 5000 },
  } as any;
  const f12kept = mergeEntities([archivedLocal], [peerGradeEdit], 'student');
  assert.equal((f12kept.merged[0] as any).status, 'archived', 'F12: concurrent peer edit must not un-archive');
  assert.equal((f12kept.merged[0] as any).name, 'Archived Renamed', 'F12: the peer grade edit itself still merges in');
  assert.equal((f12kept.merged[0] as any).groupId, '', 'F12: the archived groupId stays cleared');

  // F12: a deliberate restore (incoming active WITH a newer status
  // timestamp) DOES un-archive.
  const peerRestore = stampFieldTimestamps(archivedLocal, { ...archivedLocal, status: 'active', groupId: 'g1', archivedGroupId: '', updatedAt: 6000 } as any, 6000);
  const f12restored = mergeEntities([archivedLocal], [peerRestore], 'student');
  assert.equal((f12restored.merged[0] as any).status, 'active', 'F12: deliberate restore with newer status stamp wins');

  // F12 (legacy): an archive with NO status stamp at all still stands
  // against a newer peer edit.
  const legacyArchived = { id: 'st_f12b', name: 'Legacy', status: 'archived', groupId: '', archivedGroupId: 'g1', updatedAt: 2000 } as any;
  const legacyPeerEdit = { id: 'st_f12b', name: 'Legacy Renamed', status: 'active', groupId: 'g1', updatedAt: 9000, version: 3 } as any;
  const f12legacy = mergeEntities([legacyArchived], [legacyPeerEdit], 'student');
  assert.equal((f12legacy.merged[0] as any).status, 'archived', 'F12: legacy unstamped archive still stands');
  log.push('[PASS] F12. Archived students/groups survive concurrent peer edits; only a deliberate restore with a newer status stamp un-archives');

  // F13 (fourth pass): a local soft-delete must NOT be undone by a
  // busier peer's higher-revision edit (cross-device revision
  // comparison), but an edit at least 10 s after the delete IS a
  // deliberate post-delete edit and wins (10 s rule).
  const localDeletedF13: TestEntity[] = [
    { id: 'd1', name: 'Gone', deleted: true, updatedAt: 5000, version: 2, originRevision: 2, originDeviceId: 'dev_A' },
  ];
  const busyPeerEdit: TestEntity[] = [
    { id: 'd1', name: 'Gone Edited', deleted: false, updatedAt: 5500, version: 9, originRevision: 9, originDeviceId: 'dev_B' },
  ];
  const f13kept = mergeEntities(localDeletedF13, busyPeerEdit, 'lesson');
  assert.equal(f13kept.merged[0].deleted, true, 'F13: busier peer revision must not undo a soft-delete');
  const latePeerEdit: TestEntity[] = [{ ...busyPeerEdit[0], updatedAt: 20000 }];
  const f13late = mergeEntities(localDeletedF13, latePeerEdit, 'lesson');
  assert.equal(f13late.merged[0].deleted, false, 'F13: post-delete edit more than 10 s later wins (10 s rule)');

  // F13: equal timestamps, cross-device — the higher revision must NOT
  // decide; the device-id tie-break does. Same-origin revisions still
  // break the tie.
  const localTieF13: TestEntity[] = [
    { id: 't2', name: 'Local', updatedAt: 3000, originRevision: 2, originDeviceId: 'dev_B', updatedByDeviceId: 'dev_B' },
  ];
  const remoteTieF13: TestEntity[] = [
    { id: 't2', name: 'Remote', updatedAt: 3000, originRevision: 99, originDeviceId: 'dev_A', updatedByDeviceId: 'dev_A' },
  ];
  const f13tie = mergeEntities(localTieF13, remoteTieF13, 'group');
  assert.equal(f13tie.merged[0].name, 'Local', 'F13: cross-device revision height must not win a timestamp tie');
  const localTieSame: TestEntity[] = [
    { id: 't3', name: 'Local', updatedAt: 3000, originRevision: 2, originDeviceId: 'dev_A', updatedByDeviceId: 'dev_A' },
  ];
  const remoteTieSame: TestEntity[] = [
    { id: 't3', name: 'Remote', updatedAt: 3000, originRevision: 3, originDeviceId: 'dev_A', updatedByDeviceId: 'dev_A' },
  ];
  const f13tieSame = mergeEntities(localTieSame, remoteTieSame, 'group');
  assert.equal(f13tieSame.merged[0].name, 'Remote', 'F13: same-origin revision still breaks a timestamp tie');

  // F13: mergeTeacherSettings carries the WINNER's originRevision, not
  // the max of both sides.
  const settingsOld = { id: 'singleton_teacher_settings', updatedAt: 8000, originRevision: 2 } as unknown as TeacherSettingsRecord;
  const settingsNew = { id: 'singleton_teacher_settings', updatedAt: 2000, originRevision: 9 } as unknown as TeacherSettingsRecord;
  assert.equal(mergeTeacherSettings(settingsOld, settingsNew).originRevision, 2, 'F13: settings keep the winner revision, not Math.max');
  assert.equal(mergeTeacherSettings(settingsNew, settingsOld).originRevision, 2, 'F13: settings keep the winner revision when the incoming side is newer');
  log.push('[PASS] F13. Cross-device revision comparisons dropped (same-origin only, 10 s rule for deletes); merged records carry the winner revision, never Math.max');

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

  // P5 (fifth-pass 2026-12-07): mirror the N6 rule in the sync slot
  // reconcile — a cancelled lesson must never beat a live re-created
  // lesson at the same slot. The old scoring (cancelled +80 vs
  // scheduled +20) kept the cancelled twin even when it was older, so
  // a cancel on device A + a re-create on device B destroyed the
  // re-created lesson on the next sync.
  const cancelledTwin: any = {
    id: 'les_cancelled', groupId: 'g1', date: '2026-12-07', time: '17:00',
    status: 'cancelled', updatedAt: 5000, originRevision: 2,
  };
  const liveTwin: any = {
    id: 'les_live', groupId: 'g1', date: '2026-12-07', time: '17:00',
    status: 'scheduled', updatedAt: 4000, originRevision: 1,
  };
  const resP5a = mergeEntities([cancelledTwin], [liveTwin], 'lessons');
  // Merge-reconciled pin (fourth-pass F23 + fifth-pass P5): the live twin
  // wins the slot (P5), and the dedup loser is kept as a soft-deleted
  // tombstone in merged with deletedCount 1 (F23) — so merged.length is 2
  // and the invariant is the LIVE row count, not the raw length.
  const liveP5a = resP5a.merged.filter((m: any) => !m.deleted);
  assert.equal(liveP5a.length, 1);
  assert.equal(liveP5a[0].id, 'les_live');
  assert.equal((liveP5a[0] as any).status, 'scheduled');
  assert.equal(resP5a.merged.some((m: any) => m.id === 'les_cancelled' && (m as any).deleted === true), true, 'P5a: the cancelled loser is kept as a deleted tombstone (F23)');
  assert.equal((resP5a as any).deletedCount, 1);
  log.push('[PASS] P5. Slot reconcile: live re-created lesson beats the cancelled twin even when the cancelled twin is newer (cancelled +80 no longer wins)');
  // Same pair, reversed sides: the live twin still wins.
  const resP5b = mergeEntities([liveTwin], [cancelledTwin], 'lessons');
  const liveP5b = resP5b.merged.filter((m: any) => !m.deleted);
  assert.equal(liveP5b.length, 1);
  assert.equal(liveP5b[0].id, 'les_live');
  assert.equal((liveP5b[0] as any).status, 'scheduled');
  assert.equal(resP5b.merged.some((m: any) => m.id === 'les_cancelled' && (m as any).deleted === true), true, 'P5b: the cancelled loser is kept as a deleted tombstone (F23)');
  assert.equal((resP5b as any).deletedCount, 1);
  log.push('[PASS] P5. Slot reconcile: live twin wins regardless of which side (local/incoming) holds it');
  // In-progress live twin also beats cancelled.
  const liveInProgress: any = {
    id: 'les_live_ip', groupId: 'g1', date: '2026-12-07', time: '18:00',
    status: 'in_progress', updatedAt: 1000, originRevision: 1,
  };
  const cancelledTwin2: any = {
    id: 'les_cancelled2', groupId: 'g1', date: '2026-12-07', time: '18:00',
    status: 'cancelled', updatedAt: 9000, originRevision: 5,
  };
  const resP5c = mergeEntities([cancelledTwin2], [liveInProgress], 'lessons');
  const liveP5c = resP5c.merged.filter((m: any) => !m.deleted);
  assert.equal(liveP5c.length, 1);
  assert.equal(liveP5c[0].id, 'les_live_ip');
  assert.equal((liveP5c[0] as any).status, 'in_progress');
  assert.equal(resP5c.merged.some((m: any) => m.id === 'les_cancelled2' && (m as any).deleted === true), true, 'P5c: the cancelled loser is kept as a deleted tombstone (F23)');
  assert.equal((resP5c as any).deletedCount, 1);
  log.push('[PASS] P5. Slot reconcile: in_progress twin also beats the cancelled twin');
  // Control: two cancelled twins still reconcile to one (score/time path untouched).
  const cancelledOld: any = {
    id: 'les_c_old', groupId: 'g1', date: '2026-12-07', time: '19:00',
    status: 'cancelled', updatedAt: 1000, originRevision: 1,
  };
  const cancelledNew: any = {
    id: 'les_c_new', groupId: 'g1', date: '2026-12-07', time: '19:00',
    status: 'cancelled', updatedAt: 2000, originRevision: 1,
  };
  const resP5d = mergeEntities([cancelledOld], [cancelledNew], 'lessons');
  const liveP5d = resP5d.merged.filter((m: any) => !m.deleted);
  assert.equal(liveP5d.length, 1);
  assert.equal(liveP5d[0].id, 'les_c_new');
  assert.equal(resP5d.merged.some((m: any) => m.id === 'les_c_old' && (m as any).deleted === true), true, 'P5d: the older cancelled loser is kept as a deleted tombstone (F23)');
  assert.equal((resP5d as any).deletedCount, 1);
  log.push('[PASS] P5. Slot reconcile: two cancelled twins still reconcile by score/time (newer wins)');
  // P5e (coordinator merge-gate fix): an unstarted AUTO-GENERATED live
  // twin does NOT beat a cancelled twin — the regression pin in
  // remainingIssuesRegression ("Sync merge preserves cancelled status
  // over incoming scheduled auto lesson") protects the cancelled slot
  // from auto resurrection. Both directions.
  const cancelledTwin3: any = {
    id: 'les_c3', groupId: 'g1', date: '2026-12-07', time: '20:00',
    status: 'cancelled', updatedAt: 9000, originRevision: 5,
  };
  const liveAuto: any = {
    id: 'l_auto_g1_2026-12-07_2000', groupId: 'g1', date: '2026-12-07', time: '20:00',
    status: 'scheduled', isAutoGenerated: true, updatedAt: 9500, originRevision: 1,
  };
  const resP5e = mergeEntities([cancelledTwin3], [liveAuto], 'lessons');
  const liveP5e = resP5e.merged.filter((m: any) => !m.deleted);
  assert.equal(liveP5e.length, 1);
  assert.equal((liveP5e[0] as any).status, 'cancelled');
  assert.equal(resP5e.merged.some((m: any) => m.id === 'l_auto_g1_2026-12-07_2000' && (m as any).deleted === true), true, 'P5e: the auto loser is kept as a deleted tombstone (F23)');
  assert.equal((resP5e as any).deletedCount, 1);
  log.push('[PASS] P5. Slot reconcile: unstarted auto-generated live twin does NOT beat the cancelled twin (cancelled slot stays cancelled)');
  const resP5e2 = mergeEntities([liveAuto], [cancelledTwin3], 'lessons');
  const liveP5e2 = resP5e2.merged.filter((m: any) => !m.deleted);
  assert.equal(liveP5e2.length, 1);
  assert.equal((liveP5e2[0] as any).status, 'cancelled');
  assert.equal(resP5e2.merged.some((m: any) => m.id === 'l_auto_g1_2026-12-07_2000' && (m as any).deleted === true), true, 'P5e2: the auto loser is kept as a deleted tombstone (F23)');
  assert.equal((resP5e2 as any).deletedCount, 1);
  log.push('[PASS] P5. Slot reconcile: auto carve-out holds regardless of which side holds the auto twin');

  return { passed, log };
}

const result = runMergeEngineTests();
result.log.forEach(line => console.log(line));
process.exit(result.passed ? 0 : 1);

