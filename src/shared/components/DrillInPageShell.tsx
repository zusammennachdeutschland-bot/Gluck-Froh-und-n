/**
 * DrillInPageShell — full-page container for the 21 large cards/modals
 * converted to dedicated drill-in pages (cards-to-pages, 2026-12-17).
 *
 * Why a shell instead of routes: the app has no router; tabs are state in
 * AppContext and these screens open from many places (student profile from
 * students/group/data-health, lesson report from home/schedule/history…).
 * The shell renders a real full-screen page (theme background, page header
 * with an icon-only 44px back button + title, no backdrop, no floating
 * card) OVER the still-mounted parent view, so the parent's filters,
 * scroll position and drafts survive untouched and Back returns to the
 * exact origin. Nested pages (parent report over lesson page, student
 * over group) stack inside their parent page's stacking context.
 *
 * Stacking: z-[45] sits above the floating dock (z-40) and below the
 * global modals (z-50: search, add-student, MCP command confirm), so a
 * global dialog can still interrupt a page, while STAY modals opened
 * from inside a page render within the page's stacking context and stay
 * above its content. A page opened from inside a STAY modal (AI import
 * from Add Group) likewise covers that modal.
 *
 * Android back: the shell registers its onBack in backNavigation's
 * drill-in stack; App's single back handler dismisses any modal inside
 * the top page first, then requestBackStep() calls the TOP page's
 * onBack — the same function the visible back button uses, including
 * unsaved-draft guards (lesson report, parent report, set editor).
 * Review20 pass2 P2-2/P2-3: Escape works on every page (16 of 21 had
 * no handler; shortcuts were blocked under the page, trapping keyboard
 * users), deferred one macrotask so a page's own guarded Escape runs
 * first — if it closed the page or opened a confirm, the shell does
 * nothing (no double-close). The page is isolated from behind it:
 * focus in on open / back on close, Tab trapped in the top page,
 * background branches inert + aria-hidden, shell title is not a heading
 * (it duplicated the top-bar and inner headings).
 * Review20 pass7 P2-1: inert alone still PAINTS — a modal/drawer/
 * confirm already open when a notification/deep-link opens a page
 * stayed visible over it while taps passed through the inert
 * subtree to the unseen page controls (blind activation, drafts
 * apparently frozen). Background branches are now also
 * visibility:hidden until the page closes, so the page is the
 * visible topmost layer and the overlay (drafts intact, confirm
 * promise still pending — never auto-resolved) is revealed
 * unchanged on Back. Non-interactive toast live regions
 * ([data-global-toast]/[data-inapp-toast], body-level,
 * pointer-events-none) are exempt so announcements still paint
 * and announce over the page. Ancestor STAY modals are not
 * siblings, so their page still covers them as before.
 */
import React, { useEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import { getDismissableOverlays, registerDrillInPage } from '../backNavigation';

export interface DrillInPageShellProps {
  /** Stable page id, e.g. 'lesson-report' — rendered as data-drill-in-page. */
  pageId: string;
  /** Page title (text, not a button). */
  title: React.ReactNode;
  /** Same close/back function the screen's old X button used (guards included). */
  onBack: () => void;
  /** Localized accessible name for the icon-only back button. */
  backLabel: string;
  /** Content column width on desktop; mobile is always full width. */
  width?: 'narrow' | 'wide' | 'full';
  dir?: 'rtl' | 'ltr';
  /**
   * Page owns the bottom safe-area inset (its pinned footer carries
   * pb-[max(…,env(safe-area-inset-bottom,…))] and must sit flush with
   * the screen bottom). Default: shell adds the inset below the page
   * content. Without this, a flush footer would be raised by the
   * shell inset with a background strip under it (Stundenbericht
   * device bug, 2026-12-18).
   */
  flushBottom?: boolean;
  children: React.ReactNode;
}

// Mount-order stack: only the TOP page answers Escape/Tab.
const shellStack: object[] = [];
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), '
  + 'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const WIDTH_CLASS: Record<NonNullable<DrillInPageShellProps['width']>, string> = {
  narrow: 'max-w-2xl',
  wide: 'max-w-5xl',
  full: 'max-w-7xl',
};

export const DrillInPageShell: React.FC<DrillInPageShellProps> = ({
  pageId,
  title,
  onBack,
  backLabel,
  width = 'wide',
  dir,
  flushBottom = false,
  children,
}) => {
  // Latest onBack without re-registering (registration order = stack order).
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const sectionRef = useRef<HTMLElement | null>(null);
  const backBtnRef = useRef<HTMLButtonElement | null>(null);
  const tokenRef = useRef<object>({});

  useEffect(() => registerDrillInPage(() => onBackRef.current()), []);

  useEffect(() => {
    const token = tokenRef.current;
    shellStack.push(token);
    const section = sectionRef.current;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Isolate background: sibling branches on the path to <body> get
    // inert + aria-hidden + visibility:hidden until unmount (pass7
    // P2-1: inert alone paints). Later-mounted global modals and
    // inAppConfirm are untouched — they interrupt the page visibly.
    // Toast live regions are exempt (non-interactive, must announce).
    const hidden: Array<{
      el: HTMLElement; inert: boolean; ariaHidden: string | null; visibility: string;
    }> = [];
    const pathNodes = new Set<HTMLElement>();
    const isolateSibling = (sibling: HTMLElement) => {
      if (hidden.some((h) => h.el === sibling)) return;
      if (sibling.matches('[data-global-toast], [data-inapp-toast]')) return;
      hidden.push({
        el: sibling,
        inert: (sibling as HTMLElement & { inert?: boolean }).inert === true,
        ariaHidden: sibling.getAttribute('aria-hidden'),
        visibility: sibling.style.visibility,
      });
      (sibling as HTMLElement & { inert?: boolean }).inert = true;
      sibling.setAttribute('aria-hidden', 'true');
      sibling.style.visibility = 'hidden';
    };
    let observer: MutationObserver | null = null;
    if (section) {
      let node: HTMLElement | null = section;
      const parents: HTMLElement[] = [];
      while (node && node !== document.body) {
        pathNodes.add(node);
        const parent: HTMLElement | null = node.parentElement;
        if (!parent) break;
        parents.push(parent);
        Array.from(parent.children).forEach((sibling) => {
          if (sibling === node || !(sibling instanceof HTMLElement)) return;
          isolateSibling(sibling);
        });
        node = parent;
      }
      // Fix165-L: crossing the 768px breakpoint mounts fresh chrome
      // (DesktopSidebar/Header/dock) as NEW sibling branches that the
      // mount snapshot never isolated — TalkBack could reach them.
      // Isolate late siblings too, except interrupting dialogs
      // (role=dialog / data-dismissable) which must stay visible.
      if (typeof MutationObserver !== 'undefined') {
        observer = new MutationObserver((records) => {
          records.forEach((rec) => {
            rec.addedNodes.forEach((added) => {
              if (!(added instanceof HTMLElement)) return;
              if (pathNodes.has(added) || added.contains(section)) return;
              if (added.matches('[role="dialog"], [data-dismissable], [data-drill-in-page]')
                || added.querySelector('[role="dialog"], [data-dismissable], [data-drill-in-page]')) return;
              isolateSibling(added);
            });
          });
        });
        parents.forEach((p) => observer!.observe(p, { childList: true }));
      }
      backBtnRef.current?.focus({ preventScroll: true });
    }
    let mounted = true;
    const isTop = () => shellStack[shellStack.length - 1] === token;
    const onKey = (e: KeyboardEvent) => {
      if (!isTop()) return;
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        if (getDismissableOverlays(document).length > 0) return;
        window.setTimeout(() => {
          if (!mounted || !isTop()) return;
          if (getDismissableOverlays(document).length > 0) return;
          onBackRef.current();
        }, 0);
        return;
      }
      if (e.key === 'Tab' && section) {
        const outside = getDismissableOverlays(document)
          .some((el) => !section.contains(el));
        if (outside) return;
        const focusables = Array.from(section.querySelectorAll<HTMLElement>(FOCUSABLE))
          .filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (focusables.length === 0) { e.preventDefault(); return; }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (!active || !section.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault(); first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      mounted = false;
      observer?.disconnect();
      document.removeEventListener('keydown', onKey);
      const idx = shellStack.lastIndexOf(token);
      if (idx >= 0) shellStack.splice(idx, 1);
      hidden.forEach(({ el, inert, ariaHidden, visibility }) => {
        (el as HTMLElement & { inert?: boolean }).inert = inert;
        if (ariaHidden === null) el.removeAttribute('aria-hidden');
        else el.setAttribute('aria-hidden', ariaHidden);
        el.style.visibility = visibility;
      });
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const column = `mx-auto w-full ${WIDTH_CLASS[width]}`;

  return (
    <section
      ref={sectionRef}
      data-drill-in-page={pageId}
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-label={typeof title === 'string' ? title : pageId}
      className="fixed inset-0 z-[45] bg-background text-text-main flex flex-col overflow-hidden overscroll-contain animate-fade-in"
    >
      <header className="shrink-0 bg-surface border-b border-surface-border pt-[env(safe-area-inset-top,0px)]">
        <div className={`${column} flex items-center gap-1.5 px-2 sm:px-4 min-h-[52px]`}>
          <button
            ref={backBtnRef}
            type="button"
            onClick={onBack}
            aria-label={backLabel}
            title={backLabel}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-text-main hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
          </button>
          <div className="text-sm sm:text-base font-black text-text-main truncate min-w-0">
            {title}
          </div>
        </div>
      </header>
      <div className={`${column} flex-1 min-h-0 flex flex-col ${flushBottom ? '' : 'pb-[env(safe-area-inset-bottom,0px)]'}`}>
        {children}
      </div>
    </section>
  );
};
