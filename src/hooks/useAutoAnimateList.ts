import { useAutoAnimate } from '@formkit/auto-animate/react';

/**
 * AutoAnimate list hook — Abdo 2026-12-20, open-source batch item 3.
 * Attach the returned ref to a list container and items animate
 * smoothly when added, removed or reordered, with zero per-item code.
 * Respects prefers-reduced-motion: AutoAnimate's own
 * `disrespectUserMotionPreference` stays false, so reduced-motion
 * users get instant changes. Duration matches the app's compact,
 * quick feel (200 ms, ease-out).
 */
export function useAutoAnimateList<T extends HTMLElement = HTMLElement>() {
  return useAutoAnimate<T>({ duration: 200, easing: 'ease-out' });
}
