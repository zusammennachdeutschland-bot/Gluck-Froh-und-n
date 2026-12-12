// Optional dock tab count (Abdo, 2026-12-12): "عايز الشريط العدد بتاع
// الصفحات إللي فيه يبقى اختياري" — he chooses how many pages sit in the
// bottom dock (the rest stay in the drawer, order preserved). Pure
// helpers so the clamping/splitting is unit-testable.

export const BOTTOM_NAV_TAB_COUNT_MIN = 4;
export const BOTTOM_NAV_TAB_COUNT_MAX = 8;
export const BOTTOM_NAV_TAB_COUNT_DEFAULT = 8;
export const BOTTOM_NAV_TAB_COUNT_OPTIONS = [4, 5, 6, 7, 8] as const;
export const BOTTOM_NAV_TAB_COUNT_KEY = 'dl_mobile_bottom_nav_count';

export function clampBottomNavTabCount(value: unknown): number {
  const n = typeof value === 'string' ? Number.parseInt(value, 10) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return BOTTOM_NAV_TAB_COUNT_DEFAULT;
  return Math.min(
    BOTTOM_NAV_TAB_COUNT_MAX,
    Math.max(BOTTOM_NAV_TAB_COUNT_MIN, Math.round(n)),
  );
}

// First `count` ids of the saved order are the dock tabs.
export function visibleBottomNavIds(order: string[], count: number): string[] {
  return (order || []).slice(0, clampBottomNavTabCount(count));
}

// Two flex halves (left/right) so the pill geometry and badges behave the
// same for every count; odd counts put the extra tab on the left.
export function splitBottomNavIds(ids: string[]): { left: string[]; right: string[] } {
  const half = Math.ceil(ids.length / 2);
  return { left: ids.slice(0, half), right: ids.slice(half) };
}

// Selected-pill geometry (2026-12-12 dock overhaul): percentage-based,
// no DOM measuring. The pill centres on its tab for every count 4-8 and
// every position, in full and 74%-shrunk widths alike, because both the
// tab row and the pill scale with the dock. Width is capped so the pill
// never touches the dock edge and never becomes the oversized oval seen
// with 5 tabs. Index -1 (current page outside the dock) hides it.
export interface DockPillGeometry {
  visible: boolean;
  leftPercent: number;
  widthCss: string;
}
export function dockPillGeometry(count: number, activeIndex: number): DockPillGeometry {
  const n = clampBottomNavTabCount(count);
  if (activeIndex < 0 || activeIndex >= n) {
    return { visible: false, leftPercent: 0, widthCss: '0px' };
  }
  return {
    visible: true,
    leftPercent: ((activeIndex + 0.5) / n) * 100,
    widthCss: `min(52px, calc(${100 / n}% - 10px))`,
  };
}
