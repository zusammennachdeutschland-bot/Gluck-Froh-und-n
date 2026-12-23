import { useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  dismissTopVisibleOverlayOverPage,
  getDismissableOverlays,
  requestBackStep,
} from '../shared/backNavigation';
import {
  deferIfRootHidden,
  goToTabWhenPagesClosed,
} from '../shared/deferredTabSwitch';

export type AddModalKind = 'lesson' | 'quick-lesson' | 'student' | 'group';

/**
 * Pass10 P3-1: the visually topmost open add-modal. App.tsx renders
 * them Lesson → Quick → (Start) → Student → Group, all z-50, so DOM
 * order is paint order and the LAST open one in that list is on top
 * (two deferred opens flushed together stack exactly this way).
 */
export function topmostOpenAddModal(open: Record<AddModalKind, boolean>): AddModalKind | null {
  if (open.group) return 'group';
  if (open.student) return 'student';
  if (open['quick-lesson']) return 'quick-lesson';
  if (open.lesson) return 'lesson';
  return null;
}

/**
 * Sandbox 2026-12-22: on an Arabic keyboard layout (Abdo's PC) Alt+L
 * reports e.key='ل' and Ctrl+K reports 'ن'; on macOS Alt+1 reports
 * '¡'. Every shortcut was dead there. Fall back to the physical key
 * (e.code: KeyL / Digit1 / Numpad1) when e.key is not the Latin
 * letter/digit the shortcut names.
 */
export function resolveShortcutKey(e: { key?: string; code?: string }): string {
  const key = typeof e?.key === 'string' ? e.key.toLowerCase() : '';
  if (/^[a-z0-9]$/.test(key)) return key;
  const code = typeof e?.code === 'string' ? e.code : '';
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return letter[1].toLowerCase();
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(code);
  if (digit) return digit[1];
  return key;
}

export function useDesktopShortcuts() {
  const {
    setActiveTab,
    setIsGlobalSearchOpen,
    setIsAddLessonModalOpen,
    setIsAddQuickLessonModalOpen,
    setIsAddStudentModalOpen,
    setIsAddGroupModalOpen,
    setIsStartLessonNowModalOpen,
    isControlModalOpen,
    isAddLessonModalOpen,
    isAddQuickLessonModalOpen,
    isAddStudentModalOpen,
    isAddGroupModalOpen,
    isGlobalSearchOpen
  } = useApp();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      try {
        if (!e || !e.key) return;

        // Don't trigger if user is typing in an input, textarea, or contentEditable
        const target = e.target as HTMLElement;
        const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
        // Any open overlay (modal/drawer/confirm) owns the keyboard:
        // Alt shortcuts must not switch tabs or stack add-modals behind it.
        // Review20 pass2 P2-2: a drill-in PAGE is not a modal — it must
        // not block Alt/Ctrl+K. Pass4 P2-2: Alt+1..8 tab switches go
        // through goToTabWhenPagesClosed so they never land under an
        // open page (add-modals stack visibly over it, so they stay). An overlay counts only if it is not a
        // page and does not merely contain one (ancestor STAY modal);
        // a modal opened INSIDE a page still counts and owns keys.
        const overlayOpen = typeof document !== 'undefined' &&
          Array.from(document.querySelectorAll(
            '.fixed.inset-0:not([data-loading-screen]):not([data-drill-in-page])',
          )).some((el) => !el.querySelector('[data-drill-in-page]'));

        const keyLower = resolveShortcutKey(e);

        // Global Search: Ctrl+K / Cmd+K
        if ((e.ctrlKey || e.metaKey) && keyLower === 'k') {
          // Don't stack search over another modal; closing stays allowed.
          if (!isGlobalSearchOpen && overlayOpen) return;
          e.preventDefault();
          if (isGlobalSearchOpen) {
            setIsGlobalSearchOpen(false);
          } else {
            // Pass8 P2-1: search mounts in #root — invisible under
            // a body-portal page; defer only in that case.
            deferIfRootHidden(() => setIsGlobalSearchOpen(true), { kind: 'global-search' });
          }
          return;
        }

        // Escape: lesson control and global search own their Escape
        // handlers (nested-modal guard / unsaved-report confirm / query
        // clear). Closing them here bypassed those guards and discarded
        // report drafts, so this hook must never close them. Add-modals
        // have no own handler: Escape closes the topmost open one
        // (pass10 P3-1 — two deferred opens flushed stacked used to
        // dead-end), unless a non-add overlay is also present, which
        // owns the press instead (nested confirm / Start / Backup…).
        if (e.key === 'Escape') {
          if (isGlobalSearchOpen) {
            return;
          }
          if (isControlModalOpen) {
            // Never close the lesson page here (unsaved-report
            // guard), but a visible modal inside/over it still
            // dismisses first, exactly like Android Back.
            if (typeof document !== 'undefined') {
              dismissTopVisibleOverlayOverPage(document);
            }
            return;
          }
          // Pass3 P2-7: a drill-in PAGE inside an add-modal (AI
          // import inside Add Group) owns Escape — step back from
          // the page instead of closing the whole modal and losing
          // the draft. Mirrors the Android-back order in App.tsx.
          if (typeof document !== 'undefined'
            && document.querySelector('[data-drill-in-page]')) {
            // Pass8 P3-1: a VISIBLE modal inside/over the page (e.g.
            // delete-confirm in the student page, which has no own
            // Escape handler) dismisses first — same order as
            // Android Back. Only when no such modal exists (or the
            // sole overlay is the ancestor modal containing the
            // page) does Escape step the page back.
            if (dismissTopVisibleOverlayOverPage(document)) return;
            // Pass10 P3-1: no visible modal over the page dismissed
            // above, so the top overlay (if any) is the ancestor modal
            // containing the page — step the page back into it even
            // when a sibling add-modal sits beneath that ancestor.
            // The old ">1 overlays" dead return stranded this press.
            requestBackStep();
            return;
          }
          const openAddModals: Record<AddModalKind, boolean> = {
            lesson: isAddLessonModalOpen,
            'quick-lesson': isAddQuickLessonModalOpen,
            student: isAddStudentModalOpen,
            group: isAddGroupModalOpen,
          };
          const openAddModalCount = Object.values(openAddModals).filter(Boolean).length;
          // More dismissable overlays than open add-modals means a
          // non-add overlay (nested confirm, Start, Backup, …) is in
          // the stack and owns Escape — never close an add-modal from
          // underneath it. When every overlay is an add-modal, the
          // press closes the topmost one and reveals the next.
          if (typeof document !== 'undefined' && getDismissableOverlays(document).length > 1
            && getDismissableOverlays(document).length > openAddModalCount) {
            return;
          }
          switch (topmostOpenAddModal(openAddModals)) {
            case 'group':
              setIsAddGroupModalOpen(false);
              break;
            case 'student':
              setIsAddStudentModalOpen(false);
              break;
            case 'quick-lesson':
              setIsAddQuickLessonModalOpen(false);
              break;
            case 'lesson':
              setIsAddLessonModalOpen(false);
              break;
            default:
              break;
          }
          return;
        }

        // Alt Shortcuts (works even without typing focus)
        if (e.altKey && !isInput && !overlayOpen && keyLower) {
          switch (keyLower) {
            case '1':
              e.preventDefault();
              goToTabWhenPagesClosed('home', setActiveTab as (t: string) => void);
              break;
            case '2':
              e.preventDefault();
              goToTabWhenPagesClosed('schedule', setActiveTab as (t: string) => void);
              break;
            case '3':
              e.preventDefault();
              goToTabWhenPagesClosed('students', setActiveTab as (t: string) => void);
              break;
            case '4':
              e.preventDefault();
              goToTabWhenPagesClosed('payments', setActiveTab as (t: string) => void);
              break;
            case '5':
              e.preventDefault();
              goToTabWhenPagesClosed('history', setActiveTab as (t: string) => void);
              break;
            case '6':
              e.preventDefault();
              goToTabWhenPagesClosed('reports', setActiveTab as (t: string) => void);
              break;
            case '7':
              e.preventDefault();
              goToTabWhenPagesClosed('certificates', setActiveTab as (t: string) => void);
              break;
            case '8':
              e.preventDefault();
              goToTabWhenPagesClosed('settings', setActiveTab as (t: string) => void);
              break;
            case 'l':
              e.preventDefault();
              deferIfRootHidden(() => setIsAddLessonModalOpen(true), { kind: 'add-lesson' });
              break;
            case 's':
              e.preventDefault();
              deferIfRootHidden(() => setIsAddStudentModalOpen(true), { kind: 'add-student' });
              break;
            case 'g':
              e.preventDefault();
              deferIfRootHidden(() => setIsAddGroupModalOpen(true), { kind: 'add-group' });
              break;
            case 'q':
              e.preventDefault();
              deferIfRootHidden(() => setIsAddQuickLessonModalOpen(true), { kind: 'add-quick-lesson' });
              break;
            case 'z':
              e.preventDefault();
              deferIfRootHidden(() => setIsStartLessonNowModalOpen(true), { kind: 'start-lesson' });
              break;
          }
        }
      } catch (err) {
        console.warn('Desktop shortcut error caught gracefully:', err);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    setActiveTab,
    setIsGlobalSearchOpen,
    setIsAddLessonModalOpen,
    setIsAddQuickLessonModalOpen,
    setIsAddStudentModalOpen,
    setIsAddGroupModalOpen,
    setIsStartLessonNowModalOpen,
    isControlModalOpen,
    isAddLessonModalOpen,
    isAddQuickLessonModalOpen,
    isAddStudentModalOpen,
    isAddGroupModalOpen,
    isGlobalSearchOpen
  ]);
}
