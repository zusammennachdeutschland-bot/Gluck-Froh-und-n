import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

let n = 0;
const check = (name: string, fn: () => void) => {
  fn(); n += 1; console.log(`ok ${n} - ${name}`);
};
const home = readFileSync('src/components/PrayerHomeCard.tsx', 'utf8');
const css = readFileSync('src/index.css', 'utf8');

// --- pattern presence / placement -------------------------------------------
check('pattern: design 6 mihrab arch, bottom-right, cropped by card', () => {
  assert.match(home, /const PrayerCardPattern/);
  assert.match(home, /<PrayerCardPattern \/>/);
  assert.match(home, /<svg[\s\S]*?viewBox="0 0 144 144"/);
  // Two nested mihrab arches, exactly as chosen in the preview (design 6).
  assert.match(home, /<path d="M22 144 V74 Q22 30 72 14 Q122 30 122 74 V144" \/>/);
  assert.match(home, /<path d="M36 144 V78 Q36 42 72 29 Q108 42 108 78 V144" \/>/);
  // Eight-pointed star inside (two squares, one rotated 45deg) + dot above.
  assert.match(home, /transform="translate\(72 86\)"/);
  assert.match(home, /<rect x="-17" y="-17" width="34" height="34" \/>/);
  assert.match(home, /transform="rotate\(45\)"/);
  assert.match(home, /<circle cx="72" cy="52" r="3" \/>/);
  // R20 visual: smaller arch bleeding past the bottom-right corner; card clips it.
  assert.match(home, /absolute -bottom-\[34px\] -right-\[30px\] h-\[104px\] w-\[104px\]/);
  assert.match(home, /relative w-full bg-primary text-primary-fg border border-primary rounded-xl shadow-2xs overflow-hidden/);
});

check('pattern: decorative only — aria-hidden, no pointer events, text above it', () => {
  assert.match(home, /aria-hidden="true"/);
  assert.match(home, /focusable="false"/);
  assert.match(home, /pointer-events-none absolute/);
  // Button and expanded list paint above the pattern.
  assert.match(home, /className="relative w-full min-h-\[44px\]/);
  assert.match(home, /<ul dir="rtl" className="relative px-2\.5 pb-2\.5/);
});

check('pattern: subtle — R20 opacity 0.12 with top fade mask', () => {
  assert.match(home, /opacity-\[0\.12\]/);
  assert.match(home, /mask-image:linear-gradient\(to_top/, 'arch fades out at the top');
});

// --- theme following ---------------------------------------------------------
check('theme: pattern strokes currentColor (= primary-fg), no hardcoded colour', () => {
  assert.match(home, /stroke="currentColor"/);
  assert.match(home, /fill="none"/);
  // No hex/rgb/named palette colour anywhere in the card: the pattern must
  // follow the chosen accent, so a fixed colour would break some theme.
  assert.doesNotMatch(home, /#[0-9a-fA-F]{3,8}\b|rgba?\(|emerald|green-|teal-|lime-|amber-|yellow-|gold/i);
  assert.doesNotMatch(home, /<img|url\(|https?:\/\//, 'no external image');
});

check('theme: white/black accents flip --primary-fg, so pattern stays visible', () => {
  // Dark white accent: primary white, fg black -> black pattern on white.
  assert.match(css, /--primary: #ffffff;\s*\n\s*--primary-fg: #000000;/);
  // Light black accent: primary black, fg white -> white pattern on black.
  assert.match(css, /--primary: #000000;\s*\n\s*--primary-fg: #ffffff;/);
  // Card text (and thus currentColor) is primary-fg on primary in both modes.
  assert.match(home, /bg-primary text-primary-fg/);
});

// --- behaviour unchanged ------------------------------------------------------
check('behaviour: tap expand + long-press worship page unchanged', () => {
  assert.match(home, /setExpanded\(\(v\) => !v\)/);
  assert.match(home, /aria-expanded=\{expanded\}/);
  assert.match(home, /today\.list\.map/);
  assert.match(home, /requestWorshipSection\('tracker'\)/);
  assert.match(home, /setActiveTab\('worship'\)/);
  assert.match(home, /setTimeout\([\s\S]*?500\)/);
  assert.match(home, /longPressed\.current/);
  assert.match(home, /onContextMenu=\{\(e\) => e\.preventDefault\(\)\}/);
  assert.match(home, /next\.labelAr/);
  assert.match(home, /hijri\.formattedAr/);
});

console.log(`prayerCardPattern20261217: ${n} checks passed`);
