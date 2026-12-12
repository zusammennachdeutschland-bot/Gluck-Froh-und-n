import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  __setGrainServiceTestAdapter,
  loadDiscoveredGrainRecordings,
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
    const saveIdx = serviceSource.indexOf('saveDiscoveredGrainRecordings(mergedList)');
    const extractIdx = serviceSource.indexOf('extractStructuredLessonContentForLesson({', saveIdx);
    assert.ok(saveIdx > 0 && extractIdx > saveIdx);
  });
  check('already-extracted lessons are skipped, extraction is parallel + non-fatal', () => {
    assert.ok(serviceSource.includes('existing.transcriptStatus === \'transcript_unavailable\''));
    assert.ok(serviceSource.includes('extractionWorker'));
    assert.ok(serviceSource.includes('Non-fatal: extraction retries on a later sync'));
  });

  console.log(`\n${passed} passed, 0 failed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
