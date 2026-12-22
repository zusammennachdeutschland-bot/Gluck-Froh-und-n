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
  assert.match(home, /relative w-full text-white rounded-\[22px\][^\"]*overflow-hidden/);
});

check('pattern: decorative only — aria-hidden, no pointer events, text above it', () => {
  assert.match(home, /aria-hidden="true"/);
  assert.match(home, /focusable="false"/);
  assert.match(home, /pointer-events-none absolute/);
  // Button and expanded list paint above the pattern (relative + z-10).
  assert.match(home, /className="relative z-10 w-full min-h-\[44px\][^\"]*flex flex-col/);
  assert.match(home, /<ul dir="rtl" className="relative z-10 mx-3 mb-3[^\"]*bg-black\/25/);
});

check('pattern: subtle — R20 opacity 0.12 with top fade mask', () => {
  assert.match(home, /opacity-\[0\.12\]/);
  assert.match(home, /mask-image:linear-gradient\(to_top/, 'arch fades out at the top');
});

// --- theme following ---------------------------------------------------------
check('scene v2: sky gradients live in CSS, card TSX has no hex palette', () => {
  assert.match(home, /stroke="currentColor"/);
  assert.match(home, /fill="none"/);
  assert.match(home, /data-weather-scene=\{scene\}/);
  assert.match(home, /weatherSceneFor\(weather, now, settings\.cityId\)/);
  for (const scene of ['sunny', 'day', 'cloudy', 'rain', 'night', 'snow']) {
    assert.match(css, new RegExp(`\\.wx-scene-${scene} \\{ background: linear-gradient`));
    // Variant 1 (2026-12-19): sky in shades of the theme colour —
    // every scene gradient derives from --primary, no fixed blue.
    assert.match(css, new RegExp(`\\.wx-scene-${scene} \\{[^}]*color-mix\\(in srgb, var\\(--primary\\)`));
  }
  assert.doesNotMatch(css, /\.wx-scene-(day|cloudy|rain|night|snow) \{[^}]*#(2e6fb7|5d84ad|3c4c63|101d3d|7fa8c9)/);
  assert.doesNotMatch(home, /#[0-9a-fA-F]{3,8}\b|emerald|green-|teal-|lime-|amber-|yellow-/i);
  assert.doesNotMatch(home, /<img|url\(|https?:\/\//, 'no external image');
});

check('scene v2: white text on sky, big temp, dates on clouds', () => {
  assert.match(home, /text-white rounded-\[22px\]/);
  assert.match(home, /text-\[28px\] font-extralight/); // shorter card restore 2026-12-20
  assert.match(home, /wx-cloud-layer-1/);
  assert.match(css, /\.wx-orb-sun/);
  assert.match(css, /\.wx-orb-moon::after/);
  assert.match(css, /\.wx-scene-rain/);
  assert.match(css, /\.wx-static \.wx-cloud-layer-1/);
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



// --- 2026-12-19 device feedback: clouds clipped at both edges and
// the card too tall. Layers must bleed past both edges by more than
// the 18px drift, and the compact heights stay pinned.
check('cloud layers bleed past both edges beyond drift range', () => {
  // Natural soft clouds bleed past both edges, no hard shapes.
  assert.match(home, /wx-cloud-soft wx-cloud-layer-1/);
  assert.match(css, /\.wx-cloud-soft \{[^}]*left: -48px; right: -48px/);
  assert.match(css, /filter: blur\(13px\)/);
  assert.doesNotMatch(home, /CLOUD_LAYERS|<ellipse/);
  assert.match(home, /px-4 pt-1\.5 pb-1 /); // shorter card restore 2026-12-20
});


// --- 2026-12-19 dark theme: card turned white with white text
// (white accent --primary mixed toward white). Dark scenes must mix
// toward black, and the prayed check must be a dark theme shade on
// its white circle (--primary-fg is white on most accents, so the old
// pin was white-on-white; 55% primary toward black reads on white).
check('dark scenes mix toward black, never white', () => {
  for (const scene of ['sunny', 'day', 'cloudy', 'rain', 'night', 'snow']) {
    assert.match(css, new RegExp(`\\.dark \\.wx-scene-${scene} \\{[^}]*color-mix\\(in srgb, var\\(--primary\\) [0-9]+%, #`));
    assert.doesNotMatch(css, new RegExp(`\\.dark \\.wx-scene-${scene} \\{[^}]*#fff`));
  }
  assert.match(home, /color: 'color-mix\(in srgb, var\(--primary\) 55%, black\)'/);
  assert.doesNotMatch(home, /text-\[color:var\(--primary-fg/);
  assert.match(css, /\.dark \.wx-cloud-soft \{ opacity: \.38; \}/);
});
console.log(`prayerCardPattern20261217 dark+natural: ${n} checks passed`);

check('compact: no countdown capsule, weather animations kept', () => {
  assert.doesNotMatch(home, /rounded-full border border-white\/35 bg-white\/20 px-2\.5/);
  assert.match(css, /\.wx-cloud-layer-1 \{ animation: wxSceneDrift/);
  assert.match(css, /\.wx-scene-rain \{/);
  assert.match(css, /\.wx-scene-snow \{/);
  assert.match(css, /\.wx-orb-sun/);
});
// 2026-12-19: Abdo rejected the top-middle info — centre stays empty.
check('top-middle info removed, centre empty', () => {
  assert.doesNotMatch(home, /flex-1 min-w-0 px-1 pt-0\.5 text-center/);
  assert.doesNotMatch(home, /morningAzkarDone|afterNext/);
  assert.match(home, /aria-hidden="true" className="flex-1 min-w-0"/);
});
console.log(`prayerCardPattern20261217 final: ${n} checks passed`);
