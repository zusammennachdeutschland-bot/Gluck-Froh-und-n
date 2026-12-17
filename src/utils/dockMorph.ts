// WhatsApp-style dock morph, scroll-linked (2026-12-17, Abdo's video
// comparison): WhatsApp's bar starts shrinking with the first scroll
// movement and passes through every intermediate width; ours waited
// for a threshold + 900ms cooldown, then flipped full<->compact in one
// 220ms jump ("بياخد وقت عقبال ما ينزل وبينزل مرة واحدة").
//
// Now progress (0 = full, 1 = compact) is driven directly by scroll
// delta: scrolling down 120px shrinks fully, scrolling up 120px
// expands fully, and stopping mid-scroll leaves the dock at that
// intermediate width — exactly like WhatsApp. No threshold, no
// cooldown, no binary flip to flicker. BottomNav eases the rendered
// progress toward this target per animation frame (transform only,
// no React re-render), so it glides instead of stepping.
export const DOCK_FULL_WIDTH = '92%';
export const DOCK_COMPACT_WIDTH = '70%';
// Visual compact size: width stays full, transform scaleX shrinks to
// the same 70/92; icons counter-scale by the inverse so only their
// spacing compresses and glyphs never distort.
export const DOCK_COMPACT_SCALE = 70 / 92;
export const DOCK_ICON_COUNTER_SCALE = 92 / 70;
// Scroll distance (px) for a full shrink or expand.
export const DOCK_MORPH_SCROLL_PX = 120;
// Rendered progress chases the scroll target with this time constant
// (ms): responsive to the finger, smooth between scroll events.
export const DOCK_MORPH_SMOOTH_MS = 55;
export const DOCK_BASE_BOTTOM_PX = 12;
export const DOCK_COMPACT_DROP_PX = 9;

export interface DockMorphState {
  /** 0 = full width, 1 = fully compact; every value between is used. */
  progress: number;
  /** Last scrollTop seen, null until the first event anchors it. */
  lastY: number | null;
}

export const initialDockMorphState: DockMorphState = {
  progress: 0,
  lastY: null,
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function nextDockMorphState(
  state: DockMorphState,
  scrollY: number,
): DockMorphState {
  const y = Math.max(0, scrollY);
  if (state.lastY === null) return { progress: state.progress, lastY: y };
  const dy = y - state.lastY;
  if (dy === 0) return state;
  let progress = clamp01(state.progress + dy / DOCK_MORPH_SCROLL_PX);
  // Near the top the dock is (nearly) full: progress can never exceed
  // how far the page is actually scrolled, so returning to the top
  // always lands fully expanded.
  progress = Math.min(progress, clamp01(y / DOCK_MORPH_SCROLL_PX));
  return { progress, lastY: y };
}

/** Re-anchor after a page/container switch without moving the dock. */
export function anchorDockMorphState(
  state: DockMorphState,
  scrollY: number,
): DockMorphState {
  return { progress: state.progress, lastY: Math.max(0, scrollY) };
}

// Page switch: start expanded; the new page's first scroll event only
// anchors (lastY null), so a preserved scrollTop cannot shrink it.
export function resetDockMorphState(): DockMorphState {
  return { progress: 0, lastY: null };
}

export function dockScaleForProgress(progress: number): number {
  return 1 - clamp01(progress) * (1 - DOCK_COMPACT_SCALE);
}

export function dockIconScaleForProgress(progress: number): number {
  return 1 / dockScaleForProgress(progress);
}
