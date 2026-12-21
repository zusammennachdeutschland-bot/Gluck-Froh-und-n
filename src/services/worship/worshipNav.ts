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
  // R23 R9: Boody passes an arbitrary sub-tab string; a junk section
  // overwrote a valid pending intent and landed on the default tab.
  // R23 R17: padded/cased valid sections (' Quran ') were dropped too.
  const clean = typeof section === 'string' ? section.trim().toLowerCase() : '';
  if (!SECTIONS.includes(clean as WorshipSection)) return;
  try { sessionStorage.setItem(KEY, clean); } catch { /* private mode: default section */ }
}

export function consumeWorshipSection(): WorshipSection | null {
  try {
    const value = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    const clean = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return SECTIONS.includes(clean as WorshipSection) ? (clean as WorshipSection) : null;
  } catch {
    return null;
  }
}
