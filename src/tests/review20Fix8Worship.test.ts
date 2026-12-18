/**
 * Review20 pass8 fix team A (UI/modal/toast/settings): 1 P2 + 3 P3.
 * P2-1 external lesson/quick opens mounted inside hidden #root under
 * a body-portal page — now deferred until pages close. P3-1 desktop
 * Escape closed the page instead of its sole visible modal — now
 * dismisses the modal first, like Android Back. P3-2 live-region
 * residuals (Header/StudentPhoneSync), repeated-identical and
 * A→B→A toast timers, 44px close + focus restore. P3-3 Settings
 * disabled-while-focused cleanup/wipe — aria-disabled + guards.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  deferIfRootHidden,
  deferUntilPagesClosed,
  hasDeferredPageAction,
  rootBranchHidden,
} from '../shared/deferredTabSwitch';
import {
  dismissTopVisibleOverlayOverPage,
  escapeBelongsToOverlayOverPage,
  topVisibleOverlayOverPage,
} from '../shared/backNavigation';
import { ToastSequencer, restoreToastFocus } from '../shared/useLocalToast';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

// --- P2-1 behavioural: external opens wait for pages to close ---
{
  let pages = 1;
  let observerCb: (() => void) | null = null;
  const g = globalThis as Record<string, unknown>;
  const prevDoc = g.document;
  const prevMO = g.MutationObserver;
  g.document = {
    body: {},
    querySelectorAll: (sel: string) =>
      sel === '[data-drill-in-page]' ? Array.from({ length: pages }) : [],
  };
  g.MutationObserver = class {
    constructor(cb: () => void) { observerCb = cb; }
    observe() { /* noop */ }
    disconnect() { /* noop */ }
  };
  try {
    const opened: string[] = [];
    // Lesson notification tap while the dispatch queue page is up.
    deferUntilPagesClosed(() => opened.push('lesson'));
    assert.deepEqual(opened, [], 'lesson must not mount inside hidden #root');
    assert.equal(hasDeferredPageAction(), true);
    observerCb?.(); // mutation, page still open
    assert.deepEqual(opened, [], 'still deferred while page open');
    pages = 0;
    observerCb?.();
    assert.deepEqual(opened, ['lesson'], 'opens visibly once pages close');
    // No page open: immediate (normal notification tap unchanged).
    deferUntilPagesClosed(() => opened.push('quick-income'));
    assert.deepEqual(opened, ['lesson', 'quick-income']);
  } finally {
    g.document = prevDoc;
    g.MutationObserver = prevMO;
  }

  const app = read('src/App.tsx');
  assert.ok(app.includes('openLessonWhenPagesClosed(targetLesson)'),
    'deep-link lesson deferred');
  assert.ok(app.includes('openLessonWhenPagesClosed(running)'),
    'active_lesson deferred');
  assert.equal((app.match(/openLessonWhenPagesClosed\(target\)/g) || []).length, 2,
    'pending-lesson + notification tap deferred');
  for (const t of ['income', 'expense', 'transfer']) {
    assert.ok(app.includes(`deferUntilPagesClosed(() => setQuickTransactionType('${t}'), { kind: 'quick:${t}', singleton: 'quick' })`),
      `quick_${t} deferred`);
  }
  for (const [setter, kind] of [
    ['setIsAddQuickLessonModalOpen', 'add-quick-lesson'],
    ['setIsAddLessonModalOpen', 'add-lesson'],
    ['setIsAddStudentModalOpen', 'add-student'],
    ['setIsAddGroupModalOpen', 'add-group'],
    ['setIsStartLessonNowModalOpen', 'start-lesson'],
  ]) {
    assert.ok(app.includes(`deferUntilPagesClosed(() => ${setter}(true), { kind: '${kind}' })`),
      `${setter} deep link deferred`);
  }
  // No external open bypasses the wrapper any more.
  assert.ok(!/^\s+openLessonControl\(/m.test(app.replace(
    'deferUntilPagesClosed(() => openLessonControl(lesson), { kind: `lesson:${lesson.id}` })', '')),
  'direct external openLessonControl is back');
}

// --- P2-1 neighbour: keyboard opens under a portal page ---
{
  assert.equal(rootBranchHidden(null), false);
  assert.equal(rootBranchHidden({ inert: true }), true);
  assert.equal(rootBranchHidden({ style: { visibility: 'hidden' } }), true);
  assert.equal(rootBranchHidden({
    getAttribute: (a: string) => (a === 'aria-hidden' ? 'true' : null),
  }), true);
  assert.equal(rootBranchHidden({ inert: false, style: { visibility: '' } }), false);

  let pages = 1;
  let rootHidden = true;
  let observerCb: (() => void) | null = null;
  const g = globalThis as Record<string, unknown>;
  const prevDoc = g.document;
  const prevMO = g.MutationObserver;
  g.document = {
    body: {},
    getElementById: () => (rootHidden ? { inert: true } : { inert: false }),
    querySelectorAll: (sel: string) =>
      sel === '[data-drill-in-page]' ? Array.from({ length: pages }) : [],
  };
  g.MutationObserver = class {
    constructor(cb: () => void) { observerCb = cb; }
    observe() { /* noop */ }
    disconnect() { /* noop */ }
  };
  try {
    const opened: string[] = [];
    deferIfRootHidden(() => opened.push('add-lesson'));
    assert.deepEqual(opened, [], 'Alt+L under portal page defers');
    pages = 0;
    observerCb?.();
    assert.deepEqual(opened, ['add-lesson']);
    // Root visible (in-root page only): stacks immediately and does
    // not cancel a pending deferred lesson tap.
    pages = 1;
    rootHidden = false;
    deferUntilPagesClosed(() => opened.push('lesson'));
    deferIfRootHidden(() => opened.push('search'));
    assert.deepEqual(opened, ['add-lesson', 'search'],
      'immediate keyboard open over in-root page');
    assert.equal(hasDeferredPageAction(), true,
      'pending deferred lesson not superseded');
    pages = 0;
    observerCb?.();
    assert.deepEqual(opened, ['add-lesson', 'search', 'lesson']);
  } finally {
    g.document = prevDoc;
    g.MutationObserver = prevMO;
  }
  const hook = read('src/hooks/useDesktopShortcuts.ts');
  assert.equal((hook.match(/deferIfRootHidden\(\(\) => setIs/g) || []).length, 6,
    'Ctrl+K + Alt add-modals defer under portal page');
}

// --- P3-1 behavioural: Escape dismisses the visible modal first ---
{
  interface Fake {
    hasAttribute: (a: string) => boolean;
    getAttribute: () => null;
    classList: { contains: () => boolean };
    querySelector: () => { click: () => void } | null;
    contains: (el: unknown) => boolean;
    inert: boolean;
    style: { visibility: string };
    parentElement: Fake | null;
  }
  function fakeEl(opts: {
    page?: boolean; inert?: boolean; parent?: Fake | null;
    containsEl?: Fake | null; closeBtn?: { click: () => void } | null;
    dismissable?: boolean;
  } = {}) {
    return {
      hasAttribute: (a: string) =>
        (a === 'data-drill-in-page' && !!opts.page)
        || (a === 'data-dismissable' && !!opts.dismissable),
      getAttribute: () => null,
      classList: { contains: () => false },
      querySelector: () => opts.closeBtn ?? null,
      contains: (el: unknown) => !!opts.containsEl && el === opts.containsEl,
      inert: opts.inert === true,
      style: { visibility: '' },
      parentElement: opts.parent ?? null,
    };
  }
  const docFor = (pages: Fake[], overlays: Fake[], dispatched: unknown[] = []) => ({
    querySelectorAll: (sel: string) =>
      sel === '[data-drill-in-page]' ? pages : overlays,
    dispatchEvent: (e: unknown) => { dispatched.push(e); return true; },
  }) as unknown as Document;

  const page = fakeEl({ page: true });
  // Sole visible delete-confirm inside the student page.
  let clicks = 0;
  const confirm = fakeEl({ closeBtn: { click: () => { clicks += 1; } } });
  let doc = docFor([page], [confirm]);
  assert.equal(escapeBelongsToOverlayOverPage(doc), true);
  assert.equal(dismissTopVisibleOverlayOverPage(doc), true);
  assert.equal(clicks, 1, 'modal close clicked, page stays');

  // Ancestor STAY modal containing the page: Escape steps the page.
  const ancestor = fakeEl({
    containsEl: page, closeBtn: { click: () => { clicks += 1; } },
  });
  doc = docFor([page], [ancestor]);
  assert.equal(topVisibleOverlayOverPage(doc), null);
  assert.equal(dismissTopVisibleOverlayOverPage(doc), false);
  assert.equal(clicks, 1, 'ancestor modal not dismissed');

  // Ancestor + inner confirm: topmost (confirm) dismisses.
  doc = docFor([page], [ancestor, confirm]);
  assert.equal(dismissTopVisibleOverlayOverPage(doc), true);
  assert.equal(clicks, 2);

  // Hidden-branch modal (pass7): excluded, page steps back to reveal.
  const hiddenBranch = fakeEl({ inert: true });
  const hiddenModal = fakeEl({
    parent: hiddenBranch, closeBtn: { click: () => { clicks += 1; } },
  });
  doc = docFor([page], [hiddenModal]);
  assert.equal(dismissTopVisibleOverlayOverPage(doc), false);
  assert.equal(clicks, 2, 'hidden modal preserved');

  // No page / no overlay: nothing to dismiss.
  assert.equal(dismissTopVisibleOverlayOverPage(docFor([], [confirm])), false);
  assert.equal(dismissTopVisibleOverlayOverPage(docFor([page], [])), false);

  // Escape-only overlay (no X): synthetic Escape on document.
  const g = globalThis as Record<string, unknown>;
  const prevKE = g.KeyboardEvent;
  g.KeyboardEvent = class {
    type: string; key: string;
    constructor(type: string, init: { key: string }) {
      this.type = type; this.key = init.key;
    }
  };
  try {
    const dispatched: Array<{ key?: string }> = [];
    const escapeOnly = fakeEl({ dismissable: true, closeBtn: null });
    doc = docFor([page], [escapeOnly], dispatched);
    assert.equal(dismissTopVisibleOverlayOverPage(doc), true);
    assert.equal(dispatched.length, 1);
    assert.equal(dispatched[0].key, 'Escape');
  } finally {
    g.KeyboardEvent = prevKE;
  }

  const hook = read('src/hooks/useDesktopShortcuts.ts');
  assert.ok(hook.includes('dismissTopVisibleOverlayOverPage(document)'),
    'desktop Escape dismisses visible modal before stepping page');
  for (const f of [
    'src/components/StudentProfileModal.tsx',
    'src/components/GroupProfileModal.tsx',
    'src/components/LessonControlModal.tsx',
    'src/components/ArabicParentReportModal.tsx',
    'src/shared/components/LernstudioSetEditorModal.tsx',
  ]) {
    assert.ok(read(f).includes('escapeBelongsToOverlayOverPage()'),
      `${f} Escape guard`);
  }
  const del = read('src/components/DeleteConfirmModal.tsx');
  assert.ok(del.includes('min-w-[44px] min-h-[44px]'), 'delete-confirm X is 44px');
  assert.ok(del.includes("aria-label={_t('إغلاق', 'Close', 'Schließen')}"),
    'delete-confirm X has trilingual name');
}

// --- P3-2 behavioural: sequencer A→B→A + focus restore ---
{
  const seq = new ToastSequencer();
  const a1 = seq.next();
  const b = seq.next();
  const a2 = seq.next();
  assert.equal(seq.isCurrent(a1), false, 'first A timer cannot clear second A');
  assert.equal(seq.isCurrent(b), false);
  assert.equal(seq.isCurrent(a2), true, 'only latest toast timer clears');
  seq.invalidate();
  assert.equal(seq.isCurrent(a2), false, 'manual clear invalidates pending');

  let focused = 0;
  const trigger = { focus: () => { focused += 1; } };
  const closeBtn = {
    tagName: 'BUTTON',
    focus: () => {},
    hasAttribute: (a: string) => a === 'data-toast-close',
  };
  const input = { tagName: 'INPUT', focus: () => {}, hasAttribute: () => false };
  const body = { tagName: 'BODY', focus: () => {}, hasAttribute: () => false };
  assert.equal(restoreToastFocus(trigger, closeBtn, () => true), true,
    'focus on expiring close button returns to trigger');
  // Pass9 P3-4: <body> is a legitimate resting place (tap on empty
  // space) — restoring from it stole focus. Only the toast's own
  // close button restores now.
  assert.equal(restoreToastFocus(trigger, body, () => true), false,
    'focus on body is never stolen back (pass9 P3-4)');
  assert.equal(restoreToastFocus(trigger, input, () => true), false,
    'focus user moved elsewhere is never stolen');
  assert.equal(restoreToastFocus(trigger, closeBtn, () => false), false,
    'disconnected trigger is not focused');
  assert.equal(focused, 1);

  const hook = read('src/shared/useLocalToast.ts');
  assert.ok(hook.includes('setToastMsg(null);'), 'clear-first for re-announce');
  assert.ok(hook.includes('requestAnimationFrame(show)'), 'text lands next frame');
  assert.ok(hook.includes('sequencer.isCurrent(token)'), 'A-B-A timer guard');

  // Global toast: same clear-first + token in AppContext triggerToast.
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('globalToastSeqRef'), 'global toast sequence token');
  assert.ok(ctx.includes('setGlobalToastMsg(null);'), 'global clear-first');
  assert.ok(!ctx.includes('prev === msg ? null : prev'),
    'old A-B-A early-clear shape is back');

  // Header + StudentPhoneSync now have persistent regions.
  const header = read('src/components/Header.tsx');
  assert.ok(header.includes('Pass8 P3-2: persistent empty live region'));
  assert.ok(header.includes('role="status" aria-live="polite" aria-atomic="true" className="sr-only"'));
  const sps = read('src/components/StudentPhoneSyncModal.tsx');
  assert.ok(sps.includes('role="status" aria-live="polite" aria-atomic="true" className="sr-only"'));
  assert.ok(sps.includes('data-toast-close="true"'));
  assert.ok(sps.includes('min-w-[44px] min-h-[44px]'), 'phone-sync toast close 44px');
  assert.ok(sps.includes('onClick={clearToast}'), 'close restores focus via hook');

  const lern = read('src/shared/components/LernstudioView.tsx');
  assert.ok(lern.includes('data-toast-close="true"'));
  assert.ok(lern.includes('rounded-lg cursor-pointer shrink-0'), 'lernstudio toast close compact');
  assert.ok(lern.includes('onClick={clearCopiedSetMessage}'));
  assert.ok(!lern.includes('✕'), 'text glyph close replaced by icon');

  // All 11 pass7 locals + phone-sync use the shared hook; no local
  // setTimeout-clear toast shape remains in them.
  const locals = [
    'src/components/ActionPlansView.tsx',
    'src/components/ComplaintsSystemView.tsx',
    'src/components/HodFamiliesView.tsx',
    'src/components/HodHubView.tsx',
    'src/components/HodStudentsView.tsx',
    'src/components/SchoolScheduleView.tsx',
    'src/components/SchoolSettingsSection.tsx',
    'src/components/StageCommunicationView.tsx',
    'src/components/TermVisitPlannerView.tsx',
    'src/components/desktop/DesktopTopBar.tsx',
    'src/shared/components/LernstudioView.tsx',
    'src/components/StudentPhoneSyncModal.tsx',
    // Neighbour toast systems found in verify pass:
    'src/components/LessonControlModal.tsx',
    'src/components/ScheduleView.tsx',
    'src/components/SettingsView.tsx',
    'src/components/HomeworkFollowUpModal.tsx',
  ];
  for (const f of locals) {
    const src = read(f);
    assert.ok(src.includes('useLocalToast('), `${f} uses shared toast hook`);
    assert.ok(!/setTimeout\(\(\) => set(ShowToast|ToastMsg|ToastMessage|CopiedSetMessage|PaymentToastMessage|CycleSaveToast|ExportToastMessage|SavedSuccessToast|CopiedGroupToast|ShowRefreshToast)/.test(src),
      `${f} old timer-clear shape is back`);
    assert.ok(src.includes('role="status" aria-live="polite" aria-atomic="true" className="sr-only"'),
      `${f} persistent live region`);
  }
}

// --- P3-3 Settings aria-disabled + guards ---
{
  const s = read('src/components/SettingsView.tsx');
  assert.ok(!/(?<!aria-)disabled=\{isBiweeklyCleanupLoading\}/.test(s),
    'cleanup disabled= is back');
  assert.ok(!/(?<!aria-)disabled=\{isWiping\}/.test(s), 'wipe disabled= is back');
  assert.equal((s.match(/aria-disabled=\{isBiweeklyCleanupLoading\}/g) || []).length, 2);
  assert.equal((s.match(/aria-disabled=\{isWiping\}/g) || []).length, 2);
  assert.ok(s.includes('if (biweeklyCleanupBusyRef.current) return;'),
    'cleanup synchronous guard');
  assert.ok(s.includes('if (wipingRef.current) return;'),
    'wipe re-entry guard (never auto/double-run)');
  assert.ok(s.includes('if (!isWiping) setShowClearConfirm(false);'),
    'wipe cancel guarded mid-wipe');
  assert.ok(s.includes('opacity-60 cursor-not-allowed')
    && s.includes('opacity-50 cursor-not-allowed'), 'busy styling kept');
  // Wipe still only runs from the confirm click handler.
  assert.equal((s.match(/await clearAllData\(\)/g) || []).length, 1);
}

console.log('✅ review20Fix8Worship: deferred external opens, desktop Escape dismisses visible modal, sequenced toasts + live regions + 44px/focus restore, Settings aria-disabled guards.');
