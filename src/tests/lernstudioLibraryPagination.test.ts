import assert from 'node:assert/strict';
import { clampLibraryPage } from '../shared/components/LernstudioView.js';

// X-P2-13: deleting sets from a late library page used to leave the view on
// "page 3 of 1" with no cards — currentPage was reset only when filters
// changed, never when the list shrank. The fix clamps currentPage to the last
// existing page whenever totalPages shrinks.

console.log('--- Running Lernstudio Library Pagination Unit Tests (X-P2-13) ---');

const ITEMS_PER_PAGE = 12; // same as LernstudioView
const totalPagesFor = (count: number): number => Math.ceil(count / ITEMS_PER_PAGE) || 1;

// --- the reported case: deleting sets shrinks totalPages, currentPage adjusts ---
// 25 sets -> 3 pages, teacher is on page 3.
let currentPage = 3;
assert.equal(totalPagesFor(25), 3, '25 sets span 3 pages');
// Deletes leave 12 sets -> 1 page.
currentPage = clampLibraryPage(currentPage, totalPagesFor(12));
assert.equal(currentPage, 1, 'on page 3 of 3, deleting down to 1 page moves to page 1');

// Partial shrink: 25 sets -> 15 sets (2 pages), teacher on page 3 -> page 2.
currentPage = clampLibraryPage(3, totalPagesFor(15));
assert.equal(currentPage, 2, 'on page 3, shrinking to 2 pages moves to page 2');

// No shrink needed: page inside range is untouched.
assert.equal(clampLibraryPage(2, 3), 2, 'page inside range stays put');
assert.equal(clampLibraryPage(1, 1), 1, 'page 1 of 1 stays put');

// Deleting everything: totalPages floors at 1, never 0.
assert.equal(totalPagesFor(0), 1, 'empty library still reports 1 page');
assert.equal(clampLibraryPage(3, totalPagesFor(0)), 1, 'deleting all sets lands on page 1, not page 0');

// Defensive edges.
assert.equal(clampLibraryPage(0, 3), 1, 'page 0 clamps up to 1');
assert.equal(clampLibraryPage(-2, 3), 1, 'negative page clamps up to 1');
assert.equal(clampLibraryPage(5, 0), 1, 'totalPages 0 is treated as 1');

// End-to-end shape of the scenario: page slice after the clamp is non-empty.
const remaining = Array.from({ length: 12 }, (_, i) => `set_${i + 1}`);
const page = clampLibraryPage(3, totalPagesFor(remaining.length));
const slice = remaining.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
assert.equal(slice.length, 12, 'clamped page actually shows cards');

console.log('All Lernstudio Library Pagination tests passed.');
