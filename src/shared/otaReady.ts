/**
 * OTA bundle readiness confirmation (review 2026-12-14, problem 4).
 *
 * Previously this module called notifyAppReady() as the FIRST import in
 * main.tsx — before any app code loaded or rendered — so a freshly
 * applied bundle that crashed on boot was still marked "ready" and the
 * plugin's rollback never fired. Readiness is now confirmed only after
 * the first render has actually painted (double requestAnimationFrame
 * + a short settle so immediate boot-effect crashes surface), and only
 * when #root holds real content that is not the ErrorBoundary fallback.
 * The plugin allows 30s (appReadyTimeout in capacitor.config.ts); a
 * healthy first paint lands in well under 2s, so the margin is large.
 * A bundle that throws during module load / first render never reaches
 * the confirm call and rolls back as intended.
 */
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';

/** Settle after first paint before confirming, so a crash in the first
 * boot effects still prevents confirmation. Well inside the 30s window. */
export const OTA_READY_SETTLE_MS = 1000;

/** requestAnimationFrame never fires while the app is backgrounded —
 * applying an update then switching apps used to stall confirmation
 * past the plugin's 30s timeout and roll back a GOOD bundle. The
 * paint wait is therefore capped: after this long (or immediately
 * when already hidden) we fall through to the DOM check, which works
 * while hidden. */
export const OTA_READY_PAINT_WAIT_MAX_MS = 2500;

/** ErrorBoundary fallback headings (src/components/ErrorBoundary.tsx),
 * in every app language (Review21 localised the boundary; an
 * Arabic-only marker let an en/de crash screen confirm itself ready
 * and cancel rollback). If that is what painted, NOT ready. */
export const OTA_ERROR_FALLBACK_MARKERS = [
  'حدث خطأ غير متوقع',
  'Something went wrong',
  'Ein Fehler ist aufgetreten',
  'Ein Fehler beim Laden der Daten',
] as const;
export function isOtaErrorFallbackText(text: string | null | undefined): boolean {
  // Round19: substring-anywhere matching meant real content merely
  // CONTAINING the phrase (a lesson/note titled "Something went
  // wrong") terminally refused confirmation and rolled back a good
  // bundle. The fallback heading is the first text painted in #root,
  // so anchor at the start (after whitespace). Non-strings never throw.
  if (typeof text !== 'string') return false;
  // R40: ZW/fullwidth heading confirmed a crashed bundle ready.
  const trimmed = text.normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff\u0640\u064b-\u0652]/g, '').trimStart().toLowerCase(); // R45 case/tatweel
  return OTA_ERROR_FALLBACK_MARKERS.some((m) => trimmed.startsWith(
    m.replace(/[\u0640\u064b-\u0652]/g, '').toLowerCase()));
}

let confirmPromise: Promise<boolean> | null = null;

/** R14-12: any child of #root used to count as ready — including the
 * full-screen loading skeleton, so a bundle stuck on the skeleton
 * confirmed itself and cancelled rollback. Ready needs real content:
 * visible text or an interactive element outside the loading screen. */
export function isOtaRootReady(root: {
  childElementCount: number;
  textContent: string | null;
  querySelector?: (sel: string) => unknown;
} | null | undefined): boolean {
  // Round14: throwing childElementCount/textContent getters escaped
  // the fail-closed querySelector guard and crashed the confirm
  // loop into its fail-open catch — unreadable DOM is not ready.
  let text: string;
  try {
    const childCount45 = typeof root?.childElementCount === 'string'
      ? Number((root.childElementCount as unknown as string).normalize('NFKC')
          .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
            (d: string) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))).trim())
      : root?.childElementCount;
    if (!root || !Number.isFinite(childCount45) || (childCount45 as number) <= 0) return false; // R45
    text = String(root.textContent || '').trim();
  } catch { return false; }
  if (isOtaErrorFallbackText(text)) return false;
  // Team23: ANY loading screen still up means not ready — the shell
  // (header/nav text) around a Suspense skeleton used to satisfy the
  // text check, so a bundle whose lazy chunk was missing from the
  // OTA zip confirmed itself and rollback never fired. The confirm
  // loop polls up to 20s, so a healthy chunk still lands in time.
  let hasLoading = false;
  // Round13: a throwing querySelector read as "no loading screen"
  // and shell text confirmed a possibly-stuck bundle ready,
  // cancelling rollback. Unknown loading state fails closed; the
  // confirm loop keeps polling, so a transient DOM hiccup recovers.
  try { hasLoading = !!root.querySelector?.('[data-loading-screen]'); } catch { return false; }
  if (hasLoading) return false;
  if (text) return true;
  try { return !!root.querySelector?.('button, a, input, select, textarea, [role="button"]'); } catch { return false; }
}

/**
 * Confirm the running bundle works, after first render. Idempotent:
 * concurrent/repeat calls share one confirmation. Resolves true when
 * notifyAppReady() was sent (or off-native, where there is nothing to
 * roll back), false when the render looks crashed/empty — in which
 * case nothing is confirmed and the plugin rolls back on timeout.
 */
export function confirmOtaReadyAfterFirstRender(): Promise<boolean> {
  if (confirmPromise) return confirmPromise;
  confirmPromise = (async (): Promise<boolean> => {
    if (!Capacitor.isNativePlatform()) return true;
    // Wait for the first paint: two animation frames guarantee the
    // browser has rendered the frame React committed. Capped — rAF is
    // paused while backgrounded, and a good bundle must not roll back
    // just because Abdo switched apps right after applying.
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (!hidden) {
      await new Promise<void>((resolve) => {
        const cap = setTimeout(resolve, OTA_READY_PAINT_WAIT_MAX_MS);
        const done = () => { clearTimeout(cap); resolve(); };
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => requestAnimationFrame(done));
        } else {
          setTimeout(done, 50);
        }
      });
    }
    // Shorter settle while hidden: background timers are throttled and
    // the 30s plugin deadline is not; the DOM check below still gates.
    await new Promise<void>((resolve) => setTimeout(resolve, hidden ? 250 : OTA_READY_SETTLE_MS));
    // A slow first commit can leave #root briefly empty — keep checking
    // until 20s (plugin timeout is 30s) rather than abandoning a good
    // bundle. The ErrorBoundary fallback, though, is terminal: fail at
    // once so rollback is not delayed.
    const deadline = Date.now() + 20000;
    for (;;) {
      try {
        const root = typeof document !== 'undefined' ? document.getElementById('root') : null;
        const text = root?.textContent || '';
        if (isOtaErrorFallbackText(text)) {
          confirmPromise = null;
          return false;
        }
        if (isOtaRootReady(root)) break;
        if (Date.now() >= deadline) {
          confirmPromise = null;
          return false;
        }
      } catch {
        // Round14: DOM unreadable used to fall through and CONFIRM,
        // cancelling rollback for a possibly-crashed bundle. Keep
        // polling to the deadline instead; a transient hiccup
        // recovers, a broken bundle rolls back.
        if (Date.now() >= deadline) {
          confirmPromise = null;
          return false;
        }
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 500));
    }
    try {
      await CapacitorUpdater.notifyAppReady();
      return true;
    } catch {
      confirmPromise = null;
      return false;
    }
  })();
  return confirmPromise;
}
