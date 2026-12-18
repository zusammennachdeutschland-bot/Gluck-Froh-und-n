/**
 * Review20 pass9 fix team A (UI/toast/settings/deferred): 6 P3.
 * P3-1 deferred slot collisions silently dropped explicit opens —
 * now a queue (same-kind latest-wins, tab landings before opens).
 * P3-2 hidden-overlay Escape handlers (GlobalSearch/Header drawer/
 * RecentlyDeleted) closed invisibly behind a page — now guarded.
 * P3-3 toast expiry timer started before the show rAF — a delayed
 * frame resurrected a permanent toast; timer now starts in-frame
 * (useLocalToast + global triggerToast). P3-4 toast focus restore
 * stole focus from <body>/stale captures — close-button only,
 * capture cleared every show/clear/expiry. P3-5 unmigrated banners
 * had no live region / old timer shape; AINameTransliteration toast
 * was never rendered — all migrated/rendered. P3-6 GoogleCloudSyncCard
 * destructive dialogs used disabled= — aria-disabled + synchronous
 * guards; erase Cancel during the gate check aborts (never auto).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  deferIfRootHidden,
  deferUntilPagesClosed,
  deferredPageActionCount,
  goToTabWhenPagesClosed,
  hasDeferredPageAction,
} from '../shared/deferredTabSwitch';
import { restoreToastFocus } from '../shared/useLocalToast';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

// --- P3-1 behavioural: deferred queue, no silent drop ---
{
  let pages = 1;
  let rootHidden = true;
  let observerCount = 0;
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
    constructor(cb: () => void) { observerCount += 1; observerCb = cb; }
    observe() { /* noop */ }
    disconnect() { /* noop */ }
  };
  try {
    // Lesson tap, then widget quick-expense, then Alt+tab: none evict.
    const opened: string[] = [];
    deferUntilPagesClosed(() => opened.push('lesson'), { kind: 'lesson' });
    deferUntilPagesClosed(() => opened.push('quick-expense'), { kind: 'quick-transaction' });
    goToTabWhenPagesClosed('payments', (t) => opened.push(`tab:${t}`));
    assert.deepEqual(opened, [], 'nothing lands under an open page');
    assert.equal(deferredPageActionCount(), 3);
    pages = 0;
    observerCb?.();
    assert.deepEqual(opened, ['tab:payments', 'lesson', 'quick-expense'],
      'tab landing first, explicit opens after, tap order within priority');
    assert.equal(hasDeferredPageAction(), false);
    assert.equal(observerCount, 1, 'one shared observer for the queue');

    // Same-kind dedupe latest-wins: tab, lesson, quick.
    pages = 1;
    const deduped: string[] = [];
    goToTabWhenPagesClosed('students', (t) => deduped.push(`tab:${t}`));
    goToTabWhenPagesClosed('settings', (t) => deduped.push(`tab:${t}`));
    // Pass10 P3-1: dedupe is exact-target only (lesson:<id>,
    // quick:<type>); distinct targets queue (fix10 test).
    deferUntilPagesClosed(() => deduped.push('lesson:A'), { kind: 'lesson:1' });
    deferUntilPagesClosed(() => deduped.push('lesson:B'), { kind: 'lesson:1' });
    deferUntilPagesClosed(() => deduped.push('quick:income'), { kind: 'quick:income' });
    deferUntilPagesClosed(() => deduped.push('quick:expense'), { kind: 'quick:income' });
    deferUntilPagesClosed(() => deduped.push('add-student'), { kind: 'add-student' });
    assert.equal(deferredPageActionCount(), 4, 'same-kind deduped, unlike kinds kept');
    pages = 0;
    observerCb?.();
    assert.deepEqual(deduped, ['tab:settings', 'lesson:B', 'quick:expense', 'add-student']);

    // Deferred keyboard open (root hidden) must not evict a lesson.
    pages = 1;
    rootHidden = true;
    const kb: string[] = [];
    deferUntilPagesClosed(() => kb.push('lesson'), { kind: 'lesson' });
    deferIfRootHidden(() => kb.push('search'), { kind: 'global-search' });
    assert.deepEqual(kb, []);
    pages = 0;
    observerCb?.();
    assert.deepEqual(kb, ['lesson', 'search'], 'both explicit opens survive');

    // Immediate action does not supersede a pending deferred open
    // (page just closed, observer callback not yet delivered).
    pages = 1;
    const imm: string[] = [];
    deferUntilPagesClosed(() => imm.push('lesson'), { kind: 'lesson' });
    pages = 0;
    goToTabWhenPagesClosed('home', (t) => imm.push(`tab:${t}`));
    assert.deepEqual(imm, ['tab:home', 'lesson'],
      'pending lesson flushed in priority order, not dropped');

    // A flushed action that opens a page again keeps the rest queued.
    pages = 1;
    const requeue: string[] = [];
    deferUntilPagesClosed(() => { requeue.push('lesson'); pages = 1; }, { kind: 'lesson' });
    deferUntilPagesClosed(() => requeue.push('quick'), { kind: 'quick-transaction' });
    pages = 0;
    observerCb?.();
    assert.deepEqual(requeue, ['lesson'], 'rest not run under the reopened page');
    assert.equal(deferredPageActionCount(), 1, 'rest stays queued, not dropped');
    pages = 0;
    observerCb?.();
    assert.deepEqual(requeue, ['lesson', 'quick']);

    // A throwing action does not drop the rest; error surfaces.
    pages = 1;
    const afterThrow: string[] = [];
    deferUntilPagesClosed(() => { throw new Error('boom'); }, { kind: 'lesson' });
    deferUntilPagesClosed(() => afterThrow.push('quick'), { kind: 'quick-transaction' });
    pages = 0;
    assert.throws(() => observerCb?.(), /boom/);
    assert.deepEqual(afterThrow, ['quick'], 'queue continues past a failing open');
    assert.equal(hasDeferredPageAction(), false);
  } finally {
    g.document = prevDoc;
    g.MutationObserver = prevMO;
  }

  // Wiring: every explicit open carries a kind.
  const app = read('src/App.tsx');
  assert.ok(app.includes("{ kind: `lesson:${lesson.id}`, singleton: 'lesson' }"), 'lesson kind carries id');
  assert.equal((app.match(/kind: 'quick:(income|expense|transfer)'/g) || []).length, 3);
  const hook = read('src/hooks/useDesktopShortcuts.ts');
  assert.equal((hook.match(/deferIfRootHidden\(\(\) => setIs\w+\(true\), \{ kind:/g) || []).length, 6,
    'keyboard opens carry kinds');
  const search = read('src/components/GlobalSearchModal.tsx');
  assert.equal((search.match(/kind: `search:(student|group|payment):\$\{\w+\.id\}`, priority: 1/g) || []).length, 3); // pass12 P3-1: was priority 0
  assert.ok(read('src/components/OtaApprovalBanner.tsx')
    .includes("{ kind: 'ota-about', priority: 0 }"), 'OTA landing kind');
  const deferred = read('src/shared/deferredTabSwitch.ts');
  assert.ok(!deferred.includes('pendingAction'), 'single latest-action slot is gone');
}

// --- P3-2: hidden-overlay Escape guards ---
{
  const cases: Array<[string, string]> = [
    ['src/components/GlobalSearchModal.tsx', 'overlayInHiddenBranch(rootRef.current)'],
    ['src/components/Header.tsx', 'overlayInHiddenBranch(drawerRef.current)'],
    ['src/components/RecentlyDeletedModal.tsx', 'overlayInHiddenBranch(rootRef.current)'],
  ];
  for (const [file, guard] of cases) {
    const src = read(file);
    assert.ok(src.includes(guard), `${file} Escape hidden-branch guard`);
    assert.ok(src.includes("from '../shared/backNavigation'"), `${file} imports guard`);
  }
  assert.ok(read('src/components/GlobalSearchModal.tsx').includes('ref={rootRef}'));
  assert.ok(read('src/components/Header.tsx').includes('ref={drawerRef} id="main-menu-drawer"'));
  assert.ok(read('src/components/RecentlyDeletedModal.tsx').includes('ref={rootRef}'));
}

// --- P3-3 + P3-4: toast timer-in-frame + focus ---
{
  let focused = 0;
  const trigger = { focus: () => { focused += 1; } };
  const closeBtn = {
    tagName: 'BUTTON', focus: () => {},
    hasAttribute: (a: string) => a === 'data-toast-close',
  };
  const body = { tagName: 'BODY', focus: () => {}, hasAttribute: () => false };
  const input = { tagName: 'INPUT', focus: () => {}, hasAttribute: () => false };
  assert.equal(restoreToastFocus(trigger, closeBtn, () => true), true,
    'only the toast close button restores focus');
  assert.equal(restoreToastFocus(trigger, body, () => true), false,
    'body is a legitimate resting place, never stolen from');
  assert.equal(restoreToastFocus(trigger, null, () => true), false);
  assert.equal(restoreToastFocus(trigger, input, () => true), false);
  assert.equal(focused, 1);

  const hook = read('src/shared/useLocalToast.ts');
  const showAt = hook.indexOf('const show = () => {');
  const setMsgAt = hook.indexOf('setToastMsg(msg);', showAt);
  const timerAt = hook.indexOf('timerRef.current = setTimeout(', showAt);
  const frameAt = hook.indexOf('requestAnimationFrame(show)', showAt);
  assert.ok(showAt >= 0 && setMsgAt > showAt && timerAt > setMsgAt && frameAt > timerAt,
    'expiry timer starts inside the show frame, after the text lands');
  assert.ok(!hook.includes("tagName === 'BODY'"), 'body-stranded restore is gone');
  assert.ok((hook.match(/returnFocusRef\.current = null/g) || []).length >= 3,
    'focus capture cleared on clear/expiry/unmount (never stale)');
  assert.ok(hook.includes('returnFocusRef.current = (typeof document'),
    'capture overwritten on every show');

  const ctx = read('src/context/AppContext.tsx');
  const toastAt = ctx.indexOf('const triggerToast = useCallback');
  const ctxShowAt = ctx.indexOf('const show = () => {', toastAt);
  const ctxSetAt = ctx.indexOf('setGlobalToastMsg(msg);', ctxShowAt);
  const ctxTimerAt = ctx.indexOf('setTimeout(() => {', ctxShowAt);
  const ctxFrameAt = ctx.indexOf('requestAnimationFrame(show)', ctxShowAt);
  assert.ok(toastAt >= 0 && ctxSetAt > ctxShowAt && ctxTimerAt > ctxSetAt
    && ctxFrameAt > ctxTimerAt,
    'global triggerToast expiry starts inside the show frame');
}

// --- P3-5: unmigrated banners migrated; AI toast rendered ---
{
  const migrated = [
    'src/components/SchoolScheduleExportModal.tsx',
    'src/components/GroupProfileModal.tsx',
    'src/components/StudentProfileModal.tsx',
    'src/components/NewGroupContactsPromptModal.tsx',
    'src/components/TeacherProfileSection.tsx',
    'src/components/certificates/AINameTransliterationModal.tsx',
  ];
  for (const f of migrated) {
    const src = read(f);
    assert.ok(src.includes('useLocalToast'), `${f} uses shared toast hook`);
    assert.ok(src.includes('role="status" aria-live="polite" aria-atomic="true" className="sr-only"'),
      `${f} persistent live region`);
  }
  const exportModal = read('src/components/SchoolScheduleExportModal.tsx');
  assert.ok(!exportModal.includes('setSuccessToast') && !exportModal.includes('setErrorFeedback'),
    'export modal old timer shape gone');
  assert.ok(exportModal.includes('role="alert"'), 'export error announces assertively');
  const group = read('src/components/GroupProfileModal.tsx');
  assert.ok(!group.includes('setStudentActionSuccess') && !group.includes('setCycleUpdateSuccessMsg'));
  const student = read('src/components/StudentProfileModal.tsx');
  assert.ok(!student.includes('setSaveSuccessToast'));
  assert.ok(student.includes('<span>{saveSuccessToast}</span>'), 'student banner renders hook msg');
  const contacts = read('src/components/NewGroupContactsPromptModal.tsx');
  assert.ok(!contacts.includes('setStatusMessage'), 'contacts old timer shape gone');
  assert.ok(contacts.includes(', 0);'), 'progress status stays until result replaces it');
  const teacher = read('src/components/TeacherProfileSection.tsx');
  assert.ok(!teacher.includes('setIsSaved'));
  const ai = read('src/components/certificates/AINameTransliterationModal.tsx');
  assert.ok(!ai.includes('setSavedToast') && !ai.includes('setParseError'));
  assert.ok(ai.includes('{savedToast && ('), 'AI saved toast is rendered');
  assert.ok(ai.includes('<span>{savedToast}</span>'), 'AI saved toast text visible');
  assert.ok(ai.includes('role="alert"'), 'AI parse error announces');
}

// --- P3-6: GoogleCloudSyncCard aria-disabled + guards, never auto ---
{
  const card = read('src/components/GoogleCloudSyncCard.tsx');
  assert.ok(!/(?<!aria-)disabled[=:]/.test(card),
    'no disabled= left in the card (focus would drop to body)');
  assert.ok((card.match(/aria-disabled=/g) || []).length >= 14,
    'all card action buttons aria-disabled');
  assert.ok(card.includes('clearBusyRef') && card.includes('eraseBusyRef')
    && card.includes('restoreBusyRef'), 'synchronous destructive guards');
  assert.ok(card.includes('if (clearBusyRef.current || actionLoading !== null) return;'),
    'clear handler guarded (was unguarded)');
  assert.ok(card.includes('eraseAttemptRef.current += 1;'),
    'erase Cancel during gate check aborts the attempt');
  assert.ok(card.includes('if (attempt !== eraseAttemptRef.current) return;'),
    'erase never auto-proceeds after cancel');
  assert.ok(card.includes('if (eraseGate?.ok && !eraseGateChecking && actionLoading === null)'),
    'erase-open button guarded while locked');
  assert.equal((card.match(/await clearCloudWorkspaceData\(\)/g) || []).length, 1,
    'exactly one clear-cloud call site');
  assert.equal((card.match(/await signOutTeacherFirebaseAndWipeDeviceData\(\)/g) || []).length, 1,
    'exactly one erase-device call site');
  assert.ok(card.includes('role="alert" aria-live="assertive"'),
    'feedback error live region');
  assert.ok(card.includes("aria-label={_t('إغلاق', 'Close', 'Schließen')}"),
    'feedback close has trilingual name');
  assert.ok(!card.includes('✕'), 'text-glyph close replaced by icon');
}

console.log('review20Fix9Worship: all checks passed');
