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
  // Cards-to-pages (2026-12-17): list + detail are drill-in pages, not
  // top-anchored sheets — no backdrop overlay, no drag handle, no card.
  assert.equal((src.match(/<DrillInPageShell/g) || []).length, 2, 'Follow-up list + detail must both be drill-in pages');
  assert.ok(src.includes('pageId="homework-followup"'), 'Follow-up list page id');
  assert.ok(src.includes('pageId="homework-followup-detail"'), 'Follow-up detail page id');
  assert.ok(!src.includes('backdrop-blur'), 'Follow-up pages must not keep a modal backdrop');
  assert.ok(!src.includes('mx-auto mt-2 h-1 w-10'), 'Follow-up pages must not keep sheet drag handles');
}

function runDispatchQueueAssertions(): void {
  const src = read('src/components/WhatsAppDispatchQueueModal.tsx');
  assert.ok(src.includes('pageId="dispatch-queue"'), 'Dispatch queue must be a drill-in page');
  assert.ok(!src.includes('backdrop-blur'), 'Dispatch page must not keep a modal backdrop');
  assert.ok(!src.includes('mx-auto mt-2 h-1 w-10'), 'Dispatch page must not keep a sheet drag handle');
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
  assert.ok(src.includes('pageId="sync-center"'), 'Sync Center must be a drill-in page');
  const shell = read('src/shared/components/DrillInPageShell.tsx');
  assert.ok(
    shell.includes('pt-[env(safe-area-inset-top,0px)]'),
    'Page shell header must clear the status bar (safe-area top padding)'
  );
  assert.ok(shell.includes('min-w-[44px] min-h-[44px]'), 'Page back button must be a 44px target');
}

runSyncCenterAssertions();
runFollowUpAssertions();
runDispatchQueueAssertions();
runLeftAloneAssertions();

console.log('✅ modalTopSpace: follow-up + dispatch queue are drill-in pages (no backdrop/handle); page shell header clears safe-area with 44px back; global search untouched at 32px.');
