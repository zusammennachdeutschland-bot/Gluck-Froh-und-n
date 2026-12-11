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

function labels(): { cancel: string; confirm: string } {
  const l = lang();
  if (l === 'de') return { cancel: 'Abbrechen', confirm: 'Bestätigen' };
  if (l === 'en') return { cancel: 'Cancel', confirm: 'Confirm' };
  return { cancel: 'إلغاء', confirm: 'تأكيد' };
}

const SURFACE = 'var(--surface, #ffffff)';
const TEXT = 'var(--text-main, #0f172a)';
const BORDER = 'var(--surface-border, #e2e8f0)';
const HOVER = 'var(--surface-hover, #f1f5f9)';
const PRIMARY = 'var(--primary, #0f172a)';
const PRIMARY_FG = 'var(--primary-fg, #ffffff)';

/** Promise-based in-app replacement for window.confirm(message). */
export function inAppConfirm(message: string): Promise<boolean> {
  if (typeof document === 'undefined' || !document.body) {
    return Promise.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    const { cancel, confirm } = labels();
    const overlay = document.createElement('div');
    overlay.className = 'fixed inset-0';
    overlay.setAttribute('data-dismissable', 'true');
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.6);' +
      'display:flex;align-items:center;justify-content:center;padding:16px;';

    const card = document.createElement('div');
    card.setAttribute('role', 'alertdialog');
    card.setAttribute('aria-modal', 'true');
    card.style.cssText =
      `background:${SURFACE};color:${TEXT};border:1px solid ${BORDER};` +
      'border-radius:16px;max-width:384px;width:100%;padding:20px;' +
      'box-shadow:0 20px 50px rgba(0,0,0,0.35);font-family:inherit;';

    const body = document.createElement('p');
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
    const confirmBtn = mkBtn(confirm, true);

    let settled = false;
    // N9-C8: focus trap + focus return. Remember the element that had
    // focus before the dialog opened so it can be restored on close.
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const done = (value: boolean) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      // Return focus where it was — a keyboard user must not be left
      // stranded on <body> after dismissing a confirm.
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus();
      }
      resolve(value);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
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
        if (e.shiftKey) {
          (document.activeElement === cancelBtn ? confirmBtn : cancelBtn).focus();
        } else {
          (document.activeElement === confirmBtn ? cancelBtn : confirmBtn).focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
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

/** Non-blocking in-app replacement for window.alert(message). */
export function inAppToast(message: string, durationMs = 4500): void {
  if (typeof document === 'undefined' || !document.body) return;
  if (!toastEl || !toastEl.isConnected) {
    toastEl = document.createElement('div');
    toastEl.setAttribute('role', 'status');
    toastEl.style.cssText =
      'position:fixed;left:50%;transform:translateX(-50%);' +
      'bottom:calc(96px + env(safe-area-inset-bottom, 0px));z-index:9999;' +
      `background:${TEXT};color:${SURFACE};border:1px solid ${BORDER};` +
      'border-radius:12px;padding:12px 16px;max-width:min(92vw,420px);' +
      'font-size:12px;font-weight:700;line-height:1.6;text-align:center;' +
      'box-shadow:0 12px 32px rgba(0,0,0,0.3);pointer-events:none;white-space:pre-line;';
    document.body.append(toastEl);
  }
  toastEl.textContent = message;
  toastEl.style.display = 'block';
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (toastEl) toastEl.style.display = 'none';
  }, durationMs);
}
