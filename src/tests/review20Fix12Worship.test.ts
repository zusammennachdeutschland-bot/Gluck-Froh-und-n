/**
 * Review20 pass12 fix (Worship/UI): 8 P3, P3-7 dock floor partial
 * (Abdo design call — not changed here).
 * P3-1 non-singleton/priority-0 actions jumped the blocked
 * singleton queue; search opens were priority 0.
 * P3-2 17 template timer games counted down/penalised/completed
 * while covered.
 * P3-3 certificate export close/edit/delete paths unguarded.
 * P3-4 GoogleCloud Escape counted the sibling confirm as above.
 * P3-5 AiImport/ContactsUnification/StudentPhoneSync footers
 * raised by shell inset (no flushBottom).
 * P3-6 processing buttons on real disabled= in fix11/device files.
 * P3-8 Basket pause check was a full-DOM scan 25x/sec.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  deferUntilPagesClosed,
  holdDeferredSingleton,
  releaseDeferredSingleton,
} from '../shared/deferredTabSwitch';
import {
  createOverlayAboveCache,
  documentCoveredForGame,
  visibleOverlayAbove,
} from '../shared/backNavigation';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
const count = (s: string, re: RegExp) => (s.match(re) || []).length;

// --- P3-1 behavioural: nothing jumps a blocked singleton queue ---
{
  const ran: string[] = [];
  holdDeferredSingleton('lesson'); // lesson A showing
  deferUntilPagesClosed(() => ran.push('lessonB'),
    { kind: 'lesson:b', priority: 1, singleton: 'lesson' });
  deferUntilPagesClosed(() => ran.push('tab'),
    { kind: 'tab', priority: 0 });
  deferUntilPagesClosed(() => ran.push('add'),
    { kind: 'add-student', priority: 1 });
  assert.deepEqual(ran, [], 'tab/add must not jump queued lesson B');
  releaseDeferredSingleton('lesson'); // A closes -> B opens, held
  assert.deepEqual(ran, ['lessonB'], 'B reveals first, tab still held');
  releaseDeferredSingleton('lesson'); // B closes
  assert.deepEqual(ran, ['lessonB', 'tab', 'add'],
    'queued actions then flush in priority order');
  // No singleton queued: a tab landing still runs while a
  // singleton consumer is held (nothing waits behind it).
  holdDeferredSingleton('quick');
  deferUntilPagesClosed(() => ran.push('tab2'), { kind: 'tab', priority: 0 });
  assert.equal(ran[ran.length - 1], 'tab2', 'tab runs with empty singleton queue');
  releaseDeferredSingleton('quick');

  const search = read('src/components/GlobalSearchModal.tsx');
  assert.equal(count(search, /priority: 1, singleton: 'search'/g), 3,
    'search opens are priority 1 like other explicit opens');
  assert.ok(!search.includes("priority: 0, singleton: 'search'"));
}

// --- P3-2/P3-8 behavioural: covered check + cache ---
{
  const fakeEl = (over: Record<string, unknown> = {}) => ({
    classList: { contains: () => false },
    getAttribute: () => null,
    style: {},
    parentElement: null,
    contains: () => false,
    ...over,
  });
  const docWith = (overlays: unknown[], hidden = false) => ({
    hidden,
    querySelectorAll: () => overlays,
  }) as never;
  assert.equal(documentCoveredForGame(docWith([])), false, 'uncovered game ticks');
  assert.equal(documentCoveredForGame(docWith([fakeEl()])), true,
    'modal/page over the game pauses the timer');
  assert.equal(documentCoveredForGame(docWith([], true)), true,
    'hidden tab pauses the timer');
  assert.equal(documentCoveredForGame(docWith([
    fakeEl({ classList: { contains: (c: string) => c === 'pointer-events-none' } }),
  ])), false, 'decorative effect layer does not pause');

  const games = ('BridgeBuilder ColorMaster FactoryMachine FollowClues '
    + 'IslandCrossing PitStop PuzzleMasters RobotRepair RocketCountdown '
    + 'SpaceFleet Submarine TargetAttack TeamAuction TowerArchitects '
    + 'VendingMachine WordRhythm WordWash').split(' ');
  assert.equal(games.length, 17);
  for (const g of games) {
    const src = read(`src/shared/components/games/Lernstudio${g}Game.tsx`);
    const tickAt = src.indexOf('const interval = setInterval(() => {');
    const pauseAt = src.indexOf('if (templateGameTimerCovered()) return;', tickAt);
    const decAt = src.indexOf('setTimeLeft((prev) => {', tickAt);
    assert.ok(tickAt >= 0 && pauseAt > tickAt && decAt > pauseAt,
      `${g}: covered check runs before any countdown/penalty`);
  }

  // P3-8: cache recomputes at most once per TTL.
  let scans = 0;
  const el = fakeEl();
  const origDoc = (globalThis as Record<string, unknown>).document;
  (globalThis as Record<string, unknown>).document = {
    querySelectorAll: () => { scans += 1; return []; },
  };
  try {
    let t = 1000;
    const cached = createOverlayAboveCache(200, () => t);
    cached(el as never); cached(el as never); t += 100; cached(el as never);
    assert.equal(scans, 1, 'ticks inside TTL reuse the scan');
    t += 150; cached(el as never);
    assert.equal(scans, 2, 'scan refreshes after TTL');
  } finally {
    (globalThis as Record<string, unknown>).document = origDoc;
  }
  const basket = read('src/shared/components/games/LernstudioBasketCatchGame.tsx');
  assert.ok(basket.includes('const overlayAboveCached = createOverlayAboveCache();')
    && basket.includes('overlayAboveCached(containerRef.current)'),
  'Basket simulation uses the cached check');
  assert.ok(basket.includes('visibleOverlayAbove(containerRef.current)'),
    'Basket arrows keep the direct key-rate check');
}

// --- P3-4 behavioural: afterOnly DOM order ---
{
  const fakeEl = (over: Record<string, unknown> = {}) => ({
    classList: { contains: () => false },
    getAttribute: () => null,
    style: {},
    parentElement: null,
    contains: () => false,
    ...over,
  });
  // Erase confirm (top) vs clear sibling rendered BEFORE it:
  // compareDocumentPosition(clear) = PRECEDING (2), not FOLLOWING.
  const erase = fakeEl({ compareDocumentPosition: () => 2 });
  const clear = fakeEl();
  const docWith = (overlays: unknown[]) => ({
    querySelectorAll: () => overlays,
  }) as never;
  assert.equal(
    visibleOverlayAbove(erase as never, docWith([clear]), { afterOnly: true }),
    false, 'sibling confirm before top confirm is not above it');
  const laterModal = fakeEl();
  const erase2 = fakeEl({ compareDocumentPosition: () => 4 });
  assert.equal(
    visibleOverlayAbove(erase2 as never, docWith([laterModal]), { afterOnly: true }),
    true, 'overlay after the confirm still owns Escape');
  assert.equal(visibleOverlayAbove(erase as never, docWith([clear])), true,
    'default any-overlay behaviour unchanged for Teach/Basket');
  const card = read('src/components/GoogleCloudSyncCard.tsx');
  assert.ok(card.includes(
    'visibleOverlayAbove(topEl, undefined, { afterOnly: true })'),
  'GoogleCloud Escape uses DOM-order check');
}

// --- P3-3: certificate close paths guarded ---
{
  const preview = read('src/components/certificates/CertificatePreviewModal.tsx');
  assert.ok(!preview.includes('onClick={onClose}'),
    'preview backdrop/X no longer bare onClose');
  assert.ok(count(preview, /closeUnlessExporting/g) >= 3
    && preview.includes('if (exportingRef.current) return;\n    deleteCertificate'),
  'preview close/edit/delete share the export guard');
  const create = read('src/components/certificates/CreateCertificateModal.tsx');
  assert.ok(create.includes('onBack={closeUnlessExporting}')
    && count(create, /onClick=\{closeUnlessExporting\}/g) >= 2,
  'create shell-back + footer/success close share the export guard');
}

// --- P3-5: flushBottom footers ---
{
  for (const [file, footer] of [
    ['src/components/AiImportModal.tsx', 'pb-[max(16px,env(safe-area-inset-bottom,16px))]'],
    ['src/components/ContactsUnificationModal.tsx', 'pb-[max(10px,env(safe-area-inset-bottom,10px))]'],
    ['src/components/StudentPhoneSyncModal.tsx', 'pb-[max(6px,env(safe-area-inset-bottom,6px))]'],
  ] as const) {
    const src = read(file);
    assert.ok(src.includes('flushBottom'), `${file}: shell flushBottom`);
    assert.ok(src.includes(footer), `${file}: footer owns the inset`);
  }
}

// --- P3-6: processing buttons aria-disabled, validity stays disabled ---
{
  const cases: Array<[string, string[]]> = [
    ['src/components/ArabicParentReportModal.tsx',
      ['aria-disabled={isSendingReport}', 'aria-disabled={isSharingCertPdf}',
       'aria-disabled={isSharingCard}', 'aria-disabled={isCreatingPortalLink}']],
    ['src/components/GrainRecordingDetailsSheet.tsx',
      ['aria-disabled={isRetrying}', 'aria-disabled={isGeneratingDraft}']],
    ['src/components/GrainRecordingsLibraryView.tsx',
      ['aria-disabled={isSyncing}', 'aria-disabled={isRetrying && entry.primaryAction']],
    ['src/components/GrainSettingsCard.tsx',
      ['aria-disabled={isSaving}', 'aria-disabled={isTesting}',
       'aria-disabled={isSyncing}', 'aria-disabled={isDisconnecting}']],
    ['src/components/GrainLessonMatcherPanel.tsx',
      ['aria-disabled={extractingContent}', 'aria-disabled={syncing}',
       'aria-disabled={analyzingRecordingId === rec.id}']],
    ['src/shared/components/GrammarPageImagesPanel.tsx',
      ['aria-disabled={busy}']],
    ['src/components/sync/PairingWizard.tsx', ['aria-disabled={isPairing}']],
    ['src/components/GroupProfileModal.tsx', ['aria-disabled={isSubmittingStudent}']],
    ['src/components/LessonReminderModal.tsx', ['aria-disabled={isSavingWhatsAppLink}']],
  ];
  for (const [file, pins] of cases) {
    const src = read(file);
    for (const pin of pins) assert.ok(src.includes(pin), `${file}: ${pin}`);
  }
  const arabic = read('src/components/ArabicParentReportModal.tsx');
  assert.ok(!/(?<!aria-)disabled=\{isSendingReport\}/.test(arabic)
    && !/(?<!aria-)disabled=\{isSharingCertPdf\}/.test(arabic),
  'ArabicParent footer processing buttons keep focus');
  assert.equal(count(arabic, /aria-disabled=\{isSendingReport\}/g), 3,
    'all three send buttons converted');
}

console.log('review20Fix12Worship: all checks passed');
