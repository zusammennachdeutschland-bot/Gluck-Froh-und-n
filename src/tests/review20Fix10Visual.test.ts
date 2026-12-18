/**
 * Review20 pass10 visual P3-1/P3-2 (fix10 visual team):
 *  - P3-1: two deferred add-modals flushed stacked (AddStudent under
 *    AddGroup) dead-ended Escape — the ">1 overlays" guard returned
 *    even though neither sibling has its own Escape handler. Escape
 *    now closes the topmost (last-rendered) add-modal, one per press,
 *    unless a non-add overlay is in the stack and owns the press.
 *  - P3-2: Settings wipe confirm (and sibling overlay confirms:
 *    restore-defaults, biweekly cleanup preview) ignored desktop
 *    Escape while Android Back cancelled them. Escape now cancels
 *    the topmost confirm, guarded mid-wipe, and never double-closes
 *    when a page or dismissable modal sits over the confirm.
 * Run: npx tsx src/tests/review20Fix10Visual.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { topmostOpenAddModal } from '../hooks/useDesktopShortcuts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const none = { lesson: false, 'quick-lesson': false, student: false, group: false } as const;

// --- P3-1: topmost add-modal selection (App render order) ---
check('P3-1 pass10 repro: student+group stacked -> group (top) closes first', () => {
  assert.equal(topmostOpenAddModal({ ...none, student: true, group: true }), 'group');
  // Second press, group gone: student is now topmost and closes.
  assert.equal(topmostOpenAddModal({ ...none, student: true }), 'student');
});
check('P3-1 every add-modal pair closes in reverse render order', () => {
  assert.equal(topmostOpenAddModal({ ...none, lesson: true, 'quick-lesson': true }), 'quick-lesson');
  assert.equal(topmostOpenAddModal({ ...none, lesson: true, student: true }), 'student');
  assert.equal(topmostOpenAddModal({ ...none, lesson: true, group: true }), 'group');
  assert.equal(topmostOpenAddModal({ ...none, 'quick-lesson': true, student: true }), 'student');
  assert.equal(topmostOpenAddModal({ ...none, 'quick-lesson': true, group: true }), 'group');
  assert.equal(
    topmostOpenAddModal({ lesson: true, 'quick-lesson': true, student: true, group: true }),
    'group',
  );
});
check('P3-1 sole add-modal still closes; none open closes nothing', () => {
  assert.equal(topmostOpenAddModal({ ...none, lesson: true }), 'lesson');
  assert.equal(topmostOpenAddModal({ ...none, 'quick-lesson': true }), 'quick-lesson');
  assert.equal(topmostOpenAddModal({ ...none, group: true }), 'group');
  assert.equal(topmostOpenAddModal({ ...none }), null);
});

const hook = read('src/hooks/useDesktopShortcuts.ts');
check('P3-1 non-add overlay in stack still owns Escape (nested confirm guard)', () => {
  // More dismissable overlays than open add-modals => return without
  // closing an add-modal from underneath the non-add overlay.
  assert.ok(hook.includes('getDismissableOverlays(document).length > 1'));
  assert.ok(hook.includes('getDismissableOverlays(document).length > openAddModalCount'));
  assert.ok(hook.includes('switch (topmostOpenAddModal(openAddModals))'));
  // Search / lesson control keep owning their own Escape.
  assert.ok(hook.includes('if (isGlobalSearchOpen) {'));
  assert.ok(hook.includes('if (isControlModalOpen) {'));
  assert.ok(!hook.includes('closeLessonControl'));
});
check('P3-1 page-in-ancestor-modal Escape steps back despite sibling beneath', () => {
  const pageBranch = hook.slice(
    hook.indexOf("document.querySelector('[data-drill-in-page]')"),
    hook.indexOf('const openAddModals'),
  );
  assert.ok(pageBranch.includes('dismissTopVisibleOverlayOverPage(document)'));
  assert.ok(pageBranch.includes('requestBackStep()'));
  assert.ok(!pageBranch.includes('length > 1'), 'no >1 dead return in page branch');
});

// --- P3-2: Settings confirms Escape-cancel ---
const settings = read('src/components/SettingsView.tsx');
check('P3-2 Escape listener covers wipe + sibling overlay confirms', () => {
  assert.ok(settings.includes("import { BACK_STEP_EVENT, getDismissableOverlays } from '../shared/backNavigation';"));
  assert.ok(settings.includes("window.addEventListener('keydown', onEscape)"));
  assert.ok(settings.includes("window.removeEventListener('keydown', onEscape)"));
  assert.ok(settings.includes("if (event.key !== 'Escape') return;"));
  // Reverse render order: cleanup preview (last) > wipe > restore.
  const esc = settings.slice(settings.indexOf('const onEscape'));
  assert.ok(esc.indexOf('biweeklyCleanupPreview !== null') < esc.indexOf('else if (showClearConfirm)'));
  assert.ok(esc.indexOf('else if (showClearConfirm)') < esc.indexOf('else if (showRestoreDefaultsConfirm)'));
  assert.ok(esc.includes('setBiweeklyCleanupPreview(null)'));
  assert.ok(esc.includes('setShowRestoreDefaultsConfirm(false)'));
});
check('P3-2 wipe Escape-cancel is guarded mid-wipe (state + sync ref)', () => {
  assert.ok(settings.includes('if (!isWiping && !wipingRef.current) setShowClearConfirm(false);'));
});
check('P3-2 no double-close under a page or dismissable modal', () => {
  const esc = settings.slice(settings.indexOf('const onEscape'), settings.indexOf('const onEscape') + 1400);
  assert.ok(esc.includes("document.querySelector('[data-drill-in-page]')"));
  assert.ok(esc.includes('getDismissableOverlays(document).length > 0'));
  // Guard returns before preventDefault/cancel.
  assert.ok(esc.indexOf('getDismissableOverlays(document).length > 0') < esc.indexOf('event.preventDefault()'));
});
check('P3-2 listener only mounted while a confirm is open', () => {
  assert.ok(settings.includes(
    'if (!showClearConfirm && !showRestoreDefaultsConfirm && biweeklyCleanupPreview === null && !isAddMsgModalOpen) return;', // FIX165-L
  ));
});

console.log(`review20Fix10Visual: ${passed} checks passed`);
