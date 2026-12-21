/**
 * Parent-portal first-visit tour (Driver.js, 2026-12-20 — Abdo chose
 * items 3 and 4: Virtuoso + Driver).
 *
 * A short guided tour the first time a parent opens their portal link:
 * the child summary, the bottom-bar tabs, and the language switch.
 * Shown once per device/browser (localStorage flag), in the parent's
 * chosen language, and never again after it is finished or closed.
 * Driver.js is lazy-loaded so it stays out of the portal's first paint.
 */

export type PortalTourLang = 'ar' | 'de' | 'en';

export const PORTAL_TOUR_SEEN_KEY = 'parent-portal-tour-seen-v1';

export interface PortalTourStep {
  element: string;
  title: string;
  description: string;
}

const TOUR_TEXT: Record<
  PortalTourLang,
  { steps: PortalTourStep[]; next: string; prev: string; done: string; progress: string }
> = {
  ar: {
    steps: [
      {
        element: '.pp-childrow',
        title: 'أهلًا بيك في بوابة المتابعة',
        description:
          'هنا اسم ابنك وملخص سريع: الحضور، الواجب اللي خلصه، وحالة الدفع.'
      },
      {
        element: '.pp-bar',
        title: 'الشريط السفلي',
        description:
          'من هنا تتنقل بين الرئيسية والتسجيلات والواجب والدرجات والحضور والكورس.'
      },
      {
        element: '.pp-lswitch',
        title: 'لغة الصفحة',
        description: 'تقدر تغيّر لغة البوابة بين العربية والألماني والإنجليزي من هنا.'
      }
    ],
    next: 'التالي',
    prev: 'السابق',
    done: 'تمام',
    progress: '{{current}} من {{total}}'
  },
  de: {
    steps: [
      {
        element: '.pp-childrow',
        title: 'Willkommen im Elternportal',
        description:
          'Hier sehen Sie den Namen Ihres Kindes und eine kurze Übersicht: Anwesenheit, erledigte Hausaufgaben und Zahlungsstand.'
      },
      {
        element: '.pp-bar',
        title: 'Die untere Leiste',
        description:
          'Von hier wechseln Sie zwischen Start, Aufzeichnungen, Hausaufgaben, Noten, Anwesenheit und Kurs.'
      },
      {
        element: '.pp-lswitch',
        title: 'Sprache der Seite',
        description:
          'Hier können Sie die Sprache des Portals zwischen Arabisch, Deutsch und Englisch wechseln.'
      }
    ],
    next: 'Weiter',
    prev: 'Zurück',
    done: 'Fertig',
    progress: '{{current}} von {{total}}'
  },
  en: {
    steps: [
      {
        element: '.pp-childrow',
        title: 'Welcome to the parent portal',
        description:
          'Here is your child’s name and a quick summary: attendance, finished homework, and payment status.'
      },
      {
        element: '.pp-bar',
        title: 'The bottom bar',
        description:
          'Use it to move between Home, Recordings, Homework, Grades, Attendance, and the Course.'
      },
      {
        element: '.pp-lswitch',
        title: 'Page language',
        description:
          'You can switch the portal language between Arabic, German, and English here.'
      }
    ],
    next: 'Next',
    prev: 'Back',
    done: 'Done',
    progress: '{{current}} of {{total}}'
  }
};

export function buildPortalTourSteps(lang: PortalTourLang): PortalTourStep[] {
  // Copy: callers must never mutate the shared step definitions.
  // R23 R13: own keys only — 'constructor'/'__proto__' resolved
  // through the prototype chain and crashed on .steps.map.
  const text = Object.prototype.hasOwnProperty.call(TOUR_TEXT, lang)
    ? TOUR_TEXT[lang]
    : TOUR_TEXT.en;
  return text.steps.map((step) => ({ ...step }));
}

type TourStorage = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): TourStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function hasSeenPortalTour(storage: TourStorage | null = defaultStorage()): boolean {
  // No storage at all (access itself threw) counts as seen, same as
  // blocked storage: the tour must never nag on every visit.
  if (!storage) return true;
  try {
    return storage.getItem(PORTAL_TOUR_SEEN_KEY) === '1';
  } catch {
    // Storage blocked: treat as seen so the tour never nags every visit.
    return true;
  }
}

export function markPortalTourSeen(storage: TourStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(PORTAL_TOUR_SEEN_KEY, '1');
  } catch {
    // Best effort only.
  }
}

let tourStartedThisSession = false;

/**
 * Start the tour if this device has not seen it. Returns true when the
 * tour was started. Steps whose target is not on the page are skipped.
 * Review 2026-12-20: the seen flag is set only AFTER the tour is
 * actually on screen — marking it first burned the one chance when
 * the lazy Driver.js chunk failed to load (offline) or no step target
 * was rendered yet. An in-memory guard stops concurrent calls (the
 * portal effect re-runs on language/tab changes) double-starting it.
 */
export async function maybeStartParentPortalTour(lang: PortalTourLang): Promise<boolean> {
  if (typeof document === 'undefined' || tourStartedThisSession || hasSeenPortalTour()) {
    return false;
  }
  const text = Object.prototype.hasOwnProperty.call(TOUR_TEXT, lang)
    ? TOUR_TEXT[lang]
    : TOUR_TEXT.en;
  const steps = text.steps.filter((step) => document.querySelector(step.element));
  if (steps.length === 0) return false;
  tourStartedThisSession = true;
  try {
    const [{ driver }] = await Promise.all([
      import('driver.js'),
      import('driver.js/dist/driver.css')
    ]);
    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tour = driver({
      animate: !reduceMotion,
      showProgress: true,
      progressText: text.progress,
      nextBtnText: text.next,
      prevBtnText: text.prev,
      doneBtnText: text.done,
      // Driver's popover is LTR by default; Arabic needs RTL layout
      // (the .pp-tour-rtl rule lives in ParentPortalPage's styles).
      popoverClass: lang === 'ar' ? 'pp-tour-rtl' : undefined,
      steps: steps.map((step) => ({
        element: step.element,
        popover: { title: step.title, description: step.description }
      }))
    });
    tour.drive();
    markPortalTourSeen();
    return true;
  } catch {
    // The portal works fine without the tour; allow a retry on the
    // next visit/effect run since nothing was shown or marked seen.
    tourStartedThisSession = false;
    return false;
  }
}
