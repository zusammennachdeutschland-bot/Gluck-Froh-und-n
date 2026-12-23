/**
 * Review20 pass10 fix team (Worship/UI): 6 P3.
 * P3-1 queue dedupe was wider than tab switches — kinds now carry
 * their target (lesson:<id>, quick:<type>, search:<kind>:<id>),
 * dedupe exact-repeat only. P3-2 Teach/BasketCatch window keys
 * acted invisibly behind a drill-in page — hidden-branch guard.
 * P3-3 toast-adjacent close/tab timers started before the show
 * frame — they start from useLocalToast's onShown. P3-4 next
 * unmigrated banner surface (SmartBackupCenter + certificate /
 * recovery / homework / Arabic-report / latin-saved) had no live
 * region, glyph closes; NewGroupContacts errors polite under a
 * green check; GoogleCloudSyncCard repeat-identical hole — all
 * sequenced announcement toasts + persistent regions, errors
 * assertive, lucide-X 44px trilingual closes. P3-5 disabled-while-
 * focused in SmartBackupCenter/SchoolScheduleExport/NewGroupContacts
 * — aria-disabled + synchronous guards; GoogleCloudSyncCard
 * confirm/restore blocks return focus to the invoking button.
 * P3-6 deferred observer rescanned the whole DOM per mutation
 * batch — only a removed drill-in page subtree triggers a flush.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  deferUntilPagesClosed,
  deferredPageActionCount,
  hasDeferredPageAction,
  mutationsRemoveDrillInPage,
  nodesTouchDrillInPage,
} from '../shared/deferredTabSwitch';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
const count = (s: string, re: RegExp) => (s.match(re) || []).length;

// --- P3-1 + P3-6 behavioural: distinct targets queue, observer filter ---
{
  let pages = 1;
  let observerCb: ((records?: unknown) => void) | null = null;
  const g = globalThis as Record<string, unknown>;
  const prevDoc = g.document;
  const prevMO = g.MutationObserver;
  g.document = {
    body: {},
    getElementById: () => ({ inert: false }),
    querySelectorAll: (sel: string) =>
      sel === '[data-drill-in-page]' ? Array.from({ length: pages }) : [],
  };
  g.MutationObserver = class {
    constructor(cb: (records?: unknown) => void) { observerCb = cb; }
    observe() { /* noop */ }
    disconnect() { /* noop */ }
  };
  const pageNode = {
    matches: (sel: string) => sel === '[data-drill-in-page]',
    querySelector: () => null,
  };
  const wrapperNode = {
    matches: () => false,
    querySelector: (sel: string) => (sel === '[data-drill-in-page]' ? pageNode : null),
  };
  const plainNode = { matches: () => false, querySelector: () => null };
  try {
    // Distinct lesson / quick / search taps under a page: none drop.
    const opened: string[] = [];
    deferUntilPagesClosed(() => opened.push('lesson:A'), { kind: 'lesson:A' });
    deferUntilPagesClosed(() => opened.push('lesson:B'), { kind: 'lesson:B' });
    deferUntilPagesClosed(() => opened.push('quick:income'), { kind: 'quick:income' });
    deferUntilPagesClosed(() => opened.push('quick:expense'), { kind: 'quick:expense' });
    deferUntilPagesClosed(() => opened.push('search:student:1'),
      { kind: 'search:student:1', priority: 0 });
    deferUntilPagesClosed(() => opened.push('search:group:2'),
      { kind: 'search:group:2', priority: 0 });
    assert.equal(deferredPageActionCount(), 6, 'distinct targets all queue');
    pages = 0;
    // P3-6: an unrelated mutation batch must not flush (no rescan).
    observerCb?.([{ removedNodes: [plainNode], addedNodes: [plainNode] }]);
    assert.deepEqual(opened, [], 'unrelated mutation does not flush');
    assert.equal(deferredPageActionCount(), 6);
    // A removed drill-in page subtree flushes, priority order kept.
    observerCb?.([{ removedNodes: [wrapperNode], addedNodes: [] }]);
    assert.deepEqual(opened, [
      'search:student:1', 'search:group:2',
      'lesson:A', 'lesson:B', 'quick:income', 'quick:expense',
    ], 'both lessons and both quick types survive, tap order kept');
    assert.equal(hasDeferredPageAction(), false);

    // Exact repeats still dedupe latest-wins.
    pages = 1;
    const deduped: string[] = [];
    deferUntilPagesClosed(() => deduped.push('lesson:A1'), { kind: 'lesson:A' });
    deferUntilPagesClosed(() => deduped.push('lesson:A2'), { kind: 'lesson:A' });
    deferUntilPagesClosed(() => deduped.push('quick:1'), { kind: 'quick:income' });
    deferUntilPagesClosed(() => deduped.push('quick:2'), { kind: 'quick:income' });
    assert.equal(deferredPageActionCount(), 2, 'exact repeats dedupe');
    pages = 0;
    observerCb?.([{ removedNodes: [pageNode], addedNodes: [] }]);
    assert.deepEqual(deduped, ['lesson:A2', 'quick:2']);
  } finally {
    g.document = prevDoc;
    g.MutationObserver = prevMO;
  }

  // Observer filter units.
  assert.equal(nodesTouchDrillInPage([plainNode]), false);
  assert.equal(nodesTouchDrillInPage([pageNode]), true);
  assert.equal(nodesTouchDrillInPage([wrapperNode]), true);
  assert.equal(nodesTouchDrillInPage([null, 'text', {}]), false);
  assert.equal(mutationsRemoveDrillInPage([{ removedNodes: [plainNode] }]), false);
  assert.equal(mutationsRemoveDrillInPage([{ removedNodes: [pageNode] }]), true);
  assert.equal(mutationsRemoveDrillInPage([]), false);

  // Wiring: kinds carry the target at every call site.
  const app = read('src/App.tsx');
  assert.ok(app.includes("{ kind: `lesson:${lesson.id}`, singleton: 'lesson' }"), 'lesson kind has id');
  for (const t of ['income', 'expense', 'transfer']) {
    assert.ok(app.includes(`{ kind: 'quick:${t}', singleton: 'quick' }`), `quick:${t} kind`);
  }
  assert.ok(!app.includes("{ kind: 'lesson' }") && !app.includes("kind: 'quick-transaction'"),
    'coarse kinds gone from App');
  const search = read('src/components/GlobalSearchModal.tsx');
  for (const k of ['search:student:${student.id}', 'search:group:${group.id}',
    'search:payment:${payment.id}']) {
    assert.ok(search.includes(`kind: \`${k}\`, priority: 1`), `${k} kind`); // pass12 P3-1: was priority 0
  }
  assert.ok(!search.includes('search-target'), 'coarse search kind gone');
  const deferred = read('src/shared/deferredTabSwitch.ts');
  // Tab keep-alive (2026-12-23): hiding a kept tab is an attribute
  // flip, so the filtered observer also flushes on those — still
  // never on unrelated childList mutations.
  assert.ok(deferred.includes('|| mutationsRemoveDrillInPage(records)) flushIfPagesClosed();'),
    'deferred observer filtered to page removals + keep-alive hide flips');
  assert.ok(!deferred.includes('new MutationObserver(flushIfPagesClosed)'),
    'unfiltered observer gone');
}

// --- P3-2: hidden-branch key guards ---
{
  const teach = read('src/shared/components/LernstudioTeachPage.tsx');
  assert.ok(teach.includes("import { overlayInHiddenBranch, visibleOverlayAbove } from '../backNavigation';"));
  assert.ok(teach.includes('if (rootRef.current && overlayInHiddenBranch(rootRef.current)) return;'),
    'Teach keys guarded');
  assert.ok(teach.includes('ref={rootRef}'), 'Teach root ref attached');
  const guardAt = teach.indexOf('overlayInHiddenBranch(rootRef.current)');
  const escapeAt = teach.indexOf("if (e.key === 'Escape')", guardAt);
  assert.ok(guardAt >= 0 && escapeAt > guardAt, 'guard runs before Escape handling');
  const basket = read('src/shared/components/games/LernstudioBasketCatchGame.tsx');
  assert.ok(basket.includes("createOverlayAboveCache, overlayInHiddenBranch, visibleOverlayAbove")); // pass12 P3-8
  assert.ok(basket.includes(
    'if (containerRef.current && overlayInHiddenBranch(containerRef.current)) return;'),
  'BasketCatch arrows guarded');
}

// --- P3-3: onShown starts the paired timer ---
{
  const hook = read('src/shared/useLocalToast.ts');
  const showAt = hook.indexOf('const show = () => {');
  const setMsgAt = hook.indexOf('setToastMsg(msg);', showAt);
  const onShownAt = hook.indexOf('onShown?.();', showAt);
  const timerAt = hook.indexOf('timerRef.current = setTimeout(', showAt);
  assert.ok(showAt >= 0 && setMsgAt > showAt && timerAt > setMsgAt
    && onShownAt > timerAt, 'onShown fires in the show frame, expiry armed first');
  assert.ok(hook.includes('showToast: (msg: string, durationMs?: number, onShown?: () => void) => void;'));

  const cases: Array<[string, string]> = [
    ['src/components/SchoolScheduleExportModal.tsx', 'closeTimerRef.current = setTimeout(() => {'],
    ['src/components/certificates/AINameTransliterationModal.tsx', 'closeTimerRef.current = setTimeout(onClose, 1200);'],
    ['src/components/StudentProfileModal.tsx', "saveTabTimerRef.current = setTimeout(() => setActiveTab('overview'), 1000);"],
  ];
  for (const [file, timer] of cases) {
    const src = read(file);
    const at = src.indexOf(timer);
    assert.ok(at >= 0, `${file} paired timer present`);
    const before = src.slice(Math.max(0, at - 400), at);
    assert.ok(before.includes('() => {'),
      `${file} paired timer starts inside the onShown callback`);
  }
}

// --- P3-4: banner live regions ---
{
  const polite = 'role="status" aria-live="polite" aria-atomic="true" className="sr-only"';
  const assertive = 'role="alert" aria-live="assertive" aria-atomic="true" className="sr-only"';

  const smart = read('src/components/SmartBackupCenter.tsx');
  assert.ok(smart.includes('useLocalToast'), 'SmartBackup announcement toasts');
  assert.ok(count(smart, /role="status" aria-live="polite"/g) >= 4, 'SmartBackup polite regions');
  assert.ok(count(smart, /role="alert" aria-live="assertive"/g) >= 4, 'SmartBackup assertive regions');
  assert.ok(!smart.includes('✕'), 'glyph closes gone');
  assert.equal(count(smart, /data-toast-close/g), 4, 'four banner closes');
  assert.ok(count(smart, /min-w-\[44px\] min-h-\[44px\]/g) >= 4, '44px closes');
  assert.ok(smart.includes("announceSimpleError(msg, 0)"), 'simple error assertive');
  assert.ok(smart.includes("msg.includes('❌')"), 'mixed banners classify errors');

  for (const f of [
    'src/components/certificates/CertificatePreviewModal.tsx',
    'src/components/certificates/CreateCertificateModal.tsx',
  ]) {
    const src = read(f);
    assert.ok(src.includes('useLocalToast'), `${f} toast hook`);
    assert.ok(src.includes(polite) && src.includes(assertive), `${f} both regions`);
    assert.ok(src.includes('setExportErrorMessage('), `${f} errors assertive`);
    assert.ok(!src.includes("setTimeout(() => setExportMessage('')"),
      `${f} bare clear timers gone`);
  }

  const recovery = read('src/components/sync/RecoveryTools.tsx');
  assert.ok(recovery.includes('useLocalToast') && recovery.includes(polite),
    'RecoveryTools live region');
  assert.ok(!recovery.includes('setTimeout(() => setSuccessMessage(null)'),
    'RecoveryTools bare timer gone');

  const homework = read('src/shared/components/LernstudioHomeworkModal.tsx');
  assert.ok(homework.includes('useLocalToast') && homework.includes(polite),
    'Homework verb-group live region');
  assert.ok(!homework.includes('setTimeout(() => setVerbGroupSaveSuccess(null)'),
    'Homework bare timer gone');

  const arabic = read('src/components/ArabicParentReportModal.tsx');
  assert.ok(arabic.includes('useLocalToast') && arabic.includes(polite),
    'Arabic auto-saved live region');
  assert.ok(!arabic.includes('setAutoSavedNotice'), 'Arabic boolean notice gone');

  const student = read('src/components/StudentProfileModal.tsx');
  assert.ok(student.includes('latinSavedToast'), 'latin-saved toast');
  assert.ok(!student.includes('isLatinSaved'), 'latin boolean gone');
  assert.ok(count(student, /role="status" aria-live="polite"/g) >= 2,
    'student save + latin regions');

  const contacts = read('src/components/NewGroupContactsPromptModal.tsx');
  assert.ok(contacts.includes(assertive), 'contacts assertive region');
  assert.ok(count(contacts, /showStatusError\(/g) >= 5,
    'all contacts error paths assertive');
  assert.ok(contacts.includes('AlertTriangle'), 'error banner icon, not green check');

  const card = read('src/components/GoogleCloudSyncCard.tsx');
  assert.ok(card.includes('feedbackSuccessAnnounce') && card.includes('feedbackErrorAnnounce'),
    'card announcement toasts (repeat re-announces)');
  assert.ok(card.includes('{feedbackSuccessAnnounce ?? \'\'}')
    && card.includes('{feedbackErrorAnnounce ?? \'\'}'), 'card regions read announcements');
  assert.ok(card.includes('data-toast-close'), 'card feedback close focus return');
}

// --- P3-5: aria-disabled + guards + focus return ---
{
  for (const f of [
    'src/components/SmartBackupCenter.tsx',
    'src/components/SchoolScheduleExportModal.tsx',
    'src/components/NewGroupContactsPromptModal.tsx',
  ]) {
    const src = read(f);
    assert.ok(!/(?<!aria-)disabled[=:]/.test(src),
      `${f}: no disabled= left (focus would drop to body)`);
    assert.ok(count(src, /aria-disabled=/g) >= 4, `${f} aria-disabled buttons`);
  }
  const smart = read('src/components/SmartBackupCenter.tsx');
  for (const ref of ['rollbackBusyRef', 'simpleExportBusyRef', 'simpleRestoreBusyRef',
    'pageBundleBusyRef', 'categoryExportBusyRef', 'selectiveRestoreBusyRef',
    'autoSnapshotBusyRef', 'emergencyBusyRef']) {
    assert.ok(smart.includes(`if (${ref}.current) return;`)
      || smart.includes(`if (!file || ${ref}.current) return;`),
    `${ref} synchronous guard`);
  }
  assert.ok(smart.includes('deletingAutoSnapshot'), 'delete busy state');
  assert.ok(smart.includes('autoSnapshotsHeadingRef'), 'delete focus lands on heading');

  const school = read('src/components/SchoolScheduleExportModal.tsx');
  assert.ok(school.includes('processingRef'), 'school synchronous guard');
  assert.ok(school.includes("if (processingRef.current || selectedFormat === 'ics') return;"),
    'print guarded');
  assert.ok(school.includes("aria-label={_t('إغلاق', 'Close', 'Schließen')}"),
    'school X trilingual name');

  const contacts = read('src/components/NewGroupContactsPromptModal.tsx');
  assert.ok(contacts.includes('processingRef.current = true;')
    && contacts.includes('processingRef.current = false;'),
  'contacts synchronous guard set/cleared');

  const card = read('src/components/GoogleCloudSyncCard.tsx');
  for (const ref of ['restoreInvokeRef', 'clearInvokeRef', 'eraseInvokeRef',
    'restoreBlockRef', 'clearBlockRef', 'eraseBlockRef']) {
    assert.ok(card.includes(ref), `card ${ref}`);
  }
  assert.ok(count(card, /closeBlockReturningFocus\(/g) >= 7,
    'completion + cancel closes return focus');
  assert.ok(card.includes('invokeRef.current?.focus({ preventScroll: true })'),
    'focus returns to invoking button');
  assert.ok(card.includes('blockRef.current.contains(active)'),
    'never steals focus the user moved elsewhere');
}

console.log('review20Fix10Worship: all checks passed');
