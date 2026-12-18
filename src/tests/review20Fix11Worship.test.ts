/**
 * Review20 pass11 fix team (Worship/UI): 7 P3.
 * P3-1 scoped queue kinds queued distinct taps but singleton
 * consumers overwrote the first — singleton groups run one tap
 * at a time, released by the consumer's close path.
 * P3-2 Teach/Basket keys double-closed / acted under a modal
 * opened over them — visibleOverlayAbove guard.
 * P3-3 BasketCatch simulation never paused behind a page/modal/
 * hidden tab — interval ticks skip while covered.
 * P3-4 GoogleCloudSyncCard clear/erase confirms ignored Escape —
 * shared cancel handlers (busy + erase attempt token) on Escape.
 * P3-5 SchoolScheduleExport backdrop + NewGroupContacts X/footer
 * bypassed processing guards — routed through them, X 44px
 * trilingual.
 * P3-6 certificate/recovery processing buttons on real disabled=
 * dropped focus — aria-disabled + synchronous refs.
 * P3-7 Grain matcher/settings, PairingWizard, Grammar page
 * images, Grain library banners had no sequenced live region —
 * useLocalToast announcements + persistent regions, errors
 * assertive.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  deferUntilPagesClosed,
  deferredPageActionCount,
  holdDeferredSingleton,
  isDeferredSingletonHeld,
  releaseDeferredSingleton,
} from '../shared/deferredTabSwitch';
import { visibleOverlayAbove } from '../shared/backNavigation';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
const count = (s: string, re: RegExp) => (s.match(re) || []).length;

// --- P3-1 behavioural: singleton taps reveal one at a time ---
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
  try {
    const opened: string[] = [];
    deferUntilPagesClosed(() => opened.push('lesson:A'),
      { kind: 'lesson:A', singleton: 'lesson' });
    deferUntilPagesClosed(() => opened.push('lesson:B'),
      { kind: 'lesson:B', singleton: 'lesson' });
    deferUntilPagesClosed(() => opened.push('quick:income'),
      { kind: 'quick:income', singleton: 'quick' });
    deferUntilPagesClosed(() => opened.push('quick:expense'),
      { kind: 'quick:expense', singleton: 'quick' });
    assert.equal(deferredPageActionCount(), 4);
    pages = 0;
    observerCb?.([{ removedNodes: [pageNode], addedNodes: [] }]);
    // Only the first tap renders; the rest stay queued in order
    // instead of overwriting it in the singleton consumer.
    assert.deepEqual(opened, ['lesson:A'], 'first singleton tap only');
    assert.equal(isDeferredSingletonHeld('lesson'), true);
    assert.equal(deferredPageActionCount(), 3);
    releaseDeferredSingleton('lesson'); // lesson A closes
    assert.deepEqual(opened, ['lesson:A', 'lesson:B'], 'second lesson revealed');
    releaseDeferredSingleton('lesson'); // lesson B closes
    assert.deepEqual(opened, ['lesson:A', 'lesson:B', 'quick:income']);
    releaseDeferredSingleton('quick');
    assert.deepEqual(opened,
      ['lesson:A', 'lesson:B', 'quick:income', 'quick:expense']);
    releaseDeferredSingleton('quick');
    assert.equal(deferredPageActionCount(), 0);

    // A hand-opened consumer holds the group: a queued tap waits.
    holdDeferredSingleton('search');
    deferUntilPagesClosed(() => opened.push('search:student:1'),
      { kind: 'search:student:1', priority: 0, singleton: 'search' });
    assert.ok(!opened.includes('search:student:1'),
      'queued search waits behind hand-opened profile');
    releaseDeferredSingleton('search');
    assert.ok(opened.includes('search:student:1'));
    releaseDeferredSingleton('search');

    // A throwing open releases its group (no phantom hold).
    deferUntilPagesClosed(() => { throw new Error('boom'); },
      { kind: 'lesson:X', singleton: 'lesson' });
    assert.equal(isDeferredSingletonHeld('lesson'), false,
      'failed open does not strand the singleton');
  } catch (err) {
    // The throwing-open case surfaces through the flush; anything
    // else is a real failure.
    if (!(err instanceof Error) || err.message !== 'boom') throw err;
    assert.equal(isDeferredSingletonHeld('lesson'), false);
  } finally {
    releaseDeferredSingleton('lesson');
    releaseDeferredSingleton('quick');
    releaseDeferredSingleton('search');
    g.document = prevDoc;
    g.MutationObserver = prevMO;
  }

  // Wiring: singleton groups + close-path releases.
  const app = read('src/App.tsx');
  assert.ok(app.includes("singleton: 'lesson'"), 'lesson singleton');
  assert.equal(count(app, /singleton: 'quick'/g), 3, 'quick singletons');
  assert.ok(app.includes("releaseDeferredSingleton('quick')"),
    'quick close releases');
  assert.ok(app.includes("holdDeferredSingleton('lesson')")
    && app.includes("releaseDeferredSingleton('lesson')"),
  'lesson open/close hold+release');
  const search = read('src/components/GlobalSearchModal.tsx');
  assert.equal(count(search, /singleton: 'search'/g), 3, 'search singletons');
  const students = read('src/components/StudentsView.tsx');
  assert.ok(students.includes("holdDeferredSingleton('search')")
    && count(students, /releaseDeferredSingleton\('search'\)/g) >= 3,
  'profile hold + close/not-found/unmount releases');
  const finance = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.ok(finance.includes("releaseDeferredSingleton('search')"),
    'payment consumption releases');
}

// --- P3-2 behavioural: visibleOverlayAbove ---
{
  const fakeEl = (over: Record<string, unknown> = {}) => ({
    classList: { contains: () => false },
    getAttribute: () => null,
    style: {},
    parentElement: null,
    contains: () => false,
    ...over,
  });
  const teach = fakeEl();
  const docWith = (overlays: unknown[]) => ({
    querySelectorAll: () => overlays,
  }) as never;
  assert.equal(visibleOverlayAbove(teach as never, docWith([])), false,
    'no overlay, keys act');
  assert.equal(visibleOverlayAbove(teach as never, docWith([fakeEl()])), true,
    'sibling modal above yields');
  assert.equal(visibleOverlayAbove(teach as never,
    docWith([fakeEl({ contains: () => true })])), false,
  'ancestor surface containing el is not above it');
  assert.equal(visibleOverlayAbove(teach as never,
    docWith([fakeEl({ classList: { contains: (c: string) => c === 'pointer-events-none' } })])),
  false, 'decorative pointer-events-none layer ignored');
  assert.equal(visibleOverlayAbove(teach as never,
    docWith([fakeEl({ getAttribute: (n: string) => (n === 'aria-hidden' ? 'true' : null) })])),
  false, 'hidden-branch overlay ignored');

  const teachSrc = read('src/shared/components/LernstudioTeachPage.tsx');
  assert.ok(teachSrc.includes('visibleOverlayAbove(rootRef.current)'),
    'Teach keys yield to modal above');
  const basket = read('src/shared/components/games/LernstudioBasketCatchGame.tsx');
  // Pass12 P3-8: simulation tick uses the TTL-cached check;
  // arrows keep the direct check.
  assert.ok(basket.includes('visibleOverlayAbove(containerRef.current)')
    && basket.includes('overlayAboveCached(containerRef.current)'),
    'Basket arrows + simulation yield to modal above');
  // --- P3-3: simulation pause ---
  assert.ok(basket.includes('document.hidden'), 'Basket pauses in hidden tab');
  const tickAt = basket.indexOf('const interval = setInterval(() => {');
  const pauseAt = basket.indexOf('overlayInHiddenBranch(containerRef.current)', tickAt);
  const fallAt = basket.indexOf('const currentWords = fallingWordsRef.current;', tickAt);
  assert.ok(tickAt >= 0 && pauseAt > tickAt && fallAt > pauseAt,
    'pause check runs before any falling/lives logic');
}

// --- P3-4: GoogleCloud clear/erase Escape ---
{
  const card = read('src/components/GoogleCloudSyncCard.tsx');
  assert.ok(card.includes('const cancelClearConfirm = () => {')
    && card.includes('if (clearBusyRef.current) return;'),
  'clear cancel keeps busy guard');
  assert.ok(card.includes('const cancelEraseConfirm = () => {')
    && card.includes("if (actionLoading === 'erase') return;")
    && card.includes('eraseAttemptRef.current += 1;'),
  'erase cancel keeps busy guard + attempt invalidation');
  assert.ok(card.includes('onClick={cancelClearConfirm}')
    && card.includes('onClick={cancelEraseConfirm}'),
  'Cancel buttons share the Escape path');
  assert.ok(card.includes("event.key !== 'Escape'"), 'Escape listener');
  assert.ok(card.includes('visibleOverlayAbove(topEl, undefined, { afterOnly: true })'),
    'Escape yields to a layer above the confirm');
  assert.equal(count(card, / data-dismissable className/g), 2,
    'both confirms are dismissable overlays (Android Back too)');
}

// --- P3-5: guarded close paths ---
{
  const school = read('src/components/SchoolScheduleExportModal.tsx');
  assert.ok(!school.includes('onClick={onClose}'),
    'School backdrop no longer bare onClose');
  assert.ok(count(school, /if \(!processingRef\.current\) onClose\(\);/g) >= 2,
    'School backdrop + X guarded');
  const contacts = read('src/components/NewGroupContactsPromptModal.tsx');
  assert.ok(!contacts.includes('onClick={onClose}'),
    'NewGroup X/footer no longer bare onClose');
  assert.ok(contacts.includes('const closeUnlessProcessing = () => {')
    && count(contacts, /onClick=\{closeUnlessProcessing\}/g) === 2,
  'NewGroup X + footer guarded');
  assert.ok(contacts.includes("aria-label={_t('إغلاق', 'Close', 'Schließen')}"),
    'NewGroup X trilingual label');
  assert.ok(contacts.includes('min-w-[44px] min-h-[44px]'),
    'NewGroup X 44px target');
}

// --- P3-6: aria-disabled + synchronous guards ---
{
  for (const f of [
    'src/components/certificates/CertificatePreviewModal.tsx',
    'src/components/certificates/CreateCertificateModal.tsx',
  ]) {
    const src = read(f);
    assert.ok(!/(?<!aria-)disabled=\{isExporting\}/.test(src),
      `${f}: no disabled={isExporting} left`);
    assert.equal(count(src, /aria-disabled=\{isExporting\}/g), 5,
      `${f}: five aria-disabled export buttons`);
    assert.ok(src.includes('const exportingRef = useRef(false);')
      && count(src, /exportingRef\.current = true;/g) === 5
      && count(src, /exportingRef\.current = false;/g) === 5,
    `${f}: synchronous exporting guard set/cleared per handler`);
  }
  const recovery = read('src/components/sync/RecoveryTools.tsx');
  assert.ok(!/(?<!aria-)disabled=\{executingAction/.test(recovery),
    'RecoveryTools: no disabled= left');
  assert.equal(count(recovery, /aria-disabled=\{executingAction !== null\}/g), 6,
    'RecoveryTools confirm+cancel aria-disabled');
  assert.ok(recovery.includes('if (executingRef.current) return;'),
    'RecoveryTools synchronous guard');
  assert.ok(!recovery.includes('setExecutingAction(actionKey);\n    setConfirmedAction(null);'),
    'confirm row stays mounted while executing (focus kept)');
}

// --- P3-7: banner live regions ---
{
  const polite = 'role="status" aria-live="polite" aria-atomic="true" className="sr-only"';
  const assertive = 'role="alert" aria-live="assertive" aria-atomic="true" className="sr-only"';
  const cases: Array<[string, string[], string[]]> = [
    ['src/components/GrainLessonMatcherPanel.tsx', [assertive], ['announceError(msg, 0)']],
    ['src/components/GrainSettingsCard.tsx', [polite, assertive],
      ['announceSyncSummary(msg, 0)', '{meta.lastError ??']],
    ['src/components/sync/PairingWizard.tsx', [polite, assertive],
      ['announceSuccess(msg, 0)', 'announceError(msg, 0)']],
    ['src/shared/components/GrammarPageImagesPanel.tsx', [polite, assertive],
      ['announceStatus(msg, 0)', 'announceStatusError(msg, 0)', 'setStatusError(']],
    ['src/components/GrainRecordingsLibraryView.tsx', [polite, assertive],
      ['announceFeedbackSuccess(notice.text, 0)',
        'announceFeedbackError(notice.text, 0)']],
  ];
  for (const [file, regions, needles] of cases) {
    const src = read(file);
    assert.ok(src.includes('useLocalToast'), `${file} sequenced announcements`);
    for (const r of regions) assert.ok(src.includes(r), `${file} region ${r.slice(0, 24)}`);
    for (const n of needles) assert.ok(src.includes(n), `${file} ${n}`);
  }
  const library = read('src/components/GrainRecordingsLibraryView.tsx');
  assert.ok(!library.includes('role="status"\n          className='),
    'library visible notice no longer inserted-with-text status region');
  assert.ok(library.includes('data-toast-close')
    && library.includes('min-h-[44px] min-w-[44px]'),
  'library notice close 44px + focus return');
  const grammar = read('src/shared/components/GrammarPageImagesPanel.tsx');
  assert.ok(count(grammar, /setStatusError\(/g) >= 5,
    'grammar refusals/errors route assertive (5 refusal/error sites)');
}

console.log('review20Fix11Worship: all checks passed');
