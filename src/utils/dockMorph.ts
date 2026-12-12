// WhatsApp-style dock morph (2026-12-12, frame analysis of Abdo's video):
// scrolling down shrinks the floating dock to ~74% width (icons compress,
// height/position unchanged); scrolling up or reaching the top expands it
// back. Pure state helper so the direction logic is unit-testable.

export const DOCK_COMPACT_WIDTH = '74%';
export const DOCK_MORPH_MS = 340;

// Ignore tiny movements so the dock never jitters mid-scroll.
const DIRECTION_THRESHOLD_PX = 24;
// Near the top the dock is always expanded.
const TOP_EXPAND_PX = 40;

export interface DockMorphState {
  compact: boolean;
  anchorY: number;
}

export const initialDockMorphState: DockMorphState = { compact: false, anchorY: 0 };

export function nextDockMorphState(state: DockMorphState, scrollY: number): DockMorphState {
  const y = Math.max(0, scrollY);
  if (y <= TOP_EXPAND_PX) {
    return state.compact || state.anchorY !== y ? { compact: false, anchorY: y } : state;
  }
  const delta = y - state.anchorY;
  if (delta >= DIRECTION_THRESHOLD_PX) {
    // Scrolled down far enough from the anchor: shrink, re-anchor here so
    // a reversal is measured from this point.
    return { compact: true, anchorY: y };
  }
  if (delta <= -DIRECTION_THRESHOLD_PX) {
    return { compact: false, anchorY: y };
  }
  return state;
}
