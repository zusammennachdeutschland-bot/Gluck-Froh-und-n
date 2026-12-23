/**
 * Shared Android back-button step-back channel.
 *
 * The hardware back button is owned by ONE handler in App.tsx (Capacitor
 * `backButton` listener). That handler cannot see the local state of the
 * views it renders (Lernstudio teach page / game modes, Settings category
 * drill-in), so views that have an "inner" screen register here instead of
 * the handler jumping straight to Home.
 *
 * Flow: App dispatches a cancelable `glueck-back-step` event via
 * `requestBackStep()`. The topmost mounted view that can step back handles
 * it (closing its inner screen with its OWN close function — the same one
 * its visible back button uses) and calls `preventDefault()`. If nobody
 * handles it, App falls through to its modal/tab logic. Views must NOT
 * handle the event while one of their own modals is open — the generic
 * overlay fallback in App closes the modal instead.
 */
export const BACK_STEP_EVENT = 'glueck-back-step';

/**
 * The close-button selector App.tsx's `dismissTopmostOverlay()` clicks.
 * Kept here as the single source of truth for what counts as a dismissable
 * overlay: the two copies MUST stay identical — a test in
 * `src/tests/oldMiscSmallFixes.test.ts` pins App.tsx's copy against this
 * one. (F-P2-17, 2026-12-01.)
 */
export const OVERLAY_CLOSE_BUTTON_SELECTOR =
  'button:has(svg.lucide-x), button[aria-label="Close"], button[title*="Close"], button[title*="Schließen"]';

/**
 * Does this `.fixed.inset-0` overlay have a close path the back-button
 * handler in App.tsx can actually use?
 *
 * `dismissTopmostOverlay()` (App.tsx) closes an overlay in exactly two
 * ways: it dispatches an Escape keydown to window/document, and it clicks
 * the overlay's close button (OVERLAY_CLOSE_BUTTON_SELECTOR above). An
 * overlay with NEITHER an Escape handler NOR a matching close button
 * therefore closed nothing — but the old helper still counted it as
 * dismissable, so `dismissTopmostOverlay()` returned `true` and the press
 * was swallowed with no visible effect (F-P2-17).
 *
 * An overlay counts as dismissable only when one of these holds:
 *  - it carries `data-dismissable` — opt-in for overlays that close on
 *    Escape (or via a close path outside their own subtree) but show no
 *    X button. No overlay uses this yet; it exists so an Escape-only
 *    overlay added later does not silently become a swallower.
 *  - it is NOT `pointer-events-none` AND it contains a close button
 *    matching OVERLAY_CLOSE_BUTTON_SELECTOR. Decorative layers (the
 *    GameEffectsOverlay confetti/effects layers) are `pointer-events-none`
 *    and can never be interacted with, so they never count.
 *
 * Overlays with no close path are EXCLUDED here, so the press falls
 * through to the next back step (underlying modal close / view step-back /
 * tab / double-tap exit) instead of dying silently. Audit 2026-12-01 —
 * overlays with no X button and no Escape handler, all now excluded:
 * SettingsView internal modals (Cancel/Save text buttons only),
 * StageCommunicationView + ComplaintsSystemView + GoogleCloudSyncCard
 * modals ("إغلاق"/"إلغاء" text buttons only), SetupWizard (skip/enter
 * buttons only), HomeworkBonusCardOverlay (continue/skip buttons only),
 * game result overlays (Memory/TicTacToe/Wheel — restart/back buttons
 * only), CertificateCenter folder/delete modals (backdrop-click close
 * only — App.tsx never clicks the backdrop), GameEffectsOverlay victory
 * modal ("Weiter / Continue" button only) and its pointer-events-none
 * effects layers. The four modals WITH Escape handlers (GlobalSearch,
 * GroupProfile, RecentlyDeleted, StudentProfile) all also carry an X
 * button, so requiring a close button loses no Escape-only overlay.
 *
 * Non-Element inputs (plain-object test shims without querySelector) fall
 * back to `true` — the old behaviour — so the helper never crashes on a
 * fake document; real DOM elements always take the filtered path.
 */
export function overlayHasDismissPath(el: Element): boolean {
  try {
    if (typeof (el as Element).hasAttribute === 'function' && el.hasAttribute('data-dismissable')) {
      return true;
    }
    if (el.classList && el.classList.contains('pointer-events-none')) {
      return false;
    }
    if (typeof (el as Element).querySelector !== 'function') {
      return true;
    }
    return el.querySelector(OVERLAY_CLOSE_BUTTON_SELECTOR) !== null;
  } catch {
    return true;
  }
}

/**
 * Overlays that count as closable modals for back navigation.
 * Loading screens (Suspense fallbacks) are full-screen `.fixed.inset-0`
 * overlays with no close button and no Escape handler — they must never
 * swallow a back press, so they are excluded here (marked with the
 * `data-loading-screen` attribute, see LoadingScreen). (2026-11-30 P1-9.)
 * Overlays with no usable close path at all are excluded too, for the
 * same reason (F-P2-17, 2026-12-01 — see overlayHasDismissPath).
 */
/**
 * Review20 pass7 P2-1: an overlay inside a branch a drill-in page
 * isolated (inert / aria-hidden / visibility:hidden on itself or an
 * ancestor) is NOT the topmost interactive layer — the page is.
 * Counting it made Android Back / shell Escape dismiss the hidden
 * modal (silently dropping its draft) instead of stepping the page
 * back to reveal it. Fake test elements without parent/style chains
 * are treated as visible (old behaviour).
 */
export function overlayInHiddenBranch(el: Element): boolean {
  try {
    let node: Element | null = el;
    while (node) {
      const n = node as Element & {
        inert?: boolean;
        style?: { visibility?: string };
        parentElement?: Element | null;
      };
      if (n.inert === true) return true;
      if (typeof n.getAttribute === 'function'
        && n.getAttribute('aria-hidden') === 'true') return true;
      if (n.style && n.style.visibility === 'hidden') return true;
      node = n.parentElement ?? null;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Review20 pass11 P3-2: is a visible modal layer open ABOVE `el`
 * (Teach page / Basket game, neither of which is itself a
 * `.fixed.inset-0` overlay)? An add-modal / GlobalSearch /
 * RecentlyDeleted opened over the Lernstudio tab does not hide
 * the branch, so the hidden-branch guard alone let one Escape
 * close both layers and arrows act under the modal. Any visible
 * fixed overlay counts — including no-X confirms, whose own
 * Escape handler owns the press — except: loading screens,
 * pointer-events-none decorative layers (game effects), overlays
 * in a hidden branch, and an ANCESTOR overlay containing `el`
 * (the surface `el` itself lives in, never a layer above it).
 * An overlay INSIDE `el` (victory modal) does count.
 */
export function visibleOverlayAbove(
  el: Element,
  doc?: Document,
  options?: { afterOnly?: boolean },
): boolean {
  try {
    const scope = doc ?? (typeof document !== 'undefined' ? document : null);
    if (!scope || typeof scope.querySelectorAll !== 'function') return false;
    const overlays = scope.querySelectorAll(
      '.fixed.inset-0:not([data-loading-screen])',
    );
    for (const overlay of Array.from(overlays)) {
      if (overlay === el) continue;
      if (overlay.classList && overlay.classList.contains('pointer-events-none')) continue;
      if (overlayInHiddenBranch(overlay)) continue;
      if (typeof overlay.contains === 'function' && overlay.contains(el)) continue;
      // Pass12 P3-4: afterOnly (GoogleCloud confirms, which ARE
      // overlays themselves) counts only overlays AFTER `el` in DOM
      // order — the sibling confirm / an under-layer rendered
      // earlier is not "above" and must not kill Escape. Teach/
      // Basket keep the any-overlay default: a modal covering them
      // may sit earlier in the tree. No compareDocumentPosition
      // (test fakes) falls back to counting the overlay.
      if (options?.afterOnly
        && typeof el.compareDocumentPosition === 'function'
        && !(el.compareDocumentPosition(overlay) & 4)) continue;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Pass12 P3-8: TTL-cached visibleOverlayAbove for frame-rate
 * callers (Basket's 40ms simulation tick ran a full-DOM scan
 * 25x/sec). Covered state is at most ttlMs stale — a modal opening
 * pauses the game within one TTL instead of one tick. `now`
 * injectable for tests. */
export function createOverlayAboveCache(
  ttlMs = 200,
  now: () => number = () => Date.now(),
): (el: Element) => boolean {
  let lastEl: Element | null = null;
  let lastAt = -Infinity;
  let lastValue = false;
  return (el: Element) => {
    const t = now();
    if (el === lastEl && t - lastAt < ttlMs) return lastValue;
    lastEl = el; lastAt = t; lastValue = visibleOverlayAbove(el);
    return lastValue;
  };
}

/** Pass12 P3-2: is a template game (mounted in the Lernstudio tab,
 * never inside an overlay) covered right now — hidden tab, drill-in
 * page, or any visible modal over it? Document-level twin of the
 * Basket container check for the 17 timer games with no container
 * ref. Loading screens, pointer-events-none effect layers and
 * hidden-branch overlays do not count. */
export function documentCoveredForGame(doc?: Document): boolean {
  try {
    const scope = doc ?? (typeof document !== 'undefined' ? document : null);
    if (!scope) return false;
    if ((scope as Document).hidden) return true;
    if (typeof scope.querySelectorAll !== 'function') return false;
    for (const overlay of Array.from(scope.querySelectorAll(
      '.fixed.inset-0:not([data-loading-screen])'))) {
      if (overlay.classList && overlay.classList.contains('pointer-events-none')) continue;
      if (overlayInHiddenBranch(overlay)) continue;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function getDismissableOverlays(doc: Document): Element[] {
  return Array.from(doc.querySelectorAll('.fixed.inset-0:not([data-loading-screen])')).filter(
    // Drill-in pages (DrillInPageShell) are pages, not modals: Android
    // back reaches them through requestBackStep()'s page stack, never by
    // clicking a close button inside them. Modals opened INSIDE a page
    // are separate elements and still count here.
    (el) => !(typeof el.hasAttribute === 'function' && el.hasAttribute('data-drill-in-page'))
      && !overlayInHiddenBranch(el) && overlayHasDismissPath(el)
  );
}

/** The topmost closable overlay (last in DOM order), or null when none. */
export function getTopmostDismissableOverlay(doc: Document): Element | null {
  const overlays = getDismissableOverlays(doc);
  return overlays.length > 0 ? overlays[overlays.length - 1] : null;
}

/**
 * Review20 pass8 P3-1: the visible modal over/inside the top
 * drill-in page that Escape (desktop) must dismiss BEFORE the page
 * itself steps back — the same order Android Back uses in App.tsx
 * (sole overlay not containing the page dismisses first; >1
 * dismisses the topmost). Returns null when there is no page, no
 * visible dismissable overlay (hidden-branch overlays are already
 * excluded by getDismissableOverlays), or the topmost overlay is
 * the ancestor STAY modal containing the page (AI import inside
 * Add Group) — then Escape steps the page back into that modal.
 */
export function topVisibleOverlayOverPage(doc: Document): Element | null {
  try {
    // Keep-alive tabs: a page inside a hidden (inert/aria-hidden)
    // kept tab is not visible and must not claim Escape.
    const pages = Array.from(doc.querySelectorAll('[data-drill-in-page]'))
      .filter((el) => !overlayInHiddenBranch(el));
    if (pages.length === 0) return null;
    const topPage = pages[pages.length - 1];
    const overlays = getDismissableOverlays(doc);
    if (overlays.length === 0) return null;
    const top = overlays[overlays.length - 1];
    if (typeof top.contains === 'function' && top.contains(topPage)) {
      return null;
    }
    return top;
  } catch {
    return null;
  }
}

/** Does Escape currently belong to a visible modal over the top
 * page (so the page's own Escape handler must not close it)? */
export function escapeBelongsToOverlayOverPage(doc?: Document): boolean {
  const scope = doc ?? (typeof document !== 'undefined' ? document : null);
  return !!scope && topVisibleOverlayOverPage(scope) !== null;
}

/**
 * Dismiss that modal the way Android Back does: click ITS OWN close
 * button, or (Escape-only opt-in overlays with no X) dispatch a
 * synthetic Escape on document. Returns true when a modal was
 * dismissed and the page must stay.
 */
export function dismissTopVisibleOverlayOverPage(doc: Document): boolean {
  try {
    const topModal = topVisibleOverlayOverPage(doc);
    if (!topModal) return false;
    const closeBtn = topModal.querySelector(OVERLAY_CLOSE_BUTTON_SELECTOR) as
      unknown as { click: () => void } | null;
    if (closeBtn) {
      closeBtn.click();
    } else if (typeof KeyboardEvent !== 'undefined'
      && typeof doc.dispatchEvent === 'function') {
      doc.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape', code: 'Escape', bubbles: true, cancelable: true,
      }));
    } else {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Ask the mounted views to step back one inner screen.
 * Returns true when a view handled the press (App must do nothing more).
 * Safe to call outside a browser (returns false when `window` is missing).
 */
/**
 * Drill-in page stack (cards-to-pages, 2026-12-17). Each mounted
 * DrillInPageShell registers its onBack here in mount order; the LAST
 * registration is the topmost page. requestBackStep() consults this
 * stack BEFORE dispatching BACK_STEP_EVENT, so a page opened over
 * Settings/Lernstudio steps back itself instead of the view underneath
 * (whose listener registered earlier and would otherwise fire first),
 * and nested pages (parent report over lesson, student over group)
 * unwind one at a time.
 */
const drillInPageStack: Array<() => void> = [];

export function registerDrillInPage(onBack: () => void): () => void {
  drillInPageStack.push(onBack);
  return () => {
    const idx = drillInPageStack.lastIndexOf(onBack);
    if (idx >= 0) drillInPageStack.splice(idx, 1);
  };
}

export function getDrillInPageCount(): number {
  return drillInPageStack.length;
}

export function requestBackStep(): boolean {
  if (drillInPageStack.length > 0) {
    drillInPageStack[drillInPageStack.length - 1]();
    return true;
  }
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
    return false;
  }
  try {
    const event = new CustomEvent(BACK_STEP_EVENT, { cancelable: true });
    // dispatchEvent returns false when a listener called preventDefault()
    // on a cancelable event — i.e. a view stepped back.
    return window.dispatchEvent(event) === false;
  } catch {
    return false;
  }
}
