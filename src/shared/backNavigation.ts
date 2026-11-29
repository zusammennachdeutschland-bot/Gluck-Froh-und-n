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
