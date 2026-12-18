/**
 * Local toast state (review20 pass8 P3-2).
 *
 * Every local toast used the same broken shape: set the message,
 * setTimeout(clear). A repeated identical message produced no DOM
 * change in the persistent live region (no re-announcement) and the
 * FIRST timer cleared it early; A→B→A cleared the second A when the
 * first timer fired. This hook is the inAppToast pattern shared:
 * clear first, land the text next frame (empty→text is what a live
 * region announces, even when the text is identical), and a
 * sequence token so only the latest toast's timer can clear it.
 *
 * Focus: a toast with a close button (data-toast-close) used to
 * unmount on auto-expiry while focused, dropping focus to <body>.
 * The element focused when the toast was shown is remembered; on
 * expiry/manual close, ONLY if focus is still on the toast's own
 * close button does it return there. Pass9 P3-4: focus on <body>
 * is also where it legitimately sits after the user taps empty
 * space, so restoring from <body> stole focus; and the capture is
 * cleared on every show/clear/expiry so a programmatic toast can
 * never inherit a stale element from an earlier interaction.
 *
 * Pass9 P3-3: the expiry timer starts INSIDE the show frame (the
 * inAppToast pattern). Starting it before the rAF meant a frame
 * delayed past the duration (backgrounded WebView, hidden tab)
 * fired the timer first, then the late frame resurrected a toast
 * with no timer left — permanent until the next toast/unmount.
 * Pass10 P3-3: showToast's onShown callback fires in that same
 * frame, so a paired close/tab-switch timer starts when the
 * feedback actually lands — never before it (a delayed frame
 * used to close the modal before the success toast appeared).
 * A toast superseded/cleared before its frame never fires it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

/** Latest-wins token: only the current sequence may show/clear. */
export class ToastSequencer {
  private seq = 0;
  next(): number { this.seq += 1; return this.seq; }
  isCurrent(token: number): boolean { return token === this.seq; }
  invalidate(): void { this.seq += 1; }
}

interface FocusableLike {
  focus: (opts?: { preventScroll?: boolean }) => void;
  hasAttribute?: (name: string) => boolean;
}

/**
 * Return focus to `returnTo` only when focus is on the toast's own
 * close button that is about to unmount (pass9 P3-4: never from
 * <body> — that is a legitimate resting place, not stranded).
 * Returns true when focus was restored.
 */
export function restoreToastFocus(
  returnTo: FocusableLike | null,
  active: (FocusableLike & { tagName?: string }) | null,
  isConnected: (el: FocusableLike) => boolean,
): boolean {
  if (!returnTo || !isConnected(returnTo)) return false;
  const onToastClose = !!active
    && typeof active.hasAttribute === 'function'
    && active.hasAttribute('data-toast-close');
  if (!onToastClose) return false;
  returnTo.focus({ preventScroll: true });
  return true;
}

export interface LocalToast {
  /** Current message, or null while idle / in the clear-first frame. */
  toastMsg: string | null;
  showToast: (msg: string, durationMs?: number, onShown?: () => void) => void;
  clearToast: () => void;
}

export function useLocalToast(defaultDurationMs = 3000): LocalToast {
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const sequencerRef = useRef<ToastSequencer | null>(null);
  if (sequencerRef.current === null) sequencerRef.current = new ToastSequencer();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frameRef = useRef<number | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const cancelPending = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    if (frameRef.current !== null
      && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(frameRef.current);
    }
    frameRef.current = null;
  }, []);

  const restoreFocus = useCallback(() => {
    if (typeof document === 'undefined') return;
    restoreToastFocus(
      returnFocusRef.current,
      document.activeElement as HTMLElement | null,
      (el) => document.contains(el as HTMLElement),
    );
  }, []);

  const clearToast = useCallback(() => {
    sequencerRef.current?.invalidate();
    cancelPending();
    restoreFocus();
    returnFocusRef.current = null; // pass9 P3-4: never stale
    setToastMsg(null);
  }, [cancelPending, restoreFocus]);

  const showToast = useCallback((msg: string, durationMs?: number, onShown?: () => void) => {
    if (!msg) return;
    const sequencer = sequencerRef.current as ToastSequencer;
    const token = sequencer.next();
    cancelPending();
    // Pass9 P3-4: overwrite the capture on EVERY show — a toast
    // fired while focus is on <body> clears it instead of
    // inheriting the previous toast's element. Pass10: focus on
    // the LIVE toast's own close button (repeat message while the
    // user sits on Close) keeps the capture — it is still the
    // element to return to, and expiry/clear still null it, so it
    // can never go stale past this toast's lifetime.
    returnFocusRef.current = (typeof document !== 'undefined'
      && document.activeElement instanceof HTMLElement
      && document.activeElement !== document.body
      && !document.activeElement.hasAttribute('data-toast-close'))
      ? document.activeElement
      : (typeof document !== 'undefined'
        && document.activeElement instanceof HTMLElement
        && document.activeElement.hasAttribute('data-toast-close'))
        ? returnFocusRef.current
        : null;
    // Clear first so an identical repeat still mutates the live
    // region (text → empty → same text) and re-announces.
    setToastMsg(null);
    const show = () => {
      frameRef.current = null;
      if (!sequencer.isCurrent(token)) return;
      setToastMsg(msg);
      // Pass9 P3-3: expiry starts when the text actually lands, so
      // a delayed frame can never resurrect a timer-less toast.
      // Non-positive duration: no auto-expiry (caller clears, e.g.
      // cycle-save toast cleared on lesson change).
      if ((durationMs ?? defaultDurationMs) > 0) {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          // A→B→A: the first A's timer must not clear the second A.
          if (!sequencer.isCurrent(token)) return;
          restoreFocus();
          returnFocusRef.current = null; // pass9 P3-4
          setToastMsg(null);
        }, durationMs ?? defaultDurationMs);
      }
      // Pass10 P3-3: paired close/tab timers start from visibility
      // (after the expiry timer is armed, so a throwing callback
      // can never leave a timer-less toast).
      onShown?.();
    };
    if (typeof requestAnimationFrame !== 'undefined') {
      frameRef.current = requestAnimationFrame(show);
    } else {
      frameRef.current = setTimeout(show, 0) as unknown as number;
    }
  }, [cancelPending, defaultDurationMs, restoreFocus]);

  useEffect(() => () => {
    sequencerRef.current?.invalidate();
    cancelPending();
    returnFocusRef.current = null;
  }, [cancelPending]);

  return { toastMsg, showToast, clearToast };
}
