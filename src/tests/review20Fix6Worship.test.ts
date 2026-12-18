/**
 * Review20 pass6 fix team A — worship/UI/visual (5×P3).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review20Fix6Worship.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { drillInPagesOpen } from '../shared/deferredTabSwitch';
import { worshipRetryDelayMs } from '../services/worship/worshipSync';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// P3-1: floating network pill hides over drill-in pages.
check('P3-1 drillInPagesOpen reads the page marker', () => {
  const root = (n: number) => ({ querySelectorAll: () => ({ length: n }) });
  assert.equal(drillInPagesOpen(root(0)), false);
  assert.equal(drillInPagesOpen(root(1)), true);
});

check('P3-1 network pill hidden over pages, popover closes', () => {
  const pill = read('src/components/FloatingNetworkMonitor.tsx');
  assert.ok(pill.includes('useDrillInPagesOpen()'),
    'pill must check for open drill-in pages');
  assert.ok(pill.includes('if (!isOnlineSession || pageOpen)'),
    'pill must not render (inert, covering content) over a page');
  assert.ok(pill.includes('if (pageOpen) setShowPopover(false)'),
    'open popover must not reappear stale after the page closes');
  // Hook runs before the early return (rules of hooks) and the
  // session/metrics effect is untouched, so ping stays fresh.
  assert.ok(pill.indexOf('useDrillInPagesOpen()')
    < pill.indexOf('if (!isOnlineSession || pageOpen)'));
  assert.ok(pill.includes('networkMonitorService.start()'));
  assert.ok(pill.includes('zIndex: 9999'), 'pill stacking unchanged');
  const deferred = read('src/shared/deferredTabSwitch.ts');
  assert.ok(deferred.includes('export function useDrillInPagesOpen'));
  // Fix10 P3-6 extracted the subtree check into the shared
  // nodesTouchDrillInPage (el.matches + querySelector); the hook's
  // observer still syncs only on page mount/unmount subtrees.
  assert.ok(deferred.includes("el.matches('[data-drill-in-page]')")
    && deferred.includes('nodesTouchDrillInPage(r.addedNodes)')
    && deferred.includes('nodesTouchDrillInPage(r.removedNodes)'),
    'observer only syncs on page mount/unmount subtrees');
  // OTA banner consumes the same hook (pass5 behaviour preserved).
  const banner = read('src/components/OtaApprovalBanner.tsx');
  assert.ok(banner.includes('const pageOpen = useDrillInPagesOpen();'));
  assert.ok(banner.includes('pageOpen) return null'));
});

// P3-2: disabled-while-focused residuals -> aria-disabled + guard.
check('P3-2 race refresh keeps focus while busy', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.ok(!view.includes('disabled={busy}'),
    'disabled-while-focused drops focus to <body>');
  assert.ok(view.includes('aria-disabled={busy || undefined}'));
  assert.ok(view.includes('if (!busy) void sync(name)'), // Fix165 K: sync re-reads latest store
    'taps while busy must be ignored');
  assert.ok(view.includes("busy ? 'animate-spin' : ''"),
    'busy spinner affordance stays');
});

check('P3-2 Quran mark-read keeps focus while ayah loads', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.ok(!/(?<!aria-)disabled=\{!verse/.test(view),
    'disabling on every ayah advance drops keyboard focus');
  // CrossC P3-9: error state also blocks advancing (ayah never shown).
  assert.ok(view.includes('aria-disabled={!verse || undefined}'));
  assert.ok(view.includes('if (!verse) return;'),
    'markRead must ignore taps while loading or on error');
  assert.ok(view.includes('قرأتها — الآية اللي بعدها'));
});

check('P3-2 notification sync keeps focus while rebuilding', () => {
  const section = read('src/components/NotificationSettingsSection.tsx');
  assert.ok(!section.includes('disabled={isRebuilding}'),
    'disabled-while-focused drops focus to <body>');
  assert.ok(section.includes('aria-disabled={isRebuilding || undefined}'));
  assert.ok(section.includes('if (isRebuilding) return;'),
    'taps while rebuilding must be ignored');
  const btn = section.slice(section.indexOf('aria-disabled={isRebuilding'));
  assert.ok(btn.slice(0, 400).includes('min-h-[44px]'),
    'sync button must be a 44px target');
});

// P3-3: worshipSync retry timer cleared on success.
check('P3-3 success clears the retry timer (both paths)', () => {
  const sync = read('src/services/worship/worshipSync.ts');
  const successAt = sync.indexOf('if (!result?.error) {');
  assert.ok(successAt >= 0);
  const successBranch = sync.slice(successAt, sync.indexOf('} else if (!retryTimer)', successAt));
  assert.ok(successBranch.includes('clearTimeout(retryTimer)'),
    'trailing success must not leave an armed retry to fire');
  assert.ok(successBranch.includes('retryTimer = null'));
  const masterOffAt = sync.indexOf('if (!isWorshipMasterEnabled()) {');
  const masterOff = sync.slice(masterOffAt, sync.indexOf('const fullAdhan', masterOffAt));
  assert.ok(masterOff.includes('clearTimeout(retryTimer)'),
    'master-off completion also supersedes the retry');
  // Call-time clear (explicit sync) + 2 success clears, no more.
  assert.equal((sync.match(/clearTimeout\(retryTimer\)/g) || []).length, 3);
  // Retry policy itself unchanged.
  assert.equal(worshipRetryDelayMs('boom', 0), 60000);
  assert.equal(worshipRetryDelayMs('permission denied', 0), null);
  assert.equal(worshipRetryDelayMs(undefined, 0), null);
});

// P3-4: global toast live region, announced over drill-in pages.
check('P3-4 toast is a body-portaled live region exempt from inert', () => {
  const ctx = read('src/context/AppContext.tsx');
  // Pass7 P3-1 integrator patch: component moved to shared/GlobalToast,
  // always mounted (persistent empty live region), no local definition.
  assert.ok(!ctx.includes('function GlobalToast'), 'local GlobalToast definition deleted');
  assert.ok(ctx.includes("import { GlobalToast } from '../shared/components/GlobalToast';"));
  const toast = read('src/shared/components/GlobalToast.tsx');
  assert.ok(toast.includes('role="status"'), 'toast must be a live region');
  assert.ok(toast.includes('aria-live="polite"'));
  assert.ok(toast.includes('aria-atomic="true"'));
  assert.ok(toast.includes('createPortal(node, document.body)'),
    'toast portals to body (clean stacking over pages)');
  assert.ok(toast.includes('pointer-events-none'),
    'toast must never block page taps');
  assert.ok(toast.includes("el.removeAttribute('aria-hidden')"),
    'toast strips shell aria-hidden so it announces over pages');
  assert.ok(toast.includes('inertEl.inert = false'),
    'toast strips shell inert (non-interactive, focus-safe)');
  assert.ok(toast.includes("attributeFilter: ['aria-hidden', 'inert', 'style']"),
    'nested page opening re-strips via observer (style: visibility)');
  assert.ok(ctx.includes('<GlobalToast msg={globalToastMsg} />')
    && !ctx.includes('{globalToastMsg && <GlobalToast'),
    'unconditional render — region exists before first message');
  // index.css PC-parking selector keys off these classes — keep them.
  // FIX165 M12: bottom-16 -> safe-area calc above the dock; selector
  // now keys off data-global-toast instead.
  for (const cls of ['fixed', 'bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))]', 'z-[9999]', 'rounded-full']) {
    assert.ok(toast.includes(cls), `toast class ${cls} must stay for index.css`);
  }
  const css = read('src/index.css');
  assert.ok(css.includes('[data-global-toast="true"].fixed.z-\\[9999\\].rounded-full'));
});

// Visual P3: OTA banner opaque surface + PC content-column inset.
check('Visual P3 OTA banner opaque, inset past the sidebar on PC', () => {
  const banner = read('src/components/OtaApprovalBanner.tsx');
  assert.ok(!banner.includes('border-primary-border bg-primary-soft'),
    'translucent primary-soft alone garbles over dashboard cards');
  assert.ok(banner.includes('border-primary-border bg-surface'),
    'opaque theme surface base');
  assert.ok(banner.includes('linear-gradient(var(--primary-soft), var(--primary-soft))'),
    'primary tint layered over the opaque surface');
  // Sidebar w-64 (xl:w-72) at inline-start: right in RTL, left in LTR.
  assert.ok(banner.includes('md:rtl:right-[calc(16rem+0.625rem)]'));
  assert.ok(banner.includes('xl:rtl:right-[calc(18rem+0.625rem)]'));
  assert.ok(banner.includes('md:ltr:left-[calc(16rem+0.625rem)]'));
  assert.ok(banner.includes('xl:ltr:left-[calc(18rem+0.625rem)]'));
  assert.ok(banner.includes('md:bottom-6'), 'no dock to clear on PC');
  assert.ok(banner.includes('bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))]'),
    'mobile dock clearance unchanged');
  assert.ok(banner.includes('role="status"'));
  assert.ok(banner.includes('min-h-[44px]'), '44px targets stay');
  const sidebar = read('src/components/desktop/DesktopSidebar.tsx');
  assert.ok(sidebar.includes("'w-20' : 'w-64 xl:w-72'"),
    'inset math must match the real sidebar widths');
  // --surface is opaque in light, dark and red themes.
  const css = read('src/index.css');
  assert.ok(css.includes(':root.accent-red'));
  assert.ok(!/--surface:\s*transparent/.test(css),
    '--surface must never be transparent');
});

check('fix6 test registered exactly once', () => {
  const pkg = read('package.json');
  assert.equal((pkg.match(/review20Fix6Worship\.test\.ts/g) || []).length, 1);
});

console.log(`\nreview20Fix6Worship: ${passed} checks passed`);
