/**
 * Portal snapshot republish channel.
 *
 * Teacher direction (2026-11-30, P0 fix): portal snapshots publish ONLY
 * after a lesson is saved or a lesson is cancelled — no periodic or
 * background republish at all. The ~60s interval + app-start/data-change
 * auto-publish used to republish every tokened student on every pass
 * (~19,200 Firestore writes/day), because the hash dedupe never matched.
 *
 * The publisher hook (useParentPortalSnapshotPublisher) listens for this
 * event; AppContext dispatches it at the end of saveLessonReport and
 * cancelLesson. Debounce + retry live in the hook; this module is only
 * the event name + a safe dispatch helper (same pattern as backNavigation).
 */
export const PORTAL_REPUBLISH_EVENT = 'glueck-portal-republish';

/**
 * Ask the publisher hook to run a (debounced) publish pass.
 * Safe to call outside a browser (no-op when `window` is missing) and
 * never throws — publishing must never break the save/cancel flow.
 */
export function requestPortalRepublish(): void {
  try {
    // Round16: even reading window.dispatchEvent can throw (hostile
    // getter / partial WebView shim) — that read belongs inside the try.
    if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
      return;
    }
    window.dispatchEvent(new CustomEvent(PORTAL_REPUBLISH_EVENT));
  } catch {
    // Publishing is best-effort; the save/cancel itself already succeeded.
  }
}
