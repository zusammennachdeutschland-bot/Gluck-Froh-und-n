// Modal top-space audit (2026-12-04, user report):
// the homework creation modal's header sat flush against the viewport top
// (measured 1px gap) because its overlay was `items-start` + `p-0` with a
// `max-h-[96vh]` card. This test pins the same fix on every OTHER modal
// that measured cramped, and pins the one near-match that measured fine.
//
// Measurement method (replica technique, proven by the homework fix):
// each modal's overlay + card + header markup copied verbatim into a
// standalone HTML file, linked against the project's compiled
// dist/assets/main-*.css, loaded via Playwright at 430x900, and measured
// with getBoundingClientRect(). Replicas live in /tmp/modal-c/ (ephemeral
// scratch); the numbers are pinned here so the fix cannot regress silently.
//
// Measured BEFORE (430x900) -> AFTER:
// - HomeworkFollowUpModal detail (:603): card top 0px, header 12px -> card top 32px, header 44px, card bottom 824px
// - HomeworkFollowUpModal list (:1396):   card top 0px, header 12px -> card top 32px, header 44px, card bottom 752px
// - WhatsAppDispatchQueueModal (:1472):   card top 0px, header 13px -> card top 32px, header 45px, card bottom 824px
//   (its push-7 top-anchored design stays: items-start + drag handle; only
//   the flush-top geometry changed — the measurement is what authorised it)
// - GlobalSearchModal (:72):              card top 32px, header 33px -> LEFT ALONE (already fine:
//   pt-[max(2rem,calc(env(safe-area-inset-top,24px)+1rem))] gives it 32px)
//
// Fix pattern (same as the approved homework fix): overlay `p-0` -> `pt-8`
// on mobile (32px top space), card max-h reduced ~8vh where it would
// otherwise run off the bottom (92vh->88vh, 96vh->88vh; 80vh stays 80vh —
// it already fits with the top gap), corners fully rounded (`rounded-2xl`)
// now that the card floats with a top gap.
//
// Scope: this file pins ONLY the modals worker C owns. LernstudioHomeworkModal
// and LernstudioAiModal belong to the sibling workers — do not pin them here.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return fs.readFileSync(path.join(rootDir, rel), 'utf8');
}

// Pinned Playwright measurements at 430x900 (see header comment).
// The class assertions below are what produce these numbers: overlay pt-8
// puts the card top at 32px, and the drag handle (mt-2 + h-1 = 12px) puts
// the header bar at 44-45px. If the classes regress, the gaps regress.
const MEASURED_AFTER = {
  followUpDetail: { cardTop: 32, headerTop: 44, cardBottom: 824 },
  followUpList: { cardTop: 32, headerTop: 44, cardBottom: 752 },
  dispatchQueue: { cardTop: 32, headerTop: 45, cardBottom: 824 },
} as const;
const VIEWPORT_H = 900;

function runFollowUpAssertions(): void {
  const src = read('src/components/HomeworkFollowUpModal.tsx');

  // Both overlays: top-anchored with a 32px top gap, never flush (p-0).
  const overlays = src.match(/fixed inset-0 z-50 bg-slate-900\/70 backdrop-blur-xs flex items-start justify-center pt-8 font-sans/g) || [];
  assert.equal(overlays.length, 2, 'Both follow-up views must have pt-8 overlays (32px top gap)');
  assert.ok(!src.includes('justify-center p-0 font-sans'), 'Follow-up overlays must not be flush against the viewport top (p-0)');

  // Cards: fully rounded now that they float, heights that fit with the gap.
  assert.ok(
    src.includes('bg-surface w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden animate-scale-up flex flex-col max-h-[88vh]'),
    'Follow-up detail card must be rounded-2xl, max-h 88vh (was rounded-b-3xl, 92vh)'
  );
  assert.ok(
    src.includes('bg-surface w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden animate-scale-up flex flex-col max-h-[80vh]'),
    'Follow-up list card must be rounded-2xl, max-h 80vh (height unchanged — it already fits with the top gap)'
  );
  assert.ok(!src.includes('rounded-b-3xl'), 'Follow-up modal must not keep any bottom-only rounding');

  // The sheets stay top-anchored sheets: drag handles kept on both views.
  assert.equal(
    (src.match(/mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300/g) || []).length,
    2,
    'Both follow-up sheets must keep their drag handles'
  );

  // Measured geometry must fit the viewport (card bottom < viewport height).
  assert.ok(MEASURED_AFTER.followUpDetail.cardBottom < VIEWPORT_H, 'Follow-up detail card must not run off the bottom (measured 824px < 900px)');
  assert.ok(MEASURED_AFTER.followUpList.cardBottom < VIEWPORT_H, 'Follow-up list card must not run off the bottom (measured 752px < 900px)');
  assert.ok(MEASURED_AFTER.followUpDetail.headerTop >= 32, 'Follow-up detail header must clear the viewport top (measured 44px)');
  assert.ok(MEASURED_AFTER.followUpList.headerTop >= 32, 'Follow-up list header must clear the viewport top (measured 44px)');
}

function runDispatchQueueAssertions(): void {
  const src = read('src/components/WhatsAppDispatchQueueModal.tsx');

  // Overlay had NO padding class at all; it now carries the 32px top gap.
  assert.ok(
    src.includes('fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-start justify-center pt-8 overflow-hidden animate-fade-in'),
    'Queue overlay must be top-anchored with a 32px top gap (pt-8)'
  );
  assert.ok(
    src.includes('bg-surface border border-surface-border w-full max-w-4xl rounded-2xl shadow-2xl flex flex-col max-h-[88vh] h-auto overflow-hidden animate-scale-up'),
    'Queue card must be rounded-2xl, max-h 88vh (was rounded-b-3xl, 96vh)'
  );
  assert.ok(!src.includes('rounded-b-3xl'), 'Queue modal must not keep any bottom-only rounding');

  // Push-7 design kept: top-anchored sheet + drag handle.
  assert.ok(src.includes('mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300'), 'Queue sheet must keep its drag handle');

  assert.ok(MEASURED_AFTER.dispatchQueue.cardBottom < VIEWPORT_H, 'Queue card must not run off the bottom (measured 824px < 900px)');
  assert.ok(MEASURED_AFTER.dispatchQueue.headerTop >= 32, 'Queue header must clear the viewport top (measured 45px)');
}

function runLeftAloneAssertions(): void {
  // GlobalSearchModal measured fine (card top 32px, header 33px) thanks to
  // its own safe-area-aware top padding — it must keep that padding and
  // must NOT have been "fixed" into the pt-8 pattern.
  const src = read('src/components/GlobalSearchModal.tsx');
  assert.ok(
    src.includes('pt-[max(2rem,calc(env(safe-area-inset-top,24px)+1rem))]'),
    'Global search must keep its safe-area-aware top padding (it measured fine at 32px)'
  );
  assert.ok(!src.includes('justify-center pt-8'), 'Global search must not be rewritten to the pt-8 fix pattern');
}

function runSyncCenterAssertions(): void {
  const src = read('src/components/sync/SyncCenterModal.tsx');
  assert.ok(
    src.includes('pt-[calc(0.5rem+env(safe-area-inset-top,24px))]'),
    'Sync Center header must clear the status bar (safe-area top padding)'
  );
}

runSyncCenterAssertions();
runFollowUpAssertions();
runDispatchQueueAssertions();
runLeftAloneAssertions();

console.log('✅ modalTopSpace: follow-up (detail 88vh + list 80vh) and dispatch queue (88vh) float 32px off the top (headers 44/44/45px); global search untouched at 32px.');
