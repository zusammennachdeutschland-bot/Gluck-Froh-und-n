import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  GRAIN_LIBRARY_PAGE_SIZE,
  clampGrainLibraryPage
} from '../components/GrainRecordingsLibraryView.js';

// Grain library pager (2026-12-03): the recordings list used to render an
// ever-growing window via IntersectionObserver "load more" (40 at a time),
// so 68 recordings meant one endless scroll. It now pages at 10 cards per
// page with the shared <Pagination/> control below the list.

console.log('--- Running Grain Library Pagination Unit Tests ---');

const totalPagesFor = (count: number): number =>
  Math.max(1, Math.ceil(count / GRAIN_LIBRARY_PAGE_SIZE));

const pageSlice = <T,>(entries: readonly T[], page: number): T[] => {
  const safePage = clampGrainLibraryPage(page, totalPagesFor(entries.length));
  return entries.slice(
    (safePage - 1) * GRAIN_LIBRARY_PAGE_SIZE,
    safePage * GRAIN_LIBRARY_PAGE_SIZE
  );
};

// --- page size ---
assert.equal(GRAIN_LIBRARY_PAGE_SIZE, 20, 'page size must be 20 list rows per page');

// --- page-count math ---
assert.equal(totalPagesFor(68), 4, '68 recordings span 4 pages of 20 rows');
assert.equal(totalPagesFor(42), 3, '42 filtered recordings (Prüfen tab) span 3 pages');
assert.equal(totalPagesFor(23), 2, '23 recordings span 2 pages');
assert.equal(totalPagesFor(20), 1, 'exactly one page of recordings is 1 page');
assert.equal(totalPagesFor(21), 2, '21 recordings spill onto a second page');
assert.equal(totalPagesFor(0), 1, 'empty library still reports 1 page');

// --- page slicing (68 recordings, like the screenshot's Alle 68) ---
const all68 = Array.from({ length: 68 }, (_, i) => `rec_${i + 1}`);
assert.deepEqual(
  pageSlice(all68, 1),
  all68.slice(0, 20),
  'page 1 shows recordings 1-20'
);
assert.deepEqual(
  pageSlice(all68, 2),
  all68.slice(20, 40),
  'page 2 shows recordings 21-40'
);
assert.deepEqual(
  pageSlice(all68, 4),
  all68.slice(60, 68),
  'page 4 shows the last 8 recordings (61-68)'
);

// --- filters compose with pagination: filter FIRST, then paginate ---
const reviewOnly = all68.filter((_, i) => i % 2 === 0); // 34 stay
assert.equal(totalPagesFor(reviewOnly.length), 2, '34 filtered recordings span 2 pages');
assert.equal(pageSlice(reviewOnly, 1).length, 20, 'page 1 of the filtered list holds 20');
assert.equal(pageSlice(reviewOnly, 2).length, 14, 'last filtered page holds the remaining 14');
const tiny = all68.filter((_, i) => i < 3); // search narrows to 3
assert.equal(totalPagesFor(tiny.length), 1, '3 search hits fit on one page');
assert.deepEqual(pageSlice(tiny, 1), tiny, 'a 3-hit search shows all 3 on page 1');

// --- clamping: a filter that shrinks the list never strands the view ---
// Teacher on page 7, then picks the Prüfen tab (42 -> 3 pages).
assert.equal(
  clampGrainLibraryPage(7, totalPagesFor(42)),
  3,
  'on page 7, filtering down to 3 pages moves to page 3'
);
// Teacher on page 7, then searches down to 3 hits (1 page).
assert.equal(
  clampGrainLibraryPage(7, totalPagesFor(3)),
  1,
  'on page 7, searching down to 1 page moves to page 1'
);
// No shrink needed: a page inside range is untouched.
assert.equal(clampGrainLibraryPage(2, 7), 2, 'page inside range stays put');
assert.equal(clampGrainLibraryPage(1, 1), 1, 'page 1 of 1 stays put');
// Defensive edges.
assert.equal(clampGrainLibraryPage(0, 7), 1, 'page 0 clamps up to 1');
assert.equal(clampGrainLibraryPage(-2, 7), 1, 'negative page clamps up to 1');
assert.equal(clampGrainLibraryPage(5, 0), 1, 'totalPages 0 is treated as 1');
// End-to-end shape: the clamped page actually shows cards.
const remaining = Array.from({ length: 20 }, (_, i) => `rec_${i + 1}`);
const page = clampGrainLibraryPage(7, totalPagesFor(remaining.length));
const slice = remaining.slice((page - 1) * GRAIN_LIBRARY_PAGE_SIZE, page * GRAIN_LIBRARY_PAGE_SIZE);
assert.equal(slice.length, 20, 'clamped page actually shows rows');

// --- source pins: the view wires the shared pager, resets on filter change,
// and carries no load-more remnants ---
const viewSrc = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/GrainRecordingsLibraryView.tsx'),
  'utf8'
);
assert.ok(
  viewSrc.includes("import { Pagination } from './common/Pagination';"),
  'view must reuse the shared Pagination component'
);
assert.ok(viewSrc.includes('<Pagination'), 'view must render the Pagination control');
assert.ok(
  viewSrc.includes('totalItems={filteredEntries.length}'),
  'pager total must come from the FILTERED list'
);
assert.ok(
  viewSrc.includes('pageSize={GRAIN_LIBRARY_PAGE_SIZE}'),
  'pager must use the 20-per-page constant'
);
assert.ok(
  viewSrc.includes('onPageChange={setCurrentPage}'),
  'pager must drive the currentPage state'
);
assert.ok(
  viewSrc.includes('currentPage={safePage}'),
  'pager must receive the clamped page'
);
assert.ok(
  viewSrc.includes('setCurrentPage(1);') &&
    viewSrc.includes('[searchQuery, statusFilter, groupFilter, studentFilter, dateFilter]'),
  'any filter/search change must reset the pager to page 1'
);
for (const remnant of [
  'visibleCount',
  'LOAD_MORE',
  'INITIAL_VISIBLE',
  'IntersectionObserver',
  'Mehr laden',
  'loadMoreRef'
]) {
  assert.ok(
    !viewSrc.includes(remnant),
    `load-more remnant must be gone from the view: ${remnant}`
  );
}

// --- the shared pager itself must not overflow on narrow phones ---
// 7 pages used to render 7 number buttons + first/prev/next/last = 11
// buttons in one row (~416px) — wider than a 360px phone. The controls row
// now wraps, first/last hide below sm, and the number window honours its
// own maxVisible (5) instead of showing up to 7.
const paginationSrc = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/common/Pagination.tsx'),
  'utf8'
);
assert.ok(
  paginationSrc.includes('flex flex-wrap items-center gap-1'),
  'pager controls must wrap on narrow screens'
);
assert.ok(
  paginationSrc.includes('totalPages <= maxVisible'),
  'page-number window must honour maxVisible instead of showing up to 7'
);
assert.ok(
  paginationSrc.includes('hidden sm:flex items-center justify-center'),
  'first/last buttons must hide on phones (prev/numbers/next only)'
);
assert.ok(
  paginationSrc.includes('bg-primary text-white'),
  'current page button must be highlighted with the app accent'
);

console.log('All Grain Library Pagination tests passed.');
