import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// FIX165 team O — final mobile M09-M12 (worship/settings/school-certs/dock-shell).
// M09 was ZERO; M10 x4, M11 x5, M12 x6 fixed here. Source pins; device
// confirmation still owed after push/OTA (no push in this batch).
const here = dirname(fileURLToPath(import.meta.url));
const src = (rel: string) => readFileSync(join(here, '..', rel), 'utf8');
const count = (s: string, re: RegExp) => (s.match(re) || []).length;
console.log('--- review20 fix165 mobile O (M09-M12) tests ---');

// M10-1: all four settings sheets height-capped + scrollable.
const settings = src('components/SettingsView.tsx');
assert.equal(count(settings, /max-h-\[88dvh\] overflow-y-auto overscroll-contain/g), 4,
  'add/edit, restore, wipe, biweekly sheets capped');
// M10-2: meta capped tighter on mobile so title keeps room.
assert.ok(settings.includes('max-w-[72px] sm:max-w-[110px]'), 'meta cap 72px mobile');
// M10-3: About contact buttons wrap at 320px.
assert.ok(settings.includes('flex flex-wrap items-center gap-2 w-full sm:w-auto justify-center'),
  'dev contact row wraps');
// M10-4 superseded 2026-12-22 (live-browser): lg:min-h-[55vh] made
// short desktop subpages/overview half-blank — removed entirely.
assert.ok(!settings.includes('min-h-[55vh]'), 'no forced half-blank settings pane');

// M11 P2: LTR names not head-truncated in RTL.
const cert = src('components/certificates/CertificateCenter.tsx');
assert.equal(count(cert, /<h4 dir="auto" className="font-black text-xs text-text-main truncate text-start">/g), 3,
  'student/honored/archive names dir=auto');
assert.ok(cert.includes('<span dir="auto" className="truncate min-w-0 text-start">{grp?.name'),
  'group name dir=auto');
assert.ok(cert.includes('<span dir="auto" className="block truncate min-w-0 text-start text-[10px] text-text-muted">'),
  'honored group line truncates one line');
const hod = src('components/HodFamiliesView.tsx');
assert.ok(hod.includes('<div dir="ltr" className="text-[10.5px] text-text-muted font-semibold truncate text-right">'),
  'family EN name real dir=ltr (was no-op class)');
assert.ok(hod.includes('<div dir="ltr" className="text-[10px] text-text-muted truncate text-right">'),
  'sibling EN name dir=ltr');
assert.ok(!hod.includes('truncate ltr '), 'no-op ltr class gone');
// M11 P3-1/P3-2: tab rows scroll, tabs nowrap.
const staff = src('components/DetailedStaffAttendanceModal.tsx');
assert.ok(staff.includes('shrink-0 overflow-x-auto'), 'staff tabs scroll');
assert.equal(count(staff, /shrink-0 whitespace-nowrap font-black text-xs border-b-2/g), 3, 'staff tabs nowrap');
const ai = src('components/certificates/AIBackgroundDesignerModal.tsx');
assert.ok(ai.includes('px-3.5 sm:px-5 pt-3 pb-2 overflow-x-auto'), 'AI bg tabs scroll');
assert.equal(count(ai, /min-h-\[44px\] shrink-0 whitespace-nowrap rounded-xl/g), 3, 'AI bg tabs nowrap 44px');
// M11 P3-3: template label + mode tabs wrap.
const create = src('components/certificates/CreateCertificateModal.tsx');
assert.ok(create.includes('flex flex-wrap items-center justify-between gap-2'), 'template row wraps');
assert.equal(count(create, /whitespace-nowrap rounded-lg transition-all cursor-pointer/g), 2, 'mode tabs nowrap');
// M11 P3-4: group filter fills its row.
assert.ok(cert.includes('min-h-[44px] flex-1 max-w-full min-w-0'), 'group filter flex-1');

// M12-1: OTA banner below drawer/modals (z-50), above dock scrim (z-30).
const ota = src('components/OtaApprovalBanner.tsx');
assert.ok(ota.includes('md:bottom-6 z-[35]'), 'OTA banner z-35');
assert.ok(!ota.includes('md:bottom-6 z-50'), 'OTA banner class not z-50 (comment mentions old z-50)');
// M12-2: toast clears expanded dock + safe area; CSS selector follows.
const toast = src('shared/components/GlobalToast.tsx');
assert.ok(toast.includes('bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))]'), 'toast above dock');
assert.ok(!toast.includes('bottom-16') && !toast.includes('sm:bottom-6'), 'old toast offsets gone');
const css = src('index.css');
assert.equal(count(css, /\[data-global-toast="true"\]\.fixed\.z-\\\[9999\\\]\.rounded-full/g), 2,
  'toast CSS selector updated (base + PC parking)');
assert.ok(!css.includes('.fixed.bottom-16'), 'stale toast selector gone');
// M12-3: inAppConfirm capped/scrollable, safe-area padding.
const dlg = src('shared/inAppDialog.ts');
assert.ok(dlg.includes('max-height:calc(100dvh - 32px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));overflow-y:auto'),
  'confirm card capped');
assert.ok(dlg.includes('padding:calc(16px + env(safe-area-inset-top,0px))'), 'confirm overlay safe-area');
// M12-4: DeleteConfirmModal sheet capped.
assert.ok(src('components/DeleteConfirmModal.tsx')
  .includes('max-h-[92dvh] overflow-y-auto overscroll-contain'), 'delete sheet capped');
// M12-5: tinted theme no backdrop-blur on dock/header (opaque fill).
const tinted = css.slice(css.indexOf('.tinted header,'), css.indexOf(':root, :root.accent-blue'));
assert.ok(tinted.includes('color-mix(in srgb, var(--primary) 6%, #ffffff) !important'), 'tinted opaque fill kept');
assert.ok(!tinted.includes('backdrop-filter: blur'), 'tinted blur removed');
// M12-6: network pill 44px + popover flip/clamp.
const net = src('components/FloatingNetworkMonitor.tsx');
assert.ok(net.includes('group flex min-h-[44px] items-center'), 'pill 44px target');
assert.ok(net.includes("position.y > window.innerHeight * 0.55") && net.includes("'bottom-full mb-2'"),
  'popover flips above near bottom');
assert.ok(net.includes('position.x > window.innerWidth - 276') && net.includes('max-w-[calc(100vw-20px)]'),
  'popover edge-aware + width clamped');

// Dock proportional shrink + flush opaque bottom bars (verified OK in
// M12, locked here so this batch cannot regress them).
const dock = src('components/BottomNav.tsx');
assert.ok(dock.includes('scale(${dockScaleForProgress(progress)'), 'uniform dock scale both axes');
assert.ok(dock.includes("transformOrigin: 'center bottom'"), 'dock anchored bottom');
assert.ok(dock.includes('bg-white dark:bg-black'), 'dock opaque light/dark');
assert.ok(!dock.includes('scaleX('), 'no width-only shrink');
const shell = src('shared/components/DrillInPageShell.tsx');
assert.ok(shell.includes('flushBottom'), 'flush bottom-bar shell present');

console.log('review20 fix165 mobile O: all checks passed');
