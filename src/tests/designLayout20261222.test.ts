/**
 * Design/layout team 11/12 (2026-12-22): compact, icons-only dock/header,
 * no overflow/clipping, 44px targets, Boody peek/corner, sidebar quick
 * actions, toasts not clipped. Source-level guards (no browser here).
 * Run: npx tsx src/tests/designLayout20261222.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(here, rel), 'utf8');

const sidebar = read('../components/desktop/DesktopSidebar.tsx');
const topbar = read('../components/desktop/DesktopTopBar.tsx');
const header = read('../components/Header.tsx');
const boody = read('../components/AiAssistantView.tsx');
const toast = read('../shared/components/GlobalToast.tsx');
const dashboard = read('../components/desktop/DesktopDashboard.tsx');
const app = read('../App.tsx');

// Sidebar: quick actions survive minimize (icon-only, 44px, labelled).
assert.ok(sidebar.includes('isMinimized && ('), 'minimized quick actions render');
for (const setter of ['setIsStartLessonNowModalOpen(true)', 'setIsAddQuickLessonModalOpen(true)',
  'setIsAddStudentModalOpen(true)', 'setIsAddGroupModalOpen(true)']) {
  assert.ok(sidebar.split(setter).length - 1 >= 2, `quick action in both sidebar modes: ${setter}`);
}
// Short PC window: footer scrolls internally instead of clipping actions.
assert.ok(sidebar.includes('min-h-0 overflow-y-auto'), 'sidebar footer cannot clip quick actions');
// 44px: minimize/customize/search/theme/modal buttons.
assert.ok((sidebar.match(/min-w-\[44px\] min-h-\[44px\]/g) || []).length >= 3, 'sidebar icon buttons 44px');
assert.ok(sidebar.includes("min-h-[44px] w-full justify-between"), 'sidebar search 44px');
// Badge sits at the row end; attention badge is red when expanded too.
assert.ok(sidebar.includes('min-w-0 flex-1 leading-tight break-words'), 'nav label flexes/wraps so badge is end-aligned');
assert.ok(sidebar.includes("'bg-red-500 text-white'"), 'expanded attention badge visible');

// TopBar: every control 44px tall; urgent pill truncates inside h-16.
assert.ok((topbar.match(/min-h-\[44px\]/g) || []).length >= 8, 'topbar controls 44px');
assert.ok(topbar.includes('max-w-[40%]') && topbar.includes('truncate min-w-0'), 'urgent pill truncates, no header overflow');
// Toast: logical end corner (RTL-safe), capped width, wrapping text.
assert.ok(topbar.includes('end-6 z-50 max-w-[calc(100vw-3rem)]'), 'topbar toast not clipped');
assert.ok(!topbar.includes('fixed top-18 right-6'), 'old physical-corner toast gone');

// Header: drawer reorder row 44px; stats wrap instead of clipping;
// section title has one consistent truncation mode.
assert.ok(header.includes('min-h-[44px] shrink-0 flex items-center justify-between p-1.5'), 'drawer reorder 44px');
assert.ok(header.includes('flex flex-wrap items-center gap-x-1.5'), 'greeting stats wrap, never clipped');
assert.ok(!header.includes('whitespace-normal break-words truncate'), 'no contradictory title wrap/truncate');

// Boody: peek behind dock (z-35 < dock z-40), hands layer z-41,
// desktop corner (md end-6/bottom-6), never centred.
assert.ok(boody.includes('fixed z-[35] bottom-[calc(62px+env(safe-area-inset-bottom,0px))]'), 'peek behind dock');
assert.ok(boody.includes('fixed z-[41]'), 'hands in front of dock edge');
assert.ok(boody.includes('md:bottom-6') && boody.includes('md:[inset-inline-end:1.5rem]'), 'PC Boody in corner');
// 6 attached images scroll horizontally instead of clipping at 320px.
assert.ok(boody.includes('overflow-x-auto') && boody.includes('relative shrink-0'), 'chat images row scrolls');

// Global toast: capped height so a long message cannot run off-screen.
assert.ok(toast.includes('max-h-[45dvh] overflow-hidden'), 'global toast height capped');
assert.ok(toast.includes('max-w-[min(92vw,36rem)]'), 'global toast width capped');

// Centred local toasts: w-max + viewport cap (shrink-to-fit capped them
// at 50vw) and safe-area top (notch), wrapping text, fixed icon.
for (const f of ['ActionPlansView', 'ComplaintsSystemView', 'HodFamiliesView', 'HodHubView',
  'HodStudentsView', 'SchoolScheduleView', 'SchoolSettingsSection', 'StageCommunicationView',
  'TermVisitPlannerView']) {
  const src = read(`../components/${f}.tsx`);
  assert.ok(src.includes('w-max max-w-[calc(100vw-2rem)]'), `${f} toast width not clipped`);
  assert.ok(src.includes('env(safe-area-inset-top,0px)'), `${f} toast below notch`);
}

// Compact PC dashboard + mobile clearance clears Boody's peek top.
assert.ok(!dashboard.includes('gap-6') && !dashboard.includes('space-y-6'), 'desktop dashboard compact');
assert.ok(app.includes('pb-[calc(9rem+env(safe-area-inset-bottom,0px))]'), 'last card clears Boody peek');


// --- Live Team B PC findings ---
const lern = read('../shared/components/LernstudioView.tsx');
assert.ok(lern.includes('lg:flex-[1_1_16rem]') && lern.includes('lg:flex-[2_1_30rem]'),
  'lernstudio search/selectors have real flex bases, neither clips the other');
assert.ok(lern.includes('lg:flex-wrap'), 'lernstudio filter bar wraps on narrow PC');
assert.ok(!sidebar.includes('truncate min-w-0 flex-1'), 'sidebar labels wrap, not truncate');
assert.ok(sidebar.includes('activeStudentsCount > 0'), 'no false-zero students badge during hydration');
const certPreview = read('../components/certificates/CertificatePreviewModal.tsx');
assert.ok(certPreview.includes('max-w-6xl') && certPreview.includes("'w-full max-w-4xl'"),
  'certificate preview wide enough for template content on PC');
for (const [f, label] of [['../components/HodHubView.tsx', 'tab.title'], ['../components/finance/FinanceView.tsx', 'tab.label']] as const) {
  const src = read(f);
  assert.ok(src.includes("'hidden sm:inline'"), `${f}: unselected tab labels visible on PC`);
  assert.ok(!src.includes('justify-start sm:justify-center'), `${f}: overflow tab bar does not clip start tab`);
}
const settings = read('../components/SettingsView.tsx');
assert.ok(settings.includes("matchMedia('(min-width: 1024px)').matches ? 'language'"),
  'settings detail pane filled from the start on PC');
assert.ok(app.includes('max-w-[100rem]'), 'PC content uses 1920 width, not huge empty margins');
// Trash badge == dialog total (Team7 shared counter, verified here).
for (const src of [header, topbar, sidebar]) {
  assert.ok(src.includes('countTrashItems(recentlyDeleted)'), 'trash badge counts all buckets like dialog');
}

console.log('designLayout20261222: all assertions passed');
