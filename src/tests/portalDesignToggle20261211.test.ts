/**
 * Parent portal design option tests — Warm Gold Editorial (Direction 1),
 * 2026-12-11, Abdo: the new design is an OPTION, never forced.
 *
 * - Default is the classic design; missing/invalid storage means classic.
 * - The choice persists per-parent in localStorage ('parent-portal-design').
 * - The toggle lives UP TOP in the header palette panel, next to the
 *   accent colours — not in settings, not at the bottom.
 * - Toggling adds one `pp-gold` class on .pp-root; every gold rule is
 *   scoped under .pp-root.pp-gold, so classic renders exactly as before.
 * - Gold tokens (PORTAL_GOLD_TOKENS) are the single source of truth for
 *   the CSS and for the contrast checks below: every text pair >= 4.5:1.
 * - No portal data/behaviour changed: the page's sections, renderers and
 *   flows are all still wired (the full suite covers behaviour).
 *
 * Run: tsx src/tests/portalDesignToggle20261211.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PORTAL_DESIGN_KEY,
  PORTAL_GOLD_TOKENS,
  loadSavedPortalDesign,
  savePortalDesign
} from '../pages/ParentPortalPage';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PAGE_SRC = readFileSync(join(root, 'src/pages/ParentPortalPage.tsx'), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// --- WCAG 2.1 contrast (same math as the page's portalContrastRatio) -----
function hexToRgb(hex: string): { r: number; g: number; b: number } {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function relLum(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(fgHex: string, bgHex: string): number {
  const l1 = relLum(fgHex);
  const l2 = relLum(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** The opaque colour of an rgba() fill over a solid background hex. */
function blendRgba(rgba: string, bgHex: string): string {
  const m = rgba.match(/rgba\((\d+),(\d+),(\d+),([\d.]+)\)/);
  assert.ok(m, `blendable rgba: ${rgba}`);
  const a = parseFloat(m![4]);
  const bg = hexToRgb(bgHex);
  const mix = (f: number, b: number) => Math.round(a * f + (1 - a) * b);
  const to2 = (v: number) => v.toString(16).padStart(2, '0');
  return `#${to2(mix(Number(m![1]), bg.r))}${to2(mix(Number(m![2]), bg.g))}${to2(mix(Number(m![3]), bg.b))}`;
}

function assertContrast(fg: string, bg: string, label: string): void {
  const ratio = contrast(fg, bg);
  assert.ok(ratio >= 4.5, `${label}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1, needs >= 4.5:1`);
}

/** Install a Map-backed window.localStorage shim; returns a restore fn. */
function installStorage(): () => void {
  const store = new Map<string, string>();
  (globalThis as any).window = {
    localStorage: {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      }
    }
  };
  return () => {
    delete (globalThis as any).window;
  };
}

// --- 1. Default = classic ----------------------------------------------------
check('PD-1: no saved choice defaults to the classic design', () => {
  delete (globalThis as any).window;
  assert.equal(loadSavedPortalDesign(), 'classic', 'empty storage -> classic');
});

check('PD-2: an invalid stored value falls back to classic, never gold', () => {
  const restore = installStorage();
  try {
    (globalThis as any).window.localStorage.setItem(PORTAL_DESIGN_KEY, 'warm-gold');
    assert.equal(loadSavedPortalDesign(), 'classic', 'unknown value -> classic');
    (globalThis as any).window.localStorage.setItem(PORTAL_DESIGN_KEY, '');
    assert.equal(loadSavedPortalDesign(), 'classic', 'empty value -> classic');
    (globalThis as any).window.localStorage.setItem(PORTAL_DESIGN_KEY, 'GOLD');
    assert.equal(loadSavedPortalDesign(), 'classic', 'case-sensitive: GOLD is not gold');
  } finally {
    restore();
  }
});

// --- 2. Persistence ------------------------------------------------------------
check('PD-3: choice persists in localStorage and reloads', () => {
  const restore = installStorage();
  try {
    assert.equal(loadSavedPortalDesign(), 'classic', 'empty storage -> classic');
    savePortalDesign('gold');
    assert.equal(
      (globalThis as any).window.localStorage.getItem(PORTAL_DESIGN_KEY),
      'gold',
      'saved under the portal design key'
    );
    assert.equal(loadSavedPortalDesign(), 'gold', 'reload returns the saved choice');
    savePortalDesign('classic');
    assert.equal(loadSavedPortalDesign(), 'classic', 'switching back persists too');
    savePortalDesign('bogus-value');
    assert.equal(
      (globalThis as any).window.localStorage.getItem(PORTAL_DESIGN_KEY),
      'classic',
      'an invalid choice saves as classic'
    );
  } finally {
    restore();
  }
});

check('PD-4: own storage key — never the accent key, never a teacher key', () => {
  assert.equal(PORTAL_DESIGN_KEY, 'parent-portal-design');
  assert.notEqual(PORTAL_DESIGN_KEY, 'parent-portal-accent');
  assert.notEqual(PORTAL_DESIGN_KEY, 'dl_accent_color');
});

// --- 3. Gold tokens ---------------------------------------------------------------
check('PD-5: gold tokens are navy #0F1E33 + gold #C9A227 + cream #F7F2E8', () => {
  const { light, dark } = PORTAL_GOLD_TOKENS;
  assert.equal(light['--pp-page'], '#F7F2E8', 'light ground is cream');
  assert.equal(light['--pp-card'], '#FFFDF7', 'light cards are warm cream');
  assert.equal(light['--pp-text'], '#0F1E33', 'light ink is navy');
  assert.equal(light['--pp-accent'], '#C9A227', 'light accent is gold');
  assert.equal(light['--pp-on-accent'], '#0F1E33', 'navy text on gold buttons');
  assert.equal(dark['--pp-page'], '#0F1E33', 'dark ground is navy');
  assert.equal(dark['--pp-card'], '#16283F', 'dark cards are deep navy');
  assert.equal(dark['--pp-text'], '#F7F2E8', 'dark ink is cream');
  assert.equal(dark['--pp-accent'], '#C9A227', 'dark accent stays gold');
  assert.equal(dark['--pp-on-accent'], '#0F1E33', 'navy text on gold buttons in dark mode too');
  // The token set covers every --pp-* var the classic root defines, so
  // gold mode never inherits a classic value by accident.
  for (const key of [
    '--pp-page', '--pp-card', '--pp-text', '--pp-secondary', '--pp-muted',
    '--pp-border', '--pp-accent', '--pp-on-accent', '--pp-accent-soft',
    '--pp-accent-border', '--pp-accent-text', '--pp-good', '--pp-warn', '--pp-bad'
  ]) {
    assert.ok(light[key], `light token ${key} present`);
    assert.ok(dark[key], `dark token ${key} present`);
  }
});

check('PD-6: every gold text pair passes WCAG AA (>= 4.5:1), light + dark', () => {
  const { light, dark } = PORTAL_GOLD_TOKENS;
  for (const [mode, t] of Object.entries({ light, dark })) {
    const page = t['--pp-page'];
    const card = t['--pp-card'];
    assertContrast(t['--pp-text'], page, `${mode} text on page`);
    assertContrast(t['--pp-text'], card, `${mode} text on card`);
    assertContrast(t['--pp-secondary'], card, `${mode} secondary on card`);
    assertContrast(t['--pp-muted'], card, `${mode} muted on card`);
    assertContrast(t['--pp-on-accent'], t['--pp-accent'], `${mode} on-accent on gold fill`);
    assertContrast(t['--pp-accent-text'], card, `${mode} accent text on card`);
    assertContrast(
      t['--pp-accent-text'],
      blendRgba(t['--pp-accent-soft'], card),
      `${mode} accent text on soft fill (active dock tab)`
    );
    assertContrast(t['--pp-good'], card, `${mode} good on card`);
    assertContrast(t['--pp-warn'], card, `${mode} warn on card`);
    assertContrast(t['--pp-bad'], card, `${mode} bad on card`);
  }
});

// --- 4. Wiring: toggle up top, class switch, classic untouched -------------------
check('PD-7: shell applies one pp-gold class only when gold is chosen', () => {
  assert.ok(
    PAGE_SRC.includes("className={design === 'gold' ? 'pp-root pp-gold' : 'pp-root'}"),
    'root class switches on the design state'
  );
  assert.ok(PAGE_SRC.includes('loadSavedPortalDesign()'), 'design loads from storage on mount');
  assert.ok(PAGE_SRC.includes('savePortalDesign(next)'), 'choosing a design saves it');
});

check('PD-8: toggle lives in the header palette panel, next to the colours', () => {
  // Use the JSX className occurrences — the CSS selectors for the same
  // classes appear earlier in the <style> block.
  const panelAt = PAGE_SRC.indexOf('className="pp-palpanel"');
  const segAt = PAGE_SRC.indexOf('className="pp-designseg"');
  const headerAt = PAGE_SRC.indexOf('const header = (');
  const hwRowAt = PAGE_SRC.indexOf('const renderHwRow');
  assert.ok(panelAt > 0 && segAt > 0, 'panel and design switch exist');
  assert.ok(headerAt < panelAt && panelAt < segAt, 'design switch sits inside the header palette panel');
  assert.ok(segAt < hwRowAt, 'design switch is in the header, not in a page section');
  assert.ok(PAGE_SRC.includes('data-design="classic"'), 'classic option carries its key');
  assert.ok(PAGE_SRC.includes('data-design="gold"'), 'gold option carries its key');
  assert.ok(PAGE_SRC.includes("aria-pressed={design === 'gold'}"), 'gold option announces pressed state');
  assert.ok(PAGE_SRC.includes("aria-pressed={design === 'classic'}"), 'classic option announces pressed state');
  assert.ok(PAGE_SRC.includes('{t.designPick}'), 'switch is labelled');
  assert.ok(PAGE_SRC.includes('{t.designGoldColorsNote}'), 'gold mode explains the colour dots');
  // Not at the bottom: the switch appears before the bottom bar nav.
  const barAt = PAGE_SRC.indexOf('<nav className="pp-bar">');
  assert.ok(segAt < barAt, 'switch is up top, not in/near the bottom bar');
  assert.ok(segAt < PAGE_SRC.indexOf('<footer className="pp-foot">'), 'switch is not in the footer');
});

check('PD-9: gold hexes appear ONLY in the token map or doc comments — no unscoped gold rule', () => {
  // The CSS interpolates PORTAL_GOLD_TOKENS; the literal hexes must not
  // leak into any classic rule. Every source line carrying a gold hex is
  // either a token-map entry or a doc comment.
  for (const hex of ['#C9A227', '#F7F2E8']) {
    const lines = PAGE_SRC.split('\n').filter((l) => l.includes(hex));
    assert.ok(lines.length >= 2, `${hex} appears at least in the light + dark maps`);
    for (const line of lines) {
      const t = line.trim();
      assert.ok(
        t.startsWith('*') || t.startsWith('//') || t.startsWith("'--pp-"),
        `${hex} must live only in the token map or a comment, found: ${t}`
      );
    }
  }
  const tokensStart = PAGE_SRC.indexOf('export const PORTAL_GOLD_TOKENS');
  const tokensEnd = PAGE_SRC.indexOf('};', tokensStart);
  const tokensBlock = PAGE_SRC.slice(tokensStart, tokensEnd);
  assert.ok(tokensBlock.includes('#C9A227'), 'gold lives in the token map');
  assert.ok(tokensBlock.includes('#F7F2E8'), 'cream lives in the token map');
  assert.ok(
    PAGE_SRC.includes('.pp-root.pp-gold { ${portalCssVars(PORTAL_GOLD_TOKENS.light)} }'),
    'light gold tokens are interpolated under .pp-root.pp-gold'
  );
  assert.ok(
    PAGE_SRC.includes('@media (prefers-color-scheme: dark) { .pp-root.pp-gold { ${portalCssVars(PORTAL_GOLD_TOKENS.dark)} } }'),
    'dark gold tokens are interpolated under .pp-root.pp-gold in dark mode'
  );
});

check('PD-10: classic tokens and rules are untouched', () => {
  assert.ok(PAGE_SRC.includes('--pp-page:#f8fafc'), 'light page is still the app slate');
  assert.ok(PAGE_SRC.includes('--pp-card:#ffffff'), 'cards are still white');
  assert.ok(PAGE_SRC.includes('--pp-border:#e2e8f0'), 'app border color still there');
  assert.ok(PAGE_SRC.includes('--pp-page:#000000'), 'dark page is still the app pitch black');
  assert.ok(PAGE_SRC.includes('--pp-card:#0a0c10'), 'dark surface is still the app dark surface');
  assert.ok(PAGE_SRC.includes("className={design === 'gold' ? 'pp-root pp-gold' : 'pp-root'}"), 'classic is the plain pp-root class');
});

check('PD-11: gold editorial rules — serif name/titles, gold badge, navy thumbs, gold dock', () => {
  assert.ok(
    PAGE_SRC.includes(".pp-root.pp-gold .pp-child { font-family:Georgia,'Noto Serif','Times New Roman',serif; font-size:32px;"),
    'student name is big serif in gold mode'
  );
  assert.ok(
    PAGE_SRC.includes(".pp-root.pp-gold .pp-rec-list h2 { font-family:Georgia,'Noto Serif','Times New Roman',serif;"),
    'recordings title is serif in gold mode'
  );
  assert.ok(
    PAGE_SRC.includes(".pp-root.pp-gold .pp-head h1 { font-family:Georgia,'Noto Serif','Times New Roman',serif;"),
    'header title is serif in gold mode'
  );
  assert.ok(
    PAGE_SRC.includes('.pp-root.pp-gold .pp-gradebadge { display:inline-block; background:var(--pp-accent);'),
    'grade badge is a gold pill in gold mode'
  );
  assert.ok(PAGE_SRC.includes('className="pp-gradebadge"'), 'grade carries the badge class (unstyled in classic)');
  assert.ok(
    PAGE_SRC.includes('.pp-root.pp-gold .pp-rec-thumb { background:radial-gradient(120% 130% at 50% 0%, #1b3355 0%, #0f1e33 60%, #0a1626 100%);'),
    'recording thumbs are navy in gold mode'
  );
  assert.ok(
    PAGE_SRC.includes('.pp-root.pp-gold .pp-skillbar, .pp-root.pp-gold .pp-scorebar { height:10px;'),
    'skill bars are chunkier gold bars'
  );
  assert.ok(
    PAGE_SRC.includes('.pp-root.pp-gold .pp-bar { background:rgba(255,253,247,.85);'),
    'light gold dock is warm glass'
  );
  assert.ok(
    PAGE_SRC.includes('@media (prefers-color-scheme: dark) { .pp-root.pp-gold .pp-bar { background:rgba(22,40,63,.78);'),
    'dark gold dock is navy glass'
  );
  assert.ok(
    PAGE_SRC.includes('.pp-root.pp-gold button:focus-visible, .pp-root.pp-gold a:focus-visible { outline:2px solid var(--pp-accent-text);'),
    'gold-only focus ring'
  );
});

check('PD-12: design switch targets are 44px (pro-rules touch minimum)', () => {
  assert.ok(
    PAGE_SRC.includes('.pp-designseg .pp-seg button { flex:1; min-height:44px;'),
    'both design options are at least 44px tall'
  );
});

check('PD-13: toggle copy exists in ar + de + en', () => {
  for (const [label, text] of [
    ['ar pick', 'شكل البوابة'],
    ['ar classic', 'التصميم الحالي'],
    ['ar gold', 'التصميم الذهبي'],
    ['ar colours note', 'الألوان تخص التصميم الحالي'],
    ['de pick', 'Portal-Design'],
    ['de classic', 'Klassisch'],
    ['de gold', 'Gold-Editorial'],
    ['de colours note', 'Farben gelten für das klassische Design'],
    ['en pick', 'Portal design'],
    ['en classic', 'Classic'],
    ['en gold', 'Gold editorial'],
    ['en colours note', 'Colors apply to the classic design']
  ] as const) {
    assert.ok(PAGE_SRC.includes(text), `${label} copy present: ${text}`);
  }
});

// --- 5. No portal data/behaviour changed -----------------------------------------
check('PD-14: every portal section, renderer and flow is still wired', () => {
  for (const marker of [
    'const renderHwRow',
    'const renderRecRow',
    'const childCard',
    'const levelCard',
    'const gradesSection',
    'const homeworkSection',
    'const attendanceSection',
    'const recordingsSection',
    'const nextLessonsSection',
    'const taughtSection',
    'const paymentSection',
    'const feedbackSection',
    'const homeworkPreview',
    'const recordingsPreview',
    'confirmPayment',
    'goToTab',
    'switchChild',
    'openCourse',
    'resolvePortalPaymentPresentation',
    'filterPortalHomeworkRows',
    'resolveRecordingServerButtons',
    'resolvePortalAccentVars'
  ]) {
    assert.ok(PAGE_SRC.includes(marker), `${marker} still present`);
  }
  // The only structural additions are the design state, the panel switch,
  // the badge class and the gold CSS — no data field was renamed or dropped.
  assert.ok(PAGE_SRC.includes('dto.level'), 'level data still read');
  assert.ok(PAGE_SRC.includes('dto.skills'), 'skills data still read');
  assert.ok(PAGE_SRC.includes('dto.recordings'), 'recordings data still read');
  assert.ok(PAGE_SRC.includes('dto.payment'), 'payment data still read');
  assert.ok(PAGE_SRC.includes('dto.homework'), 'homework data still read');
  assert.ok(PAGE_SRC.includes('dto.nextLessons'), 'next-lesson data still read');
});

console.log(`\n🎉 ALL PORTAL DESIGN TOGGLE TESTS PASSED (${passed} checks)!`);
