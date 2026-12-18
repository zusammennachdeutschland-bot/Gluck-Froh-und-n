import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  sanitizeModernCssColors,
  convertColorToStandard,
  parseColorToRgba,
  hasModernCssColor
} from '../utils/html2canvasColorSanitize';

// DEVICE BUG 2026-12-18 (screenshots 431336-431338): certificate PDF and
// PNG export both failed on Abdo's phone with
//   Attempting to parse an unsupported color function "color"
// Root cause: Tailwind v4 / theme color-mix() values serialize in
// computed style as color(srgb …); the old sanitizer round-tripped
// them through canvas fillStyle, which returns color()/color-mix()
// unchanged, so html2canvas still received color() and threw. The old
// clone bake also never ran (instanceof HTMLElement is false for
// elements in the html2canvas iframe realm) and its property list
// missed background-image / text-decoration-color.
// Run with: npx tsx src/tests/review20DeviceCertificateExport.test.ts

console.log('--- Running Review20 Device Certificate Export Tests ---');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}
const near = (actual: number, expected: number, tol = 2) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${actual} !~= ${expected}`);

check('color(srgb …) — the exact device failure — becomes rgba', () => {
  // Chrome computed serialization of color-mix(in srgb, #fbbf24 50%, transparent)
  assert.equal(
    sanitizeModernCssColors('color(srgb 0.984314 0.74902 0.141176 / 0.5)'),
    'rgba(251, 191, 36, 0.5)'
  );
  assert.equal(sanitizeModernCssColors('color(srgb 1 0 0)'), 'rgb(255, 0, 0)');
  assert.equal(sanitizeModernCssColors('color(srgb 100% 0% 0% / 25%)'), 'rgba(255, 0, 0, 0.25)');
});

check('color-mix converts mathematically (no canvas round-trip)', () => {
  assert.equal(
    sanitizeModernCssColors('color-mix(in srgb, #fbbf24 50%, transparent)'),
    'rgba(251, 191, 36, 0.5)'
  );
  assert.equal(sanitizeModernCssColors('color-mix(in srgb, red, white)'), 'rgb(255, 128, 128)');
  assert.equal(sanitizeModernCssColors('color-mix(in srgb, #000 25%, #fff)'), 'rgb(191, 191, 191)');
  // nested + oklch operand (Tailwind v4 palette shape)
  const nested = sanitizeModernCssColors('color-mix(in oklab, oklch(0.7 0.1 20) 40%, white)');
  assert.ok(!hasModernCssColor(nested), nested);
  assert.match(nested, /^rgba?\(/);
});

check('oklch / oklab convert to the right rgb', () => {
  assert.equal(sanitizeModernCssColors('oklch(1 0 0)'), 'rgb(255, 255, 255)');
  assert.equal(sanitizeModernCssColors('oklch(0 0 0)'), 'rgb(0, 0, 0)');
  // Chrome pixel-readback verified: oklch(0.828 0.189 84.429) renders
  // as rgb(255, 185, 0) (out-of-gamut, clipped); lab/display-p3 too.
  const amber = parseColorToRgba('oklch(0.828 0.189 84.429)')!;
  near(amber[0], 255); near(amber[1], 185); near(amber[2], 0);
  assert.equal(sanitizeModernCssColors('lab(53.24% 80.09 67.2)'), 'rgb(250, 0, 7)');
  assert.equal(sanitizeModernCssColors('color(display-p3 1 0.5 0)'), 'rgb(255, 118, 0)');
  const withAlpha = parseColorToRgba('oklch(0.7 0.15 80 / 0.5)')!;
  assert.equal(withAlpha[3], 0.5);
  assert.equal(sanitizeModernCssColors('oklab(1 0 0)'), 'rgb(255, 255, 255)');
});

check('lab / lch / hwb / display-p3 / xyz convert without leaking', () => {
  assert.equal(sanitizeModernCssColors('lab(100% 0 0)'), 'rgb(255, 255, 255)');
  assert.equal(sanitizeModernCssColors('lab(0% 0 0)'), 'rgb(0, 0, 0)');
  assert.equal(sanitizeModernCssColors('lch(100% 0 0)'), 'rgb(255, 255, 255)');
  assert.equal(sanitizeModernCssColors('hwb(0 0% 0%)'), 'rgb(255, 0, 0)');
  assert.equal(sanitizeModernCssColors('color(display-p3 1 0 0)'), 'rgb(255, 0, 0)');
  assert.equal(sanitizeModernCssColors('color(xyz-d65 0.95047 1 1.08883)'), 'rgb(255, 255, 255)');
  assert.equal(sanitizeModernCssColors('color(srgb-linear 1 0 0)'), 'rgb(255, 0, 0)');
});

check('gradients: stops converted, interpolation method stripped', () => {
  // Tailwind v4 bg-gradient-to-r computed shape
  assert.equal(
    sanitizeModernCssColors('linear-gradient(to right in oklab, rgba(0, 0, 0, 0), rgb(212, 175, 55))'),
    'linear-gradient(to right, rgba(0, 0, 0, 0), rgb(212, 175, 55))'
  );
  const g = sanitizeModernCssColors(
    'linear-gradient(135deg in oklch longer hue, oklch(0.8 0.15 90), color(srgb 0.2 0.4 0.9 / 0.5))'
  );
  assert.ok(!hasModernCssColor(g), g);
  assert.ok(g.startsWith('linear-gradient(135deg,'), g);
});

check('shadows and compound values convert in place', () => {
  assert.equal(
    sanitizeModernCssColors('color(srgb 0 0 0 / 0.25) 0px 25px 50px -12px'),
    'rgba(0, 0, 0, 0.25) 0px 25px 50px -12px'
  );
  const multi = sanitizeModernCssColors(
    'oklch(0.7 0.1 20) 0px 1px 2px, color-mix(in srgb, #2563eb 40%, transparent) 0px 4px 8px'
  );
  assert.ok(!hasModernCssColor(multi), multi);
});

check('light-dark picks the light value (clone is forced light)', () => {
  assert.equal(sanitizeModernCssColors('light-dark(#ffffff, #000000)'), 'rgb(255, 255, 255)');
  assert.equal(
    sanitizeModernCssColors('light-dark(oklch(1 0 0), oklch(0 0 0))'),
    'rgb(255, 255, 255)'
  );
});

check('plain colors pass through untouched; var() never leaks a modern fn', () => {
  assert.equal(sanitizeModernCssColors('rgb(1, 2, 3)'), 'rgb(1, 2, 3)');
  assert.equal(sanitizeModernCssColors('#d4af37'), '#d4af37');
  assert.equal(sanitizeModernCssColors('rgba(0, 0, 0, 0)'), 'rgba(0, 0, 0, 0)');
  const withVar = sanitizeModernCssColors('color-mix(in srgb, var(--primary) 10%, transparent)');
  assert.ok(!hasModernCssColor(withVar), withVar);
  assert.equal(convertColorToStandard('color(srgb 0 0 0 / 0)'), 'rgba(0, 0, 0, 0)');
});

check('every html2canvas call site goes through renderWithHtml2Canvas', () => {
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        if (entry !== 'tests') walk(full);
      } else if (/\.(ts|tsx)$/.test(entry)) {
        const src = readFileSync(full, 'utf8');
        // Review20 crossF P3-7: double quotes / dynamic import / require
        // must not evade the exclusivity check.
        if (/from\s+['"]html2canvas(-pro)?['"]|import\s*\(\s*['"]html2canvas|require\s*\(\s*['"]html2canvas/.test(src) && !full.endsWith('html2canvasColorSanitize.ts')) {
          offenders.push(full);
        }
      }
    }
  };
  walk(join(root, 'src'));
  assert.deepEqual(offenders, [], `direct html2canvas imports: ${offenders.join(', ')}`);

  for (const file of [
    'src/utils/certificateExportUtils.ts',
    'src/services/masterScheduleExportService.ts',
    'src/services/schoolScheduleExportService.ts',
    'src/utils/printObservationUtils.ts',
    'src/utils/weeklyPlanPrintUtils.ts',
    'src/shared/lernstudioPdfUtils.ts',
    'src/utils/lernstudioPdfUtils.ts'
  ]) {
    assert.ok(read(file).includes('renderWithHtml2Canvas('), `${file} uses the shared wrapper`);
  }
  // term-visit exports render through printObservation's renderContainerToCanvas
  assert.ok(read('src/utils/termVisitPrintUtils.ts').includes('renderContainerToCanvas('));
  // report card is hand-built SVG with hex fills — no html2canvas at all
  assert.ok(!read('src/utils/reportCardImage.ts').includes('html2canvas'));
});

check('clone bake covers background-image and text-decoration-color', () => {
  const src = read('src/utils/html2canvasColorSanitize.ts');
  for (const prop of ['background-image', 'text-decoration-color', 'box-shadow', 'fill', 'stroke']) {
    assert.ok(src.includes(`'${prop}'`), `bake list includes ${prop}`);
  }
  // duck-typed style access (clone iframe realm breaks instanceof)
  assert.ok(!src.includes('instanceof HTMLElement'), 'no main-realm instanceof on clone nodes');
});

console.log(`\nreview20DeviceCertificateExport: ${passed} checks passed`);
