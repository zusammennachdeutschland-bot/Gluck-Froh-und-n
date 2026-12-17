// WhatsApp-style dock morph (2026-12-12, frame analysis of Abdo's video):
// scrolling down shrinks the floating dock to ~74% width (icons compress,
// height/position unchanged); scrolling up or reaching the top expands it
// back. Pure state helper so the direction logic is unit-testable.
//
// Glitch fix (2026-12-12, Abdo's Lernstudio scroll video): the dock
// flipped full<->compact many times in a few seconds of normal scrolling.
// Every flip animates width on a backdrop-blur + big-shadow element over
// moving cards, so Android WebView repaints/ghosts the cards behind it —
// "الكورد بتروح و تيجي". Two dampers: a larger direction threshold and a
// cooldown between flips (reaching the top always expands immediately).

// Abdo (2026-12-12 evening): full dock a bit narrower, shrink sooner
// and faster, compact lower.
export const DOCK_FULL_WIDTH = '92%';
export const DOCK_COMPACT_WIDTH = '70%';
export const DOCK_MORPH_MS = 220;
// Smooth shrink (2026-12-17, Abdo: "الشريط بيصغر ببطء"): the morph used
// to animate `width` 92%->70%, so every frame re-laid-out the flex row
// (buttons, pill geometry) and repainted the big blurred shadows over
// scrolling cards — dropped frames made a 220ms morph feel slow/janky.
// The dock now keeps its full width and shrinks with transform scaleX
// (compositor-only, no layout/paint per frame) to the same visual
// 70/92 size; icons counter-scale by the inverse so they keep their
// exact size/shape and only their spacing compresses, as before.
export const DOCK_COMPACT_SCALE = 70 / 92;
export const DOCK_ICON_COUNTER_SCALE = 92 / 70;
// iOS-style ease: quick start, smooth settle, no long slow tail (the old
// easeOutQuint tail is part of why the shrink felt slow).
export const DOCK_MORPH_EASING = 'cubic-bezier(0.32, 0.72, 0, 1)';
// Abdo (2026-12-12, approved preview): full dock sits 12px + safe-area
// above the bottom (8px lower than the old 20px); as it shrinks it slides
// DOWN 6px more (6px gap, never touching the edge), rising back as it
// expands — same transition.
export const DOCK_BASE_BOTTOM_PX = 12;
export const DOCK_COMPACT_DROP_PX = 9;

// Sustained movement in one direction before the dock morphs. Was 24px —
// ordinary scroll wobble/momentum crossed it constantly.
// Hysteresis (2026-12-12, CI #669): shrinking stays fast at 36px (Abdo:
// "أنا بنزل كتير علشان يصغر"), but expanding needs a bigger sustained
// scroll up (96px). With equal thresholds, aggressive alternating scroll
// flipped the dock 4x in 3s; asymmetric thresholds mean a short reversal
// wiggle can never re-expand it — only a real scroll up (or the top) can.
const SHRINK_THRESHOLD_PX = 36;
const EXPAND_THRESHOLD_PX = 96;
// Minimum time between two flips, so a direction reversal mid-scroll
// cannot restart the width/blur repaint immediately.
export const DOCK_MORPH_COOLDOWN_MS = 900;
// Near the top the dock is always expanded.
const TOP_EXPAND_PX = 40;

export interface DockMorphState {
  compact: boolean;
  anchorY: number;
  flippedAt: number;
}

export const initialDockMorphState: DockMorphState = {
  compact: false,
  anchorY: 0,
  flippedAt: 0,
};

export function nextDockMorphState(
  state: DockMorphState,
  scrollY: number,
  now: number = Date.now(),
): DockMorphState {
  const y = Math.max(0, scrollY);
  if (y <= TOP_EXPAND_PX) {
    return state.compact || state.anchorY !== y
      ? { compact: false, anchorY: y, flippedAt: state.compact ? now : state.flippedAt }
      : state;
  }
  // Anchor tracks the extreme in the current state's favour (trough
  // while expanded, peak while compact), so thresholds are always
  // measured from the furthest point reached, never a stale anchor.
  if (!state.compact && y < state.anchorY) return { ...state, anchorY: y };
  if (state.compact && y > state.anchorY) return { ...state, anchorY: y };
  const delta = y - state.anchorY;
  const wantsCompact = delta >= SHRINK_THRESHOLD_PX;
  const wantsExpand = delta <= -EXPAND_THRESHOLD_PX;
  if (!wantsCompact && !wantsExpand) return state;
  if (wantsCompact === state.compact) {
    // Same direction continuing: re-anchor so a later reversal is
    // measured from here, without flipping.
    return { ...state, anchorY: y };
  }
  if (now - state.flippedAt < DOCK_MORPH_COOLDOWN_MS) {
    // Reversal inside the cooldown: swallow it and re-anchor, so the
    // opposite direction must accumulate again after the cooldown —
    // this is what stops the full<->compact flicker loop.
    return { ...state, anchorY: y };
  }
  return { compact: wantsCompact, anchorY: y, flippedAt: now };
}

// Page switch / scroll-container change: start expanded and re-anchor,
// so a preserved scrollTop from the previous page can never flip the
// dock (selected-state/page-switch flicker, 2026-12-12 video).
export function resetDockMorphState(now: number = Date.now()): DockMorphState {
  return { compact: false, anchorY: 0, flippedAt: now };
}
