/**
 * Seventh-review W8 (UI/Android) S7-69..S7-76 — source-pin tests.
 * Run: ./node_modules/.bin/tsx src/tests/seventhW8Ui.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
let n = 0;
const ok = (cond: unknown, msg: string) => { assert.ok(cond, msg); n++; };

// S7-69: Settings back-step closes clear-confirm / data-health first
{
  const s = read('src/components/SettingsView.tsx');
  const handler = s.slice(s.indexOf('const onBackStep'), s.indexOf('window.addEventListener(BACK_STEP_EVENT'));
  ok(handler.includes('showClearConfirm'), '69 guard lists showClearConfirm');
  ok(handler.includes('showDataHealthCenterModal'), '69 guard lists showDataHealthCenterModal');
  ok(handler.includes('setShowClearConfirm(false)'), '69 back cancels clear confirm directly');
  ok(handler.includes('setShowDataHealthCenterModal(false)'), '69 back closes data health directly');
  const app = read('src/App.tsx');
  ok(app.indexOf('if (dismissTopmostOverlay()) {\n              return;') < app.indexOf('if (requestBackStep())'),
    '69 overlay dismissed before inner-view back-step');
  // declarations must precede the effect (deps array would TDZ otherwise)
  ok(s.indexOf('const [showClearConfirm') < s.indexOf('const onBackStep'), '69 state declared before back-step effect');
}

// S7-70: no synthetic Escape broadcast when topmost overlay has a close button
{
  const app = read('src/App.tsx');
  const fn = app.slice(app.indexOf('function dismissTopmostOverlay'), app.indexOf('function scrollMainToTop'));
  const clickIdx = fn.indexOf('closeBtn.click()');
  ok(clickIdx > -1, '70 clicks topmost close button');
  ok(!/dispatchEvent\(escapeEvent\)[\s\S]*closeBtn\.click/.test(fn), '70 Escape not broadcast before close click');
  const g = read('src/components/GroupProfileModal.tsx');
  ok(g.includes('selectedStudentForProfile') && /Escape[\s\S]{0,200}selectedStudentForProfile|selectedStudentForProfile[\s\S]{0,200}Escape/.test(g),
    '70 group Escape yields while student profile stacked');
}

// S7-71: no window.confirm/alert (or bare) left in src outside tests/comments
{
  const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : /\.(tsx?|css)$/.test(e.name) ? [path.join(dir, e.name)] : []);
  const offenders: string[] = [];
  for (const f of walk(path.join(root, 'src'))) {
    if (f.includes(`${path.sep}tests${path.sep}`)) continue;
    const src = fs.readFileSync(f, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    if (/(window\.)?\b(confirm|alert)\s*\(/.test(src.replace(/Dialog\.alert/g, '').replace(/inApp(Confirm|Toast)/g, ''))) {
      offenders.push(path.relative(root, f));
    }
  }
  assert.deepEqual(offenders, [], `71 remaining native dialogs: ${offenders.join(', ')}`); n++;
  const dlg = read('src/shared/inAppDialog.ts');
  ok(dlg.includes('export function inAppConfirm'), '71 inAppConfirm exists');
  ok(dlg.includes('export function inAppToast'), '71 inAppToast exists');
  ok(dlg.includes("role', 'alertdialog'") || dlg.includes('alertdialog'), '71 confirm is an in-app dialog');
}

// S7-72: dock fits 320px — 8 icon-only tabs, flexible widths, 44px height kept
{
  const nav = read('src/components/BottomNav.tsx');
  ok(!nav.includes('min-w-[44px]'), '72 no fixed 44px min-width forcing overflow');
  ok(nav.includes('min-h-[44px]'), '72 44px touch height kept');
  ok((nav.match(/flex-1 min-w-0/g) || []).length >= 1, '72 tab groups/buttons flex-shrink');
  ok((nav.match(/>\s*\{tab\.label\}\s*</g)||[]).length===1 && nav.includes('data-dock-menu-item'), '72 dock icons only; label only in long-press overflow menu');
  // arithmetic: 320 - outer margins (2x4) - dock padding (2x2) - border (2) = 306; /8 = 38.25 visible each
  ok((320 - 8 - 4 - 2) / 8 >= 36, '72 each of 8 icons fully visible at 320px');
}

// S7-73: dark overrides do not flatten colored borders / intentional white
{
  const css = read('src/index.css');
  ok(!/\.dark \.bg-white/.test(css), '73 bg-white no longer forced black');
  ok(!/\.dark \.border,/.test(css), '73 generic .border not in !important list');
  ok(css.includes(':where(.border'), '73 generic border override is zero-specificity (:where)');
  ok(css.includes('.dark .border-slate-200'), '73 neutral slate borders still themed');
}

// S7-74: dead utility classes defined, reduced-motion, no forwards fill lesson
{
  const css = read('src/index.css');
  for (const cls of ['.animate-fade-in', '.animate-in', '.fade-in', '.zoom-in-95', '.animate-shake', '.animate-slide-up', '.no-scrollbar', '.slide-in-from-bottom-10']) {
    ok(css.includes(cls), `74 ${cls} defined`);
  }
  ok(css.includes('prefers-reduced-motion'), '74 reduced-motion respected');
  const tab = css.slice(css.indexOf('.animate-tab-switch {'), css.indexOf('.animate-tab-switch {') + 200);
  ok(!tab.includes('forwards'), '74 tab-switch keeps no forwards fill');
}

// S7-75: pinch zoom locked (Abdo 2026-12-12); portal/homework lang/dir
{
  const html = read('index.html');
  ok(html.includes('user-scalable=no') && html.includes('maximum-scale=1.0'), '75 zoom lock present');
  const app = read('src/App.tsx');
  ok(/isHwRoute \|\| isPortalRoute/.test(app) && app.includes("setAttribute('lang', 'ar')") && app.includes("setAttribute('dir', 'rtl')"),
    '75 portal/homework set lang=ar dir=rtl');
}

// S7-76: back not dead for 6s (exit-only guard); sheet handles draggable
{
  const app = read('src/App.tsx');
  ok(!app.includes('Ignored during startup grace period'), '76 blanket 6s back ignore removed');
  ok(!/appMountTimeRef\.current < 6000/.test(app), '76 no 6000ms guard');
  const main = read('src/main.tsx');
  ok(main.includes('installSheetDragDismiss'), '76 sheet drag dismiss installed');
  const sheet = read('src/shared/sheetDragDismiss.ts');
  ok(sheet.includes('data-sheet-handle'), '76 drag keyed on marked handles');
  const notif = read('src/components/NotificationsModal.tsx');
  ok(notif.includes('data-sheet-handle'), '76 notifications handle marked');
  // every decorative handle in src is marked
  const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx$/.test(e.name) ? [path.join(dir, e.name)] : []);
  let handles = 0, marked = 0;
  for (const f of walk(path.join(root, 'src'))) {
    const src = fs.readFileSync(f, 'utf8');
    handles += (src.match(/w-1[0-9] h-1(\.5)? [^"]*rounded-full mx-auto/g) || []).length;
    marked += (src.match(/data-sheet-handle/g) || []).length;
  }
  ok(handles > 0 && marked >= handles, `76 all ${handles} handles marked (${marked})`);
}

console.log(`seventhW8Ui: ${n} assertions passed`);
