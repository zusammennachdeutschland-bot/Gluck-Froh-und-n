/**
 * Grain library view model (2026-12-11 rebuild).
 *
 * The old library page showed "Alle 81" while rendering an empty list:
 * tab counts were computed on ALL entries, but the rendered list was
 * entries after tab + search + hidden advanced filters. The two numbers
 * came from different sets, so they could never agree.
 *
 * This module is the single source of truth for what the page shows:
 * one pipeline — non-tab filters first, then a partition into tabs —
 * and the counts are derived from the SAME filtered set the list renders
 * from. Invariants (covered by grainLibraryRebuild20261211.test.ts):
 *   - sum of tab counts === base.length (tabs partition the set)
 *   - visible.length === counts[activeTab]
 *   - counts.all === base.length, so "Alle N" always equals the cards
 *     rendered when the Alle tab is active — an empty list with Alle > 0
 *     is impossible by construction.
 *   - date filter compares the Cairo-local dateYmd only, never the UTC
 *     date inside the ISO timestamp.
 */
import type { Student } from '../types';
import type {
  GrainLibraryEntry,
  GrainLibraryFilterKey
} from './grainRecordingStatus';

export type GrainLibraryTabKey = GrainLibraryFilterKey;

export type GrainLibraryBucket =
  | 'processing'
  | 'completed'
  | 'pending_part2'
  | 'review_required'
  | 'processing_failed';

export interface GrainLibraryViewFilters {
  tab: GrainLibraryTabKey;
  searchQuery: string;
  groupId: string;
  studentId: string;
  /** Cairo-local date YYYY-MM-DD, or '' for no date filter. */
  dateYmd: string;
}

export const EMPTY_LIBRARY_VIEW_FILTERS: GrainLibraryViewFilters = {
  tab: 'all',
  searchQuery: '',
  groupId: 'all',
  studentId: 'all',
  dateYmd: ''
};

export interface GrainLibraryTabCounts {
  all: number;
  processing: number;
  completed: number;
  pendingPart2: number;
  reviewRequired: number;
  failed: number;
}

export interface GrainLibraryView {
  /** Entries after the non-tab filters (search/group/student/date). */
  base: GrainLibraryEntry[];
  /** Tab counts partitioning `base` exactly. */
  counts: GrainLibraryTabCounts;
  /** Entries actually rendered for the active tab. */
  visible: GrainLibraryEntry[];
  /** Cards in `base` holding two Grain sessions (Part 1 + Part 2). */
  twoSegment: number;
  /** Active non-tab filters (anything besides the tab itself). */
  hasActiveFilters: boolean;
}

/** Which tab bucket one entry belongs to — the same mapping the old
 * computeGrainLibraryStats / filterGrainLibraryEntries used, kept in one
 * place so counts and filtering can never drift apart again. */
export function bucketOfEntry(entry: GrainLibraryEntry): GrainLibraryBucket {
  switch (entry.lifecycleStatus) {
    case 'lesson_extraction_completed':
      return 'completed';
    case 'review_required':
      return 'review_required';
    case 'pending_part2':
      return 'pending_part2';
    case 'processing_failed':
      return 'processing_failed';
    default:
      return 'processing';
  }
}

function matchesSearch(entry: GrainLibraryEntry, q: string): boolean {
  if (!q) return true;
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const haystacks = [
    entry.title,
    entry.recognition.groupName || '',
    entry.recognition.session?.sessionCode || '',
    entry.dateYmd,
    entry.zoomMeetingId || '',
    ...entry.participantNames
  ];
  return haystacks.some((h) => h.toLowerCase().includes(needle));
}

function matchesNonTabFilters(
  entry: GrainLibraryEntry,
  filters: GrainLibraryViewFilters,
  students: readonly Student[]
): boolean {
  // Cairo-local date only: entry.dateYmd is the local calendar date.
  // Never compare against the UTC date inside startDatetime.
  if (filters.dateYmd && entry.dateYmd !== filters.dateYmd) return false;

  const entryGroupId =
    entry.recognition.group?.id || entry.recognition.lesson?.groupId || '';
  if (filters.groupId !== 'all' && entryGroupId !== filters.groupId) return false;

  if (filters.studentId !== 'all') {
    const target = students.find((s) => s.id === filters.studentId);
    const byLesson = entry.recognition.lesson?.studentId === filters.studentId;
    const byGroup = Boolean(target?.groupId) && entryGroupId === target?.groupId;
    if (!byLesson && !byGroup) return false;
  }

  return matchesSearch(entry, filters.searchQuery);
}

export function applyLibraryView(
  entries: readonly GrainLibraryEntry[],
  filters: GrainLibraryViewFilters,
  students: readonly Student[] = []
): GrainLibraryView {
  const sorted = [...entries].sort(
    (a, b) => (Date.parse(b.startDatetime || '') || 0) - (Date.parse(a.startDatetime || '') || 0)
  );
  const base = sorted.filter((e) => matchesNonTabFilters(e, filters, students));

  const counts: GrainLibraryTabCounts = {
    all: base.length,
    processing: 0,
    completed: 0,
    pendingPart2: 0,
    reviewRequired: 0,
    failed: 0
  };
  let twoSegment = 0;
  for (const e of base) {
    if (e.segmentCount === 2) twoSegment++;
    // NB: bucket keys are snake_case ('pending_part2') while the counts
    // object uses camelCase keys — map explicitly, never index by bucket.
    const bucket = bucketOfEntry(e);
    if (bucket === 'processing') counts.processing++;
    else if (bucket === 'completed') counts.completed++;
    else if (bucket === 'pending_part2') counts.pendingPart2++;
    else if (bucket === 'review_required') counts.reviewRequired++;
    else counts.failed++;
  }

  const visible =
    filters.tab === 'all'
      ? base
      : base.filter((e) => bucketOfEntry(e) === filters.tab);

  const hasActiveFilters =
    Boolean(filters.searchQuery.trim()) ||
    filters.groupId !== 'all' ||
    filters.studentId !== 'all' ||
    Boolean(filters.dateYmd);

  return { base, counts, visible, twoSegment, hasActiveFilters };
}

/** True when the rendered list can be empty while cards exist in the
 * library — only when a non-tab filter (or the tab itself) excludes them,
 * never a counting bug: visible is always exactly counts[tab]. */
export function visibleCountForTab(view: GrainLibraryView, tab: GrainLibraryTabKey): number {
  if (tab === 'all') return view.counts.all;
  if (tab === 'processing') return view.counts.processing;
  if (tab === 'completed') return view.counts.completed;
  if (tab === 'pending_part2') return view.counts.pendingPart2;
  if (tab === 'review_required') return view.counts.reviewRequired;
  return view.counts.failed;
}
