/**
 * In-app confirm dialog + toast (S7-71, seventh review 2026-12-09).
 *
 * Replaces the remaining window.confirm / window.alert call sites: native
 * dialogs can be swallowed or shown unlocalized in the Android WebView,
 * and they block the JS thread. These render plain DOM appended to
 * <body> (no React / context dependency), so they also work from the
 * ErrorBoundary, the corrupt-data screen, homework and Lernstudio —
 * places outside AppProvider where triggerToast is unavailable.
 *
 * Styling uses the app's theme CSS variables with neutral fallbacks, so
 * the dialog follows light/dark/amoled + accent without fixed colours.
 * Buttons are full-width labelled actions (not dock/tab/header icons),
 * min-height 44px. The overlay carries an X-less cancel button; Android
 * back dismisses it via the generic overlay fallback (data-dismissable
 * + Escape handler below) and resolves as "cancel".
 */

function lang(): string {
  try {
    return document.documentElement.getAttribute('lang') || 'ar';
  } catch {
    return 'ar';
  }
}

function labels(): { cancel: string; confirm: string; title: string } {
  const l = lang();
  if (l === 'de') return { cancel: 'Abbrechen', confirm: 'Bestätigen', title: 'Bestätigung' };
  if (l === 'en') return { cancel: 'Cancel', confirm: 'Confirm', title: 'Confirmation' };
  return { cancel: 'إلغاء', confirm: 'تأكيد', title: 'تأكيد' };
}

const SURFACE = 'var(--surface, #ffffff)';
const TEXT = 'var(--text-main, #0f172a)';
const BORDER = 'var(--surface-border, #e2e8f0)';
const HOVER = 'var(--surface-hover, #f1f5f9)';
const PRIMARY = 'var(--primary, #0f172a)';
const PRIMARY_FG = 'var(--primary-fg, #ffffff)';

// Pass3 P3-2: stacked confirms — only the TOPMOST answers
// Escape/Tab. Each dialog's capture listener used to fire on the
// same press (stopPropagation does not stop sibling listeners on
// the same node), cancelling every open confirm at once.
const confirmStack: Array<() => void> = [];
let confirmSeq = 0;

/** Promise-based in-app replacement for window.confirm(message). */
export function inAppConfirm(message: string): Promise<boolean> {
  if (typeof document === 'undefined' || !document.body) {
    return Promise.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    const { cancel, confirm, title } = labels();
    const overlay = document.createElement('div');
    overlay.className = 'fixed inset-0';
    overlay.setAttribute('data-dismissable', 'true');
    overlay.setAttribute('data-inapp-confirm', 'true');
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.6);' +
      'display:flex;align-items:center;justify-content:center;' +
      'padding:calc(16px + env(safe-area-inset-top,0px)) calc(16px + env(safe-area-inset-right,0px)) calc(16px + env(safe-area-inset-bottom,0px)) calc(16px + env(safe-area-inset-left,0px));';

    const card = document.createElement('div');
    card.setAttribute('role', 'alertdialog');
    card.setAttribute('aria-modal', 'true');
    // Pass4 P3-6: accessible name + description. Focus lands on
    // Cancel, so without these a screen reader announced only
    // "Cancel, button" and never the question being confirmed.
    const messageId = `inapp-confirm-msg-${++confirmSeq}`;
    card.setAttribute('aria-label', title);
    card.setAttribute('aria-describedby', messageId);
    card.style.cssText =
      `background:${SURFACE};color:${TEXT};border:1px solid ${BORDER};` +
      'border-radius:16px;max-width:384px;width:100%;padding:20px;' +
      'max-height:calc(100dvh - 32px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));overflow-y:auto;overscroll-behavior:contain;' +
      'box-shadow:0 20px 50px rgba(0,0,0,0.35);font-family:inherit;';

    const body = document.createElement('p');
    body.id = messageId;
    body.textContent = message;
    body.style.cssText = 'font-size:13px;line-height:1.7;font-weight:600;margin:0 0 16px;white-space:pre-line;';

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;';

    const mkBtn = (text: string, primary: boolean) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.style.cssText =
        'flex:1;min-height:44px;padding:10px 12px;border-radius:12px;' +
        'font-size:12px;font-weight:700;cursor:pointer;' +
        (primary
          ? `background:${PRIMARY};color:${PRIMARY_FG};border:1px solid transparent;`
          : `background:${HOVER};color:${TEXT};border:1px solid ${BORDER};`);
      return b;
    };
    const cancelBtn = mkBtn(cancel, false);
    cancelBtn.setAttribute('data-inapp-cancel', 'true');
    const confirmBtn = mkBtn(confirm, true);

    let settled = false;
    // N9-C8: focus trap + focus return. Remember the element that had
    // focus before the dialog opened so it can be restored on close.
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const stackEntry = () => done(false);
    const done = (value: boolean) => {
      if (settled) return;
      settled = true;
      const stackIdx = confirmStack.indexOf(stackEntry);
      if (stackIdx >= 0) confirmStack.splice(stackIdx, 1);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keydown', onKey, true);
      overlay.remove();
      // Return focus where it was — a keyboard user must not be left
      // stranded on <body> after dismissing a confirm.
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus();
      }
      resolve(value);
    };
    const onKey = (e: KeyboardEvent) => {
      // Only the topmost confirm owns the keyboard.
      if (confirmStack[confirmStack.length - 1] !== stackEntry) return;
      // Review20 pass7 P2-1: a confirm already open when a drill-in
      // page mounts over it is hidden+inert behind the page (shell
      // isolation). It must not eat the page's Escape/Tab or resolve
      // invisibly — the promise stays pending (never auto-confirm,
      // never silent cancel) until Back reveals it again.
      const hiddenBehindPage =
        (overlay as HTMLElement & { inert?: boolean }).inert === true
        || overlay.getAttribute('aria-hidden') === 'true'
        || overlay.style.visibility === 'hidden';
      if (hiddenBehindPage) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        done(false);
        return;
      }
      // N9-C8: trap Tab inside the dialog — without this, Tab leaves
      // the modal into the background page and a keyboard user can
      // activate background controls (including destructive actions)
      // while the confirm is open. Only two buttons exist, so Tab
      // cycles between them in either direction.
      if (e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (e.shiftKey) {
          (document.activeElement === cancelBtn ? confirmBtn : cancelBtn).focus();
        } else {
          (document.activeElement === confirmBtn ? cancelBtn : confirmBtn).focus();
        }
      }
    };
    confirmStack.push(stackEntry);
    document.addEventListener('keydown', onKey, true);
    // Belt for synthetic Escape dispatched on window (back handler).
    window.addEventListener('keydown', onKey, true);
    cancelBtn.addEventListener('click', () => done(false));
    confirmBtn.addEventListener('click', () => done(true));
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) done(false);
    });

    row.append(cancelBtn, confirmBtn);
    card.append(body, row);
    overlay.append(card);
    document.body.append(overlay);
    // Focus cancel first: destructive gates must not confirm on stray Enter.
    cancelBtn.focus();
  });
}

let toastEl: HTMLDivElement | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let toastFrame: number | null = null;
let toastObserver: MutationObserver | null = null;

/**
 * Non-blocking in-app replacement for window.alert(message).
 *
 * Review20 pass7 P3-1: ONE persistent empty live region. The old
 * shape inserted the region already containing its text (and later
 * toggled display:none->block + text in one task), which many
 * browser/SR combinations never announce; it also had no
 * inert-strip, so a drill-in page opening within its 4.5s life
 * aria-hid it. Now the element mounts empty, text lands next
 * frame, expiry clears the text instead of display:none, and the
 * element strips shell-applied inert/aria-hidden/visibility (the
 * DrillInPageShell also exempts [data-inapp-toast] outright) —
 * it is pointer-events-none with nothing focusable, so focus
 * isolation is untouched.
 */
export function inAppToast(message: string, durationMs = 4500): void {
  if (typeof document === 'undefined' || !document.body) return;
  if (!toastEl || !toastEl.isConnected) {
    toastEl = document.createElement('div');
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    toastEl.setAttribute('aria-atomic', 'true');
    toastEl.setAttribute('data-inapp-toast', 'true');
    toastEl.style.cssText =
      'position:fixed;left:50%;transform:translateX(-50%);' +
      'bottom:calc(96px + env(safe-area-inset-bottom, 0px));z-index:9999;' +
      `background:${TEXT};color:${SURFACE};border:1px solid ${BORDER};` +
      'border-radius:12px;padding:12px 16px;max-width:min(92vw,420px);' +
      'font-size:12px;font-weight:700;line-height:1.6;text-align:center;' +
      'box-shadow:0 12px 32px rgba(0,0,0,0.3);pointer-events:none;white-space:pre-line;' +
      'visibility:hidden;';
    document.body.append(toastEl);
    const el = toastEl;
    const strip = () => {
      if (el.getAttribute('aria-hidden') !== null) el.removeAttribute('aria-hidden');
      const inertEl = el as HTMLElement & { inert?: boolean };
      if (inertEl.inert) inertEl.inert = false;
      // Only un-hide while a message is showing; idle stays hidden.
      if (el.textContent && el.style.visibility === 'hidden') {
        el.style.visibility = 'visible';
      }
    };
    strip();
    if (typeof MutationObserver !== 'undefined') {
      toastObserver?.disconnect();
      toastObserver = new MutationObserver(strip);
      toastObserver.observe(el, {
        attributes: true, attributeFilter: ['aria-hidden', 'inert', 'style'],
      });
    }
  }
  const el = toastEl;
  if (toastTimer) clearTimeout(toastTimer);
  if (toastFrame !== null && typeof cancelAnimationFrame !== 'undefined') {
    cancelAnimationFrame(toastFrame);
    toastFrame = null;
  }
  // Clear first (also makes a repeated identical message announce
  // again), then set the text next frame into the existing region.
  el.textContent = '';
  el.style.visibility = 'hidden';
  const show = () => {
    toastFrame = null;
    el.textContent = message;
    el.style.visibility = 'visible';
    toastTimer = setTimeout(() => {
      el.textContent = '';
      el.style.visibility = 'hidden';
    }, durationMs);
  };
  if (typeof requestAnimationFrame !== 'undefined') {
    toastFrame = requestAnimationFrame(show);
  } else {
    toastFrame = setTimeout(show, 0) as unknown as number;
  }
}
