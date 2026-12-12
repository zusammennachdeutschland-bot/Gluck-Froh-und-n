import assert from 'node:assert/strict';
import {
  applyLibraryView,
  bucketOfEntry,
  EMPTY_LIBRARY_VIEW_FILTERS,
  visibleCountForTab,
  type GrainLibraryViewFilters
} from '../services/grainLibraryViewModel';
import type { GrainLibraryEntry } from '../services/grainRecordingStatus';

// Grain library rebuild (2026-12-11, Abdo: "الصفحة دي ... عايزك تمسحها
// خالص و تعيد بناءها من أول و جديد").
// Record: ~/workspace/review/grain-library-rebuild-2026-12-11.md
//
// The screenshot bug (2026-12-11 23:26 EET): tabs showed Alle 81 while
// the list rendered the empty state "Keine Aufzeichnungen entsprechen
// den Filtern". Root cause: tab counts came from ALL entries while the
// rendered list came from entries after tab + search + hidden advanced
// filters — two different sets. The rebuilt page derives counts AND the
// list from one pipeline (grainLibraryViewModel.applyLibraryView), so
// Alle N always equals the cards rendered, by construction.

console.log('--- Running Grain Library Rebuild Unit Tests ---');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

function entry(partial: Partial<GrainLibraryEntry> & { id: string }): GrainLibraryEntry {
  return {
    id: partial.id,
    primaryRecording: {} as any,
    segments: (partial as any).segments || [
      { slot: 'part1', recordingId: partial.id, title: partial.title || partial.id, startDatetime: partial.startDatetime || '', durationMinutes: 40, recordingUrl: '', shareAccess: 'private', hasAiNotes: false }
    ],
    segmentCount: (partial as any).segmentCount || 1,
    title: partial.title || partial.id,
    startDatetime: partial.startDatetime || '2026-12-11T07:00:00.000Z',
    dateYmd: partial.dateYmd || '2026-12-11',
    startTimeHm: '09:00',
    totalDurationMinutes: 40,
    recognition: (partial as any).recognition || { status: 'recognized', source: 'active_zoom_id', groupName: '', group: { id: 'g1' } as any },
    grain: (partial as any).grain || { recordingAvailable: true, transcriptStatus: 'available', aiNotesAvailable: true, shareAccess: 'private' },
    extraction: (partial as any).extraction || { status: 'completed', teacherEdited: false, hasPendingUpdatedExtraction: false },
    lifecycleStatus: partial.lifecycleStatus || 'lesson_extraction_completed',
    primaryAction: 'view_details',
    secondaryActions: ['view_details'],
    participantNames: (partial as any).participantNames || []
  } as GrainLibraryEntry;
}

function filters(over: Partial<GrainLibraryViewFilters> = {}): GrainLibraryViewFilters {
  return { ...EMPTY_LIBRARY_VIEW_FILTERS, ...over };
}

// One entry per bucket + a two-segment completed card + a cancelled-tied
// Prüfen card (the 2026-12-11 cancelled-duplicate rule: cancelled-tied
// recordings surface in Prüfen labelled, never dropped).
const entries: GrainLibraryEntry[] = [
  entry({ id: 'e-completed', lifecycleStatus: 'lesson_extraction_completed', segmentCount: 2, title: 'Adam Group', dateYmd: '2026-12-11', recognition: { status: 'recognized', source: 'active_zoom_id', groupName: 'Adam Group', group: { id: 'g1' } as any } }),
  entry({ id: 'e-processing', lifecycleStatus: 'processing', title: 'Jungen 5C', dateYmd: '2026-12-11' }),
  entry({ id: 'e-pending2', lifecycleStatus: 'pending_part2', title: 'Nour und Linda', dateYmd: '2026-12-10' }),
  entry({ id: 'e-review', lifecycleStatus: 'review_required', title: 'Unknown meeting', dateYmd: '2026-12-10' }),
  entry({
    id: 'e-cancelled',
    lifecycleStatus: 'review_required',
    title: 'Cancelled lesson recording',
    dateYmd: '2026-12-09',
    recognition: { status: 'review_required', source: 'unresolved', reviewReasonCode: 'cancelled_lesson', reviewReasonDetail: 'Recording was tied to a cancelled lesson.' }
  }),
  entry({ id: 'e-failed', lifecycleStatus: 'processing_failed', title: 'Failed one', dateYmd: '2026-12-09' }),
  entry({ id: 'e-received', lifecycleStatus: 'received', title: 'Fresh arrival', dateYmd: '2026-12-11' })
];

check('tabs partition Alle exactly (sum of tab counts === base === Alle)', () => {
  const view = applyLibraryView(entries, filters());
  const sum =
    view.counts.processing + view.counts.completed + view.counts.pendingPart2 +
    view.counts.reviewRequired + view.counts.failed;
  assert.equal(sum, view.base.length);
  assert.equal(view.counts.all, view.base.length);
  assert.equal(view.counts.all, 7);
  assert.equal(view.counts.processing, 2); // processing + received
  assert.equal(view.counts.completed, 1);
  assert.equal(view.counts.pendingPart2, 1);
  assert.equal(view.counts.reviewRequired, 2); // review + cancelled-tied
  assert.equal(view.counts.failed, 1);
});

check('visible.length === counts[tab] for every tab (count never lies about the list)', () => {
  for (const tab of ['all', 'processing', 'completed', 'pending_part2', 'review_required', 'processing_failed'] as const) {
    const view = applyLibraryView(entries, filters({ tab }));
    assert.equal(view.visible.length, visibleCountForTab(view, tab), `tab ${tab}`);
    assert.equal(view.visible.length, view.counts[tab === 'all' ? 'all' : tab === 'pending_part2' ? 'pendingPart2' : tab === 'review_required' ? 'reviewRequired' : tab === 'processing_failed' ? 'failed' : tab]);
  }
});

check('screenshot scenario: a stale filter can shrink Alle, never show Alle 81 with an empty list', () => {
  // 81 entries, no filters: Alle is 81 AND the list holds 81.
  const many = Array.from({ length: 81 }, (_, i) =>
    entry({ id: `m${i}`, lifecycleStatus: i % 2 ? 'lesson_extraction_completed' : 'processing', title: `Group ${i}`, dateYmd: '2026-12-11' }));
  const all = applyLibraryView(many, filters());
  assert.equal(all.counts.all, 81);
  assert.equal(all.visible.length, 81);
  // A date filter that matches nothing: Alle honestly becomes 0 and the
  // list is empty *because* nothing matches — the count and the list agree.
  const none = applyLibraryView(many, filters({ dateYmd: '2026-01-01' }));
  assert.equal(none.counts.all, 0);
  assert.equal(none.visible.length, 0);
  // A date filter matching some: Alle equals the rendered cards.
  const some = applyLibraryView(many, filters({ dateYmd: '2026-12-11' }));
  assert.equal(some.counts.all, 81);
  assert.equal(some.visible.length, 81);
});

check('search narrows counts and list together; no-match search is honest-empty', () => {
  const view = applyLibraryView(entries, filters({ searchQuery: 'jungen' }));
  assert.equal(view.counts.all, 1);
  assert.equal(view.visible.length, 1);
  assert.equal(view.visible[0].id, 'e-processing');
  const miss = applyLibraryView(entries, filters({ searchQuery: 'zzz-no-such-group' }));
  assert.equal(miss.counts.all, 0);
  assert.equal(miss.visible.length, 0);
});

check('search matches group name and participant names', () => {
  const withNames = [
    ...entries,
    entry({ id: 'e-names', lifecycleStatus: 'processing', title: 'Morning session', participantNames: ['Kinda', 'Judy'] })
  ];
  assert.equal(applyLibraryView(withNames, filters({ searchQuery: 'kinda' })).visible.length, 1);
  assert.equal(applyLibraryView(withNames, filters({ searchQuery: 'adam' })).visible.length, 1);
});

check('date filter uses Cairo-local dateYmd, never the UTC date in the ISO string', () => {
  // 00:30 Cairo on Dec 11 == 22:30 UTC on Dec 10. The old code matched
  // the UTC date, so this recording wrongly appeared under Dec 10.
  const late = entry({
    id: 'e-late',
    lifecycleStatus: 'processing',
    title: 'Late night',
    startDatetime: '2026-12-10T22:30:00.000Z',
    dateYmd: '2026-12-11'
  });
  assert.equal(applyLibraryView([late], filters({ dateYmd: '2026-12-11' })).visible.length, 1);
  assert.equal(applyLibraryView([late], filters({ dateYmd: '2026-12-10' })).visible.length, 0);
});

check('cancelled-tied recording lands in Prüfen (review_required bucket)', () => {
  assert.equal(bucketOfEntry(entries[4]), 'review_required');
  const view = applyLibraryView(entries, filters({ tab: 'review_required' }));
  assert.ok(view.visible.some((e) => e.id === 'e-cancelled'));
  assert.equal(view.visible.length, 2);
});

check('two-segment cards counted once in Alle, flagged in twoSegment', () => {
  const view = applyLibraryView(entries, filters());
  assert.equal(view.twoSegment, 1);
  assert.equal(view.counts.all, 7); // the 2-part card is ONE card
});

check('list is newest-first by startDatetime', () => {
  const view = applyLibraryView(entries, filters());
  const times = view.visible.map((e) => Date.parse(e.startDatetime));
  for (let i = 1; i < times.length; i++) assert.ok(times[i - 1] >= times[i]);
});

check('reset (empty filters) shows everything', () => {
  const narrowed = applyLibraryView(entries, filters({ searchQuery: 'jungen', tab: 'processing', dateYmd: '2026-12-11' }));
  assert.ok(narrowed.visible.length < entries.length);
  const reset = applyLibraryView(entries, EMPTY_LIBRARY_VIEW_FILTERS);
  assert.equal(reset.visible.length, entries.length);
  assert.equal(reset.hasActiveFilters, false);
  assert.equal(narrowed.hasActiveFilters, true);
});

check('group filter narrows counts and list together', () => {
  const view = applyLibraryView(entries, filters({ groupId: 'g1' }));
  assert.equal(view.counts.all, view.visible.length);
  assert.ok(view.visible.length > 0);
  const other = applyLibraryView(entries, filters({ groupId: 'gX' }));
  assert.equal(other.counts.all, 0);
  assert.equal(other.visible.length, 0);
});

console.log(`All ${passed} grain library rebuild tests passed.`);
