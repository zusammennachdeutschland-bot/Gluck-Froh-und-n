import assert from 'node:assert';
import { readFileSync } from 'node:fs';
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// Reel rule (2026-12-17): one grey row per real row, grey rows as tall as
// real ones, so nothing below moves when data lands.
const grain = read('src/components/GrainRecordingsLibraryView.tsx');
assert.ok(grain.includes('export const GRAIN_LIBRARY_PAGE_SIZE = 20'), 'recordings page shows 20 rows');
assert.ok(
  grain.includes('<RecordingSkeletonList rows={GRAIN_LIBRARY_PAGE_SIZE} />'),
  'recordings skeleton renders one row per real row (page size, not a fixed 5)'
);
assert.ok(!grain.includes('SkeletonList rows={5}'), 'old 5-row recordings skeleton gone');

const skeleton = read('src/components/Skeleton.tsx');
assert.ok(skeleton.includes('export const RecordingSkeletonList'), 'recording skeleton exists');
// Mobile: same article box/heights as MobileRecordingItem (212px total).
assert.ok(skeleton.includes('px-3 py-2.5 space-y-1.5'), 'mobile skeleton row box matches real row');
assert.ok(skeleton.includes('flex h-11 items-center gap-2.5'), 'mobile skeleton header 44px like play row');
assert.ok(skeleton.includes('flex h-11 items-center gap-1'), 'mobile skeleton mirror chips 44px');
// Desktop: same table header + 112px rows as DesktopRecordingRow.
assert.ok(skeleton.includes('h-[38px]'), 'desktop skeleton title row 38px like real row');
assert.ok(skeleton.includes('mt-1.5 flex h-11'), 'desktop skeleton mirror chips 44px');
// Theme colours only, no spinner.
assert.ok(skeleton.includes('bg-primary-soft') && !skeleton.includes('animate-spin'), 'theme skeleton, no spinner');

// General lazy-page loading fills the viewport instead of 4 short rows.
const loading = read('src/components/LoadingScreen.tsx');
assert.ok(loading.includes('rows={12}'), 'general skeleton fills viewport');
assert.ok(loading.includes('h-[calc(100dvh-9rem)] overflow-hidden'), 'general skeleton clipped to visible area');
assert.ok(!loading.includes('rows={4}'), 'old 4-row general skeleton gone');

console.log('skeleton rows pins passed');
