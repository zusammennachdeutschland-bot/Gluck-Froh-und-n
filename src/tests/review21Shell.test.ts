// Review21 team10 shell/settings/OTA/UI regression pins.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dockPillGeometry, visibleBottomNavIds, clampBottomNavTabCount } from '../utils/bottomNavTabs.js';
import { nextDockMorphState, resetDockMorphState, dockScaleForProgress } from '../utils/dockMorph.js';
import { shouldWaitForWifi, readWifiOnlyUpdateSetting } from '../shared/appUpdateInstallerPlugin.js';
import { translations } from '../i18n/translations.js';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const bottomNav = read('../components/BottomNav.tsx');
const header = read('../components/Header.tsx');
const updateCard = read('../components/AppUpdateCard.tsx');
const updateBanner = read('../components/AppUpdateBanner.tsx');
const pull = read('../components/PullToRefresh.tsx');
const errorBoundary = read('../components/ErrorBoundary.tsx');
const topBar = read('../components/desktop/DesktopTopBar.tsx');
const sidebar = read('../components/desktop/DesktopSidebar.tsx');
const plugin = read('../shared/appUpdateInstallerPlugin.ts');
const skeleton = read('../components/Skeleton.tsx');
const settings = read('../components/SettingsView.tsx');

// Dock long-press menu: scrim must receive taps (parent is pointer-events-none)
assert.ok(bottomNav.includes('z-[39] cursor-default pointer-events-auto'), 'dock menu scrim tappable');
assert.ok(bottomNav.includes("e.key === 'Escape'"), 'dock menu Escape closes');
assert.ok(bottomNav.includes("badge > 99 ? '99+'"), 'dock badge capped');
// Icons only in dock: no visible label span inside dock buttons
assert.ok(!bottomNav.includes('text-[10px] font-bold truncate'), 'dock icons only');

// Pill geometry every count/position, hidden off-dock
for (let count = 4; count <= 8; count++) {
  for (let i = 0; i < count; i++) {
    const g = dockPillGeometry(count, i);
    assert.equal(g.visible, true);
    assert.ok(Math.abs(g.leftPercent - ((i + 0.5) / count) * 100) < 1e-9);
  }
  assert.equal(dockPillGeometry(count, -1).visible, false);
  assert.equal(visibleBottomNavIds(['a','b','c','d','e','f','g','h','i'], count).length, count);
}
assert.equal(clampBottomNavTabCount(undefined), 8);

// Dock morph: top always expanded, scroll down shrinks, up expands
let st = resetDockMorphState();
st = nextDockMorphState(st, 0);
st = nextDockMorphState(st, 120);
assert.equal(st.progress, 1);
st = nextDockMorphState(st, 0);
assert.equal(st.progress, 0);
assert.ok(dockScaleForProgress(1) < 1 && dockScaleForProgress(0) === 1);

// Wi-Fi-only default ON, blocks anything not wifi/ethernet
assert.equal(readWifiOnlyUpdateSetting(null), true);
assert.equal(readWifiOnlyUpdateSetting({ getItem: () => null }), true);
assert.equal(readWifiOnlyUpdateSetting({ getItem: () => 'false' }), false);
assert.equal(shouldWaitForWifi(true, 'cellular'), true);
assert.equal(shouldWaitForWifi(true, 'unknown'), true);
assert.equal(shouldWaitForWifi(true, 'wifi'), false);
assert.equal(shouldWaitForWifi(true, 'ethernet'), false);
assert.equal(shouldWaitForWifi(false, 'cellular'), false);
// Live toggle during download (both directions)
assert.ok(plugin.includes('WIFI_ONLY_CHANGED_EVENT'), 'wifi toggle event');
assert.ok(plugin.includes('shouldWaitForWifi(readWifiOnlyUpdateSetting(), type)'), 'watch reads live setting');
assert.ok(!plugin.includes('if (!wifiOnly || allowCellular'), 'watch not captured at start');

// About card: no test label, no spinner, two buttons, progress bars
assert.ok(!updateCard.includes('اختبار OTA'), 'no OTA test label');
assert.ok(!updateCard.includes('animate-spin'), 'no spinner in update card');
assert.ok(updateCard.includes("'Online-Update'") && updateCard.includes("'APK-Update'"), 'two update buttons');
assert.ok(updateCard.includes('role="progressbar"'), 'progress bar');
assert.ok(updateCard.includes('role="switch"'), 'wifi-only switch visible');
// OTA never auto-apply: apply only from the card tap handler
assert.ok(updateCard.includes('applyPendingOta()'), 'apply from card');

// Banner defers past drill-in pages like the OTA banner
assert.ok(updateBanner.includes('deferUntilPagesClosed'), 'banner deferred switch');

// Header i18n aria labels
assert.ok(!header.includes('aria-label="Notifications"'), 'header bell localized');
assert.ok(!header.includes('aria-label="Close menu"'), 'drawer close localized');
assert.ok(!header.includes('aria-label="Main Menu"'), 'drawer localized');

// Pull-to-refresh guards
assert.ok(pull.includes('onTouchCancel'), 'touchcancel resets pull');
assert.ok(pull.includes('e.touches.length > 1'), 'multi-touch guard');
assert.ok(pull.includes('timersRef'), 'timer cleanup');

// ErrorBoundary localized outside context
assert.ok(errorBoundary.includes("localStorage.getItem('dl_language')"), 'error boundary language');
assert.ok(errorBoundary.includes("'Something went wrong'"), 'error boundary en');

// Desktop: no dup sync listener, assistant title, no spinner, minimized sync
assert.equal(topBar.split("addEventListener('glueck:open-sync-center'").length - 1, 1, 'one sync listener');
assert.ok(topBar.includes("case 'assistant'"), 'assistant title');
assert.ok(!topBar.includes('animate-spin'), 'no spinner topbar');
assert.ok(!sidebar.includes("badge: 'NEU'"), 'NEU badge localized');
assert.ok(sidebar.includes('{isSyncReady && syncState && ('), 'sync reachable minimized');

// Skeleton: theme, no spinner, no dock pill on PC
assert.ok(!skeleton.includes('animate-spin'), 'skeleton no spinner');
assert.ok(skeleton.includes('md:hidden'), 'skeleton dock hidden on PC');

// Translations parity + no German leak in Arabic block for fixed keys
const langs = ['ar', 'en', 'de'] as const;
const keySets = langs.map((l) => Object.keys(translations[l]).sort().join('|'));
assert.equal(keySets[0], keySets[1]);
assert.equal(keySets[1], keySets[2]);
assert.ok(/[\u0600-\u06FF]/.test(translations.ar.auto_attendance_presentcount_l), 'ar attendance localized');
assert.ok(/[\u0600-\u06FF]/.test(translations.ar.auto_files_student_documents_len), 'ar files localized');

// CrossD: payment-info copy must honour copyText's boolean (no false
// "copied" when the clipboard fallback also failed)
assert.ok(settings.includes('if (!(await copyText(text)))'), 'payment copy failure surfaced');
assert.ok(!settings.includes('void copyText(text)'), 'payment copy not fire-and-forget');

console.log('review21Shell: all assertions passed');
