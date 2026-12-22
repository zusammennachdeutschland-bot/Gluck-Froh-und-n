/**
 * One-shot navigation intent for the worship page: the home prayer card
 * tap opens prayer times, long-press opens the worship page (tracker).
 * sessionStorage (not localStorage — his is nearly full), consumed once
 * by WorshipView on mount so a later manual visit starts on tracker.
 */
export type WorshipSection = 'tracker' | 'race' | 'prayer' | 'hisn' | 'quran' | 'tasbih' | 'settings';

const KEY = 'gluck.worship.openSection';
const SECTIONS: WorshipSection[] = ['tracker', 'race', 'prayer', 'hisn', 'quran', 'tasbih', 'settings'];
// R23 R36: fullwidth/ZW spellings and Arabic section names (Boody
// passes the Arabic sub-tab) were dropped, landing on tracker.
const SECTION_ALIASES: Record<string, WorshipSection> = {
  'القرآن': 'quran', 'المصحف': 'quran', 'قران': 'quran',
  'السبحة': 'tasbih', 'تسبيح': 'tasbih',
  'الأذكار': 'hisn', 'اذكار': 'hisn', 'حصن المسلم': 'hisn', 'حصن': 'hisn',
  'السباق': 'race', 'سباق': 'race',
  'الصلاة': 'prayer', 'مواقيت الصلاة': 'prayer', 'المواقيت': 'prayer',
  'الإعدادات': 'settings', 'اعدادات': 'settings',
  'المتابعة': 'tracker', 'متابعة': 'tracker',
};
const cleanSection = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const clean = v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
    .trim().toLowerCase().replace(/\s+/g, ' ');
  return SECTION_ALIASES[clean] ?? clean;
};

export function requestWorshipSection(section: WorshipSection): void {
  // R23 R9: Boody passes an arbitrary sub-tab string; a junk section
  // overwrote a valid pending intent and landed on the default tab.
  // R23 R17: padded/cased valid sections (' Quran ') were dropped too.
  const clean = cleanSection(section);
  if (!SECTIONS.includes(clean as WorshipSection)) return;
  try { sessionStorage.setItem(KEY, clean); } catch { /* private mode: default section */ }
}

export function consumeWorshipSection(): WorshipSection | null {
  try {
    const value = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    const clean = cleanSection(value);
    return SECTIONS.includes(clean as WorshipSection) ? (clean as WorshipSection) : null;
  } catch {
    return null;
  }
}
