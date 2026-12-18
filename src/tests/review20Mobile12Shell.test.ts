import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dockPillGeometry } from '../utils/bottomNavTabs.js';

// Mobile UI team12 — DOCK / drawer / modals / bottom bars shell fixes
// (army30 #1 P2, #8, #9, #10, #12, #13). Source pins + pill geometry;
// device confirmation still owed after push/OTA.

const here = dirname(fileURLToPath(import.meta.url));
const src = (rel: string) => readFileSync(join(here, '..', rel), 'utf8');

console.log('--- review20 mobile12 shell tests ---');

// #1 P2: tab switch resets the shared scroll container to the top.
const app = src('App.tsx');
assert.ok(app.includes('prevActiveTabRef'), 'tab-change scroll reset present');
assert.ok(
  /if \(prevActiveTabRef\.current === activeTab\) return;[\s\S]{0,200}scrollMainToTop\(\);/.test(app),
  'every tab change (not first mount) scrolls to top',
);

// #13 dock: reduced motion never accumulates progress; pill fades in place.
const dock = src('components/BottomNav.tsx');
assert.ok(dock.includes('reducedMotionRef.current ? resetDockMorphState()'),
  'scroll under reduced motion re-anchors at progress 0');
assert.ok(dock.includes('dockMorphRef.current = resetDockMorphState();\n      animateDockProgress();'),
  'turning reduced motion on drops accumulated progress');
assert.ok(dock.includes('lastVisiblePillRef') && dock.includes('pillShown.leftPercent'),
  'pill keeps last visible geometry while hiding');
assert.ok(!dock.includes('left: `${pill.leftPercent}%`'), 'pill no longer slides to leftPercent 0');
const hidden = dockPillGeometry(6, -1);
assert.equal(hidden.visible, false, 'outside dock tabs pill hidden (geometry helper unchanged)');
assert.equal(dockPillGeometry(6, 2).visible, true);

// #8 drawer hint only when more below + list clears the 40px overlay.
const header = src('components/Header.tsx');
assert.ok(header.includes('drawerCanScrollDown') && header.includes('onScroll={updateDrawerHint}'),
  'drawer hint is scroll-aware');
assert.ok(header.includes('pb-12 scroll-fade-b'), 'drawer list padding clears hint overlay');
assert.ok(header.includes('motion-reduce:animate-none'), 'hint honours reduced motion');
assert.ok(header.includes("aria-current={isActive ? 'page' : undefined}"), 'drawer active item announced');
// #12 header badge grows instead of spilling at two digits.
assert.ok(header.includes('min-w-4 h-4 px-1') && header.includes("'99+'"), 'unread badge min-w + cap');
assert.ok(!header.includes('w-3.5 h-3.5 sm:w-4 sm:h-4 bg-red-500'), 'fixed-size badge gone');

// #9 reorder modal: position captions, aria-disabled 44px arrows,
// reset label covers count, Escape + dialog, exit animation, safe footer.
const reorder = src('components/ReorderBottomNavModal.tsx');
assert.ok(!reorder.includes('الجانب الأول') && !reorder.includes('Left side of bottom bar'),
  'stale left/right side captions gone');
assert.ok(reorder.includes('في الشريط — مكان'), 'caption names in-bar position');
assert.ok(!/(?<!aria-)disabled=\{index/.test(reorder), 'arrows no longer drop focus via disabled');
assert.equal((reorder.match(/aria-disabled=\{index/g) || []).length, 2, 'both arrows aria-disabled');
assert.ok(reorder.includes('استعادة الترتيب والعدد الافتراضي'), 'reset label mentions count');
assert.ok(reorder.includes('role="dialog"') && reorder.includes('data-dismissable'), 'dialog semantics');
assert.ok(reorder.includes('overlayInHiddenBranch'), 'Escape hidden-branch guarded');
assert.ok(!reorder.includes('if (!isOpen) return null;'), 'exit animation reachable');
assert.ok(reorder.includes('{isOpen && ('), 'AnimatePresence conditional inside');
assert.ok(reorder.includes('env(safe-area-inset-bottom'), 'footer owns safe-area inset');

// #10 global search trilingual + dialog + 44px + RTL.
const search = src('components/GlobalSearchModal.tsx');
// Bare JSX German only — the same words inside _t(ar, en, de) are correct.
for (const germanOnly of [
  'placeholder="Suchen', '>Geben Sie', '>Keine Ergebnisse',
  '>Schüler ({', '>Gruppen ({', '>Lektionen ({', '>Zahlungen ({',
  '>Eltern: {', '>Bezahlt: {',
]) {
  assert.ok(!search.includes(germanOnly), `hardcoded German gone: ${germanOnly}`);
}
assert.ok(search.includes("role=\"dialog\"") && search.includes('data-dismissable'), 'search dialog semantics');
assert.ok(search.includes('مسح البحث') && search.includes('إغلاق البحث'), 'clear/close aria-labels trilingual');
assert.ok(!search.includes('text-left p-3'), 'result rows text-start for RTL');
assert.ok(search.includes('rtl:rotate-180'), 'result arrow flips in RTL');

// Bottom bars: device fixes verified present, no sticky-bottom bar returns.
const lesson = src('components/LessonControlModal.tsx');
assert.ok(lesson.includes('data-lesson-report-action-bar'), 'pinned lesson footer present');
assert.ok(!lesson.includes('sticky bottom-0'), 'no sticky bottom bar in lesson report');

const css = src('index.css');
assert.ok(/\.animate-bounce,\s*\n\s*\.animate-tab-switch/.test(css), 'animate-bounce in reduced-motion kill list');

// Replacement-agent shell pass: opaque dock/bars, hit-area spacing,
// sheet shape/dvh/safe-area, capped Add* sheets.
assert.ok(dock.includes('bg-white dark:bg-black') && !dock.includes('bg-white/95'),
  'dock opaque light+dark');
assert.ok(dock.includes('bottom-[calc(12px+env(safe-area-inset-bottom,0px))]'),
  'dock safe-area offset');
assert.ok(header.includes('flex items-center gap-2 shrink-0'),
  'header toolbar gap-2 (44px hit areas do not overlap)');
assert.ok(header.includes('justify-between gap-2 px-3 py-1.5 rounded-xl text-xs font-bold'),
  'drawer nav row label/badge gap');
assert.ok(!reorder.includes('bg-surface/90 backdrop-blur-md'), 'reorder header/footer bars opaque');
const trash = src('components/RecentlyDeletedModal.tsx');
assert.ok(trash.includes('rounded-t-[28px] sm:rounded-2xl'), 'trash sheet top-rounded, flush bottom');
assert.ok(trash.includes('max-h-[85dvh]') && trash.includes('pb-safe-bottom'),
  'trash sheet dvh + safe bottom');
assert.ok(trash.includes('min-w-[44px] min-h-[44px] -my-1.5'), 'trash close 44px');
for (const [f, cls] of [
  ['components/BulkObservationExportModal.tsx', 'h-[92dvh]'],
  ['components/ObservationFormModal.tsx', 'h-[92dvh]'],
  ['components/DeleteSessionConfirmModal.tsx', 'max-h-[92dvh]'],
  ['components/NotificationsModal.tsx', 'max-h-[85dvh]'],
  ['components/HodHubView.tsx', 'max-h-[90dvh]'],
  ['components/ZoomIntegrationsManager.tsx', 'max-h-[88dvh]'],
] as const) assert.ok(src(f).includes(cls), `${f} ${cls}`);
for (const f of [
  'components/AddGroupModal.tsx', 'components/AddLessonModal.tsx',
  'components/AddQuickLessonModal.tsx', 'components/AddStudentModal.tsx',
  'components/StartLessonNowModal.tsx',
]) {
  const s = src(f);
  assert.ok(s.includes('max-h-[calc(100dvh-max(24px,env(safe-area-inset-top,24px)))] overflow-y-auto overscroll-contain'),
    `${f} capped scrollable sheet (header never clips)`);
  assert.ok(!s.includes('sm: pt-['), `${f} no broken sm: class`);
}

console.log('review20Mobile12Shell: all checks passed');
