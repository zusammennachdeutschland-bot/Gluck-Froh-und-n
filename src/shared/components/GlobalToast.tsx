/**
 * GlobalToast — persistent empty live region (review20 pass7 P3-1).
 *
 * The pass6 shape mounted the role="status" region only when a
 * message existed, inserted already containing its text — many
 * browser/SR combinations never announce a live region inserted
 * with content, so the common single toast (save confirmation /
 * payment-save error) could stay silent. This component is ALWAYS
 * mounted (empty + visually hidden while idle), text lands next
 * frame after `msg` changes, and clearing `msg` clears the text
 * instead of unmounting — the reliable announcement pattern.
 *
 * Portaled to <body> (dir/dark/accent live on <html>, so theme
 * survives) at z-[9999] over drill-in pages. The shell exempts
 * [data-global-toast] from background isolation; the strip
 * observer is belt-and-braces for any other inert/aria-hidden/
 * visibility application. Non-interactive (pointer-events-none,
 * nothing focusable) — focus isolation untouched.
 *
 * Integrated in AppContext.tsx (round-6 integrator): imported and
 * rendered unconditionally as `<GlobalToast msg={globalToastMsg} />`;
 * the pass6 local definition there is deleted.
 */
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export function GlobalToast({ msg }: { msg: string | null }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = useState('');

  // Text lands a frame after the region exists / after clearing,
  // so the live region observes a content change, not an insertion.
  useEffect(() => {
    if (!msg) {
      setShown('');
      return;
    }
    setShown('');
    let raf = 0;
    const show = () => setShown(msg);
    if (typeof requestAnimationFrame !== 'undefined') {
      raf = requestAnimationFrame(show);
    } else {
      raf = setTimeout(show, 0) as unknown as number;
    }
    return () => {
      if (typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(raf);
    };
  }, [msg]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const strip = () => {
      if (el.getAttribute('aria-hidden') !== null) {
        el.removeAttribute('aria-hidden');
      }
      const inertEl = el as HTMLElement & { inert?: boolean };
      if (inertEl.inert) inertEl.inert = false;
      if (el.style.visibility === 'hidden' && el.textContent?.trim()) {
        el.style.visibility = '';
      }
    };
    strip();
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(strip);
    observer.observe(el, {
      attributes: true, attributeFilter: ['aria-hidden', 'inert', 'style'],
    });
    return () => observer.disconnect();
  }, []);

  const node = (
    <div
      ref={ref}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-global-toast="true"
      className={shown
        ? 'fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] inset-x-4 mx-auto w-fit max-w-[min(92vw,36rem)] max-h-[45dvh] overflow-hidden z-[9999] pointer-events-none bg-slate-900/95 dark:bg-slate-100/95 text-white dark:text-slate-900 text-xs font-bold px-4 py-2.5 rounded-2xl shadow-2xl border border-slate-700 dark:border-slate-300 flex items-center gap-2 animate-scale-up backdrop-blur-md text-center'
        : 'sr-only'}
    >
      {shown ? (
        <>
          <span className="w-2 h-2 rounded-full bg-primary shrink-0 animate-ping" aria-hidden="true" />
          <span className="min-w-0 break-words">{shown}</span>
        </>
      ) : null}
    </div>
  );
  return typeof document !== 'undefined' && document.body
    ? createPortal(node, document.body)
    : node;
}
