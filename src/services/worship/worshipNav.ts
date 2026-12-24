/**
 * One-shot navigation intent for the worship page: the home prayer card
 * tap opens prayer times, long-press opens the worship page (tracker).
 * sessionStorage (not localStorage — his is nearly full), consumed once
 * by WorshipView on mount so a later manual visit starts on tracker.
 */
export type WorshipSection = 'tracker' | 'race' | 'prayer' | 'hisn' | 'quran' | 'tasbih' | 'settings';

const KEY = 'gluck.worship.openSection';
const SECTIONS: WorshipSection[] = ['tracker', 'race', 'prayer', 'hisn', 'quran', 'tasbih', 'settings'];

export function requestWorshipSection(section: WorshipSection): void {
  try { sessionStorage.setItem(KEY, section); } catch { /* private mode: default section */ }
}

export function consumeWorshipSection(): WorshipSection | null {
  try {
    const value = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return SECTIONS.includes(value as WorshipSection) ? (value as WorshipSection) : null;
  } catch {
    return null;
  }
}
