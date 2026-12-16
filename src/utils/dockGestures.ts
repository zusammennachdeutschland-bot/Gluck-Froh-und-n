// Dock gestures (Abdo, 2026-12-16, from the tab-bar video he picked):
// long-press a dock tab for shortcuts, swipe back from anywhere on the
// screen (not just the edge). Pure helpers so the thresholds are
// unit-testable. No search tab — he explicitly declined it.

export const DOCK_LONG_PRESS_MS = 450;
// Finger drift beyond this cancels the long-press (it became a scroll).
export const DOCK_LONG_PRESS_MOVE_TOLERANCE_PX = 12;

export interface SwipeBackSample {
  dx: number;
  dy: number;
  durationMs: number;
  // RTL: back is a swipe toward the left (back arrow points right).
  rtl: boolean;
}

export const SWIPE_BACK_MIN_DX_PX = 72;
export const SWIPE_BACK_MAX_DURATION_MS = 650;

// A deliberate horizontal swipe anywhere on the page: far enough,
// mostly horizontal, and quick. Slow drags (text selection, sliders,
// horizontal scrollers) and vertical scrolls never count.
export function isSwipeBack({ dx, dy, durationMs, rtl }: SwipeBackSample): boolean {
  const towardBack = rtl ? -dx : dx;
  if (towardBack < SWIPE_BACK_MIN_DX_PX) return false;
  if (Math.abs(dy) > towardBack * 0.6) return false;
  if (durationMs > SWIPE_BACK_MAX_DURATION_MS) return false;
  return true;
}

// Related destinations offered on long-press, per dock tab. Real
// quick actions (add student/lesson…) are wired in BottomNav where the
// context setters live; this map is the navigation half.
export const DOCK_SHORTCUT_TABS: Record<string, string[]> = {
  home: ['schedule', 'students', 'payments'],
  schedule: ['history', 'freeTime', 'schoolSchedule'],
  students: ['parentPortal', 'reports', 'certificates'],
  parentPortal: ['students', 'reports'],
  payments: ['reports', 'history'],
  lernstudio: ['students', 'certificates'],
  grainRecordings: ['history', 'reports'],
  hod: ['schoolSchedule', 'reports'],
  history: ['reports', 'schedule'],
  reports: ['payments', 'certificates'],
  certificates: ['students', 'reports'],
  freeTime: ['schedule', 'schoolSchedule'],
  schoolSchedule: ['schedule', 'hod'],
  settings: ['parentPortal', 'grainRecordings'],
};

export function dockShortcutTabs(tabId: string): string[] {
  return DOCK_SHORTCUT_TABS[tabId] || ['home', 'schedule'];
}
