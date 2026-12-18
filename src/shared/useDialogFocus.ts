import { useEffect, type RefObject } from 'react';

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Fix165-L (teams 19/20): aria-modal surfaces that never moved focus in,
 * trapped Tab, isolated the background, or restored focus on close —
 * keyboard/TalkBack reached covered controls. Focus first control on
 * open, trap Tab inside, optionally inert+aria-hide sibling branches
 * (no visibility change: the surface's own backdrop covers the page),
 * restore focus to the opener on close.
 */
export function useDialogFocus(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  isolate = false,
): void {
  useEffect(() => {
    if (!active) return;
    const root = ref.current;
    if (!root) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const hidden: Array<{ el: HTMLElement; inert: boolean; ariaHidden: string | null }> = [];
    if (isolate) {
      let node: HTMLElement | null = root;
      while (node && node !== document.body) {
        const parent: HTMLElement | null = node.parentElement;
        if (!parent) break;
        Array.from(parent.children).forEach((sibling) => {
          if (sibling === node || !(sibling instanceof HTMLElement)) return;
          if (sibling.matches('[data-global-toast], [data-inapp-toast]')) return;
          hidden.push({
            el: sibling,
            inert: (sibling as HTMLElement & { inert?: boolean }).inert === true,
            ariaHidden: sibling.getAttribute('aria-hidden'),
          });
          (sibling as HTMLElement & { inert?: boolean }).inert = true;
          sibling.setAttribute('aria-hidden', 'true');
        });
        node = parent;
      }
    }
    const focusables = () =>
      Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
    // AnimatePresence mounts the panel a frame later in some surfaces.
    const raf = requestAnimationFrame(() => {
      if (!root.contains(document.activeElement)) {
        (focusables()[0] || root).focus?.({ preventScroll: true });
      }
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) { e.preventDefault(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement as HTMLElement | null;
      if (!current || !root.contains(current)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && current === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && current === last) {
        e.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey, true);
      hidden.forEach(({ el, inert, ariaHidden }) => {
        (el as HTMLElement & { inert?: boolean }).inert = inert;
        if (ariaHidden === null) el.removeAttribute('aria-hidden');
        else el.setAttribute('aria-hidden', ariaHidden);
      });
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [ref, active, isolate]);
}
