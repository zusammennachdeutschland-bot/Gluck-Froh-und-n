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
