/**
 * Swipe-down-to-dismiss for bottom-sheet drag handles (S7-76).
 *
 * Every sheet handle in the app is marked `data-sheet-handle`. One
 * delegated touch handler (installed once from main.tsx) tracks a
 * downward drag starting on a handle, translates the sheet card with
 * the finger, and past the threshold dismisses the sheet through its
 * own close path: the overlay's close button when it has one, else a
 * click on the backdrop itself (sheets whose backdrop onClick closes).
 * Sheets with neither path simply spring back — no fake dismissal.
 */
import { OVERLAY_CLOSE_BUTTON_SELECTOR } from './backNavigation';

const DISMISS_THRESHOLD_PX = 64;
let installed = false;

export function installSheetDragDismiss(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  let handle: HTMLElement | null = null;
  let card: HTMLElement | null = null;
  let startY = 0;
  let dy = 0;

  const reset = () => {
    if (card) {
      card.style.transition = 'transform 0.18s ease-out';
      card.style.transform = '';
      const c = card;
      setTimeout(() => { c.style.transition = ''; }, 200);
    }
    handle = null;
    card = null;
    dy = 0;
  };

  document.addEventListener('touchstart', (e: TouchEvent) => {
    const target = e.target as HTMLElement | null;
    const found = target?.closest?.('[data-sheet-handle]') as HTMLElement | null;
    if (!found || e.touches.length !== 1) return;
    handle = found;
    card = (found.parentElement as HTMLElement | null) || null;
    startY = e.touches[0].clientY;
    dy = 0;
    if (card) card.style.transition = 'none';
  }, { passive: true });

  document.addEventListener('touchmove', (e: TouchEvent) => {
    if (!handle || !card || e.touches.length !== 1) return;
    dy = Math.max(0, e.touches[0].clientY - startY);
    if (dy > 0) {
      card.style.transform = `translateY(${dy}px)`;
      // The handle has touch-action:none (index.css), so the page does
      // not scroll underneath; preventDefault is belt-and-braces.
      if (e.cancelable) e.preventDefault();
    }
  }, { passive: false });

  const finish = () => {
    if (!handle) return;
    const overlay = handle.closest('.fixed.inset-0') as HTMLElement | null;
    const shouldDismiss = dy >= DISMISS_THRESHOLD_PX;
    const sheetCard = card;
    handle = null;
    card = null;
    dy = 0;
    if (!shouldDismiss || !overlay) {
      if (sheetCard) {
        sheetCard.style.transition = 'transform 0.18s ease-out';
        sheetCard.style.transform = '';
        setTimeout(() => { sheetCard.style.transition = ''; }, 200);
      }
      return;
    }
    if (sheetCard) sheetCard.style.transform = '';
    const closeBtn = overlay.querySelector(OVERLAY_CLOSE_BUTTON_SELECTOR) as HTMLButtonElement | null;
    if (closeBtn) {
      closeBtn.click();
    } else {
      // Backdrop-click sheets: a native click whose target is the
      // overlay itself runs the sheet's own onClose handler.
      overlay.click();
    }
  };

  document.addEventListener('touchend', finish, { passive: true });
  document.addEventListener('touchcancel', () => { if (handle) reset(); }, { passive: true });
}
