import type { Transition, Variants } from 'motion/react';

/**
 * Shared Motion presets — Abdo 2026-12-20, open-source batch item 2.
 * Motion was already a dependency and used ad hoc in a dozen places
 * with hand-tuned numbers each time; these presets give new/updated
 * surfaces one consistent, compact feel instead of inventing springs
 * per component. Pair with <MotionConfig reducedMotion="user"> at
 * the app root so transform/layout animation honours the device's
 * reduced-motion setting everywhere.
 */

/** Snappy spring for panels/cards entering or moving. */
export const springSnappy: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.9
};

/** Softer spring for larger surfaces (sheets, page cards). */
export const springSoft: Transition = {
  type: 'spring',
  stiffness: 260,
  damping: 30,
  mass: 1
};

/** Fade + slight rise, the app's standard entrance. */
export const fadeRise: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: springSnappy },
  exit: { opacity: 0, y: 4, transition: { duration: 0.15, ease: 'easeIn' } }
};

/** Press feedback for tappable cards/buttons. */
export const tapScale = { scale: 0.97 } as const;
