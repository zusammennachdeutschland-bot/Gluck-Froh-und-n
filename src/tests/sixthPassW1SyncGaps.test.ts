/**
 * Sixth-pass review 2026-12-07, W1 sync gaps (S1–S6).
 *
 * S1 — pruned-lesson tombstones never propagated: add/setPrunedLessonIds
 *   now dispatch a change event (change-gated, so applying an
 *   already-known set over P2P does not ping-pong the settings record).
 * S2 — homework delete never travelled: deletedHomeworkIds /
 *   revokedShortIds union-merge in mergeTeacherSettings.
 * S3 — course level-unlock store was dead: the module is deleted and
 *   the openCourseLevels DTO field is gone.
 * S4 — mirror provider choice was Firestore-only with a dead
 *   Dailymotion default: default is YouTube (Server 1), 'both' maps to
 *   YouTube, and loadMirrorProvider falls back to the locally cached
 *   (P2P-synced) choice when Firestore is unreachable; Firestore stays
 *   authoritative when readable. saveMirrorProvider caches + notifies.
 * S5 — dispatch/morning/payment "sent" markers were not in P2P:
 *   dispatchedSentState merges in mergeTeacherSettings (newer per key
 *   wins, queue progress unions) and stale per-date keys prune at 90d.
 * S6 — Grain library removals + group-learning records were not in
 *   P2P: removed ids union-merge, learning records merge by id, and
 *   the writers dispatch a change event only on real content change.
 *
 * AppContext wiring (memo fields, version counters, saveMergedData
 * receive path) is React code and is covered by inspection + the
 * merge/event contracts tested here, not by a rendered provider.
 *
 * Run:
 *   NODE_OPTIONS=--max-old-space-size=2048 ./node_modules/.bin/tsx src/tests/sixthPassW1SyncGaps.test.ts
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeTeacherSettings } from '../services/sync/mergeEngine';
import type { TeacherSettingsRecord, GrainGroupLearningRecord } from '../types';
import {
  getPrunedLessonIds,
  addPrunedLessonIds,
  setPrunedLessonIds,
  PRUNED_LESSON_IDS_CHANGED_EVENT
} from '../services/lessonCleanupService';
import {
  DEFAULT_MIRROR_PROVIDER,
  parseMirrorSettings,
  loadMirrorProvider,
  saveMirrorProvider,
  getCachedMirrorProviderLocally,
  cacheMirrorProviderLocally,
  MIRROR_PROVIDER_CHANGED_EVENT,
  MIRROR_PROVIDER_LOCAL_CACHE_KEY
} from '../shared/mirrorSettings';
import { resolveMirrorPrimaryProvider } from '../shared/recordingMirrorCore';
import {
  mergeDispatchedSentState,
  restoreDispatchedSentState,
  collectDispatchedSentState,
  pruneStaleDispatchedSentState
} from '../utils/whatsappQueueUtils';
import {
  loadRemovedGrainLibraryIds,
  addRemovedGrainLibraryIds,
  saveGrainGroupLearningRecords,
  GRAIN_LIBRARY_CHANGED_EVENT
} from '../services/grainService';

// --- storage stubs (installed before any test touches storage) --------
const memoryLocalStorage = new Map<string, string>();
const mockLocalStorage = {
  getItem: (k: string) => (memoryLocalStorage.has(k) ? memoryLocalStorage.get(k)! : null),
  setItem: (k: string, v: string) => {
    memoryLocalStorage.set(k, String(v));
  },
  removeItem: (k: string) => {
    memoryLocalStorage.delete(k);
  },
  clear: () => {
    memoryLocalStorage.clear();
  },
  key: (i: number) => Array.from(memoryLocalStorage.keys())[i] ?? null,
  get length() {
    return memoryLocalStorage.size;
  }
};
(globalThis as any).localStorage = mockLocalStorage;

const eventListeners = new Map<string, Array<(e: any) => void>>();
const eventCounts = new Map<string, number>();
(globalThis as any).window = {
  localStorage: mockLocalStorage,
  addEventListener: (type: string, fn: (e: any) => void) => {
    const list = eventListeners.get(type) || [];
    list.push(fn);
    eventListeners.set(type, list);
  },
  removeEventListener: (type: string, fn: (e: any) => void) => {
    const list = eventListeners.get(type) || [];
    eventListeners.set(
      type,
      list.filter((f) => f !== fn)
    );
  },
  dispatchEvent: (e: any) => {
    eventCounts.set(e.type, (eventCounts.get(e.type) || 0) + 1);
    for (const fn of eventListeners.get(e.type) || []) fn(e);
    return true;
  }
};

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

function baseSettings(overrides: Partial<TeacherSettingsRecord> = {}): TeacherSettingsRecord {
  return {
    id: 'singleton_teacher_settings',
    profile: {} as any,
    updatedAt: 1000,
    originDeviceId: 'dev_a',
    originRevision: 1,
    deleted: false,
    ...overrides
  } as TeacherSettingsRecord;
}

function learningRecord(overrides: Partial<GrainGroupLearningRecord> = {}): GrainGroupLearningRecord {
  return {
    id: 'glr_1',
    grainRecordingId: 'rec_1',
    lessonId: 'l_1',
    groupId: 'g_1',
    studentIds: ['s_1'],
    recordingDate: '2026-12-05',
    recordingDayOfWeek: 6,
    recordingStartTime: '09:00',
    recordingDuration: 60,
    normalizedTitle: 'gruppe a',
    participantSignatures: [],
    matchingEvidence: [],
    teacherConfirmed: true,
    confirmedAt: '2026-12-05T09:00:00.000Z',
    ...overrides
  };
}

async function main(): Promise<void> {
  console.log('================================================================================');
  console.log('SIXTH-PASS W1 SYNC GAPS TEST SUITE (S1–S6)');
  console.log('================================================================================');

  // --- S1: pruned-lesson tombstone change events -----------------------
  await check('S1: addPrunedLessonIds dispatches the change event when the set grows', () => {
    memoryLocalStorage.clear();
    eventCounts.clear();
    setPrunedLessonIds([]);
    eventCounts.clear();
    addPrunedLessonIds(['l_pruned_1']);
    assert.deepEqual(Array.from(getPrunedLessonIds()), ['l_pruned_1']);
    assert.equal(eventCounts.get(PRUNED_LESSON_IDS_CHANGED_EVENT), 1);
  });

  await check('S1: addPrunedLessonIds does NOT dispatch when nothing is new (no P2P ping-pong)', () => {
    eventCounts.clear();
    addPrunedLessonIds(['l_pruned_1']);
    assert.deepEqual(Array.from(getPrunedLessonIds()), ['l_pruned_1']);
    assert.equal(eventCounts.get(PRUNED_LESSON_IDS_CHANGED_EVENT) || 0, 0);
    addPrunedLessonIds(['l_pruned_1', 'l_pruned_2']);
    assert.equal(eventCounts.get(PRUNED_LESSON_IDS_CHANGED_EVENT), 1);
  });

  await check('S1: setPrunedLessonIds dispatches only on a real change', () => {
    eventCounts.clear();
    setPrunedLessonIds(['l_pruned_1', 'l_pruned_2']);
    assert.equal(eventCounts.get(PRUNED_LESSON_IDS_CHANGED_EVENT) || 0, 0);
    setPrunedLessonIds(['l_pruned_1']);
    assert.equal(eventCounts.get(PRUNED_LESSON_IDS_CHANGED_EVENT), 1);
    assert.deepEqual(Array.from(getPrunedLessonIds()), ['l_pruned_1']);
  });

  // --- S2: homework delete tombstones union-merge ----------------------
  await check('S2: mergeTeacherSettings unions deletedHomeworkIds from both sides', () => {
    const merged = mergeTeacherSettings(
      baseSettings({ deletedHomeworkIds: ['hw_a', 'hw_b'] }),
      baseSettings({ updatedAt: 2000, originDeviceId: 'dev_b', deletedHomeworkIds: ['hw_b', 'hw_c'] })
    );
    assert.deepEqual([...(merged.deletedHomeworkIds || [])].sort(), ['hw_a', 'hw_b', 'hw_c']);
  });

  await check('S2: mergeTeacherSettings unions revokedShortIds; absent on both stays undefined', () => {
    const merged = mergeTeacherSettings(
      baseSettings({ revokedShortIds: ['sh_1'] }),
      baseSettings({ updatedAt: 2000, originDeviceId: 'dev_b', revokedShortIds: ['sh_2'] })
    );
    assert.deepEqual([...(merged.revokedShortIds || [])].sort(), ['sh_1', 'sh_2']);
    const neither = mergeTeacherSettings(baseSettings({}), baseSettings({ updatedAt: 2000 }));
    assert.equal(neither.deletedHomeworkIds, undefined);
    assert.equal(neither.revokedShortIds, undefined);
  });

  await check('S2: a local-only tombstone survives a merge with an incoming record that has none', () => {
    const merged = mergeTeacherSettings(
      baseSettings({ deletedHomeworkIds: ['hw_local'] }),
      baseSettings({ updatedAt: 2000, originDeviceId: 'dev_b' })
    );
    assert.deepEqual(merged.deletedHomeworkIds, ['hw_local']);
  });

  // --- S3: dead course level-unlock store is deleted -------------------
  await check('S3: courseLevelUnlocks module file is gone', () => {
    assert.equal(existsSync(join(root, 'src/shared/courseLevelUnlocks.ts')), false);
  });

  await check('S3: openCourseLevels DTO field is gone from parentPortalTypes', () => {
    assert.ok(!read('src/shared/parentPortalTypes.ts').includes('openCourseLevels'));
  });

  await check('S3: importing the deleted module rejects (no stale re-export keeps it alive)', async () => {
    // Specifier built by concatenation on purpose: a literal specifier
    // would fail tsc module resolution at compile time (TS2307) instead
    // of exercising the runtime rejection.
    const deletedModuleSpecifier = '../shared/' + 'courseLevelUnlocks';
    await assert.rejects(import(deletedModuleSpecifier));
  });

  // --- S4: mirror provider default + P2P fallback ----------------------
  await check('S4: DEFAULT_MIRROR_PROVIDER is youtube (Server 1), not the dead Dailymotion', () => {
    assert.equal(DEFAULT_MIRROR_PROVIDER, 'youtube');
  });

  await check('S4: parse falls back to youtube; an explicit dailymotion choice is preserved', () => {
    assert.deepEqual(parseMirrorSettings(null), { provider: 'youtube' });
    assert.deepEqual(parseMirrorSettings({ provider: 'vimeo' }), { provider: 'youtube' });
    assert.deepEqual(parseMirrorSettings({ provider: 'dailymotion' }), { provider: 'dailymotion' });
    assert.deepEqual(parseMirrorSettings({ provider: 'both' }), { provider: 'both' });
  });

  await check("S4: resolveMirrorPrimaryProvider maps 'both'/unknown to youtube, explicit dailymotion stays", () => {
    assert.equal(resolveMirrorPrimaryProvider('youtube'), 'youtube');
    assert.equal(resolveMirrorPrimaryProvider('dailymotion'), 'dailymotion');
    assert.equal(resolveMirrorPrimaryProvider('both'), 'youtube');
    assert.equal(resolveMirrorPrimaryProvider(undefined), 'youtube');
    assert.equal(resolveMirrorPrimaryProvider('vimeo'), 'youtube');
  });

  await check('S4: load falls back to the locally cached (P2P-synced) provider when Firestore fails', async () => {
    memoryLocalStorage.clear();
    assert.deepEqual(
      await loadMirrorProvider(async () => {
        throw new Error('permission-denied');
      }),
      { provider: 'youtube' }
    );
    cacheMirrorProviderLocally('dailymotion');
    assert.equal(getCachedMirrorProviderLocally(), 'dailymotion');
    assert.deepEqual(
      await loadMirrorProvider(async () => {
        throw new Error('permission-denied');
      }),
      { provider: 'dailymotion' }
    );
    // Missing doc also falls back to the cache.
    assert.deepEqual(await loadMirrorProvider(async () => null), { provider: 'dailymotion' });
  });

  await check('S4: a readable Firestore doc stays authoritative over the cache', async () => {
    cacheMirrorProviderLocally('youtube');
    assert.deepEqual(
      await loadMirrorProvider(async () => ({ provider: 'dailymotion', dailymotionPlayerId: 'x9' })),
      { provider: 'dailymotion', dailymotionPlayerId: 'x9' }
    );
  });

  await check('S4: saveMirrorProvider caches locally + notifies; a failed write caches nothing', async () => {
    memoryLocalStorage.clear();
    eventCounts.clear();
    await saveMirrorProvider('youtube', {
      ownerUid: 'uid-1',
      updatedAt: 'TS',
      writeDoc: async () => {}
    });
    assert.equal(mockLocalStorage.getItem(MIRROR_PROVIDER_LOCAL_CACHE_KEY), 'youtube');
    assert.equal(eventCounts.get(MIRROR_PROVIDER_CHANGED_EVENT), 1);
    await assert.rejects(
      saveMirrorProvider('dailymotion', {
        ownerUid: 'uid-1',
        updatedAt: 'TS',
        writeDoc: async () => {
          throw new Error('unavailable');
        }
      }),
      /unavailable/
    );
    assert.equal(mockLocalStorage.getItem(MIRROR_PROVIDER_LOCAL_CACHE_KEY), 'youtube');
    assert.equal(eventCounts.get(MIRROR_PROVIDER_CHANGED_EVENT), 1);
  });

  await check('S4: mergeTeacherSettings carries mirrorProvider winner-takes-all by updatedAt', () => {
    const merged = mergeTeacherSettings(
      baseSettings({ mirrorProvider: 'youtube' }),
      baseSettings({ updatedAt: 2000, originDeviceId: 'dev_b', mirrorProvider: 'dailymotion' })
    );
    assert.equal(merged.mirrorProvider, 'dailymotion');
    const mergedBack = mergeTeacherSettings(
      baseSettings({ updatedAt: 2000, originDeviceId: 'dev_b', mirrorProvider: 'dailymotion' }),
      baseSettings({ mirrorProvider: 'youtube' })
    );
    assert.equal(mergedBack.mirrorProvider, 'dailymotion');
  });

  // --- S5: dispatched sent-state merges + prunes -----------------------
  await check('S5: mergeTeacherSettings unions dispatchedSentState keys (newer per-key wins)', () => {
    const local = baseSettings({
      dispatchedSentState: {
        'gluck_date_dispatched_2026-12-05': JSON.stringify({ s1: { timestamp: 1000, time: '09:00' } }),
        'gluck_morning_date_2026-12-05': JSON.stringify({ p1: { timestamp: 1000, time: '08:00' } })
      }
    });
    const incoming = baseSettings({
      updatedAt: 2000,
      originDeviceId: 'dev_b',
      dispatchedSentState: {
        'gluck_date_dispatched_2026-12-05': JSON.stringify({ s1: { timestamp: 2000, time: '09:30' }, s2: { timestamp: 2000, time: '09:30' } }),
        'gluck_payment_reminder_2026-12-05': JSON.stringify({ c1: { timestamp: 2000, time: '12:00' } })
      }
    });
    const merged = mergeTeacherSettings(local, incoming);
    const state = merged.dispatchedSentState || {};
    assert.deepEqual(Object.keys(state).sort(), [
      'gluck_date_dispatched_2026-12-05',
      'gluck_morning_date_2026-12-05',
      'gluck_payment_reminder_2026-12-05'
    ]);
    const dateMap = JSON.parse(state['gluck_date_dispatched_2026-12-05']);
    assert.equal(dateMap.s1.timestamp, 2000, 'newer per-entry record wins');
    assert.equal(dateMap.s2.timestamp, 2000, 'incoming-only entry is kept');
  });

  await check('S5: mergeTeacherSettings unions queue progress sent lists', () => {
    const merged = mergeTeacherSettings(
      baseSettings({
        dispatchedSentState: {
          gluck_queue_l1: JSON.stringify({ sentStudentIds: ['s1'], skippedStudentIds: [], timestamps: {} })
        }
      }),
      baseSettings({
        updatedAt: 2000,
        originDeviceId: 'dev_b',
        dispatchedSentState: {
          gluck_queue_l1: JSON.stringify({ sentStudentIds: ['s2'], skippedStudentIds: ['s3'], timestamps: {} })
        }
      })
    );
    const q = JSON.parse((merged.dispatchedSentState || {}).gluck_queue_l1);
    assert.deepEqual([...q.sentStudentIds].sort(), ['s1', 's2']);
    assert.deepEqual(q.skippedStudentIds, ['s3']);
  });

  await check('S5: restoreDispatchedSentState applies incoming keys; prune drops >90d per-date keys', () => {
    memoryLocalStorage.clear();
    const written = restoreDispatchedSentState({
      'gluck_date_dispatched_2026-12-05': JSON.stringify({ s1: { timestamp: 1000, time: '09:00' } })
    });
    assert.deepEqual(written, ['gluck_date_dispatched_2026-12-05']);
    assert.deepEqual(Object.keys(collectDispatchedSentState()), ['gluck_date_dispatched_2026-12-05']);
    // Stale per-date keys (older than 90 days before 2026-12-07) prune;
    // today's key survives.
    mockLocalStorage.setItem(
      'gluck_date_dispatched_2026-08-01',
      JSON.stringify({ s9: { timestamp: 1000, time: '09:00' } })
    );
    mockLocalStorage.setItem(
      'gluck_morning_date_2026-08-01',
      JSON.stringify({ p9: { timestamp: 1000, time: '08:00' } })
    );
    const pruned = pruneStaleDispatchedSentState(90, new Date('2026-12-07T12:00:00'));
    assert.deepEqual([...pruned.removedKeys].sort(), [
      'gluck_date_dispatched_2026-08-01',
      'gluck_morning_date_2026-08-01'
    ]);
    assert.equal(mockLocalStorage.getItem('gluck_date_dispatched_2026-12-05') !== null, true);
  });

  // --- S6: Grain library removals + group-learning records ------------
  await check('S6: mergeTeacherSettings unions grainRemovedLibraryIds from both sides', () => {
    const merged = mergeTeacherSettings(
      baseSettings({ grainRemovedLibraryIds: ['rec_a'] }),
      baseSettings({ updatedAt: 2000, originDeviceId: 'dev_b', grainRemovedLibraryIds: ['rec_b'] })
    );
    assert.deepEqual([...(merged.grainRemovedLibraryIds || [])].sort(), ['rec_a', 'rec_b']);
  });

  await check('S6: mergeTeacherSettings merges grainGroupLearningRecords by id', () => {
    const merged = mergeTeacherSettings(
      baseSettings({ grainGroupLearningRecords: [learningRecord({ id: 'glr_1', normalizedTitle: 'local title' })] }),
      baseSettings({
        updatedAt: 2000,
        originDeviceId: 'dev_b',
        grainGroupLearningRecords: [
          learningRecord({ id: 'glr_1', normalizedTitle: 'remote title' }),
          learningRecord({ id: 'glr_2', grainRecordingId: 'rec_2', lessonId: 'l_2', groupId: 'g_2' })
        ]
      })
    );
    const byId = new Map((merged.grainGroupLearningRecords || []).map((r) => [r.id, r]));
    assert.equal(byId.size, 2);
    assert.equal(byId.get('glr_1')?.normalizedTitle, 'remote title');
    assert.equal(byId.get('glr_2')?.grainRecordingId, 'rec_2');
  });

  await check('S6: addRemovedGrainLibraryIds unions + reports growth; event fires only on growth', () => {
    memoryLocalStorage.clear();
    eventCounts.clear();
    saveGrainGroupLearningRecords([]);
    eventCounts.clear();
    assert.equal(addRemovedGrainLibraryIds(['rec_x']), true);
    assert.equal(eventCounts.get(GRAIN_LIBRARY_CHANGED_EVENT), 1);
    assert.deepEqual(loadRemovedGrainLibraryIds(), ['rec_x']);
    assert.equal(addRemovedGrainLibraryIds(['rec_x']), false);
    assert.equal(eventCounts.get(GRAIN_LIBRARY_CHANGED_EVENT), 1);
    assert.equal(addRemovedGrainLibraryIds(['rec_y', 'rec_x']), true);
    assert.deepEqual([...loadRemovedGrainLibraryIds()].sort(), ['rec_x', 'rec_y']);
  });

  await check('S6: saveGrainGroupLearningRecords dispatches only on a real content change', () => {
    memoryLocalStorage.clear();
    eventCounts.clear();
    saveGrainGroupLearningRecords([learningRecord()]);
    assert.equal(eventCounts.get(GRAIN_LIBRARY_CHANGED_EVENT), 1);
    saveGrainGroupLearningRecords([learningRecord()]);
    assert.equal(eventCounts.get(GRAIN_LIBRARY_CHANGED_EVENT), 1, 'identical re-save must not re-bump');
    saveGrainGroupLearningRecords([learningRecord({ normalizedTitle: 'renamed group' })]);
    assert.equal(eventCounts.get(GRAIN_LIBRARY_CHANGED_EVENT), 2);
  });

  await check('S6: mergeDispatchedSentState ignores non-sent keys (defence in depth for the settings field)', () => {
    const merged = mergeDispatchedSentState(
      { 'gluck_dispatched_student_s1_2026-12-05': JSON.stringify({ timestamp: 5 }), evil_key: '{"x":1}' } as any,
      {}
    );
    assert.equal('evil_key' in merged, false);
    assert.equal('gluck_dispatched_student_s1_2026-12-05' in merged, true);
  });

  console.log(`\n🎉 ALL SIXTH-PASS W1 SYNC GAP TESTS PASSED (${passed} checks)!`);
}

main().catch((err) => {
  console.error('❌ Sixth-Pass W1 Sync Gap Test Failed:', err);
  process.exit(1);
});
