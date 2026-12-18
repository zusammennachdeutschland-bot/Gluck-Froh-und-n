/**
 * Deferred navigation under drill-in pages (review20 pass2/pass3,
 * pass4 P2-2 + P3-3).
 *
 * A tab switch (notification/deep-link tap, Alt+1..8, global-search
 * pick) must not land UNDER an open drill-in page: nothing visibly
 * changes, Back returns to a different tab than the page's origin,
 * and a search target gets consumed invisibly. The action is held
 * until the last page closes; guarded pages keep their guard.
 *
 * Pass4 P3-3: ONE shared MutationObserver (N taps under a long-open
 * page used to install N subtree observers). Pass9 P3-1: the single
 * latest-action slot silently dropped heterogeneous explicit opens
 * (a deferred lesson evicted by a widget quick-expense / Alt+tab /
 * keyboard open). Now deferred actions QUEUE: same-kind actions
 * dedupe latest-wins (tab switches, the same modal/lesson/quick
 * open tapped twice), unlike kinds never evict each other, and the
 * flush runs tab landings (priority 0) before explicit opens
 * (priority 1) so an open never lands under a later tab switch.
 * Within a priority, tap order (FIFO). No expiry, deliberately
 * (pass3): a page left open must not silently swallow the tap.
 * Pass10 P3-1: kinds carry their target (lesson:<id>,
 * quick:<type>, search:<kind>:<id>) — dedupe is exact-repeat only,
 * so two distinct lesson/quick/search taps both queue instead of
 * the first silently dropping. Pass10 P3-6: the deferred observer
 * only rescans when a mutation actually removes a drill-in page
 * subtree (the only change that can unblock the queue).
 */

import { useEffect, useState } from 'react';

export interface DeferredActionOptions {
  /** Same-kind deferred actions dedupe latest-wins; unlike kinds queue. */
  kind?: string;
  /** 0 = tab landing, 1 = explicit open (default). Lower flushes first. */
  priority?: number;
}

interface QueuedDeferredAction {
  action: () => void;
  kind: string | null;
  priority: number;
  seq: number;
}

let pendingQueue: QueuedDeferredAction[] = [];
let nextDeferredSeq = 0;
let flushingDeferred = false;
let observer: MutationObserver | null = null;

/** Is any drill-in page open? (Pass5 P3-2: the OTA banner hides
 * while one is — it used to float z-50 over the z-[45] page,
 * inert, covering page content.) Root injectable for tests. */
export function drillInPagesOpen(
  root?: { querySelectorAll: (sel: string) => { length: number } },
): boolean {
  const scope = root ?? (typeof document !== 'undefined' ? document : null);
  return !!scope
    && scope.querySelectorAll('[data-drill-in-page]').length > 0;
}

function pagesOpen(): boolean {
  return drillInPagesOpen();
}

/**
 * Reactive drillInPagesOpen for fixed overlays that must hide while
 * a page is open (OTA banner pass5 P3-2; floating network pill
 * pass6 P3-1 — both used to paint inert over the z-[45] page).
 * MutationObserver callbacks run before the next paint, so the
 * overlay never paints over the page; the component stays mounted
 * (state survives), it only renders null. Only page mount/unmount
 * matters — sync only when a changed subtree actually contains a
 * drill-in page, not on every Home mutation batch (1s countdowns).
 */
export function useDrillInPagesOpen(): boolean {
  const [pageOpen, setPageOpen] = useState(() => drillInPagesOpen());
  useEffect(() => {
    const sync = () => setPageOpen(drillInPagesOpen());
    sync();
    if (typeof MutationObserver === 'undefined' || !document.body) return;
    const observer = new MutationObserver((records) => {
      if (records.some((r) => nodesTouchDrillInPage(r.addedNodes)
        || nodesTouchDrillInPage(r.removedNodes))) sync();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return pageOpen;
}

/**
 * Does any node in the list IS or CONTAINS a drill-in page?
 * Duck-typed so tests can pass fakes (no Element in Node).
 */
export function nodesTouchDrillInPage(nodes: Iterable<unknown>): boolean {
  for (const n of nodes) {
    const el = n as {
      matches?: (sel: string) => boolean;
      querySelector?: (sel: string) => unknown;
    } | null;
    if (!el || typeof el.matches !== 'function') continue;
    if (el.matches('[data-drill-in-page]')) return true;
    if (typeof el.querySelector === 'function'
      && el.querySelector('[data-drill-in-page]')) return true;
  }
  return false;
}

/**
 * Pass10 P3-6: only a REMOVED drill-in page subtree can unblock
 * the deferred queue. Additions and unrelated mutations (Home 1s
 * countdowns under a long-open page) must not trigger a full-DOM
 * pagesOpen() scan on every mutation batch.
 */
export function mutationsRemoveDrillInPage(
  records: Iterable<{ removedNodes: Iterable<unknown> }> | null | undefined,
): boolean {
  // Unknown records (never from a real MutationObserver): fall
  // back to the pagesOpen() check rather than dropping the flush.
  if (!records) return true;
  for (const r of records) {
    if (nodesTouchDrillInPage(r.removedNodes)) return true;
  }
  return false;
}

function ensureDeferredObserver(): void {
  if (!observer && typeof MutationObserver !== 'undefined'
    && typeof document !== 'undefined' && document.body) {
    observer = new MutationObserver((records) => {
      if (mutationsRemoveDrillInPage(records)) flushIfPagesClosed();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
}

function flushIfPagesClosed(): void {
  if (flushingDeferred) return; // outer flush loop picks new entries up
  flushingDeferred = true;
  let firstError: unknown = null;
  try {
    while (pendingQueue.length > 0 && !pagesOpen()) {
      pendingQueue.sort((a, b) => a.priority - b.priority || a.seq - b.seq);
      const next = pendingQueue.shift() as QueuedDeferredAction;
      try {
        next.action();
      } catch (err) {
        // One failing open must not silently drop the rest of the
        // queue; surface the first error after all have run.
        if (firstError === null) firstError = err;
      }
    }
  } finally {
    flushingDeferred = false;
    if (pendingQueue.length === 0) {
      observer?.disconnect();
      observer = null;
    } else {
      // A flushed action opened a page again: the rest stay queued
      // until it closes — never dropped, never run underneath it.
      ensureDeferredObserver();
    }
  }
  if (firstError !== null) throw firstError;
}

/**
 * Run `action` now, or once the last drill-in page closes.
 * Pass9 P3-1: queued, never silently dropped. An action that can
 * run immediately joins the same priority order instead of
 * superseding a still-pending deferred open (pages may have just
 * closed before the observer callback ran).
 */
export function deferUntilPagesClosed(
  action: () => void,
  options?: DeferredActionOptions,
): void {
  const kind = options?.kind ?? null;
  if (kind !== null) {
    pendingQueue = pendingQueue.filter((q) => q.kind !== kind);
  }
  pendingQueue.push({
    action,
    kind,
    priority: options?.priority ?? 1,
    seq: nextDeferredSeq++,
  });
  if (pagesOpen()) {
    ensureDeferredObserver();
  } else {
    flushIfPagesClosed();
  }
}

/**
 * Pass8 P2-1 neighbour: is #root itself the hidden background
 * branch (a body-portal page — dispatch queue / homework
 * follow-up — is open over it)? Anything mounting inside #root
 * then is invisible + inert. Root injectable for tests.
 */
export function rootBranchHidden(
  root?: {
    inert?: boolean;
    getAttribute?: (name: string) => string | null;
    style?: { visibility?: string };
  } | null,
): boolean {
  const el = root ?? (typeof document !== 'undefined'
    ? document.getElementById('root') as unknown as {
        inert?: boolean;
        getAttribute?: (name: string) => string | null;
        style?: { visibility?: string };
      } | null
    : null);
  if (!el) return false;
  return el.inert === true
    || (typeof el.getAttribute === 'function'
      && el.getAttribute('aria-hidden') === 'true')
    || el.style?.visibility === 'hidden';
}

/**
 * Run `action` now, unless #root is hidden under a portal page —
 * then defer until pages close (shared queue). Unlike
 * deferUntilPagesClosed, the immediate path does not supersede a
 * pending deferred action: opening an add-modal over an in-root
 * page must not cancel a lesson tap deferred under that page.
 * Keyboard opens (Alt+L…, Ctrl+K) use this: they stack visibly
 * over in-root pages, but would mount invisibly under a portal
 * page.
 */
export function deferIfRootHidden(
  action: () => void,
  options?: DeferredActionOptions,
): void {
  if (rootBranchHidden()) {
    deferUntilPagesClosed(action, options);
  } else {
    action();
  }
}

/** Deferred tab switch through the shared queue (same-kind latest-wins). */
export function goToTabWhenPagesClosed(
  tab: string,
  setActiveTab: (tab: string) => void,
): void {
  deferUntilPagesClosed(() => setActiveTab(tab), { kind: 'tab', priority: 0 });
}

/** Test/diagnostic: is an action currently deferred? */
export function hasDeferredPageAction(): boolean {
  return pendingQueue.length > 0;
}

/** Test/diagnostic: how many actions are currently deferred? */
export function deferredPageActionCount(): number {
  return pendingQueue.length;
}
