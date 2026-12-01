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
export function getDismissableOverlays(doc: Document): Element[] {
  return Array.from(doc.querySelectorAll('.fixed.inset-0:not([data-loading-screen])')).filter(
    overlayHasDismissPath
  );
}

/** The topmost closable overlay (last in DOM order), or null when none. */
export function getTopmostDismissableOverlay(doc: Document): Element | null {
  const overlays = getDismissableOverlays(doc);
  return overlays.length > 0 ? overlays[overlays.length - 1] : null;
}

/**
 * Ask the mounted views to step back one inner screen.
 * Returns true when a view handled the press (App must do nothing more).
 * Safe to call outside a browser (returns false when `window` is missing).
 */
export function requestBackStep(): boolean {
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
