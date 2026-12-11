import assert from 'node:assert/strict';
import {
  buildGrainLibraryEntries,
  computeGrainLibraryStats,
  filterGrainLibraryEntries,
  reconcileGrainSyncCounts
} from '../services/grainRecordingStatus';
import {
  saveDiscoveredGrainRecordings,
  loadDiscoveredGrainRecordings,
  removeGrainRecordingFromLocalLibrary,
  restoreRemovedGrainLibraryEntries
} from '../services/grainService';

// 2026-12-11 filter fix (Abdo: "أنا عايز الفلترة دي تتظبط").
// Record: ~/workspace/review/grain-recordings-order-2026-12-11.md
// (17:10 EET update) + ~/workspace/review/grain-library-filter-fix-2026-12-11.md
//
// Defects fixed:
//  1. Tab counts did not partition Alle: stats.processing ALSO counted
//     pending-Part-2 entries, while the Aktiv filter excluded them —
//     Aktiv showed 48 but tapped open to 34. Tabs must sum to Alle and
//     every tab count must equal what its filter shows.
//  2. The sync toast reported Grain SESSION count ("149 synchronisiert")
//     while the page counts ENTRY cards (96 — Part 2 sessions merge
//     under Part-1 cards), so Abdo read 149 as recordings missing from
//     the page. reconcileGrainSyncCounts() is what the honest toast is
//     built from: sessions − entries = Part-2 sessions merged, nothing lost.
//  3. Date filter matched the UTC date inside the ISO string, so a 00:30
//     Cairo recording appeared under the previous day's filter.
//  4. "Restore hidden recordings" reported the WHOLE store size (133)
//     instead of how many were actually hidden.

if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = globalThis;
}
if (typeof (globalThis as any).localStorage === 'undefined') {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    }
  };
}

function toLocalIso(year: number, month: number, day: number, hour: number, minute: number): string {
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString();
}

const group: any = {
  id: 'g1',
  name: 'Adam Group',
  grade: 'Grade 4',
  type: 'online',
  lessonDurationMinutes: 60
};

function lessonBase(id: string, date: string): any {
  return {
    id,
    groupId: 'g1',
    groupName: 'Adam Group',
    title: 'Adam Group',
    date,
    time: '09:00',
    durationMinutes: 60,
    status: 'completed',
    type: 'online'
  };
}

function rec(id: string, start: string, durMin: number, matchStatus: string, extra: any = {}): any {
  return {
    id,
    title: `Rec ${id}`,
    startDatetime: start,
    durationSeconds: durMin * 60,
    durationMinutes: durMin,
    recordingUrl: `https://grain.com/share/recording/${id}`,
    sourcePlatform: 'zoom',
    matchStatus,
    candidates: [],
    workflowStatuses: [],
    lastSyncedAt: '2026-12-11T10:00:00.000Z',
    ...extra
  };
}

async function runTests() {
  console.log('Running Grain Library Filter Fix Tests (2026-12-11)...');
  let passed = 0;

  // --- Test 1: tabs partition Alle; every tab count == its filter length ---
  {
    const lesson1 = lessonBase('les1', '2026-12-11');
    const lessonDone = {
      ...lessonBase('les2', '2026-12-10'),
      grainMeta: {
        source: 'grain',
        matchingStatus: 'confirmed',
        confirmedLessonId: 'les2',
        lastSyncedAt: '2026-12-10T10:00:00.000Z',
        recordingId: 'rec_done',
        recordingTitle: 'x',
        startTimestamp: '2026-12-10T07:00:00.000Z',
        durationMinutes: 58,
        recordingUrl: 'https://grain.com/share/recording/rec_done',
        extractedLessonContent: {
          themaDerStunde: 'Thema',
          behandelteInhalte: ['Dialog'],
          neueWoerterUndRedemittel: [],
          grammatik: [],
          beispiele: [],
          uebungenUndAktivitaeten: [],
          offenePunkte: [],
          formattedLessonSummaryDe: 'Thema',
          sourceRecordingIds: ['rec_done'],
          partCount: 1,
          sourceContentFingerprint: 'fp',
          extractedAt: '2026-12-10T10:00:00.000Z',
          origin: 'grain_transcript_and_notes',
          sourceKinds: ['transcript', 'ai_notes'],
          transcriptStatus: 'complete'
        }
      }
    };
    const cancelledLesson = { ...lessonBase('les_cancelled', '2026-12-09'), status: 'cancelled' };
    const recordings = [
      // pending Part 2 (recognized, 40 min, 60-min lesson, no Part 2 yet)
      rec('rec_p2wait', '2026-12-11T07:00:00.000Z', 40, 'already_linked', {
        confirmedLessonId: 'les1',
        matchedGroupId: 'g1'
      }),
      // received (linked, but its lesson is not in the list)
      rec('rec_recv', '2026-12-11T06:00:00.000Z', 30, 'already_linked', {
        confirmedLessonId: 'les_gone',
        matchedGroupId: 'g1'
      }),
      rec('rec_done', '2026-12-10T07:00:00.000Z', 58, 'already_linked', {
        confirmedLessonId: 'les2',
        matchedGroupId: 'g1'
      }),
      rec('rec_review', '2026-12-09T07:00:00.000Z', 25, 'unmatched'),
      // cancelled-tied: must surface in Prüfen, never vanish (2026-12-11 fix)
      rec('rec_cancelled', '2026-12-09T06:00:00.000Z', 30, 'unmatched', {
        cancelledLessonId: 'les_cancelled'
      }),
      rec('rec_fail', '2026-12-08T07:00:00.000Z', 20, 'inaccessible', { recordingUrl: '' })
    ];
    const entries = buildGrainLibraryEntries({
      recordings,
      lessons: [lesson1, lessonDone, cancelledLesson],
      groups: [group],
      weeklySessions: [],
      zoomHistory: []
    });
    assert.equal(entries.length, 6, 'all six sessions become entries');
    const byId = new Map(entries.map((e) => [e.id, e]));
    assert.equal(byId.get('rec_p2wait')!.lifecycleStatus, 'pending_part2');
    assert.equal(byId.get('rec_recv')!.lifecycleStatus, 'received');
    assert.equal(byId.get('rec_done')!.lifecycleStatus, 'lesson_extraction_completed');
    assert.equal(byId.get('rec_review')!.lifecycleStatus, 'review_required');
    assert.equal(byId.get('rec_cancelled')!.lifecycleStatus, 'review_required');
    assert.equal(byId.get('rec_fail')!.lifecycleStatus, 'processing_failed');

    const stats = computeGrainLibraryStats(entries);
    assert.equal(stats.total, 6, 'Alle = 6');
    assert.equal(stats.processing, 1, 'Aktiv counts ONLY received/processing (not pending Part 2)');
    assert.equal(stats.pendingPart2, 1, 'Teil-2-ausstehend counts the waiting entry');
    assert.equal(stats.completed, 1);
    assert.equal(stats.reviewRequired, 2, 'unmatched + cancelled-tied both in Prüfen');
    assert.equal(stats.failed, 1);
    assert.equal(
      stats.processing + stats.completed + stats.pendingPart2 + stats.reviewRequired + stats.failed,
      stats.total,
      'tabs must partition Alle exactly (was 7 vs 6 before the fix)'
    );
    // Every tab count must equal what its filter actually shows.
    assert.equal(filterGrainLibraryEntries(entries, { statusFilter: 'processing' }).length, stats.processing);
    assert.equal(filterGrainLibraryEntries(entries, { statusFilter: 'completed' }).length, stats.completed);
    assert.equal(filterGrainLibraryEntries(entries, { statusFilter: 'pending_part2' }).length, stats.pendingPart2);
    assert.equal(filterGrainLibraryEntries(entries, { statusFilter: 'review_required' }).length, stats.reviewRequired);
    assert.equal(filterGrainLibraryEntries(entries, { statusFilter: 'processing_failed' }).length, stats.failed);
    assert.equal(filterGrainLibraryEntries(entries, { statusFilter: 'all' }).length, stats.total);
    passed++;
    console.log('✓ Test 1: tabs partition Alle; every tab count equals its filter result');
  }

  // --- Test 2: sessions vs entries reconciliation (the 149 vs 96 gap) ---
  {
    const lesson1 = lessonBase('les1', '2026-12-11');
    const p1 = rec('pair_p1', '2026-12-11T07:00:00.000Z', 40, 'already_linked', {
      confirmedLessonId: 'les1',
      matchedGroupId: 'g1',
      pairedRecordingId: 'pair_p2'
    });
    const p2 = rec('pair_p2', '2026-12-11T07:40:00.000Z', 20, 'already_linked', {
      confirmedLessonId: 'les1',
      matchedGroupId: 'g1',
      detectedPartSlot: 'part2',
      pairedRecordingId: 'pair_p1'
    });
    const lone = rec('lone', '2026-12-10T07:00:00.000Z', 30, 'unmatched');
    const entries = buildGrainLibraryEntries({
      recordings: [p1, p2, lone],
      lessons: [lesson1],
      groups: [group],
      weeklySessions: [],
      zoomHistory: []
    });
    assert.equal(entries.length, 2, '3 sessions → 2 cards (pair merges)');
    const stats = computeGrainLibraryStats(entries);
    assert.equal(stats.twoSegment, 1, 'exactly one two-part card');
    assert.equal(stats.total, 2);
    const r = reconcileGrainSyncCounts(3, entries.length);
    assert.equal(r.mergedPart2Sessions, 1, 'sessions − entries = merged Part-2 sessions');
    assert.equal(r.mergedPart2Sessions, stats.twoSegment, 'merged sessions == two-part cards');
    // Abdo's real numbers: 149 sessions, 96 cards → 53 merged, nothing missing.
    const abdo = reconcileGrainSyncCounts(149, 96);
    assert.equal(abdo.mergedPart2Sessions, 53);
    assert.equal(reconcileGrainSyncCounts(96, 96).mergedPart2Sessions, 0);
    assert.equal(reconcileGrainSyncCounts(0, 0).mergedPart2Sessions, 0);
    passed++;
    console.log('✓ Test 2: sessions − entries = merged Part-2 sessions (149 → 96 means 53 merged, none missing)');
  }

  // --- Test 3: date filter uses the LOCAL calendar date only ---
  {
    // 00:30 Cairo on Dec 11 = 22:30 UTC on Dec 10. Under Africa/Cairo TZ
    // the entry's local date is Dec 11; the UTC date inside the ISO string
    // is Dec 10. The old startsWith fallback wrongly included it under Dec 10.
    const late = rec('rec_late', '2026-12-10T22:30:00.000Z', 30, 'unmatched');
    const entries = buildGrainLibraryEntries({
      recordings: [late],
      lessons: [],
      groups: [],
      weeklySessions: [],
      zoomHistory: []
    });
    assert.equal(entries.length, 1);
    const localYmd = entries[0]!.dateYmd;
    const utcYmd = entries[0]!.startDatetime.slice(0, 10);
    assert.equal(filterGrainLibraryEntries(entries, { dateFilter: localYmd }).length, 1, 'local date includes it');
    if (utcYmd !== localYmd) {
      assert.equal(
        filterGrainLibraryEntries(entries, { dateFilter: utcYmd }).length,
        0,
        'UTC date must NOT include a recording whose local date differs'
      );
    }
    assert.equal(filterGrainLibraryEntries(entries, { dateFilter: '1999-01-01' }).length, 0);
    passed++;
    console.log(`✓ Test 3: date filter is local-date only (local ${localYmd}, UTC ${utcYmd})`);
  }

  // --- Test 4: restore reports only the actually-hidden recordings ---
  {
    const mk = (id: string, day: string) =>
      rec(id, `${day}T07:00:00.000Z`, 30, 'unmatched');
    saveDiscoveredGrainRecordings([mk('s1', '2026-12-11'), mk('s2', '2026-12-10'), mk('s3', '2026-12-09')]);
    removeGrainRecordingFromLocalLibrary('s2');
    assert.equal(loadDiscoveredGrainRecordings().length, 2, 'one hidden from the library');
    const restored = restoreRemovedGrainLibraryEntries();
    assert.equal(restored.length, 1, 'restore returns ONLY the hidden recording (was the whole store: 3)');
    assert.equal(restored[0]!.id, 's2');
    assert.equal(loadDiscoveredGrainRecordings().length, 3, 'all three visible again after restore');
    // Restoring with nothing hidden restores nothing.
    assert.equal(restoreRemovedGrainLibraryEntries().length, 0);
    passed++;
    console.log('✓ Test 4: restore returns only actually-hidden recordings');
  }

  console.log(`\nALL ${passed}/4 GRAIN LIBRARY FILTER FIX TESTS PASSED!`);
}

runTests().catch((err) => {
  console.error('Grain Library Filter Fix test failed:', err);
  process.exit(1);
});
