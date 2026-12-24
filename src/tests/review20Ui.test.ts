/**
 * Review 20 UI/visual fixes (UI team): Escape guard bypass, breakpoint
 * remount state loss, Grain deep-link landing on Zoom, sidebar memo,
 * OTA banner on wide screens, settings active highlight, pre-paint
 * lang/dir, reports/term-visit a11y, and the visual-pass defects in
 * owned files (greeting compound name, dock opacity, sidebar badges,
 * settings sticky/swatches, schedule name/completed, students toolbar,
 * top-bar search, drawer scroll cue).
 * Run: npx tsx src/tests/review20Ui.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const hook = read('src/hooks/useDesktopShortcuts.ts');
check('#1 Escape never closes lesson control/search from the shortcut hook', () => {
  assert.ok(!hook.includes('closeLessonControl'), 'hook must not close lesson control (own guarded handler)');
  // Pass8 P3-1: search still owns Escape outright; lesson page is
  // never closed here either — only a visible modal inside it is
  // dismissed (dismissTopVisibleOverlayOverPage), like Android Back.
  assert.ok(hook.includes('if (isGlobalSearchOpen) {'));
  assert.ok(hook.includes('if (isControlModalOpen) {'));
  assert.ok(hook.includes('dismissTopVisibleOverlayOverPage(document)'));
  assert.ok(hook.includes('getDismissableOverlays(document).length > 1'), 'nested overlay owns Escape');
});
check('#1 Alt shortcuts blocked under overlays and in SELECT', () => {
  assert.ok(hook.includes("target.tagName === 'SELECT'"));
  assert.ok(hook.includes('e.altKey && !isInput && !overlayOpen'));
  assert.ok(hook.includes('if (!isGlobalSearchOpen && overlayOpen) return;'), 'Ctrl+K does not stack');
});

const app = read('src/App.tsx');
check('#2 one shell: tab view keeps position/key across 768px breakpoint', () => {
  assert.ok(!app.includes('mobile-${activeTab}'), 'no layout-specific key (remount)');
  assert.ok(!app.includes('desktop-${activeTab}'));
  // Tab keep-alive (2026-12-23): tabs keep one stable key each and
  // stay mounted hidden; no key={activeTab} remount wrapper.
  assert.ok(!app.includes('key={activeTab}'));
  assert.ok(app.includes('data-kept-alive-tab={tab}'));
  assert.equal((app.match(/<ScheduleView \/>/g) || []).length, 1, 'tab views rendered once');
  assert.equal((app.match(/<SettingsView \/>/g) || []).length, 1);
  assert.ok(app.includes('isDesktopLayout ? <React.Suspense fallback={null}><DesktopSidebar /></React.Suspense> : <Header />'));
});
check('#6 OTA banner renders in the unified shell (both layouts)', () => {
  assert.ok(app.includes("{activeTab === 'home' && <React.Suspense fallback={null}><OtaApprovalBanner /></React.Suspense>}"));
  // 2026-12-23 home-overlap fix deliberately moved the fixed banner OUT of
  // the animated space-y tab wrapper (async mount shifted the prayer card
  // and `fixed` was relative to the tall tab page during the entrance).
  // It now sits after </PullToRefresh>, still home-gated and outside the
  // desktop/mobile home branch, so both layouts see it.
  assert.ok(app.indexOf('<OtaApprovalBanner />') > app.indexOf('</PullToRefresh>'));
});
check('#4 calendar integrations deep-link asks for Zoom tab explicitly', () => {
  assert.ok(app.includes("__glueckPendingSettingsCategory = 'zoom'"));
});

const settings = read('src/components/SettingsView.tsx');
check('#4 pending grain opens Grain tab; pending consumed once', () => {
  assert.ok(settings.includes('initialPendingCategory'));
  assert.ok(settings.includes("initialPendingCategory === 'grain' ? 'grain' : 'zoom'"));
  assert.ok(settings.includes("initialPendingCategory === 'zoom' ? 'grain'"));
});
check('#7 zoom/grain list highlight follows integration tab', () => {
  assert.ok(settings.includes("activeCategory === 'grain' && integrationTab === item.id"));
});
check('visual13 settings sticky strip opaque, school meta not hard-sliced', () => {
  assert.ok(settings.includes('bg-background pt-1 pb-2'));
  assert.ok(!settings.includes('schoolName.slice(0, 14)'));
});
check('visual16 white swatches visible (strong border, slate ring)', () => {
  assert.ok(settings.includes('border-2 border-slate-300'));
  assert.ok(settings.includes("'#94a3b8'"));
});

const sidebar = read('src/components/desktop/DesktopSidebar.tsx');
check('#5 sidebar due cycles memoized', () => {
  // Hang hunt 2026-12-24: memoized+deferred via useDuePaymentCycles
  // (identity cache peek, idle derivation) instead of useMemo.
  assert.ok(sidebar.includes('const dueCycles = useDuePaymentCycles(students, groups, lessons, payments);'));
  assert.ok(!sidebar.includes('calculateDuePaymentCycles('));
});
check('visual10 badges inline with label, footer cannot clip', () => {
  assert.ok(sidebar.includes('flex-1 min-h-0 py-3 overflow-y-auto'));
  const labelIdx = sidebar.indexOf('{item.label}');
  const badgeIdx = sidebar.indexOf('{item.badge}', labelIdx);
  assert.ok(labelIdx > 0 && badgeIdx > labelIdx && badgeIdx - labelIdx < 600, 'badge adjacent to label');
});

const indexHtml = read('index.html');
check('#10 pre-paint lang/dir from saved language, Arabic RTL default', () => {
  assert.ok(indexHtml.includes('<html lang="ar" dir="rtl">'));
  assert.ok(indexHtml.includes("localStorage.getItem('dl_language')"));
  assert.ok(indexHtml.includes("lang === 'ar' ? 'rtl' : 'ltr'"));
});

const reports = read('src/components/ReportsView.tsx');
check('#13 week header is a named expanded button', () => {
  assert.ok(reports.includes('aria-expanded={open}'));
  assert.ok(reports.includes('aria-label={`${weekTitle}'));
});
const term = read('src/components/TermVisitPlannerView.tsx');
check('#13 select-visit button named + pressed state + own click', () => {
  assert.ok(term.includes('aria-pressed={isSelected}'));
  assert.ok(term.includes('e.stopPropagation(); handleToggleManualVisit'));
});

const header = read('src/components/Header.tsx');
check('visual9 compound first name عبد الرحمن kept whole', () => {
  assert.ok(header.includes('compoundHeads'));
  assert.ok(header.includes("'عبد'"));
});
check('visual15 drawer name dir=auto; compact items, no scroll hint (Abdo 2026-12-18)', () => {
  assert.ok(header.includes('dir="auto" title={profile.displayName'));
  assert.ok(!header.includes('drawerCanScrollDown'));
  assert.ok(header.includes('min-h-[44px] flex items-center justify-between'));
});

const dock = read('src/components/BottomNav.tsx');
check('visual12 dark dock opaque; gradual morph untouched', () => {
  assert.ok(dock.includes('bg-white dark:bg-black border'), 'dock fully opaque both themes (device dock fix)');
  assert.ok(!dock.includes('dark:bg-black/85'));
  assert.ok(dock.includes('nextDockMorphState'), 'scroll-linked morph preserved');
});

const schedule = read('src/components/ScheduleView.tsx');
check('visual5/18 schedule name wraps/dir-auto, completed not struck pale', () => {
  assert.ok(schedule.includes('min-w-0 w-full cursor-pointer'), 'compact single-row name+actions (Abdo 2026-12-18)');
  assert.ok(schedule.includes('line-clamp-2 break-words text-start'));
  assert.ok(!schedule.includes("isCompleted\n                                  ? 'line-through"));
  assert.ok(!schedule.includes('opacity-80'));
});

const students = read('src/components/StudentsView.tsx');
check('visual7/17 students toolbar fits, summary badge nowrap', () => {
  assert.ok(students.includes('flex flex-wrap items-center gap-1 sm:gap-2'));
  assert.ok(students.includes('p-1.5 bg-primary'), 'toolbar compact (Abdo 2026-12-18)');
  assert.ok(students.includes('whitespace-nowrap shrink-0'));
});

const topbar = read('src/components/desktop/DesktopTopBar.tsx');
check('visual19 top-bar search wider, kbd unclipped', () => {
  assert.ok(topbar.includes('w-60 xl:w-72'));
  assert.ok(topbar.includes('shrink-0 whitespace-nowrap'));
});

const css = read('src/index.css');
check('visual7 scroll-fade utilities exist for chip rows', () => {
  assert.ok(css.includes('.scroll-fade-x'));
  assert.ok(css.includes('.scroll-fade-b'));
});


// ---- Review 20 visual pass 2 (fix2-visual) ----
check('pass2 P2-1 PC top bar listens for glueck:open-sync-center', () => {
  assert.ok(topbar.includes("window.addEventListener('glueck:open-sync-center', openSyncCenter)"));
  assert.ok(topbar.includes('setIsSyncModalOpen(true)'));
});
const gsync = read('src/components/GoogleCloudSyncCard.tsx');
check('pass2 P2-2 Google button white/dark-text both themes (no slate-900)', () => {
  assert.ok(gsync.includes('bg-white hover:bg-slate-100 text-slate-950 border border-slate-300'));
  assert.ok(!gsync.includes('bg-slate-900 hover:bg-slate-800 dark:bg-white'));
});
check('pass2 P3-11 Vercel domain breaks, never truncates', () => {
  assert.ok(gsync.includes('break-all whitespace-normal max-w-full'));
  assert.ok(!gsync.includes('truncate max-w-[220px]'));
});
check('pass2 P2-3 students names/chips dir-auto wrap, filter row wraps+shrinks', () => {
  assert.ok(students.includes('line-clamp-2 break-words text-start min-w-0 cursor-pointer hover:underline'));
  assert.ok(!students.includes('truncate max-w-[150px]'));
  assert.ok(students.includes('flex flex-wrap items-center gap-1.5 w-full sm:w-auto min-w-0'));
  assert.ok(students.includes('min-w-[128px]'));
});
const dispatch = read('src/components/WhatsAppDispatchQueueModal.tsx');
check('pass2 dispatch names wrap, preview exact line heights, no dup title', () => {
  assert.ok(!dispatch.includes('max-h-[80px]'));
  assert.ok(dispatch.includes('max-h-[100px]') && dispatch.includes('max-h-[96px]'));
  assert.ok(!dispatch.includes("طابور الواتساب ⚡"));
  assert.ok(dispatch.includes('title={stLesson.groupName}'));
});
const studentProfile = read('src/components/StudentProfileModal.tsx');
const groupProfile = read('src/components/GroupProfileModal.tsx');
check('pass2 profile shell generic title, identity name wraps', () => {
  assert.ok(studentProfile.includes("title={_t('بطاقة الطالب'"));
  assert.ok(groupProfile.includes("title={_t('ملف المجموعة'"));
  assert.ok(studentProfile.includes('title={assignedGroup.name}'));
  assert.ok(groupProfile.includes('title={group.name}'));
});
const lern = read('src/shared/components/LernstudioView.tsx');
check('pass2 Lernstudio card buttons compact, icons own row', () => {
  assert.ok(lern.includes('bg-surface hover:bg-surface-hover text-text-main border-surface-border'));
  assert.ok(lern.includes('<span className="break-words text-center">{t.printWorksheet}</span>'));
  assert.ok(lern.includes('flex items-center justify-between gap-0.5'));
});
const recordings = read('src/components/GrainRecordingsLibraryView.tsx');
const worship = read('src/components/WorshipView.tsx');
check('pass2 recordings chips wrap; worship chips fade cue', () => {
  assert.ok(recordings.includes('flex flex-wrap items-center gap-1'));
  assert.equal((worship.match(/scroll-fade-x/g) || []).length, 2);
});
const portalPage = read('src/pages/ParentPortalManagementPage.tsx');
const staleness = read('src/components/MirrorPortalStalenessNote.tsx');
check('pass2 staleness scoped per page; portal PC grid', () => {
  assert.ok(portalPage.includes('<MirrorPortalStalenessNote scope="portal" />'));
  assert.ok(recordings.includes('<MirrorPortalStalenessNote scope="mirror" />'));
  assert.ok(staleness.includes("scope === 'mirror' ? mirror : scope === 'portal' ? portal"));
  assert.ok(portalPage.includes('lg:grid-cols-2 2xl:grid-cols-3'));
});
check('pass2 settings sticky no negative offset; duplicate overview grid gone', () => {
  assert.ok(settings.includes('sticky top-0 z-20 space-y-2 bg-background pt-1 pb-2'));
  assert.ok(!settings.includes('-top-2.5'));
  assert.ok(!settings.includes("cat: 'notifications' as SettingsCategory"));
});
check('drawer compact, no chevron scroll cue (Abdo 2026-12-18)', () => {
  assert.ok(!header.includes('ChevronDown'));
  assert.ok(header.includes('min-h-[44px] flex items-center justify-between'));
});
const avail = read('src/components/AvailableTodayWidget.tsx');
check('pass2 لا يوجد column wider, no mono Arabic', () => {
  assert.ok(avail.includes('grid-cols-[minmax(0,1fr)_auto_minmax(0,1.15fr)]'));
  assert.ok(avail.includes("nextSlot ? 'font-mono' : ''"));
});
const syncCenter = read('src/components/sync/SyncCenterModal.tsx');
const homework = read('src/components/HomeworkFollowUpModal.tsx');
const lesson = read('src/components/LessonControlModal.tsx');
check('pass2 drill-in duplicate titles removed; sync tabs wrap', () => {
  assert.equal((syncCenter.match(/المزامنة المباشرة WebRTC P2P/g) || []).length, 1);
  assert.ok(syncCenter.includes('flex flex-wrap items-center gap-1 bg-surface-hover p-1'));
  assert.ok(homework.includes("title={_t('متابعة الواجب'"));
  assert.ok(lesson.includes("title={_t('تقرير الحصة'"));
});
check('device Stundenbericht bar: pinned flush footer, no sticky fade', () => {
  assert.ok(lesson.includes('scroll-pb-4'));
  assert.ok(!lesson.includes('scroll-pb-[160px]'));
  assert.ok(!lesson.includes('-top-7 inset-x-0 h-7 bg-gradient-to-t from-surface'));
  assert.ok(lesson.includes('data-lesson-report-action-bar'));
});
check('pass2 schedule PC two-column day list', () => {
  assert.ok(schedule.includes('grid grid-cols-1 lg:grid-cols-2 gap-1.5'));
});
check('pass2 toast pill: no tap intercept, card radius, PC corner', () => {
  assert.ok(css.includes('pointer-events: none;'));
  assert.ok(css.includes('border-radius: 16px;'));
  assert.ok(css.includes('inset-inline-end: 24px;'));
});

console.log(`\nreview20Ui: ${passed} checks passed`);

// ---- Review20 pass2 ----
check('pass2 P2-2 drill-in page does not block desktop shortcuts', () => {
  assert.ok(hook.includes(':not([data-drill-in-page])'), 'page counted as modal overlay');
  assert.ok(hook.includes("!el.querySelector('[data-drill-in-page]')"),
    'ancestor modal containing a page still blocks shortcuts');
});
check('students toolbar compact per Abdo 2026-12-18 (44px expansion reverted)', () => {
  const toolbar = students.slice(students.indexOf('Action Buttons in ONE Single Row'),
    students.indexOf('Segment Switcher Tabs'));
  const buttons = toolbar.match(/<button/g) || [];
  assert.ok(buttons.length >= 10, `toolbar buttons: ${buttons.length}`);
  assert.ok(toolbar.includes('p-1.5'), 'compact toolbar padding');
});
check('pass2 P1-1 back Escape dispatched on document, dialog listens both', () => {
  assert.ok(app.includes('document.dispatchEvent(escapeEvent)'),
    'Escape on window never reaches document-capture dialog');
  assert.ok(!app.includes('window.dispatchEvent(escapeEvent)'));
  const dialog = read('src/shared/inAppDialog.ts');
  assert.ok(dialog.includes("window.addEventListener('keydown', onKey, true)"));
  assert.ok(dialog.includes('data-inapp-cancel'));
});
check('pass2 notification tap defers tab switch until pages close', () => {
  assert.ok(app.includes('goToTabWhenPagesClosed'));
  assert.ok(app.includes("goToTabWhenPagesClosed('worship')"));
});
console.log(`review20Ui pass2: ${passed} checks passed`);
