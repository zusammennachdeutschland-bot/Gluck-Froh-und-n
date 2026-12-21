import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  __setGrainServiceTestAdapter,
  loadDiscoveredGrainRecordings,
  __resetGrainDiscoveredMemoryForTesting,
  saveDiscoveredGrainRecordings,
  syncGrainRecordingsIncrementally
} from '../services/grainService';
import { buildGrainLibraryEntries } from '../services/grainRecordingStatus';

// Grain recent-missing + slow sync (2026-12-12, Abdo screenshots 07:53 +
// 08:49 EET: top card "Nour und Linda, 06. Dez. 2026", Thursday Dec 10 and
// Friday Dec 11 lessons absent, Alle 81 / 118 Sitzungen frozen across
// syncs; "لسا البرنامج مش بيجيب المحاضرات" + "و بقاله كتير بيعمل مزامنة").
// Record: ~/workspace/review/grain-recent-missing-2026-12-12.md
//
// Root causes fixed in syncGrainRecordingsIncrementally:
//  1. First-page rejection dropped the date filter entirely → unfiltered
//     oldest-first sweep capped at 20 pages; recent recordings past the
//     cap never arrived and every sync re-paged the whole history.
//     Now: full → filter-only → minimal ladder, filter surrendered last.
//  2. Only {recordings, cursor} was read; {data, next_cursor} yielded
//     zero fetched while lastSuccessfulSyncAt advanced.
//  3. The store save sat AFTER sequential per-lesson extraction
//     (transcript+details re-downloaded for every lesson in the window,
//     every sync): slow, and an interrupted sync lost all fetched
//     recordings. Now: persist first, skip already-extracted lessons,
//     extract 3-wide, per-lesson failures non-fatal.

console.log('--- Running Grain Recent-Missing / Sync Perf Tests ---');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

const rec = (id: string, start: string) => ({
  id,
  title: `Lesson ${id}`,
  start_datetime: start,
  end_datetime: start,
  duration_seconds: 2400,
  url: `https://grain.com/share/recording/${id}`,
  source: 'zoom'
});

const DEC6 = rec('rec_dec6', '2026-12-06T19:30:00.000Z');
const DEC10 = rec('rec_dec10', '2026-12-10T15:30:00.000Z');
const DEC11 = rec('rec_dec11', '2026-12-11T07:00:00.000Z');

const adapterBase = {
  runtime: 'electron',
  secureStorageAvailable: true,
  getStatus: async () => ({ supported: true, secureStorageAvailable: true, hasToken: true, maskedToken: 'grain_pat_••••••••7890' }),
  saveToken: async () => ({ saved: true, hasToken: true, maskedToken: 'grain_pat_••••••••7890', secureStorageAvailable: true }),
  disconnect: async () => ({ disconnected: true, hasToken: false })
};

async function main(): Promise<void> {
  // --- 1. Include rejected → filter kept, Thu/Fri arrive, newest first
  const seenPayloads: any[] = [];
  __setGrainServiceTestAdapter({
    ...adapterBase,
    executeOperation: async ({ operation, payload }: any) => {
      if (operation !== 'list_recordings') {
        return { httpStatus: 404, bodyText: JSON.stringify({ error: 'not_found' }) };
      }
      seenPayloads.push(payload);
      if (payload?.include) {
        return { httpStatus: 400, bodyText: JSON.stringify({ error: 'include not allowed' }) };
      }
      // Filtered window, oldest-first, two pages via cursor.
      if (!payload?.cursor) {
        return { httpStatus: 200, bodyText: JSON.stringify({ recordings: [DEC6, DEC10], cursor: 'page2' }) };
      }
      return { httpStatus: 200, bodyText: JSON.stringify({ recordings: [DEC11], cursor: null }) };
    }
  } as any);
  saveDiscoveredGrainRecordings([]);

  const result = await syncGrainRecordingsIncrementally({
    lessons: [],
    groups: [],
    students: [],
    afterDatetime: '2026-12-05T00:00:00.000Z'
  });

  check('sync succeeds via filter-only fallback', () => {
    assert.equal(result.success, true);
  });
  check('fallback kept the date filter (never dropped to unfiltered)', () => {
    assert.ok(seenPayloads.length >= 2);
    assert.ok(seenPayloads[1]?.filter?.after_datetime, 'second request must keep after_datetime');
    assert.equal(seenPayloads[1]?.include, undefined);
  });
  check('Thu Dec 10 + Fri Dec 11 fetched, newest-first above Dec 6', () => {
    assert.deepEqual(
      result.recordings.map((r) => r.id),
      ['rec_dec11', 'rec_dec10', 'rec_dec6']
    );
    assert.equal(result.newCount, 3);
  });
  check('fetched recordings persisted to the store', () => {
    const stored = loadDiscoveredGrainRecordings({ includeRemoved: true });
    assert.deepEqual(stored.map((r) => r.id).sort(), ['rec_dec10', 'rec_dec11', 'rec_dec6']);
  });
  check('library entries sort newest first (Dec 11 top, not Dec 6)', () => {
    const entries = buildGrainLibraryEntries({
      recordings: loadDiscoveredGrainRecordings({ includeRemoved: true }),
      lessons: [],
      groups: []
    });
    assert.equal(entries[0]?.startDatetime?.slice(0, 10), '2026-12-11');
    assert.equal(entries[entries.length - 1]?.startDatetime?.slice(0, 10), '2026-12-06');
  });

  // --- 2. {data, next_cursor} shape tolerated
  __setGrainServiceTestAdapter({
    ...adapterBase,
    executeOperation: async ({ operation, payload }: any) => {
      if (operation !== 'list_recordings') {
        return { httpStatus: 404, bodyText: JSON.stringify({ error: 'not_found' }) };
      }
      if (!payload?.cursor) {
        return { httpStatus: 200, bodyText: JSON.stringify({ data: [DEC6, DEC10], next_cursor: 'p2' }) };
      }
      return { httpStatus: 200, bodyText: JSON.stringify({ data: [DEC11], next_cursor: null }) };
    }
  } as any);
  saveDiscoveredGrainRecordings([]);

  const result2 = await syncGrainRecordingsIncrementally({
    lessons: [],
    groups: [],
    students: [],
    afterDatetime: '2026-12-05T00:00:00.000Z'
  });
  check('{data, next_cursor} shape fetched across pages, newest first', () => {
    assert.equal(result2.success, true);
    assert.deepEqual(
      result2.recordings.map((r) => r.id),
      ['rec_dec11', 'rec_dec10', 'rec_dec6']
    );
    assert.equal(result2.newCount, 3);
  });

  // --- 3. Persist-before-extraction + skip-extracted pins
  const serviceSource = readFileSync(
    new URL('../services/grainService.ts', import.meta.url),
    'utf8'
  );
  check('store save precedes extraction loop in sync', () => {
    const saveIdx = serviceSource.indexOf('await saveDiscoveredGrainRecordingsAsync(mergedList)');
    const extractIdx = serviceSource.indexOf('extractStructuredLessonContentForLesson({', saveIdx);
    assert.ok(saveIdx > 0 && extractIdx > saveIdx);
  });
  check('already-extracted lessons are skipped, extraction is parallel + non-fatal', () => {
    assert.ok(serviceSource.includes('existing.transcriptStatus === \'transcript_unavailable\''));
    assert.ok(serviceSource.includes('extractionWorker'));
    assert.ok(serviceSource.includes('Non-fatal: extraction retries on a later sync'));
  });

  // --- 4. Round 2 (2026-12-12 09:28 EET screenshot): 141 synced /
  // 34 new, yet library frozen at 118 sessions / 81 cards, top Dec 6.
  // The fetch worked; the store SAVE silently failed on localStorage
  // quota (catch swallowed it) and the toast did arithmetic on two
  // different sets (result 141 vs cards 81 = false "60 merged").
  // Exact-numbers simulation with a quota-capped localStorage.
  const quotaStore = new Map<string, string>();
  const QUOTA_CAP = 205000;
  const quotaLs = {
    getItem: (k: string) => (quotaStore.has(k) ? quotaStore.get(k)! : null),
    setItem: (k: string, v: string) => {
      const next = new Map(quotaStore);
      next.set(k, v);
      const total = [...next.entries()].reduce((a, [kk, vv]) => a + kk.length + vv.length, 0);
      if (total > QUOTA_CAP) {
        const e: any = new Error('quota exceeded');
        e.name = 'QuotaExceededError';
        e.code = 22;
        throw e;
      }
      quotaStore.set(k, v);
    },
    removeItem: (k: string) => {
      quotaStore.delete(k);
    }
  };
  (globalThis as any).window = globalThis;
  (globalThis as any).localStorage = quotaLs;

  const heavy = (r: any) => ({
    ...r,
    aiSummaryExcerpt: 'x'.repeat(450),
    participantNames: ['Abdul-rahman Ghareeb', 'Adam', 'Saif', 'Jahia', 'Farida'],
    matchReasons: ['Zoom Meeting ID matched app-created session link (12345678901)', 'Recording start within tolerance', 'Standardized title matched'],
    evidence: { lessonDateMatch: true, recordingDateLocal: r.startDatetime.slice(0, 10), recordingStartTimeLocal: '09:00', timeDeltaMinutes: 2, withinTimeWindow: true, zoomLinkStatus: 'verified_match', durationMinutesRecording: 40, durationMinutesLesson: 60, durationDiffMinutes: 20, secondaryTitleMatched: true, secondaryParticipantsMatchedCount: 4, reasons: ['Zoom matched', 'Title matched', 'Participants matched'] },
    candidates: [1, 2, 3].map((j) => ({ lessonId: 'lesson_' + j, groupId: 'group_' + j, confidenceScore: 80 - j, matchTier: 'zoom_meeting_id', canAutoAssign: j === 1, evidence: { lessonDateMatch: true, recordingDateLocal: '2026-12-11', recordingStartTimeLocal: '09:00', timeDeltaMinutes: j, withinTimeWindow: true, zoomLinkStatus: 'verified_match', durationMinutesRecording: 40, durationMinutesLesson: 60, durationDiffMinutes: 20, secondaryTitleMatched: true, secondaryParticipantsMatchedCount: 4, reasons: ['Zoom Meeting ID matched app-created session link', 'Standardized title matched', 'Participant names matched'] } }))
  });
  const oldStore: any[] = [];
  for (let i = 0; i < 37; i++) {
    const day = i === 0 ? '2026-12-06' : `2026-11-${String(28 - (i % 20)).padStart(2, '0')}`;
    oldStore.push(heavy({ id: `old_p1_${i}`, title: i === 0 ? 'Nour und Linda' : `Group ${i}`, startDatetime: `${day}T19:30:00.000Z`, durationSeconds: 1920, durationMinutes: 32, recordingUrl: `https://grain.com/share/recording/old_p1_${i}`, sourcePlatform: 'zoom', matchStatus: 'automatically_matched', confidenceScore: 90, detectedPartSlot: 'part1', pairedRecordingId: `old_p2_${i}`, lastSyncedAt: '2026-12-11T00:00:00.000Z' }));
    oldStore.push(heavy({ id: `old_p2_${i}`, title: `Group ${i}`, startDatetime: `${day}T20:11:00.000Z`, durationSeconds: 1200, durationMinutes: 20, recordingUrl: `https://grain.com/share/recording/old_p2_${i}`, sourcePlatform: 'zoom', matchStatus: 'automatically_matched', confidenceScore: 90, detectedPartSlot: 'part2', pairedRecordingId: `old_p1_${i}`, lastSyncedAt: '2026-12-11T00:00:00.000Z' }));
  }
  for (let i = 0; i < 44; i++) {
    oldStore.push(heavy({ id: `old_s_${i}`, title: `Solo ${i}`, startDatetime: `2026-11-${String(27 - (i % 20)).padStart(2, '0')}T10:00:00.000Z`, durationSeconds: 2400, durationMinutes: 40, recordingUrl: `https://grain.com/share/recording/old_s_${i}`, sourcePlatform: 'zoom', matchStatus: 'automatically_matched', confidenceScore: 90, lastSyncedAt: '2026-12-11T00:00:00.000Z' }));
  }
  quotaStore.set('glueck_grain_discovered_recordings_v1', JSON.stringify(oldStore));
  const removedIds = Array.from({ length: 11 }, (_, i) => `removed_${i}`);
  quotaStore.set('glueck_grain_removed_library_ids_v1', JSON.stringify(removedIds));

  const fetched34: any[] = [];
  for (let i = 0; i < 23; i++) {
    const day = i < 11 ? '2026-12-10' : '2026-12-11';
    fetched34.push({ id: `new_${i}`, title: `Lesson new ${i}`, start_datetime: `${day}T${String(6 + (i % 12)).padStart(2, '0')}:00:00.000Z`, duration_seconds: 2400, url: `https://grain.com/share/recording/new_${i}`, source: 'zoom', participants: [{ name: 'Abdul-rahman Ghareeb' }, { name: 'Adam' }], ai_summary: 'x'.repeat(600) });
  }
  for (const id of removedIds) {
    fetched34.push({ id, title: 'Removed again', start_datetime: '2026-12-11T20:00:00.000Z', duration_seconds: 2400, url: `https://grain.com/share/recording/${id}`, source: 'zoom' });
  }
  __setGrainServiceTestAdapter({
    ...adapterBase,
    executeOperation: async ({ operation }: any) =>
      operation === 'list_recordings'
        ? { httpStatus: 200, bodyText: JSON.stringify({ recordings: fetched34, cursor: null }) }
        : { httpStatus: 404, bodyText: JSON.stringify({ error: 'not_found' }) }
  } as any);

  // Restart simulation: seeded localStorage is the pre-sync store.
  __resetGrainDiscoveredMemoryForTesting();
  const beforeLib = loadDiscoveredGrainRecordings();
  const beforeEntries = buildGrainLibraryEntries({ recordings: beforeLib, lessons: [], groups: [] });
  check('pre-sync library is the frozen screenshot state (118 / 81 / Dec 6 top)', () => {
    assert.equal(beforeLib.length, 118);
    assert.equal(beforeEntries.length, 81);
    assert.equal(beforeEntries[0]?.startDatetime?.slice(0, 10), '2026-12-06');
  });

  const result3 = await syncGrainRecordingsIncrementally({
    lessons: [],
    groups: [],
    students: [],
    afterDatetime: '2026-12-05T00:00:00.000Z',
    autoExtractContent: false
  });
  check('sync reports the screenshot numbers (141 recordings, 34 new)', () => {
    assert.equal(result3.success, true);
    assert.equal(result3.recordings.length, 141);
    assert.equal(result3.newCount, 34);
  });
  const afterLib = loadDiscoveredGrainRecordings();
  const afterEntries = buildGrainLibraryEntries({
    recordings: afterLib,
    lessons: [],
    groups: [],
    mergeParts: false
  });
  check('quota-slimmed save lands: library = 141 rows, Dec 11 on top', () => {
    assert.equal(afterLib.length, 141);
    assert.equal(afterEntries.length, 141);
    assert.equal(afterEntries[0]?.startDatetime?.slice(0, 10), '2026-12-11');
  });

  // --- 5. Unmerged rows + stale-pairing guard (Abdo: cards merging
  // whole lessons, not just parts; Teil 1/2 separate rows)
  const pairRecs: any[] = [
    heavy({ id: 'dec6_p1', title: 'Nour und Linda', startDatetime: '2026-12-06T19:30:00.000Z', durationSeconds: 1920, durationMinutes: 32, recordingUrl: 'https://grain.com/share/recording/dec6_p1', sourcePlatform: 'zoom', matchStatus: 'automatically_matched', confidenceScore: 90, detectedPartSlot: 'part1', pairedRecordingId: 'dec11_p1', lastSyncedAt: '2026-12-12T00:00:00.000Z' }),
    heavy({ id: 'dec11_p1', title: 'Nour und Linda', startDatetime: '2026-12-11T19:30:00.000Z', durationSeconds: 1920, durationMinutes: 32, recordingUrl: 'https://grain.com/share/recording/dec11_p1', sourcePlatform: 'zoom', matchStatus: 'automatically_matched', confidenceScore: 90, detectedPartSlot: 'part1', lastSyncedAt: '2026-12-12T00:00:00.000Z' }),
    heavy({ id: 'dec11_p2', title: 'Nour und Linda', startDatetime: '2026-12-11T20:11:00.000Z', durationSeconds: 1200, durationMinutes: 20, recordingUrl: 'https://grain.com/share/recording/dec11_p2', sourcePlatform: 'zoom', matchStatus: 'automatically_matched', confidenceScore: 90, detectedPartSlot: 'part2', pairedRecordingId: 'dec11_p1', lastSyncedAt: '2026-12-12T00:00:00.000Z' })
  ];
  check('stale pairedRecordingId across days never swallows a lesson', () => {
    const merged = buildGrainLibraryEntries({ recordings: pairRecs, lessons: [], groups: [] });
    assert.equal(merged.length, 3);
    assert.equal(merged[0]?.startDatetime?.slice(0, 10), '2026-12-11');
  });
  check('unmerged list: Teil 1 and Teil 2 are separate labelled rows', () => {
    const rows = buildGrainLibraryEntries({ recordings: pairRecs, lessons: [], groups: [], mergeParts: false });
    assert.equal(rows.length, 3);
    assert.deepEqual(rows.map((r) => r.segments[0]?.slot), ['part2', 'part1', 'part1']);
    assert.ok(rows.every((r) => r.segmentCount === 1));
  });

  // --- 6. Concurrent syncs serialize (auto-sync on open + manual tap
  // must not overwrite each other from stale snapshots)
  let activeFetches = 0;
  let maxActiveFetches = 0;
  __setGrainServiceTestAdapter({
    ...adapterBase,
    executeOperation: async ({ operation }: any) => {
      if (operation !== 'list_recordings') {
        return { httpStatus: 404, bodyText: JSON.stringify({ error: 'not_found' }) };
      }
      activeFetches++;
      maxActiveFetches = Math.max(maxActiveFetches, activeFetches);
      await new Promise((r) => setTimeout(r, 30));
      activeFetches--;
      return { httpStatus: 200, bodyText: JSON.stringify({ recordings: [DEC11], cursor: null }) };
    }
  } as any);
  const [concA, concB] = await Promise.all([
    syncGrainRecordingsIncrementally({ lessons: [], groups: [], students: [], afterDatetime: '2026-12-05T00:00:00.000Z', autoExtractContent: false }),
    syncGrainRecordingsIncrementally({ lessons: [], groups: [], students: [], afterDatetime: '2026-12-05T00:00:00.000Z', autoExtractContent: false })
  ]);
  check('concurrent syncs run one at a time, both succeed', () => {
    assert.equal(maxActiveFetches, 1);
    assert.equal(concA.success, true);
    assert.equal(concB.success, true);
  });

  console.log(`\n${passed} passed, 0 failed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
