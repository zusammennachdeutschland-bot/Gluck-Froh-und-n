import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// MODERN-SCREENSHOT CAPTURE (2026-12-21): certificate + observation
// report export capture through modern-screenshot (browser-painted
// SVG foreignObject clone: oklch/color-mix, Arabic RTL shaping and
// gradients render as on screen) with the existing html2canvas path
// kept byte-for-byte as fallback. Export correctness only — no
// visual redesign, teacher branding untouched. Run with:
//   npx tsx src/tests/modernScreenshotCapture20261221.test.ts

console.log('--- Running modern-screenshot capture Tests ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const domCapture = read('src/utils/domCapture.ts');
const certExport = read('src/utils/certificateExportUtils.ts');
const printObs = read('src/utils/printObservationUtils.ts');
const pkg = JSON.parse(read('package.json'));

check('modern-screenshot pinned exact, html2canvas kept for other exporters', () => {
  assert.equal(pkg.dependencies['modern-screenshot'], '4.7.0');
  assert.ok(pkg.dependencies['html2canvas'], 'html2canvas must stay (schedule/lernstudio exporters)');
  assert.ok(!pkg.dependencies['pdf-lib'], 'pdf-lib not added (see domCapture notes / report)');
});

check('modern engine is lazy-loaded (not in the startup bundle)', () => {
  assert.match(domCapture, /await import\('modern-screenshot'\)/);
  assert.doesNotMatch(domCapture, /^import .* from 'modern-screenshot'/m);
});

check('every modern failure falls back to the caller html2canvas path', () => {
  assert.match(domCapture, /catch \(err\) \{\s*console\.warn\('modern-screenshot capture failed, falling back to html2canvas:'[\s\S]*?return options\.fallback\(\);/);
});

check('offline + broken-image guards fall back instead of silently changing output', () => {
  assert.match(domCapture, /navigator\.onLine === false/);
  assert.match(domCapture, /naturalWidth === 0/);
});

check('blank / tainted / wrong-size canvas is rejected into fallback', () => {
  assert.match(domCapture, /assertUsableCanvas\(canvas, options\)/);
  assert.match(domCapture, /capture canvas is blank/);
  assert.match(domCapture, /getImageData/);
});

check('clone neutralizes offscreen staging without mutating the live document', () => {
  assert.match(domCapture, /opacity: '1'/);
  assert.match(domCapture, /left: '0px'/);
  assert.doesNotMatch(domCapture, /classList\.(add|remove)/);
  assert.doesNotMatch(domCapture, /document\.body\.style/);
});

check('certificate export captures via domCapture with html2canvas fallback intact', () => {
  assert.match(certExport, /captureElementToCanvas\(elementToCapture/);
  assert.match(certExport, /fallback: async \(\) => \{/);
  assert.match(certExport, /renderWithHtml2Canvas\(elementToCapture/);
  // Branding: crest renderer + signature path untouched by this change.
  assert.match(read('src/components/certificates/templates/CertificateRenderer.tsx'), /TeacherCrestLogo/);
});

check('report export captures via domCapture with html2canvas fallback intact', () => {
  assert.match(printObs, /captureElementToCanvas\(container/);
  assert.match(printObs, /fallback: async \(\) => \{/);
  assert.match(printObs, /renderWithHtml2Canvas\(container/);
});

check('captures are serialized (phone memory)', () => {
  assert.match(domCapture, /captureQueue/);
});

console.log('All modern-screenshot capture tests passed.');
